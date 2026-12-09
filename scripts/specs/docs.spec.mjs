// What a person reads, held to what the code takes: the mod's commands and the words each takes,
// the stack's commands and flags, the lists of groups, the links and the pointers between files,
// where WSL is named, what the take-down names, doctor's table, the figures of a download, an image or
// a program, the Node version named, the groups the Cloud step suggests, the data sources
// an import asks, the cloud lines quoted and the variables the cloud commands refuse. Each check
// is a pure function of the texts it is given, run on the files and on planted texts. It reads
// files, and runs `node scripts/grafana.mjs help` with every path in a scratch folder.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, normalize, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { CASES } from '../../hooks/scenarios.ts'
import { endpointOf, grafanaOf, grafanaSays, shownAddress } from '../../hooks/export.ts'
import { cleanGcxEnv } from '../lib/child.mjs'
import { FIXES, LINES, scrub, secretsOf } from '../lib/doctor.mjs'
import { COPY_SUFFIX } from '../lib/setup.mjs'
import { GCX_SET, GCX_VARIABLES, GRAFANA_OVERRIDES, cloudCommand, contextRefusal, gcxArgs, gcxLine, gcxSecondsOf, gcxVariableRefusal, manifestsFor } from '../lib/grafana-cloud.mjs'
import {
  ALLOY, ALLOY_PORT, DOWNLOAD, alloyArgs, HELP_WORDS, NODE_LEAST, NODE_NEEDS, NOT_SENDING, NOT_SENDING_APART, PORTS, VERSIONS, WINDOWS_LINE, bothLine, claudeAbsent, config, configDirRefusal, gb, groupsOf, helpCommands, managedLine, managedOffLine, mb, nodeLine, readContract, startWay, wayNeedsVolumes,
} from '../lib/grafana.mjs'
import { loadBoards, panelsOf as panelsOfBoard } from '../lib/dashboard-files.mjs'
import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
// A person's docs: the README, SECURITY.md and every page under docs/ but the agents' folder.
const USER = ['README.md', 'SECURITY.md', ...readdirSync(join(ROOT, 'docs')).filter(f => f.endsWith('.md')).sort().map(f => `docs/${f}`)]
const userDocs = () => Object.fromEntries(USER.map(f => [f, read(f)]))
const RUNBOOK = 'docs/runbook.md'
const with1 = (docs, file, f) => ({ ...docs, [file]: f(docs[file]) })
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
const hookSources = () => Object.fromEntries(readdirSync(join(ROOT, 'hooks')).filter(f => /\.tsx?$/.test(f)).map(f => [f, read(`hooks/${f}`)]))

// Every command the docs name is registered, and every word after it is one it takes: a word, or in
// brackets the words of its hint.
function commandsWrong(docs, reg) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const [, name, word] of text.matchAll(/(?<![\w/.~:-])\/(skyggn(?:-[a-z]+)*)(?: (\[[^\]\s]*\]|[a-z]+))?/g)) {
      const c = reg.get(name)
      if (!c) out.push(`${f}: /${name} is no command`)
      else if (word?.startsWith('[')) {
        for (const w of word.slice(1, -1).split('|')) if (!c.hint.includes(w)) out.push(`${f}: /${name} ${word}: ${w} is not in its hint`)
      } else if (word !== undefined && !c.words.includes(word)) out.push(`${f}: /${name} takes no word ${word}`)
    }
  }
  return out
}

// The README's commands table: two cells a row, the first one code span; a row for each command
// (or its hint's row, below), each word it takes, and each word of its hint it does not take as written (`[name]`), that row
// naming each case; and no other row.
function tableWrong(readme, reg) {
  const out = []
  const section = sectionOf(readme, /^## Commands$/)
  if (section === null) return ['README.md: no Commands section']
  const rows = section.split('\n').filter(l => l.startsWith('|')).slice(2)
  const first = new Map()
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1)
    if (cells.length !== 2) { out.push(`a row of ${cells.length} cells: ${row.slice(0, 60)}`); continue }
    const cmd = cells[0].trim().match(/^`(\/[^`]+)`$/)?.[1]
    if (!cmd) out.push(`a row whose first cell is no command: ${cells[0].trim()}`)
    else first.set(cmd, cells[1])
  }
  const need = []
  for (const [name, c] of reg) {
    // the command alone, unless a row of its hint's word stands for it (that word may be left out)
    if (!c.hint.some(h => !c.words.includes(h))) need.push(`/${name}`)
    for (const w of c.words.filter(w => !c.cases.includes(w))) need.push(`/${name} ${w}`)
    for (const h of c.hint.filter(h => !c.words.includes(h))) {
      need.push(`/${name} [${h}]`)
      for (const k of c.cases) if (first.has(`/${name} [${h}]`) && !first.get(`/${name} [${h}]`).includes(`\`${k}\``)) out.push(`/${name} [${h}]: its row does not name ${k}`)
    }
  }
  for (const n of need) if (!first.has(n)) out.push(`no row for ${n}`)
  for (const n of first.keys()) if (!need.includes(n)) out.push(`a row for ${n}, which no command takes`)
  return out
}

