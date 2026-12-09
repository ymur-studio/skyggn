// The summary script itself, run on a folder made up for each case: what each check comes to
// and how the run ends. Only a run of the script shows the exit code CI passes on.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { STEPS, surfacesOf } from '../../hooks/scenarios.ts'
import { callerEnv } from './fakes.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../ci-summary.mjs')
const plain = STEPS.filter(s => s.needs === 'none')
const real = STEPS.filter(s => s.needs === 'real-agents')
const stepLines = plain.flatMap(s => surfacesOf(s).map(surface => `(pass) step ${s.id} [${surface}] [1.00ms]`))
const log = (lines, fail = 0) => [...lines, '', ` ${lines.length - fail} pass`, ` ${fail} fail`, ''].join('\n')
const approved = { name: 'mixed', status: 'passed', why: '' }
const drawn = (...more) => ({ status: 'ran', why: '', images: [approved, ...more] })

// What a run leaves when everything passed: every none step on each of its surfaces, every
// real-agents step with a fake model, and one approved image.
const GREEN = {
  'stages.tsv': 'engine\tpassed\tClaude Code 0.0.0\nvalidate\tpassed\t\n',
  'test.log': log(stepLines),
  'visual.json': drawn(),
  'terminal.json': { status: 'passed', why: 'captures match' },
  'background.json': { status: 'passed', why: 'shells and monitors' },
  'agents.json': { missing: '', proofs: Object.fromEntries(real.map(s => [s.id, { status: 'passed', why: 'seen' }])) },
  'workflows.json': { status: 'passed', why: '6 of 6 sessions, with a fake model: stopped and tried again' },
  'backdrop.json': { status: 'passed', why: 'the put-back at a start, and none with no option' },
  'grafana.json': { status: 'passed', why: 'records joined; all panels answered' },
  'grafana-alloy.json': { status: 'passed', why: 'alloy runs; forwarding; an outage' },
}

// Runs the script on a folder holding `files`; one set to undefined is left out of it. Gives the
// exit code, all it printed, and what it said each check came to.
function summaryOf(files) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-summary-'))
  try {
    for (const [name, content] of Object.entries(files)) {
      if (content !== undefined) writeFileSync(join(dir, name), typeof content === 'string' ? content : JSON.stringify(content))
    }
    const run = spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' })
    const checks = Object.fromEntries([...run.stdout.matchAll(/^ {2}([A-Z]+) +([^:\n]+)(?:: (.*))?$/gm)].map(m => [m[2], { status: m[1], why: m[3] ?? '' }]))
    return { code: run.status, text: `${run.stdout}${run.stderr}`, checks }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('a run in which everything passed says so and exits 0', () => {
  const { code, text, checks } = summaryOf(GREEN)
  assert.deepEqual(checks['all tests'], { status: 'PASSED', why: `${stepLines.length} passed, 0 failed` })
  assert.deepEqual(checks['hologram images'], { status: 'PASSED', why: '1 match' })
  assert.deepEqual(checks['real terminal'], { status: 'PASSED', why: 'captures match' })
  assert.deepEqual(checks['background tasks on the real engine'], { status: 'PASSED', why: 'shells and monitors' })
  assert.equal(checks['agents on the real engine'].status, 'PASSED')
  // The workflow check proves no step: it has a line of its own, and the step counts are as they were.
  assert.deepEqual(checks['workflows on the real engine'], { status: 'PASSED', why: '6 of 6 sessions, with a fake model: stopped and tried again' })
  assert.deepEqual(checks['backdrop on the real engine'], { status: 'PASSED', why: 'the put-back at a start, and none with no option' })
  assert.deepEqual(checks['grafana on the real engine'], { status: 'PASSED', why: 'records joined; all panels answered' })
  assert.deepEqual(checks['grafana through alloy'], { status: 'PASSED', why: 'alloy runs; forwarding; an outage' })
  assert.match(text, new RegExp(`^Validated: ${plain.length} of ${STEPS.length} steps$`, 'm'))
  assert.match(text, new RegExp(`^Validated with a fake model: ${real.length} of ${STEPS.length} steps`, 'm'))
  assert.match(text, /^RESULT: PASS for what ran/m)
  assert.equal(code, 0, text)
})

test('an image nobody approved leaves the images check skipped, never passed', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'visual.json': drawn({ name: 'crowd', status: 'skipped', why: 'reference not approved yet' }) })
  assert.deepEqual(checks['hologram images'], { status: 'SKIPPED', why: '1 of 2 not approved, so not counted' })
  assert.match(text, /^ {2}– crowd: reference not approved yet$/m)
  assert.equal(code, 0, text)
})

