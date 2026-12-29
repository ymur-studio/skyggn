// The mod's own plugin folder, mod/, which an install by name copies alone:
// - the marketplace file's one entry takes its source from ./mod, and an install by name takes skyggn@skyggn;
// - every file there is UTF-8 text, and the stack's commands are not there;
// - mod/ holds its manifest, hooks/, types/index.d.ts, README.md, LICENSE and NOTICE, and nothing else;
// - no file there is over 256 KiB, and there is no package.json, lockfile or link: Claude Code runs a package
//   manager at an install only for a plugin folder that holds a package.json and a lockfile, and Anthropic's plugin
//   directory holds back a plugin with a file over 256 KiB;
// - its files add up to under 2,000,000 bytes, the README's "under 2 MB", which its "What it copies" line says;
// - its LICENSE and NOTICE are the root's, byte for byte;
// - its manifest is the root's but for the root's hooks key and its types path, each key compared as parsed JSON, so
//   the manifest the tests and the session checks load (the root's) and the one that ships (mod/'s) say the same; and
//   no other key of either holds a string that starts with ./, which would name a file under the root in one and
//   under mod/ in the other;
// - the option backdrop of each manifest offers off and then the ideas of mod/hooks/look, in their order, and the option
//   backdropLabels the words of the look fold's menu, in theirs;
// - the version the pane shows (VERSION in mod/hooks/scenarios.ts), package.json's and its lock's are the manifest's;
// - its README gives the line that installs skyggn by name and the oldest tested build, in at least 40 words, the
//   least validate's directory finding asks of a plugin's README;
// - there is no hooks/hooks.json at the root, tracked or not: with one there, Claude Code loads neither copy of the
//   mod; and no tracked file is under a root hooks/ or types/;
// - .gitignore leaves out what a session that loads mod/ alone writes there, and nothing that ships.
// What a commit would hold is read with git: tracked files and new ones git does not ignore. Where the repo's root is
// not the top of a git checkout that listing is empty, and the tests that read it are skipped; the others run on the
// files themselves.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

import { VERSION } from '../../mod/hooks/scenarios.ts'
import { TESTED } from '../lib/doctor.mjs'
import { loadLook } from '../lib/look.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const read = rel => readFileSync(join(ROOT, rel))
const json = rel => JSON.parse(read(rel).toString('utf8'))

export const LARGEST = 256 * 1024
export const MOST_BYTES = 2_000_000
export const LEAST_WORDS = 40
// The names a package manager reads as a package or its lock.
const PACKAGES = new Set(['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb'])
// The files at mod/'s top and in its .claude-plugin/ and types/; the files under hooks/ are free.
const TOP_FILES = ['.claude-plugin/plugin.json', 'types/index.d.ts', 'README.md', 'LICENSE', 'NOTICE']
const SHIPPED = [...TOP_FILES, 'hooks/hooks.json']
// The root's hooks file, which with mod/'s stops both from loading.
const ROOT_HOOKS = 'hooks/hooks.json'

// What a commit would hold under `paths` in the repo at `cwd`, by git, each { path, size, link }: the tracked files and
// the new ones git does not ignore, or with `tracked` the tracked files alone. Null when `cwd` is not the top of a git
// checkout (a plain copy inside another repo's folder among those cases) or git cannot list there. `env` is git's
// environment, the caller's when not given.
function listed(cwd, paths, env, { tracked = false } = {}) {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, env, encoding: 'utf8' })
  if (top.status !== 0 || realpathSync(top.stdout.trim()) !== realpathSync(cwd)) return null
  const which = tracked ? ['--cached'] : ['--cached', '--others', '--exclude-standard']
  const r = spawnSync('git', ['ls-files', '-z', ...which, '--', ...paths], { cwd, env, encoding: 'utf8' })
  if (r.status !== 0) return null
  return [...new Set(r.stdout.split('\0').filter(Boolean))].flatMap(path => {
    let st
    try { st = lstatSync(join(cwd, path)) } catch { return [] }
    return [{ path, size: st.size, link: st.isSymbolicLink() ? readlinkSync(join(cwd, path)) : null }]
  })
}

// Every string a parsed JSON value holds, at any depth.
const stringsOf = v => (typeof v === 'string' ? [v] : v !== null && typeof v === 'object' ? Object.values(v).flatMap(stringsOf) : [])

// The words of a Markdown text outside its fenced code blocks (``` or ~~~): each run of non-space that holds a letter.
const proseWords = text => text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1$/gm, '').split(/\s+/).filter(w => /[A-Za-z]/.test(w)).length

