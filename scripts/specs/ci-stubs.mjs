// The made-up trees the specs of scripts/ci.sh run in. madeUp and ciRun: the whole of ci.sh and its part files
// in a made-up mod, with a stub claude and a stub node first on the PATH; a real claude, a real check and a real
// stack are never run. lockTree and held: lib.sh alone, sourced in a made-up mod, for the lock and for spec_run.
// ci-summary.spec.mjs and ci-lock.spec.mjs use them, and in the slower lane slow/ci-lanes.spec.mjs,
// slow/ci-lock-waits.spec.mjs and slow/ci-stops.spec.mjs.
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { callerEnv } from './fakes.mjs'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
export const read = f => readFileSync(join(ROOT, f), 'utf8')
// every part file ci.sh sources, read from the folder: one left out would be missing from each made-up run
export const PART_FILES = readdirSync(join(ROOT, 'scripts/ci')).filter(f => f.endsWith('.sh')).map(f => `scripts/ci/${f}`)
export const MADE_UP_TESTS = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx']
// node's test runner reads `timeout`: several times what the slowest test here takes on a loaded machine
export const LONG = { timeout: 120_000 }
// A run of ci.sh on stubs takes a second or two: one still running RUN_MS on is stopped (a TERM, on which ci.sh
// stops its lanes) and fails its test. A sync run holds node's own limit off until it returns.
export const RUN_MS = 60_000

// The stubs note each call in STUB_LOG. A step named in STUB_TIMED notes its start and end, in ms, and
// its nice value, in STUB_TIMES, and sleeps STUB_SLEEP seconds between (half a second unless set). node notes
// the offsets each stack check and the specs were handed, whether the Grafana check ran under its lock (in
// STUB_LOCKS, else .ci/.lock), and how many SKYGGN_CI_ settings the specs were handed; with STUB_NESTED set,
// the specs run a held step of their own, as a spec's made-up ci.sh does. With STUB_CHECK naming a node
// program, each stack check is that program, run by the real node, which notes its pids in STUB_PIDS. Each
// answers as the real program answers a green run.
const NOTE = `now() { "$STUB_NODE" -e 'process.stdout.write(String(Date.now()))'; }
timed() {
  case " \${STUB_TIMED-} " in *" $1 "*) ;; *) return ;; esac
  s="$(now)"; sleep "\${STUB_SLEEP:-0.5}"; echo "$1 $s $(now) $(ps -o ni= -p $$ | tr -d ' ')" >> "$STUB_TIMES"
}
`
const NODE = `#!/bin/sh
${NOTE}echo "node $*" >> "$STUB_LOG"
if [ -n "\${STUB_CHECK-}" ]; then case "$1" in
  scripts/grafana-check.mjs) exec "$STUB_NODE" "$STUB_CHECK" grafana ;;
  scripts/grafana-alloy-check.mjs) exec "$STUB_NODE" "$STUB_CHECK" alloy ;;
esac; fi
case "$1" in
  scripts/inbound-hooks.mjs) echo 'tool.call' ;;
  scripts/validate-warnings.mjs) echo 'known: the icon' ;;
  scripts/validate-shaders.mjs) printf 'passed\\t1 listed\\nrivers\\tpassed\\t6.00 ms a frame\\n' ;;
  scripts/terminal-check.mjs) timed terminal ;;
  scripts/workflow-check.mjs) timed workflows ;;
  scripts/grafana-check.mjs) echo "offset grafana \${SKYGGN_GRAFANA_OFFSET-none}" >> "$STUB_LOG"
    if [ -f "\${STUB_LOCKS:-.ci/.lock}/grafana" ]; then echo 'lock grafana held' >> "$STUB_LOG"; fi ;;
  scripts/grafana-alloy-check.mjs) echo "offset alloy \${SKYGGN_GRAFANA_OFFSET-none}" >> "$STUB_LOG" ;;
  scripts/type-check.mjs) printf 'passed\\tthe types of Claude Code %s\\n' "$2" ;;
  scripts/go-check.mjs) printf 'passed\\tgo1.26.0, 9 tests\\n' ;;
  --test | --test-concurrency=*) echo "offset specs \${SKYGGN_GRAFANA_OFFSET-none} held \${SKYGGN_SPEC_HELD_OFFSETS-none}" >> "$STUB_LOG"
    echo "env specs $(env | grep -c '^SKYGGN_CI_')" >> "$STUB_LOG"
    if [ -n "\${STUB_NESTED-}" ]; then echo 'env nested held start' >> "$STUB_LOG"; bash -c 'set -u; . scripts/ci/lib.sh; held heavy true' && echo 'env nested held ran' >> "$STUB_LOG"; fi
    case "$*" in *specs/slow/*) timed slow-specs ;; *) timed specs ;; esac; echo 'ran the specs' ;;
esac
exit 0
`
export const CLAUDE = `#!/bin/sh
${NOTE}echo "claude $*" >> "$STUB_LOG"
case "$1 $2" in
  '--version '*) echo "\${STUB_VERSION:-2.1.318} (Claude Code)" ;;
  'plugin validate') if [ "$3" = --json ]; then echo '{}'; else echo 'register.tsx calls: a, b (via c)'; fi ;;
  'plugin test') timed "tests-$(basename "$0")"; echo ' 3 pass'; echo ' 0 fail' ;;
esac
exit 0
`

