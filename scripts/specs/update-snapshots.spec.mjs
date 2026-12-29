// scripts/update-snapshots.mjs in a made-up tree, with a stand-in claude and systemd-run: it writes the drawings
// of a run that ended, failing tests or not, and leaves trees.ts as it was after any other. No real Claude Code runs.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { NO_NETWORK, bounded, endHangs, pause } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const tree = views => `// Approved drawings, one per view. Written by scripts/update-snapshots.mjs: review the diff.\nexport const TREES: Record<string, string> = {\n${Object.entries(views).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')}}\n`
const OLD = tree({ 'a-view': 'old a', 'b-view': 'old b' })
const DREW = 'SKYGGN-SNAPSHOT a-view "new a"\n'
const END = failed => `\n ${3 - failed} pass\n ${failed} fail\nRan 3 tests across 1 file. [0.10s]\n`
const WHOLE = `${DREW}\n(fail) snapshot a-view [1.00ms]\n(pass) snapshot b-view [1.00ms]\n${END(1)}`
// What the stand-in prints, then how it ends: an exit code, a signal it sends itself, or never.
const RUNS = {
  changed: [WHOLE, 1],
  mute: [WHOLE, 1],
  same: [`\n(pass) snapshot a-view [1.00ms]\n(pass) snapshot b-view [1.00ms]\n${END(0)}`, 0],
  killed: [DREW, 'SIGKILL'],
  'killed late': [WHOLE, 'SIGKILL'],
  cut: [`${DREW}\n(fail) snapshot a-view [1.00ms]\n`, 1],
  'not loaded': ['\n(fail) the file did not load\n\n 0 pass\n 1 fail\nRan 1 test across 1 file. [0.10s]\n', 1],
  hangs: [DREW, 'never'],
}

function madeUp(how) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-update-snapshots-spec-'))
  const at = join(dir, 'tree')
  for (const d of ['bin', 'tmp', 'tree/.claude-plugin', 'tree/mod/hooks', 'tree/tests/snapshots']) mkdirSync(join(dir, d), { recursive: true })
  for (const f of ['update-snapshots.mjs', 'run-tests.sh', 'lib']) cpSync(join(ROOT, 'scripts', f), join(at, 'scripts', f), { recursive: true })
  for (const f of ['package.json', 'tsconfig.json', 'tests/harness.tsx', 'tests/picture-layers.ts', 'tests/look-told.ts', 'tests/allowed-calls.txt', 'tests/allowed-hooks.txt', 'tests/snapshots.test.tsx', 'tests/other.test.tsx']) writeFileSync(join(at, f), '{}')
  const file = join(at, 'tests/snapshots/trees.ts')
  writeFileSync(file, OLD)
  const [says, end] = RUNS[how]
  const put = (name, text) => writeFileSync(join(dir, name), text, { mode: 0o755 })
  put('bin/claude', `#!${process.execPath}
const fs = require('fs')
if (process.argv[2] === '--version') { console.log('2.1.351 (Claude Code)'); process.exit(0) }
fs.appendFileSync(${JSON.stringify(join(dir, 'ran'))}, process.argv.slice(2).join(' ') + ': ' + fs.readdirSync('tests').filter(f => f.endsWith('.test.tsx')) + '\\n')
fs.writeSync(1, ${JSON.stringify(says)})
const end = ${JSON.stringify(end)}
if (end === 'never') { fs.writeFileSync(${JSON.stringify(join(dir, 'hang.pids'))}, process.pid + '\\n'); setInterval(() => {}, 1000) }
else if (typeof end === 'string') process.kill(process.pid, end)
else process.exit(end)
`)
  put('bin/systemd-run', '#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in -p) shift 2;; -*) shift;; *) break;; esac; done\nexec "$@"\n')
  // a bash that runs the whole of run-tests.sh, then ends with 2 and says nothing on stderr
  if (how === 'mute') put('bin/bash', '#!/bin/sh\n/bin/bash "$@" 2> /dev/null\nexit 2\n')
  const start = (env = {}) => {
    const child = spawn(process.execPath, [join(at, 'scripts/update-snapshots.mjs')], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, HOME: dir, TMPDIR: join(dir, 'tmp'), NODE_OPTIONS: NO_NETWORK, SKYGGN_CLAUDE: join(dir, 'bin/claude'), ...env } })
    const said = { out: '', err: '' }
    child.stdout.on('data', d => { said.out += d })
    child.stderr.on('data', d => { said.err += d })
    return { child, ended: new Promise(done => child.on('close', code => done({ code, ...said }))) }
  }
  return { dir, start, trees: () => readFileSync(file, 'utf8'), ran: () => readFileSync(join(dir, 'ran'), 'utf8'), left: () => readdirSync(join(dir, 'tmp')), done: () => { endHangs(dir); rmSync(dir, { recursive: true, force: true }) } }
}