// What is wrong with the folder, one line each. `files`: mod/'s files as listed, by path from the root; `left`: the
// tracked files under a root hooks/ or types/; `rootHooks`: whether a hooks/hooks.json is at the root, tracked or not;
// `market`, `root`, `mod`: the marketplace file and the two manifests, parsed; `bytes`: the root's and mod/'s LICENSE
// and NOTICE; `readme`: mod/README.md's text; `floor`: the oldest tested build.
export function folderWrong({ files, left, rootHooks, market, root, mod, bytes, readme, floor }) {
  const out = []
  const entries = market?.plugins ?? []
  if (entries.length !== 1) out.push(`the marketplace file lists ${entries.length} plugins, not one`)
  for (const e of entries) if (e.source !== './mod') out.push(`the marketplace entry ${e.name} takes its source from ${JSON.stringify(e.source)}, not ./mod`)

  const inMod = files.map(f => ({ ...f, at: f.path.slice('mod/'.length) }))
  for (const f of inMod) {
    if (!f.path.startsWith('mod/')) out.push(`${f.path} is not under mod/`)
    else if (!TOP_FILES.includes(f.at) && !f.at.startsWith('hooks/')) out.push(`${f.path}: mod/ holds its manifest, hooks/, types/index.d.ts, README.md, LICENSE and NOTICE alone`)
    if (f.size > LARGEST) out.push(`${f.path}: ${f.size} bytes, over 256 KiB`)
    if (PACKAGES.has(f.at.split('/').pop())) out.push(`${f.path}: a package or lockfile, which makes Claude Code run a package manager at an install`)
    if (f.link !== null) out.push(`${f.path}: a link, to ${f.link}`)
  }
  for (const want of SHIPPED) if (!inMod.some(f => f.at === want)) out.push(`mod/${want} is missing`)
  const sum = inMod.filter(f => f.path.startsWith('mod/')).reduce((n, f) => n + f.size, 0)
  if (sum >= MOST_BYTES) out.push(`mod/ holds ${sum} bytes, not under 2,000,000, the README's "under 2 MB"`)

  for (const name of ['LICENSE', 'NOTICE']) {
    const [a, b] = [bytes[name], bytes[`mod/${name}`]]
    if (!a || !b || !a.equals(b)) out.push(`mod/${name} differs from the root's ${name}`)
  }

  const { hooks, ...rest } = root ?? {}
  if (hooks !== './mod/hooks/hooks.json') out.push(`the root's manifest names its hooks file as ${JSON.stringify(hooks)}, not ./mod/hooks/hooks.json`)
  if (rest.types !== './mod/types/index.d.ts') out.push(`the root's manifest names its types as ${JSON.stringify(rest.types)}, not ./mod/types/index.d.ts`)
  if (mod?.types !== './types/index.d.ts') out.push(`mod/'s manifest names its types as ${JSON.stringify(mod?.types)}, not ./types/index.d.ts`)
  if ('hooks' in (mod ?? {})) out.push('mod/\'s manifest has a hooks key: its hooks/hooks.json is where Claude Code reads it')
  // every other key, as parsed values: the order of keys inside one does not count
  for (const key of new Set([...Object.keys(rest), ...Object.keys(mod ?? {})])) {
    if (key === 'hooks' || key === 'types') continue
    if (!isDeepStrictEqual(rest[key], mod?.[key])) out.push(`the manifests differ in ${key}`)
  }
  // a path in any other key: the same text names a file under the root in one manifest and under mod/ in the other
  for (const [whose, m] of [['the root\'s', rest], ['mod/\'s', mod ?? {}]]) {
    for (const [key, value] of Object.entries(m)) {
      if (key === 'hooks' || key === 'types') continue
      if (stringsOf(value).some(s => s.startsWith('./'))) out.push(`${whose} manifest gives a path from ./ in ${key}: hooks and types are the only keys that name a file`)
    }
  }

  const repo = String(root?.repository ?? '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/)?.[1]
  const line = `/plugin install ${root?.name} --marketplace ${repo}`
  if (!readme.includes(`\`\`\`text\n${line}\n\`\`\``)) out.push(`mod/README.md: no text block that holds ${line}`)
  if (!readme.includes(`Claude Code ${floor} or later`)) out.push(`mod/README.md does not say Claude Code ${floor} or later`)
  if (proseWords(readme) < LEAST_WORDS) out.push(`mod/README.md: ${proseWords(readme)} words outside its code, under ${LEAST_WORDS}`)

  if (rootHooks) out.push(`${ROOT_HOOKS}: a hooks file at the root makes Claude Code load neither copy of the mod: remove the root's hooks/`)
  for (const f of left) if (f.path !== ROOT_HOOKS) out.push(`${f.path}: a tracked file under the root's ${f.path.split('/')[0]}/, outside mod/`)
  return out
}

const FILES = listed(ROOT, ['mod'])
const LEFT = listed(ROOT, ['hooks', 'types'], undefined, { tracked: true })
const notGit = FILES === null || LEFT === null ? { skip: 'not a git checkout: what a commit would hold is not known here' } : {}
// Outside a git checkout the listing is empty, so the folder's lines say each shipped file is missing, and only that.
const UNREAD = FILES === null ? SHIPPED.map(at => `mod/${at} is missing`) : []
// What folderWrong reads, from the repo at `root`, with `files` and `left` as listed there (none when not listed).
const factsOf = (root, files, left) => {
  const readAt = rel => readFileSync(join(root, rel))
  const jsonAt = rel => JSON.parse(readAt(rel).toString('utf8'))
  // Whether a root hooks/hooks.json is there, as a file or a link, tracked, new or ignored.
  const isThere = rel => { try { lstatSync(join(root, rel)); return true } catch { return false } }
  return {
    files: files ?? [], left: left ?? [], rootHooks: isThere(ROOT_HOOKS), market: jsonAt('.claude-plugin/marketplace.json'), root: jsonAt('.claude-plugin/plugin.json'), mod: jsonAt('mod/.claude-plugin/plugin.json'),
    bytes: Object.fromEntries(['LICENSE', 'NOTICE', 'mod/LICENSE', 'mod/NOTICE'].map(f => [f, readAt(f)])), readme: readAt('mod/README.md').toString('utf8'), floor: TESTED[0],
  }
}
const facts = () => factsOf(ROOT, FILES, LEFT)
// The tree's own lines. A plant's lines are those it adds to them, so a fault in the tree fails the tree test and the
// tests it breaks, not every plant below.
const BASE = folderWrong(facts())
const added = lines => lines.filter(l => !BASE.includes(l))
// A plant: the tree's facts, changed by `change`, and the lines that adds. The sum's line is left out but where `sum`
// asks for it, so a plant of another kind does not hang on the tree's room under 2,000,000 bytes.
const SUM_LINE = 'mod/ holds '
const plant = (change, sum = false) => {
  const base = facts()
  const f = { ...structuredClone({ ...base, bytes: null }), bytes: base.bytes }
  change(f)
  return added(folderWrong(f)).filter(l => sum || !l.startsWith(SUM_LINE))
}
const withFile = (path, size = 1, link = null) => f => { f.files.push({ path, size, link }) }
const sumOf = files => files.reduce((n, x) => n + x.size, 0)

test('the tree: the marketplace entry, both manifests, LICENSE, NOTICE and mod/README.md are right, the README gives mod/\'s size as the limit has it, and mod/\'s listing in a git checkout is right', () => {
  assert.deepEqual(BASE, UNREAD)
  const copies = read('README.md').toString('utf8').split('\n').filter(l => l.startsWith('- **What it copies:**'))
  assert.equal(copies.length, 1, 'README.md: its "What it copies" lines')
  const size = `under ${MOST_BYTES / 1e6} MB`
  assert.ok(copies[0].includes(`\`mod\` folder alone, ${size},`), `README.md: its "What it copies" line does not say ${size}`)
})

test('what git lists: mod/\'s files, its hooks among them, each under mod/, under 2,000,000 bytes in all, and no tracked file under a root hooks/ or types/', notGit, () => {
  for (const at of [...SHIPPED, 'hooks/register.tsx']) assert.ok(FILES.some(x => x.path === `mod/${at}`), at)
  assert.ok(FILES.length > SHIPPED.length)
  assert.ok(FILES.every(x => x.path.startsWith('mod/')))
  assert.ok(sumOf(FILES) < MOST_BYTES, `${sumOf(FILES)} bytes`)
  assert.deepEqual(LEFT, [])
})

test('a source other than ./mod, or a second entry, is refused; the one entry from ./mod passes', () => {
  for (const source of ['./', 'mod', './mod/', './mod/hooks', '../skyggn/mod']) {
    assert.deepEqual(plant(f => { f.market.plugins[0].source = source }), [`the marketplace entry skyggn takes its source from ${JSON.stringify(source)}, not ./mod`], source)
  }
  assert.deepEqual(plant(f => { f.market.plugins.push({ name: 'other', source: './mod' }) }), ['the marketplace file lists 2 plugins, not one'])
  assert.deepEqual(plant(f => { f.market.plugins = [] }), ['the marketplace file lists 0 plugins, not one'])
  assert.deepEqual(plant(f => { f.market.plugins[0] = { source: './mod', name: f.market.plugins[0].name } }), [])
})

// Every file under mod/ on disk, by its path from the root, with its bytes.
const onDisk = (dir = 'mod') => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? onDisk(`${dir}/${e.name}`) : e.isFile() ? [[`${dir}/${e.name}`, read(`${dir}/${e.name}`)]] : []))