// A made-up mod holding ci.sh and its part files as the repo has them, or as `texts` changes them.
export function madeUp(texts = {}) {
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-lanes-'))
  const dir = join(top, 'mod')
  for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests', 'scripts/lib', 'scripts/ci', 'scripts/specs', '.ci']) mkdirSync(join(dir, d), { recursive: true })
  for (const d of ['tmp', 'bin', 'alt']) mkdirSync(join(top, d))
  mkdirSync(join(dir, 'scripts/specs/slow'))
  for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/harness.tsx', 'scripts/specs/a.spec.mjs', 'scripts/specs/b.spec.mjs', 'scripts/specs/slow/c.spec.mjs', '.ci/kept']) writeFileSync(join(dir, f), '')
  for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
  writeFileSync(join(dir, 'tests/allowed-calls.txt'), 'a\nb\n')
  writeFileSync(join(dir, 'tests/allowed-hooks.txt'), 'tool.call\n')
  for (const f of ['scripts/ci.sh', 'scripts/lib/builds.sh', ...PART_FILES]) writeFileSync(join(dir, f), texts[f] ?? read(f))
  for (const [name, text] of [['bin/node', NODE], ['bin/claude', CLAUDE], ['alt/claude-alt', CLAUDE.replace('${STUB_VERSION:-2.1.318}', '${STUB_ALT_VERSION:-2.1.330}')]]) {
    writeFileSync(join(top, name), text)
    chmodSync(join(top, name), 0o755)
  }
  const files = {
    log: join(top, 'calls.log'), times: join(top, 'times.log'), pids: join(top, 'pids.log'),
  }
  const env = extra => callerEnv({
    PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: top, TMPDIR: join(top, 'tmp'), STUB_NODE: process.execPath,
    STUB_LOG: files.log, STUB_TIMES: files.times, STUB_PIDS: files.pids,
    SKYGGN_ALT_CLAUDE: 'none', SKYGGN_CLAUDE: undefined, SKYGGN_SKIP_TERMINAL: undefined, SKYGGN_CI_PART: undefined, SKYGGN_CI_LANES: undefined,
    SKYGGN_CI_LOCK: undefined, SKYGGN_GRAFANA_OFFSET: undefined, SKYGGN_CI_GRAFANA_OFFSET: undefined, SKYGGN_CI_ALLOY_OFFSET: undefined, SKYGGN_CI_HELD_OFFSETS: undefined,
    SKYGGN_SPEC_HELD_OFFSETS: undefined, STUB_LOCKS: undefined, STUB_NESTED: undefined, STUB_CHECK: undefined, ...extra,
  })
  const lines = f => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
  return {
    top, dir, env, files,
    calls: () => lines(files.log),
    stages: () => (existsSync(join(dir, '.ci/stages.tsv')) ? lines(join(dir, '.ci/stages.tsv')) : undefined),
    times: () => lines(files.times).map(l => { const [name, start, end, nice] = l.split(' '); return { name, start: Number(start), end: Number(end), nice: Number(nice) } }),
    pids: () => lines(files.pids).map(Number),
    tmpLeft: () => readdirSync(join(top, 'tmp')),
    done: () => rmSync(top, { recursive: true, force: true }),
  }
}

