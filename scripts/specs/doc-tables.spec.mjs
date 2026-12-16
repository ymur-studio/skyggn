// The tables the pages hold that are made from the code (scripts/lib/doc-tables.mjs, written by
// scripts/doc-tables.mjs): each block a page holds is what the generator makes of the code, byte for
// byte; the generator writes only between the markers and, run again, changes nothing; a block gone
// stale, a marker without its pair and a name no block has each fail, naming the page; and each
// block's Markdown is what its code or data says. The block reach-levels also gives the two pictures of
// the levels, each held byte for byte, each figure in them read from its file.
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

test('reach-levels: each figure is read from the file that holds it, and a figure planted in its file changes the block, which then fails as stale', () => {
  fresh()
  const boards = readdirSync(join(ROOT, 'grafana/dashboards')).filter(f => f.endsWith('.json'))
  assert.deepEqual([LEVELS.bind, LEVELS.groups, LEVELS.dashboards], ['127.0.0.1', JSON.parse(read('grafana/contract/records.v1.json')).groups.length, boards.length])
  for (const mode of ['light', 'dark']) assert.ok(read(`docs/images/skyggn-lockup-${mode}.svg`).includes(`fill="${LEVELS.accent[mode]}"`), mode)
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
  // another address everywhere shows in the stack's cell, its step's note and the picture's words; a count past twelve throws
  const other = { ...LEVELS, bind: '127.0.0.2' }
  assert.ok(reach.make(other).includes('open on `127.0.0.2` with no login'))
  assert.equal(reach.levels(other)[1].step.note, 'open on `127.0.0.2`')
  assert.ok(reach.picture(other, 'dark').includes('aria-label="The mod, the default: install it by name; leaves nothing from skyggn. A local stack, open on 127.0.0.2:'))
  assert.throws(() => reach.make({ ...LEVELS, groups: 13 }), /a count this cannot say as a word: 13/)
  assert.throws(() => reach.make({ ...LEVELS, dashboards: 0 }), /a count this cannot say as a word: 0/)
})