test('every file under mod/ is UTF-8 text, with no control character but a tab, a line feed or a carriage return', () => {
  const files = onDisk()
  assert.ok(files.some(([f]) => f === 'mod/hooks/register.tsx'))
  const wrong = files.flatMap(([f, bytes]) => {
    let text
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return [`${f} is not UTF-8`] }
    const control = text.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/)
    return control ? [`${f} holds the control character ${control[0].charCodeAt(0)}`] : []
  })
  assert.deepEqual(wrong, [])
})

test('an install by name takes skyggn@skyggn, the marketplace\'s one entry from ./mod', () => {
  const market = json('.claude-plugin/marketplace.json')
  assert.deepEqual(market.plugins.filter(p => p.source === './mod').map(p => `${p.name}@${market.name}`), ['skyggn@skyggn'])
})

test('the stack\'s commands stay outside mod/: no grafana.mjs and no scripts/ there, and package.json\'s bin is scripts/grafana.mjs', () => {
  assert.deepEqual(onDisk().map(([f]) => f).filter(f => f.endsWith('grafana.mjs') || f.startsWith('mod/scripts/')), [])
  assert.equal(json('package.json').bin?.skyggn, 'scripts/grafana.mjs')
})

test('a file beside what ships is refused at mod/\'s top, in .claude-plugin/ or in types/; a new file under hooks/ passes', () => {
  for (const path of ['mod/notes.md', 'mod/.claude-plugin/icon.png', 'mod/types/extra.d.ts', 'mod/tsconfig.json', 'mod/tests/a.test.tsx']) {
    assert.deepEqual(plant(withFile(path)), [`${path}: mod/ holds its manifest, hooks/, types/index.d.ts, README.md, LICENSE and NOTICE alone`], path)
  }
  assert.deepEqual(plant(withFile('mod/hooks/look/new-idea.ts')), [])
  assert.deepEqual(plant(withFile('mod/hooks/notes.md')), [])
  // a file listed outside mod/ is said
  assert.deepEqual(plant(withFile('hooks.json')), ['hooks.json is not under mod/'])
})

