// How the files under hooks/ reach each other. No file imports register.tsx, the one module the
// manifest names, and the imports have no cycle: so the engine loads each file after every file
// it imports, and a value one file uses at load (an atom's default, a number) is there by then.
// Files that import each other in a cycle load in an order the engine picks, and a value used at
// load can be undefined. Pure: it reads files and runs nothing.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { codeOf } from '../lib/code.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
// The folder an install copies: its files are named by their path inside it, and a path out of it is no
// file this reads, so a fault (an installed copy holds nothing beside mod/).
const MOD = join(ROOT, 'mod')
const SOURCE = /\.[cm]?[jt]sx?$/
const ENTRY = 'hooks/register.tsx'
// What a relative path may leave off: an ending, or a folder's index (a type file's too).
const ENDS = ['', '.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs', '.d.ts', '/index.ts', '/index.tsx', '/index.d.ts']
const allIn = dir => readdirSync(join(MOD, dir), { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? allIn(`${dir}/${entry.name}`) : SOURCE.test(entry.name) ? [`${dir}/${entry.name}`] : [])).sort()

// Every path a file names to load another, anywhere in its text and over any number of lines:
// `from '…'` (an import, a type import, an export from), `import('…')`, a bare `import '…'` and
// `require('…')`; and `module="…"` of a Shader element, which the engine loads by reading it in the
// source. A path built while the code runs is no path this can follow, so it is a fault, and so is
// any module of a Shader in braces. A path named only in a comment is none.
function pathsOf(source) {
  const text = codeOf(source)
  const shaders = [...text.matchAll(/<Shader\b(?:[^>{]|\{[^{}]*\})*?\bmodule\s*=\s*(?:"([^"\n]*)"|'([^'\n]*)'|\{[^}]*\}?)/g)].map(m => ({ path: m[1] ?? m[2], text: m[0] }))
  const named = [...[...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`\n]*)\1/g)].map(m => m[2]), ...shaders.filter(s => s.path !== undefined).map(s => s.path)]
  const built = [...[...text.matchAll(/\b(?:import|require)\s*\(([^)]*)\)?/g)].filter(m => !/^\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`$\n]*`)\s*$/.test(m[1])).map(m => m[0]), ...shaders.filter(s => s.path === undefined).map(s => s.text)]
  return { named, built }
}

// The graph of a set of files ({ path: text }), each edge to a file of the set; and its faults.
function graphOf(files) {
  const faults = []
  const edges = new Map()
  for (const [file, text] of Object.entries(files)) {
    const { named, built } = pathsOf(text)
    for (const b of built) faults.push(`${file}: loads a path built while it runs: ${b}`)
    const to = new Set()
    // a path is relative or a package's name: one written from the root, or as a URL, is no path
    // this follows, so it is a fault
    for (const p of named.filter(p => /^(?:[/\\~]|[A-Za-z]:[/\\]|file:|[A-Za-z][\w+.-]*:\/\/)/.test(p))) faults.push(`${file}: names ${p}, which is neither relative nor a package's name`)
    for (const p of named.filter(p => p.startsWith('.'))) {
      const base = normalize(join(dirname(file), p)).replace(/\.[cm]?js$/, '')
      const hit = ENDS.map(end => base + end).find(f => Object.hasOwn(files, f))
      if (hit) to.add(hit)
      else faults.push(`${file}: names ${p}, which is no file ${base.startsWith('hooks/') ? 'under hooks' : 'this reads'}`)
    }
    edges.set(file, [...to].sort())
  }
  for (const [file, to] of edges) if (to.includes(ENTRY)) faults.push(`${file} imports ${ENTRY}`)
  // a cycle, found by a walk that keeps the path it is on
  const state = new Map()
  const walk = (file, path) => {
    state.set(file, 'on')
    for (const next of edges.get(file) ?? []) {
      if (state.get(next) === 'on') faults.push(`a cycle: ${[...path.slice(path.indexOf(next)), next].join(' -> ')}`)
      else if (!state.has(next)) walk(next, [...path, next])
    }
    state.set(file, 'done')
  }
  for (const file of [...edges.keys()].sort()) if (!state.has(file)) walk(file, [file])
  return { edges, faults }
}

// The files of a graph that register.tsx reaches by no edge, those of hooks/look/ left out.
function unreached(edges) {
  const reached = new Set([ENTRY])
  const reach = file => { for (const next of edges.get(file) ?? []) if (!reached.has(next)) { reached.add(next); reach(next) } }
  reach(ENTRY)
  return [...edges.keys()].filter(file => !file.startsWith('hooks/look/') && !reached.has(file))
}

// The files under hooks, and every file outside it that one of them names by a relative path (and
// what that names, on and on), so that a cycle through a file outside hooks is seen too.
function real() {
  const files = Object.fromEntries(allIn('hooks').map(file => [file, readFileSync(join(MOD, file), 'utf8')]))
  const todo = Object.keys(files)
  while (todo.length) {
    const file = todo.pop()
    for (const p of pathsOf(files[file]).named.filter(p => p.startsWith('.'))) {
      const base = normalize(join(dirname(file), p)).replace(/\.[cm]?js$/, '')
      if (base.startsWith('..')) continue
      const hit = ENDS.map(end => base + end).find(f => Object.hasOwn(files, f) || (existsSync(join(MOD, f)) && statSync(join(MOD, f)).isFile()))
      if (hit && !Object.hasOwn(files, hit)) { files[hit] = readFileSync(join(MOD, hit), 'utf8'); todo.push(hit) }
    }
  }
  return files
}

test('no file under hooks imports register.tsx, and the imports have no cycle', () => {
  const { edges, faults } = graphOf(real())
  assert.deepEqual(faults, [])
  // the graph read is the real one: register.tsx reaches every file beside it
  assert.deepEqual(unreached(edges), [])
  assert.ok([...edges.values()].flat().length > 50)
  // and it goes on outside hooks: the contract's types, which the files beside register.tsx name
  assert.ok(edges.get(ENTRY).includes('types/index.d.ts'))
})

test('an import of register.tsx, a cycle and an edge written any other way are each caught', () => {
  const ok = { 'hooks/register.tsx': "import { a } from './a'\n", 'hooks/a.ts': "import type { B } from './b'\n", 'hooks/b.ts': '', 'hooks/look/kit.ts': '', 'hooks/look/index.ts': "import { kit } from './kit'\n" }
  assert.deepEqual(graphOf(ok).faults, [])
  assert.deepEqual(graphOf(ok).edges.get('hooks/look/index.ts'), ['hooks/look/kit.ts'])
  const caught = files => graphOf({ ...ok, ...files }).faults.length > 0
  // register.tsx imported, by a value, a type or an export from
  assert.ok(caught({ 'hooks/b.ts': "import { x } from './register'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import type { X } from './register.tsx'\n" }))
  assert.ok(caught({ 'hooks/look/kit.ts': "export { x } from '../register'\n" }))
  // a cycle of two, of three, through a type import alone, and of a file and itself
  assert.ok(caught({ 'hooks/b.ts': "import { a } from './a'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import { c } from './c'\n", 'hooks/c.ts': "import { a } from './a'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import type { A } from './a'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import { b } from './b'\n" }))
  // the same, written over lines, loaded while running, or as a bare import
  assert.ok(caught({ 'hooks/b.ts': "import {\n  a,\n} from './a'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "const a = await import('./a')\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import './a'\n" }))
  assert.ok(caught({ 'hooks/b.ts': "const a = require('./a')\n" }))
  // a path built while running, and a path to no file
  assert.ok(caught({ 'hooks/b.ts': "const a = await import(`./${name}`)\n" }))
  assert.ok(caught({ 'hooks/b.ts': "import { z } from './nowhere'\n" }))
  // a path from the root or as a URL, which this does not follow; a package's name is no fault
  for (const p of ['/abs/hooks/register', 'file:///abs/hooks/register.tsx', 'C:/abs/hooks/register', '~/hooks/register']) assert.ok(caught({ 'hooks/b.ts': `import { x } from '${p}'\n` }), p)
  // a cycle through a file outside hooks, and a path out of hooks to no file; the types are no fault
  const outside = graphOf({ ...ok, 'hooks/b.ts': "import { q } from '../types/loop'\n", 'types/loop.ts': "import { a } from '../hooks/a'\n" }).faults
  assert.ok(outside.some(f => f.startsWith('a cycle: ') && f.includes('types/loop.ts')), outside.join('; '))
  assert.ok(caught({ 'hooks/b.ts': "import { q } from '../types/loop'\n" }))
  assert.deepEqual(graphOf({ ...ok, 'hooks/b.ts': "import type { T } from '../types'\n", 'types/index.d.ts': '' }).faults, [])
  assert.deepEqual(graphOf({ ...ok, 'hooks/b.ts': "import { on } from 'claude-code'\nimport { x } from '@scope/pkg'\nimport { y } from 'node:fs'\n" }).faults, [])
  // a path named only in a comment is none
  assert.deepEqual(graphOf({ ...ok, 'hooks/b.ts': "// the tests take these from './register'\n/* import('./a') */\n" }).faults, [])
})

test('a shader is a file its element names: a path to no file, one put together in braces and a shader no element names are each caught', () => {
  const at = (element, files = { 'hooks/shade/rivers.ts': '' }) => graphOf({ 'hooks/register.tsx': "import { b } from './backdrop'\n", 'hooks/backdrop.tsx': `const b = () => ${element}\n`, ...files })
  const named = at('<Shader module="./shade/rivers.ts" values={{ busy: 1 }}>{still}</Shader>')
  assert.deepEqual([named.faults, unreached(named.edges)], [[], []])
  // the module after another attribute, on a line of its own
  assert.deepEqual(unreached(at('<Shader values={values}\n  module="./shade/rivers.ts">{still}</Shader>').edges), [])
  assert.deepEqual(at('<Shader module="./shade/nowhere.ts" values={values}>{still}</Shader>', {}).faults, ['hooks/backdrop.tsx: names ./shade/nowhere.ts, which is no file under hooks'])
  for (const module of ['{`./shade/${name}.ts`}', '{path}', "{'./shade/rivers.ts'}"]) assert.equal(at(`<Shader module=${module} values={values}>{still}</Shader>`).faults.length, 1, module)
  // another element's module, and a Shader named in a comment alone, name none
  for (const element of ['<Svg module="./shade/rivers.ts" />', 'still // <Shader module="./shade/rivers.ts">']) assert.deepEqual(unreached(at(element).edges), ['hooks/shade/rivers.ts'], element)
})
