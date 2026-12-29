// scripts/ci.sh in lanes (SKYGGN_CI_LANES=1) stopped by a signal, before a release: each stack check's tear-down
// is waited for, and nothing is left behind. Every run is of the whole of ci.sh and its part files in a made-up
// mod, with a stub claude and a stub node first on the PATH (scripts/specs/ci-stubs.mjs), and a stand-in for each
// stack check: a real claude, a real check and a real stack are never run. And a spec file stopped at its time
// limit, by the real node.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { LONG, lockTree, madeUp, read } from '../ci-stubs.mjs'

// ci.sh waits up to 120 s for a stack check's tear-down: a run still there well past that never ends. A test
// that stops runs has its time and one such wait, so a hung run fails it by name.
const BOUND_MS = 150_000
const BOUNDED = { timeout: LONG.timeout + BOUND_MS }

// ci.sh's exit, or `hung` when it is still running BOUND_MS on.
const within = ended => Promise.race([ended, new Promise(resolve => setTimeout(() => resolve({ hung: true }), BOUND_MS).unref())])

// Kills each pid that is still running and its process group: a lane run with `set -m`, or a service in a
// session of its own, leads a group the kill of ci.sh's group does not reach. Never this process's own group.
const OWN_GROUP = spawnSync('ps', ['-o', 'pgid=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout.trim()
function killAll(pids) {
  for (const pid of pids) {
    const group = spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim()
    if (/^\d+$/.test(group) && group !== OWN_GROUP) try { process.kill(-Number(group), 'SIGKILL') } catch {}
    try { process.kill(pid, 'SIGKILL') } catch {}
  }
}

// A real stack check is never run here: its lines are read. Each tears its stack down through finish.
const TEARS_DOWN = /^for \(const signal of \['SIGINT', 'SIGTERM', 'SIGHUP'\]\) process\.on\(signal, \(\) => finish\(\{ status: 'failed', why: 'interrupted' \}\)\)$/m
test('both stack checks tear their stacks down on INT, TERM and HUP: a stop in lanes sends TERM', () => {
  for (const f of ['scripts/grafana-check.mjs', 'scripts/grafana-alloy-check.mjs']) assert.match(read(f), TEARS_DOWN, f)
  // planted: a check that answers a Ctrl-C alone
  assert.doesNotMatch(read('scripts/grafana-check.mjs').replace("['SIGINT', 'SIGTERM', 'SIGHUP']", "['SIGINT']"), TEARS_DOWN)
})

// A stack check as the real ones stop: it starts a service in a session of its own, as the stack's are, and
// on INT, TERM or HUP tears down with a reset in a group of its own, which stops the service and takes a
// second (one and a half for the Alloy check, which runs in a lane with no lock), then exits 1. Each notes its
// pid and the service's in STUB_PIDS once its own handlers are set, and in STUB_TORN what it got and when its
// tear-down ended; the service notes in STUB_READY that its TERM handler is set, and in STUB_TORN a TERM that
// reached it.
const CHECK = `const { spawn, spawnSync } = require('node:child_process')
const { appendFileSync } = require('node:fs')
const name = process.argv[2]
const note = s => appendFileSync(process.env.STUB_TORN, name + ' ' + s + '\\n')
const service = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => { require('node:fs').appendFileSync(process.env.STUB_TORN, '" + name + " service got TERM\\\\n'); process.exit(0) }); require('node:fs').appendFileSync(process.env.STUB_READY, '" + name + " ready\\\\n'); setInterval(() => {}, 1000)"], { detached: true, stdio: 'ignore' })
let done = false
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {
  if (done) return
  done = true
  note('got ' + signal)
  const r = spawnSync(process.execPath, ['-e', 'try { process.kill(' + service.pid + ', "SIGKILL") } catch {}; setTimeout(() => {}, ' + (name === 'alloy' ? 1500 : 1000) + ')'], { detached: true, timeout: 60000 })
  note('torn ' + r.status + ' ' + r.signal)
  process.exit(1)
})
appendFileSync(process.env.STUB_PIDS, process.pid + '\\n' + service.pid + '\\n')
setInterval(() => {}, 1000)
`

// ci.sh in lanes with both stack checks as CHECK, stopped by a signal once both checks and both services have
// set their handlers: to its group, which it leads, as a terminal sends it, or (`inner`) to ci.sh alone in a
// group another shell leads, as a driver sends it. What STUB_TORN held when ci.sh had exited, and what was left
// of the checks and the services.
async function stoppedInCheck(signal, { to = 'group', texts = {} } = {}) {
  const m = madeUp(texts)
  let child
  let left = true
  try {
    const torn = join(m.top, 'torn.log')
    const ready = join(m.top, 'ready.log')
    const ciPid = join(m.top, 'ci.pid')
    writeFileSync(join(m.top, 'check.cjs'), CHECK)
    const args = to === 'inner' ? ['-c', `bash "${join(m.dir, 'scripts/ci.sh')}" & echo "$!" > "${ciPid}"; wait "$!"`] : [join(m.dir, 'scripts/ci.sh')]
    child = spawn('bash', args, { cwd: m.top, detached: true, stdio: 'ignore', env: m.env({ SKYGGN_CI_LANES: '1', STUB_CHECK: join(m.top, 'check.cjs'), STUB_TORN: torn, STUB_READY: ready }) })
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    const readied = () => (existsSync(ready) ? readFileSync(ready, 'utf8').split('\n').filter(Boolean).sort() : [])
    for (let i = 0; i < 300 && (m.pids().length < 4 || readied().length < 2); i++) await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal(m.pids().length, 4, 'the two stack checks never both started')
    assert.deepEqual(readied(), ['alloy ready', 'grafana ready'], 'a stack check\'s service never set its TERM handler')
    const pids = m.pids()
    process.kill(to === 'group' ? -child.pid : Number(readFileSync(ciPid, 'utf8')), signal)
    const end = await within(ended)
    assert.ok(!end.hung, `ci.sh still ran ${BOUND_MS / 1000} s after the ${signal}`)
    const said = existsSync(torn) ? readFileSync(torn, 'utf8').split('\n').filter(Boolean).sort() : []
    const alive = pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
    for (const pid of alive) try { process.kill(pid, 'SIGKILL') } catch {}
    left = false
    return { ...end, said, alive }
  } finally {
    // a run that went wrong is stopped whole, so this file still ends
    if (left) {
      if (child) try { process.kill(-child.pid, 'SIGKILL') } catch {}
      killAll(m.pids())
    }
    m.done()
  }
}

// spec_run (scripts/ci/lib.sh) with the real node, on two spec files of its own. The first is stuck in a
// spawnSync, whose child leaves a sleep that holds the file's output: no timer of the file's own can end it.
const STUCK = `import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
test('never ends', () => { spawnSync('sh', ['-c', 'echo "$$" >> "$STUB_PIDS"; sleep 60 & echo "$!" >> "$STUB_PIDS"; wait'], { stdio: 'inherit' }) })
`
test('a spec file stuck in a wait of its own is stopped at its time limit and named as failed, the file after it still runs, and the run ends though what it started still holds its output', LONG, () => {
  // the limit, ten minutes in a run, is 3 s here
  const lib = read('scripts/ci/lib.sh')
  const limit = '\nCI_SPEC_LIMIT=600000\n'
  assert.equal(lib.split(limit).length, 2)
  const m = lockTree({ 'scripts/ci/lib.sh': lib.replace(limit, '\nCI_SPEC_LIMIT=3000\n') })
  const pidsAt = join(m.top, 'pids.log')
  let run
  try {
    mkdirSync(join(m.dir, 'scripts/specs/slow'), { recursive: true })
    for (const file of ['scripts/specs/no-network.mjs', 'scripts/specs/blocking-output.mjs']) writeFileSync(join(m.dir, file), read(file))
    writeFileSync(join(m.dir, 'scripts/specs/slow/a-stuck.spec.mjs'), STUCK)
    writeFileSync(join(m.dir, 'scripts/specs/slow/b-quick.spec.mjs'), "import { test } from 'node:test'\ntest('is quick', () => {})\n")
    const at = Date.now()
    // a run of its own, not a child of this spec's runner, in a process group of its own; one that never ends is killed
    run = spawnSync('bash', ['-c', "set -u\n. scripts/ci/lib.sh\nspec_run 'slow specs' 'scripts/specs/slow/*.spec.mjs' .ci/slow-specs.log 1"], { cwd: m.dir, encoding: 'utf8', detached: true, timeout: 30_000, killSignal: 'SIGKILL', env: m.env({ NODE_TEST_CONTEXT: undefined, STUB_PIDS: pidsAt }) })
    const ms = Date.now() - at
    const log = readFileSync(join(m.dir, '.ci/slow-specs.log'), 'utf8')
    assert.equal(run.error, undefined, `the run never ended: ${log}`)
    assert.ok(ms < 20_000, `${ms} ms`)
    assert.equal(readFileSync(join(m.dir, '.ci/stages.tsv'), 'utf8'), 'slow specs\tfailed\tsee .ci/slow-specs.log\n')
    assert.match(log, /^not ok \d+ - .*a-stuck\.spec\.mjs$/m)
    assert.match(log, /test timed out after 3000ms/)
    assert.match(log, /^ok \d+ - is quick$/m)
    // the shell and its sleep outlive the run
    const pids = readFileSync(pidsAt, 'utf8').trim().split('\n').map(Number)
    assert.deepEqual([pids.length, pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })], [2, pids])
  } finally {
    for (const pid of existsSync(pidsAt) ? readFileSync(pidsAt, 'utf8').split('\n').filter(Boolean) : []) try { process.kill(Number(pid), 'SIGKILL') } catch {}
    // what is left of a run that was killed
    if (run?.pid) try { process.kill(-run.pid, 'SIGKILL') } catch {}
    m.done()
  }
})