test('each file that ships missing is refused', notGit, () => {
  for (const at of SHIPPED) {
    assert.deepEqual(plant(f => { f.files = f.files.filter(x => x.path !== `mod/${at}`) }), [`mod/${at} is missing`], at)
  }
})

test('a file over 256 KiB is refused, and one of 256 KiB passes that claim', notGit, () => {
  assert.deepEqual(plant(withFile('mod/hooks/big.ts', LARGEST + 1)), [`mod/hooks/big.ts: ${LARGEST + 1} bytes, over 256 KiB`])
  assert.deepEqual(plant(f => { f.files.find(x => x.path === 'mod/hooks/scenarios.ts').size = 300_000 }), ['mod/hooks/scenarios.ts: 300000 bytes, over 256 KiB'])
  assert.deepEqual(plant(withFile('mod/hooks/big.ts', LARGEST)), [])
})

test('mod/\'s files at 2,000,000 bytes in all are refused, naming the sum; a byte under passes', notGit, () => {
  const room = MOST_BYTES - sumOf(FILES)
  assert.ok(room > 0)
  // the room filled with files of 256 KiB at most, so no file is over the size of one
  const fill = n => f => { for (let i = 0; n > 0; i++, n -= LARGEST) f.files.push({ path: `mod/hooks/fill-${i}.ts`, size: Math.min(n, LARGEST), link: null }) }
  assert.deepEqual(plant(fill(room), true), ['mod/ holds 2000000 bytes, not under 2,000,000, the README\'s "under 2 MB"'])
  assert.deepEqual(plant(fill(room + 5000), true), ['mod/ holds 2005000 bytes, not under 2,000,000, the README\'s "under 2 MB"'])
  assert.deepEqual(plant(fill(room - 1), true), [])
  // a file listed outside mod/ is not in mod/'s sum, though it would take one a byte under past it
  assert.deepEqual(plant(f => { fill(room - 1)(f); withFile('hooks.json', LARGEST)(f) }, true), ['hooks.json is not under mod/'])
})

test('a package.json or a lockfile anywhere in mod/ is refused, and a file of another name passes', () => {
  for (const name of PACKAGES) {
    assert.deepEqual(plant(withFile(`mod/hooks/${name}`)), [`mod/hooks/${name}: a package or lockfile, which makes Claude Code run a package manager at an install`], name)
  }
  assert.ok(plant(withFile('mod/package.json')).includes('mod/package.json: a package or lockfile, which makes Claude Code run a package manager at an install'))
  for (const name of ['packages.ts', 'package.json.md', 'lock.ts', 'bun.ts']) assert.deepEqual(plant(withFile(`mod/hooks/${name}`)), [], name)
})

