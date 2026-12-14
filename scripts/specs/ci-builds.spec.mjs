// scripts/ci-builds.sh, the run of several Claude Code builds side by side, and .github/workflows/ci.yml,
// the hosted run, held to the same parts and settings. Every run of the driver is in a made-up mod with
// a stub ci.sh, stub claudes and a stub systemd-run first on the PATH: a real claude, a real check and a
// real stack are never run. One test makes real user scopes where systemd-run can, with a stub ci.sh in them.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { TESTED } from '../lib/doctor.mjs'
import { GO_ENV, goLineOf } from '../lib/go-check.mjs'
import { callerEnv, portsAt } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')
// node's test runner reads `timeout`: several times what the slowest test here takes on a loaded machine
const LONG = { timeout: 120_000 }

// The stub ci.sh notes each call in STUB_LOG: its entry point, its folder, the types it found there, a few
// files of its copy, and every SKYGGN_ variable it was handed. Then it does as its part does: the build
// part lays its build's types and writes the head's type-check line, the commit part its two stages.
// A run (a version, or commit) named in STUB_EARLY ends with exit 2 before it removes the .ci it found,
// one in STUB_NOHEAD writes no type-check line, one in STUB_FAIL fails, and one in STUB_SKIP writes
// skipped stages in its summary. One in STUB_DEAF ignores INT, TERM and HUP, and so does what it starts;
// one in STUB_DEAF_LEAVE leaves behind a sleep that ignores them, and one in STUB_HELD leaves one too, whose
// parent moves to a session of its own and never reaps it: once killed, it stays there, dead, until that
// parent ends (the parent's pid goes in STUB_HOLDERS). One in STUB_HANG sleeps 30 s, one in
// STUB_LEAVE leaves a sleep behind (in its stub scope's cgroup.procs, with STUB_CG set),
// one in STUB_SETSID leaves a sleep in a session of its own, and one in STUB_EAT holds 400 MB in a shell
// variable; each such pid goes in STUB_PIDS.
const CI = `#!/bin/sh
v=commit
if [ "\${SKYGGN_CI_PART-}" = build ]; then v="$("$SKYGGN_CLAUDE" --version | cut -d' ' -f1)"; fi
case " \${STUB_EARLY-} " in *" $v "*) exit 2 ;; esac
case " \${STUB_DEAF-} " in *" $v "*) trap '' INT TERM HUP ;; esac
has=''
for f in untracked.txt ignored.txt deleted.txt kept.txt .git .ci/kept node_modules .claude-plugin/types mod/.claude-plugin/types mod/tsconfig.json; do
  if [ -e "$f" ] || [ -L "$f" ]; then has="$has$f,"; fi
done
# one write a run, so the lines of builds run at once never mix
line="$(printf 'entry=%s\\tdir=%s\\tversion=%s\\ttypes=%s\\thas=%s\\tmodules=%s\\t' "$0" "$(pwd -P)" "$v" "$(cat .claude-plugin/types/version 2> /dev/null)" "$has" "$(readlink node_modules)"; env | grep '^SKYGGN_' | sort | tr '\\n' '\\t')"
echo "$line" >> "$STUB_LOG"
rm -rf .ci
mkdir -p .ci
if [ "$v" = commit ]; then
  printf 'go\\tpassed\\tgo1.26.0, 9 tests\\nscript specs\\tpassed\\t\\n' > .ci/stages.tsv
else
  mkdir -p .claude-plugin/types
  sleep "\${STUB_HEAD_SLEEP:-0}"
  echo "$v" > .claude-plugin/types/version
  case " \${STUB_NOHEAD-} " in
    *" $v "*) printf 'engine\\tfailed\\t\\n' > .ci/stages.head.tsv ;;
    *) printf 'engine\\tpassed\\tClaude Code %s\\ntype-check\\tpassed\\tthe types of Claude Code %s\\n' "$v" "$v" > .ci/stages.head.tsv ;;
  esac
  cp .ci/stages.head.tsv .ci/stages.tsv
fi
code=0
case " \${STUB_FAIL-} " in *" $v "*) code=1 ;; esac
if [ "$code" = 0 ]; then echo "RESULT: PASS on $v" > .ci/summary.txt; else echo "RESULT: FAIL on $v" > .ci/summary.txt; fi
case " \${STUB_SKIP-} " in *" $v "*) printf 'Checks:\n  PASSED   engine: Claude Code %s\n  SKIPPED  go: left out\n  SKIPPED  tests left out on Claude Code %s: tests/a.test.tsx left out: a reason\n  SKIPPED  tests left out on Claude Code %s: tests/b.test.tsx left out: a reason\n  SKIPPED  script specs\n\nSkipped: 3 steps. A skipped step is not a pass.\n  – a step [real-agents]: a reason\n\nRESULT: PASS for what ran. Everything listed as skipped is still unproven.\n' "$v" "$v" "$v" > .ci/summary.txt ;; esac
case " \${STUB_EAT-} " in *" $v "*) echo "$$" >> "$STUB_PIDS"; x="$(head -c 400000000 /dev/zero | tr '\\0' a)"; echo "\${#x}" > /dev/null ;; esac
case " \${STUB_DEAF_LEAVE-} " in *" $v "*) (trap '' INT TERM HUP; exec sleep 30) > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_PIDS" ;; esac
case " \${STUB_HELD-} " in *" $v "*) ( (trap '' INT TERM HUP; exec sleep 30) & echo "$!" >> "$STUB_PIDS"; exec setsid sleep 30 ) > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_HOLDERS" ;; esac
case " \${STUB_HANG-} " in *" $v "*) echo "$$" >> "$STUB_PIDS"; sleep 30 & echo "$!" >> "$STUB_PIDS"; wait ;; esac
case " \${STUB_LEAVE-} " in *" $v "*) sleep 30 & echo "$!" >> "$STUB_PIDS"
  if [ -n "\${STUB_CG-}" ]; then mkdir -p "$STUB_CG/skyggn-ci-$v"; echo "$!" >> "$STUB_CG/skyggn-ci-$v/cgroup.procs"; fi ;; esac
case " \${STUB_SETSID-} " in *" $v "*) setsid sleep 30 > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_PIDS" ;; esac
exit "$code"
`
const claude = version => `#!/bin/sh\nif [ "$1" = --version ]; then ${version ? `echo '${version} (Claude Code)'` : 'true'}; fi\n`
// systemd-run as a scope runs it: the command after its options, in the same process.
const SYSTEMD_RUN = `#!/bin/sh
echo "systemd-run $*" >> "$STUB_LOG"
while [ $# -gt 0 ]; do case "$1" in -p) shift 2 ;; -*) shift ;; *) break ;; esac; done
exec "$@"
`
// systemctl as the driver asks it of a scope: with STUB_CG set, a scope's cgroup is the folder
// STUB_CG/<unit without its pid>, reached from /sys/fs/cgroup by a path that climbs back to /, and its
// Result is the folder's result file (success when there is none).
const SYSTEMCTL = `#!/bin/sh
echo "systemctl $*" >> "$STUB_LOG"
[ "$2" = show ] || exit 0
for a in "$@"; do u="$a"; done
u="\${u%.scope}"
d="\${STUB_CG-}/\${u%-*}"
case "$*" in
  *ControlGroup*) if [ -n "\${STUB_CG-}" ] && [ -d "$d" ]; then echo "/../../..$d"; fi ;;
  *Result*) if [ -n "\${STUB_CG-}" ] && [ -f "$d/result" ]; then echo "Result=$(cat "$d/result")"; else echo 'Result=success'; fi ;;
esac
`
// free as procps prints it in bytes, with STUB_FREE_MB available (20000 unless set; none prints nothing).
const FREE = `#!/bin/sh
if [ "\${STUB_FREE_MB-}" = none ]; then exit 1; fi
a=$(( \${STUB_FREE_MB:-20000} * 1048576 ))
echo '               total        used        free      shared  buff/cache   available'
echo "Mem:     $((a + 1048576)) 1048576 $a 0 0 $a"
echo 'Swap:              0           0           0'
`
// cp and mv as the system has them, but slow for the types' swap: with STUB_SLOW naming cp, the copy into
// the new folder is made, then a 30 s sleep; with it naming mv, a 30 s sleep before the new folder is
// renamed in. Either notes its pid in STUB_PIDS and writes STUB_SLOW_AT as it starts to sleep.
const slow = (tool, when, after) => `#!/bin/sh
case "$*" in *${when}*) case " \${STUB_SLOW-} " in *" ${tool} "*)
  ${after ? `PATH="\${PATH#*:}" ${tool} "$@" || exit` : ':'}
  echo "$$" >> "$STUB_PIDS"; : > "$STUB_SLOW_AT"; sleep 30 ;; esac ;; esac
${after ? `case "$*" in *${when}*) case " \${STUB_SLOW-} " in *" ${tool} "*) exit 0 ;; esac ;; esac
` : ''}PATH="\${PATH#*:}" exec ${tool} "$@"
`
// What ci.sh's own part files call, for a run of the real ci.sh in a made-up mod: node and every claude
// answer as a green run would, with nothing to check. The Alloy check, with STUB_LANE_LEAVE set, leaves a
// sleep behind in its lane, its pid in STUB_PIDS.
const NODE = `#!/bin/sh
case "$1" in
  scripts/type-check.mjs) printf 'passed\\tthe types of Claude Code %s\\n' "$2" ;;
  scripts/go-check.mjs) printf 'passed\\tgo1.26.0, 9 tests\\n' ;;
  scripts/grafana-alloy-check.mjs) if [ -n "\${STUB_LANE_LEAVE-}" ]; then sleep 30 > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_PIDS"; fi ;;
esac
exit 0
`
const PARTS = ['lib', 'head', 'sessions', 'stack', 'tests', 'commit']

// The driver looks at its runs, and waits for what a run left to end, once a second, and at a stop waits 130 s
// for its runs before it sends KILL. Its copy here looks ten times a second and waits 2 s at a stop, so a run
// of stubs takes a fraction of a second and a stop a few: no test reads how often it looks or the 130 s, and
// every other line is the driver's own.
const quick = text => text.replaceAll('sleep 1\n', 'sleep 0.1\n').replaceAll('sleep 1; fi', 'sleep 0.1; fi').replace('\nSTOP_WAIT=130\n', '\nSTOP_WAIT=2\n')
assert.equal(read('scripts/ci-builds.sh').split(/\bsleep\b/).length, 6)
assert.equal(quick(read('scripts/ci-builds.sh')).split('sleep 0.1').length, 4)
assert.equal(quick(read('scripts/ci-builds.sh')).split('\nSTOP_WAIT=2\n').length, 2)

// A made-up mod holding ci-builds.sh as the repo has it, or as `driver` changes it, and the stubs beside it.
// With `real`, it holds the repo's own ci.sh and part files, as `texts` changes them, with a stub node.
// With `swap`, the slow cp and mv are first on the PATH. With `quick` false, the driver looks once a second.
function madeUp({ driver, git = false, systemd = 'stub', real = false, texts = {}, swap = false, quick: fast = true } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'skyggn-ci-builds-')))
  const dir = join(top, 'mod')
  for (const d of ['scripts/lib', '.claude-plugin/types', '.ci', 'node_modules']) mkdirSync(join(dir, d), { recursive: true })
  for (const d of ['tmp', 'bin', 'builds', 'home']) mkdirSync(join(top, d))
  const text = driver ?? read('scripts/ci-builds.sh')
  writeFileSync(join(dir, 'scripts/ci-builds.sh'), fast ? quick(text) : text)
  writeFileSync(join(dir, 'scripts/lib/builds.sh'), read('scripts/lib/builds.sh'))
  writeFileSync(join(dir, 'scripts/ci.sh'), real ? texts['scripts/ci.sh'] ?? read('scripts/ci.sh') : CI)
  chmodSync(join(dir, 'scripts/ci.sh'), 0o755)
  // the driver sources lib.sh for ci_under
  mkdirSync(join(dir, 'scripts/ci'))
  writeFileSync(join(dir, 'scripts/ci/lib.sh'), texts['scripts/ci/lib.sh'] ?? read('scripts/ci/lib.sh'))
  if (real) {
    for (const p of PARTS) writeFileSync(join(dir, `scripts/ci/${p}.sh`), texts[`scripts/ci/${p}.sh`] ?? read(`scripts/ci/${p}.sh`))
    for (const d of ['mod', 'mod/hooks', 'mod/types', 'tests']) mkdirSync(join(dir, d))
    for (const f of ['tsconfig.json', 'package.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/a.test.tsx', 'tests/allowed-calls.txt', 'tests/allowed-hooks.txt']) writeFileSync(join(dir, f), '')
  }
  writeFileSync(join(dir, '.claude-plugin/types/version'), 'old\n')
  // what a session writes in mod/ when it loads mod/ alone, which no copy holds
  mkdirSync(join(dir, 'mod/.claude-plugin/types'), { recursive: true })
  for (const f of ['mod/.claude-plugin/types/version', 'mod/tsconfig.json']) writeFileSync(join(dir, f), '')
  for (const f of ['.ci/kept', 'node_modules/kept', 'kept.txt', 'untracked.txt', 'ignored.txt', 'deleted.txt']) writeFileSync(join(dir, f), '')
  const bins = {
    claude: claude('2.1.318'), free: FREE,
    ...(systemd === 'stub' ? { 'systemd-run': SYSTEMD_RUN, systemctl: SYSTEMCTL } : {}),
    ...(systemd === 'refused' ? { 'systemd-run': '#!/bin/sh\nexit 1\n', systemctl: SYSTEMCTL } : {}),
    ...(real ? { node: NODE } : {}),
    ...(swap ? { cp: slow('cp', '.types-new.', true), mv: slow('mv', '.types-new.', false) } : {}),
  }
  for (const [name, text] of Object.entries(bins)) {
    writeFileSync(join(top, 'bin', name), text)
    chmodSync(join(top, 'bin', name), 0o755)
  }
  for (const v of ['2.1.318', '2.1.335', '2.1.337', '2.1.330', '2.1.331']) {
    writeFileSync(join(top, 'builds', v), claude(v))
    chmodSync(join(top, 'builds', v), 0o755)
  }
  writeFileSync(join(top, 'builds/mute'), claude(''))
  chmodSync(join(top, 'builds/mute'), 0o755)
  if (git) {
    const genv = { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_CONFIG_NOSYSTEM: '1' }
    const g = (...a) => assert.equal(spawnSync('git', a, { cwd: dir, env: genv, encoding: 'utf8' }).status, 0, a.join(' '))
    writeFileSync(join(dir, '.gitignore'), 'node_modules\n.ci/\n.claude-plugin/types/\nmod/.claude-plugin/types/\nmod/tsconfig.json\nignored.txt\n')
    g('init', '-q')
    g('add', '.gitignore', 'scripts', 'kept.txt', 'deleted.txt')
    rmSync(join(dir, 'deleted.txt'))
  }
  const files = { log: join(top, 'calls.log'), pids: join(top, 'pids.log'), holders: join(top, 'holders.log'), slowAt: join(top, 'slow-at'), cg: join(top, 'cg') }
  const lines = f => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
  const env = extra => {
    const base = callerEnv({ PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), TMPDIR: join(top, 'tmp'), STUB_LOG: files.log, STUB_PIDS: files.pids, STUB_HOLDERS: files.holders, STUB_SLOW_AT: files.slowAt })
    // the caller's own SKYGGN_ settings, a run's among them, are no part of these runs
    for (const k of Object.keys(base)) if (k.startsWith('SKYGGN_') && k !== 'SKYGGN_GRAFANA_SETTINGS') delete base[k]
    for (const [k, v] of Object.entries(extra)) if (v === undefined) delete base[k]; else base[k] = v
    return base
  }
  return {
    top, dir, env, files,
    // each ci.sh run noted: its own fields and its SKYGGN_ variables, one object a run
    runs: () => lines(files.log).filter(l => l.startsWith('entry=')).map(l => Object.fromEntries(l.split('\t').filter(Boolean).map(f => [f.slice(0, f.indexOf('=')), f.slice(f.indexOf('=') + 1)]))),
    calls: () => lines(files.log).filter(l => !l.startsWith('entry=')),
    pids: () => lines(files.pids).map(Number),
    holders: () => lines(files.holders).map(Number),
    tmpLeft: () => readdirSync(join(top, 'tmp')),
    done: () => rmSync(top, { recursive: true, force: true }),
  }
}

