// scripts/ci.sh in lanes (SKYGGN_CI_LANES=1) against the same run one step at a time, and the second
// build its tests also run on. Every run is of the whole of ci.sh and its part files in a made-up mod, with
// a stub claude and a stub node first on the PATH: a real claude, a real check and a real stack are never
// run. A stop in lanes is in ci-stops.spec.mjs, the lock alone and the specs' ports in ci-lock.spec.mjs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { getPriority, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')
const PARTS = ['lib', 'head', 'sessions', 'stack', 'tests', 'commit']
const MADE_UP_TESTS = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx']
// node's test runner reads `timeout`: several times what the slowest test here takes on a loaded machine
const LONG = { timeout: 120_000 }
// A run of ci.sh on stubs takes a second or two: one still running RUN_MS on is stopped (a TERM, on which ci.sh
// stops its lanes) and fails its test. A sync run holds node's own limit off until it returns.
const RUN_MS = 60_000

// The stubs note each call in STUB_LOG. A step named in STUB_TIMED notes its start and end, in ms, and
// its nice value, in STUB_TIMES, and sleeps STUB_SLEEP seconds between (half a second unless set); a step named in STUB_HANG notes
// its pid in STUB_PIDS and sleeps 30 seconds. node notes the offsets each stack check and the specs were
// handed, whether the Grafana check ran under its lock (in STUB_LOCKS, else .ci/.lock), and how many
// SKYGGN_CI_ settings the specs were handed; with STUB_NESTED set, the specs run a held step of their own,
// as a spec's made-up ci.sh does. With STUB_CHECK naming a node program, each stack check is that program,
// run by the real node. Each answers as the real program answers a green run.
const NOTE = `now() { "$STUB_NODE" -e 'process.stdout.write(String(Date.now()))'; }
timed() {
  case " \${STUB_TIMED-} " in *" $1 "*) ;; *) return ;; esac
  s="$(now)"; sleep "\${STUB_SLEEP:-0.5}"; echo "$1 $s $(now) $(ps -o ni= -p $$ | tr -d ' ')" >> "$STUB_TIMES"
}
hang() {
  case " \${STUB_HANG-} " in *" $1 "*) ;; *) return ;; esac
  echo "$$" >> "$STUB_PIDS"; sleep 30 & echo "$!" >> "$STUB_PIDS"; wait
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
  scripts/terminal-check.mjs) timed terminal ;;
  scripts/agent-check.mjs) hang agents ;;
  scripts/workflow-check.mjs) timed workflows ;;
  scripts/grafana-check.mjs) echo "offset grafana \${SKYGGN_GRAFANA_OFFSET-none}" >> "$STUB_LOG"
    if [ -f "\${STUB_LOCKS:-.ci/.lock}/grafana" ]; then echo 'lock grafana held' >> "$STUB_LOG"; fi ;;
  scripts/grafana-alloy-check.mjs) echo "offset alloy \${SKYGGN_GRAFANA_OFFSET-none}" >> "$STUB_LOG"; hang alloy ;;
  scripts/type-check.mjs) printf 'passed\\tthe types of Claude Code %s\\n' "$2" ;;
  scripts/go-check.mjs) printf 'passed\\tgo1.26.0, 9 tests\\n' ;;
  --test | --test-concurrency=*) echo "offset specs \${SKYGGN_GRAFANA_OFFSET-none} held \${SKYGGN_SPEC_HELD_OFFSETS-none}" >> "$STUB_LOG"
    echo "env specs $(env | grep -c '^SKYGGN_CI_')" >> "$STUB_LOG"
    if [ -n "\${STUB_NESTED-}" ]; then echo 'env nested held start' >> "$STUB_LOG"; bash -c 'set -u; . scripts/ci/lib.sh; held heavy true' && echo 'env nested held ran' >> "$STUB_LOG"; fi
    timed specs; echo 'ran the specs' ;;
esac
exit 0
`
const CLAUDE = `#!/bin/sh
${NOTE}echo "claude $*" >> "$STUB_LOG"
case "$1 $2" in
  '--version '*) echo "\${STUB_VERSION:-2.1.318} (Claude Code)" ;;
  'plugin validate') if [ "$3" = --json ]; then echo '{}'; else echo 'register.tsx calls: a, b (via c)'; fi ;;
  'plugin test') timed "tests-$(basename "$0")"; hang tests; echo ' 3 pass'; echo ' 0 fail' ;;
esac
exit 0
`