test('a link in mod/ is refused, the same file as a file passes', notGit, () => {
  assert.deepEqual(plant(f => { f.files.find(x => x.path === 'mod/LICENSE').link = '../LICENSE' }), ['mod/LICENSE: a link, to ../LICENSE'])
  assert.deepEqual(plant(withFile('mod/hooks/look/kit-link.ts', 20, 'kit.ts')), ['mod/hooks/look/kit-link.ts: a link, to kit.ts'])
  assert.deepEqual(plant(withFile('mod/hooks/look/kit-copy.ts', 20)), [])
})

test('mod/\'s LICENSE and NOTICE are the root\'s byte for byte: a changed byte, a lost last line end, CRLF line ends or a file gone are refused', () => {
  const f = facts()
  assert.ok(f.bytes['mod/LICENSE'].equals(f.bytes.LICENSE) && f.bytes['mod/NOTICE'].equals(f.bytes.NOTICE))
  const changed = (name, to) => added(folderWrong({ ...f, bytes: { ...f.bytes, [`mod/${name}`]: to === null ? undefined : Buffer.from(to(f.bytes[name].toString('utf8'))) } }))
  assert.deepEqual(changed('NOTICE', t => t.replace('The skyggn Authors', 'The Skyggn Authors')), ['mod/NOTICE differs from the root\'s NOTICE'])
  assert.deepEqual(changed('NOTICE', t => t.replace(/\n$/, '')), ['mod/NOTICE differs from the root\'s NOTICE'])
  assert.deepEqual(changed('LICENSE', t => t.replaceAll('\n', '\r\n')), ['mod/LICENSE differs from the root\'s LICENSE'])
  assert.deepEqual(changed('LICENSE', null), ['mod/LICENSE differs from the root\'s LICENSE'])
  assert.deepEqual(changed('LICENSE', t => t), [])
})

test('mod/\'s manifest is the root\'s but for the root\'s hooks key and its types path: a wrong hooks path, a version in one alone, any other key apart, or a path from ./ in a key but hooks and types is refused', () => {
  assert.deepEqual(plant(f => { f.root.hooks = './hooks/hooks.json' }), ['the root\'s manifest names its hooks file as "./hooks/hooks.json", not ./mod/hooks/hooks.json'])
  assert.deepEqual(plant(f => { delete f.root.hooks }), ['the root\'s manifest names its hooks file as undefined, not ./mod/hooks/hooks.json'])
  assert.deepEqual(plant(f => { f.mod.version = `${f.mod.version}-other` }), ['the manifests differ in version'])
  assert.deepEqual(plant(f => { f.root.version = `${f.root.version}-other` }), ['the manifests differ in version'])
  assert.deepEqual(plant(f => { f.root.types = './types/index.d.ts' }), ['the root\'s manifest names its types as "./types/index.d.ts", not ./mod/types/index.d.ts'])
  assert.deepEqual(plant(f => { f.mod.types = './mod/types/index.d.ts' }), ['mod/\'s manifest names its types as "./mod/types/index.d.ts", not ./types/index.d.ts'])
  assert.deepEqual(plant(f => { f.mod.hooks = './hooks/hooks.json' }), ['mod/\'s manifest has a hooks key: its hooks/hooks.json is where Claude Code reads it'])
  assert.deepEqual(plant(f => { f.mod.userConfig.openButton.default = !f.mod.userConfig.openButton.default }), ['the manifests differ in userConfig'])
  assert.deepEqual(plant(f => { delete f.mod.keywords }), ['the manifests differ in keywords'])
  assert.deepEqual(plant(f => { f.root.homepage = `${f.root.homepage}/` }), ['the manifests differ in homepage'])
  // a path from ./ in a key but hooks and types, in either manifest, at the top or nested
  const both = (key, value) => f => { f.root[key] = structuredClone(value); f.mod[key] = structuredClone(value) }
  assert.deepEqual(plant(both('icon', './icon.png')), ['the root\'s manifest gives a path from ./ in icon: hooks and types are the only keys that name a file', 'mod/\'s manifest gives a path from ./ in icon: hooks and types are the only keys that name a file'])
  assert.deepEqual(plant(both('commands', ['./commands/a.md'])), ['the root\'s manifest gives a path from ./ in commands: hooks and types are the only keys that name a file', 'mod/\'s manifest gives a path from ./ in commands: hooks and types are the only keys that name a file'])
  assert.deepEqual(plant(both('mcpServers', { a: { command: 'node', args: ['./server.mjs'] } })), ['the root\'s manifest gives a path from ./ in mcpServers: hooks and types are the only keys that name a file', 'mod/\'s manifest gives a path from ./ in mcpServers: hooks and types are the only keys that name a file'])
  assert.deepEqual(plant(f => { f.mod.userConfig.openButton.default = './x'; f.root.userConfig.openButton.default = './x' }), ['the root\'s manifest gives a path from ./ in userConfig: hooks and types are the only keys that name a file', 'mod/\'s manifest gives a path from ./ in userConfig: hooks and types are the only keys that name a file'])
  // in one manifest alone: that one's line, and the two differ
  assert.deepEqual(plant(f => { f.root.icon = './mod/icon.png' }), ['the manifests differ in icon', 'the root\'s manifest gives a path from ./ in icon: hooks and types are the only keys that name a file'])
  // valid: the same new key in both with no path, and a ./ that does not start a string
  assert.deepEqual(plant(both('category', 'monitoring')), [])
  assert.deepEqual(plant(both('description', 'A mod (its files under ./hooks)')), [])
  assert.deepEqual(plant(both('keywords', ['a', 'b/./c'])), [])
  // valid: the same keys in another order, at the top and inside one option
  assert.deepEqual(plant(f => { f.mod = Object.fromEntries(Object.entries(f.mod).reverse()) }), [])
  assert.deepEqual(plant(f => { f.mod.userConfig.palette = Object.fromEntries(Object.entries(f.mod.userConfig.palette).reverse()) }), [])
  // both files the root names are there, and the root's types file is the one mod/'s names in its own folder
  const root = json('.claude-plugin/plugin.json')
  const mod = json('mod/.claude-plugin/plugin.json')
  for (const rel of [root.hooks, root.types, join('mod', mod.types)]) assert.ok(lstatSync(join(ROOT, rel)).isFile(), rel)
})

