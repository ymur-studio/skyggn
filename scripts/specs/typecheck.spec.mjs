// The type-check's line in the summary: whose types it used, that a clean run against another
// build's types than the engine's is a skip, never a pass, and that no engine types at all is a
// skip only where the quick run left out the check that lays them.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { typeCheckStage, typesBuild } from '../lib/typecheck.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SIGNED = join(ROOT, '.claude-plugin/types/claude-code/index.d.ts')
const SCRIPT = join(ROOT, 'scripts/type-check.mjs')

test('the build that wrote the types is read off their first line', () => {
  assert.equal(typesBuild('// Written by Claude Code 2.1.318.\n// Claude Code function hooks: the plugin API\'s TypeScript declarations.\n'), '2.1.318')
  assert.equal(typesBuild('// Written by Claude Code 2.1.325.'), '2.1.325')
  assert.equal(typesBuild('// Written by Claude Code 3.0.\n'), '3.0')
  // Only the first line signs them, and a file that says nothing names no build.
  assert.equal(typesBuild('declare module "claude-code" {}\n// Written by Claude Code 2.1.318.\n'), '')
  assert.equal(typesBuild(''), '')
})

test('clean against the engine\'s own types is a pass that names them', () => {
  assert.deepEqual(typeCheckStage({ engine: '2.1.318', types: '2.1.318', isClean: true }), { status: 'passed', why: 'with Claude Code 2.1.318\'s types' })
})

test('clean against another build\'s types is skipped, not passed, and says both builds', () => {
  const stage = typeCheckStage({ engine: '2.1.325', types: '2.1.318', isClean: true })
  assert.equal(stage.status, 'skipped')
  assert.equal(stage.why, 'clean with Claude Code 2.1.318\'s types, but the engine is 2.1.325: run the terminal check, or load the repository root once on this build, so its .claude-plugin/types is laid')
  // Types that name no build, or an engine that did not say its own, prove no more.
  assert.equal(typeCheckStage({ engine: '2.1.318', types: '', isClean: true }).status, 'skipped')
  assert.match(typeCheckStage({ engine: '2.1.318', types: '', isClean: true }).why, /^clean with types that name no build, /)
  assert.equal(typeCheckStage({ engine: '', types: '2.1.318', isClean: true }).status, 'skipped')
  assert.equal(typeCheckStage({ engine: '', types: '', isClean: true }).status, 'skipped')
})

test('a type error fails whatever the types, and still says whose they were', () => {
  assert.deepEqual(typeCheckStage({ engine: '2.1.318', types: '2.1.318', isClean: false }), { status: 'failed', why: 'with Claude Code 2.1.318\'s types: see .ci/tsc.log' })
  assert.deepEqual(typeCheckStage({ engine: '2.1.325', types: '2.1.318', isClean: false }), { status: 'failed', why: 'with Claude Code 2.1.318\'s types: see .ci/tsc.log' })
  // a log kept elsewhere is the one named
  assert.deepEqual(typeCheckStage({ engine: '2.1.318', types: '2.1.318', isClean: false, log: '/tmp/x/tsc.log' }), { status: 'failed', why: 'with Claude Code 2.1.318\'s types: see /tmp/x/tsc.log' })
  assert.deepEqual(typeCheckStage({ engine: '2.1.318', types: '2.1.318', isClean: true, log: '/tmp/x/tsc.log' }), { status: 'passed', why: 'with Claude Code 2.1.318\'s types' })
})

// Without these the type-check itself fails in CI, and says so: a skip here hides nothing.
const skip = !existsSync(join(ROOT, 'node_modules/.bin/tsc')) ? 'run npm install first' : !existsSync(SIGNED) ? 'no engine types yet: load the repository root once, so its .claude-plugin/types is laid' : false