test('an image that differs fails the images check and the run', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'visual.json': drawn({ name: 'crowd', status: 'failed', why: '2.00% of pixels differ from the reference' }) })
  assert.deepEqual(checks['hologram images'], { status: 'FAILED', why: '1 of 2 differ' })
  assert.match(text, /^ {2}✕ crowd: 2\.00% of pixels differ from the reference$/m)
  assert.equal(code, 1, text)
})

test('an images check that failed before it drew anything fails the run', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'visual.json': { status: 'failed', why: 'the test log held no hologram SVGs', images: [] } })
  assert.deepEqual(checks['hologram images'], { status: 'FAILED', why: 'the test log held no hologram SVGs' })
  assert.equal(code, 1, text)
})

test('an images check that could not run is skipped, with its reason', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'visual.json': { status: 'skipped', why: 'no font', images: [] } })
  assert.deepEqual(checks['hologram images'], { status: 'SKIPPED', why: 'no font' })
  assert.equal(code, 0, text)
})

// A check that ended before it wrote its file did not pass.
for (const [file, check] of [['terminal.json', 'real terminal'], ['visual.json', 'hologram images'], ['background.json', 'background tasks on the real engine'], ['workflows.json', 'workflows on the real engine'], ['backdrop.json', 'backdrop on the real engine'], ['grafana.json', 'grafana on the real engine'], ['grafana-alloy.json', 'grafana through alloy']]) {
  test(`with no ${file}, its check failed and so did the run`, () => {
    const { code, text, checks } = summaryOf({ ...GREEN, [file]: undefined })
    assert.deepEqual(checks[check], { status: 'FAILED', why: 'did not run' })
    assert.match(text, /^RESULT: FAIL$/m)
    assert.equal(code, 1, text)
  })
}

test('one failed test fails the run, even when every step passed', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'test.log': log([...stepLines, '(fail) a unit test [1.00ms]'], 1) })
  assert.deepEqual(checks['all tests'], { status: 'FAILED', why: `${stepLines.length} passed, 1 failed` })
  assert.equal(code, 1, text)
})

test('a test log with no totals is a failure, not a pass', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'test.log': stepLines.join('\n') })
  assert.deepEqual(checks['all tests'], { status: 'FAILED', why: '0 passed, 0 failed' })
  assert.equal(code, 1, text)
})

test('the agents check fails on a failed proof, and on no proof at all', () => {
  for (const proofs of [{ 'not-a-step': { status: 'failed', why: 'kept working' } }, {}]) {
    const { code, text, checks } = summaryOf({ ...GREEN, 'agents.json': { missing: '', proofs } })
    assert.equal(checks['agents on the real engine'].status, 'FAILED', text)
    assert.equal(code, 1, text)
  }
})

test('real-engine checks that were left out are skipped, with the reason', () => {
  const why = 'left out with SKYGGN_SKIP_TERMINAL=1'
  const { code, text, checks } = summaryOf({ ...GREEN, 'terminal.json': { status: 'skipped', why }, 'background.json': { status: 'skipped', why }, 'agents.json': { missing: why, proofs: {} }, 'workflows.json': { status: 'skipped', why }, 'backdrop.json': { status: 'skipped', why }, 'grafana.json': { status: 'skipped', why }, 'grafana-alloy.json': { status: 'skipped', why } })
  for (const check of ['real terminal', 'background tasks on the real engine', 'agents on the real engine', 'workflows on the real engine', 'backdrop on the real engine', 'grafana on the real engine', 'grafana through alloy']) assert.deepEqual(checks[check], { status: 'SKIPPED', why })
  assert.equal(code, 0, text)
})

