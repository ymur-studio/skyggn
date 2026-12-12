// The go stage: what each answer of the Go toolchain comes to (scripts/lib/go-check.mjs), the
// script that asks them (scripts/go-check.mjs) run against a stub go, and the stage's lines of
// scripts/ci/commit.sh run against a stub node. The answers of `go test -json` here are cut from real
// runs of Go 1.26.10. No real go runs here.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { GO_ENV, MODULE_FILES, NEEDED_TESTS, firstLine, goFound, goLineOf, goStage, goVersionOf, moduleChanges, neededMissing, olderThan, testsOf } from '../lib/go-check.mjs'
import { summarize } from '../lib/summary.mjs'
import { NO_NETWORK, callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SCRIPT = join(ROOT, 'scripts/go-check.mjs')
const CI_SH = readFileSync(join(ROOT, 'scripts/ci.sh'), 'utf8')
const COMMIT_SH = readFileSync(join(ROOT, 'scripts/ci/commit.sh'), 'utf8')
const STAGE_FN = readFileSync(join(ROOT, 'scripts/ci/lib.sh'), 'utf8').split('\n').find(line => line.startsWith('stage() {'))

// Lines of `go test -json`, as Go 1.26.10 writes them.
const PKG = 'github.com/ymur-studio/skyggn/internal/dashboards'
const ev = (Action, more = {}) => JSON.stringify({ Time: '2026-12-01T10:00:00.000000000Z', Action, Package: PKG, ...more })
const out = (Test, Output) => ev('output', { Test, Output })
const NO_TESTS = [
  JSON.stringify({ Time: '2026-12-01T10:00:00.000000000Z', Action: 'start', Package: 'github.com/ymur-studio/skyggn/cmd/skyggn-dashboards' }),
  JSON.stringify({ Time: '2026-12-01T10:00:00.000000000Z', Action: 'output', Package: 'github.com/ymur-studio/skyggn/cmd/skyggn-dashboards', Output: '?   \tgithub.com/ymur-studio/skyggn/cmd/skyggn-dashboards\t[no test files]\n' }),
  JSON.stringify({ Time: '2026-12-01T10:00:00.000000000Z', Action: 'skip', Package: 'github.com/ymur-studio/skyggn/cmd/skyggn-dashboards', Elapsed: 0 }),
]
const passing = name => [ev('run', { Test: name }), out(name, `=== RUN   ${name}\n`), out(name, `--- PASS: ${name} (0.00s)\n`), ev('pass', { Test: name, Elapsed: 0 })]
const GREEN_TESTS = [
  ...NO_TESTS,
  ev('start'),
  ...passing('TestFilesEqualTheCode'),
  ...passing('TestTheFolderHoldsTheListedDashboardsAlone'),
  ...passing('TestEncodeFormat'),
  out(undefined, 'PASS\n'),
  out(undefined, `ok  \t${PKG}\t0.012s\n`),
  ev('pass', { Elapsed: 0.012 }),
].join('\n')
const FAILING_TESTS = [
  ...NO_TESTS,
  ev('start'),
  ...passing('TestEncodeFormat'),
  ev('run', { Test: 'TestGitattributesSetTheLineEnds' }),
  out('TestGitattributesSetTheLineEnds', '=== RUN   TestGitattributesSetTheLineEnds\n'),
  out('TestGitattributesSetTheLineEnds', '    write_test.go:114: open ../../.gitattributes: no such file or directory\n'),
  out('TestGitattributesSetTheLineEnds', '--- FAIL: TestGitattributesSetTheLineEnds (0.00s)\n'),
  ev('fail', { Test: 'TestGitattributesSetTheLineEnds', Elapsed: 0 }),
  out(undefined, 'FAIL\n'),
  out(undefined, `FAIL\t${PKG}\t0.007s\n`),
  ev('fail', { Elapsed: 0.007 }),
].join('\n')
const BUILD_FAILED = [
  JSON.stringify({ ImportPath: `${PKG} [${PKG}.test]`, Action: 'build-output', Output: `# ${PKG} [${PKG}.test]\n` }),
  JSON.stringify({ ImportPath: `${PKG} [${PKG}.test]`, Action: 'build-output', Output: 'internal/dashboards/write_test.go:15:2: declared and not used: unused\n' }),
  JSON.stringify({ ImportPath: `${PKG} [${PKG}.test]`, Action: 'build-fail' }),
  ...NO_TESTS,
  ev('start'),
  out(undefined, `FAIL\t${PKG} [build failed]\n`),
  ev('fail', { Elapsed: 0, FailedBuild: `${PKG} [${PKG}.test]` }),
].join('\n')
// go test passing with the test that holds the files to the code skipped (a t.Skip as its first line)
const EQUAL_SKIPPED = [
  ...NO_TESTS,
  ev('start'),
  ev('run', { Test: 'TestFilesEqualTheCode' }),
  out('TestFilesEqualTheCode', '=== RUN   TestFilesEqualTheCode\n'),
  out('TestFilesEqualTheCode', '    files_test.go:19: later\n'),
  out('TestFilesEqualTheCode', '--- SKIP: TestFilesEqualTheCode (0.00s)\n'),
  ev('skip', { Test: 'TestFilesEqualTheCode', Elapsed: 0 }),
  ...passing('TestTheFolderHoldsTheListedDashboardsAlone'),
  ...passing('TestEncodeFormat'),
  out(undefined, 'PASS\n'),
  out(undefined, `ok  \t${PKG}\t0.018s\n`),
  ev('pass', { Elapsed: 0.018 }),
].join('\n')
// go test passing with every test file of the dashboards' package built out (a build tag no build
// sets), and one empty test in another package
const QUERIES = 'github.com/ymur-studio/skyggn/internal/queries'
const qev = (Action, more = {}) => JSON.stringify({ Time: '2026-12-01T10:00:00.000000000Z', Action, Package: QUERIES, ...more })
const OTHER_PACKAGE_ONLY = [
  ...NO_TESTS,
  ev('start'),
  out(undefined, `?   \t${PKG}\t[no test files]\n`),
  ev('skip', { Elapsed: 0 }),
  qev('start'),
  qev('run', { Test: 'TestNothing' }),
  qev('output', { Test: 'TestNothing', Output: '=== RUN   TestNothing\n' }),
  qev('output', { Test: 'TestNothing', Output: '--- PASS: TestNothing (0.00s)\n' }),
  qev('pass', { Test: 'TestNothing', Elapsed: 0 }),
  qev('output', { Output: 'PASS\n' }),
  qev('output', { Output: `ok  \t${QUERIES}\t0.002s\n` }),
  qev('pass', { Elapsed: 0.002 }),
].join('\n')
// the two tests' names in another package, passing, and the dashboards' package with none
const NAMES_ELSEWHERE = OTHER_PACKAGE_ONLY.replaceAll('TestNothing', 'TestFilesEqualTheCode') + '\n' + [
  qev('run', { Test: 'TestTheFolderHoldsTheListedDashboardsAlone' }),
  qev('pass', { Test: 'TestTheFolderHoldsTheListedDashboardsAlone', Elapsed: 0 }),
].join('\n')

// subtests, a skip and a panic, as `go test -json` wrote them for a package of three tests
const MIXED = [
  ev('start'),
  ev('run', { Test: 'TestOuter' }), out('TestOuter', '=== RUN   TestOuter\n'),
  ev('run', { Test: 'TestOuter/one' }), out('TestOuter/one', '=== RUN   TestOuter/one\n'), out('TestOuter/one', '--- PASS: TestOuter/one (0.00s)\n'), ev('pass', { Test: 'TestOuter/one', Elapsed: 0 }),
  ev('run', { Test: 'TestOuter/two' }), out('TestOuter/two', '=== RUN   TestOuter/two\n'), out('TestOuter/two', '--- PASS: TestOuter/two (0.00s)\n'), ev('pass', { Test: 'TestOuter/two', Elapsed: 0 }),
  out('TestOuter', '--- PASS: TestOuter (0.00s)\n'), ev('pass', { Test: 'TestOuter', Elapsed: 0 }),
  ev('run', { Test: 'TestSkipped' }), out('TestSkipped', '=== RUN   TestSkipped\n'), out('TestSkipped', '    p_test.go:10: not here\n'), out('TestSkipped', '--- SKIP: TestSkipped (0.00s)\n'), ev('skip', { Test: 'TestSkipped', Elapsed: 0 }),
  ev('run', { Test: 'TestPanics' }), out('TestPanics', '=== RUN   TestPanics\n'), out('TestPanics', '--- FAIL: TestPanics (0.00s)\n'),
  out('TestPanics', 'panic: assignment to entry in nil map [recovered, repanicked]\n'), out('TestPanics', '\n'), out('TestPanics', 'goroutine 23 [running]:\n'),
  ev('fail', { Test: 'TestPanics', Elapsed: 0 }),
  out(undefined, `FAIL\t${PKG}\t0.004s\n`),
  ev('fail', { Elapsed: 0.005 }),
].join('\n')

const VERSION = { code: 0, out: 'go version go1.26.10 linux/amd64\n', err: '' }
const DOWNLOADED = { code: 0, out: '{\n\t"Path": "github.com/grafana/grafana-foundation-sdk/go",\n\t"Version": "v0.0.22"\n}\n', err: '' }
const LOOKUP = 'go: github.com/grafana/grafana-foundation-sdk/go@v0.0.22: module lookup disabled by GOPROXY=off\n'
const SUM = 'github.com/grafana/grafana-foundation-sdk/go v0.0.22 h1:bE+NJ+nE/ouwQaXtPQTz98yIzevuXlyZ4L5pdPLyiC4=\n'
const SUM_MOD = 'github.com/grafana/grafana-foundation-sdk/go v0.0.22/go.mod h1:48EA8jF85SrReYflLa39Sk34b6NpxwJPBwjF3TJgRpE=\n'
const ALL_GOOD = {
  version: VERSION,
  goLine: '1.26',
  download: DOWNLOADED,
  verify: { code: 0, out: 'all modules verified\n', err: '' },
  gofmt: { code: 0, out: '', err: '' },
  vet: { code: 0, out: '', err: '' },
  test: { code: 0, out: GREEN_TESTS, err: '' },
}

test('go.mod\'s go line and the version go version names are read off their text', () => {
  assert.equal(goLineOf('module skyggn\n\ngo 1.26\n\nrequire github.com/grafana/grafana-foundation-sdk/go v0.0.22\n'), '1.26')
  assert.equal(goLineOf('module x\ngo 1.26.3 // a patch named\ntoolchain go1.27.0\n'), '1.26.3')
  assert.equal(goLineOf('module x\ngo 1.27rc2\n'), '1.27rc2')
  // a toolchain line, a require of a module named go, and a comment are not the go line
  assert.equal(goLineOf('module x\ntoolchain go1.26.10\nrequire example.com/go v1.2.3\n// go 1.26\n'), '')
  assert.equal(goLineOf(''), '')
  assert.equal(goVersionOf('go version go1.26.10 linux/amd64'), 'go1.26.10')
  assert.equal(goVersionOf('go version go1.27rc1 windows/amd64'), 'go1.27rc1')
  assert.equal(goVersionOf('go version devel go1.27-4b8a1c2d Tue Dec 1 10:00:00 2026 +0000 darwin/arm64'), 'go1.27')
  assert.equal(goVersionOf('go version unknown'), '')
})

test('a go older than go.mod\'s line is told at every place the versions differ, and a release of the line meets it', () => {
  // a line of two numbers is a language version: any release of it meets it, its release candidates too
  for (const v of ['go1.26', 'go1.26.0', 'go1.26.10', 'go1.26rc1', 'go1.27', 'go1.27.2', 'go2.0']) assert.equal(olderThan(v, '1.26'), false, v)
  for (const v of ['go1.25.9', 'go1.25', 'go1.25rc2', 'go1.9', 'go0.99']) assert.equal(olderThan(v, '1.26'), true, v)
  // a line with a patch names a release: a lower patch or its release candidate is older
  assert.equal(olderThan('go1.26.2', '1.26.3'), true)
  assert.equal(olderThan('go1.26rc1', '1.26.0'), true)
  assert.equal(olderThan('go1.26.3', '1.26.3'), false)
  assert.equal(olderThan('go1.26.10', '1.26.3'), false)
})

test('every command passing is a pass that names the go, the count of tests and each command', () => {
  assert.deepEqual(goStage(ALL_GOOD), { status: 'passed', why: 'go1.26.10: 3 tests passed, gofmt and go vet clean, the module cache verified' })
  assert.deepEqual(goStage({ ...ALL_GOOD, want: true }), goStage(ALL_GOOD))
  assert.equal(goFound(ALL_GOOD), undefined)
})

test('with no go, an older go, a go that names no version or the SDK not in the module cache, the stage is skipped, and failed when Go is wanted', () => {
  const cases = [
    [{ version: { missing: true } }, 'no go on the PATH: the dashboards\' code was not checked'],
    [{ version: undefined }, 'no go on the PATH: the dashboards\' code was not checked'],
    [{ version: { code: 0, out: 'go version go1.25.4 linux/amd64\n', err: '' } }, 'go1.25.4 is older than go 1.26, the version go.mod names: the dashboards\' code was not checked'],
    [{ version: { code: 0, out: 'go version unknown\n', err: '' } }, 'go version named no version (go version unknown): the dashboards\' code was not checked'],
    [{ version: { code: 1, out: '', err: 'go: cannot find GOROOT directory: /nowhere\n' } }, 'go version named no version (go: cannot find GOROOT directory: /nowhere): the dashboards\' code was not checked'],
    [{ download: { code: 1, out: '', err: LOOKUP } }, 'github.com/grafana/grafana-foundation-sdk/go@v0.0.22 is not in the module cache: go mod download fetches it, which needs the network'],
  ]
  for (const [change, why] of cases) {
    assert.deepEqual(goStage({ ...ALL_GOOD, ...change }), { status: 'skipped', why }, why)
    assert.deepEqual(goStage({ ...ALL_GOOD, ...change, want: true }), { status: 'failed', why: `${why}; SKYGGN_WANT_GO=1 wants it run` }, why)
  }
  // what is decided before any module is asked for is goFound's, which the script stops at
  assert.equal(goFound({ ...ALL_GOOD, version: { missing: true } }).status, 'skipped')
  assert.equal(goFound({ ...ALL_GOOD, version: { missing: true }, want: true }).status, 'failed')
})

test('a failing command fails the stage with its first line, whether Go is wanted or not', () => {
  const cases = [
    [{ goLine: '' }, 'go.mod names no go version'],
    [{ download: { code: 1, out: '', err: 'go: github.com/grafana/grafana-foundation-sdk/go@v0.0.22: verifying module: checksum mismatch\n' } }, 'go mod download: go: github.com/grafana/grafana-foundation-sdk/go@v0.0.22: verifying module: checksum mismatch'],
    [{ verify: { code: 1, out: 'github.com/grafana/grafana-foundation-sdk/go v0.0.22: dir has been modified (/cache/go@v0.0.22)\n', err: '' } }, 'go mod verify: github.com/grafana/grafana-foundation-sdk/go v0.0.22: dir has been modified (/cache/go@v0.0.22)'],
    [{ gofmt: { code: 0, out: 'internal/dashboards/start.go\n', err: '' } }, 'gofmt would change internal/dashboards/start.go: run gofmt -w on it'],
    [{ gofmt: { code: 0, out: 'cmd/skyggn-dashboards/main.go\ninternal/dashboards/links.go\n', err: '' } }, 'gofmt would change cmd/skyggn-dashboards/main.go, internal/dashboards/links.go: run gofmt -w on them'],
    [{ gofmt: { code: 2, out: '', err: 'internal/dashboards/start.go:3:1: expected declaration, found fucn\n' } }, 'gofmt: internal/dashboards/start.go:3:1: expected declaration, found fucn'],
    [{ gofmt: { missing: true } }, 'no gofmt beside go'],
    [{ vet: { code: 1, out: '', err: '# github.com/ymur-studio/skyggn/internal/dashboards\ninternal/dashboards/start.go:5:44: fmt.Sprintf format %d has arg "x" of wrong type string\n' } }, 'go vet: internal/dashboards/start.go:5:44: fmt.Sprintf format %d has arg "x" of wrong type string'],
    [{ test: { code: 1, out: FAILING_TESTS, err: '' } }, 'go test: write_test.go:114: open ../../.gitattributes: no such file or directory'],
    [{ test: { code: 1, out: BUILD_FAILED, err: '' } }, 'go test: internal/dashboards/write_test.go:15:2: declared and not used: unused'],
    [{ test: { code: 1, out: '', err: 'go: no Go files in /x\n' } }, 'go test: go: no Go files in /x'],
    [{ test: { code: 0, out: NO_TESTS.join('\n'), err: '' } }, 'go test ran no test'],
    [{ test: { code: null, out: GREEN_TESTS, err: 'spawnSync go ETIMEDOUT\n' } }, 'go test was stopped before it ended'],
    [{ vet: { code: null, out: '', err: '' } }, 'go vet was stopped before it ended'],
  ]
  for (const [change, why] of cases) {
    assert.deepEqual(goStage({ ...ALL_GOOD, ...change }), { status: 'failed', why }, why)
    assert.deepEqual(goStage({ ...ALL_GOOD, ...change, want: true }), { status: 'failed', why }, why)
  }
})

test('a step with no answer after every step before it passed fails: it did not run', () => {
  for (const [step, name] of [['download', 'go mod download'], ['verify', 'go mod verify'], ['gofmt', 'gofmt'], ['vet', 'go vet'], ['test', 'go test']]) {
    assert.deepEqual(goStage({ ...ALL_GOOD, [step]: undefined }), { status: 'failed', why: `${name} did not run` }, step)
  }
})

test('go test passing fails the stage unless the two tests that hold the files to the code passed in their package', () => {
  assert.deepEqual(NEEDED_TESTS, { package: 'github.com/ymur-studio/skyggn/internal/dashboards', tests: ['TestFilesEqualTheCode', 'TestTheFolderHoldsTheListedDashboardsAlone'] })
  assert.deepEqual(neededMissing(GREEN_TESTS), [])
  const cases = [
    [EQUAL_SKIPPED, 'go test: TestFilesEqualTheCode skipped in github.com/ymur-studio/skyggn/internal/dashboards; the stage passes only when TestFilesEqualTheCode and TestTheFolderHoldsTheListedDashboardsAlone pass there'],
    [OTHER_PACKAGE_ONLY, 'go test: TestFilesEqualTheCode not run and TestTheFolderHoldsTheListedDashboardsAlone not run in github.com/ymur-studio/skyggn/internal/dashboards; the stage passes only when TestFilesEqualTheCode and TestTheFolderHoldsTheListedDashboardsAlone pass there'],
    [NAMES_ELSEWHERE, 'go test: TestFilesEqualTheCode not run and TestTheFolderHoldsTheListedDashboardsAlone not run in github.com/ymur-studio/skyggn/internal/dashboards; the stage passes only when TestFilesEqualTheCode and TestTheFolderHoldsTheListedDashboardsAlone pass there'],
    [GREEN_TESTS.replaceAll('TestTheFolderHoldsTheListedDashboardsAlone', 'TestTheFolderHoldsOtherFiles'), 'go test: TestTheFolderHoldsTheListedDashboardsAlone not run in github.com/ymur-studio/skyggn/internal/dashboards; the stage passes only when TestFilesEqualTheCode and TestTheFolderHoldsTheListedDashboardsAlone pass there'],
  ]
  for (const [events, why] of cases) {
    assert.ok(testsOf(events).passed > 0, why)
    assert.deepEqual(goStage({ ...ALL_GOOD, test: { code: 0, out: events, err: '' } }), { status: 'failed', why }, why)
    assert.deepEqual(goStage({ ...ALL_GOOD, test: { code: 0, out: events, err: '' }, want: true }), { status: 'failed', why }, why)
  }
  assert.deepEqual(neededMissing(EQUAL_SKIPPED), [{ test: 'TestFilesEqualTheCode', outcome: 'skipped' }])
  // a subtest of the same name below another test is not the test
  assert.deepEqual(neededMissing([...passing('TestOther/TestFilesEqualTheCode'), ...passing('TestTheFolderHoldsTheListedDashboardsAlone')].join('\n')), [{ test: 'TestFilesEqualTheCode', outcome: 'not run' }])
})

test('a command that changed go.mod or go.sum fails the stage, saying what it did and that the bytes found are back', () => {
  assert.deepEqual(MODULE_FILES, ['go.mod', 'go.sum'])
  const b = text => Buffer.from(text)
  const found = { 'go.mod': b('module skyggn\n'), 'go.sum': b(SUM) }
  assert.deepEqual(moduleChanges(found, { 'go.mod': b('module skyggn\n'), 'go.sum': b(SUM) }), [])
  assert.deepEqual(moduleChanges(found, { ...found, 'go.sum': b(SUM + SUM_MOD) }), [{ file: 'go.sum', wrote: false }])
  assert.deepEqual(moduleChanges(found, { ...found, 'go.sum': null }), [{ file: 'go.sum', wrote: false }])
  assert.deepEqual(moduleChanges({ ...found, 'go.sum': null }, { ...found, 'go.sum': b(SUM_MOD) }), [{ file: 'go.sum', wrote: true }])
  assert.deepEqual(moduleChanges({ ...found, 'go.sum': null }, { ...found, 'go.sum': null }), [])
  assert.deepEqual(moduleChanges(found, { 'go.mod': b('module skyggn\r\n'), 'go.sum': b(SUM) }), [{ file: 'go.mod', wrote: false }])
  const cases = [
    [{ by: 'go mod download', files: [{ file: 'go.sum', wrote: false }] }, 'go mod download changed go.sum, and the stage put back what it found: run go mod download and commit go.sum'],
    [{ by: 'go mod download', files: [{ file: 'go.sum', wrote: true }] }, 'go mod download wrote go.sum, which the module did not hold, and the stage removed it: run go mod download and commit go.sum'],
    [{ by: 'go vet ./...', files: [{ file: 'go.mod', wrote: false }, { file: 'go.sum', wrote: true }] }, 'go vet ./... changed go.mod and wrote go.sum, which the module did not hold, and the stage put back what it found: run go vet ./... and commit go.mod and go.sum'],
    [{ by: 'go mod download', files: [{ file: 'go.sum', wrote: false }], notBack: 'go.sum: EACCES: permission denied' }, 'go mod download changed go.sum, and the stage could not put back what it found (go.sum: EACCES: permission denied): run go mod download and commit go.sum'],
  ]
  for (const [changed, why] of cases) {
    // whatever the commands answered, and whether Go is wanted or not
    assert.deepEqual(goStage({ ...ALL_GOOD, changed }), { status: 'failed', why }, why)
    assert.deepEqual(goStage({ version: VERSION, changed, want: true }), { status: 'failed', why }, why)
  }
})

test('go test\'s count is of tests, not subtests, and its first failing line is a failing test\'s own', () => {
  assert.deepEqual(testsOf(GREEN_TESTS), { passed: 3, failed: 0, skipped: 0, why: '' })
  assert.deepEqual(testsOf(MIXED), { passed: 1, failed: 1, skipped: 1, why: 'panic: assignment to entry in nil map [recovered, repanicked]' })
  assert.equal(testsOf(FAILING_TESTS).why, 'write_test.go:114: open ../../.gitattributes: no such file or directory')
  // a passing test's words and a skipped test's are no failing line
  assert.equal(testsOf([...passing('TestA'), out('TestA', '    a_test.go:3: said in passing\n'), ...[MIXED]].join('\n')).why, 'panic: assignment to entry in nil map [recovered, repanicked]')
  // the build's words, the package's line passed over
  assert.equal(testsOf(BUILD_FAILED).why, 'internal/dashboards/write_test.go:15:2: declared and not used: unused')
  // a line that is not an event is passed over, and nothing at all is no test
  assert.deepEqual(testsOf(`not json\n${GREEN_TESTS}\n{broken`), { passed: 3, failed: 0, skipped: 0, why: '' })
  assert.deepEqual(testsOf(''), { passed: 0, failed: 0, skipped: 0, why: '' })
  assert.equal(firstLine({ err: '# github.com/ymur-studio/skyggn/internal/dashboards\n\n  the line\n', out: 'later' }), 'the line')
})

// --- the script, against a stub go ---

// A folder holding a stub go (and gofmt beside it, under the GOROOT it names) that writes each call
// and the environment it ran with to calls.txt, and the NODE_OPTIONS it got to node-options.txt, and
// answers as STUB_* says. The stub's folder comes first on the PATH; with no go, the PATH holds a
// folder with node alone in it, so a go installed on the machine is not found either. The script
// runs with the network guard (NO_NETWORK), as every node child of a spec does. The module is a
// folder of its own with a go.mod.
function withStub(goMod, run, goSum) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-go-check-'))
  try {
    const bin = join(dir, 'bin')
    const goroot = join(dir, 'goroot')
    const mod = join(dir, 'mod')
    for (const d of [bin, join(goroot, 'bin'), mod]) mkdirSync(d, { recursive: true })
    if (goMod !== undefined) writeFileSync(join(mod, 'go.mod'), goMod)
    if (goSum !== undefined) writeFileSync(join(mod, 'go.sum'), goSum)
    symlinkSync(process.execPath, join(bin, 'node'))
    const note = `echo "\${0##*/} $* | GOPROXY=$GOPROXY GOSUMDB=$GOSUMDB GOFLAGS=$GOFLAGS GOTOOLCHAIN=$GOTOOLCHAIN GOWORK=$GOWORK | $(pwd)" >> "${join(dir, 'calls.txt')}"`
    const go = [
      '#!/bin/sh',
      note,
      `printf '%s' "$NODE_OPTIONS" > "${join(dir, 'node-options.txt')}"`,
      'case "$1 $2" in',
      '  "version "*) echo "go version ${STUB_VERSION:-go1.26.10} linux/amd64";;',
      `  "env GOROOT") echo "${goroot}";;`,
      '  "mod download") if [ -n "$STUB_LOOKUP" ]; then echo "go: $STUB_LOOKUP: module lookup disabled by GOPROXY=off" >&2; exit 1; fi; if [ -n "$STUB_DOWNLOAD_SUM" ]; then printf "%s" "$STUB_DOWNLOAD_SUM" >> go.sum; fi; echo "{}";;',
      '  "mod verify") echo "all modules verified";;',
      '  "vet ./...") if [ -n "$STUB_VET_MOD" ]; then printf "%s" "$STUB_VET_MOD" > go.mod; fi; if [ -n "$STUB_VET" ]; then echo "$STUB_VET" >&2; exit 1; fi;;',
      '  "test -json") cat "$STUB_TEST"; exit "${STUB_TEST_EXIT:-0}";;',
      '  *) echo "stub go: no answer for $*" >&2; exit 2;;',
      'esac',
    ].join('\n')
    writeFileSync(join(bin, 'go'), `${go}\n`)
    writeFileSync(join(goroot, 'bin', 'gofmt'), `#!/bin/sh\n${note}\nprintf '%s' "$STUB_GOFMT"\n`)
    chmodSync(join(bin, 'go'), 0o755)
    chmodSync(join(goroot, 'bin', 'gofmt'), 0o755)
    writeFileSync(join(dir, 'green.json'), GREEN_TESTS)
    writeFileSync(join(dir, 'failing.json'), FAILING_TESTS)
    writeFileSync(join(dir, 'equal-skipped.json'), EQUAL_SKIPPED)
    writeFileSync(join(dir, 'other-package.json'), OTHER_PACKAGE_ONLY)
    const script = (env = {}, { noGo = false } = {}) => {
      const path = noGo ? join(dir, 'nogo') : bin
      if (noGo) {
        mkdirSync(path, { recursive: true })
        try { symlinkSync(process.execPath, join(path, 'node')) } catch {}
      }
      rmSync(join(dir, 'calls.txt'), { force: true })
      const r = spawnSync(join(path, 'node'), [SCRIPT, mod, join(dir, 'go.log')], { encoding: 'utf8', env: { PATH: noGo ? path : `${path}:/usr/bin:/bin`, STUB_TEST: join(dir, 'green.json'), GOFLAGS: '-mod=mod', GOPROXY: 'https://proxy.golang.org', GOSUMDB: 'sum.golang.org', NODE_OPTIONS: NO_NETWORK, ...env } })
      let calls = []
      try { calls = readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n') } catch {}
      let log = ''
      try { log = readFileSync(join(dir, 'go.log'), 'utf8') } catch {}
      let nodeOptions
      try { nodeOptions = readFileSync(join(dir, 'node-options.txt'), 'utf8') } catch {}
      return { code: r.status, out: r.stdout, err: r.stderr, calls, log, nodeOptions }
    }
    return run({ script, dir, mod })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const GO_MOD = 'module skyggn\n\ngo 1.26\n\nrequire github.com/grafana/grafana-foundation-sdk/go v0.0.22\n'

test('the module\'s own go line names a release, Go 1.26.0, which Go 1.26.10 meets and a Go 1.25 or a release candidate of 1.26 does not', () => {
  const line = goLineOf(readFileSync(join(ROOT, 'go.mod'), 'utf8'))
  assert.equal(line, '1.26.0')
  for (const v of ['go1.26.0', 'go1.26.10', 'go1.27', 'go1.27.2']) assert.equal(olderThan(v, line), false, v)
  for (const v of ['go1.26rc1', 'go1.25.9', 'go1.25', 'go1.21.0']) assert.equal(olderThan(v, line), true, v)
  withStub('module skyggn\n\ngo 1.26.0\n\nrequire github.com/grafana/grafana-foundation-sdk/go v0.0.22\n', ({ script }) => {
    assert.equal(script().out.split('\t')[0], 'passed')
    assert.equal(script({ STUB_VERSION: 'go1.25.4' }).out, 'skipped\tgo1.25.4 is older than go 1.26.0, the version go.mod names: the dashboards\' code was not checked\n')
  })
})

test('the script runs each command in the module, offline, with go.mod read-only, whatever GOFLAGS, GOPROXY and GOSUMDB the caller set, and prints the stage', () => {
  withStub(GO_MOD, ({ script, mod }) => {
    const r = script()
    assert.equal(r.code, 0, r.err)
    assert.equal(r.out, 'passed\tgo1.26.10: 3 tests passed, gofmt and go vet clean, the module cache verified\n')
    const env = `GOPROXY=off GOSUMDB=off GOFLAGS=-mod=readonly GOTOOLCHAIN=local GOWORK=off | ${mod}`
    assert.deepEqual(r.calls, [
      `go version | ${env}`,
      `go mod download -json | ${env}`,
      `go mod verify | ${env}`,
      `go env GOROOT | ${env}`,
      `gofmt -l cmd internal | ${env}`,
      `go vet ./... | ${env}`,
      `go test -json -count=1 ./... | ${env}`,
    ])
    assert.deepEqual(GO_ENV, { GOPROXY: 'off', GOSUMDB: 'off', GOFLAGS: '-mod=readonly', GOTOOLCHAIN: 'local', GOWORK: 'off' })
    // the script ran with the network guard, which reaches its children too
    assert.equal(r.nodeOptions, NO_NETWORK)
    // what each said is kept, and the stage last
    assert.match(r.log, /^\$ go version\ngo version go1\.26\.10 linux\/amd64\nexit 0\n/)
    assert.match(r.log, /\npassed: go1\.26\.10: 3 tests passed, gofmt and go vet clean, the module cache verified\n$/)
  })
})

test('the script stops at what the version or the go line decides, and says skipped, or failed when Go is wanted', () => {
  withStub(GO_MOD, ({ script }) => {
    const none = script({}, { noGo: true })
    assert.equal(none.out, 'skipped\tno go on the PATH: the dashboards\' code was not checked\n')
    assert.deepEqual(none.calls, [])
    assert.match(none.log, /^\$ go version\nnot found\n/)
    assert.equal(script({ SKYGGN_WANT_GO: '1' }, { noGo: true }).out, 'failed\tno go on the PATH: the dashboards\' code was not checked; SKYGGN_WANT_GO=1 wants it run\n')
    // only 1 wants it: another value is not a want
    assert.equal(script({ SKYGGN_WANT_GO: 'yes' }, { noGo: true }).out.split('\t')[0], 'skipped')

    const old = script({ STUB_VERSION: 'go1.25.4' })
    assert.equal(old.out, 'skipped\tgo1.25.4 is older than go 1.26, the version go.mod names: the dashboards\' code was not checked\n')
    assert.equal(old.calls.length, 1, old.calls.join('\n'))
    assert.equal(script({ STUB_VERSION: 'go1.25.4', SKYGGN_WANT_GO: '1' }).out.split('\t')[0], 'failed')

    const cache = script({ STUB_LOOKUP: 'github.com/grafana/grafana-foundation-sdk/go@v0.0.22' })
    assert.equal(cache.out, 'skipped\tgithub.com/grafana/grafana-foundation-sdk/go@v0.0.22 is not in the module cache: go mod download fetches it, which needs the network\n')
    assert.equal(cache.calls.length, 2, cache.calls.join('\n'))
    assert.equal(script({ STUB_LOOKUP: 'github.com/grafana/grafana-foundation-sdk/go@v0.0.22', SKYGGN_WANT_GO: '1' }).out.split('\t')[0], 'failed')
  })
  withStub('module skyggn\n', ({ script }) => {
    const r = script()
    assert.equal(r.out, 'failed\tgo.mod names no go version\n')
    assert.equal(r.calls.length, 1)
  })
  withStub(undefined, ({ script }) => assert.equal(script().out, 'failed\tgo.mod names no go version\n'))
})

test('the script fails on what gofmt lists, on go vet and on go test, naming each', () => {
  withStub(GO_MOD, ({ script, dir }) => {
    assert.equal(script({ STUB_GOFMT: 'internal/dashboards/start.go\n' }).out, 'failed\tgofmt would change internal/dashboards/start.go: run gofmt -w on it\n')
    assert.equal(script({ STUB_VET: 'internal/dashboards/links.go:9:2: unreachable code' }).out, 'failed\tgo vet: internal/dashboards/links.go:9:2: unreachable code\n')
    const failing = script({ STUB_TEST: join(dir, 'failing.json'), STUB_TEST_EXIT: '1' })
    assert.equal(failing.out, 'failed\tgo test: write_test.go:114: open ../../.gitattributes: no such file or directory\n')
    // every command ran, so the log holds what each said
    assert.equal(failing.calls.length, 7)
    assert.match(failing.log, /--- FAIL: TestGitattributesSetTheLineEnds/)
    // go test that exits 0 with the files' test skipped, or with the dashboards' tests built out, fails
    assert.equal(script({ STUB_TEST: join(dir, 'equal-skipped.json') }).out, 'failed\tgo test: TestFilesEqualTheCode skipped in github.com/ymur-studio/skyggn/internal/dashboards; the stage passes only when TestFilesEqualTheCode and TestTheFolderHoldsTheListedDashboardsAlone pass there\n')
    assert.equal(script({ STUB_TEST: join(dir, 'other-package.json') }).out.split('\t')[0], 'failed')
    // a go test that ran and failed with nothing in its events still fails
    assert.equal(script({ STUB_TEST: join(dir, 'green.json'), STUB_TEST_EXIT: '1' }).out, 'failed\tgo test: exit 1\n')
  })
})

test('the script puts go.sum and go.mod back as it found them when a command changes them, fails, and runs nothing after', () => {
  // go mod download adds a line to a go.sum that lacks it
  withStub(GO_MOD, ({ script, mod }) => {
    const r = script({ STUB_DOWNLOAD_SUM: SUM_MOD })
    assert.equal(r.out, 'failed\tgo mod download changed go.sum, and the stage put back what it found: run go mod download and commit go.sum\n')
    assert.equal(readFileSync(join(mod, 'go.sum'), 'utf8'), SUM)
    assert.equal(r.calls.length, 2, r.calls.join('\n'))
    assert.match(r.log, /\nfailed: go mod download changed go\.sum/)
    // the same with Go wanted
    assert.equal(script({ STUB_DOWNLOAD_SUM: SUM_MOD, SKYGGN_WANT_GO: '1' }).out.split('\t')[0], 'failed')
    assert.equal(readFileSync(join(mod, 'go.sum'), 'utf8'), SUM)
    // and go.sum as it is passes
    assert.equal(script().out.split('\t')[0], 'passed')
  }, SUM)
  // go mod download writes a go.sum the module did not hold
  withStub(GO_MOD, ({ script, mod }) => {
    const r = script({ STUB_DOWNLOAD_SUM: SUM_MOD })
    assert.equal(r.out, 'failed\tgo mod download wrote go.sum, which the module did not hold, and the stage removed it: run go mod download and commit go.sum\n')
    assert.throws(() => readFileSync(join(mod, 'go.sum')), { code: 'ENOENT' })
  })
  // go vet rewrites go.mod: the stage stops there, before go test
  withStub(GO_MOD, ({ script, mod }) => {
    const r = script({ STUB_VET_MOD: `${GO_MOD}// changed\n` })
    assert.equal(r.out, 'failed\tgo vet ./... changed go.mod, and the stage put back what it found: run go vet ./... and commit go.mod\n')
    assert.equal(readFileSync(join(mod, 'go.mod'), 'utf8'), GO_MOD)
    assert.equal(r.calls.at(-1).split(' | ')[0], 'go vet ./...')
  }, SUM)
})

// --- the stage's lines in scripts/ci/commit.sh, against a stub node ---

function goLines() {
  const lines = COMMIT_SH.split('\n')
  const at = lines.findIndex(line => line.includes('node scripts/go-check.mjs'))
  return { lines, at, run: lines.slice(at, at + 2) }
}

function ciStage(nodeSays) {
  const stageFn = STAGE_FN
  const { run } = goLines()
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-go-'))
  try {
    mkdirSync(join(dir, '.ci'))
    mkdirSync(join(dir, 'bin'))
    writeFileSync(join(dir, 'says.txt'), nodeSays)
    writeFileSync(join(dir, 'bin/node'), '#!/bin/sh\necho "$*" >> calls.txt\ncat says.txt\n')
    chmodSync(join(dir, 'bin/node'), 0o755)
    const r = spawnSync('bash', ['-c', ['set -u', stageFn, ...run].join('\n')], { cwd: dir, encoding: 'utf8', env: callerEnv({ PATH: `${join(dir, 'bin')}:${process.env.PATH}` }) })
    return { code: r.status, calls: readFileSync(join(dir, 'calls.txt'), 'utf8'), stages: readFileSync(join(dir, '.ci/stages.tsv'), 'utf8') }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('ci.sh runs the go stage in the commit part, which leaves out nothing for SKYGGN_SKIP_TERMINAL, before the script specs', () => {
  const { lines, at } = goLines()
  assert.ok(at > 0, 'commit.sh runs scripts/go-check.mjs')
  const parts = ['ci.sh', 'ci/lib.sh', 'ci/head.sh', 'ci/sessions.sh', 'ci/stack.sh', 'ci/tests.sh', 'ci/commit.sh'].map(f => readFileSync(join(ROOT, 'scripts', f), 'utf8'))
  assert.equal(parts.flatMap(text => text.split('\n')).filter(line => line.includes('scripts/go-check.mjs') && !line.trim().startsWith('#')).length, 1)
  // the commit part runs whatever SKYGGN_SKIP_TERMINAL says: the skip blocks are the head's and the lanes'
  assert.doesNotMatch(COMMIT_SH, /SKYGGN_SKIP_TERMINAL/)
  // ci.sh sources commit.sh in its commit part alone, in the else of the if that writes go as skipped in the build part
  const ci = CI_SH.split('\n')
  const buildOnly = ci.indexOf('  if [ "$PART" = build ]; then')
  const commitStart = ci.findIndex((line, i) => i > buildOnly && line === '  else')
  const commitEnd = ci.findIndex((line, i) => i > commitStart && line === '  fi')
  assert.ok(buildOnly > 0 && commitStart > buildOnly && commitEnd > commitStart)
  assert.deepEqual(ci.filter(line => line.includes('scripts/ci/commit.sh') && !line.trim().startsWith('#')), ['    . scripts/ci/commit.sh'])
  assert.ok(ci.slice(commitStart, commitEnd).includes('    . scripts/ci/commit.sh'), 'commit.sh is sourced in the commit part')
  assert.ok(ci.slice(buildOnly, commitStart).some(line => /^ {4}stage go skipped /.test(line)), 'the build part writes go as skipped')
  const specs = lines.findIndex(line => line.includes('node --test scripts/specs/'))
  assert.ok(specs > 0 && at < specs, 'the go stage is before the script specs')
  // the stage's two lines stand at commit.sh's top level
  assert.match(lines[at], /^IFS=/)
  assert.match(lines[at + 1], /^stage go /)
})

test('the go stage records what the script printed, a stage that printed nothing fails, and the summary fails only a failed one', () => {
  const passed = ciStage('passed\tgo1.26.10: 3 tests passed, gofmt and go vet clean, the module cache verified\n')
  assert.equal(passed.calls, 'scripts/go-check.mjs\n')
  assert.equal(passed.stages, 'go\tpassed\tgo1.26.10: 3 tests passed, gofmt and go vet clean, the module cache verified\n')
  assert.equal(ciStage('skipped\tno go on the PATH: the dashboards\' code was not checked\n').stages, 'go\tskipped\tno go on the PATH: the dashboards\' code was not checked\n')
  assert.equal(ciStage('').stages, 'go\tfailed\tthe go check printed no stage: see .ci/go.log\n')
  const read = stages => summarize({ steps: [], stages: stages.trim().split('\n').map(l => { const [name, status, why] = l.split('\t'); return { name, status, why } }), images: [] })
  assert.equal(read(ciStage('skipped\tno go on the PATH\n').stages).ok, true)
  assert.match(read(ciStage('skipped\tno go on the PATH\n').stages).text, /^ {2}SKIPPED +go: no go on the PATH$/m)
  assert.equal(read(ciStage('failed\tgo vet: x\n').stages).ok, false)
  assert.equal(read(ciStage('').stages).ok, false)
})

// The module's name, the repo's address: what `go install` from outside finds it by.
const MODULE = 'github.com/ymur-studio/skyggn'
// Each place in a text that names a package of the module by a path outside the module, each line
// about go.mod that names another module, and each sentence that names the Go module as another.
const moduleWrong = text => [
  ...[...text.matchAll(/skyggn\/(?:internal|cmd)\//g)].filter(m => {
    const from = m.index + 'skyggn'.length - MODULE.length
    return from < 0 || text.slice(from, m.index + 'skyggn'.length) !== MODULE || /[\w.\-/]/.test(text[from - 1] ?? '')
  }).map(m => text.slice(Math.max(0, m.index - 30), m.index + 30)),
  ...[...text.matchAll(/`go\.mod`[^\n]*?(?:\bmodule `([^`]+)`|`module ([^`\s]+)`)/g)].filter(m => (m[1] ?? m[2]) !== MODULE).map(m => m[0]),
  ...[...text.matchAll(/\bGo module(?: is| named|,)? `([^`]+)`/gi)].filter(m => m[1] !== MODULE).map(m => m[0]),
]
const treeTexts = (dir = ROOT, rel = '') => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  // this file holds the plants below
  if (['node_modules', '.git', '.ci'].includes(e.name) || `${rel}${e.name}` === 'scripts/specs/go-check.spec.mjs') return []
  if (e.isDirectory()) return treeTexts(join(dir, e.name), `${rel}${e.name}/`)
  if (!e.isFile() || /\.(png|jpe?g|gif|ico|woff2?)$/i.test(e.name)) return []
  return [[`${rel}${e.name}`, readFileSync(join(dir, e.name), 'utf8')]]
})

test("the module is named by the repo's address, and every import of its own packages, the needed tests' package, each line about go.mod and each sentence naming the Go module follow it", () => {
  // go.mod's own line, as Go reads it: a comment after it is no part of the name
  const named = text => /^module (\S+)[ \t]*(?:\/\/.*)?$/m.exec(text)?.[1]
  assert.equal(named(readFileSync(join(ROOT, 'go.mod'), 'utf8')), MODULE)
  for (const valid of [`module ${MODULE}\n`, `module ${MODULE} // the repo\n`, `module ${MODULE}\t// the repo\n`]) assert.equal(named(valid), MODULE, valid)
  for (const planted of ['module skyggn\n', `module ${MODULE}x // the repo\n`, `module github.com/ymur-dev/skyggn // ${MODULE}\n`]) assert.notEqual(named(planted), MODULE, planted)
  assert.ok(NEEDED_TESTS.package.startsWith(`${MODULE}/`), NEEDED_TESTS.package)
  const texts = treeTexts()
  assert.ok(texts.some(([rel]) => rel === 'internal/dashboards/usage.go') && texts.some(([rel]) => rel === 'CLAUDE.md'), 'the tree was read')
  assert.deepEqual(texts.flatMap(([rel, text]) => moduleWrong(text).map(w => `${rel}: ${w}`)), [])
  // the imports are there to be judged: each file that imports a package of its own module does so under it
  for (const rel of ['cmd/skyggn-dashboards/main.go', 'internal/dashboards/usage.go', 'internal/dashboards/panels.go', 'internal/dashboards/overview.go']) {
    assert.match(readFileSync(join(ROOT, rel), 'utf8'), new RegExp(`^\\t"${MODULE.replaceAll('.', '\\.')}/internal/(?:dashboards|queries)"$`, 'm'), rel)
  }
  // planted: the bare name, another owner, a longer path that ends in it, each in an import, a doc line and go.mod's own line
  for (const planted of ['\t"skyggn/internal/queries"\n', '\t"github.com/ymur-dev/skyggn/internal/queries"\n', '\t"example.com/github.com/ymur-studio/skyggn/cmd/x"\n', 'imported by skyggn/internal/dashboards', '`go.mod` (module `skyggn`, `go 1.26.0`', '| `go.mod` | the module `github.com/ymur-dev/skyggn`, `go 1.26.0`', '| `go.mod` | `module skyggn`, `go 1.26.0`', 'The Go module is `skyggn`.', 'the go module `github.com/ymur-dev/skyggn`']) {
    assert.ok(moduleWrong(planted).length > 0, planted)
  }
  // valid: the module's own paths, a folder named for the command, and another module named in prose
  for (const valid of [`\t"${MODULE}/internal/queries"\n`, `?   \t${MODULE}/cmd/skyggn-dashboards\t[no test files]`, 'cmd/skyggn-dashboards/main.go', 'a module `let` lives with what assigns it', '`go.mod` and `go.sum` left as they are', 'with `go.mod` made to name v0.0.23, which the module cache does not hold', '| `go.mod` | `module github.com/ymur-studio/skyggn`, `go 1.26.0` |', `The Go module is \`${MODULE}\`.`]) {
    assert.deepEqual(moduleWrong(valid), [], valid)
  }
})
