// The atoms, declared in each file that reads or writes one. The engine's state scan takes a
// direct `read` or `update` of an atom only from a const of the same file: one imported, or
// handed to a function of another file to read, fails validate. So a file that reads or writes an
// atom makes it again, and nothing in the engine keeps two such declarations alike, or notices
// one that no file uses (validate lists a declared atom under its state reads either way). This
// spec does. Pure: it reads files and runs nothing.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { codeOf } from '../lib/code.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SOURCE = /\.[cm]?[jt]sx?$/
// The mod's own folder: its files are named here by their path inside it.
const MOD = join(ROOT, 'mod')
const allIn = dir => readdirSync(join(MOD, dir), { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? allIn(`${dir}/${entry.name}`) : SOURCE.test(entry.name) ? [`${dir}/${entry.name}`] : [])).sort()
const read = file => readFileSync(join(MOD, file), 'utf8')

// The contract's keys: the `skyggn:` block of PluginState in types/index.d.ts.
function contractKeys(types) {
  const block = types.match(/interface PluginState \{\n {4}skyggn: \{\n([\s\S]*?)\n {4}\}/)
  return block ? [...block[1].matchAll(/^ {6}(\w+)\??:/gm)].map(m => m[1]) : []
}
// The defaults the atoms take by name, and what those are made of, live in one file.
const DEFAULTS = 'hooks/defaults.ts'
const squeeze = line => line.replace(/\s+/g, '')

// The names a declaration's default is made of: its text after `as const, ` with the strings, the
// object keys and each type after `as` taken out. What is left of words is a name or a literal.
const LITERALS = new Set(['true', 'false', 'null', 'undefined'])
const namesIn = value => [...value.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''").replace(/\bas\s+[A-Za-z_$][\w$.]*(?:<[^>]*>)?(?:\[\])*/g, '').replace(/([{,]\s*)[A-Za-z_$][\w$]*\s*:/g, '$1').matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*/g)].map(m => m[0]).filter(n => !LITERALS.has(n))
// The names a file imports from defaults.ts as they are, and the names defaults.ts exports as they
// are: a name taken or given under another (`X as Y`) is neither.
const plainNames = list => list.split(',').map(s => s.trim()).filter(s => /^[A-Za-z_$][\w$]*$/.test(s))
const importedDefaults = code => [...code.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*['"]\.\/defaults(?:\.ts)?['"]/g)].flatMap(m => plainNames(m[1]))
const exportedNames = code => [...code.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from)/g)].flatMap(m => plainNames(m[1]))
// Every way a file can make a top-level name: a const, let or var (alone or taken out of an object
// or an array), a function or a class, exported or not.
const makes = (code, n) => (code.match(new RegExp(`^(?:export\\s+)?(?:declare\\s+)?(?:(?:const|let|var)\\s+(?:${n}\\b|[{[][^=]*(?<![\\w$])${n}(?![\\w$]))|(?:async\\s+)?function\\*?\\s+${n}\\b|class\\s+${n}\\b)`, 'gm')) ?? []).length

// The text of the object whose { is at `at`, with what its own objects, arrays and calls hold
// taken out, so only its own keys are left.
function levelOf(code, at) {
  let depth = 0
  let own = ''
  for (let i = at; i < code.length; i += 1) {
    const c = code[i]
    if ('{[('.includes(c)) depth += 1
    else if ('}])'.includes(c)) { depth -= 1; if (depth === 0) break }
    else if (depth === 1) own += c
  }
  return own
}

// Every fault of the atoms in a set of files ({ path: text }), given the contract's keys.
function faultsOf(files, keys) {
  const faults = []
  const decls = [] // { file, name, key, line }
  const codes = Object.fromEntries(Object.entries(files).map(([file, text]) => [file, codeOf(text)]))
  for (const [file, text] of Object.entries(files)) {
    // the code alone, its comments, strings and regular expressions blanked
    const bare = codeOf(text, true)
    // every atom( call, on one line or not, so none can hide from the line it is held to
    const calls = (bare.match(/\batom\s*\(/g) ?? []).length
    const lines = [...text.matchAll(/^const (\w+) = atom\(\{ plugin: '([\w-]+)', key: '(\w+)' \} as const, .*\)$/gm)]
    // an atom is a plain const on one line, never exported: an exported one is named as that
    for (const m of text.matchAll(/^[ \t]*export\s+(?:const|let|var)\s+(\w+)[^=\n]*=\s*atom\s*\(/gm)) faults.push(`${file}: exports the atom ${m[1]}: an atom is declared as a plain const on one line, never exported`)
    if (calls !== lines.length) faults.push(`${file}: ${calls} atom( calls, ${lines.length} of them a declaration of one line`)
    for (const m of lines) decls.push({ file, name: m[1], plugin: m[2], key: m[3], line: m[0] })
    // a file that reads or writes an atom declares it; a read written in a comment is no read
    const touched = new Set([...codes[file].matchAll(/\b(?:read|update)\(\s*\$\s*,\s*(\w+)/g)].map(m => m[1]))
    const declared = new Set(lines.map(m => m[1]))
    for (const name of touched) if (!declared.has(name)) faults.push(`${file}: reads or writes ${name} with no declaration of its own`)
    for (const name of declared) if (!touched.has(name)) faults.push(`${file}: declares ${name} and never reads or writes it`)
    for (const name of exportedNames(codes[file])) if (declared.has(name)) faults.push(`${file}: exports the atom ${name}: an atom is declared as a plain const on one line, never exported`)
    // the rules above read the names atom, read and update alone: so a file takes each from
    // claude-code as it is and uses it only in a call, and makes an atom's { plugin: … } only in
    // a declaration (strings blanked, so a word in one is no use). An object's key of that name,
    // or its type (typeof read), is no use.
    const engine = [...codes[file].matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*['"]claude-code['"]/g)]
    const taken = engine.flatMap(m => m[1].split(',').map(s => s.trim()))
    for (const s of taken) for (const m of s.matchAll(/^(atom|read|update)\s+as\s+([\w$]+)$/g)) faults.push(`${file}: takes ${m[1]} from claude-code as ${m[2]}`)
    for (const name of ['atom', 'read', 'update'].filter(n => taken.includes(n))) {
      for (const m of bare.matchAll(new RegExp(`(?<![\\w$.])${name}(?![\\w$])(?!\\s*\\()`, 'g'))) {
        const before = bare.slice(Math.max(0, m.index - 40), m.index)
        const after = bare.slice(m.index + name.length, m.index + name.length + 40)
        if (/\btypeof\s*$/.test(before) || (/[{,]\s*$/.test(before) && /^\s*\??\s*:/.test(after))) continue
        if (!engine.some(e => m.index >= e.index && m.index < e.index + e[0].length)) faults.push(`${file}: uses ${name} other than in a call`)
      }
    }
    // an object that opens with plugin: and has a key: (or a spread) at its own level is an atom's;
    // another, such as a matcher's { plugin, component }, is not
    const plugins = [...bare.matchAll(/\{\s*plugin\s*:/g)].filter(m => /(?:^|,)\s*(?:key\s*\??\s*:|\.\.\.)/.test(levelOf(bare, m.index))).length
    if (plugins !== lines.length) faults.push(`${file}: ${plugins} { plugin: … } objects, ${lines.length} of them in a declaration of one line`)
  }
  const byKey = new Map()
  for (const d of decls) {
    if (d.plugin !== 'skyggn') faults.push(`${d.file}: ${d.name} is of the plugin ${d.plugin}`)
    if (d.name !== d.key) faults.push(`${d.file}: the const ${d.name} holds the key ${d.key}`)
    ;(byKey.get(d.key) ?? byKey.set(d.key, []).get(d.key)).push(d)
  }
  for (const [key, list] of byKey) {
    const first = list[0]
    for (const d of list.slice(1)) if (squeeze(d.line) !== squeeze(first.line)) faults.push(`${key}: ${d.file} declares it unlike ${first.file}`)
  }
  const made = [...byKey.keys()].sort()
  if (JSON.stringify(made) !== JSON.stringify([...keys].sort())) faults.push(`the atoms are ${made.join(' ')}; the contract has ${[...keys].sort().join(' ')}`)
  // every name in a declaration's default is one defaults.ts exports, taken from it as it is; and
  // the names a default is made of, and what those are made of, are made once, in defaults.ts
  const defaults = codes[DEFAULTS] ?? ''
  const given = new Set(exportedNames(defaults))
  const named = new Set()
  for (const d of decls) {
    const taken = new Set(importedDefaults(codes[d.file]))
    for (const n of namesIn(d.line.slice(d.line.indexOf(' as const, ') + ' as const, '.length))) {
      named.add(n)
      if (!taken.has(n) || !given.has(n)) faults.push(`${d.file}: ${d.name}'s default names ${n}, which is not a name it takes as it is from ${DEFAULTS}`)
    }
  }
  for (const n of [...named]) for (const m of defaults.matchAll(new RegExp(`^const ${n}\\b[^=]*= (.*)$`, 'gm'))) for (const inner of namesIn(m[1])) named.add(inner)
  for (const n of named) {
    const where = Object.entries(codes).flatMap(([file, code]) => Array(makes(code, n)).fill(file))
    if (where.length !== 1 || where[0] !== DEFAULTS) faults.push(`${n} is made in ${where.join(', ') || 'no file'}, not once in ${DEFAULTS}`)
  }
  // the pane's id is written alike wherever a file makes it, each time as a plain const of a string,
  // and no file takes another name as PANE
  const panes = Object.entries(codes).flatMap(([file, code]) => [...code.matchAll(/^[ \t]*(?:export\s+)?(?:declare\s+)?(?:(?:const|let|var)\s+(?:PANE(?![\w$])|[{[][^=\n]*(?<![\w$])PANE(?![\w$]))|(?:async\s+)?function\*?\s+PANE(?![\w$])|class\s+PANE(?![\w$])).*$/gm)].map(m => ({ file, line: m[0].trimEnd() })))
  for (const p of panes) if (!/^const PANE = '[^'\n]*'$/.test(p.line)) faults.push(`${p.file}: ${p.line} is not a plain const PANE = '…'`)
  for (const p of panes) if (p.line !== panes[0].line) faults.push(`${p.file}: ${p.line} differs from ${panes[0].file}`)
  for (const [file, code] of Object.entries(codes)) if (/\bas\s+PANE(?![\w$])/.test(code)) faults.push(`${file}: takes another name as PANE`)
  return faults
}

const real = () => Object.fromEntries(allIn('hooks').map(file => [file, read(file)]))
const KEYS = contractKeys(read('types/index.d.ts'))

test('the contract has the 26 keys this spec reads', () => {
  assert.equal(KEYS.length, 26, 'the count of the contract\'s keys this spec reads: a key added to PluginState in types/index.d.ts (a new atom) raises it, and then this number changes with it')
  assert.ok(KEYS.includes('cards') && KEYS.includes('chosen'))
})

test('every atom is declared alike in each file that reads or writes it, and only there, and the atoms are the contract\'s', () => {
  const files = real()
  assert.deepEqual(faultsOf(files, KEYS), [])
  // the spec reads what is there: more than one file declares atoms, and some atoms twice
  const counts = Object.values(files).map(text => (text.match(/^const \w+ = atom\(/gm) ?? []).length).filter(Boolean)
  assert.ok(counts.length > 1, 'atoms are declared in one file only')
  assert.ok(counts.reduce((a, b) => a + b, 0) > KEYS.length)
})

test('each kind of drift is caught', () => {
  const a = "const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })\nconst NO_X = 1\n"
  const use = 'await read($, cards)\n'
  const ok = { 'hooks/a.ts': `${a.split('\n')[0]}\n${use}`, 'hooks/b.ts': `${a.split('\n')[0]}\n${use}`, [DEFAULTS]: '' }
  assert.deepEqual(faultsOf(ok, ['cards']), [])
  // a declaration that differs only in white space is the same
  assert.deepEqual(faultsOf({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace('{}, {', '{},  {') }, ['cards']), [])
  const caught = (files, keys = ['cards']) => faultsOf(files, keys).length > 0
  // a changed default, a changed shape tag, no tag, another key, another plugin, another name
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace('{}, {', '[], {') }))
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace('cards-3', 'cards-4') }))
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace(", { shape: 'cards-3' }", '') }))
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace("plugin: 'skyggn'", "plugin: 'other'") }))
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace('const cards', 'const allCards').replace('read($, cards)', 'read($, allCards)') }))
  // a key the contract does not have, and a contract key no file makes
  assert.ok(caught(ok, ['cards', 'runs']))
  assert.ok(caught({ ...ok, 'hooks/b.ts': `${ok['hooks/b.ts']}const runs = atom({ plugin: 'skyggn', key: 'runs' } as const, {})\nawait read($, runs)\n` }))
  // a declaration its file does not use, and a use with no declaration
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace(use, '') }))
  assert.ok(caught({ ...ok, 'hooks/c.ts': 'await update($, cards, () => ({}))\n' }))
  // an atom made over two lines, which the line rule would not read
  assert.ok(caught({ ...ok, 'hooks/c.ts': "const cards = atom(\n  { plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })\nawait read($, cards)\n" }))
  // a named default made outside defaults.ts, or twice, and what it is made of
  const taking = "import { NO_UNDO } from './defaults'\n"
  const named = { 'hooks/a.ts': `${taking}const undo = atom({ plugin: 'skyggn', key: 'undo' } as const, NO_UNDO)\nawait read($, undo)\n`, [DEFAULTS]: 'const NO_UNDO = { at: 0, view: EMPTY }\nconst EMPTY = {}\n\nexport { NO_UNDO }\n' }
  assert.deepEqual(faultsOf(named, ['undo']), [])
  assert.ok(caught({ ...named, 'hooks/a.ts': `const NO_UNDO = {}\n${named['hooks/a.ts']}` }, ['undo']))
  assert.ok(caught({ ...named, [DEFAULTS]: 'const NO_UNDO = { at: 0, view: EMPTY }\n\nexport { NO_UNDO }\n' }, ['undo']))
  assert.ok(caught({ ...named, 'hooks/b.ts': 'const EMPTY = {}\n' }, ['undo']))
  // a default not taken from defaults.ts: a local of any case, one made by taking it out of an
  // object, one taken under another name, and one defaults.ts does not export
  const local = (name, made) => ({ ...named, 'hooks/a.ts': `${made}\n${named['hooks/a.ts'].replace(taking, '').replaceAll('NO_UNDO', name)}` })
  assert.ok(caught(local('noUndo', 'const noUndo = { at: 1 }'), ['undo']))
  assert.ok(caught(local('NO_UNDO', 'const { NO_UNDO } = { NO_UNDO: { at: 1 } }'), ['undo']))
  assert.ok(caught({ ...named, 'hooks/a.ts': named['hooks/a.ts'].replace('{ NO_UNDO }', '{ EMPTY as NO_UNDO }') }, ['undo']))
  assert.ok(caught({ ...named, [DEFAULTS]: named[DEFAULTS].replace('export { NO_UNDO }', '') }, ['undo']))
  // a use written only in a comment is no use
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace(use, `// ${use}`) }))
  assert.ok(caught({ ...ok, 'hooks/b.ts': ok['hooks/b.ts'].replace(use, `/* ${use} */\n`) }))
  // an exported atom, inline or in a list, named as such
  const exporting = text => faultsOf({ ...ok, 'hooks/b.ts': text }, ['cards']).some(f => f.includes('exports the atom cards'))
  assert.ok(exporting(`export ${ok['hooks/b.ts']}`))
  assert.ok(exporting(`${ok['hooks/b.ts']}export { cards }\n`))
  // two panes' ids that differ, written plainly, with a type, exported inline, or with let
  assert.ok(caught({ ...ok, 'hooks/c.ts': "const PANE = 'skyggn'\n", 'hooks/d.ts': "const PANE = 'skyggn2'\n" }))
  assert.deepEqual(faultsOf({ ...ok, 'hooks/c.ts': "const PANE = 'skyggn'\n", 'hooks/d.ts': "const PANE = 'skyggn'\n" }, ['cards']), [])
  for (const d of ["const PANE: string = 'skyggn2'\n", "export const PANE = 'skyggn2'\n", "let PANE = 'skyggn2'\n", "export const PANE = 'skyggn'\n", "const { PANE } = { PANE: 'skyggn' }\n"]) assert.ok(caught({ ...ok, 'hooks/c.ts': "const PANE = 'skyggn'\n", 'hooks/d.ts': d }), d)
  assert.ok(caught({ ...ok, 'hooks/c.ts': "const PANE = 'skyggn'\n", 'hooks/d.ts': "import { OTHER as PANE } from './e'\n" }))
  // atom, read or update taken under another name or used other than in a call, and an atom made
  // by another function; a word in a string, or a read( of the file's own, is no fault
  const withEngine = { ...ok, 'hooks/b.ts': `import { atom, read, update } from 'claude-code'\n${ok['hooks/b.ts']}` }
  assert.deepEqual(faultsOf(withEngine, ['cards']), [])
  assert.deepEqual(faultsOf({ ...withEngine, 'hooks/b.ts': withEngine['hooks/b.ts'] + "const s = 'read' + `update ${read($, cards)} atom`\n" }, ['cards']), [])
  const says = (b, part, more = {}) => faultsOf({ ...withEngine, 'hooks/b.ts': b, ...more }, ['cards']).some(f => f.includes(part))
  const made = "const odd = mk({ plugin: 'skyggn', key: 'cards' } as const, {})\nvoid keep(odd)\n"
  assert.ok(says(`${withEngine['hooks/b.ts'].replace('atom, read', 'atom as mk, read')}${made}`, 'takes atom from claude-code as mk'))
  assert.ok(says(withEngine['hooks/b.ts'], 'hooks/c.ts: 1 { plugin: … } objects, 0 of them', { 'hooks/c.ts': made }))
  assert.ok(says(`${withEngine['hooks/b.ts']}const r = read\nawait r($, other)\n`, 'uses read other than in a call'))
  assert.ok(says(`${withEngine['hooks/b.ts'].replace('read, update', 'read as r, update')}await r($, other)\n`, 'takes read from claude-code as r'))
  assert.ok(says(`${withEngine['hooks/b.ts']}await [update][0]($, other, () => ({}))\n`, 'uses update other than in a call'))
  assert.ok(says(`${withEngine['hooks/b.ts']}const r = { read }\n`, 'uses read other than in a call'))
  // read's type, keys named read and update, an atom( shown in a comment, a regular expression
  // with the word, and a matcher's { plugin, component } are no fault
  for (const fine of ['type Reader = typeof read\n', 'const marks = { read: 0, update: 1 }\n', "// made as atom({ plugin: 'skyggn', key: 'cards' } as const, {})\n", 'const R = /read only/\n', "const MATCH = { plugin: 'skyggn', component: 'Pane' }\n"]) assert.deepEqual(faultsOf({ ...withEngine, 'hooks/b.ts': withEngine['hooks/b.ts'] + fine }, ['cards']), [], fine)
})