test('a run whose tests failed writes each drawing it printed and keeps the others; it runs the one file that prints snapshot lines', async () => {
  const s = madeUp('changed')
  try {
    const r = await s.start().ended
    assert.deepEqual([r.code, r.out, r.err], [0, 'updated: a-view\n', ''])
    assert.equal(s.trees(), tree({ 'a-view': 'new a', 'b-view': 'old b' }))
    assert.equal(s.ran(), 'plugin test .: snapshots.test.tsx\n')
    assert.deepEqual(s.left(), [])
  } finally { s.done() }
  const prints = readdirSync(join(ROOT, 'tests'), { recursive: true }).filter(f => /\.tsx?$/.test(f) && readFileSync(join(ROOT, 'tests', f), 'utf8').includes('SKYGGN-SNAPSHOT'))
  assert.deepEqual(prints, ['snapshots.test.tsx'])
})

test('a run that drew nothing new says so and leaves the file as it was', async () => {
  const s = madeUp('same')
  try {
    const r = await s.start().ended
    assert.deepEqual([r.code, r.out, r.err, s.trees()], [0, 'nothing to update\n', '', OLD])
  } finally { s.done() }
})

for (const [name, how, env, says] of [
  ['killed', 'killed', {}, /did not end whole: snapshots\.test\.tsx exit=137 /],
  ['killed after its last line', 'killed late', {}, /did not end whole: snapshots\.test\.tsx exit=137 /],
  ['no last line', 'cut', {}, /did not end whole: snapshots\.test\.tsx exit=1 /],
  ['the file did not load', 'not loaded', {}, /did not end whole: snapshots\.test\.tsx exit=1 /],
  ['run-tests.sh ends with 2 and does not say why', 'mute', {}, /did not end whole/],
  ['no claude', 'changed', { SKYGGN_CLAUDE: '/nowhere/claude' }, /no claude to run: \/nowhere\/claude is not found/],
  ['no bash', 'changed', { PATH: '/nowhere' }, /bash did not start \(ENOENT\)/],
]) {
  test(`a run that did not start or did not end whole writes nothing, says so in one line and exits 1 (${name})`, async () => {
    const s = madeUp(how)
    try {
      const r = await s.start(env).ended
      assert.equal(s.trees(), OLD)
      assert.deepEqual([r.code, r.out], [1, ''])
      assert.match(r.err, /^tests\/snapshots\/trees\.ts is left as it was: .*\n$/)
      assert.match(r.err, says)
      assert.deepEqual(s.left(), [])
    } finally { s.done() }
  })
}

test('a TERM ends the run under it, writes nothing and exits 143', { timeout: 20_000 }, async () => {
  const s = madeUp('hangs')
  try {
    const { child, ended } = s.start()
    const pids = join(s.dir, 'hang.pids')
    // the file is there a moment before its text is
    const pidOf = () => (existsSync(pids) ? Number(readFileSync(pids, 'utf8')) : 0)
    for (const t0 = Date.now(); !pidOf() && Date.now() - t0 < 10_000;) await pause(50)
    const pid = pidOf()
    assert.ok(pid, 'the stand-in started')
    child.kill('SIGTERM')
    const r = await bounded(ended, 5000)
    assert.deepEqual([r.code, r.out, s.trees()], [143, 'tests/snapshots/trees.ts is left as it was: stopped by SIGTERM\n', OLD])
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    assert.deepEqual(s.left(), [])
  } finally { s.done() }
})
