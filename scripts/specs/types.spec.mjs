// The type-check must fail on a View key or an Act the mod has no arm for. Each is tried on a
// copy of the source with one more of them, by the real compiler.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const TSC = join(ROOT, 'node_modules/.bin/tsc')
const ENGINE = join(ROOT, '.claude-plugin/types/tsconfig.json')
// Without these the type-check itself fails in CI, and says so: a skip here hides nothing.
const skip = !existsSync(TSC) ? 'run npm install first' : !existsSync(ENGINE) ? 'no engine types yet: load the repository root once, so its .claude-plugin/types is laid' : false

// Type-checks a copy of the mod's source after `edit` changed one file of it.
function check(file, edit) {
  const copy = mkdtempSync(join(tmpdir(), 'skyggn-types-'))
  try {
    for (const dir of ['hooks', 'types']) cpSync(join(ROOT, 'mod', dir), join(copy, dir), { recursive: true })
    writeFileSync(join(copy, 'tsconfig.json'), JSON.stringify({ extends: ENGINE, include: ['hooks', 'types'] }))
    const source = readFileSync(join(copy, file), 'utf8')
    assert.notEqual(edit(source), source, `the edit changed nothing in ${file}`)
    writeFileSync(join(copy, file), edit(source))
    const run = spawnSync(TSC, ['-p', copy, '--noEmit'], { encoding: 'utf8' })
    return { passed: run.status === 0, said: `${run.stdout}${run.stderr}` }
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

test('a copy of the source type-checks as it stands', { skip }, () => {
  const { passed, said } = check('hooks/register.tsx', source => `${source}\n`)
  assert.equal(passed, true, said)
})

test('a View key with no arm in change() fails the type-check', { skip }, () => {
  const { passed, said } = check('types/index.d.ts', source => source.replace('export type View = {\n', 'export type View = {\n  unheardOf?: string\n'))
  assert.equal(passed, false)
  assert.match(said, /state\.ts.*"unheardOf".*not assignable to type 'never'/)
})

test('an Act with no arm in perform() fails the type-check', { skip }, () => {
  const { passed, said } = check('hooks/scenarios.ts', source => source.replace('export type Act =\n', "export type Act =\n  | { do: 'unheard-of' }\n"))
  assert.equal(passed, false)
  assert.match(said, /acts\.ts.*"unheard-of".*not assignable to type 'never'/)
})

// The rule of the files the build gate runs only on 2.1.330 and later (tests/backdrop-set.test.tsx,
// tests/backdrop-steps.test.tsx and tests/off-theme.test.tsx): each type-checks on 2.1.318's types too. What finally holds that is the type-check against 2.1.318's types, which
// CI's round on that build runs (plain scripts/ci.sh, the PATH build laying its own types in the head); a round whose types
// are 2.1.330's does not. These text pins, which run wherever the specs do, refuse the ways the file could reach
// past 2.1.318 that its text shows: the theme reached on any object (the test's own `$` among them, or a type built
// from its calls), a hook name that no file run on 2.1.318 fakes, a hook's name built while it runs or `on` handed
// on in a form not read here, and anything taken from claude-code but the kit. The house form of an import, which
// these read, is one line with single quotes.
const TESTS = join(ROOT, 'tests')
const testFiles = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? testFiles(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []))
const THEME_TESTS = readFileSync(join(ROOT, 'scripts/lib/builds.sh'), 'utf8').match(/^THEME_TESTS=\(([^)]*)\)$/m)?.[1].trim().split(/\s+/) ?? []
// A file's code lines, each trimmed, whole comment lines left out.
const codeOf = text => text.split('\n').map(line => line.trim()).filter(line => line !== '' && !line.startsWith('//'))
// A line with every quoted string's or template's content blanked, its length kept, and a comment at its end cut.
const blank = line => line.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, said => `${said[0]}${'_'.repeat(said.length - 2)}${said[0]}`).replace(/\/\/.*$/, '')
// The theme reached as a member on any object or by a key. (A local named `theme` is the file's own notes.)
const themeReached = line => /(?:\?\.|\.)\s*theme\b/.test(blank(line)) || /\[\s*['"`]theme['"`]\s*\]/.test(line)
// The theme taken out of an object by name, on one line or over several: `{ theme } = $`, `({ theme }: X)`.
const themeTakenOut = text => codeOf(text).map(blank).join('\n').match(/\{[^{}]*\btheme\b[^{}]*\}\s*(?:=(?![=>])|:\s*[\w$])/g) ?? []
// Each use of `on` in a file: the hook a call names (`on('x', ...)`), a parameter or an argument, an object's
// key, or anything else.
function onUses(text) {
  return codeOf(text).flatMap(line => [...blank(line).matchAll(/(?<![\w$.])on\b/g)].map(m => {
    const before = blank(line).slice(0, m.index)
    const after = blank(line).slice(m.index + 2)
    if (/^\s*\(/.test(after)) {
      const named = /^on\(\s*(['"`])([\w.]+)\1\s*,/.exec(line.slice(m.index))
      return named && !named[2].includes('$') ? { hook: named[2] } : { other: line }
    }
    if (/[(,]\s*$/.test(before) && /^\s*(?:[,)]|:\s*any\b)/.test(after)) return { passed: line }
    if (/^\s*:/.test(after)) return { key: line }
    return { other: line }
  }))
}

for (const name of ['backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'off-theme.test.tsx']) test(`the test file ${name}, run only on 2.1.330 and later, reaches nothing 2.1.318 lacks that its text can show`, () => {
  assert.deepEqual(THEME_TESTS, ['backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'off-theme.test.tsx'])
  const file = readFileSync(join(TESTS, name), 'utf8')
  // Its two theme fakes, the set's and the clear's, stand inside themeFakes alone, whose `on` is untyped.
  const start = Math.max(file.indexOf('\nfunction themeFakes(on: any, '), file.indexOf('\nfunction themeFakes(on: any) {'))
  assert.ok(start >= 0, 'no themeFakes(on: any, ...)')
  const end = file.indexOf('\n}\n', start)
  const fakes = [...file.matchAll(/['"`]theme\.\w+/g)]
  assert.deepEqual(fakes.map(m => m[0].slice(1)), ['theme.set', 'theme.clear'])
  assert.deepEqual(fakes.filter(m => m.index < start || m.index > end).map(m => m[0]), [])
  // The theme is reached nowhere in it: not on the test's own `$`, not in a type.
  assert.deepEqual(codeOf(file).filter(themeReached), [])
  assert.deepEqual(themeTakenOut(file), [])
  // Every hook it fakes is one a file run on 2.1.318 fakes too, but the theme's two; each named whole where it is
  // faked; and `on` goes nowhere else but as a parameter or an argument.
  const uses = onUses(file)
  const older = new Set(testFiles(TESTS).filter(path => !THEME_TESTS.includes(basename(path))).flatMap(path => onUses(readFileSync(path, 'utf8')).flatMap(use => (use.hook ? [use.hook] : []))))
  assert.ok(older.has('state.set') && older.has('store.get') && older.size > 10)
  assert.deepEqual(uses.filter(use => use.hook && !older.has(use.hook)).map(use => use.hook), ['theme.set', 'theme.clear'])
  assert.deepEqual(uses.filter(use => use.other).map(use => use.other), [])
  // It takes nothing from claude-code itself: from its kit only test, expect and mock; types only
  // from the mod and the harness; every import on one line, and none made while it runs; no export from anywhere.
  const imports = file.match(/^import\b.*$/gm) ?? []
  assert.ok(imports.length >= 2)
  assert.deepEqual(imports.filter(line => !/ from '(?:claude-code\/testing|\.\.\/mod\/hooks\/[\w/.-]+|\.\/harness)'$/.test(line)), [])
  assert.deepEqual(imports.filter(line => line.endsWith("from 'claude-code/testing'") && !/^import \{ (?:expect|mock|test)(?:, (?:expect|mock|test))* \} from/.test(line)), [])
  assert.deepEqual(imports.filter(line => /^import type\b/.test(line) && / from 'claude-code\/testing'$/.test(line)), [])
  assert.doesNotMatch(file, /\b(?:require|import)\s*\(/)
  assert.deepEqual(codeOf(file).filter(line => /^export\b/.test(line)), [])
  assert.deepEqual(codeOf(file).filter(line => /claude-code/.test(line) && line !== imports.find(i => i.endsWith("from 'claude-code/testing'"))), [])
  // Its head comment says so.
  const head = file.slice(0, file.indexOf('\nimport '))
  assert.match(head, /type-checks on 2\.1\.318's types too: its theme fakes go through the untyped `on` of\n\/\/ `themeFakes` alone/)
})

test('the pins of that file see each way it could reach past 2.1.318, and pass over the forms that do not', () => {
  for (const reach of ['await $.theme.set({ backdrop: { scene: x } })', 'type A = Parameters<typeof $.theme.set>[0]', "type B = EngineInterface['theme']", '$?.theme?.clear()', '$!.theme!.clear()']) assert.ok(themeReached(reach), reach)
  for (const plain of ["const word = 'the theme.set call'", 'seen.calls.push(`set ${e.backdrop?.scene}`)', "test('a theme. call', () => {})", 'f() // $.theme.set', "theme.answer = 'stands'", 'expect(theme.calls).toEqual([])']) assert.ok(!themeReached(plain), plain)
  for (const out of ['const { theme } = $', 'async function f({ theme }: typeof $) {', 'const {\n  theme,\n} = $', 'const { theme: t } = $']) assert.equal(themeTakenOut(out).length, 1, out)
  for (const plain of ['const theme = themeFakes(on, x)', 'f({ theme: 1 })', 'type T = { theme?: S }']) assert.equal(themeTakenOut(plain).length, 0, plain)
  const kinds = text => onUses(text).map(use => Object.keys(use)[0])
  assert.deepEqual(kinds("on('session.stop', () => ({ value: undefined }))"), ['hook'])
  assert.deepEqual(kinds('on("state.set", f)\non(`state.set`, f)'), ['hook', 'hook'])
  assert.deepEqual(kinds("on(('theme' + '.set') as never, f)\non(`theme.${verb}`, f)\nconst o = on\nf(on as never)\non[0]"), ['other', 'other', 'other', 'other', 'other'])
  assert.deepEqual(kinds("test('x', async ($, on) => {\nengine(on)\nthemeFakes(on, 'stands')\nfunction g(on: any) {}\ndrive($, pane, { do: 'switch', what: 'band', on: true })\ntest('a press on Desktop', f)\n// on('tool.judge')"), ['passed', 'passed', 'passed', 'passed', 'key'])
})

test('no test file but those the build gate runs only on 2.1.330 and later fakes the theme', () => {
  const files = testFiles(TESTS)
  assert.ok(files.some(path => path.endsWith('harness.tsx')) && files.length > 20)
  assert.deepEqual(files.filter(path => !THEME_TESTS.includes(basename(path)) && /['"`]theme\./.test(readFileSync(path, 'utf8'))).map(path => basename(path)), [])
})
