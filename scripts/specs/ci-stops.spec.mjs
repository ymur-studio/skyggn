// scripts/ci.sh in lanes (SKYGGN_CI_LANES=1) stopped by a signal: every lane ends, nothing is left behind,
// and each stack check's tear-down is waited for. Every run is of the whole of ci.sh and its part files in a
// made-up mod, with a stub claude and a stub node first on the PATH, and a stand-in for each stack check: a
// real claude, a real check and a real stack are never run.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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
// ci.sh waits up to 120 s for a stack check's tear-down: a run still there well past that never ends. A test
// that stops runs has its time and one such wait, so a hung run fails it by name.
const BOUND_MS = 150_000
const BOUNDED = { timeout: LONG.timeout + BOUND_MS }

// The stubs note each call in STUB_LOG. A step named in STUB_TIMED notes its start and end, in ms, and
// its nice value, in STUB_TIMES, and sleeps STUB_SLEEP seconds between; a step named in STUB_HANG notes
// its pid in STUB_PIDS and sleeps 30 seconds. One also named in STUB_HELD leaves a sleep that ignores INT,
// TERM and HUP (its pid in STUB_HELD_PIDS), whose parent then moves to a session of its own and never reaps
// it (the parent's pid in STUB_HOLDERS): once killed, that sleep stays there until the parent ends. node
// notes the offsets each stack check and the specs were handed, whether the Grafana check ran under its
// lock (in STUB_LOCKS, else .ci/.lock), and how many SKYGGN_CI_ settings the specs were handed; with
// STUB_NESTED set, the specs run a held step of their own, as a spec's made-up ci.sh does. With STUB_CHECK
// naming a node program, each stack check is that program, run by the real node. Each answers as the real
// program answers a green run.
const NOTE = `now() { "$STUB_NODE" -e 'process.stdout.write(String(Date.now()))'; }
timed() {
  case " \${STUB_TIMED-} " in *" $1 "*) ;; *) return ;; esac
  s="$(now)"; sleep "\${STUB_SLEEP:-1}"; echo "$1 $s $(now) $(ps -o ni= -p $$ | tr -d ' ')" >> "$STUB_TIMES"
}
hang() {
  case " \${STUB_HANG-} " in *" $1 "*) ;; *) return ;; esac
  echo "$$" >> "$STUB_PIDS"; sleep 30 & echo "$!" >> "$STUB_PIDS"
  case " \${STUB_HELD-} " in *" $1 "*) ( (trap '' INT TERM HUP; exec sleep 30) & echo "$!" >> "$STUB_HELD_PIDS"; exec setsid sleep 30 ) > /dev/null 2>&1 < /dev/null & echo "$!" >> "$STUB_HOLDERS" ;; esac
  wait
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
  --test) echo "offset specs \${SKYGGN_GRAFANA_OFFSET-none} held \${SKYGGN_SPEC_HELD_OFFSETS-none}" >> "$STUB_LOG"
    echo "env specs $(env | grep -c '^SKYGGN_CI_')" >> "$STUB_LOG"
    if [ -n "\${STUB_NESTED-}" ]; then bash -c 'set -u; . scripts/ci/lib.sh; held heavy true' && echo 'env nested held ran' >> "$STUB_LOG"; fi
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
    log: join(top, 'calls.log'), times: join(top, 'times.log'), pids: join(top, 'pids.log'), held: join(top, 'held.log'), holders: join(top, 'holders.log'),
  }
  const env = extra => callerEnv({
    PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: top, TMPDIR: join(top, 'tmp'), STUB_NODE: process.execPath,
    STUB_LOG: files.log, STUB_TIMES: files.times, STUB_PIDS: files.pids, STUB_HELD_PIDS: files.held, STUB_HOLDERS: files.holders,
    SKYGGN_ALT_CLAUDE: 'none', SKYGGN_CLAUDE: undefined, SKYGGN_SKIP_TERMINAL: undefined, SKYGGN_CI_PART: undefined, SKYGGN_CI_LANES: undefined,
    SKYGGN_CI_LOCK: undefined, SKYGGN_GRAFANA_OFFSET: undefined, SKYGGN_CI_GRAFANA_OFFSET: undefined, SKYGGN_CI_ALLOY_OFFSET: undefined, SKYGGN_CI_HELD_OFFSETS: undefined,
    SKYGGN_SPEC_HELD_OFFSETS: undefined, STUB_LOCKS: undefined, STUB_NESTED: undefined, STUB_CHECK: undefined, STUB_HELD: undefined, ...extra,
  })
  const lines = f => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
  return {
    top, dir, env, files,
    calls: () => lines(files.log),
    stages: () => (existsSync(join(dir, '.ci/stages.tsv')) ? lines(join(dir, '.ci/stages.tsv')) : undefined),
    times: () => lines(files.times).map(l => { const [name, start, end, nice] = l.split(' '); return { name, start: Number(start), end: Number(end), nice: Number(nice) } }),
    pids: () => lines(files.pids).map(Number),
    held: () => lines(files.held).map(Number),
    holders: () => lines(files.holders).map(Number),
    tmpLeft: () => readdirSync(join(top, 'tmp')),
    done: () => rmSync(top, { recursive: true, force: true }),
  }
}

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

// The tear-down of each real stack check: its reset, in a group of its own.
test('each stack check runs its tear-down\'s reset in a process group of its own', () => {
  assert.match(read('scripts/grafana-check.mjs'), /spawnSync\('node', \[join\(ROOT, 'scripts\/grafana\.mjs'\), 'reset', '--yes'\], \{[^}]*\}, encoding: 'utf8', timeout: 60000, detached: true \}\)/)
  const alloy = read('scripts/grafana-alloy-check.mjs')
  assert.match(alloy, /\n {2}apart = true\n {2}if \(existsSync\(join\(work, 'data'\)\)\) command\('reset', '--yes'\)\n {2}apart = false\n/)
  assert.match(alloy, /spawnSync\('node', \[COMMAND, \.\.\.args\], \{ [^\n]*detached: apart \}\)/)
})

// ci.sh in lanes, stopped by a signal while each lane runs: the tests lane in plugin test, holding the heavy
// lock. `to` is the run's process group, as a terminal's Ctrl-C and a kill of the group send it, or ci.sh
// alone; `inner` is ci.sh alone in a group another shell leads, as when a script runs it. With `held`, the
// tests lane's step also leaves a sleep held by a parent that never reaps it (STUB_HELD): once that sleep is
// killed, its parent is killed (`released`) only on seeing a `sleep` of ci.sh's own, its look while it
// waits, so a ci.sh that does not wait ends with the sleep still there. With `held` 'kept', the parent is
// never killed while ci.sh runs, so its wait for the killed sleep runs to its bound.
async function stoppedInLanes(signal, { to = 'group', texts = {}, held } = {}) {
  const m = madeUp(texts)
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
  const psOf = (...args) => spawnSync('ps', args, { encoding: 'utf8' }).stdout.split('\n').map(s => s.trim()).filter(Boolean)
  try {
    const ciPid = join(m.top, 'ci.pid')
    const args = to === 'inner' ? ['-c', `bash "${join(m.dir, 'scripts/ci.sh')}" & echo "$!" > "${ciPid}"; wait "$!"`] : [join(m.dir, 'scripts/ci.sh')]
    child = spawn('bash', args, { cwd: m.top, detached: true, stdio: 'ignore', env: m.env({ SKYGGN_CI_LANES: '1', STUB_HANG: 'agents alloy tests', ...(held ? { STUB_HELD: 'tests' } : {}) }) })
    const ended = new Promise(resolve => child.on('exit', (code, sig) => resolve({ code, sig })))
    // with `held`, the sleep there, and its parent in a session of its own
    const apart = () => m.held().length === 1 && psOf('-o', 'comm=', '-p', String(m.held()[0]))[0] === 'sleep' && m.holders().length === 1 && psOf('-o', 'sid=', '-p', String(m.holders()[0]))[0] === String(m.holders()[0])
    const ready = () => m.pids().length >= 6 && (!held || apart())
    for (let i = 0; i < 300 && !ready(); i++) await new Promise(resolve => setTimeout(resolve, 50))
    // reached: every lane is at work, the tests' copy is there and the heavy lock is held
    assert.equal(m.pids().length, 6, 'the three lanes never all started')
    assert.ok(!held || apart(), 'the held sleep never started')
    assert.equal(m.tmpLeft().length, 1)
    assert.deepEqual(readdirSync(join(m.dir, '.ci/.lock')), ['heavy'])
    const pids = [...m.pids(), ...m.held()]
    const at = Date.now()
    const ciOwn = to === 'inner' ? Number(readFileSync(ciPid, 'utf8')) : child.pid
    process.kill(to === 'group' ? -child.pid : ciOwn, signal)
    const holding = held && held !== 'kept' && (async () => {
      // the held sleep killed, then a look of ci.sh's after that
      while (!over && !(psOf('-o', 'stat=', '-p', String(m.held()[0]))[0] ?? '').startsWith('Z')) await new Promise(resolve => setTimeout(resolve, 50))
      while (!over) {
        if (psOf('-o', 'comm=', '--ppid', String(ciOwn)).includes('sleep')) return release()
        await new Promise(resolve => setTimeout(resolve, 50))
      }
    })()
    const end = await within(ended)
    over = true
    assert.ok(!end.hung, `ci.sh still ran ${BOUND_MS / 1000} s after the ${signal}`)
    const ms = Date.now() - at
    // a process killed with the group may take a moment to be gone
    if (signal === 'SIGKILL') await new Promise(resolve => setTimeout(resolve, 500))
    const alive = pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
    await holding
    const wasReleased = released
    release()
    // what a planted run leaves is stopped here, by its own pids and their groups: a lane of its own goes too
    killAll(alive)
    left = false
    const lock = join(m.dir, '.ci/.lock')
    return { ...end, ms, alive, held: m.held(), released: wasReleased, tmpLeft: m.tmpLeft(), locks: existsSync(lock) ? readdirSync(lock) : [] }
  } finally {
    // a run that went wrong is stopped whole, so this file still ends
    over = true
    if (left) {
      if (child) try { process.kill(-child.pid, 'SIGKILL') } catch {}
      killAll([...m.pids(), ...m.held()])
    }
    release()
    m.done()
  }
}

test('a stop while the lanes run ends every lane, and leaves no lock and no copy of the mod', BOUNDED, async () => {
  const stops = [['SIGINT', 130, 'group'], ['SIGTERM', 143, 'group'], ['SIGHUP', 129, 'group'], ['SIGTERM', 143, 'run'], ['SIGHUP', 129, 'run'], ['SIGTERM', 143, 'inner']]
  for (const [signal, code, to] of stops) {
    const said = `${signal} to the ${to}`
    const end = await stoppedInLanes(signal, { to })
    assert.equal(end.code, code, `${said}: ${JSON.stringify(end)}`)
    // at once, not when the lanes' steps end by themselves, 30 s on
    assert.ok(end.ms < 10_000, `${said}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], said)
    assert.deepEqual(end.tmpLeft, [], said)
    assert.deepEqual(end.locks, [], said)
  }
})