// Every file under a folder, by its path from there, read before the folder goes.
const readAll = (dir, at = '') => (existsSync(join(dir, at)) ? Object.assign({}, ...readdirSync(join(dir, at), { withFileTypes: true }).map(e => {
  const rel = at ? `${at}/${e.name}` : e.name
  return e.isDirectory() ? readAll(dir, rel) : { [rel]: readFileSync(join(dir, rel), 'utf8') }
})) : {})

// ci-builds.sh run from the folder above the mod, so a build named by a relative path is read from there,
// leading a process group of its own, as a terminal starts it.
// With `cg`, each stub scope has a cgroup folder of its own (STUB_CG).
function driverRun(args, { extra = {}, stale = false, cg = false, ...opts } = {}, keep) {
  const m = madeUp(opts)
  try {
    // an earlier run's records: a build's, and a stamp
    if (stale) {
      mkdirSync(join(m.dir, '.ci/builds/2.1.300'), { recursive: true })
      writeFileSync(join(m.dir, '.ci/builds/2.1.300/summary.txt'), 'RESULT: PASS on an earlier run\n')
      writeFileSync(join(m.dir, '.ci/builds/stamp'), 'an earlier run\ncommit .ci\n')
      writeFileSync(join(m.dir, '.ci/summary.txt'), 'RESULT: PASS for what ran, an earlier run\n')
    }
    const r = spawnSync('bash', [join(m.dir, 'scripts/ci-builds.sh'), ...args], { cwd: m.top, encoding: 'utf8', timeout: 50_000, env: m.env({ ...(cg ? { STUB_CG: m.files.cg } : {}), ...extra }), detached: true })
    const out = `${r.stdout}${r.stderr}`
    const verdicts = out.split('\n').slice(out.split('\n').findIndex(l => l.startsWith('builds done'))).slice(1).filter(Boolean)
    // each verdict without its memory, for the tests of something else
    const said = verdicts.map(v => v.replace(/ \((?:memory peak [^)]*|no memory cap)\)$/, ''))
    const stamp = /^stamp (\S+)$/m.exec(out)?.[1]
    const ci = join(m.dir, '.ci')
    const result = {
      code: r.status, out, verdicts, said, stamp, runs: m.runs(), calls: m.calls(), tmpLeft: m.tmpLeft(), pids: m.pids(), top: m.top, dir: m.dir,
      records: existsSync(join(ci, 'builds')) ? readdirSync(join(ci, 'builds')).sort() : [],
      record: (texts => f => texts[f])(readAll(ci)),
      ciTexts: readAll(ci),
      types: existsSync(join(m.dir, '.claude-plugin/types/version')) ? readFileSync(join(m.dir, '.claude-plugin/types/version'), 'utf8').trim() : undefined,
      pluginLeft: readdirSync(join(m.dir, '.claude-plugin')).sort(),
    }
    if (keep) keep(result)
    return result
  } finally {
    for (const pid of m.pids()) { try { process.kill(pid, 'SIGKILL') } catch {} }
    m.done()
  }
}

// The driver with what a build and the commit part need lowered to 64 MB, for a test that makes real
// scopes with small caps: the shipped driver refuses a cap under what a build needs.
const SMALL = read('scripts/ci-builds.sh').replace('NEED_BUILD=4400\nNEED_COMMIT=2048\n', 'NEED_BUILD=64\nNEED_COMMIT=64\n')
assert.notEqual(SMALL, read('scripts/ci-builds.sh'))

const builds = r => r.runs.filter(x => x.SKYGGN_CI_PART === 'build')
const commits = r => r.runs.filter(x => x.SKYGGN_CI_PART === 'commit')

