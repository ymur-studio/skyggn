// The lock a heavy step holds (held in scripts/ci/lib.sh), taken by many shells at once, and the free blocks
// of ports the specs' own stacks take beside a run's stack checks (freeOffset in scripts/specs/fakes.mjs).
// Each run of held is lib.sh sourced in a made-up mod, with stubs first on the PATH where a test needs them.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ports } from '../lib/grafana.mjs'
import { BLOCKS, CLAIMS, callerEnv, claimsWrong, freeOffset, heldPorts, meetsHeld, portsAt, quietOffset } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')
// node's test runner reads `timeout`: several times what the slowest test here takes on a loaded machine
const LONG = { timeout: 120_000 }
// How long a run of bash here may take, then a KILL: a sync run holds node's own limit off until it returns.
const RUN_MS = 60_000

// A made-up mod holding lib.sh as the repo has it, or as `texts` changes it, and builds.sh, which it sources.
// A step that notes its window writes it in STUB_TIMES, with the real node as STUB_NODE.
function madeUp(texts = {}) {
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

// Two windows overlap when one starts before the other ends.
const overlaps = times => times.flatMap((a, i) => times.slice(i + 1).filter(b => a.start < b.end && b.start < a.end).map(b => `${a.name} and ${b.name}`))

// held run alone: lib.sh sourced in a made-up mod, the lock folder named, each step a line of bash.
function held(script, extra = {}, timeout = 20_000) {
  const m = madeUp()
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
const deadPid = () => spawnSync('true').pid

test('held runs its step under the lock and frees it after, when the step fails too', () => {
  const r = held('held heavy sh -c \'cut -d" " -f1 "$1"; exit 3\' - "$SKYGGN_CI_LOCK/heavy"; echo "rc $?"; ls "$SKYGGN_CI_LOCK"')
  assert.match(r.out, /^\d+\nrc 3\n$/, r.out)
  assert.deepEqual(r.locks, [])
  // the pid in the lock is the holder's own shell, a subshell's too
  const sub = held('L="$SKYGGN_CI_LOCK"; (held heavy cut -d" " -f1 "$L/heavy") & echo "$!"; wait')
  const [inLock, shell] = sub.out.trim().split('\n').sort()
  assert.equal(inLock, shell, sub.out)
  // with the lanes off and no lock named, held just runs the step
  const plain = held('held heavy sh -c \'echo ran; exit 4\'; echo "rc $?"; ls -A .ci', { SKYGGN_CI_LOCK: undefined })
  assert.equal(plain.out, 'ran\nrc 4\nkept\n')
})

test('held takes over a lock whose holder is gone, and waits for one whose holder lives', () => {
  const stale = held(`mkdir -p "$SKYGGN_CI_LOCK"; echo "${deadPid()} 1" > "$SKYGGN_CI_LOCK/heavy"; held heavy echo ran; echo "rc $?"`)
  assert.match(stale.out, /^the heavy lock's holder, pid \d+, is gone: taking it over\nran\nrc 0\n$/)
  assert.deepEqual(stale.locks, [])
  const lost = held('mkdir -p "$SKYGGN_CI_LOCK"; : > "$SKYGGN_CI_LOCK/heavy"; held heavy echo ran', {}, 20_000)
  assert.match(lost.out, /^waiting for the heavy lock\nthe heavy lock's holder is gone: taking it over\nran\n$/)
  // a live holder: this spec's own process
  const live = held(`mkdir -p "$SKYGGN_CI_LOCK"; echo "${process.pid} 1" > "$SKYGGN_CI_LOCK/heavy"; held heavy echo ran`, {}, 3000)
  // stopped while it waits: it ends as a stop ends it, and the lock it never held stays its holder's
  assert.equal(live.code, 143, live.out)
  assert.equal(live.out, `waiting for the heavy lock, held by pid ${process.pid}\n`)
  assert.deepEqual(live.locks, ['heavy'])
  // the grafana lock is apart from the heavy one
  const apart = held(`mkdir -p "$SKYGGN_CI_LOCK"; echo "${process.pid} 1" > "$SKYGGN_CI_LOCK/heavy"; held grafana echo ran`)
  assert.equal(apart.out, 'ran\n')
})

test('a taker that read a gone holder never removes the lock taken after it', () => {
  const late = `mkdir -p "$SKYGGN_CI_LOCK"; echo "${process.pid} 2" > "$SKYGGN_CI_LOCK/heavy"; CI_ME=$$; ci_drop "$SKYGGN_CI_LOCK/heavy" "${deadPid()} 1"; cat "$SKYGGN_CI_LOCK/heavy"`
  const r = held(late)
  assert.equal(r.out, `${process.pid} 2\n`)
  assert.deepEqual(r.locks, ['heavy'])
  // a lock another taker is removing at the time is left to it
  const busy = held(`mkdir -p "$SKYGGN_CI_LOCK"; P=${deadPid()}; echo "$P 1" > "$SKYGGN_CI_LOCK/heavy"; : > "$SKYGGN_CI_LOCK/heavy.gone.$P.1"; CI_ME=$$; ci_drop "$SKYGGN_CI_LOCK/heavy" "$P 1"; ls "$SKYGGN_CI_LOCK"`)
  assert.match(busy.out, /^heavy\nheavy\.gone\.\d+\.1\n$/)
  // planted: removed without the look again under the mark
  const lib = read('scripts/ci/lib.sh')
  const again = 'if [ "$(cat "$1" 2> /dev/null)" = "$2" ]; then rm -f -- "$1"; fi'
  assert.ok(lib.includes(again))
  const m = madeUp({ 'scripts/ci/lib.sh': lib.replace(again, 'rm -f -- "$1"') })
  try {
    const lock = join(m.top, 'lock')
    const r2 = spawnSync('bash', ['-c', `set -u\n. scripts/ci/lib.sh\n${late}`], { cwd: m.dir, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL', env: m.env({ SKYGGN_CI_LOCK: lock }) })
    assert.equal(r2.stdout, '')
  } finally {
    m.done()
  }
})

test('a mark left by a taker that is gone is dropped, and the step runs; one whose maker lives is waited for, a look each second', () => {
  const dead = deadPid()
  const plant = mark => `mkdir -p "$SKYGGN_CI_LOCK"; echo "${dead} 4242" > "$SKYGGN_CI_LOCK/heavy"; echo "${mark}" > "$SKYGGN_CI_LOCK/heavy.gone.${dead}.4242"; `
  const r = held(`${plant(`${deadPid()} 7`)}held heavy echo ran; echo "rc $?"; ls "$SKYGGN_CI_LOCK"`, {}, 10_000)
  assert.equal(r.code, 0, r.out)
  assert.equal(r.out, `the heavy lock's holder, pid ${dead}, is gone: taking it over\nran\nrc 0\n`)
  // an empty mark, its maker gone as it made it: dropped after five looks
  const empty = held(`mkdir -p "$SKYGGN_CI_LOCK"; echo "${dead} 4242" > "$SKYGGN_CI_LOCK/heavy"; : > "$SKYGGN_CI_LOCK/heavy.gone.${dead}.4242"; held heavy echo ran`, {}, 20_000)
  assert.equal(empty.code, 0, empty.out)
  assert.match(empty.out, /ran\n$/)
  // a mark whose maker lives (this spec's own process): waited for, never a tight loop
  const live = held(`${plant(`${process.pid} 7`)}held heavy echo ran`, {}, 3000)
  assert.equal(live.code, 143, live.out)
  assert.equal(live.out, `the heavy lock's holder, pid ${dead}, is gone: taking it over\n`)
  assert.deepEqual(live.locks.sort(), ['heavy', `heavy.gone.${dead}.4242`])
  // planted: a mark the taker cannot make read as the lock dropped, as it was: no step runs, in a tight loop
  const lib = read('scripts/ci/lib.sh')
  const busy = '  elif kill -0 "${seen%% *}" 2> /dev/null; then\n    return 1\n  fi\n  ci_drop "$mark" "$seen"\n'
  assert.ok(lib.includes(busy))
  const m = madeUp({ 'scripts/ci/lib.sh': lib.replace(busy, '  fi\n  return 0\n') })
  try {
    const lock = join(m.top, 'lock')
    const p = spawnSync('bash', ['-c', `set -u\n. scripts/ci/lib.sh\n${plant(`${deadPid()} 7`)}held heavy echo ran`], { cwd: m.dir, encoding: 'utf8', timeout: 3000, env: m.env({ SKYGGN_CI_LOCK: lock }) })
    assert.ok(!p.stdout.includes('ran'), p.stdout)
  } finally {
    m.done()
  }
})

test('a stop while a taker drops a gone holder leaves no mark behind', LONG, async () => {
  const lib = read('scripts/ci/lib.sh')
  const run = async text => {
    const m = madeUp(text ? { 'scripts/ci/lib.sh': text } : {})
    let child
    try {
      // cat, slow while a mark is there: the stop lands while the taker holds it (the step's settings are
      // hidden from what held runs, so the lock folder is named to it apart)
      writeFileSync(join(m.top, 'bin/cat'), `#!/bin/sh\nfor f in "$STUB_LOCKS"/*.gone.*; do if [ -e "$f" ]; then : > "$STUB_TIMES"; sleep 2; fi; break; done\nPATH="\${PATH#*:}" exec cat "$@"\n`)
      chmodSync(join(m.top, 'bin/cat'), 0o755)
      const lock = join(m.top, 'lock')
      mkdirSync(lock)
      writeFileSync(join(lock, 'heavy'), `${deadPid()} 4242\n`)
      child = spawn('bash', ['-c', 'set -u\n. scripts/ci/lib.sh\nheld heavy echo ran'], { cwd: m.dir, stdio: 'ignore', detached: true, env: m.env({ SKYGGN_CI_LOCK: lock, STUB_LOCKS: lock }) })
      const ended = new Promise(resolve => child.on('exit', code => resolve(code)))
      for (let i = 0; i < 200 && !existsSync(m.files.times); i++) await new Promise(resolve => setTimeout(resolve, 25))
      assert.ok(existsSync(m.files.times), 'the taker never made its mark')
      child.kill('SIGTERM')
      let timer
      const code = await Promise.race([ended, new Promise(resolve => { timer = setTimeout(() => resolve('hung'), RUN_MS) })])
      clearTimeout(timer)
      assert.notEqual(code, 'hung', `the taker never ended: still running ${RUN_MS / 1000} s after the TERM`)
      child = undefined
      return { code, left: readdirSync(lock).filter(f => f.includes('.gone.')) }
    } finally {
      // a taker that went wrong is stopped whole, with the slow cat under it
      if (child) try { process.kill(-child.pid, 'SIGKILL') } catch {}
      m.done()
    }
  }
  const r = await run()
  assert.equal(r.code, 143)
  assert.deepEqual(r.left, [])
  // planted: the mark not named for the clean-up, so it stays
  const named = '    CI_MARK="$mark"\n'
  assert.ok(lib.includes(named))
  assert.equal((await run(lib.replace(named, ''))).left.length, 1)
})

// Many shells at once, round after round, each trying once to make the same lock file: a round with
// other than one maker. A mkdir that answers 0 to every caller is first on the PATH, as one that is not
// atomic can be: the lock must not hang on it.
function race(lib, { takers = 12, rounds = 40, take = 'ci_make "$F"' } = {}) {
  const m = madeUp(lib ? { 'scripts/ci/lib.sh': lib } : {})
  try {
    writeFileSync(join(m.top, 'bin/mkdir'), `#!/bin/sh\nfor a in "$@"; do case "$a" in -*) ;; *) /bin/mkdir -p "$a" 2> /dev/null ;; esac; done\nexit 0\n`)
    chmodSync(join(m.top, 'bin/mkdir'), 0o755)
    const script = `set -u\n. scripts/ci/lib.sh\nbad=0\nfor r in $(seq ${rounds}); do\n  F="$PWD/.ci/race.$r"; W="$PWD/.ci/won.$r"\n  for t in $(seq ${takers}); do ( CI_ME=$t; if ${take}; then echo "$t" >> "$W"; fi ) & done\n  wait\n  n=$(cat "$W" 2> /dev/null | wc -l | tr -d ' ')\n  if [ "$n" != 1 ]; then bad=$((bad + 1)); fi\ndone\necho "$bad"`
    const r = spawnSync('bash', ['-c', script], { cwd: m.dir, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL', env: m.env({}) })
    return { code: r.status, bad: Number(r.stdout.trim()), out: r.stdout + r.stderr }
  } finally {
    m.done()
  }
}

test('of many shells taking the lock at once, exactly one makes it, round after round, with a mkdir that is not atomic first on the PATH', LONG, () => {
  const r = race()
  assert.equal(r.code, 0, r.out)
  assert.equal(r.bad, 0, r.out)
  // planted: the lock taken by mkdir, as a folder: two callers at once can both be told 0
  assert.ok(race(undefined, { take: 'mkdir "$F"' }).bad > 0)
  // planted: noclobber off, so the file is made whether it is there or not
  const lib = read('scripts/ci/lib.sh')
  assert.ok(lib.includes('  set -C\n'))
  assert.ok(race(lib.replace('  set -C\n', '  set +C\n')).bad > 0)
})

test('of many shells that find the lock\'s holder gone at once, one takes it over at a time, and each step runs once', LONG, () => {
  const dead = deadPid()
  const step = 'sh -c \'if [ -e "$0" ]; then echo clash; fi; : > "$0"; sleep 0.2; rm -f "$0"; echo ran\' "$PWD/.ci/inside"'
  const r = held(`mkdir -p "$SKYGGN_CI_LOCK"; echo "${dead} 4242" > "$SKYGGN_CI_LOCK/heavy"\nfor t in 1 2 3 4 5 6 7 8; do ( held heavy ${step} ) & done\nwait\nls "$SKYGGN_CI_LOCK"`, {}, 50_000)
  assert.equal(r.code, 0, r.out)
  const lines = r.out.split('\n').filter(l => !/^(?:the heavy lock's holder|waiting for the heavy lock)/.test(l)).filter(Boolean)
  assert.deepEqual(lines, Array(8).fill('ran'), r.out)
  assert.deepEqual(r.locks, [])
})

test('three steps under held heavy at once never overlap; each takes the lock in turn', LONG, () => {
  const step = name => `held heavy sh -c 's=$("$STUB_NODE" -e "process.stdout.write(String(Date.now()))"); sleep 1; echo "${name} $s $("$STUB_NODE" -e "process.stdout.write(String(Date.now()))") 0" >> "$STUB_TIMES"'`
  const run = lib => {
    const m = madeUp(lib ? { 'scripts/ci/lib.sh': lib } : {})
    try {
      writeFileSync(join(m.top, 'bin/mkdir'), `#!/bin/sh\nfor a in "$@"; do case "$a" in -*) ;; *) /bin/mkdir -p "$a" 2> /dev/null ;; esac; done\nexit 0\n`)
      chmodSync(join(m.top, 'bin/mkdir'), 0o755)
      const r = spawnSync('bash', ['-c', `set -u\n. scripts/ci/lib.sh\n(${step('one')}) &\n(${step('two')}) &\n(${step('three')}) &\nwait`], { cwd: m.dir, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL', env: m.env({ SKYGGN_CI_LANES: '1' }) })
      return { code: r.status, out: r.stdout + r.stderr, times: m.times(), lockLeft: readdirSync(join(m.dir, '.ci/.lock')) }
    } finally {
      m.done()
    }
  }
  const r = run()
  assert.equal(r.code, 0, r.out)
  assert.equal(r.times.length, 3, r.out)
  assert.deepEqual(overlaps(r.times), [])
  assert.deepEqual(r.lockLeft, [])
  // planted: noclobber off, so every taker makes the lock
  const lib = read('scripts/ci/lib.sh')
  assert.notDeepEqual(overlaps(run(lib.replace('  set -C\n', '  set +C\n')).times), [])
})

test('held puts the run\'s settings back when it can make no lock folder, and the step does not run', () => {
  const m = madeUp()
  try {
    writeFileSync(join(m.top, 'file'), '')
    const run = () => spawnSync('bash', ['-c', 'set -u\n. scripts/ci/lib.sh\nexport SKYGGN_CI_LANES=1\nheld heavy echo ran; echo "rc $?"; env | grep -c "^SKYGGN_CI_"'], { cwd: m.dir, encoding: 'utf8', timeout: RUN_MS, killSignal: 'SIGKILL', env: m.env({ SKYGGN_CI_LOCK: join(m.top, 'file/lock') }) })
    const r = run()
    assert.equal(r.stdout, `no lock folder at ${join(m.top, 'file/lock')}: the step did not run\nrc 1\n2\n`, r.stderr)
    // planted: the settings left hidden from the rest of the run
    const lib = read('scripts/ci/lib.sh')
    const back = '    for v in $hidden; do export "$v"; done\n    return 1\n'
    assert.equal(lib.split(back).length, 2)
    writeFileSync(join(m.dir, 'scripts/ci/lib.sh'), lib.replace(back, '    return 1\n'))
    assert.match(run().stdout, /\nrc 1\n0\n$/)
  } finally {
    m.done()
  }
})

// --- the specs' own stacks beside a run's stack checks ---

const CLASHING = ['14150', '16680', '16780', '17680', '17780', '17890', '17990', '18090', '18890', '18990', '19090']

test('the ports of the held offsets are read from SKYGGN_SPEC_HELD_OFFSETS, and an offset that meets them is known', () => {
  assert.equal(heldPorts({}).size, 0)
  assert.equal(heldPorts({ SKYGGN_SPEC_HELD_OFFSETS: '' }).size, 0)
  const held = heldPorts({ SKYGGN_SPEC_HELD_OFFSETS: '12000, 13000' })
  assert.equal(held.size, 22)
  assert.ok(held.has(15000) && held.has(25345) && held.has(16100))
  assert.deepEqual(portsAt(12000).sort(), [15000, 15100, 15200, 16317, 16318, 16417, 19946, 21090, 21096, 21097, 24345])
  // the 11 blocks of ten between 14000 and 32270 that share a port with 12000 or 13000
  const found = []
  for (let offset = 14000; offset <= 32270; offset += 10) if (meetsHeld(offset, held)) found.push(String(offset))
  assert.deepEqual(found, CLASHING)
  assert.throws(() => heldPorts({ SKYGGN_SPEC_HELD_OFFSETS: '12000,thirteen' }), /SKYGGN_SPEC_HELD_OFFSETS holds thirteen, not an offset/)
})

test('the folder of port claims is refused when it is a link, no folder, another user\'s, or written by others', () => {
  const dir = '/tmp/skyggn-spec-ports-424242'
  const st = (o = {}) => ({ isSymbolicLink: () => !!o.link, isDirectory: () => o.dir ?? true, uid: o.uid ?? 424242, mode: o.mode ?? 0o40700 })
  assert.equal(claimsWrong(dir, st(), 424242), null)
  assert.equal(claimsWrong(dir, st({ mode: 0o40755 }), 424242), null)
  assert.equal(claimsWrong(dir, st({ link: true, dir: false }), 424242), `${dir} is a link: the port claims are kept only in a folder; remove it, then run the specs again`)
  assert.equal(claimsWrong(dir, st({ dir: false }), 424242), `${dir} is no folder: remove it, then run the specs again`)
  assert.equal(claimsWrong(dir, st({ uid: 0 }), 424242), `${dir} belongs to user 0, not 424242: remove it, then run the specs again`)
  assert.equal(claimsWrong(dir, st({ mode: 0o40775 }), 424242), `${dir} can be written by others (mode 775): remove it, then run the specs again`)
  assert.equal(claimsWrong(dir, st({ mode: 0o41777 }), 424242), `${dir} can be written by others (mode 777): remove it, then run the specs again`)
  // with no users, as on Windows, only a link or no folder is refused
  assert.equal(claimsWrong(dir, st({ uid: 0, mode: 0o40777 }), undefined), null)
  assert.equal(claimsWrong(dir, st({ link: true }), undefined), `${dir} is a link: the port claims are kept only in a folder; remove it, then run the specs again`)
})

// What freeOffset gives with `random` starting its walk at block `index`, while this test holds a port of
// each block of `busy`, so the walk passes over them. Each draw claims in a folder of its own under
// `scratch`, removed after it, so no other spec file's claim turns the walk and none of this draw's is left.
let draws = 0
async function drawnAt(index, env, scratch, busy = []) {
  const claims = join(scratch, `draw-${draws++}`)
  const servers = []
  try {
    for (const offset of busy) {
      const server = createServer()
      // a port another program holds is just as busy
      await new Promise(done => server.once('error', done).listen({ port: portsAt(offset)[0], host: '127.0.0.1', exclusive: true }, done))
      servers.push(server)
    }
    return await freeOffset(env, () => (index + 0.5) / BLOCKS.count, claims)
  } finally {
    await Promise.all(servers.map(s => new Promise(done => (s.listening ? s.close(done) : done()))))
    rmSync(claims, { recursive: true, force: true })
  }
}

// The claims this process holds in the shared folder.
const ownShared = () => (existsSync(CLAIMS) ? readdirSync(CLAIMS) : []).filter(f => {
  try { return Number(readFileSync(join(CLAIMS, f), 'utf8')) === process.pid } catch { return false }
})

// Whether every port freeOffset binds to look at a stack at `offset` is free now: a stack running at 12000
// or 13000, as a run's stack checks do beside the specs, holds a port of each clashing block.
async function bindsAt(offset) {
  for (const port of Object.values(ports({ SKYGGN_GRAFANA_OFFSET: offset }))) {
    const free = await new Promise(done => {
      const s = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(true)))
    })
    if (!free) return false
  }
  return true
}

test('freeOffset passes over every block that meets a held offset, at the first look and after a busy block, and with none held can draw one', async t => {
  const scratch = mkdtempSync(join(tmpdir(), 'skyggn-ci-lock-claims-'))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  const env = { SKYGGN_SPEC_HELD_OFFSETS: '12000,13000' }
  const held = heldPorts(env)
  const { from, count } = BLOCKS
  let free = 0
  let drawn = 0
  for (const offset of CLASHING) {
    const index = (Number(offset) - from) / 10
    if (index >= count) continue
    // the first block it looks at: passed over with the offsets held, drawn with none when its ports are free
    const first = await drawnAt(index, env, scratch)
    assert.ok(first !== offset && !meetsHeld(Number(first), held), `${offset}: ${first}`)
    if (await bindsAt(offset)) {
      free++
      if (await drawnAt(index, {}, scratch) === offset) drawn++
    }
    // the second block it looks at, after a first it finds busy: its walk steps 13 blocks at a time
    const back = (index - 13 + count) % count
    const before = from + back * 10
    const second = await drawnAt(back, env, scratch, [before])
    assert.ok(second !== offset && second !== String(before) && !meetsHeld(Number(second), held), `${offset} after ${before}: ${second}`)
  }
  // the draws claimed in their own folders alone
  assert.deepEqual(ownShared(), [])
  if (free === 0) return t.skip('every clashing block has a port in use, as when a stack runs at 12000 or 13000')
  assert.ok(drawn > 0, 'no clashing block was drawn with none held')
})

test('with every block it may give claimed, quietOffset and freeOffset each say so, naming the folder of claims', async t => {
  const scratch = mkdtempSync(join(tmpdir(), 'skyggn-ci-lock-claims-'))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  const claims = join(scratch, 'full')
  mkdirSync(claims, { mode: 0o700 })
  // a claim of a live process (this one) on the first port of every block either may give
  const blocks = [...Array(500).keys()].map(i => 30000 + i * 10).concat([...Array(BLOCKS.count).keys()].map(i => BLOCKS.from + i * 10))
  for (const offset of blocks) writeFileSync(join(claims, String(portsAt(offset)[0])), `${process.pid}\n`)
  assert.throws(() => quietOffset(claims), { message: `no quiet ports: 500 tries each met a port claimed in ${claims} by spec processes that still run, as when the specs run twice at once on one machine` })
  await assert.rejects(freeOffset({}, Math.random, claims), { message: `no free ports: every block the specs may take has a port in use, or one claimed in ${claims} by spec processes that still run, as when the specs run twice at once on one machine` })
  assert.deepEqual(ownShared(), [])
})
