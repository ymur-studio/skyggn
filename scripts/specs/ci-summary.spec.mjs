// The summary script itself, run on a folder made up for each case: what each check comes to
// and how the run ends. Only a run of the script shows the exit code CI passes on. Then its library on made-up
// steps, ci.sh's spec stages, tests and parts on stubs, and ci.sh in lanes (the made-up tree in ci-stubs.mjs).
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { getPriority, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Script } from 'node:vm'

import { STEPS, surfacesOf } from '../../mod/hooks/scenarios.ts'
import { verdict } from '../lib/background.mjs'
import { codeOf } from '../lib/code.mjs'
import { proofClock, timed } from '../lib/grafana-check.mjs'
import { RUN_STAGES, agentsStage, classifySteps, parseTestLog, specSkips, summarize } from '../lib/summary.mjs'
import { COMMIT_LINES, ENGINE_LINES, LONG, MADE_UP_TESTS, NO_ALT, PART_FILES, ROOT, RUN_ONCE, SLOW_LINE, ciRun, overlaps, read, slowLeft } from './ci-stubs.mjs'
import { callerEnv } from './fakes.mjs'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../ci-summary.mjs')
const plain = STEPS.filter(s => s.needs === 'none')
const real = STEPS.filter(s => s.needs === 'real-agents')
const stepLines = plain.flatMap(s => surfacesOf(s).map(surface => `(pass) step ${s.id} [${surface}] [1.00ms]`))
const log = (lines, fail = 0) => [...lines, '', ` ${lines.length - fail} pass`, ` ${fail} fail`, ''].join('\n')
const approved = { name: 'mixed', status: 'passed', why: '' }
const drawn = (...more) => ({ status: 'ran', why: '', images: [approved, ...more] })

// What a run leaves when everything passed: a line for each stage every run writes, every none step on
// each of its surfaces, every real-agents step with a fake model, and one approved image.
const RUN_LINES = [
  'engine\tpassed\tClaude Code 0.0.0', 'validate\tpassed\t', 'outside access\tpassed\t2 call types, none new', 'inbound hooks\tpassed\t1 hooks, none new',
  'validate warnings\tpassed\t1 warnings, each on the known list', 'shaders\tpassed\t1 listed', 'type-check\tpassed\tthe types of Claude Code 0.0.0',
  'tests on a second engine\tskipped\tno second Claude Code build found: set SKYGGN_ALT_CLAUDE', 'go\tpassed\tgo1.26.0, 9 tests', 'script specs\tpassed\t',
  'slow specs\tpassed\t',
]
const GREEN = {
  'stages.tsv': `${RUN_LINES.join('\n')}\n`,
  'test.log': log(stepLines),
  'visual.json': drawn(),
  'terminal.json': { status: 'passed', why: 'captures match' },
  'background.json': { status: 'passed', why: 'shells and monitors' },
  'agents.json': { missing: '', proofs: Object.fromEntries(real.map(s => [s.id, { status: 'passed', why: 'seen' }])) },
  'workflows.json': { status: 'passed', why: '6 of 6 sessions, with a fake model: stopped and tried again' },
  'backdrop.json': { status: 'passed', why: 'the put-back at a start, and none with no option' },
  'install.json': { status: 'passed', why: '39 files, equal to mod/; no package manager asked; the foot says skyggn 0.0.0; in a network namespace with loopback alone' },
  'grafana.json': { status: 'passed', why: 'records joined; all panels answered' },
  'grafana-alloy.json': { status: 'passed', why: 'alloy runs; forwarding; an outage' },
}

// Runs the script on a folder holding `files`; one set to undefined is left out of it. Gives the
// exit code, all it printed, and what it said each check came to. `args` go before the folder; `script`
// runs another summary script in the place of the repo's.
function summaryOf(files, args = [], script = SCRIPT) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-summary-'))
  try {
    for (const [name, content] of Object.entries(files)) {
      if (content !== undefined) writeFileSync(join(dir, name), typeof content === 'string' ? content : JSON.stringify(content))
    }
    const run = spawnSync(process.execPath, [script, ...args, dir], { encoding: 'utf8' })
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
  assert.deepEqual(checks['install by name on the real engine'], { status: 'PASSED', why: '39 files, equal to mod/; no package manager asked; the foot says skyggn 0.0.0; in a network namespace with loopback alone' })
  assert.deepEqual(checks['grafana on the real engine'], { status: 'PASSED', why: 'records joined; all panels answered' })
  assert.deepEqual(checks['grafana through alloy'], { status: 'PASSED', why: 'alloy runs; forwarding; an outage' })
  assert.match(text, new RegExp(`^Validated: ${plain.length} of ${STEPS.length} steps$`, 'm'))
  assert.match(text, new RegExp(`^Validated with a fake model: ${real.length} of ${STEPS.length} steps`, 'm'))
  assert.match(text, /^RESULT: PASS for what ran/m)
  assert.equal(code, 0, text)
})