// A made-up mod holding ci.sh and its part files as the repo has them, or as `texts` changes them.
function madeUp(texts = {}) {
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-lanes-'))
  const dir = join(top, 'mod')
  for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests', 'scripts/lib', 'scripts/ci', 'scripts/specs', '.ci']) mkdirSync(join(dir, d), { recursive: true })
  for (const d of ['tmp', 'bin', 'alt']) mkdirSync(join(top, d))
  for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/harness.tsx', 'scripts/specs/a.spec.mjs', 'scripts/specs/b.spec.mjs', '.ci/kept']) writeFileSync(join(dir, f), '')
  for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
  writeFileSync(join(dir, 'tests/allowed-calls.txt'), 'a\nb\n')
  writeFileSync(join(dir, 'tests/allowed-hooks.txt'), 'tool.call\n')
  for (const f of ['scripts/ci.sh', 'scripts/lib/builds.sh', ...PARTS.map(p => `scripts/ci/${p}.sh`)]) writeFileSync(join(dir, f), texts[f] ?? read(f))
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
function ciRun(extra = {}, texts = {}, timeout = 0, before = () => {}) {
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

const BUILD_LINES = [
  'engine\tpassed\tClaude Code 2.1.318',
  'validate\tpassed\t',
  'outside access\tpassed\t2 call types, none new',
  'inbound hooks\tpassed\t1 hooks, none new',
  'validate warnings\tpassed\t1 warnings, each on the known list',
  'type-check\tpassed\tthe types of Claude Code 2.1.318',
  ...['set', 'steps'].map(f => `tests left out on Claude Code 2.1.318\tskipped\ttests/backdrop-${f}.test.tsx left out: Claude Code 2.1.318 has no theme calls`),
]
const NO_ALT = 'tests on a second engine\tskipped\tleft out with SKYGGN_ALT_CLAUDE=none'
const COMMIT_LINES = ['go\tpassed\tgo1.26.0, 9 tests', 'script specs\tpassed\t']
const RUN_ONCE = 'left out with SKYGGN_CI_PART=build: run once for this commit, by SKYGGN_CI_PART=commit'

test('lanes write the stages of a run one step at a time, in the same order, for each part and with a second build', LONG, () => {
  const alt = { SKYGGN_ALT_CLAUDE: '../alt/claude-alt' }
  const altLines = ['tests left out on Claude Code 2.1.330\tskipped\ttests/backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls', 'tests on a second engine\tpassed\tClaude Code 2.1.330: 3 passed, 0 failed']
  const cases = [
    [{}, [...BUILD_LINES, NO_ALT, ...COMMIT_LINES]],
    [{ SKYGGN_CI_PART: 'build' }, [...BUILD_LINES, NO_ALT, `go\tskipped\t${RUN_ONCE}`, `script specs\tskipped\t${RUN_ONCE}`]],
    [{ SKYGGN_CI_PART: 'commit' }, COMMIT_LINES],
    [{ SKYGGN_SKIP_TERMINAL: '1' }, [...BUILD_LINES, NO_ALT, ...COMMIT_LINES]],
    [{ ...alt, STUB_ALT_VERSION: '2.1.318' }, [...BUILD_LINES, 'tests on a second engine\tskipped\tthe other build found is also 2.1.318', ...COMMIT_LINES]],
    [alt, [...BUILD_LINES, ...altLines, ...COMMIT_LINES]],
  ]
  for (const [extra, want] of cases) {
    const said = JSON.stringify(extra)
    const serial = ciRun(extra)
    const lanes = ciRun({ ...extra, SKYGGN_CI_LANES: '1' })
    assert.equal(serial.code, 0, serial.out)
    assert.equal(lanes.code, 0, lanes.out)
    assert.deepEqual(serial.stages, want, said)
    assert.deepEqual(lanes.stages, serial.stages, said)
    // the same calls, each once, though not in the same order (the offsets each check is handed differ)
    const runs = r => r.calls.filter(c => !/^(?:offset|env|lock) /.test(c)).sort()
    assert.deepEqual(runs(lanes), runs(serial), said)
    assert.ok(!lanes.ciLeft.includes('.lock'), `${said}: ${lanes.ciLeft}`)
    assert.deepEqual(lanes.tmpLeft, [], said)
    // the summary is the last call, after every lane
    assert.match(lanes.calls.at(-1), /^node scripts\/ci-summary\.mjs/, said)
    if (extra.SKYGGN_CI_PART !== 'commit') {
      // the head's own stages end with the type-check, the line a driver waits for
      assert.match(lanes.headStages, /\ntype-check\tpassed\t[^\n]*\n$/, said)
      for (const lane of ['sessions', 'stack', 'tests']) assert.ok(lanes.ciLeft.includes(`lane.${lane}.log`), `${said}: ${lane}`)
    }
  }
  // planted: the lanes' stages joined in another order
  const ci = read('scripts/ci.sh')
  const order = 'for lane in head sessions stack tests commit; do'
  assert.ok(ci.includes(order))
  const planted = ciRun({ SKYGGN_CI_LANES: '1' }, { 'scripts/ci.sh': ci.replace(order, 'for lane in commit tests stack sessions head; do') })
  assert.notDeepEqual(planted.stages, [...BUILD_LINES, NO_ALT, ...COMMIT_LINES])
})

test('the type-check runs right after the terminal check, in the head, in lanes and one step at a time', LONG, () => {
  for (const extra of [{}, { SKYGGN_CI_LANES: '1' }]) {
    const nodes = ciRun(extra).calls.filter(c => c.startsWith('node scripts/'))
    const at = nodes.indexOf('node scripts/terminal-check.mjs')
    assert.ok(at > 0, JSON.stringify(extra))
    assert.equal(nodes[at + 1], 'node scripts/type-check.mjs 2.1.318', JSON.stringify(extra))
  }
})

// Two windows overlap when one starts before the other ends.
const overlaps = times => times.flatMap((a, i) => times.slice(i + 1).filter(b => a.start < b.end && b.start < a.end).map(b => `${a.name} and ${b.name}`))

test('in lanes the heavy steps never run at once, each but the head under nice', LONG, () => {
  const timed = 'terminal workflows tests-claude tests-claude-alt specs'
  const r = ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_ALT_CLAUDE: '../alt/claude-alt', STUB_TIMED: timed })
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(r.times.map(t => t.name).sort(), timed.split(' ').sort())
  assert.deepEqual(overlaps(r.times), [])
  const base = getPriority()
  for (const t of r.times) assert.equal(t.nice, t.name === 'terminal' ? base : Math.min(base + 10, 19), t.name)
  // planted: held runs every step without the lock, as it does with the lanes off
  const lib = read('scripts/ci/lib.sh')
  const gate = 'if [ "${SKYGGN_CI_LANES:-}" != 1 ] && [ -z "${SKYGGN_CI_LOCK:-}" ]; then'
  assert.ok(lib.includes(gate))
  const planted = ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_ALT_CLAUDE: '../alt/claude-alt', STUB_TIMED: timed }, { 'scripts/ci/lib.sh': lib.replace(gate, 'if true; then') })
  assert.notDeepEqual(overlaps(planted.times), [])
})