// It keeps tsc's words in a log of its own, so the tree's .ci/tsc.log stays the type-check stage's.
test('the script prints its stage as CI reads it: a status, a tab, and why', { skip }, () => {
  const types = typesBuild(readFileSync(SIGNED, 'utf8').slice(0, 200))
  assert.match(types, /^\d+\.\d+/, 'the engine types on file name no build')
  const treeLog = join(ROOT, '.ci/tsc.log')
  const before = existsSync(treeLog) ? statSync(treeLog).mtimeMs : null
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-typecheck-log-'))
  try {
    const log = join(dir, 'tsc.log')
    const stageFor = engine => spawnSync(process.execPath, [SCRIPT, engine, log], { encoding: 'utf8' }).stdout
    assert.equal(stageFor(types), `passed\twith Claude Code ${types}'s types\n`)
    assert.match(stageFor('0.0.1'), new RegExp(`^skipped\\tclean with Claude Code ${types.replace(/\./g, '\\.')}'s types, but the engine is 0\\.0\\.1: [^\\t\\n]+\\n$`))
    assert.ok(existsSync(log), 'tsc\'s words are kept in the log named')
    assert.equal(existsSync(treeLog) ? statSync(treeLog).mtimeMs : null, before, 'the tree\'s .ci/tsc.log is left as it was')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// The tree's tsconfig names what tsc reads: the mod's two folders and the tests. The engine's
// tsconfig, which it extends, has a list of its own, written for a mod at the plugin's root. This
// test reads the tsconfig alone and has no skip, so a tree with no engine types holds the list too.
test('the tsconfig names mod/hooks, mod/types and tests for tsc to read', () => {
  assert.deepEqual(JSON.parse(readFileSync(join(ROOT, 'tsconfig.json'), 'utf8')).include, ['mod/hooks', 'mod/types', 'tests'])
})

// With that list, a type error in a file under mod/hooks or tests that nothing imports fails tsc.
// tsc does not check a .d.ts file itself (the engine's tsconfig sets skipLibCheck), so the types
// are planted by a View key that change() in mod/hooks/state.ts has no arm for. Run on a copy.
test('the type-check finds an error in a file under mod/hooks or tests that nothing imports, and a View key with no arm', { skip }, () => {
  const copy = mkdtempSync(join(tmpdir(), 'skyggn-typecheck-tree-'))
  try {
    for (const d of ['.claude-plugin', 'mod', 'tests']) cpSync(join(ROOT, d), join(copy, d), { recursive: true })
    copyFileSync(join(ROOT, 'tsconfig.json'), join(copy, 'tsconfig.json'))
    const tsc = () => spawnSync(join(ROOT, 'node_modules/.bin/tsc'), ['-p', copy, '--noEmit'], { encoding: 'utf8' })
    const clean = tsc()
    assert.equal(clean.status, 0, `${clean.stdout}${clean.stderr}`)
    const PLANT = "export const planted: number = 'not a number'\n"
    const types = join(copy, 'mod/types/index.d.ts')
    const kept = readFileSync(types, 'utf8')
    for (const [file, named, plant] of [
      ['mod/hooks/zz-planted.ts', 'mod/hooks/zz-planted.ts', () => writeFileSync(join(copy, 'mod/hooks/zz-planted.ts'), PLANT)],
      ['mod/hooks/look/zz-planted.ts', 'mod/hooks/look/zz-planted.ts', () => writeFileSync(join(copy, 'mod/hooks/look/zz-planted.ts'), PLANT)],
      ['tests/zz-planted.ts', 'tests/zz-planted.ts', () => writeFileSync(join(copy, 'tests/zz-planted.ts'), PLANT)],
      ['mod/types/index.d.ts', 'mod/hooks/state.ts', () => writeFileSync(types, kept.replace('export type View = {\n', 'export type View = {\n  unheardOf?: string\n'))],
    ]) {
      plant()
      const run = tsc()
      if (file === 'mod/types/index.d.ts') writeFileSync(types, kept)
      else rmSync(join(copy, file))
      assert.notEqual(run.status, 0, `${file}: tsc passed with the planted error`)
      assert.ok(`${run.stdout}${run.stderr}`.includes(named), `${file}: tsc did not name ${named}`)
    }
  } finally { rmSync(copy, { recursive: true, force: true }) }
})

// The script run from a copy of its own: scripts/type-check.mjs and its lib in a made-up folder,
// with engine types or none, and a stand-in tsc (a POSIX shell script) or none. Its environment is
// set here whole, so a run of this spec under SKYGGN_SKIP_TERMINAL=1 does not change what it sees.
function scriptIn({ types = false, tsc = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-typecheck-spec-'))
  mkdirSync(join(dir, 'scripts/lib'), { recursive: true })
  copyFileSync(SCRIPT, join(dir, 'scripts/type-check.mjs'))
  copyFileSync(join(ROOT, 'scripts/lib/typecheck.mjs'), join(dir, 'scripts/lib/typecheck.mjs'))
  if (types) {
    mkdirSync(join(dir, '.claude-plugin/types/claude-code'), { recursive: true })
    writeFileSync(join(dir, '.claude-plugin/types/claude-code/index.d.ts'), '// Written by Claude Code 2.1.318.\n')
  }
  if (tsc !== null) {
    mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true })
    writeFileSync(join(dir, 'node_modules/.bin/tsc'), `#!/bin/sh\necho said by tsc\nexit ${tsc}\n`)
    chmodSync(join(dir, 'node_modules/.bin/tsc'), 0o755)
  }
  const run = (env = {}, ...more) => spawnSync(process.execPath, [join(dir, 'scripts/type-check.mjs'), '2.1.318', ...more], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } }).stdout
  return { dir, run, done: () => rmSync(dir, { recursive: true, force: true }) }
}