// ci.sh run in a made-up mod; `before` lays what the run should find there first. With no `timeout` (0), a run
// still going RUN_MS on fails the test; one given ends there and is handed back.
export function ciRun(extra = {}, texts = {}, timeout = 0, before = () => {}) {
  const m = madeUp(texts)
  try {
    before(m)
    const r = spawnSync('bash', [join(m.dir, 'scripts/ci.sh')], { cwd: m.top, encoding: 'utf8', env: m.env(extra), timeout: timeout || RUN_MS })
    assert.ok(timeout || r.error?.code !== 'ETIMEDOUT', `ci.sh never ended: still running ${RUN_MS / 1000} s on`)
    return {
      code: r.status, out: `${r.stdout}${r.stderr}`, stages: m.stages(), calls: m.calls(), times: m.times(), tmpLeft: m.tmpLeft(),
      ciLeft: readdirSync(join(m.dir, '.ci')).sort(), kept: existsSync(join(m.dir, '.ci/kept')),
      headStages: existsSync(join(m.dir, '.ci/stages.head.tsv')) ? readFileSync(join(m.dir, '.ci/stages.head.tsv'), 'utf8') : undefined,
    }
  } finally {
    m.done()
  }
}

// The stages a green run on the stubs writes: the build part's on the one build, before the second engine's
// line; that line with no second build; the commit part's; the slow part's.
export const ENGINE_LINES = [
  'engine\tpassed\tClaude Code 2.1.318',
  'validate\tpassed\t',
  'outside access\tpassed\t2 call types, none new',
  'inbound hooks\tpassed\t1 hooks, none new',
  'validate warnings\tpassed\t1 warnings, each on the known list',
  'shaders\tpassed\t1 listed',
  'shader rivers\tpassed\t6.00 ms a frame',
  'type-check\tpassed\tthe types of Claude Code 2.1.318',
  ...['set', 'steps'].map(f => `tests left out on Claude Code 2.1.318\tskipped\ttests/backdrop-${f}.test.tsx left out: Claude Code 2.1.318 has no theme calls`),
]
export const NO_ALT = 'tests on a second engine\tskipped\tleft out with SKYGGN_ALT_CLAUDE=none'
export const COMMIT_LINES = ['go\tpassed\tgo1.26.0, 9 tests', 'script specs\tpassed\t']
export const RUN_ONCE = 'left out with SKYGGN_CI_PART=build: run once for this commit, by SKYGGN_CI_PART=commit'
// the slow part's line: run, or left out by the build or the commit part, naming why
export const SLOW_LINE = 'slow specs\tpassed\t'
export const slowLeft = part => `slow specs\tskipped\tleft out with SKYGGN_CI_PART=${part}: run before a release, by SKYGGN_CI_PART=slow`

// Two windows overlap when one starts before the other ends.
export const overlaps = times => times.flatMap((a, i) => times.slice(i + 1).filter(b => a.start < b.end && b.start < a.end).map(b => `${a.name} and ${b.name}`))

// A made-up mod holding lib.sh as the repo has it, or as `texts` changes it, and builds.sh, which it sources.
// A step that notes its window writes it in STUB_TIMES, with the real node as STUB_NODE.
export function lockTree(texts = {}) {
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-lock-'))
  const dir = join(top, 'mod')
  for (const d of ['scripts/lib', 'scripts/ci', '.ci']) mkdirSync(join(dir, d), { recursive: true })
  for (const d of ['tmp', 'bin']) mkdirSync(join(top, d))
  writeFileSync(join(dir, '.ci/kept'), '')
  for (const f of ['scripts/lib/builds.sh', 'scripts/ci/lib.sh']) writeFileSync(join(dir, f), texts[f] ?? read(f))
  const files = { times: join(top, 'times.log') }
  const env = extra => callerEnv({
    PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: top, TMPDIR: join(top, 'tmp'), STUB_NODE: process.execPath, STUB_TIMES: files.times,
    SKYGGN_CI_LANES: undefined, SKYGGN_CI_LOCK: undefined, STUB_LOCKS: undefined, ...extra,
  })
  const lines = f => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
  return {
    top, dir, env, files,
    times: () => lines(files.times).map(l => { const [name, start, end, nice] = l.split(' '); return { name, start: Number(start), end: Number(end), nice: Number(nice) } }),
    done: () => rmSync(top, { recursive: true, force: true }),
  }
}

// held run alone: lib.sh sourced in a made-up mod, the lock folder named, each step a line of bash.
export function held(script, extra = {}, timeout = 20_000) {
  const m = lockTree()
  try {
    const lock = join(m.top, 'lock')
    const r = spawnSync('bash', ['-c', `set -u\n. scripts/ci/lib.sh\n${script}`], { cwd: m.dir, encoding: 'utf8', timeout, env: m.env({ SKYGGN_CI_LOCK: lock, ...extra }) })
    const locks = existsSync(lock) ? readdirSync(lock) : undefined
    return { code: r.status, out: `${r.stdout}${r.stderr}`, locks }
  } finally {
    m.done()
  }
}
// A pid no process has: a child's, once it has ended.
export const deadPid = () => spawnSync('true').pid