test('in lanes each stack check runs at its own offset, given to it alone, and the specs keep off both', LONG, () => {
  const offsets = r => r.calls.filter(c => c.startsWith('offset '))
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1' })).sort(), ['offset alloy 13000', 'offset grafana 12000', 'offset specs none held 12000,13000'])
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_CI_GRAFANA_OFFSET: '14000', SKYGGN_CI_ALLOY_OFFSET: '15000' })).sort(), ['offset alloy 15000', 'offset grafana 14000', 'offset specs none held 14000,15000'])
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' })).sort(), ['offset alloy 13000', 'offset grafana 12000', 'offset specs none held 12000,13000,14000,15000'])
  // one step at a time: each check reads SKYGGN_GRAFANA_OFFSET as it is, unset here
  assert.deepEqual(offsets(ciRun({})).sort(), ['offset alloy none', 'offset grafana none', 'offset specs none held 12000,13000'])
})

test('lanes refuse to start, in one line, with SKYGGN_GRAFANA_OFFSET exported, before .ci is touched', LONG, () => {
  for (const offset of ['12000', '']) {
    const r = ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 2, r.out)
    assert.equal(r.out, 'SKYGGN_CI_LANES=1 gives each stack check its own offset: unset SKYGGN_GRAFANA_OFFSET, and set SKYGGN_CI_GRAFANA_OFFSET or SKYGGN_CI_ALLOY_OFFSET\n')
    assert.deepEqual(r.calls, [])
    assert.ok(r.kept)
  }
  // one step at a time, the offset is the person's to give
  assert.equal(ciRun({ SKYGGN_GRAFANA_OFFSET: '22000' }).code, 0)
  // the commit part starts no stack: it runs with the lanes on and the offset set
  const commit = ciRun({ SKYGGN_CI_PART: 'commit', SKYGGN_CI_LANES: '1', SKYGGN_GRAFANA_OFFSET: '12000' })
  assert.equal(commit.code, 0, commit.out)
  assert.deepEqual(commit.stages, COMMIT_LINES)
  // planted: the refusal read before the part
  const ci = read('scripts/ci.sh')
  const gate = 'if [ "$PART" != commit ] && [ "${SKYGGN_CI_LANES:-}" = 1 ]'
  assert.ok(ci.includes(gate))
  assert.equal(ciRun({ SKYGGN_CI_PART: 'commit', SKYGGN_CI_LANES: '1', SKYGGN_GRAFANA_OFFSET: '12000' }, { 'scripts/ci.sh': ci.replace(gate, 'if [ "${SKYGGN_CI_LANES:-}" = 1 ]') }).code, 2)
})

