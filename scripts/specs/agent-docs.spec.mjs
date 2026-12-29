// The shape of what agents read: CLAUDE.md is a short core with a map, and the rest is in topic
// files under docs/agents that nothing loads unasked. Pure: it reads files and runs nothing.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { codeOf } from '../lib/code.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const CORE = 'CLAUDE.md'
const TOPICS = 'docs/agents'
const MAX_LINES = 151 // CLAUDE.md stays under this many lines: 150 or fewer
const MAX_LINE = 400 // and no line of it longer than a few sentences
const LIMIT = 1200 // no file under mod/hooks/ longer than this, unless CLAUDE.md lists it as an exception
const EXCEPTIONS = '## Over the line limit'
const MAP = '## The map'
const LIST = '## Topic files'
// The mod's code folder, named from the repo's root as the pages name it.
const HOOKS = 'mod/hooks'

const filesIn = dir => readdirSync(join(ROOT, dir), { withFileTypes: true })
  .flatMap(e => (e.isDirectory() ? filesIn(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
// Under mod/hooks/, a dotfile (an editor's swap file, a .DS_Store) is no part of the mod, unless it
// ends as a source file does.
const shown = name => !name.startsWith('.') || /\.[cm]?[jt]sx?$/.test(name)
const hooksIn = dir => readdirSync(join(ROOT, dir), { withFileTypes: true }).filter(e => shown(e.name))
  .flatMap(e => (e.isDirectory() ? hooksIn(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const lineCount = rel => read(rel).split('\n').length - (read(rel).endsWith('\n') ? 1 : 0)
const core = () => read(CORE)
const topics = () => filesIn(TOPICS)
// The text of one section of CLAUDE.md, from its heading to the next.
const section = heading => {
  const text = core()
  const at = text.indexOf(`\n${heading}\n`)
  assert.ok(at >= 0, `CLAUDE.md has no "${heading}" section`)
  return text.slice(at + heading.length + 2).split(/\n## /)[0]
}
// A section's list items, each with the indented lines that carry it on.
const items = text => text.split('\n').reduce((all, line) => {
  if (line.startsWith('- ')) all.push(line.slice(2))
  else if (/^\s+\S/.test(line) && all.length && !/^\s+- /.test(line)) all[all.length - 1] += ` ${line.trim()}`
  return all
}, [])

test('CLAUDE.md is 150 lines or fewer, none of them longer than a few sentences', () => {
  const lines = core().replace(/\n$/, '').split('\n')
  assert.ok(lines.length < MAX_LINES, `CLAUDE.md has ${lines.length} lines`)
  const long = lines.map((l, i) => [i + 1, [...l].length]).filter(([, n]) => n > MAX_LINE)
  assert.deepEqual(long, [], 'lines of CLAUDE.md over 400 characters (line, length)')
})

test('every topic file CLAUDE.md names exists, and every file under docs/agents is named in it', () => {
  // A path counts only where it starts: old/docs/agents/x.md names no topic file.
  const named = [...new Set(core().match(/(?<![\w./-])docs\/agents\/[\w./-]*[\w/]/g) ?? [])]
  assert.ok(named.length > 0, 'CLAUDE.md names no topic file')
  for (const f of named) assert.ok(existsSync(join(ROOT, f)), `CLAUDE.md names ${f}, which is not there`)
  // Each topic file has its own line in the list at the end, which says what it holds.
  const listed = items(section(LIST)).map(item => item.match(/^`(docs\/agents\/[^`]+)`: \S/)?.[1] ?? item)
  for (const f of listed) assert.ok(f.startsWith(`${TOPICS}/`) && f.endsWith('.md') && existsSync(join(ROOT, f)), `"${LIST}" lists ${f}, which is not a topic file there`)
  for (const f of topics()) assert.ok(listed.includes(f), `${f} is not listed under "${LIST}" in CLAUDE.md`)
})

test('no topic file is called CLAUDE.md, so nothing loads one unasked, and each opens with a line on what it is', () => {
  for (const f of topics()) {
    assert.ok(f.endsWith('.md'), `${f} is not a .md file`)
    assert.notEqual(f.split('/').pop().toLowerCase(), 'claude.md', `${f} would be loaded unasked`)
    const [first, ...rest] = read(f).split('\n')
    assert.ok(first.trim().length > 20 && !first.startsWith('#'), `${f} does not open with a line on what it is and when to read it`)
    assert.ok(rest.some(l => l.startsWith('#')) && rest.some(l => l.trim() && !l.startsWith('#')), `${f} holds nothing past its opening line`)
  }
})

test('the map names every file under mod/hooks/, a folder by its name with its files in a topic file', () => {
  // Only the map counts: a file named in a working rule or an exception is not mapped.
  const text = section(MAP)
  const docs = topics().map(read).join('\n')
  const entries = readdirSync(join(ROOT, HOOKS), { withFileTypes: true }).filter(e => shown(e.name))
  // presence: the folder read is the mod's, its files and the folders in it
  assert.ok(entries.length >= 20, `${entries.length} entries under ${HOOKS}`)
  for (const e of entries) {
    if (e.isFile()) assert.ok(text.includes(`\`${HOOKS}/${e.name}\``), `the map in CLAUDE.md does not name ${HOOKS}/${e.name}`)
    else {
      assert.ok(text.includes(`\`${HOOKS}/${e.name}/\``), `the map in CLAUDE.md does not name the folder ${HOOKS}/${e.name}/`)
      for (const f of hooksIn(`${HOOKS}/${e.name}`)) assert.ok(docs.includes(`\`${f}\``), `no topic file names ${f}`)
    }
  }
})

test('each area of the map names its topic file, and every test or spec it names is there', () => {
  const lines = section(MAP).split('\n')
  const areas = lines.filter(l => l.startsWith('- **'))
  assert.ok(areas.length >= 10, `the map has ${areas.length} areas`)
  for (const a of areas) assert.match(a, /`docs\/agents\/[\w./-]+\.md`/, `this area of the map names no topic file: ${a.slice(0, 80)}`)
  // In a Tests line a name is a file of tests/ until the word spec, and a spec of scripts/specs after it,
  // or of scripts/specs/slow, where the slower ones are.
  const named = lines.map(l => l.match(/^\s*- (Tests|Specs?):(.*)$/)).filter(Boolean).flatMap(([, head, rest]) => rest.split(';').flatMap(part => {
    let kind = head === 'Tests' ? 'test' : 'spec'
    return [...part.matchAll(/\bspecs?\b|`([^`]+)`/gi)].flatMap(([word, name]) => {
      if (!name) { kind = 'spec'; return [] }
      if (name.includes('/')) return [name]
      if (kind === 'test') return [`tests/${name}.test.tsx`]
      return [['scripts/specs', 'scripts/specs/slow'].map(d => `${d}/${name}.spec.mjs`).find(f => existsSync(join(ROOT, f))) ?? `scripts/specs/${name}.spec.mjs`]
    })
  }))
  assert.ok(named.length >= 30, `the map names ${named.length} tests and specs`)
  for (const f of named) assert.ok(existsSync(join(ROOT, f)), `the map names ${f}, which is not there`)
})

// Each path of the mod that a page gives as a whole code span, one starting hooks/, types/, mod/hooks/ or mod/types/,
// and what is wrong with it, as file: path: fault. A path written from inside the mod (`hooks/x`, `types/x`) is not
// named in full; a path not there, or a folder that is a file, is wrong too. `named` counts the paths read.
export function modPathsWrong(docs, exists = p => existsSync(join(ROOT, p)), isDir = p => statSync(join(ROOT, p)).isDirectory()) {
  const out = []
  let named = 0
  for (const [f, text] of Object.entries(docs)) {
    for (const [, path] of text.matchAll(/`((?:mod\/)?(?:hooks|types)\/[\w./-]*)`/g)) {
      named++
      if (!path.startsWith('mod/')) out.push(`${f}: ${path}: not named in full, as mod/${path}`)
      else if (!exists(path)) out.push(`${f}: ${path}: not there`)
      else if (path.endsWith('/') && !isDir(path)) out.push(`${f}: ${path}: named as a folder`)
    }
  }
  return { named, out }
}

test('every file under mod/hooks/ or mod/types/ that CLAUDE.md or a topic file names exists, each named in full', () => {
  const docs = Object.fromEntries([CORE, ...topics()].map(f => [f, read(f)]))
  const { named, out } = modPathsWrong(docs)
  assert.deepEqual(out, [])
  // presence: the pages name the mod's files over a hundred times
  assert.ok(named >= 100, `${named} paths of the mod named`)
  // planted: a file that is not there, a file and a folder written from inside the mod, the types the same way,
  // a file named as a folder (not there, as the system reads it), and a folder that is a file
  const at = text => modPathsWrong({ ...docs, 'docs/agents/x.md': text }).out
  assert.deepEqual(at('`mod/hooks/nope.ts`'), ['docs/agents/x.md: mod/hooks/nope.ts: not there'])
  assert.deepEqual(at('`hooks/register.tsx`'), ['docs/agents/x.md: hooks/register.tsx: not named in full, as mod/hooks/register.tsx'])
  assert.deepEqual(at('`hooks/look/`'), ['docs/agents/x.md: hooks/look/: not named in full, as mod/hooks/look/'])
  assert.deepEqual(at('`types/index.d.ts`'), ['docs/agents/x.md: types/index.d.ts: not named in full, as mod/types/index.d.ts'])
  assert.deepEqual(at('`mod/hooks/register.tsx/`'), ['docs/agents/x.md: mod/hooks/register.tsx/: not there'])
  assert.deepEqual(modPathsWrong({ 'docs/agents/x.md': '`mod/hooks/a.ts/`' }, () => true, () => false).out, ['docs/agents/x.md: mod/hooks/a.ts/: named as a folder'])
  // valid: a folder of the mod, its types, and its code folder itself
  assert.deepEqual(at('`mod/hooks/look/`, `mod/types/index.d.ts` and `mod/hooks/`'), [])
})

test('no file under mod/hooks/ is over 1,200 lines unless CLAUDE.md lists it as an exception with its reason', () => {
  // An exception's reason may go on over the indented lines below it.
  const entries = items(section(EXCEPTIONS)).map(item => item.match(/^`(mod\/hooks\/[^`]+)`:? *(.*)$/) ?? [item, item, ''])
  const listed = new Map(entries.map(([, path, why]) => [path, why]))
  const files = hooksIn(HOOKS)
  // presence: every file of the mod's code is read, those of its folders too
  assert.ok(files.length >= 30, `${files.length} files under ${HOOKS}`)
  for (const f of files) {
    const n = lineCount(f)
    if (n <= LIMIT) continue
    assert.ok(listed.has(f), `${f} has ${n} lines and is not listed under "${EXCEPTIONS}"`)
    assert.ok(listed.get(f).length >= 60, `${f} is listed under "${EXCEPTIONS}" with no reason`)
  }
  // And nothing is listed that is not over the limit: a file that was cut down, or is gone.
  for (const [f] of listed) assert.ok(existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile() && lineCount(f) > LIMIT, `${f} is listed under "${EXCEPTIONS}" but is not a file over ${LIMIT} lines`)
})

// --- every pointer between the agents' pages names a heading the page it names holds ---

// A pointer between the agents' pages names the page in a code span, bare (`engine.md`) or by its path
// (`docs/agents/engine.md`), and the heading in double quotes in the same sentence: `engine.md`, "Loads and reloads".
// Each quoted heading of such a sentence, outside its code spans, that the page named does not hold, as file:line: what
// is wrong; and a page so named that is no topic file. A name in capitals (`README.md`, `CLAUDE.md`) is no topic file's. The sentence runs from the code span to the next page named, or to a full stop, a semicolon or the line's end.
export function headingPointersWrong(docs) {
  const topic = name => Object.keys(docs).find(f => f.startsWith(`${TOPICS}/`) && f.split('/').pop() === name)
  const headings = f => new Set(docs[f].split('\n').filter(l => /^#{1,6} /.test(l)).map(l => l.replace(/^#+ /, '').trim()))
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    text.split('\n').forEach((line, i) => {
      const named = []
      const plain = line.replace(/`([^`\n]+)`/g, (m, span) => {
        const page = span.match(/^(?:docs\/agents\/)?([\w-]+\.md)$/)
        if (!page || /^[A-Z]/.test(page[1])) return '``'
        named.push(page[1])
        return `\u0001${named.length - 1}\u0001`
      })
      for (const m of plain.matchAll(/\u0001(\d+)\u0001([^\u0001]*)/g)) {
        const sentence = m[2].split(/[.;](?:\s|$)/)[0]
        const quoted = [...sentence.matchAll(/"([^"]+)"/g)].map(q => q[1])
        if (!quoted.length) continue
        const page = topic(named[Number(m[1])])
        if (!page) { out.push(`${f}:${i + 1}: ${named[Number(m[1])]} is no topic file under ${TOPICS}`); continue }
        for (const h of quoted) if (!headings(page).has(h)) out.push(`${f}:${i + 1}: ${page} has no heading "${h}"`)
      }
    })
  }
  return out
}

test('every pointer between the agents\' pages, a page named in a code span and a heading in quotes, finds that heading', () => {
  const docs = Object.fromEntries([CORE, ...topics()].map(f => [f, read(f)]))
  assert.deepEqual(headingPointersWrong(docs), [])
  // presence: the pages point to one another in that form, a dozen times at least
  const count = Object.values(docs).join('\n').match(/`(?:docs\/agents\/)?[a-z][\w-]*\.md`, "[^"]+"/g) ?? []
  assert.ok(count.length >= 12, `${count.length} pointers`)
})

test('a pointer to a heading renamed or gone, or to a page that is no topic file, fails; a quote in code or in the next sentence is not read', () => {
  const docs = { 'docs/agents/a.md': 'x\n\n## The store\n\n### Loads and reloads\n', 'CLAUDE.md': 'x\n' }
  const at = text => headingPointersWrong({ ...docs, 'docs/agents/b.md': text })
  // valid: the bare name and the path, a heading of any depth, two headings in one sentence, a quote in a code span or
  // in the sentence after, a page named with no heading quoted
  for (const valid of [
    'As `a.md`, "The store" says.', 'As `docs/agents/a.md`, "Loads and reloads" says.', 'As `a.md`, "The store" and "Loads and reloads" say.',
    'In `a.md`, never `x="y"`.', 'See `a.md`. Then "a quote of no heading".', 'It is in `a.md`; "a quote" after.', 'It is in `a.md`.', '`README.md` says "x".',
  ]) assert.deepEqual(at(`${valid}\n`), [], valid)
  // planted: a heading renamed, one of two gone, a page that is no topic file, a bare page named by the path's form
  assert.deepEqual(at('x\nAs `a.md`, "The stores" says.\n'), ['docs/agents/b.md:2: docs/agents/a.md has no heading "The stores"'])
  assert.deepEqual(at('As `a.md`, "The store" and "Reloads" say.\n'), ['docs/agents/b.md:1: docs/agents/a.md has no heading "Reloads"'])
  assert.deepEqual(at('As `rules.md`, "The store" says.\n'), ['docs/agents/b.md:1: rules.md is no topic file under docs/agents'])
  assert.deepEqual(at('As `docs/agents/c.md`, "The store" says.\n'), ['docs/agents/b.md:1: c.md is no topic file under docs/agents'])
  // planted: a heading another page points to, renamed on the real pages
  const real = Object.fromEntries([CORE, ...topics()].map(f => [f, read(f)]))
  const renamed = { ...real, 'docs/agents/engine.md': real['docs/agents/engine.md'].replace('\n### The bounds\n', '\n### The limits\n') }
  assert.ok(real['docs/agents/engine.md'].includes('\n### The bounds\n'))
  assert.ok(headingPointersWrong(renamed).some(m => /^docs\/agents\/pane\.md:\d+: docs\/agents\/engine\.md has no heading "The bounds"$/.test(m)), headingPointersWrong(renamed).join('\n'))
})

// --- every code name the agents' docs give is in the tree ---

// Where a code name has to be found: the folders that hold the code, its types, tests and stack, and the hosted workflow.
const CODE_DIRS = ['mod/hooks', 'mod/types', 'scripts', 'tests', 'internal', 'cmd', 'grafana', '.github']
// The folder whose paths count beside those of CODE_DIRS and docs/: the mod's own, its manifest, README, LICENSE and
// NOTICE among them, none of them code.
const PATH_DIRS = ['mod']
// What a session writes in mod/ when it loads mod/ alone: the engine's types and a tsconfig.json. Neither is a path or
// code of the repo's, as license.spec.mjs and .gitignore leave them out too.
const ENGINE_WRITES = new Set(['mod/.claude-plugin/types', 'mod/tsconfig.json'])
// The names the docs give that are not skyggn's own text, each with where it lives.
export const OUTSIDE_NAMES = {
  'run/identity': "a file in the stack's data folder, written at run time; the code joins it from `run` and `identity`",
  'run/otelcol.kind': "a file in the stack's data folder, written at run time; the code joins it from `run` and `otelcol.kind`",
  '.ci/look/': "the CI stage's output folder for the look's pictures, ignored by git",
  isPromptCovered: "Claude Code's own API, in its types, which the mod's build reads from outside the repo",
  SvgProps: "Claude Code's own type, in its types, which the mod's build reads from outside the repo",
  toMatchSnapshot: "a test API of other runners that the mod's sandbox does not have",
}
const EXT = 'md|mjs|cjs|js|ts|tsx|json|go|sh|ya?ml|txt|png|alloy|ini|toml|py|mod|sum'
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The code names in a text's backticks, each with its line and shape: a path (a/b, a/b/), a file
// (name.ext), camelCase or PascalCase, SCREAMING_CASE. A trailing () is not part of the name.
export function codeNames(text) {
  return text.split('\n').flatMap((line, i) => [...line.matchAll(/`([^`\n]+)`/g)].flatMap(([, raw]) => {
    const name = raw.replace(/\(\)$/, '')
    const kind = /^[\w.-]+(\/[\w.*-]+)+\/?$/.test(name) ? 'path'
      : new RegExp(`^\\.?[\\w-]+(\\.[\\w-]+)*\\.(${EXT})$`).test(name) ? 'file'
        : /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/.test(name) || /^[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*$/.test(name) ? 'camel'
          : /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(name) || /^[A-Z]{3,}$/.test(name) ? 'scream'
            : null
    return kind ? [{ line: i + 1, name, kind }] : []
  }))
}

// Whether a name is in the tree, given its paths (files and folders) and the code's text (codeText:
// the specs and tests without their strings, so a name a spec quotes, as a plant or a pin, is not
// found there): a path or a file by a path that ends with it (a * standing for any part of a name),
// or by the code that gives it; a camel or screaming name as a whole word of the code.
export function found({ name, kind }, { paths, code }) {
  if (kind === 'path' || kind === 'file') {
    const tail = new RegExp(`(^|/)${escape(name.replace(/\/$/, '')).replace(/\\\*/g, '[^/]*')}$`)
    return paths.some(p => tail.test(p)) || code.includes(name)
  }
  return new RegExp(String.raw`(?<![\w$])${escape(name)}(?![\w$])`).test(code)
}

// The names the docs give that are not found, as file:line: name, and the allow list's own faults:
// an entry the tree has after all, one no doc gives, or one with no reason.
export function namesWrong(docs, tree, allowed = OUTSIDE_NAMES) {
  const given = Object.entries(docs).flatMap(([f, text]) => codeNames(text).map(n => ({ ...n, f })))
  const missing = given.filter(n => !found(n, tree) && !(n.name in allowed)).map(n => `${n.f}:${n.line}: ${n.name}`)
  const stale = Object.entries(allowed).flatMap(([name, why]) => [
    ...(given.some(n => n.name === name) ? [] : [`${name}: allowed, and no doc gives it`]),
    ...(given.some(n => n.name === name && found(n, tree)) ? [`${name}: allowed, and the tree has it`] : []),
    ...(why.length >= 20 ? [] : [`${name}: allowed with no reason`]),
  ])
  return [...missing, ...stale]
}

// The text of a file of the code as found reads it: a spec's or a test's script without its strings,
// comments and regular expressions, and every other file whole.
const codeText = (f, text) => (/^(scripts\/specs|tests)\/.*\.(mjs|js|ts|tsx)$/.test(f) ? codeOf(text, true) : text)
// The tree at `root` as namesWrong reads it: the path of every file and folder in CODE_DIRS, PATH_DIRS and docs/ and of
// each file at the top, and the text of the code, the files of CODE_DIRS (this spec left out, since its allow list names
// every outside name). What ENGINE_WRITES names is neither.
function theTree(root = ROOT) {
  const walk = dir => readdirSync(join(root, dir), { withFileTypes: true }).flatMap(e => {
    const rel = `${dir}/${e.name}`
    return e.name === 'node_modules' || ENGINE_WRITES.has(rel) ? [] : e.isDirectory() ? [`${rel}/`, ...walk(rel)] : [rel]
  })
  // each folder named is there: one missing would take its names out of the tree unseen
  for (const d of [...CODE_DIRS, ...PATH_DIRS]) assert.ok(existsSync(join(root, d)), `${d}/ is not there`)
  const inDirs = CODE_DIRS.flatMap(d => [`${d}/`, ...walk(d)])
  const tops = readdirSync(root, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name)
  const paths = [...new Set([...PATH_DIRS.flatMap(d => [`${d}/`, ...walk(d)]), ...inDirs, ...walk('docs'), ...tops].map(p => p.replace(/\/$/, '')))]
  const self = 'scripts/specs/agent-docs.spec.mjs'
  const code = inDirs.filter(f => !f.endsWith('/') && f !== self && !/\.png$/.test(f)).map(f => codeText(f, readFileSync(join(root, f), 'utf8'))).join('\n')
  return { paths, code }
}

test('every code name in backticks in CLAUDE.md and docs/agents is in the tree, or on the short list of outside names with its reason', () => {
  const docs = Object.fromEntries([CORE, ...topics()].map(f => [f, read(f)]))
  assert.ok(codeNames(Object.values(docs).join('\n')).length > 300, 'the docs give a few hundred code names')
  assert.deepEqual(namesWrong(docs, theTree()), [])
})

test('the tree reads mod/hooks and mod/types as code and all of mod/ for paths, but never the types or the tsconfig.json a session writes in mod/', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-agent-docs-'))
  try {
    for (const d of [...CODE_DIRS, ...PATH_DIRS, 'docs', 'mod/.claude-plugin/types/claude-code']) mkdirSync(join(dir, d), { recursive: true })
    const files = {
      'mod/hooks/a.ts': 'export const madeUpHook = 1\n', 'mod/types/index.d.ts': 'export type MadeUpType = 1\n',
      'mod/.claude-plugin/plugin.json': '{ "madeUpKey": 1 }\n', 'mod/README.md': 'madeUpReadme\n', 'mod/LICENSE': 'x\n',
      'mod/.claude-plugin/types/claude-code/index.d.ts': 'export type MadeUpEngine = 1\n', 'mod/tsconfig.json': '{ "madeUpConfig": 1 }\n',
    }
    for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text)
    const tree = theTree(dir)
    // the code: what mod/hooks and mod/types hold, and nothing else of mod/
    for (const name of ['madeUpHook', 'MadeUpType']) assert.ok(tree.code.includes(name), name)
    for (const name of ['madeUpKey', 'madeUpReadme', 'MadeUpEngine', 'madeUpConfig']) assert.ok(!tree.code.includes(name), name)
    // the paths: every file of mod/ but what a session writes there
    for (const p of ['mod', 'mod/hooks/a.ts', 'mod/types/index.d.ts', 'mod/.claude-plugin', 'mod/.claude-plugin/plugin.json', 'mod/README.md', 'mod/LICENSE']) assert.ok(tree.paths.includes(p), p)
    assert.deepEqual(tree.paths.filter(p => p.startsWith('mod/.claude-plugin/types') || p.startsWith('mod/tsconfig')), [])
    // so a doc that names the engine's own type or the session's tsconfig.json finds neither, and the shipped files are found
    assert.deepEqual(namesWrong({ 'docs/agents/a.md': '`MadeUpEngine` `mod/tsconfig.json` `madeUpReadme`' }, tree, {}), ['MadeUpEngine', 'mod/tsconfig.json', 'madeUpReadme'].map(n => `docs/agents/a.md:1: ${n}`))
    assert.deepEqual(namesWrong({ 'docs/agents/a.md': '`madeUpHook` `MadeUpType` `mod/README.md` `mod/LICENSE` `mod/.claude-plugin/plugin.json`' }, tree, {}), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a code name the tree does not have fails, as do a stale or bare allow-list entry; the names the tree has pass', () => {
  const tree = { paths: ['hooks/register.tsx', 'hooks/look', 'scripts/lib/doctor.mjs', 'docs/agents/stack.md'], code: 'export const LINES = []\nexport function judgeLine(x) {}\nconst o = { $judge: 1 }\n' }
  // valid: each shape found, a trailing () and a folder's slash taken off, a * for a part of a name
  const valid = '`hooks/register.tsx`, `register.tsx`, `hooks/look/`, `scripts/lib/*.mjs`, `doctor.mjs`, `judgeLine()`, `LINES`, `docs/agents/stack.md`, `not code`, `--yes`'
  assert.deepEqual(namesWrong({ 'docs/agents/a.md': valid }, tree, {}), [])
  // planted: a name the code no longer has, a file name misspelled, a part of a word, and one the allow list gives as outside
  assert.deepEqual(namesWrong({ 'docs/agents/a.md': 'x\n`hasMoreAtTop` and `hooks/registr.tsx`, `judge`, `LINE_S`, `SvgProps`' }, tree, {}),
    ['docs/agents/a.md:2: hasMoreAtTop', 'docs/agents/a.md:2: hooks/registr.tsx', 'docs/agents/a.md:2: LINE_S', 'docs/agents/a.md:2: SvgProps'])
  assert.deepEqual(namesWrong({ 'CLAUDE.md': '`SvgProps`' }, tree, { SvgProps: "Claude Code's own type, outside the repo" }), [])
  // planted: an entry for a name the tree has, one no doc gives, one with no reason
  assert.deepEqual(namesWrong({ 'CLAUDE.md': '`judgeLine` `SvgProps`' }, tree, { judgeLine: 'a name of the code, listed by mistake', ifVersion: "Claude Code's own API, outside the repo", SvgProps: 'theirs' }),
    ['judgeLine: allowed, and the tree has it', 'ifVersion: allowed, and no doc gives it', 'SvgProps: allowed with no reason'])
})

test('a name that only a spec or a test quotes is not found: a path, a file, a camel and a screaming name, each a plant; one a spec defines is', () => {
  const spec = "const PLANT = 'scripts/lib/grafana-share.mjs grafana-share.mjs madeUpGone MADE_UP_GONE'\nassert.match(x, /madeUpRegex/)\n// madeUpComment\nexport function madeUpHelper() {}\nconst MADE_UP_KEPT = 1\n"
  const test = "it('names madeUpTitle', () => {})\n"
  const tree = { paths: ['scripts/lib/grafana.mjs', 'scripts/specs/fakes.mjs'], code: [codeText('scripts/specs/x.spec.mjs', spec), codeText('tests/x.test.ts', test), codeText('scripts/lib/a.mjs', "const s = 'madeUpInLib'")].join('\n') }
  const docs = { 'docs/agents/a.md': '`scripts/lib/grafana-share.mjs` `grafana-share.mjs` `madeUpGone` `MADE_UP_GONE` `madeUpRegex` `madeUpComment` `madeUpTitle`' }
  assert.deepEqual(namesWrong(docs, tree, {}), ['scripts/lib/grafana-share.mjs', 'grafana-share.mjs', 'madeUpGone', 'MADE_UP_GONE', 'madeUpRegex', 'madeUpComment', 'madeUpTitle'].map(n => `docs/agents/a.md:1: ${n}`))
  // valid: a name a spec defines, a file that is there, and a name in a string of the code outside the specs and tests
  assert.deepEqual(namesWrong({ 'docs/agents/a.md': '`madeUpHelper` `MADE_UP_KEPT` `fakes.mjs` `scripts/specs/fakes.mjs` `madeUpInLib`' }, tree, {}), [])
})

// Each pointer '`name` in `file`' of the pages whose name the file does not define (a function, a const,
// let, var or class, Go's func or type, or a key or method at the start of a line). The file is named
// from the root, or by its name where the tree holds one file of that name (`textOf` gives its text, or
// undefined for none).
function codePointersWrong(docs, textOf) {
  const out = []
  for (const [f, text] of Object.entries(docs)) {
    for (const [, name, file] of text.matchAll(/`([A-Za-z_]\w*)` in `([^`\s]+\.(?:mjs|ts|tsx|go|sh))`/g)) {
      const code = textOf(file)
      if (code === undefined) out.push(`${f}: ${file} is no file of the tree`)
      else if (!new RegExp(`\\b(?:function\\*?|const|let|var|class|func|type)\\s+${name}\\b|^\\s*(?:async\\s+)?${name}\\s*[(:=]`, 'm').test(code)) out.push(`${f}: ${name} is not defined in ${file}`)
    }
  }
  return out
}
const treeText = file => {
  if (existsSync(join(ROOT, file))) return read(file)
  const named = ['scripts', 'internal', 'cmd', HOOKS].flatMap(filesIn).filter(f => f.endsWith(`/${file}`))
  return named.length === 1 ? read(named[0]) : undefined
}

test('each pointer to code, a name in a file, names what that file defines; one moved or gone fails', () => {
  const docs = Object.fromEntries([CORE, ...topics()].map(f => [f, read(f)]))
  assert.deepEqual(codePointersWrong(docs, treeText), [])
  const at = text => codePointersWrong({ 'docs/agents/a.md': text }, f => ({ 'scripts/lib/p.mjs': 'export async function free(port) {}\nconst o = {\n  kill: pid => pid,\n}\n', 'v.go': 'func machinePicker() {}\n' })[f])
  assert.deepEqual(at('`free` in `scripts/lib/p.mjs`, `kill` in `scripts/lib/p.mjs` and `machinePicker` in `v.go`'), [])
  // planted: a name the file does not define, though it calls it, and a file that is not there
  assert.deepEqual(at('`pid` in `scripts/lib/p.mjs`, `free` in `scripts/p.mjs`'), ['docs/agents/a.md: pid is not defined in scripts/lib/p.mjs', 'docs/agents/a.md: scripts/p.mjs is no file of the tree'])
})