test('two builds run side by side, each in a copy outside the mod with its own offsets, and the commit part once in the mod', LONG, () => {
  const r = driverRun(['builds/2.1.318', '--entry-proof', 'builds/2.1.337'], { extra: { SKYGGN_WANT_ENTRY_PROOF: '1' } })
  assert.equal(r.code, 0, r.out)
  const [a, b] = builds(r).sort((x, y) => x.version.localeCompare(y.version))
  assert.deepEqual([a.version, b.version], ['2.1.318', '2.1.337'])
  // copies outside the mod, in a work folder under TMPDIR, one a build
  const work = dirname(a.dir)
  assert.equal(dirname(work), join(r.top, 'tmp'))
  assert.match(work, /\/skyggn-ci-builds\.[^/]+$/)
  assert.deepEqual([a.dir, b.dir], [join(work, '2.1.318'), join(work, '2.1.337')])
  // the settings each build is handed, and its offsets
  const shared = { entry: 'scripts/ci.sh', SKYGGN_ALT_CLAUDE: 'none', SKYGGN_CI_PART: 'build', SKYGGN_CI_LANES: '1', SKYGGN_CI_LOCK: join(work, 'lock'), SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' }
  const pick = x => Object.fromEntries(Object.keys(x).filter(k => (k.startsWith('SKYGGN_') && k !== 'SKYGGN_GRAFANA_SETTINGS') || k === 'entry').map(k => [k, x[k]]))
  assert.deepEqual(pick(a), { ...shared, SKYGGN_CLAUDE: join(r.top, 'builds/2.1.318'), SKYGGN_CI_GRAFANA_OFFSET: '12000', SKYGGN_CI_ALLOY_OFFSET: '13000' })
  // the entry proof for the build named after --entry-proof alone, though the caller set it for all
  assert.deepEqual(pick(b), { ...shared, SKYGGN_CLAUDE: join(r.top, 'builds/2.1.337'), SKYGGN_CI_GRAFANA_OFFSET: '14000', SKYGGN_CI_ALLOY_OFFSET: '15000', SKYGGN_WANT_ENTRY_PROOF: '1' })
  // the commit part once, in the mod, under the same lock, its specs off every build's stacks
  const [commit] = commits(r)
  assert.equal(commits(r).length, 1)
  assert.deepEqual(pick(commit), { entry: 'scripts/ci.sh', SKYGGN_CI_PART: 'commit', SKYGGN_CI_LOCK: join(work, 'lock'), SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' })
  assert.equal(commit.dir, r.dir)
  // it began with the first build's types in the mod, put there by a rename, and the mod keeps them
  assert.equal(commit.types, '2.1.318')
  assert.equal(r.types, '2.1.318')
  assert.deepEqual(r.pluginLeft, ['types'])
  // each run under a cap of its own, the caps together under the 20000 MB free less the 1024 MB margin:
  // each build's in proportion to 4400 MB, the commit part's to 2048 MB
  const scopes = r.calls.filter(c => c.startsWith('systemd-run') && !c.endsWith(' true'))
  assert.deepEqual(scopes.map(c => c.replace(/-\d+\.scope /, '-<pid>.scope ')).sort(), [
    'systemd-run --user --scope -q --unit=skyggn-ci-2.1.318-<pid>.scope -p MemoryMax=7696M -p MemorySwapMax=0 bash scripts/ci.sh',
    'systemd-run --user --scope -q --unit=skyggn-ci-2.1.337-<pid>.scope -p MemoryMax=7696M -p MemorySwapMax=0 bash scripts/ci.sh',
    'systemd-run --user --scope -q --unit=skyggn-ci-commit-<pid>.scope -p MemoryMax=3582M -p MemorySwapMax=0 bash scripts/ci.sh',
  ])
  assert.ok(7696 * 2 + 3582 <= 20000 - 1024)
  // the records: each build's .ci and what it printed, and the commit part's own
  assert.deepEqual(r.records, ['2.1.318', '2.1.337', 'commit.log', 'stamp'])
  // the stamp it printed as it started, and that the commit part's .ci is of this run
  assert.match(r.stamp, /^\d{8}T\d{6}-\d+-\w+$/)
  assert.equal(r.record('builds/stamp'), `${r.stamp}\ncommit .ci\n`)
  assert.equal(r.record('builds/2.1.337/stages.head.tsv'), 'engine\tpassed\tClaude Code 2.1.337\ntype-check\tpassed\tthe types of Claude Code 2.1.337\n')
  assert.equal(r.record('builds/2.1.318/summary.txt'), 'RESULT: PASS on 2.1.318\n')
  assert.ok(r.record('builds/2.1.318/run.log') !== undefined)
  assert.equal(r.record('summary.txt'), 'RESULT: PASS on commit\n')
  assert.match(r.out, /---- Claude Code 2\.1\.318: \.ci\/builds\/2\.1\.318\/summary\.txt ----\nRESULT: PASS on 2\.1\.318\n/)
  assert.match(r.out, /---- the commit part: \.ci\/summary\.txt ----\nRESULT: PASS on commit\n/)
  assert.deepEqual(r.verdicts, [
    '  passed  Claude Code 2.1.318 (memory peak not read, cap 7696 MB, no oom kill)',
    '  passed  Claude Code 2.1.337 (memory peak not read, cap 7696 MB, no oom kill)',
    '  passed  the commit part (memory peak not read, cap 3582 MB, no oom kill)',
  ])
  // nothing left in TMPDIR
  assert.deepEqual(r.tmpLeft, [])
})

test('the commit part waits for the first build\'s type-check line, and takes its types', LONG, () => {
  const r = driverRun(['builds/2.1.337', 'builds/2.1.318'], { extra: { STUB_HEAD_SLEEP: '1' } })
  assert.equal(r.code, 0, r.out)
  assert.equal(commits(r)[0].types, '2.1.337')
  assert.equal(r.types, '2.1.337')
  // planted: no rename, so the commit part reads the types the mod had
  const driver = read('scripts/ci-builds.sh')
  const rename = 'mv ".ci/.types-new.$$" .claude-plugin/types'
  assert.ok(driver.includes(rename))
  const planted = driverRun(['builds/2.1.337', 'builds/2.1.318'], { driver: driver.replace(rename, 'true'), extra: { STUB_HEAD_SLEEP: '1' } })
  assert.notEqual(commits(planted)[0].types, '2.1.337')
  // planted: the commit part started at once, before the head has laid the types
  const wait = 'if grep -q "^type-check	" "$W/$v/.ci/stages.head.tsv" 2> /dev/null; then'
  assert.ok(driver.includes(wait))
  const early = driverRun(['builds/2.1.337', 'builds/2.1.318'], { driver: driver.replace('while :; do', 'while false; do'), extra: { STUB_HEAD_SLEEP: '1' } })
  assert.equal(commits(early)[0].types, 'old')
  // a first build that ends with no type-check line: the commit part runs on the types the mod has
  const none = driverRun(['builds/2.1.337', 'builds/2.1.318'], { extra: { STUB_NOHEAD: '2.1.337', STUB_FAIL: '2.1.337' } })
  assert.equal(none.code, 1, none.out)
  assert.match(none.out, /Claude Code 2\.1\.337 ended with no type-check: the repo keeps the types it has\n/)
  assert.equal(commits(none)[0].types, 'old')
  assert.equal(none.types, 'old')
})

test('a build that fails fails the run, by its own line, and the others still pass', LONG, () => {
  const r = driverRun(['builds/2.1.318', 'builds/2.1.337'], { extra: { STUB_FAIL: '2.1.337' } })
  assert.equal(r.code, 1, r.out)
  assert.deepEqual(r.said, ['  passed  Claude Code 2.1.318', '  FAILED  Claude Code 2.1.337: its ci.sh exited 1: see .ci/builds/2.1.337/summary.txt', '  passed  the commit part'])
  assert.equal(r.record('builds/2.1.337/summary.txt'), 'RESULT: FAIL on 2.1.337\n')
  const commit = driverRun(['builds/2.1.318'], { extra: { STUB_FAIL: 'commit' } })
  assert.equal(commit.code, 1)
  assert.deepEqual(commit.said, ['  passed  Claude Code 2.1.318', '  FAILED  the commit part: its ci.sh exited 1: see .ci/summary.txt'])
})

test('a build that leaves a process after its ci.sh ended fails, naming it, and the process is stopped', LONG, t => {
  if (!existsSync('/sys/fs/cgroup')) return t.skip('no /sys/fs/cgroup here to climb back to / from')
  let alive
  // the process is in the build's scope, as every process the run starts is
  const r = driverRun(['builds/2.1.318', 'builds/2.1.337'], { cg: true, extra: { STUB_LEAVE: '2.1.337' } }, x => {
    alive = x.pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  })
  assert.equal(r.code, 1, r.out)
  assert.equal(r.pids.length, 1)
  assert.equal(r.said[1], `  FAILED  Claude Code 2.1.337: processes left after its ci.sh ended, then stopped: ${r.pids[0]} sleep`)
  assert.deepEqual([r.said[0], r.said[2]], ['  passed  Claude Code 2.1.318', '  passed  the commit part'])
  assert.deepEqual(alive, [])
  // planted: no look for what is left, and the run passes
  const driver = read('scripts/ci-builds.sh')
  const look = 'left="$(leftover left_of "$i")"'
  assert.ok(driver.includes(look))
  assert.equal(driverRun(['builds/2.1.318', 'builds/2.1.337'], { cg: true, driver: driver.replace(look, "left=''"), extra: { STUB_LEAVE: '2.1.337' } }).code, 0)
})

test('in a real user scope, a process that left the run\'s process group is still found and stopped', LONG, t => {
  const probe = spawnSync('systemd-run', ['--user', '--scope', '-q', '-p', 'MemoryMax=200M', 'true'], { encoding: 'utf8' })
  if (probe.error || probe.status !== 0) return t.skip('systemd-run cannot make a user scope here')
  if (spawnSync('setsid', ['true']).status !== 0) return t.skip('no setsid here')
  let alive
  const r = driverRun(['builds/2.1.318'], { driver: SMALL, systemd: 'real', extra: { STUB_SETSID: '2.1.318', SKYGGN_CI_MEMORY: '200M' } }, x => {
    alive = x.pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  })
  assert.equal(r.code, 1, r.out)
  assert.equal(r.said[0], `  FAILED  Claude Code 2.1.318: processes left after its ci.sh ended, then stopped: ${r.pids[0]} sleep`)
  assert.equal(r.said[1], '  passed  the commit part')
  // the scope was read while the sleep it left kept it: its peak, under its cap
  assert.match(r.verdicts[0], / \(memory peak \d+ MB, cap 200 MB, no oom kill\)$/)
  assert.deepEqual(alive, [])
})

test('a process a lane of the real ci.sh leaves is found, without a scope and in a real one, as the lanes are in ci.sh\'s group', LONG, t => {
  const alive = x => x.pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  // with no scope, the driver looks once a second, as it ships: a look ten times a second could catch the
  // sleep in the moment before the program that started it ends
  const ways = [['with no scope', { systemd: 'refused', quick: false, extra: { SKYGGN_CI_UNCAPPED: '1' } }]]
  const probe = spawnSync('systemd-run', ['--user', '--scope', '-q', '-p', 'MemoryMax=200M', 'true'], { encoding: 'utf8' })
  if (!probe.error && probe.status === 0) ways.push(['in a real scope', { driver: SMALL, systemd: 'real', extra: { SKYGGN_CI_MEMORY: '600M' } }])
  for (const [way, opts] of ways) {
    let left
    const r = driverRun(['builds/2.1.318'], { ...opts, real: true, extra: { ...opts.extra, STUB_LANE_LEAVE: '1' } }, x => { left = alive(x) })
    assert.equal(r.code, 1, `${way}: ${r.out}`)
    assert.equal(r.pids.length, 1, way)
    // in a scope, by the scope; with none, by the driver's process group, which the lanes share, once every
    // run has ended: no look saw the sleep under its run, as the program that started it ended at once
    if (opts.systemd === 'real') {
      assert.deepEqual(r.said, [`  FAILED  Claude Code 2.1.318: processes left after its ci.sh ended, then stopped: ${r.pids[0]} sleep`, '  passed  the commit part'], way)
    } else {
      assert.deepEqual(r.said, ['  passed  Claude Code 2.1.318', '  passed  the commit part', `  FAILED  processes left in the driver's process group after every run ended, then stopped: ${r.pids[0]} sleep`], way)
    }
    assert.deepEqual(left, [], way)
    // the run itself, with nothing left: passed
    const clean = driverRun(['builds/2.1.318'], { ...opts, real: true })
    assert.deepEqual(clean.said, ['  passed  Claude Code 2.1.318', '  passed  the commit part'], `${way}: ${clean.out}`)
  }
  // planted: each lane a process group of its own, so without a scope its leftover goes unseen, and a real
  // scope still finds it
  const ci = read('scripts/ci.sh')
  const lane = '  (CI_LANE=1; ci_traps; CI_STAGES=.ci/stages.stack.tsv;'
  assert.equal(ci.split(lane).length, 2)
  const texts = { 'scripts/ci.sh': ci.replace(lane, `  set -m\n${lane}`) }
  const unseen = driverRun(['builds/2.1.318'], { ...ways[0][1], real: true, texts, extra: { ...ways[0][1].extra, STUB_LANE_LEAVE: '1' } })
  assert.deepEqual(unseen.said, ['  passed  Claude Code 2.1.318', '  passed  the commit part'], unseen.out)
  if (ways.length < 2) return t.skip('systemd-run cannot make a user scope here: the scope\'s half is not proved')
  const scoped = driverRun(['builds/2.1.318'], { ...ways[1][1], real: true, texts, extra: { ...ways[1][1].extra, STUB_LANE_LEAVE: '1' } })
  assert.match(scoped.said[0], /^ {2}FAILED {2}Claude Code 2\.1\.318: processes left after its ci\.sh ended, then stopped: \d+ sleep$/)
})

test('a process left behind that ignores TERM is killed once TERM has had its time, so none is alive when the driver ends', LONG, () => {
  const alive = x => x.pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  // with no scope, so no scope's stop ends it: the driver's own signals alone
  const opts = { systemd: 'refused', extra: { SKYGGN_CI_UNCAPPED: '1', STUB_DEAF_LEAVE: '2.1.318' } }
  const stoppedLine = r => r.said.filter(l => l.startsWith('  FAILED  ') && l.endsWith(`, then stopped: ${r.pids[0]} sleep`))
  let left
  const r = driverRun(['builds/2.1.318'], opts, x => { left = alive(x) })
  assert.equal(r.code, 1, r.out)
  assert.equal(r.pids.length, 1)
  assert.equal(stoppedLine(r).length, 1, r.out)
  assert.deepEqual(left, [])
  // planted: TERM alone, with no wait after it and no KILL, and the sleep outlives the driver that said it stopped
  const driver = read('scripts/ci-builds.sh')
  const after = '    left="$(gone_within "$LEFT_WAIT" "$@")"\n    # shellcheck disable=SC2046 # each pid a word\n    if [ -n "$left" ]; then kill -KILL $(echo "$left" | cut -d\' \' -f1) 2> /dev/null; gone_within "$LEFT_WAIT" "$@" > /dev/null; fi\n'
  assert.equal(driver.split(after).length, 2)
  let planted
  const p = driverRun(['builds/2.1.318'], { ...opts, driver: driver.replace(after, '') }, x => { planted = alive(x) })
  // the group's line, as TERM leaves the sleep in the group; before it the run's line too, when a look saw
  // the sleep under its run before the stub ci.sh ended
  const runLine = `  FAILED  Claude Code 2.1.318: processes left after its ci.sh ended, then stopped: ${p.pids[0]} sleep`
  const groupLine = `  FAILED  processes left in the driver's process group after every run ended, then stopped: ${p.pids[0]} sleep`
  assert.ok([[groupLine], [runLine, groupLine]].some(x => x.join('\n') === stoppedLine(p).join('\n')), p.out)
  assert.deepEqual(planted, p.pids)
})

test('a git checkout is copied as a commit would hold it, with the uncommitted work; another folder without .git, .ci, node_modules, the types and mod/\'s tsconfig.json', LONG, () => {
  const r = driverRun(['builds/2.1.318'], { git: true })
  assert.equal(r.code, 0, r.out)
  const [b] = builds(r)
  // tracked and untracked, not the ignored file, not the file deleted, never .git; node_modules a link to the mod's
  assert.equal(b.has, 'untracked.txt,kept.txt,node_modules,')
  assert.equal(b.modules, join(r.dir, 'node_modules'))
  const plain = driverRun(['builds/2.1.318'])
  const [p] = builds(plain)
  assert.equal(p.has, 'untracked.txt,ignored.txt,deleted.txt,kept.txt,node_modules,')
  assert.equal(p.modules, join(plain.dir, 'node_modules'))
  // planted: what is committed alone, so the uncommitted work is left out
  const driver = read('scripts/ci-builds.sh')
  const listed = 'git ls-files -z --cached --others --exclude-standard'
  assert.ok(driver.includes(listed))
  assert.equal(builds(driverRun(['builds/2.1.318'], { git: true, driver: driver.replace(listed, 'git ls-files -z --cached') }))[0].has, 'kept.txt,node_modules,')
  // planted: the other folder's copy keeps the types and the tsconfig.json a session wrote in mod/ when the driver
  // does not remove them
  const rm = 'rm -rf "$to/.claude-plugin/types" "$to/mod/.claude-plugin/types" "$to/mod/tsconfig.json"'
  assert.equal(driver.split(rm).length, 2)
  assert.equal(builds(driverRun(['builds/2.1.318'], { driver: driver.replace(rm, 'rm -rf "$to/.claude-plugin/types"') }))[0].has, 'untracked.txt,ignored.txt,deleted.txt,kept.txt,node_modules,mod/.claude-plugin/types,mod/tsconfig.json,')
})

test('with no build named: the claude on the PATH, and the newest Desktop build by version when its version differs', LONG, () => {
  const desk = top => {
    const d = join(top, 'home/.claude/remote/ccd-cli')
    mkdirSync(d, { recursive: true })
    // last in name order, and the highest read as text: 2.1.99, the oldest
    for (const [name, v] of [['2.1.335-aa', '2.1.335'], ['2.1.337-bb', '2.1.337'], ['2.1.331-cc', '2.1.331'], ['2.1.99-dd', '2.1.99']]) {
      writeFileSync(join(d, name), claude(v))
      chmodSync(join(d, name), 0o755)
    }
  }
  const m = madeUp()
  try {
    desk(m.top)
    const run = extra => spawnSync('bash', [join(m.dir, 'scripts/ci-builds.sh')], { cwd: m.top, encoding: 'utf8', timeout: 50_000, env: m.env(extra) })
    const r = run({})
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(m.runs().filter(x => x.SKYGGN_CI_PART === 'build').map(x => x.SKYGGN_CLAUDE).sort(), [join(m.top, 'bin/claude'), join(m.top, 'home/.claude/remote/ccd-cli/2.1.337-bb')])
    // the PATH's claude of the newest version: that build alone
    writeFileSync(join(m.top, 'bin/claude'), claude('2.1.337'))
    rmSync(m.files.log)
    assert.equal(run({}).status, 0)
    assert.deepEqual(m.runs().filter(x => x.SKYGGN_CI_PART === 'build').map(x => x.SKYGGN_CLAUDE), [join(m.top, 'bin/claude')])
  } finally {
    m.done()
  }
})

test('it refuses, in one line and before anything runs: two builds of one version, a build with no version, a stray --entry-proof, a fifth build, SKYGGN_GRAFANA_OFFSET, too little memory, and no cap', LONG, () => {
  const cases = [
    [['builds/2.1.318', 'builds/2.1.337', 'builds/2.1.318'], {}, /builds\/2\.1\.318 and .*builds\/2\.1\.318 are both Claude Code 2\.1\.318: name each version once/],
    [['builds/2.1.318', 'builds/mute'], {}, /builds\/mute printed no version: each build is named by its version/],
    [['builds/2.1.318', '--entry-proof'], {}, /--entry-proof names the build after it, and none followed/],
    [['--entry-proof'], {}, /--entry-proof names the build after it, and none followed/],
    [['--fast', 'builds/2.1.318'], {}, /^usage: scripts\/ci-builds\.sh/],
    [['builds/nothing'], {}, /no claude to run at builds\/nothing/],
    [['builds/2.1.318', 'builds/2.1.330', 'builds/2.1.331', 'builds/2.1.335', 'builds/2.1.337'], {}, /at most four builds at once/],
    [['builds/2.1.318'], { SKYGGN_GRAFANA_OFFSET: '22000' }, /each build gets its own offsets: unset SKYGGN_GRAFANA_OFFSET/],
    [['builds/2.1.318', 'builds/2.1.337'], { STUB_FREE_MB: '11000' }, /^2 builds of 4400 MB and the commit part's 2048 MB need 10848 MB, and the machine has 11000 MB free, 9976 MB less a 1024 MB margin: run fewer builds or free memory$/m],
    [['builds/2.1.318'], { STUB_FREE_MB: '7471' }, /^1 builds of 4400 MB and the commit part's 2048 MB need 6448 MB, and the machine has 7471 MB free, 6447 MB less a 1024 MB margin/],
    [['builds/2.1.318', 'builds/2.1.337'], { SKYGGN_CI_MEMORY: '7G' }, /^3 runs of 7168 MB \(SKYGGN_CI_MEMORY\) need 21504 MB, and the machine has 20000 MB free, 18976 MB less a 1024 MB margin/],
    [['builds/2.1.318'], { SKYGGN_CI_MEMORY: '4G' }, /^SKYGGN_CI_MEMORY gives each run 4096 MB, under the 4400 MB a build needs$/m],
    [['builds/2.1.318'], { SKYGGN_CI_MEMORY: '200M' }, /^SKYGGN_CI_MEMORY gives each run 200 MB, under the 4400 MB a build needs$/m],
    [['builds/2.1.318'], { SKYGGN_CI_MEMORY: 'lots' }, /^SKYGGN_CI_MEMORY is a size in K, M, G or T, such as 6G or 6000M, not lots$/m],
    [['builds/2.1.318'], { SKYGGN_CI_MEMORY: '6GB' }, /^SKYGGN_CI_MEMORY is a size in K, M, G or T, such as 6G or 6000M, not 6GB$/m],
    [['builds/2.1.318'], { STUB_FREE_MB: 'none' }, /^free gave no available memory here, so the caps cannot be sized$/m],
  ]
  for (const [args, extra, said] of cases) {
    const r = driverRun(args, { extra })
    assert.equal(r.code, 2, `${args}: ${r.out}`)
    assert.match(r.out, said)
    assert.equal(r.out.trim().split('\n').length, 1, r.out)
    assert.deepEqual(r.runs, [], String(args))
    assert.deepEqual(r.tmpLeft, [], String(args))
  }
  // no user scope to be made: refused, or run with no cap when asked
  const refused = driverRun(['builds/2.1.318'], { systemd: 'refused' })
  assert.equal(refused.code, 2)
  assert.match(refused.out, /systemd-run cannot make a user scope with a memory cap here: SKYGGN_CI_UNCAPPED=1 runs the builds without a cap/)
  assert.deepEqual(refused.runs, [])
  const uncapped = driverRun(['builds/2.1.318'], { systemd: 'refused', extra: { SKYGGN_CI_UNCAPPED: '1' } })
  assert.equal(uncapped.code, 0, uncapped.out)
  assert.match(uncapped.out, /running with no memory cap \(SKYGGN_CI_UNCAPPED=1\)/)
  assert.equal(builds(uncapped).length, 1)
})

const capsOf = r => r.calls.filter(c => c.startsWith('systemd-run') && !c.endsWith(' true')).map(c => /--unit=skyggn-ci-([^ ]+)-\d+\.scope -p MemoryMax=(\S+) /.exec(c).slice(1).join(' ')).sort()

test('the caps fit what the machine has free less the margin, each run\'s in proportion to its need, or SKYGGN_CI_MEMORY\'s for every run', LONG, () => {
  // just enough for one build: the build gets its 4400 MB and the commit part its 2048 MB
  const just = driverRun(['builds/2.1.318'], { extra: { STUB_FREE_MB: '7472' } })
  assert.equal(just.code, 0, just.out)
  assert.deepEqual(capsOf(just), ['2.1.318 4400M', 'commit 2048M'])
  assert.match(just.out, /Claude Code 2\.1\.318: .*, a cap of 4400 MB\n/)
  // more free: both grow in proportion, and together stay under it
  const more = driverRun(['builds/2.1.318'], { extra: { STUB_FREE_MB: '13472' } })
  assert.deepEqual(capsOf(more), ['2.1.318 8494M', 'commit 3953M'])
  assert.ok(8494 + 3953 <= 13472 - 1024)
  // SKYGGN_CI_MEMORY, in any of its units, is every run's cap
  for (const [size, mb] of [['5G', '5120M'], ['4500M', '4500M'], ['4718592K', '4608M'], ['4831838208', '4608M']]) {
    const set = driverRun(['builds/2.1.318', 'builds/2.1.337'], { extra: { SKYGGN_CI_MEMORY: size } })
    assert.equal(set.code, 0, set.out)
    assert.deepEqual(capsOf(set), [`2.1.318 ${mb}`, `2.1.337 ${mb}`, `commit ${mb}`], size)
  }
  // planted: the old fixed cap, 7G for every run whatever is free
  const driver = read('scripts/ci-builds.sh')
  const sized = 'CAP[i]="$CAP_BUILD"'
  assert.ok(driver.includes(sized))
  const fixed = driverRun(['builds/2.1.318', 'builds/2.1.337'], { driver: driver.replace(sized, 'CAP[i]=7168'), extra: { STUB_FREE_MB: '13000' } })
  assert.deepEqual(capsOf(fixed).filter(c => !c.startsWith('commit')), ['2.1.318 7168M', '2.1.337 7168M'])
  assert.ok(7168 * 2 > 13000 - 1024)
})

test('a verdict names the stages its summary skipped, and never reads plain passed with one skipped', LONG, () => {
  const r = driverRun(['builds/2.1.318', 'builds/2.1.337'], { extra: { STUB_SKIP: '2.1.337 commit' } })
  assert.equal(r.code, 0, r.out)
  // the driver prints each run's checks and its result, not the summary's list of skipped steps
  const shown = r.out.slice(r.out.indexOf('---- Claude Code 2.1.337'), r.out.indexOf('---- the commit part'))
  assert.equal(shown.split('\n').slice(1).filter(Boolean).join('\n'), '  PASSED   engine: Claude Code 2.1.337\n  SKIPPED  go: left out\n  SKIPPED  tests left out on Claude Code 2.1.337: tests/a.test.tsx left out: a reason\n  SKIPPED  tests left out on Claude Code 2.1.337: tests/b.test.tsx left out: a reason\n  SKIPPED  script specs\nRESULT: PASS for what ran. Everything listed as skipped is still unproven.')
  assert.deepEqual(r.said, [
    '  passed  Claude Code 2.1.318',
    '  passed for what ran  Claude Code 2.1.337: 4 stages skipped (go; tests left out on Claude Code 2.1.337, 2 times; script specs): see .ci/builds/2.1.337/summary.txt',
    '  passed for what ran  the commit part: 4 stages skipped (go; tests left out on Claude Code commit, 2 times; script specs): see .ci/summary.txt',
  ])
  // a run that passed and wrote no summary did not pass
  const driver = read('scripts/ci-builds.sh')
  const tail = 'if [ -n "$sum" ] && [ -f "$sum" ]; then grep -E \'^  (PASSED|FAILED|SKIPPED) |^RESULT\' "$sum"; else'
  assert.ok(driver.includes(tail))
  const none = driverRun(['builds/2.1.318'], { driver: driver.replace(tail, 'rm -f "$rec/summary.txt"; if false; then :; else') })
  assert.equal(none.code, 1)
  assert.deepEqual(none.said, ['  FAILED  Claude Code 2.1.318: its ci.sh exited 0 and wrote no summary: see .ci/builds/2.1.318/run.log', '  FAILED  the commit part: its ci.sh exited 0 and wrote no summary: see .ci/builds/commit.log'])
  // planted: the skips not read, so a run with skips reads plain passed
  const read1 = 'elif [ -n "$skips" ]; then'
  assert.ok(driver.includes(read1))
  const planted = driverRun(['builds/2.1.337'], { driver: driver.replace(read1, 'elif false; then'), extra: { STUB_SKIP: '2.1.337' } })
  assert.equal(planted.said[0], '  passed  Claude Code 2.1.337')
})

test('a verdict carries its scope\'s memory peak and oom kills, and an oom kill fails its run, naming it', LONG, t => {
  if (!existsSync('/sys/fs/cgroup')) return t.skip('no /sys/fs/cgroup here to climb back to / from')
  const cgOf = (top, unit, { peak, events, result }) => {
    const d = join(top, 'cg', `skyggn-ci-${unit}`)
    mkdirSync(d, { recursive: true })
    if (peak !== undefined) writeFileSync(join(d, 'memory.peak'), `${peak}\n`)
    if (events !== undefined) writeFileSync(join(d, 'memory.events'), events)
    if (result !== undefined) writeFileSync(join(d, 'result'), result)
  }
  const run = (args, scopes, extra = {}, driver) => {
    const m = madeUp({ driver })
    try {
      for (const [unit, at] of Object.entries(scopes)) cgOf(m.top, unit, at)
      const r = spawnSync('bash', [join(m.dir, 'scripts/ci-builds.sh'), ...args], { cwd: m.top, encoding: 'utf8', timeout: 50_000, env: m.env({ STUB_CG: join(m.top, 'cg'), STUB_HEAD_SLEEP: '1', ...extra }) })
      const out = `${r.stdout}${r.stderr}`
      return { code: r.status, out, verdicts: out.slice(out.indexOf('builds done')).split('\n').slice(1).filter(Boolean), calls: m.calls() }
    } finally {
      m.done()
    }
  }
  const quiet = 'low 0\nhigh 0\nmax 3\noom 0\noom_kill 0\n'
  const r = run(['builds/2.1.318', 'builds/2.1.337'], {
    '2.1.318': { peak: 1234567890, events: quiet },
    '2.1.337': { peak: 52428800, events: 'low 0\nhigh 0\nmax 9\noom 2\noom_kill 2\n' },
    commit: { peak: 104857600, events: quiet },
  })
  assert.equal(r.code, 1, r.out)
  assert.deepEqual(r.verdicts, [
    '  passed  Claude Code 2.1.318 (memory peak 1177 MB, cap 7696 MB, no oom kill)',
    '  FAILED  Claude Code 2.1.337: killed for memory at its cap of 7696 MB, its ci.sh exited 0: see .ci/builds/2.1.337/run.log (memory peak 50 MB, cap 7696 MB, 2 oom kills)',
    '  passed  the commit part (memory peak 100 MB, cap 3582 MB, no oom kill)',
  ])
  // a scope systemd stopped for an oom kill, whose cgroup was gone when read: its Result names it, and the
  // failed scope goes
  const stopped = run(['builds/2.1.318'], { '2.1.318': { result: 'oom-kill' } }, { STUB_FAIL: '2.1.318' })
  assert.equal(stopped.code, 1)
  assert.equal(stopped.verdicts[0], '  FAILED  Claude Code 2.1.318: killed for memory at its cap of 12948 MB, its ci.sh exited 1: see .ci/builds/2.1.318/run.log (memory peak not read, cap 12948 MB, 1 oom kill)')
  assert.ok(stopped.calls.some(c => /^systemctl --user reset-failed skyggn-ci-2\.1\.318-\d+\.scope$/.test(c)), stopped.calls.join('\n'))
  // planted: the oom kills not read, so a run killed for memory reads as its exit code says
  const driver = read('scripts/ci-builds.sh')
  const oom = 'if [ "${OOMS[i]:-0}" != 0 ]; then'
  assert.ok(driver.includes(oom))
  const planted = run(['builds/2.1.337'], { '2.1.337': { peak: 52428800, events: 'oom_kill 2\n' } }, {}, driver.replace(oom, 'if false; then'))
  assert.equal(planted.code, 0, planted.out)
})

test('in a real user scope, a run that outgrows its cap is killed, and its verdict names the oom kill', LONG, t => {
  const probe = spawnSync('systemd-run', ['--user', '--scope', '-q', '-p', 'MemoryMax=200M', 'true'], { encoding: 'utf8' })
  if (probe.error || probe.status !== 0) return t.skip('systemd-run cannot make a user scope here')
  const r = driverRun(['builds/2.1.318'], { driver: SMALL, systemd: 'real', extra: { STUB_EAT: '2.1.318', SKYGGN_CI_MEMORY: '100M' } })
  assert.equal(r.code, 1, r.out)
  assert.match(r.verdicts[0], /^ {2}FAILED {2}Claude Code 2\.1\.318: killed for memory at its cap of 100 MB, its ci\.sh exited \d+: see \.ci\/builds\/2\.1\.318\/run\.log \(memory peak \d+ MB, cap 100 MB, \d+ oom kills?\)$/)
  assert.match(r.verdicts[1], /^ {2}passed {2}the commit part \(memory peak/)
  // no failed scope stays behind
  const left = spawnSync('systemctl', ['--user', 'list-units', '--all', '--no-legend', `skyggn-ci-*-${r.stamp.split('-')[1]}.scope`], { encoding: 'utf8' })
  assert.equal(left.stdout.trim(), '')
})

test('four builds\' offsets share no port, and the highest is below 32768, where Linux\'s default temporary ports begin', () => {
  const offsets = [0, 1, 2, 3].flatMap(i => [12000 + 2000 * i, 13000 + 2000 * i])
  const all = offsets.flatMap(o => portsAt(o))
  assert.equal(new Set(all).size, all.length)
  assert.ok(Math.max(...all) < 32768, String(Math.max(...all)))
  // a fifth build's would not be
  assert.ok(Math.max(...portsAt(13000 + 2000 * 4)) >= 32768)
})

// The part of the driver from its INT trap to the end of the loop that reads its runs' exit codes, with
// every function it runs, the driver's and those of the files it sources, and theirs in turn, comments left
// out: the functions it runs, and each line that holds a command substitution or sources a file. A process
// substitution read with `< <(…)` is allowed: an INT that comes as it ends runs the trap.
const WAIT_FROM = "trap 'stop_all 129' HUP\n"
const WAIT_TO = '  if [ "$going" -gt 0 ]; then sleep 1; fi\ndone\n'
const FUNCTION = /^(\s*)(?:function\s+([^\s(){}=;&|<>$`'"\\]+)(?:\s*\(\s*\))?|([^\s(){}=;&|<>$`'"\\]+)\s*\(\s*\))\s*([{(]?)(.*)$/
// Each function's body by its name, in one line or many; a name defined twice has both bodies.
function functionsIn(text, bodies) {
  const lines = text.split('\n')
  lines.forEach((l, n) => {
    const m = l.match(FUNCTION)
    if (!m) return
    let [, indent, name, other, open, rest] = m
    name = name ?? other
    let at = n
    if (!open && !rest.trim() && /^\s*[{(]/.test(lines[n + 1] ?? '')) { at = n + 1; open = lines[at].trim()[0]; rest = lines[at].trim().slice(1) }
    if (!open) return
    const close = open === '{' ? '}' : ')'
    let body = rest
    if (!rest.trimEnd().endsWith(close)) {
      const end = lines.findIndex((e, k) => k > at && e.trimEnd() === indent + close)
      body = [rest, ...lines.slice(at + 1, end < 0 ? undefined : end)].join('\n')
    }
    bodies[name] = bodies[name] === undefined ? body : `${bodies[name]}\n${body}`
  })
  return bodies
}
// $( but not $(( closed by )), a backtick, ${ cmd; }, >( and coproc; a file sourced with . or source
function substitutes(line) {
  if (/\$\((?!\()|`|\$\{[\s|]|>\(|(^|[\s;&|(])coproc(?=\s)|(^|[\s;&|(])(\.|source)\s+\S/.test(line)) return true
  for (const m of line.matchAll(/\$\(\(/g)) {
    let depth = 0
    let arithmetic = false
    for (let k = m.index + 3; k < line.length; k++) {
      if (line[k] === '(') depth++
      else if (line[k] === ')') {
        if (depth) depth--
        else { arithmetic = line[k + 1] === ')'; break }
      }
    }
    if (!arithmetic) return true
  }
  return false
}
function waitingPart(driver, ...sourced) {
  const code = t => t.split('\n').filter(l => !/^\s*#/.test(l)).join('\n')
  const from = driver.indexOf(WAIT_FROM)
  const to = driver.indexOf(WAIT_TO)
  assert.ok(from > 0 && to > from, 'no waiting part in the driver')
  const bodies = {}
  for (const text of [...sourced, driver]) functionsIn(code(text), bodies)
  const escape = f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const named = text => Object.keys(bodies).filter(f => new RegExp(`(^|[\\s;&|(!"'])${escape(f)}(?=$|[\\s;&|()<>"'])`, 'm').test(text))
  const part = code(driver.slice(from + WAIT_FROM.length, to + WAIT_TO.length))
  const runs = new Set()
  const next = named(part)
  while (next.length) {
    const f = next.pop()
    if (!runs.has(f)) { runs.add(f); next.push(...named(bodies[f])) }
  }
  const lines = [part, ...[...runs].map(f => bodies[f])].join('\n').split('\n')
  return { runs: [...runs].sort(), bad: lines.filter(substitutes) }
}

test('from its INT trap to the last exit code read, neither the driver\'s own lines nor a function they run hold a command substitution or source a file', () => {
  const texts = { driver: read('scripts/ci-builds.sh'), lib: read('scripts/ci/lib.sh'), builds: read('scripts/lib/builds.sh') }
  const part = waitingPart(texts.driver, texts.builds, texts.lib)
  assert.deepEqual(part.runs, ['ci_under_in', 'copy_tree', 'fail', 'memory_end', 'memory_of', 'start_ci'])
  assert.deepEqual(part.bad, [])
  // planted, each alone: memory_of's walk through ci_under, a substitution in lib.sh's walk, the time on the
  // line between the loops, a backtick in the loop that reads the exit codes, the time on the builds line,
  // copy_tree's toplevel, a head line of the builds loop, $((cmd) ), ${ cmd; } and >(…) in memory_of, a
  // one-line function of lib.sh, a function of builds.sh, and a sourced file, each called from that loop
  const exitLine = '        CODES[i]=$?\n'
  const plants = [
    [['driver', 'ps -A -o pid= -o ppid= > "$W/look.ps" || return 0\n    ci_under_in "$W/look.ps" "${PID[i]}"\n    for p in $CI_UNDER; do', 'for p in $(ci_under "${PID[i]}"); do']],
    [['lib', 'CI_UNDER=" $* "', 'CI_UNDER=" $(echo $*) "']],
    [['driver', 'date +%H:%M:%S > "$W/now"\nIFS= read -r now < "$W/now"\necho "the commit part, in $TREE, $now"\n', 'echo "the commit part, in $TREE, $(date +%H:%M:%S)"\n']],
    [['driver', exitLine, '        CODES[i]=`echo $?`\n']],
    [['driver', 'date +%H:%M:%S > "$W/now"\nIFS= read -r now < "$W/now"\necho "builds: ${VERSIONS[*]}, in $W, $now"\n', 'echo "builds: ${VERSIONS[*]}, in $W, $(date +%H:%M:%S)"\n']],
    [['driver', 'IFS= read -r top < "$W/top"', 'top="$(cat "$W/top")"']],
    [['driver', '  proof="${PROOF[$i]:+SKYGGN_WANT_ENTRY_PROOF=1}"\n', '  proof="$(echo ${PROOF[$i]:+SKYGGN_WANT_ENTRY_PROOF=1})"\n']],
    [['driver', "  o=''\n", '  o=$((date) )\n']],
    [['driver', "  o=''\n", '  o=${ date; }\n']],
    [['driver', ' > "$W/look.ps" ||', ' > >(cat > "$W/look.ps") ||']],
    [['lib', 'ci_under_in() {\n', 'look_t() { T="$(date)"; }\nci_under_in() {\n'], ['driver', exitLine, `${exitLine}        look_t&& :\n`]],
    [['builds', 'version_of() {\n', 'function look_u {\n  T="$(date)"\n}\nversion_of() {\n'], ['driver', exitLine, `${exitLine}        look_u\n`]],
    [['driver', exitLine, `${exitLine}        version_of "\${BUILDS[i]}" > "$W/v"\n`]],
    [['driver', exitLine, `${exitLine}        . scripts/ci/look.sh\n`]],
  ]
  for (const edits of plants) {
    const planted = { ...texts }
    for (const [where, from, to] of edits) {
      assert.ok(planted[where].includes(from), from)
      planted[where] = planted[where].replace(from, () => to)
    }
    assert.notDeepEqual(waitingPart(planted.driver, planted.builds, planted.lib).bad, [], edits.map(e => e[2]).join(' and '))
  }
})

test('each line the driver prints from its INT trap to the last exit code read is one command\'s, so what a stop says never shares a line', () => {
  // a printf at the start of a line whose format ends short of a newline
  const short = driver => driver.slice(driver.indexOf(WAIT_FROM), driver.indexOf(WAIT_TO)).split('\n').filter(l => {
    const m = /^\s*printf '([^']*)'/.exec(l)
    return m && !m[1].endsWith('\\n')
  })
  const driver = read('scripts/ci-builds.sh')
  assert.deepEqual(short(driver), [])
  // planted: the commit part's line in two steps, the time after the text
  const whole = 'echo "the commit part, in $TREE, $now"\n'
  assert.equal(driver.split(whole).length, 2)
  assert.equal(short(driver.replace(whole, () => 'printf \'%s\' "the commit part, in $TREE, "\ndate +%H:%M:%S\n')).length, 1)
})

// Kills each pid that is still running and its process group: a run started with `set -m` leads a group
// the kill of the driver's group does not reach. Never this process's own group.
const OWN_GROUP = spawnSync('ps', ['-o', 'pgid=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout.trim()
function killAll(pids) {
  for (const pid of pids) {
    const group = spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim()
    if (/^\d+$/.test(group) && group !== OWN_GROUP) try { process.kill(-Number(group), 'SIGKILL') } catch {}
    try { process.kill(pid, 'SIGKILL') } catch {}
  }
}

// How long a stopped driver may take to end: its copy here waits 2 s at a stop before it sends KILL.
const STOP_MS = 30_000
// How long what a stop ended may take to be gone once the driver has, where the driver waits for none of it:
// the kill of the group, and the processes under a run in a stub scope, whose stop ends nothing.
const GONE_MS = 5000
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const aliveOf = pids => pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })

// The driver stopped by a signal while both builds hang, as a terminal sends it: to the driver's own group.
// With `slow`, the stop comes while the slow cp or mv of the types' swap sleeps. With `inner`, the driver is
// started by another shell, which leads the group, and the signal goes to the driver alone. With `deaf`, both
// builds ignore INT, TERM and HUP. With `leave`, the driver runs with no scope, and each build leaves a sleep
// that ignores them. With `held`, the driver runs with no scope, and each build leaves a sleep that ignores
// them, held by a parent that never reaps it (STUB_HELD): once the driver has said what it killed, the
// parents are killed (`released`) only on seeing a `sleep` of the driver's own, its look while it waits, so a
// driver that does not wait ends with what it killed still there. A driver still running `bound` ms after
// the signal (STOP_MS unless set) fails the test, and every process of the run is killed.
async function stopped(signal, { driver, slow, inner, deaf, leave, held, bound = STOP_MS } = {}) {
  const m = madeUp({ driver, swap: Boolean(slow), ...(leave || held ? { systemd: 'refused' } : {}) })
  let child
  let left = true
  let over = false
  let released = false
  // once: a pid that has gone may be another process's by a second kill
  const release = () => {
    if (released) return
    released = true
    for (const pid of m.holders()) try { process.kill(pid, 'SIGKILL') } catch {}
  }
  try {
    const own = join(m.top, 'driver.pid')
    const args = [join(m.dir, 'scripts/ci-builds.sh'), 'builds/2.1.318', 'builds/2.1.337']
    const printed = join(m.top, 'driver.out')
    const out = openSync(printed, 'w')
    child = spawn('bash', inner ? ['-c', `bash ${args.join(' ')} & echo "$!" > "${own}"; wait "$!"`] : args, { cwd: m.top, detached: true, stdio: ['ignore', out, out], env: m.env({ STUB_HANG: '2.1.318 2.1.337', ...(slow ? { STUB_SLOW: slow } : {}), ...(deaf ? { STUB_DEAF: '2.1.318 2.1.337' } : {}), ...(leave ? { STUB_DEAF_LEAVE: '2.1.318 2.1.337', SKYGGN_CI_UNCAPPED: '1' } : {}), ...(held ? { STUB_HELD: '2.1.318 2.1.337', SKYGGN_CI_UNCAPPED: '1' } : {}) }) })
    closeSync(out)
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    // with `held`, each parent in a session of its own, out of the driver's group
    const apart = () => m.holders().length === 2 && m.holders().every(pid => spawnSync('ps', ['-o', 'sid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim() === String(pid))
    const ready = () => m.pids().length >= (slow ? 5 : leave || held ? 6 : 4) && (!slow || existsSync(m.files.slowAt)) && (!held || apart())
    for (let i = 0; i < 300 && !ready(); i++) await pause(50)
    assert.ok(ready(), `the two builds never both started${slow ? `, or the slow ${slow} never began` : ''}`)
    // the driver's looks, ten a second here, see what each build left under it
    if (leave || held) await pause(500)
    assert.equal(m.tmpLeft().length, 1)
    const pids = m.pids()
    const at = Date.now()
    const driverPid = inner ? Number(readFileSync(own, 'utf8')) : child.pid
    process.kill(inner ? driverPid : -child.pid, signal)
    const holding = held && (async () => {
      while (!over && !/ so killed: /.test(readFileSync(printed, 'utf8'))) await pause(50)
      while (!over) {
        if (spawnSync('ps', ['-o', 'comm=', '--ppid', String(driverPid)], { encoding: 'utf8' }).stdout.split('\n').map(s => s.trim()).includes('sleep')) return release()
        await pause(50)
      }
    })()
    let timer
    const end = await Promise.race([ended, new Promise(resolve => { timer = setTimeout(() => resolve(undefined), bound) })])
    over = true
    clearTimeout(timer)
    assert.ok(end, `the driver never ended: still running ${bound / 1000} s after the ${signal}`)
    const ms = Date.now() - at
    // what the driver killed, and with no scope what the runs left in its group, it waits for: gone at once
    let alive = aliveOf(pids)
    if (!(deaf || leave || held)) for (const by = Date.now() + GONE_MS; alive.length && Date.now() < by;) {
      await pause(50)
      alive = aliveOf(pids)
    }
    await holding
    const wasReleased = released
    release()
    killAll(alive)
    left = false
    const types = existsSync(join(m.dir, '.claude-plugin/types/version')) ? readFileSync(join(m.dir, '.claude-plugin/types/version'), 'utf8').trim() : undefined
    // a stop that came between the commit part's removal of the .ci it found and its new one leaves none
    const ciLeft = existsSync(join(m.dir, '.ci')) ? readdirSync(join(m.dir, '.ci')).sort() : []
    return { ...end, ms, alive, pids, released: wasReleased, out: readFileSync(printed, 'utf8'), tmpLeft: m.tmpLeft(), pluginLeft: readdirSync(join(m.dir, '.claude-plugin')).sort(), types, ciLeft }
  } finally {
    // a run that went wrong is stopped whole, so no build's stub outlives this file
    over = true
    if (left) {
      if (child) try { process.kill(-child.pid, 'SIGKILL') } catch {}
      killAll(m.pids())
    }
    release()
    m.done()
  }
}

test('a stop while the builds run ends every build and leaves nothing in TMPDIR, and no stamp or mark', LONG, async () => {
  for (const [signal, code, inner] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGTERM', 143, true], ['SIGHUP', 129, true]]) {
    const end = await stopped(signal, { inner })
    assert.equal(end.code, code, `${signal}${inner ? ' to the driver alone' : ''}: ${JSON.stringify(end)}`)
    assert.ok(end.ms < 10_000, `${signal}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], signal)
    assert.deepEqual(end.tmpLeft, [], signal)
    // no records, and no mark left in the .ci the commit part made
    assert.deepEqual(end.ciLeft.filter(f => f === 'builds' || f.startsWith('.before-commit.')), [], signal)
  }
})

test('a stop ends the driver within its wait though the builds ignore INT, TERM and HUP: what is left of the runs is killed, and nothing of them stays', LONG, async () => {
  for (const [signal, code, inner] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGTERM', 143, true]]) {
    const said = `${signal}${inner ? ' to the driver alone' : ''}`
    const end = await stopped(signal, { inner, deaf: true })
    assert.equal(end.code, code, `${said}: ${JSON.stringify(end)}`)
    // the copy's 2 s wait, then KILL: never the 30 s the builds sleep
    assert.ok(end.ms >= 1000 && end.ms < 10_000, `${said}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], said)
    // each build's stub and its sleep, named on one line
    const line = /^still running 2 s after the stop, so killed: (.*)$/m.exec(end.out)
    assert.ok(line, `${said}: ${end.out}`)
    assert.deepEqual(line[1].split(', ').map(p => Number(p.split(' ')[0])).sort(), [...end.pids].sort(), said)
    assert.deepEqual(end.tmpLeft, [], said)
    assert.deepEqual(end.ciLeft.filter(f => f === 'builds' || f.startsWith('.before-commit.')), [], said)
  }
  // planted: the wait with no bound, which a build that ignores TERM holds for good
  const driver = read('scripts/ci-builds.sh')
  const atWait = '    if [ "$SECONDS" -ge "$gone" ]; then'
  assert.equal(driver.split(atWait).length, 2)
  await assert.rejects(stopped('SIGTERM', { deaf: true, bound: 8000, driver: driver.replace(atWait, '    if false; then') }), { message: /^the driver never ended: still running 8 s after the SIGTERM/ })
})

test('a stop with no scope also waits for what the builds left in the driver\'s group, then kills it: a sleep that ignores INT, TERM and HUP never stays', LONG, async () => {
  for (const [signal, code, inner] of [['SIGINT', 130], ['SIGTERM', 143, true]]) {
    const said = `${signal}${inner ? ' to the driver alone' : ''}`
    const end = await stopped(signal, { inner, leave: true })
    assert.equal(end.code, code, `${said}: ${JSON.stringify(end)}`)
    assert.ok(end.ms >= 1000 && end.ms < 10_000, `${said}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], said)
    // the sleep each build left, named on one line
    const line = /^still running 2 s after the stop, so killed: (.*)$/m.exec(end.out)
    assert.ok(line, `${said}: ${end.out}`)
    const killed = line[1].split(', ').map(k => k.split(' '))
    assert.equal(killed.length, 2, `${said}: ${line[1]}`)
    for (const [pid, name] of killed) assert.ok(end.pids.includes(Number(pid)) && name === 'sleep', `${said}: ${line[1]}`)
    assert.deepEqual(end.tmpLeft, [], said)
    assert.deepEqual(end.ciLeft.filter(f => f === 'builds' || f.startsWith('.before-commit.')), [], said)
  }
})

test('what a stop killed is gone before the driver ends, though a parent that never reaps it holds it there a while', LONG, async () => {
  const killedOf = end => (/^still running 2 s after the stop, so killed: (.*)$/m.exec(end.out)?.[1] ?? '').split(', ').filter(Boolean).map(k => Number(k.split(' ')[0])).sort()
  for (const [signal, code, inner] of [['SIGINT', 130], ['SIGTERM', 143, true]]) {
    const said = `${signal}${inner ? ' to the driver alone' : ''}`
    const end = await stopped(signal, { inner, held: true })
    assert.equal(end.code, code, `${said}: ${JSON.stringify(end)}`)
    // the sleep each build left, killed
    assert.equal(killedOf(end).length, 2, `${said}: ${end.out}`)
    assert.ok(killedOf(end).every(pid => end.pids.includes(pid)), `${said}: ${end.out}`)
    // the driver still waited after the KILL, and ended only once the parents had let what it killed go
    assert.ok(end.released, `${said}: ${JSON.stringify(end)}`)
    assert.ok(end.ms < 10_000, `${said}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], said)
    assert.deepEqual(end.tmpLeft, [], said)
  }
  // planted: no wait after the KILL, and the driver ends while what it killed is still there
  const driver = read('scripts/ci-builds.sh')
  const after = '  if [ -n "$killed" ]; then gone_within "$LEFT_WAIT" still_in_group "$killed" > /dev/null; fi\n'
  assert.equal(driver.split(after).length, 2)
  const planted = await stopped('SIGTERM', { inner: true, held: true, driver: driver.replace(after, '') })
  assert.equal(planted.code, 143, JSON.stringify(planted))
  assert.equal(planted.released, false, JSON.stringify(planted))
  assert.equal(killedOf(planted).length, 2, planted.out)
  assert.deepEqual([...planted.alive].sort(), killedOf(planted), JSON.stringify(planted))
})

test('a kill -9 of the driver\'s process group ends every build, as the runs are in that group', LONG, async () => {
  const end = await stopped('SIGKILL')
  assert.equal(end.sig, 'SIGKILL')
  assert.deepEqual(end.alive, [])
  // planted: each run a process group of its own, which the kill never reaches
  const driver = read('scripts/ci-builds.sh')
  const start = '  start_ci "$W/$v" "$W/run-$v.log" "$i"'
  assert.equal(driver.split(start).length, 2)
  const planted = await stopped('SIGKILL', { driver: driver.replace(start, `  set -m\n${start}`) })
  assert.notDeepEqual(planted.alive, [])
})

test('a stop while the repo takes the types leaves neither folder of the swap, which sit in .ci, ignored by git', LONG, async t => {
  const swapLeft = x => x.ciLeft.filter(f => f.startsWith('.types-'))
  // in the copy: the new folder made, the stop as cp ends; the old types stay
  const copying = await stopped('SIGINT', { slow: 'cp' })
  assert.equal(copying.code, 130, JSON.stringify(copying))
  assert.deepEqual([copying.pluginLeft, swapLeft(copying), copying.types], [['types'], [], 'old'])
  // in the swap: the old types moved aside, the new still to be renamed in; the old go back
  const swapping = await stopped('SIGTERM', { slow: 'mv' })
  assert.equal(swapping.code, 143, JSON.stringify(swapping))
  assert.deepEqual([swapping.pluginLeft, swapLeft(swapping), swapping.types], [['types'], [], 'old'])
  // planted: no tidy at the stop, and both folders stay, the types gone
  const driver = read('scripts/ci-builds.sh')
  assert.equal(driver.split('  types_tidy\n').length, 2)
  const planted = await stopped('SIGTERM', { slow: 'mv', driver: driver.replace('  types_tidy\n', '').replace("trap 'types_tidy; ", "trap '") })
  assert.deepEqual(planted.pluginLeft, [], JSON.stringify(planted))
  assert.match(swapLeft(planted).join(' '), /^\.types-new\.\d+ \.types-old\.\d+$/)
  // git ignores the folders where they sit, so they never show as work, nor go into a build's copy
  const git = spawnSync('git', ['--version'])
  if (git.error || git.status !== 0) return t.skip('no git here')
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-ignore-'))
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0)
    writeFileSync(join(dir, '.gitignore'), read('.gitignore'))
    const names = ['.ci/.types-new.123/version', '.ci/.types-old.123/version', '.claude-plugin/plugin.json']
    const ignored = spawnSync('git', ['check-ignore', '--no-index', '--', ...names], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(ignored.stdout, `${names[0]}\n${names[1]}\n`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the stamp: printed as the run starts, written last with the records, which hold this run\'s builds alone', LONG, () => {
  // a commit part that ended before it removed the .ci it found: the stamp says its .ci is not this run's
  const early = driverRun(['builds/2.1.318'], { extra: { STUB_EARLY: 'commit' } })
  assert.equal(early.code, 1, early.out)
  assert.equal(early.record('builds/stamp'), `${early.stamp}\n`)
  // and the summary it found is not read as its own
  assert.match(early.out, /---- the commit part: \.ci\/summary\.txt ----\nno summary of this run: see \.ci\/builds\/commit\.log\n/)
  assert.equal(early.said[1], '  FAILED  the commit part: its ci.sh exited 2: see .ci/builds/commit.log')
  assert.deepEqual(Object.keys(early.ciTexts).filter(f => f.startsWith('.before-commit.')), [])
  // planted: no mark, so an earlier run's .ci reads as this run's
  const driver = read('scripts/ci-builds.sh')
  const mark = 'mkdir -p .ci && : > "$MARK"'
  assert.ok(driver.includes(mark))
  const planted = driverRun(['builds/2.1.318'], { driver: driver.replace(mark, 'true'), extra: { STUB_EARLY: 'commit' } })
  assert.equal(planted.record('builds/stamp'), `${planted.stamp}\ncommit .ci\n`)
  // an earlier run's build records go: the stub commit part that keeps the .ci it found leaves them there
  const stale = driverRun(['builds/2.1.318'], { extra: { STUB_EARLY: 'commit' }, stale: true })
  assert.deepEqual(stale.records, ['2.1.318', 'commit.log', 'stamp'])
  assert.equal(stale.said[1], '  FAILED  the commit part: its ci.sh exited 2: see .ci/builds/commit.log')
  assert.doesNotMatch(stale.out, /an earlier run/)
  // planted: the commit part's summary read whoever wrote it
  const ours = 'sum="${OURS:+$rec/summary.txt}"'
  assert.ok(driver.includes(ours))
  const theirs = driverRun(['builds/2.1.318'], { driver: driver.replace(ours, 'sum="$rec/summary.txt"'), extra: { STUB_EARLY: 'commit' }, stale: true })
  assert.match(theirs.out, /RESULT: PASS for what ran, an earlier run/)
  const kept = driverRun(['builds/2.1.318'], { driver: driver.replace('rm -rf .ci/builds\n', ''), extra: { STUB_EARLY: 'commit' }, stale: true })
  assert.deepEqual(kept.records, ['2.1.300', '2.1.318', 'commit.log', 'stamp'])
})

// --- the hosted run: .github/workflows/ci.yml, read as the driver's runs ---

// A reader of the YAML this workflow is written in: block maps and lists, plain and quoted scalars, a
// flow list of scalars, literal blocks (|) and comments. It throws on a line it cannot place.
function yamlOf(text) {
  const lines = text.split('\n').map(raw => ({ indent: raw.search(/\S|$/), body: raw.trim(), raw }))
  let i = 0
  const skip = () => { while (i < lines.length && (lines[i].body === '' || lines[i].body.startsWith('#'))) i++ }
  const scalar = s => {
    if (/^'/.test(s)) return s.slice(1, s.indexOf("'", 1)).replaceAll("''", "'")
    if (/^"/.test(s)) return s.slice(1, s.indexOf('"', 1))
    s = s.replace(/\s+#.*$/, '')
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(',').map(x => scalar(x.trim())).filter(x => x !== '')
    return s
  }
  const block = n => {
    const out = []
    while (i < lines.length && (lines[i].body === '' || lines[i].indent > n)) out.push(lines[i++].raw)
    while (out.length && out.at(-1).trim() === '') out.pop()
    const cut = Math.min(...out.filter(l => l.trim()).map(l => l.search(/\S/)))
    return out.map(l => l.slice(cut)).join('\n')
  }
  const node = n => {
    skip()
    if (i >= lines.length || lines[i].indent < n) return null
    return lines[i].body.startsWith('-') ? list(lines[i].indent) : map(lines[i].indent)
  }
  function map(n) {
    const out = {}
    for (skip(); i < lines.length && lines[i].indent >= n; skip()) {
      const { indent, body } = lines[i]
      const m = /^([^\s:'"][^:]*?):(?:\s+(.*))?$/.exec(body)
      if (indent !== n || !m) throw new Error(`line ${i + 1} is no key of the map at ${n}: ${body}`)
      i++
      if (m[2] === undefined || m[2] === '') out[m[1]] = node(n + 1)
      else if (m[2] === '|') out[m[1]] = block(n)
      else out[m[1]] = scalar(m[2])
    }
    return out
  }
  function list(n) {
    const out = []
    for (skip(); i < lines.length && lines[i].indent >= n; skip()) {
      const { indent, body } = lines[i]
      if (indent !== n || !body.startsWith('-')) throw new Error(`line ${i + 1} is no item of the list at ${n}: ${body}`)
      const rest = body.slice(1).trimStart()
      if (rest === '') { i++; out.push(node(n + 1)); continue }
      if (/^[^\s:'"[][^:]*:(\s|$)/.test(rest)) {
        lines[i] = { ...lines[i], indent: n + body.length - rest.length, body: rest }
        out.push(map(lines[i].indent))
      } else {
        i++
        out.push(scalar(rest))
      }
    }
    return out
  }
  const doc = node(0)
  skip()
  if (i < lines.length) throw new Error(`line ${i + 1} is outside the document: ${lines[i].body}`)
  return doc
}

// The settings the driver hands a run that name places shared by builds on one machine: its lock, its
// offsets and every build's offsets. A runner holds one build, at the defaults, so a job sets none of them.
const PLACES = ['SKYGGN_CI_LOCK', 'SKYGGN_CI_GRAFANA_OFFSET', 'SKYGGN_CI_ALLOY_OFFSET', 'SKYGGN_CI_HELD_OFFSETS']
// The settings a job sets for its runner, beyond what the driver hands a run: the runner has few processors
// and a spec mostly waits, so the commit job runs four spec files side by side.
const RUNNER = { commit: { SKYGGN_CI_SPEC_FILES: '4' }, build: {} }
// The actions a job may use, each pinned by a commit, with the tag that names it in a comment beside it: a
// tag can move, a commit cannot. And the inputs each may be given: any other, such as checkout's ref,
// repository or path, could change what a run runs.
const ACTIONS = {
  'actions/checkout': ['fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09', 'v5.1.0'],
  'actions/setup-node': ['a0853c24544627f65ddf259abe73b1d18a591444', 'v5.0.0'],
  'actions/setup-go': ['924ae3a1cded613372ab5595356fb5720e22ba16', 'v6.5.0'],
  'actions/upload-artifact': ['b7c566a772e6b6bfb58ed0dc250532a479d7789f', 'v6.0.0'],
}
// An action's line as the workflow writes it: by its commit, its tag in a comment.
const pinned = name => `${name}@${ACTIONS[name][0]} # ${ACTIONS[name][1]}`
const INPUTS = {
  'actions/checkout': ['persist-credentials'],
  'actions/setup-node': ['node-version', 'cache'],
  'actions/setup-go': ['go-version', 'cache-dependency-path'],
  'actions/upload-artifact': ['name', 'path', 'include-hidden-files', 'retention-days'],
}
// One run at a time for each workflow, kind of start and branch or tag: a new push stops the run of the
// commit it replaces, and a run started by hand and a push's run never stop each other.
const CONCURRENCY = { group: '${{ github.workflow }} ${{ github.event_name }} ${{ github.ref }}', 'cancel-in-progress': 'true' }
// The commit job's Go step, whole: the one fetch, then the lines that fail the step where the go stage would
// be skipped, the last with the go stage's own settings (GO_ENV).
const GO_STEP = ['go mod download', 'git diff --exit-code -- go.mod go.sum', 'go version', `${Object.entries(GO_ENV).map(([k, v]) => `${k}=${v}`).join(' ')} go mod download`]
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Every command a job's run may hold: installing what a run needs, reporting what failed, and scripts/ci.sh.
const COMMANDS = [
  /^npm ci$/,
  /^sudo apt-get update -q$/,
  /^sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core$/,
  /^if apt-cache show fonts-dejavu-mono > \/dev\/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi$/,
  /^ls -l(?: \/usr\/share\/fonts\/truetype\/dejavu\/DejaVuSans(?:Mono)?(?:-Bold)?\.ttf)+$/,
  ...GO_STEP.map(line => new RegExp(`^${escape(line)}$`)),
  /^npm install -g "@anthropic-ai\/claude-code@\$\{\{ matrix\.claude \}\}"$/,
  /^test "\$\(claude --version \| awk '\{print \$1\}'\)" = '\$\{\{ matrix\.claude \}\}'$/,
  /^grep -n -A25 '\^not ok' \.ci\/specs\.log \| head -400 \|\| true$/,
  /^tail -40 \.ci\/go\.log \|\| true$/,
  /^scripts\/ci\.sh$/,
]
// The keys the workflow, a job and a step may hold. Any other, such as defaults, container, shell,
// working-directory or continue-on-error, could change what a run runs or hide how it ended.
const KEYS = {
  workflow: ['name', 'on', 'permissions', 'concurrency', 'env', 'jobs'],
  job: ['name', 'if', 'runs-on', 'timeout-minutes', 'strategy', 'env', 'steps'],
  step: ['name', 'uses', 'with', 'run', 'env', 'if'],
}
const others = (obj, keys) => Object.keys(obj ?? {}).filter(k => !keys.includes(k))

// What in the workflow's text differs from the driver's runs (`builds` its build runs, `commit` its commit
// run, as the stub ci.sh noted them) and from the rules above; empty when nothing does. The scripts/ci.sh
// step's settings are the workflow's, the job's and the step's env together, and each SKYGGN_ setting is
// compared both ways with the driver's run, all but the places.
function workflowWrong(text, { builds: driverBuilds, commit: driverCommit }, { tested = TESTED, goLine = goLineOf(read('go.mod')) } = {}) {
  const out = []
  if (text.includes('\r')) out.push('a CR in the file: it is LF')
  const wf = yamlOf(text)
  for (const k of others(wf, KEYS.workflow)) out.push(`the workflow holds ${k}, which no rule here allows`)
  if (JSON.stringify(wf.permissions) !== JSON.stringify({ contents: 'read' })) out.push(`permissions are ${JSON.stringify(wf.permissions)}, not contents: read`)
  if (JSON.stringify(wf.on) !== JSON.stringify({ push: null, workflow_dispatch: null })) out.push(`it runs on ${JSON.stringify(wf.on)}, not every push and workflow_dispatch`)
  if (JSON.stringify(wf.concurrency) !== JSON.stringify(CONCURRENCY)) out.push(`its concurrency is ${JSON.stringify(wf.concurrency)}, not ${JSON.stringify(CONCURRENCY)}: a new push would not stop the run it replaces`)
  // each action's line: the commit, then its tag in a comment, which the reader drops
  for (const line of text.split('\n').filter(l => /^\s*-?\s*uses:/.test(l))) {
    const [, name, at, rest] = /uses:\s*([^@\s]+)@(\S*)(.*)$/.exec(line) ?? [, line.trim(), '', '']
    const [commit, tag] = ACTIONS[name] ?? []
    if (!commit) out.push(`${name} is no action of the list`)
    else if (at !== commit) out.push(`${name}@${at} is not pinned by the commit of ${tag}`)
    else if (rest !== ` # ${tag}`) out.push(`${name}@${at} does not name its tag, ${tag}, beside it`)
  }
  if (JSON.stringify(Object.keys(wf.jobs ?? {})) !== JSON.stringify(['commit', 'build'])) out.push(`its jobs are ${Object.keys(wf.jobs ?? {})}, not commit and build`)
  const want = { commit: driverCommit, build: driverBuilds[0] }
  const handed = run => Object.fromEntries(Object.entries(run).filter(([k]) => k.startsWith('SKYGGN_') && !PLACES.includes(k)).map(([k, v]) => [k, k === 'SKYGGN_CLAUDE' ? 'set' : v]))
  if (driverBuilds.some(b => JSON.stringify(handed(b)) !== JSON.stringify(handed(driverBuilds[0])))) out.push('the driver hands its builds different settings')
  for (const [name, job] of Object.entries(wf.jobs ?? {})) {
    for (const k of others(job, KEYS.job)) out.push(`${name}: the job holds ${k}, which no rule here allows`)
    if (job['runs-on'] !== 'ubuntu-latest') out.push(`${name}: runs on ${job['runs-on']}, not ubuntu-latest`)
    const steps = job.steps ?? []
    const at = steps.findIndex(s => /scripts\/ci\.sh/.test(s.run ?? ''))
    steps.forEach((s, i) => {
      const what = s.name ?? s.uses ?? s.run
      for (const k of others(s, KEYS.step)) out.push(`${name}: the step "${what}" holds ${k}, which no rule here allows`)
      if (s.if !== undefined && !(i > at && at >= 0 && ['failure()', 'always()'].includes(s.if))) out.push(`${name}: the step "${what}" runs if ${s.if}: only a report after scripts/ci.sh runs on failure() or always()`)
      if (s.env !== undefined && i !== at) out.push(`${name}: the step "${what}" has an env of its own, and only the scripts/ci.sh step takes settings`)
    })
    for (const s of steps.filter(s => s.uses)) {
      for (const k of others(s.with, INPUTS[s.uses.split('@')[0]] ?? [])) out.push(`${name}: ${s.uses} is given ${k}, which no rule here allows`)
      if (s.uses.startsWith('actions/setup-go@') && s.with?.['cache-dependency-path'] !== 'go.sum') out.push(`${name}: setup-go caches by ${s.with?.['cache-dependency-path']}, not go.sum`)
      if (s.uses.startsWith('actions/upload-artifact@')) {
        const named = name === 'build' ? 'ci-${{ matrix.claude }}' : `ci-${name}`
        if (s.with?.name !== named || s.with?.path !== '.ci' || s.with?.['include-hidden-files'] !== 'true') out.push(`${name}: the upload is ${JSON.stringify(s.with)}, not .ci whole as ${named}`)
        const kept = s.with?.['retention-days']
        if (kept !== '14') out.push(`${name}: the upload is kept ${kept ? `${kept} days` : 'for the repo\'s default time'}, not 14 days`)
      }
      if (s.uses.startsWith('actions/checkout@') && s.with?.['persist-credentials'] !== 'false') out.push(`${name}: checkout keeps its credentials`)
      if (s.uses.startsWith('actions/setup-node@') && s.with?.['node-version'] !== '22') out.push(`${name}: Node ${s.with?.['node-version']}, not 22`)
      // npm's packages cached by the commit job alone: the build job's install of Claude Code would be saved
      // under the same key
      if (s.uses.startsWith('actions/setup-node@') && name !== 'build' && s.with?.cache !== 'npm') out.push(`${name}: setup-node caches ${s.with?.cache ?? 'nothing'}, not npm's packages`)
      if (s.uses.startsWith('actions/setup-node@') && name === 'build' && s.with?.cache !== undefined) out.push(`build: setup-node caches ${s.with.cache}, and the build it installs would be saved with the commit job's packages`)
      if (s.uses.startsWith('actions/setup-go@') && s.with?.['go-version'] !== `${goLine.split('.').slice(0, 2).join('.')}.x`) out.push(`${name}: Go ${s.with?.['go-version']}, not go.mod's ${goLine}`)
    }
    const lines = steps.filter(s => s.run).map(s => s.run.split('\n').map(l => l.trim()).filter(Boolean))
    for (const line of lines.flat()) {
      if (!COMMANDS.some(c => c.test(line))) out.push(`${name}: runs ${line}, which installs nothing and is not scripts/ci.sh`)
    }
    if (!lines.flat().includes('sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core')) out.push(`${name}: installs no tmux, so the tests that need it skip`)
    if (at < 0 || steps.filter(s => /scripts\/ci\.sh/.test(s.run ?? '')).length !== 1) { out.push(`${name}: ${steps.filter(s => /scripts\/ci\.sh/.test(s.run ?? '')).length} steps run scripts/ci.sh, not one`); continue }
    if (name === 'commit') {
      const go = steps.findIndex(s => (s.run ?? '').includes('go mod download'))
      if (go < 0 || go > at || JSON.stringify(lines[steps.slice(0, go).filter(s => s.run).length]) !== JSON.stringify(GO_STEP)) out.push(`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`)
    }
    if (!want[name]) { out.push(`${name}: the driver hands no ${name} run`); continue }
    const ci = steps[at]
    if (ci.run !== want[name].entry) out.push(`${name}: runs ${ci.run}, the driver ${want[name].entry}`)
    const env = { ...wf.env, ...job.env, ...ci.env }
    // the build the step before installed and checked, by its name on the PATH
    if (name === 'build' && env.SKYGGN_CLAUDE !== 'claude') out.push(`build: SKYGGN_CLAUDE is ${env.SKYGGN_CLAUDE ?? 'unset'}, not claude, the build installed and checked`)
    for (const k of Object.keys(env).filter(k => !k.startsWith('SKYGGN_'))) out.push(`${name}: sets ${k}, which the driver does not hand a run`)
    for (const k of Object.keys(env).filter(k => PLACES.includes(k))) out.push(`${name}: sets ${k}, a place the driver names for runs that share a machine`)
    const own = RUNNER[name] ?? {}
    for (const [k, v] of Object.entries(own)) if (env[k] !== v) out.push(`${name}: ${k} is ${env[k] ?? 'unset'}, not ${v}, for the runner`)
    const theirs = handed(Object.fromEntries(Object.entries(env).filter(([k]) => !PLACES.includes(k) && !(k in own))))
    const ours = handed(Object.fromEntries(Object.entries(want[name]).filter(([k]) => !(k in own))))
    for (const k of [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].sort()) {
      if (theirs[k] !== ours[k]) out.push(`${name}: ${k} is ${theirs[k] ?? 'unset'}, the driver's ${ours[k] ?? 'unset'}`)
    }
  }
  const strategy = wf.jobs?.build?.strategy ?? {}
  for (const k of others(strategy, ['fail-fast', 'matrix'])) out.push(`build: the strategy holds ${k}, which no rule here allows`)
  if (strategy['fail-fast'] !== 'false') out.push('build: one build that fails stops the others: fail-fast is not false')
  for (const k of others(strategy.matrix, ['claude'])) out.push(`build: the matrix holds ${k}, beside the builds`)
  if (JSON.stringify(strategy.matrix?.claude) !== JSON.stringify(tested)) out.push(`the build job's builds are ${JSON.stringify(strategy.matrix?.claude)}, not TESTED's ${JSON.stringify(tested)}`)
  if (wf.jobs?.build?.if !== "github.event_name == 'workflow_dispatch'") out.push('the build job runs on its own, not by hand alone')
  if (wf.jobs?.commit?.if !== undefined) out.push('the commit job does not run on every push')
  return out
}

// The driver's runs, two builds with neither the entry proof nor the caller's settings, as the stub noted them.
// The spec's own settings file is left out, so every SKYGGN_ setting a run holds is one the driver handed it.
function driverRuns(driver) {
  const r = driverRun(['builds/2.1.318', 'builds/2.1.337'], { driver, extra: { SKYGGN_GRAFANA_SETTINGS: undefined } })
  assert.equal(r.code, 0, r.out)
  return { builds: builds(r), commit: commits(r)[0] }
}

test('the hosted workflow runs scripts/ci.sh with the parts and settings the driver hands it, on the builds TESTED lists, and runs no test of its own', LONG, () => {
  const text = read('.github/workflows/ci.yml')
  const runs = driverRuns()
  assert.deepEqual(workflowWrong(text, runs), [])
  const wf = yamlOf(text)
  assert.deepEqual(wf.jobs.commit.steps.find(s => s.run === 'scripts/ci.sh').env, { SKYGGN_CI_PART: 'commit', SKYGGN_CI_SPEC_FILES: '4' })
  assert.equal(wf.jobs.build.steps.find(s => s.run === 'scripts/ci.sh').env.SKYGGN_CI_PART, 'build')
  // the driver's commit run holds no setting but its part and its places
  assert.deepEqual(Object.keys(runs.commit).filter(k => k.startsWith('SKYGGN_') && !PLACES.includes(k)), ['SKYGGN_CI_PART'])
  const plant = (from, to) => {
    assert.ok(text.includes(from), from)
    return workflowWrong(text.replace(from, to), runs)
  }
  const ciStep = '      - name: scripts/ci.sh, the commit part\n'
  const buildEnv = '          SKYGGN_CI_LANES: \'1\'\n'
  // planted: a test step of its own, in either job: node --test, claude plugin test, a check under scripts/
  assert.deepEqual(plant('        run: npm ci\n', '        run: npm ci\n      - run: node --test scripts/specs/docs.spec.mjs\n'), ['commit: runs node --test scripts/specs/docs.spec.mjs, which installs nothing and is not scripts/ci.sh'])
  assert.deepEqual(plant('          go mod download\n', '          go mod download\n          go test ./...\n'), ['commit: runs go test ./..., which installs nothing and is not scripts/ci.sh', `commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  assert.deepEqual(plant('          npm install -g', '          claude plugin test .\n          npm install -g'), ['build: runs claude plugin test ., which installs nothing and is not scripts/ci.sh'])
  assert.deepEqual(plant(ciStep, `      - run: node scripts/terminal-check.mjs\n${ciStep}`), ['commit: runs node scripts/terminal-check.mjs, which installs nothing and is not scripts/ci.sh'])
  // planted: another part, a setting left out or added, at the step, the job or the workflow, a place
  assert.deepEqual(plant('SKYGGN_CI_PART: commit', 'SKYGGN_CI_PART: all'), ["commit: SKYGGN_CI_PART is all, the driver's commit"])
  assert.deepEqual(plant(buildEnv, ''), ["build: SKYGGN_CI_LANES is unset, the driver's 1"])
  assert.deepEqual(plant('          SKYGGN_ALT_CLAUDE: none\n', "          SKYGGN_ALT_CLAUDE: none\n          SKYGGN_SKIP_TERMINAL: '1'\n"), ["build: SKYGGN_SKIP_TERMINAL is 1, the driver's unset"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', "          SKYGGN_CI_PART: commit\n          SKYGGN_WANT_GO: '1'\n"), ["commit: SKYGGN_WANT_GO is 1, the driver's unset"])
  // planted: the commit job's spec files left out or changed, and set in the build job, where no spec runs
  assert.deepEqual(plant("          SKYGGN_CI_SPEC_FILES: '4'\n", ''), ['commit: SKYGGN_CI_SPEC_FILES is unset, not 4, for the runner'])
  assert.deepEqual(plant("          SKYGGN_CI_SPEC_FILES: '4'\n", "          SKYGGN_CI_SPEC_FILES: '2'\n"), ['commit: SKYGGN_CI_SPEC_FILES is 2, not 4, for the runner'])
  assert.deepEqual(plant(buildEnv, `${buildEnv}          SKYGGN_CI_SPEC_FILES: '4'\n`), ["build: SKYGGN_CI_SPEC_FILES is 4, the driver's unset"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', '          SKYGGN_CI_PART: commit\n          SKYGGN_CI_LOCK: /tmp/lock\n'), ['commit: sets SKYGGN_CI_LOCK, a place the driver names for runs that share a machine'])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', '          SKYGGN_CI_PART: commit\n          NODE_OPTIONS: --max-old-space-size=64\n'), ['commit: sets NODE_OPTIONS, which the driver does not hand a run'])
  assert.deepEqual(plant('jobs:\n', "env:\n  SKYGGN_SKIP_TERMINAL: '1'\njobs:\n"), ["commit: SKYGGN_SKIP_TERMINAL is 1, the driver's unset", "build: SKYGGN_SKIP_TERMINAL is 1, the driver's unset"])
  assert.deepEqual(plant('    timeout-minutes: 60\n', "    timeout-minutes: 60\n    env:\n      SKYGGN_GRAFANA_CACHE: /tmp/cache\n"), ["build: SKYGGN_GRAFANA_CACHE is /tmp/cache, the driver's unset"])
  assert.deepEqual(plant(`        run: scripts/ci.sh\n      - uses: ${pinned('actions/upload-artifact')}\n        if: always()\n        with:\n          name: ci-$`, `        run: bash scripts/ci.sh\n      - uses: ${pinned('actions/upload-artifact')}\n        if: always()\n        with:\n          name: ci-$`), ['build: runs bash scripts/ci.sh, which installs nothing and is not scripts/ci.sh', 'build: runs bash scripts/ci.sh, the driver scripts/ci.sh'])
  // planted: what could hide the scripts/ci.sh step's exit, or skip it
  assert.deepEqual(plant('        run: scripts/ci.sh\n      - name: what failed', '        run: scripts/ci.sh || true\n      - name: what failed'), ['commit: runs scripts/ci.sh || true, which installs nothing and is not scripts/ci.sh', 'commit: runs scripts/ci.sh || true, the driver scripts/ci.sh'])
  assert.deepEqual(plant(ciStep, `${ciStep}        continue-on-error: true\n`), ['commit: the step "scripts/ci.sh, the commit part" holds continue-on-error, which no rule here allows'])
  assert.deepEqual(plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    continue-on-error: true\n'), ['commit: the job holds continue-on-error, which no rule here allows'])
  assert.deepEqual(plant(ciStep, `${ciStep}        if: false\n`), ['commit: the step "scripts/ci.sh, the commit part" runs if false: only a report after scripts/ci.sh runs on failure() or always()'])
  assert.deepEqual(plant(ciStep, `${ciStep}        shell: bash -c 'exit 0' {0}\n`), ['commit: the step "scripts/ci.sh, the commit part" holds shell, which no rule here allows'])
  assert.deepEqual(plant(ciStep, `${ciStep}        working-directory: docs\n`), ['commit: the step "scripts/ci.sh, the commit part" holds working-directory, which no rule here allows'])
  assert.deepEqual(plant('permissions:\n', 'defaults:\n  run:\n    shell: sh\npermissions:\n'), ['the workflow holds defaults, which no rule here allows'])
  assert.deepEqual(plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    container: node:18\n'), ['commit: the job holds container, which no rule here allows'])
  // planted: an install left out or skipped, another Node or Go, the Go step short of the lines that fail a skip
  assert.deepEqual(plant('install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go', 'install -y -q --no-install-recommends fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go'), ['commit: runs sudo apt-get install -y -q --no-install-recommends fonts-dejavu-core, which installs nothing and is not scripts/ci.sh', 'commit: installs no tmux, so the tests that need it skip'])
  assert.deepEqual(plant('      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go', '      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        if: false\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go'), ['commit: the step "tmux and the DejaVu fonts" runs if false: only a report after scripts/ci.sh runs on failure() or always()'])
  assert.deepEqual(plant("          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go", "          node-version: '18'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go"), ['commit: Node 18, not 22'])
  assert.deepEqual(plant("go-version: '1.26.x'", "go-version: '1.25.x'"), ["commit: Go 1.25.x, not go.mod's 1.26.0"])
  assert.deepEqual(plant(`          ${GO_STEP[3]}\n`, ''), [`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  assert.deepEqual(plant('          go version\n', ''), [`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  // planted: a tested build left out of the matrix, or by an exclude, the builds stopped by one that fails,
  // the build job on every push, a push held to some branches or paths
  assert.deepEqual(plant("['2.1.318', '2.1.335', '2.1.337', '2.1.341']", "['2.1.318', '2.1.335', '2.1.337']"), [`the build job's builds are ["2.1.318","2.1.335","2.1.337"], not TESTED's ${JSON.stringify(TESTED)}`])
  assert.deepEqual(plant("        claude: ['2.1.318', '2.1.335', '2.1.337', '2.1.341']\n", "        claude: ['2.1.318', '2.1.335', '2.1.337', '2.1.341']\n        exclude:\n          - claude: '2.1.335'\n"), ['build: the matrix holds exclude, beside the builds'])
  assert.deepEqual(plant('      fail-fast: false\n', ''), ['build: one build that fails stops the others: fail-fast is not false'])
  assert.deepEqual(plant("    if: github.event_name == 'workflow_dispatch'\n", ''), ['the build job runs on its own, not by hand alone'])
  assert.deepEqual(plant('  push:\n', "  push:\n    branches-ignore: ['**']\n"), ['it runs on {"push":{"branches-ignore":["**"]},"workflow_dispatch":null}, not every push and workflow_dispatch'])
  assert.deepEqual(plant('  push:\n', "  push:\n    paths: ['hooks/**']\n"), ['it runs on {"push":{"paths":["hooks/**"]},"workflow_dispatch":null}, not every push and workflow_dispatch'])
  // planted: checkout's credentials kept, an unpinned action, another runner, a CR
  assert.deepEqual(plant(`          persist-credentials: false\n      - uses: ${pinned('actions/setup-node')}\n        with:\n          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go`, `          persist-credentials: true\n      - uses: ${pinned('actions/setup-node')}\n        with:\n          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go`), ['commit: checkout keeps its credentials'])
  assert.deepEqual(plant(pinned('actions/setup-go'), 'actions/setup-go@main'), ['actions/setup-go@main is not pinned by the commit of v6.5.0'])
  // planted: checkout of another commit, or into another folder; Go's own file read in place of its version;
  // another cache key; the upload short of .ci's hidden files; the build run on another binary than the one
  // installed and checked
  assert.deepEqual(plant('        with:\n          persist-credentials: false\n', '        with:\n          persist-credentials: false\n          ref: main\n'), [`commit: actions/checkout@${ACTIONS['actions/checkout'][0]} is given ref, which no rule here allows`])
  assert.deepEqual(plant('        with:\n          persist-credentials: false\n', '        with:\n          persist-credentials: false\n          path: elsewhere\n'), [`commit: actions/checkout@${ACTIONS['actions/checkout'][0]} is given path, which no rule here allows`])
  assert.deepEqual(plant("          go-version: '1.26.x'\n", "          go-version: '1.26.x'\n          go-version-file: go.mod\n"), [`commit: actions/setup-go@${ACTIONS['actions/setup-go'][0]} is given go-version-file, which no rule here allows`])
  assert.deepEqual(plant('          cache-dependency-path: go.sum\n', '          cache-dependency-path: package-lock.json\n'), ['commit: setup-go caches by package-lock.json, not go.sum'])
  assert.deepEqual(plant('          name: ci-commit\n          path: .ci\n          include-hidden-files: true\n', '          name: ci-commit\n          path: .ci\n'), ['commit: the upload is {"name":"ci-commit","path":".ci","retention-days":"14"}, not .ci whole as ci-commit'])
  assert.deepEqual(plant('          SKYGGN_CLAUDE: claude\n', '          SKYGGN_CLAUDE: /usr/bin/true\n'), ['build: SKYGGN_CLAUDE is /usr/bin/true, not claude, the build installed and checked'])
  assert.deepEqual(plant('          SKYGGN_CLAUDE: claude\n', ''), ['build: SKYGGN_CLAUDE is unset, not claude, the build installed and checked', "build: SKYGGN_CLAUDE is unset, the driver's set"])
  assert.deepEqual(plant('    timeout-minutes: 60\n', '    timeout-minutes: 60\n    runs-on: macos-latest\n'), ['build: runs on macos-latest, not ubuntu-latest'])
  assert.deepEqual(plant('name: ci\n', 'name: ci\r\n'), ['a CR in the file: it is LF'])
  // planted: no concurrency, so a replaced push's run goes on; a new run that waits instead of stopping the
  // one before; one group for every ref; a push and a run started by hand stopping each other
  const concurrency = c => [`its concurrency is ${JSON.stringify(c)}, not ${JSON.stringify(CONCURRENCY)}: a new push would not stop the run it replaces`]
  assert.deepEqual(plant(`concurrency:\n  group: ${CONCURRENCY.group}\n  cancel-in-progress: true\n`, ''), concurrency(undefined))
  assert.deepEqual(plant('  cancel-in-progress: true\n', '  cancel-in-progress: false\n'), concurrency({ ...CONCURRENCY, 'cancel-in-progress': 'false' }))
  assert.deepEqual(plant('  cancel-in-progress: true\n', ''), concurrency({ group: CONCURRENCY.group }))
  assert.deepEqual(plant(' ${{ github.event_name }} ${{ github.ref }}\n', ' ${{ github.event_name }}\n'), concurrency({ ...CONCURRENCY, group: '${{ github.workflow }} ${{ github.event_name }}' }))
  assert.deepEqual(plant(' ${{ github.event_name }} ${{ github.ref }}\n', ' ${{ github.ref }}\n'), concurrency({ ...CONCURRENCY, group: '${{ github.workflow }} ${{ github.ref }}' }))
  // planted: an action by its tag, which can move; by another commit than its tag's; with no tag beside it,
  // or another; an action of no list
  const [checkout, checkoutTag] = ACTIONS['actions/checkout']
  assert.deepEqual(plant(pinned('actions/checkout'), 'actions/checkout@v5'), ['actions/checkout@v5 is not pinned by the commit of v5.1.0'])
  assert.deepEqual(plant(pinned('actions/checkout'), `actions/checkout@${ACTIONS['actions/setup-node'][0]} # ${checkoutTag}`), [`actions/checkout@${ACTIONS['actions/setup-node'][0]} is not pinned by the commit of v5.1.0`])
  assert.deepEqual(plant(pinned('actions/upload-artifact'), `actions/upload-artifact@${ACTIONS['actions/upload-artifact'][0]}`), [`actions/upload-artifact@${ACTIONS['actions/upload-artifact'][0]} does not name its tag, v6.0.0, beside it`])
  assert.deepEqual(plant(pinned('actions/setup-go'), `actions/setup-go@${ACTIONS['actions/setup-go'][0]} # v6.4.0`), [`actions/setup-go@${ACTIONS['actions/setup-go'][0]} does not name its tag, v6.5.0, beside it`])
  assert.deepEqual(plant(`      - uses: ${pinned('actions/checkout')}\n`, `      - uses: someone/checkout@${checkout} # ${checkoutTag}\n`), ['someone/checkout is no action of the list', `commit: someone/checkout@${checkout} is given persist-credentials, which no rule here allows`])
  // planted: npm's packages not cached, or cached by the build job too; the upload kept for the repo's default time, or another
  assert.deepEqual(plant('          cache: npm\n', ''), ["commit: setup-node caches nothing, not npm's packages"])
  assert.deepEqual(plant('          cache: npm\n', '          cache: yarn\n'), ["commit: setup-node caches yarn, not npm's packages"])
  assert.deepEqual(plant("          node-version: '22'\n      - name:", "          node-version: '22'\n          cache: npm\n      - name:"), ["build: setup-node caches npm, and the build it installs would be saved with the commit job's packages"])
  assert.deepEqual(plant('          retention-days: 14\n', ''), ["commit: the upload is kept for the repo's default time, not 14 days"])
  assert.deepEqual(plant('          retention-days: 14\n', '          retention-days: 90\n'), ['commit: the upload is kept 90 days, not 14 days'])
  // planted: the driver hands its runs other settings, and the workflow then differs from it
  const driver = read('scripts/ci-builds.sh')
  const handed = 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=build SKYGGN_CI_LANES=1 SKYGGN_CI_LOCK'
  const commit = 'SKYGGN_CI_PART=commit SKYGGN_CI_LOCK'
  assert.ok(driver.includes(handed) && driver.includes(commit))
  const drift = (from, to) => workflowWrong(text, driverRuns(driver.replace(from, to)))
  assert.deepEqual(drift(handed, 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=build SKYGGN_CI_LOCK'), ["build: SKYGGN_CI_LANES is 1, the driver's unset"])
  assert.deepEqual(drift(handed, `SKYGGN_WANT_GO=1 ${handed}`), ["build: SKYGGN_WANT_GO is unset, the driver's 1"])
  assert.deepEqual(drift(handed, `SKYGGN_GRAFANA_CACHE=/tmp/cache ${handed}`), ["build: SKYGGN_GRAFANA_CACHE is unset, the driver's /tmp/cache"])
  assert.deepEqual(drift(commit, `SKYGGN_GRAFANA_OFFSET=4000 ${commit}`), ["commit: SKYGGN_GRAFANA_OFFSET is unset, the driver's 4000"])
  assert.deepEqual(drift(commit, `SKYGGN_WANT_GO=1 ${commit}`), ["commit: SKYGGN_WANT_GO is unset, the driver's 1"])
  // planted: the driver's builds run another part, so it hands no build run to compare the job with
  assert.deepEqual(drift(handed, 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=all SKYGGN_CI_LANES=1 SKYGGN_CI_LOCK'), ['build: the driver hands no build run'])
})

test('the workflow reader reads each form it meets, and throws on a line it cannot place', () => {
  assert.deepEqual(yamlOf("a:\n  b: 'x # y'\n  c: [1, '2']\n  d:\n    - e: f # note\n      g: |\n        one\n          two\n    - h\n# end\n"), { a: { b: 'x # y', c: ['1', '2'], d: [{ e: 'f', g: 'one\n  two' }, 'h'] } })
  assert.deepEqual(yamlOf('on:\n  push:\n  workflow_dispatch:\n'), { on: { push: null, workflow_dispatch: null } })
  assert.throws(() => yamlOf('a: 1\n   b: 2\n'), /line 2/)
})