test('what a stop killed is gone before ci.sh ends, though a parent that never reaps it holds it there a while; one never let go is waited for within a bound', BOUNDED, async () => {
  // the KILL at the first look, not two minutes on. The signal goes to ci.sh alone, so the held sleep's
  // parents are still there when ci.sh names what is under its lanes.
  const ci = read('scripts/ci.sh')
  const bound = 'until=$((SECONDS + 120))'
  assert.equal(ci.split(bound).length, 2)
  const at = ci.replace(bound, 'until=0')
  for (const [signal, code, to] of [['SIGINT', 130, 'run'], ['SIGTERM', 143, 'inner']]) {
    const said = `${signal} to the ${to}`
    const end = await stoppedInLanes(signal, { to, held: true, texts: { 'scripts/ci.sh': at } })
    assert.equal(end.code, code, `${said}: ${JSON.stringify(end)}`)
    // ci.sh still waited after the KILL, and ended only once the parent had let the sleep go
    assert.ok(end.released, `${said}: ${JSON.stringify(end)}`)
    assert.ok(end.ms < 10_000, `${said}: ${end.ms} ms`)
    assert.deepEqual(end.alive, [], said)
    assert.deepEqual(end.locks, [], said)
  }
  // a parent that never lets the sleep go: ci.sh waits past two ticks of SECONDS, as a fixed pause does
  // not, and then ends, as a wait with no bound does not
  const kept = await stoppedInLanes('SIGTERM', { to: 'inner', held: 'kept', texts: { 'scripts/ci.sh': at } })
  assert.equal(kept.code, 143, JSON.stringify(kept))
  assert.ok(kept.ms >= 2000 && kept.ms < 10_000, `the held sleep kept: ${kept.ms} ms`)
  assert.equal(kept.held.length, 1, JSON.stringify(kept))
  assert.ok(kept.alive.includes(kept.held[0]), JSON.stringify(kept))
  // planted: no wait after the KILL, and ci.sh ends while the sleep it killed is still there
  const wait = '        while [ -n "$(in_group " $(echo $left) ")" ] && [ "$SECONDS" -lt "$until" ]; do sleep 0.2; done\n'
  assert.equal(at.split(wait).length, 2)
  const planted = await stoppedInLanes('SIGTERM', { to: 'inner', held: true, texts: { 'scripts/ci.sh': at.replace(wait, '') } })
  assert.equal(planted.code, 143, JSON.stringify(planted))
  assert.equal(planted.released, false, JSON.stringify(planted))
  assert.equal(planted.held.length, 1, JSON.stringify(planted))
  assert.ok(planted.alive.includes(planted.held[0]), JSON.stringify(planted))
})

test('a kill of the run\'s process group ends every lane and every check, as it does one step at a time', BOUNDED, async () => {
  const end = await stoppedInLanes('SIGKILL')
  assert.equal(end.sig, 'SIGKILL')
  assert.deepEqual(end.alive, [])
  // planted: each lane a process group of its own, which the kill never reaches
  const ci = read('scripts/ci.sh')
  const first = '  (CI_LANE=1; ci_traps; CI_STAGES=.ci/stages.stack.tsv;'
  assert.ok(ci.includes(first))
  const planted = await stoppedInLanes('SIGKILL', { texts: { 'scripts/ci.sh': ci.replace(first, `  set -m\n${first}`) } })
  assert.notDeepEqual(planted.alive, [])
})