test('the grafana check skipped for want of its binaries says why, and fails nothing', () => {
  const why = 'grafana-13.3.1 not in /cache: node scripts/grafana.mjs up fetches them'
  const { code, text, checks } = summaryOf({ ...GREEN, 'grafana.json': { status: 'skipped', why } })
  assert.deepEqual(checks['grafana on the real engine'], { status: 'SKIPPED', why })
  assert.equal(code, 0, text)
})

test('a failed grafana check fails the run', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'grafana.json': { status: 'failed', why: 'skyggn-overview Tools A: parse error' } })
  assert.deepEqual(checks['grafana on the real engine'], { status: 'FAILED', why: 'skyggn-overview Tools A: parse error' })
  assert.equal(code, 1, text)
})

test('the alloy check skipped for want of Alloy in the cache says why, shows as skipped and fails nothing', () => {
  const why = 'alloy-1.22.0 not in /cache: node scripts/grafana.mjs up --alloy fetches them'
  const { code, text, checks } = summaryOf({ ...GREEN, 'grafana-alloy.json': { status: 'skipped', why } })
  assert.deepEqual(checks['grafana through alloy'], { status: 'SKIPPED', why })
  assert.doesNotMatch(text, /PASSED +grafana through alloy/)
  assert.equal(code, 0, text)
})

test('the backdrop check on a build with no theme shows as skipped, says why and fails nothing; a failed one fails the run', () => {
  const why = 'Claude Code 2.1.318 has no theme, so the put-back is not proved on it: the session started'
  const skipped = summaryOf({ ...GREEN, 'backdrop.json': { status: 'skipped', why } })
  assert.deepEqual(skipped.checks['backdrop on the real engine'], { status: 'SKIPPED', why })
  assert.equal(skipped.code, 0, skipped.text)
  const failed = summaryOf({ ...GREEN, 'backdrop.json': { status: 'failed', why: 'the put-back at a start: the start put no theme back' } })
  assert.deepEqual(failed.checks['backdrop on the real engine'], { status: 'FAILED', why: 'the put-back at a start: the start put no theme back' })
  assert.match(failed.text, /^RESULT: FAIL$/m)
  assert.equal(failed.code, 1, failed.text)
})

test('a failed alloy check fails the run', () => {
  const why = 'the remote: 3 of 16 logs missing (outage-0, outage-1, outage-2)'
  const { code, text, checks } = summaryOf({ ...GREEN, 'grafana-alloy.json': { status: 'failed', why } })
  assert.deepEqual(checks['grafana through alloy'], { status: 'FAILED', why })
  assert.match(text, /^RESULT: FAIL$/m)
  assert.equal(code, 1, text)
})

test('a stage that failed before the summary fails the run', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'stages.tsv': 'engine\tpassed\tClaude Code 0.0.0\ntype-check\tfailed\tsee .ci/tsc.log\n' })
  assert.deepEqual(checks['type-check'], { status: 'FAILED', why: 'see .ci/tsc.log' })
  assert.equal(code, 1, text)
})

// scripts/ci.sh runs every spec file at once but the look's, then the look's by itself, since it holds
// itself to four minutes of wall clock and could miss them beside the others on time alone: one stage
// named `script specs`, one log holding both, failed if either part fails; each part loads the
// network guard, scripts/specs/no-network.mjs, through NODE_OPTIONS, before the caller's own. Its
// lines are run here against a stub `node` that writes what it was handed and its NODE_OPTIONS, in a
// folder of made-up spec files.
const CI_SH = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../ci.sh'), 'utf8')

