// The driver, scripts/ci-builds.sh, run in a made-up mod with a stub ci.sh, stub claudes and a stub
// systemd-run first on the PATH: a real claude, a real check and a real stack are never run. The slower
// specs of the driver (scripts/specs/slow/ci-builds.spec.mjs) and the hosted workflow's comparison with it
// (scripts/specs/ci-workflow.spec.mjs) share it.
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')
// node's test runner reads `timeout`: several times what the slowest test of the driver takes on a loaded machine
export const LONG = { timeout: 120_000 }

// The stub ci.sh notes each call in STUB_LOG: its entry point, its folder, the types it found there, a few
// files of its copy, and every SKYGGN_ variable it was handed. Then it does as its part does: the build
// part lays its build's types and writes the head's type-check line, the commit part its two stages, the
// slow part its one; each run that gets to its end notes `ended=<run>` there as it exits, a second
// later when STUB_LATE names it.
// A run (a version, commit or slow) named in STUB_EARLY ends with exit 2 before it removes the .ci it found,
// one in STUB_NOHEAD writes no type-check line, one in STUB_FAIL fails, and one in STUB_SKIP writes
// skipped stages in its summary. One in STUB_DEAF ignores INT, TERM and HUP, and so does what it starts;
// one in STUB_DEAF_LEAVE leaves behind a sleep that ignores them, and one in STUB_HELD leaves one too, whose
// parent moves to a session of its own and never reaps it: once killed, it stays there, dead, until that
// parent ends (the parent's pid goes in STUB_HOLDERS). One in STUB_HANG sleeps 30 s, one in
// STUB_LEAVE leaves a sleep behind (in its stub scope's cgroup.procs, with STUB_CG set);
// each such pid goes in STUB_PIDS.
const CI = `#!/bin/sh
v=commit
if [ "\${SKYGGN_CI_PART-}" = build ]; then v="$("$SKYGGN_CLAUDE" --version | cut -d' ' -f1)"; fi
if [ "\${SKYGGN_CI_PART-}" = slow ]; then v=slow; fi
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
elif [ "$v" = slow ]; then
  printf 'slow specs\\tpassed\\t\\n' > .ci/stages.tsv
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
case " \${STUB_DEAF_LEAVE-} " in *" $v "*) (trap '' INT TERM HUP; exec sleep 30) > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_PIDS" ;; esac
case " \${STUB_HELD-} " in *" $v "*) ( (trap '' INT TERM HUP; exec sleep 30) & echo "$!" >> "$STUB_PIDS"; exec setsid sleep 30 ) > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_HOLDERS" ;; esac
case " \${STUB_HANG-} " in *" $v "*) echo "$$" >> "$STUB_PIDS"; sleep 30 & echo "$!" >> "$STUB_PIDS"; wait ;; esac
case " \${STUB_LEAVE-} " in *" $v "*) sleep 30 & echo "$!" >> "$STUB_PIDS"
  if [ -n "\${STUB_CG-}" ]; then mkdir -p "$STUB_CG/skyggn-ci-$v"; echo "$!" >> "$STUB_CG/skyggn-ci-$v/cgroup.procs"; fi ;; esac
case " \${STUB_LATE-} " in *" $v "*) sleep 1 ;; esac
echo "ended=$v" >> "$STUB_LOG"
exit "$code"
`
export const claude = version => `#!/bin/sh\nif [ "$1" = --version ]; then ${version ? `echo '${version} (Claude Code)'` : 'true'}; fi\n`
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
// ps as the system has it, noting first, in STUB_LOOKS, the pid of the shell that starts it as the driver's look
// at a run with no scope does (memory_of): one line a look.
const PS = `#!/bin/sh
if [ "$*" = '-A -o pid= -o ppid=' ]; then echo "$PPID" >> "$STUB_LOOKS"; fi
PATH="\${PATH#*:}" exec ps "$@"
`
// The driver looks at its runs, and waits for what a run left to end, once a second, and at a stop waits 130 s
// for its runs before it sends KILL. Its copy here looks ten times a second and waits 2 s at a stop, so a run
// of stubs takes a fraction of a second and a stop a few: no test reads how often it looks or the 130 s, and
// every other line is the driver's own.
const quick = text => text.replaceAll('sleep 1\n', 'sleep 0.1\n').replaceAll('sleep 1; fi', 'sleep 0.1; fi').replace('\nSTOP_WAIT=130\n', '\nSTOP_WAIT=2\n')
assert.equal(read('scripts/ci-builds.sh').split(/\bsleep\b/).length, 6)
assert.equal(quick(read('scripts/ci-builds.sh')).split('sleep 0.1').length, 4)
assert.equal(quick(read('scripts/ci-builds.sh')).split('\nSTOP_WAIT=2\n').length, 2)

