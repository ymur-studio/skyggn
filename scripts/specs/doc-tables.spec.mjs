// The tables the pages hold that are made from the code (scripts/lib/doc-tables.mjs, written by
// scripts/doc-tables.mjs): each block a page holds is what the generator makes of the code, byte for
// byte; the generator writes only between the markers and, run again, changes nothing; a block gone
// stale, a marker without its pair and a name no block has each fail, naming the page; and each
// block's Markdown is what its code or data says. The block reach-levels also gives the two pictures of
// the levels, each held byte for byte, each figure in them read from its file, and their ink legible.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { BLOCKS, blocksWrong, filesOf, filesWrong, fill, madeOf, markersOf, pagesOf } from '../lib/doc-tables.mjs'
import * as commands from '../lib/doc-tables/commands.mjs'
import * as gcxVariables from '../lib/doc-tables/gcx-variables.mjs'
import * as reach from '../lib/doc-tables/reach-levels.mjs'
import * as settings from '../lib/doc-tables/settings.mjs'
import { GCX_VARIABLES, GRAFANA_OVERRIDES } from '../lib/grafana-cloud.mjs'
import { commands as nativePlan } from '../lib/grafana.mjs'
import { RESTS } from './docs-pins/readme.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const PAGES = Object.fromEntries(pagesOf(ROOT).map(p => [p, read(p)]))
const MADE = madeOf(ROOT)
const CLI = join(ROOT, 'scripts', 'doc-tables.mjs')
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' })
// A page holding one block, between hand-written lines, its inside as given.
const holding = (name, inside) => `# A page\n\nWords before.\n\n<!-- doc-tables:${name} -->\n${inside}\n<!-- /doc-tables:${name} -->\n\nWords after.\n`
const blockOf = name => `\n${MADE[name]}\n`
// One planted change, which must find its text exactly once.
const swap = (text, from, to) => {
  assert.equal(text.split(from).length, 2, `the plant's text is not there once: ${from}`)
  return text.replace(from, () => to)
}
const staleIn = name => `README.md: the block ${name} is not what node scripts/doc-tables.mjs makes of the code`

test('the four blocks are registered, and the pages read are the Markdown that ships', () => {
  assert.deepEqual(Object.keys(BLOCKS), ['commands', 'settings', 'gcx-variables', 'reach-levels'])
  // the README holds the levels' block, and only that block gives whole files: its two pictures
  assert.ok(markersOf(PAGES['README.md']).blocks.some(b => b.name === 'reach-levels'))
  assert.deepEqual(Object.keys(BLOCKS).filter(n => BLOCKS[n].files), ['reach-levels'])
  for (const p of ['README.md', 'SECURITY.md', 'CLAUDE.md', 'docs/guide.md', 'docs/runbook.md', 'docs/grafana.md', 'docs/agents/engine.md']) assert.ok(p in PAGES, p)
  assert.ok(Object.keys(PAGES).every(p => p.endsWith('.md')))
})

test('each block a page holds is what node scripts/doc-tables.mjs makes of the code, byte for byte', () => {
  assert.deepEqual(blocksWrong(PAGES, MADE), [])
  // valid: each block as the generator writes it, in a page of its own
  for (const name of Object.keys(BLOCKS)) assert.deepEqual(blocksWrong({ 'docs/x.md': holding(name, blockOf(name)) }, MADE), [], name)
  // planted: a block changed by hand, one line dropped, a blank line dropped; each names the page and the block
  const stale = `the block commands is not what node scripts/doc-tables.mjs makes of the code`
  assert.deepEqual(blocksWrong({ 'README.md': holding('commands', blockOf('commands').replace('open the pane', 'opens the pane')) }, MADE), [`README.md: ${stale}`])
  assert.deepEqual(blocksWrong({ 'docs/guide.md': holding('settings', blockOf('settings').split('\n').filter(l => !l.startsWith('| `usage` |')).join('\n')) }, MADE), ['docs/guide.md: the block settings is not what node scripts/doc-tables.mjs makes of the code'])
  assert.deepEqual(blocksWrong({ 'README.md': holding('commands', MADE.commands) }, MADE), [`README.md: ${stale}`])
  // planted: a cell of the levels' table changed by hand in the README, and the picture element's alt
  assert.deepEqual(blocksWrong({ 'README.md': swap(PAGES['README.md'], '`stop`; the data stays until you delete it', '`stop`; the data goes') }, MADE), [staleIn('reach-levels')])
  assert.deepEqual(blocksWrong({ 'README.md': swap(PAGES['README.md'], 'alt="Four steps, bottom first', 'alt="Steps, bottom first') }, MADE), [staleIn('reach-levels')])
  // planted: the code changed under the page
  assert.deepEqual(blocksWrong({ 'docs/grafana.md': holding('gcx-variables', blockOf('gcx-variables')) }, { ...MADE, 'gcx-variables': MADE['gcx-variables'].replace('`GCX_CONFIG`', '`GCX_CONFIGS`') }), ['docs/grafana.md: the block gcx-variables is not what node scripts/doc-tables.mjs makes of the code'])
})

test('a start marker without its end, an end without its start, a block twice, a marker it cannot read and an unknown block name each fail, naming the page', () => {
  const page = holding('commands', blockOf('commands'))
  const plant = (from, to) => blocksWrong({ 'README.md': page.replace(from, to) }, MADE)
  assert.deepEqual(plant('<!-- /doc-tables:commands -->\n', ''), ['README.md: line 5: <!-- doc-tables:commands --> has no end'])
  assert.deepEqual(plant('<!-- doc-tables:commands -->\n', ''), [`README.md: line ${page.split('\n').indexOf('<!-- /doc-tables:commands -->')}: <!-- /doc-tables:commands --> ends no block`])
  assert.deepEqual(plant('<!-- /doc-tables:commands -->', '<!-- /doc-tables:settings -->'), [`README.md: line ${page.split('\n').indexOf('<!-- /doc-tables:commands -->') + 1}: <!-- /doc-tables:settings --> ends the block commands`])
  assert.deepEqual(plant('Words after.', '<!-- doc-tables:settings -->'), [`README.md: line ${page.split('\n').indexOf('Words after.') + 1}: <!-- doc-tables:settings --> has no end`])
  assert.deepEqual(blocksWrong({ 'README.md': `${page}${page}` }, MADE), [`README.md: line ${page.split('\n').length + 4}: the block commands a second time`])
  assert.deepEqual(plant('<!-- doc-tables:commands -->', '<!--doc-tables:commands-->'), ['README.md: line 5: a doc-tables marker this cannot read: <!--doc-tables:commands-->', `README.md: line ${page.split('\n').indexOf('<!-- /doc-tables:commands -->') + 1}: <!-- /doc-tables:commands --> ends no block`])
  assert.deepEqual(blocksWrong({ 'docs/guide.md': holding('made-up', '\nx\n') }, MADE), ['docs/guide.md: line 5: no block is named made-up'])
  assert.deepEqual(fill(holding('made-up', '\nx\n'), MADE).wrong, ['line 5: no block is named made-up'])
  // a block that begins before another ends
  assert.deepEqual(plant('Words before.', '<!-- doc-tables:settings -->'), ['README.md: line 3: <!-- doc-tables:settings --> has no end before another block begins'])
  // valid: a marker in the page's code is its text, not a block: in a code fence, in a code span (of one backtick or
  // of two), and on a line indented as code
  assert.deepEqual(blocksWrong({ 'docs/agents/x.md': '```\n<!-- doc-tables:commands -->\n```\n' }, MADE), [])
  assert.deepEqual(markersOf('```md\n<!-- doc-tables:made-up -->\n```\n').blocks, [])
  for (const code of [
    'A block lies between `<!-- doc-tables:NAME -->` and `<!-- /doc-tables:NAME -->`.', '`<!-- doc-tables:commands -->`',
    'Its marker is ``<!-- doc-tables:x --> with a ` in it``.', 'Words.\n\n    <!-- doc-tables:commands -->\n    <!-- /doc-tables:commands -->\n', '\t<!-- doc-tables:commands -->',
  ]) assert.deepEqual([markersOf(code), blocksWrong({ 'docs/agents/testing.md': `${code}\n` }, MADE)], [{ blocks: [], wrong: [] }, []], code)
  // planted: a marker beside a code span, outside it, and a marker indented less than code, are markers this cannot read
  assert.deepEqual(markersOf('See `x` <!--doc-tables:commands-->\n').wrong, ['line 1: a doc-tables marker this cannot read: See `x` <!--doc-tables:commands-->'])
  assert.deepEqual(markersOf('   <!-- doc-tables:commands -->\n').wrong, ['line 1: a doc-tables marker this cannot read: <!-- doc-tables:commands -->'])
})