function specsStage(restExit, lookExit, nodeOptions) {
  const lines = CI_SH.split('\n')
  const stageFn = lines.find(line => line.startsWith('stage() {'))
  const first = lines.findIndex(line => line.startsWith('SPECS_REST=0'))
  const last = lines.findIndex(line => line.includes("stage 'script specs' passed"))
  assert.ok(stageFn && first > 0 && last > first, 'ci.sh has the stage function and the script specs block')
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-specs-'))
  try {
    mkdirSync(join(dir, 'scripts/specs'), { recursive: true })
    mkdirSync(join(dir, '.ci'))
    mkdirSync(join(dir, 'bin'))
    for (const name of ['access', 'grafana', 'look', 'terminal']) writeFileSync(join(dir, `scripts/specs/${name}.spec.mjs`), '')
    writeFileSync(join(dir, 'bin/node'), `#!/bin/sh\necho "$*" >> calls.txt\necho "$NODE_OPTIONS" >> options.txt\necho "ran: $*"\ncase "$*" in *look.spec.mjs*) exit ${lookExit};; *) exit ${restExit};; esac\n`)
    chmodSync(join(dir, 'bin/node'), 0o755)
    const script = ['set -u', stageFn, ...lines.slice(first, last + 1)].join('\n')
    const env = callerEnv({ PATH: `${join(dir, 'bin')}:${process.env.PATH}` })
    if (nodeOptions === undefined) delete env.NODE_OPTIONS
    else env.NODE_OPTIONS = nodeOptions
    const run = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env })
    return {
      dir,
      options: readFileSync(join(dir, 'options.txt'), 'utf8').trim().split('\n').map(l => l.trim()),
      code: run.status,
      calls: readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n'),
      log: readFileSync(join(dir, '.ci/specs.log'), 'utf8'),
      stages: readFileSync(join(dir, '.ci/stages.tsv'), 'utf8'),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('ci.sh runs the look spec by itself after every other spec file, in one stage whose log holds both', () => {
  assert.doesNotMatch(CI_SH, /node --test 'scripts\/specs\/\*\.spec\.mjs'/)
  const { code, calls, log, stages } = specsStage(0, 0)
  assert.equal(code, 0)
  assert.deepEqual(calls, [
    '--test scripts/specs/access.spec.mjs scripts/specs/grafana.spec.mjs scripts/specs/terminal.spec.mjs',
    '--test scripts/specs/look.spec.mjs',
  ])
  assert.equal(log, `ran: ${calls[0]}\nran: ${calls[1]}\n`)
  assert.equal(stages, 'script specs\tpassed\t\n')
})

test('ci.sh runs both parts of the script specs with the network guard loaded first, and the caller\'s NODE_OPTIONS after it', () => {
  const guard = dir => `--import="${join(dir, 'scripts/specs/no-network.mjs')}"`
  const plain = specsStage(0, 0)
  assert.deepEqual(plain.options, [guard(plain.dir), guard(plain.dir)])
  const more = specsStage(0, 0, '--max-old-space-size=1200')
  assert.deepEqual(more.options, [`${guard(more.dir)} --max-old-space-size=1200`, `${guard(more.dir)} --max-old-space-size=1200`])
  // node reads a path with a space in NODE_OPTIONS only within its quotes
  assert.match(CI_SH, /^NO_NETWORK="--import=\\"\$PWD\/scripts\/specs\/no-network\.mjs\\" \$\{NODE_OPTIONS:-\}"$/m)
})

test('the script specs stage fails if either part fails, and the summary reads it as one failed stage', () => {
  for (const [rest, look] of [[1, 0], [0, 1], [1, 1]]) {
    const { calls, stages } = specsStage(rest, look)
    assert.equal(calls.length, 2, 'the look spec runs even when the others failed')
    assert.equal(stages, 'script specs\tfailed\tsee .ci/specs.log\n', `rest ${rest}, look ${look}`)
  }
  const { code, checks } = summaryOf({ ...GREEN, 'stages.tsv': `engine\tpassed\tClaude Code 0.0.0\n${specsStage(0, 1).stages}` })
  assert.deepEqual(checks['script specs'], { status: 'FAILED', why: 'see .ci/specs.log' })
  assert.equal(code, 1)
  assert.deepEqual(summaryOf({ ...GREEN, 'stages.tsv': `engine\tpassed\tClaude Code 0.0.0\n${specsStage(0, 0).stages}` }).checks['script specs'].status, 'PASSED')
})

// scripts/ci.sh runs each build's tests from a copy of the mod outside the repo, without the file that
// build cannot run (scripts/lib/builds.sh), and says what it left out as a skipped stage. Its block is
// run here, cut by its marker lines, in a made-up mod against a stub claude that answers --version from
// STUB_VERSION and, for `plugin test .`, notes where it ran and which tests it found, then prints counts.
const BUILDS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../lib/builds.sh'), 'utf8')
const STUB = `#!/bin/sh
[ "$1" = --version ] && { echo "$STUB_VERSION"; exit 0; }
{ echo "args $*"; echo "cwd $(pwd)"; echo "tests $(ls tests | tr '\\n' ' ')"; } >> "$STUB_LOG"
echo ' 3 pass'
echo ' 0 fail'
`
const MADE_UP_TESTS = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx']

function testsStage(version, ciText = CI_SH, { noTmp = false } = {}) {
  const lines = ciText.split('\n')
  const stageFn = lines.find(line => line.startsWith('stage() {'))
  const first = lines.indexOf('# ---- the tests, a build at a time ----')
  const last = lines.indexOf('# ---- end of the tests ----')
  assert.ok(stageFn && first > 0 && last > first, 'ci.sh has the stage function and the tests block between its marker lines')
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-tests-spec-'))
  const dir = join(top, 'mod')
  try {
    for (const d of ['.claude-plugin', 'hooks', 'types', 'tests', '.ci', 'scripts/lib']) mkdirSync(join(dir, d), { recursive: true })
    if (!noTmp) mkdirSync(join(top, 'tmp'))
    for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'hooks/register.tsx', 'types/index.d.ts', 'tests/harness.tsx']) writeFileSync(join(dir, f), '')
    for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
    writeFileSync(join(dir, 'scripts/lib/builds.sh'), BUILDS)
    writeFileSync(join(dir, '.ci/stages.tsv'), '')
    const stub = join(top, 'claude')
    writeFileSync(stub, STUB)
    chmodSync(stub, 0o755)
    const stubLog = join(top, 'stub.log')
    const script = ['set -u', stageFn, ...lines.slice(first, last + 1), 'tests_on "$CLAUDE" .ci/test.log'].join('\n')
    const run = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: callerEnv({ CLAUDE: stub, STUB_VERSION: version, STUB_LOG: stubLog, TMPDIR: join(top, 'tmp') }) })
    if (noTmp) return { code: run.status, stubRan: existsSync(stubLog), log: readFileSync(join(dir, '.ci/test.log'), 'utf8'), stages: readFileSync(join(dir, '.ci/stages.tsv'), 'utf8') }
    assert.ok(existsSync(stubLog), `the stub claude never ran a test: ${run.stdout}${run.stderr}`)
    const said = Object.fromEntries(readFileSync(stubLog, 'utf8').trim().split('\n').map(l => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1).trim()]))
    return {
      code: run.status,
      out: run.stdout,
      dir,
      said,
      ranIn: said.cwd,
      copyGone: !existsSync(said.cwd),
      tests: said.tests.split(' ').filter(f => f.endsWith('.test.tsx')),
      log: readFileSync(join(dir, '.ci/test.log'), 'utf8'),
      stages: readFileSync(join(dir, '.ci/stages.tsv'), 'utf8'),
      // the made-up mod after: none of its tests was taken out, and no copy was left in it
      left: readdirSync(join(dir, 'tests')).sort(),
      inside: readdirSync(dir).sort(),
    }
  } finally {
    rmSync(top, { recursive: true, force: true })
  }
}