// A made-up mod holding ci-builds.sh as the repo has it, or as `driver` changes it, and the stubs beside it.
// With `swap`, the slow cp and mv are first on the PATH, and with `looks`, the ps that notes each look. With
// `quick` false, the driver looks once a second.
export function madeUp({ driver, git = false, systemd = 'stub', swap = false, looks = false, quick: fast = true } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'skyggn-ci-builds-')))
  const dir = join(top, 'mod')
  for (const d of ['scripts/lib', '.claude-plugin/types', '.ci', 'node_modules']) mkdirSync(join(dir, d), { recursive: true })
  for (const d of ['tmp', 'bin', 'builds', 'home']) mkdirSync(join(top, d))
  const text = driver ?? read('scripts/ci-builds.sh')
  writeFileSync(join(dir, 'scripts/ci-builds.sh'), fast ? quick(text) : text)
  writeFileSync(join(dir, 'scripts/lib/builds.sh'), read('scripts/lib/builds.sh'))
  writeFileSync(join(dir, 'scripts/ci.sh'), CI)
  chmodSync(join(dir, 'scripts/ci.sh'), 0o755)
  // the driver sources lib.sh for ci_under
  mkdirSync(join(dir, 'scripts/ci'))
  writeFileSync(join(dir, 'scripts/ci/lib.sh'), read('scripts/ci/lib.sh'))
  writeFileSync(join(dir, '.claude-plugin/types/version'), 'old\n')
  // what a session writes in mod/ when it loads mod/ alone, which no copy holds
  mkdirSync(join(dir, 'mod/.claude-plugin/types'), { recursive: true })
  for (const f of ['mod/.claude-plugin/types/version', 'mod/tsconfig.json']) writeFileSync(join(dir, f), '')
  for (const f of ['.ci/kept', 'node_modules/kept', 'kept.txt', 'untracked.txt', 'ignored.txt', 'deleted.txt']) writeFileSync(join(dir, f), '')
  const bins = {
    claude: claude('2.1.318'), free: FREE,
    ...(systemd === 'stub' ? { 'systemd-run': SYSTEMD_RUN, systemctl: SYSTEMCTL } : {}),
    ...(systemd === 'refused' ? { 'systemd-run': '#!/bin/sh\nexit 1\n', systemctl: SYSTEMCTL } : {}),
    ...(swap ? { cp: slow('cp', '.types-new.', true), mv: slow('mv', '.types-new.', false) } : {}),
    ...(looks ? { ps: PS } : {}),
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
  const files = { log: join(top, 'calls.log'), pids: join(top, 'pids.log'), holders: join(top, 'holders.log'), slowAt: join(top, 'slow-at'), looks: join(top, 'looks.log'), cg: join(top, 'cg') }
  const lines = f => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
  const env = extra => {
    const base = callerEnv({ PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), TMPDIR: join(top, 'tmp'), STUB_LOG: files.log, STUB_PIDS: files.pids, STUB_HOLDERS: files.holders, STUB_SLOW_AT: files.slowAt, STUB_LOOKS: files.looks })
    // the caller's own SKYGGN_ settings, a run's among them, are no part of these runs
    for (const k of Object.keys(base)) if (k.startsWith('SKYGGN_') && k !== 'SKYGGN_GRAFANA_SETTINGS') delete base[k]
    for (const [k, v] of Object.entries(extra)) if (v === undefined) delete base[k]; else base[k] = v
    return base
  }
  return {
    top, dir, env, files,
    // each ci.sh run noted: its own fields and its SKYGGN_ variables, one object a run
    runs: () => lines(files.log).filter(l => l.startsWith('entry=')).map(l => Object.fromEntries(l.split('\t').filter(Boolean).map(f => [f.slice(0, f.indexOf('=')), f.slice(f.indexOf('=') + 1)]))),
    calls: () => lines(files.log).filter(l => !l.startsWith('entry=') && !l.startsWith('ended=')),
    // every line of the stubs' log, in the order written
    log: () => lines(files.log),
    pids: () => lines(files.pids).map(Number),
    holders: () => lines(files.holders).map(Number),
    // how many looks the driver of that pid has started
    looks: pid => lines(files.looks).filter(l => l === String(pid)).length,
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
export function driverRun(args, { extra = {}, stale = false, cg = false, ...opts } = {}, keep) {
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
      code: r.status, out, verdicts, said, stamp, runs: m.runs(), calls: m.calls(), log: m.log(), tmpLeft: m.tmpLeft(), pids: m.pids(), top: m.top, dir: m.dir,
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

export const builds = r => r.runs.filter(x => x.SKYGGN_CI_PART === 'build')
export const commits = r => r.runs.filter(x => x.SKYGGN_CI_PART === 'commit')
export const slows = r => r.runs.filter(x => x.SKYGGN_CI_PART === 'slow')
export const SLOW_SAID = '  passed  the slow part'