test('the option backdrop offers off and then the ideas in their order, and nothing else, in each manifest', async t => {
  const look = await loadLook(join(ROOT, 'mod/hooks/look'))
  if (look.skipped) return t.skip(look.skipped)
  for (const rel of ['.claude-plugin/plugin.json', 'mod/.claude-plugin/plugin.json']) assert.deepEqual(json(rel).userConfig.backdrop.options, ['off', ...look.index.IDEAS], rel)
})

// The menu's words are read from the one line that holds them, since the file that does is not plain Node's to load.
// Test `fold` holds the menu to those words in that order.
test('the option backdropLabels offers the words of the look fold\'s menu in their order, and nothing else, in each manifest', () => {
  const line = /^const LABEL_WORDS: .*? = \{ (.*) \}$/m.exec(readFileSync(join(ROOT, 'mod/hooks/legend.ts'), 'utf8'))?.[1] ?? ''
  const words = [...line.matchAll(/\w+: '([^']*)'/g)].map(m => m[1])
  assert.ok(words.length >= 2, 'mod/hooks/legend.ts has no line of the menu\'s words')
  for (const rel of ['.claude-plugin/plugin.json', 'mod/.claude-plugin/plugin.json']) assert.deepEqual(json(rel).userConfig.backdropLabels.options, words, rel)
})

test('the version the pane shows matches the manifest', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  assert.equal(VERSION, manifest.version)
})

test('package.json and its lock give the manifest\'s version', () => {
  const read = file => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'))
  const { version } = read('.claude-plugin/plugin.json')
  const lock = read('package-lock.json')
  assert.deepEqual([read('package.json').version, lock.version, lock.packages[''].version], [version, version, version])
})