test('the generator writes between the markers alone, says written then unchanged, writes nothing while a marker is wrong, and refuses another word', () => {
  const dir = mkdtempSync(join(tmpdir(), 'doc-tables-'))
  try {
    // the tree as it is: each page holding a block is written as it stands
    const tree = join(dir, 'tree')
    const first = run('--to', tree)
    assert.equal(first.status, 0, first.stderr)
    const written = [...first.stdout.matchAll(/^(.+): written$/gm)].map(m => m[1])
    for (const file of written) assert.equal(readFileSync(file, 'utf8'), read(file.slice(tree.length + 1)), file)
    if (!written.length) assert.equal(first.stdout, 'no page holds a block\n')
    // the levels' pictures among them, then each file unchanged at a second run
    for (const path of Object.values(reach.PICTURES)) assert.ok(written.includes(join(tree, path)), path)
    const again = run('--to', tree)
    assert.equal(again.status, 0, again.stderr)
    assert.deepEqual([...again.stdout.matchAll(/^(.+): unchanged$/gm)].map(m => m[1]).sort(), [...written].sort())
    // a page with stale blocks: written, the words around them kept; then unchanged, byte for byte
    const to = join(dir, 'pages')
    mkdirSync(join(to, 'docs'), { recursive: true })
    const page = `${holding('settings', '\nstale\n')}\n<!-- doc-tables:gcx-variables -->\n<!-- /doc-tables:gcx-variables -->\nLast words.\n`
    writeFileSync(join(to, 'docs', 'guide.md'), page)
    const once = run('--to', to)
    assert.equal(once.status, 0, once.stderr)
    assert.match(once.stdout, new RegExp(`^${join(to, 'docs', 'guide.md').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: written$`, 'm'))
    const want = page.replace('\nstale\n', blockOf('settings')).replace('<!-- doc-tables:gcx-variables -->\n', `<!-- doc-tables:gcx-variables -->\n${blockOf('gcx-variables')}\n`)
    assert.equal(readFileSync(join(to, 'docs', 'guide.md'), 'utf8'), want)
    const twice = run('--to', to)
    assert.equal(twice.status, 0, twice.stderr)
    assert.match(twice.stdout, /docs\/guide\.md: unchanged$/m)
    assert.doesNotMatch(twice.stdout, /: written$/m)
    assert.equal(readFileSync(join(to, 'docs', 'guide.md'), 'utf8'), want)
    assert.deepEqual(blocksWrong({ 'docs/guide.md': want }, MADE), [])
    // valid: a page that names the markers in its code spans is no page holding a block
    mkdirSync(join(to, 'docs', 'agents'))
    writeFileSync(join(to, 'docs', 'agents', 'testing.md'), 'A block lies between `<!-- doc-tables:NAME -->` and `<!-- /doc-tables:NAME -->`.\n')
    const named = run('--to', to)
    assert.equal(named.status, 0, named.stderr)
    assert.doesNotMatch(named.stdout, /testing\.md/)
    rmSync(join(to, 'docs', 'agents'), { recursive: true })
    // planted: a start marker with no end, and a name no block has: exit 1, the page named, nothing written
    for (const [bad, said] of [[holding('settings', '\nstale\n').replace('<!-- /doc-tables:settings -->\n', ''), 'docs/runbook.md: line 5: <!-- doc-tables:settings --> has no end'], [holding('made-up', '\nstale\n'), 'docs/runbook.md: line 5: no block is named made-up']]) {
      writeFileSync(join(to, 'docs', 'runbook.md'), bad)
      writeFileSync(join(to, 'docs', 'guide.md'), page)
      const r = run('--to', to)
      assert.deepEqual([r.status, r.stderr], [1, `${said}\nnothing written\n`])
      assert.equal(readFileSync(join(to, 'docs', 'guide.md'), 'utf8'), page)
      assert.equal(readFileSync(join(to, 'docs', 'runbook.md'), 'utf8'), bad)
    }
    // a word that is no option, or --to with no folder
    for (const args of [['--check'], ['--to'], ['--to', to, 'x']]) {
      const r = run(...args)
      assert.deepEqual([r.status, r.stderr], [2, 'usage: node scripts/doc-tables.mjs [--to <dir>]\n'], args.join(' '))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- each block's Markdown, held to its code or data ---

test('commands: one item a line of HELP but the version, in its order, and the command whose help prints them', () => {
  const source = read(commands.SOURCE)
  const data = commands.read(ROOT)
  const md = commands.make(data)
  const registered = [...source.matchAll(/\$\.command\.register\(\{ name: '([\w-]+)'/g)].map(m => m[1])
  assert.deepEqual([...new Set(data.help.map(h => h.command.split(' ')[0]))], registered.map(n => `/${n}`))
  assert.equal(data.helpOf, 'skyggn')
  const items = md.split('\n').filter(l => l.startsWith('- '))
  assert.deepEqual(items.map(l => l.match(/^- `([^`]+)`: /)?.[1]), data.help.map(h => h.command))
  assert.ok(md.endsWith('\n\n`/skyggn help` prints these lines, then the running version.'))
  assert.doesNotMatch(md, /\$\{|VERSION/)
  // planted: a line added to HELP shows; a line the reader cannot read, a value in a line and no two spaces throw
  const help = source.match(/^const HELP = \[\n/m)[0]
  assert.ok(commands.make({ ...data, help: commands.helpOf(source.replace(help, `${help}  '/skyggn-made-up  a made-up line',\n`)) }).startsWith('- `/skyggn-made-up`: a made-up line.\n'))
  assert.throws(() => commands.helpOf(source.replace(help, `${help}  WORDS,\n`)), /a HELP line this cannot read: WORDS,/)
  assert.throws(() => commands.helpOf(source.replace(help, `${help}  \`/skyggn \${x}  made up\`,\n`)), /with a value in it/)
  assert.throws(() => commands.helpOf(source.replace(help, `${help}  '/skyggn made up',\n`)), /no two spaces/)
  assert.throws(() => commands.helpOf(source.replace('const HELP = [', 'const HELPS = [')), /no const HELP/)
  assert.throws(() => commands.helpWordOf(source.replace("if (arg === 'help') return { text: HELP }", "if (arg === 'help') return { text: WORDS }")), /0 commands answer help with HELP/)
})

test('settings: one row an option of the manifest\'s userConfig, in its order, with its default, title and words, and the values it offers', () => {
  const config = settings.read(ROOT)
  const rows = settings.make(config).split('\n').slice(2)
  assert.deepEqual(rows.map(r => r.match(/^\| `(\w+)` \|/)?.[1]), Object.keys(config))
  for (const [key, o] of Object.entries(config)) {
    const row = rows.find(r => r.startsWith(`| \`${key}\` |`))
    const cells = row.slice(2, -2).split(/(?<!\\) \| /)
    assert.equal(cells.length, 4, key)
    assert.equal(cells[1], settings.shown(o.default), key)
    assert.equal(cells[2], o.title.replace(/\\/g, '\\\\'), key)
    assert.ok(cells[3].startsWith(o.description.replace(/\\/g, '\\\\')), key)
    if (o.options) assert.ok(cells[3].endsWith(` Values: ${o.options.map(v => `\`${v}\``).slice(0, -1).join(', ')} or \`${o.options.at(-1)}\`.`), key)
  }
  assert.deepEqual([true, false, '', 0, 10, 'grid'].map(settings.shown), ['on', 'off', 'empty', '0', '10', 'grid'])
  // planted: a default changed; a bar and a backslash in the words, escaped so the cell holds; a key with no title
  assert.match(settings.make({ ...config, quietMinutes: { ...config.quietMinutes, default: 4 } }), /^\| `quietMinutes` \| 4 \|/m)
  assert.match(settings.make({ x: { type: 'string', title: 'A | B', description: 'a \\ b', default: '' } }), /^\| `x` \| empty \| A \\\| B \| a \\\\ b \|$/m)
  assert.throws(() => settings.make({ x: { type: 'string', description: 'd', default: '' } }), /userConfig\.x has no title/)
  assert.throws(() => settings.make({ x: { type: 'string', title: 't', description: 'd' } }), /userConfig\.x has no default/)
})

test('gcx-variables: GCX_VARIABLES, then every one of gcx\'s runtime overrides, each once in the code\'s order', () => {
  const md = gcxVariables.make(gcxVariables.read(ROOT))
  const [first, second] = md.split('\n')
  assert.deepEqual([...first.matchAll(/`([A-Z_]+)`/g)].map(m => m[1]), GCX_VARIABLES)
  assert.deepEqual([...second.matchAll(/`([A-Z_]+)`/g)].map(m => m[1]), GRAFANA_OVERRIDES)
  assert.ok(second.startsWith("- gcx's runtime overrides: "))
  // planted: an override added shows; a name in both lists throws
  assert.ok(gcxVariables.make({ gcx: GCX_VARIABLES, overrides: [...GRAFANA_OVERRIDES, 'GRAFANA_MADE_UP'] }).endsWith('`GRAFANA_CLOUD_STACK` and `GRAFANA_MADE_UP`'))
  assert.throws(() => gcxVariables.make({ gcx: GCX_VARIABLES, overrides: [...GRAFANA_OVERRIDES, 'GCX_CONFIG'] }), /named twice: GCX_CONFIG/)
})

// --- reach-levels: the levels of what skyggn reaches, the README's table and the two pictures ---

// The levels' figures and the two pictures as the tree makes them, read at a test's start, so a figure or a picture
// the module refuses fails that test, with the module's words.
let LEVELS
let FILES
const fresh = () => { LEVELS = reach.read(ROOT); FILES = filesOf(ROOT) }
// A copy of the files the levels read, in a folder of its own, for a plant to change one.
const COPIED = ['grafana/contract', 'grafana/dashboards', 'grafana/conf', 'grafana/alloy', 'grafana/docker-compose.yml', 'grafana/docker-compose.alloy.yml', 'docs/images/skyggn-lockup-light.svg', 'docs/images/skyggn-lockup-dark.svg']
function withCopy(f) {
  const dir = mkdtempSync(join(tmpdir(), 'reach-levels-'))
  try {
    for (const p of COPIED) cpSync(join(ROOT, p), join(dir, p), { recursive: true })
    return f(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const edit = (dir, rel, from, to) => writeFileSync(join(dir, rel), swap(readFileSync(join(dir, rel), 'utf8'), from, to))

test('reach-levels: the two pictures are what node scripts/doc-tables.mjs makes of the code, byte for byte, and the README draws them from its block', () => {
  fresh()
  assert.deepEqual(Object.keys(FILES).sort(), Object.values(reach.PICTURES).sort())
  assert.deepEqual(filesWrong(ROOT, FILES), [])
  for (const path of Object.keys(FILES)) assert.ok(MADE['reach-levels'].includes(`="${path}"`), path)
  // planted: a byte changed in the dark picture, the picture gone; the code changed under both pictures
  const dir = mkdtempSync(join(tmpdir(), 'reach-files-'))
  try {
    for (const [path, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
    assert.deepEqual(filesWrong(dir, FILES), [])
    const dark = reach.PICTURES.dark
    writeFileSync(join(dir, dark), swap(FILES[dark], 'fill-opacity="0.05"', 'fill-opacity="0.06"'))
    assert.deepEqual(filesWrong(dir, FILES), [`${dark} is not what node scripts/doc-tables.mjs makes of the code`])
    rmSync(join(dir, dark))
    assert.deepEqual(filesWrong(dir, FILES), [`${dark}: no such file; node scripts/doc-tables.mjs writes it`])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const moved = reach.files({ ...LEVELS, accent: { light: '#006f8a', dark: '#5ef2fe' } })
  assert.deepEqual(filesWrong(ROOT, moved), Object.keys(moved).map(p => `${p} is not what node scripts/doc-tables.mjs makes of the code`))
})

test('reach-levels: each figure is read from the file that holds it, every listen address of the stack is one, and a figure planted in its file changes the block, which then fails as stale', () => {
  fresh()
  const boards = readdirSync(join(ROOT, 'grafana/dashboards')).filter(f => f.endsWith('.json'))
  assert.deepEqual([LEVELS.bind, LEVELS.groups, LEVELS.dashboards], ['127.0.0.1', JSON.parse(read('grafana/contract/records.v1.json')).groups.length, boards.length])
  for (const mode of ['light', 'dark']) assert.ok(read(`docs/images/skyggn-lockup-${mode}.svg`).includes(`fill="${LEVELS.accent[mode]}"`), mode)
  // the places the stack names a listen address: the native plan's, each port line of both compose files, each listen
  // key of the configs the native stack renders, and each endpoint of the Alloy configs
  const binds = reach.bindsOf(ROOT)
  const where = binds.map(([w]) => w)
  assert.ok(binds.length >= 21, `${binds.length} places`)
  for (const w of ['the templates', 'Prometheus (', 'Grafana (', 'Alloy (--server', 'Alloy (SKYGGN_GRAFANA_BIND)', 'Alloy sending (', 'Alloy alone (']) assert.ok(where.some(x => x.startsWith(w)), w)
  for (const w of ['loki.yaml (server.http_listen_address)', 'loki.yaml (server.grpc_listen_address)', 'tempo.yaml (server.http_listen_address)', 'tempo.yaml (server.grpc_listen_address)',
    'tempo.yaml (distributor.receivers.otlp.protocols.grpc.endpoint)', 'tempo.yaml (memberlist.bind_addr)', 'otelcol.yaml (receivers.otlp.protocols.grpc.endpoint)', 'otelcol.yaml (receivers.otlp.protocols.http.endpoint)']) assert.ok(where.includes(`grafana/conf/${w}`), w)
  for (const f of ['grafana/alloy/local.alloy', 'grafana/alloy/forward.base.alloy', 'grafana/alloy/forward.base.alloy rendered for every group', 'grafana/alloy/forward.base.alloy rendered for every group, Alloy alone']) {
    for (const b of ['grpc', 'http']) assert.ok(where.includes(`${f} (otelcol.receiver.otlp "door" ${b}.endpoint)`), `${f}: ${b}`)
  }
  for (const f of ['grafana/docker-compose.yml', 'grafana/docker-compose.alloy.yml']) {
    const lines = (read(f).match(/:-\d+\}:\d+"/g) ?? []).length
    assert.ok(lines > 0, f)
    assert.equal(where.filter(x => x.startsWith(`${f} (`)).length, lines, f)
  }
  assert.equal(reach.oneBind(binds), '127.0.0.1')
  // planted: one other address in the list, none at all
  assert.throws(() => reach.oneBind([...binds, ['made-up (here)', '0.0.0.0']]), /^Error: the stack listens on more than one address: 127\.0\.0\.1, and 0\.0\.0\.0 in made-up \(here\)$/)
  assert.throws(() => reach.oneBind([]), /no listen address to read/)
  withCopy(dir => {
    assert.deepEqual(reach.read(dir), LEVELS)
    assert.equal(reach.make(reach.read(dir)), MADE['reach-levels'])
    // planted in its file: an eleventh group (named in lowercase letters, as start takes a group), a fifth dashboard,
    // another accent
    const contract = JSON.parse(readFileSync(join(dir, 'grafana/contract/records.v1.json'), 'utf8'))
    writeFileSync(join(dir, 'grafana/contract/records.v1.json'), JSON.stringify({ ...contract, groups: [...contract.groups, { name: 'invented', line: 'a made-up group' }] }))
    writeFileSync(join(dir, 'grafana/dashboards/made-up.json'), '{}')
    const lockup = join(dir, 'docs/images/skyggn-lockup-light.svg')
    writeFileSync(lockup, readFileSync(lockup, 'utf8').replaceAll(`fill="${LEVELS.accent.light}"`, 'fill="#0a6b80"'))
    const planted = reach.read(dir)
    assert.deepEqual([planted.groups, planted.dashboards, planted.accent.light], [LEVELS.groups + 1, LEVELS.dashboards + 1, '#0a6b80'])
    const md = reach.make(planted)
    assert.ok(md.includes('(of [eleven](docs/what-leaves.md))') && md.includes('its stores and five dashboards') && md.includes('the five dashboards in your Grafana Cloud stack'), md)
    // the steps follow the figures: each count word a step says moves with its figure, and nothing else in them moves
    // (built from the module's steps, so a step's words changed elsewhere never fail it)
    const counts = text => text.replace(new RegExp(`\\b${reach.word(LEVELS.groups)}\\b`, 'g'), reach.word(LEVELS.groups + 1)).replace(new RegExp(`\\b${reach.word(LEVELS.dashboards)}\\b`, 'g'), reach.word(LEVELS.dashboards + 1))
    assert.equal(JSON.stringify(reach.levels(planted).map(l => l.step)), counts(JSON.stringify(reach.levels(LEVELS).map(l => l.step))))
    const light = reach.picture(planted, 'light')
    for (const l of reach.levels(planted)) for (const part of Object.values(l.step)) assert.ok(light.includes(`${part.replace(/`/g, '')}`), part)
    assert.ok(light.includes('stroke="#0a6b80"'))
    // the README's block, as it stands, is then stale, and so is the light picture, whose accent moved
    assert.deepEqual(blocksWrong({ 'README.md': PAGES['README.md'] }, { ...MADE, 'reach-levels': md }), [staleIn('reach-levels')])
    assert.ok(filesWrong(ROOT, reach.files(planted)).includes(`${reach.PICTURES.light} is not what node scripts/doc-tables.mjs makes of the code`))
  })
  // planted: a port published on every address, in each form compose reads: with no address, with 0.0.0.0, unquoted,
  // single-quoted, a container port alone, an empty host, the long form with no host_ip; Tempo's memberlist on every
  // address; a service on the host's network; a port it does not read
  const refused = (rel, from, to, said, before = '') => withCopy(dir => {
    edit(dir, rel, from, to)
    if (before) writeFileSync(join(dir, rel), `${before}${readFileSync(join(dir, rel), 'utf8')}`)
    assert.throws(() => reach.read(dir), said, `${rel}: ${to}`)
  })
  const GRAFANA = '"127.0.0.1:${SKYGGN_GRAFANA_PORT:-3000}:3000"'
  const HTTP = '      - "127.0.0.1:${SKYGGN_GRAFANA_OTLP_HTTP_PORT:-4318}:4318"\n'
  const every = where => new RegExp(`, and 0\\.0\\.0\\.0 in ${where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  refused('grafana/docker-compose.yml', GRAFANA, '"${SKYGGN_GRAFANA_PORT:-3000}:3000"', every('grafana/docker-compose.yml (grafana: ${SKYGGN_GRAFANA_PORT:-3000}:3000)'))
  refused('grafana/docker-compose.alloy.yml', '"127.0.0.1:${SKYGGN_GRAFANA_ALLOY_PORT:-12345}:12345"', '"0.0.0.0:12345:12345"', every('grafana/docker-compose.alloy.yml (otelcol: 0.0.0.0:12345:12345)'))
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - 0.0.0.0:4319:4318\n`, every('grafana/docker-compose.yml (otelcol: 0.0.0.0:4319:4318)'))
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - '0.0.0.0:4319:4318'\n`, every('grafana/docker-compose.yml (otelcol: 0.0.0.0:4319:4318)'))
  refused('grafana/docker-compose.yml', GRAFANA, `${GRAFANA}, "3000"`, every('grafana/docker-compose.yml (grafana: 3000)'))
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - "4319:4318/udp"\n`, every('grafana/docker-compose.yml (otelcol: 4319:4318/udp)'))
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - ":4319:4318"\n`, every('grafana/docker-compose.yml (otelcol: :4319:4318)'))
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - target: 4318\n        published: "4319"\n`, every('grafana/docker-compose.yml (otelcol: target 4318, published 4319)'))
  refused('grafana/conf/tempo.yaml', 'bind_addr: [127.0.0.1]', 'bind_addr: [0.0.0.0]', every('grafana/conf/tempo.yaml (memberlist.bind_addr)'))
  // planted in a config: a listen key left out, so its program listens on every address (each one's default); a receiver
  // with no host; a receiver this does not read; Tempo's memberlist with no address
  const none = where => new RegExp(`^Error: ${where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: no listen address, so it listens on every address$`)
  refused('grafana/conf/loki.yaml', '  http_listen_address: ${SKYGGN_GRAFANA_BIND}\n', '', none('grafana/conf/loki.yaml (server.http_listen_address)'))
  refused('grafana/conf/tempo.yaml', '  grpc_listen_address: ${SKYGGN_GRAFANA_BIND}\n', '', none('grafana/conf/tempo.yaml (server.grpc_listen_address)'))
  refused('grafana/conf/otelcol.yaml', 'endpoint: ${env:SKYGGN_GRAFANA_BIND}:${env:SKYGGN_GRAFANA_OTLP_HTTP_PORT}', 'endpoint: :${env:SKYGGN_GRAFANA_OTLP_HTTP_PORT}', none('grafana/conf/otelcol.yaml (receivers.otlp.protocols.http.endpoint)'))
  refused('grafana/conf/otelcol.yaml', 'endpoint: ${env:SKYGGN_GRAFANA_BIND}:${env:SKYGGN_GRAFANA_OTLP_GRPC_PORT}', 'endpoint: 0.0.0.0:${env:SKYGGN_GRAFANA_OTLP_GRPC_PORT}', every('grafana/conf/otelcol.yaml (receivers.otlp.protocols.grpc.endpoint)'))
  refused('grafana/conf/otelcol.yaml', '\nreceivers:\n', '\nreceivers:\n  zipkin:\n', /^Error: grafana\/conf\/otelcol\.yaml: the receiver zipkin, which this does not read$/)
  refused('grafana/conf/tempo.yaml', '  bind_addr: [127.0.0.1]\n', '', none('grafana/conf/tempo.yaml (memberlist.bind_addr)'))
  // planted in the collector's configs: a health check on every address (its endpoint with no host), one on 0.0.0.0, an
  // extension this does not read, an exporter that serves (prometheus), its own metrics turned on, a telemetry key it
  // does not read, and the second config turning its metrics on again
  const HEALTH = 'extensions:\n  health_check:\n    endpoint: :13133\n\nprocessors:\n'
  refused('grafana/conf/otelcol.yaml', 'processors:\n', HEALTH, none('grafana/conf/otelcol.yaml (extensions.health_check.endpoint)'))
  refused('grafana/conf/otelcol.yaml', 'processors:\n', HEALTH.replace(':13133', '0.0.0.0:13133'), every('grafana/conf/otelcol.yaml (extensions.health_check.endpoint)'))
  refused('grafana/conf/otelcol.yaml', 'processors:\n', 'extensions:\n  remote_tap:\n    endpoint: 127.0.0.1:12001\n\nprocessors:\n', /^Error: grafana\/conf\/otelcol\.yaml: the extension remote_tap, which this does not read$/)
  refused('grafana/conf/otelcol.yaml', '\nexporters:\n', '\nexporters:\n  prometheus:\n    endpoint: 127.0.0.1:8889\n', /^Error: grafana\/conf\/otelcol\.yaml: the exporter prometheus, which this does not read$/)
  const OWN = /\(service\.telemetry\.metrics\): the collector's own metrics are not level: none, so it serves them on an address this does not read$/
  refused('grafana/conf/otelcol.yaml', '      level: none\n', '      level: basic\n', OWN)
  refused('grafana/conf/otelcol.yaml', '  telemetry:\n    metrics:\n      level: none\n', '', OWN)
  refused('grafana/conf/otelcol.yaml', '  telemetry:\n', '  telemetry:\n    traces:\n      level: none\n', /^Error: grafana\/conf\/otelcol\.yaml: service\.telemetry\.traces, which this does not read$/)
  refused('grafana/conf/otelcol-machine.yaml', '\nservice:\n', '\nservice:\n  telemetry:\n    metrics:\n      level: detailed\n', /^Error: grafana\/conf\/otelcol-machine\.yaml \(service\.telemetry\.metrics\)/)
  // planted in an Alloy config: a receiver this does not read (Zipkin's, whose default is every address), the door's
  // HTTP block with no endpoint, its gRPC endpoint on 0.0.0.0 as a string, an endpoint built another way, a block on one
  // line, and a line outside any component
  const DOOR_HTTP = '    endpoint = sys.env("SKYGGN_GRAFANA_BIND") + ":" + sys.env("SKYGGN_GRAFANA_OTLP_HTTP_PORT")\n'
  const DOOR_GRPC = 'endpoint = sys.env("SKYGGN_GRAFANA_BIND") + ":" + sys.env("SKYGGN_GRAFANA_OTLP_GRPC_PORT")'
  refused('grafana/alloy/local.alloy', '\nprometheus.exporter.unix "machine" {', '\notelcol.receiver.zipkin "zipkin" {\n  output {\n    traces = [otelcol.processor.transform.identity.input]\n  }\n}\n\nprometheus.exporter.unix "machine" {', /^Error: grafana\/alloy\/local\.alloy: the component otelcol\.receiver\.zipkin "zipkin", which this does not read$/)
  refused('grafana/alloy/local.alloy', DOOR_HTTP, '', none('grafana/alloy/local.alloy (otelcol.receiver.otlp "door" http.endpoint)'))
  // (the base is read as it is and rendered, so the one line is named three times)
  refused('grafana/alloy/forward.base.alloy', DOOR_GRPC, 'endpoint = "0.0.0.0:4317"', /, and 0\.0\.0\.0 in grafana\/alloy\/forward\.base\.alloy \(otelcol\.receiver\.otlp "door" grpc\.endpoint\), 0\.0\.0\.0 in grafana\/alloy\/forward\.base\.alloy rendered for every group \(otelcol\.receiver\.otlp "door" grpc\.endpoint\), 0\.0\.0\.0 in grafana\/alloy\/forward\.base\.alloy rendered for every group, Alloy alone \(otelcol\.receiver\.otlp "door" grpc\.endpoint\)$/)
  refused('grafana/alloy/local.alloy', DOOR_GRPC, 'endpoint = sys.env("SKYGGN_GRAFANA_OTLP_HOST") + ":4317"', /^Error: grafana\/alloy\/local\.alloy \(otelcol\.receiver\.otlp "door" grpc\.endpoint\): an endpoint this does not read: sys\.env\("SKYGGN_GRAFANA_OTLP_HOST"\) \+ ":4317"$/)
  refused('grafana/alloy/local.alloy', `  http {\n${DOOR_HTTP}  }\n`, '  http { }\n', /^Error: grafana\/alloy\/local\.alloy: the block http of otelcol\.receiver\.otlp "door" on one line, which this does not read: http \{ \}$/)
  refused('grafana/alloy/local.alloy', '\nprometheus.exporter.unix "machine" {', '\nlogging {\n  level = "info"\n}\n\nprometheus.exporter.unix "machine" {', /^Error: grafana\/alloy\/local\.alloy: line \d+: a line outside a component this does not read: logging \{$/)
  // planted in a compose file: a << merge after a service's own ports, which YAML lets the service's own keys win over; a
  // service that extends another; a top-level include
  refused('grafana/docker-compose.yml', `    ports: [${GRAFANA}]\n`, `    ports: ["0.0.0.0:3000:3000"]\n    <<: *safe\n`, every('grafana/docker-compose.yml (grafana: 0.0.0.0:3000:3000)'), `x-safe: &safe\n  ports: [${GRAFANA}]\n\n`)
  refused('grafana/docker-compose.yml', `    ports: [${GRAFANA}]\n`, `    ports: [${GRAFANA}]\n    extends:\n      file: extra.yml\n      service: open\n`, /^Error: grafana\/docker-compose\.yml: the service grafana extends another \(extends\), whose ports this does not read$/)
  refused('grafana/docker-compose.yml', 'name: skyggn-grafana\n', 'name: skyggn-grafana\ninclude:\n  - extra.yml\n', /^Error: grafana\/docker-compose\.yml: the top-level key include, which this does not read \(it brings in the services of another file\)$/)
  refused('grafana/docker-compose.yml', '    image: prom/prometheus:', '    network_mode: host\n    image: prom/prometheus:', /^Error: grafana\/docker-compose\.yml: the service prometheus is on the host's network \(network_mode: host\)/)
  // planted: the host's network through a variable whose default is host, another service's network, a service on the
  // network named host, and a network made elsewhere
  refused('grafana/docker-compose.yml', '    image: prom/prometheus:', '    network_mode: "${SKYGGN_GRAFANA_NETWORK:-host}"\n    image: prom/prometheus:', /^Error: grafana\/docker-compose\.yml: the service prometheus sets network_mode: \$\{SKYGGN_GRAFANA_NETWORK:-host\}, which this does not read: it may put the service on the host's network$/)
  refused('grafana/docker-compose.yml', '    image: prom/prometheus:', '    network_mode: "service:grafana"\n    image: prom/prometheus:', /^Error: grafana\/docker-compose\.yml: the service prometheus sets network_mode: service:grafana, which this does not read/)
  refused('grafana/docker-compose.yml', '    image: prom/prometheus:', '    networks: [host]\n    image: prom/prometheus:', /^Error: grafana\/docker-compose\.yml: the service prometheus is on the host's network \(networks: host\)/)
  refused('grafana/docker-compose.yml', 'name: skyggn-grafana\n', 'name: skyggn-grafana\nnetworks:\n  outside:\n    external: true\n', /^Error: grafana\/docker-compose\.yml: the network outside is the host's or made elsewhere/)
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - "127.0.0.1:4319:4318:1"\n`, /a port of otelcol this does not read: 127\.0\.0\.1:4319:4318:1$/)
  refused('grafana/docker-compose.yml', HTTP, `${HTTP}      - target: 4318\n        host: 0.0.0.0\n`, /a port of otelcol this does not read/)
  // planted in the native plan (bindsOf's plan, commands with one service changed): a listen flag on every address in
  // Loki's arguments, Grafana's address left empty, a port flag with no address in Tempo's, a listen flag whose value is
  // the next argument, the plain collector's --set and a config in its argument, a flag and an environment key of
  // Grafana's this does not read, Loki handed no config, a config the stack does not render, and Alloy running a file
  // this does not read
  const changed = (service, change) => (cfg, bins, conf) => {
    const plan = nativePlan(cfg, bins, conf)
    return { ...plan, [service]: change(plan[service], cfg) }
  }
  const args = (service, more) => changed(service, (s, cfg) => (service === 'otelcol' && cfg.collector === 'alloy' ? s : { ...s, args: more(s.args) }))
  const planned = (plan, said, dir = ROOT) => assert.throws(() => reach.oneBind(reach.bindsOf(dir, plan)), said)
  planned(args('loki', a => [...a, '-server.http-listen-address=0.0.0.0']), every('Loki (-server.http-listen-address)'))
  planned(changed('grafana', s => ({ ...s, env: { ...s.env, GF_SERVER_HTTP_ADDR: '' } })), every('Grafana (GF_SERVER_HTTP_ADDR)'))
  planned(args('tempo', a => [...a, '-server.http-listen-port=3200']), /^Error: Tempo: the argument -server\.http-listen-port=3200: an address this does not read: 3200$/)
  planned(args('prometheus', a => [...a, '--web.listen-address', '0.0.0.0:9091']), /^Error: Prometheus: the argument --web\.listen-address: its value in the next argument, which this does not read$/)
  planned(args('otelcol', a => [...a, '--set=extensions.health_check.endpoint=0.0.0.0:13133']), /^Error: the collector: the argument --set=extensions\.health_check\.endpoint=0\.0\.0\.0:13133, which this does not read: it may open a port of its own$/)
  planned(args('otelcol', a => [...a, '--config=yaml:extensions::health_check::endpoint: 0.0.0.0:13133']), /^Error: the collector: the argument --config=yaml:.*: a config not in a file, which this does not read$/)
  planned(args('grafana', a => [...a, '-profile']), /^Error: Grafana: the argument -profile, which this does not read: it may open a port of its own$/)
  planned(changed('grafana', s => ({ ...s, env: { ...s.env, GF_SERVER_PROTOCOL: 'h2' } })), /^Error: Grafana: the environment's GF_SERVER_PROTOCOL=h2, which this does not read/)
  planned(args('loki', () => []), /^Error: Loki is handed no config file, so it runs on its defaults, which this does not read$/)
  planned(args('loki', () => ['-config.file=conf/nowhere.yaml']), /^Error: Loki: the argument -config\.file=conf\/nowhere\.yaml: no file of grafana\/conf, so this reads none of it$/)
  planned(changed('otelcol', (s, cfg) => (cfg.collector === 'alloy' ? { ...s, args: s.args.map(a => a.replace(/[\w.]+\.alloy$/, 'other.alloy')) } : s)), /^Error: Alloy: the argument data\/conf-alloy\/other\.alloy: Alloy runs other\.alloy, which this does not read$/)
  // planted: a third collector config, with a health check on every address, handed natively as the machine's is, and
  // by compose with its mount; by compose with no mount of grafana/conf, and through a variable whose default is no file
  const THIRD = "extensions:\n  health_check:\n    endpoint: 0.0.0.0:13133\n\nservice:\n  extensions: [health_check]\n"
  const COMMAND = '"--config=${SKYGGN_GRAFANA_MACHINE_CONFIG:-file:/etc/otelcol/otelcol-machine.yaml}"]'
  const MOUNT = '      - ./conf/otelcol-machine.yaml:/etc/otelcol/otelcol-machine.yaml:ro\n'
  const third = (compose, mount, said, plan) => withCopy(dir => {
    writeFileSync(join(dir, 'grafana/conf/otelcol-health.yaml'), THIRD)
    if (compose) edit(dir, 'grafana/docker-compose.yml', COMMAND, compose)
    if (mount) edit(dir, 'grafana/docker-compose.yml', MOUNT, `${MOUNT}${mount}`)
    planned(plan, said, dir)
  })
  third(null, null, every('grafana/conf/otelcol-health.yaml (extensions.health_check.endpoint)'), args('otelcol', a => [...a, '--config=file:conf/otelcol-health.yaml']))
  third(COMMAND.replace(']', ', "--config=file:/etc/otelcol/otelcol-health.yaml"]'), '      - ./conf/otelcol-health.yaml:/etc/otelcol/otelcol-health.yaml:ro\n', every('grafana/conf/otelcol-health.yaml (extensions.health_check.endpoint)'))
  third(COMMAND.replace(']', ', "--config=file:/etc/otelcol/otelcol-health.yaml"]'), '      - ./health.yaml:/etc/otelcol/otelcol-health.yaml:ro\n', /^Error: grafana\/docker-compose\.yml: the argument --config=file:\/etc\/otelcol\/otelcol-health\.yaml of otelcol: \/etc\/otelcol\/otelcol-health\.yaml is no file of grafana\/conf mounted there, so this reads none of it$/)
  third(COMMAND.replace(']', ', "--config=${SKYGGN_GRAFANA_HEALTH:-yaml:extensions::health_check::endpoint: 0.0.0.0:13133}"]'), null, /^Error: grafana\/docker-compose\.yml: the argument --config=\$\{SKYGGN_GRAFANA_HEALTH:-yaml:.* of otelcol: a config not in a file, which this does not read$/)
  // valid: the long form on 127.0.0.1, and a hostport Docker picks on 127.0.0.1, read and held as one address
  withCopy(dir => {
    edit(dir, 'grafana/docker-compose.yml', HTTP, `${HTTP}      - target: 4318\n        published: "4319"\n        host_ip: 127.0.0.1\n      - "127.0.0.1::4318"\n`)
    const where = reach.bindsOf(dir).map(([w]) => w)
    assert.ok(where.includes('grafana/docker-compose.yml (otelcol: target 4318, published 4319, host_ip 127.0.0.1)') && where.includes('grafana/docker-compose.yml (otelcol: 127.0.0.1::4318)'), where.join('\n'))
    assert.equal(reach.read(dir).bind, '127.0.0.1')
  })
  // another address everywhere shows in the stack's cell, its step's note and the picture's words; a count past twelve throws
  const other = { ...LEVELS, bind: '127.0.0.2' }
  assert.ok(reach.make(other).includes('open on `127.0.0.2` with no login'))
  assert.equal(reach.levels(other)[1].step.note, 'open on `127.0.0.2`')
  assert.ok(reach.picture(other, 'dark').includes('aria-label="The mod, the default: install it by name; leaves nothing from skyggn. A local stack, open on 127.0.0.2:'))
  assert.throws(() => reach.make({ ...LEVELS, groups: 13 }), /a count this cannot say as a word: 13/)
  assert.throws(() => reach.make({ ...LEVELS, dashboards: 0 }), /a count this cannot say as a word: 0/)
})

test('reach-levels: a line wider than its step, a cell with a bar and a mode that is none each throw', () => {
  fresh()
  const all = reach.levels(LEVELS)
  // valid: the levels as they are, in both modes
  for (const mode of ['light', 'dark']) assert.ok(reach.picture(LEVELS, mode, all).startsWith('<svg '))
  // planted: a longer address makes the stack's name line too wide; a longer line under a step's label
  assert.throws(() => reach.picture({ ...LEVELS, bind: 'a-made-up-host.example' }, 'light'), /^Error: the step A local stack: "A local stack · open on `a-made-up-host\.example`" is wider than its step$/)
  // (each message built from the step as the module gives it, so a step's words changed elsewhere never fail it)
  const wider = (i, field, more, mode) => {
    const planted = all.map((l, k) => (k === i ? { ...l, step: { ...l.step, [field]: `${l.step[field]}${more}` } } : l))
    assert.throws(() => reach.picture(LEVELS, mode, planted), e => e.message === `the step ${all[i].name}: "${all[i].step[field]}${more}" is wider than its step`, `${all[i].name}: ${field}`)
  }
  wider(2, 'does', ', a label and a little more', 'dark')
  wider(3, 'leaves', ' and no token, no folder kept', 'light')
  assert.throws(() => reach.make({ ...LEVELS, bind: '127.0.0.1|x' }), /a cell with a bar or a line break/)
  assert.throws(() => reach.colors(LEVELS, 'sepia'), /no mode sepia: light or dark/)
  assert.throws(() => reach.picture(LEVELS, 'sepia'), /no mode sepia: light or dark/)
})

// The words of a text, lowercased, its backticks out; and the words a step may say for its row's (one yes for a yes,
// no records for none of your records).
const wordsOf = s => s.replace(/`/g, '').toLowerCase().match(/[a-z0-9][a-z0-9.@-]*/g) ?? []
const SAME = { one: 'a', no: 'none' }
// Each word of a step its row does not say, and each code span of a step its row does not hold whole.
function saysMore(all) {
  const out = []
  for (const l of all) {
    const row = [l.name, l.note ?? '', l.does, l.gets, l.leaves, l.undo].join(' ')
    const words = new Set(wordsOf(row))
    for (const [k, v] of Object.entries(l.step)) {
      for (const w of wordsOf(v)) if (!words.has(SAME[w] ?? w)) out.push(`${l.name}: its step's ${k} says ${w}, which its row does not`)
      for (const [code] of v.matchAll(/`[^`]+`/g)) if (!row.includes(code)) out.push(`${l.name}: its step's ${k} holds ${code}, which its row does not`)
    }
  }
  return out
}
// An svg's text as a reader gets it: each <text> element's words, its title, its aria-label.
const unescaped = s => s.replace(/&#160;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const svgWords = svg => ({
  text: [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m => unescaped(m[1].replace(/<[^>]+>/g, ''))).join('\n'),
  title: unescaped(svg.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''),
  label: unescaped(svg.match(/\baria-label="([^"]*)"/)?.[1] ?? ''),
})

test('reach-levels: the picture says no more than the table, each step\'s words are in each picture\'s text, title and label, and the block holds the alt', () => {
  fresh()
  const all = reach.levels(LEVELS)
  assert.deepEqual(saysMore(all), [])
  // planted: a step that says more than its row, a code span its row does not hold
  const more = all.map((l, i) => (i === 0 ? { ...l, step: { ...l.step, leaves: 'nothing but your prompts' } } : l))
  assert.deepEqual(saysMore(more), ['The mod: its step\'s leaves says but, which its row does not', 'The mod: its step\'s leaves says your, which its row does not', 'The mod: its step\'s leaves says prompts, which its row does not'])
  const code = all.map((l, i) => (i === 3 ? { ...l, step: { ...l.step, does: 'gcx, `cloud learn`, a yes' } } : l))
  assert.deepEqual(saysMore(code), ['Cloud dashboards: its step\'s does says learn, which its row does not', 'Cloud dashboards: its step\'s does holds `cloud learn`, which its row does not'])
  for (const [mode, path] of Object.entries(reach.PICTURES)) {
    const said = svgWords(read(path))
    for (const l of all) {
      for (const part of [l.name, ...Object.values(l.step)].map(s => s.replace(/`/g, ''))) {
        assert.ok(said.text.includes(part), `${mode}: text: ${part}`)
        assert.ok(said.title.includes(part) && said.label.includes(part), `${mode}: title and label: ${part}`)
      }
    }
    // planted: a step's words gone from the picture's text
    assert.ok(!svgWords(swap(read(path), '>nothing of yours<', '>nothing<')).text.includes('nothing of yours'))
  }
  const alt = reach.alt(LEVELS)
  assert.ok(MADE['reach-levels'].includes(`<img alt="${alt}" src="${reach.PICTURES.light}" width="${reach.W}">`))
  // the alt's words and the title's are held here, word for word, as LABELS is: the alt says how many steps, bottom
  // first, each named with its note, and that each says what you do and what leaves; the title and the label say each
  // step's words in order, and nothing more
  assert.equal(alt, altSaid(all))
  for (const [mode, path] of Object.entries(reach.PICTURES)) {
    const said = svgWords(read(path))
    assert.deepEqual([said.title, said.label], [titleSaid(all), titleSaid(all)], mode)
  }
  // planted: a sentence added to the alt, and to the title and the label, each that the steps build on each other
  assert.notEqual(`${alt.slice(0, -1)}, and each builds on the one below it.`, altSaid(all))
  const built = svgWords(swap(swap(read(reach.PICTURES.light), `${titleSaid(all)}</title>`, `${titleSaid(all)} Each step needs the one below it.</title>`), `aria-label="${titleSaid(all)}"`, `aria-label="${titleSaid(all)} Each step needs the one below it."`))
  assert.notEqual(built.title, titleSaid(all))
  assert.notEqual(built.label, titleSaid(all))
})
// The alt and the title as this spec words them: the frame of each is held here, its parts are the levels'.
const COUNT_WORDS = { 4: 'Four', 5: 'Five', 6: 'Six' }
const altSaid = all => `${COUNT_WORDS[all.length] ?? '?'} steps, bottom first: ${all.map(l => (l.note ? `${l.name} (${l.note})` : l.name)).join(', ')}. Each says what you do and what leaves this machine.`
const titleSaid = all => `${all.map(l => `${l.name}${l.step.note ? `, ${l.step.note}` : ''}: ${l.step.does}; leaves ${l.step.leaves}`.replace(/`/g, '')).join('. ')}.`

// What each step of a picture draws, read by place: each step's rect (bottom step first, as drawn), and in it each line
// of words, top to bottom (the <text> elements at one y, left to right, their words as a reader gets them).
const number = s => Number(s)
function drawnSteps(svg) {
  const rects = tags(svg).filter(t => t.el === 'rect').map(t => ({ x: number(t.attrs.x), y: number(t.attrs.y), w: number(t.attrs.width), h: number(t.attrs.height) }))
  const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map(([, inside, words]) => {
    const { attrs } = tags(`<text${inside}>`)[0]
    return { x: number(attrs.x), y: number(attrs.y), words: unescaped(words.replace(/<[^>]+>/g, '')) }
  })
  const placed = new Set()
  const outline = tags(svg).filter(t => t.el === 'path' && t.attrs['stroke-width'] === '2').map(t => t.attrs.d)
  const size = { width: number(svg.match(/<svg\b[^>]*\bwidth="(\d+)"/)?.[1]), height: number(svg.match(/<svg\b[^>]*\bheight="(\d+)"/)?.[1]) }
  const steps = rects.map(r => {
    const inside = texts.filter(t => t.y > r.y && t.y <= r.y + r.h && t.x >= r.x && t.x <= r.x + r.w)
    for (const t of inside) placed.add(t)
    return [...new Set(inside.map(t => t.y))].sort((a, b) => a - b).map(y => inside.filter(t => t.y === y).sort((a, b) => a.x - b.x).map(t => t.words))
  })
  return { steps, rects, outline, size, loose: texts.filter(t => !placed.has(t)).map(t => t.words) }
}
// Each step whose lines are not, in order, its name (and note), LABELS.does then its does, LABELS.leaves then its leaves;
// each line of words in no step; each step not drawn as a stair, bottom first (the first on the picture's bottom edge at
// its left, each next one standing on the one before it and further right); and the outline (the one path of stroke
// width 2) not drawn up each riser and across each tread of those steps, then down the right edge.
function stepsWrong(svg, all) {
  const { steps, rects, outline, size, loose } = drawnSteps(svg)
  const plain = s => s.replace(/`/g, '')
  const out = loose.map(w => `"${w}" is drawn in no step`)
  if (steps.length !== all.length) return [...out, `${steps.length} steps drawn, and ${all.length} levels`]
  rects.forEach((r, i) => {
    const below = rects[i - 1]
    const stands = i === 0 ? r.x === 0 && r.y + r.h === size.height : r.y + r.h === below.y && r.x > below.x
    if (!stands) out.push(`the step ${all[i].name} is drawn at x ${r.x}, y ${r.y}, not ${i === 0 ? "on the picture's bottom edge at its left" : `on the step ${all[i - 1].name} (x ${below.x}, y ${below.y}) and to its right`}`)
  })
  const round = `M1 ${size.height - 1}${rects.map((r, i) => `V${r.y + 1}H${i + 1 < rects.length ? rects[i + 1].x + 1 : size.width - 1}`).join('')}V${size.height - 1}Z`
  if (outline.length !== 1 || outline[0] !== round) out.push(`the outline is drawn ${outline.length ? `as ${outline.join(' and ')}` : 'nowhere'}, not round the steps: ${round}`)
  all.forEach((l, i) => {
    const want = [[plain(l.step.note ? `${l.name} · ${l.step.note}` : l.name)], [reach.LABELS.does, plain(l.step.does)], [reach.LABELS.leaves, plain(l.step.leaves)]]
    if (JSON.stringify(steps[i]) !== JSON.stringify(want)) out.push(`the step ${l.name} draws ${JSON.stringify(steps[i])}, and its levels say ${JSON.stringify(want)}`)
  })
  return out
}

test('reach-levels: each step of each picture draws, by place, its name, then you do and its does, then leaves and its leaves', () => {
  fresh()
  const all = reach.levels(LEVELS)
  // the labels say what the table's columns You do and What leaves this machine say
  assert.deepEqual(reach.LABELS, { does: 'you do', leaves: 'leaves' })
  for (const path of Object.values(reach.PICTURES)) assert.deepEqual(stepsWrong(read(path), all), [], path)
  const light = read(reach.PICTURES.light)
  // planted: a label drawn in other words; a step's does and leaves lines each at the other's y; the mod's leaves line
  // moved to the y of the stack's; a line moved below the picture, off every step
  assert.deepEqual(stepsWrong(light.replaceAll(`>${reach.LABELS.leaves}</text>`, '>kept here</text>'), all).length, all.length)
  const lineOf = words => light.split('\n').find(l => l.startsWith('<text ') && unescaped(l.replace(/<[^>]+>/g, '')) === words.replace(/`/g, ''))
  const yOf = line => line.match(/ y="(\d+)"/)[1]
  const atY = (line, y) => line.replace(/ y="\d+"/, ` y="${y}"`)
  const [cloud, mod, stack] = [all[3], all[0], all[1]]
  const [does, leaves] = [lineOf(cloud.step.does), lineOf(cloud.step.leaves)]
  const plain = s => s.replace(/`/g, '')
  const head = l => plain(l.step.note ? `${l.name} · ${l.step.note}` : l.name)
  const turned = swap(swap(light, does, 'DOES'), leaves, atY(does, yOf(leaves))).replace('DOES', () => atY(leaves, yOf(does)))
  assert.deepEqual(stepsWrong(turned, all), [`the step ${cloud.name} draws ${JSON.stringify([[head(cloud)], [reach.LABELS.does, plain(cloud.step.leaves)], [reach.LABELS.leaves, plain(cloud.step.does)]])}, and its levels say ${JSON.stringify([[head(cloud)], [reach.LABELS.does, plain(cloud.step.does)], [reach.LABELS.leaves, plain(cloud.step.leaves)]])}`])
  const moved = stepsWrong(swap(light, lineOf(mod.step.leaves), atY(lineOf(mod.step.leaves), yOf(lineOf(stack.step.leaves)))), all)
  assert.deepEqual(moved.map(m => m.split(' draws ')[0]), [`the step ${mod.name}`, `the step ${stack.name}`])
  const height = Number(light.match(/<svg\b[^>]*\bheight="(\d+)"/)[1])
  assert.deepEqual(stepsWrong(swap(light, lineOf(cloud.step.leaves), atY(lineOf(cloud.step.leaves), height + 40)), all)[0], `"${plain(cloud.step.leaves)}" is drawn in no step`)
  // planted: the staircase drawn upside down (the mod at the top, as reach-levels draws it with each step's y turned),
  // and the outline left out
  const step = Number(light.match(/<rect [^>]*\bheight="(\d+)"/)[1])
  const upside = light.replace(/<(rect|text) ([^>]*?)\by="(\d+)"/g, (m, el, before, y) => `<${el} ${before}y="${height - step - Math.floor(Number(y) / step) * step + (Number(y) % step)}"`)
  assert.deepEqual(stepsWrong(upside, all).filter(m => m.startsWith('the step ') && m.includes(' is drawn at ')).map(m => m.split(' is drawn at ')[0]), all.map(l => `the step ${l.name}`))
  const bare = light.split('\n').filter(l => !(l.startsWith('<path ') && l.includes('stroke-width="2"'))).join('\n')
  assert.deepEqual(stepsWrong(bare, all), [`the outline is drawn nowhere, not round the steps: ${light.match(/<path d="([^"]+)" fill="none" stroke="#[0-9a-f]{6}" stroke-width="2"\/>/)[1]}`])
})

// The short form listed beside each row's cells in scripts/specs/docs-pins/readme.mjs (RESTS, `step`), for each step
// field: each field of a step that is not its listed form word for word, and each listed form no step says.
function formsWrong(all, forms) {
  const out = []
  for (const l of all) for (const [field, says] of Object.entries(l.step)) {
    const listed = forms.filter(f => f.step[0] === l.name && f.step[1] === field)
    if (!listed.length) out.push(`${l.name}: its step's ${field} says "${says}", and no form is listed beside its cells`)
    else if (!listed.some(f => f.says === says)) out.push(`${l.name}: its step's ${field} says "${says}", and the form listed beside its cells is "${listed.map(f => f.says).join('" or "')}"`)
  }
  for (const f of forms) if (!all.some(l => l.name === f.step[0] && l.step[f.step[1]] !== undefined)) out.push(`the form "${f.says}" is listed for ${f.step.join(', ')}, which no step has`)
  // a form keeps the no of the cells it shortens, on its noun: where one says none, no, nothing, never or not, the form
  // says one too, standing right before a word that no stands on in the cell; and each no of the form stands on one
  for (const f of forms) {
    const denied = (f.from ?? []).find(c => NOT.test(c.replace(/`/g, '')))
    if (denied && !NOT.test(f.says.replace(/`/g, ''))) {
      out.push(`the form "${f.says}" listed for ${f.step.join(', ')} drops the no of the cell it shortens: "${denied}"`)
      continue
    }
    const cells = (f.from ?? []).flatMap(c => denialsOf(c).map(d => [c, ...d]))
    const own = denialsOf(f.says)
    for (const [c, no, nouns] of cells) {
      if (!own.some(([, on]) => nouns.includes(on[0]))) out.push(`the form "${f.says}" listed for ${f.step.join(', ')} moves the no of the cell it shortens: the ${no} of "${c}" stands on ${nouns.join(' ')}, and no no of the form stands right before it`)
    }
    for (const [no, on] of own) {
      if (!cells.some(([, , nouns]) => nouns.includes(on[0]))) out.push(`the form "${f.says}" listed for ${f.step.join(', ')} says ${no}${on[0] ? ` ${on[0]}` : ' alone'}, which no cell it shortens says`)
    }
  }
  return out
}
const NOT = /\b(?:no|none|nothing|never|not)\b/i
// Each no of a text and the words it stands on: [no, words], the words after it to its clause's end (a comma, a
// semicolon, a stop or a bracket), less the small words a no reaches past (none of your records stands on records),
// each without a plural s.
const NOES = ['no', 'none', 'nothing', 'never', 'not']
const PAST = ['of', 'the', 'your', 'its', 'a', 'an', 'any', 'from']
const denialsOf = text => text.replace(/`/g, '').toLowerCase().split(/[,;()[\]]|\.(?=\s|$)/).flatMap(clause => {
  const words = clause.match(/[a-z0-9'-]+/g) ?? []
  return words.flatMap((w, i) => (NOES.includes(w) ? [[w, words.slice(i + 1).filter(x => !PAST.includes(x)).map(x => x.replace(/s$/, ''))]] : []))
})
const formsOf = data => RESTS({ bind: data.bind, groups: reach.word(data.groups), dashboards: reach.word(data.dashboards) }).filter(r => r.step)

test('reach-levels: each step of the picture is the short form listed beside its row\'s cells, word for word', () => {
  fresh()
  const all = reach.levels(LEVELS)
  const forms = formsOf(LEVELS)
  assert.deepEqual(formsWrong(all, forms), [])
  assert.equal(forms.length, all.reduce((n, l) => n + Object.keys(l.step).length, 0))
  // planted: a step that says the opposite of its row in its row's own words, one that drops a word, a step field with
  // no form, and a form no step has; each named, with the form listed
  const planted = (i, field, says) => all.map((l, k) => (k === i ? { ...l, step: { ...l.step, [field]: says } } : l))
  const cloud = forms.find(f => f.step[0] === 'Cloud dashboards' && f.step[1] === 'leaves').says
  assert.deepEqual(formsWrong(planted(3, 'leaves', 'the dashboards, your records'), forms), [`Cloud dashboards: its step's leaves says "the dashboards, your records", and the form listed beside its cells is "${cloud}"`])
  const remote = forms.find(f => f.step[0] === 'A remote' && f.step[1] === 'leaves').says
  assert.deepEqual(formsWrong(planted(2, 'leaves', 'your Claude account and email'), forms), [`A remote: its step's leaves says "your Claude account and email", and the form listed beside its cells is "${remote}"`])
  assert.deepEqual(formsWrong(planted(1, 'leaves', all[1].step.leaves.split(' ').slice(1).join(' ')), forms).length, 1)
  assert.deepEqual(formsWrong(planted(2, 'note', 'a copy'), forms), ['A remote: its step\'s note says "a copy", and no form is listed beside its cells'])
  assert.deepEqual(formsWrong(all, [...forms, { step: ['Cloud dashboards', 'note'], says: 'in Grafana Cloud' }]), ['the form "in Grafana Cloud" is listed for Cloud dashboards, note, which no step has'])
  // planted: a step and its listed form changed together, the no of its cell dropped (each word still in its row)
  const cloudForm = forms.find(f => f.step[0] === 'Cloud dashboards' && f.step[1] === 'leaves')
  const turned = forms.map(f => (f === cloudForm ? { ...f, says: 'dashboards and your records' } : f))
  assert.deepEqual(formsWrong(planted(3, 'leaves', 'dashboards and your records'), turned), [`the form "dashboards and your records" listed for Cloud dashboards, leaves drops the no of the cell it shortens: "${cloudForm.from[0]}"`])
  // planted: the no kept and moved to the other noun, and a no the cells do not say added beside the one they do
  const moved = forms.map(f => (f === cloudForm ? { ...f, says: 'your records, no dashboards' } : f))
  assert.deepEqual(formsWrong(planted(3, 'leaves', 'your records, no dashboards'), moved), [
    `the form "your records, no dashboards" listed for Cloud dashboards, leaves moves the no of the cell it shortens: the none of "${cloudForm.from[0]}" stands on record, and no no of the form stands right before it`,
    'the form "your records, no dashboards" listed for Cloud dashboards, leaves says no dashboard, which no cell it shortens says',
  ])
  const more = forms.map(f => (f === cloudForm ? { ...f, says: 'no dashboards, no records' } : f))
  assert.deepEqual(formsWrong(planted(3, 'leaves', 'no dashboards, no records'), more), ['the form "no dashboards, no records" listed for Cloud dashboards, leaves says no dashboard, which no cell it shortens says'])
  assert.deepEqual(denialsOf('the folder `skyggn` and its dashboards, none of your records;'), [['none', ['record']]])
  // the listed forms follow the figures as the steps do
  const other = { ...LEVELS, bind: '127.0.0.2', groups: LEVELS.groups + 1 }
  assert.deepEqual(formsWrong(reach.levels(other), formsOf(other)), [])
})

// WCAG 2's relative luminance and contrast, worked out here apart from the module's own.
const channel = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)
const luminance = hex => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
  const v = channel(hex, i) / 255
  return sum + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
}, 0)
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const laid = (color, page, opacity) => `#${[0, 1, 2].map(i => Math.round(channel(color, i) * opacity + channel(page, i) * (1 - opacity)).toString(16).padStart(2, '0')).join('')}`
// What a picture's words read on: each step's ground (its rect's fill over the page at its fill-opacity, each read by
// name), and each word's color (the fill of every <text> and <tspan>, which every <text> must give); each pair under 4.5,
// each opacity this does not work out (any but a rect's fill-opacity), and each font size that draws under 13 px on a
// phone's README column of 358 px.
const PAGE_GROUNDS = { light: ['#ffffff'], dark: ['#0d1117', '#212830'] }
const tags = svg => [...svg.matchAll(/<([a-zA-Z][\w:-]*)([^>]*)>/g)].map(([, el, inside]) => ({ el, attrs: Object.fromEntries([...inside.matchAll(/\s([^\s=/>"']+)="([^"]*)"/g)].map(m => [m[1], m[2]])), inside }))
function legibleWrong(svg, pages) {
  const out = []
  const width = Number(svg.match(/<svg\b[^>]*\bwidth="(\d+)"/)?.[1])
  const all = tags(svg)
  const steps = all.filter(t => t.el === 'rect').map(t => [t.attrs.fill ?? '#000000', Number(t.attrs['fill-opacity'] ?? 1)])
  for (const t of all) {
    for (const k of ['opacity', 'fill-opacity', 'filter', 'mask']) if (k in t.attrs && !(t.el === 'rect' && k === 'fill-opacity')) out.push(`<${t.el}> carries ${k}, which this does not work out`)
    if (/\b(?:opacity|filter|mask)\s*=\s*'/.test(t.inside)) out.push(`<${t.el}> carries an opacity this does not read`)
    // a size with a unit (px, em, %) draws at what this cannot work out
    if ('font-size' in t.attrs && !/^\d+(?:\.\d+)?$/.test(t.attrs['font-size'])) out.push(`<${t.el}> has the font size ${t.attrs['font-size']}, which this does not work out`)
  }
  for (const t of all.filter(x => x.el === 'text')) if (!t.attrs.fill) out.push('a <text> with no fill of its own')
  const inks = [...new Set(all.filter(t => (t.el === 'text' || t.el === 'tspan') && t.attrs.fill).map(t => t.attrs.fill))]
  for (const c of [...inks, ...steps.map(([f]) => f)]) if (!/^#[0-9a-f]{6}$/i.test(c)) out.push(`${c} is no #rrggbb color`)
  if (!steps.length || !inks.length) return [...out, 'no steps or no words read']
  if (out.length) return out
  for (const page of pages) for (const [fill, opacity] of steps) for (const ink of inks) {
    const ground = laid(fill, page, opacity)
    const r = ratio(ink, ground)
    if (r < 4.5) out.push(`${ink} on ${ground} (page ${page}) reads at ${r.toFixed(2)}, under 4.5`)
  }
  for (const [, size] of svg.matchAll(/\bfont-size="(\d+(?:\.\d+)?)"/g)) if ((Number(size) * 358) / width < 13) out.push(`a font size of ${size} draws at ${((Number(size) * 358) / width).toFixed(1)} px on a phone, under 13`)
  return out
}

test('reach-levels: legible on a phone, and every word of both pictures reads at 4.5 or more on every step, worked out here', () => {
  fresh()
  assert.ok((reach.SIZE.line * 358) / reach.W >= 13)
  for (const [mode, path] of Object.entries(reach.PICTURES)) {
    const svg = read(path)
    assert.deepEqual(legibleWrong(svg, PAGE_GROUNDS[mode]), [], mode)
    assert.equal(svg.match(/<svg\b[^>]*\bwidth="(\d+)"/)[1], String(reach.W))
    // planted: a smaller size, and the ink put back to the light accent, which reads under 4.5 on the upper steps
    assert.ok(legibleWrong(svg.replaceAll(`font-size="${reach.SIZE.line}"`, 'font-size="18"'), PAGE_GROUNDS[mode]).some(m => m.startsWith('a font size of 18 draws at 11.9 px')), mode)
  }
  const { ink, accent } = reach.colors(LEVELS, 'light')
  assert.notEqual(ink, accent)
  const back = read(reach.PICTURES.light).replaceAll(`fill="${ink}"`, `fill="${accent}"`)
  assert.ok(legibleWrong(back, ['#ffffff']).some(m => m.startsWith(`${accent} on `) && m.endsWith('under 4.5')))
  // a lighter accent: the ink differs from it, and reads at 4.5 on every step, worked out here
  const lighter = { ...LEVELS, accent: { ...LEVELS.accent, light: '#00a0c0' } }
  const c = reach.colors(lighter, 'light')
  assert.notEqual(c.ink, '#00a0c0')
  for (const t of c.tints) assert.ok(ratio(c.ink, laid('#00a0c0', '#ffffff', t)) >= 4.5, `${c.ink} at ${t}`)
  assert.deepEqual(legibleWrong(reach.picture(lighter, 'light'), ['#ffffff']), [])
  // planted: a step's words faded, a word's fill-opacity, a text with no fill; a rect's attributes in another order read
  const light = read(reach.PICTURES.light)
  assert.ok(legibleWrong(light.replace(`fill="${reach.colors(LEVELS, 'light').text}">`, m => `${m.slice(0, -1)} opacity="0.3">`), ['#ffffff']).includes('<text> carries opacity, which this does not work out'))
  assert.ok(legibleWrong(light.replace('<text ', '<text fill-opacity="0.3" '), ['#ffffff']).includes('<text> carries fill-opacity, which this does not work out'))
  const label = light.match(new RegExp(`<text [^>]*>${reach.LABELS.does}</text>`))[0]
  assert.deepEqual(legibleWrong(light.replace(label, () => label.replace(`font-size="${reach.SIZE.line}"`, 'font-size="4px"')), ['#ffffff']), ['<text> has the font size 4px, which this does not work out'])
  assert.ok(legibleWrong(light.replace(/(<text [^>]*?) fill="#[0-9a-f]{6}">you do</, '$1>you do<'), ['#ffffff']).includes('a <text> with no fill of its own'))
  const rect = light.match(/<rect [^>]*\/>/)[0]
  // (its fill-opacity made 0.9 and written before its fill, whatever order the module writes them in)
  const turned = rect.replace(/ fill-opacity="[\d.]+"/, '').replace(/ fill="(#[0-9a-f]{6})"/, ' fill-opacity="0.9" fill="$1"')
  assert.match(turned, /fill-opacity="0\.9" fill="#/)
  assert.ok(legibleWrong(light.replace(rect, () => turned), ['#ffffff']).some(m => m.endsWith('under 4.5')))
})