test('comments are taken out, and nothing else', () => {
  assert.equal(codeOf("a // b\nc /* d\ne */ f"), 'a     \nc     \n     f')
  // with strings, their text is blanked too, and a template's code kept
  assert.equal(codeOf("a = 'read' + `x ${read(b)} y` // c", true), "a = '    ' + `  ${read(b)}  `     ")
  assert.equal(codeOf('r = /read/g', true), 'r = /    /g')
  // a // or /* in a string, a template or a regular expression starts no comment
  for (const kept of ["const u = 'http://x' + \"/*y\"", 'const t = `a // ${b /* c */ + `d // ${e}`} // f`.trim()', 'const r = /\\/\\/[/*]/g.test(x)', 'x = a / b / c']) assert.equal(codeOf(kept).replace(/ +/g, ' '), kept.replace(' /* c */', ' ').replace(/ +/g, ' '))
  // the real files: what is blanked is only comments, and every line is kept
  for (const [file, text] of Object.entries(real())) {
    const code = codeOf(text)
    assert.equal(code.length, text.length, file)
    assert.equal(code.split('\n').length, text.split('\n').length, file)
    const bare = text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')
    assert.ok(code.replace(/\s+/g, '').length >= bare.replace(/\s+/g, '').length, file)
  }
})

test('a declaration planted in a real file that does not use it is caught', () => {
  const files = real()
  const line = Object.values(files).join('\n').match(/^const loadedAt = atom\(.*$/m)[0]
  const host = Object.keys(files).find(file => !files[file].includes('loadedAt') && files[file].includes("from 'claude-code'"))
  assert.ok(host)
  assert.notDeepEqual(faultsOf({ ...files, [host]: `${files[host]}\n${line}\n` }, KEYS), [])
})

test('the extra labels\' figures are declared in usage.ts, which writes them, and backdrop.tsx, which reads them, and in no other file: the pane and the band never read them', () => {
  const files = real()
  const declaring = Object.keys(files).filter(file => /^const usageExtra = atom\(/m.test(files[file])).sort()
  assert.deepEqual(declaring, ['hooks/backdrop.tsx', 'hooks/usage.ts'])
  assert.ok(/\bupdate\(\$, usageExtra\b/.test(codeOf(files['hooks/usage.ts'])), 'usage.ts writes them')
  assert.ok(!/\bupdate\(\$, usageExtra\b/.test(codeOf(files['hooks/backdrop.tsx'])), 'backdrop.tsx only reads them')
  assert.equal(makes(codeOf(files[DEFAULTS]), 'NO_EXTRA'), 1)
  for (const [file, text] of Object.entries(files)) if (file !== DEFAULTS) assert.equal(makes(codeOf(text), 'NO_EXTRA'), 0, file)
})
