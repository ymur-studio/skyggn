// scripts/ci-builds.sh, the run of several Claude Code builds side by side, before a release. Every run of
// the driver is in a made-up mod with a stub ci.sh, stub claudes and a stub systemd-run first on the PATH
// (scripts/specs/ci-driver.mjs): a real claude, a real check and a real stack are never run. The stops wait
// on signals and clocks, so this file is in the slower lane.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { LONG, SLOW_SAID, builds, claude, commits, driverRun, madeUp, slows } from '../ci-driver.mjs'
import { portsAt } from '../fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')

test('two builds run side by side, each in a copy outside the mod with its own offsets, the commit part once in the mod, then the slow part once alone', LONG, () => {
  // a build and the commit part each end a second late, so a slow part started beside them is seen
  const r = driverRun(['builds/2.1.318', '--entry-proof', 'builds/2.1.337'], { extra: { SKYGGN_WANT_ENTRY_PROOF: '1', STUB_LATE: '2.1.337 commit' } })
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
  // the slow part once, in a copy of its own, handed its part alone: no lock, no offsets, no other setting
  assert.equal(slows(r).length, 1)
  const [slow] = slows(r)
  assert.deepEqual(pick(slow), { entry: 'scripts/ci.sh', SKYGGN_CI_PART: 'slow' })
  assert.equal(slow.dir, join(work, 'slow'))
  // it started once every build and the commit part had ended, never beside them
  const startedAt = r.log.findIndex(l => l.startsWith('entry=') && l.includes('\tSKYGGN_CI_PART=slow\t'))
  for (const v of ['2.1.318', '2.1.337', 'commit']) {
    const endedAt = r.log.indexOf(`ended=${v}`)
    assert.ok(endedAt >= 0 && endedAt < startedAt, `${v}: ${r.log.join('\n')}`)
  }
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
    'systemd-run --user --scope -q --unit=skyggn-ci-slow-<pid>.scope -p MemoryMax=3582M -p MemorySwapMax=0 bash scripts/ci.sh',
  ])
  assert.ok(7696 * 2 + 3582 <= 20000 - 1024)
  // the records: each build's .ci and what it printed, the commit part's own, and the slow part's
  assert.deepEqual(r.records, ['2.1.318', '2.1.337', 'commit.log', 'slow', 'stamp'])
  assert.equal(r.record('builds/slow/stages.tsv'), 'slow specs\tpassed\t\n')
  assert.equal(r.record('builds/slow/summary.txt'), 'RESULT: PASS on slow\n')
  assert.ok(r.record('builds/slow/run.log') !== undefined)
  // the stamp it printed as it started, and that the commit part's .ci is of this run
  assert.match(r.stamp, /^\d{8}T\d{6}-\d+-\w+$/)
  assert.equal(r.record('builds/stamp'), `${r.stamp}\ncommit .ci\n`)
  assert.equal(r.record('builds/2.1.337/stages.head.tsv'), 'engine\tpassed\tClaude Code 2.1.337\ntype-check\tpassed\tthe types of Claude Code 2.1.337\n')
  assert.equal(r.record('builds/2.1.318/summary.txt'), 'RESULT: PASS on 2.1.318\n')
  assert.ok(r.record('builds/2.1.318/run.log') !== undefined)
  assert.equal(r.record('summary.txt'), 'RESULT: PASS on commit\n')
  assert.match(r.out, /---- Claude Code 2\.1\.318: \.ci\/builds\/2\.1\.318\/summary\.txt ----\nRESULT: PASS on 2\.1\.318\n/)
  assert.match(r.out, /---- the commit part: \.ci\/summary\.txt ----\nRESULT: PASS on commit\n/)
  assert.match(r.out, /---- the slow part: \.ci\/builds\/slow\/summary\.txt ----\nRESULT: PASS on slow\n/)
  assert.deepEqual(r.verdicts, [
    '  passed  Claude Code 2.1.318 (memory peak not read, cap 7696 MB, no oom kill)',
    '  passed  Claude Code 2.1.337 (memory peak not read, cap 7696 MB, no oom kill)',
    '  passed  the commit part (memory peak not read, cap 3582 MB, no oom kill)',
    '  passed  the slow part (memory peak not read, cap 3582 MB, no oom kill)',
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
  assert.deepEqual(r.said, ['  passed  Claude Code 2.1.318', '  FAILED  Claude Code 2.1.337: its ci.sh exited 1: see .ci/builds/2.1.337/summary.txt', '  passed  the commit part', SLOW_SAID])
  assert.equal(r.record('builds/2.1.337/summary.txt'), 'RESULT: FAIL on 2.1.337\n')
  const commit = driverRun(['builds/2.1.318'], { extra: { STUB_FAIL: 'commit' } })
  assert.equal(commit.code, 1)
  assert.deepEqual(commit.said, ['  passed  Claude Code 2.1.318', '  FAILED  the commit part: its ci.sh exited 1: see .ci/summary.txt', SLOW_SAID])
  const slow = driverRun(['builds/2.1.318'], { extra: { STUB_FAIL: 'slow' } })
  assert.equal(slow.code, 1)
  assert.deepEqual(slow.said, ['  passed  Claude Code 2.1.318', '  passed  the commit part', '  FAILED  the slow part: its ci.sh exited 1: see .ci/builds/slow/summary.txt'])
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
  // the slow part, alone once the others have ended, takes the commit part's cap
  assert.deepEqual(capsOf(just), ['2.1.318 4400M', 'commit 2048M', 'slow 2048M'])
  assert.match(just.out, /Claude Code 2\.1\.318: .*, a cap of 4400 MB\n/)
  // more free: both grow in proportion, and together stay under it
  const more = driverRun(['builds/2.1.318'], { extra: { STUB_FREE_MB: '13472' } })
  assert.deepEqual(capsOf(more), ['2.1.318 8494M', 'commit 3953M', 'slow 3953M'])
  assert.ok(8494 + 3953 <= 13472 - 1024)
  // SKYGGN_CI_MEMORY, in any of its units, is every run's cap
  for (const [size, mb] of [['5G', '5120M'], ['4500M', '4500M'], ['4718592K', '4608M'], ['4831838208', '4608M']]) {
    const set = driverRun(['builds/2.1.318', 'builds/2.1.337'], { extra: { SKYGGN_CI_MEMORY: size } })
    assert.equal(set.code, 0, set.out)
    assert.deepEqual(capsOf(set), [`2.1.318 ${mb}`, `2.1.337 ${mb}`, `commit ${mb}`, `slow ${mb}`], size)
  }
  // planted: the old fixed cap, 7G for every run whatever is free
  const driver = read('scripts/ci-builds.sh')
  const sized = 'CAP[i]="$CAP_BUILD"'
  assert.ok(driver.includes(sized))
  const fixed = driverRun(['builds/2.1.318', 'builds/2.1.337'], { driver: driver.replace(sized, 'CAP[i]=7168'), extra: { STUB_FREE_MB: '13000' } })
  assert.deepEqual(capsOf(fixed).filter(c => !c.startsWith('commit') && !c.startsWith('slow')), ['2.1.318 7168M', '2.1.337 7168M'])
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
    SLOW_SAID,
  ])
  // a run that passed and wrote no summary did not pass
  const driver = read('scripts/ci-builds.sh')
  const tail = 'if [ -n "$sum" ] && [ -f "$sum" ]; then grep -E \'^  (PASSED|FAILED|SKIPPED) |^RESULT\' "$sum"; else'
  assert.ok(driver.includes(tail))
  const none = driverRun(['builds/2.1.318'], { driver: driver.replace(tail, 'rm -f "$rec/summary.txt"; if false; then :; else') })
  assert.equal(none.code, 1)
  assert.deepEqual(none.said, ['  FAILED  Claude Code 2.1.318: its ci.sh exited 0 and wrote no summary: see .ci/builds/2.1.318/run.log', '  FAILED  the commit part: its ci.sh exited 0 and wrote no summary: see .ci/builds/commit.log', '  FAILED  the slow part: its ci.sh exited 0 and wrote no summary: see .ci/builds/slow/run.log'])
  // planted: the skips not read, so a run with skips reads plain passed
  const read1 = 'elif [ -n "$skips" ]; then'
  assert.ok(driver.includes(read1))
  const planted = driverRun(['builds/2.1.337'], { driver: driver.replace(read1, 'elif false; then'), extra: { STUB_SKIP: '2.1.337' } })
  assert.equal(planted.said[0], '  passed  Claude Code 2.1.337')
})