test('every /skyggn command the docs name is registered, and every word after it is one it takes', () => {
  const reg = registry(hookSources())
  assert.deepEqual([...reg.keys()], ['skyggn', 'skyggn-clear', 'skyggn-demo', 'skyggn-walkthrough', 'skyggn-grafana'])
  assert.deepEqual(reg.get('skyggn').words, ['off', 'on', 'help'])
  assert.deepEqual(reg.get('skyggn-demo').cases, CASES.map(s => s.id))
  const docs = userDocs()
  // presence: the docs name each command and its words, so the check reads them
  for (const [name, c] of reg) for (const w of c.words.filter(x => !c.cases.includes(x))) assert.ok(docs['README.md'].includes(`\`/${name} ${w}\``), `/${name} ${w}`)
  for (const name of reg.keys()) assert.ok(docs['README.md'].includes(`\`/${name}`), name)
  assert.deepEqual(commandsWrong(docs, reg), [])
  const plant = (from, to, file = 'docs/guide.md') => commandsWrong(with1(docs, file, t => swap(t, from, to)), reg)
  // planted: a word no command takes, a command that is none, a hint word that is not in the hint
  assert.deepEqual(plant('`/skyggn off` hides skyggn in this thread', '`/skyggn hide` hides skyggn in this thread', RUNBOOK), [`${RUNBOOK}: /skyggn takes no word hide`])
  assert.deepEqual(plant('`/skyggn off` hides skyggn in this thread', '`/skyggn-off` hides skyggn in this thread', RUNBOOK), [`${RUNBOOK}: /skyggn-off is no command`])
  assert.deepEqual(plant('`/skyggn-demo [name]`', '`/skyggn-demo [name|stop]`', 'README.md'), ['README.md: /skyggn-demo [name|stop]: stop is not in its hint'])
  assert.deepEqual(plant('`/skyggn-demo off`', '/skyggn-demos off', RUNBOOK), [`${RUNBOOK}: /skyggn-demos is no command`])
  // valid: the hint as registered, a case, the command alone before other words, a path that holds the name
  assert.deepEqual(plant('`/skyggn-demo [name]`', '`/skyggn-demo [name|help|off]`', 'README.md'), [])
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

test('the README\'s commands table has one row for each command, each word it takes and its hint, and no other', () => {
  const reg = registry(hookSources())
  const readme = read('README.md')
  assert.deepEqual(tableWrong(readme, reg), [])
  const plant = (from, to) => tableWrong(swap(readme, from, to), reg)
  assert.deepEqual(plant('| `/skyggn-walkthrough off` | Ends whichever is on. |\n', ''), ['no row for /skyggn-walkthrough off'])
  assert.deepEqual(plant('| `/skyggn on` | Brings skyggn back in this thread. |\n', ''), ['no row for /skyggn on'])
  assert.deepEqual(plant('| `/skyggn on` |', '| `/skyggn hide` |'), ['no row for /skyggn on', 'a row for /skyggn hide, which no command takes'])
  assert.deepEqual(plant('`mixed` (the default)', 'the default'), ['/skyggn-demo [name]: its row does not name mixed'])
  assert.deepEqual(plant('| `/skyggn-demo off` | Removes the fake agents. |', '| `/skyggn-demo off` | Removes the fake agents | the tour too. |'), ['a row of 3 cells: | `/skyggn-demo off` | Removes the fake agents | the tour to', 'no row for /skyggn-demo off'])
  // valid: another wording of a row's second cell
  assert.deepEqual(plant('Removes the fake agents.', 'Ends the demo.'), [])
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
// The options the command's parser takes, read from its source, each one the pattern read.
function parserOptions(source) {
  const at = source.indexOf('parseArgs({')
  const body = source.slice(at, source.indexOf('\n    })', at))
  const keys = [...body.matchAll(/(?:'([\w-]+)'|\b([\w]+)): \{ type: '(?:string|boolean)' \}/g)].map(m => m[1] ?? m[2])
  if (at < 0 || !keys.length || keys.length !== (body.match(/\btype: /g) ?? []).length) throw new Error('the parser\'s options are not read whole')
  return keys
}

// The flags a person's docs name alone in code that are not the command's: another tool's, or one
// the command refuses. Each is named here with whose it is.
const NOT_ITS = {
  'no-pictures': 'scripts/look.mjs, in docs/development.md',
  'disable-reporting': 'Alloy\'s own, in docs/grafana.md and SECURITY.md',
  token: 'refused: a token is never given on the command line (docs/grafana.md)',
  'omit-manager-fields': 'gcx\'s own, on the push line cloud files prints, in docs/grafana.md',
  context: 'gcx\'s own, on the push line cloud files prints, in docs/grafana.md',
}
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
function stackWrong(docs, commands, options, others = NOT_ITS) {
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
  assert.deepEqual(stackWrong(docs, commands, options), [])
  // the flags of NOT_ITS: none is the parser's, each is named alone in a person's docs, and without
  // the list each is a wrong flag
  const all = Object.values(docs).join('\n')
  for (const flag of Object.keys(NOT_ITS)) {
    assert.ok(!options.includes(flag), `--${flag} is the parser's: take it out of NOT_ITS`)
    assert.ok(all.includes(`\`--${flag}\``), `--${flag} is in no doc: take it out of NOT_ITS`)
  }
  assert.deepEqual(stackWrong(docs, commands, options, {}).map(x => x.replace(/: [^:]*$/, '')).sort(), ['SECURITY.md: --disable-reporting is no flag of the command', 'docs/development.md: --no-pictures is no flag of the command', 'docs/grafana.md: --context is no flag of the command', 'docs/grafana.md: --context is no flag of the command', 'docs/grafana.md: --disable-reporting is no flag of the command', 'docs/grafana.md: --omit-manager-fields is no flag of the command', 'docs/grafana.md: --token is no flag of the command'])
  const plant = (file, from, to) => stackWrong(with1(docs, file, t => swap(t, from, to)), commands, options)
  // planted: a command that is none, a flag that is none in each kind of code, a flag no longer taken
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs status` now says', '`node scripts/grafana.mjs stat` now says'), [`${RUNBOOK}: node scripts/grafana.mjs stat: no such command`])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`start --sharing usage` stops'), [`${RUNBOOK}: --sharing is no flag of the command: start --sharing usage`])
  assert.deepEqual(plant(RUNBOOK, '`--machine off` stops', '`--sharing usage` stops'), [`${RUNBOOK}: --sharing is no flag of the command: --sharing usage`])
  assert.deepEqual(plant('docs/grafana.md', 'node scripts/grafana.mjs share none ', 'node scripts/grafana.mjs share --nothing '), ['docs/grafana.md: --nothing is no flag of the command: node scripts/grafana.mjs share --nothing'])
  assert.deepEqual(stackWrong(docs, commands, options.filter(o => o !== 'local')).length > 0, true)
  // a flag alone in a doc other than the README and the runbook, a listed other tool's flag after the script
  assert.deepEqual(plant('docs/grafana.md', '(a stack started with `--machine off`)', '(a stack started with `--machines off`)'), ['docs/grafana.md: --machines is no flag of the command: --machines off'])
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
  // the command as npm link names it: `skyggn <what>` in the README, and a command after skyggn read
  // as the script's, inline, in a block indented under a list item, and with two spaces before it
  assert.ok(docs['README.md'].includes('`skyggn <what>`'))
  assert.ok(codeParts(docs['README.md']).includes('node scripts/grafana.mjs setup'))
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn stat` from'), ['README.md: skyggn stat: no such command'])
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn setup --sharing` from'), ['README.md: --sharing is no flag of the command: skyggn setup --sharing'])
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
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn status --json` from'), [])
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn --help` from'), [])
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn is off in this thread` from'), [])
  assert.deepEqual(plant('README.md', 'as `skyggn <what>` from', 'as `skyggn on again.` from'), [])
  assert.ok(docs['README.md'].includes('`◈ skyggn  [ open ]`') && docs[RUNBOOK].includes('`pluginConfigs.skyggn`') && docs['README.md'].includes('`/skyggn off`'))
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
  assert.ok(codeParts(docs[RUNBOOK]).includes('usage,sessions,requests,agents,tools'))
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
// Every relative link, and every anchor, in the markdown given resolves: `files` maps a path to its text.
function linksWrong(files) {
  const out = []
  for (const [f, text] of Object.entries(files)) {
    if (!f.endsWith('.md')) continue
    for (const [, target] of text.replace(/^```[\s\S]*?^```$/gm, '').replace(/`[^`\n]*`/g, '').matchAll(LINK)) {
      if (/^(?:https?|mailto):/.test(target)) continue
      const [path, anchor] = target.split('#')
      const to = path ? normalize(join(dirname(f), path)) : f
      const body = files[to] ?? (existsSync(join(ROOT, to)) ? (to.endsWith('.md') ? read(to) : '') : null)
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
  // the README's line of known limits links each page's section
  for (const to of ['docs/guide.md#known-limits', 'docs/grafana.md#known-limits', 'docs/development.md#what-no-check-proves']) assert.ok(md['README.md'].includes(`](${to})`), to)
  assert.ok(md['README.md'].includes('](docs/images/mixed.png)') && md['docs/guide.md'].includes('](#off-in-one-thread)'))
  // the dashboards' runbook is read, and linked from the README's list and from Changing a dashboard
  assert.ok(md['docs/dashboards.md'].includes('](#add-a-query-text-two-dashboards-share)'))
  assert.ok(md['README.md'].includes('](docs/dashboards.md)') && sectionOf(md['docs/grafana.md'], /^### Changing a dashboard$/).includes('](dashboards.md)'))
  assert.deepEqual(linksWrong(md), [])
  const plant = (file, from, to) => linksWrong(with1(md, file, t => swap(t, from, to)))
  // planted: a heading renamed, an anchor misspelled, a file misspelled, a picture moved
  assert.deepEqual(plant('docs/grafana.md', '### The dashboards in Grafana Cloud', '### Importing the dashboards'), [`${RUNBOOK}: no heading grafana.md#the-dashboards-in-grafana-cloud`, `${RUNBOOK}: no heading grafana.md#the-dashboards-in-grafana-cloud`])
  assert.deepEqual(plant('README.md', '(docs/guide.md#off-in-one-thread)', '(docs/guide.md#off-in-a-thread)'), ['README.md: no heading docs/guide.md#off-in-a-thread'])
  assert.deepEqual(plant('README.md', '(docs/runbook.md): from nothing', '(docs/run-book.md): from nothing'), ['README.md: no file docs/run-book.md'])
  assert.deepEqual(plant('README.md', '](docs/images/mixed.png)', '](images/mixed.png)'), ['README.md: no file images/mixed.png'])
  // a link to a file that is not there, and the mod's known limits renamed under the three links to them
  assert.deepEqual(plant('README.md', '- Known limits: [the mod', '- [What is not done](NOTES.md).\n- Known limits: [the mod'), ['README.md: no file NOTES.md'])
  assert.deepEqual(plant('docs/guide.md', '\n## Known limits\n', '\n## Limits\n').sort(), ['README.md: no heading docs/guide.md#known-limits', 'README.md: no heading docs/guide.md#known-limits', 'README.md: no heading docs/guide.md#known-limits', 'SECURITY.md: no heading docs/guide.md#known-limits', 'docs/development.md: no heading guide.md#known-limits', 'docs/grafana.md: no heading guide.md#known-limits', 'docs/grafana.md: no heading guide.md#known-limits', 'docs/guide.md: no heading #known-limits', 'docs/guide.md: no heading #known-limits', 'docs/guide.md: no heading #known-limits', 'docs/runbook.md: no heading guide.md#known-limits'])
  assert.deepEqual(plant(RUNBOOK, '[What leaves this machine](what-leaves.md) says', '[What leaves this machine](what-leave.md "the page") says'), [`${RUNBOOK}: no file what-leave.md`])
  assert.deepEqual(plant('docs/grafana.md', "[Working on the dashboards' Go](dashboards.md)", "[Working on the dashboards' Go](dashboard.md)"), ['docs/grafana.md: no file dashboard.md'])
  assert.deepEqual(plant('docs/dashboards.md', '### Add a query text two dashboards share', '### Share a query text'), ['docs/dashboards.md: no heading #add-a-query-text-two-dashboards-share'])
  // valid: a heading with code ticks, a second heading of one name, a link inside code
  assert.deepEqual(plant(RUNBOOK, '(grafana.md#the-dashboards)', '(grafana.md#what-on-and-off-change)'), [])
  assert.deepEqual(linksWrong({ 'docs/a.md': '## Steps\n\n## Steps\n\n[the second](#steps-1), `[not a link](#none)`\n' }), [])
  assert.deepEqual(plant(RUNBOOK, '[What leaves this machine](what-leaves.md) says', '[What leaves this machine](what-leaves.md "the page") says'), [])
  assert.deepEqual(linksWrong({ 'docs/a.md': '## Steps\n\n[the third](#steps-2)\n' }), ['docs/a.md: no heading #steps-2'])
})

// The pointers in a shipped file to the docs in words, not links: "README", or a page under docs/
// by its path, an agents' page among them (CLAUDE.md's to the agents' pages are the agent-docs
// spec's, which holds each to be there). Each is listed here with the file it is in, words of its line, the file it points at
// and words that file must hold (a heading where it names one): the text it points at. A pointer not
// listed fails, so a new one is said here with what it points at. A quoted heading right after a
// pointer, ("..."), must be a heading of that file.
const POINTERS = [
  { file: 'CLAUDE.md', near: 'The README says what it is and how to install it', to: 'README.md', holds: '## Install' },
  { file: 'CLAUDE.md', near: '`docs/runbook.md` takes a person through it', to: RUNBOOK, holds: '## 2. Install the mod' },
  { file: 'CLAUDE.md', near: '`docs/guide.md` and `docs/grafana.md` are the references', to: 'docs/guide.md', holds: '## Above the prompt and in the pane' },
  { file: 'CLAUDE.md', near: '`docs/guide.md` and `docs/grafana.md` are the references', to: 'docs/grafana.md', holds: '## The local stack' },
  { file: 'CLAUDE.md', near: '`docs/development.md` covers the tests', to: 'docs/development.md', holds: '## Testing' },
  { file: 'CLAUDE.md', near: 'Update the README or the doc it links', to: 'README.md', holds: '## Read more' },
  { file: 'CLAUDE.md', near: '(`docs/what-leaves.md`, panel needs)', to: 'docs/what-leaves.md', holds: '## What each panel needs' },
  { file: 'CLAUDE.md', near: 'A person\'s runbook for this code, `docs/dashboards.md`', to: 'docs/dashboards.md', holds: '## Recipes' },
  { file: 'CLAUDE.md', near: 'Known limits: `docs/guide.md` for the mod', to: 'docs/guide.md', holds: '## Known limits' },
  { file: 'CLAUDE.md', near: 'and `docs/grafana.md` for the stack, each in its section of that name', to: 'docs/grafana.md', holds: '### Known limits' },
  { file: 'CLAUDE.md', near: 'what no check proves: `docs/development.md`', to: 'docs/development.md', holds: '## What no check proves' },
  { file: 'docs/grafana.md', near: 'What it proves, and where it has passed, is in `docs/agents/collector.md`', to: 'docs/agents/collector.md', holds: 'it passed on skyggn 0.16.0, on Claude Code 2.1.318, 2.1.335 and 2.1.337' },
  { file: 'docs/grafana.md', near: 'The rest of the command\'s rules are in its help and in `docs/agents/collector.md`', to: 'docs/agents/collector.md', holds: '## Its rules' },
  { file: 'docs/agents/collector.md', near: '- `docs/what-leaves.md`: what leaves this machine, group by group', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'docs/agents/collector.md', near: 'a jump, left as it is, and said in `docs/grafana.md`', to: 'docs/grafana.md', holds: 'It happens on each start that changes `--identity` while sessions are at work' },
  { file: 'docs/agents/collector.md', near: 'What `docs/grafana.md` points to for forwarding\'s proofs', to: 'docs/grafana.md', holds: 'What it proves, and where it has passed, is in `docs/agents/collector.md`' },
  { file: 'docs/agents/stack.md', near: 'the import by hand is in `docs/grafana.md`', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'docs/agents/stack.md', near: 'so a push or an import carries neither: `docs/grafana.md` says how to set them in Grafana Cloud', to: 'docs/grafana.md', holds: 'A link from a log line to its trace, and from a span to its logs, is a setting of the data source' },
  { file: 'docs/agents/stack.md', near: 'quoting the messages the checks give for it, are in `docs/dashboards.md`', to: 'docs/dashboards.md', holds: '### When a check fails' },
  { file: 'docs/agents/pane.md', near: 'not held, and said in `docs/guide.md` ("Known limits")', to: 'docs/guide.md', holds: 'Two picks, or a pick and an off, whose answers come back out of order can leave the menu and the idea that stands apart' },
  { file: 'docs/agents/telemetry.md', near: 'with `detail` on (`docs/what-leaves.md`)', to: 'docs/what-leaves.md', holds: '### `detail`' },
  { file: 'docs/agents/telemetry.md', near: 'what each group sends in `docs/what-leaves.md`', to: 'docs/what-leaves.md', holds: '## What each group sends' },
  { file: 'docs/agents/testing.md', near: '`words-picture` (the words `docs/guide.md` says of the picture', to: 'docs/guide.md', holds: 'behind the pillars stand up to three dashed lines' },
  { file: 'docs/agents/testing.md', near: '`scripts/specs/docs.spec.mjs` holds a person\'s docs', to: 'README.md', holds: '## Commands' },
  { file: 'docs/agents/testing.md', near: 'and the README\'s last section pointing at LICENSE and NOTICE', to: 'README.md', holds: 'Apache-2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE).' },
  { file: 'docs/dashboards.md', near: 'the line on the export labels in `docs/agents/stack.md`', to: 'docs/agents/stack.md', holds: '`start.json` asks none' },
  { file: 'docs/dashboards.md', near: '`docs` fails `docs/grafana.md: tools.json said 0 times`', to: 'docs/grafana.md', holds: '#### Imported by hand' },
  { file: 'docs/agents/testing.md', near: 'every path, spec, constant and command `docs/dashboards.md` names to the tree', to: 'docs/dashboards.md', holds: '## Recipes' },
  { file: 'grafana/dashboards/start.json', near: 'is in docs/grafana.md of skyggn\'s repository', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'internal/dashboards/start.go', near: 'is in docs/grafana.md of skyggn\'s repository', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'The push of the push folder, as `docs/grafana.md` gives it', to: 'docs/grafana.md', holds: 'gcx --context=<context> resources push -p ' },
  { file: 'scripts/lib/grafana.mjs', near: 'and one on the Windows side reads its own (docs/runbook.md, 1)', to: RUNBOOK, holds: 'Where doctor\'s `claude` line says `none in the Linux side`, install Claude Code in the Linux side' },
  { file: 'scripts/lib/doctor.mjs', near: 'needed only to push the dashboards to Grafana Cloud, docs/grafana.md', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana-usage.mjs', near: 'as the help and docs/grafana.md name them', to: 'docs/grafana.md', holds: 'or with `Z` or `+hh:mm` / `-hh:mm` after it' },
  { file: 'scripts/lib/setup.mjs', near: 'or add it by hand (docs/runbook.md, 2)', to: RUNBOOK, holds: '## 2. Install the mod' },
  { file: 'scripts/lib/setup.mjs', near: '--label <name> (docs/runbook.md, 6)', to: RUNBOOK, holds: '## 6. A remote: Grafana Cloud' },
  { file: 'scripts/lib/setup.mjs', near: 'traces:write (docs/runbook.md, 6)', to: RUNBOOK, holds: '## 6. A remote: Grafana Cloud' },
  { file: 'scripts/lib/setup.mjs', near: 'the dashboards in Grafana Cloud: docs/grafana.md', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/what-leaves.mjs', near: 'and the page docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/lib/what-leaves.mjs', near: 'the text of docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/what-leaves.mjs', near: 'Writes docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/what-leaves.mjs', near: 'writes docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'tests/demo.test.tsx', near: 'The five docs/guide.md names', to: 'docs/guide.md', holds: 'five fixtures the tests use' },
  { file: 'tests/words-picture.test.tsx', near: 'What docs/guide.md says of the pane\'s picture', to: 'docs/guide.md', holds: 'behind the pillars stand up to three dashed lines' },
  { file: 'tests/words-picture.test.tsx', near: 'as docs/guide.md writes it', to: 'docs/guide.md', holds: 'behind the pillars stand up to three dashed lines' },
  { file: 'tests/words-picture.test.tsx', near: 'figures in docs/guide.md are the ones drawn', to: 'docs/guide.md', holds: 'behind the pillars stand up to three dashed lines' },
  // a made-up finding of one of the sample session's agents, no pointer
  { file: 'scripts/lib/grafana-demo.mjs', near: 'The README still names the old config file', to: null },
]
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
    if (!holdsText(target, e.holds)) out.push(`${p.file}:${p.line}: ${e.to} does not hold ${e.holds}`)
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
  const runbookLine = files['docs/agents/stack.md'].split('\n').findIndex(l => l.includes('are in `docs/dashboards.md`')) + 1
  assert.deepEqual(plant('docs/agents/stack.md', 'are in `docs/dashboards.md`', 'are in `docs/dashboard.md`'),
    [`docs/agents/stack.md:${runbookLine}: a pointer to docs/dashboard.md not listed here`, 'docs/agents/stack.md: no pointer to docs/dashboards.md near "quoting the messages the checks give for it, are in `docs/dashboards.md`"'])
  assert.deepEqual(plant('docs/dashboards.md', '### When a check fails', '### When it fails'), [`docs/agents/stack.md:${runbookLine}: docs/dashboards.md does not hold ### When a check fails`])
  const startLine = files['grafana/dashboards/start.json'].split('\n').findIndex(l => l.includes('of skyggn\'s repository')) + 1
  assert.deepEqual(plant('grafana/dashboards/start.json', '(\\"The dashboards in Grafana Cloud\\")', '(\\"Importing\\")'), [`grafana/dashboards/start.json:${startLine}: docs/grafana.md has no heading "Importing"`])
  // the known limits CLAUDE.md and the pane's page point at: a section renamed, the text pointed at gone
  const lineOf = (file, needle) => files[file].split('\n').findIndex(l => l.includes(needle)) + 1
  const limitsLine = lineOf('CLAUDE.md', 'Known limits: `docs/guide.md` for the mod')
  const paneLine = lineOf('docs/agents/pane.md', 'not held, and said in `docs/guide.md`')
  assert.ok(limitsLine > 0 && paneLine > 0)
  assert.deepEqual(plant('docs/guide.md', '\n## Known limits\n', '\n## Limits\n').sort(), [`CLAUDE.md:${limitsLine}: docs/guide.md does not hold ## Known limits`, `docs/agents/pane.md:${paneLine}: docs/guide.md has no heading "Known limits"`])
  assert.deepEqual(plant('docs/grafana.md', '\n### Known limits\n', '\n### Limits\n'), [`CLAUDE.md:${limitsLine}: docs/grafana.md does not hold ### Known limits`])
  assert.deepEqual(plant('docs/development.md', '\n## What no check proves\n', '\n## Unproven\n'), [`CLAUDE.md:${limitsLine}: docs/development.md does not hold ## What no check proves`])
  assert.deepEqual(plant('docs/guide.md', 'can leave the menu and the idea that stands apart', 'can leave them apart'), [`docs/agents/pane.md:${paneLine}: docs/guide.md does not hold Two picks, or a pick and an off, whose answers come back out of order can leave the menu and the idea that stands apart`])
  assert.deepEqual(plant('docs/agents/engine.md', '\n## How the files under hooks/ share state', '\nThe README says it too.\n\n## How the files under hooks/ share state').map(x => x.replace(/:\d+:/, ':')), ['docs/agents/engine.md: a pointer to README.md not listed here'])
  assert.deepEqual(plant('grafana/dashboards/start.json', 'is in docs/grafana.md of skyggn\'s repository', 'is in the README of skyggn\'s repository'),
    [`grafana/dashboards/start.json:${startLine}: a pointer to README.md not listed here`, 'grafana/dashboards/start.json: no pointer to docs/grafana.md near "is in docs/grafana.md of skyggn\'s repository"'])
  // the same pointer in the Go that writes start.json: moved to the README, its quoted heading renamed
  const goLine = files['internal/dashboards/start.go'].split('\n').findIndex(l => l.includes('of skyggn\'s repository')) + 1
  assert.ok(goLine > 0)
  assert.deepEqual(plant('internal/dashboards/start.go', 'is in docs/grafana.md of skyggn\'s repository', 'is in the README of skyggn\'s repository'),
    [`internal/dashboards/start.go:${goLine}: a pointer to README.md not listed here`, 'internal/dashboards/start.go: no pointer to docs/grafana.md near "is in docs/grafana.md of skyggn\'s repository"'])
  assert.deepEqual(plant('internal/dashboards/start.go', '(\\"The dashboards in Grafana Cloud\\")', '(\\"Importing\\")'), [`internal/dashboards/start.go:${goLine}: docs/grafana.md has no heading "Importing"`])
  // an agents' page named by a person's doc: a page that is not there, a pointer moved to a page
  // that is none, the text pointed at gone from the agents' page
  const grafanaLine = needle => files['docs/grafana.md'].split('\n').findIndex(l => l.includes(needle)) + 1
  const { 'docs/agents/collector.md': _gone, ...noCollector } = files
  // (its own pointers, listed here, go with it)
  assert.deepEqual(pointersWrong(noCollector).filter(x => !x.startsWith('docs/agents/collector.md: ')).sort(),
    [grafanaLine('and where it has passed, is in'), grafanaLine('The rest of the command\'s rules are in')].map(n => `docs/grafana.md:${n}: docs/agents/collector.md is not there`).sort())
  assert.deepEqual(plant('docs/grafana.md', 'and where it has passed, is in `docs/agents/collector.md`', 'and where it has passed, is in `docs/agents/passes.md`'),
    [`docs/agents/collector.md:${files['docs/agents/collector.md'].split('\n').findIndex(l => l.includes('What `docs/grafana.md` points to for forwarding')) + 1}: docs/grafana.md does not hold What it proves, and where it has passed, is in \`docs/agents/collector.md\``,
      `docs/grafana.md:${grafanaLine('and where it has passed, is in')}: a pointer to docs/agents/passes.md not listed here`, 'docs/grafana.md: no pointer to docs/agents/collector.md near "What it proves, and where it has passed, is in `docs/agents/collector.md`"'])
  assert.deepEqual(plant('docs/grafana.md', 'and in `docs/agents/collector.md`.', 'and in `docs/agents/rules.md`.'),
    [`docs/grafana.md:${grafanaLine('The rest of the command\'s rules are in')}: a pointer to docs/agents/rules.md not listed here`, 'docs/grafana.md: no pointer to docs/agents/collector.md near "The rest of the command\'s rules are in its help and in `docs/agents/collector.md`"'])
  assert.deepEqual(plant('docs/agents/collector.md', 'it passed on skyggn 0.16.0, on Claude Code', 'it passed on Claude Code'), [`docs/grafana.md:${grafanaLine('and where it has passed, is in')}: docs/agents/collector.md does not hold it passed on skyggn 0.16.0, on Claude Code 2.1.318, 2.1.335 and 2.1.337`])
  // the pointer doctor's and setup's claude line gives: the next step it leads to gone from section 1
  const claudeLine = files['scripts/lib/grafana.mjs'].split('\n').findIndex(l => l.includes('reads its own (docs/runbook.md, 1)')) + 1
  assert.ok(claudeLine > 0)
  assert.deepEqual(plant(RUNBOOK, ', install Claude Code in the Linux side as on Ubuntu', ', see Claude Code\'s own pages'),
    [`scripts/lib/grafana.mjs:${claudeLine}: ${RUNBOOK} does not hold Where doctor's \`claude\` line says \`none in the Linux side\`, install Claude Code in the Linux side`])
  // valid: a link (the link check's), a page that names itself, a pointer worded another way around
  // its listed words, CLAUDE.md naming an agents' page (the agent-docs spec's)
  assert.deepEqual(plant('docs/agents/engine.md', '\n## How the files under hooks/ share state', '\n[The README](../../README.md) says it too.\n\n## How the files under hooks/ share state'), [])
  assert.deepEqual(plant(RUNBOOK, '# The runbook', '# The runbook (docs/runbook.md)'), [])
  assert.deepEqual(plant('docs/agents/stack.md', 'the import by hand is in `docs/grafana.md`', 'and the import by hand is in `docs/grafana.md`'), [])
  assert.deepEqual(plant('CLAUDE.md', '\n## Topic files\n', '\n## Topic files\n\nAlso see `docs/agents/usage.md`.\n'), [])
})

// --- WSL ---

// In a person's docs WSL is named in three places alone: the key wsl.version on the page of what
// leaves, the runbook's Windows line, and the command's refusal on Windows, quoted once in the
// runbook's troubleshooting. WSL with a number after it, and its name spelled out, count as WSL.
function wslWrong(docs, line = WINDOWS_LINE) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    let t = text
    if (f === 'docs/what-leaves.md') t = t.replaceAll('wsl.version', '')
    if (f === RUNBOOK) {
      const quoted = t.split(line).length - 1
      const trouble = sectionOf(t, /^## \d+\. Troubleshooting$/) ?? ''
      if (quoted !== 1 || !trouble.includes(line)) out.push(`${f}: the refusal on Windows quoted ${quoted} times, ${trouble.includes(line) ? '' : 'not '}in troubleshooting`)
      t = t.replace(line, '')
      const before = sectionOf(t, /^## 1\. Before you start$/) ?? ''
      const windows = before.split('\n').find(l => l.startsWith('- **Windows:**')) ?? ''
      if ((windows.match(/\bWSL\b/g) ?? []).length !== 1) out.push(`${f}: the Windows line names WSL ${(windows.match(/\bWSL\b/g) ?? []).length} times`)
      t = t.replace(windows, windows.replace(/\bWSL\b/, ''))
    }
    t.split('\n').forEach((l, i) => { for (const m of l.matchAll(/\bwsl\d*\b|windows subsystem for linux/gi)) out.push(`${f}:${i + 1}: ${m[0]}`) })
  }
  return out
}

test('a person\'s docs name WSL only in the runbook\'s Windows line, its quoted refusal and the key wsl.version', () => {
  const docs = userDocs()
  assert.equal(WINDOWS_LINE, 'on Windows, run this in the Linux side (WSL): it writes the settings of the Claude Code that runs there, and keeps the token file there; a Claude Code on the Windows side reads its own settings')
  assert.ok(docs['docs/what-leaves.md'].includes('wsl.version'))
  assert.deepEqual(wslWrong(docs), [])
  const plant = (file, from, to) => wslWrong(with1(docs, file, t => swap(t, from, to)))
  const guideLine = docs['docs/guide.md'].split('\n').findIndex(l => l.includes('Each Desktop thread keeps its own backdrop')) + 1
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under WSL too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: WSL`])
  assert.deepEqual(plant(RUNBOOK, '- **Ubuntu:** Claude Code.', '- **Ubuntu:** Claude Code, or Ubuntu under wsl.').map(x => x.replace(/:\d+:/, ':')), [`${RUNBOOK}: wsl`])
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under WSL2 too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: WSL2`])
  assert.deepEqual(plant('docs/guide.md', 'Each Desktop thread keeps its own backdrop', 'Each Desktop thread, under the Windows Subsystem for Linux too, keeps its own backdrop'), [`docs/guide.md:${guideLine}: Windows Subsystem for Linux`])
  assert.deepEqual(plant(RUNBOOK, 'all in the Linux side (WSL)', 'all in the Linux side'), [`${RUNBOOK}: the Windows line names WSL 0 times`])
  assert.deepEqual(plant(RUNBOOK, 'all in the Linux side (WSL)', 'all in the Linux side (WSL, WSL 2)'), [`${RUNBOOK}: the Windows line names WSL 2 times`, `${RUNBOOK}:7: WSL`])
  assert.deepEqual(plant(RUNBOOK, '## 9. Taking it down\n', `## 9. Taking it down\n\n${WINDOWS_LINE}\n`), [`${RUNBOOK}: the refusal on Windows quoted 2 times, in troubleshooting`, `${RUNBOOK}:${docs[RUNBOOK].split('\n').findIndex(l => l.startsWith('## 9. Taking it down')) + 3}: WSL`])
  assert.deepEqual(plant(RUNBOOK, `\`${WINDOWS_LINE}\``, 'the refusal'), [`${RUNBOOK}: the refusal on Windows quoted 0 times, not in troubleshooting`])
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
  const section = sectionOf(runbook, /^## \d+\. Taking it down$/)
  if (section === null) return ['no section Taking it down']
  for (const p of [places.cache, places.data, places.configDir, places.copy, places.mark, places.setupCopy]) if (!section.includes(`\`${p}\``)) out.push(`${p} not named`)
  const mark = section.split(/(?<=\.)\s/).find(s => s.includes(places.mark)) ?? ''
  if (mark && !/\bif there\b/.test(mark)) out.push(`${places.mark} named without "if there"`)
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
  assert.deepEqual(plant('natively the cache, `~/.cache/skyggn/grafana` (about 3 GB), by hand; under', 'under'), ['~/.cache/skyggn/grafana not named'])
  assert.deepEqual(plant(' Then `node scripts/grafana.mjs reset --yes` deletes what `start` wrote into the data folder.', ''), ['no reset --yes after down -v'])
  assert.deepEqual(plant(', and its mark, `settings.json.made-by-skyggn-grafana`, if there', ''), ['settings.json.made-by-skyggn-grafana not named'])
  assert.deepEqual(plant('`settings.json.made-by-skyggn-grafana`, if there', '`settings.json.made-by-skyggn-grafana`'), ['settings.json.made-by-skyggn-grafana named without "if there"'])
  assert.deepEqual(plant(' Setup\'s copy, `settings.json.before-skyggn-setup`, goes too, if there.', ''), ['settings.json.before-skyggn-setup not named'])
  assert.deepEqual(plant(' -f grafana/docker-compose.alloy.yml down -v', ' down -v'), ['down -v without grafana/docker-compose.alloy.yml'])
  assert.deepEqual(plant('6. **Delete the stack\'s choices and the token:** `~/.config/skyggn/`, by hand.', '6. **Delete the token:** `token --remove`.'), ['~/.config/skyggn/ not named'])
  // the places follow the command: another copy's name is looked for
  assert.deepEqual(takeDownWrong(runbook, { ...places, copy: 'settings.json.kept-by-skyggn' }), ['settings.json.kept-by-skyggn not named'])
  assert.throws(() => placesOf(read('scripts/grafana.mjs').replace('const copyOf = file =>', 'const copyOf = (file) =>')), /not read/)
  // valid: the steps worded another way
  assert.deepEqual(plant('deletes what `start` wrote into the data folder', 'deletes the rest'), [])
})

// --- doctor's lines ---

// The words of each value of a doctor line that is to fix, as the runbook's table quotes them in code:
// one list for each value FIXES names. `<k>` stands for a count the line prints.
const REFUSED = 'cloud learn and cloud files refuse while'
const FIX_WORDS = {
  node: { old: [`run on ${NODE_NEEDS}`] },
  system: { 'windows-side': ['this folder is on the Windows side'] },
  native: { notar: ['no tar on the PATH'] },
  docker: { both: ['start --native or start --docker says which to start'], absent: ['no docker command'], stopped: ['is not running', 'is a link to a path that is not there'], nocompose: ['docker compose does not answer'], refused: ['refuses this shell'], nodaemon: ['its daemon does not answer'] },
  claude: { 'none-wsl': ['none in the Linux side'], none: ['install Claude Code'] },
  mod: { absent: ['does not name this folder', 'is not there'], other: ['one copy at a time'], unreadable: ['fix it, then run this again'], configdir: ['CLAUDE_CONFIG_DIR is set'] },
  options: { wrong: ['Claude Code will not load skyggn with it', 'not a number', 'not a string', 'not one of'] },
  stack: { partial: ['<k> of 5 up'], slow: ['status gave no answer in'], failed: ['status failed'] },
  export: { managed: ['Claude Code\'s managed settings win over yours'] },
  remote: { refused: ['records dropped'], silent: ['alloy does not answer on 127.0.0.1'], idle: ['has no forwarding running'] },
  'token file': { refused: ['no token file at', 'is not a plain file', 'is not yours', 'can be read by others', 'can be changed by others', 'can be read and changed by others', 'can be run by others', 'is empty', 'cannot be read by you'] },
  'gcx config': { telemetry: ['telemetry on', 'GCX_CONFIG is set'], mode: ['chmod 600'], local: ['overrides the user file at a push'] },
  'gcx env': { config: [REFUSED], context: [REFUSED], server: [REFUSED, 'refuses your context\'s token'], token: [REFUSED], override: [REFUSED] },
  cloud: { mode: ['can be read by others', 'can be changed by others', 'can be read and changed by others', 'can be run by others'] },
}
// The lines doctor's lib builds from values, each built here with made-up ones: words quoted from
// them are doctor's own, as are the words of its source and the lib's.
const builtLines = () => [
  nodeLine('0.0.0'), bothLine('<data>', '<project>'), managedLine('<file>', ['OTEL_A', 'OTEL_B']), managedOffLine('<file>'), configDirRefusal({ CLAUDE_CONFIG_DIR: '/x' }),
  ...['linux', 'darwin'].flatMap(platform => [true, false].map(wsl => claudeAbsent({ platform, wsl, desktop: false }).text)),
].join('\n')
// Each word of `words` that is in none of `sources` (a count left out): `label: word`.
const wordsNotDoctors = (words, sources) => Object.entries(words).flatMap(([label, kinds]) => Object.values(kinds).flat().filter(w => !w.includes('<') && !sources.includes(w)).map(w => `${label}: ${w}`))
// The table of doctor's lines in the runbook's troubleshooting: a row for each of `lines`, in their
// order, and no other; its last cell starts `never` exactly where `fixes` names no value of the line,
// and else names in code the words of each value that is to fix.
function doctorTableWrong(runbook, lines = LINES, fixes = FIXES, words = FIX_WORDS) {
  const out = []
  const section = sectionOf(runbook, /^## \d+\. Troubleshooting$/)
  if (section === null) return ['no section Troubleshooting']
  const rows = section.split('\n').filter(l => /^\|\s*`/.test(l))
  const seen = []
  for (const row of rows) {
    const cells = row.split('|').slice(1, -1).map(c => c.trim())
    const label = cells[0].match(/^`([^`]+)`$/)?.[1]
    if (cells.length !== 4 || !label) { out.push(`a row that is not a line of four cells: ${row.slice(0, 60)}`); continue }
    if (seen.includes(label)) out.push(`two rows for ${label}`)
    seen.push(label)
    if (!lines.includes(label)) { out.push(`a row for ${label}, which doctor does not print`); continue }
    const fix = cells[3]
    const kinds = fixes[label] ?? []
    const never = /^never\b/.test(fix)
    if (never && kinds.length) out.push(`${label}: never, and ${kinds.join(', ')} is to fix`)
    if (!never && !kinds.length) out.push(`${label}: to fix in its cell, and doctor never makes it so`)
    const spans = [...fix.matchAll(/`([^`]+)`/g)].map(m => m[1])
    for (const kind of kinds) {
      if (!words[label]?.[kind]) { out.push(`${label}: no words here for ${kind}`); continue }
      for (const w of words[label][kind]) if (!spans.includes(w)) out.push(`${label}: its cell does not name \`${w}\``)
    }
    for (const kind of Object.keys(words[label] ?? {})) if (!kinds.includes(kind)) out.push(`${label}: words for ${kind}, which is not to fix`)
  }
  for (const l of lines) if (!seen.includes(l)) out.push(`no row for ${l}`)
  if (!out.length && seen.join() !== lines.join()) out.push(`the rows are not in doctor's order: ${seen.join(', ')}`)
  return out
}

test('the runbook\'s table of doctor\'s lines has a row for each line in its order, and its fix cell names each value that is to fix', () => {
  const runbook = read(RUNBOOK)
  assert.equal(LINES.length, 17)
  assert.deepEqual(doctorTableWrong(runbook), [])
  // the words quoted are doctor's own: each is in its source or the lib's (an escaped quote read as
  // the quote), or in a line the lib builds
  const own = rel => read(rel).replaceAll('\\\'', '\'')
  const sources = [own('scripts/lib/doctor.mjs'), own('scripts/lib/grafana.mjs'), builtLines()].join('\n')
  assert.deepEqual(wordsNotDoctors(FIX_WORDS, sources), [])
  assert.ok(builtLines().includes(`run on Node ${NODE_LEAST} or later`) && !read('scripts/lib/grafana.mjs').includes(`run on Node ${NODE_LEAST} or later`))
  // planted: words doctor does not print, in its source, in a built line, a count's words kept out
  assert.deepEqual(wordsNotDoctors({ node: { old: ['run on Node 21 or later'] }, docker: { both: ['start --native or --docker'] } }, sources), ['node: run on Node 21 or later', 'docker: start --native or --docker'])
  assert.deepEqual(wordsNotDoctors(FIX_WORDS, [own('scripts/lib/doctor.mjs'), own('scripts/lib/grafana.mjs')].join('\n')), [`node: run on ${NODE_NEEDS}`])
  assert.deepEqual(wordsNotDoctors({ 'gcx env': { server: ['refuses your context\'s token'] } }, [read('scripts/lib/doctor.mjs')].join('\n')), ['gcx env: refuses your context\'s token'])
  assert.deepEqual(wordsNotDoctors({ stack: { partial: ['<k> of 9 up'] } }, sources), [])
  const plant = (from, to) => doctorTableWrong(swap(runbook, from, to))
  const rowOf = label => runbook.split('\n').find(l => l.startsWith(`| \`${label}\` |`))
  // planted: a row dropped, a row added, a row with its label not in code, two rows swapped
  assert.deepEqual(plant(`${rowOf('bin')}\n`, ''), ['no row for bin'])
  assert.deepEqual(plant(`${rowOf('bin')}\n`, `${rowOf('bin')}\n| \`gpu\` | the card | nothing | never. |\n`), ['a row for gpu, which doctor does not print'])
  assert.deepEqual(plant('| `bin` |', '| bin |'), ['no row for bin'])
  assert.deepEqual(plant(`${rowOf('gcx')}\n${rowOf('gcx config')}`, `${rowOf('gcx config')}\n${rowOf('gcx')}`), [`the rows are not in doctor's order: ${[...LINES.slice(0, 13), 'gcx config', 'gcx', ...LINES.slice(15)].join(', ')}`])
  // planted: a fix mark moved from one row to another, a fix said where doctor makes none, a value's words left out
  const records = rowOf('records')
  const gcxEnv = rowOf('gcx env')
  const moved = swap(swap(runbook, records, records.replace('| never. |', `| \`${REFUSED}\`, with gcx on the PATH. |`)), gcxEnv, gcxEnv.replace(/\| [^|]*\|$/, '| never. |'))
  const unnamed = FIXES['gcx env'].flatMap(k => FIX_WORDS['gcx env'][k]).map(w => `gcx env: its cell does not name \`${w}\``)
  assert.deepEqual(doctorTableWrong(moved), ['records: to fix in its cell, and doctor never makes it so', `gcx env: never, and ${FIXES['gcx env'].join(', ')} is to fix`, ...unnamed])
  assert.ok(unnamed.length === 6 && unnamed.includes('gcx env: its cell does not name `refuses your context\'s token`'))
  // planted: the managed settings' words, and the docker line's both, left out of their cells
  assert.deepEqual(plant('`Claude Code\'s managed settings win over yours`, as', 'Claude Code\'s managed settings win over yours, as'), ['export: its cell does not name `Claude Code\'s managed settings win over yours`'])
  assert.deepEqual(plant('`start --native or start --docker says which to start`: the stack', 'the stack'), ['docker: its cell does not name `start --native or start --docker says which to start`'])
  assert.deepEqual(plant('| never. It says which folder', '| when it runs another copy. It says which folder'), ['bin: to fix in its cell, and doctor never makes it so'])
  assert.deepEqual(plant(', `refuses this shell` (log in again', ' (log in again'), ['docker: its cell does not name `refuses this shell`'])
  // planted: a value made to fix in doctor, a value no longer to fix, with the table as it is
  assert.deepEqual(doctorTableWrong(runbook, LINES, { ...FIXES, bin: ['copy'] }), ['bin: never, and copy is to fix', 'bin: no words here for copy'])
  assert.deepEqual(doctorTableWrong(runbook, LINES, { ...FIXES, cloud: [] }), ['cloud: to fix in its cell, and doctor never makes it so', 'cloud: words for mode, which is not to fix'])
  assert.deepEqual(doctorTableWrong(runbook, [...LINES, 'gpu']), ['no row for gpu'])
  // planted: the words of what others can do to a file, each left out of its cell
  assert.deepEqual(plant('`is not yours`, `can be read by others`, `can be changed by others`,', '`is not yours`, `can be read by others`,'), ['token file: its cell does not name `can be changed by others`'])
  assert.deepEqual(plant(' or `can be run by others`, each it finds', ', each it finds'), ['cloud: its cell does not name `can be run by others`'])
  // valid: a fix cell worded otherwise around its words, a cell with more said after never
  assert.deepEqual(plant('`can be read by others`, `can be changed by others`, `can be read and changed by others` or `can be run by others`, each it finds with how many files: a target file another user can read, change or run; `chmod 600` them.', 'a target file that `can be read by others`, `can be changed by others`, `can be read and changed by others` or `can be run by others`, which `chmod 600` puts right.'), [])
  assert.deepEqual(plant('| never. It says which folder', '| never: it says which folder'), [])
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
  assert.ok(docs[RUNBOOK].includes('downloads about 768 MB') && docs[RUNBOOK].includes('about 3.0 GB on disk') && docs[RUNBOOK].includes('about 1.0 GB more on disk') && docs[RUNBOOK].includes('about 181 MB to download'))
  assert.ok(docs['README.md'].includes('first start downloads about 768 MB, and 181 MB more with Alloy') && docs['README.md'].includes('images take about 3.0 GB on disk, and Alloy\'s about 1.0 GB more'))
  assert.ok(docs['docs/grafana.md'].includes('about 768 MB to download') && docs['docs/grafana.md'].includes('a 181 MB download') && docs['docs/grafana.md'].includes('which take about 3.0 GB on disk'))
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
  assert.deepEqual(plant(RUNBOOK, `Node ${NODE_LEAST} or later (tested with 22.23)`, 'Node 22.17 or later (tested with 22.23)'), [`${RUNBOOK}: Node 22.17: the command runs on Node 22.18 or later`])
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
  const section = sectionOf(runbook, /^## \d+\. A remote: Grafana Cloud$/) ?? ''
  const step = itemsOf(section).find(i => i.includes('send which?'))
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
  assert.ok(sectionOf(runbook, /^## \d+\. A remote: Grafana Cloud$/).includes(step7))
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
  const asking = docs['docs/agents/stack.md'].split('\n').filter(l => l.startsWith('- The three dashboards that ask stores'))
  assert.ok(asking.length === 1 && /\bimport\b/.test(asking[0]) && LABEL_WORDS.every(w => w.test(asking[0])))
  assert.deepEqual(importAsksWrong({ 'docs/agents/stack.md': asking[0] }, labelsByFile), [])
})

// --- the cloud lines the docs quote ---

// Every line of cloud learn and cloud files the docs quote is one the code prints. The quotes are
// the code spans with a space in them (and the lines of a fenced bash block) of the Cloud section of
// docs/grafana.md and of each bullet of docs/agents/stack.md that names `cloud learn` or `cloud
// files`; each is the whole of a line the code prints, or a part of one, with the placeholders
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
const NOT_PRINTED = {
  'gcx config path': 'a command the person types',
  'chmod 600': 'a command the person types',
  'gcx agent skills get setup-gcx': 'a command the person types',
  'gcx config set': 'a command the person types',
  'telemetry: disabled': "a key of gcx's config",
  'GCX_NO_UPDATE_NOTIFIER=1 gcx config check': 'a command the person types',
  'missing stacks.<context>.grafana.org-id or stacks.<context>.grafana.stack-id': "gcx's words",
  "'my stack'": 'a value, as the commands print it',
  'grafanacloud-<your stack>-prom': "a data source's name",
  'go generate ./...': 'a command the person types',
  'gcx --context=<context> …': 'a command the person types',
  'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources validate -p <the folder cloud files named>': 'a command the person types',
  'No errors found.': "gcx's words",
  '5 resources pushed, 0 errors': "gcx's words",
  '4 resources pushed, 1 errors': "gcx's words",
  'warn: 1 resource(s) failed to push': "gcx's words",
  'err="403 : "': "gcx's words",
  '-o json': "gcx's flag",
  'Please select a data source': "Grafana's words",
  "Dashboard named '…' in folder '…' has the same UID": "Grafana's words",
  'A dashboard or a folder with the same name already exists': "Grafana's words",
  'label <name>': 'a command of the stack',
  'start --label <name>': 'a command of the stack',
  'No machine figures': "a panel's words",
  'No GPU figures': "a panel's words",
  '{service_name="${__span.tags["service.name"]}"} | trace_id="${__span.traceId}"': 'a query of Grafana',
  '--keep <days>': 'a flag of the stack',
  "{text: '', value: <uid>}": 'what cloud files writes into a dashboard, not a line it prints',
}

// The string and template literals of a source, each `${...}` a VALUE (or cloudCommand and gcxLine
// written out), every template inside one taken too. Comments and regular expressions are skipped.
function codeStrings(src) {
  const found = []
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
    for (k += 1; src[k] !== q; k++) out += src[k] === '\\' ? src[++k] : src[k]
    return [out, k + 1]
  }
  const expansion = expr => {
    const cmd = expr.match(/^(?:lib\.)?cloudCommand\('(\w+)', \w+\)$/)
    if (cmd) return cloudCommand(cmd[1], ASIDE).replaceAll(ASIDE, VALUE)
    if (/^(?:lib\.)?gcxLine\(\w+, \w+\)$/.test(expr)) return gcxLine(ASIDE, ASIDE).replaceAll(ASIDE, VALUE)
    return VALUE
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
    for (k += 1; src[k] !== '`'; k++) {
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
  const cmd = codeStrings(cli.slice(from, to))
  const filled = cmd.flatMap(line => line.split(VALUE).slice(1).flatMap((_, i) => own.map(o => line.split(VALUE).map((part, k) => (k === 0 ? part : `${k === i + 1 ? o : VALUE}${part}`)).join(''))))
  return [...cmd, ...codeStrings(read('scripts/lib/grafana-cloud.mjs')), ...own, ...filled, ...refusalLines()]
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
    if (!lines.some(line => partOf(quote.replace(PLACEHOLDER, HOLE), line))) out.push(`${f}: no line of cloud learn or cloud files prints ${quote}`)
  }
  for (const quote of Object.keys(notPrinted)) if (!quotes.some(q => q.quote === quote)) out.push(`NOT_PRINTED holds ${quote}, which the texts do not quote`)
  return out
}
const cloudTexts = () => ({
  'docs/grafana.md': sectionOf(read('docs/grafana.md'), /^### The dashboards in Grafana Cloud$/),
  'docs/agents/stack.md': read('docs/agents/stack.md').split('\n').filter(l => /^- /.test(l) && /`cloud (?:learn|files)\b/.test(l)).join('\n'),
})

test('every cloud learn and cloud files line the docs quote is one the code prints, a placeholder for each value', () => {
  const texts = cloudTexts()
  const lines = cloudLines()
  assert.deepEqual(cloudQuotesWrong(texts, lines), [])
  // presence: the texts quote the lines, and the code's lines are read
  const quotes = cloudQuotes(texts).map(q => q.quote)
  for (const q of ['keep these for context <context> in <file>? [y/N]', 'no terminal to ask on: run node scripts/grafana.mjs cloud learn <context> in your own terminal; nothing written', 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources push -p ~/.cache/skyggn/push/<context> --omit-manager-fields']) assert.ok(quotes.includes(q), q)
  assert.ok(lines.includes(`keep these for context ${VALUE} in ${VALUE}? [y/N] `))
  assert.ok(lines.includes(`no terminal to ask on: run node scripts/grafana.mjs cloud learn ${VALUE} in your own terminal; nothing written`))
  const plant = (file, from, to) => cloudQuotesWrong(with1(texts, file, x => swap(x, from, to)), lines)
  // planted, each alone: the prompt with (y/N), a word of the stray line changed, a refusal's
  // reason changed, the agents' page's quote changed, a value's placeholder where the code prints words
  assert.deepEqual(plant('docs/grafana.md', 'in <file>? [y/N]`', 'in <file>? (y/N)`'), ['docs/grafana.md: no line of cloud learn or cloud files prints keep these for context <context> in <file>? (y/N)'])
  const which = x => x.replace(/ prints .*$/s, ' prints')
  assert.deepEqual(plant('docs/grafana.md', 'pushes the whole folder: remove it, then run', 'pushes the whole folder: delete it, then run').map(which), ['docs/grafana.md: no line of cloud learn or cloud files prints'])
  assert.deepEqual(plant('docs/grafana.md', 'both read the same context; nothing written`', 'both read one context; nothing written`').map(which), ['docs/grafana.md: no line of cloud learn or cloud files prints'])
  assert.deepEqual(plant('docs/agents/stack.md', '(it has <n> s to answer)', '(it has <n> seconds to answer)').map(which), ['docs/agents/stack.md: no line of cloud learn or cloud files prints'])
  assert.deepEqual(plant('docs/grafana.md', '`the only one`', '`the only <name>`'), ['docs/grafana.md: no line of cloud learn or cloud files prints the only <name>'])
  assert.deepEqual(plant('docs/grafana.md', '`Enter takes 1`', '`Enter takes 1` (`done, nothing else to do`)'), ['docs/grafana.md: no line of cloud learn or cloud files prints done, nothing else to do'])
  // valid: a placeholder for a value, a value for a placeholder, a part of a line
  assert.deepEqual(plant('docs/grafana.md', '(it has 60 s to answer)', '(it has <n> s to answer)'), [])
  assert.deepEqual(plant('docs/agents/stack.md', '(it has <n> s to answer)', '(it has 60 s to answer)'), [])
  assert.deepEqual(plant('docs/grafana.md', '`remove them`', '`remove them, then run node scripts/grafana.mjs cloud files <context> again`'), [])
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
  ]) assert.deepEqual(refusal(line), [`docs/grafana.md: no line of cloud learn or cloud files prints ${line}`], line)
  // planted: a NOT_PRINTED entry the texts do not quote
  assert.deepEqual(cloudQuotesWrong(texts, lines, { ...NOT_PRINTED, 'gcx says hello': 'gcx\'s words' }), ['NOT_PRINTED holds gcx says hello, which the texts do not quote'])
  // the reader: a template's value, a quoted string, a regular expression holding a quote skipped
  assert.deepEqual(codeStrings("const a = /'/g; f(`x ${y ? 'z' : `w ${v}`} u`) // `c`\n"), ['z', `w ${VALUE}`, `x ${VALUE} u`])
  assert.ok(partOf(`a ${HOLE} b`, `a ${VALUE} b`) && partOf("a 'my stack' b", `a ${VALUE} b`) && !partOf('a two words b', `a ${VALUE} b`) && !partOf(HOLE, `${VALUE} x`))
})

// The variables cloud learn and cloud files refuse, as the docs name them: the Cloud section of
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

test('the docs name each variable cloud learn and cloud files refuse, gcx\'s runtime overrides and GCX_CONFIG and GCX_CONTEXT', () => {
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
const MADE_UP = ['internal/dashboards/tools.go', 'tools.json', 'skyggn-tools', '.ci/go.log']
const BARE_IN = ['', 'internal/dashboards', 'internal/queries', 'cmd/skyggn-dashboards', 'grafana/dashboards', 'grafana/folders', 'scripts', 'scripts/lib', 'scripts/specs']
// the words of a message the runbook quotes that read as a constant, and the variables of the environment
const NOT_CONSTANTS = ['SHOULD', 'HAPPEN']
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
  for (const name of ['internal/dashboards/layout.go', 'files_test.go', 'grafana-dashboards', 'what-leaves', 'PANEL_NEEDS', 'PICKER_KEYS', 'NUMBERS', 'SKYGGN_WANT_GO=1', 'cloud files', 'node scripts/grafana.mjs usage', 'node scripts/go-check.mjs']) assert.ok(text.includes(`\`${name}\``), name)
  assert.ok(text.includes('`PICKER_KEYS` in `scripts/lib/what-leaves.mjs`') && text.includes('`FROM_DASHBOARD`, `scripts/lib/grafana-usage.mjs`'))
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

// --- what the pages say they rest on ---

// The page on development names the license's spec where the specs are listed, and every spec it names is there; the
// stack's page says whose memory the machine's figures are on macOS, from Docker's docs.
function restsWrong(docs, exists = f => existsSync(join(ROOT, f))) {
  const out = []
  const dev = docs['docs/development.md']
  for (const spec of ['scripts/specs/license.spec.mjs']) if (!(sectionOf(dev, /^## Testing$/) ?? '').includes(`\`${spec}\``)) out.push(`docs/development.md: Testing does not name ${spec}`)
  for (const m of dev.matchAll(/`(scripts\/specs\/[\w.-]+\.spec\.mjs)`/g)) if (!exists(m[1])) out.push(`docs/development.md: ${m[1]} is not there`)
  const figures = sectionOf(docs['docs/grafana.md'], /^### The machine's own figures$/) ?? ''
  if (!figures.includes("on macOS, where the stack runs under Docker, the figures of Docker Desktop's Linux virtual machine, by Docker's docs: not run there")) out.push("docs/grafana.md: The machine's own figures does not say whose they are on macOS")
  return out
}

test('the page on development names the license spec, every spec it names is there, and the machine\'s figures on macOS are said', () => {
  const docs = userDocs()
  assert.deepEqual(restsWrong(docs), [])
  const plant = (file, from, to) => restsWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: a spec unnamed, a spec misnamed, the macOS clause gone
  assert.deepEqual(plant('docs/development.md', '`scripts/specs/license.spec.mjs` holds', '`scripts/specs/licenses.spec.mjs` holds'), ['docs/development.md: Testing does not name scripts/specs/license.spec.mjs', 'docs/development.md: scripts/specs/licenses.spec.mjs is not there'])
  assert.deepEqual(plant('docs/grafana.md', "; on macOS, where the stack runs under Docker, the figures of Docker Desktop's Linux virtual machine, by Docker's docs: not run there", ''), ["docs/grafana.md: The machine's own figures does not say whose they are on macOS"])
  // valid: another spec named beside them
  assert.deepEqual(plant('docs/development.md', '`scripts/specs/license.spec.mjs` holds', '`scripts/specs/docs.spec.mjs` and `scripts/specs/license.spec.mjs` hold'), [])
})

// --- beside Grafana's own Claude Code tools ---

// Imported here, beside the one check that reads it.
import { exportKeys } from '../lib/grafana.mjs'

const BESIDE = /^### Beside Grafana's own Claude Code tools$/
// Words that would sell rather than say.
const PITCH = /\b(better|best|easier|easiest|simpler|faster|unlike|superior|instead of Grafana|recommended?)\b/i

// The note in docs/grafana.md: both of Grafana's tools named; the one address Claude Code's export goes
// to, by the endpoint key `on` writes; a copy forwarded with `start --to`, linked to its section; a
// managed key winning over what `on` writes, which on, start and doctor say in a line naming the file
// and the key; and no word that sells.
// The managed keys Claude Code's monitoring page gives a removal for, as the note and the runbook name them.
const REMOVING = "`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_PROTOCOL` or credential key (`OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_CLIENT_KEY`, `OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`, or one signal's own)"
function besideWrong(docs, managed = managedLine) {
  const note = sectionOf(docs['docs/grafana.md'], BESIDE)
  if (note === null) return ["docs/grafana.md: no section Beside Grafana's own Claude Code tools"]
  const flat = note.replace(/\s+/g, ' ')
  const out = []
  for (const tool of ["**Grafana Cloud's Claude Code integration**", '**agento11y**']) if (!flat.includes(tool)) out.push(`the note does not name ${tool}`)
  const endpoint = 'OTEL_EXPORTER_OTLP_ENDPOINT'
  if (!exportKeys(4318).some(k => k.path.join('.') === `env.${endpoint}`)) out.push(`on does not write ${endpoint}`)
  if (!flat.includes(`Claude Code's export goes to the one address its \`${endpoint}\` names`)) out.push('the note does not say the export goes to one address')
  if (!flat.includes('`start --to` ([Forwarding to a remote](#forwarding-to-a-remote))')) out.push('the note does not point to start --to')
  if (!flat.includes("A key in Claude Code's managed settings wins over what `on` writes")) out.push('the note does not say a managed key wins')
  if (!flat.includes('naming the managed settings file and each `OTEL_` key it sets, and so does `node scripts/grafana.mjs doctor`')) out.push('the note does not say on, start and doctor name the managed key')
  const line = managed('/etc/claude-code/managed-settings.json', [endpoint])
  if (!line.includes('/etc/claude-code/managed-settings.json') || !line.includes(endpoint)) out.push('the managed line does not name the file and the key')
  // what a managed key removes, in the managed line's own words, and no wider: for the keys Claude
  // Code's monitoring page gives a removal for, so the line of an exporter selector, a signal's own
  // endpoint or the temporality preference says none, and the note and the runbook's export row
  // name those keys, each the keys the line says it of
  const removes = line.match(/removes the developer-set keys that conflict with it, by Claude Code's rules/)?.[0]
  if (!removes) out.push('the managed line does not say what a managed key removes')
  else if (!flat.includes(removes)) out.push('the note does not say what a managed key removes in the managed line\'s words')
  if (/\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', ['OTEL_LOGS_EXPORTER']))) out.push('the managed line says a selector removes keys')
  const said = keys => keys.every(k => /\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', [k])))
  const unsaid = keys => keys.every(k => !/\bremoves\b/.test(managed('/etc/claude-code/managed-settings.json', [k])))
  if (removes && (!said([...REMOVING.matchAll(/`(\w+)`/g)].map(m => m[1])) || !said(['OTEL_EXPORTER_OTLP_LOGS_HEADERS', 'OTEL_EXPORTER_OTLP_METRICS_CLIENT_KEY', 'OTEL_EXPORTER_OTLP_TRACES_CLIENT_CERTIFICATE'])
    || !unsaid(['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT', 'OTEL_EXPORTER_OTLP_LOGS_PROTOCOL']))) out.push('the managed line says the removal of other keys than the docs name')
  if (removes && !flat.includes(`for a managed ${REMOVING}, Claude Code ${removes}`)) out.push('the note does not bound what a managed key removes to the keys the page names')
  const runbook = (docs[RUNBOOK] ?? '').replace(/\s+/g, ' ')
  if (removes && !runbook.includes(`for an ${REMOVING}, Claude Code ${removes}`)) out.push('the runbook does not bound what a managed key removes to the keys the page names')
  // the integration's headers key, which on neither writes nor removes, taken out before on --force
  if (exportKeys(4318).some(k => /HEADERS/.test(k.path.join('.')))) out.push('on writes a headers key')
  if (!flat.includes('which `on` neither writes nor removes: take it out of the settings before `on --force`') || !flat.includes("`start --to` sends the copy with skyggn's own token file")) out.push("the note does not say to take the integration's headers key out before on --force")
  // agento11y's local mode as its own page words it: no Grafana Cloud credentials, no claim about the network
  if (!flat.includes('in its local mode (**Local only**), keeps them on the machine in its local app, which needs no Grafana Cloud credentials')) out.push("the note does not say agento11y's local mode as its page does")
  if (/network access/i.test(flat)) out.push('the note says what agento11y needs of the network')
  const pitch = flat.match(PITCH)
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
  assert.deepEqual(plant("A key in Claude Code's managed settings wins over what `on` writes", 'A managed key matters'), ['the note does not say a managed key wins'])
  assert.deepEqual(plant(', and so does `node scripts/grafana.mjs doctor`', ''), ['the note does not say on, start and doctor name the managed key'])
  assert.deepEqual(plant('four dashboards in a Grafana Cloud stack', 'four dashboards, better ones, in a Grafana Cloud stack'), ['the note sells: better'])
  assert.deepEqual(besideWrong(docs, file => `${file} sets a key`), ['the managed line does not name the file and the key', 'the managed line does not say what a managed key removes'])
  // planted: the removal said of a selector, the runbook's bound gone; valid: the runbook's row wrapped
  assert.deepEqual(besideWrong(docs, (file, keys) => `${file} sets ${keys}: so Claude Code's own export takes this, and removes the developer-set keys that conflict with it, by Claude Code's rules`), ['the managed line says a selector removes keys', 'the managed line says the removal of other keys than the docs name'])
  const runbookPlant = (from, to) => besideWrong(with1(docs, RUNBOOK, t => swap(t, from, to)))
  const bound = ['the runbook does not bound what a managed key removes to the keys the page names']
  assert.deepEqual(runbookPlant(`and, for an ${REMOVING}, Claude Code removes`, 'and Claude Code removes'), bound)
  assert.deepEqual(runbookPlant(`and, for an ${REMOVING}, Claude Code removes`, 'and, for an `OTEL_EXPORTER_OTLP_*` key, Claude Code removes'), bound)
  assert.deepEqual(runbookPlant("`OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`, or one signal's own), Claude Code removes", '`OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`, or one signal\'s own, or the temporality preference), Claude Code removes'), bound)
  assert.deepEqual(runbookPlant(`and, for an ${REMOVING}, Claude Code removes`, `and, for an ${REMOVING.replace(', `OTEL_EXPORTER_OTLP_CLIENT_KEY`, ', ',\n`OTEL_EXPORTER_OTLP_CLIENT_KEY`, ')}, Claude Code removes`), [])
  // planted: the note's bound widened to every OTEL_EXPORTER_OTLP_ key, a key the page gives no removal for named;
  // the managed line saying the removal of the temporality preference, or of a signal's own endpoint
  assert.deepEqual(plant(`for a managed ${REMOVING}, Claude`, 'for a managed `OTEL_EXPORTER_OTLP_*` key Claude'), ['the note does not bound what a managed key removes to the keys the page names'])
  assert.deepEqual(plant('`OTEL_EXPORTER_OTLP_PROTOCOL` or credential key', '`OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` or credential key'), ['the note does not bound what a managed key removes to the keys the page names'])
  for (const key of ['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT']) {
    assert.deepEqual(besideWrong(docs, (file, keys) => managedLine(file, keys[0] === key ? ['OTEL_EXPORTER_OTLP_ENDPOINT'] : keys).replace('OTEL_EXPORTER_OTLP_ENDPOINT', keys.join())), ['the managed line says the removal of other keys than the docs name'], key)
  }
  assert.deepEqual(besideWrong(docs, (file, keys) => managedLine(file, keys[0] === 'OTEL_EXPORTER_OTLP_LOGS_HEADERS' ? ['OTEL_LOGS_EXPORTER'] : keys)), ['the managed line says the removal of other keys than the docs name'])
  // planted: the wider claim of what a managed key removes, the headers key unsaid, agento11y said wider than its page
  assert.deepEqual(plant("Claude Code removes the developer-set keys that conflict with it, by Claude Code's rules", 'Claude Code removes the ones set elsewhere'), ["the note does not say what a managed key removes in the managed line's words", 'the note does not bound what a managed key removes to the keys the page names'])
  assert.deepEqual(plant('which `on` neither writes nor removes: take it out of the settings before `on --force`, or', 'which `on` leaves; so'), ["the note does not say to take the integration's headers key out before on --force"])
  assert.deepEqual(plant('which needs no Grafana Cloud credentials', 'which needs no account or network access'), ["the note does not say agento11y's local mode as its page does", 'the note says what agento11y needs of the network'])
  // valid: the note's lines wrapped elsewhere
  assert.deepEqual(plant("Claude Code's export goes to the one address", "Claude Code's export goes\nto the one address"), [])
})

// The runbook's step for the dashboards in Grafana Cloud gives both ways: pushed with gcx (cloud learn, then
// cloud files, which prints the gcx line) and imported by hand, each linked to its section of docs/grafana.md.
function pushStepWrong(docs) {
  const section = sectionOf(docs[RUNBOOK], /^## \d+\. A remote: Grafana Cloud$/) ?? ''
  const step = section.split('\n').find(l => /^7\. Put the \w+ dashboards into your Grafana Cloud stack/.test(l))
  if (!step) return ['the runbook has no step 7 for the dashboards in Grafana Cloud']
  const want = [
    '](grafana.md#the-dashboards-in-grafana-cloud)', '`node scripts/grafana.mjs cloud learn <context>`', '`node scripts/grafana.mjs cloud files <context>`',
    'prints the gcx line that pushes them', '](grafana.md#pushed-with-gcx)', "Grafana's **Import** page", '](grafana.md#imported-by-hand)',
  ]
  const out = want.filter(w => !step.includes(w)).map(w => `step 7 does not give ${w}`)
  const headings = docs['docs/grafana.md'].split('\n').filter(l => /^#+ /.test(l)).map(l => l.replace(/^#+ /, ''))
  for (const h of ['The dashboards in Grafana Cloud', 'Pushed with gcx', 'Imported by hand']) if (!headings.includes(h)) out.push(`docs/grafana.md has no section ${h}`)
  return out
}

test('the runbook\'s step for the dashboards in Grafana Cloud gives the gcx push and the import, each linked', () => {
  const docs = userDocs()
  assert.deepEqual(pushStepWrong(docs), [])
  const plant = (file, from, to) => pushStepWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: the push's link misspelled, cloud learn gone, the import's page unnamed, a section renamed
  assert.deepEqual(plant(RUNBOOK, '](grafana.md#pushed-with-gcx)', '](grafana.md#push-with-gcx)'), ['step 7 does not give ](grafana.md#pushed-with-gcx)'])
  assert.deepEqual(plant(RUNBOOK, '`node scripts/grafana.mjs cloud learn <context>` keeps', 'gcx keeps'), ['step 7 does not give `node scripts/grafana.mjs cloud learn <context>`'])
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
const TOLD = /\bTried:|\b(?:was|were) (?:run|tried|seen|used|taken)\b|\bthe run\b|\bWhat was run\b/
function recipesWrong(docs) {
  const text = docs['docs/dashboards.md']
  const out = text.split('\n').flatMap((l, i) => (TOLD.test(l) ? [`docs/dashboards.md:${i + 1}: ${l.match(TOLD)[0]}`] : []))
  if (!text.includes('The checks do not run this recipe: it needs the network.')) out.push('docs/dashboards.md does not say the checks do not run the recipe that needs the network')
  return out
}

test('docs/dashboards.md gives each recipe as an example, never as a run told after, and says which recipe the checks do not run', () => {
  const docs = userDocs()
  assert.deepEqual(recipesWrong(docs), [])
  const plant = (from, to) => recipesWrong(with1(docs, 'docs/dashboards.md', t => swap(t, from, to)))
  const at = docs['docs/dashboards.md'].split('\n').findIndex(l => l.startsWith('The checks do not run this recipe')) + 1
  // planted: the download line as a run, a recipe told as tried
  assert.deepEqual(plant('The checks do not run this recipe: it needs the network.', 'This recipe was run with the network.'),
    [`docs/dashboards.md:${at}: was run`, 'docs/dashboards.md does not say the checks do not run the recipe that needs the network'])
  assert.deepEqual(plant('The checks do not run this recipe: it needs the network.', 'The checks do not run this recipe: it needs the network. Tried: it worked.'), [`docs/dashboards.md:${at}: Tried:`])
  // valid: a run of a command named as what a person does
  assert.deepEqual(plant('The checks do not run this recipe: it needs the network.', 'The checks do not run this recipe: it needs the network. Run it on a machine with the network.'), [])
})

// --- what has run, and what others' pages say, in bounded words ---

// Every Markdown file that ships: a person's docs, CLAUDE.md and the agents' pages.
const allDocs = () => ({ ...userDocs(), 'CLAUDE.md': read('CLAUDE.md'), ...Object.fromEntries(readdirSync(join(ROOT, 'docs/agents')).filter(f => f.endsWith('.md')).map(f => [`docs/agents/${f}`, read(`docs/agents/${f}`)])) })
// What the managed line says a managed key removes, in its own words: the runbook's export row says the same.
const REMOVES = managedLine('<file>', ['OTEL_EXPORTER_OTLP_ENDPOINT']).match(/removes the developer-set keys that conflict with it, by Claude Code's rules/)?.[0] ?? 'the managed line says nothing of what it removes'
// What /skyggn-grafana says for an otlpEndpoint a reader and a URL parser read apart, and, while it sends, its grafanaUrl
// line for one that is empty, one of that form and any other that does not count: the mod's own words.
const SAYS_SENT = { ok: true, at: 1 }
const APART_SAID = grafanaSays({ endpoint: '', given: 'apart', reports: false, grafana: '', sent: SAYS_SENT, sessionId: '' })
// The first line /skyggn-grafana says once the address answered with a redirect.
const REDIRECT_SAID = grafanaSays({ endpoint: 'https://otel.example.com', reports: false, grafana: '', sent: SAYS_SENT, sessionId: '', redirected: true }).split('\n')[0]
const grafanaLine = grafanaGiven => grafanaSays({ endpoint: 'https://otel.example.com', reports: false, grafana: '', grafanaGiven, sent: SAYS_SENT, sessionId: '' }).split('\n').pop()
// The sentences each held to its bounded words, the file that says them (lines joined, so a wrap does not matter):
// where it has run, what a check rests on, and what Claude Code's pages say of its managed settings.
const SAYS = [
  { file: 'docs/grafana.md', says: 'What the terminal holds is read for a moment (200 ms) after the Enter and dropped; a line that comes later goes to the shell.', why: 'the token: a line that comes later is not refused' },
  { file: 'docs/agents/collector.md', says: "so a line pasted with it in that time never reaches the shell (`more` refuses it), and a line that comes later is the shell's", why: 'the token: what the moment after Enter covers' },
  { file: 'docs/grafana.md', says: 'It all runs in a terminal on Ubuntu, and on Windows in the Linux side', why: 'the gcx way: not run on macOS' },
  { file: 'docs/grafana.md', says: "- **The gcx way on macOS** (`cloud learn`, `cloud files` and doctor's gcx lines) has not been run: whether gcx asks the keychain there, and shows a prompt, is not known.", why: 'the gcx way on macOS, in Known limits' },
  { file: 'docs/guide.md', says: '- **`/skyggn-grafana`** has run in the tests alone, not in a real session or in the Desktop app', why: "the command's reply: seen in the tests alone" },
  { file: RUNBOOK, says: "and the link to this session's dashboard, as the tests show it ([Known limits](guide.md#known-limits))", why: "the command's reply in the runbook: as the tests show it" },
  { file: 'docs/grafana.md', says: 'though no remote has been watched holding it over a day', why: 'the counter grid: no remote watched over a day' },
  { file: 'docs/what-leaves.md', says: 'though no remote has been watched holding it over a day', why: 'the counter grid: no remote watched over a day' },
  { file: 'docs/grafana.md', says: "Where the integration's setup put it in the shell profile instead, as an `export` line, take that line out too, for the same reason, and start Claude Code from a new terminal, as a shell already open still holds the key.", why: "the integration's headers key in the shell profile" },
  { file: 'docs/grafana.md', says: 'Its guards, turned on by `AGENTO11Y_GUARDS_ENABLED=true`, check a tool call before it runs', why: "agento11y's guards, as its README turns them on" },
  { file: 'README.md', says: "never the identity keys Claude Code sends (within [the stack's Known limits](docs/grafana.md#known-limits))", why: 'identity: the keys the door reads, within its limits' },
  { file: 'docs/grafana.md', says: "wherever such a key sits among the attributes of a resource, a scope, a point, a log record, a span or a span's event (not a key inside a value that is itself a list of keys)", why: 'identity: where the door reads a key' },
  { file: 'docs/grafana.md', says: 'The identity keys the collector holds back ([Who you are stays out](#who-you-are-stays-out), within its [Known limits](#known-limits)) never go', why: 'identity: what never goes, within its limits' },
  { file: 'docs/development.md', says: 'no other license named but where its allow list says why', why: "the license spec's allow list" },
  { file: 'docs/grafana.md', says: "one made-up session through each gave the same in all three stores and in the dashboards' queries that were compared", why: 'the two collectors: what that run compared' },
  { file: 'CLAUDE.md', says: "each but the newer SDK's worked through an example change", why: "the dashboards' recipes: worked through, not run" },
  { file: RUNBOOK, says: 'What has run: Ubuntu in the Linux side of Windows, as above; nothing has run on Ubuntu on its own machine.', why: 'where it has run: Ubuntu in the Linux side of Windows' },
  { file: 'docs/development.md', says: 'tested with 1.26.10 on Ubuntu in the Linux side of Windows', why: 'where it has run: Ubuntu in the Linux side of Windows' },
  { file: 'docs/development.md', says: 'The stack has run on Ubuntu alone, in the Linux side of Windows', why: 'where it has run: Ubuntu in the Linux side of Windows' },
  { file: 'docs/development.md', says: 'with the DejaVu fonts of one Ubuntu release, in the Linux side of Windows', why: 'where it has run: Ubuntu in the Linux side of Windows' },
  { file: 'docs/grafana.md', says: 'That check has run on Ubuntu in the Linux side of Windows, and has not been run on macOS.', why: 'where it has run: Ubuntu in the Linux side of Windows' },
  { file: 'docs/grafana.md', says: '- **Where it has run:** natively and under Docker Desktop, on Ubuntu in the Linux side of Windows alone: not on macOS, not on an ARM machine.', why: "where the stack has run, in its Known limits: Ubuntu in the Linux side of Windows" },
  { file: 'docs/development.md', says: '`scripts/ci.sh`, the specs and the Go have run on Ubuntu alone, in the Linux side of Windows: not on macOS, and not on Windows itself.', why: 'where the dev checks have run: Ubuntu in the Linux side of Windows' },
  { file: RUNBOOK, says: REMOVES, why: "what a managed key removes, in the managed line's words" },
  { file: RUNBOOK, says: "a file there whose text is not a JSON object is named: by Claude Code's managed settings page, Claude Code refuses to start while it is there, and an empty one counts as `{}`", why: 'a managed file that is not a JSON object, and an empty one' },
  { file: RUNBOOK, says: 'the Windows file and its `managed-settings.d` in `C:\\Program Files\\ClaudeCode\\`', why: 'the Windows managed file and folder, not read' },
  { file: RUNBOOK, says: "once `wslInheritsWindowsSettings` is on in the machine's (HKLM) registry or that Windows file, Claude Code reads the Windows chain, and `/etc/claude-code/` only when no Windows admin document is there", why: 'the Windows chain read from the Linux side' },
  { file: RUNBOOK, says: '`/status` in Claude Code names the managed source it selected on its `Setting sources` line; an `env` variable can still come from a lower one, these files among them', why: "/status: the source selected, and env from a lower one" },
  { file: 'docs/agents/testing.md', says: 'so a clause runs on past `, about <figure>`', why: "the download check's clause" },
  { file: 'docs/grafana.md', says: '| there is no `docker` command, on Linux x86_64 | natively |', why: "start's way: the native stack on Linux x86_64 alone" },
  { file: "README.md", says: "A `/clear` or a `/branch` does not start a new one.", why: "the thread: a /clear or a /branch does not start a new one" },
  { file: "README.md", says: "Claude Code's pages say [what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach).", why: "what it can reach: Claude Code's page on it" },
  { file: "README.md", says: "It takes `http://` on this machine alone (a host a URL parser reads as `127.0.0.1`, `localhost` or `[::1]`), and `https://` to any host.", why: "what it can reach: the addresses it sends to" },
  { file: "README.md", says: "Where each part has been looked at: [Known limits](docs/guide.md#known-limits).", why: "the pane: where each part has been looked at" },
  { file: "README.md", says: "Mods are on by default from 2.1.287 in the terminal and 2.1.286 in the Desktop app", why: "mods on by default, by build" },
  { file: "README.md", says: "Claude Code's mods API gains events and methods from release to release, so a build newer than the tested ones may behave differently.", why: "a build newer than the tested ones" },
  { file: "README.md", says: "git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn", why: "the repository's address" },
  { file: RUNBOOK, says: "`git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn`", why: "the repository's address" },
  { file: "README.md", says: "`node scripts/grafana.mjs doctor` says what works here and what to fix.", why: "doctor, in one short sentence beside the install" },
  { file: "README.md", says: "Report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in an issue.", why: "a security problem: reported privately" },
  { file: "SECURITY.md", says: "Report it privately, through GitHub's private vulnerability reporting", why: "a security problem: through private vulnerability reporting" },
  { file: "SECURITY.md", says: "`max_concurrent_tail_requests` is 0, so every live tail is refused", why: "Loki's guard: no live tail" },
  { file: "SECURITY.md", says: "| 9096, 9097, 4417, 7946 | natively only:", why: "the native stack's inner ports" },
  { file: RUNBOOK, says: "skyggn loaded and drew in such Desktop threads on 2.1.334 and 2.1.335, loaded through `CLAUDE_CODE_PLUGIN_DIRS` in the Linux side's settings file", why: "Windows: what was seen in the Desktop app's threads in the Linux side" },
  { file: RUNBOOK, says: "where `disableAllHooks` in your settings or an organization's policy turns them off", why: "nothing shows: hooks turned off by a setting or a policy" },
  { file: RUNBOOK, says: "whether this folder's trust prompt was accepted when it was first opened, and whether the session was started as `claude --safe-mode`.", why: "nothing shows: the trust prompt and safe mode" },
  { file: RUNBOOK, says: "**A background task or a workflow run keeps reading as running after it ended**", why: "the built-in guard: a task or a run that keeps reading as running" },
  { file: RUNBOOK, says: "## 10. What to look after", why: "what to look after" },
  { file: "docs/guide.md", says: "it passes over skyggn's hook on `classic.Stop`", why: "the built-in guard, in Known limits" },
  { file: "docs/guide.md", says: "In the Desktop app on 2.1.334 and 2.1.335, the hologram in its three layers, the band's picture, the hover readouts and tips, the look fold's rows of hue dots and its extra labels' row, and a backdrop in a palette or in picked hues have been looked at.", why: "what has been looked at in the Desktop app, and on which builds" },
  { file: "docs/guide.md", says: "A reload, a `/clear`, a `/branch` and a resume of the thread keep it off, with its presses", why: "off in one thread: what keeps it" },
  { file: "docs/grafana.md", says: "Grafana opens with no login, for anyone on this machine:", why: "Grafana's open door: anyone on this machine" },
  { file: "docs/grafana.md", says: "- **The stores have no login.**", why: "the stores with no login, in Known limits" },
  { file: "docs/grafana.md", says: "Explore's **Live** button does not stream on this stack: its road, through Grafana Live, answers `streaming is not supported` (asked on Grafana Live's socket; the button has not been pressed in a browser)", why: "Explore's Live: does not stream on this stack, as asked on its socket" },
  { file: "docs/grafana.md", says: "- **The images are pinned by tag:** under Docker each of the six images is named by its tag, and a tag can be moved to other bytes; the native archives are pinned by their sha256.", why: "the images pinned by tag, the archives by hash" },
  { file: "docs/grafana.md", says: "the usage dashboard has been looked at in a browser on the local stack, and a draft of a dashboard in a Grafana Cloud stack", why: "the dashboards: which has been looked at in a browser" },
  { file: "docs/grafana.md", says: "a push with gcx, or an import by hand, of the four files into Grafana Cloud has not been run", why: "the dashboards: no push or import into Grafana Cloud run" },
  { file: "docs/grafana.md", says: "| When | The way |", why: "start's way, as a table" },
  { file: "docs/development.md", says: "The specs under `scripts/specs/` need Node and `npm install`, and `scripts/specs/visual.spec.mjs` needs the DejaVu fonts too, at their path in [What it needs](#what-it-needs)", why: "which checks run with Node alone, and the one that needs the fonts" },
  { file: "docs/development.md", says: "CI runs `claude plugin validate .`, not `claude plugin validate --strict .`", why: "validate without its strict form" },
  { file: "docs/development.md", says: "These four fail open on purpose", why: "the gating hooks that fail open" },
  { file: "CLAUDE.md", says: "Keep each process under 1.5 GB, and run one heavy job at a time", why: "the memory caps: each process, and one heavy job at a time" },
  { file: "CLAUDE.md", says: "A public version is tagged with `claude plugin tag`", why: "the version's tag" },
  { file: "docs/agents/engine.md", says: "The options in `.claude-plugin/plugin.json` carry no `min` or `max`", why: "the options: no min or max" },
  { file: "docs/agents/engine.md", says: "a value below this load's own time is such a reset", why: "the poller: a reset read from loadedAt" },
  { file: "docs/agents/engine.md", says: "Seen with a probe mod and a fake model on 2.1.318 and 2.1.335: a `/clear` and a `/branch` reset the atoms, fire no `session.start` and move the session's id, and the module's clock (`$.clock.every`) ticks on over them; a `/resume` in the same process has not been run.", why: "the poller's clock over a /clear and a /branch: what the probe saw" },
  { file: "docs/agents/engine.md", says: "A `/resume` of a conversation the store holds nothing for cannot be told from a `/clear` without another hook, so it takes this thread's.", why: "the poller: a /resume of a conversation with no entry" },
  { file: "docs/agents/engine.md", says: "skyggn sees the reset in the poller instead, since where Claude Code's built-in guard loads, no `classic` hook of a user's mod runs", why: "the poller and not classic.SessionStart, which the guard passes over" },
  { file: "docs/agents/engine.md", says: "`hooks/options.ts` holds `refreshSeconds` to 1 to 60 (`refreshEvery`), and takes skyggn's default for a value that is not a number, or for minutes below 0 (`minutes`).", why: "the options: how a number is read" },
  { file: "docs/guide.md", says: "A `/resume` of a conversation skyggn kept nothing for takes this thread's off and presses", why: "a /resume of a conversation with no entry, in Known limits" },
  { file: "docs/guide.md", says: "a `/clear` and a `/branch` while off have run on Claude Code 2.1.318 and 2.1.335 with a scripted fake model; a reload while off, and a `/resume`, have run in the tests alone", why: "off in one thread: what has run, in Known limits" },
  { file: "docs/guide.md", says: "In the terminal, Claude Code writes `skyggn: ` before each reply.", why: "the replies' prefix: seen in the terminal" },
  { file: "docs/guide.md", says: "An `http://` or `https://` address may name any host; empty gives no link", why: "grafanaUrl: any host, by http or https" },
  { file: RUNBOOK, says: "a hooks module it refused leaves a line there that starts with `hooks module`, the mod's name and `not loaded:`; the words after `not loaded:` are under [Refusal messages](https://code.claude.com/docs/en/plugins/mods/troubleshoot#refusal-messages)", why: "nothing shows: the debug log's line to look for" },
  { file: RUNBOOK, says: "an update that changes a native service's arguments restarts that service once at the next `up` or `start` (the collector too where that service is a store), with its data kept", why: "updating: a native service's arguments changed, and the collector with a store" },
  { file: "README.md", says: "A new thread starts on, and a `/clear` or a `/branch` keeps it off.", why: "the off row: a /clear or a /branch keeps it off" },
  { file: "README.md", says: "as CI's `hologram images` check draws it with resvg, outside the app", why: "the README's picture: drawn by the check CI names" },
  { file: "README.md", says: "doctor prints none of a remote's address, id or label", why: "sending a change: what doctor prints of a remote" },
  { file: "docs/agents/stack.md", says: "`another site` plays a web page of another site", why: "the Grafana check's another site proof" },
  { file: "docs/guide.md", says: "In the terminal each press of the foot is in brackets, and only the version, and `sending ✓` beside it, are dim.", why: "the foot in the terminal: what is dim" },
  { file: "docs/guide.md", says: "it reads `No agents.` in the terminal and with the picture off, and the hologram's `no agents · they appear here as they spawn` on Desktop with the picture", why: "the empty pane after a clear, by surface" },
  { file: "docs/guide.md", says: "with no agent left to list, in the terminal and with the picture off, it stands in place of `No agents.`, and on Desktop with the picture it stays the list's first line, under the hologram", why: "the undo line with no agent left, by surface" },
  { file: "docs/agents/pane.md", says: "shows a sample of each but the accent in two pieces kept whole", why: "the bars' key: no sample of the accent" },
  { file: "docs/agents/pictures.md", says: "`LEGEND_TOP` stands beside the key (`leg-key`) in the wrapping Box `leg-bars` while the line ends with `max`", why: "the bars' max beside the key" },
  { file: "docs/agents/engine.md", says: "lets a poller see that a newer load took over and stop, and, below its own time, that the state was reset under it (above)", why: "loadedAt: a newer load, and a reset" },
  { file: RUNBOOK, says: "A no keeps the other copy, and setup says the settings still name it and that Claude Code loads one copy at a time.", why: "setup after a no: the settings still name the other copy" },
  { file: RUNBOOK, says: "skyggn's `not sending:` line from `status`, for an `otlpEndpoint` the mod does not send to, counts as off.", why: "doctor's export line: skyggn not sending counts as off" },
  { file: "docs/grafana.md", says: `skyggn's line reads \`on, to <address>\` only where the mod sends to its \`otlpEndpoint\`; for an address it does not send to, it reads the line \`/skyggn-grafana\` gives, \`${NOT_SENDING}\`, or for one that holds a \`\\\`, or an \`@\` after the first \`/\` past \`//\`, \`${NOT_SENDING_APART}\`, and, with \`otlpReports\` at \`true\`, the reports line reads \`off (otlpReports is set, but skyggn sends nothing)\`.`, why: "status: skyggn's line where the mod does not send" },
  { file: "docs/grafana.md", says: "If that stack is its own and was started with other configs or arguments than it would be started with now", why: "start: a native service's arguments changed restart it too" },
  { file: "docs/agents/stack.md", says: "a sum of the rendered configs that service reads (`grafana.ini` and `provisioning/` for Grafana, its own file for each other) and of its argument list (`nativeSumsOf`)", why: "the native sum: configs and arguments" },
  { file: "docs/agents/stack.md", says: "A service started before the sum was written is judged by the rendered configs in the data folder and the arguments it would be started with now.", why: "the native sum of a service started before it was written" },
  { file: "docs/agents/stack.md", says: "(each tail from two minutes before the session started, read for 3 s; one that opens counts only where Loki closes it with its limit on tails)", why: "another site: each tail's start, its wait and its close" },
  { file: "docs/agents/stack.md", says: "Each tail and each ask of a port carries that page's Origin, and each preflight its method and headers too (`originAsks`).", why: "another site: the Origin on each ask" },
  { file: "docs/guide.md", says: "While the walkthrough or an eye check runs, an empty pane is drawn as in a fresh session, even after a clear.", why: "the empty pane in the walkthrough and the eye checks" },
  { file: "docs/guide.md", says: "or one a URL parser cannot read, such as one with a port past 65535: write a `/`, `\\` or `@` in a name or password as `%2F`, `%5C` or `%40`. An `https://` address may name any host", why: "otlpEndpoint: an address a URL parser cannot read" },
  { file: "docs/agents/engine.md", says: "It then holds every turn off or on (`holdTurns`, at most 3 s), marks the picks owed and puts the thread's presses and off, as this load last held them, into the state at once, with what the state holds since over them (`owePicks`, then `lend` in `hooks/picks.ts`), so they hold while the reset's read is out, refused or never answers, and then writes this load's time back.", why: "the poller: the turns held and the picks lent at once, before this load's time is written back" },
  { file: "docs/agents/engine.md", says: "written under the new id where they hold anything or the store held an entry there, unless that entry is all they hold, with nothing pressed or turned since the reset", why: "the poller: when a reset's picks are written under the new id" },
  { file: "docs/agents/engine.md", says: "Every ask of the store or of the session's id in `hooks/picks.ts` is given up at 3 s on the module's clock (`inTime`, whose give-up is a `NoAnswer`, which `givenUp` tells from a refusal) and counts then as refused: a start's reads and its id, each keeping's id (a turn's own, asked before its write, and a press's, asked as it is made: `askTurnId`), read and write, the follow's id, the default's read and write, and a reset's id and read, where the reset then stays owed, the lent picks stay in the state, and a later tick asks again.", why: "picks.ts: every ask of the store or the id bounded, its give-up told from a refusal, a press's id asked as it is made, and a reset's one refused" },
  { file: "docs/agents/engine.md", says: "Keepings read and write the list one after another, in the order each read the thread's picks (`listed`), each once every earlier keeping's write is taken, refused or given up, so every keeping not refused or given up, and that meets no reset (below), writes its own id's entry over the list as the earlier ones left it; a write given up on may still be taken by the store later, and where another write of the list was taken while it was out, it may have landed over that one, so the thread's entry is then kept again, by a fresh keeping as any other, while one taken late with nothing taken meanwhile is final (`listWrite`, `lateWrite`).", why: "picks.ts: the keepings one after another, each writing its own entry where it meets no reset, and a late write kept again only where another was taken while it was out" },
  { file: "docs/agents/engine.md", says: "A turn's off or on goes into the module's memory as `turnSkyggn` begins, before it awaits anything (`turnTyped`), and a look fold press as it is written into the state, once any reset that landed is seen, before its keeping awaits anything (`pressed` in `hooks/acts.ts`, then `pressMade`), so a reset at any later point lends either; a turn asks the session's id before its write, and a press at once (`askTurnId`). A keeping looks for a reset as it begins, again once its id is in and once the state is read: where one is owed, or was counted since its turn's or press's id was asked (one owed as that id was asked is not), or landed meanwhile, it writes nothing of what the state holds, and a turn or a press whose id was asked before that reset writes its entry under that id, with the thread's picks as this load held them when the first reset counted after that ask was first owed (`keptAtReset`); it writes nothing where that id is one that reset's load or a later one's loaded under, or is the session's id asked again then (at the same bound, a give-up or a refusal writing nothing): an answer given as the session was after the move, or a `/resume` back to the conversation it was made in, which then loads its own entry without it.", why: "a turn and a press: each the thread's before its keeping awaits, and a reset met by a keeping or counted since its id was asked" },
  { file: "docs/agents/engine.md", says: "The theme's set where skyggn puts its idea back (`restore`) and its clear (`turnOff`) in `hooks/backdrop.tsx`, `/skyggn-grafana`'s ask of the id, the sweep's ask of the agent list (one given up skips the list for that tick, and one refused fails the rest of that tick's sweep, which the next tick, a second later, makes again; a reset's load and the follow of a moved id begin before the list is asked, so a refused list holds neither) and the ask of the usage figures (`keepUsage`, where it counts as a failed one) are given up at the same bound, a set that answers later still counting as drawn; the sending's ask of the id and a start's ask of the session's folder (`askRoot`, where `session.start`'s `cwd` then names the project) are given up at 3 s and the sending's POST at 35 s (`answerBy` in `hooks/records.ts`); each command's register at a start, and the pane's open in `reveal` (at `/skyggn` and at a press) and at `/skyggn-demo` and `/skyggn-walkthrough`, are waited for at most 3 s (`within` in `hooks/acts.ts`, which then goes on).", why: "every other bound: the theme's, the command's id, the sweep's list, the figures, the sending's, the folder's, the registers and the pane's open" },
  { file: "docs/agents/engine.md", says: "The access spec holds every other awaited call on the engine in `hooks/` to one of these bounds (`inTime`, `answerBy`, `within`), and names each one left without a bound, with why: the clock, which every bound runs by (`clock.now`, and `clock.every`, never awaited); a redraw, a toast and a drawing's parts (`ui.invalidate`, `ui.toast`, `ui.resolve`), never awaited; the state, read and written through `read` and `update` alone, which every path reads as it goes; the session's id (`askId`) and its figures (`askUsage`), which every caller bounds; a set at a press of an idea (`pickIdea`, which `restore` bounds), the stop at a press of yes (`stopTask`'s `tool.call`), the message box's open (`perform`'s `ui.open` with `focus`), a message sent (`session.send`), and an agent's transcript and the way back (`ui.view`), each waited for by its press alone; the agent list at `turn.complete` (`listedAs`), waited for by that hook and by every `turn.complete` hook after skyggn's; and the point's fetch (`sendPoints`), never awaited.", why: "the access spec: every awaited call bounded, each exception named with why, the agent list at turn.complete held by every later hook" },
  { file: "docs/agents/engine.md", says: "(`pickUp` merges them into the state as it stands at its write, so a press or a turn made while its read of the state is out stands too)", why: "pickUp: written into the state as it stands" },
  { file: "docs/agents/engine.md", says: "When a reset's read answers, only what differs from the thread's picks as this load held them before the reset's first lend counts as pressed since, so a resumed conversation's own still loads.", why: "the poller: what a reset's read reads presses against" },
  { file: "docs/agents/engine.md", says: "with what was pressed since the reset, and the off or on of a turn made since, over them", why: "the poller: what was pressed and turned since a reset stands over the loaded picks" },
  { file: "docs/agents/engine.md", says: "(a reset seen there is owed, and the picks lent, at once)", why: "a turn that sees a reset first: the picks lent at once" },
  { file: "docs/agents/engine.md", says: "under the same 3 s bound (`within` in `hooks/acts.ts`): where the store does not answer, the turn goes on with what the thread holds, and a read that answers later keeps that turn's off or on (`noteTurn` in `hooks/picks.ts`)", why: "a turn after a reset: its bound, and a late read" },
  { file: "docs/grafana.md", says: "A name and password in an address are hidden: `***` stands for everything from `//` to the last `@`", why: "/skyggn-grafana: a name and password hidden, to the last @" },
  { file: "docs/grafana.md", says: "An address that holds a `\\`, or an `@` after the first `/` past `//`, counts for neither option", why: "/skyggn-grafana: a backslash, or an @ in the path, counts for neither option" },
  { file: "docs/grafana.md", says: "Write a `/`, `\\` or `@` in a name or password as `%2F`, `%5C` or `%40`", why: "/skyggn-grafana: a name or password percent-encoded" },
  { file: "docs/grafana.md", says: "A `grafanaUrl` that a URL parser cannot read gives no link either.", why: "/skyggn-grafana: a grafanaUrl the parser cannot read" },
  { file: "docs/grafana.md", says: "A name and password in an address, and its query string, are printed as `***`: everything from `//` to the last `@` where the value is an address, and to the last `@` before a blank or a double quote where an address stands inside other text", why: "the command: what it prints of an address" },
  { file: "docs/agents/telemetry.md", says: "and shows an address with everything from `//` to its last `@`, the name and password it may hold, as `***` (`shownAddress` in `hooks/export.ts`): an address that counts holds no `\\` and no `@` after its first `/` past `//` (`addressOf`), so what follows that `@` is the host a URL parser reads.", why: "/skyggn-grafana: the address shown, for the agents" },
  { file: "docs/agents/telemetry.md", says: "or after a reset of the state, to load the thread's presses again (`keepAtMove`)", why: "the id asked after a reset of the state" },
  { file: "docs/agents/engine.md", says: "Then `pickedUp` clears an idea of skyggn's that stands where the loaded picks hold off, as `/skyggn off` does, owing it back to on (`turnOff`)", why: "the poller: an idea of skyggn's cleared at a reset into a conversation kept off" },
  { file: "docs/agents/engine.md", says: "or where they draw no idea, as a press of backdrop `off` does, with nothing owed", why: "the poller: an idea of skyggn's cleared at a reset into picks that draw none" },
  { file: "docs/agents/engine.md", says: "and puts the backdrop back where an idea of skyggn's stood before the reset or one is owed (`restoreAgain` in `hooks/backdrop.tsx`), so a reset leaves another mod's theme standing where none of skyggn's stood or was owed; none is owed once a set of the idea has answered (`pickIdea`; one the engine refuses leaves what was owed), or once Claude Code asks for another mod's backdrop.", why: "the poller: the backdrop put back after a reset only where skyggn's idea stood or one is owed" },
  { file: "docs/agents/engine.md", says: "once a keeping at a move already under way has ended (`followed`) and while the reset is still owed", why: "a turn after a reset: the keeping under way waited for" },
  { file: "docs/guide.md", says: "and again after a `/clear`, a `/branch` or a `/resume` (a `/resume` by Claude Code's docs; run in the tests alone) that leaves the thread on, only where an idea skyggn set stood before it or the thread was owed one (off took it away, or a start kept off put none back)", why: "the theme after a /clear, a /branch or a /resume" },
  { file: "docs/guide.md", says: "turn skyggn off in the thread (`/skyggn off`, `turn off here`) or `/resume` a conversation kept off or whose backdrop is `off`, while an idea skyggn set stands", why: "the theme cleared at a /resume of a conversation kept off or whose backdrop is off" },
  { file: "docs/guide.md", says: "set again when skyggn is turned on where off, or a `/resume` of a conversation kept off, took the idea away", why: "the theme set again at on after a /resume of a conversation kept off" },
  { file: "docs/guide.md", says: "Where the off clears a backdrop skyggn set, it reads `off in this thread, its backdrop too.` first (a backdrop whose set is still on its way at the off is cleared once that set answers, and the reply does not name it)", why: "the off reply: the backdrop named where this off cleared one" },
  { file: "docs/guide.md", says: "and where `otlpEndpoint` sends skyggn's records and no redirect has stopped the sending, `Its records are still sent.` stands before the last sentence.", why: "the off reply: the records said sent only while no redirect stopped them" },
  { file: "docs/guide.md", says: "and still sends its records where `otlpEndpoint` is set and no redirect has stopped the sending.", why: "off: the records still sent, unless a redirect stopped them" },
  { file: "docs/guide.md", says: "a `/resume` of another conversation (by Claude Code's docs; run in the tests alone) brings back that conversation's own", why: "off kept: a /resume of another conversation, from Claude Code's docs and the tests" },
  { file: "docs/guide.md", says: "skyggn gives up each ask of the store 3 seconds after it is asked, at a start and later, as if the store had refused it, and keeps the presses one keeping after another. Where Claude Code stops answering skyggn's asks of the store, of the session's id or of the theme, `/skyggn off` or `on` waits up to 3 seconds for each it waits on: the presses read again after a `/clear` or a `/branch`, the session's id, the backdrop's clear at off or its put-back at on, and the store's asks for its own keeping and for each keeping still ahead of it (where the store alone stops answering, 6 seconds in all for an `on` typed while skyggn tries again to keep an off the store did not take). skyggn's reads and writes of the thread's state in Claude Code have no such bound: where those stop answering, `/skyggn off` or `on` waits for them as long as they take. A resume of a thread kept off whose store answers the read later than 3 seconds starts on, as one whose store refuses the read does.", why: "off at a start and later: each call a turn waits on bounded, the theme's among them, a turn behind the keepings ahead of it, and the state's reads and writes unbounded" },
  { file: "docs/grafana.md", says: `when the setting holds anything else, but \`${APART_SAID}\` for an \`http://\` or \`https://\` address that holds a \`\\\`, or an \`@\` after the first \`/\` past \`//\`.`, why: "/skyggn-grafana: why an otlpEndpoint read apart does not count, one reply for each address" },
  { file: "docs/grafana.md", says: `Once the address has answered with a redirect, it says \`${REDIRECT_SAID}\`: skyggn sends nothing more to it until the mod is loaded again (Claude Code 2.1.318 follows a redirect itself, so there this line does not come: [Known limits](guide.md#known-limits)).`, why: "/skyggn-grafana: the redirect line, and 2.1.318 following one" },
  { file: "docs/grafana.md", says: `With \`grafanaUrl\` empty or holding blanks alone it says \`${grafanaLine(false)}\`; with an address of that form, \`${grafanaLine('apart')}\`; and with any other that does not count, \`${grafanaLine(true)}\`.`, why: "/skyggn-grafana: the grafanaUrl line, empty, read apart, or not counted" },
  { file: "docs/agents/stack.md", says: "A name and password in an address, its query string and its fragment are printed as `***` everywhere (change, clash, kept and status lines; `hideSecrets`): for the name and password, everything from `//` to the last `@` where the value is an address (they may hold an `@`, a `/` or a `\\`), and to the last `@` before a blank or a double quote where an address stands inside other text.", why: "the command: what it prints of an address, for the agents" },
  { file: "docs/guide.md", says: "and after a `/clear`, a `/branch` or a `/resume` for the thread's presses", why: "the store read after a reset" },
  { file: "docs/guide.md", says: "and after a `/clear`, a `/branch` or a `/resume` under the session's id, where the thread holds presses or off or the store held an entry there, unless that entry is all the thread holds, with nothing pressed or turned off or on since", why: "the store written after a reset" },
  { file: "docs/guide.md", says: "from then on `off`, `on`, a `/clear`, a `/branch`, a `/resume`, `backdrop colors` and `pane colors` set and clear nothing until you pick an idea again", why: "another mod's theme: nothing set over it, at on or a reset" },
  { file: "docs/grafana.md", says: "An `otlpEndpoint` that is empty or holds blanks alone reads `off`, as the mod reads it, and the reports line then `off (otlpReports is set, but no otlpEndpoint)`.", why: "status: an otlpEndpoint of blanks alone" },
  { file: "CLAUDE.md", says: "The put-back after a reset is only where an idea of skyggn's stood or one is owed (`restoreAgain` in `hooks/backdrop.tsx`); a turn after a reset first waits for a keeping at a move under way (`followed` in `hooks/picks.ts`).", why: "the map: the put-back after a reset, and the keeping a turn waits for" },
  { file: "CLAUDE.md", says: "It is cleared after a reset into a conversation kept off, as off clears it, or into one whose picks draw no idea, with nothing owed (`pickedUp` in `hooks/acts.ts`)", why: "the map: the backdrop cleared at a reset into a conversation kept off or drawing no idea" },
  { file: "CLAUDE.md", says: "and the backdrop cleared or put back after a reset (`pickedUp`)", why: "the map: acts.ts clears or puts back the backdrop after a reset" },
  { file: "CLAUDE.md", says: "and put back after a reset too, only where an idea of skyggn's stood or one is owed (`restoreAgain`); none is owed once a set of it has answered (`pickIdea`), or once the engine asks for another plugin's Backdrop.", why: "the map: restoreAgain, and nothing owed once a set has answered" },
  { file: "CLAUDE.md", says: "A turn after a reset first waits for a keeping at a move under way (`followed`).", why: "the map: followed, after a reset" },
  { file: "CLAUDE.md", says: "Where a reset is first seen, the thread's picks are put into the state at once (`owePicks`, `lend`), the reset owed until a read answers.", why: "the map: lend at once" },
  { file: "CLAUDE.md", says: "Every ask of the store or of the session's id in this file is given up at `PICKS_WAIT_MS`, set here, and counts as refused (`inTime`); the give-up is a `NoAnswer`, which a caller outside this file can tell from a refusal (`givenUp`). Keepings read and write the list one after another (`listed`), each once every earlier one's write is taken, refused or given up, so each keeping not refused or given up writes its own id's entry, unless it meets a reset, or one landed since its turn's or press's id was asked: then it writes only that turn's or press's entry, under the id asked before the reset (`keptAtReset`). That entry holds the thread's picks as at the first reset after the ask, and is not written where that id is one that reset or a later one loaded under, or the session's id asked again. A write given up but taken late, once another write of its key was taken while it was out, is followed by a fresh keeping, or for the default by the default as it stands (`lateWrite`).", why: "the map: every ask of picks.ts bounded, its give-up told from a refusal, the keepings one after another, a reset met, the entry then written or not, and a late write" },
  { file: "CLAUDE.md", says: "The sending's id ask and POST are each given up at a bound (`answerBy`), and a redirect answered to a POST or a point stops it for the load (`out.redirected`).", why: "the map: the sending's asks bounded, and a redirect stopping it" },
  { file: "CLAUDE.md", says: "so a late answer keeps that turn's off or on", why: "the map: noteTurn" },
  { file: "docs/guide.md", says: "skyggn's own strip has been looked at in the Desktop app, as [Known limits](#known-limits) says", why: "the band's picture: looked at in the Desktop app, as Known limits says" },
  { file: "docs/guide.md", says: "It has been looked at in the Desktop app in its three layers; the phone and the editor have not ([Known limits](#known-limits)).", why: "the pane's picture: looked at in the Desktop app, as Known limits says" },
  { file: "SECURITY.md", says: "and holds identity back before any store, unless `start --identity keep` or `up --identity keep` was given", why: "the collector: identity held back unless kept" },
  { file: "SECURITY.md", says: "- **gcx**, only with `cloud learn <context>`, asks the Grafana Cloud stack of that context for its data sources, with gcx's telemetry and update check turned off; `cloud files` writes files and prints the gcx line that pushes them, and runs nothing.", why: "outbound: gcx at cloud learn" },
  { file: "SECURITY.md", says: "doctor runs gcx only for its version and, on Linux where gcx's config file is there, `config path` and `config view`, with the same two turned off.", why: "outbound: doctor's gcx" },
  { file: "SECURITY.md", says: "- **Loki, Tempo and Alloy** send no usage report", why: "outbound: the stores' and Alloy's usage reports" },
  { file: RUNBOOK, says: "A new version of skyggn may move them", why: "the pins: a new version may move them" },
  { file: "README.md", says: "The option is empty until you set it, or until `on`, or `start` with your yes, writes it.", why: "what it can reach: who writes otlpEndpoint" },
  { file: "README.md", says: "the specs run with Node and `npm install`, one of them with the DejaVu fonts too", why: "sending a change: what the specs need" },
  { file: RUNBOOK, says: "`one copy at a time`: it names another skyggn", why: "doctor's mod line: the settings name another skyggn" },
  { file: RUNBOOK, says: "the settings name another skyggn", why: "setup --yes: the settings name another skyggn" },
  { file: "docs/development.md", says: "One that gives none fails it.", why: "CI's engine row: an engine that gives no version fails" },
  { file: "docs/development.md", says: "A new one fails CI, though validate passes.", why: "CI's validate warnings row: a new warning fails" },
  { file: "docs/development.md", says: "Shows as skipped when none is found, with `SKYGGN_ALT_CLAUDE=none`, or when the build found is the same version as the first.", why: "CI's second engine row: when it shows as skipped" },
  { file: "docs/grafana.md", says: "on a stack already up it applies configs or arguments changed since it started", why: "up: configs or arguments changed" },
  { file: "docs/agents/stack.md", says: "`up` and `start` apply configs and arguments changed since the stack started", why: "up and start: configs and arguments changed" },
  { file: "docs/guide.md", says: "an `http://` one counts only where a URL parser reads its host as `127.0.0.1`, `localhost` or `[::1]`, as for `start --to`", why: "otlpEndpoint: the http rule" },
  { file: "README.md", says: "A redirect that address answers with is not followed: it stops skyggn's sending until the mod is loaded again (seen on Claude Code 2.1.335). Claude Code 2.1.318 follows one whatever skyggn asks, so there the records and the point go where the redirect points ([Known limits](docs/guide.md#known-limits)).", why: "what it can reach: a redirect not followed, as seen, and 2.1.318 following one" },
  { file: "SECURITY.md", says: "and calls no other host itself ([What it can reach, and how to check](README.md#what-it-can-reach-and-how-to-check)). A redirect that address answers with is not followed, and stops the mod's sending (seen on Claude Code 2.1.335); Claude Code 2.1.318 follows one whatever the mod asks, so there its records go where the redirect points ([Known limits](docs/guide.md#known-limits)).", why: "outbound: the mod's one address, a redirect not followed, and 2.1.318 following one" },
  { file: "docs/guide.md", says: "A redirect the address answers with is not followed, and stops skyggn's sending until the mod is loaded again; Claude Code 2.1.318 follows one ([Known limits](#known-limits)).", why: "the otlpEndpoint row: a redirect not followed" },
  { file: "docs/guide.md", says: "While sending fails, for any reason but a redirect, they wait, about 2,000 at most, and go in order once it works again.", why: "the otlpEndpoint row: records wait and go again, but not after a redirect" },
  { file: RUNBOOK, says: "About 2,000 records wait, and go once it answers, but not after a redirect, which `/skyggn-grafana` names: that stops the sending until the mod is loaded again.", why: "sending fails in the runbook: records wait and go again, but not after a redirect" },
  { file: "docs/grafana.md", says: "When the stack is down, or a send fails for any reason but a redirect (which stops the sending until the mod is loaded again), skyggn's records wait in order,", why: "while sending fails: records wait, but not after a redirect" },
  { file: "docs/guide.md", says: "- **A redirect on Claude Code 2.1.318:** skyggn asks Claude Code not to follow a redirect `otlpEndpoint` answers with, and stops its sending at one (seen on 2.1.335). 2.1.318 follows it all the same and hands skyggn the other host's answer, with nothing in it that tells a redirect, so there the records and the point go where the redirect points, a host `otlpEndpoint` could not name among them, and an answer of 200 there counts them sent (seen with a probe whose address on this machine answered 307 or 308).", why: "Known limits: a redirect on 2.1.318" },
  { file: "docs/agents/telemetry.md", says: "skyggn's sending gives a POST up at 35 s on the module's clock (`POST_WAIT_MS` in `hooks/records.ts`), past the engine's own 30 s, so one that never settles counts as failed and frees the sending. Every fetch in `hooks/` passes `redirect: 'manual'` (the access spec pins it; its init is written `as HttpInit`, since 2.1.318's types have no `redirect`): 2.1.335 then answers with the 3xx itself and follows none, and 2.1.318 follows the redirect all the same and answers with the other host's answer, whose keys are `status`, `ok`, `headers` and `text` alone, so nothing tells a redirect there (both seen with a probe whose allowed address answered 307 or 308 to a host the address rule refuses).", why: "the fetch: a POST's bound, redirect manual, and what each build does" },
  { file: "docs/agents/telemetry.md", says: "never awaited, its answer read for a redirect alone, which stops the sending as one answered to a POST of records does (below); any other answer touches nothing", why: "the point: its answer read for a redirect alone" },
  { file: "docs/agents/telemetry.md", says: "each ask given up at 3 s (`ID_WAIT_MS`, `answerBy`) and asked again at the next tick, or, for a point's, a minute on unless records come to wait sooner (`askedAt`); `/skyggn-grafana` calls it only with an outbox and `grafanaUrl` set, given up at 3 s (`inTime`), the outbox's last id (`out.sessionId`) then standing in its place;", why: "the id's asks: the sending's and the command's bounded" },
  { file: "docs/agents/telemetry.md", says: "A redirect, answered to a POST of records or to a point, is a failure that stops the sending until the mod is loaded again (`out.redirected`): nothing more is sent, not tried again and no point, its flip is said as a failure's is (`flipped`), and `/skyggn-grafana` says `" + REDIRECT_SAID + "` (`export.test.tsx`).", why: "the flip: a redirect stops the sending, and the command says so" },
  { file: "docs/agents/telemetry.md", says: "A POST that was out at the redirect and is answered later flips nothing: a 2xx still marks its records delivered, but neither the foot nor a toast says the sending goes again.", why: "the flip: a POST out at the redirect flips nothing" },
  { file: "docs/agents/telemetry.md", says: "When the call fails, gives nothing or has no answer in 3 s (`answerBy`, `ID_WAIT_MS`), the last segment of `session.start`'s `cwd` applies", why: "the folder's ask: bounded, the cwd then" },
  { file: "docs/agents/usage.md", says: "A failed call, or one with no answer in 3 s (`inTime`), keeps what was kept and says nothing, and lets the next ask go.", why: "the figures' ask: bounded, and what was kept stands" },
  { file: "docs/agents/testing.md", says: "`close()` in `scripts/lib/session.mjs` reaches tmux with the same environment as its start, so it stops the server it started whatever `TMUX_TMPDIR` says (`session.spec.mjs`).", why: "a session's close: its tmux reached as it was started" },
  { file: "docs/agents/pane.md", says: "Each of the store's gets at a start and at a reload that loads the mod again, and the session's id asked there, is given up at 3 s (`inTime` in `hooks/picks.ts`), so a get that does not answer holds that start or reload, and every hook after skyggn's, at most 3 s for each (the default's, then at a start the thread's list; seen in the test kit with a read of the picks that never answers, at a start: tests `off`, `off-theme`)", why: "the start's gets: each bounded" },
  { file: "docs/agents/pane.md", says: "the start waits for that set at most 3 s (`inTime`), and one that answers later asks for the redraw then", why: "the start's put-back: its set bounded" },
  { file: "docs/agents/engine.md", says: "Each of these bounds (`inTime`, `answerBy`, `within`) changes only what happens when no answer comes: a refusal goes through it as it came, so a refused open fails the command or the press that asked for it, and a refused register ends the start there, with no command after it registered.", why: "the bounds: a refusal goes through each as it came, a refused open and a refused register" },
  { file: "docs/agents/engine.md", says: "the sweep's ask of the agent list (one given up skips the list for that tick, and one refused fails the rest of that tick's sweep, which the next tick, a second later, makes again; a reset's load and the follow of a moved id begin before the list is asked, so a refused list holds neither)", why: "the sweep's list: a give-up skips it, a refusal fails the rest of the sweep, a reset's load and the follow begun before it" },
  { file: "docs/agents/engine.md", says: "A write of the default given up on and taken late is followed so too, by the default as it stands: the newest asked of its writes the store has taken (`keepDefault`). The follow of a moved id asks no keeping under an id a write of the list is still out under, neither taken nor refused, for 9 s at most (`outUnder`, `OUT_LAPSE_MS`, three times the 3 s bound), so a write the store never answers holds the follow under its id no longer; the next write under that id is out until the store answers one (`lapsedUnder`), so while the store answers none the follow writes there once more at most.", why: "picks.ts: a late write of the default followed by the default as it stands, and no follow under an id a write is out under, for 9 s at most" },
  { file: "docs/agents/engine.md", says: "- Two cases of a reset are not held, each in the guide's Known limits. A turn's or a press's id ask (`askTurnId`) that Claude Code answers once a `/clear`, a `/branch` or a `/resume` has moved the id gives the new id, counted with the resets seen as it was asked, so its keeping writes nothing (`keptAtReset`): after a `/clear` or a `/branch` the reset's load gives the thread's picks, the turn or the press among them, to the new conversation (`pickUp`), and the one it was made in does not keep it; after a `/resume` the resumed conversation loads its own, and the turn or the press is kept for neither. One answered, or kept (a turn's keeping waits on the theme's clear first), only once a `/clear` or a `/branch` and then a `/resume` back to the conversation it was made in have both loaded writes nothing there either, so that conversation, where the store holds an entry for it, comes back without it. And `/skyggn off` or `on` asks its id only after `turnSkyggn`'s wait on a reset's read (`within`), so where a second `/clear` or `/branch` lands in that wait its entry goes under the second's conversation, and the first's keeping (`pickUp`) meets the second reset and writes nothing. A write of the list given up and taken late, once another was taken while it was out (`lateWrite`), is followed by a keeping under the session's id as it is then (`keepPicks`), not under an earlier id a `keptAtReset` write took meanwhile, so the late write stands over that one.", why: "the two cases of a reset not held, by their code places" },
  { file: "docs/guide.md", says: "- **A press or a turn as the conversation changes:** a look fold press, or `/skyggn off` or `on`, made in the same moment as a `/clear`, a `/branch` or a `/resume` lands can be kept for a conversation other than the one it was made in, or for none. Where Claude Code answers skyggn's ask for the session's id as the session is once the `/clear`, `/branch` or `/resume` has landed (the tests answer so; how Claude Code answers there has not been seen): after a `/clear` or a `/branch`, the new conversation shows it and keeps it, and a later `/resume` of the one it was made in comes back without it where skyggn kept its presses or its off before; after a `/resume`, the resumed conversation comes back with its own presses and its own off or on, and the press, off or on is kept for neither. Where that answer, or skyggn's saving of it, comes only once a `/clear` or a `/branch` and then a `/resume` back to the one it was made in have both landed, that one comes back without it where skyggn kept its presses or its off before, and the conversation the `/clear` or `/branch` began keeps it. And where `/skyggn off` or `on` is typed while skyggn loads the presses again after a `/clear` or a `/branch`, and a second one lands in that wait, it is kept for the second's conversation, not the one it was typed in.", why: "Known limits: a press or a turn kept for another conversation or for none, across a /clear, a /branch or a /resume" },
  { file: "docs/guide.md", says: "And where a `/resume` and then a `/clear` or a `/branch` land within the same second, the resumed conversation can be kept with this one's look, the press, off or on among it, in place of its own.", why: "Known limits: a resume and a clear in the same second can keep this look for the resumed conversation" },
  { file: "docs/agents/engine.md", says: "Two resets that land before one tick loads the first are counted as one, so an answer naming the id that lived only between them, a `/resume`'s, passes both of `keptAtReset`'s checks, and the thread's picks are written under it.", why: "the code place of that limit: two resets counted as one" },
  { file: "docs/guide.md", says: "- **A slow store and a `/clear`:** where Claude Code's plugin store takes more than 3 seconds to keep a look fold press, an off or an on, skyggn stops waiting for it, and the store can still keep it later. Where a `/clear`, a `/branch` or a `/resume` lands before then, and a newer press, off or on made in the same conversation just before it is kept as it lands, the late save can land over the newer one: a later `/resume` of that conversation comes back without the newer one.", why: "Known limits: a late save over a newer one kept as a /clear, a /branch or a /resume lands" },
  { file: "CLAUDE.md", says: "A look fold press is written into the state by `pressed`.", why: "the map: acts.ts writes a press" },
  { file: "CLAUDE.md", says: "`within` also bounds each command's register at a start and the pane's open, and lets a refusal through.", why: "the map: within, on the registers and the pane's open, a refusal let through" },
  { file: "CLAUDE.md", says: "A turn off or on, as `turnSkyggn` begins, and a look fold press, as it is written into the state, go into the thread's picks in the module's memory before their keeping awaits anything (`turnTyped`, `pressMade`), and each asks the id its entry goes under, the turn before its write and the press at once (`askTurnId`).", why: "the map: a turn and a press the thread's before their keeping awaits, each asking its id" },
  { file: "CLAUDE.md", says: "(`askId`, asked for the outbox and for the look fold's keeping, `loadPicks`, `askTurnId`, `keepPicks`, `keptAtReset` and,", why: "the map: askId's callers, askTurnId and keptAtReset among them" },
]
// The wider claims, refused in every Markdown file that ships, each named by what it would claim.
const NOT_SAID = [
  { re: /\(a second line, a `Basic/, why: 'a second line refused, whenever it comes' },
  { re: /a line pasted with it never reaches the shell \(/, why: 'a pasted line never reaching the shell, whenever it comes' },
  { re: /needs no account or network access/, why: "agento11y's local app said wider than its page" },
  { re: /remove the ones set elsewhere/, why: 'a managed key removing every other one' },
  { re: /\bon Ubuntu or macOS\b/, why: 'a run on macOS' },
  { re: /\b(?:sees|reads) no false reset\b(?![^.]*\bwatched\b)/, why: 'no false reset at a remote, as seen' },
  { re: /\bnever who you are\b|\bwho you are never goes\b/i, why: 'identity, with no limits' },
  { re: /\), wherever it sits, /, why: 'identity read wherever a key sits' },
  { re: /\bevery (?:target|query|panel) of both dashboards\b/i, why: 'two dashboards, of four' },
  { re: /\bguards?\b(?:\b(?:e\.g|i\.e)\.|[^.]|\.(?=\S))*?\boff by default\b|\boff by default\b(?:\b(?:e\.g|i\.e)\.|[^.]|\.(?=\S))*?\bguards?\b/i, why: "agento11y's guards with a default its README does not give" },
  { re: /each but the newer SDK's run\b/, why: 'the recipes as run' },
  { re: /no other license named\)/, why: "the license spec, its allow list unsaid" },
  { re: /has run on Ubuntu alone, natively|tested with [\d.]+ on Ubuntu\)|proven on Ubuntu and in the Linux side/, why: 'Ubuntu on its own machine, as run' },
  { re: /names the one in force on its `Setting sources` line/, why: "/status naming the source of every env key" },
  { re: /and natively if there is no `docker` command/, why: 'the native stack off Linux x86_64' },
  { re: /or a key an older version stored/, why: 'a key an older version stored, read on purpose' },
  { re: /\bfrom a copy sent without the grid\b/i, why: 'the counter grid: a series held from a copy sent without it' },
  { re: /(?<!\bvariables?\b[^.]*)\bearly[\s-]+access\b(?![^.]*\bvariables?\b)/i, why: "mods as early access, with no build they are on by default from" },
  { re: /(?<!\/branch`?\b[^.]*)\/clear`?(?![^.]*\/branch)[^.]*\b(?:keeps? (?:it|skyggn|the thread|this thread) off|stays off)\b/i, why: "a /clear keeping off, with no /branch beside it" },
  { re: /\b(?:\/clear|\/branch|reset)\b[^.]*\b(?:off|presses|picks)\b[^.]*\b(?:without the store|whatever the store does|even (?:where|when|if) the store (?:refuses|fails|does not answer))\b/i, why: "off kept over a /clear without the store" },
  { re: /\btimer stops only when the module is loaded again\b/i, why: "a timer that stops only at a load, which the pages do not say" },
  { re: /\bthe image check\b/i, why: "the image check, under a name CI does not print" },
  { re: /\bthe terminal's bars and (?:its )?`top`/, why: "the line of bars ending with top, which it does not draw" },
  { re: /\bThe same address rules as `otlpEndpoint`/, why: "grafanaUrl under otlpEndpoint's loopback rule" },
  { re: /\b(?:streams nothing|no longer streams?)\b/i, why: "Explore's Live as stopped by the tail's limit" },
  { re: /Access-Control-Allow-Origin(?::\s*\*|[^.]*`\*`)/, why: "Prometheus sending *, where it sent the Origin back" },
  { re: /github\.com\/ymur-dev\/skyggn/, why: "the repository under the author's handle" },
  { re: /\bit has not been seen in either form\b/, why: "the pane's picture as never seen in the Desktop app" },
  { re: /Each command reads its word with any case\. A word it does not take gets one line/, why: "the commands' word rule said again under the README's table" },
  { re: /\bstays? loaded\b/i, why: "setup's no as keeping the other copy loaded, which it does not see" },
  { re: /\b(?:loaded|loads?) (?:in (?:its|this folder's) place|another (?:copy of )?skyggn)\b|\b(?:another (?:copy|skyggn)|the other copy)\b[^.;:]*\b(?:is|are|still|remains?|left) loaded\b|\b(?:another (?:copy(?: of skyggn)?|skyggn)|the other copy) (?:still )?loaded\b|\b(?:is|are|still|remains?|left) loaded\b[^.;:]*\b(?:another (?:copy|skyggn)|the other copy)\b/i, why: "another copy as loaded, where setup and doctor say the settings name it" },
]
function saidWrong(docs, says = SAYS, notSaid = NOT_SAID) {
  const flat = Object.fromEntries(Object.entries(docs).map(([f, text]) => [f, text.replace(/\s+/g, ' ')]))
  const out = says.filter(s => !(flat[s.file] ?? '').includes(s.says)).map(s => `${s.file} does not say ${s.why}`)
  for (const [f, text] of Object.entries(flat)) for (const n of notSaid) if (n.re.test(text)) out.push(`${f}: ${n.why}`)
  return out
}

test('where it has run, what a check rests on and what Claude Code\'s pages say are said in their bounded words, and the wider claims are refused', () => {
  const docs = allDocs()
  for (const f of ['README.md', 'CLAUDE.md', RUNBOOK, 'docs/agents/testing.md', 'docs/agents/collector.md']) assert.ok(f in docs, f)
  assert.ok(REMOVES.startsWith('removes the developer-set keys'), REMOVES)
  assert.deepEqual(saidWrong(docs), [])
  // planted: each sentence gone, and each wider claim put back in the file it was in
  for (const s of SAYS) assert.deepEqual(saidWrong({ ...docs, [s.file]: docs[s.file].replace(/\s+/g, ' ').replace(s.says, '') }, [s], []), [`${s.file} does not say ${s.why}`], s.says)
  const back = [
    ['docs/grafana.md', 'anything else (a second line, a `Basic …` header, the id) is refused'], ['docs/agents/collector.md', 'so a line pasted with it never reaches the shell (`more` refuses it)'],
    ['docs/grafana.md', 'a local app that needs no account or network access'], ['docs/grafana.md', 'makes it remove the ones set elsewhere at startup'],
    ['docs/grafana.md', 'It all runs in a terminal on Ubuntu or macOS.'], ['docs/what-leaves.md', 'and the remote reads no false reset (a spec).'], ['docs/grafana.md', 'and the remote sees no false reset.'],
    ['README.md', 'only the groups you pick, never who you are.'], ['docs/grafana.md', 'Who you are never goes, in any group.'], ['docs/grafana.md', '(`user`, `enduser_id`), wherever it sits, so a key'],
    ['docs/grafana.md', 'in every target of both dashboards.'], ['docs/grafana.md', 'Its guards, off by default, check a tool call.'],
    ['docs/grafana.md', 'Every target of both dashboards answered.'], ['docs/grafana.md', 'The run compared every query of both dashboards.'],
    ['docs/grafana.md', 'Its guards are off by default.'], ['docs/grafana.md', 'Off by default, its Guards check a tool call.'], ['docs/grafana.md', 'The guards (off by default) check a tool call.'],
    ['docs/grafana.md', 'The guards in its config.toml are off by default.'], ['docs/grafana.md', 'Its guards (e.g. a pattern) are off by default.'],
    ['CLAUDE.md', "recipes, each but the newer SDK's run, with what each check says."], ['docs/development.md', '(LICENSE, no other license named)'],
    ['docs/development.md', 'The stack has run on Ubuntu alone, natively and under Docker Desktop.'], ['docs/development.md', 'Go 1.26 (tested with 1.26.10 on Ubuntu)'], ['docs/grafana.md', 'That check is proven on Ubuntu and in the Linux side on Windows.'],
    [RUNBOOK, '`/status` in Claude Code names the one in force on its `Setting sources` line'], ['docs/grafana.md', 'with Docker, and natively if there is no `docker` command.'],
    ['docs/agents/testing.md', 'a form outside skyggn or a key an older version stored, each on its list'],
    ['docs/what-leaves.md', 'a series the remote already holds from a copy sent without the grid can read one more reset, once'],
    ["README.md", "Mods are early access, so events and methods can change between releases."],
    ["README.md", "Mods are still Early-Access, so events and methods can change between releases."],
    ["README.md", "A new thread starts on, and a `/clear` keeps it off."],
    ["docs/guide.md", "After a `/clear` the conversation stays off: its entry follows the session's new id."],
    ["docs/guide.md", "A `/branch` or a reset keeps the thread's presses, even where the store fails."],
    ["docs/agents/engine.md", "by those pages a timer stops only when the module is loaded again, so the poller goes on."],
    ["README.md", "The hologram of the mixed demo, as the image check draws it."],
    ["docs/guide.md", "the terminal's bars and its `top` leave cache reads out."],
    ["docs/guide.md", "The same address rules as `otlpEndpoint`; empty gives no link."],
    ["docs/grafana.md", "so Explore's **Live** button streams nothing."],
    ["docs/grafana.md", "Prometheus answers any origin with `Access-Control-Allow-Origin: *`."],
    ["README.md", "git clone https://github.com/ymur-dev/skyggn ~/tools/skyggn"],
    ["README.md", "it has not been seen in either form, and the phone and the editor have not been looked at."],
    ["README.md", "Each command reads its word with any case. A word it does not take gets one line, and nothing else happens."],
    [RUNBOOK, "A no keeps the other copy, and setup says it stays loaded."],
    [RUNBOOK, "the mod not loaded, another copy loaded in its place, or no Claude Code here yet."],
    [RUNBOOK, "`one copy at a time`: another skyggn is loaded there"],
    [RUNBOOK, "It exits 1 where the settings have another skyggn loaded."],
    ["README.md", "A no at setup leaves the other copy still loaded."],
    [RUNBOOK, "Setup's last line says the mod is still loaded from another copy."],
  ]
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

// --- what start decides, in its table ---

// The table's rows in docs/grafana.md, each its two cells, under the line that says the first that applies wins.
function startRows(text) {
  const at = text.indexOf('`start` brings the stack up the first way that applies, in this order:')
  if (at < 0) return null
  const lines = text.slice(at).split('\n').slice(1)
  const first = lines.findIndex(l => l.startsWith('|'))
  if (first < 0) return null
  const table = lines.slice(first, first + lines.slice(first).findIndex(l => !l.startsWith('|')))
  return table.slice(2).map(row => row.split('|').slice(1, -1).map(c => c.trim()))
}
// Each row as startWay reads it: the case it is (`when`, over startWay's facts) and what start then does (`gives`:
// the way, or the stop it names). The first row whose case holds is the one that decides, as in the table.
const ok = f => f.verdict?.ok === true
const START_ROWS = [
  { cells: ['`--native` is given', 'natively on Linux x86_64; elsewhere it stops, saying to leave out `--native` to use Docker'], when: f => f.native, gives: f => (f.nativeHere ? ['native'] : ['native', 'native-only']) },
  { cells: ['`--docker` is given', 'with Docker; while Docker does not answer, it stops, saying why'], when: f => f.docker, gives: f => (ok(f) ? ['docker'] : ['docker', 'docker']) },
  { cells: ['its native stack is partly up', 'natively, to finish it'], when: f => f.ours > 0, gives: () => ['native'] },
  { cells: ['it keeps `"way": "docker"` in `~/.config/skyggn/grafana.json`, the way it last ran', 'with Docker; while Docker does not answer, it stops, saying so and, on Linux x86_64, that `start --native` runs the native stack with its own data'], when: f => f.saved === 'docker', gives: f => (ok(f) ? ['docker'] : ['docker', 'docker']) },
  { cells: ['it keeps `"way": "native"`, on Linux x86_64', 'natively'], when: f => f.saved === 'native' && f.nativeHere, gives: () => ['native'] },
  { cells: ["no way is kept, the data folder holds the native stores' data on Linux x86_64, this command's Docker volumes are there, and Docker answers", 'neither: it stops, naming `start --native` and `start --docker`'], when: f => f.saved === undefined && f.nativeHere && f.nativeData && f.volumes === true && ok(f), gives: () => [null, 'both'] },
  { cells: ["no way is kept, and the data folder holds the native stores' data on Linux x86_64", 'natively'], when: f => f.saved === undefined && f.nativeHere && f.nativeData, gives: () => ['native'] },
  { cells: ["no way is kept, this command's Docker volumes are there, and Docker answers", 'with Docker'], when: f => f.saved === undefined && f.volumes === true && ok(f), gives: () => ['docker'] },
  { cells: ['no way is kept, on Linux x86_64, and a `docker` command is there and does not answer', 'neither: it stops, saying what gets Docker answering and that `start --native` runs the stack natively (which is then remembered)'], when: f => f.saved === undefined && f.nativeHere && !ok(f) && f.verdict?.kind !== 'absent', gives: () => [null, 'docker'] },
  { cells: ['Docker answers', 'with Docker'], when: ok, gives: () => ['docker'] },
  { cells: ['there is no `docker` command, on Linux x86_64', 'natively'], when: f => f.nativeHere && f.verdict?.kind === 'absent', gives: () => ['native'] },
  { cells: ['none of these', 'neither: it stops, saying why Docker does not answer, that the native stack runs on Linux x86_64 only, and what gets Docker answering'], when: () => true, gives: () => ['docker', 'none'] },
]
// Every set of facts startWay reads, as start gathers them: the volumes asked only where the answer turns on them.
function* startFacts() {
  for (const native of [false, true]) for (const docker of [false, true]) for (const ours of [0, 2]) for (const saved of [undefined, 'native', 'docker'])
    for (const nativeHere of [false, true]) for (const nativeData of [false, true]) for (const verdict of [{ ok: true }, { ok: false, kind: 'down' }, { ok: false, kind: 'absent' }])
      for (const volumes of [true, false]) {
        const f = { native, docker, ours, saved, nativeHere, nativeData, verdict }
        if (wayNeedsVolumes(f)) f.volumes = volumes
        else if (!volumes) continue
        yield f
      }
}
// Where the table and startWay part: the rows' words against START_ROWS in order, and for every set of facts the
// first row whose case holds against what startWay decides.
function startTableWrong(text, rows = START_ROWS, decide = startWay) {
  const got = startRows(text)
  if (!got) return ['docs/grafana.md: no table of what start decides']
  const out = []
  const want = rows.map(r => r.cells)
  for (let i = 0; i < Math.max(got.length, want.length); i++) {
    if (JSON.stringify(got[i]) !== JSON.stringify(want[i])) out.push(`row ${i + 1}: ${got[i] ? got[i].join(' | ') : 'none'}, where the code's order has ${want[i] ? want[i].join(' | ') : 'none'}`)
  }
  for (const f of startFacts()) {
    const row = rows.find(r => r.when(f))
    const j = decide(f)
    const said = row.gives(f)
    if (j.way !== said[0] || (j.stop ?? undefined) !== said[1]) { out.push(`${JSON.stringify(f)}: the table's row "${row.cells[0]}" says ${said.join(', ')}, start decides ${j.way}, ${j.stop ?? 'no stop'}`); break }
  }
  return out
}

test('the table of what start decides has a row for each case in the order the code decides it, and each row says what start then does', () => {
  const text = read('docs/grafana.md')
  assert.deepEqual(startTableWrong(text), [])
  const both = `| ${START_ROWS[5].cells.join(' | ')} |\n`
  const native = `| ${START_ROWS[6].cells.join(' | ')} |\n`
  // planted: the both row gone, the native data row put above it, a row's words changed
  assert.deepEqual(startTableWrong(swap(text, both, '')).length > 0, true)
  assert.match(startTableWrong(swap(text, both + native, native + both))[0], /^row 6: no way is kept, and the data folder/)
  assert.match(startTableWrong(swap(text, '| Docker answers | with Docker |', '| Docker answers | natively |'))[0], /^row 10: /)
  // planted: the rows' cases in another order, or a row that says another way, against startWay itself
  const swapped = [...START_ROWS]
  ;[swapped[5], swapped[6]] = [swapped[6], swapped[5]]
  assert.match(startTableWrong(swap(text, both + native, native + both), swapped).join(), /says native, start decides null, both/)
  assert.match(startTableWrong(text, START_ROWS, f => (f.ours > 0 ? { way: 'docker', by: 'partly up' } : startWay(f))).join(), /partly up" says native, start decides docker/)
  // valid: the cells written with more room around them, and the table's separator aligned
  assert.deepEqual(startTableWrong(swap(text, '| Docker answers | with Docker |', '|  Docker answers  |   with Docker |')), [])
  assert.deepEqual(startTableWrong(swap(text, '| When | The way |\n|---|---|', '| When | The way |\n|:---|:---|')), [])
})

// --- the specs that need more than Node ---

// The specs that draw with the DejaVu fonts: those that take the image check's library, or render through the look
// kit's renderers or resvg itself. `specs`: each spec's path and its text.
const DRAWS = /\.\.\/lib\/visual\.mjs|\brenderPng\b|\brenderWindow\b|\bnew Resvg\b/
function fontSpecsWrong(text, specs) {
  const section = sectionOf(text, /^## With Node alone$/) ?? ''
  const first = section.split('\n').find(l => l.trim()) ?? ''
  const named = new Set([...first.matchAll(/`(scripts\/specs\/[\w.-]+\.spec\.mjs)`/g)].map(m => m[1]))
  const drawing = Object.entries(specs).filter(([, src]) => DRAWS.test(src)).map(([f]) => f)
  const out = drawing.filter(f => !named.has(f)).map(f => `${f} draws with the fonts, and With Node alone does not name it`)
  for (const f of named) if (!drawing.includes(f)) out.push(`${f} is named as needing the fonts, and draws nothing with them`)
  if (!/`scripts\/specs\/visual\.spec\.mjs` needs the DejaVu fonts too, at their path in \[What it needs\]\(#what-it-needs\)/.test(first)) out.push('With Node alone does not say the fonts at their path')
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
  assert.deepEqual(plant('docs/grafana.md', 'scripts/specs/docs.spec.mjs scripts/specs/dashboard-files.spec.mjs', 'scripts/specs/docs.spec.mjs scripts/specs/made-up-check.spec.mjs scripts/specs/dashboard-files.spec.mjs'), ['docs/grafana.md: scripts/specs/made-up-check.spec.mjs is not there'])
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
  // presence: the guide's and the agents' pages are read, name by name
  const seen = []
  testsNamedWrong(docs, name => { seen.push(name); return true })
  assert.ok(seen.length > 20, `${seen.length} test names read`)
  for (const name of ['backdrop-set', 'off-theme', 'rows-picture']) assert.ok(seen.includes(name), name)
  const plant = (file, from, to) => testsNamedWrong(with1(docs, file, t => swap(t, from, to)))
  // planted: a name that is not there, last of two in the guide, and alone in the agents' pages
  assert.deepEqual(plant('docs/guide.md', '`off-theme`)', '`off-themes`)'), ['docs/guide.md: test off-themes is not in tests/'])
  assert.deepEqual(testsNamedWrong({ 'docs/agents/x.md': 'Held by tests `pane`, `made-up-check` or `band`.\n' }), ['docs/agents/x.md: test made-up-check is not in tests/'])
  // valid: a spec's name after another word, and a code span after the name that is no test
  assert.deepEqual(testsNamedWrong({ 'docs/x.md': 'The spec `made-up-check` runs; test `still` over `madeUpLayers`.\n' }), [])
})

// --- what it can reach, the ports, and what doctor prints of a remote ---

// The README's bullets under "What it can reach", each with the call types or events it says, and the call types
// no bullet says, each with why it reaches nothing outside Claude Code. A call type of tests/allowed-calls.txt in
// neither fails, so a new one is said or placed here.
const REACH = [
  { says: "It hears each prompt, tool call, agent start and turn, and keeps what it shows in the session's state.", calls: ['$.state.get', '$.state.set'], hooks: ['prompt.submit', 'tool.call', 'agent.spawn', 'turn.step', 'turn.complete'] },
  { says: 'It sends to one address, `otlpEndpoint`', calls: ['$.http.fetch'], hooks: [] },
  { says: 'It calls one tool, `TaskStop`, when you press **yes, stop**.', calls: ['$.tool.call'], hooks: [] },
  { says: 'It sends one kind of message: the one you type to an agent.', calls: ['$.session.send'], hooks: [] },
  { says: "It writes one file: Claude Code's plugin store", calls: ['$.store.get', '$.store.set'], hooks: [] },
]
const NO_REACH = {
  '$.agent.list': "reads the session's agents", '$.clock.every': 'the poller', '$.clock.now': 'the time', '$.command.register': 'its commands',
  '$.session.id': "the session's id", '$.session.root': "the session's folder", '$.session.usage': "the session's figures",
  '$.theme.clear': "Claude Code's theme, the backdrop", '$.theme.set': "Claude Code's theme, the backdrop",
  '$.ui.invalidate': 'a redraw', '$.ui.open': 'the pane', '$.ui.resolve': 'a confirmation', '$.ui.toast': 'a toast', '$.ui.view': 'what is drawn',
}
const COUNT = ['none', 'one', 'two', 'three']
// `calls` and `hooks`: the two lists' lines; `sources`: the hooks' files by name; `readme`: the README.
function reachWrong(readme, calls, hooks, sources) {
  const out = []
  const section = (sectionOf(readme, /^## What it can reach, and how to check$/) ?? '').replace(/\s+/g, ' ')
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
  if (!section.includes(`It calls ${COUNT[tools.length] ?? tools.length} tool${tools.length === 1 ? '' : 's'}, ${tools.map(x => `\`${x}\``).join(', ')}`)) out.push(`the tools bullet does not name ${tools.join(', ')}`)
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
  const section = sectionOf(readme, /^## What it can reach, and how to check$/)
  const bullets = section.split('\n').filter(l => l.startsWith('- '))
  assert.deepEqual(reachWrong(swap(readme, bullets.join('\n'), [...bullets].reverse().join('\n')), calls, hooks, src), [])
  assert.deepEqual(withSrc('acts.ts', '// the stop calls TaskStop through $.tool.call, in changes.ts'), [])
})

// SECURITY.md's table of what the stack listens on: each row's ports, what listens, and whether Docker publishes
// them. Every port of PORTS and Alloy's own is in one row, by its base, under the service's name; a row that says
// "natively only" holds the ports no compose file publishes, and every other row's ports are published on
// 127.0.0.1 alone, each by its own variable.
const SERVICE_WORDS = { grafana: 'Grafana', otelcol: 'collector', prometheus: 'Prometheus', loki: 'Loki', tempo: 'Tempo' }
function portsWrong(security, compose) {
  const section = sectionOf(security, /^## Listeners$/) ?? ''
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
      const nativeOnly = /^natively only\b/.test(what)
      if (published === nativeOnly) out.push(`SECURITY.md: ${p} ${published ? 'is published under Docker, and its row says natively only' : 'is not published under Docker, and its row does not say natively only'}`)
      if (!/^`127\.0\.0\.1` alone\b/.test(guard)) out.push(`SECURITY.md: ${p}'s row does not say 127.0.0.1 alone`)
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
  assert.ok(readme.includes('doctor prints none of a remote\'s address, id or label'))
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

// "early access" in a shipped page or in scripts/ci.sh's comments, read case-blind, as the Markdown is.
test('no shipped page and no line of scripts/ci.sh calls mods early access, in any case', () => {
  const rule = NOT_SAID.find(n => /early/.test(n.re.source))
  assert.ok(rule.re.flags.includes('i'))
  const ci = read('scripts/ci.sh')
  assert.deepEqual(saidWrong({ ...allDocs(), 'scripts/ci.sh': ci }, [], [rule]), [])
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
  const row = guide.split('\n').find(l => l.startsWith('| `otlpEndpoint` |')) ?? ''
  const m = row.match(/`(http[^`]+)` counts, and `(http[^`]+)` does not/)
  if (!m) return ['the otlpEndpoint row gives no address that counts and one that does not']
  return [judge(m[1]) ? null : `${m[1]} does not count`, judge(m[2]) ? `${m[2]} counts` : null].filter(Boolean)
}

test('the guide\'s otlpEndpoint row gives an http address that counts and one that does not, each as endpointOf judges it', () => {
  const guide = read('docs/guide.md')
  assert.deepEqual(endpointExamplesWrong(guide), [])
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
  const pairs = [...text.matchAll(/`(https?:\/\/[^`\s]+@[^`\s]+)` (?:shows )?as `([^`]+)`/g)].map(m => [m[1], m[2]])
  const neither = [...text.matchAll(/`(https?:\/\/[^`\s]+)` and `(https?:\/\/[^`\s]+)` count for neither/g)].flatMap(m => [m[1], m[2]])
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
// and how a name or password writes the characters they refuse: each row says each, and its option's reading
// (endpointOf, grafanaOf) refuses each form and takes the written one.
const GUIDE_REFUSED = [
  ['`#`, `\\` or any character', 'https://user:pa\\ss@otel.example.com'],
  ['or an `@` after its first `/` past `//`', 'https://user:pa/ss@otel.example.com'],
  ['or one a URL parser cannot read, such as one with a port past 65535', 'https://otel.example.com:99999'],
]
const GUIDE_ENCODED = ['write a `/`, `\\` or `@` in a name or password as `%2F`, `%5C` or `%40`', 'https://user:p%2Fa%5Cs%40s@otel.example.com']
function refusedWrong(guide, readers = { otlpEndpoint: endpointOf, grafanaUrl: grafanaOf }) {
  const out = []
  for (const [option, reader] of Object.entries(readers)) {
    const row = guide.split('\n').find(l => l.startsWith(`| \`${option}\` |`)) ?? ''
    for (const [words, address] of GUIDE_REFUSED) {
      if (!row.includes(words)) out.push(`the ${option} row does not say ${words}`)
      if (reader(address)) out.push(`${option} takes ${address}`)
    }
    if (!row.includes(GUIDE_ENCODED[0])) out.push(`the ${option} row does not say how a name or password writes / \\ @`)
    if (!reader(GUIDE_ENCODED[1])) out.push(`${option} refuses ${GUIDE_ENCODED[1]}`)
  }
  return out
}

test('the guide\'s otlpEndpoint and grafanaUrl rows each name the forms the mod refuses, and how a name or password writes them, as endpointOf and grafanaOf read them', () => {
  const guide = read('docs/guide.md')
  assert.deepEqual(refusedWrong(guide), [])
  // planted: each form gone from one row, the encoding gone, a reader that takes a backslash, and one that parses nothing
  const grafanaRow = guide.split('\n').find(l => l.startsWith('| `grafanaUrl` |'))
  assert.deepEqual(refusedWrong(guide.replace(grafanaRow, grafanaRow.replace('`#`, `\\` or any', '`#` or any'))), ['the grafanaUrl row does not say `#`, `\\` or any character'])
  assert.deepEqual(refusedWrong(guide.replace(grafanaRow, grafanaRow.replace(', or an `@` after its first `/` past `//`', ''))), ['the grafanaUrl row does not say or an `@` after its first `/` past `//`'])
  assert.deepEqual(refusedWrong(guide.replace(grafanaRow, grafanaRow.replace(', or one a URL parser cannot read, such as one with a port past 65535', ''))), ['the grafanaUrl row does not say or one a URL parser cannot read, such as one with a port past 65535'])
  assert.deepEqual(refusedWrong(guide.replace('as `%2F`, `%5C` or `%40`', 'as `%2F` or `%40`')), ['the otlpEndpoint row does not say how a name or password writes / \\ @'])
  assert.deepEqual(refusedWrong(guide, { grafanaUrl: a => (a.includes('\\') ? a : grafanaOf(a)) }), ['grafanaUrl takes https://user:pa\\ss@otel.example.com'])
  assert.deepEqual(refusedWrong(guide, { grafanaUrl: a => (/^https?:\/\/[^/?#\\\s]+$/.test(a) ? a : '') }), ['grafanaUrl takes https://otel.example.com:99999'])
  // valid: the rows in another order, and a reader that refuses more than these
  assert.deepEqual(refusedWrong(guide.split('\n').reverse().join('\n')), [])
  assert.deepEqual(refusedWrong(guide, { grafanaUrl: a => (a.includes('127.0.0.2') ? '' : grafanaOf(a)) }), [])
})

// SECURITY.md's outbound list, held to the code: every road it names, gcx's telemetry and update check off wherever
// a command runs gcx, and the usage report off in Loki's and Tempo's configs and in Alloy's arguments, native and Docker.
const OUTBOUND = ['**The mod**', '**The stack\'s command** downloads', 'Docker pulls the images', '**Forwarding**, only with `start --to`', '**gcx**, only with `cloud learn <context>`', 'doctor runs gcx', '**Grafana**', '**Loki, Tempo and Alloy**']
function outboundWrong(security, code) {
  const list = sectionOf(security, /^## Outbound connections$/) ?? ''
  const out = OUTBOUND.filter(road => !list.includes(road)).map(road => `the outbound list does not name ${road}`)
  for (const [who, env] of [['cloud learn', code.gcxSet], ['doctor', code.doctorEnv]]) {
    if (env.GCX_TELEMETRY !== 'disabled' || env.GCX_NO_UPDATE_NOTIFIER !== '1') out.push(`${who}'s gcx runs with its telemetry or update check on`)
  }
  if (!/^analytics:\n\s+reporting_enabled: false$/m.test(code.loki)) out.push('loki.yaml leaves the usage report on')
  if (!/^usage_report:\n\s+reporting_enabled: false$/m.test(code.tempo)) out.push('tempo.yaml leaves the usage report on')
  if (!code.alloyArgs.includes('--disable-reporting') || !/^\s+- --disable-reporting$/m.test(code.compose)) out.push('Alloy runs with its usage report on')
  return out
}

// Every call in scripts/ (the specs, fixtures and probes left out) that fetches or starts another program: a `fetch(`,
// and a call of what a file takes from child_process, or of child.mjs's `run`, each found by its file and a piece of
// its line, with how many lines there hold that piece. Each is held to where it reaches: this computer (an address on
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
  { file: 'scripts/grafana-alloy-check.mjs', has: "spawnSync('node', [COMMAND", to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: "spawnSync(CLAUDE, ['--version']", to: [HERE] },
  // getJson, each address it is given on 127.0.0.1
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(url, { ...init', to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(`http://127.0.0.1:', n: 3, to: [HERE] },
  { file: 'scripts/grafana-alloy-check.mjs', has: 'fetch(`${GRAFANA}', to: [HERE] },
  // the check's own Alloy, forwarding to its own made-up remote
  { file: 'scripts/grafana-alloy-check.mjs', has: 'spawn(o.bin, o.args', to: [ROAD_STORES, ROAD_FORWARD] },
  { file: 'scripts/grafana-check.mjs', has: "spawnSync('node', [join(ROOT, 'scripts/grafana.mjs')", n: 2, to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: 'fetch(`${GRAFANA}', n: 4, to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: "spawnSync('tmux'", to: [HERE] },
  // get, each address it is given on 127.0.0.1
  { file: 'scripts/grafana-check.mjs', has: 'fetch(url, { signal', to: [HERE] },
  { file: 'scripts/grafana-check.mjs', has: 'fetch(`http://127.0.0.1:', n: 2, to: [HERE] },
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
  { file: 'scripts/grafana.mjs', has: "spawnSync('docker'", n: 8, to: [HERE] },
  // the stack under Docker: a first run pulls the images
  { file: 'scripts/grafana.mjs', has: "spawn('docker', ['compose', ...composeArgs(), 'up', '-d']", to: [ROAD_PULL, ROAD_GRAFANA, ROAD_STORES, ROAD_FORWARD] },
  { file: 'scripts/grafana.mjs', has: 'fetch(`${otlp}', n: 2, to: [HERE] },
  { file: 'scripts/grafana.mjs', has: 'fetch(askUrl(', to: [HERE] },
  { file: 'scripts/grafana.mjs', has: "spawn('gcx'", to: [ROAD_GCX] },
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
const scriptFiles = () => readdirSync(join(ROOT, 'scripts'), { recursive: true }).map(f => `scripts/${f.split('\\').join('/')}`).filter(f => !/^scripts\/(?:specs|fixtures|probes)\//.test(f)).sort()
// Each line of `texts` that fetches or starts a program, comment lines left out.
function callSites(texts) {
  const sites = []
  for (const [file, text] of Object.entries(texts)) {
    const names = new Set()
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"](?:node:)?child_process['"]/g)) for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/).pop(); if (name) names.add(name) }
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]\.{1,2}\/(?:lib\/)?child\.mjs['"]/g)) for (const part of m[1].split(',')) { const [name, as] = part.trim().split(/\s+as\s+/); if (name === 'run') names.add(as ?? name) }
    const spaces = [...text.matchAll(/import\s+(?:\*\s+as\s+)?(\w+)\s+from\s*['"](?:node:)?child_process['"]|(\w+)\s*=\s*(?:await\s+import|require)\(\s*['"](?:node:)?child_process['"]\s*\)/g)].map(m => m[1] ?? m[2])
    const call = new RegExp(`(?<![\\w$.])(?:globalThis\\.)?fetch\\s*(?:\\?\\.)?\\(${names.size ? `|(?<![\\w$.])(?:${[...names].join('|')})\\s*(?:\\?\\.)?\\(` : ''}|\\b(?:${[...spaces, 'io'].join('|')})\\.(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork|run)\\s*(?:\\?\\.)?\\(`)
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
const GRAFANA_OFF = [
  ['analytics', 'reporting_enabled = false', 'sends no usage report'],
  ['analytics', 'check_for_updates = false', 'checks for no update of itself'],
  ['analytics', 'check_for_plugin_updates = false', 'or its plugins'],
  ['news', 'news_feed_enabled = false', 'fetches no news feed'],
  ['security', 'disable_gravatar = true', 'no Gravatar picture'],
  ['plugins', 'preinstall_disabled = true', 'no plugin'],
  ['plugins', 'plugin_admin_enabled = false', 'no plugin'],
  ['plugins', 'public_key_retrieval_disabled = true', "no plugin's signing key"],
  ['snapshots', 'external_enabled = false', 'publishes no snapshot outside this machine (none goes to snapshots.raintank.io)'],
  ['cloud_migration', 'enabled = false', 'offers no migration to Grafana Cloud'],
  ['unified_alerting', 'enabled = false', 'sends no alert'],
  ['alerting', 'enabled = false', 'sends no alert'],
]
// The roads of Grafana's that grafana.ini does not turn off, each in the words SECURITY.md's Grafana item says it in,
// with where that is from.
const GRAFANA_OPEN = [
  "Three of its roads are not turned off there (from Grafana 13.3.1's `defaults.ini` and Grafana's docs, not seen on a running Grafana)",
  "a geomap panel's base map, which the browser fetches from CARTO unless the panel names another (none of skyggn's dashboards holds a geomap panel)",
  'the import of a dashboard from grafana.com by its id, which an Editor can start',
  'Git Sync (`[provisioning]`), on by default',
]
const GRAFANA_NOT_ROADS = [
  ['analytics', 'feedback_links_enabled = false', 'links in its menus, which open nothing by themselves'],
  ['auth', 'disable_login_form = true', 'no login'],
  ['auth', 'disable_signout_menu = true', 'no login'],
  ['auth.anonymous', 'hide_version = false', 'the version shown'],
  ['auth.basic', 'enabled = false', 'no login'],
  ['users', 'allow_sign_up = false', 'no login'],
  ['public_dashboards', 'enabled = false', 'a public link to this Grafana, which listens on 127.0.0.1 alone'],
]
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
  const item = itemsOf(sectionOf(security, /^## Outbound connections$/) ?? '').find(i => i.startsWith('- **Grafana**')) ?? ''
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
  const fetchesSh = text => text.split('\n').filter(l => !/^\s*#/.test(l) && /\b(?:curl|wget|ssh|scp|rsync|npx|npm (?:install|i|ci)|git (?:clone|fetch|pull|push)|go (?:get|install|mod download))\b/.test(l))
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
  assert.deepEqual(callsWrong(at('scripts/grafana.mjs', "const again = spawn('gcx', ['version'])")), ["scripts/grafana.mjs: 2 lines hold spawn('gcx', and 1 are listed"])
  assert.deepEqual(callsWrong(texts, CALLS.map(c => (c.has === "spawn('gcx'" ? { ...c, to: ['**gcx**'] } : c))), ["scripts/grafana.mjs: spawn('gcx' goes to **gcx**, which the outbound list does not name"])
  assert.deepEqual(fetchesSh("set -e\ncurl -fsS https://example.com/x.tgz -o x.tgz\n"), ['curl -fsS https://example.com/x.tgz -o x.tgz'])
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
  // planted: a road not turned off gone, and the three said without where that is from
  assert.deepEqual(grafanaRoadsWrong(security.replace('Git Sync (`[provisioning]`), on by default', 'Git Sync'), ini), ["SECURITY.md's Grafana item does not say Git Sync (`[provisioning]`), on by default"])
  assert.deepEqual(grafanaRoadsWrong(security.replace(" (from Grafana 13.3.1's `defaults.ini` and Grafana's docs, not seen on a running Grafana)", ''), ini), [`SECURITY.md's Grafana item does not say ${GRAFANA_OPEN[0]}`])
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
  // planted: the gcx bullet gone, gcx's telemetry on for cloud learn and for doctor, each usage report on
  assert.deepEqual(outboundWrong(security.replace('**gcx**, only with `cloud learn <context>`', '**gcx**'), code), ['the outbound list does not name **gcx**, only with `cloud learn <context>`'])
  assert.deepEqual(outboundWrong(security, { ...code, gcxSet: { ...GCX_SET, GCX_TELEMETRY: 'enabled' } }), ["cloud learn's gcx runs with its telemetry or update check on"])
  assert.deepEqual(outboundWrong(security, { ...code, doctorEnv: { ...code.doctorEnv, GCX_NO_UPDATE_NOTIFIER: undefined } }), ["doctor's gcx runs with its telemetry or update check on"])
  assert.deepEqual(outboundWrong(security, { ...code, loki: code.loki.replace('reporting_enabled: false', 'reporting_enabled: true') }), ['loki.yaml leaves the usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, tempo: code.tempo.replace('reporting_enabled: false', 'reporting_enabled: true') }), ['tempo.yaml leaves the usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, alloyArgs: code.alloyArgs.filter(a => a !== '--disable-reporting') }), ['Alloy runs with its usage report on'])
  assert.deepEqual(outboundWrong(security, { ...code, compose: code.compose.replace('- --disable-reporting', '- --stability.level=generally-available') }), ['Alloy runs with its usage report on'])
  // valid: the list in another order
  const items = itemsOf(sectionOf(security, /^## Outbound connections$/))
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
function ciTableWrong(dev, ci) {
  const rows = new Set(dev.split('\n').filter(l => /^\| [^|]+ \| /.test(l)).map(ciCell))
  // a comment line, and a comment after code, are not read
  const code = ci.split('\n').map(bashCode).join('\n')
  const named = [...new Set([...code.matchAll(/\bstage\s+(?:'([^']+)'|"([^"$]+)"|([a-z][\w-]*))\s/g)].map(m => m[1] ?? m[2] ?? m[3]))]
  return named.filter(s => !rows.has(s))
}

test('the page on development has a row in CI\'s table for each stage scripts/ci.sh names', () => {
  const dev = read('docs/development.md')
  const ci = read('scripts/ci.sh')
  assert.deepEqual(ciTableWrong(dev, ci), [])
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