// The stack checks' records as the checks write them: each proof with its ms, and the run's seconds
// and afterMs beside. The summary reads status and why alone, so its lines are those of GREEN.
test('the stack checks\' records with each proof\'s time read as the same lines', () => {
  const recordOf = (names, extra = {}) => {
    let t = 0
    const proofs = {}
    const clock = proofClock(proofs, 0, () => t)
    for (const name of names) { t += 30_000; clock.record(name, { status: 'passed', why: name }) }
    return timed({ ...verdict(proofs), ...extra }, { began: 0, done: t + 9000, clock })
  }
  const grafana = recordOf(['records joined', 'all panels answered'])
  const alloy = recordOf(['alloy runs', 'forwarding', 'an outage'], { claude: '0.0.0' })
  assert.deepEqual(Object.keys(alloy).sort(), ['afterMs', 'claude', 'proofs', 'seconds', 'status', 'why'])
  assert.equal(alloy.proofs.forwarding.ms, 30_000)
  const { code, text, checks } = summaryOf({ ...GREEN, 'grafana.json': grafana, 'grafana-alloy.json': alloy })
  assert.deepEqual(checks['grafana on the real engine'], { status: 'PASSED', why: 'records joined; all panels answered' })
  assert.deepEqual(checks['grafana through alloy'], { status: 'PASSED', why: 'alloy runs; forwarding; an outage' })
  assert.doesNotMatch(text, /\bms\b|afterMs|30000/)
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
for (const [file, check] of [['terminal.json', 'real terminal'], ['visual.json', 'hologram images'], ['background.json', 'background tasks on the real engine'], ['workflows.json', 'workflows on the real engine'], ['backdrop.json', 'backdrop on the real engine'], ['install.json', 'install by name on the real engine'], ['grafana.json', 'grafana on the real engine'], ['grafana-alloy.json', 'grafana through alloy']]) {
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
  const { code, text, checks } = summaryOf({ ...GREEN, 'terminal.json': { status: 'skipped', why }, 'background.json': { status: 'skipped', why }, 'agents.json': { missing: why, proofs: {} }, 'workflows.json': { status: 'skipped', why }, 'backdrop.json': { status: 'skipped', why }, 'install.json': { status: 'skipped', why }, 'grafana.json': { status: 'skipped', why }, 'grafana-alloy.json': { status: 'skipped', why } })
  for (const check of ['real terminal', 'background tasks on the real engine', 'agents on the real engine', 'workflows on the real engine', 'backdrop on the real engine', 'install by name on the real engine', 'grafana on the real engine', 'grafana through alloy']) assert.deepEqual(checks[check], { status: 'SKIPPED', why })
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

test('the install check without tmux, git or pgrep shows as skipped and fails nothing, never as passed; a failed one fails the run', () => {
  for (const why of ['tmux is not installed', 'git is not installed', 'pgrep is not installed']) {
    const skipped = summaryOf({ ...GREEN, 'install.json': { status: 'skipped', why } })
    assert.deepEqual(skipped.checks['install by name on the real engine'], { status: 'SKIPPED', why })
    assert.doesNotMatch(skipped.text, /PASSED +install by name/)
    assert.equal(skipped.code, 0, skipped.text)
  }
  const why = 'a package manager was asked: npm ci --omit=dev'
  const failed = summaryOf({ ...GREEN, 'install.json': { status: 'failed', why } })
  assert.deepEqual(failed.checks['install by name on the real engine'], { status: 'FAILED', why })
  assert.match(failed.text, /^RESULT: FAIL$/m)
  assert.equal(failed.code, 1, failed.text)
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

test('a line every run writes that is missing reads as failed, did not run, and fails the run', () => {
  assert.deepEqual(RUN_LINES.map(l => l.split('\t')[0]), RUN_STAGES)
  for (const name of RUN_STAGES) {
    const lines = RUN_LINES.filter(l => !l.startsWith(`${name}\t`))
    const { code, text, checks } = summaryOf({ ...GREEN, 'stages.tsv': `${lines.join('\n')}\n` })
    assert.equal(code, 1, `${name}: ${text}`)
    assert.deepEqual(checks[name], { status: 'FAILED', why: 'did not run' }, name)
    assert.match(text, /^RESULT: FAIL$/m, name)
  }
  // a lane that ended early: its own failed line, and the lines it never wrote, go and those after it
  const early = RUN_LINES.slice(0, RUN_LINES.findIndex(l => l.startsWith('go\t')))
  const ended = summaryOf({ ...GREEN, 'stages.tsv': `${[...early, 'the tests lane\tfailed\tit ended with exit 137 before its last step: see .ci/lane.tests.log'].join('\n')}\n` })
  assert.equal(ended.code, 1, ended.text)
  for (const name of ['go', 'script specs', 'slow specs']) assert.deepEqual(ended.checks[name], { status: 'FAILED', why: 'did not run' }, name)
  // planted: the summary reads the lines written alone, and a run that lost its go and specs lines passes
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-summary-planted-'))
  try {
    const text = readFileSync(SCRIPT, 'utf8')
    const fill = 'const stages = withRequired(written, RUN_STAGES)'
    assert.ok(text.includes(fill))
    const planted = join(dir, 'ci-summary.mjs')
    writeFileSync(planted, text.replace(fill, 'const stages = written')
      .replace("'../mod/hooks/scenarios.ts'", JSON.stringify(pathToFileURL(join(HERE, '../../mod/hooks/scenarios.ts')).href))
      .replace("'./lib/summary.mjs'", JSON.stringify(pathToFileURL(join(HERE, '../lib/summary.mjs')).href)))
    const lost = summaryOf({ ...GREEN, 'stages.tsv': `${early.join('\n')}\n` }, [], planted)
    assert.equal(lost.code, 0, lost.text)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a stage that failed before the summary fails the run', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'stages.tsv': 'engine\tpassed\tClaude Code 0.0.0\ntype-check\tfailed\tsee .ci/tsc.log\n' })
  assert.deepEqual(checks['type-check'], { status: 'FAILED', why: 'see .ci/tsc.log' })
  assert.equal(code, 1, text)
})

// The summary's library (scripts/lib/summary.mjs) on made-up steps: how a test log reads, and what each
// step and the run come to.
const surfaces = s => s.surfaces ?? ['terminal', 'desktop']
const noneStep = { id: 'a', needs: 'none' }
const eyesStep = { id: 'b', needs: 'human-eyes', why: 'look' }
const realStep = { id: 'c', needs: 'real-agents', why: 'tokens' }
const passed = new Map([['step a [terminal]', 'pass'], ['step a [desktop]', 'pass']])

test('reads pass and fail lines and the totals', () => {
  const { results, totals } = parseTestLog('(pass) step a [terminal] [12.5ms]\n(fail) step b [desktop] [3ms]\n\n 4 pass\n 1 fail\n')
  assert.equal(results.get('step a [terminal]'), 'pass')
  assert.equal(results.get('step b [desktop]'), 'fail')
  assert.deepEqual(totals, { pass: 4, fail: 1 })
})

test('a step passes only if it passed on every surface', () => {
  const [one] = classifySteps([noneStep], surfaces, new Map([['step a [terminal]', 'pass'], ['step a [desktop]', 'fail']]))
  assert.equal(one.status, 'failed')
})

test('a none step with no result is a failure, never a pass or a skip', () => {
  const [one] = classifySteps([noneStep], surfaces, new Map())
  assert.equal(one.status, 'failed')
  assert.match(one.why, /no test result/)
})

test('human and real steps are skipped with their reason, even if a test by that name passed', () => {
  const steps = classifySteps([eyesStep, realStep], surfaces, new Map([['step b [terminal]', 'pass'], ['step b [desktop]', 'pass']]))
  assert.deepEqual(steps.map(s => s.status), ['skipped', 'skipped'])
  assert.deepEqual(steps.map(s => s.why), ['look', 'tokens'])
})

test('the summary counts a skip as neither validated nor failed', () => {
  const steps = classifySteps([noneStep, eyesStep, realStep], surfaces, passed)
  const { ok, text } = summarize({ steps, stages: [{ name: 'validate', status: 'passed', why: '' }], images: [] })
  assert.equal(ok, true)
  assert.match(text, /Validated: 1 of 3 steps/)
  assert.match(text, /Skipped: 2 steps\. A skipped step is not a pass\./)
  assert.match(text, /– b \[human-eyes\]: look/)
  assert.match(text, /– c \[real-agents\]: tokens/)
})

test('a failed stage or image fails the run', () => {
  const steps = classifySteps([noneStep], surfaces, passed)
  assert.equal(summarize({ steps, stages: [{ name: 'x', status: 'failed', why: '' }], images: [] }).ok, false)
  assert.equal(summarize({ steps, stages: [], images: [{ name: 'i', status: 'failed', why: 'differs' }] }).ok, false)
})

test('a real-agents step proved with a fake model is reported apart, never as plainly validated', () => {
  const proofs = { c: { status: 'passed', why: 'stopped' } }
  const steps = classifySteps([noneStep, realStep], surfaces, passed, proofs)
  assert.equal(steps[1].status, 'fake-model')
  const { ok, text } = summarize({ steps, stages: [], images: [] })
  assert.equal(ok, true)
  assert.match(text, /Validated: 1 of 2 steps/)
  assert.match(text, /Validated with a fake model: 1 of 2 steps/)
  assert.match(text, /Not proof of how a real model behaves/)
})

test('a failed fake model check fails the step', () => {
  const [one] = classifySteps([realStep], surfaces, new Map(), { c: { status: 'failed', why: 'kept working' } })
  assert.equal(one.status, 'failed')
  assert.equal(summarize({ steps: [one], stages: [], images: [] }).ok, false)
})

test('a proof cannot speak for a step that is not a real-agents step', () => {
  const [one] = classifySteps([eyesStep], surfaces, new Map(), { b: { status: 'passed', why: 'x' } })
  assert.equal(one.status, 'skipped')
})

test('with no proof, a real-agents step stays skipped with its reason', () => {
  const [one] = classifySteps([realStep], surfaces, new Map(), {})
  assert.deepEqual([one.status, one.why], ['skipped', 'tokens'])
})

test('an agent check that left no file at all failed, and fails the run', () => {
  const stage = agentsStage(undefined)
  assert.deepEqual(stage, { name: 'agents on the real engine', status: 'failed', why: 'did not run' })
  assert.equal(summarize({ steps: classifySteps([realStep], surfaces, new Map()), stages: [stage], images: [] }).ok, false)
})

test('an agent check that was left out is skipped with its reason, and one that ran counts its proofs', () => {
  const left = agentsStage({ missing: 'left out with SKYGGN_SKIP_TERMINAL=1', proofs: {} })
  assert.deepEqual([left.status, left.why], ['skipped', 'left out with SKYGGN_SKIP_TERMINAL=1'])
  const proved = { status: 'passed', why: 'stopped' }
  const unreached = { status: 'failed', why: 'its session broke before it ran: no prompt' }
  assert.deepEqual(agentsStage({ missing: '', proofs: { c: proved, d: proved } }).status, 'passed')
  const broken = agentsStage({ missing: '', proofs: { c: proved, d: unreached } })
  assert.deepEqual([broken.status, broken.why], ['failed', '1 of 2 steps, with a fake model'])
  assert.equal(agentsStage({ missing: '', proofs: {} }).status, 'failed')
})


// The commit part, scripts/ci/commit.sh, runs every spec file directly under scripts/specs in one
// `node --test`, the look spec among them, and the slow part, scripts/ci/slow.sh, every spec under
// scripts/specs/slow/ in another, one file at a time: each through spec_run (scripts/ci/lib.sh), the shell
// expanding the folder's glob: one stage each, one log each, failed when node fails; the run loads the
// network guard, scripts/specs/no-network.mjs, then scripts/specs/blocking-output.mjs, through NODE_OPTIONS,
// before the caller's own;
// SKYGGN_CI_SPEC_FILES, a whole number of 1 or more, is node's --test-concurrency for the commit part. The
// part file's spec_run line is run here, with scripts/ci/lib.sh sourced, against a stub `node` that writes
// what it was handed, its NODE_OPTIONS and its SKYGGN_SPEC_HELD_OFFSETS, in a folder of made-up spec files
// beside a helper that is no spec; `extra` is the run's env.
const HERE = dirname(fileURLToPath(import.meta.url))
const CI_SH = readFileSync(join(HERE, '../ci.sh'), 'utf8')
const LIB_SH = readFileSync(join(HERE, '../ci/lib.sh'), 'utf8')
const PART_SH = { commit: readFileSync(join(HERE, '../ci/commit.sh'), 'utf8'), slow: readFileSync(join(HERE, '../ci/slow.sh'), 'utf8') }
const TESTS_SH = readFileSync(join(HERE, '../ci/tests.sh'), 'utf8')
const LOG = { commit: '.ci/specs.log', slow: '.ci/slow-specs.log' }

function specsStage(exit, nodeOptions, extra = {}, part = 'commit') {
  const runs = PART_SH[part].split('\n').filter(line => line.startsWith('spec_run '))
  assert.equal(runs.length, 1, `scripts/ci/${part}.sh runs its specs in one spec_run line at its top level`)
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-specs-'))
  try {
    mkdirSync(join(dir, 'scripts/specs/slow'), { recursive: true })
    mkdirSync(join(dir, 'scripts/ci'), { recursive: true })
    mkdirSync(join(dir, 'scripts/lib'), { recursive: true })
    mkdirSync(join(dir, '.ci'))
    mkdirSync(join(dir, 'bin'))
    for (const name of ['access', 'grafana', 'look', 'terminal']) writeFileSync(join(dir, `scripts/specs/${name}.spec.mjs`), '')
    for (const name of ['ci-builds', 'doctor-children']) writeFileSync(join(dir, `scripts/specs/slow/${name}.spec.mjs`), '')
    writeFileSync(join(dir, 'scripts/specs/fakes.mjs'), '')
    writeFileSync(join(dir, 'scripts/specs/slow/helper.mjs'), '')
    writeFileSync(join(dir, 'scripts/ci/lib.sh'), LIB_SH)
    writeFileSync(join(dir, 'scripts/lib/builds.sh'), BUILDS)
    writeFileSync(join(dir, 'bin/node'), `#!/bin/sh\necho "$*" >> calls.txt\necho "$NODE_OPTIONS" >> options.txt\necho "\${SKYGGN_SPEC_HELD_OFFSETS-none}" >> held.txt\necho "ran: $*"\nexit ${exit}\n`)
    chmodSync(join(dir, 'bin/node'), 0o755)
    const script = ['set -u', '. scripts/ci/lib.sh', runs[0]].join('\n')
    const env = callerEnv({ PATH: `${join(dir, 'bin')}:${process.env.PATH}`, SKYGGN_CI_SPEC_FILES: undefined, SKYGGN_CI_HELD_OFFSETS: undefined, SKYGGN_CI_GRAFANA_OFFSET: undefined, SKYGGN_CI_ALLOY_OFFSET: undefined, ...extra })
    if (nodeOptions === undefined) delete env.NODE_OPTIONS
    else env.NODE_OPTIONS = nodeOptions
    const run = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env, timeout: 30_000 })
    const kept = f => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : undefined)
    return {
      dir,
      options: kept('options.txt')?.trim().split('\n').map(l => l.trim()),
      held: kept('held.txt')?.trim().split('\n'),
      code: run.status,
      out: run.stdout,
      calls: kept('calls.txt')?.trim().split('\n'),
      log: kept(LOG[part]),
      stages: kept('.ci/stages.tsv'),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// how spec_run starts node's test runner: with a time limit for each file, and an end though a file's child still runs
const NODE_TEST = '--test --test-timeout=600000 --test-force-exit'
// what it loads into each node program, in this order; node reads a path with a space in NODE_OPTIONS only within its quotes
const PRELOADS = ['no-network', 'blocking-output'].map(name => `scripts/specs/${name}.mjs`)
const preloadsOf = dir => PRELOADS.map(file => `--import="${join(dir, file)}"`).join(' ')
const COMMIT_FILES = 'scripts/specs/access.spec.mjs scripts/specs/grafana.spec.mjs scripts/specs/look.spec.mjs scripts/specs/terminal.spec.mjs'
const SLOW_FILES = 'scripts/specs/slow/ci-builds.spec.mjs scripts/specs/slow/doctor-children.spec.mjs'

test('ci.sh runs every spec file, the look spec among them, in one node --test whose log is the stage\'s', () => {
  const { code, calls, log, stages } = specsStage(0)
  assert.equal(code, 0)
  // the files directly under scripts/specs alone, as the shell expands the glob: neither the helper nor a
  // file in slow/
  assert.deepEqual(calls, [`${NODE_TEST} ${COMMIT_FILES}`])
  assert.equal(log, `ran: ${calls[0]}\n`)
  assert.equal(stages, 'script specs\tpassed\t\n')
})

test('the slow part runs every spec under scripts/specs/slow/ alone, one file at a time, in one node --test with the network guard first, whatever SKYGGN_CI_SPEC_FILES says', () => {
  for (const value of [undefined, '', '4', 'four']) {
    const r = specsStage(0, '--max-old-space-size=1200', { SKYGGN_CI_SPEC_FILES: value }, 'slow')
    const said = JSON.stringify(value)
    assert.equal(r.code, 0, said)
    assert.deepEqual(r.calls, [`--test-concurrency=1 ${NODE_TEST} ${SLOW_FILES}`], said)
    assert.deepEqual(r.options, [`${preloadsOf(r.dir)} --max-old-space-size=1200`], said)
    assert.deepEqual(r.held, ['12000,13000'], said)
    assert.equal(r.log, `ran: ${r.calls[0]}\n`, said)
    assert.equal(r.stages, 'slow specs\tpassed\t\n', said)
  }
  for (const exit of [1, 2]) assert.equal(specsStage(exit, undefined, {}, 'slow').stages, 'slow specs\tfailed\tsee .ci/slow-specs.log\n', `exit ${exit}`)
  const { code, checks } = summaryOf({ 'stages.tsv': specsStage(1, undefined, {}, 'slow').stages }, ['--part', 'slow'])
  assert.deepEqual(checks['slow specs'], { status: 'FAILED', why: 'see .ci/slow-specs.log' })
  assert.equal(code, 1)
})

test('ci.sh runs the script specs with the network guard loaded first, then what has their reports written whole, and the caller\'s NODE_OPTIONS after both', () => {
  const plain = specsStage(0)
  assert.deepEqual(plain.options, [preloadsOf(plain.dir)])
  const more = specsStage(0, '--max-old-space-size=1200')
  assert.deepEqual(more.options, [`${preloadsOf(more.dir)} --max-old-space-size=1200`])
})

test('each report of a spec file reaches the run\'s log, however many it has, a failing last test\'s name and message among them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-reports-'))
  try {
    for (const d of ['scripts/specs', 'scripts/ci', 'scripts/lib', '.ci']) mkdirSync(join(dir, d), { recursive: true })
    for (const file of [...PRELOADS, 'scripts/ci/lib.sh', 'scripts/lib/builds.sh']) writeFileSync(join(dir, file), read(file))
    // far more than a pipe holds, from each of two files at once; the last test of b fails
    const [names, tests] = [['a', 'b'], 500]
    const text = name => `import { test } from 'node:test'
for (let n = 1; n <= ${tests}; n++) test(\`${name} \${n} \${'made up '.repeat(40)}\`, () => { if ('${name}' === 'b' && n === ${tests}) throw new Error('the last of b') })
`
    for (const name of names) writeFileSync(join(dir, `scripts/specs/${name}.spec.mjs`), text(name))
    const run = spawnSync('bash', ['-c', "set -u\n. scripts/ci/lib.sh\nspec_run 'script specs' 'scripts/specs/*.spec.mjs' .ci/specs.log 2"], { cwd: dir, encoding: 'utf8', env: callerEnv({ NODE_OPTIONS: undefined, NODE_TEST_CONTEXT: undefined }), timeout: 60_000, killSignal: 'SIGKILL' })
    assert.equal(run.status, 0, run.stderr)
    const said = readFileSync(join(dir, '.ci/specs.log'), 'utf8')
    for (const name of names) assert.equal(said.match(new RegExp(`^(?:not )?ok \\d+ - ${name} \\d+ `, 'gm'))?.length, tests, name)
    assert.match(said, new RegExp(`^not ok \\d+ - b ${tests} `, 'm'))
    assert.match(said, /the last of b/)
    assert.equal(readFileSync(join(dir, '.ci/stages.tsv'), 'utf8'), 'script specs\tfailed\tsee .ci/specs.log\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('only a spec file\'s own process waits for its output to be read: a program it starts, which inherits NODE_OPTIONS, keeps node\'s own way', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-blocking-'))
  try {
    // loaded before it: what is asked of each stream's handle, in place of the asking
    writeFileSync(join(dir, 'heard.mjs'), "globalThis.heard = []\nfor (const name of ['stdout', 'stderr']) process[name]._handle.setBlocking = on => heard.push([name, on])\n")
    const heardBy = name => {
      writeFileSync(join(dir, name), 'console.log(JSON.stringify(heard))\n')
      const run = spawnSync(process.execPath, [`--import=${pathToFileURL(join(dir, 'heard.mjs')).href}`, `--import=${pathToFileURL(join(ROOT, PRELOADS[1])).href}`, name], { cwd: dir, encoding: 'utf8', env: callerEnv({ NODE_OPTIONS: undefined }), timeout: 30_000 })
      assert.equal(run.status, 0, run.stderr)
      return JSON.parse(run.stdout)
    }
    assert.deepEqual(heardBy('made-up.spec.mjs'), [['stdout', true], ['stderr', true]])
    assert.deepEqual(heardBy('made-up.mjs'), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the script specs stage fails when node fails, and the summary reads it as one failed stage', () => {
  for (const exit of [1, 2]) {
    const { calls, stages } = specsStage(exit)
    assert.equal(calls.length, 1, `exit ${exit}`)
    assert.equal(stages, 'script specs\tfailed\tsee .ci/specs.log\n', `exit ${exit}`)
  }
  const { code, checks } = summaryOf({ ...GREEN, 'stages.tsv': `engine\tpassed\tClaude Code 0.0.0\n${specsStage(1).stages}` })
  assert.deepEqual(checks['script specs'], { status: 'FAILED', why: 'see .ci/specs.log' })
  assert.equal(code, 1)
  assert.deepEqual(summaryOf({ ...GREEN, 'stages.tsv': `engine\tpassed\tClaude Code 0.0.0\n${specsStage(0).stages}` }).checks['script specs'].status, 'PASSED')
})

test('SKYGGN_CI_SPEC_FILES, unset or empty, leaves node its own default; a whole number of 1 or more is how many spec files run side by side', () => {
  for (const value of [undefined, '']) {
    const r = specsStage(0, undefined, { SKYGGN_CI_SPEC_FILES: value })
    assert.deepEqual(r.calls, [`${NODE_TEST} ${COMMIT_FILES}`], `${JSON.stringify(value)}`)
    assert.equal(r.stages, 'script specs\tpassed\t\n')
    // the stack checks' offsets of a run in lanes, held off by the specs' own stacks
    assert.deepEqual(r.held, ['12000,13000'])
  }
  assert.deepEqual(specsStage(0, undefined, { SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' }).held, ['12000,13000,14000,15000'])
  assert.deepEqual(specsStage(0, undefined, { SKYGGN_CI_GRAFANA_OFFSET: '14000', SKYGGN_CI_ALLOY_OFFSET: '15000' }).held, ['14000,15000'])
  for (const value of ['1', '4', '12']) {
    const r = specsStage(0, undefined, { SKYGGN_CI_SPEC_FILES: value })
    assert.deepEqual(r.calls, [`--test-concurrency=${value} ${NODE_TEST} ${COMMIT_FILES}`], value)
    assert.equal(r.stages, 'script specs\tpassed\t\n', value)
    assert.equal(r.log, `ran: ${r.calls[0]}\n`, value)
  }
  // a whole number written with leading zeros is that number
  for (const [value, n] of [['04', '4'], ['010', '10']]) assert.deepEqual(specsStage(0, undefined, { SKYGGN_CI_SPEC_FILES: value }).calls, [`--test-concurrency=${n} ${NODE_TEST} ${COMMIT_FILES}`], value)
  // set, the specs still fail the stage when node fails
  assert.equal(specsStage(1, undefined, { SKYGGN_CI_SPEC_FILES: '4' }).stages, 'script specs\tfailed\tsee .ci/specs.log\n')
})

// What a spec's text has from its first test on, read by node inside a class's static block, where an await outside a
// function is a syntax error. The message of the first such error, or undefined.
function lateAwait(text) {
  const first = [...codeOf(text, true).matchAll(/^[^\s)}\]](?:.|\n(?![^\s)}\]]))*/gm)].find(m => /(?<![.\w])test\(/.test(m[0]))
  const rest = text.slice(first?.index ?? text.length).replace(/^export /gm, '').replaceAll('import.meta', 'Object')
  try { new Script(`class S { static {\n${rest}\n} }`) } catch (e) { return e.message }
}
test('no spec awaits at its top level after its first test: --test-force-exit would end the file there, and the tests after it would be lost unseen', () => {
  const files = ['scripts/specs', 'scripts/specs/slow'].flatMap(d => readdirSync(join(ROOT, d)).filter(f => f.endsWith('.spec.mjs')).map(f => `${d}/${f}`))
  assert.deepEqual(files.map(f => [f, lateAwait(read(f))]).filter(([, said]) => said), [])
  const one = "test('a', async () => { await 1 })\n"
  assert.equal(lateAwait(`await 1\n${one}${one}`), undefined)
  assert.ok(lateAwait(`${one}const b = await 1\n${one}`))
})

test('any other SKYGGN_CI_SPEC_FILES fails the script specs stage in one line that names the setting, and starts no spec', () => {
  const said = 'SKYGGN_CI_SPEC_FILES takes a whole number, 1 or more'
  for (const value of ['0', '00', '-1', '2.5', 'four', ' 4', '4 ', '4\t2', 'four\n']) {
    const r = specsStage(0, undefined, { SKYGGN_CI_SPEC_FILES: value })
    const shown = JSON.stringify(value)
    assert.equal(r.code, 0, shown)
    assert.equal(r.calls, undefined, `${shown}: node ran`)
    assert.equal(r.log, undefined, shown)
    assert.equal(r.stages, `script specs\tfailed\t${said}\n`, shown)
    assert.equal(r.out, `[failed] script specs: ${said}\n`, shown)
  }
  const { code, checks } = summaryOf({ ...GREEN, 'stages.tsv': `engine\tpassed\tClaude Code 0.0.0\n${specsStage(0, undefined, { SKYGGN_CI_SPEC_FILES: 'four' }).stages}` })
  assert.deepEqual(checks['script specs'], { status: 'FAILED', why: said })
  assert.equal(code, 1)
})

// scripts/ci.sh runs each build's tests from a copy of the mod outside the repo, without the file that
// build cannot run (scripts/lib/builds.sh), and says what it left out as a skipped stage. Its block, between
// its marker lines in scripts/ci/lib.sh, is run here with lib.sh sourced whole, in a made-up mod against a
// stub claude that answers --version from
// STUB_VERSION and, for `plugin test .`, notes where it ran, which tests it found and the config folder it
// was handed with what that held, then prints counts. The caller's own config is a made-up folder.
const BUILDS = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../lib/builds.sh'), 'utf8')
const STUB = `#!/bin/sh
[ "$1" = --version ] && { echo "$STUB_VERSION"; exit 0; }
{ echo "args $*"; echo "cwd $(pwd)"; echo "tests $(ls tests | tr '\\n' ' ')"; echo "config \${CLAUDE_CONFIG_DIR-}"; echo "configholds [$(ls -A "\${CLAUDE_CONFIG_DIR:-/nonexistent}" 2> /dev/null | tr '\\n' ' ')]"; } >> "$STUB_LOG"
echo ' 3 pass'
echo ' 0 fail'
`

// lib.sh holds the stage function at its top level, and tests_on between the marker lines
function libChecked(libText) {
  const lines = libText.split('\n')
  const first = lines.indexOf('# ---- the tests, a build at a time ----')
  const last = lines.indexOf('# ---- end of the tests ----')
  assert.ok(lines.some(line => line.startsWith('stage() {')) && first > 0 && last > first, 'lib.sh has the stage function and the tests block between its marker lines')
  assert.ok(lines.slice(first, last).some(line => line.startsWith('tests_on() {')), 'tests_on stands between the marker lines')
  return libText
}

function testsStage(version, libText = LIB_SH, { noTmp = false } = {}) {
  libChecked(libText)
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-tests-spec-'))
  const dir = join(top, 'mod')
  try {
    for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests', '.ci', 'scripts/lib', 'scripts/ci']) mkdirSync(join(dir, d), { recursive: true })
    if (!noTmp) mkdirSync(join(top, 'tmp'))
    writeFileSync(join(dir, 'scripts/ci/lib.sh'), libText)
    for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/harness.tsx']) writeFileSync(join(dir, f), '')
    for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
    writeFileSync(join(dir, 'scripts/lib/builds.sh'), BUILDS)
    writeFileSync(join(dir, '.ci/stages.tsv'), '')
    const stub = join(top, 'claude')
    writeFileSync(stub, STUB)
    chmodSync(stub, 0o755)
    const stubLog = join(top, 'stub.log')
    // callerEnv leaves the caller's config out: one is put back, to show the tests never take it
    const callersConfig = join(top, 'callers-config')
    mkdirSync(callersConfig)
    writeFileSync(join(callersConfig, 'settings.json'), '{}')
    const script = ['set -u', '. scripts/ci/lib.sh', 'tests_on "$CLAUDE" .ci/test.log'].join('\n')
    const run = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8', env: { ...callerEnv({ CLAUDE: stub, STUB_VERSION: version, STUB_LOG: stubLog, TMPDIR: join(top, 'tmp') }), CLAUDE_CONFIG_DIR: callersConfig }, timeout: 60_000, killSignal: 'SIGKILL' })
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
      callersConfig,
      config: said.config,
      configHeld: said.configholds,
      configGone: !existsSync(said.config),
      tmpLeft: readdirSync(join(top, 'tmp')),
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
  assert.deepEqual(r.inside, ['.ci', '.claude-plugin', 'mod', 'package.json', 'scripts', 'tests', 'tsconfig.json'])
})

test('ci.sh runs each build\'s tests with a throwaway config beside the copy, never the caller\'s, and removes it with the copy', () => {
  for (const version of ['2.1.318 (Claude Code)', '2.1.330 (Claude Code)']) {
    const r = testsStage(version)
    assert.equal(r.code, 0, r.out)
    assert.ok(r.config, `${version}: plugin test ran with no CLAUDE_CONFIG_DIR`)
    assert.notEqual(r.config, r.callersConfig, version)
    assert.equal(dirname(r.config), dirname(r.ranIn), `${version}: the config ${r.config} is not beside the copy ${r.ranIn}`)
    assert.ok(!r.config.startsWith(`${r.dir}/`), `${version}: the config ${r.config} is inside the repo`)
    assert.equal(r.configHeld, '[]', `${version}: the config held ${r.configHeld} at the start`)
    assert.ok(r.configGone, `${version}: the config ${r.config} is still there`)
    assert.deepEqual(r.tmpLeft, [], version)
  }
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

test('both of ci.sh\'s test runs go through the gate, each under the heavy lock', () => {
  for (const text of [CI_SH, ...PART_FILES.map(f => readFileSync(join(HERE, '../..', f), 'utf8'))]) {
    assert.doesNotMatch(text, /"\$CLAUDE" plugin test \./)
    assert.doesNotMatch(text, /"\$ALT" plugin test \./)
  }
  assert.match(TESTS_SH, /^held heavy tests_on "\$CLAUDE" \.ci\/test\.log$/m)
  assert.match(TESTS_SH, /^ {4}held heavy tests_on "\$ALT" \.ci\/test-alt\.log$/m)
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
  const r = testsStage('2.1.318 (Claude Code)', LIB_SH, { noTmp: true })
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
  libChecked(LIB_SH)
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-rounds-spec-'))
  const dir = join(top, 'mod')
  for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests', '.ci', 'scripts/lib', 'scripts/ci']) mkdirSync(join(dir, d), { recursive: true })
  mkdirSync(join(top, 'tmp'))
  writeFileSync(join(dir, 'scripts/ci/lib.sh'), LIB_SH)
  for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/harness.tsx', 'NOTES.md']) writeFileSync(join(dir, f), '')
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
  const script = calls => ['set -u', '. scripts/ci/lib.sh', ...calls].join('\n')
  const runs = () => (existsSync(stubLog) ? readFileSync(stubLog, 'utf8').trim().split('\n').map(line => {
    const [version, cwd, copyTop, tests] = line.split('|')
    return { version, cwd, top: copyTop.trim().split(' '), tests: tests.trim().split(' ') }
  }) : [])
  return { top, dir, stubs, stubLog, script, runs, tmpLeft: () => readdirSync(join(top, 'tmp')), stages: () => readFileSync(join(dir, '.ci/stages.tsv'), 'utf8'), done: () => rmSync(top, { recursive: true, force: true }) }
}
const COPY_TOP = ['.claude-plugin', 'mod', 'package.json', 'tests', 'tsconfig.json']
const OLDER_RUN = ['alpha.test.tsx', 'backdrop-older.test.tsx', 'backdrop.test.tsx', 'harness.tsx']
const NEWER_RUN = ['alpha.test.tsx', 'backdrop-set.test.tsx', 'backdrop-steps.test.tsx', 'backdrop.test.tsx', 'harness.tsx']

test('ci.sh\'s two rounds each read their own build\'s version, run from a whole copy of the mod, and leave no copy', () => {
  for (const [main, alt] of [['2.1.318', '2.1.330'], ['2.1.330', '2.1.318']]) {
    const r = roundsSetUp([`${main} (Claude Code)`, `${alt} (Claude Code)`])
    try {
      const run = spawnSync('bash', ['-c', r.script([`tests_on "${r.stubs[0]}" .ci/test.log`, `tests_on "${r.stubs[1]}" .ci/test-alt.log`])], { cwd: r.dir, encoding: 'utf8', env: callerEnv({ TMPDIR: join(r.top, 'tmp') }), timeout: 60_000, killSignal: 'SIGKILL' })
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
    const run = spawnSync('bash', ['-c', r.script([`tests_on "${relative}" .ci/test.log`])], { cwd: r.dir, encoding: 'utf8', env: callerEnv({ TMPDIR: join(r.top, 'tmp'), STUB_FAIL: '1' }), timeout: 60_000, killSignal: 'SIGKILL' })
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(r.runs().map(x => x.version), ['2.1.318'])
    assert.equal(readFileSync(join(r.dir, '.ci/test.log'), 'utf8'), ' 2 pass\n 1 fail\n')
    assert.ok(!existsSync(r.runs()[0].cwd))
    assert.deepEqual(r.tmpLeft(), [])
  } finally {
    r.done()
  }
})

// The block run in a process group of its own, stopped by a signal while the stub's tests run. One still
// running 30 s after the signal fails the test, and its group is killed.
async function stopped(signal) {
  const r = roundsSetUp(['2.1.318 (Claude Code)'])
  let child
  try {
    child = spawn('bash', ['-c', r.script([`tests_on "${r.stubs[0]}" .ci/test.log`, 'echo after'])], { cwd: r.dir, detached: true, stdio: 'ignore', env: callerEnv({ TMPDIR: join(r.top, 'tmp'), STUB_SLEEP: '20' }) })
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    for (let i = 0; i < 200 && !existsSync(r.stubLog); i++) await new Promise(resolve => setTimeout(resolve, 50))
    // Reached: the tests run from a copy, which is there until the stop.
    assert.ok(existsSync(r.stubLog), 'the stub never ran')
    assert.equal(r.tmpLeft().length, 1)
    process.kill(-child.pid, signal)
    let timer
    const end = await Promise.race([ended, new Promise(resolve => { timer = setTimeout(() => resolve(undefined), 30_000) })])
    clearTimeout(timer)
    assert.ok(end, `the block never ended: still running 30 s after the ${signal}`)
    child = undefined
    return { ...end, left: r.tmpLeft() }
  } finally {
    if (child) try { process.kill(-child.pid, 'SIGKILL') } catch {}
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

// The parts of a run (SKYGGN_CI_PART): the whole of ci.sh in a made-up mod, with a stub claude and a stub
// node first on the PATH. Each notes every call in one log; node answers each script as the real one would
// answer a green run, and claude answers --version, validate and plugin test. A real claude is never run.
const PARTS_NODE = `#!/bin/sh
echo "node $*" >> "$STUB_LOG"
case "$1" in
  scripts/inbound-hooks.mjs) echo 'tool.call' ;;
  scripts/validate-warnings.mjs) echo 'known: the icon' ;;
  scripts/validate-shaders.mjs) if [ -z "\${STUB_NO_SHADERS-}" ]; then printf 'passed\\t1 listed\\nrivers\\tpassed\\t6.00 ms a frame\\n'; fi ;;
  scripts/type-check.mjs) printf 'passed\\tthe types of Claude Code %s\\n' "$2" ;;
  scripts/go-check.mjs) printf 'passed\\tgo1.26.0, 9 tests\\n' ;;
  scripts/native-check.mjs | scripts/grafana-check.mjs | scripts/grafana-alloy-check.mjs)
    if [ -d "\${SKYGGN_GRAFANA_CACHE:-/none}" ]; then there=made; else there=named; fi
    echo "cache $1 \${SKYGGN_GRAFANA_CACHE-unset} $there" >> "$STUB_LOG" ;;
  --test) echo 'ran the specs' ;;
esac
exit 0
`
const PARTS_CLAUDE = `#!/bin/sh
echo "claude $*" >> "$STUB_LOG"
case "$1 $2" in
  '--version '*) echo '2.1.318 (Claude Code)' ;;
  'plugin validate') if [ "$3" = --json ]; then echo '{}'; else echo 'register.tsx calls: a, b (via c)'; fi ;;
  'plugin test') echo ' 3 pass'; echo ' 0 fail' ;;
esac
exit 0
`
const BUILD_LINES = [...ENGINE_LINES, NO_ALT]
// The build part's node runs, in order: the marketplace file's warnings, the lists, the shaders, the terminal check and the type-check, the other
// real-engine checks, and the images.
const BUILD_NODE = ['validate-warnings.mjs --marketplace .ci/marketplace.json', 'inbound-hooks.mjs .ci/validate.log', 'validate-warnings.mjs .ci/validate.json', 'validate-shaders.mjs .ci/validate.json', 'terminal-check.mjs', 'type-check.mjs 2.1.318', 'background-check.mjs', 'agent-check.mjs', 'workflow-check.mjs', 'backdrop-check.mjs', 'install-check.mjs', 'grafana-check.mjs', 'grafana-alloy-check.mjs', 'visual.mjs .ci/test.log'].map(c => `node scripts/${c}`)
const BUILD_PART_TAIL = [`go\tskipped\t${RUN_ONCE}`, `script specs\tskipped\t${RUN_ONCE}`, slowLeft('build')]
// the commit part's node run of the specs, and the slow part's, one file at a time
const SPECS_RUN = `node ${NODE_TEST} scripts/specs/a.spec.mjs`
const SLOW_RUN = `node --test-concurrency=1 ${NODE_TEST} scripts/specs/slow/c.spec.mjs`

// `texts` puts other text in a file of the run's own: ci.sh or a part file; `extra` adds to its environment.
function partRun(part, texts = {}, extra = {}) {
  const top = mkdtempSync(join(tmpdir(), 'skyggn-ci-parts-spec-'))
  const dir = join(top, 'mod')
  try {
    for (const d of ['.claude-plugin', 'mod/hooks', 'mod/types', 'tests', 'scripts/lib', 'scripts/ci', 'scripts/specs', '.ci']) mkdirSync(join(dir, d), { recursive: true })
    for (const d of ['tmp', 'bin']) mkdirSync(join(top, d))
    mkdirSync(join(dir, 'scripts/specs/slow'))
    for (const f of ['tsconfig.json', 'package.json', '.claude-plugin/plugin.json', 'mod/hooks/register.tsx', 'mod/types/index.d.ts', 'tests/harness.tsx', 'scripts/specs/a.spec.mjs', 'scripts/specs/slow/c.spec.mjs', '.ci/kept']) writeFileSync(join(dir, f), '')
    for (const f of MADE_UP_TESTS) writeFileSync(join(dir, 'tests', f), '')
    writeFileSync(join(dir, 'tests/allowed-calls.txt'), 'a\nb\n')
    writeFileSync(join(dir, 'tests/allowed-hooks.txt'), 'tool.call\n')
    writeFileSync(join(dir, 'scripts/lib/builds.sh'), BUILDS)
    for (const f of ['scripts/ci.sh', ...PART_FILES]) writeFileSync(join(dir, f), texts[f] ?? readFileSync(join(HERE, '../..', f), 'utf8'))
    for (const [name, text] of [['node', PARTS_NODE], ['claude', PARTS_CLAUDE]]) {
      writeFileSync(join(top, 'bin', name), text)
      chmodSync(join(top, 'bin', name), 0o755)
    }
    const stubLog = join(top, 'calls.log')
    const env = callerEnv({ PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: top, TMPDIR: join(top, 'tmp'), STUB_LOG: stubLog, SKYGGN_CI_PART: part, SKYGGN_ALT_CLAUDE: 'none', SKYGGN_CLAUDE: undefined, SKYGGN_SKIP_TERMINAL: undefined, ...extra })
    const run = spawnSync('bash', [join(dir, 'scripts/ci.sh')], { cwd: top, encoding: 'utf8', env, timeout: 60_000 })
    const calls = existsSync(stubLog) ? readFileSync(stubLog, 'utf8').trim().split('\n') : []
    const stagesFile = join(dir, '.ci/stages.tsv')
    return {
      code: run.status,
      out: `${run.stdout}${run.stderr}`,
      calls,
      claudeCalls: calls.filter(c => c.startsWith('claude')),
      nodeCalls: calls.filter(c => c.startsWith('node')),
      stages: existsSync(stagesFile) ? readFileSync(stagesFile, 'utf8').split('\n').filter(Boolean) : undefined,
      kept: existsSync(join(dir, '.ci/kept')),
      tmpLeft: readdirSync(join(top, 'tmp')),
      records: Object.fromEntries(readdirSync(join(dir, '.ci')).filter(f => f.endsWith('.json')).map(f => [f, readFileSync(join(dir, '.ci', f), 'utf8')])),
    }
  } finally {
    rmSync(top, { recursive: true, force: true })
  }
}

test('ci.sh with no part named, and with SKYGGN_CI_PART=all, writes the build part\'s stages, then go and the script specs, then the slow specs', () => {
  for (const part of [undefined, 'all']) {
    const r = partRun(part)
    assert.equal(r.code, 0, r.out)
    assert.deepEqual(r.stages, [...BUILD_LINES, ...COMMIT_LINES, SLOW_LINE], `part ${part}`)
    assert.deepEqual(r.claudeCalls, ['claude --version', 'claude plugin validate mod/.claude-plugin/plugin.json', 'claude plugin validate .claude-plugin/plugin.json', 'claude plugin validate --json .claude-plugin/marketplace.json', 'claude plugin validate --json mod/.claude-plugin/plugin.json', 'claude --version', 'claude plugin test .'], `part ${part}`)
    assert.deepEqual(r.nodeCalls, [...BUILD_NODE, 'node scripts/go-check.mjs', SPECS_RUN, SLOW_RUN, 'node scripts/ci-summary.mjs'], `part ${part}`)
    assert.deepEqual(r.tmpLeft, [])
  }
})

test('a made-up run takes none of the SKYGGN_CI_ settings of the run that runs the specs: its lanes, its part, its held lock, its spec files', () => {
  const lock = mkdtempSync(join(tmpdir(), 'skyggn-ci-held-'))
  const kept = Object.fromEntries(['SKYGGN_CI_LANES', 'SKYGGN_CI_LOCK', 'SKYGGN_CI_PART', 'SKYGGN_CI_SPEC_FILES'].map(k => [k, process.env[k]]))
  try {
    // the heavy lock held by a live pid, as the commit part holds it while its specs run
    writeFileSync(join(lock, 'heavy'), `${process.pid} 1\n`)
    // a value the made-up run would refuse, so one handed on fails its script specs stage
    Object.assign(process.env, { SKYGGN_CI_LANES: '1', SKYGGN_CI_LOCK: lock, SKYGGN_CI_PART: 'commit', SKYGGN_CI_SPEC_FILES: 'four' })
    const r = partRun(undefined)
    assert.equal(r.code, 0, r.out)
    assert.deepEqual(r.stages, [...BUILD_LINES, ...COMMIT_LINES, SLOW_LINE])
    assert.deepEqual(r.nodeCalls, [...BUILD_NODE, 'node scripts/go-check.mjs', SPECS_RUN, SLOW_RUN, 'node scripts/ci-summary.mjs'])
    const specs = specsStage(0)
    assert.equal(specs.code, 0)
  } finally {
    for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v
    rmSync(lock, { recursive: true, force: true })
  }
})

test('the commit part calls no claude, writes the go and script specs stages, the slow specs as skipped with why, and its summary reads the commit part', () => {
  const r = partRun('commit')
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(r.claudeCalls, [])
  assert.deepEqual(r.nodeCalls, ['node scripts/go-check.mjs', SPECS_RUN, 'node scripts/ci-summary.mjs --part commit'])
  assert.deepEqual(r.stages, [...COMMIT_LINES, slowLeft('commit')])
  // planted: the commit and slow parts' own way through gone, so the commit part runs claude
  const gate = 'if [ "$PART" = commit ] || [ "$PART" = slow ]; then\n'
  assert.equal(CI_SH.split(gate).length, 2)
  const planted = partRun('commit', { 'scripts/ci.sh': CI_SH.replace(gate, 'if false; then\n') })
  assert.ok(planted.claudeCalls.includes('claude --version'), planted.out)
  assert.notDeepEqual(planted.stages, [...COMMIT_LINES, slowLeft('commit')])
})

test('the slow part calls no claude, runs the slow specs alone, one file at a time, and its summary reads the slow part', () => {
  for (const extra of [{}, { SKYGGN_CI_SPEC_FILES: '4' }, { SKYGGN_CI_LANES: '1', SKYGGN_GRAFANA_OFFSET: '12000' }]) {
    const said = JSON.stringify(extra)
    const r = partRun('slow', {}, extra)
    assert.equal(r.code, 0, `${said}: ${r.out}`)
    assert.deepEqual(r.claudeCalls, [], said)
    assert.deepEqual(r.nodeCalls, [SLOW_RUN, 'node scripts/ci-summary.mjs --part slow'], said)
    assert.deepEqual(r.stages, [SLOW_LINE], said)
  }
})

test('the build part writes go, the script specs and the slow specs as skipped, naming why, and runs none of them', () => {
  const r = partRun('build')
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(r.stages, [...BUILD_LINES, ...BUILD_PART_TAIL])
  assert.ok(!r.nodeCalls.includes('node scripts/go-check.mjs'), r.nodeCalls.join('\n'))
  assert.ok(!r.nodeCalls.some(c => c.startsWith('node --test')), r.nodeCalls.join('\n'))
  assert.deepEqual(r.nodeCalls, [...BUILD_NODE, 'node scripts/ci-summary.mjs'])
  // planted: the commit part's gate gone, so the build part runs go and the specs as passed
  assert.ok(CI_SH.includes('if [ "$PART" = build ]; then'))
  const planted = partRun('build', { 'scripts/ci.sh': CI_SH.replace('if [ "$PART" = build ]; then', 'if false; then') })
  assert.deepEqual(planted.stages.slice(-3, -1), COMMIT_LINES)
})

// The parts' stub ends its summary with 0 whatever the stages say, so the real summary reads the lines the run left.
test('a check of the shaders that printed nothing leaves its stage failed with why and no line for a shader, and the summary fails the run', () => {
  const { stages } = partRun('build', {}, { STUB_NO_SHADERS: '1' })
  const said = stages.filter(l => l.startsWith('shader')).map(l => l.split('\t'))
  assert.deepEqual(said.map(([name, status]) => [name, status]), [['shaders', 'failed']])
  assert.ok(said[0][2])
  const { code, text } = summaryOf({ ...GREEN, 'stages.tsv': `${stages.join('\n')}\n` })
  assert.equal(code, 1, text)
})

test('with SKYGGN_SKIP_TERMINAL=1 the build part leaves each real-engine check\'s record, skipped with why, and runs none of them', () => {
  const r = partRun('build', {}, { SKYGGN_SKIP_TERMINAL: '1' })
  assert.equal(r.code, 0, r.out)
  const why = 'left out with SKYGGN_SKIP_TERMINAL=1'
  for (const f of ['terminal.json', 'background.json', 'workflows.json', 'backdrop.json', 'install.json', 'grafana.json']) {
    assert.deepEqual(JSON.parse(r.records[f] ?? 'null'), { status: 'skipped', why }, f)
  }
  assert.deepEqual(JSON.parse(r.records['agents.json']), { missing: why, proofs: {} })
  for (const c of ['terminal', 'background', 'agent', 'workflow', 'backdrop', 'install', 'grafana']) assert.ok(!r.nodeCalls.includes(`node scripts/${c}-check.mjs`), c)
  // planted: the install check's skip record gone
  const sessions = readFileSync(join(HERE, '../../scripts/ci/sessions.sh'), 'utf8')
  const line = `  printf '{"status":"skipped","why":"${why}"}' > .ci/install.json\n`
  assert.ok(sessions.includes(line))
  const planted = partRun('build', { 'scripts/ci/sessions.sh': sessions.replace(line, '') }, { SKYGGN_SKIP_TERMINAL: '1' })
  assert.equal(planted.records['install.json'], undefined)
})

test('the stack part runs the native check, then the Grafana check and the Alloy check, alone and on one cache: one it makes under TMPDIR and removes, or the one named', () => {
  const r = partRun('stack', {}, { SKYGGN_GRAFANA_CACHE: undefined })
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(r.claudeCalls, [])
  assert.deepEqual(r.nodeCalls, ['node scripts/native-check.mjs', 'node scripts/grafana-check.mjs', 'node scripts/grafana-alloy-check.mjs', 'node scripts/ci-summary.mjs --part stack'])
  const caches = r.calls.filter(c => c.startsWith('cache ')).map(c => c.split(' ').slice(2).join(' '))
  assert.equal(caches.length, 3, r.calls.join('\n'))
  assert.equal(new Set(caches).size, 1, caches.join('\n'))
  assert.match(caches[0], /\/tmp\/skyggn-stack-cache\.\w+ made$/)
  assert.deepEqual(r.tmpLeft, [])
  assert.deepEqual(r.stages, [])
  const named = partRun('stack', {}, { SKYGGN_GRAFANA_CACHE: '/a/cache/of/theirs' })
  assert.deepEqual(named.calls.filter(c => c.startsWith('cache ')).map(c => c.split(' ').slice(2).join(' ')), Array(3).fill('/a/cache/of/theirs named'))
  // with no claude checks, the native check alone, the two others' records skipped with why
  const alone = partRun('stack', {}, { SKYGGN_GRAFANA_CACHE: undefined, SKYGGN_SKIP_TERMINAL: '1' })
  assert.deepEqual(alone.nodeCalls, ['node scripts/native-check.mjs', 'node scripts/ci-summary.mjs --part stack'])
  for (const f of ['grafana.json', 'grafana-alloy.json']) assert.deepEqual(JSON.parse(alone.records[f]), { status: 'skipped', why: 'left out with SKYGGN_SKIP_TERMINAL=1' }, f)
  assert.deepEqual(alone.tmpLeft, [])
})

test('the stack part\'s summary reads its three records alone, names each native case that did not pass, and fails on a failed or missing record', () => {
  const native = { status: 'passed', why: '11 cases passed', cases: [{ name: 'start', status: 'passed', why: 'up' }, { name: 'empty /proc', status: 'passed', why: 'unknown' }] }
  const green = { 'stages.tsv': '', 'native.json': native, 'grafana.json': GREEN['grafana.json'], 'grafana-alloy.json': GREEN['grafana-alloy.json'] }
  const passed = summaryOf(green, ['--part', 'stack'])
  assert.equal(passed.code, 0, passed.text)
  assert.deepEqual(Object.keys(passed.checks), ['the stack natively', 'grafana on the real engine', 'grafana through alloy'])
  assert.match(passed.text, /^=== skyggn CI summary: the stack part ===$/m)
  assert.match(passed.text, /^RESULT: PASS for what ran\. Everything listed as skipped is still unproven\.$/m)
  for (const check of [...BUILD_CHECKS.filter(c => c !== 'grafana through alloy'), 'go', 'script specs', 'slow specs']) assert.equal(passed.checks[check], undefined, check)
  for (const f of ['native.json', 'grafana.json', 'grafana-alloy.json']) {
    const none = summaryOf({ ...green, [f]: undefined }, ['--part', 'stack'])
    assert.equal(none.code, 1, none.text)
    assert.equal(Object.values(none.checks).filter(c => c.status === 'FAILED' && c.why === 'did not run').length, 1, f)
  }
  const failed = summaryOf({ ...green, 'native.json': { status: 'failed', why: 'stop failed: port 17000 (grafana) is still taken', cases: [{ name: 'stop', status: 'failed', why: 'port 17000 (grafana) is still taken' }] } }, ['--part', 'stack'])
  assert.equal(failed.code, 1, failed.text)
  assert.deepEqual(failed.checks['native case'], { status: 'FAILED', why: 'stop: port 17000 (grafana) is still taken' })
  assert.match(failed.text, /^RESULT: FAIL$/m)
})

test('in the stack part a skip fails: a skipped native case, native record, Grafana check or Alloy check, each with its why; only the two left out with SKYGGN_SKIP_TERMINAL=1 stay skipped', () => {
  const native = { status: 'passed', why: '11 cases passed', cases: [{ name: 'start', status: 'passed', why: 'up' }] }
  const green = { 'stages.tsv': '', 'native.json': native, 'grafana.json': GREEN['grafana.json'], 'grafana-alloy.json': GREEN['grafana-alloy.json'] }
  const run = files => summaryOf({ ...green, ...files }, ['--part', 'stack'])
  const skippedCase = run({ 'native.json': { status: 'passed', why: '10 cases passed, 1 skipped (empty /proc), each named below', cases: [...native.cases, { name: 'empty /proc', status: 'skipped', why: 'unshare -rm fails here (refused)' }] } })
  assert.equal(skippedCase.code, 1, skippedCase.text)
  assert.deepEqual(skippedCase.checks['native case'], { status: 'FAILED', why: 'skipped in the stack part: empty /proc: unshare -rm fails here (refused)' })
  assert.match(skippedCase.text, /^RESULT: FAIL$/m)
  const whole = { 'native.json': { 'the stack natively': { status: 'skipped', why: 'the stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only, not linux riscv64', cases: [] } }, 'grafana.json': { 'grafana on the real engine': { status: 'skipped', why: 'tmux is not installed' } }, 'grafana-alloy.json': { 'grafana through alloy': { status: 'skipped', why: 'alloy-1.22.0 not in /c' } } }
  for (const [f, byName] of Object.entries(whole)) {
    const [[name, record]] = Object.entries(byName)
    const r = run({ [f]: record })
    assert.equal(r.code, 1, `${f}: ${r.text}`)
    assert.deepEqual(r.checks[name], { status: 'FAILED', why: `skipped in the stack part: ${record.why}` }, f)
    assert.match(r.text, /^RESULT: FAIL$/m, f)
  }
  const all = run(Object.fromEntries(Object.entries(whole).map(([f, byName]) => [f, Object.values(byName)[0]])))
  assert.equal(all.code, 1, all.text)
  assert.equal(Object.values(all.checks).filter(c => c.status === 'FAILED').length, 3, all.text)
  // the two left out with SKYGGN_SKIP_TERMINAL=1, as native.sh writes them: skipped, and the part passes
  const leftOut = { status: 'skipped', why: 'left out with SKYGGN_SKIP_TERMINAL=1' }
  const alone = run({ 'grafana.json': leftOut, 'grafana-alloy.json': leftOut })
  assert.equal(alone.code, 0, alone.text)
  assert.deepEqual([alone.checks['grafana on the real engine'], alone.checks['grafana through alloy']], Array(2).fill({ status: 'SKIPPED', why: leftOut.why }))
  // the native check is no check SKYGGN_SKIP_TERMINAL=1 leaves out: with that why it still fails
  const nativeLeft = run({ 'native.json': { ...leftOut, cases: [] } })
  assert.equal(nativeLeft.code, 1, nativeLeft.text)
})

test('ci.sh refuses a part it does not know, in one line, before it touches .ci or runs anything', () => {
  for (const part of ['lint', 'Commit', 'all,commit', 'Slow']) {
    const r = partRun(part)
    assert.equal(r.code, 2, r.out)
    assert.equal(r.out, `SKYGGN_CI_PART is all, build, commit, slow or stack, not ${part}\n`)
    assert.deepEqual(r.calls, [])
    assert.ok(r.kept, `${part}: .ci was cleared`)
  }
})

// The summary of the commit part: only what stages.tsv holds, and never a build check failed for not running.
const BUILD_CHECKS = ['engine', 'all tests', 'hologram images', 'real terminal', 'agents on the real engine', 'grafana through alloy']

// What the commit part writes: its two stages, and the slow specs left out.
const COMMIT_PART = `${[...COMMIT_LINES, slowLeft('commit')].join('\n')}\n`

test('the commit part\'s summary prints its stages alone, says the build part did not run here, and passes', () => {
  const { code, text, checks } = summaryOf({ 'stages.tsv': COMMIT_PART }, ['--part', 'commit'])
  assert.equal(code, 0, text)
  assert.deepEqual(Object.keys(checks), ['go', 'script specs', 'slow specs'])
  assert.equal(checks['slow specs'].status, 'SKIPPED')
  assert.deepEqual(checks.go, { status: 'PASSED', why: 'go1.26.0, 9 tests' })
  assert.match(text, /^The build part did not run here: /m)
  assert.doesNotMatch(text, /did not run$/m)
  assert.match(text, /^RESULT: PASS for what ran\. Everything listed as skipped is still unproven\.$/m)
  // planted: the same folder read as a whole run fails every build check for not running
  const whole = summaryOf({ 'stages.tsv': COMMIT_PART })
  assert.equal(whole.code, 1)
  for (const check of BUILD_CHECKS.slice(2)) assert.deepEqual(whole.checks[check], { status: 'FAILED', why: 'did not run' }, check)
})

test('the commit part\'s summary fails on a failed stage and on a commit stage with no line, and a skip is not a pass', () => {
  const left = `${slowLeft('commit')}\n`
  const failed = summaryOf({ 'stages.tsv': `go\tpassed\tgo1.26.0, 9 tests\nscript specs\tfailed\tsee .ci/specs.log\n${left}` }, ['--part', 'commit'])
  assert.equal(failed.code, 1, failed.text)
  assert.deepEqual(failed.checks['script specs'], { status: 'FAILED', why: 'see .ci/specs.log' })
  assert.match(failed.text, /^RESULT: FAIL$/m)
  const missing = summaryOf({ 'stages.tsv': `go\tpassed\tgo1.26.0, 9 tests\n${left}` }, ['--part', 'commit'])
  assert.equal(missing.code, 1, missing.text)
  assert.deepEqual(missing.checks['script specs'], { status: 'FAILED', why: 'did not run' })
  // the slow specs' line is one the commit part writes: with none, it did not run
  const noSlow = summaryOf({ 'stages.tsv': `${COMMIT_LINES.join('\n')}\n` }, ['--part', 'commit'])
  assert.equal(noSlow.code, 1, noSlow.text)
  assert.deepEqual(noSlow.checks['slow specs'], { status: 'FAILED', why: 'did not run' })
  const empty = summaryOf({ 'stages.tsv': '' }, ['--part', 'commit'])
  assert.equal(empty.code, 1, empty.text)
  assert.deepEqual(Object.keys(empty.checks), ['go', 'script specs', 'slow specs'])
  const skipped = summaryOf({ 'stages.tsv': `go\tskipped\tno go on the PATH\nscript specs\tpassed\t\n${left}` }, ['--part', 'commit'])
  assert.equal(skipped.code, 0, skipped.text)
  assert.deepEqual(skipped.checks.go, { status: 'SKIPPED', why: 'no go on the PATH' })
  assert.doesNotMatch(skipped.text, /PASSED +go/)
  for (const r of [failed, missing, empty, skipped]) for (const check of BUILD_CHECKS) assert.equal(r.checks[check], undefined, check)
})

test('the slow part\'s summary reads its stage alone, says the other parts did not run here, and fails on a failed stage or none', () => {
  const passed = summaryOf({ 'stages.tsv': `${SLOW_LINE}\n` }, ['--part', 'slow'])
  assert.equal(passed.code, 0, passed.text)
  assert.deepEqual(Object.keys(passed.checks), ['slow specs'])
  assert.match(passed.text, /^=== skyggn CI summary: the slow part ===$/m)
  assert.match(passed.text, /^The build and commit parts did not run here: /m)
  assert.match(passed.text, /^RESULT: PASS for what ran\. Everything listed as skipped is still unproven\.$/m)
  const failed = summaryOf({ 'stages.tsv': 'slow specs\tfailed\tsee .ci/slow-specs.log\n' }, ['--part', 'slow'])
  assert.equal(failed.code, 1, failed.text)
  assert.match(failed.text, /^RESULT: FAIL$/m)
  for (const stages of ['', `${COMMIT_LINES.join('\n')}\n`]) {
    const none = summaryOf({ 'stages.tsv': stages }, ['--part', 'slow'])
    assert.equal(none.code, 1, none.text)
    assert.deepEqual(none.checks['slow specs'], { status: 'FAILED', why: 'did not run' })
  }
  // a whole run that lost its slow specs line fails too
  const whole = summaryOf({ ...GREEN, 'stages.tsv': `${RUN_LINES.filter(l => l !== SLOW_LINE).join('\n')}\n` })
  assert.equal(whole.code, 1, whole.text)
  assert.deepEqual(whole.checks['slow specs'], { status: 'FAILED', why: 'did not run' })
  for (const r of [passed, failed]) for (const check of [...BUILD_CHECKS, 'go', 'script specs']) assert.equal(r.checks[check], undefined, check)
})

// What node --test writes for a run with skips, made by node itself: a test skipped with a reason, one
// skipped inside another, one with a # in its title, one skipped with no reason, and two that pass.
function skippingLog() {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-skips-'))
  try {
    writeFileSync(join(dir, 'a.spec.mjs'), [
      "import { test } from 'node:test'",
      "test('runs', () => {})",
      "test('drives tmux', { skip: 'tmux is not installed' }, () => {})",
      "test('outer', async t => { await t.test('reads the types', { skip: 'no engine types yet' }, () => {}) })",
      "test('the # in a title', t => { t.skip('claude did not run') })",
      "test('bare', { skip: true }, () => {})",
    ].join('\n'))
    // a run of its own, not a child of this spec's runner
    const run = spawnSync(process.execPath, ['--test', join(dir, 'a.spec.mjs')], { encoding: 'utf8', env: callerEnv({ NODE_TEST_CONTEXT: undefined }), timeout: 30_000 })
    assert.equal(run.status, 0, `${run.stdout}${run.stderr}`)
    return run.stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const SKIP_LINES = [
  '  SKIPPED  spec test: drives tmux: tmux is not installed',
  '  SKIPPED  spec test: reads the types: no engine types yet',
  '  SKIPPED  spec test: the # in a title: claude did not run',
  '  SKIPPED  spec test: bare: no reason given',
]

test('a spec test node skipped is named with its reason, in the commit part, the slow part and the whole run, and its spec stage counts them', { timeout: 120_000 }, () => {
  const tap = skippingLog()
  assert.deepEqual(specSkips(tap), { passed: 2, tests: SKIP_LINES.map(l => /: (.*?): (.*)$/.exec(l)).map(m => ({ title: m[1], why: m[2] })) })
  const counted = '  PASSED   script specs: passed for what ran: 2 passed, 4 skipped, each named below'
  for (const [what, files, args] of [['commit', { 'stages.tsv': COMMIT_PART }, ['--part', 'commit']], ['all', GREEN, []]]) {
    const { code, text } = summaryOf({ ...files, 'specs.log': tap }, args)
    assert.equal(code, 0, text)
    const lines = text.split('\n')
    const at = lines.indexOf(counted)
    assert.ok(at > 0, `${what}: ${text}`)
    assert.deepEqual(lines.slice(at + 1, at + 1 + SKIP_LINES.length), SKIP_LINES, what)
    assert.match(text, /^RESULT: PASS for what ran\. Everything listed as skipped is still unproven\.$/m)
    // planted: the same run with no skip in its log reads as it did, a plain pass of the stage
    const none = summaryOf({ ...files, 'specs.log': tap.replace(/ # SKIP.*$/gm, '') }, args)
    assert.equal(none.code, 0, none.text)
    assert.match(none.text, /^ {2}PASSED {3}script specs$/m)
    assert.doesNotMatch(none.text, /spec test/)
  }
  // the slow specs' skips, from their own log, in the slow part and the whole run
  const slowCounted = '  PASSED   slow specs: passed for what ran: 2 passed, 4 skipped, each named below'
  for (const [what, files, args] of [['slow', { 'stages.tsv': `${SLOW_LINE}\n` }, ['--part', 'slow']], ['all', GREEN, []]]) {
    const { code, text } = summaryOf({ ...files, 'slow-specs.log': tap }, args)
    assert.equal(code, 0, text)
    const lines = text.split('\n')
    const at = lines.indexOf(slowCounted)
    assert.ok(at > 0, `${what}: ${text}`)
    assert.deepEqual(lines.slice(at + 1, at + 1 + SKIP_LINES.length), SKIP_LINES, what)
    // read from its own log alone: the script specs' log names nothing under it
    assert.doesNotMatch(summaryOf({ ...files, 'specs.log': tap }, args).text, /slow specs: passed for what ran/, what)
  }
  // a failed stage keeps its own reason, and counts the skips beside it
  const failed = summaryOf({ 'stages.tsv': `go\tpassed\tgo1.26.0, 9 tests\nscript specs\tfailed\tsee .ci/specs.log\n${slowLeft('commit')}\n`, 'specs.log': tap }, ['--part', 'commit'])
  assert.equal(failed.code, 1, failed.text)
  assert.match(failed.text, /^ {2}FAILED {3}script specs: see \.ci\/specs\.log; 2 passed, 4 skipped, each named below$/m)
  // the build part's script specs, skipped, read no log
  const build = summaryOf({ ...GREEN, 'stages.tsv': `${[...BUILD_LINES, ...BUILD_PART_TAIL].join('\n')}\n`, 'specs.log': tap, 'slow-specs.log': tap })
  assert.doesNotMatch(build.text, /spec test/)
})

test('the summary refuses a part it does not know', () => {
  for (const args of [['--part', 'lint'], ['--part']]) {
    const { code, text } = summaryOf({ 'stages.tsv': COMMIT_PART }, args)
    assert.equal(code, 2, text)
    assert.match(text, /^--part is all, build, commit, slow or stack, not /m)
  }
})

test('the build part\'s stages read whole: go, the script specs and the slow specs skipped with why, and the run passes', () => {
  const { code, text, checks } = summaryOf({ ...GREEN, 'stages.tsv': `${[...BUILD_LINES, ...BUILD_PART_TAIL].join('\n')}\n` })
  assert.equal(code, 0, text)
  for (const s of ['go', 'script specs']) assert.deepEqual(checks[s], { status: 'SKIPPED', why: RUN_ONCE }, s)
  assert.equal(`slow specs\t${checks['slow specs'].status.toLowerCase()}\t${checks['slow specs'].why}`, slowLeft('build'))
})

// ci.sh in lanes (SKYGGN_CI_LANES=1) against the same run one step at a time: the whole of ci.sh and its part
// files in a made-up mod (ci-stubs.mjs). The rest of the lanes and the second build are in slow/ci-lanes.spec.mjs.
test('lanes write the stages of a run one step at a time, in the same order, for each part and with a second build', LONG, () => {
  const alt = { SKYGGN_ALT_CLAUDE: '../alt/claude-alt' }
  const altLines = ['tests left out on Claude Code 2.1.330\tskipped\ttests/backdrop-older.test.tsx left out: Claude Code 2.1.330 has the theme calls', 'tests on a second engine\tpassed\tClaude Code 2.1.330: 3 passed, 0 failed']
  const cases = [
    [{}, [...ENGINE_LINES, NO_ALT, ...COMMIT_LINES, SLOW_LINE]],
    [{ SKYGGN_CI_PART: 'build' }, [...ENGINE_LINES, NO_ALT, `go\tskipped\t${RUN_ONCE}`, `script specs\tskipped\t${RUN_ONCE}`, slowLeft('build')]],
    [{ SKYGGN_CI_PART: 'commit' }, [...COMMIT_LINES, slowLeft('commit')]],
    [{ SKYGGN_CI_PART: 'slow' }, [SLOW_LINE]],
    [{ SKYGGN_SKIP_TERMINAL: '1' }, [...ENGINE_LINES, NO_ALT, ...COMMIT_LINES, SLOW_LINE]],
    [{ ...alt, STUB_ALT_VERSION: '2.1.318' }, [...ENGINE_LINES, 'tests on a second engine\tskipped\tthe other build found is also 2.1.318', ...COMMIT_LINES, SLOW_LINE]],
    [alt, [...ENGINE_LINES, ...altLines, ...COMMIT_LINES, SLOW_LINE]],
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
    if (extra.SKYGGN_CI_PART !== 'commit' && extra.SKYGGN_CI_PART !== 'slow') {
      // the head's own stages end with the type-check, the line a driver waits for
      assert.match(lanes.headStages, /\ntype-check\tpassed\t[^\n]*\n$/, said)
      for (const lane of ['sessions', 'stack', 'tests']) assert.ok(lanes.ciLeft.includes(`lane.${lane}.log`), `${said}: ${lane}`)
    }
  }
  // planted: the lanes' stages joined in another order
  const ci = read('scripts/ci.sh')
  const order = 'for lane in head sessions stack tests commit slow; do'
  assert.ok(ci.includes(order))
  const planted = ciRun({ SKYGGN_CI_LANES: '1' }, { 'scripts/ci.sh': ci.replace(order, 'for lane in slow commit tests stack sessions head; do') })
  assert.notDeepEqual(planted.stages, [...ENGINE_LINES, NO_ALT, ...COMMIT_LINES, SLOW_LINE])
})

test('in lanes the heavy steps never run at once, each but the head under nice', LONG, () => {
  const timed = 'terminal workflows tests-claude tests-claude-alt specs slow-specs'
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
  assert.deepEqual(commit.stages, [...COMMIT_LINES, slowLeft('commit')])
  // planted: the refusal read before the part
  const ci = read('scripts/ci.sh')
  const gate = 'if [ "$PART" != commit ] && [ "$PART" != slow ] && [ "${SKYGGN_CI_LANES:-}" = 1 ]'
  assert.ok(ci.includes(gate))
  assert.equal(ciRun({ SKYGGN_CI_PART: 'commit', SKYGGN_CI_LANES: '1', SKYGGN_GRAFANA_OFFSET: '12000' }, { 'scripts/ci.sh': ci.replace(gate, 'if [ "${SKYGGN_CI_LANES:-}" = 1 ]') }).code, 2)
})
