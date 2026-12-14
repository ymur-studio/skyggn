// What a person reads, held to what the code takes: the mod's commands and the words each takes,
// the stack's commands and flags, the lists of groups, the links and the pointers between files,
// where WSL is named, what the take-down names, the figures of a download, an image or
// a program, the Node version named, the groups the Cloud step suggests, the data sources
// an import asks, the cloud lines quoted and the variables the cloud commands refuse. Each check
// is a pure function of the texts it is given, run on the files and on planted texts. It reads
// files, and runs `node scripts/grafana.mjs help` with every path in a scratch folder.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, normalize, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { CASES } from '../../mod/hooks/scenarios.ts'
import { WAITING_KEPT, endpointOf, grafanaOf, grafanaSays, shownAddress } from '../../mod/hooks/export.ts'
import { cleanGcxEnv } from '../lib/child.mjs'
import { BLOCKS, filesOf, madeOf, markersOf } from '../lib/doc-tables.mjs'
import * as reachLevels from '../lib/doc-tables/reach-levels.mjs'
import { shown as shownDefault } from '../lib/doc-tables/settings.mjs'
import { BACKDROP_FROM, LINES, TESTED, WAITS, scrub, secretsOf } from '../lib/doctor.mjs'
import { COPY_SUFFIX } from '../lib/setup.mjs'
import { GCX_SET, GCX_VARIABLES, GRAFANA_OVERRIDES, cloudCommand, contextRefusal, gcxArgs, gcxLine, gcxSecondsOf, gcxVariableRefusal, manifestsFor } from '../lib/grafana-cloud.mjs'
import {
  ALLOY, ALLOY_PORT, DOWNLOAD, KEEP_DAYS, alloyArgs, HELP_WORDS, NODE_LEAST, PORTS, VERSIONS, WINDOWS_LINE, config, gb, groupsOf, helpCommands, managedLine, mb, readContract,
} from '../lib/grafana.mjs'
import { loadBoards, panelsOf as panelsOfBoard } from '../lib/dashboard-files.mjs'
import { callerEnv } from './fakes.mjs'
import * as agentsPins from './docs-pins/agents.mjs'
import * as claudePins from './docs-pins/claude.mjs'
import * as dashboardsPins from './docs-pins/dashboards.mjs'
import * as developmentPins from './docs-pins/development.mjs'
import * as grafanaPins from './docs-pins/grafana.mjs'
import * as guidePins from './docs-pins/guide.mjs'
import * as modReadmePins from './docs-pins/mod-readme.mjs'
import * as readmePins from './docs-pins/readme.mjs'
import * as runbookPins from './docs-pins/runbook.mjs'
import * as securityPins from './docs-pins/security.mjs'
import * as stillToDoPins from './docs-pins/still-to-do.mjs'
import * as whatLeavesPins from './docs-pins/what-leaves.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
// A person's docs: the README, SECURITY.md, mod/README.md (the page an install by name copies) and every page under
// docs/ but the agents' folder.
const USER = ['README.md', 'SECURITY.md', 'mod/README.md', ...readdirSync(join(ROOT, 'docs')).filter(f => f.endsWith('.md')).sort().map(f => `docs/${f}`)]
const userDocs = () => Object.fromEntries(USER.map(f => [f, read(f)]))
const RUNBOOK = 'docs/runbook.md'
const with1 = (docs, file, f) => ({ ...docs, [file]: f(docs[file]) })
// Each page's pins, one module a page under scripts/specs/docs-pins/, each list joined here in this order: the
// stack's page first, as the check of a wrapped sentence reads the first of SAYS.
const PAGES = [grafanaPins, readmePins, securityPins, modReadmePins, guidePins, runbookPins, developmentPins, dashboardsPins, whatLeavesPins, stillToDoPins, claudePins, agentsPins]
const joined = key => PAGES.flatMap(p => p[key])
const merged = key => Object.assign({}, ...PAGES.map(p => p[key]))
// The module of each page: each page a person reads, CLAUDE.md, and each page under docs/agents/, which share one
// module. A module's flags hold for each of its pages.
const AGENT_PAGES = readdirSync(join(ROOT, 'docs/agents')).filter(f => f.endsWith('.md')).sort().map(f => `docs/agents/${f}`)
const PAGE_PINS = {
  'README.md': readmePins, 'SECURITY.md': securityPins, 'mod/README.md': modReadmePins, 'docs/guide.md': guidePins, 'docs/runbook.md': runbookPins, 'docs/grafana.md': grafanaPins,
  'docs/development.md': developmentPins, 'docs/dashboards.md': dashboardsPins, 'docs/what-leaves.md': whatLeavesPins, 'docs/still-to-do.md': stillToDoPins,
  'CLAUDE.md': claudePins, ...Object.fromEntries(AGENT_PAGES.map(f => [f, agentsPins])),
}
// The pages of each module: [[module, [page, ...]], ...], in the order of PAGE_PINS.
const pagesByModule = (pins = PAGE_PINS) => [...Object.entries(pins).reduce((m, [f, mod]) => m.set(mod, [...(m.get(mod) ?? []), f]), new Map())]
// A page's text with each block made from the code blanked, markers and all, so each line keeps its number: the words
// written by hand, which the checks of a page's own words read.
const handOf = text => {
  const lines = text.split('\n')
  for (const b of markersOf(text).blocks) for (let i = b.start; i <= b.end; i++) lines[i] = ''
  return lines.join('\n')
}
// One planted change, which must find its text exactly once.
const swap = (text, from, to) => {
  assert.equal(text.split(from).length, 2, `the plant's text is not there once: ${from}`)
  return text.replace(from, () => to)
}

// The code in a markdown text: each inline code span, and each line of a fenced block, one indented
// under a list item too.
function codeParts(text) {
  const parts = []
  const rest = text.replace(/^ *```[^\n]*\n([\s\S]*?)^ *```$/gm, (m, body) => { parts.push(...body.split('\n').map(l => l.trim()).filter(Boolean)); return '' })
  for (const [, span] of rest.matchAll(/`([^`\n]+)`/g)) parts.push(span)
  return parts
}

// The text under a heading, to the next heading of its level or above.
function sectionOf(text, heading) {
  const lines = text.split('\n')
  const at = lines.findIndex(l => heading.test(l))
  if (at < 0) return null
  const level = lines[at].match(/^#+/)[0].length
  const end = lines.findIndex((l, i) => i > at && /^#+ /.test(l) && l.match(/^#+/)[0].length <= level)
  return lines.slice(at + 1, end < 0 ? undefined : end).join('\n')
}

// A section's list items, each with the lines that carry it on.
const itemsOf = text => text.split('\n').reduce((all, line) => {
  if (/^(?:\d+\.|-) /.test(line)) all.push(line)
  else if (/^\s+\S/.test(line) && all.length) all[all.length - 1] += `\n${line}`
  return all
}, [])

// --- the mod's commands ---

// The commands as the hooks register them: each name, its hint's words, and the words it takes,
// read from the third argument of its `noSuchWord` call (the list a wrong word is answered with).
// The demo's list names the menu's cases through CASES, read here from the scenarios.
function registry(sources, cases = CASES.map(s => s.id)) {
  const all = Object.values(sources).join('\n')
  const out = new Map()
  for (const m of all.matchAll(/\$\.command\.register\(\{ name: '([\w-]+)'([^}]*)\}\)/g)) {
    const hint = m[2].match(/argumentHint: '\[([^\]']+)\]'/)?.[1]
    out.set(m[1], { hint: hint ? hint.split('|') : [], words: null, cases: [] })
  }
  // every registration and every command's handler is one the pattern read: a call made another way fails here
  const calls = (all.match(/\bregister\(/g) ?? []).length
  if (calls !== out.size) throw new Error(`${calls} registrations, ${out.size} read`)
  const handled = [...all.matchAll(/\bon\('command\.run', \{ command: '([\w-]+)' \}/g)].map(m => m[1]).sort()
  if (handled.join() !== [...out.keys()].sort().join()) throw new Error(`commands handled ${handled.join(', ')}, registered ${[...out.keys()].join(', ')}`)
  const said = [...all.matchAll(/\bnoSuchWord\('([\w-]+)', \w+, (['`])(.*?)\2\)/g)]
  if (said.length !== (all.match(/(?<!function )\bnoSuchWord\(/g) ?? []).length) throw new Error('a noSuchWord call the pattern does not read')
  for (const [, name, , list] of said) {
    const c = out.get(name)
    if (!c) throw new Error(`noSuchWord for ${name}, which is not registered`)
    let text = list
    if (text.includes('${CASES.map(s => s.id).join(\', \')}')) {
      text = text.replace('${CASES.map(s => s.id).join(\', \')}', cases.join(', '))
      c.cases = cases
    }
    if (text.includes('${')) throw new Error(`${name}: a list this spec cannot read: ${list}`)
    const [first, ...words] = text.split(/, | or /)
    if (first !== `/${name}`) throw new Error(`${name}: its list does not begin with /${name}`)
    c.words = words
  }
  for (const [name, c] of out) if (!c.words) throw new Error(`${name}: no noSuchWord call says what it takes`)
  return out
}
const hookSources = () => Object.fromEntries(readdirSync(join(ROOT, 'mod/hooks')).filter(f => /\.tsx?$/.test(f)).map(f => [f, read(`mod/hooks/${f}`)]))

// Every command the docs name is registered, and every word after it is one it takes: a word, or in
// brackets the words of its hint. A block made from the code is not read: the commands block is held by helpCoversWrong.
function commandsWrong(docs, reg) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const [, name, word] of handOf(text).matchAll(/(?<![\w/.~:-])\/(skyggn(?:-[a-z]+)*)(?: (\[[^\]\s]*\]|[a-z]+))?/g)) {
      const c = reg.get(name)
      if (!c) out.push(`${f}: /${name} is no command`)
      else if (word?.startsWith('[')) {
        for (const w of word.slice(1, -1).split('|')) if (!c.hint.includes(w)) out.push(`${f}: /${name} ${word}: ${w} is not in its hint`)
      } else if (word !== undefined && !c.words.includes(word)) out.push(`${f}: /${name} takes no word ${word}`)
    }
  }
  return out
}

test('every /skyggn command the docs name is registered, and every word after it is one it takes', () => {
  const reg = registry(hookSources())
  assert.deepEqual([...reg.keys()], ['skyggn', 'skyggn-clear', 'skyggn-demo', 'skyggn-walkthrough', 'skyggn-grafana'])
  assert.deepEqual(reg.get('skyggn').words, ['off', 'on', 'help'])
  assert.deepEqual(reg.get('skyggn-demo').cases, CASES.map(s => s.id))
  const docs = userDocs()
  assert.deepEqual(commandsWrong(docs, reg), [])
  // valid: a block made from the code is not read (the commands block is held by helpCoversWrong); the same words
  // written by hand are
  const block = '<!-- doc-tables:settings -->\n\n| x | /skyggn opens the pane |\n\n<!-- /doc-tables:settings -->\n'
  assert.deepEqual(commandsWrong({ 'docs/guide.md': block }, reg), [])
  assert.deepEqual(commandsWrong({ 'docs/guide.md': `${block}/skyggn opens the pane\n` }, reg), ['docs/guide.md: /skyggn takes no word opens'])
  const plant = (from, to, file = 'docs/guide.md') => commandsWrong(with1(docs, file, t => swap(t, from, to)), reg)
  const added = (line, file = 'README.md') => commandsWrong(with1(docs, file, t => `${t}\n${line}\n`), reg)
  // planted: a word no command takes, a command that is none, a hint word that is not in the hint
  assert.deepEqual(plant('`/skyggn off` hides skyggn in this thread', '`/skyggn hide` hides skyggn in this thread', RUNBOOK), [`${RUNBOOK}: /skyggn takes no word hide`])
  assert.deepEqual(plant('`/skyggn off` hides skyggn in this thread', '`/skyggn-off` hides skyggn in this thread', RUNBOOK), [`${RUNBOOK}: /skyggn-off is no command`])
  assert.deepEqual(added('`/skyggn-demo [name|stop]`'), ['README.md: /skyggn-demo [name|stop]: stop is not in its hint'])
  assert.deepEqual(plant('`/skyggn-demo off`', '/skyggn-demos off', RUNBOOK), [`${RUNBOOK}: /skyggn-demos is no command`])
  // valid: the hint as registered, a case, the command alone before other words, a path that holds the name
  assert.deepEqual(added('`/skyggn-demo [name|help|off]`'), [])
  assert.deepEqual(plant('`/skyggn-demo off`', '`/skyggn-demo nested`', RUNBOOK), [])
  assert.deepEqual(plant('`/skyggn-demo off`', '/skyggn-demo, then', RUNBOOK), [])
  assert.deepEqual(plant('`/skyggn-demo off`', '`http://127.0.0.1:3000/d/skyggn-overview`', RUNBOOK), [])
})

test('the registrations are read whole: a command registered or answered another way is refused', () => {
  const src = hookSources()
  const file = Object.keys(src).find(f => src[f].includes("name: 'skyggn-clear'"))
  const plant = (from, to) => () => registry({ ...src, [file]: swap(src[file], from, to) })
  assert.throws(plant("$.command.register({ name: 'skyggn-clear'", "reg({ name: 'skyggn-clear'"), /registrations|handled/)
  const walk = Object.keys(src).find(f => src[f].includes("noSuchWord('skyggn-walkthrough'"))
  assert.throws(() => registry({ ...src, [walk]: swap(src[walk], "noSuchWord('skyggn-walkthrough', word, '/skyggn-walkthrough, eyes, all or off')", "noSuchWord('skyggn-walkthrough', word, WORDS)") }), /does not read/)
  assert.throws(() => registry({ ...src, [walk]: swap(src[walk], "'/skyggn-walkthrough, eyes, all or off'", '`/skyggn-walkthrough, ${MODES}`') }), /cannot read/)
})

// The block made from /skyggn help (scripts/lib/doc-tables/commands.mjs) names each command, and each word it takes
// but a demo's name: an item for each command, each word in its words, in its hint's brackets or after a `·`; the help
// word in the line under the list.
function helpCoversWrong(md, reg) {
  const words = new Map()
  for (const [, name, rest] of md.matchAll(/^- `\/([\w-]+)([^`]*)`: /gm)) words.set(name, [...(words.get(name) ?? []), ...rest.split(/[\s·|[\]]+/).filter(Boolean)])
  for (const [, name] of md.matchAll(/^`\/([\w-]+) help` prints /gm)) words.set(name, [...(words.get(name) ?? []), 'help'])
  const out = []
  for (const [name, c] of reg) {
    if (!words.has(name)) { out.push(`/${name}: no item`); continue }
    for (const w of new Set([...c.words.filter(x => !c.cases.includes(x)), ...c.hint])) if (!words.get(name).includes(w)) out.push(`/${name} ${w}: not named`)
  }
  for (const name of words.keys()) if (!reg.has(name)) out.push(`/${name}: no such command`)
  return out
}

test('the README holds the block made from /skyggn help, which names each command, each word it takes and its hint, and no other', () => {
  const reg = registry(hookSources())
  // the README holds the block (scripts/specs/doc-tables.spec.mjs holds it equal to what the generator makes), and the
  // block names every command and word
  assert.ok(markersOf(read('README.md')).blocks.some(b => b.name === 'commands'))
  const made = madeOf(ROOT, ['commands']).commands
  assert.deepEqual(helpCoversWrong(made, reg), [])
  // planted: an item gone, a word gone from a hint, a hint's own word gone, the help line gone, an item of no command
  assert.deepEqual(helpCoversWrong(made.replace(/^- `\/skyggn-clear`.*\n/m, ''), reg), ['/skyggn-clear: no item'])
  assert.deepEqual(helpCoversWrong(made.replace('[eyes|all|off]', '[eyes|off]'), reg), ['/skyggn-walkthrough all: not named'])
  assert.deepEqual(helpCoversWrong(made.replace('[name|help|off]', '[help|off]'), reg), ['/skyggn-demo name: not named'])
  assert.deepEqual(helpCoversWrong(made.replace(/^`\/skyggn help`.*$/m, ''), reg), ['/skyggn help: not named'])
  assert.deepEqual(helpCoversWrong(`${made}\n- \`/skyggn-made-up\`: x.`, reg), ['/skyggn-made-up: no such command'])
})

// --- the stack's command ---

function stackHelp() {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-docs-spec-'))
  try {
    const env = callerEnv({ HOME: join(dir, 'home'), SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: join(dir, 'settings.json'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache') })
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'grafana.mjs'), 'help'], { encoding: 'utf8', env })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
// The options the command's parser takes, read from its source (OPTIONS, which its parseArgs is
// given), each one the pattern read.
function parserOptions(source) {
  const at = source.indexOf('const OPTIONS = {')
  const body = source.slice(at, source.indexOf('\n}', at))
  const keys = [...body.matchAll(/(?:'([\w-]+)'|\b([\w]+)): \{ type: '(?:string|boolean)' \}/g)].map(m => m[1] ?? m[2])
  if (at < 0 || !keys.length || keys.length !== (body.match(/\btype: /g) ?? []).length) throw new Error('the parser\'s options are not read whole')
  return keys
}

// The flags a person's docs name alone in code that are not the command's: another tool's, or one
// the command refuses. Each is named in the pins of the page that names it, with whose it is.
const NOT_ITS = merged('notIts')
// The command as `npm link` names it, `skyggn <what>`: a command in code that begins with skyggn and a
// word, read as the script's line. A command begins a span or a block's line, or comes after `$ `,
// `||` or `|` and a space, or `&&`, `;`, `(` or `)` with or without one, in it; leading `VAR=value`
// assignments, `sudo` and `npx` are not the command (commandsOf). The mod's own lines that the docs quote are not
// commands: one that ends with a full stop (`skyggn on again.`), or reads `skyggn is`; nor is skyggn
// inside a word or a path (`◈ skyggn`, `/skyggn`, `pluginConfigs.skyggn`). `<what>` stands for any command.
const BIN = /^skyggn\s+(?!is\b)(\S+)(.*)$/
const binOf = part => (/\.$/.test(part) ? null : part.match(BIN))
const LEAD = /^(?:\$\s+|[A-Za-z_]\w*=\S*\s+|(?:sudo|npx)\s+)/
const bare = c => { let t = c.trim(); while (LEAD.test(t)) t = t.replace(LEAD, ''); return t }
const commandsOf = part => part.trim().split(/\s*(?:&&|;|\(|\))\s*|\s*\|\|?\s+/).map(bare).filter(Boolean)

// Every `node scripts/grafana.mjs <what>`, and every `skyggn <what>` in code, names a command of the
// help, or --help or -h, and every flag in a command's code (one that begins with the script or with
// skyggn, with a command and a flag, or with a flag alone) is one the parser takes, or --help; a flag
// alone may be one of NOT_ITS.
// The words a flag takes where the help gives them as `--flag a|b`: a flag in a command's code followed by a plain word
// takes one of them (a placeholder, another flag or a value with other marks is not read).
const choicesOf = help => Object.fromEntries([...help.matchAll(/(?<![\w-])--([a-z][\w-]*) ([a-z]+(?:\|[a-z]+)+)(?![\w|])/g)].map(m => [m[1], m[2].split('|')]))
function stackWrong(docs, commands, options, others = NOT_ITS, choices = {}) {
  const out = []
  const flags = new Set([...options, 'help'])
  for (const [f, text] of Object.entries(docs)) {
    for (const [, what] of text.matchAll(/node scripts\/grafana\.mjs ([^\s`'"]+)/g)) {
      const w = what.replace(/[.,;:)]+$/, '')
      if (!commands.includes(w) && !HELP_WORDS.includes(w)) out.push(`${f}: node scripts/grafana.mjs ${w}: no such command`)
    }
    // the flags of one command's code: `shown` is how a message quotes it
    const flagsOf = (code, shown) => {
      const p = code.replace(/\s+#.*$/, '')
      const lead = p.replace(/^node scripts\/grafana\.mjs /, '')
      const alone = lead === p && /^--[a-z]/.test(p)
      const led = lead !== p || (commands.includes(lead.split(' ')[0]) && / --/.test(lead)) || alone
      if (!led) return
      for (const [, flag] of p.matchAll(/(?<![\w-])--([a-z][\w-]*)/g)) if (!flags.has(flag) && !(alone && Object.hasOwn(others, flag))) out.push(`${f}: --${flag} is no flag of the command: ${shown ?? p}`)
      for (const [, flag, word] of p.matchAll(/(?<![\w-])--([a-z][\w-]*)[ =]([a-z]+)(?![\w|<>-])/g)) if (choices[flag] && !choices[flag].includes(word)) out.push(`${f}: --${flag} takes ${choices[flag].join(' or ')}, not ${word}: ${shown ?? p}`)
    }
    for (const part of codeParts(text)) {
      const bins = commandsOf(part).map(c => [c, binOf(c)]).filter(([, b]) => b)
      for (const [c, bin] of bins) {
        if (bin[1] !== '<what>' && !commands.includes(bin[1]) && !HELP_WORDS.includes(bin[1])) out.push(`${f}: skyggn ${bin[1]}: no such command`)
        flagsOf(`node scripts/grafana.mjs ${bin[1]}${bin[2]}`, c.replace(/\s+#.*$/, ''))
      }
      if (!bins.length) flagsOf(part)
    }
  }
  return out
}

test('every command of the stack the docs name is in its help, and every flag one its parser takes', () => {
  const help = stackHelp()
  const commands = helpCommands(help)
  const options = parserOptions(read('scripts/grafana.mjs'))
  assert.ok(commands.includes('share') && commands.includes('help') && options.includes('share') && options.includes('token-file'), `${commands} ${options}`)
  const docs = userDocs()
  // presence: commands and flags the check reads
  assert.ok(Object.values(docs).join('\n').match(/node scripts\/grafana\.mjs \w+/g).length > 20)
  const choices = choicesOf(help)
  assert.deepEqual(stackWrong(docs, commands, options, NOT_ITS, choices), [])
  // presence: the words of each flag that takes a few, read from the help
  assert.deepEqual([choices.identity, choices.machine, choices.gpu, choices.stores], [['keep', 'drop'], ['on', 'off'], ['on', 'off'], ['on', 'off']])
  // planted: a word a flag does not take, in a command's code and alone, and one read as the script's
  const choice = (file, from, to) => stackWrong(with1(docs, file, t => swap(t, from, to)), commands, options, NOT_ITS, choices)
  assert.deepEqual(choice(RUNBOOK, '`--identity keep` lets', '`--identity kept` lets'), [`${RUNBOOK}: --identity takes keep or drop, not kept: --identity kept`])
  assert.deepEqual(choice(RUNBOOK, '`node scripts/grafana.mjs start --stores off --to <endpoint>', '`node scripts/grafana.mjs start --stores none --to <endpoint>').length, 1)
  // valid: a value given with =, a placeholder, the help's own form
  assert.deepEqual(choice(RUNBOOK, '`--identity keep` lets', '`--identity=drop` lets'), [])
  assert.deepEqual(choice(RUNBOOK, '`--identity keep` lets', '`--identity keep|drop` lets'), [])
  // the flags of NOT_ITS: none is the parser's, each is named alone in a person's docs, and without
  // the list each is a wrong flag
  const all = Object.values(docs).join('\n')
  for (const flag of Object.keys(NOT_ITS)) {
    assert.ok(!options.includes(flag), `--${flag} is the parser's: take it out of NOT_ITS`)
    assert.ok(all.includes(`\`--${flag}\``), `--${flag} is in no doc: take it out of NOT_ITS`)
  }
  assert.deepEqual(stackWrong(docs, commands, options, {}).map(x => x.replace(/: [^:]*$/, '')).sort(), ['SECURITY.md: --disable-reporting is no flag of the command', 'docs/development.md: --no-pictures is no flag of the command', 'docs/grafana.md: --cloud-token is no flag of the command', 'docs/grafana.md: --disable-reporting is no flag of the command', 'docs/grafana.md: --omit-manager-fields is no flag of the command', 'docs/grafana.md: --token is no flag of the command'])
  const plant = (file, from, to) => stackWrong(with1(docs, file, t => swap(t, from, to)), commands, options)
  // planted: a command that is none, a flag that is none in each kind of code, a flag no longer taken
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`node scripts/grafana.mjs stat` now says'), [`${RUNBOOK}: node scripts/grafana.mjs stat: no such command`])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`start --sharing usage` stops'), [`${RUNBOOK}: --sharing is no flag of the command: start --sharing usage`])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`--sharing usage` stops'), [`${RUNBOOK}: --sharing is no flag of the command: --sharing usage`])
  assert.deepEqual(plant('docs/grafana.md', 'node scripts/grafana.mjs share none ', 'node scripts/grafana.mjs share --nothing '), ['docs/grafana.md: --nothing is no flag of the command: node scripts/grafana.mjs share --nothing'])
  assert.deepEqual(stackWrong(docs, commands, options.filter(o => o !== 'local')).length > 0, true)
  // a flag alone in a doc other than the README and the runbook, a listed other tool's flag after the script
  assert.deepEqual(plant('docs/grafana.md', '`--machine on` brings it back', '`--machines on` brings it back'), ['docs/grafana.md: --machines is no flag of the command: --machines on'])
  assert.deepEqual(plant('docs/grafana.md', '(`--disable-reporting`)', '(`node scripts/grafana.mjs start --disable-reporting`)'), ['docs/grafana.md: --disable-reporting is no flag of the command: node scripts/grafana.mjs start --disable-reporting'])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`node scripts/grafana.mjs --helps` now says'), [`${RUNBOOK}: node scripts/grafana.mjs --helps: no such command`, `${RUNBOOK}: --helps is no flag of the command: node scripts/grafana.mjs --helps`])
  // valid: a flag with its value after =, --help, a flag in a shell comment, another tool's flag
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`start --share=usage,sessions` stops'), [])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`status --help` stops'), [])
  assert.deepEqual(plant('docs/grafana.md', '# sends nothing, keeps the remote', '# sends nothing; --everything is not a flag'), [])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`docker compose --no-such` stops'), [])
  // valid: the help asked for with --help or -h as the word after the script
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`node scripts/grafana.mjs --help` now says'), [])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`node scripts/grafana.mjs -h` now says'), [])
  // the command as npm link names it (the help's `skyggn <what>`), and a command after skyggn read as the script's,
  // inline, in a block indented under a list item, and with two spaces before it
  assert.ok(codeParts(docs['README.md']).includes(readmePins.STACK.setup))
  const linked = code => stackWrong(with1(docs, 'README.md', t => `${t}\nAfter npm link, run it as \`${code}\` from any folder.\n`), commands, options)
  assert.deepEqual(linked('skyggn <what>'), [])
  assert.deepEqual(linked('skyggn stat'), ['README.md: skyggn stat: no such command'])
  assert.deepEqual(linked('skyggn setup --sharing'), ['README.md: --sharing is no flag of the command: skyggn setup --sharing'])
  assert.deepEqual(plant('README.md', '   node scripts/grafana.mjs setup\n', '   skyggn stat\n'), ['README.md: skyggn stat: no such command'])
  assert.deepEqual(plant('README.md', '   node scripts/grafana.mjs setup\n', '   skyggn setup --sharing\n'), ['README.md: --sharing is no flag of the command: skyggn setup --sharing'])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`skyggn  stat` now says'), [`${RUNBOOK}: skyggn stat: no such command`])
  // a command after a prompt's `$ `, `&& `, `|| `, `; ` or `| `, inline and in a block's line, is read as one too
  for (const lead of ['$ ', 'cd ~/tools/skyggn && ', 'false || ', 'echo x; ', 'echo y | ']) {
    assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', `\`${lead}skyggn stat\` now says`), [`${RUNBOOK}: skyggn stat: no such command`], lead)
  }
  // and after leading assignments, sudo or npx, inside brackets or `$(`, or after `;` or `&&` with no space
  for (const lead of ['SKYGGN_GRAFANA_OFFSET=10000 ', 'A=1 B= ', 'sudo ', 'npx ', 'sudo SKYGGN_GRAFANA_OFFSET=10000 ', '(', 'echo $(', 'echo x;', 'x&&', '$ npx ']) {
    assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', `\`${lead}skyggn stat${lead.includes('(') ? ')' : ''}\` now says`), [`${RUNBOOK}: skyggn stat: no such command`], lead)
  }
  assert.deepEqual(plant('README.md', '   node scripts/grafana.mjs setup\n', '   SKYGGN_GRAFANA_OFFSET=10000 skyggn setup --sharing\n'), ['README.md: --sharing is no flag of the command: skyggn setup --sharing'])
  assert.deepEqual(plant('README.md', '   node scripts/grafana.mjs setup\n', '   cd ~/tools/skyggn && skyggn stat\n'), ['README.md: skyggn stat: no such command'])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`cd ~/tools/skyggn && skyggn setup --sharing` now says'), [`${RUNBOOK}: --sharing is no flag of the command: skyggn setup --sharing`])
  // valid: a command of the help after them, and skyggn inside a word or a path after them
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`$ skyggn status --json` now says'), [])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`cd ~/tools/skyggn && skyggn status` now says'), [])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`grep x settings.json | grep pluginConfigs.skyggn` now says'), [])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`echo ◈ skyggn; echo /skyggn off` now says'), [])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`$ skyggn is off in this thread` now says'), [])
  for (const lead of ['SKYGGN_GRAFANA_OFFSET=10000 ', 'sudo ', 'npx ', '(', 'echo $(', 'echo x;', 'x&&']) {
    assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', `\`${lead}skyggn status --json${lead.includes('(') ? ')' : ''}\` now says`), [], lead)
  }
  // valid: a command and its flags after skyggn, the help, the mod's own lines quoted, skyggn inside other code
  for (const valid of ['skyggn status --json', 'skyggn --help', 'skyggn is off in this thread', 'skyggn on again.']) assert.deepEqual(linked(valid), [], valid)
  assert.ok(readmePins.STACK.quoted.every(q => docs['README.md'].includes(q)) && runbookPins.STACK.quoted.every(q => docs[RUNBOOK].includes(q)))
})

// --- the groups ---

// Every list of groups in the docs' code (after share or --share, or a list of names joined by
// commas) is the contract's groups, each once, each with the groups it needs; or none.
function groupsWrong(docs, contract) {
  const out = []
  const names = groupsOf(contract).map(g => g.name)
  for (const [f, text] of Object.entries(docs)) {
    for (const part of codeParts(text)) {
      const lists = [...part.matchAll(/(?:--share[= ]|(?<![\w-])share )([\w,]+)/g)].map(m => m[1])
      if (/^[a-z]+(?:,[a-z]+)+$/.test(part)) lists.push(part)
      for (const list of lists.filter(l => l !== 'none')) {
        const items = list.split(',')
        for (const g of items) {
          if (!names.includes(g)) out.push(`${f}: ${g} is no group: ${part}`)
          else if (items.filter(x => x === g).length > 1) out.push(`${f}: ${g} twice: ${part}`)
          for (const n of contract.needs?.[g] ?? []) if (!items.includes(n)) out.push(`${f}: ${g} without ${n}, which it needs: ${part}`)
        }
      }
    }
  }
  return [...new Set(out)]
}

test('every list of groups the docs give is of the contract\'s groups, each once and with what it needs', () => {
  const contract = readContract(ROOT)
  const docs = userDocs()
  assert.ok(codeParts(docs[RUNBOOK]).includes(runbookPins.GROUPS_LIST))
  assert.deepEqual(groupsWrong(docs, contract), [])
  const plant = (file, from, to) => groupsWrong(with1(docs, file, t => swap(t, from, to)), contract)
  assert.deepEqual(plant(RUNBOOK, '`usage,sessions,requests,agents,tools`', '`usage,sessions,requests,everything`'), [`${RUNBOOK}: everything is no group: usage,sessions,requests,everything`])
  assert.deepEqual(plant(RUNBOOK, '`usage,sessions,requests,agents,tools`', '`usage,requests`'), [`${RUNBOOK}: usage without sessions, which it needs: usage,requests`])
  assert.deepEqual(plant(RUNBOOK, '`usage,sessions,requests,agents,tools`', '`tools,sessions,tools`'), [`${RUNBOOK}: tools twice: tools,sessions,tools`])
  assert.deepEqual(plant('docs/grafana.md', 'share usage,sessions,requests ', 'share usage,sessions,costs '), ['docs/grafana.md: costs is no group: node scripts/grafana.mjs share usage,sessions,costs  # sets it; the collector alone restarts'])
  // valid: none, a list after --share=, a list in a code block
  assert.deepEqual(plant(RUNBOOK, '`usage,sessions,requests,agents,tools`', '`share none`'), [])
  assert.deepEqual(plant(RUNBOOK, '`usage,sessions,requests,agents,tools`', '`start --share=usage,sessions`'), [])
})

// --- links and pointers ---

// A heading's anchor as GitHub makes it: the words, lower case, marks and code ticks out, spaces as dashes.
const slug = heading => heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
function anchorsOf(text) {
  const seen = new Map()
  return text.replace(/^```[\s\S]*?^```$/gm, '').split('\n').filter(l => /^#{1,6} /.test(l)).map(l => {
    const s = slug(l.replace(/^#+ /, ''))
    const n = seen.get(s) ?? 0
    seen.set(s, n + 1)
    return n ? `${s}-${n}` : s
  })
}
// A markdown link's target, with or without a title after it: [text](target "title").
const LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
// A file of raw HTML in the markdown, `src="…"` or `srcset="…"` (each candidate's address, its size after a space dropped).
const HTML_SRC = /\s(?:src|srcset)="([^"]*)"/g
const sourcesOf = text => [...text.matchAll(HTML_SRC)].flatMap(m => m[1].split(',').map(c => c.trim().split(/\s+/)[0]).filter(Boolean))
// A file of the repository there by its exact case, on a disk that folds case too.
const thereAsNamed = to => existsSync(join(ROOT, to)) && readdirSync(join(ROOT, dirname(to))).includes(basename(to))
// Every relative link, every file a page's raw HTML draws, and every anchor, in the markdown given resolves: `files`
// maps a path to its text.
function linksWrong(files) {
  const out = []
  for (const [f, text] of Object.entries(files)) {
    if (!f.endsWith('.md')) continue
    const prose = text.replace(/^```[\s\S]*?^```$/gm, '').replace(/`[^`\n]*`/g, '')
    for (const target of [...[...prose.matchAll(LINK)].map(m => m[1]), ...sourcesOf(prose)]) {
      if (/^(?:https?|mailto):/.test(target)) continue
      const [path, anchor] = target.split('#')
      const to = path ? normalize(join(dirname(f), path)) : f
      const body = files[to] ?? (thereAsNamed(to) ? (to.endsWith('.md') ? read(to) : '') : null)
      if (body === null) out.push(`${f}: no file ${target}`)
      else if (anchor !== undefined && !anchorsOf(body).includes(anchor)) out.push(`${f}: no heading ${target}`)
    }
  }
  return out
}
const SKIP = new Set(['node_modules', '.ci', '.git', 'types'])
const NOT_SHIPPED = ['tests/visual/references', 'scripts/specs']
// The files that ship, as text: every file but the engine's types, the reference pictures, the specs
// (which name files as what they check), a link, and any file that holds a zero byte.
function shippedTexts() {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name)
    const rel = relative(ROOT, p)
    if (SKIP.has(e.name) || NOT_SHIPPED.includes(rel) || e.isSymbolicLink()) return []
    return e.isDirectory() ? walk(p) : [rel]
  })
  return Object.fromEntries(walk(ROOT).flatMap(f => {
    const buf = readFileSync(join(ROOT, f))
    return buf.includes(0) ? [] : [[f, buf.toString('utf8')]]
  }))
}

test('every relative link and anchor in the markdown that ships resolves', () => {
  const files = shippedTexts()
  const md = Object.fromEntries(Object.entries(files).filter(([f]) => f.endsWith('.md')))
  assert.ok(md['README.md'] && md[RUNBOOK] && md['docs/agents/collector.md'])
  // the README links each page's known limits and, in Tested builds, the page of what is still to do
  for (const to of readmePins.LINKS.limits) assert.ok(md['README.md'].includes(`](${to})`), to)
  assert.ok(md['README.md'].includes(readmePins.LINKS.picture) && md['docs/guide.md'].includes(guidePins.LINKS.off))
  // the mark: the dark lockup for a dark page, the light one as the img's own src, named skyggn
  for (const m of readmePins.LINKS.mark) assert.ok(md['README.md'].includes(m), m)
  // the levels: the dark picture for a dark page, the light one as the img's own src
  for (const m of readmePins.LINKS.levels) assert.ok(md['README.md'].includes(m), m)
  // the dashboards' runbook is read, and linked from the README's list and from Changing a dashboard
  assert.ok(md['docs/dashboards.md'].includes(dashboardsPins.LINKS.shared))
  assert.ok(md['README.md'].includes(readmePins.LINKS.dashboards) && sectionOf(md['docs/grafana.md'], grafanaPins.LINKS.changing).includes(grafanaPins.LINKS.dashboards))
  assert.deepEqual(linksWrong(md), [])
  const plant = (file, from, to) => linksWrong(with1(md, file, t => swap(t, from, to)))
  // each link in the shipped markdown to a heading of a page, as the link check words its failure once the heading is gone
  const linksTo = (page, anchor) => Object.entries(md).flatMap(([f, t]) => [...t.replace(/^```[\s\S]*?^```$/gm, '').replace(/`[^`\n]*`/g, '').matchAll(LINK)]
    .map(m => m[1]).filter(to => to.endsWith(`#${anchor}`) && (to.startsWith('#') ? f === page : normalize(join(dirname(f), to.split('#')[0])) === page)).map(to => `${f}: no heading ${to}`))
  // planted: a heading renamed (every link to it fails, the runbook's among them), an anchor misspelled, a file
  // misspelled, a picture moved
  const toCloud = linksTo('docs/grafana.md', 'the-dashboards-in-grafana-cloud')
  assert.ok(toCloud.includes(`${RUNBOOK}: no heading grafana.md#the-dashboards-in-grafana-cloud`), toCloud.join())
  assert.deepEqual(plant('docs/grafana.md', '### The dashboards in Grafana Cloud', '### Importing the dashboards').sort(), toCloud.sort())
  assert.deepEqual(plant('README.md', '(docs/guide.md#off-in-one-thread)', '(docs/guide.md#off-in-a-thread)'), ['README.md: no heading docs/guide.md#off-in-a-thread'])
  assert.deepEqual(plant('README.md', '(docs/runbook.md): from nothing', '(docs/run-book.md): from nothing'), ['README.md: no file docs/run-book.md'])
  assert.deepEqual(plant('README.md', '](docs/images/mixed.png)', '](images/mixed.png)'), ['README.md: no file images/mixed.png'])
  // a file the raw HTML draws misspelled, or named in another case, as a srcset and as an img's src
  assert.deepEqual(plant('README.md', 'srcset="docs/images/skyggn-lockup-dark.svg"', 'srcset="docs/images/skyggn-lockup-drak.svg"'), ['README.md: no file docs/images/skyggn-lockup-drak.svg'])
  assert.deepEqual(plant('README.md', 'srcset="docs/images/skyggn-lockup-dark.svg"', 'srcset="docs/images/Skyggn-lockup-dark.svg 2x"'), ['README.md: no file docs/images/Skyggn-lockup-dark.svg'])
  assert.deepEqual(plant('README.md', 'src="docs/images/skyggn-lockup-light.svg"', 'src="images/skyggn-lockup-light.svg"'), ['README.md: no file images/skyggn-lockup-light.svg'])
  assert.deepEqual(plant('README.md', 'srcset="docs/images/skyggn-levels-dark.svg"', 'srcset="docs/images/skyggn-level-dark.svg"'), ['README.md: no file docs/images/skyggn-level-dark.svg'])
  assert.deepEqual(plant('README.md', 'src="docs/images/skyggn-levels-light.svg"', 'src="docs/images/skyggn-levels.svg"'), ['README.md: no file docs/images/skyggn-levels.svg'])
  // a link to a file that is not there
  assert.deepEqual(plant('README.md', '- Known limits: [the mod', '- [What is not done](NOTES.md).\n- Known limits: [the mod'), ['README.md: no file NOTES.md'])
  // every link to the mod's known limits fails with it: the pages that must link it (the README's redirect and its line
  // of known limits, SECURITY.md's redirect, the runbook's troubleshooting, the guide's address items and the stack's
  // Known limits) and any other page's
  const toLimits = linksTo('docs/guide.md', 'known-limits')
  for (const f of ['README.md', 'SECURITY.md', RUNBOOK, 'docs/guide.md', 'docs/grafana.md']) assert.ok(toLimits.some(x => x.startsWith(`${f}: `)), f)
  assert.ok(toLimits.filter(x => x.startsWith('README.md: ')).length >= 2)
  assert.deepEqual(plant('docs/guide.md', '\n## Known limits\n', '\n## Limits\n').sort(), toLimits.sort())
  assert.deepEqual(plant(RUNBOOK, '[What leaves this machine](what-leaves.md) says', '[What leaves this machine](what-leave.md "the page") says'), [`${RUNBOOK}: no file what-leave.md`])
  assert.deepEqual(plant('docs/grafana.md', "[Working on the dashboards' Go](dashboards.md)", "[Working on the dashboards' Go](dashboard.md)"), ['docs/grafana.md: no file dashboard.md'])
  assert.deepEqual(plant('docs/dashboards.md', '### Add a query text two dashboards share', '### Share a query text'), ['docs/dashboards.md: no heading #add-a-query-text-two-dashboards-share'])
  // valid: a heading with code ticks, a second heading of one name, a link inside code
  assert.deepEqual(plant(RUNBOOK, '(grafana.md#the-dashboards)', '(grafana.md#what-on-and-off-change)'), [])
  assert.deepEqual(linksWrong({ 'docs/a.md': '## Steps\n\n## Steps\n\n[the second](#steps-1), `[not a link](#none)`\n' }), [])
  assert.deepEqual(plant(RUNBOOK, '[What leaves this machine](what-leaves.md) says', '[What leaves this machine](what-leaves.md "the page") says'), [])
  assert.deepEqual(linksWrong({ 'docs/a.md': '## Steps\n\n[the third](#steps-2)\n' }), ['docs/a.md: no heading #steps-2'])
  // valid: an address out, a src in code
  assert.deepEqual(linksWrong({ 'docs/a.md': '<img src="https://example.com/a.svg">\n\n`<img src="none.svg">`\n' }), [])
})

// What an svg the README draws holds: the lockups outlines alone, so they run nothing, fetch nothing and draw in no face
// of the viewer's. Each refused thing with its name. The levels' pictures, which a doc-tables block gives, hold words as
// text, and only the elements LEVELS_DRAWN names: every other refusal holds for them too.
const SVG_REFUSED = [[/<script\b/i, 'a script'], [/<image\b/i, 'an image'], [/<text\b/i, 'text'], [/<foreignObject\b/i, 'a foreignObject'],
  [/<style\b/i, 'a style element'], [/[\s:]href\s*=/i, 'an href'], [/\sstyle\s*=/i, 'a style attribute'], [/\son[a-z]+\s*=/i, 'an on… attribute'],
  [/http(?!:\/\/www\.w3\.org\/2000\/svg")/i, 'an address but the svg namespace']]
// The levels pictures' elements, each with the attributes it may carry: no opacity, filter, mask, clip-path or
// transform anywhere, and fill-opacity on a step's rect alone, so the legibility check in doc-tables.spec.mjs reads every
// color and opacity a word is drawn in. Each fill and stroke is a #rrggbb color, but a path's fill, which is none: a path
// draws lines alone. Each font size is a bare number (a size with a unit draws at what no check works out). And where
// each thing is drawn (placesWrong): every word inside the picture, none over another, no rect drawn over words before
// it and no path's line over any.
const LEVELS_DRAWN = {
  svg: ['xmlns', 'viewBox', 'width', 'height', 'role', 'aria-label'], title: [], rect: ['x', 'y', 'width', 'height', 'fill', 'fill-opacity'],
  path: ['d', 'fill', 'stroke', 'stroke-width', 'stroke-opacity'], text: ['x', 'y', 'font-family', 'font-size', 'font-weight', 'fill'], tspan: ['font-family', 'font-size', 'font-weight', 'fill'],
}
// Each start tag of an svg: its element and its attributes by name; rest is what is left that is no name="value".
const tagsOf = text => [...text.matchAll(/<([a-zA-Z][\w:-]*)([^>]*)>/g)].map(([, el, inside]) => {
  const attrs = [...inside.matchAll(/\s([^\s=/>"']+)="([^"]*)"/g)].map(m => [m[1], m[2]])
  return { el, attrs, rest: inside.replace(/\s([^\s=/>"']+)="([^"]*)"/g, '').replace(/\/$/, '').trim() }
})
function svgWrong(f, text, words = false) {
  const out = SVG_REFUSED.filter(([re, what]) => !(words && what === 'text') && re.test(text)).map(([, what]) => `${f}: ${what}`)
  if (!words) return out
  for (const el of new Set([...text.matchAll(/<([a-zA-Z][\w:-]*)/g)].map(m => m[1]))) if (!LEVELS_DRAWN[el]) out.push(`${f}: the element <${el}>`)
  for (const { el, attrs, rest } of tagsOf(text)) {
    if (!LEVELS_DRAWN[el]) continue
    if (rest) out.push(`${f}: <${el}> holds what is no name="value": ${rest}`)
    for (const [name, value] of attrs) {
      if (!LEVELS_DRAWN[el].includes(name)) out.push(`${f}: the attribute ${name} on <${el}>`)
      else if (el === 'path' && name === 'fill' ? value !== 'none' : (name === 'fill' || name === 'stroke') && !/^#[0-9a-f]{6}$/i.test(value)) out.push(`${f}: ${name}="${value}" on <${el}>`)
      else if (name === 'font-size' && !/^\d+(?:\.\d+)?$/.test(value)) out.push(`${f}: font-size="${value}" on <${el}>, which is no bare number`)
    }
    if (el === 'path' && !attrs.some(([name]) => name === 'fill')) out.push(`${f}: a <path> with no fill="none", which fills it black`)
  }
  return [...out, ...placesWrong(f, text)]
}
// Where a levels picture draws each thing, in the order it draws them: each <text>'s box (from x to x plus its width as
// reach-levels measures it, from its size above y to a quarter of it below), each rect's box, and each path's lines
// (M, H, V and Z alone, as wide as its stroke). Each text box must lie inside the viewBox and over no other; a rect drawn
// after a text must not cover it, and no path's line may cross a text. Each with its words.
function placesWrong(f, text) {
  const out = []
  const view = text.match(/<svg\b[^>]*\sviewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/)
  if (!view) return [`${f}: no viewBox of the form "0 0 width height"`]
  const [W, H] = [Number(view[1]), Number(view[2])]
  const attr = (inside, name) => inside.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
  // an attribute's number, SVG's own default where it is left out (0 for a place, 16 for a size); a font size that is no
  // number is told above
  const num = (inside, name, el) => {
    const v = attr(inside, name)
    if (v === undefined) return name === 'font-size' ? 16 : 0
    if (!/^-?\d+(?:\.\d+)?$/.test(v)) { if (name !== 'font-size') out.push(`${f}: <${el}> has ${name}="${v}", which is no number`); return NaN }
    return Number(v)
  }
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
  const words = s => s.replace(/<[^>]+>/g, '').replace(/&#160;/g, ' ').replace(/&(?:amp|lt|gt|quot);/g, 'x')
  const texts = []
  for (const m of text.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>|<(rect|path)\b([^>]*?)\/?>/g)) {
    if (m[1] !== undefined) {
      // its width: each run at its size, code (a tspan in the mono face) measured as code
      const size0 = num(m[1], 'font-size', 'text')
      const stack = [{ size: size0, mono: /monospace/.test(attr(m[1], 'font-family') ?? '') }]
      let width = 0
      for (const [token, inside] of m[2].matchAll(/<tspan\b([^>]*)>|<\/tspan>|[^<]+/g)) {
        if (token.startsWith('<tspan')) stack.push({ size: attr(inside, 'font-size') === undefined ? stack.at(-1).size : num(inside, 'font-size', 'tspan'), mono: attr(inside, 'font-family') === undefined ? stack.at(-1).mono : /monospace/.test(attr(inside, 'font-family')) })
        else if (token === '</tspan>') stack.pop()
        else { const run = words(token); width += reachLevels.widthOf(stack.at(-1).mono ? `\`${run}\`` : run, stack.at(-1).size) }
      }
      const [x, y] = [num(m[1], 'x', 'text'), num(m[1], 'y', 'text')]
      const size = Math.max(...[size0, ...[...m[2].matchAll(/<tspan\b[^>]*\sfont-size="(\d+(?:\.\d+)?)"/g)].map(s => Number(s[1]))])
      const said = words(m[2])
      const box = [x, y - size, x + width, y + size / 4]
      if (box.some(Number.isNaN)) continue
      if (box[0] < 0 || box[1] < 0 || box[2] > W || box[3] > H) out.push(`${f}: "${said}" is drawn past the picture's edge (${box.map(v => Math.round(v)).join(' ')}, in 0 0 ${W} ${H})`)
      for (const o of texts) if (meet(box, o.box)) out.push(`${f}: "${said}" is drawn over "${o.said}"`)
      texts.push({ box, said })
    } else if (m[3] === 'rect') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(k => num(m[4], k, 'rect'))
      for (const o of texts) if (meet([x, y, x + w, y + h], o.box)) out.push(`${f}: a <rect> drawn after "${o.said}" covers it`)
    } else {
      // (a stroke width with a unit is told here, and its lines then go unread)
      const half = (attr(m[4], 'stroke-width') === undefined ? 1 : num(m[4], 'stroke-width', 'path')) / 2
      const d = attr(m[4], 'd') ?? ''
      if (!/^(?:\s*(?:M\s*-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?|[HV]\s*-?\d+(?:\.\d+)?|Z))+\s*$/.test(d)) { out.push(`${f}: a <path> drawn with more than M, H, V and Z: ${d}`); continue }
      let at = [0, 0]
      let start = at
      for (const [, c, a, b] of d.matchAll(/([MHVZ])\s*(-?\d+(?:\.\d+)?)?[\s,]*(-?\d+(?:\.\d+)?)?/g)) {
        const to = c === 'M' ? [Number(a), Number(b)] : c === 'H' ? [Number(a), at[1]] : c === 'V' ? [at[0], Number(a)] : start
        if (c === 'M') start = to
        else {
          const line = [Math.min(at[0], to[0]) - half, Math.min(at[1], to[1]) - half, Math.max(at[0], to[0]) + half, Math.max(at[1], to[1]) + half]
          for (const o of texts) if (meet(line, o.box)) out.push(`${f}: a <path>'s line crosses "${o.said}"`)
        }
        at = to
      }
    }
  }
  return [...new Set(out)]
}

test('the svg files the README draws are the two lockups, which hold outlines alone, and the two levels pictures its block draws, which hold text and plain shapes alone', () => {
  const readme = read('README.md')
  const drawn = [...new Set(sourcesOf(readme).filter(s => s.endsWith('.svg')))].sort()
  const lockups = [...new Set(sourcesOf(readmePins.LINKS.mark.join(' ')))].sort()
  const levels = Object.keys(filesOf(ROOT)).sort()
  assert.deepEqual(drawn, [...lockups, ...levels].sort())
  assert.equal(levels.length, 2)
  // the levels pictures are drawn from inside the block that gives them, the lockups outside every block
  const inBlock = text => markersOf(text).blocks.flatMap(b => text.split('\n').slice(b.start, b.end + 1)).join('\n')
  assert.deepEqual([...new Set(sourcesOf(inBlock(readme)).filter(s => s.endsWith('.svg')))].sort(), levels)
  assert.deepEqual([...new Set(sourcesOf(handOf(readme)).filter(s => s.endsWith('.svg')))].sort(), lockups)
  for (const f of lockups) assert.deepEqual(svgWrong(f, read(f)), [], f)
  for (const f of levels) {
    assert.deepEqual(svgWrong(f, read(f), true), [], f)
    assert.match(read(f), /<text\b/, f)
  }
  // planted in the dark lockup: a script, a picture fetched from an address, words in a face, a style and a handler, a
  // part used by its address
  const [dark] = lockups
  const plant = (from, to) => svgWrong(dark, swap(read(dark), from, to))
  assert.deepEqual(plant('<defs>', '<script>alert(1)</script><defs>'), [`${dark}: a script`])
  assert.deepEqual(plant('<defs>', '<image href="https://example.com/a.png"/><defs>'), [`${dark}: an image`, `${dark}: an href`, `${dark}: an address but the svg namespace`])
  assert.deepEqual(plant('<defs>', '<text x="0" y="20">skyggn</text><defs>'), [`${dark}: text`])
  assert.deepEqual(plant('<svg ', '<svg style="font-family: serif" onload="go()" '), [`${dark}: a style attribute`, `${dark}: an on… attribute`])
  assert.deepEqual(plant('<defs>', '<defs><use xlink:href="#above-a"/>'), [`${dark}: an href`])
  // planted in the dark levels picture: a script, a picture from an address, a style element, a link, a group, a handler
  const levelsDark = levels.find(f => f.includes('dark'))
  const plantLevels = to => svgWrong(levelsDark, swap(read(levelsDark), '</svg>', `${to}</svg>`), true)
  assert.deepEqual(plantLevels('<script>alert(1)</script>'), [`${levelsDark}: a script`, `${levelsDark}: the element <script>`])
  assert.deepEqual(plantLevels('<image href="https://example.com/a.png"/>'), [`${levelsDark}: an image`, `${levelsDark}: an href`, `${levelsDark}: an address but the svg namespace`, `${levelsDark}: the element <image>`])
  assert.deepEqual(plantLevels('<style>text { font-family: x }</style>'), [`${levelsDark}: a style element`, `${levelsDark}: the element <style>`])
  // (a text with no place draws at 0 0, its words above the picture's top edge)
  const above = `${levelsDark}: "x" is drawn past the picture's edge (0 -16 10 4, in 0 0 ${reachLevels.W} ${read(levelsDark).match(/ height="(\d+)"/)[1]})`
  assert.deepEqual(plantLevels('<a><text>x</text></a>'), [`${levelsDark}: the element <a>`, above])
  assert.deepEqual(plantLevels('<g><rect width="1" height="1"/></g>'), [`${levelsDark}: the element <g>`])
  assert.deepEqual(plantLevels('<text onclick="go()">x</text>'), [`${levelsDark}: an on… attribute`, `${levelsDark}: the attribute onclick on <text>`, above])
  // planted: a word faded, a rect's opacity, a transform, a filter, a fill that is no color, an attribute in single quotes
  const words = read(levelsDark).match(/<text\b[^>]*>you do<\/text>/)[0]
  // (the first step's label alone)
  const plantText = to => svgWrong(levelsDark, read(levelsDark).replace(words, () => to), true)
  assert.deepEqual(plantText(words.replace('<text ', '<text opacity="0.3" ')), [`${levelsDark}: the attribute opacity on <text>`])
  assert.deepEqual(plantText(words.replace('<text ', '<text fill-opacity="0.3" ')), [`${levelsDark}: the attribute fill-opacity on <text>`])
  assert.deepEqual(plantText(words.replace('<text ', '<text transform="scale(0.2)" ')), [`${levelsDark}: the attribute transform on <text>`])
  assert.deepEqual(plantText(words.replace('<text ', '<text filter="blur" ')), [`${levelsDark}: the attribute filter on <text>`])
  assert.deepEqual(plantText(words.replace(/fill="#[0-9a-f]{6}"/, 'fill="transparent"')), [`${levelsDark}: fill="transparent" on <text>`])
  assert.deepEqual(plantText(words.replace('<text ', "<text opacity='0.3' ")), [`${levelsDark}: <text> holds what is no name="value": opacity='0.3'`])
  assert.deepEqual(plantLevels('<rect x="0" y="0" width="1" height="1" fill="#000000" opacity="0.5"/>'), [`${levelsDark}: the attribute opacity on <rect>`])
  // valid: the svg namespace alone; words and plain shapes in a levels picture
  assert.deepEqual(svgWrong('a.svg', '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'), [])
  const small = inside => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" width="100" height="40"><title>t</title>${inside}</svg>`
  assert.deepEqual(svgWrong('a.svg', small('<rect x="0" y="0" width="100" height="40" fill="#000000" fill-opacity="0.1"/><text x="2" y="20" font-size="10" fill="#000000">a<tspan font-size="10">b</tspan></text>'), true), [])
  assert.deepEqual(svgWrong('a.svg', small('<text x="2" y="20" font-size="10" fill="#000000">a</text><rect x="0" y="30" width="100" height="10" fill="#000000" fill-opacity="0.1"/><path d="M0 39H100" fill="none" stroke="#000000"/>'), true), [])
  // planted in a small picture: a size with a unit; a path that fills, or with no fill; words past the right edge, or
  // over other words; a rect drawn after words over them; a path's line, or a thick stroke, across words; a curve
  const one = '<text x="2" y="20" font-size="10" fill="#000000">words</text>'
  assert.deepEqual(svgWrong('a.svg', small(one.replace('font-size="10"', 'font-size="4px"')), true), ['a.svg: font-size="4px" on <text>, which is no bare number'])
  // (its outline crosses no words: what it fills is refused by its fill)
  assert.deepEqual(svgWrong('a.svg', small(`${one}<path d="M0 0H100V40H0Z" fill="#ffffff"/>`), true), ['a.svg: fill="#ffffff" on <path>'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}<path d="M0 39H100" stroke="#000000"/>`), true), ['a.svg: a <path> with no fill="none", which fills it black'])
  assert.deepEqual(svgWrong('a.svg', small(one.replace('x="2"', 'x="90"')), true), ['a.svg: "words" is drawn past the picture\'s edge (90 10 120 23, in 0 0 100 40)'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}${one.replace('words', 'other')}`), true), ['a.svg: "other" is drawn over "words"'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}<rect x="0" y="0" width="100" height="40" fill="#ffffff" fill-opacity="1"/>`), true), ['a.svg: a <rect> drawn after "words" covers it'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}<path d="M0 36H100" fill="none" stroke="#ffffff" stroke-width="40"/>`), true), ['a.svg: a <path>\'s line crosses "words"'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}<path d="M0 36L100 36" fill="none" stroke="#000000"/>`), true), ['a.svg: a <path> drawn with more than M, H, V and Z: M0 36L100 36'])
  assert.deepEqual(svgWrong('a.svg', small(`${one}<path d="M0 16H100" fill="none" stroke="#ffffff" stroke-width="40px"/>`), true), ['a.svg: <path> has stroke-width="40px", which is no number'])
})

// The pointers in a shipped file to the docs in words, not links: "README", or a page under docs/
// by its path, an agents' page among them (CLAUDE.md's to the agents' pages are the agent-docs
// spec's, which holds each to be there). Each is listed in the pins of the page it points at, with the file it is in, words of its
// line, the file it points at and words that file must hold (a heading where it names one): the text it points at. A pointer not
// listed fails, so a new one is said there with what it points at. A quoted heading right after a
// pointer, ("..."), must be a heading of that file.
const POINTERS = joined('pointers')
// Each pointer in the texts: its file, line, the file it names and the line's text. Markdown links
// are the link check's, and a page that names itself points nowhere.
function pointersIn(files) {
  const out = []
  for (const [f, text] of Object.entries(files)) {
    const body = f.endsWith('.md') ? text.replace(/\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (m, t, u) => (/^(?:https?|mailto):/.test(u) ? m : ' '.repeat(m.length))) : text
    body.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/(?<![\w/.-])(README(?:\.md)?|docs\/[\w/-]+\.md)(?![\w-])/g)) {
        const to = m[1].startsWith('README') ? 'README.md' : m[1]
        if (f === 'CLAUDE.md' && to.startsWith('docs/agents/')) continue
        if (to !== f) out.push({ file: f, line: i + 1, to, text: line, at: m.index + m[0].length })
      }
    })
  }
  return out
}
const holdsText = (text, holds) => (/^#+ /.test(holds) ? text.split('\n').includes(holds) : text.includes(holds))
function pointersWrong(files, list = POINTERS) {
  const out = []
  const found = pointersIn(files)
  const used = new Set()
  for (const p of found) {
    const e = list.find(x => x.file === p.file && p.text.includes(x.near) && (x.to === p.to || x.to === null))
    if (!e) { out.push(`${p.file}:${p.line}: a pointer to ${p.to} not listed here`); continue }
    used.add(e)
    if (e.to === null) continue
    const target = files[e.to]
    if (target === undefined) { out.push(`${p.file}:${p.line}: ${e.to} is not there`); continue }
    // a pointer to a numbered step of the runbook, (docs/runbook.md, N): what it points at stands in that step, or is its heading
    const step = e.to === RUNBOOK ? p.text.match(/\(docs\/runbook\.md, (\d+)\)/)?.[1] : undefined
    const inStep = step === undefined ? target : /^#+ /.test(e.holds) ? (e.holds.startsWith(`## ${step}. `) ? target : '') : (sectionOf(target, new RegExp(`^## ${step}\\. `)) ?? '')
    if (!holdsText(target, e.holds)) out.push(`${p.file}:${p.line}: ${e.to} does not hold ${e.holds}`)
    else if (!holdsText(inStep, e.holds)) out.push(`${p.file}:${p.line}: ${e.to} holds ${e.holds} outside step ${step}`)
    // a heading quoted right after the pointer
    const quoted = p.text.slice(p.at).match(/^[^.;:]{0,40}?\(\\?"([^"\\]+)\\?"\)/)?.[1]
    if (quoted && !target.split('\n').some(l => /^#{1,6} /.test(l) && l.replace(/^#+ /, '') === quoted)) out.push(`${p.file}:${p.line}: ${e.to} has no heading "${quoted}"`)
  }
  for (const e of list) if (!used.has(e)) out.push(`${e.file}: no pointer to ${e.to} near "${e.near}"`)
  return out
}

test('every pointer in words to README or a docs page names a file that holds what it points at, and a heading it quotes', () => {
  const files = shippedTexts()
  assert.ok(pointersIn(files).length >= POINTERS.length)
  assert.deepEqual(pointersWrong(files), [])
  const plant = (file, from, to) => pointersWrong(with1(files, file, t => swap(t, from, to)))
  // planted: a pointer left at the README, a quoted heading renamed in the file it names, the text
  // pointed at gone, a new pointer said nowhere here, the start dashboard's pointer at the README
  assert.deepEqual(plant('docs/agents/stack.md', 'the import by hand is in `docs/grafana.md` ("The dashboards in Grafana Cloud")', 'the import by hand is in the README ("The dashboards in Grafana Cloud")'),
    [`docs/agents/stack.md:${files['docs/agents/stack.md'].split('\n').findIndex(l => l.includes('the import by hand is in')) + 1}: a pointer to README.md not listed here`, 'docs/agents/stack.md: no pointer to docs/grafana.md near "the import by hand is in `docs/grafana.md`"'])
  const stackLine = files['docs/agents/stack.md'].split('\n').findIndex(l => l.includes('the import by hand is in')) + 1
  assert.deepEqual(plant('docs/agents/stack.md', '("The dashboards in Grafana Cloud")', '("Importing")'), [`docs/agents/stack.md:${stackLine}: docs/grafana.md has no heading "Importing"`])
  // the pointer to the dashboards' runbook: moved to a page that is none, and the section it names gone
  const recipes = POINTERS.filter(e => e.file === 'docs/agents/stack.md' && e.to === 'docs/dashboards.md' && e.holds === '### When a check fails')
  assert.equal(recipes.length, 1)
  const runbookLine = files['docs/agents/stack.md'].split('\n').findIndex(l => l.includes(recipes[0].near)) + 1
  assert.deepEqual(plant('docs/agents/stack.md', 'are in `docs/dashboards.md`', 'are in `docs/dashboard.md`'),
    [`docs/agents/stack.md:${runbookLine}: a pointer to docs/dashboard.md not listed here`, `docs/agents/stack.md: no pointer to docs/dashboards.md near "${recipes[0].near}"`])
  assert.deepEqual(plant('docs/dashboards.md', '### When a check fails', '### When it fails'), [`docs/agents/stack.md:${runbookLine}: docs/dashboards.md does not hold ### When a check fails`])
  const startLine = files['grafana/dashboards/start.json'].split('\n').findIndex(l => l.includes('of skyggn\'s repository')) + 1
  assert.deepEqual(plant('grafana/dashboards/start.json', '(\\"The dashboards in Grafana Cloud\\")', '(\\"Importing\\")'), [`grafana/dashboards/start.json:${startLine}: docs/grafana.md has no heading "Importing"`])
  // the known limits CLAUDE.md points at: a section renamed (the pointer read from the pins, so its words may change)
  const lineOf = (file, needle) => files[file].split('\n').findIndex(l => l.includes(needle)) + 1
  const limitsAt = (to, holds) => POINTERS.filter(e => e.file === 'CLAUDE.md' && e.to === to && e.holds === holds).map(e => lineOf('CLAUDE.md', e.near))
  const [guideLimits, grafanaLimits] = [limitsAt('docs/guide.md', '## Known limits'), limitsAt('docs/grafana.md', '### Known limits')]
  assert.ok(guideLimits.length === 1 && guideLimits[0] > 0 && grafanaLimits.length === 1 && grafanaLimits[0] > 0, `${guideLimits} ${grafanaLimits}`)
  assert.deepEqual(plant('docs/guide.md', '\n## Known limits\n', '\n## Limits\n').sort(), [`CLAUDE.md:${guideLimits[0]}: docs/guide.md does not hold ## Known limits`])
  // and the levels' cell that links them
  const levelsLimits = lineOf('scripts/lib/doc-tables/reach-levels.mjs', '([limits](docs/grafana.md#known-limits))')
  assert.deepEqual(plant('docs/grafana.md', '\n### Known limits\n', '\n### Limits\n'), [`CLAUDE.md:${grafanaLimits[0]}: docs/grafana.md does not hold ### Known limits`, `scripts/lib/doc-tables/reach-levels.mjs:${levelsLimits}: docs/grafana.md does not hold ### Known limits`])
  // planted: an agents' page that tells a person's page holds a race the guide does not list
  const paneLine = lineOf('docs/agents/pane.md', 'can still end with the menu and what stands apart')
  assert.deepEqual(plant('docs/agents/pane.md', 'can still end with the menu and what stands apart', 'can still end with the menu and what stands apart, as `docs/guide.md` ("Known limits") says'), [`docs/agents/pane.md:${paneLine}: a pointer to docs/guide.md not listed here`])
  assert.deepEqual(plant('docs/agents/engine.md', '\n## How the files under mod/hooks/ share state', '\nThe README says it too.\n\n## How the files under mod/hooks/ share state').map(x => x.replace(/:\d+:/, ':')), ['docs/agents/engine.md: a pointer to README.md not listed here'])
  assert.deepEqual(plant('grafana/dashboards/start.json', 'is in docs/grafana.md of skyggn\'s repository', 'is in the README of skyggn\'s repository'),
    [`grafana/dashboards/start.json:${startLine}: a pointer to README.md not listed here`, 'grafana/dashboards/start.json: no pointer to docs/grafana.md near "is in docs/grafana.md of skyggn\'s repository"'])
  // the same pointer in the Go that writes start.json: moved to the README, its quoted heading renamed
  const goLine = files['internal/dashboards/start.go'].split('\n').findIndex(l => l.includes('of skyggn\'s repository')) + 1
  assert.ok(goLine > 0)
  assert.deepEqual(plant('internal/dashboards/start.go', 'is in docs/grafana.md of skyggn\'s repository', 'is in the README of skyggn\'s repository'),
    [`internal/dashboards/start.go:${goLine}: a pointer to README.md not listed here`, 'internal/dashboards/start.go: no pointer to docs/grafana.md near "is in docs/grafana.md of skyggn\'s repository"'])
  assert.deepEqual(plant('internal/dashboards/start.go', '(\\"The dashboards in Grafana Cloud\\")', '(\\"Importing\\")'), [`internal/dashboards/start.go:${goLine}: docs/grafana.md has no heading "Importing"`])
  // an agents' page named by a person's doc: a page that is not there, a pointer moved to a page
  // that is none, the heading pointed at gone from the agents' page
  const rulesLine = lineOf('docs/grafana.md', 'The rest of the command\'s rules are in')
  const { 'docs/agents/collector.md': _gone, ...noCollector } = files
  // (its own pointers, listed here, go with it)
  assert.deepEqual(pointersWrong(noCollector).filter(x => !x.startsWith('docs/agents/collector.md: ')), [`docs/grafana.md:${rulesLine}: docs/agents/collector.md is not there`])
  assert.deepEqual(plant('docs/grafana.md', 'and in `docs/agents/collector.md`.', 'and in `docs/agents/rules.md`.'),
    [`docs/grafana.md:${rulesLine}: a pointer to docs/agents/rules.md not listed here`, 'docs/grafana.md: no pointer to docs/agents/collector.md near "The rest of the command\'s rules are in its help and in `docs/agents/collector.md`"'])
  assert.deepEqual(plant('docs/agents/collector.md', '\n## Its rules\n', '\n## The rules\n'), [`docs/grafana.md:${rulesLine}: docs/agents/collector.md does not hold ## Its rules`])
  // the pointer doctor's and setup's claude line gives: the next step it leads to gone from section 1
  const claudeLine = files['scripts/lib/grafana.mjs'].split('\n').findIndex(l => l.includes('reads its own (docs/runbook.md, 1)')) + 1
  assert.ok(claudeLine > 0)
  assert.deepEqual(plant(RUNBOOK, ', install Claude Code in the Linux side as on Ubuntu', ', see Claude Code\'s own pages'),
    [`scripts/lib/grafana.mjs:${claudeLine}: ${RUNBOOK} does not hold Where doctor's \`claude\` line says \`none in the Linux side\`, install Claude Code in the Linux side`])
  // planted: that sentence moved out of section 1, to section 8; a step's pointer whose heading moved to another number
  const moved = " Where doctor's `claude` line says `none in the Linux side`, install Claude Code in the Linux side as on Ubuntu, then run setup there."
  const away = with1(files, RUNBOOK, t => swap(swap(t, moved, ''), '\n## 9. Taking it down', `\n-${moved}\n\n## 9. Taking it down`))
  assert.deepEqual(pointersWrong(away), [`scripts/lib/grafana.mjs:${claudeLine}: ${RUNBOOK} holds Where doctor's \`claude\` line says \`none in the Linux side\`, install Claude Code in the Linux side outside step 1`])
  const third = POINTERS.map(e => (e.near === 'or add it by hand (docs/runbook.md, 2)' ? { ...e, near: 'or add it by hand (docs/runbook.md, 3)' } : e))
  const stepThree = pointersWrong(with1(files, 'scripts/lib/setup.mjs', t => t.replaceAll('or add it by hand (docs/runbook.md, 2)', 'or add it by hand (docs/runbook.md, 3)')), third)
  assert.ok(stepThree.length === 2 && stepThree.every(x => x.endsWith(`${RUNBOOK} holds ## 2. Install the mod outside step 3`)), stepThree.join('\n'))
  // valid: a link (the link check's), a page that names itself, a pointer worded another way around
  // its listed words, CLAUDE.md naming an agents' page (the agent-docs spec's)
  assert.deepEqual(plant('docs/agents/engine.md', '\n## How the files under mod/hooks/ share state', '\n[The README](../../README.md) says it too.\n\n## How the files under mod/hooks/ share state'), [])
  assert.deepEqual(plant(RUNBOOK, '# The runbook', '# The runbook (docs/runbook.md)'), [])
  assert.deepEqual(plant('docs/agents/stack.md', 'the import by hand is in `docs/grafana.md`', 'and the import by hand is in `docs/grafana.md`'), [])
  assert.deepEqual(plant('CLAUDE.md', '\n## Topic files\n', '\n## Topic files\n\nAlso see `docs/agents/usage.md`.\n'), [])
})

// --- WSL ---

// A person's docs name Windows, Ubuntu and macOS, and on Windows the Linux side, never WSL: the one mention is the key
// wsl.version on the page of what leaves. The command's refusal on Windows, which names WSL, is printed where it is met
// and quoted on no page. WSL with a number after it, and its name spelled out, count as WSL.
function wslWrong(docs) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    const t = f === 'docs/what-leaves.md' ? text.replaceAll(whatLeavesPins.WSL_KEY, '') : text
    t.split('\n').forEach((l, i) => { for (const m of l.matchAll(/\bwsl\d*\b|windows subsystem for linux/gi)) out.push(`${f}:${i + 1}: ${m[0]}`) })
  }
  return out
}

test('a person\'s docs name WSL only in the key wsl.version, the refusal on Windows quoted on no page', () => {
  const docs = userDocs()
  assert.equal(WINDOWS_LINE, 'on Windows, run this in the Linux side (WSL): it writes the settings of the Claude Code that runs there, and keeps the token file there; a Claude Code on the Windows side reads its own settings')
  assert.ok(docs['docs/what-leaves.md'].includes(whatLeavesPins.WSL_KEY))
  assert.deepEqual(wslWrong(docs), [])
  const plant = (file, from, to) => wslWrong(with1(docs, file, t => swap(t, from, to)))
  const lineOf = (file, needle) => docs[file].split('\n').findIndex(l => l.includes(needle)) + 1
  const guideLine = lineOf('docs/guide.md', 'Each Desktop thread keeps its own backdrop')
  const windowsLine = lineOf(RUNBOOK, 'run every command below there, as on Ubuntu')
  assert.ok(guideLine > 0 && windowsLine > 0)
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under WSL too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: WSL`])
  assert.deepEqual(plant(RUNBOOK, '- **Ubuntu:** Claude Code.', '- **Ubuntu:** Claude Code, or Ubuntu under wsl.').map(x => x.replace(/:\d+:/, ':')), [`${RUNBOOK}: wsl`])
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under WSL2 too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: WSL2`])
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under the Windows Subsystem for Linux too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: Windows Subsystem for Linux`])
  assert.deepEqual(plant(RUNBOOK, 'run every command below there, as on Ubuntu', 'run every command below there (WSL), as on Ubuntu'), [`${RUNBOOK}:${windowsLine}: WSL`])
  // planted: the printed refusal quoted, in the runbook's troubleshooting and on any other page
  assert.deepEqual(plant(RUNBOOK, '\n## 9. Taking it down\n', `\n- On Windows it says \`${WINDOWS_LINE}\`.\n\n## 9. Taking it down\n`), [`${RUNBOOK}:${lineOf(RUNBOOK, '## 9. Taking it down')}: WSL`])
  for (const page of USER) assert.ok(wslWrong(with1(docs, page, t => `${t}\nIt says \`${WINDOWS_LINE}\`.\n`)).some(m => m.startsWith(`${page}:`) && m.endsWith(': WSL')), page)
  assert.deepEqual(plant('docs/what-leaves.md', 'wsl.version', 'wsl.distro').length, 1)
  // valid: Windows, Ubuntu and macOS named as often as wanted; the Linux side without WSL
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'On Windows, Ubuntu and macOS, each Desktop thread in the Linux side keeps its own backdrop'), [])
})

// --- the take-down ---

// The take-down names every place the command writes: its cache, its data folder, the folder of its
// config file and token, and beside the settings file its copy and its mark ("if there", as only a
// settings file it made from nothing has one) and setup's copy; and under Docker, `reset --yes` after a `down -v` of
// every compose file, since that route also writes into the data folder.
function takeDownWrong(runbook, places) {
  const out = []
  const section = sectionOf(runbook, runbookPins.TAKE_DOWN.heading)
  if (section === null) return ['no section Taking it down']
  for (const p of [places.cache, places.data, places.configDir, places.copy, places.mark, places.setupCopy]) if (!section.includes(`\`${p}\``)) out.push(`${p} not named`)
  const flat = section.replace(/\s+/g, ' ')
  for (const k of runbookPins.TAKE_DOWN.keys) if (!flat.includes(k)) out.push(`${k} not said`)
  const mark = section.split(/(?<=\.)\s/).find(s => s.includes(places.mark)) ?? ''
  if (mark && !runbookPins.TAKE_DOWN.ifThere.test(mark)) out.push(`${places.mark} named without "if there"`)
  const docker = itemsOf(section).flatMap(i => i.split('\n')).find(l => /\bdown -v\b/.test(l))
  if (!docker) out.push('no down -v')
  else {
    for (const c of places.compose) if (!docker.includes(`-f grafana/${c}`)) out.push(`down -v without grafana/${c}`)
    if (!/\bdown -v\b[\s\S]*\breset --yes\b/.test(docker)) out.push('no reset --yes after down -v')
  }
  return out
}
// The places, from the command's own words: its default paths with ~ as the home, the two names it
// writes beside a settings file, read from its source (they are not exported), and setup's copy.
function placesOf(source) {
  const cfg = config({}, '~')
  const suffix = name => source.match(new RegExp(`^const ${name} = file => \`\\$\\{file\\}([^\`]+)\`$`, 'm'))?.[1]
  const [copy, mark] = [suffix('copyOf'), suffix('madeMark')]
  if (!copy || !mark) throw new Error('copyOf or madeMark not read')
  const settings = basename(cfg.settings)
  return {
    cache: cfg.cache, data: cfg.data, configDir: `${dirname(cfg.configFile)}/`, copy: `${settings}${copy}`, mark: `${settings}${mark}`, setupCopy: `${settings}${COPY_SUFFIX}`,
    compose: readdirSync(join(ROOT, 'grafana')).filter(f => /^docker-compose.*\.yml$/.test(f)).sort((a, b) => a.length - b.length),
  }
}

test('the take-down names every folder and file the command writes, and reset --yes after Docker\'s down -v', () => {
  const places = placesOf(read('scripts/grafana.mjs'))
  assert.deepEqual(places, {
    cache: '~/.cache/skyggn/grafana', data: '~/.local/share/skyggn/grafana', configDir: '~/.config/skyggn/',
    copy: 'settings.json.before-skyggn-grafana', mark: 'settings.json.made-by-skyggn-grafana', setupCopy: 'settings.json.before-skyggn-setup', compose: ['docker-compose.yml', 'docker-compose.alloy.yml'],
  })
  const runbook = read(RUNBOOK)
  assert.deepEqual(takeDownWrong(runbook, places), [])
  const plant = (from, to) => takeDownWrong(swap(runbook, from, to), places)
  assert.deepEqual(plant('natively the cache, `~/.cache/skyggn/grafana`, by hand; under', 'under'), ['~/.cache/skyggn/grafana not named'])
  assert.deepEqual(plant(' Then `node scripts/grafana.mjs reset --yes` deletes what `start` wrote into the data folder.', ''), ['no reset --yes after down -v'])
  assert.deepEqual(plant(', and its mark, `settings.json.made-by-skyggn-grafana`, if there', ''), ['settings.json.made-by-skyggn-grafana not named'])
  assert.deepEqual(plant('`settings.json.made-by-skyggn-grafana`, if there', '`settings.json.made-by-skyggn-grafana`'), ['settings.json.made-by-skyggn-grafana named without "if there"'])
  assert.deepEqual(plant(' Setup\'s copy, `settings.json.before-skyggn-setup`, goes too, if there.', ''), ['settings.json.before-skyggn-setup not named'])
  assert.deepEqual(plant(' -f grafana/docker-compose.alloy.yml down -v', ' down -v'), ['down -v without grafana/docker-compose.alloy.yml'])
  assert.deepEqual(plant('6. **Delete the stack\'s choices and the token:** `~/.config/skyggn/`, by hand.', '6. **Delete the token:** `token --remove`.'), ['~/.config/skyggn/ not named'])
  // planted: each step that takes skyggn's keys out of the settings gone
  assert.deepEqual(plant('`node scripts/grafana.mjs stop` takes its keys out of the settings, then stops the stack.', '`node scripts/grafana.mjs stop` stops the stack.'), ['`node scripts/grafana.mjs stop` takes its keys out of the settings not said'])
  assert.deepEqual(plant('A clone: take `CLAUDE_CODE_PLUGIN_DIRS` out of the settings file, with', 'A clone: take'), ['take `CLAUDE_CODE_PLUGIN_DIRS` out of the settings file not said'])
  assert.deepEqual(plant('with `pluginConfigs.skyggn`, ', 'with '), ['`pluginConfigs.skyggn` not said'])
  assert.deepEqual(plant('`pluginConfigs."skyggn@inline"` and, if you set it', 'and, if you set it'), ['`pluginConfigs."skyggn@inline"` not said'])
  // the places follow the command: another copy's name is looked for
  assert.deepEqual(takeDownWrong(runbook, { ...places, copy: 'settings.json.kept-by-skyggn' }), ['settings.json.kept-by-skyggn not named'])
  assert.throws(() => placesOf(read('scripts/grafana.mjs').replace('const copyOf = file =>', 'const copyOf = (file) =>')), /not read/)
  // valid: the steps worded another way
  assert.deepEqual(plant('deletes what `start` wrote into the data folder', 'deletes the rest'), [])
})

// --- the downloads ---

// Every figure of a first download in a person's docs, held to DOWNLOAD, read sentence by sentence
// and clause by clause (a clause ends at `;`, a bracket, or a `:` or `,` that no figure follows, at
// once or after `about` or `a`), MiB and GiB read as MB and GB. The native stack's first download,
// 768 MB today, and Docker's images without Alloy's, only in a clause that does not name Alloy;
// Alloy's download and its program, 181 MB, only in a clause that names Alloy or follows one that
// does (a clause in brackets is not the one it follows); Docker's images with Alloy's, and Alloy's
// image alone, only in a clause that names Alloy. The first download as `downloads about N MB`, `about N MB to download` or `about N
// MB downloaded`, one program's as `a N MB download` (one of VERSIONS, or ALLOY), and every other
// figure in MB or GB with a word of a download, a fetch, an image, a pull or the disk among the three
// words before it or after it in its clause: one of those figures where it may stand, or a figure
// NOT_DOWNLOADS names, in its file, with why it is no download.
const NEAR_DOWNLOAD = /download|fetch|image|pull|disk/i
const NOT_DOWNLOADS = []
const SENTENCE = /\.(?=\s|$)/
const CLAUSE = /[;()]|[:,](?!\s*(?:about\s+|a\s+)?\d)/g
// A sentence's clauses, each with whether it stands in brackets.
function clausesOf(sentence) {
  const out = []
  let depth = 0
  let from = 0
  for (const m of sentence.matchAll(CLAUSE)) {
    out.push({ text: sentence.slice(from, m.index), aside: depth > 0 })
    if (m[0] === '(') depth += 1
    if (m[0] === ')') depth = Math.max(0, depth - 1)
    from = m.index + 1
  }
  out.push({ text: sentence.slice(from), aside: depth > 0 })
  return out
}
function downloadsWrong(docs, download = DOWNLOAD, programs = [...VERSIONS, ALLOY], notDownloads = NOT_DOWNLOADS) {
  const out = []
  const [stack, alloy] = [mb(download.native), mb(download.alloy)]
  const ofAlloy = mb(programs.find(v => v.id === ALLOY.id)?.size ?? NaN)
  const others = programs.filter(v => v.id !== ALLOY.id).map(v => mb(v.size))
  const num = t => Number(t.replace(/,/g, ''))
  const alloyIn = t => /\balloy\b/i.test(t)
  // a figure judged by its own form is not read again: its words are blanked
  const judged = (text, pattern, judge) => text.replace(pattern, (...m) => { judge(m); return ' '.repeat(m[0].length) })
  for (const [f, raw] of Object.entries(docs)) {
    for (const sentence of raw.replace(/\s+/g, ' ').split(SENTENCE)) {
      const clauses = clausesOf(sentence)
      for (const [i, c] of clauses.entries()) {
        let clause = c.text
        const inClause = alloyIn(clause)
        // the clause this one follows: the last before it with words, not in brackets unless this is
        const before = clauses.slice(0, i).reverse().find(b => b.text.trim() && (c.aside || !b.aside))
        const ofAlloyHere = inClause || alloyIn(before?.text ?? '')
        // the figures in MB that may stand here: the stack's first download, Alloy's, and its program
        const firsts = [...(inClause ? [] : [stack]), ...(ofAlloyHere ? [alloy] : [])]
        const one = [...others, ...(ofAlloyHere ? [ofAlloy] : [])]
        clause = judged(clause, /\bdownloads? about ([\d.,]+) ?Mi?B\b|\babout ([\d.,]+) ?Mi?B (?:to download|downloaded)\b/gi, m => {
          if (!firsts.includes(num(m[1] ?? m[2]))) out.push(`${f}: ${m[0]}: a first download is ${stack} MB, and Alloy's ${alloy} MB`)
        })
        clause = judged(clause, /\ba ([\d.,]+) ?Mi?B download\b/gi, m => { if (!one.includes(num(m[1]))) out.push(`${f}: ${m[0]}: no program is that`) })
        const images = inClause ? [gb(download.images + download.alloyImage), gb(download.alloyImage)] : [gb(download.images)]
        for (const m of clause.matchAll(/(?<![\w.])(\d[\d.,]*) ?(MB|GB|MiB|GiB)\b/g)) {
          const before = clause.slice(0, m.index).trim().split(/\s+/).slice(-3)
          const after = clause.slice(m.index + m[0].length).trim().split(/\s+/).slice(0, 3)
          if (!NEAR_DOWNLOAD.test([...before, ...after].join(' '))) continue
          const unit = m[2].replace('i', '')
          const said = `${m[1]} ${unit}`
          if (notDownloads.some(x => x.file === f && x.figure === said)) continue
          const ok = unit === 'MB' ? [...firsts, ...one].includes(num(m[1])) : images.includes(m[1])
          if (!ok) out.push(`${f}: ${said} (${[...before, m[0].trim(), ...after].join(' ')}): no download, image or program of the stack is that`)
        }
      }
    }
  }
  return out
}

test('every figure of a download, an image or a program in the docs is the one the command computes and prints', () => {
  const docs = userDocs()
  assert.deepEqual([mb(DOWNLOAD.native), mb(DOWNLOAD.alloy), gb(DOWNLOAD.images), gb(DOWNLOAD.alloyImage), gb(DOWNLOAD.images + DOWNLOAD.alloyImage)], [768, 181, '3.0', '1.0', '4.0'])
  // presence: the runbook and the stack's page give each figure
  assert.ok(runbookPins.DOWNLOADS.every(p => docs[RUNBOOK].includes(p)))
  assert.ok(readmePins.DOWNLOADS.every(p => docs['README.md'].includes(p)))
  assert.ok(grafanaPins.DOWNLOADS.every(p => docs['docs/grafana.md'].includes(p)))
  assert.deepEqual(downloadsWrong(docs), [])
  const plant = (file, from, to) => downloadsWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: the figure before it was computed, in each spelling, and one program's
  assert.deepEqual(plant(RUNBOOK, 'downloads about 768 MB', 'downloads about 765 MB'), [`${RUNBOOK}: downloads about 765 MB: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(plant('docs/grafana.md', 'about 768 MB to download', 'about 765 MB to download'), ['docs/grafana.md: about 765 MB to download: a first download is 768 MB, and Alloy\'s 181 MB'])
  assert.deepEqual(plant('docs/grafana.md', 'about 768 MB to download', 'about 765MB to download'), ['docs/grafana.md: about 765MB to download: a first download is 768 MB, and Alloy\'s 181 MB'])
  assert.deepEqual(plant('docs/grafana.md', 'a 181 MB download', 'a 180 MB download'), ['docs/grafana.md: a 180 MB download: no program is that'])
  // planted: Docker's images in another figure, on the runbook and on the stack's page
  assert.deepEqual(plant(RUNBOOK, 'about 3.0 GB on disk', 'about 2.9 GB on disk'), [`${RUNBOOK}: 2.9 GB (stack's images, about 2.9 GB on disk): no download, image or program of the stack is that`])
  assert.deepEqual(plant('docs/grafana.md', 'which take about 3.0 GB on disk', 'which take about 3 GB on disk'), ['docs/grafana.md: 3 GB (which take about 3 GB on disk): no download, image or program of the stack is that'])
  // planted: a wrong figure in any other words near a download, a fetch, an image, a pull or the disk
  const added = to => plant(RUNBOOK, 'downloads about 768 MB once.', `downloads about 768 MB once. ${to}`).map(x => x.replace(/ \(.*$/, ''))
  assert.deepEqual(added('It is a download of about 765 MB.'), [`${RUNBOOK}: 765 MB`])
  assert.deepEqual(added('Docker pulls 3 GB of images.'), [`${RUNBOOK}: 3 GB`])
  assert.deepEqual(added('That is about 765 MB to fetch.'), [`${RUNBOOK}: 765 MB`])
  assert.deepEqual(added('Alloy is a download of 180 MB.'), [`${RUNBOOK}: 180 MB`])
  assert.deepEqual(added('It takes about 3 GB of Docker images.'), [`${RUNBOOK}: 3 GB`])
  assert.deepEqual(added('Grafana takes 1.0 GB on disk.'), [`${RUNBOOK}: 1.0 GB`])
  // the figures follow the command: another native sum, another size of Alloy, other images, are looked for
  assert.deepEqual(downloadsWrong(docs, { ...DOWNLOAD, native: 7e8 }).map(x => x.replace(/: .*/, '')).sort(), ['README.md', 'docs/grafana.md', RUNBOOK])
  assert.deepEqual(downloadsWrong(docs, DOWNLOAD, [...VERSIONS, { ...ALLOY, size: 2e8 }]), ['docs/grafana.md: a 181 MB download: no program is that'])
  assert.deepEqual([...new Set(downloadsWrong(docs, { ...DOWNLOAD, images: 2.9e9 }).map(x => x.replace(/: .*/, '')))].sort(), ['README.md', 'docs/grafana.md', RUNBOOK])
  // valid: a figure that is not a download (memory, a program unpacked, the cache), with these words
  // further than three words off or in another clause; Docker's images with Alloy's; Alloy's alone
  // where the clause names it; a figure NOT_DOWNLOADS names in its file, and in that file alone
  assert.deepEqual(added('Grafana is about 765 MB of memory.'), [])
  assert.deepEqual(added('The download unpacks to one 606 MB program.'), [])
  assert.deepEqual(added('With Alloy the images take about 4.0 GB on disk.'), [])
  assert.deepEqual(added('Alloy\'s image takes about 1.0 GB on disk.'), [])
  assert.deepEqual(added('On disk, logs take 2 GB a month.'), [])
  // planted (each a false line a looser check would take): Docker's images with Alloy's where the clause does
  // not name Alloy, and without where it does; the stack's first download said of Alloy, in both
  // forms; a figure right after a colon; GiB and MiB; Alloy's figures where nothing names Alloy
  assert.deepEqual(added('The five images take about 4.0 GB on disk.'), [`${RUNBOOK}: 4.0 GB`])
  assert.deepEqual(added('It is about 3.0 GB of images with Alloy.'), [`${RUNBOOK}: 3.0 GB`])
  assert.deepEqual(added('Alloy downloads about 768 MB.'), [`${RUNBOOK}: downloads about 768 MB: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(added('Alloy is about 768 MB to download.'), [`${RUNBOOK}: about 768 MB to download: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(added("Docker's images: 2.9 GB."), [`${RUNBOOK}: 2.9 GB`])
  assert.deepEqual(added('The images, 2.9 GiB once there.'), [`${RUNBOOK}: 2.9 GB`])
  assert.deepEqual(added('Pulled images take 3.1 GiB on disk.'), [`${RUNBOOK}: 3.1 GB`])
  assert.deepEqual(added('It is a download of about 765 MiB.'), [`${RUNBOOK}: 765 MB`])
  assert.deepEqual(added('The stack downloads about 181 MB.'), [`${RUNBOOK}: downloads about 181 MB: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(added('Grafana is a 181 MB download.'), [`${RUNBOOK}: a 181 MB download: no program is that`])
  assert.deepEqual(added('The five images take about 1.0 GB on disk.'), [`${RUNBOOK}: 1.0 GB`])
  // planted (each a false line a looser check would take): Alloy's 181 MB as the native way's, beside a
  // bracket that names Alloy, in the runbook's own sentence; a figure after `, about` or `: about`,
  // which does not end its clause; Alloy's 181 MB in a clause that names it only after
  assert.deepEqual(plant(RUNBOOK, 'or the native way downloads about 768 MB once', 'or the native way downloads about 181 MB once'), [`${RUNBOOK}: downloads about 181 MB: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(plant(RUNBOOK, 'images, about 3.0 GB on disk (', 'images, about 2.9 GB (').map(x => x.replace(/ \(.*$/, '')), [`${RUNBOOK}: 2.9 GB`])
  assert.deepEqual(added("Docker's images: about 2.9 GB."), [`${RUNBOOK}: 2.9 GB`])
  assert.deepEqual(added('Docker pulls the images, about 2.9 GB.'), [`${RUNBOOK}: 2.9 GB`])
  assert.deepEqual(added('Grafana is a 181 MB download, beside Alloy.'), [`${RUNBOOK}: a 181 MB download: no program is that`])
  // planted: the clause a 181 MB clause follows is the last before it, not the first; Alloy's images read only in a
  // clause that names Alloy, never from the clause before
  assert.deepEqual(added('Alloy is optional, and Docker answers; the native stack downloads about 181 MB.'), [`${RUNBOOK}: downloads about 181 MB: a first download is 768 MB, and Alloy's 181 MB`])
  assert.deepEqual(added('Alloy runs beside it; the images take about 4.0 GB on disk.'), [`${RUNBOOK}: 4.0 GB`])
  // what the check does not read: a figure with no word of a download, a fetch, an image, a pull or
  // the disk near it in its clause (two false lines out of its reach)
  assert.deepEqual(added('Under Docker the stack takes 2.9 GB.'), [])
  assert.deepEqual(added('Docker needs about 2.9 GB.'), [])
  // valid: each figure where it may stand, in each form, a figure after a colon among them
  assert.deepEqual(added('With Alloy the images take about 4.0 GB on disk.'), [])
  assert.deepEqual(added("Docker's images: 3.0 GB on disk."), [])
  assert.deepEqual(added('The images, 3.0 GiB once there.'), [])
  assert.deepEqual(added('With Alloy, it is about 181 MB to download.'), [])
  assert.deepEqual(added('Alloy downloads about 181 MB once.'), [])
  assert.deepEqual(added("Alloy's image: about 1.0 GB on disk."), [])
  assert.deepEqual(added('Alloy is Grafana\'s collector, under its license: a 181 MB download.'), [])
  assert.deepEqual(added('Grafana is a 485 MB download.'), [])
  assert.deepEqual(added('Memory: about 0.85 GB while up.'), [])
  const listed = [{ file: RUNBOOK, figure: '765 MB', why: 'a planted figure' }]
  assert.deepEqual(downloadsWrong(with1(docs, RUNBOOK, t => swap(t, 'downloads about 768 MB once.', 'downloads about 768 MB once. It is a download of about 765 MB.')), DOWNLOAD, undefined, listed), [])
  assert.deepEqual(downloadsWrong(with1(docs, 'docs/grafana.md', t => swap(t, 'about 768 MB to download', 'about 768 MB to download, and a download of about 765 MB')), DOWNLOAD, undefined, listed).map(x => x.replace(/ \(.*$/, '')), ['docs/grafana.md: 765 MB'])
})

// --- the Node it runs on ---

// Every Node version a person's docs name (`Node 22.18`, `Node 22.18.0`, `Node.js 22`, `node v22.18`,
// `Node >= 22`, in any case) is, by its major and minor, the one the stack's command, doctor and setup
// run on, NODE_LEAST.
function nodeWrong(docs, least = NODE_LEAST) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const m of text.matchAll(/\bNode(?:\.js)?\s+(?:>=?\s*)?v?(\d+)(?:\.(\d+))?/gi)) if (`${m[1]}.${m[2] ?? ''}` !== least) out.push(`${f}: ${m[0]}: the command runs on Node ${least} or later`)
  }
  return out
}

test('every Node version a person\'s docs name is the one the command, doctor and setup run on', () => {
  const docs = userDocs()
  // presence: the README, the runbook and the page on development each name it
  for (const f of ['README.md', RUNBOOK, 'docs/development.md']) assert.ok(docs[f].includes(`Node ${NODE_LEAST} or later`), f)
  assert.deepEqual(nodeWrong(docs), [])
  const plant = (file, from, to) => nodeWrong(with1(docs, file, t => swap(t, from, to)))
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'Node 22 runs'), ['README.md: Node 22: the command runs on Node 22.18 or later'])
  assert.deepEqual(plant(RUNBOOK, `Node ${NODE_LEAST} or later, from nodejs.org or nvm`, 'Node 22.17 or later, from nodejs.org or nvm'), [`${RUNBOOK}: Node 22.17: the command runs on Node 22.18 or later`])
  assert.deepEqual(plant('docs/development.md', `Node ${NODE_LEAST} or later`, 'Node 20.1.0 or later'), ['docs/development.md: Node 20.1: the command runs on Node 22.18 or later'])
  // planted: the other ways a version is written
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'Node.js 22 or later runs'), ['README.md: Node.js 22: the command runs on Node 22.18 or later'])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'Node v22.17 runs'), ['README.md: Node v22.17: the command runs on Node 22.18 or later'])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'node 22 runs'), ['README.md: node 22: the command runs on Node 22.18 or later'])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'Node >= 22 runs'), ['README.md: Node >= 22: the command runs on Node 22.18 or later'])
  // the version follows the lib's
  assert.deepEqual(nodeWrong(docs, '22.20').length > 3, true)
  // valid: a patch release of it, and Node named with no version
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, `Node ${NODE_LEAST}.0 or later runs`), [])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, 'Node, at least the version doctor names, runs'), [])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, `Node.js v${NODE_LEAST} or later runs`), [])
  assert.deepEqual(plant('README.md', `Node ${NODE_LEAST} or later runs`, `node >= ${NODE_LEAST} runs`), [])
})

// --- the groups the Cloud step suggests ---

// A panel's need, from its description's last sentences: `Needs: a, b and c.`, `Needs: a and any of
// b or c.`, `Needs: any of b or c.`, `Needs: any group.`
function needOfText(description) {
  const tail = description?.match(/Needs: ([^.]*)\.(?: More with [^.]*\.)?$/)?.[1]
  if (tail === undefined) return null
  if (tail === 'any group') return { any: true, and: [], or: [] }
  const names = list => list.split(/, | and | or /)
  const m = tail.match(/^(?:(.+) and )?any of (.+)$/)
  return m ? { and: m[1] ? names(m[1]) : [], or: names(m[2]) } : { and: names(tail), or: [] }
}
// Every panel of the dashboards with a need: its dashboard, title and need.
function panelsOf(dashboards) {
  return dashboards.flatMap(d => panelsOfBoard(d).map(p => ({ uid: d.name, title: p.title, need: needOfText(p.description) })).filter(p => p.need))
}
const drawsWith = (need, list, contract) => (need.any ? list.some(g => !(contract.alone ?? []).includes(g)) : need.and.every(g => list.includes(g)) && (!need.or.length || need.or.some(g => list.includes(g))))
const bold = text => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map(m => m[1])
const NUMBERS = { two: 2, three: 3, four: 4 }

// The Cloud step's list draws every panel but the ones it names, read off the dashboards' Needs:
// lines; each group it says adds a panel draws it, and the graphics card's panels, which draw only
// with `--gpu on` besides, are said with it. No other sentence of the step says every panel draws,
// or speaks of seven or all groups: some panels draw only with `--gpu on`. Every count of the
// dashboards in the Cloud section (`the four dashboards`, in words or figures) is how many there are.
function cloudWrong(runbook, dashboards, contract) {
  const out = []
  const section = sectionOf(runbook, runbookPins.CLOUD.heading) ?? ''
  const step = itemsOf(section).find(i => i.includes(runbookPins.CLOUD.step))
  if (!step) return ['no step that answers send which?']
  const list = step.match(/Type `([a-z,]+)`/)?.[1]?.split(',')
  if (!list) return ['no list typed at send which?']
  const panels = panelsOf(dashboards)
  const sentences = step.split(/(?<=\.) (?=[A-Z`[])/)
  const butAt = sentences.find(s => /draws but /.test(s)) ?? ''
  for (const s of sentences) if (s !== butAt && /\b(?:every|each|all(?: the)?) panels?\b|\b(?:seven|all(?: the)?|every) groups?\b/i.test(s)) out.push(`a sentence that says every panel draws: ${s}`)
  const count = butAt.match(/every panel of the (\w+) dashboards/)?.[1]
  if (NUMBERS[count] !== dashboards.length) out.push(`the ${count} dashboards: there are ${dashboards.length}`)
  const countOf = w => NUMBERS[w.toLowerCase()] ?? (/^\d+$/.test(w) ? Number(w) : undefined)
  for (const [, n] of section.replace(butAt, '').matchAll(/\bthe (\w+) dashboards\b/gi)) if (countOf(n) !== dashboards.length) out.push(`the ${n} dashboards: there are ${dashboards.length}`)
  const said = new Set(bold(butAt.slice(butAt.indexOf('draws but '))))
  const missing = new Set(panels.filter(p => !drawsWith(p.need, list, contract)).map(p => p.title))
  for (const t of missing) if (!said.has(t)) out.push(`${t} does not draw with ${list.join(',')}, and is not named`)
  for (const t of said) if (!missing.has(t)) out.push(`${t} is named as not drawn, and draws with ${list.join(',')}`)
  const covered = new Set()
  for (const s of sentences) {
    const g = s.match(/^`(\w+)` adds /)?.[1]
    if (!g) continue
    const more = [...list, g]
    const named = bold(s)
    const counted = s.match(/the (\w+) (\w+) panels/)
    if (counted) {
      const these = [...missing].filter(t => t.split(' ').includes(counted[2]))
      if (these.length !== NUMBERS[counted[1]]) out.push(`the ${counted[1]} ${counted[2]} panels: ${these.length} do not draw`)
      named.push(...these)
      if (counted[2] === 'GPU' && !s.includes('`start --gpu on`')) out.push('the GPU panels said without `start --gpu on`')
    }
    for (const t of named) {
      if (!missing.has(t)) out.push(`${g} adds ${t}, which draws already`)
      else if (!panels.filter(p => p.title === t).every(p => drawsWith(p.need, more, contract))) out.push(`${g} adds ${t}, which does not draw with it`)
      else covered.add(t)
    }
  }
  for (const t of missing) if (!covered.has(t)) out.push(`${t}: no group is said to add it`)
  return out
}

test('the Cloud step\'s groups draw every panel but the ones it names, and each group it says adds a panel draws it', () => {
  const dashboards = loadBoards(ROOT)
  const contract = readContract(ROOT)
  const panels = panelsOf(dashboards)
  // presence: the needs are read off every dashboard that asks the stores, in each form
  assert.ok(panels.length > 60, `${panels.length} panels`)
  assert.ok(panels.some(p => p.need.any) && panels.some(p => p.need.or.length && p.need.and.length) && panels.some(p => p.need.or.length && !p.need.and.length))
  assert.deepEqual(needOfText('Spend. Needs: sessions and any of requests or agents. More with names.'), { and: ['sessions'], or: ['requests', 'agents'] })
  const runbook = read(RUNBOOK)
  assert.deepEqual(cloudWrong(runbook, dashboards, contract), [])
  const plant = (from, to) => cloudWrong(swap(runbook, from, to), dashboards, contract)
  assert.ok(panels.some(p => p.need.and?.includes('tools')))
  const dropped = plant('Type `usage,sessions,requests,agents,tools`.', 'Type `usage,sessions,requests,agents`.')
  assert.ok(dropped.length > 0 && dropped.every(x => / does not draw with usage,sessions,requests,agents, and is not named$|: no group is said to add it$/.test(x)), dropped.join('\n'))
  assert.deepEqual(plant('draws but **Memory**, **Load**,', 'draws but **Load**,'), ['Memory does not draw with usage,sessions,requests,agents,tools, and is not named'])
  assert.deepEqual(plant('and **Asked you**. `machine` adds', 'and **Asked you** and **Tools**. `machine` adds'), ['Tools is named as not drawn, and draws with usage,sessions,requests,agents,tools'])
  assert.deepEqual(plant('once `start --gpu on` is given', 'too'), ['the GPU panels said without `start --gpu on`'])
  assert.deepEqual(plant('`prompts` adds **Asked you**.', '`prompts` adds **Asked you** and **Memory**.'), ['prompts adds Memory, which does not draw with it'])
  assert.deepEqual(plant(' `prompts` adds **Asked you**.', ''), ['Asked you: no group is said to add it'])
  // the count as the runbook says it, in the word NUMBERS gives for how many dashboards there are
  const n = dashboards.length
  const word = Object.keys(NUMBERS).find(k => NUMBERS[k] === n)
  assert.ok(word && n > 2, `no word in NUMBERS for ${n}`)
  assert.deepEqual(plant(`every panel of the ${word} dashboards`, 'every panel of the two dashboards'), [`the two dashboards: there are ${n}`])
  // every other count of the dashboards in the section, step 7's among them, in words or figures
  const step7 = `7. Put the ${word} dashboards into`
  assert.ok(sectionOf(runbook, runbookPins.CLOUD.heading).includes(step7))
  assert.deepEqual(plant(step7, '7. Put the two dashboards into'), [`the two dashboards: there are ${n}`])
  assert.deepEqual(plant(step7, '7. Put The Two dashboards into'), [`the Two dashboards: there are ${n}`])
  assert.deepEqual(plant(step7, `7. Put the ${n + 1} dashboards into`), [`the ${n + 1} dashboards: there are ${n}`])
  assert.deepEqual(plant(step7, `7. Put the ${n} dashboards into`), [])
  assert.deepEqual(plant('`prompts` adds **Asked you**.', '`prompts` adds **Asked you**. With all seven groups every panel draws.'), ['a sentence that says every panel draws: With all seven groups every panel draws.'])
  assert.deepEqual(plant('`prompts` adds **Asked you**.', '`prompts` adds **Asked you**. Sent all groups, the panels draw.'), ['a sentence that says every panel draws: Sent all groups, the panels draw.'])
  // valid: the same list in another order, and the two GPU panels named one by one
  assert.deepEqual(plant('Type `usage,sessions,requests,agents,tools`.', 'Type `sessions,usage,agents,requests,tools`.'), [])
  assert.deepEqual(plant('and the two GPU panels as well once `start --gpu on` is given', 'and **GPU** and **GPU heat and power** as well once `start --gpu on` is given'), [])
  assert.deepEqual(plant('`prompts` adds **Asked you**.', '`prompts` adds **Asked you**. A group left out leaves its panels empty.'), [])
})

// --- the data sources an import asks ---

// Grafana 13's import page asks one data source for each `grafana.app/export-label` a file's queries
// carry. Every clause of a doc that says how many an import asks of a file names the files and the
// count (`` `a.json` asks three, **Metrics**, ... ``, or `` `a.json` and `b.json` ask two ``; a file
// with or without backticks, `ask`, `asks`, `asked` or `asking`, the count in words or figures), and
// the labels it names, in bold or in code, are those files' own; a doc that says it of one file says
// it of each dashboard file, once; no other clause counts the sources an import asks (`three data
// sources`, `3 sources`; `one data source for each label` counts none); and no clause that names the
// import gives all three labels (or their stores, Prometheus, Loki and Tempo), in any case, to
// several dashboards (two of the files, with or without `.json`, every, each or all of them, or
// `dashboards`, with a count, `the` or none), the parentheses of its line aside, and the pickers'
// variables (`${metrics}`, `$logs`, `var-traces`), which are no label.
const ASKED = { none: 0, one: 1, two: 2, three: 3, four: 4 }
const EXPORT_LABELS = ['Metrics', 'Logs', 'Traces']
const LABEL_WORDS = [/\bmetrics\b|\bprometheus\b/i, /\blogs\b|\bloki\b/i, /\btraces\b|\btempo\b/i]
const exportLabelsOf = board => [...new Set([...JSON.stringify(board.spec).matchAll(/"grafana\.app\/export-label":"([^"]*)"/g)].map(m => m[1]))].sort()
const withoutParentheses = text => {
  let out = text
  for (let before = ''; before !== out;) [before, out] = [out, out.replace(/\([^()]*\)/g, '')]
  return out
}
const withoutVariables = text => text.replace(/\$\{[^}]*\}|\$\w+|\bvar-\w+/g, '')
function importAsksWrong(docs, labelsByFile) {
  const out = []
  const boards = Object.keys(labelsByFile).map(f => f.replace(/\.json$/, ''))
  for (const [f, text] of Object.entries(docs)) {
    const named = []
    const prose = text.replace(/^```[\s\S]*?^```$/gm, '')
    for (const line of prose.split('\n')) {
      for (const bare of withoutVariables(withoutParentheses(line)).split(/(?<=\.)\s+|;\s*/)) {
        const several = boards.filter(b => new RegExp(`\\b${b}\\b`, 'i').test(bare)).length > 1 || /\b(?:every|each|all)\s+(?:of\s+the\s+|the\s+)?(?:\w+\s+)?dashboards?\b|\bdashboards\b/i.test(bare)
        if (/\bimport(?:s|ed|ing)?\b/i.test(bare) && several && LABEL_WORDS.every(w => w.test(bare))) out.push(`${f}: gives all three labels to several dashboards at import: ${bare.trim().slice(0, 80)}`)
      }
    }
    for (const clause of prose.split(/(?<=\.)\s+|;\s*|\n/)) {
      const m = clause.match(/((?:`?[\w-]+\.json`?(?:, | and )?)+) (?:asks?|asked|asking) (\w+)\b(.*)$/s)
      // what comes before a clause that names its files, or the whole of one that names none
      const head = m ? clause.slice(0, m.index) : clause
      if (/\b(?:none|one|two|three|four|five|six|seven|\d+)\s+(?:data\s+)?sources?\b(?!\s+(?:for|per)\s+each\b)/i.test(head) && /\bimport(?:s|ed|ing)?\b|\bask(?:s|ed|ing)?\b/i.test(head)) out.push(`${f}: counts the data sources an import asks, naming no file: ${clause.trim().slice(0, 80)}`)
      if (!m) continue
      const files = [...m[1].matchAll(/`?([\w-]+\.json)`?/g)].map(x => x[1])
      const count = ASKED[m[2]] ?? (/^\d+$/.test(m[2]) ? Number(m[2]) : undefined)
      const said = [...new Set([...m[3].matchAll(/\*\*(\w+)\*\*|`(\w+)`/g)].map(x => x[1] ?? x[2]).filter(w => EXPORT_LABELS.includes(w)))].sort()
      for (const file of files) {
        named.push(file)
        const own = labelsByFile[file]
        if (!own) { out.push(`${f}: ${file} is no dashboard file`); continue }
        if (count !== own.length) out.push(`${f}: ${file} asks ${m[2]}, its labels are ${own.length} (${own.join(', ') || 'none'})`)
        if (said.length && said.join() !== own.join()) out.push(`${f}: ${file} asks ${said.join(', ')}, its labels are ${own.join(', ') || 'none'}`)
      }
    }
    if (!named.length) continue
    for (const file of Object.keys(labelsByFile)) {
      const n = named.filter(x => x === file).length
      if (n !== 1) out.push(`${f}: ${file} said ${n} times`)
    }
  }
  return out
}

test('every sentence that says how many data sources an import asks says each dashboard file\'s own labels', () => {
  const labelsByFile = Object.fromEntries(loadBoards(ROOT).map(b => [b.file, exportLabelsOf(b)]))
  // presence: the files carry the labels the sentences read, session all three, overview two, start none
  assert.ok(Object.keys(labelsByFile).length >= 4)
  assert.deepEqual([labelsByFile['session.json'], labelsByFile['overview.json'], labelsByFile['start.json']], [['Logs', 'Metrics', 'Traces'], ['Logs', 'Metrics'], []])
  const docs = { ...userDocs(), ...Object.fromEntries(readdirSync(join(ROOT, 'docs', 'agents')).filter(f => f.endsWith('.md')).map(f => [`docs/agents/${f}`, read(`docs/agents/${f}`)])) }
  assert.deepEqual(importAsksWrong(docs, labelsByFile), [])
  // presence: the import step and the agents' page each say it of the four files
  const said = f => importAsksWrong({ [f]: docs[f] }, { ...labelsByFile, 'extra.json': [] })
  assert.deepEqual(said('docs/grafana.md'), ['docs/grafana.md: extra.json said 0 times'])
  assert.deepEqual(said('docs/agents/stack.md'), ['docs/agents/stack.md: extra.json said 0 times'])
  const plant = (file, from, to) => importAsksWrong(with1(docs, file, t => swap(t, from, to)), labelsByFile)
  // planted, each alone: a count changed, a label left out or added, a file left out, a sentence
  // that gives three to every dashboard, a count with no file
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', '`session.json` asks two:'), ['docs/grafana.md: session.json asks two, its labels are 3 (Logs, Metrics, Traces)'])
  assert.deepEqual(plant('docs/grafana.md', '`overview.json` and `usage.json` ask two, **Metrics** and **Logs**.', '`overview.json` and `usage.json` ask three, **Metrics**, **Logs** and **Traces**.'),
    ['docs/grafana.md: overview.json asks three, its labels are 2 (Logs, Metrics)', 'docs/grafana.md: overview.json asks Logs, Metrics, Traces, its labels are Logs, Metrics', 'docs/grafana.md: usage.json asks three, its labels are 2 (Logs, Metrics)', 'docs/grafana.md: usage.json asks Logs, Metrics, Traces, its labels are Logs, Metrics'])
  assert.deepEqual(plant('docs/agents/stack.md', '`overview.json` and `usage.json` ask two, `Metrics` and `Logs`', '`overview.json` and `usage.json` ask two, `Metrics` and `Traces`'),
    ['docs/agents/stack.md: overview.json asks Metrics, Traces, its labels are Logs, Metrics', 'docs/agents/stack.md: usage.json asks Metrics, Traces, its labels are Logs, Metrics'])
  assert.deepEqual(plant('docs/grafana.md', '`overview.json` and `usage.json` ask two', '`overview.json` asks two'), ['docs/grafana.md: usage.json said 0 times'])
  assert.deepEqual(plant('docs/agents/stack.md', '`start.json` asks none', '`start.json` asks one'), ['docs/agents/stack.md: start.json asks one, its labels are 0 (none)'])
  const unnamed = x => x.replace(/, naming no file: .*$/s, ', naming no file')
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', 'For overview, session and usage it asks three data sources, and `session.json` asks three:').map(unnamed),
    ['docs/grafana.md: counts the data sources an import asks, naming no file'])
  assert.deepEqual(plant('docs/dashboards.md', 'an import asks one data source for each label.', 'an import asks two data sources.').map(unnamed), ['docs/dashboards.md: counts the data sources an import asks, naming no file'])
  // planted: the count of sources with "data" left out, a file named without backticks, asked and
  // asking, a count in figures, the three labels or stores listed for several dashboards
  const at = '`start.json` asks none.'
  const added = more => plant('docs/grafana.md', at, `${at} ${more}`)
  assert.deepEqual(added('On import, overview, session and usage each ask three sources.').map(unnamed), ['docs/grafana.md: counts the data sources an import asks, naming no file'])
  assert.deepEqual(added('Imported, overview.json asks three, Metrics, Logs and Traces.'), ['docs/grafana.md: overview.json asks three, its labels are 2 (Logs, Metrics)', 'docs/grafana.md: overview.json said 2 times'])
  assert.deepEqual(added('Imported, `overview.json` asked three, **Metrics**, **Logs** and **Traces**.'),
    ['docs/grafana.md: overview.json asks three, its labels are 2 (Logs, Metrics)', 'docs/grafana.md: overview.json asks Logs, Metrics, Traces, its labels are Logs, Metrics', 'docs/grafana.md: overview.json said 2 times'])
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', '`session.json` asking two:'), ['docs/grafana.md: session.json asks two, its labels are 3 (Logs, Metrics, Traces)'])
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', '`session.json` asks 2:'), ['docs/grafana.md: session.json asks 2, its labels are 3 (Logs, Metrics, Traces)'])
  assert.deepEqual(added('For overview, session and usage the import asks 3 data sources.').map(unnamed), ['docs/grafana.md: counts the data sources an import asks, naming no file'])
  const several = x => x.replace(/ at import: .*$/s, ' at import')
  assert.deepEqual(added('The import asks overview, session and usage each for a Prometheus, a Loki and a Tempo.').map(several), ['docs/grafana.md: gives all three labels to several dashboards at import'])
  assert.deepEqual(added('Each dashboard is imported with **Metrics**, **Logs** and **Traces** picked.').map(several), ['docs/grafana.md: gives all three labels to several dashboards at import'])
  // planted: `dashboards` with the, a count, each, or alone, and the labels in lower case
  for (const sentence of ['On import, the dashboards each ask for Prometheus, Loki and Tempo.', 'At import the four dashboards ask for Prometheus, Loki and Tempo.', "Grafana's import asks four dashboards for a Prometheus, a Loki and a Tempo each.", 'The import asks overview, session and usage for metrics, logs and traces.', 'Imported dashboards ask for metrics, logs and traces.']) {
    assert.deepEqual(added(sentence).map(several), ['docs/grafana.md: gives all three labels to several dashboards at import'], sentence)
  }
  // valid: the files in another order, the labels in another order, one data source for each label,
  // a count in figures that is right, asked, the three stores for the session dashboard alone, the
  // pickers listed in parentheses, a sentence that names no import, and the agents' page's line on
  // the three dashboards that ask stores, alone
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', '`session.json` asks 3:'), [])
  assert.deepEqual(plant('docs/grafana.md', '`session.json` asks three:', '`session.json` asked three:'), [])
  assert.deepEqual(added('The import asks the session dashboard for a Prometheus, a Loki and a Tempo.'), [])
  assert.deepEqual(plant('docs/grafana.md', '`overview.json` and `usage.json` ask two, **Metrics** and **Logs**.', '`usage.json` and `overview.json` ask two, **Logs** and **Metrics**.'), [])
  assert.deepEqual(plant('docs/dashboards.md', 'an import asks one data source for each label.', 'an import asks a data source for each label.'), [])
  assert.deepEqual(added('At import the dashboards keep their pickers (metrics, logs and traces).'), [])
  assert.deepEqual(added('The dashboards read metrics, logs and traces.'), [])
  assert.deepEqual(added('It is important that the dashboards read metrics, logs and traces from the right stores.'), [])
  const asking = docs['docs/agents/stack.md'].split('\n').filter(l => l.startsWith(agentsPins.ASKING))
  assert.ok(asking.length === 1 && /\bimport\b/.test(asking[0]) && LABEL_WORDS.every(w => w.test(asking[0])))
  assert.deepEqual(importAsksWrong({ 'docs/agents/stack.md': asking[0] }, labelsByFile), [])
})

// --- the cloud lines the docs quote ---

// Every line of the cloud commands (push, learn and files) the docs quote is one the code prints. The
// quotes are the code spans with a space in them (and the lines of a fenced bash block) of the Cloud
// section of docs/grafana.md, of each bullet of docs/agents/stack.md that names `cloud push`,
// `cloud learn` or `cloud files`, and of the runbook's step 7 with its items; each is the whole of a line the code prints, or a part of one, with the placeholders
// below standing for what the code fills in. The code's lines are its string and template literals
// (the cloud part of scripts/grafana.mjs, from its heading to main, and scripts/lib/grafana-cloud.mjs),
// each `${...}` a value, with cloudCommand and gcxLine written out as they print; the lines its
// pure functions print, made with a value; and each line of the command with one of its values
// such a line. gcxVariableRefusal's line names one variable or several, so it is also made with
// two and with three set, and with a placeholder for its names (refusalLines). A value in the code stands for a placeholder of the
// docs, or for a value the docs give (60, 'my stack', ~/.cache/skyggn/push/<context>): one word,
// or one quoted. A quote that is no line of the code (a command the person types, gcx's or
// Grafana's words) is on NOT_PRINTED, each found in those texts.
const PLACEHOLDER = /<(?:context|file|folder|name|names|n|text)>/g
const VALUE = '\uE000'
const HOLE = '\uE001'
const ASIDE = 'Q9wild'
const NOT_PRINTED = merged('notPrinted')

// The string and template literals of a source, each `${...}` a VALUE (or cloudCommand and gcxLine
// written out, and a name the source binds to one quoted string, `const NAME = '…'` on a line of its own, read as that
// string), every template inside one taken too. Comments and regular expressions are skipped.
function codeStrings(src) {
  const found = []
  const named = new Map([...src.matchAll(/^(?:export )?const ([A-Za-z_$][\w$]*) = (?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")$/gm)].map(m => [m[1], (m[2] ?? m[3]).replace(/\\(.)/g, '$1')]))
  const regexAt = k => {
    let b = k - 1
    while (b >= 0 && /\s/.test(src[b])) b--
    return b < 0 || /[(,=:[!&|?{};+\-*%<>~^]/.test(src[b]) || /\b(?:return|typeof|of|in)$/.test(src.slice(Math.max(0, b - 6), b + 1))
  }
  const skipRegex = k => {
    let inClass = false
    for (k += 1; k < src.length; k++) {
      if (src[k] === '\\') k++
      else if (src[k] === '[') inClass = true
      else if (src[k] === ']') inClass = false
      else if (src[k] === '/' && !inClass) break
    }
    while (/[a-z]/.test(src[k + 1] ?? '')) k++
    return k + 1
  }
  const quoted = k => {
    const q = src[k]
    let out = ''
    for (k += 1; k < src.length && src[k] !== q; k++) out += src[k] === '\\' ? src[++k] : src[k]
    return [out, k + 1]
  }
  const expansion = expr => {
    const cmd = expr.match(/^(?:lib\.)?cloudCommand\('(\w+)', \w+\)$/)
    if (cmd) return cloudCommand(cmd[1], ASIDE).replaceAll(ASIDE, VALUE)
    if (/^(?:lib\.)?gcxLine\(\w+, \w+\)$/.test(expr)) return gcxLine(ASIDE, ASIDE).replaceAll(ASIDE, VALUE)
    return named.get(expr) ?? VALUE
  }
  // an expression from k to its closing brace (or the end): its strings taken, its end given
  const expression = (k, closing) => {
    let depth = 0
    while (k < src.length) {
      const c = src[k]
      if (c === '/' && src[k + 1] === '/') k = src.indexOf('\n', k) < 0 ? src.length : src.indexOf('\n', k)
      else if (c === '/' && src[k + 1] === '*') k = src.indexOf('*/', k) + 2
      else if (c === "'" || c === '"') { const [s, e] = quoted(k); found.push(s); k = e }
      else if (c === '`') { const [s, e] = template(k); found.push(s); k = e }
      else if (c === '/' && regexAt(k)) k = skipRegex(k)
      else if (c === '{') { depth++; k++ }
      else if (c === '}') { if (closing && depth === 0) return k; depth--; k++ }
      else k++
    }
    return k
  }
  const template = k => {
    let out = ''
    for (k += 1; k < src.length && src[k] !== '`'; k++) {
      if (src[k] === '\\') out += src[++k]
      else if (src[k] === '$' && src[k + 1] === '{') {
        const end = expression(k + 2, true)
        out += expansion(src.slice(k + 2, end).trim())
        k = end
      } else out += src[k]
    }
    return [out, k + 1]
  }
  expression(0, false)
  return found
}

// The lines the cloud code prints: its literals, and its pure functions' lines made with a value.
function cloudLines() {
  const cli = read('scripts/grafana.mjs')
  const from = cli.indexOf('// --- the dashboards for a Grafana Cloud stack, pushed with gcx ---')
  const to = cli.indexOf('async function main()', from)
  assert.ok(from > 0 && to > from, 'the cloud part of scripts/grafana.mjs')
  const made = [
    cloudCommand('learn', ASIDE), cloudCommand('files', ASIDE), gcxLine(ASIDE, ASIDE), ['gcx', ...gcxArgs(ASIDE)].join(' '),
    ...[...GCX_VARIABLES, ...GRAFANA_OVERRIDES].map(k => gcxVariableRefusal({ [k]: ASIDE })),
    ...['', 'a/b', '.', '\u0001', '-a'].map(contextRefusal), gcxSecondsOf(ASIDE).wrong,
  ]
  // a picker cloud files does not know, and one of another type, in a committed dashboard
  for (const [key, value] of [['name', ASIDE], ['pluginId', ASIDE]]) {
    const board = JSON.parse(read('grafana/dashboards/session.json'))
    board.spec.variables.find(v => v.kind === 'DatasourceVariable' && v.spec.name === 'metrics').spec[key] = value
    try {
      manifestsFor([{ file: ASIDE, resource: board }], { metrics: { uid: ASIDE }, logs: { uid: ASIDE }, traces: { uid: ASIDE } })
      made.push(`no refusal of a ${key}`)
    } catch (err) { made.push(err.message) }
  }
  const own = made.map(s => s.replaceAll(ASIDE, VALUE))
  // the command's lines, each value of one also each line the pure functions make (`${wrong}: nothing written`)
  const cmd = [...codeStrings(cli.slice(from, to)), ...codeStrings(read('scripts/lib/grafana-cloud.mjs'))]
  const filled = cmd.flatMap(line => line.split(VALUE).slice(1).flatMap((_, i) => own.map(o => line.split(VALUE).map((part, k) => (k === 0 ? part : `${k === i + 1 ? o : VALUE}${part}`)).join(''))))
  return [...cmd, ...own, ...filled, ...refusalLines()]
}

// gcxVariableRefusal's lines for two and three variables set (every two and every three, named in
// the list's order as the code names them), and each of its lines, one variable's too, with a
// placeholder for the names, which a placeholder alone fills, never a name, so the reason stays
// that of the names' kind: `<name> is set: unset it (unset <name>) and run this again, so …` and
// `<names> are set: unset them (unset <names>) and run this again, so …`. The command prints a
// refusal whole.
function refusalLines() {
  const vars = [...GCX_VARIABLES, ...GRAFANA_OVERRIDES]
  const sets = vars.flatMap((a, i) => [[a], ...vars.slice(i + 1).flatMap((b, j) => [[a, b], ...vars.slice(i + j + 2).map(c => [a, b, c])])])
  const lines = sets.map(set => gcxVariableRefusal(Object.fromEntries(set.map(k => [k, ASIDE]))))
  const named = lines.map(line => line.replace(/^.+? (is|are) set: unset (it|them) \(unset [^)]+\)/, `${HOLE} $1 set: unset $2 (unset ${HOLE})`))
  assert.ok(named.every((line, i) => line !== lines[i] && !line.includes(ASIDE)), 'each refusal names its variables, never a value')
  return [...lines.filter(line => !line.includes(' is set: ')), ...new Set(named)]
}

// Whether `quote` (its placeholders HOLEs) is the whole or a part of `line` (its values VALUEs): each
// HOLE in a VALUE (or in a HOLE of the line, which takes a HOLE alone), and each VALUE one word or
// one quoted of the quote; a letter or a figure of the quote at least is the line's own.
function partOf(quote, line) {
  const seen = new Map()
  const value = text => text === HOLE || /^'[^']*'$/.test(text) || !/[\s']/.test(text)
  // i: where in the quote, j: where in the line, own: a letter or figure matched
  const go = (i, j, own) => {
    if (i === quote.length) return own
    if (j === line.length) return false
    const key = `${i},${j},${own}`
    if (seen.has(key)) return seen.get(key)
    let ok = false
    if (line[j] === VALUE) {
      for (let e = i; e <= quote.length && !ok; e++) if (e === i || value(quote.slice(i, e))) ok = go(e, j + 1, own)
    } else if (quote[i] === line[j]) ok = go(i + 1, j + 1, own || /[\p{L}\p{N}]/u.test(quote[i]))
    seen.set(key, ok)
    return ok
  }
  for (let j = 0; j < line.length; j++) if (go(0, j, false)) return true
  return false
}

// The quotes of the cloud texts: code spans with a space, and the lines of a fenced bash block.
function cloudQuotes(texts) {
  return Object.entries(texts).flatMap(([f, text]) => {
    const fenced = [...text.matchAll(/^ *```(?:bash|sh)\n([\s\S]*?)^ *```$/gm)].flatMap(m => m[1].split('\n').map(l => l.trim()).filter(Boolean))
    const spans = [...text.replace(/^ *```[^\n]*\n[\s\S]*?^ *```$/gm, '').matchAll(/`([^`\n]+)`/g)].map(m => m[1]).filter(s => /\s/.test(s))
    return [...fenced, ...spans].map(quote => ({ f, quote }))
  })
}
function cloudQuotesWrong(texts, lines = cloudLines(), notPrinted = NOT_PRINTED) {
  const out = []
  const quotes = cloudQuotes(texts)
  for (const { f, quote } of quotes) {
    if (notPrinted[quote]) continue
    if (!lines.some(line => partOf(quote.replace(PLACEHOLDER, HOLE), line))) out.push(`${f}: no line of the cloud commands prints ${quote}`)
  }
  for (const quote of Object.keys(notPrinted)) if (!quotes.some(q => q.quote === quote)) out.push(`NOT_PRINTED holds ${quote}, which the texts do not quote`)
  return out
}
// The runbook's step 7 and its items: the lines of cloud push a person meets there.
function pushStepText(runbook) {
  const lines = runbook.split('\n')
  const at = lines.findIndex(l => runbookPins.PUSH_STEP.step.test(l))
  if (at < 0) return ''
  const end = lines.findIndex((l, i) => i > at && !/^ {3}- /.test(l))
  return lines.slice(at, end < 0 ? undefined : end).join('\n')
}
// The agents' page's items that name a cloud command, each with its sub-items.
function cloudItems(stack) {
  const out = []
  let taking = false
  for (const l of stack.split('\n')) {
    if (/^- /.test(l)) taking = /`cloud (?:push|learn|files)\b/.test(l)
    else if (!/^ +\S/.test(l)) taking = false
    if (taking) out.push(l)
  }
  return out.join('\n')
}
const cloudTexts = (stack = read('docs/agents/stack.md')) => ({
  'docs/grafana.md': sectionOf(read('docs/grafana.md'), grafanaPins.CLOUD_SECTION),
  'docs/agents/stack.md': cloudItems(stack),
  [RUNBOOK]: pushStepText(read(RUNBOOK)),
})

test('every line of the cloud commands the docs quote is one the code prints, a placeholder for each value', () => {
  const texts = cloudTexts()
  const lines = cloudLines()
  assert.deepEqual(cloudQuotesWrong(texts, lines), [])
  // presence: the texts quote the lines, and the code's lines are read
  const quotes = cloudQuotes(texts).map(q => q.quote)
  for (const q of grafanaPins.CLOUD_QUOTES) assert.ok(quotes.includes(q), q)
  assert.ok(lines.includes(`keep these for context ${VALUE} in ${VALUE}? [y/N] `))
  assert.ok(lines.includes(`no terminal to ask on: run node scripts/grafana.mjs cloud learn ${VALUE} in your own terminal; nothing written`))
  const plant = (file, from, to) => cloudQuotesWrong(with1(texts, file, x => swap(x, from, to)), lines)
  // planted, each alone: the prompt with (y/N), a word of the stray line changed, a refusal's
  // reason changed, the agents' page's quote changed, a value's placeholder where the code prints words
  assert.deepEqual(plant('docs/grafana.md', 'in <file>? [y/N]`', 'in <file>? (y/N)`'), ['docs/grafana.md: no line of the cloud commands prints keep these for context <context> in <file>? (y/N)'])
  const which = x => x.replace(/ prints .*$/s, ' prints')
  const quoted = line => cloudQuotesWrong(with1(texts, 'docs/grafana.md', x => `${x}\nIt says \`${line}\`.`), lines)
  assert.deepEqual(quoted('<folder> holds <name>, which cloud files does not write, and the gcx line pushes the whole folder: delete it, then run node scripts/grafana.mjs cloud files <context> again; nothing written').map(which), ['docs/grafana.md: no line of the cloud commands prints'])
  assert.deepEqual(quoted('GRAFANA_STACK_ID is set: unset it (unset GRAFANA_STACK_ID) and run this again, so cloud learn and the gcx line cloud files prints both read one context; nothing written').map(which), ['docs/grafana.md: no line of the cloud commands prints'])
  assert.deepEqual(plant('docs/agents/stack.md', '(it has <n> s to answer)', '(it has <n> seconds to answer)').map(which), ['docs/agents/stack.md: no line of the cloud commands prints'])
  assert.deepEqual(quoted('the only <name>'), ['docs/grafana.md: no line of the cloud commands prints the only <name>'])
  assert.deepEqual(quoted('done, nothing else to do'), ['docs/grafana.md: no line of the cloud commands prints done, nothing else to do'])
  // planted: a bullet of the agents' page that names `cloud push` alone, quoting a line push does not print
  const pushBullet = `${read('docs/agents/stack.md')}\n- \`cloud push\` ends \`pushed all <n> to <context>\`.\n`
  assert.deepEqual(cloudQuotesWrong(cloudTexts(pushBullet), lines), ['docs/agents/stack.md: no line of the cloud commands prints pushed all <n> to <context>'])
  // the push item's sub-items read with it: the question quoted there; planted, a sub-item's quote
  // changed, and an item that names no cloud command left out with its sub-items
  assert.ok(texts['docs/agents/stack.md'].includes('`replace the folder skyggn and its 4 dashboards in <context>, edits made there included? [y/N]`'))
  assert.deepEqual(plant('docs/agents/stack.md', 'prints `wrote the 5 files to <folder>`', 'prints `wrote all 5 files to <folder>`'), ['docs/agents/stack.md: no line of the cloud commands prints wrote all 5 files to <folder>'])
  assert.deepEqual(cloudItems('- a list:\n  - `cloud push` ends `pushed all <n>`\n- `cloud files` writes\n  - `x y`\ntext\n  - `z w`\n'), '- `cloud files` writes\n  - `x y`')
  // planted, each alone: the runbook's step 7 quoting the success line, the push question and the keep question as
  // cloud push does not print them; and step 7 read, its items with it
  assert.ok(texts[RUNBOOK].includes('`pushed 5 of 5 to <context>: one push serves every machine that sends to it`'))
  for (const [from, to] of [['pushed 5 of 5 to', 'pushed all 5 to'], ['`replace the folder skyggn and its 4', '`push the folder skyggn and its 4'], ['`keep these for context <context> in <file>?', '`keep these picks?']]) {
    assert.deepEqual(plant(RUNBOOK, from, to).map(which), ['docs/runbook.md: no line of the cloud commands prints'], from)
  }
  // valid: a placeholder for a value, a value for a placeholder, a part of a line
  assert.deepEqual(quoted('asking gcx for the data sources of context <context> (it has <n> s to answer)'), [])
  assert.deepEqual(plant('docs/agents/stack.md', '(it has <n> s to answer)', '(it has 60 s to answer)'), [])
  assert.deepEqual(quoted('remove them, then run node scripts/grafana.mjs cloud files <context> again'), [])
  // valid: the refusal for several variables of each kind, and its placeholder forms, each quoted in
  // the Cloud section; planted, each alone: such a line with a word changed, its names in another
  // order, a reason left out, or a name given another kind's reason
  const so = 'and run this again, so cloud learn and the gcx line cloud files prints both read'
  const current = "gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's"
  const refusal = line => cloudQuotesWrong(with1(texts, 'docs/grafana.md', x => `${x}\nFor several: \`${line}\`.`), lines)
  for (const line of [
    `GRAFANA_SERVER and GRAFANA_TOKEN are set: unset them (unset GRAFANA_SERVER GRAFANA_TOKEN) ${so} the same context; nothing written`,
    `GCX_CONFIG and GRAFANA_ORG_ID are set: unset them (unset GCX_CONFIG GRAFANA_ORG_ID) ${so} gcx's default config and the same context; nothing written`,
    `GCX_CONTEXT and GRAFANA_TOKEN are set: unset them (unset GCX_CONTEXT GRAFANA_TOKEN) ${so} the same context, and ${current}; nothing written`,
    `GCX_CONFIG and GCX_CONTEXT are set: unset them (unset GCX_CONFIG GCX_CONTEXT) ${so} gcx's default config, and ${current}; nothing written`,
    `GCX_CONTEXT, GRAFANA_TOKEN and GRAFANA_STACK_ID are set: unset them (unset GCX_CONTEXT GRAFANA_TOKEN GRAFANA_STACK_ID) ${so} the same context, and ${current}; nothing written`,
    `<names> are set: unset them (unset <names>) ${so} the same context; nothing written`,
    `<name> is set: unset it (unset <name>) ${so} the same context; nothing written`,
    `<names> are set: unset them (unset <names>) ${so} gcx's default config and the same context; nothing written`,
  ]) assert.deepEqual(refusal(line), [], line)
  for (const line of [
    `GRAFANA_SERVER and GRAFANA_TOKEN are set: unset it (unset GRAFANA_SERVER GRAFANA_TOKEN) ${so} the same context; nothing written`,
    `GRAFANA_TOKEN and GRAFANA_SERVER are set: unset them (unset GRAFANA_TOKEN GRAFANA_SERVER) ${so} the same context; nothing written`,
    `GCX_CONFIG and GRAFANA_ORG_ID are set: unset them (unset GCX_CONFIG GRAFANA_ORG_ID) ${so} the same context; nothing written`,
    `GCX_CONTEXT and GRAFANA_TOKEN are set: unset them (unset GCX_CONTEXT GRAFANA_TOKEN) ${so} the same context; nothing written`,
    `<names> are set: unset it (unset <names>) ${so} the same context; nothing written`,
    `<name> is set: unset it (unset <name>) ${so} one context; nothing written`,
    `GCX_CONTEXT is set: unset it (unset GCX_CONTEXT) ${so} gcx's default config; nothing written`,
    `GRAFANA_STACK_ID is set: unset it (unset GRAFANA_STACK_ID) ${so} gcx's default config; nothing written`,
    `GRAFANA_SERVER and GRAFANA_TOKEN are set: unset them (unset GRAFANA_SERVER GRAFANA_TOKEN) ${so} gcx's default config and the same context; nothing written`,
  ]) assert.deepEqual(refusal(line), [`docs/grafana.md: no line of the cloud commands prints ${line}`], line)
  // planted: a NOT_PRINTED entry the texts do not quote
  assert.deepEqual(cloudQuotesWrong(texts, lines, { ...NOT_PRINTED, 'gcx says hello': 'gcx\'s words' }), ['NOT_PRINTED holds gcx says hello, which the texts do not quote'])
  // the reader: a template's value, a quoted string, a regular expression holding a quote skipped
  assert.deepEqual(codeStrings("const a = /'/g; f(`x ${y ? 'z' : `w ${v}`} u`) // `c`\n"), ['z', `w ${VALUE}`, `x ${VALUE} u`])
  assert.ok(partOf(`a ${HOLE} b`, `a ${VALUE} b`) && partOf("a 'my stack' b", `a ${VALUE} b`) && !partOf('a two words b', `a ${VALUE} b`) && !partOf(HOLE, `${VALUE} x`))
})

// The variables cloud push, cloud learn and cloud files refuse, as the docs name them: the Cloud section of
// docs/grafana.md names each of GRAFANA_OVERRIDES and both GCX_VARIABLES in code; the agents' page
// names each, or a family of them as `GRAFANA_TLS_*` after its count in words.
const COUNT_WORDS = { two: 2, three: 3, four: 4, five: 5 }
function refusedNamesWrong(texts, names = [...GCX_VARIABLES, ...GRAFANA_OVERRIDES]) {
  const out = []
  const g = texts['docs/grafana.md']
  for (const k of names) if (!g.includes(`\`${k}\``)) out.push(`docs/grafana.md: the Cloud section does not name ${k}`)
  const s = texts['docs/agents/stack.md']
  const families = Object.fromEntries([...s.matchAll(/\b(two|three|four|five) `(GRAFANA_[A-Z]+_)\*`/g)].map(m => [m[2], COUNT_WORDS[m[1]]]))
  for (const [prefix, n] of Object.entries(families)) {
    const members = names.filter(k => k.startsWith(prefix) && !Object.keys(families).some(o => o.length > prefix.length && k.startsWith(o)))
    if (members.length !== n) out.push(`docs/agents/stack.md: ${n} ${prefix}*, the list has ${members.length}`)
  }
  for (const k of names) if (!s.includes(`\`${k}\``) && !Object.keys(families).some(prefix => k.startsWith(prefix))) out.push(`docs/agents/stack.md: does not name ${k}`)
  return out
}

test('the docs name each variable the cloud commands refuse, gcx\'s runtime overrides and GCX_CONFIG and GCX_CONTEXT', () => {
  const texts = cloudTexts()
  assert.deepEqual(refusedNamesWrong(texts), [])
  // presence: the list is read, gcx's setup guide's fourteen and the two of gcx's own
  assert.equal(GRAFANA_OVERRIDES.length + GCX_VARIABLES.length, 16)
  const plant = (file, from, to) => refusedNamesWrong(with1(texts, file, x => swap(x, from, to)))
  // planted, each alone: one left out of step 3, a family's count wrong, one more in the list
  assert.deepEqual(plant('docs/grafana.md', '`GRAFANA_CLOUD_OAUTH_URL` and ', ''), ['docs/grafana.md: the Cloud section does not name GRAFANA_CLOUD_OAUTH_URL'])
  assert.deepEqual(plant('docs/agents/stack.md', 'the four `GRAFANA_CLOUD_*`', 'the three `GRAFANA_CLOUD_*`'), ['docs/agents/stack.md: 3 GRAFANA_CLOUD_*, the list has 4'])
  assert.deepEqual(plant('docs/agents/stack.md', '`GRAFANA_USER`, ', ''), ['docs/agents/stack.md: does not name GRAFANA_USER'])
  assert.deepEqual(refusedNamesWrong(texts, [...GCX_VARIABLES, ...GRAFANA_OVERRIDES, 'GRAFANA_URL']), ['docs/grafana.md: the Cloud section does not name GRAFANA_URL', 'docs/agents/stack.md: does not name GRAFANA_URL'])
})

// --- the names the dashboards' runbook gives ---

// Every name of the tree docs/dashboards.md gives in its code, held to the tree: each path is there
// (a bare file name in one of the folders the runbook works in), each constant is defined in the
// file it is said to be in (`NAME`, `file` or `NAME` in `file`), else in some script, each spec named
// is a spec file, and each command is a script there, `node scripts/grafana.mjs <command>` and
// `cloud <verb>` ones the command takes. The names the fifth-dashboard recipe makes up, the folders
// of the API and the uids are not paths of the tree; a run's own log is written by the run.
const MADE_UP = dashboardsPins.MADE_UP
const BARE_IN = ['', 'internal/dashboards', 'internal/queries', 'cmd/skyggn-dashboards', 'grafana/dashboards', 'grafana/folders', 'scripts', 'scripts/lib', 'scripts/specs']
// the words of a message the runbook quotes that read as a constant, and the variables of the environment
const NOT_CONSTANTS = dashboardsPins.NOT_CONSTANTS
const ENVIRONMENT = /^(?:PATH|HOME|SKYGGN_[A-Z_]+|GCX_[A-Z_]+)$/
function dashboardsNamesWrong(text, root, help) {
  const out = []
  const has = rel => existsSync(join(root, rel))
  const scripts = ['scripts', 'scripts/lib', 'scripts/specs'].flatMap(d => readdirSync(join(root, d)).filter(f => f.endsWith('.mjs')).map(f => `${d}/${f}`))
  const sourceOf = rel => readFileSync(join(root, rel), 'utf8')
  const defines = (rel, name) => new RegExp(`^(?:export )?(?:const|let|var|function) ${name}\\b`, 'm').test(sourceOf(rel))
  const fenced = [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)].map(m => m[1])
  const spans = [...text.replace(/^```[^\n]*\n([\s\S]*?)^```$/gm, '').matchAll(/`([^`\n]+)`/g)].map(m => m[1])
  const lineWords = fenced.flatMap(b => b.split('\n')).filter(l => !/^\s*(?:\/\/|func |return |\w+\(|\.|"|\{|\})/.test(l.trim()) && !/^[\t ]/.test(l)).flatMap(l => l.split(/\s+/))
  // paths
  const bare = name => BARE_IN.find(d => has(join(d, name)))
  for (const s of new Set([...spans, ...lineWords])) {
    if (/\s|[<>*$]|\.\.\./.test(s) || MADE_UP.includes(s) || /^\w[\w.-]*\.app\//.test(s) || /^skyggn-[\w-]+\//.test(s)) continue
    const path = s.replace(/\/$/, '')
    if (path.includes('/')) { if (!has(path)) out.push(`${s}: no such path`) }
    else if (/^[\w-]+\.(?:go|mjs|json|md|sh|ya?ml|mod|sum|ts)$/.test(path) && bare(path) === undefined) out.push(`${s}: no such file`)
  }
  // specs: a word of lower case joined by dashes, and the names a loop over the specs runs
  const loop = fenced.join('\n').match(/^for s in ([\w -]+); do node --test scripts\/specs\/\$s\.spec\.mjs/m)?.[1].trim().split(/\s+/) ?? []
  for (const s of new Set([...spans.filter(x => /^[a-z]+(?:-[a-z]+)+$/.test(x) && !/^skyggn-/.test(x)), ...loop])) if (!has(`scripts/specs/${s}.spec.mjs`)) out.push(`${s}: no such spec`)
  // constants, each in the file it is said to be in
  const said = new Map()
  for (const [, names, file] of text.matchAll(/((?:`[A-Z][A-Z0-9_]+`(?:,? (?:or|and) )?)+)(?:, | in | \()`([\w./-]+\.mjs)`/g)) {
    for (const [, n] of names.matchAll(/`([A-Z][A-Z0-9_]+)`/g)) said.set(n, [...(said.get(n) ?? []), file])
  }
  for (const s of new Set(spans.map(x => x.match(/^([A-Z][A-Z0-9_]+)=\S*$/)?.[1]).filter(x => x && ENVIRONMENT.test(x)))) if (!scripts.some(f => sourceOf(f).includes(`env.${s}`))) out.push(`${s}: no script reads it`)
  for (const s of new Set(spans.filter(x => /^[A-Z][A-Z0-9_]+$/.test(x) && x.length > 2))) {
    if (NOT_CONSTANTS.includes(s)) continue
    if (ENVIRONMENT.test(s)) { if (!scripts.some(f => sourceOf(f).includes(`env.${s}`))) out.push(`${s}: no script reads it`); continue }
    for (const file of said.get(s) ?? []) {
      const rel = file.includes('/') ? file : (bare(file) !== undefined ? join(bare(file), file) : file)
      if (!has(rel)) out.push(`${s}: in ${file}, which is no file`)
      else if (!defines(rel, s)) out.push(`${s}: not defined in ${file}`)
    }
    if (!said.has(s) && !scripts.some(f => defines(f, s))) out.push(`${s}: defined in no script`)
  }
  // commands
  const commands = helpCommands(help)
  const verbs = help.split('\n').slice(help.split('\n').findIndex(l => /^ {2}cloud /.test(l)) + 1).filter(l => /^ {18}\w/.test(l)).map(l => l.trim().split(' ')[0])
  for (const s of new Set([...spans, ...fenced.flatMap(b => b.split('\n'))])) {
    const node = s.match(/^node (scripts\/[\w-]+\.mjs)(?: (\w+))?/)
    if (node && !has(node[1])) out.push(`${s}: no script ${node[1]}`)
    else if (node?.[2] && node[1] === 'scripts/grafana.mjs' && !commands.includes(node[2])) out.push(`${s}: ${node[2]} is no command of scripts/grafana.mjs`)
    const cloud = s.match(/^cloud (\w+)$/)
    if (cloud && (!commands.includes('cloud') || !verbs.includes(cloud[1]))) out.push(`${s}: scripts/grafana.mjs takes no cloud ${cloud[1]}`)
  }
  return out
}

test('every path, spec, constant and command docs/dashboards.md names is in the tree, each constant in the file it is said to be in', () => {
  const text = read('docs/dashboards.md')
  const help = stackHelp()
  assert.deepEqual(dashboardsNamesWrong(text, ROOT, help), [])
  // presence: the runbook names paths, specs, constants said in their files, and commands of each kind
  for (const name of dashboardsPins.NAMED) assert.ok(text.includes(`\`${name}\``), name)
  assert.ok(dashboardsPins.SAID_IN.every(s => text.includes(s)))
  const plant = (from, to) => dashboardsNamesWrong(swap(text, from, to), ROOT, help)
  // planted, each alone: a misspelled path, bare file and spec; a renamed constant, one said in
  // another file, one said beside another; a script that is none, a command and a verb not taken
  assert.deepEqual(plant('`internal/dashboards/layout.go`', '`internal/dashboards/layouts.go`'), ['internal/dashboards/layouts.go: no such path'])
  // every place it is named, misspelled
  assert.deepEqual(dashboardsNamesWrong(text.replaceAll('`internal/queries/queries.go`', '`internal/query/queries.go`'), ROOT, help), ['internal/query/queries.go: no such path'])
  assert.deepEqual(plant('to `theLayout`, `files_test.go`', 'to `theLayout`, `file_test.go`'), ['file_test.go: no such file'])
  assert.deepEqual(plant('`grafana-dashboards` fails `token totals', '`grafana-dashbords` fails `token totals'), ['grafana-dashbords: no such spec'])
  assert.deepEqual(plant('grafana-identity grafana-alloy-check what-leaves docs', 'grafana-identity grafana-alloy-checks what-leaves docs'), ['grafana-alloy-checks: no such spec'])
  assert.deepEqual(plant('`PICKER_KEYS` in `scripts/lib/what-leaves.mjs`', '`PICKER_KEY` in `scripts/lib/what-leaves.mjs`'), ['PICKER_KEY: not defined in scripts/lib/what-leaves.mjs'])
  assert.deepEqual(plant('`PICKER_KEYS` in `scripts/lib/what-leaves.mjs`', '`PICKER_KEYS` in `scripts/lib/grafana-check.mjs`'), ['PICKER_KEYS: not defined in scripts/lib/grafana-check.mjs'])
  assert.deepEqual(plant('`FROM_DASHBOARD`, `scripts/lib/grafana-usage.mjs`', '`FROM_DASHBOARD`, `scripts/lib/grafana-check.mjs`'), ['FROM_DASHBOARD: not defined in scripts/lib/grafana-check.mjs'])
  assert.deepEqual(plant('`MUST_HAVE_DATA` or `MAY_BE_EMPTY`, `scripts/lib/grafana-check.mjs`', '`MUST_HAVE_DATA` or `MAY_BE_EMPTY`, `scripts/lib/what-leaves.mjs`'), ['MUST_HAVE_DATA: not defined in scripts/lib/what-leaves.mjs', 'MAY_BE_EMPTY: not defined in scripts/lib/what-leaves.mjs'])
  assert.deepEqual(plant('to `NUMBERS` in `docs.spec.mjs`', 'to `NUMBER` in `docs.spec.mjs`'), ['NUMBER: not defined in docs.spec.mjs'])
  assert.deepEqual(plant('in `DROPS_SESSION`, since', 'in `DROP_SESSION`, since'), ['DROP_SESSION: defined in no script'])
  assert.deepEqual(plant('with `SKYGGN_WANT_GO=1` it fails', 'with `SKYGGN_WANTS_GO=1` it fails'), ['SKYGGN_WANTS_GO: no script reads it'])
  assert.deepEqual(plant('written by `node scripts/what-leaves.mjs`', 'written by `node scripts/what-leave.mjs`'), ['node scripts/what-leave.mjs: no script scripts/what-leave.mjs'])
  assert.deepEqual(plant('`node scripts/grafana.mjs usage`', '`node scripts/grafana.mjs usages`'), ['node scripts/grafana.mjs usages: usages is no command of scripts/grafana.mjs'])
  assert.deepEqual(plant('what `cloud files` writes', 'what `cloud file` writes'), ['cloud file: scripts/grafana.mjs takes no cloud file'])
  // valid: the names the fifth-dashboard recipe makes up, a path with a trailing slash, a uid's panel
  assert.deepEqual(plant('`internal/dashboards/layout.go`', '`internal/dashboards/`'), [])
  assert.deepEqual(plant('what `cloud files` writes', 'what `cloud learn` writes'), [])
})

// The quick set: the loop of docs/dashboards.md's recipes runs the specs CLAUDE.md's quick set names, in its order.
const quickLoopOf = text => text.match(/^for s in ([\w -]+); do node --test scripts\/specs\/\$s\.spec\.mjs/m)?.[1].trim().split(/\s+/) ?? []
const quickSetOf = text => [...(text.match(/^- Then the quick set of the specs that read the files, one at a time: ([^;\n]+);/m)?.[1] ?? '').matchAll(/`([\w-]+)`/g)].map(m => m[1])
function quickSetWrong(dashboards, claude) {
  const loop = quickLoopOf(dashboards)
  const set = quickSetOf(claude)
  if (!loop.length || !set.length) return [`no quick set read: ${loop.length ? 'CLAUDE.md' : 'docs/dashboards.md'}`]
  return JSON.stringify(loop) === JSON.stringify(set) ? [] : [`docs/dashboards.md's quick set runs ${loop.join(' ')}, and CLAUDE.md's names ${set.join(' ')}`]
}

test('the quick set docs/dashboards.md runs is the one CLAUDE.md names, spec for spec and in its order', () => {
  const [dashboards, claude] = [read('docs/dashboards.md'), read('CLAUDE.md')]
  assert.deepEqual(quickSetWrong(dashboards, claude), [])
  // presence: both read, the generator's spec among them
  assert.ok(quickLoopOf(dashboards).includes('doc-tables') && quickSetOf(claude).length === quickLoopOf(dashboards).length)
  // planted: a spec left out of the loop; one left out of CLAUDE.md's; the loop's order changed
  assert.deepEqual(quickSetWrong(swap(dashboards, ' dashboard-files doc-tables ', ' dashboard-files '), claude).length, 1)
  assert.deepEqual(quickSetWrong(dashboards, swap(claude, '`dashboard-files`, `doc-tables`, ', '`dashboard-files`, ')).length, 1)
  assert.deepEqual(quickSetWrong(swap(dashboards, 'what-leaves docs ', 'docs what-leaves '), claude).length, 1)
  assert.deepEqual(quickSetWrong('no loop', claude), ['no quick set read: docs/dashboards.md'])
})

// docs/agents/testing.md lists each block scripts/doc-tables.mjs writes, by its name, once, and no other.
const blocksListed = text => [...text.matchAll(/^ {2}- `([\w-]+)` in \[/gm)].map(m => m[1])
function blocksListWrong(testing, blocks = Object.keys(BLOCKS)) {
  const listed = blocksListed(testing)
  return [
    ...blocks.filter(b => !listed.includes(b)).map(b => `docs/agents/testing.md does not list the block ${b}`),
    ...listed.filter((b, i) => !blocks.includes(b) || listed.indexOf(b) !== i).map(b => `docs/agents/testing.md lists ${b}, ${blocks.includes(b) ? 'twice' : 'which is no block of scripts/doc-tables.mjs'}`),
  ]
}

test('docs/agents/testing.md lists each block scripts/doc-tables.mjs writes, and no other', () => {
  const testing = read('docs/agents/testing.md')
  assert.deepEqual(blocksListWrong(testing), [])
  assert.equal(blocksListed(testing).length, Object.keys(BLOCKS).length)
  // planted: a block's line taken out; a block listed that the generator does not write; one listed twice
  const line = testing.split('\n').find(l => l.startsWith('  - `gcx-variables` in ['))
  assert.deepEqual(blocksListWrong(swap(testing, `${line}\n`, '')), ['docs/agents/testing.md does not list the block gcx-variables'])
  assert.deepEqual(blocksListWrong(swap(testing, `${line}\n`, `${line}\n  - \`ports\` in [SECURITY.md](../../SECURITY.md), from the compose files.\n`)), ['docs/agents/testing.md lists ports, which is no block of scripts/doc-tables.mjs'])
  assert.deepEqual(blocksListWrong(swap(testing, `${line}\n`, `${line}\n${line}\n`)), ['docs/agents/testing.md lists gcx-variables, twice'])
})

// Every SKYGGN_ variable a person's page names is read by a shipped file that is no page, spec or test: a script, the
// mod, a compose file or a config (as env.NAME, env['NAME'], $NAME, ${NAME or NAME=).
const READERS = ['scripts', 'mod/hooks', 'grafana', '.github']
function readerTexts() {
  return Object.fromEntries(READERS.flatMap(d => readdirSync(join(ROOT, d), { recursive: true }).map(f => `${d}/${String(f).split('\\').join('/')}`))
    .filter(f => !/^scripts\/specs\/|^grafana\/dashboards\/|\.(?:md|png|json)$/.test(f) && statSync(join(ROOT, f)).isFile()).map(f => [f, read(f)]))
}
function variablesWrong(docs, texts) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const name of new Set([...text.matchAll(/\bSKYGGN_[A-Z0-9_]*[A-Z0-9]\b/g)].map(m => m[0]))) {
      const reads = new RegExp(`(?:env\\.|env\\[['"]|\\$\\{?)${name}\\b|\\b${name}=`)
      if (!Object.values(texts).some(t => reads.test(t))) out.push(`${f}: ${name}: no script, compose file or config reads it`)
    }
  }
  return out
}

test('every SKYGGN_ variable a person\'s page names is one a script, a compose file or a config reads', () => {
  const docs = userDocs()
  const texts = readerTexts()
  assert.ok('scripts/run-tests.sh' in texts && 'grafana/docker-compose.yml' in texts && !Object.keys(texts).some(f => f.startsWith('scripts/specs/')))
  assert.deepEqual(variablesWrong(docs, texts), [])
  // presence: the names are read on the page on development, the runbook and grafana.md
  for (const [f, name] of [['docs/development.md', 'SKYGGN_TEST_UNCAPPED'], [RUNBOOK, 'SKYGGN_GRAFANA_OFFSET'], ['docs/grafana.md', 'SKYGGN_GRAFANA_RETENTION_DAYS']]) assert.ok(docs[f].includes(name), name)
  // planted: a variable renamed in the script that reads it, and a page naming one nothing reads
  const renamed = { ...texts, 'scripts/run-tests.sh': texts['scripts/run-tests.sh'].replaceAll('SKYGGN_TEST_UNCAPPED', 'SKYGGN_TESTS_UNCAPPED') }
  assert.deepEqual(variablesWrong(docs, renamed), ['docs/development.md: SKYGGN_TEST_UNCAPPED: no script, compose file or config reads it'])
  assert.deepEqual(variablesWrong({ 'README.md': 'Set `SKYGGN_MADE_UP=1`.' }, texts), ['README.md: SKYGGN_MADE_UP: no script, compose file or config reads it'])
})

// --- what the pages say they rest on ---

// The page on development names the license's spec where the specs are listed, and every spec it names is there; the
// stack's page says whose memory the machine's figures are on macOS.
function restsWrong(docs, exists = f => existsSync(join(ROOT, f))) {
  const out = []
  const dev = docs['docs/development.md']
  for (const spec of developmentPins.TESTING.specs) if (!(sectionOf(dev, developmentPins.TESTING.heading) ?? '').includes(`\`${spec}\``)) out.push(`docs/development.md: Testing does not name ${spec}`)
  for (const m of dev.matchAll(/`(scripts\/specs\/[\w.-]+\.spec\.mjs)`/g)) if (!exists(m[1])) out.push(`docs/development.md: ${m[1]} is not there`)
  const figures = sectionOf(docs['docs/grafana.md'], grafanaPins.FIGURES.heading) ?? ''
  if (!figures.includes(grafanaPins.FIGURES.macOS)) out.push("docs/grafana.md: The machine's own figures does not say whose they are on macOS")
  return out
}

test('the page on development names the license spec, every spec it names is there, and the machine\'s figures on macOS are said', () => {
  const docs = userDocs()
  assert.deepEqual(restsWrong(docs), [])
  const plant = (file, from, to) => restsWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: a spec unnamed, a spec misnamed, the macOS clause gone
  assert.deepEqual(plant('docs/development.md', '`scripts/specs/license.spec.mjs` holds', '`scripts/specs/licenses.spec.mjs` holds'), ['docs/development.md: Testing does not name scripts/specs/license.spec.mjs', 'docs/development.md: scripts/specs/licenses.spec.mjs is not there'])
  assert.deepEqual(plant('docs/grafana.md', `; ${grafanaPins.FIGURES.macOS}`, ''), ["docs/grafana.md: The machine's own figures does not say whose they are on macOS"])
  // valid: another spec named beside them
  assert.deepEqual(plant('docs/development.md', '`scripts/specs/license.spec.mjs` holds', '`scripts/specs/docs.spec.mjs` and `scripts/specs/license.spec.mjs` hold'), [])
})

// --- beside Grafana's own Claude Code tools ---

// Imported here, beside the one check that reads it.
import { exportKeys } from '../lib/grafana.mjs'

// The note in docs/grafana.md: both of Grafana's tools named; the one address Claude Code's export goes
// to, by the endpoint key `on` writes; a copy forwarded with `start --to`, linked to its section; a
// managed key winning over what `on` writes, which on, start and doctor say in a line naming the file
// and the key; and no word that sells.
// The managed keys Claude Code's monitoring page gives a removal for, as a page names them.
const REMOVING = grafanaPins.REMOVING
const BESIDE = grafanaPins.BESIDE
function besideWrong(docs, managed = managedLine) {
  const note = sectionOf(docs['docs/grafana.md'], BESIDE.heading)
  if (note === null) return ["docs/grafana.md: no section Beside Grafana's own Claude Code tools"]
  const flat = note.replace(/\s+/g, ' ')
  const out = []
  for (const tool of BESIDE.tools) if (!flat.includes(tool)) out.push(`the note does not name ${tool}`)
  const endpoint = 'OTEL_EXPORTER_OTLP_ENDPOINT'
  if (!exportKeys(4318).some(k => k.path.join('.') === `env.${endpoint}`)) out.push(`on does not write ${endpoint}`)
  if (!flat.includes(BESIDE.oneAddress(endpoint))) out.push('the note does not say the export goes to one address')
  if (!flat.includes(BESIDE.startTo)) out.push('the note does not point to start --to')
  if (!flat.includes(BESIDE.managedWins)) out.push('the note does not say a managed key wins')
  if (!flat.includes(BESIDE.managedNamed)) out.push('the note does not say on, start and doctor name the managed key')
  const line = managed('/etc/claude-code/managed-settings.json', [endpoint])
  if (!line.includes('/etc/claude-code/managed-settings.json') || !line.includes(endpoint)) out.push('the managed line does not name the file and the key')
  // what a managed key removes, in the managed line's own words, and no wider: for the keys Claude
  // Code's monitoring page gives a removal for, so the line of an exporter selector, a signal's own
  // endpoint or the temporality preference says none, and the note, and any other page that says a removal,
  // name those keys, each the keys the line says it of. The line also says whose rules they are; a page says
  // what happens, with or without that clause.
  const removes = line.match(/removes the developer-set keys that conflict with it\b/)?.[0]
  if (!removes) out.push('the managed line does not say what a managed key removes')
  else if (!flat.includes(removes)) out.push('the note does not say what a managed key removes in the managed line\'s words')
  if (/\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', ['OTEL_LOGS_EXPORTER']))) out.push('the managed line says a selector removes keys')
  const said = keys => keys.every(k => /\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', [k])))
  const unsaid = keys => keys.every(k => !/\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', [k])))
  if (removes && (!said([...REMOVING.matchAll(/`(\w+)`/g)].map(m => m[1])) || !said(['OTEL_EXPORTER_OTLP_LOGS_HEADERS', 'OTEL_EXPORTER_OTLP_METRICS_CLIENT_KEY', 'OTEL_EXPORTER_OTLP_TRACES_CLIENT_CERTIFICATE'])
    || !unsaid(['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT', 'OTEL_EXPORTER_OTLP_LOGS_PROTOCOL']))) out.push('the managed line says the removal of other keys than the docs name')
  if (removes && !flat.includes(BESIDE.bound(REMOVING, removes))) out.push('the note does not bound what a managed key removes to the keys the page names')
  for (const [f, text] of Object.entries(docs)) {
    if (f === 'docs/grafana.md' || !removes) continue
    const page = text.replace(/\s+/g, ' ')
    if (page.split('Claude Code removes').length > page.split(`${REMOVING}, Claude Code ${removes}`).length) out.push(`${f} does not bound what a managed key removes to the keys the page names`)
  }
  // the integration's headers key, which on neither writes nor removes, taken out before on --force
  if (exportKeys(4318).some(k => /HEADERS/.test(k.path.join('.')))) out.push('on writes a headers key')
  if (!BESIDE.headers.every(h => flat.includes(h))) out.push("the note does not say to take the integration's headers key out before on --force")
  // agento11y's local mode as its own page words it: no Grafana Cloud credentials, no claim about the network
  if (!flat.includes(BESIDE.localMode)) out.push("the note does not say agento11y's local mode as its page does")
  if (BESIDE.network.test(flat)) out.push('the note says what agento11y needs of the network')
  const pitch = flat.match(BESIDE.pitch)
  if (pitch) out.push(`the note sells: ${pitch[0]}`)
  return out
}

test('the note beside Grafana\'s own Claude Code tools names both, the one address, start --to and the managed key, and sells nothing', () => {
  const docs = userDocs()
  assert.deepEqual(besideWrong(docs), [])
  const plant = (from, to) => besideWrong(with1(docs, 'docs/grafana.md', t => swap(t, from, to)))
  // planted: the heading gone, a tool unnamed, each sentence gone, a word that sells, a managed line without its key
  assert.deepEqual(plant("### Beside Grafana's own Claude Code tools", '### Grafana\'s tools'), ["docs/grafana.md: no section Beside Grafana's own Claude Code tools"])
  assert.deepEqual(plant('- **agento11y**, Grafana Labs', '- Grafana Labs'), ['the note does not name **agento11y**'])
  assert.deepEqual(plant("Claude Code's export goes to the one address", "Claude Code's export goes to an address"), ['the note does not say the export goes to one address'])
  assert.deepEqual(plant('with `start --to` ([Forwarding', 'with `start` ([Forwarding'), ['the note does not point to start --to'])
  assert.deepEqual(plant(BESIDE.managedWins, 'A managed key matters'), ['the note does not say a managed key wins'])
  assert.deepEqual(plant(', and so does `node scripts/grafana.mjs doctor`', ''), ['the note does not say on, start and doctor name the managed key'])
  assert.deepEqual(plant('four dashboards in a Grafana Cloud stack', 'four dashboards, better ones, in a Grafana Cloud stack'), ['the note sells: better'])
  assert.deepEqual(besideWrong(docs, file => `${file} sets a key`), ['the managed line does not name the file and the key', 'the managed line does not say what a managed key removes'])
  // planted: the removal said of a selector; a removal said on the runbook, and on the README, without the keys the
  // page names or with more; valid: said with them, wrapped, with or without whose rules they are
  assert.deepEqual(besideWrong(docs, (file, keys) => `${file} sets ${keys}: so Claude Code's own export takes this, and removes the developer-set keys that conflict with it, by Claude Code's rules`), ['the managed line says a selector removes keys', 'the managed line says the removal of other keys than the docs name'])
  const said = (file, sentence) => besideWrong(with1(docs, file, t => `${t}\n${sentence}\n`))
  const bound = file => [`${file} does not bound what a managed key removes to the keys the page names`]
  const removal = 'Claude Code removes the developer-set keys that conflict with it'
  assert.deepEqual(said(RUNBOOK, `A managed key wins, and ${removal}.`), bound(RUNBOOK))
  assert.deepEqual(said('README.md', `A managed key wins, and ${removal}.`), bound('README.md'))
  assert.deepEqual(said(RUNBOOK, `A managed key wins, and, for an \`OTEL_EXPORTER_OTLP_*\` key, ${removal}.`), bound(RUNBOOK))
  assert.deepEqual(said(RUNBOOK, `A managed key wins, and, for an ${REMOVING.replace("or one signal's own)", "or one signal's own, or the temporality preference)")}, ${removal}.`), bound(RUNBOOK))
  assert.deepEqual(said(RUNBOOK, `A managed key wins, and, for an ${REMOVING}, ${removal}.`), [])
  assert.deepEqual(said(RUNBOOK, `A managed key wins, and, for an ${REMOVING.replace(', `OTEL_EXPORTER_OTLP_CLIENT_KEY`, ', ',\n`OTEL_EXPORTER_OTLP_CLIENT_KEY`, ')}, ${removal}, by Claude Code's rules.`), [])
  // planted: the note's bound widened to every OTEL_EXPORTER_OTLP_ key, a key the page gives no removal for named;
  // the managed line saying the removal of the temporality preference, or of a signal's own endpoint
  assert.deepEqual(plant(`for a managed ${REMOVING}, Claude`, 'for a managed `OTEL_EXPORTER_OTLP_*` key Claude'), ['the note does not bound what a managed key removes to the keys the page names'])
  assert.deepEqual(plant('`OTEL_EXPORTER_OTLP_PROTOCOL` or credential key', '`OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` or credential key'), ['the note does not bound what a managed key removes to the keys the page names'])
  for (const key of ['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT']) {
    assert.deepEqual(besideWrong(docs, (file, keys) => managedLine(file, keys[0] === key ? ['OTEL_EXPORTER_OTLP_ENDPOINT'] : keys).replace('OTEL_EXPORTER_OTLP_ENDPOINT', keys.join())), ['the managed line says the removal of other keys than the docs name'], key)
  }
  assert.deepEqual(besideWrong(docs, (file, keys) => managedLine(file, keys[0] === 'OTEL_EXPORTER_OTLP_LOGS_HEADERS' ? ['OTEL_LOGS_EXPORTER'] : keys)), ['the managed line says the removal of other keys than the docs name'])
  // planted: the wider claim of what a managed key removes, the headers key unsaid, agento11y said wider than its page
  assert.deepEqual(plant('Claude Code removes the developer-set keys that conflict with it', 'Claude Code removes the ones set elsewhere'), ["the note does not say what a managed key removes in the managed line's words", 'the note does not bound what a managed key removes to the keys the page names'])
  assert.deepEqual(plant('which `on` neither writes nor removes: take it out of the settings before `on --force`, or', 'which `on` leaves; so'), ["the note does not say to take the integration's headers key out before on --force"])
  assert.deepEqual(plant('which needs no Grafana Cloud credentials', 'which needs no account or network access'), ["the note does not say agento11y's local mode as its page does", 'the note says what agento11y needs of the network'])
  // valid: the note's lines wrapped elsewhere; the note's removal said with whose rules they are too
  assert.deepEqual(plant("Claude Code's export goes to the one address", "Claude Code's export goes\nto the one address"), [])
  assert.deepEqual(plant('conflict with it at startup', "conflict with it, by Claude Code's rules, at startup"), [])
})

// The runbook's step for the dashboards in Grafana Cloud gives both ways: pushed with `cloud push`, and by hand
// (the import, or gcx step by step), each linked to its section of docs/grafana.md.
function pushStepWrong(docs) {
  const section = sectionOf(docs[RUNBOOK], runbookPins.CLOUD.heading) ?? ''
  const step = section.split('\n').find(l => runbookPins.PUSH_STEP.step.test(l))
  if (!step) return ['the runbook has no step 7 for the dashboards in Grafana Cloud']
  const want = runbookPins.PUSH_STEP.want
  const out = want.filter(w => !step.includes(w)).map(w => `step 7 does not give ${w}`)
  const headings = docs['docs/grafana.md'].split('\n').filter(l => /^#+ /.test(l)).map(l => l.replace(/^#+ /, ''))
  for (const h of grafanaPins.PUSH_HEADINGS) if (!headings.includes(h)) out.push(`docs/grafana.md has no section ${h}`)
  return out
}

test('the runbook\'s step for the dashboards in Grafana Cloud gives the gcx push and the import, each linked', () => {
  const docs = userDocs()
  assert.deepEqual(pushStepWrong(docs), [])
  const plant = (file, from, to) => pushStepWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: the push's link misspelled, cloud push gone, the import's page unnamed, a section renamed
  assert.deepEqual(plant(RUNBOOK, '](grafana.md#pushed-with-gcx)', '](grafana.md#push-with-gcx)'), ['step 7 does not give ](grafana.md#pushed-with-gcx)'])
  assert.deepEqual(plant(RUNBOOK, 'then run `node scripts/grafana.mjs cloud push` in', 'then run gcx in'), ['step 7 does not give `node scripts/grafana.mjs cloud push`'])
  assert.deepEqual(plant(RUNBOOK, "Grafana's **Import** page", "Grafana's import"), ["step 7 does not give Grafana's **Import** page"])
  assert.deepEqual(plant('docs/grafana.md', '### Imported by hand', '### By hand'), ['docs/grafana.md has no section Imported by hand'])
  // valid: the two ways in the other order
  const step = docs[RUNBOOK].split('\n').find(l => l.startsWith('7. Put the'))
  const [head, rest] = step.split(' Pushed: ')
  const [pushed, byHand] = rest.split(' By hand: ')
  assert.deepEqual(plant(RUNBOOK, step, `${head} By hand: ${byHand} Pushed: ${pushed}`), [])
})

// docs/dashboards.md says what a recipe does as an example, never as a run told after the fact, and says
// that the checks do not run the recipe that needs the network.
const TOLD = dashboardsPins.TOLD
function recipesWrong(docs) {
  const text = docs['docs/dashboards.md']
  const out = text.split('\n').flatMap((l, i) => (TOLD.test(l) ? [`docs/dashboards.md:${i + 1}: ${l.match(TOLD)[0]}`] : []))
  if (!text.includes(dashboardsPins.NO_NETWORK)) out.push('docs/dashboards.md does not say the checks do not run the recipe that needs the network')
  return out
}

test('docs/dashboards.md gives each recipe as an example, never as a run told after, and says which recipe the checks do not run', () => {
  const docs = userDocs()
  assert.deepEqual(recipesWrong(docs), [])
  const plant = (from, to) => recipesWrong(with1(docs, 'docs/dashboards.md', t => swap(t, from, to)))
  const NO_NETWORK = dashboardsPins.NO_NETWORK
  const at = docs['docs/dashboards.md'].split('\n').findIndex(l => l.includes(NO_NETWORK)) + 1
  assert.ok(at > 0)
  // planted: the download line as a run, a recipe told as tried
  assert.deepEqual(plant(NO_NETWORK, 'This recipe was run with the network.'),
    [`docs/dashboards.md:${at}: was run`, 'docs/dashboards.md does not say the checks do not run the recipe that needs the network'])
  assert.deepEqual(plant(NO_NETWORK, `${NO_NETWORK} Tried: it worked.`), [`docs/dashboards.md:${at}: Tried:`])
  // valid: a run of a command named as what a person does
  assert.deepEqual(plant(NO_NETWORK, `${NO_NETWORK} Run it on a machine with the network.`), [])
})

// --- the sentences held in their bounded words ---

// Every Markdown file that ships: a person's docs, CLAUDE.md and the agents' pages.
const allDocs = () => ({ ...userDocs(), 'CLAUDE.md': read('CLAUDE.md'), ...Object.fromEntries(readdirSync(join(ROOT, 'docs/agents')).filter(f => f.endsWith('.md')).map(f => [`docs/agents/${f}`, read(`docs/agents/${f}`)])) })
// What the managed line says a managed key removes, in its own words (whose rules they are left out): a page that says
// it says these words.
const REMOVES = managedLine('<file>', ['OTEL_EXPORTER_OTLP_ENDPOINT']).match(/removes the developer-set keys that conflict with it\b/)?.[0] ?? 'the managed line says nothing of what it removes'
// The first line /skyggn-grafana says once the address answered with a redirect: the mod's own words.
const REDIRECT_SAID = grafanaSays({ endpoint: 'https://otel.example.com', reports: false, grafana: '', sent: { ok: true, at: 1 }, sessionId: '', redirected: true }).split('\n')[0]
// The sentences each held to its bounded words, the file that says them (lines joined, so a wrap does not matter): a
// limit, a source linked on the words that state another product's behavior, a claim kept no wider than it is true.
const SAYS = PAGES.flatMap(p => p.says({ REMOVES, REDIRECT_SAID }))
// The wider claims, refused in every Markdown file that ships, each named by what it would claim.
const NOT_SAID = joined('notSaid')
function saidWrong(docs, says = SAYS, notSaid = NOT_SAID) {
  const flat = Object.fromEntries(Object.entries(docs).map(([f, text]) => [f, text.replace(/\s+/g, ' ')]))
  const out = says.filter(s => !(flat[s.file] ?? '').includes(s.says)).map(s => `${s.file} does not say ${s.why}`)
  for (const [f, text] of Object.entries(flat)) for (const n of notSaid) if (n.re.test(text)) out.push(`${f}: ${n.why}`)
  return out
}

test('the sentences held in their bounded words are said in them, and the wider claims are refused', () => {
  const docs = allDocs()
  for (const f of ['README.md', 'CLAUDE.md', RUNBOOK, 'docs/agents/testing.md', 'docs/agents/collector.md']) assert.ok(f in docs, f)
  assert.ok(REMOVES.startsWith('removes the developer-set keys'), REMOVES)
  assert.deepEqual(saidWrong(docs), [])
  // planted: each sentence gone, and each wider claim put back in the file it was in
  for (const s of SAYS) assert.deepEqual(saidWrong({ ...docs, [s.file]: docs[s.file].replace(/\s+/g, ' ').replace(s.says, '') }, [s], []), [`${s.file} does not say ${s.why}`], s.says)
  const back = joined('notSaidBack')
  for (const n of NOT_SAID) assert.ok(back.some(([, line]) => n.re.test(line)), n.why)
  for (const [file, line] of back) assert.deepEqual(saidWrong({ ...docs, [file]: `${docs[file]}\n${line}\n` }), NOT_SAID.filter(n => n.re.test(line)).map(n => `${file}: ${n.why}`), line)
  for (const [, line] of back) assert.equal(NOT_SAID.filter(n => n.re.test(line)).length, 1, line)
  // valid: a sentence wrapped over lines, a remote watched over a day said so, Ubuntu named as a system, both dashboards of two,
  // guards and a default in sentences of their own
  const wrapped = SAYS[0].says.replace(' after the Enter ', '\nafter the Enter\n')
  assert.deepEqual(saidWrong({ ...docs, 'docs/grafana.md': docs['docs/grafana.md'].replace(/\s+/g, ' ').replace(SAYS[0].says, wrapped) }), [])
  assert.deepEqual(saidWrong({ ...docs, 'docs/guide.md': `${docs['docs/guide.md']}\nIt reads no false reset, as a remote watched over a day showed.\nIt runs on Ubuntu, and on macOS under Docker. The two it pushes are both dashboards a person keeps.\nIts guards check a tool call. The export is off by default.\n` }), [])
  // valid: a variable set during early access, a /clear beside a /branch in either order, a store that keeps off, a top line of the scale, a check named as CI names it
  // valid: another copy named, with this folder's copy loaded or not loaded, in clauses of their own
  assert.deepEqual(saidWrong({ ...docs, [RUNBOOK]: `${docs[RUNBOOK]}\nThe settings name another copy of skyggn; this folder's copy is loaded.\nThe settings name another skyggn, and this folder's is not loaded.\n` }), [])
  assert.deepEqual(saidWrong({ ...docs, 'docs/guide.md': `${docs['docs/guide.md']}\nA variable set during early access does nothing on these builds.\nA \`/branch\` or a \`/clear\` keeps it off.\nA \`/clear\` or a \`/branch\` keeps it off, with the store.\nThe top line is the first round figure. The \`hologram images\` check draws it.\n` }), [])
})

// --- the install by name ---

// The line that installs skyggn by name, built from the marketplace file's plugin and the manifest's repository, and where
// each page that gives it misses it: the README in a text block under `### The mod alone` and its shell form, the runbook and CLAUDE.md.
function installMisses(docs, plugin = JSON.parse(read('.claude-plugin/plugin.json')), market = JSON.parse(read('.claude-plugin/marketplace.json'))) {
  const repo = String(plugin.repository ?? '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/)?.[1]
  if (!repo) return [`plugin.json's repository is not a GitHub repository: ${plugin.repository}`]
  const out = []
  if (market.owner?.name !== repo.split('/')[0]) out.push(`marketplace.json's owner is not ${repo.split('/')[0]}`)
  const listed = market.plugins?.find(p => p.name === plugin.name)
  if (!listed) return [...out, `marketplace.json does not list ${plugin.name}`]
  const line = `/plugin install ${plugin.name} --marketplace ${repo}`
  const id = `${plugin.name}@${market.name}`
  const alone = (docs['README.md'].split(readmePins.MOD_ALONE)[1] ?? '').split(/^#{2,3} /m)[0]
  if (!alone.includes(`\`\`\`text\n${line}\n\`\`\``)) out.push(`README.md: no text block under ### The mod alone that holds ${line}`)
  if (!alone.includes(`\`claude plugin install ${plugin.name} --marketplace ${repo}\``)) out.push(`README.md: no shell form of ${line} under ### The mod alone`)
  for (const cmd of ['update', 'uninstall']) if (!alone.includes(`\`claude plugin ${cmd} ${id}\``)) out.push(`README.md: no claude plugin ${cmd} ${id}`)
  for (const f of [RUNBOOK, 'CLAUDE.md']) if (!docs[f].includes(`\`${line}\``)) out.push(`${f}: does not give ${line}`)
  return out
}

test('the README, the runbook and CLAUDE.md give the line that installs skyggn by name, with the manifest\'s repository and the marketplace\'s id', () => {
  const docs = { ...userDocs(), 'CLAUDE.md': read('CLAUDE.md') }
  assert.deepEqual(installMisses(docs), [])
  const line = '/plugin install skyggn --marketplace ymur-studio/skyggn'
  // planted: the README's block gone, the line under another heading, another owner everywhere, the runbook's line gone,
  // a manifest that names another repository, a marketplace of another name
  assert.ok(installMisses({ ...docs, 'README.md': docs['README.md'].replace(`\`\`\`text\n${line}\n\`\`\`\n`, '') }).some(m => /text block/.test(m)))
  assert.ok(installMisses({ ...docs, 'README.md': docs['README.md'].replace('### The mod alone\n', '### Another way\n') }).some(m => /text block/.test(m)))
  const owner = Object.fromEntries(Object.entries(docs).map(([f, t]) => [f, t.replaceAll('ymur-studio/skyggn', 'another-owner/skyggn')]))
  assert.deepEqual(installMisses(owner), ['README.md: no text block under ### The mod alone that holds ' + line, 'README.md: no shell form of ' + line + ' under ### The mod alone', `${RUNBOOK}: does not give ${line}`, `CLAUDE.md: does not give ${line}`])
  assert.deepEqual(installMisses({ ...docs, [RUNBOOK]: docs[RUNBOOK].replaceAll(line, '/plugin install skyggn') }), [`${RUNBOOK}: does not give ${line}`])
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'))
  assert.equal(installMisses(docs, { ...plugin, repository: 'https://github.com/someone-else/skyggn' }).length, 5)
  const market = JSON.parse(read('.claude-plugin/marketplace.json'))
  assert.deepEqual(installMisses(docs, plugin, { ...market, name: 'tools' }), ['README.md: no claude plugin update skyggn@tools', 'README.md: no claude plugin uninstall skyggn@tools'])
})

// --- the specs that need more than Node ---

// The specs that draw with the DejaVu fonts: those that take the image check's library, or render through the look
// kit's renderers or resvg itself. `specs`: each spec's path and its text.
const DRAWS = /\.\.\/lib\/visual\.mjs|\brenderPng\b|\brenderWindow\b|\bnew Resvg\b/
function fontSpecsWrong(text, specs) {
  const section = sectionOf(text, developmentPins.FONTS.heading) ?? ''
  const first = section.split('\n').find(l => l.trim()) ?? ''
  const named = new Set([...first.matchAll(/`(scripts\/specs\/[\w.-]+\.spec\.mjs)`/g)].map(m => m[1]))
  const drawing = Object.entries(specs).filter(([, src]) => DRAWS.test(src)).map(([f]) => f)
  const out = drawing.filter(f => !named.has(f)).map(f => `${f} draws with the fonts, and With Node alone does not name it`)
  for (const f of named) if (!drawing.includes(f)) out.push(`${f} is named as needing the fonts, and draws nothing with them`)
  if (!developmentPins.FONTS.says.test(first)) out.push('With Node alone does not say the fonts at their path')
  return out
}

test('the page on development names each spec that draws with the DejaVu fonts, and only those, beside Node and npm install', () => {
  const text = read('docs/development.md')
  const specs = Object.fromEntries(readdirSync(join(ROOT, 'scripts/specs')).filter(f => f.endsWith('.spec.mjs')).map(f => [`scripts/specs/${f}`, read(`scripts/specs/${f}`)]))
  // presence: visual.spec draws through the image check's library, look.spec through the look kit's window, and docs.spec nothing
  assert.ok(DRAWS.test(specs['scripts/specs/visual.spec.mjs']) && DRAWS.test(specs['scripts/specs/look.spec.mjs']) && !DRAWS.test(specs['scripts/specs/docs.spec.mjs'].replace(/^const DRAWS = .*$/m, '')))
  assert.deepEqual(fontSpecsWrong(text, specs), [])
  const plant = (from, to) => fontSpecsWrong(swap(text, from, to), specs)
  // planted: the spec unnamed, the fonts' path unsaid, another spec that renders
  assert.deepEqual(plant('and `scripts/specs/visual.spec.mjs` needs the DejaVu fonts too', 'and a spec needs the DejaVu fonts too'), ['scripts/specs/visual.spec.mjs draws with the fonts, and With Node alone does not name it', 'With Node alone does not say the fonts at their path'])
  assert.deepEqual(plant('`scripts/specs/look.spec.mjs` draws with them too, and passes without them. ', ''), ['scripts/specs/look.spec.mjs draws with the fonts, and With Node alone does not name it'])
  assert.deepEqual(plant(', at their path in [What it needs](#what-it-needs): two', ': two'), ['With Node alone does not say the fonts at their path'])
  assert.deepEqual(fontSpecsWrong(text, { ...specs, 'scripts/specs/layers.spec.mjs': `${specs['scripts/specs/layers.spec.mjs']}\nrenderPng(svg, 10)\n` }), ['scripts/specs/layers.spec.mjs draws with the fonts, and With Node alone does not name it'])
  assert.deepEqual(plant('`scripts/specs/look.spec.mjs` draws with them too', '`scripts/specs/look.spec.mjs` and `scripts/specs/layers.spec.mjs` draw with them too'), ['scripts/specs/layers.spec.mjs is named as needing the fonts, and draws nothing with them'])
  // valid: the guard's run line below it names another spec, which needs nothing more
  assert.deepEqual(plant('node --test scripts/specs/docs.spec.mjs', 'node --test scripts/specs/license.spec.mjs'), [])
})

// --- every spec a doc names is there ---

// Each spec a shipped Markdown file names that is not in scripts/specs: a path `scripts/specs/<name>.spec.mjs`
// anywhere, and each bare `<name>` of a quick set, the names after "quick set …:" up to the sentence's end or a `;`.
function specsNamedWrong(docs, has = name => existsSync(join(ROOT, 'scripts/specs', `${name}.spec.mjs`))) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const [, name] of text.matchAll(/scripts\/specs\/([\w.-]+)\.spec\.mjs/g)) if (!has(name)) out.push(`${f}: scripts/specs/${name}.spec.mjs is not there`)
    for (const [, list] of text.matchAll(/\bquick set\b[^:\n.;]*:([^;\n]*?)(?:;|\.(?:\s|$)|\n|$)/g)) {
      for (const [, name] of list.matchAll(/`([a-z][a-z0-9-]*)`/g)) if (!has(name)) out.push(`${f}: the quick set's ${name} is no spec`)
    }
  }
  return out
}

test('every spec a shipped page names, by its path or in a quick set, is in scripts/specs', () => {
  const docs = allDocs()
  assert.deepEqual(specsNamedWrong(docs), [])
  // presence: CLAUDE.md's quick set and grafana.md's are read, name by name
  let seen = 0
  specsNamedWrong(docs, name => { seen += 1; return true })
  assert.ok(seen > 20, `${seen} spec names read`)
  const plant = (file, from, to) => specsNamedWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: a spec that is not there named in CLAUDE.md's quick set, in grafana.md's, as a path in the agents' pages
  assert.deepEqual(plant('CLAUDE.md', '`what-leaves`, `docs`, `dashboard-files`', '`what-leaves`, `docs`, `made-up-check`, `dashboard-files`'), ["CLAUDE.md: the quick set's made-up-check is no spec"])
  assert.deepEqual(specsNamedWrong(with1(docs, 'docs/grafana.md', t => `${t}\nRun \`node --test scripts/specs/made-up-check.spec.mjs\`.\n`)), ['docs/grafana.md: scripts/specs/made-up-check.spec.mjs is not there'])
  assert.deepEqual(plant('docs/development.md', '`scripts/specs/license.spec.mjs` holds', '`scripts/specs/made-up-check.spec.mjs` holds'), ['docs/development.md: scripts/specs/made-up-check.spec.mjs is not there'])
  // valid: a quick set that ends its sentence, a name after it in another sentence, a code span with spaces in it
  assert.deepEqual(plant('CLAUDE.md', '`grafana-cloud`; `scripts/ci.sh` runs the whole.', '`grafana-cloud`. The `made-up-check` runs elsewhere; `scripts/ci.sh` runs the whole.'), [])
  assert.deepEqual(specsNamedWrong({ 'docs/x.md': 'The quick set: `node --test scripts/specs/docs.spec.mjs` and `go test`.\n' }), [])
})

// Each test a shipped Markdown file names that is not in tests/: every name of `test <name>` or `tests <name>, <name>
// and <name>`, each name in a code span.
function testsNamedWrong(docs, has = name => existsSync(join(ROOT, 'tests', `${name}.test.tsx`))) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const [run] of text.matchAll(/\btests? `[a-z][a-z0-9-]*`(?:(?:, | and | or )`[a-z][a-z0-9-]*`)*/g)) {
      for (const [, name] of run.matchAll(/`([a-z][a-z0-9-]*)`/g)) if (!has(name)) out.push(`${f}: test ${name} is not in tests/`)
    }
  }
  return out
}

test('every test a shipped page names, as test or tests and a name in a code span, is in tests/', () => {
  const docs = allDocs()
  assert.deepEqual(testsNamedWrong(docs), [])
  // presence: the agents' pages are read, name by name
  const seen = []
  testsNamedWrong(docs, name => { seen.push(name); return true })
  assert.ok(seen.length > 20, `${seen.length} test names read`)
  for (const name of ['backdrop-set', 'off-theme', 'rows-picture']) assert.ok(seen.includes(name), name)
  const plant = (file, from, to) => testsNamedWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: a name that is not there, last of two on an agents' page, alone in another's, and on a person's page
  assert.deepEqual(plant('docs/agents/engine.md', 'tests `backdrop-set` and `off-theme`', 'tests `backdrop-set` and `off-themes`'), ['docs/agents/engine.md: test off-themes is not in tests/'])
  assert.deepEqual(testsNamedWrong(with1(docs, 'docs/guide.md', t => `${t}\nHeld by test \`off-themes\`.\n`)), ['docs/guide.md: test off-themes is not in tests/'])
  assert.deepEqual(testsNamedWrong({ 'docs/agents/x.md': 'Held by tests `pane`, `made-up-check` or `band`.\n' }), ['docs/agents/x.md: test made-up-check is not in tests/'])
  // valid: a spec's name after another word, and a code span after the name that is no test
  assert.deepEqual(testsNamedWrong({ 'docs/x.md': 'The spec `made-up-check` runs; test `still` over `madeUpLayers`.\n' }), [])
})

// --- what it can reach, the ports, and what doctor prints of a remote ---

// The README's bullets under "What it can reach", each with the call types or events it says, and the call types
// no bullet says, each with why it reaches nothing outside Claude Code. A call type of tests/allowed-calls.txt in
// neither fails, so a new one is said or placed in the README's pins.
const REACH = readmePins.REACH
const NO_REACH = readmePins.NO_REACH
// `calls` and `hooks`: the two lists' lines; `sources`: the hooks' files by name; `readme`: the README.
function reachWrong(readme, calls, hooks, sources) {
  const out = []
  const section = (sectionOf(readme, readmePins.REACH_SECTION) ?? '').replace(/\s+/g, ' ')
  if (!section) return ['README.md: no section What it can reach']
  for (const r of REACH) if (!section.includes(r.says)) out.push(`What it can reach does not say: ${r.says}`)
  const placed = new Set([...REACH.flatMap(r => r.calls), ...Object.keys(NO_REACH)])
  for (const c of calls) if (!placed.has(c)) out.push(`${c} is a call type no bullet says and none is placed`)
  for (const c of placed) if (!calls.includes(c)) out.push(`${c} is placed, and tests/allowed-calls.txt has no such call type`)
  for (const h of REACH.flatMap(r => r.hooks)) if (!hooks.includes(h)) out.push(`${h} is said, and tests/allowed-hooks.txt has no such event`)
  const all = Object.entries(sources)
  const sites = re => all.flatMap(([f, src]) => [...src.matchAll(re)].map(m => [f, m]))
  // the tools: each $.tool.call names its tool as a literal, and the bullet names each, counted
  const toolCalls = sites(/\$\.tool\.call\(/g)
  const tools = [...new Set(sites(/\$\.tool\.call\(\{ tool: '(\w+)'/g).map(([, m]) => m[1]))]
  if (toolCalls.length !== sites(/\$\.tool\.call\(\{ tool: '\w+'/g).length) out.push('a tool call whose tool this spec cannot read')
  if (!section.includes(readmePins.toolsBullet(tools))) out.push(`the tools bullet does not name ${tools.join(', ')}`)
  // the one file: the store, reached in picks.ts alone
  const store = sites(/\$\.store\.\w+\(/g).map(([f]) => f)
  if (store.some(f => f !== 'picks.ts')) out.push(`the store is reached outside picks.ts: ${[...new Set(store)].join(', ')}`)
  // the one kind of message, sent to an agent
  const sends = sites(/\$\.session\.send\(([^)]*)\)/g)
  if (sends.length !== 1 || !/to: \{ agentId:/.test(sends[0]?.[1][1] ?? '')) out.push(`$.session.send is called ${sends.length} times, or to no agent`)
  // the one address: every fetch is the records' or the point's, in records.ts
  const fetches = sites(/\$\.http\.fetch\(/g).map(([f]) => f)
  if (fetches.some(f => f !== 'records.ts')) out.push(`a fetch outside records.ts: ${[...new Set(fetches)].join(', ')}`)
  return out
}

test('the README\'s What it can reach says each call type of tests/allowed-calls.txt the mod reaches out with, and each bullet holds to the call sites', () => {
  const readme = read('README.md')
  const lines = file => read(file).split('\n').filter(Boolean)
  const calls = lines('tests/allowed-calls.txt')
  const hooks = lines('tests/allowed-hooks.txt')
  const src = hookSources()
  assert.deepEqual(reachWrong(readme, calls, hooks, src), [])
  const plant = (from, to) => reachWrong(swap(readme, from, to), calls, hooks, src)
  // planted: the store bullet as two files, the tool bullet naming another tool
  assert.deepEqual(plant('- It writes one file: Claude Code\'s plugin store,', '- It writes two files: Claude Code\'s plugin store,'), ["What it can reach does not say: It writes one file: Claude Code's plugin store"])
  assert.deepEqual(plant('- It calls one tool, `TaskStop`, when', '- It calls one tool, `Bash`, when'), ['What it can reach does not say: It calls one tool, `TaskStop`, when you press **yes, stop**.', 'the tools bullet does not name TaskStop'])
  // planted: a new call type, a second tool, the store reached in another file, a second message, a fetch elsewhere
  assert.deepEqual(reachWrong(readme, [...calls, '$.env.set'], hooks, src), ['$.env.set is a call type no bullet says and none is placed'])
  const withSrc = (file, extra) => reachWrong(readme, calls, hooks, { ...src, [file]: `${src[file]}\n${extra}\n` })
  assert.deepEqual(withSrc('acts.ts', "await $.tool.call({ tool: 'Bash', command: 'ls' })"), ['the tools bullet does not name Bash, TaskStop'])
  assert.deepEqual(withSrc('acts.ts', 'await $.tool.call(args)'), ['a tool call whose tool this spec cannot read'])
  assert.deepEqual(withSrc('band.tsx', "await $.store.set('k', 1)"), ['the store is reached outside picks.ts: band.tsx, picks.ts'])
  assert.deepEqual(withSrc('acts.ts', "await $.session.send({ text: 'hi' })"), ['$.session.send is called 2 times, or to no agent'])
  assert.deepEqual(withSrc('export.ts', "$.http.fetch('https://made-up.example')"), ['a fetch outside records.ts: export.ts, records.ts'])
  // valid: the bullets in another order, and the tool named again in a comment
  // the bullets of What the mod alone does, above Check it yourself
  const section = sectionOf(readme, readmePins.REACH_SECTION).split(/^### /m)[0]
  const bullets = section.split('\n').filter(l => l.startsWith('- '))
  assert.deepEqual(reachWrong(swap(readme, bullets.join('\n'), [...bullets].reverse().join('\n')), calls, hooks, src), [])
  assert.deepEqual(withSrc('acts.ts', '// the stop calls TaskStop through $.tool.call, in changes.ts'), [])
})

// --- every word of the levels, of the lines around them and of Check it yourself, held to what it rests on ---

// The levels' figures as the block reach-levels reads them, read when a test first asks.
let levelsRead
const levelsOf = () => (levelsRead ??= reachLevels.read(ROOT))
// Each file under mod/ (what an install by name copies), as find -type f lists them: its path and its bytes.
function modFiles() {
  const walk = dir => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const rel = `${dir}/${e.name}`
    return e.isDirectory() ? walk(rel) : e.isFile() ? [rel] : []
  })
  return Object.fromEntries(walk('mod').map(f => [f, readFileSync(join(ROOT, f))]))
}
// A file's text, or a plant's in its place; and the files under mod/ as text with a plant's files in theirs (a new
// path among them adds a file).
const at = (code, rel) => code[rel] ?? read(rel)
const modTexts = code => ({ ...Object.fromEntries(Object.entries(modFiles()).map(([f, b]) => [f, b.toString('latin1')])), ...Object.fromEntries(Object.entries(code).filter(([f]) => f.startsWith('mod/'))) })
// Each line of the files under mod/ that holds words: [file, line].
const modLines = (code, words) => Object.entries(modTexts(code)).flatMap(([f, text]) => text.split('\n').filter(l => l.includes(words)).map(l => [f, l]))
let stackCommands
// The checks that work a pin's words out from the code, by name: each gives what it finds wrong. `code` holds a plant's
// files by path, and may hold `commands` (the stack's), `binds` (the stack's listen addresses), `blocks` (BLOCKS) or
// `rests` (RESTS's pins) in place of the tree's.
const RESTS_CHECKS = {
  // no call type the mod makes could listen, and every one is placed by what it reaches (reachWrong)
  'no port': code => {
    const calls = at(code, 'tests/allowed-calls.txt').split('\n').filter(Boolean)
    const placed = new Set([...REACH.flatMap(r => r.calls), ...Object.keys(NO_REACH)])
    return [...calls.filter(c => /listen|serve|socket|port\b|bind|\.net\b/i.test(c)).map(c => `${c} may open a port`), ...calls.filter(c => !placed.has(c)).map(c => `${c} is placed nowhere`)]
  },
  'empty address': code => ['.claude-plugin/plugin.json', 'mod/.claude-plugin/plugin.json'].filter(f => JSON.parse(at(code, f)).userConfig?.otlpEndpoint?.default !== '').map(f => `${f}: otlpEndpoint is not empty by default`),
  'fetch in records': code => modLines(code, '$.http.fetch(').filter(([f]) => f !== 'mod/hooks/records.ts').map(([f]) => `a fetch in ${f}`),
  'store in picks': code => [...new Set(modLines(code, '$.store.').filter(([f]) => f !== 'mod/hooks/picks.ts').map(([f]) => f))].map(f => `the store reached in ${f}`),
  // one send, to the agent, with the typed body: in acts.ts's one send case, the body is exactly the words typed, trimmed,
  // and given no other value there; and the words typed reach that case as typed: the one send act built outside the
  // scenarios is the message box's, which hands on its text alone, the act's type holds the text as given, and each send
  // act of the scenarios goes to a demo agent (whose send case tells what it would have sent, and sends nothing)
  'one send': code => {
    const out = []
    const SEND = /\bdo['"]?\s*:\s*['"`]send['"`]/
    const BOX = "onSubmit={text => perform($, { do: 'send', id: c.id, text })}"
    const TYPE = "| { do: 'send'; id: string; text: string }"
    const built = Object.entries(modTexts(code)).flatMap(([f, text]) => text.split('\n').filter(l => SEND.test(l)).map(l => [f, l.trim()]))
    for (const [f, l] of built) {
      const fine = f === 'mod/hooks/pane.tsx' ? l.endsWith(BOX) && l.split(SEND).length === 2
        : f === 'mod/hooks/scenarios.ts' ? l === TYPE || [...l.matchAll(/do: 'send', id: ([^,}]+)/g)].every(m => m[1].trim().startsWith("'demo-")) && l.split(SEND).length - 1 === [...l.matchAll(/do: 'send', id: /g)].length
          : false
      if (!fine) out.push(`a send act in ${f} that is not the message box's, handing on its text alone: ${l}`)
    }
    if (built.filter(([f, l]) => f === 'mod/hooks/pane.tsx' && l.endsWith(BOX)).length !== 1) out.push('the message box does not build the one send act')
    if (built.filter(([, l]) => l === TYPE).length !== 1) out.push(`the send act's type is not ${TYPE}`)
    const sends = modLines(code, '$.session.send(')
    if (sends.length !== 1 || !sends[0][1].includes('$.session.send({ to: { agentId: act.id }, text: body })')) out.push(`$.session.send is called ${sends.length} times, or with other words than the typed body`)
    const cases = at(code, 'mod/hooks/acts.ts').split(/\n\s*case '/).slice(1).filter(part => part.startsWith("send'"))
    if (cases.length !== 1) return [...out, `acts.ts has ${cases.length} send cases`]
    const lines = cases[0].split('\n').map(l => l.trim())
    if (!lines.some(l => l.includes('$.session.send('))) out.push('the send is not in the send case')
    const body = lines.filter(l => /\bbody\s*(?:[-+*/%&|^]|\*\*|\?\?|&&|\|\|)?=(?![=>])|\bbody\s*(?:\+\+|--)|(?:\+\+|--)\s*body\b|\b(?:const|let|var)\s*[{[][^=]*\bbody\b[^=]*[}\]]\s*=/.test(l))
    if (body.length !== 1 || body[0] !== 'const body = act.text.trim()') out.push(`the send case gives body ${body.length ? `other words: ${body.join('; ')}` : 'no value'}`)
    // and the act reaches that case as perform was handed it: in acts.ts (its comment lines aside) act is only ever read a
    // field at a time, never given a new value, spread, handed whole to a call or another name, or written to, but where
    // perform takes it and where the switch's last arm checks no act is left
    const ACT_WHOLE = ['async function perform($: EngineInterface, act: Act, options: StepOptions = {}): Promise<void> {', 'const unhandled: never = act']
    for (const l of at(code, 'mod/hooks/acts.ts').split('\n').map(x => x.trim()).filter(x => !x.startsWith('//'))) {
      if (/(?<![.\w$])act\b(?!\??\.\w)/.test(l) && !ACT_WHOLE.includes(l)) out.push(`acts.ts handles the act whole, not a field of it, so what is sent may not be what was typed: ${l}`)
      else if (/(?<![.\w$])act(?:\??\.\w+)+\s*(?:[-+*/%&|^]|\*\*|\?\?|&&|\|\|)?=(?![=>])|(?<![.\w$])act(?:\??\.\w+)+\s*(?:\+\+|--)|(?:\+\+|--|\bdelete)\s*act\b/.test(l)) out.push(`acts.ts writes to a field of the act, so what is sent may not be what was typed: ${l}`)
    }
    return out
  },
  // a stop is the engine's TaskStop, called in stopTask alone, which refuses a demo's id and which acts.ts calls only in
  // a confirm-stop case; every confirm-stop act is the yes of a confirmRow, whose button says yes, stop, but in acts.ts
  // (inside a confirm-stop case) and in the scenarios (its type, and the demo's runs, each on a demo's id)
  'stop at yes': code => {
    const out = []
    const changes = at(code, 'mod/hooks/changes.ts')
    const body = changes.match(/\nasync function stopTask\([\s\S]*?\n\}\n/)?.[0] ?? ''
    const calls = modLines(code, '$.tool.call(')
    if (!body || calls.length !== (body.match(/\$\.tool\.call\(/g) ?? []).length) out.push('a tool call outside stopTask')
    const callers = modLines(code, 'stopTask(').filter(([f, l]) => !(f === 'mod/hooks/changes.ts' && /async function stopTask\(/.test(l)))
    if (callers.some(([f]) => f !== 'mod/hooks/acts.ts')) out.push(`stopTask called in ${[...new Set(callers.map(([f]) => f))].join(', ')}`)
    for (const part of at(code, 'mod/hooks/acts.ts').split(/\n\s*case '/).slice(1)) if (part.includes('stopTask(') && !part.startsWith('confirm-stop')) out.push(`stopTask called in the case ${part.split("'")[0]}`)
    if (!body.includes("if (isDemoId(id)) return 'a demo agent has no task'")) out.push("stopTask does not refuse a demo's id")
    const inConfirm = l => at(code, 'mod/hooks/acts.ts').split(/\n\s*case '/).slice(1).some(part => part.startsWith('confirm-stop') && part.split('\n').includes(l))
    const demoOnly = l => /^\s*\| \{ do: 'confirm-stop[\w-]*'; id: string \}$/.test(l) || [...l.matchAll(/do: 'confirm-stop[\w-]*', id: ([^ }]+)/g)].every(m => m[1].startsWith("'demo-"))
    for (const [f, l] of modLines(code, "do: 'confirm-stop")) {
      const fine = f === 'mod/hooks/acts.ts' ? inConfirm(l) : f === 'mod/hooks/scenarios.ts' ? demoOnly(l) : l.includes('confirmRow(')
      if (!fine) out.push(`a confirm-stop act in ${f} that is no confirmRow's yes: ${l.trim()}`)
    }
    if (!at(code, 'mod/hooks/pane.tsx').includes('label="yes, stop" onPress={act(yes)}')) out.push("confirmRow's yes does not say yes, stop")
    return out
  },
  'plugin id': code => {
    const market = JSON.parse(at(code, '.claude-plugin/marketplace.json'))
    const ids = market.plugins.filter(p => p.source === './mod').map(p => `${p.name}@${market.name}`)
    return ids.length === 1 && ids[0] === 'skyggn@skyggn' ? [] : [`the plugin an install by name takes is ${ids.join(', ') || 'none'}`]
  },
  'stack outside mod': code => [
    ...Object.keys(modTexts(code)).filter(f => f.endsWith('grafana.mjs') || f.startsWith('mod/scripts/')).map(f => `${f}: the stack's command under mod/`),
    ...(JSON.parse(at(code, 'package.json')).bin?.skyggn === 'scripts/grafana.mjs' ? [] : ["package.json's bin is not scripts/grafana.mjs"]),
  ],
  'stack commands': code => {
    const commands = code.commands ?? (stackCommands ??= helpCommands(stackHelp()))
    return ['setup', 'start', 'stop', 'token', 'cloud'].filter(c => !commands.includes(c)).map(c => `${c} is no command of node scripts/grafana.mjs`)
  },
  'levels figures': code => {
    try {
      const bind = reachLevels.oneBind(code.binds ?? reachLevels.bindsOf(ROOT))
      if (!/^(?:127\.\d+\.\d+\.\d+|::1)$/.test(bind)) return [`the stack listens on ${bind}, which is not this machine's own address`]
      return bind === levelsOf().bind ? [] : [`the stack listens on ${bind}`]
    } catch (err) { return [err.message] }
  },
  'levels block': code => {
    const blocks = code.blocks ?? BLOCKS
    if (blocks['reach-levels'] !== reachLevels) return ['the block reach-levels is not scripts/lib/doc-tables/reach-levels.mjs']
    return Object.keys(filesOf(ROOT, ['reach-levels'])).length === 2 ? [] : ['the block reach-levels gives no two pictures']
  },
  'three checks': (code, readme) => {
    const items = itemsOf(sectionOf(readme, readmePins.CHECK_SECTION) ?? '').filter(i => i.startsWith('- '))
    const said = (sectionOf(readme, readmePins.CHECK_SECTION) ?? '').match(/^(\w+) checks, for a reader/m)?.[1]
    return said === capital(WORDS[items.length]) ? [] : [`Check it yourself says ${said} checks and holds ${items.length}`]
  },
  'four call types': (code, readme) => {
    const line = readme.replace(/\s+/g, ' ').match(/The line at the top rests on (\w+) of them: ([^.]*(?:\.[a-z][^.]*)*)\./)
    if (!line) return ['no line names the call types the line at the top rests on']
    const named = [...line[2].matchAll(/`(\$\.[a-z]+\.[a-z]+)`/g)].map(m => m[1])
    const calls = at(code, 'tests/allowed-calls.txt').split('\n').filter(Boolean)
    const reached = REACH.flatMap(r => r.calls)
    return [
      ...(line[1] === WORDS[named.length] ? [] : [`it says ${line[1]} and names ${named.length}`]),
      ...named.filter(c => !calls.includes(c) || !reached.includes(c)).map(c => `${c} is no call type a bullet of What the mod alone does says`),
    ]
  },
  // every cell of the levels' table is the pins placed there, and each of those pins rests on code, or is a half that
  // names the page it rests on
  'cells held': (code, readme) => {
    const rests = (code.rests ?? readmePins.RESTS(restsArgs())).filter(r => !r.step)
    // a page's heading says nothing a cell says: a half rests on the page's own sentence, so its words are no heading
    // whole, and, found in the page, are found outside its headings (a part of a heading alone is refused too)
    const flat = s => s.replace(/\s+/g, ' ')
    const heading = (f, words) => words.trim().startsWith('#') || at(code, f).split('\n').some(l => /^#+ /.test(l) && l.replace(/^#+ /, '').trim() === words.trim())
      || (flat(at(code, f)).includes(flat(words)) && !flat(at(code, f).split('\n').filter(l => !/^#+ /.test(l)).join('\n')).includes(flat(words)))
    return [...(cellsWrong(readme, rests).length ? ['a cell of the table is not the pins placed there'] : []), ...rests.filter(r => r.at && !r.checks?.length && !(r.on ?? []).some(([f]) => !f.endsWith('.md')) && !(r.half && (r.on ?? []).some(([f]) => f.endsWith('.md')))).map(r => `the cell pin "${r.says}" rests on no code and names no page`),
      ...rests.filter(r => r.at && r.half).flatMap(r => (r.on ?? []).filter(([f, w]) => f.endsWith('.md') && heading(f, w)).map(([f, w]) => `the cell pin "${r.says}" rests on the heading ${w.trim()} of ${f}, not on a sentence there`))]
  },
  // every file under mod/ is UTF-8 text: it decodes, and holds no control character but a tab, a line feed or a carriage
  // return (a NUL, or the bytes of a picture or a program, fail)
  'mod files text': code => Object.entries({ ...modFiles(), ...Object.fromEntries(Object.entries(code).filter(([f]) => f.startsWith('mod/')).map(([f, s]) => [f, Buffer.isBuffer(s) ? s : Buffer.from(s, 'utf8')])) }).flatMap(([f, bytes]) => {
    let text
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return [`${f} is not text: it is not UTF-8`] }
    const control = text.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/)
    return control ? [`${f} is not text: it holds the control character ${control[0].charCodeAt(0)}`] : []
  }),
  // stop keeps the data: stopCmd in scripts/grafana.mjs deletes, moves and empties nothing, runs no reset and asks Docker
  // for no down -v (the specs grafana-start and grafana-token run stop and hold every file of the data folder)
  'stop keeps data': code => {
    const body = at(code, 'scripts/grafana.mjs').match(/\nasync function stopCmd\([\s\S]*?\n\}\n/)?.[0]
    if (!body) return ['no async function stopCmd in scripts/grafana.mjs']
    const found = [...body.matchAll(/\b(?:rmSync|rmdirSync|unlinkSync|renameSync|truncateSync|rm|rmdir|unlink|rename|truncate|reset\w*|wipe\w*)\s*\(|['"](?:-v|--volumes)['"]/g)].map(m => m[0])
    return found.map(w => `stopCmd holds ${w}`)
  },
  'fetch lines': code => modLines(code, '$.http.fetch').filter(([f]) => f !== 'mod/hooks/records.ts').map(([f]) => `a line that holds $.http.fetch in ${f}`),
  // the bullets of What the mod alone does, each held to the two lists and the call sites (reachWrong)
  'reach bullets': (code, readme) => {
    const listed = f => at(code, f).split('\n').filter(Boolean)
    const planted = Object.entries(code).filter(([f]) => /^mod\/hooks\/[^/]+\.tsx?$/.test(f)).map(([f, s]) => [f.slice('mod/hooks/'.length), s])
    return reachWrong(readme, listed('tests/allowed-calls.txt'), listed('tests/allowed-hooks.txt'), { ...hookSources(), ...Object.fromEntries(planted) })
  },
}
const capital = s => s[0].toUpperCase() + s.slice(1)
// The figures RESTS's words take: the levels' as reach-levels reads them, and the counts FACTS reads.
const restsArgs = (facts = factsOf()) => ({ bind: levelsOf().bind, groups: WORDS[levelsOf().groups], dashboards: WORDS[levelsOf().dashboards], hooks: facts.hooks, calls: facts['call types'], modFiles: facts['mod files'], fetchLines: facts['fetch lines'] })
// The README's units every word of which a pin of RESTS holds: each paragraph or list item that begins as RESTED says
// (a list item with the lines and items indented under it).
function restedUnits(readme) {
  return readme.split('\n').reduce((all, line) => {
    if (!line.trim()) all.push('')
    else if (line.startsWith('- ') || !all.length) all.push(line)
    else all[all.length - 1] = all[all.length - 1] ? `${all[all.length - 1]} ${line}` : line
    return all
  }, []).filter(u => readmePins.RESTED.some(r => u.startsWith(r)))
}
// Each unit (paragraph, list item, table, element) of the README's trust paragraph, of "What it can reach, and how to
// check" down to Check it yourself, and of Check it yourself, that no check reads whole: every one must begin as an entry
// of RESTED says (and then each word is held), or be the block's markers, its picture element as reach-levels writes it,
// or its one table (each cell held by cellsWrong). Covered by section, so a paragraph, item or heading added there that
// begins otherwise fails, named.
const unitsOf = (lines, from) => lines.reduce((all, line, k) => {
  if (!line.trim()) all.push(null)
  else if (line.startsWith('- ') || !all.length || !all[all.length - 1]) all.push({ at: from + k, lines: [line] })
  else all[all.length - 1].lines.push(line)
  return all
}, []).filter(Boolean)
function uncoveredWrong(readme) {
  const lines = readme.split('\n')
  const out = []
  const reach = lines.findIndex(l => readmePins.REACH_SECTION.test(l))
  const check = lines.findIndex(l => readmePins.CHECK_SECTION.test(l))
  const checkEnd = lines.findIndex((l, i) => i > check && /^#{1,3} /.test(l))
  const trust = lines.findIndex(l => l.startsWith(readmePins.RESTED[0]))
  if (reach < 0 || check < reach || trust < 0) return ['README.md: the trust paragraph, What it can reach or Check it yourself under it is not there to read']
  if (lines.slice(reach + 1, check).some(l => /^#{1,6} /.test(l))) out.push('README.md: a heading in What it can reach before Check it yourself')
  const block = markersOf(readme).blocks.find(b => b.name === 'reach-levels')
  const W = reachLevels.W
  const { PICTURES } = reachLevels
  const quoted = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const picture = ['<picture>', `  <source media="(prefers-color-scheme: dark)" srcset="${PICTURES.dark}">`, `  <source media="(prefers-color-scheme: light)" srcset="${PICTURES.light}">`,
    `  <img alt="${quoted(reachLevels.alt(levelsOf()))}" src="${PICTURES.light}" width="${W}">`, '</picture>'].join('\n')
  let tables = 0
  for (const u of [...unitsOf(lines.slice(trust, trust + 1), trust), ...unitsOf(lines.slice(reach + 1, check), reach + 1), ...unitsOf(lines.slice(check + 1, checkEnd < 0 ? undefined : checkEnd), check + 1)]) {
    const text = u.lines.join('\n')
    const inBlock = block && u.at > block.start && u.at < block.end
    if (block && (u.at === block.start || u.at === block.end) && u.lines.length === 1) continue
    if (inBlock && text === picture) continue
    if (inBlock && u.lines.every(l => l.startsWith('|')) && !tables++) continue
    if (!readmePins.RESTED.some(r => text.startsWith(r))) out.push(`README.md: line ${u.at + 1}: a paragraph or item no check reads, and no entry of RESTED begins: ${text.split('\n')[0].slice(0, 100)}`)
  }
  return out
}
// The levels' table in the block reach-levels: its header's cells, and each row's level (its bold name, empty for a row
// with none) and cells by column, the first column named level (the name, its bold taken off, then its note). Every line
// of the block that begins with a bar after the header's separator is a row, so a row with no bold name is read too.
const LEVEL_COLUMNS = ['level', 'You do', 'You get', 'What leaves this machine', 'To undo']
function tableOf(readme) {
  const block = markersOf(readme).blocks.find(b => b.name === 'reach-levels')
  const lines = block ? readme.split('\n').slice(block.start, block.end) : []
  const cellsOf = l => l.replace(/^\|\s?/, '').replace(/\s?\|$/, '').split(' | ').map(c => c.trim())
  const header = lines.find(l => l.startsWith('| |'))
  const separator = lines.findIndex(l => /^\|(?:\s*:?-+:?\s*\|)+$/.test(l))
  const rows = (separator < 0 ? [] : lines.slice(separator + 1)).filter(l => l.startsWith('|')).map(l => {
    const cells = cellsOf(l)
    return { name: cells[0].match(/^\*\*([^*]+)\*\*/)?.[1] ?? '', cells: Object.fromEntries(LEVEL_COLUMNS.map((c, i) => [c, i ? cells[i] ?? '' : cells[0].replace(/^\*\*([^*]+)\*\*/, '$1')])), width: cells.length }
  })
  return { header: header ? header.split('|').slice(1, -1).map(c => c.trim()) : [], rows }
}
// What a cell of the levels' table says beyond the pins placed there (`at`: [level, column]), in their order, with
// nothing between them but punctuation; the rows in the order the pins place them; and each pin placed in no cell.
const FILLER = /^[\s.,;:()-]*$/
function cellsWrong(readme, rests) {
  const out = []
  const { header, rows } = tableOf(readme)
  if (header.join(' | ') !== ['', ...LEVEL_COLUMNS.slice(1)].join(' | ')) out.push(`README.md: the levels' table's columns are "${header.join(' | ')}", not "${['', ...LEVEL_COLUMNS.slice(1)].join(' | ')}"`)
  const placed = rests.filter(r => r.at)
  for (const r of placed) if (!LEVEL_COLUMNS.includes(r.at[1])) out.push(`no column ${r.at[1]}, where a pin places: ${r.says}`)
  const order = [...new Set(placed.map(r => r.at[0]))]
  if (rows.filter(r => r.name).map(r => r.name).join(', ') !== order.join(', ')) out.push(`README.md: the levels' table's rows are ${rows.map(r => r.name).join(', ')}, and the pins place ${order.join(', ')}`)
  for (const row of rows.filter(r => !r.name)) out.push(`README.md: a row of the levels' table with no bold name: ${Object.values(row.cells).filter(Boolean).join(' | ')}`)
  for (const row of rows.filter(r => r.name)) {
    if (row.width !== LEVEL_COLUMNS.length) out.push(`README.md: the row ${row.name} has ${row.width} cells`)
    for (const column of LEVEL_COLUMNS) {
      const text = row.cells[column].replace(/\s+/g, ' ')
      const pins = placed.filter(r => r.at[0] === row.name && r.at[1] === column).map(r => r.says)
      let pos = 0
      let whole = true
      for (const says of pins) {
        const k = text.indexOf(says, pos)
        if (k < 0 || !FILLER.test(text.slice(pos, k))) { whole = false; break }
        pos = k + says.length
      }
      if (!whole || !FILLER.test(text.slice(pos))) out.push(`README.md: the cell ${row.name}, ${column} is not the pins placed there: it says "${text}"; they say "${pins.join(' ')}"`)
    }
  }
  for (const r of placed) if (!rows.some(row => row.name === r.at[0])) out.push(`README.md: no row ${r.at[0]}, where a pin places: ${r.says}`)
  return out
}
function wordsHeldWrong(readme, code = {}, args = restsArgs(), all = readmePins.RESTS(args)) {
  const out = []
  const flat = readme.replace(/\s+/g, ' ')
  const flatOf = s => s.replace(/\s+/g, ' ')
  const rests = all.filter(r => !r.step)
  // each short form of a step: a field of its level's step, from pins placed at that level
  for (const s of all.filter(r => r.step)) {
    if (!['note', 'does', 'leaves'].includes(s.step[1])) out.push(`a step has no field ${s.step[1]}: ${s.says}`)
    if (!s.from?.length) out.push(`the step ${s.step.join(', ')} names no cell pin it shortens`)
    for (const f of s.from ?? []) if (!rests.some(r => r.at?.[0] === s.step[0] && r.says === f)) out.push(`the step ${s.step.join(', ')} shortens "${f}", which is no pin placed at ${s.step[0]}`)
  }
  for (const r of rests) {
    if (!flat.includes(r.says)) out.push(`README.md does not say: ${r.says}`)
    const on = r.on ?? []
    const checks = r.checks ?? []
    if (!r.half && !checks.length && !on.some(([f]) => !f.endsWith('.md'))) out.push(`no code or check holds, and no half says why: ${r.says}`)
    for (const [file, words] of on) if (!flatOf(at(code, file)).includes(flatOf(words))) out.push(`${file} does not hold ${words}, which "${r.says}" rests on`)
    for (const c of checks) {
      if (!RESTS_CHECKS[c]) { out.push(`no check ${c}, for: ${r.says}`); continue }
      let found
      try { found = RESTS_CHECKS[c](code, readme) } catch (err) { found = [`it cannot read the code: ${err.message}`] }
      for (const w of found) out.push(`${c}: ${w}; "${r.says}" rests on it`)
    }
  }
  // the cells: each the pins placed in it (cellsWrong); every other unit, every word held by a pin placed in no cell
  out.push(...cellsWrong(readme, rests))
  const longest = rests.filter(r => !r.at).sort((a, b) => b.says.length - a.says.length)
  for (const unit of restedUnits(readme)) {
    let left = flatOf(unit)
    for (const r of longest) left = left.split(r.says).join(' ')
    if (!/^[\s.,;:()-]*$/.test(left)) out.push(`README.md: words no pin of RESTS holds: ${left.replace(/\s+/g, ' ').replace(/^[\s.,;:()-]+|[\s.,;:()-]+$/g, '')}`)
  }
  for (const r of readmePins.RESTED) if (!restedUnits(readme).some(u => u.startsWith(r))) out.push(`README.md: no paragraph or item begins ${r}`)
  out.push(...uncoveredWrong(readme))
  return [...new Set(out)]
}

test('every word of the levels, of the lines around them and of Check it yourself is held by a pin, each pin by the code it rests on', () => {
  const readme = read('README.md')
  const args = restsArgs()
  const all = readmePins.RESTS(args)
  const rests = all.filter(r => !r.step)
  assert.deepEqual(wordsHeldWrong(readme, {}, args), [])
  // presence: the units read (the line at the top, the one under the heading, the lines under the table and under the
  // block, the intro, the three checks, the update line), and the table's 4 rows of 5 cells, each with a pin placed in it
  const units = restedUnits(readme)
  assert.equal(units.length, readmePins.RESTED.length, units.join('\n'))
  const { rows } = tableOf(readme)
  assert.deepEqual(rows.map(r => r.name), ['The mod', 'A local stack', 'A remote', 'Cloud dashboards'])
  for (const row of rows) for (const column of LEVEL_COLUMNS) assert.ok(rests.some(r => r.at?.[0] === row.name && r.at[1] === column), `${row.name}, ${column}`)
  // each step of the picture has its short form beside its row's cells: the mod's and the stack's three, the others' two
  assert.deepEqual(all.filter(r => r.step).map(r => r.step.join(', ')), ['The mod, note', 'The mod, does', 'The mod, leaves', 'A local stack, note', 'A local stack, does', 'A local stack, leaves', 'A remote, does', 'A remote, leaves', 'Cloud dashboards, does', 'Cloud dashboards, leaves'])
  assert.deepEqual([args.groups, args.dashboards, args.modFiles, args.fetchLines], ['ten', 'four', String(Object.keys(modFiles()).length), 'two'])
  // the pins that hold words to no code of this repository, each with why
  assert.deepEqual(rests.filter(r => r.half).map(r => r.says), ['Like any mod, it runs with your permissions', '([What it can reach, and how to check](#what-it-can-reach-and-how-to-check)).', 'and the marketplace entry stay',
    'the remote learns your account there and your network address', 'what was sent stays there', "delete the folder `skyggn` and the service account there, and gcx's file here",
    '[The runbook, section 9](docs/runbook.md#9-taking-it-down) takes each level down in full.',
    'A mod runs with your permissions ([what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach)).',
    '[Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs),',
    'except on Claude Code 2.1.318, which follows one, so the records and the point go where the redirect points ([Known limits](docs/guide.md#known-limits)).',
    'A remote still learns your Grafana Cloud account and the network address you send from.', 'Ports, and how to report a security problem: [SECURITY.md](SECURITY.md).',
    'compare them between two versions before you update.'])
  // planted: each pin's words gone from the README; each file it rests on without its words
  for (const r of rests) assert.ok(wordsHeldWrong(readme.replace(/\s+/g, ' ').split(r.says).join(''), {}, args).includes(`README.md does not say: ${r.says}`), r.says)
  const hollow = { ...rests.find(r => r.says === 'what was sent stays there'), on: [] }
  const hollowed = all.map(r => (r.says === hollow.says ? hollow : r))
  assert.ok(wordsHeldWrong(readme, { rests: hollowed }, args, hollowed).includes('cells held: the cell pin "what was sent stays there" rests on no code and names no page; "and holds each cell to the code it rests on or, where no code here can, to a page." rests on it'))
  for (const r of rests) for (const [file, words] of r.on ?? []) {
    const without = read(file).replace(/\s+/g, ' ').split(words.replace(/\s+/g, ' ')).join('')
    assert.ok(wordsHeldWrong(readme, { [file]: without }, args).includes(`${file} does not hold ${words}, which "${r.says}" rests on`), `${file}: ${words}`)
  }
  // planted: a word said that no pin holds, in the line at the top, in a cell and in a check; a figure a pin does not follow
  const plant = (from, to, code = {}) => wordsHeldWrong(swap(readme, from, to), code, args)
  assert.deepEqual(plant('writes one file, sends', 'writes one file, reads your files, sends'), ['README.md: words no pin of RESTS holds: reads your files'])
  const cellSaid = (level, column, text) => `README.md: the cell ${level}, ${column} is not the pins placed there: it says "${text}"; they say "${rests.filter(r => r.at?.[0] === level && r.at[1] === column).map(r => r.says).join(' ')}"`
  const cellsBad = 'cells held: a cell of the table is not the pins placed there; "and holds each cell to the code it rests on or, where no code here can, to a page." rests on it'
  assert.deepEqual(plant('| the band and the pane |', '| the band, the pane and a toast |'), ['README.md does not say: the band and the pane', cellsBad, cellSaid('The mod', 'You get', 'the band, the pane and a toast')])
  // planted: two cells swapped, each pin still in the README; a cell's pins out of order; a row moved; a column renamed
  const undo = name => tableOf(readme).rows.find(r => r.name === name).cells['To undo']
  const [stackUndo, remoteUndo] = [undo('A local stack'), undo('A remote')]
  const swapped = swap(swap(swap(readme, `| ${stackUndo} |`, '| STACK |'), `| ${remoteUndo} |`, `| ${stackUndo} |`), '| STACK |', `| ${remoteUndo} |`)
  assert.deepEqual(wordsHeldWrong(swapped, {}, args), [cellsBad, cellSaid('A local stack', 'To undo', remoteUndo), cellSaid('A remote', 'To undo', stackUndo)])
  assert.deepEqual(plant('| a clone, then `start`, and a yes to the settings keys it writes |', '| and a yes to the settings keys it writes, a clone, then `start`, |'), [cellsBad, cellSaid('A local stack', 'You do', 'and a yes to the settings keys it writes, a clone, then `start`,')])
  const modRow = readme.split('\n').find(l => l.startsWith('| **The mod**'))
  const stackRow = readme.split('\n').find(l => l.startsWith('| **A local stack**'))
  assert.deepEqual(plant(`${modRow}\n${stackRow}`, `${stackRow}\n${modRow}`), [cellsBad, "README.md: the levels' table's rows are A local stack, The mod, A remote, Cloud dashboards, and the pins place The mod, A local stack, A remote, Cloud dashboards"])
  assert.ok(plant('| You get | What leaves', '| You get | What goes').includes("README.md: the levels' table's columns are \" | You do | You get | What goes this machine | To undo\", not \" | You do | You get | What leaves this machine | To undo\""))
  // planted: a fifth row with no bold name; a paragraph in Check it yourself, one between the table's block and the line
  // under it, and a heading with a paragraph under What it can reach, none of which begins as an entry of RESTED says
  const cloudRow = readme.split('\n').find(l => l.startsWith('| **Cloud dashboards**'))
  assert.deepEqual(plant(cloudRow, `${cloudRow}\n| Your prompts | nothing | nothing | each prompt you type, to Grafana Labs | nothing |`), [cellsBad, "README.md: a row of the levels' table with no bold name: Your prompts | nothing | nothing | each prompt you type, to Grafana Labs | nothing"])
  const lineOf = words => readme.split('\n').findIndex(l => l.startsWith(words)) + 1
  const storeLine = "`grep -rnF '$.store.set' mod` then shows the one file's three writes, all in `mod/hooks/picks.ts`."
  assert.deepEqual(plant('The groups a remote gets are rendered at each start from the same contract.\n', `The groups a remote gets are rendered at each start from the same contract.\n\n${storeLine}\n`), [`README.md: line ${lineOf('- `node scripts/what-leaves.mjs` writes') + 2}: a paragraph or item no check reads, and no entry of RESTED begins: ${storeLine}`])
  assert.deepEqual(plant('<!-- /doc-tables:reach-levels -->\n', '<!-- /doc-tables:reach-levels -->\n\nIt sends nothing else.\n'), [`README.md: line ${lineOf('<!-- /doc-tables:reach-levels -->') + 2}: a paragraph or item no check reads, and no entry of RESTED begins: It sends nothing else.`])
  // (the heading also ends the section the reach bullets are read in, so their check fails too)
  const more = plant('\nA mod runs with your permissions', '\n## More\n\nIt sends nothing else.\n\nA mod runs with your permissions')
  assert.deepEqual(more.filter(m => m.startsWith('README.md: ')), [
    'README.md: a heading in What it can reach before Check it yourself',
    `README.md: line ${lineOf('A mod runs with your permissions')}: a paragraph or item no check reads, and no entry of RESTED begins: ## More`,
    `README.md: line ${lineOf('A mod runs with your permissions') + 2}: a paragraph or item no check reads, and no entry of RESTED begins: It sends nothing else.`])
  assert.ok(more.some(m => m.startsWith('reach bullets: What it can reach does not say: ')), more.join('\n'))
  // planted: a paragraph past the bullets of What the mod alone does, before Check it yourself; a word added to a bullet
  const past = "What it shows lives in the session's memory alone: the mod keeps nothing on disk."
  const ports = 'Ports, and how to report a security problem: [SECURITY.md](SECURITY.md).\n'
  assert.deepEqual(plant(ports, `${ports}\n${past}\n`), [`README.md: line ${lineOf('The groups come from one file') + 2}: a paragraph or item no check reads, and no entry of RESTED begins: ${past}`])
  const added = plant('- It calls one tool, `TaskStop`, when you press **yes, stop**.', '- It calls one tool, `TaskStop`, when you press **yes, stop**, and keeps nothing on disk.')
  assert.deepEqual(added.filter(m => m.startsWith('README.md')), ['README.md does not say: It calls one tool, `TaskStop`, when you press **yes, stop**.',
    'README.md: words no pin of RESTS holds: It calls one tool, `TaskStop`, when you press **yes, stop**, and keeps nothing on disk'])
  // planted: a pin placed in no row, or in no column; a cell pin that rests on no code and names no page
  assert.ok(wordsHeldWrong(readme, {}, args, [...all, { says: 'the band', at: ['A made-up level', 'You get'], on: [['mod/hooks/register.tsx', 'bandHooks(on)']] }]).includes('README.md: no row A made-up level, where a pin places: the band'))
  assert.ok(wordsHeldWrong(readme, {}, args, [...all, { says: 'the band', at: ['The mod', 'You see'], on: [['mod/hooks/register.tsx', 'bandHooks(on)']] }]).includes('no column You see, where a pin places: the band'))
  // planted: a step's short form with no field of a step, from no pin, or from a pin of another level
  const stepOf = (level, field) => all.find(r => r.step?.[0] === level && r.step[1] === field)
  const withStep = s => wordsHeldWrong(readme, {}, args, all.map(r => (r === stepOf(...s.step) ? s : r)))
  assert.ok(withStep({ ...stepOf('Cloud dashboards', 'leaves'), step: ['Cloud dashboards', 'leaves'], from: ['nothing of yours;'] }).includes('the step Cloud dashboards, leaves shortens "nothing of yours;", which is no pin placed at Cloud dashboards'))
  assert.ok(withStep({ ...stepOf('Cloud dashboards', 'leaves'), from: [] }).includes('the step Cloud dashboards, leaves names no cell pin it shortens'))
  assert.ok(wordsHeldWrong(readme, {}, args, [...all, { step: ['The mod', 'gets'], says: 'the band', from: ['the band and the pane'] }]).includes('a step has no field gets: the band'))
  assert.deepEqual(plant('all of them text.', 'all of them text, none of them run.'), [`README.md does not say: ${rests.find(r => r.says.startsWith('`find mod')).says}`, `README.md: words no pin of RESTS holds: \`find mod -type f | wc -l\` counts what an install by name loads: ${args.modFiles} files, all of them text, none of them run`])
  assert.ok(wordsHeldWrong(readme, {}, { ...args, dashboards: 'five' }).includes('README.md does not say: the five dashboards in your Grafana Cloud stack'))
  // planted: a pin with neither code nor check nor why; a check that is none
  assert.ok(wordsHeldWrong(readme, {}, args, [...rests, { says: 'Like any mod' }]).includes('no code or check holds, and no half says why: Like any mod'))
  assert.ok(wordsHeldWrong(readme, {}, args, [...rests, { says: 'Like any mod', on: [['SECURITY.md', '## Listeners']] }]).includes('no code or check holds, and no half says why: Like any mod'))
  assert.ok(wordsHeldWrong(readme, {}, args, [...rests, { says: 'Like any mod', checks: ['made-up'] }]).includes('no check made-up, for: Like any mod'))
  // planted under each check: the code changed so its words are no longer true
  const checked = (name, code, readmeText = readme) => wordsHeldWrong(readmeText, code, args).filter(m => m.startsWith(`${name}: `))
  const acts = read('mod/hooks/acts.ts')
  assert.ok(checked('no port', { 'tests/allowed-calls.txt': `${read('tests/allowed-calls.txt')}$.net.listen\n` }).some(m => m.startsWith('no port: $.net.listen may open a port;')))
  assert.ok(checked('no port', { 'tests/allowed-calls.txt': `${read('tests/allowed-calls.txt')}$.env.set\n` }).some(m => m.startsWith('no port: $.env.set is placed nowhere;')))
  const manifest = JSON.parse(read('mod/.claude-plugin/plugin.json'))
  manifest.userConfig.otlpEndpoint.default = 'https://made-up.example'
  assert.ok(checked('empty address', { 'mod/.claude-plugin/plugin.json': JSON.stringify(manifest) }).some(m => m.startsWith('empty address: mod/.claude-plugin/plugin.json: otlpEndpoint is not empty by default;')))
  const fetchElsewhere = { 'mod/hooks/look/made-up.ts': "export const go = $ => $.http.fetch('https://made-up.example')\n" }
  assert.ok(checked('fetch in records', fetchElsewhere).some(m => m.startsWith('fetch in records: a fetch in mod/hooks/look/made-up.ts;')))
  assert.ok(checked('fetch lines', fetchElsewhere).some(m => m.startsWith('fetch lines: a line that holds $.http.fetch in mod/hooks/look/made-up.ts;')))
  assert.ok(checked('store in picks', { 'mod/hooks/band.tsx': `${read('mod/hooks/band.tsx')}\nawait $.store.set('k', 1)\n` }).some(m => m.startsWith('store in picks: the store reached in mod/hooks/band.tsx;')))
  assert.ok(checked('one send', { 'mod/hooks/acts.ts': swap(acts, 'text: body })', 'text: `${body} (from skyggn)` })') }).length > 0)
  // planted: the body more than the words typed, given another value later in the case, or typed in another case
  // (each message once: two pins rest on one send)
  const sendSaid = said => [...new Set(checked('one send', { 'mod/hooks/acts.ts': said }).map(m => m.split('; "')[0]))]
  assert.deepEqual(sendSaid(swap(acts, '      const body = act.text.trim()\n', "      const body = act.text.trim() + '\\n(sent by skyggn)'\n")), ["one send: the send case gives body other words: const body = act.text.trim() + '\\n(sent by skyggn)'"])
  assert.deepEqual(sendSaid(swap(swap(acts, '      const body = act.text.trim()\n', '      let body = act.text.trim()\n'), '      let why = \'\'\n', "      let why = ''\n      body += ' (sent by skyggn)'\n")), ["one send: the send case gives body other words: let body = act.text.trim(); body += ' (sent by skyggn)'"])
  assert.deepEqual(sendSaid(swap(acts, "    case 'send': {", "    case 'send-more': {\n      return\n    }\n    case 'send': {")), [])
  // planted: the stack on an address that is not this machine's own, everywhere at once
  assert.ok(checked('levels figures', { binds: reachLevels.bindsOf(ROOT).map(([w]) => [w, '192.0.2.1']) }).some(m => m.startsWith("levels figures: the stack listens on 192.0.2.1, which is not this machine's own address;")))
  assert.ok(checked('stop at yes', { 'mod/hooks/acts.ts': swap(acts, "case 'ask-stop-task':", "case 'ask-stop-task':\n      await stopTask($, act.id)") }).some(m => m.startsWith('stop at yes: stopTask called in the case ask-stop-task;')))
  assert.ok(checked('stop at yes', { 'mod/hooks/pane.tsx': `${read('mod/hooks/pane.tsx')}\nconst go = { do: 'confirm-stop', id: 'x' }\n` }).some(m => m.startsWith("stop at yes: a confirm-stop act in mod/hooks/pane.tsx that is no confirmRow's yes:")))
  assert.ok(checked('stop at yes', { 'mod/hooks/band.tsx': `${read('mod/hooks/band.tsx')}\nawait stopTask($, 'x')\n` }).some(m => m.startsWith('stop at yes: stopTask called in mod/hooks/acts.ts, mod/hooks/band.tsx;')))
  assert.ok(checked('stop at yes', { 'mod/hooks/changes.ts': `${read('mod/hooks/changes.ts')}\nawait $.tool.call({ tool: 'TaskStop', task_id: 'x' })\n` }).some(m => m.startsWith('stop at yes: a tool call outside stopTask;')))
  assert.ok(checked('stop at yes', { 'mod/hooks/pane.tsx': swap(read('mod/hooks/pane.tsx'), 'label="yes, stop" onPress={act(yes)}', 'label="stop" onPress={act(yes)}') }).some(m => m.startsWith("stop at yes: confirmRow's yes does not say yes, stop;")))
  assert.ok(checked('stop at yes', { 'mod/hooks/scenarios.ts': swap(read('mod/hooks/scenarios.ts'), "{ do: 'confirm-stop-task', id: 'demo-task-dev' }", "{ do: 'confirm-stop-task', id: 'task-dev' }") }).some(m => m.startsWith("stop at yes: a confirm-stop act in mod/hooks/scenarios.ts that is no confirmRow's yes:")))
  assert.ok(checked('stop at yes', { 'mod/hooks/acts.ts': swap(acts, "    case 'ask-stop-task':", "    case 'ask-stop-task':\n      await perform($, { do: 'confirm-stop', id: act.id })") }).some(m => m.startsWith("stop at yes: a confirm-stop act in mod/hooks/acts.ts that is no confirmRow's yes:")))
  assert.ok(checked('stop at yes', { 'mod/hooks/changes.ts': swap(read('mod/hooks/changes.ts'), "  if (isDemoId(id)) return 'a demo agent has no task'\n", '') }).some(m => m.startsWith("stop at yes: stopTask does not refuse a demo's id;")))
  assert.ok(checked('stop at yes', { 'mod/hooks/scenarios.ts': swap(read('mod/hooks/scenarios.ts'), "{ do: 'confirm-stop-task', id: 'demo-task-dev' }", "{ do: 'confirm-stop-task', id: 'task-dev' }") }).some(m => m.startsWith("stop at yes: a confirm-stop act in mod/hooks/scenarios.ts that is no confirmRow's yes:")))
  assert.ok(checked('stop at yes', { 'mod/hooks/acts.ts': swap(acts, "    case 'ask-stop-task':", "    case 'ask-stop-task':\n      await perform($, { do: 'confirm-stop', id: act.id })") }).some(m => m.startsWith("stop at yes: a confirm-stop act in mod/hooks/acts.ts that is no confirmRow's yes:")))
  assert.ok(checked('stop at yes', { 'mod/hooks/changes.ts': swap(read('mod/hooks/changes.ts'), "  if (isDemoId(id)) return 'a demo agent has no task'\n", '') }).some(m => m.startsWith("stop at yes: stopTask does not refuse a demo's id;")))
  const market = JSON.parse(read('.claude-plugin/marketplace.json'))
  assert.ok(checked('plugin id', { '.claude-plugin/marketplace.json': JSON.stringify({ ...market, name: 'ymur-studio' }) }).some(m => m.startsWith('plugin id: the plugin an install by name takes is skyggn@ymur-studio;')))
  assert.ok(checked('stack outside mod', { 'mod/scripts/grafana.mjs': '// the stack\n' }).some(m => m.startsWith("stack outside mod: mod/scripts/grafana.mjs: the stack's command under mod/;")))
  assert.ok(checked('stack commands', { commands: helpCommands(stackHelp()).filter(c => c !== 'token') }).some(m => m.startsWith('stack commands: token is no command of node scripts/grafana.mjs;')))
  assert.ok(checked('levels figures', { binds: [...reachLevels.bindsOf(ROOT), ['made-up (here)', '0.0.0.0']] }).some(m => m.startsWith('levels figures: the stack listens on more than one address: 127.0.0.1, and 0.0.0.0 in made-up (here);')))
  assert.ok(checked('levels block', { blocks: { ...BLOCKS, 'reach-levels': BLOCKS.commands } }).some(m => m.startsWith('levels block: the block reach-levels is not scripts/lib/doc-tables/reach-levels.mjs;')))
  const fourth = swap(readme, '\n\nAn update that adds a call type', '\n- `git log mod` shows each change.\n\nAn update that adds a call type')
  assert.ok(checked('three checks', {}, fourth).some(m => m.startsWith('three checks: Check it yourself says Three checks and holds 4;')))
  assert.ok(checked('four call types', {}, swap(readme, 'and `$.tool.call` for `TaskStop`.', 'and `$.tool.run` for `TaskStop`.')).some(m => m.startsWith('four call types: $.tool.run is no call type a bullet of What the mod alone does says;')))
  assert.ok(checked('four call types', {}, swap(readme, 'rests on four of them:', 'rests on five of them:')).some(m => m.startsWith('four call types: it says five and names 4;')))
  // planted: a file with a NUL; the head of a JPEG, which holds no NUL; a control character in a file of words
  assert.ok(checked('mod files text', { 'mod/hooks/made-up.bin': 'a\0b' }).some(m => m.startsWith('mod files text: mod/hooks/made-up.bin is not text: it holds the control character 0;')))
  assert.ok(checked('mod files text', { 'mod/hooks/look/mark.bin': Buffer.from('ffd8ffe0104a464946ffdb', 'hex') }).some(m => m.startsWith('mod files text: mod/hooks/look/mark.bin is not text: it is not UTF-8;')))
  assert.ok(checked('mod files text', { 'mod/README.md': `${read('mod/README.md')}\u001b[2J` }).some(m => m.startsWith('mod files text: mod/README.md is not text: it holds the control character 27;')))
  // planted: the message box hands on more than the words typed; a send act built elsewhere; one in the scenarios to an
  // agent that is no demo's; the act's type with its text made optional
  const pane = read('mod/hooks/pane.tsx')
  const scenarios = read('mod/hooks/scenarios.ts')
  const box = "onSubmit={text => perform($, { do: 'send', id: c.id, text })}"
  const sendIn = files => [...new Set(checked('one send', files).map(m => m.split('; "')[0]))]
  assert.deepEqual(sendIn({ 'mod/hooks/pane.tsx': swap(pane, box, "onSubmit={text => perform($, { do: 'send', id: c.id, text: `${text}\\n(sent by skyggn)` })}") }), [
    "one send: a send act in mod/hooks/pane.tsx that is not the message box's, handing on its text alone: {...(isSending ? { value: v.draft } : {})} onSubmit={text => perform($, { do: 'send', id: c.id, text: `${text}\\n(sent by skyggn)` })}",
    'one send: the message box does not build the one send act'])
  assert.deepEqual(sendIn({ 'mod/hooks/band.tsx': `${read('mod/hooks/band.tsx')}\nconst more = (id: string) => ({ do: 'send', id, text: 'hello' })\n` }), ["one send: a send act in mod/hooks/band.tsx that is not the message box's, handing on its text alone: const more = (id: string) => ({ do: 'send', id, text: 'hello' })"])
  assert.equal(sendIn({ 'mod/hooks/scenarios.ts': swap(scenarios, "{ do: 'send', id: 'demo-plan', text: 'wrap up' }", "{ do: 'send', id: 'plan', text: 'wrap up' }") }).length, 1)
  assert.ok(sendIn({ 'mod/hooks/scenarios.ts': swap(scenarios, "| { do: 'send'; id: string; text: string }", "| { do: 'send'; id: string; text?: string }") }).includes("one send: the send act's type is not | { do: 'send'; id: string; text: string }"))
  // planted: perform gives the act a new value with more words before its switch; writes to its text; hands it whole to a
  // helper; takes its text apart from it
  const beforeSwitch = '  const demoNow = await read($, demo)\n  switch (act.do) {'
  const rewritten = "if (act.do === 'send') act = { ...act, text: `${act.text}\\n\\n(sent from the skyggn pane)` }"
  assert.deepEqual(sendIn({ 'mod/hooks/acts.ts': swap(acts, beforeSwitch, `  const demoNow = await read($, demo)\n  ${rewritten}\n  switch (act.do) {`) }), [`one send: acts.ts handles the act whole, not a field of it, so what is sent may not be what was typed: ${rewritten}`])
  assert.deepEqual(sendIn({ 'mod/hooks/acts.ts': swap(acts, beforeSwitch, "  const demoNow = await read($, demo)\n  if (act.do === 'send') act.text += ' (from skyggn)'\n  switch (act.do) {") }), ["one send: acts.ts writes to a field of the act, so what is sent may not be what was typed: if (act.do === 'send') act.text += ' (from skyggn)'"])
  assert.deepEqual(sendIn({ 'mod/hooks/acts.ts': swap(acts, beforeSwitch, '  const demoNow = await read($, demo)\n  signed(act)\n  switch (act.do) {') }), ['one send: acts.ts handles the act whole, not a field of it, so what is sent may not be what was typed: signed(act)'])
  assert.deepEqual(sendIn({ 'mod/hooks/acts.ts': swap(acts, beforeSwitch, '  const demoNow = await read($, demo)\n  const { ...copy } = act\n  switch (act.do) {') }), ['one send: acts.ts handles the act whole, not a field of it, so what is sent may not be what was typed: const { ...copy } = act'])
  // planted: stop deletes the stores' data, or asks Docker for its volumes too
  const grafanaCmd = read('scripts/grafana.mjs')
  const stopAt = '  let left = false\n  const ran = []\n'
  assert.deepEqual(checked('stop keeps data', { 'scripts/grafana.mjs': swap(grafanaCmd, stopAt, `  for (const d of ['prometheus', 'loki']) rmSync(join(cfg.data, d), { recursive: true, force: true })\n${stopAt}`) }).map(m => m.split('; "')[0]), ['stop keeps data: stopCmd holds rmSync('])
  assert.deepEqual(checked('stop keeps data', { 'scripts/grafana.mjs': swap(grafanaCmd, "...composeArgs(), 'down']", "...composeArgs(), 'down', '-v']") }).map(m => m.split('; "')[0]), ["stop keeps data: stopCmd holds '-v'"])
  // planted: a half in a cell that rests on its page's heading, not on a sentence there
  const onHeading = all.map(r => (r.says === 'what was sent stays there' ? { ...r, on: [['docs/runbook.md', '## 9. Taking it down']] } : r))
  assert.ok(wordsHeldWrong(readme, { rests: onHeading }, args, onHeading).includes('cells held: the cell pin "what was sent stays there" rests on the heading ## 9. Taking it down of docs/runbook.md, not on a sentence there; "and holds each cell to the code it rests on or, where no code here can, to a page." rests on it'))
  const onHeadingWords = all.map(r => (r.says === 'the remote learns your account there and your network address' ? { ...r, on: [['docs/grafana.md', 'Known limits']] } : r))
  assert.ok(wordsHeldWrong(readme, { rests: onHeadingWords }, args, onHeadingWords).some(m => m.startsWith('cells held: the cell pin "the remote learns your account there and your network address" rests on the heading Known limits of docs/grafana.md, not on a sentence there;')))
  // planted: a half on a part of a heading, words found in that heading alone
  const onHeadingPart = all.map(r => (r.says === 'what was sent stays there' ? { ...r, on: [['docs/runbook.md', 'Taking it down']] } : r))
  assert.ok(wordsHeldWrong(readme, { rests: onHeadingPart }, args, onHeadingPart).some(m => m.startsWith('cells held: the cell pin "what was sent stays there" rests on the heading Taking it down of docs/runbook.md, not on a sentence there;')))
})

// SECURITY.md's table of what the stack listens on: each row's ports, what listens, and whether Docker publishes
// them. Every port of PORTS and Alloy's own is in one row, by its base, under the service's name; a row that says
// "natively only" holds the ports no compose file publishes, and every other row's ports are published on
// 127.0.0.1 alone, each by its own variable.
const SERVICE_WORDS = securityPins.SERVICE_WORDS
function portsWrong(security, compose) {
  const section = sectionOf(security, securityPins.LISTENERS.heading) ?? ''
  const rows = section.split('\n').filter(l => l.startsWith('|')).slice(2).map(r => r.split('|').slice(1, -1).map(c => c.trim()))
  if (!rows.length) return ['SECURITY.md: no table of listeners']
  const out = []
  const all = [...PORTS, { ...ALLOY_PORT, service: 'alloy' }]
  const seen = new Map()
  for (const [ports, what, guard] of rows) {
    for (const p of ports.split(/,\s*/).map(Number)) {
      const port = all.find(x => x.base === p)
      if (!port) { out.push(`SECURITY.md: ${p} is no port of the stack`); continue }
      if (seen.has(p)) out.push(`SECURITY.md: ${p} is in two rows`)
      seen.set(p, true)
      const word = port.service === 'alloy' ? 'Alloy' : SERVICE_WORDS[port.service]
      if (!what.includes(word)) out.push(`SECURITY.md: ${p} is ${port.service}'s, and its row says ${what}`)
      const published = compose.includes(`"127.0.0.1:\${${port.env}:-${port.base}}:`)
      const nativeOnly = securityPins.LISTENERS.nativeOnly.test(what)
      if (published === nativeOnly) out.push(`SECURITY.md: ${p} ${published ? 'is published under Docker, and its row says natively only' : 'is not published under Docker, and its row does not say natively only'}`)
      if (!securityPins.LISTENERS.alone.test(guard)) out.push(`SECURITY.md: ${p}'s row does not say 127.0.0.1 alone`)
    }
  }
  for (const p of all) if (!seen.has(p.base)) out.push(`SECURITY.md: no row for ${p.base} (${p.key})`)
  return out
}

test('SECURITY.md lists every port the stack listens on, each under its service, natively only where no compose file publishes it', () => {
  const security = read('SECURITY.md')
  const compose = readdirSync(join(ROOT, 'grafana')).filter(f => /^docker-compose.*\.yml$/.test(f)).map(f => read(`grafana/${f}`)).join('\n')
  // presence: Grafana's port and Alloy's are published, Loki's gRPC is not
  assert.ok(compose.includes('"127.0.0.1:${SKYGGN_GRAFANA_PORT:-3000}:') && compose.includes('"127.0.0.1:${SKYGGN_GRAFANA_ALLOY_PORT:-12345}:') && !compose.includes('${SKYGGN_GRAFANA_LOKI_GRPC_PORT:-9096}:'))
  assert.deepEqual(portsWrong(security, compose), [])
  const plant = (from, to) => portsWrong(swap(security, from, to), compose)
  // planted: Loki's port moved, Tempo's row gone, a port Docker publishes said natively only, a row under another name
  assert.deepEqual(plant('| 3100 | Loki |', '| 3101 | Loki |'), ['SECURITY.md: 3101 is no port of the stack', 'SECURITY.md: no row for 3100 (loki)'])
  assert.deepEqual(plant('| 3200 | Tempo | `127.0.0.1` alone. |\n', ''), ['SECURITY.md: no row for 3200 (tempo)'])
  assert.deepEqual(plant('| 9096, 9097, 4417, 7946 |', '| 9096, 9097, 4417, 7946, 9090 |').slice(0, 2), ['SECURITY.md: 9090 is in two rows', "SECURITY.md: 9090 is prometheus's, and its row says natively only: Loki's gRPC, Tempo's gRPC, its OTLP door from the collector, and its memberlist"])
  assert.deepEqual(portsWrong(security, compose.replace('"127.0.0.1:${SKYGGN_GRAFANA_TEMPO_PORT:-3200}:3200"', '"3200:3200"')), ['SECURITY.md: 3200 is not published under Docker, and its row does not say natively only'])
  // valid: the rows in another order, and a port cell with more room in it
  const tempo = '| 3200 | Tempo | `127.0.0.1` alone. |\n'
  assert.deepEqual(portsWrong(swap(security, tempo, '').replace('\n\nA web page open', `\n${tempo}\nA web page open`), compose), [])
  assert.deepEqual(plant('| 3100 | Loki |', '|  3100  | Loki |'), [])
  assert.deepEqual(plant('| 9096, 9097, 4417, 7946 |', '| 9096,9097, 4417,  7946 |'), [])
})

// The README's Sending a change, against doctor's own: what doctor prints of a remote goes through its scrub, with
// the remote's address, id and label among the secrets it hides.
test('the README says doctor prints none of a remote\'s address, id or label, and doctor\'s scrub hides each', () => {
  const readme = read('README.md').replace(/\s+/g, ' ')
  assert.ok(readme.includes(readmePins.DOCTOR_PRINTS))
  const forward = { url: 'https://otlp-made-up.example/otlp', user: '246810', label: 'made-up-label' }
  const secrets = secretsOf({ saved: { forward } })
  const line = scrub(`remote set: sends to ${forward.url} as ${forward.user}, label ${forward.label}`, secrets)
  assert.equal(line, 'remote set: sends to <address> as <hidden>, label <hidden>')
  for (const v of Object.values(forward)) assert.ok(!line.includes(v), v)
  // doctor prints each judged line through the scrub: its one print of a line's text
  const doctorSrc = read('scripts/lib/doctor.mjs')
  assert.equal(doctorSrc.match(/io\.print\([^\n]*line\.text[^\n]*/g)?.join(), 'io.print(scrub(`${pad(label)}${line.text}`, secretsOf(facts)))')
  // planted: a scrub that leaves the label, a secrets list without the id
  assert.notEqual(scrub(line.replace('<hidden>', forward.user), secrets.filter(s => s !== forward.user)), 'remote set: sends to <address> as <hidden>, label <hidden>')
})

// scripts/ci.sh and the part files it sources, each by its name: what CI runs, every line of it.
const CI_FILES = ['scripts/ci.sh', ...['lib', 'head', 'sessions', 'stack', 'tests', 'commit'].map(p => `scripts/ci/${p}.sh`)]
const ciTexts = () => {
  // every part file is read: one left out of the list would be checked by nothing
  assert.deepEqual(readdirSync(join(ROOT, 'scripts/ci')).map(f => `scripts/ci/${f}`).sort(), CI_FILES.slice(1).sort())
  return Object.fromEntries(CI_FILES.map(f => [f, read(f)]))
}

// "early access" in a shipped page or in the comments of scripts/ci.sh and its part files, read case-blind, as the Markdown is.
test('no shipped page and no line of scripts/ci.sh or its part files calls mods early access, in any case', () => {
  const rule = NOT_SAID.find(n => /early/.test(n.re.source))
  assert.ok(rule.re.flags.includes('i'))
  const ci = read('scripts/ci.sh')
  assert.deepEqual(saidWrong({ ...allDocs(), ...ciTexts() }, [], [rule]), [])
  // planted: the words in a part file
  assert.deepEqual(saidWrong({ 'scripts/ci/tests.sh': `${read('scripts/ci/tests.sh')}\n# mods are early access\n` }, [], [rule]), [`scripts/ci/tests.sh: ${rule.why}`])
  // planted: the old comment back in ci.sh, the words in another case and spelling
  const old = '# The same tests on a second engine build, when one is around: mods are early access, and\n# builds differ.'
  assert.deepEqual(saidWrong({ 'scripts/ci.sh': `${ci}\n${old}\n` }, [], [rule]), [`scripts/ci.sh: ${rule.why}`])
  assert.deepEqual(saidWrong({ 'README.md': 'Mods are still EARLY-ACCESS.' }, [], [rule]), [`README.md: ${rule.why}`])
  // valid: a variable set during early access
  assert.deepEqual(saidWrong({ 'README.md': 'A variable set during early access does nothing on these builds.' }, [], [rule]), [])
})

// The line `up` and `start` print when a running service's configs or arguments changed, as the docs quote it.
const restartQuotes = docs => Object.entries(docs).flatMap(([f, text]) => [...text.matchAll(/`([^`\n]+)`/g)].map(m => m[1]).filter(q => q.includes('changed since it started')).map(q => [f, q]))
function restartQuoteWrong(docs, source) {
  const printed = [...source.matchAll(/console\.log\(`([^`$]*changed since it started: restarting )\$\{/g)].map(m => m[1])
  if (!printed.length) return ['scripts/grafana.mjs prints no restart line']
  return restartQuotes(docs).filter(([, q]) => !printed.some(p => q.startsWith(p))).map(([f, q]) => `${f}: ${q}`)
}

test('every restart line the docs quote starts as scripts/grafana.mjs prints it', () => {
  const docs = allDocs()
  const source = read('scripts/grafana.mjs')
  assert.ok(restartQuotes(docs).length >= 2, 'the docs quote the restart line')
  assert.deepEqual(restartQuoteWrong(docs, source), [])
  // planted: a line that names configs alone, in a doc and in the code
  const old = '`configs changed since it started: restarting loki and otelcol`'
  assert.deepEqual(restartQuoteWrong({ 'docs/grafana.md': `A changed file reads ${old}.` }, source), ['docs/grafana.md: configs changed since it started: restarting loki and otelcol'])
  assert.notDeepEqual(restartQuoteWrong(docs, source.replaceAll('its configs or its arguments changed since it started', 'configs changed since it started')), [])
  assert.deepEqual(restartQuoteWrong(docs, source.replaceAll('console.log(`its configs or its arguments changed', 'say(`its configs or its arguments changed')), ['scripts/grafana.mjs prints no restart line'])
  // valid: the line with another service list, wrapped nowhere
  assert.deepEqual(restartQuoteWrong({ 'docs/guide.md': 'It reads `its configs or its arguments changed since it started: restarting tempo`.' }, source), [])
})

// The addresses the guide gives for otlpEndpoint, one that counts and one that does not, judged as the mod judges them.
function endpointExamplesWrong(guide, judge = endpointOf) {
  const m = guidePins.optionWords(handOf(guide), 'otlpEndpoint').match(guidePins.ENDPOINT_PAIR)
  if (!m) return ['the otlpEndpoint row gives no address that counts and one that does not']
  return [judge(m[1]) ? null : `${m[1]} does not count`, judge(m[2]) ? `${m[2]} counts` : null].filter(Boolean)
}

test('the guide\'s otlpEndpoint row gives an http address that counts and one that does not, each as endpointOf judges it', () => {
  const guide = read('docs/guide.md')
  assert.deepEqual(endpointExamplesWrong(guide), [])
  // valid: a block made from the code, holding the option's row of its own, before the words written by hand
  const ahead = '<!-- doc-tables:settings -->\n\n| `otlpEndpoint` | empty | x | y |\n| `grafanaUrl` | empty | x | y |\n\n<!-- /doc-tables:settings -->\n'
  assert.deepEqual([endpointExamplesWrong(`${ahead}${guide}`), refusedWrong(`${ahead}${guide}`)], [[], []])
  // planted: the two swapped, a number form that reads as this machine, and the examples gone
  const swapped = guide.replace(/`(http[^`]+)` counts, and `(http[^`]+)` does not/, '`$2` counts, and `$1` does not')
  assert.equal(endpointExamplesWrong(swapped).length, 2)
  assert.deepEqual(endpointExamplesWrong(guide.replace(/`(http[^`]+)` does not/, '`http://2130706433:4318` does not')), ['http://2130706433:4318 counts'])
  assert.deepEqual(endpointExamplesWrong(guide.replace(' counts, and ', ' counts; ')), ['the otlpEndpoint row gives no address that counts and one that does not'])
  // valid: another pair the mod judges the same way
  assert.deepEqual(endpointExamplesWrong(guide.replace(/`(http[^`]+)` counts, and `(http[^`]+)` does not/, '`http://[::1]:4318` counts, and `http://192.0.2.7:4318` does not')), [])
})

// The addresses docs/grafana.md gives as /skyggn-grafana shows them, a name and password hidden: each counts for an
// option and shows as shownAddress shows it, one with a /, \ or @ in its name or password percent-encoded among them.
// And the two it says count for neither option, each refused by endpointOf and by grafanaOf.
const counted = a => endpointOf(a) !== '' || grafanaOf(a) !== ''
function shownExamplesWrong(text, show = shownAddress, counts = counted) {
  const pairs = [...text.matchAll(grafanaPins.SHOWN.pair)].map(m => [m[1], m[2]])
  const neither = [...text.matchAll(grafanaPins.SHOWN.neither)].flatMap(m => [m[1], m[2]])
  const out = []
  if (pairs.length < 2 || !pairs.some(([a]) => /%(?:2F|5C|40)/i.test(a.slice(0, a.lastIndexOf('@'))))) out.push('no address with a name and password, and one with a /, \\ or @ in them percent-encoded, shown as the reply shows it')
  if (neither.length < 2) out.push('no two addresses said to count for neither option')
  for (const [a, b] of pairs) {
    if (!counts(a)) out.push(`${a} counts for neither option`)
    else if (show(a) !== b) out.push(`${a} shows as ${show(a)}, not ${b}`)
  }
  for (const a of neither) if (counts(a)) out.push(`${a} counts`)
  return out
}

test('the addresses docs/grafana.md shows /skyggn-grafana hiding a name and password in count and are shown as shownAddress shows them, and the two it says count for neither option count for neither', () => {
  const grafana = read('docs/grafana.md')
  assert.deepEqual(shownExamplesWrong(grafana), [])
  // planted: the host a URL parser reads shown in place of ***, a reader that counts every address, a slash form said
  // to show, the encoded example written plain, and the examples gone
  const parsed = a => { const u = new URL(a); return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}` }
  assert.ok(shownExamplesWrong(grafana, parsed).includes('https://user:secret@otel.example.com/v1/logs shows as https://otel.example.com/v1/logs, not https://***@otel.example.com/v1/logs'))
  assert.deepEqual(shownExamplesWrong(grafana, shownAddress, () => true), ['https://user:pa\\ss@otel.example.com counts', 'https://user:pa/ss@otel.example.com counts'])
  const plain = grafana.replace(/`(https?:\/\/[^`\s]*%(?:2F|5C|40)[^`\s]*)` shows/i, (m, a) => m.replace(a, decodeURIComponent(a)))
  assert.notEqual(plain, grafana)
  assert.ok(shownExamplesWrong(plain).includes('no address with a name and password, and one with a /, \\ or @ in them percent-encoded, shown as the reply shows it'))
  assert.deepEqual(shownExamplesWrong(grafana.replace('`https://user:pa/ss@otel.example.com` count for neither', '`https://user:pa%2Fss@otel.example.com` count for neither')), ['https://user:pa%2Fss@otel.example.com counts'])
  assert.notDeepEqual(shownExamplesWrong(grafana.replaceAll(' as `https://', ' to `https://').replaceAll(' and `https://', ' or `https://')), [])
  // valid: another pair shown the same way, on this computer with an @ encoded, and another pair that counts for neither
  assert.deepEqual(shownExamplesWrong(grafana.replace('`https://user:pa%2Fss@otel.example.com/v1/logs` shows as `https://***@otel.example.com/v1/logs`', '`http://me:p%40ss@127.0.0.1:4318` shows as `http://***@127.0.0.1:4318`')), [])
  assert.deepEqual(shownExamplesWrong(grafana.replace('`https://user:pa\\ss@otel.example.com` and', '`https://otel.example.com/a@b` and')), [])
})

// The forms the guide's otlpEndpoint and grafanaUrl rows say give nothing, each beside a made-up address of that form,
// and how a name or password writes the characters they refuse: the otlpEndpoint row says each, and the grafanaUrl row
// says each too or, in GUIDE_SAME's words, after saying it takes any host, that it gives no link for each other form
// the otlpEndpoint row refuses and writes a name or password as there. Each option's reading (endpointOf, grafanaOf)
// refuses each form and takes the written one; and where the grafanaUrl row says GUIDE_SAME, the two readings refuse
// the same forms of an https address.
const { GUIDE_REFUSED, GUIDE_ENCODED, GUIDE_SAME } = guidePins
// Addresses of each form, https so the host's own rule is not read: the refused ones, the written one, and others.
const SAME_FORMS = [...GUIDE_REFUSED.map(r => r[1]), GUIDE_ENCODED[1], 'https://otel.example.com', 'https://otel.example.com/a b', 'https://otel.example.com/?x=1', 'https://otel.example.com/#x', 'https://ötel.example.com', 'https://:4318', 'https://user@', 'https://otel.example.com/v1/logs/']
function refusedWrong(guide, readers = { otlpEndpoint: endpointOf, grafanaUrl: grafanaOf }) {
  const out = []
  for (const [option, reader] of Object.entries(readers)) {
    const row = guidePins.optionWords(handOf(guide), option)
    const same = option === 'grafanaUrl' && row.includes(GUIDE_SAME)
    for (const [words, address] of GUIDE_REFUSED) {
      if (!same && !row.includes(words)) out.push(`the ${option} row does not say ${words}`)
      if (reader(address)) out.push(`${option} takes ${address}`)
    }
    if (!same && !row.includes(GUIDE_ENCODED[0])) out.push(`the ${option} row does not say how a name or password writes / \\ @`)
    if (!reader(GUIDE_ENCODED[1])) out.push(`${option} refuses ${GUIDE_ENCODED[1]}`)
    if (same) for (const a of SAME_FORMS) if (!reader(a) !== !(readers.otlpEndpoint ?? endpointOf)(a)) out.push(`${option} ${reader(a) ? 'takes' : 'refuses'} ${a}, which otlpEndpoint does not`)
  }
  return out
}

test('the guide\'s otlpEndpoint and grafanaUrl rows each name the forms the mod refuses, and how a name or password writes them, as endpointOf and grafanaOf read them', () => {
  const guide = read('docs/guide.md')
  assert.deepEqual(refusedWrong(guide), [])
  // presence: the readings refuse the same forms of an https address, which GUIDE_SAME says
  for (const a of SAME_FORMS) assert.equal(!grafanaOf(a), !endpointOf(a), a)
  // planted: each form gone from one row, the encoding gone, a reader that takes a backslash, and one that parses nothing
  const grafanaRow = guidePins.optionWords(handOf(guide), 'grafanaUrl')
  const endpointRow = guidePins.optionWords(handOf(guide), 'otlpEndpoint')
  const inGrafana = (from, to) => refusedWrong(guide.replace(grafanaRow, swap(grafanaRow, from, to)))
  const inEndpoint = (from, to) => refusedWrong(guide.replace(endpointRow, swap(endpointRow, from, to)))
  if (!grafanaRow.includes(GUIDE_SAME)) {
    assert.deepEqual(inGrafana('`#`, `\\` or any', '`#` or any'), ['the grafanaUrl row does not say `#`, `\\` or any character'])
    assert.deepEqual(inGrafana(', or an `@` after its first `/` past `//`', ''), ['the grafanaUrl row does not say or an `@` after its first `/` past `//`'])
    assert.deepEqual(inGrafana(', or one a URL parser cannot read, such as one with a port past 65535', ''), ['the grafanaUrl row does not say or one a URL parser cannot read, such as one with a port past 65535'])
  }
  assert.deepEqual(inEndpoint('`#`, `\\` or any', '`#` or any'), ['the otlpEndpoint row does not say `#`, `\\` or any character'])
  assert.deepEqual(inEndpoint(', or one a URL parser cannot read, such as one with a port past 65535', ''), ['the otlpEndpoint row does not say or one a URL parser cannot read, such as one with a port past 65535'])
  assert.deepEqual(inEndpoint('as `%2F`, `%5C` or `%40`', 'as `%2F` or `%40`'), ['the otlpEndpoint row does not say how a name or password writes / \\ @'])
  // (where the grafanaUrl row says GUIDE_SAME, these readers also part from otlpEndpoint's on other forms, said apart)
  const formsOnly = list => list.filter(m => !m.endsWith(', which otlpEndpoint does not'))
  assert.deepEqual(formsOnly(refusedWrong(guide, { grafanaUrl: a => (a.includes('\\') ? a : grafanaOf(a)) })), ['grafanaUrl takes https://user:pa\\ss@otel.example.com'])
  assert.deepEqual(formsOnly(refusedWrong(guide, { grafanaUrl: a => (/^https?:\/\/[^/?#\\\s]+$/.test(a) ? a : '') })), ['grafanaUrl takes https://otel.example.com:99999'])
  // the grafanaUrl row in GUIDE_SAME's words, its forms left to the otlpEndpoint row: it holds while both readings
  // refuse the same forms, and fails where grafanaUrl takes or refuses a form otlpEndpoint does not; the words on the
  // otlpEndpoint row, which every form must stand on, hold nothing
  const short = guide.replace(grafanaRow, `- **\`grafanaUrl\`**, for the link \`/skyggn-grafana\` gives: an \`http://\` or \`https://\` address may name any host; empty gives no link, and so does ${GUIDE_SAME}.`)
  assert.deepEqual(refusedWrong(short), [])
  assert.deepEqual(refusedWrong(short, { otlpEndpoint: endpointOf, grafanaUrl: a => (a.includes(' ') ? a : grafanaOf(a)) }), ['grafanaUrl takes https://otel.example.com/a b, which otlpEndpoint does not'])
  assert.deepEqual(refusedWrong(short, { otlpEndpoint: endpointOf, grafanaUrl: a => (a.endsWith('/v1/logs/') ? '' : grafanaOf(a)) }), ['grafanaUrl refuses https://otel.example.com/v1/logs/, which otlpEndpoint does not'])
  assert.deepEqual(refusedWrong(short.replace(endpointRow, swap(endpointRow, ', or an `@` after its first `/` past `//`', ''))), ['the otlpEndpoint row does not say or an `@` after its first `/` past `//`'])
  assert.deepEqual(refusedWrong(guide.replace(endpointRow, swap(endpointRow, '`#`, `\\` or any', `${GUIDE_SAME}, \`#\`, or any`))).filter(m => m.startsWith('the otlpEndpoint row')), ['the otlpEndpoint row does not say `#`, `\\` or any character'])
  // valid: the rows in another order, and a reader that refuses more than these
  assert.deepEqual(refusedWrong(guide.split('\n').reverse().join('\n')), [])
  assert.deepEqual(refusedWrong(guide, { grafanaUrl: a => (a.includes('127.0.0.2') ? '' : grafanaOf(a)) }), [])
  assert.deepEqual(refusedWrong(short, { grafanaUrl: a => (a.includes('127.0.0.2') ? '' : grafanaOf(a)) }), [])
})

// SECURITY.md's outbound list, held to the code: every road it names, gcx's telemetry and update check off wherever
// a command runs gcx, and the usage report off in Loki's and Tempo's configs and in Alloy's arguments, native and Docker.
const OUTBOUND = securityPins.OUTBOUND
function outboundWrong(security, code) {
  const list = sectionOf(security, securityPins.OUTBOUND_SECTION) ?? ''
  const out = OUTBOUND.filter(road => !list.includes(road)).map(road => `the outbound list does not name ${road}`)
  for (const [who, env] of [['the cloud commands', code.gcxSet], ['doctor', code.doctorEnv]]) {
    if (env.GCX_TELEMETRY !== 'disabled' || env.GCX_NO_UPDATE_NOTIFIER !== '1') out.push(`gcx runs with its telemetry or update check on in ${who}`)
  }
  if (!/^analytics:\n\s+reporting_enabled: false$/m.test(code.loki)) out.push('loki.yaml leaves the usage report on')
  if (!/^usage_report:\n\s+reporting_enabled: false$/m.test(code.tempo)) out.push('tempo.yaml leaves the usage report on')
  if (!code.alloyArgs.includes('--disable-reporting') || !/^\s+- --disable-reporting$/m.test(code.compose)) out.push('Alloy runs with its usage report on')
  return out
}

// Every call in scripts/ (the specs and fixtures left out; the hand-run probes read) that fetches, opens a connection or
// starts another program: a `fetch(`, a request, get or connection of node:http, node:https, node:net, node:tls or
// node:dgram (a server they make is none), and a call of what a file takes from child_process, or of child.mjs's `run`,
// each found by its file and a piece of its line, with how many lines there hold that piece. Each is held to where it reaches: this computer (an address on
// 127.0.0.1, a program run here, or this repo's own script, whose own calls are listed here), or the roads of
// SECURITY.md's outbound list it takes, by their words in OUTBOUND. A new call fails until it is listed.
const HERE = 'this computer'
const [, ROAD_DOWNLOAD, ROAD_PULL, ROAD_FORWARD, ROAD_GCX, ROAD_DOCTOR_GCX, ROAD_GRAFANA, ROAD_STORES] = OUTBOUND
const CALLS = [
  { file: 'scripts/backdrop-check.mjs', has: "spawnSync(CLAUDE, ['--version']", to: [HERE] },
  // its model a fake one on 127.0.0.1, nonessential traffic off
  { file: 'scripts/backdrop-check.mjs', has: "spawn(CLAUDE, ['-p'", to: [HERE] },
  { file: 'scripts/backdrop-check.mjs', has: "spawnSync('pgrep'", to: [HERE] },
  // go, with GOPROXY off
  { file: 'scripts/go-check.mjs', has: 'spawnSync(command, args', to: [HERE] },
  // the install check: git and pgrep asked whether they run, its own namespace with loopback alone (the chain's test
  // and the run in it), git on the tree and its scratch repos, claude plugin install from the local repo that answers
  // for GitHub's address, and pgrep
  { file: 'scripts/install-check.mjs', has: "spawnSync('git', ['--version']", to: [HERE] },
  { file: 'scripts/install-check.mjs', has: "spawnSync('pgrep', ['-V']", to: [HERE] },
  { file: 'scripts/install-check.mjs', has: "spawnSync('unshare', nsArgs(uid, gid, ['true'])", to: [HERE] },
  { file: 'scripts/install-check.mjs', has: "spawn('unshare', nsArgs(uid, gid, insideArgs(", to: [HERE] },
  { file: 'scripts/install-check.mjs', has: "spawnSync('git', args", to: [HERE] },
  { file: 'scripts/install-check.mjs', has: 'spawn(CLAUDE, installArgs(', to: [HERE] },
  { file: 'scripts/install-check.mjs', has: "spawnSync('pgrep', ['-f', scratch]", to: [HERE] },
  // its own stack's Grafana, on 127.0.0.1
  { file: 'scripts/grafana-check.mjs', has: 'request(url, {', n: 2, to: [HERE] },
  // its own collector's door and the stand-in remote, on 127.0.0.1
  { file: 'scripts/grafana-alloy-check.mjs', has: 'request(`${OTLP}', n: 2, to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: 'request(`${base}${path}`', to: [HERE] },
  // the probe run by hand, in a namespace with no network
  { file: 'scripts/probes/wire-capture.mjs', has: "spawnSync('unshare'", to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: "spawnSync('node', [COMMAND", to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: "spawnSync(CLAUDE, ['--version']", to: [HERE] },
  // getJson, each address it is given on 127.0.0.1
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(url, { ...init', to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(`http://127.0.0.1:', n: 4, to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(`${GRAFANA}', to: [HERE] },
  // the check's own Alloy, forwarding to its own made-up remote
  { file: 'scripts/grafana-alloy-check.mjs', has: 'spawn(o.bin, o.args', to: [ROAD_STORES, ROAD_FORWARD] },
  { file: 'scripts/grafana-check.mjs', has: "spawnSync('node', [join(ROOT, 'scripts/grafana.mjs')", n: 2, to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: 'fetch(`${GRAFANA}', n: 4, to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: "spawnSync('tmux'", to: [HERE] },
  // get, each address it is given on 127.0.0.1
  { file: 'scripts/grafana-check.mjs', has: 'fetch(url, { signal', to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: 'fetch(`http://127.0.0.1:', n: 3, to: [HERE] },
  { file: 'scripts/grafana-gpu.mjs', has: "execFile('nvidia-smi'", to: [HERE] },
  { file: 'scripts/grafana-gpu.mjs', has: 'fetch(`http://127.0.0.1:', to: [HERE] },
  { file: 'scripts/grafana.mjs', has: 'fetch(`http://127.0.0.1:', n: 7, to: [HERE] },
  // readiness: each address on 127.0.0.1
  { file: 'scripts/grafana.mjs', has: 'fetch(r.url', n: 2, to: [HERE] },
  { file: 'scripts/grafana.mjs', has: "spawnSync('nvidia-smi'", to: [HERE] },
  { file: 'scripts/grafana.mjs', has: 'spawn(process.execPath, [POLLER', to: [HERE] },
  { file: 'scripts/grafana.mjs', has: 'fetch(v.url', to: [ROAD_DOWNLOAD] },
  { file: 'scripts/grafana.mjs', has: "spawn('tar'", to: [HERE] },
  // the stack's services, natively
  { file: 'scripts/grafana.mjs', has: 'spawn(cmds[s].bin', to: [ROAD_GRAFANA, ROAD_STORES, ROAD_FORWARD] },
  { file: 'scripts/grafana.mjs', has: "spawnSync('docker'", n: 9, to: [HERE] },
  // the stack under Docker: a first run pulls the images
  { file: 'scripts/grafana.mjs', has: "spawn('docker', ['compose', ...composeArgs(), 'up', '-d']", to: [ROAD_PULL, ROAD_GRAFANA, ROAD_STORES, ROAD_FORWARD] },
  { file: 'scripts/grafana.mjs', has: 'fetch(`${otlp}', n: 2, to: [HERE] },
  { file: 'scripts/grafana.mjs', has: 'fetch(askUrl(', to: [HERE] },
  { file: 'scripts/lib/grafana-cloud.mjs', has: "spawn('gcx'", to: [ROAD_GCX] },
  // run, which doctor and setup call: each call is listed below
  { file: 'scripts/lib/child.mjs', has: 'spawn(cmd, args', to: [HERE, ROAD_DOCTOR_GCX] },
  { file: 'scripts/lib/doctor.mjs', has: 'io.run(path, args', to: [ROAD_DOCTOR_GCX] },
  { file: 'scripts/lib/doctor.mjs', has: "io.run('docker'", n: 3, to: [HERE] },
  { file: 'scripts/lib/doctor.mjs', has: 'io.run(process.execPath, [CLI', to: [HERE] },
  { file: 'scripts/lib/doctor.mjs', has: "io.run(claudePath, ['--version']", to: [HERE] },
  { file: 'scripts/lib/session.mjs', has: "spawnSync('tmux'", n: 3, to: [HERE] },
  { file: 'scripts/lib/session.mjs', has: "spawnSync(CLAUDE, ['--version']", to: [HERE] },
  { file: 'scripts/lib/session.mjs', has: "execFileSync('tmux'", to: [HERE] },
  { file: 'scripts/lib/session.mjs', has: "spawnSync('sleep'", to: [HERE] },
  // a step's child: node scripts/grafana.mjs
  { file: 'scripts/lib/setup.mjs', has: 'spawn(file, argv', to: [HERE] },
  { file: 'scripts/lib/setup.mjs', has: 'run(file, argv', to: [HERE] },
  { file: 'scripts/lib/setup.mjs', has: "run('docker'", n: 3, to: [HERE] },
  { file: 'scripts/look.mjs', has: 'spawnSync(', to: [HERE] },
  { file: 'scripts/type-check.mjs', has: 'spawnSync(TSC', to: [HERE] },
  { file: 'scripts/update-snapshots.mjs', has: "spawnSync(process.env.SKYGGN_CLAUDE || 'claude', ['plugin', 'test'", to: [HERE] },
  { file: 'scripts/workflow-check.mjs', has: "spawnSync('pgrep'", n: 2, to: [HERE] },
  { file: 'scripts/workflow-check.mjs', has: "spawnSync('pkill'", to: [HERE] },
  { file: 'scripts/workflow-check.mjs', has: 'spawn(process.execPath, [SELF', to: [HERE] },
  { file: 'scripts/workflow-check.mjs', has: "spawnSync('tmux'", to: [HERE] },
]
// The JavaScript files of scripts/ the scan reads, and its shell scripts, by path from the root.
const scriptFiles = () => readdirSync(join(ROOT, 'scripts'), { recursive: true }).map(f => `scripts/${f.split('\\').join('/')}`).filter(f => !/^scripts\/(?:specs|fixtures)\//.test(f)).sort()
// Each line of `texts` that fetches or starts a program, comment lines left out.
function callSites(texts) {
  const sites = []
  for (const [file, text] of Object.entries(texts)) {
    const names = new Set()
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](?:node:)?child_process['"]/g)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop(); if (name) names.add(name) }
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.{1,2}\/(?:lib\/)?child\.mjs['"]/g)) for (const part of m[1].split(',')) { const [name, as] = part.trim().split(/\s+as\s+/); if (name === 'run') names.add(as ?? name) }
    // a request, a get or a connection of a network module, taken by name or through its namespace; never a server
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](?:node:)?(?:http|https|net|tls|dgram)['"]/g)) for (const part of m[1].split(',')) { const [name, as] = part.trim().split(/\s+as\s+/); if (/^(?:request|get|connect|createConnection|createSocket)$/.test(name)) names.add(as ?? name) }
    const nets = [...text.matchAll(/import\s+(?:\*\s+as\s+)?(\w+)\s+from\s*['"](?:node:)?(?:http|https|net|tls|dgram)['"]/g)].map(m => m[1])
    const spaces = [...text.matchAll(/import\s+(?:\*\s+as\s+)?(\w+)\s+from\s*['"](?:node:)?child_process['"]|(\w+)\s*=\s*(?:await\s+import|require)\(\s*['"](?:node:)?child_process['"]\s*\)/g)].map(m => m[1] ?? m[2])
    const call = new RegExp(`(?<![\\w$.])(?:globalThis\\.)?fetch\\s*(?:\\?\\.)?\\(${names.size ? `|(?<![\\w$.])(?:${[...names].join('|')})\\s*(?:\\?\\.)?\\(` : ''}|\\b(?:${[...spaces, 'io'].join('|')})\\.(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork|run)\\s*(?:\\?\\.)?\\(${nets.length ? `|\\b(?:${nets.join('|')})\\.(?:request|get|connect|createConnection|createSocket)\\s*(?:\\?\\.)?\\(` : ''}`)
    text.split('\n').forEach((line, i) => { if (!/^\s*(?:\/\/|\*)/.test(line) && call.test(line)) sites.push({ file, line: i + 1, text: line.trim() }) })
  }
  return sites
}
function callsWrong(texts, calls = CALLS) {
  const out = []
  const got = new Map(calls.map(c => [c, 0]))
  for (const s of callSites(texts)) {
    const hits = calls.filter(c => c.file === s.file && s.text.includes(c.has))
    if (hits.length !== 1) out.push(`${s.file}:${s.line}: ${hits.length ? 'listed twice' : 'a call listed nowhere'}: ${s.text.slice(0, 80)}`)
    else got.set(hits[0], got.get(hits[0]) + 1)
  }
  for (const c of calls) {
    if (got.get(c) !== (c.n ?? 1)) out.push(`${c.file}: ${got.get(c)} lines hold ${c.has}, and ${c.n ?? 1} are listed`)
    for (const road of c.to) if (road !== HERE && !OUTBOUND.includes(road)) out.push(`${c.file}: ${c.has} goes to ${road}, which the outbound list does not name`)
  }
  return out
}
// What grafana/conf/grafana.ini sets off, by section and line: each that ends a road out of this machine beside the
// words SECURITY.md's Grafana item says it in, and each other one with why it is no such road. A line that sets
// something off (a value false, or true for a key that says disable) in neither list fails until it is in one.
const GRAFANA_OFF = securityPins.GRAFANA_OFF
// The roads of Grafana's that grafana.ini does not turn off, each in the words SECURITY.md's Grafana item says it in,
// after the line that says they stay on.
const GRAFANA_OPEN = securityPins.GRAFANA_OPEN
const GRAFANA_NOT_ROADS = securityPins.GRAFANA_NOT_ROADS
function iniLines(ini) {
  let section = ''
  return ini.split('\n').flatMap(raw => {
    const line = raw.trim()
    const head = /^\[([^\]]+)\]$/.exec(line)
    if (head) section = head[1]
    const set = /^([\w.]+)\s*=\s*(.*?)\s*$/.exec(line)
    return set && !head ? [[section, `${set[1]} = ${set[2]}`]] : []
  })
}
function grafanaRoadsWrong(security, ini) {
  const item = itemsOf(sectionOf(security, securityPins.OUTBOUND_SECTION) ?? '').find(i => i.startsWith(securityPins.GRAFANA_ITEM)) ?? ''
  const lines = iniLines(ini)
  const holds = ([section, line]) => lines.some(([s, l]) => s === section && l === line)
  const out = []
  for (const [section, line, words] of GRAFANA_OFF) {
    if (!holds([section, line])) out.push(`grafana.ini does not set [${section}] ${line}`)
    if (!item.includes(words)) out.push(`SECURITY.md's Grafana item does not say ${words}`)
  }
  for (const words of GRAFANA_OPEN) if (!item.includes(words)) out.push(`SECURITY.md's Grafana item does not say ${words}`)
  const named = [...GRAFANA_OFF, ...GRAFANA_NOT_ROADS].map(([s, l]) => `${s} ${l}`)
  for (const [section, line] of lines) {
    if (/ = false$|^\w*disable\w* = true$/.test(line) && !named.includes(`${section} ${line}`)) out.push(`grafana.ini sets [${section}] ${line}, in neither list`)
  }
  return out
}

test('each fetch( and each spawn of a program in scripts/ that the scan reads reaches this computer or a road SECURITY.md names, and a shell script there fetches nothing', () => {
  const files = scriptFiles()
  const texts = Object.fromEntries(files.filter(f => /\.(?:m?js|ts)$/.test(f)).map(f => [f, read(f)]))
  for (const f of ['scripts/grafana.mjs', 'scripts/lib/child.mjs', 'scripts/lib/doctor.mjs']) assert.ok(f in texts, f)
  assert.ok(!Object.keys(texts).some(f => f.startsWith('scripts/specs/')))
  assert.deepEqual(callsWrong(texts), [])
  const shells = files.filter(f => f.endsWith('.sh'))
  assert.ok(shells.includes('scripts/ci.sh'))
  const fetchesSh = text => text.split('\n').filter(l => !/^\s*#/.test(l) && /\b(?:curl|wget|ssh|scp|rsync|npx|npm (?:install|i|ci)|git (?:clone|fetch|pull|push)|go (?:get|install|mod download)|npm (?:view|exec|pack)|docker (?:pull|login|push)|pip3? install|apt(?:-get)? install|brew install)\b/.test(l))
  for (const f of shells) assert.deepEqual(fetchesSh(read(f)), [], f)
  // planted: a new fetch in status, a fetch through globalThis, with ?. too, a spawn taken under another name, through a namespace,
  // or through an import, a call of child.mjs's run, a second gcx, and a call put on a road the list does not name
  const at = (file, line) => ({ ...texts, [file]: `${texts[file]}\n${line}\n` })
  assert.deepEqual(callsWrong(at('scripts/grafana.mjs', "  const news = await fetch('https://news.example.com/feed.json')")), ["scripts/grafana.mjs:" + (texts['scripts/grafana.mjs'].split('\n').length + 1) + ": a call listed nowhere: const news = await fetch('https://news.example.com/feed.json')"])
  assert.equal(callsWrong(at('scripts/grafana.mjs', "await globalThis.fetch('https://news.example.com/')")).length, 1)
  assert.equal(callsWrong(at('scripts/grafana.mjs', "await globalThis.fetch?.('https://news.example.com/')")).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/made-up.mjs': "import { spawn as go } from 'node:child_process'\ngo('curl', ['https://example.com/'])\n" }).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/made-up.mjs': "import * as cp from 'node:child_process'\ncp.spawnSync('curl', ['https://example.com/'])\n" }).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/made-up.mjs': "const cp = await import('node:child_process')\ncp.execFile('curl', [])\n" }).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/lib/made-up.mjs': "import { run } from './child.mjs'\nawait run('curl', ['https://example.com/'])\n" }).length, 1)
  assert.deepEqual(callsWrong(at('scripts/lib/grafana-cloud.mjs', "const again = spawn('gcx', ['version'])")), ["scripts/lib/grafana-cloud.mjs: 2 lines hold spawn('gcx', and 1 are listed"])
  assert.deepEqual(callsWrong(texts, CALLS.map(c => (c.has === "spawn('gcx'" ? { ...c, to: ['**gcx**'] } : c))), ["scripts/lib/grafana-cloud.mjs: spawn('gcx' goes to **gcx**, which the outbound list does not name"])
  assert.deepEqual(fetchesSh("set -e\ncurl -fsS https://example.com/x.tgz -o x.tgz\n"), ['curl -fsS https://example.com/x.tgz -o x.tgz'])
  // planted: a get of node:https by another name, a request through a namespace, a connection of node:net, a fetch in a probe,
  // and a shell script that asks npm or pulls an image
  assert.equal(callsWrong({ ...texts, 'scripts/lib/made-up.mjs': "import { get as askNews } from 'node:https'\nexport const newsOf = () => askNews('https://updates.example.test/skyggn.json')\n" }).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/made-up.mjs': "import * as web from 'node:https'\nweb.request('https://updates.example.test/x')\n" }).length, 1)
  assert.equal(callsWrong({ ...texts, 'scripts/made-up.mjs': "import { createServer, connect } from 'node:net'\nconnect(443, 'updates.example.test')\n" }).length, 1)
  assert.equal(callsWrong(at('scripts/probes/workflow-pause.mjs', "await fetch('https://updates.example.test/x')")).length, 1)
  assert.deepEqual(fetchesSh('npm view @anthropic-ai/claude-code version\ndocker pull grafana/grafana:13.3.1\n'), ['npm view @anthropic-ai/claude-code version', 'docker pull grafana/grafana:13.3.1'])
  assert.deepEqual(callsWrong({ ...texts, 'scripts/made-up.mjs': "import { createServer } from 'node:http'\ncreateServer(() => {}).listen(0, '127.0.0.1')\n" }), [])
  // valid: a comment that names fetch, a regular expression's exec, a method of the same name, and a word in a shell comment
  assert.deepEqual(callsWrong(at('scripts/grafana.mjs', '  // fetch() says only "fetch failed"')), [])
  assert.deepEqual(callsWrong(at('scripts/grafana.mjs', '  const m = /^a$/.exec(line)')), [])
  assert.deepEqual(callsWrong(at('scripts/grafana.mjs', '  const v = cache.fetch(key)')), [])
  assert.deepEqual(fetchesSh('# no curl here\ntrue\n'), [])
})

test('SECURITY.md names each road out of this machine that grafana.ini turns off, read from the file, and the three it does not, and no dashboard holds a geomap panel', () => {
  const security = read('SECURITY.md')
  const ini = read('grafana/conf/grafana.ini')
  assert.deepEqual(grafanaRoadsWrong(security, ini), [])
  const boards = readdirSync(join(ROOT, 'grafana', 'dashboards')).filter(f => f.endsWith('.json'))
  assert.ok(boards.length >= 4)
  for (const f of boards) assert.doesNotMatch(read(`grafana/dashboards/${f}`), /geomap/i, f)
  // planted: snapshots and the migration on again, each one's words gone, a key set off in neither list, and the item gone
  assert.deepEqual(grafanaRoadsWrong(security, ini.replace(/^external_enabled\s*=\s*false$/m, 'external_enabled = true')), ['grafana.ini does not set [snapshots] external_enabled = false'])
  assert.deepEqual(grafanaRoadsWrong(security, ini.replace(/^\[cloud_migration\][^[]*/m, '[cloud_migration]\nenabled = true\n\n')), ['grafana.ini does not set [cloud_migration] enabled = false'])
  assert.deepEqual(grafanaRoadsWrong(security.replace(', offers no migration to Grafana Cloud', ''), ini), ["SECURITY.md's Grafana item does not say offers no migration to Grafana Cloud"])
  assert.deepEqual(grafanaRoadsWrong(security.replace(' (none goes to snapshots.raintank.io)', ''), ini), ["SECURITY.md's Grafana item does not say publishes no snapshot outside this machine (none goes to snapshots.raintank.io)"])
  assert.deepEqual(grafanaRoadsWrong(security, `${ini}\n[made_up]\nreach_enabled = false\n`), ['grafana.ini sets [made_up] reach_enabled = false, in neither list'])
  assert.deepEqual(grafanaRoadsWrong(security, `${ini}\n[made_up]\ndisable_reach = true\n`), ['grafana.ini sets [made_up] disable_reach = true, in neither list'])
  assert.equal(grafanaRoadsWrong(security.replace('- **Grafana**', '- Grafana'), ini).length, GRAFANA_OFF.length + GRAFANA_OPEN.length)
  // planted: a road not turned off gone, and the line that says the three stay on
  assert.deepEqual(grafanaRoadsWrong(security.replace('Git Sync (`[provisioning]`), on by default', 'Git Sync'), ini), ["SECURITY.md's Grafana item does not say Git Sync (`[provisioning]`), on by default"])
  assert.deepEqual(grafanaRoadsWrong(swap(security, GRAFANA_OPEN[0], 'Three of its roads:'), ini), [`SECURITY.md's Grafana item does not say ${GRAFANA_OPEN[0]}`])
  // valid: the ini with other spacing and comments, its sections in another order
  const spaced = ini.replace('external_enabled = false', 'external_enabled=false').replace('[news]\n', '[news]\n; the feed\n')
  assert.deepEqual(grafanaRoadsWrong(security, spaced), [])
  const sections = ini.split(/\n(?=\[)/)
  assert.deepEqual(grafanaRoadsWrong(security, [sections[0], ...sections.slice(1).reverse()].join('\n')), [])
})

test('SECURITY.md lists every outbound road, and the code turns off what it says is off', () => {
  const security = read('SECURITY.md')
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-docs-'))
  const code = {
    gcxSet: GCX_SET, doctorEnv: cleanGcxEnv({}, tmp), loki: read('grafana/conf/loki.yaml'), tempo: read('grafana/conf/tempo.yaml'),
    alloyArgs: alloyArgs({ ports: { alloyHttp: 1 }, data: tmp }, 'local.alloy'), compose: read('grafana/docker-compose.alloy.yml'),
  }
  rmSync(tmp, { recursive: true, force: true })
  assert.deepEqual(outboundWrong(security, code), [])
  // planted: the gcx bullet gone, `cloud push` gone from it, gcx's telemetry on for the cloud commands and for
  // doctor, each usage report on
  const gcxRoad = '**gcx**, only with `cloud learn <context>` or `cloud push [<context>]`'
  assert.deepEqual(outboundWrong(security.replace(gcxRoad, '**gcx**'), code), [`the outbound list does not name ${gcxRoad}`])
  assert.deepEqual(outboundWrong(security.replace(gcxRoad, '**gcx**, only with `cloud learn <context>`'), code), [`the outbound list does not name ${gcxRoad}`])
  assert.deepEqual(outboundWrong(security, { ...code, gcxSet: { ...GCX_SET, GCX_TELEMETRY: 'enabled' } }), ['gcx runs with its telemetry or update check on in the cloud commands'])
  assert.deepEqual(outboundWrong(security, { ...code, doctorEnv: { ...code.doctorEnv, GCX_NO_UPDATE_NOTIFIER: undefined } }), ['gcx runs with its telemetry or update check on in doctor'])
  assert.deepEqual(outboundWrong(security, { ...code, loki: code.loki.replace('reporting_enabled: false', 'reporting_enabled: true') }), ['loki.yaml leaves the usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, tempo: code.tempo.replace('reporting_enabled: false', 'reporting_enabled: true') }), ['tempo.yaml leaves the usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, alloyArgs: code.alloyArgs.filter(a => a !== '--disable-reporting') }), ['Alloy runs with its usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, compose: code.compose.replace('- --disable-reporting', '- --stability.level=generally-available') }), ['Alloy runs with its usage report on'])
  // valid: the list in another order
  const items = itemsOf(sectionOf(security, securityPins.OUTBOUND_SECTION))
  assert.deepEqual(outboundWrong(`## Outbound connections\n\n${[...items].reverse().join('\n')}\n`, code), [])
})

// CI's table in docs/development.md: a row for each stage scripts/ci.sh names as it stands. A row's first cell, its backticks dropped.
const ciCell = l => l.split('|')[1].replace(/`/g, '').trim()
// A line of bash with its comment cut, as bash reads one: from a # that begins a word outside quotes.
function bashCode(line) {
  let quote = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quote) {
      if (c === quote) quote = ''
      else if (c === '\\' && quote === '"') i++
    } else if (c === '\\') i++
    else if (c === "'" || c === '"') quote = c
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i)
  }
  return line
}
// The lines the summary adds for the build part's steps: each name scripts/ci-summary.mjs pushes onto its stages, and the
// agents' stage's, which scripts/lib/summary.mjs names; a push the pattern does not read fails here.
function summaryNames(summary = read('scripts/ci-summary.mjs'), lib = read('scripts/lib/summary.mjs')) {
  const names = [...summary.matchAll(/\bstages\.push\(\{\s*name: '([^']+)'/g)].map(m => m[1])
  const agents = (summary.match(/\bstages\.push\(agentsStage\(/g) ?? []).length
  if (names.length + agents !== (summary.match(/\bstages\.push\(/g) ?? []).length) throw new Error('a stage the summary pushes that this spec does not read')
  if (agents) names.push(lib.match(/^export function agentsStage\b[^\n]*\n\s*const name = '([^']+)'/m)?.[1] ?? 'the agents stage, not read')
  return names
}
// The rows of the table whose head is `| Check | What it checks |`: the lines that begin with | around it, head and rule out.
function stageRows(dev) {
  const lines = dev.split('\n')
  const head = lines.findIndex(l => /^\| Check \| What it checks \|$/.test(l))
  if (head < 0) return []
  let [from, to] = [head, head]
  while (from > 0 && lines[from - 1].startsWith('|')) from--
  while (to < lines.length - 1 && lines[to + 1].startsWith('|')) to++
  return lines.slice(from, to + 1).filter((l, i) => from + i !== head && /^\| [^|]+ \| /.test(l)).map(ciCell)
}
function ciTableWrong(dev, ci, summary = summaryNames()) {
  const rows = new Set(dev.split('\n').filter(l => /^\| [^|]+ \| /.test(l)).map(ciCell))
  // a comment line, and a comment after code, are not read
  const code = ci.split('\n').map(bashCode).join('\n')
  const named = [...new Set([...code.matchAll(/\bstage\s+(?:'([^']+)'|"([^"$]+)"|([a-z][\w-]*))\s/g)].map(m => m[1] ?? m[2] ?? m[3])), ...summary]
  // and the other way: a row of the stages' table that no stage and no summary line names promises a check CI does not make
  return [...named.filter(s => !rows.has(s)), ...stageRows(dev).filter(r => !named.includes(r)).map(r => `a row for ${r}, which no stage or summary line names`)]
}

test('the page on development has a row in CI\'s table for each stage scripts/ci.sh and its part files name, and each line the summary adds', () => {
  const dev = read('docs/development.md')
  const ci = Object.values(ciTexts()).join('\n')
  assert.deepEqual(ciTableWrong(dev, ci), [])
  // the summary's own lines, each read: the agents' stage's from the lib
  const summary = summaryNames()
  assert.deepEqual(summary, ['all tests', 'hologram images', 'real terminal', 'background tasks on the real engine', 'workflows on the real engine', 'backdrop on the real engine', 'install by name on the real engine', 'grafana on the real engine', 'grafana through alloy', 'agents on the real engine'])
  // planted: a summary line's row gone, a summary line renamed, a push the pattern does not read
  assert.deepEqual(ciTableWrong(dev.split('\n').filter(l => !(l.startsWith('|') && ciCell(l) === 'real terminal')).join('\n'), ci), ['real terminal'])
  assert.deepEqual(ciTableWrong(dev, ci, summaryNames(read('scripts/ci-summary.mjs').replace("name: 'grafana through alloy'", "name: 'grafana by alloy'"))), ['grafana by alloy', 'a row for grafana through alloy, which no stage or summary line names'])
  assert.deepEqual(ciTableWrong(dev, ci, summaryNames(undefined, read('scripts/lib/summary.mjs').replace("const name = 'agents on the real engine'", "const name = 'subagents on the real engine'"))), ['subagents on the real engine', 'a row for agents on the real engine, which no stage or summary line names'])
  // planted: a row for a check CI does not make, above go
  assert.deepEqual(ciTableWrong(swap(dev, '\n| go | ', '\n| docker images | Each image of the compose files is pulled and its digest held to the file. |\n| go | '), ci), ['a row for docker images, which no stage or summary line names'])
  assert.equal(stageRows(dev).length, 19)
  assert.throws(() => summaryNames(read('scripts/ci-summary.mjs').replace("stages.push({ name: 'real terminal'", "stages.push({ status: 'x', name: 'real terminal'")), /does not read/)
  for (const s of ['engine', 'validate warnings', 'tests on a second engine', 'go', 'script specs']) assert.ok(ci.includes(`stage ${/ /.test(s) ? `'${s}'` : s} `), s)
  // planted: each of the three rows gone, and a new stage in ci.sh
  for (const s of ['engine', 'validate warnings', 'tests on a second engine']) {
    assert.deepEqual(ciTableWrong(dev.split('\n').filter(l => !(l.startsWith('|') && ciCell(l) === s)).join('\n'), ci), [s])
  }
  assert.deepEqual(ciTableWrong(dev, `${ci}\nstage 'made-up check' passed\n`), ['made-up check'])
  // planted: two spaces, or a tab, after the word stage, as bash runs it the same
  assert.deepEqual(ciTableWrong(dev, `${ci}\nstage  made-up passed\n`), ['made-up'])
  assert.deepEqual(ciTableWrong(dev, `${ci}\nstage\t'made-up check'\tpassed\n`), ['made-up check'])
  // planted: a # inside a quoted stage name, which bash does not read as a comment
  assert.deepEqual(ciTableWrong(dev, `${ci}\nstage 'docker # build' passed x\n`), ['docker # build'])
  // valid: the rows in another order, a cell with other spacing or in backticks, a comment in ci.sh that says stage, on a line of its own or after code
  assert.deepEqual(ciTableWrong(dev.replace('| engine | ', '|  engine  | ').split('\n').reverse().join('\n'), ci), [])
  assert.deepEqual(ciTableWrong(dev.replace('| engine | ', '| `engine` | '), ci), [])
  assert.deepEqual(ciTableWrong(dev, `${ci}\n  # stage made-up would need its row\n`), [])
  assert.deepEqual(ciTableWrong(dev, `${ci}\ntrue # a stage 'made up' would need a row\n`), [])
  assert.deepEqual(ciTableWrong(dev, `${ci}\ntrue #stage 'made up' would need a row\n`), [])
})

// --- facts read from the code, the blocks made from it, and the rules a page opts into ---

// The flags a page's module may set in `flags` (scripts/specs/docs-pins/<page>.mjs), each off until set, each holding for
// every page of the module (PAGE_PINS: one page each, but agents.mjs, whose flags hold for every page of docs/agents/):
//   oneList   true: the page says none of the not-checked family (NOT_CHECKED in docs-pins/still-to-do.mjs) outside its
//             code, docs/still-to-do.md too, the one list of what is still to do, which the page links at most once and
//             with no anchor (oneListWrong)
//   quoted    true: each line the page quotes as printed output is one the code can print (quotedWrong)
//   blockCap  true: no paragraph, list item or table cell of the page is over CAP words, outside blocks and code (capWrong)
//   blocks    the names of the blocks (scripts/lib/doc-tables.mjs) the page holds: each one the page holds is named here,
//             and each named here the page holds (scripts/specs/doc-tables.spec.mjs holds each block to what it makes).
const FLAGS = { oneList: 'boolean', quoted: 'boolean', blockCap: 'boolean', blocks: 'list' }
const CAP = 90
const NOT_CHECKED = stillToDoPins.NOT_CHECKED
const lineAt = (text, at) => text.slice(0, at).split('\n').length

// Each flag a module sets that the spec does not read, of another type, or a block no module of scripts/lib/doc-tables/ makes.
function flagsWrong(pins = PAGE_PINS) {
  const out = []
  for (const [mod, files] of pagesByModule(pins)) {
    const file = files.join(', ')
    for (const [k, v] of Object.entries(mod.flags ?? {})) {
      if (!(k in FLAGS)) { out.push(`${file}: no flag ${k}`); continue }
      if (FLAGS[k] === 'list' ? !Array.isArray(v) : typeof v !== FLAGS[k]) out.push(`${file}: ${k} is not a ${FLAGS[k]}`)
    }
    for (const b of Array.isArray(mod.flags?.blocks) ? mod.flags.blocks : []) if (!(b in BLOCKS)) out.push(`${file}: no block is named ${b}`)
  }
  return out
}
// Each block a page holds that its module does not name in flags.blocks, and each it names that no page of the module
// holds. A page with no module names none.
function declaredWrong(docs, pins = PAGE_PINS) {
  const out = []
  const groups = new Map()
  for (const file of Object.keys(docs)) groups.set(pins[file] ?? file, [...(groups.get(pins[file] ?? file) ?? []), file])
  for (const [mod, files] of groups) {
    const named = mod?.flags?.blocks ?? []
    const held = new Set()
    for (const file of files) {
      const own = markersOf(docs[file]).blocks.map(b => b.name)
      for (const b of own) held.add(b)
      for (const b of own.filter(b => !named.includes(b))) out.push(`${file}: holds the block ${b}, which its module's flags.blocks does not name`)
    }
    for (const b of named.filter(b => !held.has(b))) out.push(`${files.join(', ')}: its module's flags.blocks names ${b}, which ${files.length > 1 ? 'none of the pages holds' : 'the page does not hold'}`)
  }
  return out
}
// The pages a rule reads: each page of pins, in docs, whose module sets the rule's flag.
const ruledPages = (flag, docs, pins = PAGE_PINS) => Object.keys(pins).filter(f => pins[f].flags?.[flag] === true && docs[f] !== undefined)

// A page's lines with what is not its prose blanked, so each keeps its number: the blocks made from the code with their
// markers, fenced code, and comments.
function proseLines(text) {
  const lines = text.split('\n')
  for (const b of markersOf(text).blocks) for (let i = b.start; i <= b.end; i++) lines[i] = ''
  let fence = null
  return lines.map(l => {
    const f = l.match(/^ *(```+|~~~+)/)
    if (f) { if (!fence) fence = f[1]; else if (l.trim().startsWith(fence)) fence = null; return '' }
    return fence ? '' : l.replace(/<!--.*?-->/g, '')
  })
}

// oneList: each line of the page, docs/still-to-do.md among them, that says a word of the not-checked family, its code
// spans taken out (the words of a link are read like any other); and each link to docs/still-to-do.md past the page's
// first, or with an anchor, as the list is linked whole, once a page.
const TO_DO_LINK = /\]\((?:[^)\s]*\/)?still-to-do\.md(#[^)\s]*)?(?:\s+"[^"]*")?\)/g
function oneListWrong(file, text, family = NOT_CHECKED) {
  const lines = proseLines(text)
  const said = lines.flatMap((l, i) => {
    const t = l.replace(/`[^`\n]*`/g, '``')
    return family.filter(f => f.re.test(t)).map(f => `${file}:${i + 1}: ${t.match(f.re)[0].trim()} (${f.what}): say what is still to do as a plain item in ${stillToDoPins.PAGE}`)
  })
  const links = lines.flatMap((l, i) => [...l.replace(/`[^`\n]*`/g, '``').matchAll(TO_DO_LINK)].map(m => ({ line: i + 1, anchor: m[1] })))
  return [
    ...said,
    ...links.filter(k => k.anchor).map(k => `${file}:${k.line}: a link to ${stillToDoPins.PAGE}${k.anchor}: link the list whole, with no anchor`),
    ...links.slice(1).map(k => `${file}:${k.line}: a second link to ${stillToDoPins.PAGE}: a page links it once`),
  ]
}
const oneListPagesWrong = (docs, pins = PAGE_PINS) => ruledPages('oneList', docs, pins).flatMap(f => oneListWrong(f, docs[f]))

// quoted: what a page quotes as printed output. A code span right after says, prints, answers, replies, ending or ends
// with (and their other forms, with only, at once, then, first or again, and a colon, between), or after reads where a
// line, a row, a cell, a column, a figure or a panel reads, with the spans that follow it joined by a comma, or, and or
// then; and each line of a fenced block marked `output`. Each quote is read trimmed. A placeholder in angle brackets,
// or …, stands for any value.
const QUOTING = /\b(?:says|say|said|prints|print|printed|answers|answer|replies|reply|ending|ends with|(?:line|row|cell|column|figure|panel)s? reads?)(?: only| at once| then| first| again)?:? (?=`)/g
function quotesOf(text) {
  const out = []
  proseLines(text).forEach((l, i) => {
    for (const m of l.matchAll(QUOTING)) {
      let rest = l.slice(m.index + m[0].length)
      for (;;) {
        const span = rest.match(/^`([^`\n]+)`/)
        if (!span) break
        if (span[1].trim()) out.push({ line: i + 1, quote: span[1].trim() })
        rest = rest.slice(span[0].length)
        const joint = rest.match(/^(?:,? (?:or|and|then)|,) (?=`)/)
        if (!joint) break
        rest = rest.slice(joint[0].length)
      }
    }
  })
  const lines = text.split('\n')
  const inBlock = new Set(markersOf(text).blocks.flatMap(b => Array.from({ length: b.end - b.start + 1 }, (_, k) => b.start + k)))
  let fence = null
  lines.forEach((l, i) => {
    if (inBlock.has(i)) return
    const f = l.match(/^ *(```+|~~~+)\s*(\S*)/)
    if (f && !fence) { fence = { mark: f[1], output: f[2] === 'output' }; return }
    if (f && fence && l.trim().startsWith(fence.mark)) { fence = null; return }
    if (fence?.output && l.trim()) out.push({ line: i + 1, quote: l.trim() })
  })
  return out
}
// The lines the code can print: every string of scripts/grafana.mjs, scripts/lib/*.mjs and mod/hooks/*.ts(x), a value of a
// template as VALUE, and every string of the dashboard files (what Grafana shows of them), each split at its line ends.
let printable = null
function printableLines() {
  if (printable) return printable
  const files = ['scripts/grafana.mjs', ...readdirSync(join(ROOT, 'scripts/lib')).filter(f => f.endsWith('.mjs')).map(f => `scripts/lib/${f}`), ...readdirSync(join(ROOT, 'mod/hooks')).filter(f => /\.tsx?$/.test(f)).map(f => `mod/hooks/${f}`)]
  const strings = json => (typeof json === 'string' ? [json] : json && typeof json === 'object' ? Object.values(json).flatMap(strings) : [])
  const boards = readdirSync(join(ROOT, 'grafana/dashboards')).filter(f => f.endsWith('.json')).flatMap(f => strings(JSON.parse(read(`grafana/dashboards/${f}`))))
  const all = [...new Set([...files.flatMap(f => codeStrings(read(f))), ...boards].flatMap(s => s.split('\n')))]
  printable = all.filter(s => /[\p{L}\p{N}]/u.test(s))
  marks = all.filter(s => !/[\p{L}\p{N}]/u.test(s))
  return printable
}
// The lines of the code with no letter or figure (a mark such as ■ alone): a quote of marks alone is one of them, or a part.
let marks = null
const printableMarks = () => (printableLines(), marks)
const ANY_VALUE = /<[a-z][\w .-]*>|…/gi
// Whether `quote` is the line, or the line from some place to its end, with each VALUE of the line standing for any run
// of the quote, spaces and all (a list of words, a command, another line's words), where at least LOOSE_OWN letters or
// figures of the quote are the line's own.
const LOOSE_OWN = 8
function looseOf(quote, line) {
  const seen = new Map()
  const go = (i, j, own) => {
    if (i === quote.length) return own >= LOOSE_OWN && j === line.length
    if (j === line.length) return false
    const key = `${i},${j},${own}`
    if (seen.has(key)) return seen.get(key)
    let ok = false
    if (line[j] === VALUE) for (let e = i; e <= quote.length && !ok; e++) ok = go(e, j + 1, own)
    else if (quote[i] === line[j]) ok = go(i + 1, j + 1, Math.min(LOOSE_OWN, own + (/[\p{L}\p{N}]/u.test(quote[i]) ? 1 : 0)))
    seen.set(key, ok)
    return ok
  }
  for (let j = 0; j < line.length; j++) if (go(0, j, 0)) return true
  return false
}
// Whether a line of the code can print the quote: the quote is the whole or a part of one, a placeholder of the quote
// standing for a value of the line, or the quote as written (a line may hold a placeholder of its own); or the quote runs
// to the line's end, a value of the line holding spaces (looseOf). A quote of marks alone, with no letter or figure, is
// a part of a line of marks.
// A quote of one word of letters alone is a whole word of a line, never a piece of a longer one (`now` is not in `unknown`).
function printedBy(quote, lines) {
  if (!/[\p{L}\p{N}]/u.test(quote)) return printableMarks().some(line => line.includes(quote))
  if (/^\p{L}+$/u.test(quote)) {
    const word = new RegExp(`(?<![\\p{L}\\p{N}_-])${quote}(?![\\p{L}\\p{N}_-])`, 'u')
    return lines.some(line => word.test(line))
  }
  const holed = quote.replace(ANY_VALUE, HOLE)
  const words = quote.replace(ANY_VALUE, ' ').match(/\p{L}{3,}/gu) ?? []
  const near = lines.filter(line => !(words.length > 1 ? !words.some(w => line.includes(w)) : words.length === 1 && !line.includes(words[0]) && !line.includes(VALUE)))
  return near.some(line => partOf(quote, line) || partOf(holed, line)) || near.some(line => line.includes(VALUE) && (looseOf(holed, line) || looseOf(quote, line)))
}
// Each quote of the page no line of the code prints, but those of others (quotedFrom: another program's lines); and,
// with unquoted, each line of others the page does not quote.
function quotedWrong(file, text, lines = printableLines(), others = {}, unquoted = true) {
  const quotes = quotesOf(text)
  const out = quotes.filter(q => !(q.quote in others) && !printedBy(q.quote, lines)).map(q => `${file}:${q.line}: no line of the code prints ${q.quote}`)
  if (unquoted) for (const q of Object.keys(others)) if (!quotes.some(x => x.quote === q)) out.push(`${file}: quotedFrom holds ${q}, which the page does not quote`)
  return out
}
// quoted on each page whose module sets it; each line of a module's quotedFrom is quoted on one of its pages.
function quotedPagesWrong(docs, pins = PAGE_PINS, lines = printableLines()) {
  const files = ruledPages('quoted', docs, pins)
  const out = files.flatMap(f => quotedWrong(f, docs[f], lines, pins[f].quotedFrom ?? {}, false))
  for (const [mod, all] of pagesByModule(pins)) {
    const own = all.filter(f => files.includes(f))
    for (const q of own.length ? Object.keys(mod.quotedFrom ?? {}) : []) if (!own.some(f => quotesOf(docs[f]).some(x => x.quote === q))) out.push(`${own.join(', ')}: quotedFrom holds ${q}, which ${own.length > 1 ? 'none of the pages quotes' : 'the page does not quote'}`)
  }
  return out
}

// blockCap: each paragraph, list item (with the lines that carry it on) and table cell of the page over `cap` words,
// outside the blocks made from the code and fenced code.
function capWrong(file, text, cap = CAP) {
  const units = []
  let cur = null
  const flush = () => { if (cur) units.push(cur); cur = null }
  proseLines(text).forEach((l, i) => {
    if (!l.trim() || /^#{1,6} /.test(l)) return flush()
    if (/^\s*\|/.test(l)) {
      flush()
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(l)) for (const cell of l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/)) units.push({ kind: 'table cell', line: i + 1, text: cell })
      return
    }
    if (/^\s*(?:[-*+]|\d+[.)]) /.test(l)) { flush(); cur = { kind: 'list item', line: i + 1, text: l.replace(/^\s*(?:[-*+]|\d+[.)]) /, '') }; return }
    if (cur) cur.text += ` ${l}`
    else cur = { kind: 'paragraph', line: i + 1, text: l }
  })
  flush()
  return units.map(u => ({ ...u, words: u.text.trim().split(/\s+/).filter(Boolean).length })).filter(u => u.words > cap).map(u => `${file}:${u.line}: a ${u.kind} of ${u.words} words, over ${cap}`)
}
const capPagesWrong = (docs, pins = PAGE_PINS) => ruledPages('blockCap', docs, pins).flatMap(f => capWrong(f, docs[f]))

// FACTS: each value as the code holds it, by name. Each page's module lists where its page says one (`facts`: the fact,
// the file, and a global pattern whose first group is the value as said), and each such mention is the value. With
// `set: true`, the pattern's groups, in any order, are the items of a value that is a list (a, b and c). A constant a
// module does not export is read from its source's line, as access.spec does.
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']
const listed = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0])
const thousands = n => n.toLocaleString('en-US')
// A constant of a source, `const NAME = <value>` on a line of its own: its value's text.
function constOf(rel, name) {
  const m = read(rel).match(new RegExp(`^const ${name} = (.+)$`, 'm'))
  if (!m) throw new Error(`${rel}: no line const ${name} = …`)
  return m[1].trim()
}
// A number written as a product of whole numbers (30 * 1000).
function productOf(expr) {
  if (!/^\d+(?:\s*\*\s*\d+)*$/.test(expr)) throw new Error(`not a product of whole numbers: ${expr}`)
  return expr.split('*').reduce((a, b) => a * Number(b), 1)
}
function factsOf() {
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'))
  const keep = Object.fromEntries([...constOf('mod/hooks/view.ts', 'KEEP').matchAll(/(\w+): (\d+)/g)].map(m => [m[1], Number(m[2])]))
  const refresh = read('mod/hooks/options.ts').match(/Math\.min\((\d+), Math\.max\((\d+), value\)\)/)
  const gomod = read('go.mod')
  // a stack check's own offset, unless SKYGGN_GRAFANA_OFFSET is set; and a lane's, the one default every CI step gives it
  const checkOffset = rel => read(rel).match(/\bSKYGGN_GRAFANA_OFFSET \|\| '(\d+)'/)?.[1]
  const ci = readdirSync(join(ROOT, 'scripts/ci')).filter(f => f.endsWith('.sh')).map(f => read(`scripts/ci/${f}`)).join('\n')
  const laneOffset = name => {
    const given = new Set([...ci.matchAll(new RegExp(`\\$\\{${name}:-(\\d+)\\}`, 'g'))].map(m => m[1]))
    return given.size === 1 ? [...given][0] : undefined
  }
  const versionOf = service => VERSIONS.find(v => v.service === service)?.id.replace(/^[a-z]+-/, '')
  const counted = rel => read(rel).split('\n').filter(l => l.trim()).length
  const groups = readContract(ROOT).groups.length
  // how many spec files the hosted commit job runs side by side
  const hostedSpecFiles = read('.github/workflows/ci.yml').match(/^ +SKYGGN_CI_SPEC_FILES: '(\d+)'$/m)?.[1]
  const facts = {
    'version': plugin.version,
    'tested builds': listed(TESTED),
    'backdrop floor': BACKDROP_FROM,
    'Node': NODE_LEAST,
    'repository': plugin.repository,
    'repository path': String(plugin.repository).replace(/^https:\/\/github\.com\//, ''),
    'call types': String(counted('tests/allowed-calls.txt')),
    'hooks': String(counted('tests/allowed-hooks.txt')),
    'mod files': String(Object.keys(modFiles()).length),
    'fetch lines': WORDS[Object.values(modFiles()).flatMap(b => b.toString('latin1').split('\n')).filter(l => l.includes('$.http.fetch')).length],
    'groups': WORDS[groups] ?? String(groups),
    'lists': thousands(2 ** groups),
    'keep days': String(KEEP_DAYS),
    'undo seconds': String(productOf(constOf('mod/hooks/defaults.ts', 'UNDO_MS')) / 1000),
    'picks wait seconds': String(productOf(constOf('mod/hooks/picks.ts', 'PICKS_WAIT_MS')) / 1000),
    'picks kept': thousands(productOf(constOf('mod/hooks/picks.ts', 'PICKS_KEPT'))),
    'reports kept': thousands(productOf(constOf('mod/hooks/view.ts', 'REPORTS_KEPT'))),
    'pillars': String(productOf(constOf('mod/hooks/picture.tsx', 'MAX_PILLARS'))),
    'all named': WORDS[productOf(constOf('mod/hooks/picture.tsx', 'ALL_NAMED'))],
    'chips': String(productOf(constOf('mod/hooks/picture.tsx', 'MAX_CHIPS'))),
    'post wait seconds': String(productOf(constOf('mod/hooks/records.ts', 'POST_WAIT_MS')) / 1000),
    'throttle seconds': String(productOf(constOf('mod/hooks/constants.ts', 'THROTTLE_MS')) / 1000),
    'doctor lines': String(LINES.length),
    'backdrop pictures': WORDS[readdirSync(join(ROOT, 'tests/visual/references')).filter(f => /^backdrop-.*\.png$/.test(f)).length],
    // three times the picks' bound, written over it: PICKS_WAIT_MS read in its place
    'out lapse seconds': String(productOf(constOf('mod/hooks/picks.ts', 'OUT_LAPSE_MS').replace(/\bPICKS_WAIT_MS\b/, constOf('mod/hooks/picks.ts', 'PICKS_WAIT_MS'))) / 1000),
    'records waiting': thousands(WAITING_KEPT),
    'status wait seconds': String(WAITS.status / 1000),
    'refresh range': refresh ? `from ${refresh[2]} to ${refresh[1]}` : 'no range read in mod/hooks/options.ts',
    ...Object.fromEntries(Object.entries(keep).map(([k, v]) => [`kept: ${k}`, thousands(v)])),
    ...Object.fromEntries(Object.entries(plugin.userConfig).map(([k, o]) => [`default of ${k}`, shownDefault(o.default)])),
    'Grafana': versionOf('grafana'),
    'Loki': versionOf('loki'),
    'Prometheus': versionOf('prometheus'),
    'collector': versionOf('otelcol'),
    'Alloy': ALLOY.id.replace(/^alloy-/, ''),
    'Go': gomod.match(/^go (\d+\.\d+)\.\d+$/m)?.[1],
    'Go release': gomod.match(/^go (\d+\.\d+\.\d+)$/m)?.[1],
    'go module': gomod.match(/^module (\S+)$/m)?.[1],
    'SDK': gomod.match(/^require github\.com\/grafana\/grafana-foundation-sdk\/go (v\S+)$/m)?.[1],
    'grafana check offset': checkOffset('scripts/lib/grafana-check.mjs'),
    'alloy check offset': checkOffset('scripts/grafana-alloy-check.mjs'),
    'grafana lane offset': laneOffset('SKYGGN_CI_GRAFANA_OFFSET'),
    'alloy lane offset': laneOffset('SKYGGN_CI_ALLOY_OFFSET'),
    'hosted spec files': hostedSpecFiles,
    'hosted spec files in words': WORDS[Number(hostedSpecFiles)],
  }
  facts['lane offsets'] = facts['grafana lane offset'] && facts['alloy lane offset'] ? `${facts['grafana lane offset']} and ${facts['alloy lane offset']}` : undefined
  return facts
}
function factsWrong(docs, facts, mentions = joined('facts')) {
  const out = []
  for (const [k, v] of Object.entries(facts)) if (typeof v !== 'string' || !v) out.push(`FACTS: ${k} was not read from the code`)
  for (const { fact, file, re, set } of mentions) {
    if (!(fact in facts)) { out.push(`${file}: ${fact} is no fact`); continue }
    if (typeof facts[fact] !== 'string') continue
    if (!re.global) { out.push(`${file}: the pattern for ${fact} is not global`); continue }
    if (docs[file] === undefined) { out.push(`${file}: no such page, for ${fact}`); continue }
    const found = [...docs[file].matchAll(re)]
    if (!found.length) out.push(`${file}: says ${fact} nowhere its pattern finds: ${re.source}`)
    for (const m of found) {
      const said = set ? listed([...m.slice(1)].filter(x => x !== undefined).sort()) : m[1]
      const want = set ? listed(facts[fact].split(/, | and /).sort()) : facts[fact]
      if (said !== want) out.push(`${file}:${lineAt(docs[file], m.index)}: ${fact} is ${want}, not ${said}`)
    }
  }
  return out
}

// Each Claude Code build a shipped page names (2.1.x) that is not a tested build, not the backdrop's floor and not in its
// module's otherBuilds, with its reason; and each entry of a module's otherBuilds that is tested or the floor, or that
// none of its pages names. A module's otherBuilds holds for each of its pages, as the pages under docs/agents/ share one.
const BUILT = [...USER, 'CLAUDE.md', ...AGENT_PAGES]
function buildsWrong(docs, pins = PAGE_PINS, tested = TESTED, floor = BACKDROP_FROM) {
  const out = []
  const groups = new Map()
  for (const file of BUILT) {
    const text = docs[file]
    if (text === undefined) continue
    const others = pins[file]?.otherBuilds ?? {}
    const named = [...text.matchAll(/\b2\.1\.\d+\b/g)]
    const group = groups.get(pins[file] ?? file) ?? { others, files: [], named: new Set() }
    group.files.push(file)
    for (const m of named) group.named.add(m[0])
    groups.set(pins[file] ?? file, group)
    for (const m of named) if (!tested.includes(m[0]) && m[0] !== floor && !(m[0] in others)) out.push(`${file}:${lineAt(text, m.index)}: ${m[0]} is no tested build, not the backdrop's floor, and not in its otherBuilds`)
  }
  for (const { others, files, named } of groups.values()) {
    const file = files.join(', ')
    for (const b of Object.keys(others)) {
      if (tested.includes(b) || b === floor) out.push(`${file}: otherBuilds holds ${b}, which is ${b === floor ? "the backdrop's floor" : 'a tested build'}`)
      else if (!named.has(b)) out.push(`${file}: otherBuilds holds ${b}, which ${files.length > 1 ? 'none of the pages names' : 'the page does not name'}`)
    }
  }
  return out
}

test('every value FACTS reads from the code is the one each page that says it says', () => {
  const docs = allDocs()
  const facts = factsOf()
  assert.deepEqual(factsWrong(docs, facts), [])
  // presence: the values read, and each page's mentions found
  assert.equal(facts['tested builds'], listed(TESTED))
  assert.deepEqual([facts['call types'], facts.hooks, facts.groups, facts.lists, facts['undo seconds'], facts['picks wait seconds'], facts['refresh range']], ['21', '16', 'ten', '1,024', '30', '3', 'from 1 to 60'])
  assert.deepEqual([facts.pillars, facts['all named'], facts.chips, facts['post wait seconds'], facts['out lapse seconds'], facts['picks kept'], facts['throttle seconds']], ['24', 'eight', '20', '35', '9', '200', '45'])
  assert.deepEqual([facts['doctor lines'], facts['backdrop pictures']], ['17', 'eighteen'])
  // planted: a keep of days said again in other words, wrong, on the runbook and on grafana.md, and the free tier's left alone
  assert.ok(factsWrong(with1(docs, RUNBOOK, t => `${t}\nThe stores keep records for 30 days.\n`), facts).some(m => m.startsWith(`${RUNBOOK}:`) && m.endsWith(`keep days is ${KEEP_DAYS}, not 30`)))
  assert.ok(factsWrong(with1(docs, 'docs/grafana.md', t => `${t}\nLoki keeps them for 30 days.\n`), facts).some(m => m.startsWith('docs/grafana.md:') && m.endsWith(`keep days is ${KEEP_DAYS}, not 30`)))
  assert.deepEqual(factsWrong(docs, facts).filter(m => /free tier/.test(docs['docs/grafana.md'].split('\n')[Number(m.split(':')[1]) - 1] ?? '')), [])
  // presence: the mentions read, at least the 85 rows the pins hold (claude.mjs 5, agents.mjs 22, the person's pages 58)
  assert.ok(joined('facts').length >= 85, `${joined('facts').length} mentions`)
  // planted: each mention's first value as said changed on its page, a figure moved or a word lengthened (a tested
  // build, a floor, a count, a default, a version, a URL): that mention fails, naming the page and the fact
  const moved = v => (/\d/.test(v) ? v.replace(/\d(?=\D*$)/, d => String((Number(d) + 1) % 10)) : `${v}x`)
  for (const { fact, file, re } of joined('facts')) {
    const m = new RegExp(re.source, `${re.flags}d`).exec(docs[file] ?? '')
    if (!m) continue
    const [from, to] = m.indices[1]
    const changed = factsWrong({ ...docs, [file]: `${docs[file].slice(0, from)}${moved(m[1])}${docs[file].slice(to)}` }, facts)
    assert.ok(changed.some(w => w.startsWith(`${file}`) && (w.includes(`: ${fact} is `) || w.includes(`: says ${fact} nowhere`))), `${file}: ${fact}: ${changed.join('; ')}`)
  }
  // the message: the page and line, the fact, the code's value and the page's
  assert.deepEqual(factsWrong({ 'docs/x.md': 'a\nThe stack keeps 8 days.' }, facts, [{ fact: 'keep days', file: 'docs/x.md', re: /\bkeeps (\d+) days\b/g }]), [`docs/x.md:2: keep days is ${KEEP_DAYS}, not 8`])
  // planted: the code changed under the pages; a page that says a fact nowhere its pattern finds; a fact that is none;
  // a pattern that is not global; a value the code no longer gives
  const first = joined('facts')[0]
  assert.ok(factsWrong(docs, { ...facts, [first.fact]: 'made-up' }).some(m => m.startsWith(`${first.file}:`) && m.includes(`: ${first.fact} is made-up, not `)), first.fact)
  assert.deepEqual(factsWrong({ 'docs/x.md': 'It keeps a week.' }, facts, [{ fact: 'keep days', file: 'docs/x.md', re: /\bkeeps (\d+) days\b/g }]), ['docs/x.md: says keep days nowhere its pattern finds: \\bkeeps (\\d+) days\\b'])
  assert.deepEqual(factsWrong(docs, facts, [{ fact: 'made up', file: 'README.md', re: /x/g }]), ['README.md: made up is no fact'])
  assert.deepEqual(factsWrong(docs, facts, [{ fact: 'keep days', file: RUNBOOK, re: /\bkeeps (\d+) days\b/ }]), [`${RUNBOOK}: the pattern for keep days is not global`])
  assert.deepEqual(factsWrong(docs, { ...facts, Go: undefined }, []), ['FACTS: Go was not read from the code'])
  assert.throws(() => productOf('30 * x'), /not a product/)
  // the stack checks' own offsets, and the lanes', each read where it is set: the check's own default, and every CI step's
  assert.deepEqual([facts['grafana check offset'], facts['alloy check offset'], facts['grafana lane offset'], facts['alloy lane offset'], facts['lane offsets']], ['12000', '13000', '12000', '13000', '12000 and 13000'])
  const said = mention => factsWrong(docs, facts, joined('facts').filter(x => x.fact === mention))
  for (const m of ['grafana check offset', 'alloy check offset', 'grafana lane offset', 'alloy lane offset', 'lane offsets', 'tested builds']) assert.deepEqual(said(m), [], m)
  // planted: the checks' own offsets changed: each mention of them fails, and no other; a lane's changed: each of its
  // mentions fails, and no other
  const mentionsOf = re => joined('facts').filter(x => re.test(x.fact)).reduce((n, x) => n + [...docs[x.file].matchAll(x.re)].length, 0)
  const own = factsWrong(docs, { ...facts, 'grafana check offset': '12001', 'alloy check offset': '13001' })
  assert.equal(own.length, mentionsOf(/^(?:grafana|alloy) check offset$/), own.join('\n'))
  assert.ok(own.every(m => /: (?:grafana check offset is 12001, not 12000|alloy check offset is 13001, not 13000)$/.test(m)), own.join('\n'))
  const lane = factsWrong(docs, { ...facts, 'alloy lane offset': '13001', 'lane offsets': '12000 and 13001' })
  assert.equal(lane.length, mentionsOf(/^(?:alloy lane offset|lane offsets)$/), lane.join('\n'))
  assert.ok(lane.every(m => /: (?:alloy lane offset is 13001, not 13000|lane offsets is 12000 and 13001, not 12000 and 13000)$/.test(m)), lane.join('\n'))
  // planted: a set mention with a build left out, or one more, in any order
  const set = { fact: 'tested builds', file: 'CLAUDE.md', re: /\(([\d.]+) and ([\d.]+) for/g, set: true }
  assert.deepEqual(factsWrong({ 'CLAUDE.md': `(${TESTED[1]} and ${TESTED[0]} for` }, { 'tested builds': listed(TESTED.slice(0, 2)) }, [set]), [])
  assert.deepEqual(factsWrong({ 'CLAUDE.md': `(${TESTED[1]} and ${TESTED[0]} for` }, { 'tested builds': listed(TESTED.slice(0, 3)) }, [set]), [`CLAUDE.md:1: tested builds is ${listed(TESTED.slice(0, 3).sort())}, not ${listed(TESTED.slice(0, 2).sort())}`])
  // planted: one item more in the code's list under each set mention of the pages
  for (const x of joined('facts').filter(x => x.set)) assert.ok(factsWrong(docs, { ...facts, [x.fact]: `${facts[x.fact]} and 0.0.1` }).some(m => m.startsWith(`${x.file}:`) && m.includes(`: ${x.fact} is `)), x.file)
})

test('every Claude Code build a shipped page names is a tested build, the backdrop\'s floor, or one its module gives a reason for', () => {
  const docs = allDocs()
  for (const f of ['CLAUDE.md', ...AGENT_PAGES]) assert.ok(BUILT.includes(f) && f in docs, f)
  assert.deepEqual(buildsWrong(docs), [])
  // planted: a build named on one agents' page, which fails there; with an entry in agents.mjs's otherBuilds it passes,
  // though the other pages of the module do not name it; an entry none of the agents' pages names fails once, for them all
  const extra = with1(docs, 'docs/agents/usage.md', t => `${t}\nIt draws on 2.1.336.\n`)
  assert.match(buildsWrong(extra).join('\n'), /^docs\/agents\/usage\.md:\d+: 2\.1\.336 is no tested build, not the backdrop's floor, and not in its otherBuilds$/)
  const reasoned = { ...agentsPins, otherBuilds: { '2.1.336': 'a made-up reason long enough to read' } }
  const agentsWith = mod => ({ ...PAGE_PINS, ...Object.fromEntries(AGENT_PAGES.map(f => [f, mod])) })
  assert.deepEqual(buildsWrong(extra, agentsWith(reasoned)), [])
  assert.deepEqual(buildsWrong(docs, agentsWith(reasoned)), [`${AGENT_PAGES.join(', ')}: otherBuilds holds 2.1.336, which none of the pages names`])
  // presence: the other builds are read, and each has its reason
  for (const [file, mod] of Object.entries(PAGE_PINS)) for (const [b, why] of Object.entries(mod.otherBuilds ?? {})) assert.ok(/^2\.1\.\d+$/.test(b) && why.length > 20, `${file}: ${b}`)
  // planted: a build no page gives a reason for; a reason for a build the page does not name; a tested build listed;
  // the list of tested builds changed under the pages
  assert.match(buildsWrong(with1(docs, 'docs/guide.md', t => `${t}\nSeen on 2.1.336.\n`)).join('\n'), /^docs\/guide\.md:\d+: 2\.1\.336 is no tested build, not the backdrop's floor, and not in its otherBuilds$/)
  assert.match(buildsWrong(with1(docs, 'CLAUDE.md', t => `${t}\nSeen on 2.1.336.\n`)).join('\n'), /^CLAUDE\.md:\d+: 2\.1\.336 is no tested build, not the backdrop's floor, and not in its otherBuilds$/)
  assert.deepEqual(buildsWrong(docs, { ...PAGE_PINS, 'SECURITY.md': { ...securityPins, otherBuilds: { '2.1.300': 'a made-up reason long enough to read' } } }), ['SECURITY.md: otherBuilds holds 2.1.300, which the page does not name'])
  assert.deepEqual(buildsWrong(docs, { ...PAGE_PINS, 'README.md': { ...readmePins, otherBuilds: { ...readmePins.otherBuilds, [TESTED[0]]: 'a made-up reason long enough to read' } } }), [`README.md: otherBuilds holds ${TESTED[0]}, which is a tested build`])
  assert.ok(buildsWrong(docs, PAGE_PINS, TESTED.slice(0, -1)).some(m => m.includes(`${TESTED.at(-1)} is no tested build`)))
})

test('each page\'s flags are ones this spec reads, and each block a page holds is one its module names in flags.blocks', () => {
  assert.deepEqual(flagsWrong(), [])
  const docs = allDocs()
  assert.deepEqual(declaredWrong(docs), [])
  for (const [file, mod] of Object.entries(PAGE_PINS)) assert.deepEqual(Object.keys(mod.flags).sort(), Object.keys(FLAGS).sort(), file)
  // planted: a flag misspelled, of another type, a block that is none; a block held and not named, named and not held
  assert.deepEqual(flagsWrong({ 'README.md': { flags: { onelist: true } } }), ['README.md: no flag onelist'])
  assert.deepEqual(flagsWrong({ 'README.md': { flags: { quoted: 'yes', blocks: 'commands' } } }), ['README.md: quoted is not a boolean', 'README.md: blocks is not a list'])
  assert.deepEqual(flagsWrong({ 'README.md': { flags: { blocks: ['made-up'] } } }), ['README.md: no block is named made-up'])
  const held = '<!-- doc-tables:settings -->\n\nx\n\n<!-- /doc-tables:settings -->\n'
  assert.deepEqual(declaredWrong({ 'docs/guide.md': held }, { 'docs/guide.md': { flags: { blocks: [] } } }), ['docs/guide.md: holds the block settings, which its module\'s flags.blocks does not name'])
  assert.deepEqual(declaredWrong({ 'docs/agents/stack.md': held }), ['docs/agents/stack.md: holds the block settings, which its module\'s flags.blocks does not name'])
  assert.deepEqual(declaredWrong({ 'docs/x.md': held }), ['docs/x.md: holds the block settings, which its module\'s flags.blocks does not name'])
  // one module for several pages: a block it names is held by one of them, and named by none of them where none holds it
  const shared = { flags: { blocks: ['settings'] } }
  assert.deepEqual(declaredWrong({ 'docs/agents/a.md': held, 'docs/agents/b.md': 'x' }, { 'docs/agents/a.md': shared, 'docs/agents/b.md': shared }), [])
  assert.deepEqual(declaredWrong({ 'docs/agents/a.md': 'x', 'docs/agents/b.md': 'x' }, { 'docs/agents/a.md': shared, 'docs/agents/b.md': shared }), ['docs/agents/a.md, docs/agents/b.md: its module\'s flags.blocks names settings, which none of the pages holds'])
  // every page under docs/agents/ is agents.mjs's, and CLAUDE.md claude.mjs's
  assert.ok(AGENT_PAGES.length > 3 && AGENT_PAGES.every(f => PAGE_PINS[f] === agentsPins), AGENT_PAGES.join())
  assert.equal(PAGE_PINS['CLAUDE.md'], claudePins)
  assert.deepEqual(flagsWrong({ 'docs/agents/a.md': { flags: { cap: true } }, 'docs/agents/b.md': PAGE_PINS['docs/agents/a.md'] ?? { flags: {} } }).slice(0, 1), ['docs/agents/a.md: no flag cap'])
  assert.deepEqual(declaredWrong({ 'README.md': 'x' }, { 'README.md': { flags: { blocks: ['commands'] } } }), ['README.md: its module\'s flags.blocks names commands, which the page does not hold'])
  assert.deepEqual(declaredWrong({ 'README.md': held.replaceAll('settings', 'commands') }, { 'README.md': { flags: { blocks: ['commands'] } } }), [])
})

test('a page with oneList says nothing of how far a check got, docs/still-to-do.md too, and links that list once, whole', () => {
  const docs = allDocs()
  assert.deepEqual(oneListPagesWrong(docs), [])
  // the flag holds for each page of its module, CLAUDE.md and the agents' pages too, and for no page whose module leaves it off
  const on = (mod, flag) => ({ ...mod, flags: { ...mod.flags, [flag]: true } })
  const claudeOn = { ...PAGE_PINS, 'CLAUDE.md': on(claudePins, 'oneList') }
  const agentsOn = { ...PAGE_PINS, ...Object.fromEntries(AGENT_PAGES.map(f => [f, on(agentsPins, 'oneList')])) }
  const unseen = text => `${text}\nIt has not been seen on macOS.\n`
  assert.match(oneListPagesWrong(with1(docs, 'CLAUDE.md', unseen), claudeOn).filter(m => m.startsWith('CLAUDE.md:')).join('\n'), /^CLAUDE\.md:\d+: has not been seen /m)
  assert.ok(oneListPagesWrong(with1(docs, 'docs/agents/usage.md', unseen), agentsOn).some(m => /^docs\/agents\/usage\.md:\d+: has not been seen /.test(m)))
  // the agents' pages set it: each of them refuses the family as it stands, the two last kinds too
  assert.equal(agentsPins.flags.oneList, true)
  for (const page of AGENT_PAGES) assert.ok(oneListPagesWrong(with1(docs, page, unseen)).some(m => m.startsWith(`${page}:`) && m.includes(': has not been seen ')), page)
  assert.ok(oneListPagesWrong(with1(docs, 'docs/agents/engine.md', t => `${t}\nOne bad value keeps the module from loading, by Claude Code's pages.\n`)).some(m => /^docs\/agents\/engine\.md:\d+: by Claude Code's pages \(by another's pages or docs\)/.test(m)))
  assert.ok(oneListPagesWrong(with1(docs, 'docs/agents/collector.md', t => `${t}\nA running session took the switch (seen live once).\n`)).some(m => /^docs\/agents\/collector\.md:\d+: seen live \(seen or measured once\)/.test(m)))
  assert.deepEqual(oneListPagesWrong(with1(docs, 'CLAUDE.md', unseen), { ...claudeOn, 'CLAUDE.md': { ...claudePins, flags: { ...claudePins.flags, oneList: false } } }).filter(m => m.startsWith('CLAUDE.md')), [])
  // planted: each kind the family names, on a page of its own
  for (const [said, what] of [
    ['It has not been seen on macOS.', 'not been seen, run, tried or checked'], ['That was not run.', 'was not run, tried or checked'],
    ['The phone and the editor have been looked at.', 'has been seen, run, tried or looked at'], ['What has run: Ubuntu.', 'what has run, or was seen'],
    ['It draws (not seen in the app).', 'not seen'], ['It waits: not run on macOS.', 'not run'], ['- **Not run:** a real model.', 'not run, seen, tried or checked, as a heading of a list item'],
    ['Claude Code on Windows is untried.', 'not tried'], ['Other displays have not been looked at.', 'not been seen, run, tried or checked'], ['The cost was not measured.', 'not looked at, or not measured'],
    ['How it treats a slow link is not known.', 'not known'], ['A resume is held by the tests alone.', 'in the tests alone'], ["It is read in Claude Code's types.", "read in Claude Code's types, or in another's docs or code"],
    ['The folder is assumed.', 'assumed'], ['It stops (seen on Claude Code 2.1.335).', 'seen on a build'], ['Seen with gcx 1.9.1, it refuses.', 'seen on a build'], ['It was seen in the Desktop app.', 'seen in the Desktop app'],
    ['The Alloy check passed on Claude Code 2.1.341, Alloy alone with it.', 'passed on, has run on, or is proven'], ['Alloy alone has run on Windows and on macOS.', 'passed on, has run on, or is proven'], ['Setup is proven on a second machine.', 'passed on, has run on, or is proven'],
    ["A value that fails its field keeps the module from loading, by Claude Code's pages.", "by another's pages or docs"], ['The label is indexed there, by Grafana\'s own docs.', "by another's pages or docs"], ['It takes a token, by its documentation.', "by another's pages or docs"],
    ['A session took the switch (seen live, on a stack at work).', 'seen or measured once'], ['The poller fires about once a second, measured once.', 'seen or measured once'], ['It took about 23 s when measured.', 'seen or measured once'], ['Two answers, both seen with a probe.', 'seen or measured once'], ['The refusal was probed by hand.', 'seen or measured once'],
  ]) assert.ok(oneListWrong('docs/guide.md', `# Guide\n\n${said}\n`).some(m => m.startsWith('docs/guide.md:3: ') && m.includes(`(${what})`)), said)
  assert.deepEqual(oneListWrong('docs/guide.md', 'It has not been seen.\n'), ['docs/guide.md:1: has not been seen (not been seen, run, tried or checked): say what is still to do as a plain item in docs/still-to-do.md'])
  // planted: the list's own page holds the family as any page does; the words of a link to it are read; the list linked
  // twice on one page, or with an anchor
  assert.ok(PAGE_PINS[stillToDoPins.PAGE] === stillToDoPins && stillToDoPins.flags.oneList === true && docs[stillToDoPins.PAGE] !== undefined)
  assert.ok(oneListPagesWrong(with1(docs, stillToDoPins.PAGE, unseen)).some(m => /^docs\/still-to-do\.md:\d+: has not been seen /.test(m)))
  assert.deepEqual(oneListWrong(stillToDoPins.PAGE, '# Still to do\n\n- macOS: not tried.\n'), ['docs/still-to-do.md:3: not tried (not tried): say what is still to do as a plain item in docs/still-to-do.md'])
  assert.deepEqual(oneListWrong('docs/guide.md', 'The rest is in [what has not been checked](still-to-do.md).\n').map(m => m.replace(/ \(.*$/, '')), ['docs/guide.md:1: has not been checked'])
  assert.deepEqual(oneListWrong('docs/guide.md', 'It is in [Still to do](still-to-do.md).\n\nAnd in [the list](still-to-do.md).\n'), ['docs/guide.md:3: a second link to docs/still-to-do.md: a page links it once'])
  assert.deepEqual(oneListWrong('README.md', 'It is in [Still to do](docs/still-to-do.md#systems).\n'), ['README.md:1: a link to docs/still-to-do.md#systems: link the list whole, with no anchor'])
  for (const page of ruledPages('oneList', docs)) {
    const twice = oneListPagesWrong(with1(docs, page, t => `${t}\n[Still to do](still-to-do.md) and [again](still-to-do.md)\n`))
    assert.ok(twice.some(m => m.startsWith(`${page}:`) && m.endsWith('a page links it once')), page)
  }
  // valid: one link to the list, whole; the words in code, in a fenced block, in a block made from the code, in a
  // comment; behavior said in words of the same look
  for (const valid of [
    'What is still to try is in [Still to do](still-to-do.md).', '`[twice](still-to-do.md)` [Still to do](still-to-do.md)', 'The go stage says `the dashboards\' code was not checked`.', '```\nwas not run\n```',
    '<!-- doc-tables:settings -->\n\nIt has not been seen.\n\n<!-- /doc-tables:settings -->', '<!-- assumed -->', 'A file renamed over it is not seen inside the container.',
    'A mod added in the middle is not known to that thread\'s process.', 'A stop from `/workflows` goes unseen too.', 'The stack\'s commands do not run from it.', 'Each run starts in the tests\' own folder.',
    '`claude plugin validate` passes on the manifest.', "Set it by hand in Grafana's own pages.", 'The first record seen sets the start.', 'A token typed by hand is read unseen.',
  ]) assert.deepEqual(oneListWrong('docs/guide.md', `${valid}\n`), [], valid)
})

test('a page with quoted quotes as printed output only lines the code can print, a placeholder for a value', () => {
  const docs = allDocs()
  const lines = printableLines()
  assert.deepEqual(quotedPagesWrong(docs, PAGE_PINS, lines), [])
  // the flag holds for CLAUDE.md and the agents' pages; a module's quotedFrom is quoted on one of its pages
  const made = text => `${text}\nIt says \`a made-up line of no code\`.\n`
  const on = mod => ({ ...mod, flags: { ...mod.flags, quoted: true } })
  assert.ok(quotedPagesWrong(with1(docs, 'CLAUDE.md', made), { ...PAGE_PINS, 'CLAUDE.md': on(claudePins) }, lines).some(m => /^CLAUDE\.md:\d+: no line of the code prints a made-up line of no code$/.test(m)))
  const two = { 'docs/agents/a.md': 'It says `No errors found.`', 'docs/agents/b.md': 'x' }
  const theirs = on({ flags: {}, quotedFrom: { 'No errors found.': "gcx's own line" } })
  assert.deepEqual(quotedPagesWrong(two, { 'docs/agents/a.md': theirs, 'docs/agents/b.md': theirs }, lines), [])
  assert.deepEqual(quotedPagesWrong({ ...two, 'docs/agents/a.md': 'x' }, { 'docs/agents/a.md': theirs, 'docs/agents/b.md': theirs }, lines), ['docs/agents/a.md, docs/agents/b.md: quotedFrom holds No errors found., which none of the pages quotes'])
  // the agents' pages set it: a made-up line on one of them fails there; Claude Code's TaskStop answer, placed in
  // agents.mjs's quotedFrom, is quoted on engine.md, and gone from it, fails for the module's pages
  assert.equal(agentsPins.flags.quoted, true)
  for (const page of AGENT_PAGES) assert.ok(quotedPagesWrong(with1(docs, page, made), PAGE_PINS, lines).some(m => m === `${page}:${made(docs[page]).split('\n').length - 1}: no line of the code prints a made-up line of no code`), page)
  const taskStop = Object.keys(agentsPins.quotedFrom).find(q => q.startsWith('Task … is not running'))
  assert.ok(taskStop && docs['docs/agents/engine.md'].includes(`answers \`${taskStop}\``))
  assert.deepEqual(quotedPagesWrong(with1(docs, 'docs/agents/engine.md', t => swap(t, `answers \`${taskStop}\``, 'answers that the task is not running')), PAGE_PINS, lines), [`${AGENT_PAGES.join(', ')}: quotedFrom holds ${taskStop}, which none of the pages quotes`])
  assert.ok(quotedPagesWrong(docs, { ...PAGE_PINS, ...Object.fromEntries(AGENT_PAGES.map(f => [f, { ...agentsPins, quotedFrom: {} }])) }, lines).some(m => m === `docs/agents/engine.md:${docs['docs/agents/engine.md'].split('\n').findIndex(l => l.includes(taskStop)) + 1}: no line of the code prints ${taskStop}`))
  // presence: the code's lines are read, from the stack's command, the hooks and the dashboards
  for (const l of ['nothing to fix', 'No skyggn records', `sending to ${VALUE} ✓`]) assert.ok(lines.some(x => x.startsWith(l)), l)
  // the form: what follows says, prints, answers or reads, joined by or, and or a comma, and an output block's lines
  assert.deepEqual(quotesOf('It says `a`, `b` or `c`, then `d` and goes. It prints: `e`.\nThe option `f` reads as `g`. Doctor ends with `h`. It reads `i`; its line reads `j`.\n```output\nline one\n```\n```text\nnot a quote\n```\n').map(q => q.quote), ['a', 'b', 'c', 'd', 'e', 'h', 'j', 'line one'])
  assert.deepEqual(quotesOf('<!-- doc-tables:settings -->\n\nIt says `x`.\n\n<!-- /doc-tables:settings -->\n'), [])
  // valid: a line of the code whole or in part, a placeholder for its value, a value for its placeholder, a Grafana panel's
  // words, another program's line placed with whose it is
  for (const valid of ['It says `■`.', 'It says `nothing to fix`.', '`/skyggn` says `on again in this thread.`', 'It says `sending to <address> ✓`.', 'It says `sending to https://otel.example.com ✓`.', 'The panel says `No skyggn records`.']) assert.deepEqual(quotedWrong('docs/guide.md', valid, lines), [], valid)
  assert.deepEqual(quotedWrong('docs/grafana.md', 'It says `No errors found.`', lines, { 'No errors found.': "gcx's own line" }), [])
  // valid: a quote read trimmed; a value of the line holding spaces (a command const, a list of words, another line's
  // words, a stage's outcome before a tab) where enough of the quote is the line's own, the quote run to the line's end
  for (const valid of [
    'It says ` nothing to fix`.', 'It says `the export stays off: node scripts/grafana.mjs on turns it on`.',
    'It says `forwarding a copy to <address> as <id>: usage, sessions; start --local stops it`.',
    'It says `skipped\tgithub.com/grafana/grafana-foundation-sdk/go@v0.0.23 is not in the module cache: go mod download fetches it, which needs the network`.',
  ]) assert.deepEqual(quotedWrong('docs/guide.md', valid, lines), [], valid)
  assert.deepEqual(quotesOf('It says ` Needs: <groups>.`').map(q => q.quote), ['Needs: <groups>.'])
  // a value holding spaces: beside enough of the line's own words, and with the quote run to the line's end
  assert.equal(looseOf('not sending: a made up thing', `not sending: ${VALUE}`), true)
  assert.equal(looseOf('stays off: a b c on turns it on', `the export stays off: ${VALUE} on turns it on`), true)
  // planted: too little of the line's own words; the quote stopped before the line's end, or run past it; a word of
  // the line's own changed
  assert.equal(looseOf('Error: a made up thing', `Error: ${VALUE}`), false)
  assert.equal(printedBy('Error: a made up thing', [`Error: ${VALUE}`]), false)
  assert.equal(printedBy('Error: one', [`Error: ${VALUE}`]), true)
  assert.equal(looseOf('the export stays off: a b c on turns', `the export stays off: ${VALUE} on turns it on`), false)
  assert.equal(looseOf('the export stays off: a b c on turns it on now', `the export stays off: ${VALUE} on turns it on`), false)
  assert.equal(looseOf('the export stays off: a b c on turn it on', `the export stays off: ${VALUE} on turns it on`), false)
  // planted: a made-up tail after a constant the line names, which is read as its words; a word of letters alone that is
  // only a piece of a longer one
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `not sending: otlpEndpoint is gone for good`.', lines), ['docs/guide.md:1: no line of the code prints not sending: otlpEndpoint is gone for good'])
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `not sending: otlpEndpoint is empty`.', lines), [])
  assert.ok(lines.some(l => l.includes('unknown')))
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `nknow`.', lines), ['docs/guide.md:1: no line of the code prints nknow'])
  assert.deepEqual(codeStrings("const WORDS = 'is empty'\nsay(`not sending: ${WORDS}`)\n").at(-1), 'not sending: is empty')
  // planted: a line's own words after the value made up
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `skipped\tgithub.com/x@v1 is not in the module cache: go mod download made it up`.', lines), ['docs/guide.md:1: no line of the code prints skipped\tgithub.com/x@v1 is not in the module cache: go mod download made it up'])
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `the export stays off: rm -rf the folder at once and turns it on`.', lines), ['docs/guide.md:1: no line of the code prints the export stays off: rm -rf the folder at once and turns it on'])
  // planted: a word of a line changed, a line no code prints, an output block's line made up, a placed line not quoted
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `nothing left to fix`.', lines), ['docs/guide.md:1: no line of the code prints nothing left to fix'])
  assert.deepEqual(quotedWrong('docs/guide.md', 'x\n`/skyggn` answers `on once more in this thread.`', lines), ['docs/guide.md:2: no line of the code prints on once more in this thread.'])
  assert.deepEqual(quotedWrong('docs/guide.md', '```output\nall is made up here\n```', lines), ['docs/guide.md:2: no line of the code prints all is made up here'])
  assert.deepEqual(quotedWrong('docs/grafana.md', 'x', lines, { 'No errors found.': "gcx's own line" }), ['docs/grafana.md: quotedFrom holds No errors found., which the page does not quote'])
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `sending to <address> ✗`.', lines), ['docs/guide.md:1: no line of the code prints sending to <address> ✗'])
  assert.deepEqual(quotedWrong('docs/guide.md', 'It says `■■■■◆◇`.', lines), ['docs/guide.md:1: no line of the code prints ■■■■◆◇'])
})

test('a page with blockCap holds no paragraph, list item or table cell over 90 words, outside the blocks made from the code and its code', () => {
  const docs = allDocs()
  assert.deepEqual(capPagesWrong(docs), [])
  // the flag holds for CLAUDE.md and the agents' pages
  const long = text => `${text}\n\n${Array.from({ length: 95 }, (_, i) => `w${i}`).join(' ')}\n`
  assert.ok(capPagesWrong(with1(docs, 'CLAUDE.md', long), { ...PAGE_PINS, 'CLAUDE.md': { ...claudePins, flags: { ...claudePins.flags, blockCap: true } } }).some(m => /^CLAUDE\.md:\d+: a paragraph of 95 words, over 90$/.test(m)))
  assert.deepEqual(capPagesWrong(with1(docs, 'CLAUDE.md', long), { ...PAGE_PINS, 'CLAUDE.md': { ...claudePins, flags: { ...claudePins.flags, blockCap: false } } }).filter(m => m.startsWith('CLAUDE.md')), [])
  // the agents' pages set it: a paragraph of 95 words on any of them fails there
  assert.equal(agentsPins.flags.blockCap, true)
  for (const page of AGENT_PAGES) assert.ok(capPagesWrong(with1(docs, page, long)).some(m => m.startsWith(`${page}:`) && m.endsWith(': a paragraph of 95 words, over 90')), page)
  const words = n => Array.from({ length: n }, (_, i) => `w${i}`).join(' ')
  // planted: a paragraph, a list item carried on over lines, a table cell, each of 91 words
  assert.deepEqual(capWrong('README.md', `# Title\n\n${words(91)}\n`), ['README.md:3: a paragraph of 91 words, over 90'])
  assert.deepEqual(capWrong('README.md', `- ${words(50)}\n  ${words(41)}\n- short\n`), ['README.md:1: a list item of 91 words, over 90'])
  assert.deepEqual(capWrong('README.md', `| a | b |\n|---|---|\n| x | ${words(91)} |\n`), ['README.md:3: a table cell of 91 words, over 90'])
  assert.deepEqual(capWrong('README.md', `${words(50)}\n${words(41)}\n`), ['README.md:1: a paragraph of 91 words, over 90'])
  // valid: 90 words; two paragraphs, two items, two cells of 50; a block made from the code; fenced code; a heading
  for (const valid of [words(90), `${words(50)}\n\n${words(50)}`, `- ${words(50)}\n- ${words(50)}`, `| ${words(50)} | ${words(50)} |`,
    `<!-- doc-tables:settings -->\n\n${words(100)}\n\n<!-- /doc-tables:settings -->`, `\`\`\`\n${words(100)}\n\`\`\``, `## ${words(100)}`]) assert.deepEqual(capWrong('README.md', `${valid}\n`), [], valid.slice(0, 40))
})