test('ci.sh runs an older build\'s tests from a copy outside the repo without the theme tests, and says so as a skipped stage', () => {
  const r = testsStage('2.1.318 (Claude Code)')
  assert.equal(r.code, 0, r.out)
  assert.equal(r.said.args, 'plugin test .')
  assert.deepEqual(r.tests, ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop.test.tsx'])
  assert.equal(r.log, ' 3 pass\n 0 fail\n')
  assert.equal(r.stages, ['set', 'steps'].map(f => `tests left out on Claude Code 2.1.318\tskipped\ttests/backdrop-${f}.test.tsx left out: Claude Code 2.1.318 has no theme calls\n`).join(''))
  assert.equal(r.out, ['set', 'steps'].map(f => `[skipped] tests left out on Claude Code 2.1.318: tests/backdrop-${f}.test.tsx left out: Claude Code 2.1.318 has no theme calls\n`).join(''))
  assert.ok(!r.ranIn.startsWith(r.dir + '/'), `ran in ${r.ranIn}, inside the repo`)
  assert.ok(r.copyGone, `the copy ${r.ranIn} is still there`)
  assert.deepEqual(r.left, [...MADE_UP_TESTS, 'harness.tsx'])
  assert.deepEqual(r.inside, ['.ci', '.claude-plugin', 'hooks', 'package.json', 'scripts', 'tests', 'tsconfig.json', 'types'])
})

test('ci.sh leaves the older tests out on 2.1.330 and on a later build with a suffix', () => {
  for (const [version, said] of [['2.1.330 (Claude Code)', '2.1.330'], ['2.1.331-dev (Claude Code)', '2.1.331'], ['3.0.0 (Claude Code)', '3.0.0']]) {
    const r = testsStage(version)
    assert.equal(r.code, 0, r.out)
    assert.deepEqual(r.tests, ['alpha.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx'], version)
    assert.equal(r.stages, `tests left out on Claude Code ${said}\tskipped\ttests/backdrop-older.test.tsx left out: Claude Code ${said} has the theme calls\n`)
    assert.ok(r.copyGone)
  }
})

test('ci.sh reads a claude that prints no version as older, and its stage says so', () => {
  for (const version of ['', 'Claude Code 2.1.330']) {
    const r = testsStage(version)
    assert.deepEqual(r.tests, ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop.test.tsx'], `[${version}]`)
    assert.equal(r.stages, ['set', 'steps'].map(f => `tests left out on Claude Code of no version\tskipped\ttests/backdrop-${f}.test.tsx left out: claude printed no version, read as a build before 2.1.330\n`).join(''))
  }
})

test('both of ci.sh\'s test runs go through the gate', () => {
  assert.doesNotMatch(CI_SH, /"\$CLAUDE" plugin test \./)
  assert.doesNotMatch(CI_SH, /"\$ALT" plugin test \./)
  assert.match(CI_SH, /^tests_on "\$CLAUDE" \.ci\/test\.log$/m)
  assert.match(CI_SH, /^ {4}tests_on "\$ALT" \.ci\/test-alt\.log$/m)
})

test('a stage of tests left out reads as skipped with its why, never as passed or failed, and the run still passes', () => {
  const left = testsStage('2.1.318 (Claude Code)').stages
  const { code, text, checks } = summaryOf({ ...GREEN, 'stages.tsv': `${GREEN['stages.tsv']}${left}` })
  // A line for each file left out, both under the one stage's name.
  for (const f of ['set', 'steps']) assert.match(text, new RegExp(`^ {2}SKIPPED +tests left out on Claude Code 2\\.1\\.318: tests/backdrop-${f}\\.test\\.tsx left out: Claude Code 2\\.1\\.318 has no theme calls$`, 'm'))
  assert.equal(checks['tests left out on Claude Code 2.1.318'].status, 'SKIPPED')
  assert.doesNotMatch(text, /PASSED +tests left out/)
  assert.deepEqual(checks['all tests'], { status: 'PASSED', why: `${stepLines.length} passed, 0 failed` })
  assert.match(text, /^RESULT: PASS for what ran\. Everything listed as skipped is still unproven\.$/m)
  assert.equal(code, 0, text)
})

test('with no copy to run from, ci.sh runs nothing and its log holds no counts, so the tests check fails', () => {
  const r = testsStage('2.1.318 (Claude Code)', CI_SH, { noTmp: true })
  assert.equal(r.stubRan, false)
  assert.equal(r.log, 'no copy of the mod to run the tests from\n')
  assert.equal(r.stages, '')
  const { code, checks } = summaryOf({ ...GREEN, 'test.log': r.log })
  assert.deepEqual(checks['all tests'], { status: 'FAILED', why: '0 passed, 0 failed' })
  assert.equal(code, 1)
})

// ci.sh's tests block in a made-up mod, with a stub claude of its own version for each round, the rounds run as
// ci.sh runs them (`tests_on <claude> <log>` each). Each stub notes, a line a run: its version, where it ran, the
// copy's top level and its tests folder; it fails its tests when STUB_FAIL is set, and sleeps STUB_SLEEP first.
function roundsSetUp(versions) {
  const lines = CI_SH.split('\n')
  const stageFn = lines.find(line => line.startsWith('stage() {'))
  const first = lines.indexOf('# ---- the tests, a build at a time ----')
  const last = lines.indexOf('# ---- end of the tests ----')
  assert.ok(stageFn && first > 0 && last > first)
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-rounds-spec-'))
  const dir = join(top, 'mod')
  for (const d of ['.claude-plugin', 'hooks', 'types', 'tests', '.ci', 'scripts/lib']) mkdirSync(join(dir, d), { recursive: true })
  mkdirSync(join(top, 'tmp'))
  for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'hooks/register.tsx', 'types/index.d.ts', 'tests/harness.tsx', 'NOTES.md']) writeFileSync(join(dir, f), '')
  for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
  writeFileSync(join(dir, 'scripts/lib/builds.sh'), BUILDS)
  writeFileSync(join(dir, '.ci/stages.tsv'), '')
  const stubLog = join(top, 'stub.log')
  const stubs = versions.map((version, i) => {
    const stub = join(top, `claude-${i}`)
    writeFileSync(stub, `#!/bin/sh
[ "$1" = --version ] && { echo '${version}'; exit 0; }
echo "${version.split(' ')[0]}|$(pwd)|$(ls -A | tr '\\n' ' ')|$(ls -A tests | tr '\\n' ' ')" >> "${stubLog}"
[ -n "\${STUB_SLEEP-}" ] && sleep "$STUB_SLEEP"
if [ -n "\${STUB_FAIL-}" ]; then echo ' 2 pass'; echo ' 1 fail'; exit 1; fi
echo ' 3 pass'
echo ' 0 fail'
`)
    chmodSync(stub, 0o755)
    return stub
  })
  const script = calls => ['set -u', stageFn, ...lines.slice(first, last + 1), ...calls].join('\n')
  const runs = () => (existsSync(stubLog) ? readFileSync(stubLog, 'utf8').trim().split('\n').map(line => {
    const [version, cwd, copyTop, tests] = line.split('|')
    return { version, cwd, top: copyTop.trim().split(' '), tests: tests.trim().split(' ') }
  }) : [])
  return { top, dir, stubs, stubLog, script, runs, tmpLeft: () => readdirSync(join(top, 'tmp')), stages: () => readFileSync(join(dir, '.ci/stages.tsv'), 'utf8'), done: () => rmSync(top, { recursive: true, force: true }) }
}
const COPY_TOP = ['.claude-plugin', 'hooks', 'package.json', 'tests', 'tsconfig.json', 'types']
const OLDER_RUN = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop.test.tsx', 'harness.tsx']
const NEWER_RUN = ['alpha.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx', 'harness.tsx']

