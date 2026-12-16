// scripts/ci.sh in lanes (SKYGGN_CI_LANES=1) against the same run one step at a time, and the second
// build its tests also run on, before a release. Every run is of the whole of ci.sh and its part files in a
// made-up mod, with a stub claude and a stub node first on the PATH (scripts/specs/ci-stubs.mjs): a real
// claude, a real check and a real stack are never run. The order of the stages, the heavy steps one at a time
// and the refusal of an exported offset are in ci-summary.spec.mjs, a stop in lanes in slow/ci-stops.spec.mjs,
// the lock in ci-lock.spec.mjs and slow/ci-lock-waits.spec.mjs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { CLAUDE, COMMIT_LINES, LONG, RUN_MS, SLOW_LINE, ciRun, madeUp, read } from '../ci-stubs.mjs'

test('the type-check runs right after the terminal check, in the head, in lanes and one step at a time', LONG, () => {
  for (const extra of [{}, { SKYGGN_CI_LANES: '1' }]) {
    const nodes = ciRun(extra).calls.filter(c => c.startsWith('node scripts/'))
    const at = nodes.indexOf('node scripts/terminal-check.mjs')
    assert.ok(at > 0, JSON.stringify(extra))
    assert.equal(nodes[at + 1], 'node scripts/type-check.mjs 2.1.318', JSON.stringify(extra))
  }
})

test('in lanes each stack check runs at its own offset, given to it alone, and the specs keep off both', LONG, () => {
  const offsets = r => r.calls.filter(c => c.startsWith('offset '))
  // one line for the script specs and one for the slow specs: both keep off the checks' offsets
  const specs = held => [`offset specs none held ${held}`, `offset specs none held ${held}`]
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1' })).sort(), ['offset alloy 13000', 'offset grafana 12000', ...specs('12000,13000')])
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_CI_GRAFANA_OFFSET: '14000', SKYGGN_CI_ALLOY_OFFSET: '15000' })).sort(), ['offset alloy 15000', 'offset grafana 14000', ...specs('14000,15000')])
  assert.deepEqual(offsets(ciRun({ SKYGGN_CI_LANES: '1', SKYGGN_CI_HELD_OFFSETS: '12000,13000,14000,15000' })).sort(), ['offset alloy 13000', 'offset grafana 12000', ...specs('12000,13000,14000,15000')])
  // one step at a time: each check reads SKYGGN_GRAFANA_OFFSET as it is, unset here
  assert.deepEqual(offsets(ciRun({})).sort(), ['offset alloy none', 'offset grafana none', ...specs('12000,13000')])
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
      assert.deepEqual(r.stages.slice(-3), [...COMMIT_LINES, SLOW_LINE], said)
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
