// What the go stage comes to in the summary: the dashboards' Go code (cmd/, internal/) checked with
// the Go toolchain on the PATH, offline, from the module cache alone. Pure: scripts/go-check.mjs runs
// the commands and hands their answers here, and a spec hands planted ones.
//
// Each answer is { code, out, err } as the command left it (code null when it was stopped), or
// { missing: true } when there was no command to run.

// What every go command runs with: no module is fetched and no checksum database is asked (go.sum,
// which the repo holds, is what a module is checked against), a command that builds leaves go.mod
// as it is, the Go found is the one used, and no go.work above the repo changes what is built.
// `go mod download` still writes a hash go.sum lacks, so scripts/go-check.mjs holds go.mod and
// go.sum to the bytes it found (moduleChanges).
export const GO_ENV = { GOPROXY: 'off', GOSUMDB: 'off', GOFLAGS: '-mod=readonly', GOTOOLCHAIN: 'local', GOWORK: 'off' }

// The files of the module that no command of the stage may change.
export const MODULE_FILES = ['go.mod', 'go.sum']

// The tests whose pass the stage needs, in the package that holds them: the files of
// grafana/dashboards are what the code renders, and the folder holds the listed dashboards alone.
export const NEEDED_TESTS = { package: 'github.com/ymur-studio/skyggn/internal/dashboards', tests: ['TestFilesEqualTheCode', 'TestTheFolderHoldsTheListedDashboardsAlone'] }

// Which of MODULE_FILES a command changed: `found` and `now` give each file's bytes (a Buffer), or
// null when the file is not there. One { file, wrote } for each file whose bytes differ, `wrote`
// true when the file was not there before.
export function moduleChanges(found, now) {
  return MODULE_FILES.flatMap(file => {
    const a = found?.[file] ?? null
    const b = now?.[file] ?? null
    if (a === null && b === null) return []
    if (a !== null && b !== null && Buffer.compare(a, b) === 0) return []
    return [{ file, wrote: a === null }]
  })
}

// The version go.mod's `go` line names ('1.26'), or '' when it names none.
export function goLineOf(goMod) {
  return /^go[ \t]+(\d+\.\d+(?:\.\d+)?(?:(?:rc|beta)\d+)?)[ \t]*(?:\/\/.*)?$/m.exec(String(goMod ?? ''))?.[1] ?? ''
}

// The version `go version` printed ('go1.26.10'), or '' when it names none.
export function goVersionOf(text) {
  return /\bgo(\d+\.\d+(?:\.\d+)?(?:(?:rc|beta)\d+)?)\b/.exec(String(text ?? ''))?.[0] ?? ''
}

// A version as numbers: [major, minor, patch, release], where a release candidate or beta has a
// release of -1 and comes before the version's .0.
function partsOf(version) {
  const m = /^(?:go)?(\d+)\.(\d+)(?:\.(\d+))?((?:rc|beta)\d+)?$/.exec(version)
  if (!m) return undefined
  return { numbers: [Number(m[1]), Number(m[2]), Number(m[3] ?? 0), m[4] ? -1 : 0], patch: m[3] !== undefined || Boolean(m[4]) }
}

// Whether the Go found is older than go.mod's line. A line of two numbers names a language
// version, which any release of it meets, its release candidates included (go1.26rc1 meets 1.26).
export function olderThan(version, goLine) {
  const have = partsOf(version)
  const want = partsOf(goLine)
  if (!have || !want) return false
  const length = want.patch ? 4 : 2
  for (let i = 0; i < length; i++) {
    if (have.numbers[i] !== want.numbers[i]) return have.numbers[i] < want.numbers[i]
  }
  return false
}

// The first line of a command's own words, a line that only names a package (`# skyggn/...`)
// passed over.
export function firstLine(answer) {
  const lines = `${answer?.err ?? ''}\n${answer?.out ?? ''}`.split('\n').map(l => l.trim())
  return lines.find(l => l && !l.startsWith('#')) ?? ''
}

// The events of `go test -json`, one a line; a line that is not one is passed over.
function eventsOf(text) {
  return String(text ?? '').split('\n').flatMap(line => {
    if (!line.startsWith('{')) return []
    try {
      return [JSON.parse(line)]
    } catch {
      return []
    }
  })
}

// What `go test -json` says: the tests that passed, failed and were skipped (a test's subtests
// not counted apart from it), and the first line that says what failed: the first a failing test
// wrote of its own (not go test's === and --- lines), else the first a build that failed wrote,
// else the first a failing package wrote.
export function testsOf(text) {
  const events = eventsOf(text)
  const top = e => typeof e.Test === 'string' && e.Test !== '' && !e.Test.includes('/')
  const count = action => events.filter(e => e.Action === action && top(e)).length
  const failing = new Set(events.filter(e => e.Action === 'fail' && e.Test).map(e => `${e.Package}\t${e.Test}`))
  const said = list => list.map(e => String(e.Output ?? '').trim()).find(l => l && !l.startsWith('#') && !/^(?:===|---) /.test(l) && !/^(?:FAIL|ok|PASS)\b/.test(l)) ?? ''
  const why = said(events.filter(e => e.Action === 'output' && e.Test && failing.has(`${e.Package}\t${e.Test}`)))
    || said(events.filter(e => e.Action === 'build-output'))
    || said(events.filter(e => e.Action === 'output' && !e.Test && events.some(f => f.Action === 'fail' && !f.Test && f.Package === e.Package)))
  return { passed: count('pass'), failed: count('fail'), skipped: count('skip'), why }
}