test('a lock folder named by a relative SKYGGN_CI_LOCK is read from the folder ci.sh was started in', LONG, () => {
  const run = texts => {
    const m = madeUp(texts)
    try {
      // ci.sh moves to the mod's top folder: the lock is still the one beside the caller
      const r = spawnSync('bash', [join(m.dir, 'scripts/ci.sh')], { cwd: m.top, encoding: 'utf8', timeout: RUN_MS, env: m.env({ SKYGGN_CI_LANES: '1', SKYGGN_CI_LOCK: 'shared', STUB_LOCKS: join(m.top, 'shared') }) })
      assert.ok(r.error?.code !== 'ETIMEDOUT', `ci.sh never ended: still running ${RUN_MS / 1000} s on`)
      return { code: r.status, out: `${r.stdout}${r.stderr}`, beside: existsSync(join(m.top, 'shared')), inMod: existsSync(join(m.dir, 'shared')), calls: m.calls() }
    } finally {
      m.done()
    }
  }
  const r = run()
  assert.equal(r.code, 0, r.out)
  assert.ok(r.beside, 'no lock folder beside the caller')
  assert.ok(!r.inMod, 'a lock folder in the mod')
  assert.ok(r.calls.includes('lock grafana held'), r.calls.join('\n'))
  // planted: the name read after ci.sh has moved
  const ci = read('scripts/ci.sh')
  const absolute = '*) SKYGGN_CI_LOCK="$PWD/$SKYGGN_CI_LOCK"; export SKYGGN_CI_LOCK ;;'
  assert.ok(ci.includes(absolute))
  const planted = run({ 'scripts/ci.sh': ci.replace(absolute, '*) ;;') })
  assert.ok(planted.inMod && !planted.beside)
})