test('mod/README.md gives the install line from the manifest, the oldest tested build, and 40 words or more outside code', () => {
  const floor = TESTED[0]
  assert.deepEqual(plant(f => { f.root.repository = 'https://github.com/another-owner/skyggn'; f.mod.repository = f.root.repository }), ['mod/README.md: no text block that holds /plugin install skyggn --marketplace another-owner/skyggn'])
  const line = '/plugin install skyggn --marketplace ymur-studio/skyggn'
  const wrongLine = [`mod/README.md: no text block that holds ${line}`]
  assert.deepEqual(plant(f => { f.readme = f.readme.replace('```text\n', '```\n') }), wrongLine)
  assert.deepEqual(plant(f => { f.readme = f.readme.replace('```text\n', '~~~text\n').replace(`${line}\n\`\`\``, `${line}\n~~~`) }), wrongLine)
  assert.deepEqual(plant(f => { f.readme = f.readme.replace(line, '/plugin install skyggn') }), wrongLine)
  assert.deepEqual(plant(f => { f.readme = f.readme.replace(line, line.replace(' --marketplace ', ' --marketplace=')) }), wrongLine)
  assert.deepEqual(plant(f => { f.readme = f.readme.replace(line, `${line} `) }), wrongLine)
  assert.deepEqual(plant(f => { f.floor = '2.1.330' }), ['mod/README.md does not say Claude Code 2.1.330 or later'])
  assert.deepEqual(plant(f => { f.readme = f.readme.replace(`Claude Code ${floor} or later`, `Claude Code ${floor} and later`) }), [`mod/README.md does not say Claude Code ${floor} or later`])
  assert.deepEqual(plant(f => { f.readme = f.readme.replace(`Claude Code ${floor} or later`, `Claude Code  ${floor} or later`) }), [`mod/README.md does not say Claude Code ${floor} or later`])
  const short = `# skyggn\n\nA mod.\n\nInstall it in Claude Code ${floor} or later:\n\n\`\`\`text\n${line}\n\`\`\`\n`
  assert.match(plant(f => { f.readme = short }).join('\n'), /^mod\/README\.md: \d+ words outside its code, under 40$/)
  // the words of a code block are not counted
  const padded = `${short}\n\`\`\`text\n${'word '.repeat(LEAST_WORDS)}\n\`\`\`\n`
  assert.match(plant(f => { f.readme = padded }).join('\n'), /^mod\/README\.md: \d+ words outside its code, under 40$/)
  assert.match(plant(f => { f.readme = `${short}\n~~~text\n${'word '.repeat(LEAST_WORDS)}\n~~~\n` }).join('\n'), /^mod\/README\.md: \d+ words outside its code, under 40$/)
  // valid: 40 words outside code, and the block anywhere in the page
  const words = proseWords(short)
  assert.deepEqual(plant(f => { f.readme = `${short}\n${'word '.repeat(LEAST_WORDS - words)}\n` }), [])
  assert.match(plant(f => { f.readme = `${short}\n${'word '.repeat(LEAST_WORDS - words - 1)}\n` }).join('\n'), /^mod\/README\.md: 39 words outside its code, under 40$/)
  assert.deepEqual(plant(f => { f.readme = `${f.readme}\nMore words after the block.\n` }), [])
})

test('a root hooks/hooks.json, tracked or not, is refused, and so is any other tracked file under a root hooks/ or types/', () => {
  const neither = 'hooks/hooks.json: a hooks file at the root makes Claude Code load neither copy of the mod: remove the root\'s hooks/'
  const at = path => ({ path, size: 1, link: null })
  // a root hooks/hooks.json not tracked, and tracked: one line each time
  assert.deepEqual(plant(f => { f.rootHooks = true }), [neither])
  assert.deepEqual(plant(f => { f.rootHooks = true; f.left = [at('hooks/hooks.json')] }), [neither])
  // another tracked file under a root hooks/ or types/
  assert.deepEqual(plant(f => { f.left = [at('types/index.d.ts')] }), ['types/index.d.ts: a tracked file under the root\'s types/, outside mod/'])
  assert.deepEqual(plant(f => { f.left = [at('hooks/register.tsx'), at('hooks/look/kit.ts')] }), ['hooks/register.tsx: a tracked file under the root\'s hooks/, outside mod/', 'hooks/look/kit.ts: a tracked file under the root\'s hooks/, outside mod/'])
  // valid: no root hooks file and nothing tracked there (a file git does not track is not in `left`)
  assert.deepEqual(plant(f => { f.rootHooks = false; f.left = [] }), [])
})