// Each test of NEEDED_TESTS that `go test -json` does not show passing in its package, with what
// the events show of it: 'skipped', 'failed', or 'not run' when they hold no end of it.
export function neededMissing(text) {
  const events = eventsOf(text)
  return NEEDED_TESTS.tests.flatMap(test => {
    const ends = events.filter(e => e.Package === NEEDED_TESTS.package && e.Test === test && ['pass', 'fail', 'skip'].includes(e.Action))
    const end = ends.at(-1)?.Action
    if (end === 'pass') return []
    return [{ test, outcome: end === 'skip' ? 'skipped' : end === 'fail' ? 'failed' : 'not run' }]
  })
}

const WANTED = 'SKYGGN_WANT_GO=1 wants it run'
const skipper = want => why => (want ? { status: 'failed', why: `${why}; ${WANTED}` } : { status: 'skipped', why })

// What the go stage comes to before any module is asked for: no go, a go that names no version or
// is older than go.mod's line, or a go.mod with no line. Undefined when the commands that follow
// are to run.
export function goFound({ want = false, version, goLine }) {
  const skip = skipper(want)
  if (!version || version.missing) return skip('no go on the PATH: the dashboards\' code was not checked')
  const found = goVersionOf(version.out)
  if (version.code !== 0 || !found) return skip(`go version named no version (${firstLine(version) || `exit ${version.code}`}): the dashboards' code was not checked`)
  if (!goLine) return { status: 'failed', why: 'go.mod names no go version' }
  if (olderThan(found, goLine)) return skip(`${found} is older than go ${goLine}, the version go.mod names: the dashboards' code was not checked`)
  return undefined
}
const stopped = (name, answer) => (answer.code === null ? `${name} was stopped before it ended` : '')

// What a command that changed go.mod or go.sum comes to: `changed` is { by, files, notBack }, `by`
// the command, `files` what moduleChanges gave, and `notBack` why the bytes found could not be put
// back ('' when they were).
function changedWhy({ by, files, notBack = '' }) {
  const what = files.map(f => (f.wrote ? `wrote ${f.file}, which the module did not hold` : `changed ${f.file}`)).join(' and ')
  const back = notBack
    ? `and the stage could not put back what it found (${notBack})`
    : files.every(f => f.wrote) ? `and the stage removed ${files.length > 1 ? 'them' : 'it'}` : 'and the stage put back what it found'
  return `${by} ${what}, ${back}: run ${by} and commit ${files.map(f => f.file).join(' and ')}`
}

// The stage from each command's answer, in the order the commands run: `go version`, go.mod's line,
// `go mod download -json`, `go mod verify`, `gofmt -l cmd internal`, `go vet ./...`,
// `go test -json ./...`. Without Go, with an older Go, or with the module cache short of what go.mod
// needs, it is skipped (the code was not checked), and failed when `want` says Go is wanted. A
// command that changed go.mod or go.sum (`changed`, after which no command runs) fails it, as does
// a step with no answer after every step before it passed (it did not run), and a go test that
// passes without the NEEDED_TESTS passing.
export function goStage({ want = false, changed, version, goLine, download, verify, gofmt, vet, test }) {
  if (changed) return { status: 'failed', why: changedWhy(changed) }
  const before = goFound({ want, version, goLine })
  if (before) return before
  const skip = skipper(want)
  const failed = why => ({ status: 'failed', why })
  const found = goVersionOf(version.out)

  if (!download) return failed('go mod download did not run')
  if (download.code !== 0) {
    const lookup = /^go: (\S+): module lookup disabled by GOPROXY=off/m.exec(download.err ?? '')
    if (lookup) return skip(`${lookup[1]} is not in the module cache: go mod download fetches it, which needs the network`)
    return failed(stopped('go mod download', download) || `go mod download: ${firstLine(download) || `exit ${download.code}`}`)
  }

  if (!verify) return failed('go mod verify did not run')
  if (verify.code !== 0) return failed(stopped('go mod verify', verify) || `go mod verify: ${firstLine(verify) || `exit ${verify.code}`}`)

  if (!gofmt) return failed('gofmt did not run')
  if (gofmt.missing) return failed('no gofmt beside go')
  if (gofmt.code !== 0) return failed(stopped('gofmt', gofmt) || `gofmt: ${firstLine({ err: gofmt.err }) || `exit ${gofmt.code}`}`)
  const unformatted = String(gofmt.out ?? '').split('\n').map(l => l.trim()).filter(Boolean)
  if (unformatted.length) return failed(`gofmt would change ${unformatted.join(', ')}: run gofmt -w on ${unformatted.length === 1 ? 'it' : 'them'}`)

  if (!vet) return failed('go vet did not run')
  if (vet.code !== 0) return failed(stopped('go vet', vet) || `go vet: ${firstLine(vet) || `exit ${vet.code}`}`)

  if (!test) return failed('go test did not run')
  const tests = testsOf(test.out)
  if (test.code !== 0) return failed(stopped('go test', test) || `go test: ${tests.why || firstLine({ err: test.err }) || `exit ${test.code}`}${tests.failed > 1 ? ` (${tests.failed} tests failed)` : ''}`)
  if (tests.passed === 0) return failed('go test ran no test')
  const missing = neededMissing(test.out)
  if (missing.length) return failed(`go test: ${missing.map(m => `${m.test} ${m.outcome}`).join(' and ')} in ${NEEDED_TESTS.package}; the stage passes only when ${NEEDED_TESTS.tests.join(' and ')} pass there`)
  return { status: 'passed', why: `${found}: ${tests.passed} tests passed${tests.skipped ? `, ${tests.skipped} skipped` : ''}, gofmt and go vet clean, the module cache verified` }
}