test('the Grafana check runs under the grafana lock, in lanes and one step at a time with a lock folder named', LONG, () => {
  assert.ok(ciRun({ SKYGGN_CI_LANES: '1' }).calls.includes('lock grafana held'))
  const named = m => ({ SKYGGN_CI_LOCK: join(m, 'lock'), STUB_LOCKS: join(m, 'lock') })
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-lanes-lock-'))
  try {
    assert.ok(ciRun(named(top)).calls.includes('lock grafana held'))
    // planted: the Grafana check out of the lock, in both of sessions.sh's lines
    const sessions = read('scripts/ci/sessions.sh')
    assert.equal(sessions.split('held grafana node scripts/grafana-check.mjs').length, 3)
    const planted = { 'scripts/ci/sessions.sh': sessions.replaceAll('held grafana node', 'node') }
    assert.ok(!ciRun({ SKYGGN_CI_LANES: '1' }, planted).calls.includes('lock grafana held'))
    assert.ok(!ciRun(named(top), planted).calls.includes('lock grafana held'))
  } finally {
    rmSync(top, { recursive: true, force: true })
  }
})

test('a step under held is handed no SKYGGN_CI_ setting, so a run it starts never waits on this run\'s lock', LONG, () => {
  const lock = mkdtempSync(join(tmpdir(), 'skyggn-ci-lanes-nested-'))
  try {
    const cases = [
      { SKYGGN_CI_LANES: '1' },
      { SKYGGN_CI_LANES: '1', SKYGGN_CI_LOCK: join(lock, 'a'), SKYGGN_CI_HELD_OFFSETS: '12000,13000' },
      // as the driver starts the commit part, and as the hosted commit job does
      { SKYGGN_CI_PART: 'commit', SKYGGN_CI_LOCK: join(lock, 'b'), SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' },
      { SKYGGN_CI_PART: 'commit', SKYGGN_CI_SPEC_FILES: '4' },
      { SKYGGN_CI_PART: 'all', SKYGGN_CI_LOCK: join(lock, 'c') },
    ]
    for (const extra of cases) {
      const r = ciRun({ ...extra, STUB_NESTED: '1' }, {}, 30_000)
      const said = JSON.stringify(extra)
      assert.equal(r.code, 0, `${said}: ${r.out}`)
      assert.ok(r.calls.includes('env specs 0'), `${said}: ${r.calls.join('\n')}`)
      assert.ok(r.calls.includes('env nested held ran'), said)
      if (extra.SKYGGN_CI_SPEC_FILES) assert.ok(r.calls.some(c => c.startsWith(`node --test-concurrency=${extra.SKYGGN_CI_SPEC_FILES} --test `)), said)
      if (extra.SKYGGN_CI_LOCK) assert.deepEqual(readdirSync(extra.SKYGGN_CI_LOCK), [], said)
    }
    // planted: held hands the step the run's settings, and the step's own held waits on its own run
    const lib = read('scripts/ci/lib.sh')
    const hide = 'case "${flags%% *}" in *x*) export -n "$v"; hidden="$hidden $v" ;; esac'
    assert.ok(lib.includes(hide))
    const planted = ciRun({ SKYGGN_CI_LANES: '1', STUB_NESTED: '1' }, { 'scripts/ci/lib.sh': lib.replace(hide, ':') }, 6000)
    assert.notEqual(planted.code, 0, planted.out)
    // it reached the nested step, and hung there until the run was stopped
    assert.ok(planted.calls.includes('env nested held start'), planted.calls.join('\n'))
    assert.ok(!planted.calls.includes('env nested held ran'))
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
})

test('a lane that ends before its last step fails the run, by a signal or by an error in a part file', LONG, () => {
  const commit = read('scripts/ci/commit.sh')
  const deaths = [
    ['an unset variable', 'echo "$NOT_SET_HERE"\n', /^the tests lane\tfailed\tit ended with exit 1 before its last step: see \.ci\/lane\.tests\.log$/],
    ['a kill', 'kill -9 "$(exec sh -c \'echo "$PPID"\')"\n', /^the tests lane\tfailed\tit ended with exit 137 before its last step: see \.ci\/lane\.tests\.log$/],
  ]
  for (const [said, line, want] of deaths) {
    const r = ciRun({ SKYGGN_CI_LANES: '1' }, { 'scripts/ci/commit.sh': `${line}${commit}` })
    // the summary is a stub that passes: the lane alone fails the run
    assert.equal(r.code, 1, `${said}: ${r.out}`)
    assert.ok(r.stages.some(l => want.test(l)), `${said}: ${r.stages.join('\n')}`)
    assert.ok(!r.stages.some(l => l.startsWith('go\t')), said)
  }
  // planted: the lanes waited on as one, whose wait reads 0
  const ci = read('scripts/ci.sh')
  const each = '    wait "$p"\n    code=$?\n'
  assert.ok(ci.includes(each))
  const planted = ciRun({ SKYGGN_CI_LANES: '1' }, { 'scripts/ci.sh': ci.replace(each, '    wait\n    code=$?\n'), 'scripts/ci/commit.sh': `${deaths[1][1]}${commit}` })
  assert.equal(planted.code, 0, planted.out)
})

// --- the second build ---

// A stub claude that says it is Claude Code `version`.
const claudeOf = version => CLAUDE.replace('${STUB_VERSION:-2.1.318}', version)
const SECOND = 'tests on a second engine\t'
const secondOf = r => r.stages.filter(l => l.startsWith(SECOND)).map(l => l.slice(SECOND.length))

test('with no second build named, the tests run on the newest Desktop build by version, as the driver picks it, not the newest file', LONG, () => {
  // newest by file time: 2.1.337, then a program that prints no version, a folder and a file that does not run;
  // last in name order, and the highest read as text: 2.1.99, the oldest
  const desk = m => {
    const d = join(m.top, '.claude/remote/ccd-cli')
    mkdirSync(join(d, 'folder'), { recursive: true })
    const at = Date.now() / 1000
    for (const [name, text, mode, age] of [['2.1.340-bb', claudeOf('2.1.340'), 0o755, 400], ['2.1.335-aa', claudeOf('2.1.335'), 0o755, 300], ['2.1.341-dd', claudeOf('2.1.341'), 0o644, 250], ['2.1.337-cc', claudeOf('2.1.337'), 0o755, 200], ['mute', '#!/bin/sh\nexit 0\n', 0o755, 100], ['2.1.99-ee', claudeOf('2.1.99'), 0o755, 500]]) {
      writeFileSync(join(d, name), text)
      chmodSync(join(d, name), mode)
      utimesSync(join(d, name), at - age, at - age)
    }
    utimesSync(join(d, 'folder'), at, at)
  }
  const unset = { SKYGGN_ALT_CLAUDE: undefined }
  for (const lanes of [{}, { SKYGGN_CI_LANES: '1' }]) {
    const r = ciRun({ ...unset, ...lanes }, {}, 0, desk)
    assert.equal(r.code, 0, r.out)
    assert.deepEqual(secondOf(r), ['passed\tClaude Code 2.1.340: 3 passed, 0 failed'], JSON.stringify(lanes))
  }
  // none there, or none that prints a version: none found
  assert.deepEqual(secondOf(ciRun(unset)), ['skipped\tno second Claude Code build found: set SKYGGN_ALT_CLAUDE'])
  const mute = m => {
    mkdirSync(join(m.top, '.claude/remote/ccd-cli'), { recursive: true })
    writeFileSync(join(m.top, '.claude/remote/ccd-cli/mute'), '#!/bin/sh\nexit 0\n')
    chmodSync(join(m.top, '.claude/remote/ccd-cli/mute'), 0o755)
  }
  assert.deepEqual(secondOf(ciRun(unset, {}, 0, mute)), ['skipped\tno second Claude Code build found: set SKYGGN_ALT_CLAUDE'])
  // one found and gone before it runs, as when the Desktop app updates itself: it fails, though none was named
  const gone = m => {
    mkdirSync(join(m.top, '.claude/remote/ccd-cli'), { recursive: true })
    writeFileSync(join(m.top, '.claude/remote/ccd-cli/2.1.340-bb'), '#!/bin/sh\nrm -f "$0"\necho "2.1.340 (Claude Code)"\n')
    chmodSync(join(m.top, '.claude/remote/ccd-cli/2.1.340-bb'), 0o755)
  }
  const goneRun = ciRun(unset, {}, 0, gone)
  assert.equal(goneRun.code, 0, goneRun.out)
  assert.deepEqual(secondOf(goneRun), ['failed\tthe second build found is no program to run'])
  // planted: the newest file, as ls -t gives it
  const tests = read('scripts/ci/tests.sh')
  const pick = `'') ALT="$(newest_build "$HOME/.claude/remote/ccd-cli")" ;;`
  assert.equal(tests.split(pick).length, 2)
  const byTime = ciRun(unset, { 'scripts/ci/tests.sh': tests.replace(pick, `'') ALT="$(ls -t "$HOME"/.claude/remote/ccd-cli/* 2>/dev/null | grep -v -e mute -e folder | head -1)" ;;`) }, 0, desk)
  assert.deepEqual(secondOf(byTime), ['passed\tClaude Code 2.1.337: 3 passed, 0 failed'])
})

test('a second build named that is no program to run fails its stage; none leaves it out, and a name on the PATH is found', LONG, () => {
  const lay = m => {
    writeFileSync(join(m.top, 'alt/still'), claudeOf('2.1.330'))
    writeFileSync(join(m.top, 'bin/claude-second'), claudeOf('2.1.330'))
    chmodSync(join(m.top, 'bin/claude-second'), 0o755)
  }
  for (const named of ['../alt/nothing', '../alt', '../alt/still', 'claude-nowhere']) {
    for (const lanes of [{}, { SKYGGN_CI_LANES: '1' }]) {
      const r = ciRun({ SKYGGN_ALT_CLAUDE: named, ...lanes }, {}, 0, lay)
      const said = `${named} ${JSON.stringify(lanes)}`
      assert.equal(r.code, 0, `${said}: ${r.out}`)
      assert.deepEqual(secondOf(r), [`failed\tSKYGGN_ALT_CLAUDE names ${named}, which is no program to run`], said)
      // the rest of the run goes on
      assert.deepEqual(r.stages.slice(-2), COMMIT_LINES, said)
    }
  }
  assert.deepEqual(secondOf(ciRun({ SKYGGN_ALT_CLAUDE: 'none' }, {}, 0, lay)), ['skipped\tleft out with SKYGGN_ALT_CLAUDE=none'])
  assert.deepEqual(secondOf(ciRun({ SKYGGN_ALT_CLAUDE: 'claude-second' }, {}, 0, lay)), ['passed\tClaude Code 2.1.330: 3 passed, 0 failed'])
  // planted: a folder read as a program, as [ -x ] reads it
  const tests = read('scripts/ci/tests.sh')
  const file = '[ ! -f "$ALT" ] || '
  assert.equal(tests.split(file).length, 2)
  assert.notDeepEqual(secondOf(ciRun({ SKYGGN_ALT_CLAUDE: '../alt' }, { 'scripts/ci/tests.sh': tests.replace(file, '') }, 0, lay)), ['failed\tSKYGGN_ALT_CLAUDE names ../alt, which is no program to run'])
})