test('the reader on a scratch copy of the tree: a root hooks/hooks.json not tracked, or a link, is refused; other new files under a root hooks/ or types/ are not, and a tracked one is', t => {
  if (spawnSync('git', ['--version']).status !== 0) return t.skip('no git here')
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-plugin-folder-'))
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    const git = (...args) => assert.equal(spawnSync('git', args, { cwd: dir, env }).status, 0, args.join(' '))
    git('init', '-q')
    // the files the reader reads, and mod/'s hooks file and types, all tracked
    for (const rel of ['.gitignore', '.claude-plugin/marketplace.json', '.claude-plugin/plugin.json', 'LICENSE', 'NOTICE', 'mod/.claude-plugin/plugin.json', 'mod/LICENSE', 'mod/NOTICE', 'mod/README.md', 'mod/hooks/hooks.json', 'mod/types/index.d.ts']) {
      mkdirSync(join(dir, rel, '..'), { recursive: true })
      copyFileSync(join(ROOT, rel), join(dir, rel))
    }
    git('add', '-A')
    // the reader as the tree test runs it, on the copy
    const lines = () => folderWrong(factsOf(dir, listed(dir, ['mod'], env), listed(dir, ['hooks', 'types'], env, { tracked: true })))
    const base = lines()
    assert.equal(base.some(l => l.startsWith(ROOT_HOOKS)), false)
    const more = () => lines().filter(l => !base.includes(l))
    const neither = 'hooks/hooks.json: a hooks file at the root makes Claude Code load neither copy of the mod: remove the root\'s hooks/'
    // a root hooks file git does not track
    mkdirSync(join(dir, 'hooks'))
    writeFileSync(join(dir, ROOT_HOOKS), '{"modules":["./register.tsx"]}\n')
    assert.deepEqual(more(), [neither])
    // as a link, to nowhere
    rmSync(join(dir, ROOT_HOOKS))
    symlinkSync('gone.json', join(dir, ROOT_HOOKS))
    assert.deepEqual(more(), [neither])
    rmSync(join(dir, ROOT_HOOKS))
    // other new files under a root hooks/ or types/ are let be until they are tracked
    mkdirSync(join(dir, 'types'))
    writeFileSync(join(dir, 'hooks/notes.txt'), 'x')
    writeFileSync(join(dir, 'types/x.d.ts'), 'x')
    assert.deepEqual(more(), [])
    git('add', 'types/x.d.ts')
    assert.deepEqual(more(), ['types/x.d.ts: a tracked file under the root\'s types/, outside mod/'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the listing holds what a commit would: in a scratch repo, new files git does not ignore, and not the ignored ones', t => {
  if (spawnSync('git', ['--version']).status !== 0) return t.skip('no git here')
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-plugin-folder-'))
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0)
    copyFileSync(join(ROOT, '.gitignore'), join(dir, '.gitignore'))
    for (const p of ['hooks', 'mod/.claude-plugin/types', 'mod/hooks']) mkdirSync(join(dir, p), { recursive: true })
    for (const p of ['hooks/hooks.json', 'hooks/.DS_Store', 'mod/.claude-plugin/types/index.d.ts', 'mod/tsconfig.json', 'mod/hooks/register.tsx']) writeFileSync(join(dir, p), 'x')
    assert.deepEqual(listed(dir, ['hooks', 'types', 'mod'], env).map(x => x.path).sort(), ['hooks/hooks.json', 'mod/hooks/register.tsx'])
    assert.deepEqual(listed(dir, ['mod'], env), [{ path: 'mod/hooks/register.tsx', size: 1, link: null }])
    // with `tracked`, the tracked files alone: a new file left out until it is added, an ignored one added by force kept
    writeFileSync(join(dir, 'hooks/.register.tsx.swp'), 'x')
    assert.deepEqual(listed(dir, ['hooks', 'types'], env, { tracked: true }), [])
    assert.equal(spawnSync('git', ['add', '-f', 'hooks/.register.tsx.swp', 'hooks/.DS_Store'], { cwd: dir, env }).status, 0)
    assert.deepEqual(listed(dir, ['hooks', 'types'], env, { tracked: true }).map(x => x.path).sort(), ['hooks/.DS_Store', 'hooks/.register.tsx.swp'])
    // outside a git checkout it is null, not empty
    const bare = mkdtempSync(join(tmpdir(), 'skyggn-plugin-folder-'))
    try { assert.equal(listed(bare, ['mod'], { ...env, GIT_CEILING_DIRECTORIES: tmpdir() }), null) } finally { rmSync(bare, { recursive: true, force: true }) }
    // a plain copy inside this repo, in a folder its .gitignore names, is no checkout either: null, not empty
    writeFileSync(join(dir, '.gitignore'), `${readFileSync(join(dir, '.gitignore'), 'utf8')}\ncopies/\n`)
    mkdirSync(join(dir, 'copies/tree/mod/hooks'), { recursive: true })
    writeFileSync(join(dir, 'copies/tree/mod/hooks/hooks.json'), '{}')
    assert.equal(listed(join(dir, 'copies/tree'), ['mod'], env), null)
    // and a folder inside the checkout that is not ignored is no top of one: null too
    assert.equal(listed(join(dir, 'mod'), ['hooks'], env), null)
    // the top itself still lists
    assert.deepEqual(listed(dir, ['mod'], env), [{ path: 'mod/hooks/register.tsx', size: 1, link: null }])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('.gitignore leaves out the types and the tsconfig a session that loads mod/ alone writes there, and nothing that ships', t => {
  if (spawnSync('git', ['--version']).status !== 0) return t.skip('no git here')
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-plugin-folder-'))
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0)
    copyFileSync(join(ROOT, '.gitignore'), join(dir, '.gitignore'))
    const asked = ['mod/.claude-plugin/types/claude-code/index.d.ts', 'mod/tsconfig.json', '.claude-plugin/types/tsconfig.json', 'tsconfig.json', 'mod/hooks/tsconfig.json', 'mod/types/index.d.ts', 'mod/.claude-plugin/plugin.json', 'mod/README.md', 'mod/LICENSE', 'mod/NOTICE', 'mod/hooks/hooks.json']
    const r = spawnSync('git', ['check-ignore', '--no-index', '--', ...asked], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(r.stdout, 'mod/.claude-plugin/types/claude-code/index.d.ts\nmod/tsconfig.json\n.claude-plugin/types/tsconfig.json\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