test('ci.sh\'s two rounds each read their own build\'s version, run from a whole copy of the mod, and leave no copy', () => {
  for (const [main, alt] of [['2.1.318', '2.1.330'], ['2.1.330', '2.1.318']]) {
    const r = roundsSetUp([`${main} (Claude Code)`, `${alt} (Claude Code)`])
    try {
      const run = spawnSync('bash', ['-c', r.script([`tests_on "${r.stubs[0]}" .ci/test.log`, `tests_on "${r.stubs[1]}" .ci/test-alt.log`])], { cwd: r.dir, encoding: 'utf8', env: callerEnv({ TMPDIR: join(r.top, 'tmp') }) })
      assert.equal(run.status, 0, run.stderr)
      const runs = r.runs()
      assert.deepEqual(runs.map(x => x.version), [main, alt])
      const listOf = v => (v === '2.1.318' ? OLDER_RUN : NEWER_RUN)
      const whysOf = v => (v === '2.1.318' ? ['set', 'steps'].map(f => `tests/backdrop-${f}.test.tsx left out: Claude Code ${v} has no theme calls`) : [`tests/backdrop-older.test.tsx left out: Claude Code ${v} has the theme calls`])
      for (const x of runs) {
        // The copy holds the whole mod a test needs, and its tests folder only the files this build runs.
        assert.deepEqual(x.top, COPY_TOP, x.version)
        assert.deepEqual(x.tests, listOf(x.version), x.version)
        assert.ok(!x.cwd.startsWith(`${r.dir}/`), x.cwd)
        assert.ok(!existsSync(x.cwd), `${x.cwd} is still there`)
      }
      assert.equal(r.stages(), [main, alt].flatMap(v => whysOf(v).map(why => `tests left out on Claude Code ${v}\tskipped\t${why}\n`)).join(''))
      assert.deepEqual(r.tmpLeft(), [])
      assert.deepEqual(readdirSync(join(r.dir, 'tests')).sort(), [...MADE_UP_TESTS, 'harness.tsx'].sort())
    } finally {
      r.done()
    }
  }
})