const NO_TYPES_SKIPPED = 'skipped\tno engine types: the repository root has not been loaded here; run without SKYGGN_SKIP_TERMINAL, or load the repository root once, so its .claude-plugin/types is laid\n'
const NO_TYPES_FAILED = 'failed\tno engine types: run the terminal check, or load the repository root once, so its .claude-plugin/types is laid\n'

test('with no engine types the stage is skipped under SKYGGN_SKIP_TERMINAL=1, saying why, and fails otherwise', () => {
  const s = scriptIn()
  try {
    assert.equal(s.run({ SKYGGN_SKIP_TERMINAL: '1' }), NO_TYPES_SKIPPED)
    assert.equal(s.run(), NO_TYPES_FAILED)
    // only exactly 1 leaves the terminal check out in scripts/ci/head.sh, so only exactly 1 skips here
    for (const said of ['0', '', 'true', 'yes', ' 1', '1 ', '01']) assert.equal(s.run({ SKYGGN_SKIP_TERMINAL: said }), NO_TYPES_FAILED, JSON.stringify(said))
  } finally { s.done() }
})

test('with engine types the stage is what tsc and the types say, SKYGGN_SKIP_TERMINAL or not', () => {
  const clean = scriptIn({ types: true, tsc: 0 })
  const dirty = scriptIn({ types: true, tsc: 1 })
  const noTsc = scriptIn({ types: true })
  try {
    for (const env of [{}, { SKYGGN_SKIP_TERMINAL: '1' }]) {
      assert.equal(clean.run(env), 'passed\twith Claude Code 2.1.318\'s types\n')
      assert.equal(dirty.run(env), 'failed\twith Claude Code 2.1.318\'s types: see .ci/tsc.log\n')
      assert.equal(noTsc.run(env), 'failed\trun npm install first\n')
    }
  } finally { clean.done(); dirty.done(); noTsc.done() }
})

test('tsc\'s words go to .ci/tsc.log unless a log file is named, and a failure names the one written', () => {
  const dirty = scriptIn({ types: true, tsc: 1 })
  const clean = scriptIn({ types: true, tsc: 0 })
  try {
    const own = join(dirty.dir, 'elsewhere/tsc.log')
    assert.equal(dirty.run({}, own), `failed\twith Claude Code 2.1.318's types: see ${own}\n`)
    assert.equal(readFileSync(own, 'utf8'), 'said by tsc\n')
    assert.equal(existsSync(join(dirty.dir, '.ci/tsc.log')), false, 'the default log is not written beside a named one')
    assert.equal(dirty.run(), 'failed\twith Claude Code 2.1.318\'s types: see .ci/tsc.log\n')
    assert.equal(readFileSync(join(dirty.dir, '.ci/tsc.log'), 'utf8'), 'said by tsc\n')
    // a clean run keeps its log where it is named too
    const cleanLog = join(clean.dir, 'tsc-clean.log')
    assert.equal(clean.run({}, cleanLog), 'passed\twith Claude Code 2.1.318\'s types\n')
    assert.equal(readFileSync(cleanLog, 'utf8'), 'said by tsc\n')
    assert.equal(existsSync(join(clean.dir, '.ci')), false)
  } finally { dirty.done(); clean.done() }
})