test('a stop in lanes waits for each stack check\'s tear-down, which runs in a group of its own, and sends nothing to a stack\'s services', BOUNDED, async () => {
  const stops = [['SIGTERM', 143, 'group'], ['SIGINT', 130, 'group'], ['SIGTERM', 143, 'inner'], ['SIGHUP', 129, 'inner']]
  for (const [signal, code, to] of stops) {
    const what = `${signal} to the ${to}`
    const end = await stoppedInCheck(signal, { to })
    assert.equal(end.code, code, `${what}: ${JSON.stringify(end)}`)
    // both tear-downs ended whole before ci.sh exited, and no TERM reached a service
    assert.deepEqual(end.said.filter(l => / torn | service /.test(l)), ['alloy torn 0 null', 'grafana torn 0 null'], what)
    assert.deepEqual(end.alive, [], what)
  }
  // planted: ci.sh exits as soon as its lanes have, though a check still tears down
  const ci = read('scripts/ci.sh')
  const bound = 'until=$((SECONDS + 120))'
  assert.ok(ci.includes(bound))
  const early = await stoppedInCheck('SIGTERM', { to: 'inner', texts: { 'scripts/ci.sh': ci.replace(bound, 'until=0') } })
  assert.deepEqual(early.said.filter(l => / torn /.test(l)), [], JSON.stringify(early))
  // planted: every process under the lanes stopped, a service in a session of its own too
  const group = "'$2 == g && index(all, \" \" $1 \" \")"
  assert.ok(ci.includes(group))
  const all = await stoppedInCheck('SIGTERM', { to: 'inner', texts: { 'scripts/ci.sh': ci.replace(group, "'index(all, \" \" $1 \" \")") } })
  assert.ok(all.said.some(l => / service got TERM$/.test(l)), JSON.stringify(all))
})
