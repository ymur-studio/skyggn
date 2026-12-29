import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { accessSync, chmodSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// scripts/run-tests.sh against a made-up mod, a stand-in claude and a stand-in systemd-run: what
// it copies, the cap it passes and the counts it adds. The real engine runs it in CI's place only
// by hand.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUNNER = join(ROOT, 'scripts', 'run-tests.sh')

// The stand-in claude answers --version with STAND_IN_VERSION (2.1.330 unless set; it may hold two
// lines), after STAND_IN_ERR on stderr when that is set, before it notes anything. Otherwise it says what it was run in and with, then prints the counts its test file asks
// for (a line `// counts <pass> <fail> [exit]` in it).
const CLAUDE = `#!/bin/sh
[ "$1" = --version ] && { [ -n "\${STAND_IN_ERR-}" ] && echo "$STAND_IN_ERR" >&2; echo "\${STAND_IN_VERSION-2.1.330 (Claude Code)}"; exit 0; }
f=$(ls tests | grep '\\.test\\.tsx$')
{ echo "run $f"; echo "cwd $(pwd)"; echo "config $CLAUDE_CONFIG_DIR"; echo "args $*"; echo "top $(ls -A | tr '\\n' ' ')"; echo "tests $(ls -A tests | tr '\\n' ' ')"; } >> "$STAND_IN_LOG"
set -- $(sed -n 's,^// counts ,,p' "tests/$f")
[ -n "$1" ] && echo "  $1 pass"
[ -n "$2" ] && echo "  $2 fail"
exit "\${3:-0}"
`
// The stand-in systemd-run notes its options, then runs what follows them.
const SYSTEMD_RUN = `#!/bin/sh
echo "systemd-run $*" >> "$STAND_IN_LOG"
while [ $# -gt 0 ]; do
  case "$1" in -p) shift 2;; -*) shift;; *) break;; esac
done
exec "$@"
`
const TOOLS = ['bash', 'sh', 'dirname', 'basename', 'mkdir', 'mktemp', 'ls', 'cp', 'rm', 'sed', 'tail', 'cat', 'grep', 'tr', 'pwd', 'true']
// Each tool is taken from /usr/bin or /bin, the first that is an executable file, its link resolved; never from the
// PATH, where a wrapper (one that runs rm again by name, or needs a folder of its own) breaks the made-up PATH. A
// tool in neither skips each test that needs the made-up PATH, naming the tool.
const toolAt = t => ['/usr/bin', '/bin'].map(d => join(d, t)).find(f => { try { accessSync(f, constants.X_OK); return statSync(f).isFile() } catch { return false } })
const TOOL_AT = Object.fromEntries(TOOLS.map(t => [t, toolAt(t)]))
const NOT_FOUND = TOOLS.filter(t => !TOOL_AT[t])
const sandbox = { skip: NOT_FOUND.length > 0 && `${NOT_FOUND.join(', ')} not in /usr/bin or /bin (each tool of the made-up PATH is taken from there)` }

function setUp({ systemdRun = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-run-tests-spec-'))
  const mod = join(dir, 'mod')
  for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests/snapshots', 'tests/terminal']) mkdirSync(join(mod, d), { recursive: true })
  writeFileSync(join(mod, '.claude-plugin', 'plugin.json'), '{}')
  writeFileSync(join(mod, 'mod', 'hooks', 'register.tsx'), '')
  writeFileSync(join(mod, 'mod', 'types', 'index.d.ts'), '')
  for (const f of ['tsconfig.json', 'package.json']) writeFileSync(join(mod, f), '{}')
  for (const f of ['harness.tsx', 'picture-layers.ts', 'look-told.ts', 'allowed-calls.txt', 'allowed-hooks.txt', 'snapshots/trees.ts', 'terminal/x.txt']) writeFileSync(join(mod, 'tests', f), '')
  writeFileSync(join(mod, 'tests', 'alpha.test.tsx'), '// counts 3 0\n')
  writeFileSync(join(mod, 'tests', 'beta.test.tsx'), '// counts 1 2 1\n')
  writeFileSync(join(mod, 'NOTES.md'), 'not copied')
  // a PATH of the tools the runner and the stand-ins use, with or without systemd-run
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  for (const t of TOOLS) symlinkSync(realpathSync(TOOL_AT[t]), join(bin, t))
  writeFileSync(join(bin, 'claude'), CLAUDE)
  chmodSync(join(bin, 'claude'), 0o755)
  if (systemdRun) {
    writeFileSync(join(bin, 'systemd-run'), SYSTEMD_RUN)
    chmodSync(join(bin, 'systemd-run'), 0o755)
  }
  const log = join(dir, 'stand-in.log')
  const run = (args = [], env = {}) => {
    const r = spawnSync(join(bin, 'bash'), [RUNNER, ...args], {
      encoding: 'utf8',
      env: { PATH: bin, HOME: dir, TMPDIR: join(dir, 'tmp'), SRC: mod, STAND_IN_LOG: log, ...env },
    })
    return { ...r, log: existsSync(log) ? readFileSync(log, 'utf8') : '' }
  }
  mkdirSync(join(dir, 'tmp'))
  return { dir, mod, run, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('a test file that is not there is refused before anything runs', sandbox, () => {
  const s = setUp()
  try {
    const r = s.run(['alpha.test.tsx', 'gone.test.tsx'])
    assert.equal(r.status, 2)
    assert.equal(r.stderr, `no test file ${join(s.mod, 'tests')}/gone.test.tsx\n`)
    assert.equal(r.log, '')
    const path = s.run(['tests/alpha.test.tsx'])
    assert.equal(path.status, 2)
    assert.match(path.stderr, /tests\/alpha\.test\.tsx: name a file of .*, not a path/)
    const noMod = s.run([], { SRC: join(s.dir, 'nowhere') })
    assert.equal(noMod.status, 2)
    assert.match(noMod.stderr, /^no mod at .*nowhere: SRC names/)
    // the same mod in the old layout, hooks/ and types/ at its top and no mod/, is no mod either
    const old = join(s.dir, 'old')
    cpSync(s.mod, old, { recursive: true })
    renameSync(join(old, 'mod', 'hooks'), join(old, 'hooks'))
    renameSync(join(old, 'mod', 'types'), join(old, 'types'))
    rmSync(join(old, 'mod'), { recursive: true })
    const oldMod = s.run(['alpha.test.tsx'], { SRC: old, WORK: join(s.dir, 'work') })
    assert.equal(oldMod.status, 2)
    assert.equal(oldMod.stderr, `no mod at ${old}: SRC names the folder that holds mod/hooks/ and .claude-plugin/\n`)
    assert.equal(oldMod.log, '')
    // and so is one whose mod/ holds no hooks/
    mkdirSync(join(old, 'mod', 'types'), { recursive: true })
    const noHooks = s.run(['alpha.test.tsx'], { SRC: old, WORK: join(s.dir, 'work') })
    assert.equal(noHooks.status, 2)
    assert.equal(noHooks.stderr, oldMod.stderr)
    assert.equal(noHooks.log, '')
    // the mod it was made from runs
    const twin = s.run(['alpha.test.tsx'], { WORK: join(s.dir, 'work') })
    assert.equal(twin.status, 0, twin.stderr)
  } finally {
    s.done()
  }
})

test('a folder with no test file is refused, not run as nothing that passed', sandbox, () => {
  const s = setUp()
  try {
    mkdirSync(join(s.dir, 'empty'))
    const empty = s.run([], { TESTS: join(s.dir, 'empty') })
    assert.equal(empty.status, 2)
    assert.equal(empty.stderr, `no test file in ${join(s.dir, 'empty')}\n`)
    assert.equal(empty.stdout, '')
    assert.equal(empty.log, '')
    const gone = s.run([], { TESTS: join(s.dir, 'nope') })
    assert.equal(gone.status, 2)
    assert.equal(gone.stderr, `no test file in ${join(s.dir, 'nope')}\n`)
    assert.equal(gone.log, '')
  } finally {
    s.done()
  }
})

test('a test file whose name starts with a dot is refused: its scratch copy would have no name of its own', sandbox, () => {
  const s = setUp()
  try {
    for (const name of ['..test.tsx', '.test.tsx', '.hidden.test.tsx']) {
      writeFileSync(join(s.mod, 'tests', name), '// counts 1 0\n')
      const r = s.run([name], { WORK: join(s.dir, 'work') })
      assert.equal(r.status, 2, name)
      assert.equal(r.stderr, `${name}: a test file's name starts with a letter or a digit\n`)
      assert.equal(r.log, '', name)
    }
  } finally {
    s.done()
  }
})

test('each file runs alone in a copy of the mod with a throwaway config, and the copy goes after', sandbox, () => {
  const s = setUp()
  try {
    const work = join(s.dir, 'work')
    const before = readdirSync(s.mod, { recursive: true }).sort()
    const r = s.run(['alpha.test.tsx'], { WORK: work })
    assert.equal(r.status, 0, r.stderr)
    // the mod it copied from is left whole
    assert.deepEqual(readdirSync(s.mod, { recursive: true }).sort(), before)
    assert.equal(readFileSync(join(s.mod, 'tests', 'alpha.test.tsx'), 'utf8'), '// counts 3 0\n')
    const seen = Object.fromEntries(r.log.split('\n').filter(l => !l.startsWith('systemd-run')).filter(Boolean).map(l => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]))
    assert.equal(seen.cwd, join(work, 'run', 'alpha'))
    assert.equal(seen.args, 'plugin test .')
    assert.deepEqual(seen.top.trim().split(' ').sort(), ['.claude-plugin', 'mod', 'package.json', 'tests', 'tsconfig.json'])
    assert.deepEqual(seen.tests.trim().split(' ').sort(), ['allowed-calls.txt', 'allowed-hooks.txt', 'alpha.test.tsx', 'harness.tsx', 'look-told.ts', 'picture-layers.ts', 'snapshots', 'terminal'])
    assert.ok(seen.config.startsWith(join(work, 'cfg') + '/'), seen.config)
    // nothing is left of the copy or the config; the log stays (what the runner said on stderr is named, so a copy left
    // behind says why rm did not take it)
    assert.deepEqual(readdirSync(join(work, 'run')), [], r.stderr)
    assert.deepEqual(readdirSync(join(work, 'cfg')), [], r.stderr)
    assert.match(readFileSync(join(work, 'logs', 'alpha.test.tsx.log'), 'utf8'), /3 pass/)
    assert.equal(r.stdout, `alpha.test.tsx exit=0 pass=3 fail=0\nTOTAL pass=3 fail=0\nlogs: ${join(work, 'logs')}\n`)
  } finally {
    s.done()
  }
})

test('a copy it cannot remove stops the run at once with 2, naming the folder, whether rm fails or is not there', sandbox, () => {
  for (const how of ['fails', 'gone']) {
    const s = setUp()
    try {
      const rm = join(s.dir, 'bin', 'rm')
      rmSync(rm)
      if (how === 'fails') {
        writeFileSync(rm, '#!/bin/sh\necho "rm: cannot remove: Device or resource busy" >&2\nexit 1\n')
        chmodSync(rm, 0o755)
      }
      const work = join(s.dir, 'work')
      const r = s.run(['alpha.test.tsx', 'beta.test.tsx'], { WORK: work })
      assert.equal(r.status, 2, `${how}: ${r.stderr}`)
      assert.match(r.stderr, how === 'fails' ? /^rm: cannot remove: Device or resource busy\n/ : /rm: command not found\n/, how)
      assert.ok(r.stderr.endsWith(`cannot remove ${join(work, 'run', 'alpha')}: it is left behind, so the run stops here\n`), `${how}: ${r.stderr}`)
      // the file ran and was counted; the next one did not run, and no TOTAL line reads as a whole run
      assert.equal(r.stdout, 'alpha.test.tsx exit=0 pass=3 fail=0\n', how)
      assert.ok(existsSync(join(work, 'run', 'alpha')), how)
    } finally {
      s.done()
    }
  }
})

test('every file under tests/ runs when none is named, the counts are added, and a failure exits 1', sandbox, () => {
  const s = setUp()
  try {
    const out = join(s.dir, 'out')
    const r = s.run([], { OUT: out })
    assert.equal(r.status, 1)
    assert.match(r.stdout, /^alpha\.test\.tsx exit=0 pass=3 fail=0\nbeta\.test\.tsx exit=1 pass=1 fail=2\nTOTAL pass=4 fail=2\n/)
    assert.equal(readFileSync(join(out, 'all.log'), 'utf8'), '  3 pass\n  0 fail\n  1 pass\n  2 fail\n')
    // with no WORK, its scratch is a new folder under the temp folder
    assert.match(r.log, new RegExp(`cwd ${join(s.dir, 'tmp')}/skyggn-tests\\.[A-Za-z0-9]{6}/run/alpha`))
  } finally {
    s.done()
  }
})

test('a run that ends with no fail count, as one killed over the cap, counts as a failure, and so does one that printed no counts', sandbox, () => {
  const s = setUp()
  try {
    writeFileSync(join(s.mod, 'tests', 'alpha.test.tsx'), '// counts\n')
    writeFileSync(join(s.mod, 'tests', 'gamma.test.tsx'), '// counts 2 0 137\n')
    const r = s.run(['alpha.test.tsx', 'gamma.test.tsx'])
    assert.equal(r.status, 1)
    assert.match(r.stdout, /^alpha\.test\.tsx exit=0 pass=\? fail=\?\n {2}\^ printed no counts: no test ran\ngamma\.test\.tsx exit=137 pass=2 fail=0\n {2}\^ exited 137 with no fail count \(over the cap and killed\?\)\nTOTAL pass=2 fail=2\n/)
    // a claude that prints nothing and exits 0 alone is a failed run, not a pass
    const alone = s.run(['alpha.test.tsx'])
    assert.equal(alone.status, 1)
    assert.match(alone.stdout, /\nTOTAL pass=0 fail=1\n/)
  } finally {
    s.done()
  }
})

test('each file runs under the cap it is given: 1400M unless SKYGGN_TEST_MEMORY says otherwise, with no swap', sandbox, () => {
  const s = setUp()
  try {
    const r = s.run(['alpha.test.tsx'])
    assert.equal(r.status, 0, r.stderr)
    const calls = r.log.split('\n').filter(l => l.startsWith('systemd-run'))
    // the first only asks whether a scope can be made
    assert.equal(calls[0], 'systemd-run --user --scope -q -p MemoryMax=1400M true')
    assert.match(calls[1], /^systemd-run --user --scope -q -p MemoryMax=1400M -p MemorySwapMax=0 --setenv=CLAUDE_CONFIG_DIR=\S+ claude plugin test \.$/)
    const small = s.run(['alpha.test.tsx'], { SKYGGN_TEST_MEMORY: '900M' })
    assert.equal(small.status, 0, small.stderr)
    assert.ok(small.log.includes('-p MemoryMax=900M -p MemorySwapMax=0 --setenv=CLAUDE_CONFIG_DIR='), small.log)
  } finally {
    s.done()
  }
})

test('the claude it runs is SKYGGN_CLAUDE when set, and one that is not there is refused', sandbox, () => {
  const s = setUp()
  try {
    const r = s.run(['alpha.test.tsx'], { SKYGGN_CLAUDE: join(s.dir, 'bin', 'claude') })
    assert.equal(r.status, 0, r.stderr)
    assert.ok(r.log.includes(` ${join(s.dir, 'bin', 'claude')} plugin test .`), r.log)
    const gone = s.run(['alpha.test.tsx'], { SKYGGN_CLAUDE: join(s.dir, 'no-claude') })
    assert.equal(gone.status, 2)
    assert.match(gone.stderr, /^no claude to run: .*no-claude is not found/)
  } finally {
    s.done()
  }
})

test('with no systemd-run it says so and runs nothing, unless asked to run with no cap', sandbox, () => {
  const s = setUp({ systemdRun: false })
  try {
    const r = s.run(['alpha.test.tsx'])
    assert.equal(r.status, 2)
    assert.equal(r.stderr, 'no systemd-run here, so no memory cap: SKYGGN_TEST_UNCAPPED=1 runs the tests without one\n')
    assert.equal(r.log, '')
    const loose = s.run(['alpha.test.tsx'], { SKYGGN_TEST_UNCAPPED: '1' })
    assert.equal(loose.status, 0, loose.stderr)
    assert.match(loose.stdout, /^no systemd-run here: running with no memory cap \(SKYGGN_TEST_UNCAPPED=1\)\nalpha\.test\.tsx exit=0 pass=3 fail=0\n/)
    assert.match(loose.log, /config \S+\/cfg\//)
  } finally {
    s.done()
  }
})

test('a systemd-run that cannot make a scope is said plainly too', sandbox, () => {
  const s = setUp()
  try {
    writeFileSync(join(s.dir, 'bin', 'systemd-run'), '#!/bin/sh\necho "Failed to connect to bus" >&2\nexit 1\n')
    const r = s.run(['alpha.test.tsx'])
    assert.equal(r.status, 2)
    assert.equal(r.stderr, 'systemd-run cannot make a user scope with MemoryMax=1400M here: SKYGGN_TEST_UNCAPPED=1 runs the tests without a cap\n')
    assert.equal(r.log, '')
  } finally {
    s.done()
  }
})

// The build gate: scripts/lib/builds.sh tells a build by the first three numbers of `claude --version`
// and names the files it cannot run. A made-up mod with a file of each list and one of neither.
const BUILDS = join(ROOT, 'scripts', 'lib', 'builds.sh')
const NEWER = ['alpha.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx', 'off-theme.test.tsx']
const OLDER = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop.test.tsx']

function gated() {
  const s = setUp()
  rmSync(join(s.mod, 'tests', 'beta.test.tsx'))
  writeFileSync(join(s.mod, 'tests', 'backdrop.test.tsx'), '// counts 5 0\n')
  writeFileSync(join(s.mod, 'tests', 'backdrop-set.test.tsx'), '// counts 7 0\n')
  writeFileSync(join(s.mod, 'tests', 'backdrop-steps.test.tsx'), '// counts 4 0\n')
  writeFileSync(join(s.mod, 'tests', 'backdrop-older.test.tsx'), '// counts 2 0\n')
  writeFileSync(join(s.mod, 'tests', 'off-theme.test.tsx'), '// counts 3 0\n')
  // each run is read from a stand-in log of its own
  const run = s.run
  return { ...s, run: (...a) => (rmSync(join(s.dir, 'stand-in.log'), { force: true }), run(...a)) }
}
const ran = r => r.log.split('\n').filter(l => l.startsWith('run ')).map(l => l.slice(4))

test('the lists are what the gate pins: the theme tests from 2.1.330, the older tests before it', () => {
  const r = spawnSync('bash', ['-c', `. "${BUILDS}"; echo "$THEME_FROM"; echo "\${THEME_TESTS[*]}"; echo "\${#THEME_TESTS[@]}"; echo "\${OLDER_TESTS[*]}"; echo "\${#OLDER_TESTS[@]}"`], { encoding: 'utf8' })
  assert.equal(r.stdout, '2.1.330\nbackdrop-live.test.tsx backdrop-set.test.tsx backdrop-steps.test.tsx backdrop-walk.test.tsx off-theme.test.tsx\n5\nbackdrop-older.test.tsx\n1\n')
})

test('each file the gate names is in tests/', () => {
  const r = spawnSync('bash', ['-c', `. "${BUILDS}"; printf '%s\\n' "\${THEME_TESTS[@]}" "\${OLDER_TESTS[@]}"`], { encoding: 'utf8' })
  const named = r.stdout.trim().split('\n')
  assert.equal(named.length, 6)
  const missing = ['backdrop.test.tsx', ...named].filter(f => !existsSync(join(ROOT, 'tests', f)))
  assert.deepEqual(missing, [], `not in tests/: ${missing.join(', ')}`)
})

test('an older build runs the rest and leaves the theme tests out, saying so; TOTAL adds only what ran', sandbox, () => {
  const s = gated()
  try {
    for (const v of ['2.1.318 (Claude Code)', '2.1.329 (Claude Code)', '2.0.999 (Claude Code)']) {
      const said = v.split(' ')[0]
      const r = s.run([], { STAND_IN_VERSION: v })
      assert.equal(r.status, 0, r.stderr)
      assert.deepEqual(ran(r), OLDER, v)
      assert.match(r.stdout, new RegExp(`^backdrop-set\\.test\\.tsx left out: Claude Code ${said.replaceAll('.', '\\.')} has no theme calls\nbackdrop-steps\\.test\\.tsx left out: Claude Code ${said.replaceAll('.', '\\.')} has no theme calls\noff-theme\\.test\\.tsx left out: Claude Code ${said.replaceAll('.', '\\.')} has no theme calls\n`))
      assert.doesNotMatch(r.stdout, /(?:backdrop-(?:set|steps)|off-theme)\.test\.tsx exit=/)
      assert.match(r.stdout, /\nTOTAL pass=10 fail=0\n/, v)
    }
  } finally {
    s.done()
  }
})

test('2.1.330 and every later build, by its third, second or first number, runs the theme tests and leaves the older ones out', sandbox, () => {
  const s = gated()
  try {
    for (const [v, said] of [['2.1.330 (Claude Code)', '2.1.330'], ['2.1.1000 (Claude Code)', '2.1.1000'], ['2.2.0 (Claude Code)', '2.2.0'], ['3.0.0 (Claude Code)', '3.0.0'], ['2.1.331-dev.2 (Claude Code)', '2.1.331'], ['2.1.330.4 (Claude Code)', '2.1.330']]) {
      const r = s.run([], { STAND_IN_VERSION: v })
      assert.equal(r.status, 0, r.stderr)
      assert.deepEqual(ran(r), NEWER, v)
      assert.ok(r.stdout.startsWith(`backdrop-older.test.tsx left out: Claude Code ${said} has the theme calls\n`), `${v}: ${r.stdout}`)
      assert.match(r.stdout, /\nTOTAL pass=22 fail=0\n/, v)
    }
  } finally {
    s.done()
  }
})

test('a claude that prints no version is read as older, and the line says so', sandbox, () => {
  const s = gated()
  try {
    for (const [v, err] of [['', ''], ['Claude Code 2.1.330', ''], ['dev', ''], ['v2.1.330 (Claude Code)', ''], ['', '2.1.330 (Claude Code)']]) {
      const r = s.run([], { STAND_IN_VERSION: v, STAND_IN_ERR: err })
      assert.equal(r.status, 0, r.stderr)
      assert.deepEqual(ran(r), OLDER, `[${v}] [${err}]`)
      assert.ok(r.stdout.startsWith('backdrop-set.test.tsx left out: claude printed no version, read as a build before 2.1.330\n'), `[${v}] [${err}]: ${r.stdout}`)
    }
    // A version is read off the first line on stdout alone.
    for (const [v, err, list, line] of [
      ['2.1.318 (Claude Code)\n2.1.330 (Claude Code)', '', OLDER, 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.330 (Claude Code)\n2.1.318 (Claude Code)', '', NEWER, 'backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls'],
      ['2.1.318 (Claude Code)', '2.1.330 (Claude Code)', OLDER, 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.329.9 (Claude Code)', '', OLDER, 'backdrop-set.test.tsx left out: Claude Code 2.1.329 has no theme calls'],
    ]) {
      const r = s.run([], { STAND_IN_VERSION: v, STAND_IN_ERR: err })
      assert.equal(r.status, 0, r.stderr)
      assert.deepEqual(ran(r), list, `[${v}] [${err}]`)
      assert.ok(r.stdout.startsWith(`${line}\n`), `[${v}] [${err}]: ${r.stdout}`)
    }
  } finally {
    s.done()
  }
})

test('a file named that this build cannot run is refused before anything runs; one it can run is run', sandbox, () => {
  const s = gated()
  try {
    for (const [v, args, line] of [
      ['2.1.318 (Claude Code)', ['backdrop-set.test.tsx'], 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.318 (Claude Code)', ['alpha.test.tsx', 'backdrop-set.test.tsx'], 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.318 (Claude Code)', ['backdrop-set.test.tsx', 'alpha.test.tsx'], 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.318 (Claude Code)', ['alpha.test.tsx', 'backdrop-steps.test.tsx'], 'backdrop-steps.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.330 (Claude Code)', ['backdrop-older.test.tsx'], 'backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls'],
      ['2.1.330 (Claude Code)', ['alpha.test.tsx', 'backdrop-older.test.tsx'], 'backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls'],
      ['', ['backdrop-set.test.tsx'], 'backdrop-set.test.tsx left out: claude printed no version, read as a build before 2.1.330'],
      ['dev', ['alpha.test.tsx', 'backdrop-set.test.tsx'], 'backdrop-set.test.tsx left out: claude printed no version, read as a build before 2.1.330'],
    ]) {
      const r = s.run(args, { STAND_IN_VERSION: v })
      assert.equal(r.status, 2, `${v} ${args}`)
      assert.equal(r.stderr, `${line}\n`)
      assert.equal(r.stdout, '')
      assert.equal(r.log, '', 'nothing ran, not even the probe of systemd-run')
    }
    for (const [v, f] of [['2.1.318 (Claude Code)', 'backdrop-older.test.tsx'], ['2.1.330 (Claude Code)', 'backdrop-set.test.tsx'], ['2.1.330 (Claude Code)', 'backdrop-steps.test.tsx'], ['2.1.330 (Claude Code)', 'backdrop.test.tsx'], ['2.1.318 (Claude Code)', 'backdrop.test.tsx']]) {
      const r = s.run([f], { STAND_IN_VERSION: v })
      assert.equal(r.status, 0, `${v} ${f}: ${r.stderr}`)
      assert.deepEqual(ran(r), [f])
      assert.doesNotMatch(r.stdout, /left out/)
    }
  } finally {
    s.done()
  }
})

test('a folder whose every file this build leaves out is refused, not run as nothing that passed', sandbox, () => {
  const s = setUp()
  try {
    const only = join(s.dir, 'only')
    mkdirSync(only)
    writeFileSync(join(only, 'backdrop-set.test.tsx'), '// counts 7 0\n')
    const r = s.run([], { TESTS: only, STAND_IN_VERSION: '2.1.318 (Claude Code)' })
    assert.equal(r.status, 2)
    assert.equal(r.stdout, 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls\n')
    assert.equal(r.stderr, `nothing to run on this build: every test file in ${only} was left out\n`)
    assert.doesNotMatch(r.stdout, /TOTAL/)
    assert.equal(r.log, '')
    // the same folder on a build that can run it runs it
    const newer = s.run([], { TESTS: only, STAND_IN_VERSION: '2.1.330 (Claude Code)' })
    assert.equal(newer.status, 0, newer.stderr)
    assert.match(newer.stdout, /^backdrop-set\.test\.tsx exit=0 pass=7 fail=0\nTOTAL pass=7 fail=0\n/)
  } finally {
    s.done()
  }
})

test('the gate reads the version of the claude it runs, SKYGGN_CLAUDE when set, not the one on the PATH', sandbox, () => {
  const s = gated()
  try {
    // A second stand-in of its own version, beside the PATH's.
    const other = join(s.dir, 'other-claude')
    for (const [mine, path, list, line] of [
      ['2.1.318 (Claude Code)', '2.1.330 (Claude Code)', OLDER, 'backdrop-set.test.tsx left out: Claude Code 2.1.318 has no theme calls'],
      ['2.1.330 (Claude Code)', '2.1.318 (Claude Code)', NEWER, 'backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls'],
    ]) {
      writeFileSync(other, `#!/bin/sh\nSTAND_IN_VERSION='${mine}' exec "${join(s.dir, 'bin', 'claude')}" "$@"\n`)
      chmodSync(other, 0o755)
      const r = s.run([], { SKYGGN_CLAUDE: other, STAND_IN_VERSION: path })
      assert.equal(r.status, 0, r.stderr)
      assert.deepEqual(ran(r), list, mine)
      assert.ok(r.stdout.startsWith(`${line}\n`), `${mine}: ${r.stdout}`)
    }
  } finally {
    s.done()
  }
})

test('all.log holds the logs of the files this run ran, and no older log of a file it left out', sandbox, () => {
  const s = gated()
  try {
    const out = join(s.dir, 'logs')
    const newer = s.run([], { OUT: out, STAND_IN_VERSION: '2.1.330 (Claude Code)' })
    assert.equal(newer.status, 0, newer.stderr)
    // Reached: the theme tests' log is there, and in all.log.
    assert.ok(existsSync(join(out, 'backdrop-set.test.tsx.log')))
    assert.match(readFileSync(join(out, 'all.log'), 'utf8'), / 7 pass/)
    const older = s.run([], { OUT: out, STAND_IN_VERSION: '2.1.318 (Claude Code)' })
    assert.equal(older.status, 0, older.stderr)
    const all = readFileSync(join(out, 'all.log'), 'utf8')
    assert.equal(all, OLDER.map(f => readFileSync(join(out, `${f}.log`), 'utf8')).join(''))
    assert.doesNotMatch(all, / 7 pass/)
    assert.match(all, / 2 pass/)
  } finally {
    s.done()
  }
})

// --- bash 3.2 ---

// macOS's /bin/bash is 3.2, so the shell scripts a person runs use none of the forms that came in
// bash 4 or later listed below, each read in the code with whole-line comments left out. The list
// is what this spec reads, not every form 3.2 lacks; a listed form inside a quoted string is read
// too, and fails the spec rather than passing. Where 3.2 meets mapfile it fails, and the
// gate's list stays empty without a word.
const BASH4 = [
  [/\b(?:mapfile|readarray)\b/, 'mapfile or readarray'],
  [/\b(?:declare|local|typeset)\s+-[A-Za-z]*[Ang]/, 'declare -A, -n or -g'],
  [/\$\{[A-Za-z_]\w*(?:\[[^\]]*\])?[,^]/, 'a case change in ${…}'],
  [/\$\{[A-Za-z_]\w*(?:\[[^\]]*\])?@[QEPAaKkUuL]\}/, 'a ${…@op} transform'],
  [/\$\{[A-Za-z_]\w*\[-/, 'a negative index'],
  [/\|&|&>>/, '|& or &>>'],
  [/\bcoproc\b/, 'coproc'],
  [/\b(?:declare|local|typeset)\s+-[A-Za-z]*[lu]/, 'declare -l or -u'],
  [/\blocal\s+-(?:\s|;|$)/, 'local -'],
  [/\[\[\s+(?:!\s+)?-[vR]\b/, '[[ -v'],
  [/(?:(?:^|[^[])\[|\btest)\s+(?:!\s+)?-[vR]\b/, '[ -v or test -v'],
  [/(?<![$\w])\{[A-Za-z_]\w*\}\s*(?:[<>]|&>)/, 'a {var} redirection'],
  [/(?<!%)(?:%%)*%[-+ #0-9.*]*\([^)]*\)T/, 'printf %(…)T'],
  [/\bread\s+(?:-[A-Za-z]+\s+(?:\S+\s+)?)*-[A-Za-z]*[iN]/, 'read -i or -N'],
  [/\$\{[A-Za-z_]\w*(?:\[[^\]]*\])?:(?![-=?+])[^}:]*:\s*-/, 'a negative length in ${…}'],
  [/\$'[^']*\\[uU][0-9A-Fa-f]/, "a \\u escape in $'…'"],
  [/\bwait\s+-[A-Za-z]*[nfp]\b/, 'wait -n, -f or -p'],
  [/\bshopt\s+(?:-[A-Za-z]+\s+)*(?:[\w-]+\s+)*(?:globstar|lastpipe|autocd|direxpand|checkjobs|inherit_errexit|localvar_inherit|localvar_unset|assoc_expand_once|compat(?:3[2-9]|[4-9]\d))\b/, 'a shopt of bash 4'],
  [/\bread\s+(?:-[A-Za-z]+\s+(?:\S+\s+)?)*-[A-Za-z]*t\s*['"]?\d*\.\d/, 'read -t with a fraction'],
  [/\b(?:BASHPID|EPOCHSECONDS|EPOCHREALTIME|SRANDOM|BASH_ARGV0|BASH_XTRACEFD|BASH_COMPAT)\b/, 'a variable of bash 4 or later'],
  [/\{[\w-]+\.\.[\w-]+\.\.[\w-]+\}/, 'a brace range with a step'],
  [/;;&|(?:^|[^;&]);&(?:\s|$)/, 'a case fall-through'],
]
function bash4Forms(name, text) {
  const out = []
  text.split('\n').forEach((line, i) => {
    if (/^\s*#/.test(line)) return
    for (const [form, said] of BASH4) if (form.test(line)) out.push(`${name}:${i + 1}: ${said}`)
  })
  return out
}
const SHELL = ['scripts/run-tests.sh', 'scripts/lib/builds.sh', 'scripts/ci.sh', 'scripts/ci-builds.sh', ...['lib', 'head', 'sessions', 'stack', 'tests', 'commit'].map(p => `scripts/ci/${p}.sh`)]

test('the shell scripts a person runs use none of the bash 4 forms listed', () => {
  for (const f of SHELL) assert.deepEqual(bash4Forms(f, readFileSync(join(ROOT, f), 'utf8')), [])
  const runner = readFileSync(RUNNER, 'utf8')
  const plant = (from, to) => bash4Forms('scripts/run-tests.sh', runner.replace(from, () => to)).map(x => x.replace(/:\d+:/, ':'))
  const loop = 'while IFS= read -r l; do LEFT+=("$l"); done < <(left_out "$VERSION")'
  assert.ok(runner.includes(loop))
  // planted: mapfile back, and the same in its other names and in other bash 4 forms
  assert.deepEqual(plant(loop, 'mapfile -t LEFT < <(left_out "$VERSION")'), ['scripts/run-tests.sh: mapfile or readarray'])
  assert.deepEqual(plant(loop, 'readarray -t LEFT < <(left_out "$VERSION")'), ['scripts/run-tests.sh: mapfile or readarray'])
  assert.deepEqual(plant(loop, 'x=1; mapfile -t LEFT < <(left_out "$VERSION")'), ['scripts/run-tests.sh: mapfile or readarray'])
  const planted = [
    ['declare -A SEEN=()', 'declare -A, -n or -g'], ['local -n ref=LEFT', 'declare -A, -n or -g'], ['declare -g X=1', 'declare -A, -n or -g'],
    ['V="${VERSION,,}"', 'a case change in ${…}'], ['V="${VERSION^^}"', 'a case change in ${…}'], ['V="${LEFT[0]^}"', 'a case change in ${…}'],
    ['V="${VERSION@Q}"', 'a ${…@op} transform'], ['V="${LEFT[-1]}"', 'a negative index'],
    ['left_out "$VERSION" |& cat', '|& or &>>'], ['left_out "$VERSION" &>> "$OUT/x"', '|& or &>>'], ['coproc left_out "$VERSION"', 'coproc'],
    ['[[ -v LEFT ]] && true', '[[ -v'], ['[[ ! -v LEFT ]] && true', '[[ -v'], ['[[ -R ref ]] && true', '[[ -v'], ['wait -n', 'wait -n, -f or -p'], ['wait -p ID', 'wait -n, -f or -p'], ['wait -f "$PID"', 'wait -n, -f or -p'],
    ['declare -l V=x', 'declare -l or -u'], ['typeset -u V=x', 'declare -l or -u'], ['local -lr V=x', 'declare -l or -u'], ['local -', 'local -'],
    ['[ -v LEFT ] && true', '[ -v or test -v'], ['if [ ! -v LEFT ]; then :; fi', '[ -v or test -v'], ['test -v LEFT && true', '[ -v or test -v'],
    ['exec {LOGFD}>/dev/null', 'a {var} redirection'], ['exec {IN}<"$OUT/x"', 'a {var} redirection'], ['cmd {FD}>>"$OUT/x"', 'a {var} redirection'], ['exec {FD}>&-', 'a {var} redirection'], ['cmd {FD}&>"$OUT/x"', 'a {var} redirection'],
    ["printf -v NOW '%(%s)T' -1", 'printf %(…)T'], ["printf '%(%F)T\\n'", 'printf %(…)T'], ["printf '%-20(%H:%M)T' -1", 'printf %(…)T'], ["printf '%10(%s)T' -1", 'printf %(…)T'], ["printf '%.5(%s)T' -1", 'printf %(…)T'], ["printf '%*(%s)T' 9 -1", 'printf %(…)T'],
    ['read -r -i x V', 'read -i or -N'], ['read -N 1 C', 'read -i or -N'], ['read -r -p x -N 1 C', 'read -i or -N'],
    ['V="${VERSION:1:-1}"', 'a negative length in ${…}'], ["V=$'\\u2603'", "a \\u escape in $'…'"],
    ['echo "$SRANDOM"', 'a variable of bash 4 or later'], ['echo "$BASH_ARGV0"', 'a variable of bash 4 or later'], ['shopt -s globstar', 'a shopt of bash 4'], ['echo "$BASHPID"', 'a variable of bash 4 or later'],
    ['for i in {1..9..2}; do :; done', 'a brace range with a step'], ['shopt -s inherit_errexit', 'a shopt of bash 4'], ['read -t 0.5 V', 'read -t with a fraction'], ['read -r -t .5 V', 'read -t with a fraction'],
    ['read -rt 0.5 V', 'read -t with a fraction'], ['read -st 0.5 V', 'read -t with a fraction'], ['read -r -t "0.5" V', 'read -t with a fraction'], ["read -t '.25' V", 'read -t with a fraction'],
    ['shopt -s nullglob inherit_errexit', 'a shopt of bash 4'], ['shopt -qs inherit_errexit', 'a shopt of bash 4'], ['shopt -s -q globstar', 'a shopt of bash 4'], ['shopt -u lastpipe', 'a shopt of bash 4'], ['shopt -s compat32', 'a shopt of bash 4'], ['shopt -s compat44', 'a shopt of bash 4'],
    ["printf '%%%(%s)T' -1", 'printf %(…)T'], ['case x in a) :;;& b) :;; esac', 'a case fall-through'],
  ]
  for (const [code, said] of planted) assert.deepEqual(plant(loop, `${loop}\n${code}`), [`scripts/run-tests.sh: ${said}`], code)
  // valid: what bash 3.2 has, and the forms named in a comment
  const valid = [
    '# not with mapfile: 3.2 has none', 'local -a seen=()', 'declare -r X=1', 'said="${said%%[[:space:]]*}"', 'for l in ${LEFT[@]+"${LEFT[@]}"}; do :; done',
    '[[ "$v" =~ ^([0-9]+)$ ]] && echo "${BASH_REMATCH[1]}"', 'cmd > "$OUT/x" 2>&1 || true', 'x=${#LEFT[@]}', 'case x in a) :;; esac', 'for i in {1..9}; do :; done',
    'echo "${VERSION:-none}"', 'echo "${VERSION#2.}"', 'V="${VERSION//[^0-9]/}"', 'printf -v X %s 1', "printf '%s(%s)T' a b", "printf '%-5s(x)T' a",
    'echo ${OUT}>"$OUT/x"', 'echo "${OUT}">"$OUT/x"', 'echo ${OUT}>>x.log', 'cmd 3>"$OUT/x"', 'exec 3>&-', '[ -n "$V" ] && true', 'test -n "$V" && true', '[ -f "$V" ] && true',
    'declare -a seen=()', 'local -i n=0', 'declare -x V=1', 'read -r -p x V', 'read -r -n 1 C', 'read -r -t 5 V', 'V="${VERSION: -1}"', 'V="${VERSION:1:2}"', 'W="${WORK:-$(mktemp -d "${TMPDIR:-/tmp}/x")}"', 'V="${V:=$(f "${X:-a}")}"', "printf '%s\\n' x", "V=$'\\t'",
    'wait "$PID"', 'local seen=1', 'echo "${#V}"', 'x() { :; }',
    'shopt -s compat31', 'shopt -s nullglob extglob', 'shopt -q nocasematch', "printf '%%(%s)T' x", "printf '%%%%(x)T'", 'read -rt 5 V', 'read -r -t "5" V',
  ]
  for (const code of valid) assert.deepEqual(plant(loop, `${loop}\n${code}`), [], code)
})