test('four builds\' offsets share no port, and the highest is below 32768, where Linux\'s default temporary ports begin', () => {
  const offsets = [0, 1, 2, 3].flatMap(i => [12000 + 2000 * i, 13000 + 2000 * i])
  const all = offsets.flatMap(o => portsAt(o))
  assert.equal(new Set(all).size, all.length)
  assert.ok(Math.max(...all) < 32768, String(Math.max(...all)))
  // a fifth build's would not be
  assert.ok(Math.max(...portsAt(13000 + 2000 * 4)) >= 32768)
})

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
// How long the driver may take to have looked at both builds, before a stop that needs it to have.
const LOOKS_MS = 15_000
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const aliveOf = pids => pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })

// The driver stopped by a signal while both builds hang, as a terminal sends it: to the driver's own group.
// With `slow`, the stop comes while the slow cp or mv of the types' swap sleeps. With `inner`, the driver is
// started by another shell, which leads the group, and the signal goes to the driver alone. With `deaf`, both
// builds ignore INT, TERM and HUP. With `held`, the driver runs with no scope, and each build leaves a sleep
// that ignores them, held by a parent that never reaps it (STUB_HELD), and the signal waits until the driver
// has looked at both builds, as it kills only what a look has seen: once the driver has said what it
// killed, the parents are killed (`released`) only on seeing a `sleep` of the driver's own, its look while it
// waits, so a driver that does not wait ends with what it killed still there. A driver still running `bound` ms after
// the signal (STOP_MS unless set) fails the test, and every process of the run is killed.
async function stopped(signal, { driver, slow, inner, deaf, held, bound = STOP_MS } = {}) {
  const m = madeUp({ driver, swap: Boolean(slow), ...(held ? { systemd: 'refused', looks: true } : {}) })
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
    child = spawn('bash', inner ? ['-c', `bash ${args.join(' ')} & echo "$!" > "${own}"; wait "$!"`] : args, { cwd: m.top, detached: true, stdio: ['ignore', out, out], env: m.env({ STUB_HANG: '2.1.318 2.1.337', ...(slow ? { STUB_SLOW: slow } : {}), ...(deaf ? { STUB_DEAF: '2.1.318 2.1.337' } : {}), ...(held ? { STUB_HELD: '2.1.318 2.1.337', SKYGGN_CI_UNCAPPED: '1' } : {}) }) })
    closeSync(out)
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    // with `held`, each parent in a session of its own, out of the driver's group
    const apart = () => m.holders().length === 2 && m.holders().every(pid => spawnSync('ps', ['-o', 'sid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim() === String(pid))
    const ready = () => m.pids().length >= (slow ? 5 : held ? 6 : 4) && (!slow || existsSync(m.files.slowAt)) && (!held || apart())
    for (let i = 0; i < 300 && !ready(); i++) await pause(50)
    assert.ok(ready(), `the two builds never both started${slow ? `, or the slow ${slow} never began` : ''}`)
    const driverPid = inner ? Number(readFileSync(own, 'utf8')) : child.pid
    // the driver's looks see what each build left under it: it looks at one run after another, the commit part
    // among them while that runs, so three looks begun from here on read both builds, and the start of a fourth
    // shows that the third has been taken in
    if (held) {
      const before = m.looks(driverPid)
      const begun = () => m.looks(driverPid) - before
      for (const by = Date.now() + LOOKS_MS; begun() < 4 && Date.now() < by;) await pause(50)
      assert.ok(begun() >= 4, `the driver never looked at both builds: ${begun()} of 4 looks begun in ${LOOKS_MS / 1000} s`)
    }
    assert.equal(m.tmpLeft().length, 1)
    const pids = m.pids()
    const at = Date.now()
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
    if (!(deaf || held)) for (const by = Date.now() + GONE_MS; alive.length && Date.now() < by;) {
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
  assert.deepEqual(stale.records, ['2.1.318', 'commit.log', 'slow', 'stamp'])
  assert.equal(stale.said[1], '  FAILED  the commit part: its ci.sh exited 2: see .ci/builds/commit.log')
  assert.doesNotMatch(stale.out, /an earlier run/)
  // planted: the commit part's summary read whoever wrote it
  const ours = 'sum="${OURS:+$rec/summary.txt}"'
  assert.ok(driver.includes(ours))
  const theirs = driverRun(['builds/2.1.318'], { driver: driver.replace(ours, 'sum="$rec/summary.txt"'), extra: { STUB_EARLY: 'commit' }, stale: true })
  assert.match(theirs.out, /RESULT: PASS for what ran, an earlier run/)
  const kept = driverRun(['builds/2.1.318'], { driver: driver.replace('rm -rf .ci/builds\n', ''), extra: { STUB_EARLY: 'commit' }, stale: true })
  assert.deepEqual(kept.records, ['2.1.300', '2.1.318', 'commit.log', 'slow', 'stamp'])
})