test('ci.sh runs a claude named by a path from the repo, and removes the copy after tests that fail', () => {
  const r = roundsSetUp(['2.1.318 (Claude Code)'])
  try {
    const relative = `../${r.stubs[0].slice(r.top.length + 1)}`
    const run = spawnSync('bash', ['-c', r.script([`tests_on "${relative}" .ci/test.log`])], { cwd: r.dir, encoding: 'utf8', env: callerEnv({ TMPDIR: join(r.top, 'tmp'), STUB_FAIL: '1' }) })
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(r.runs().map(x => x.version), ['2.1.318'])
    assert.equal(readFileSync(join(r.dir, '.ci/test.log'), 'utf8'), ' 2 pass\n 1 fail\n')
    assert.ok(!existsSync(r.runs()[0].cwd))
    assert.deepEqual(r.tmpLeft(), [])
  } finally {
    r.done()
  }
})

// The block run in a process group of its own, stopped by a signal while the stub's tests run.
async function stopped(signal) {
  const r = roundsSetUp(['2.1.318 (Claude Code)'])
  try {
    const child = spawn('bash', ['-c', r.script([`tests_on "${r.stubs[0]}" .ci/test.log`, 'echo after'])], { cwd: r.dir, detached: true, stdio: 'ignore', env: callerEnv({ TMPDIR: join(r.top, 'tmp'), STUB_SLEEP: '20' }) })
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    for (let i = 0; i < 200 && !existsSync(r.stubLog); i++) await new Promise(resolve => setTimeout(resolve, 50))
    // Reached: the tests run from a copy, which is there until the stop.
    assert.ok(existsSync(r.stubLog), 'the stub never ran')
    assert.equal(r.tmpLeft().length, 1)
    process.kill(-child.pid, signal)
    const end = await ended
    return { ...end, left: r.tmpLeft() }
  } finally {
    r.done()
  }
}

test('ci.sh removes the copy when it is stopped while the tests run, and stops', async () => {
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    const end = await stopped(signal)
    assert.deepEqual(end.left, [], signal)
    assert.equal(end.code, code, `${signal}: ${JSON.stringify(end)}`)
  }
})
