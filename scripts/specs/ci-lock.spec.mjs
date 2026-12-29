// The lock a heavy step holds (held in scripts/ci/lib.sh), and the blocks of ports the specs take beside a run's
// stack checks and each other (quietOffset, freeOffset and giveBack in scripts/specs/fakes.mjs).
// Each run of held is lib.sh sourced in a made-up mod (scripts/specs/ci-stubs.mjs). Where the lock waits, and many
// takers at once, are in slow/ci-lock-waits.spec.mjs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { ports } from '../lib/grafana.mjs'
import { RUN_MS, deadPid, held, lockTree as madeUp, read } from './ci-stubs.mjs'
import { BLOCKS, CLAIMS, OWN_CLAIM, claimsWrong, cleanEnv, freeOffset, giveBack, heldPorts, meetsHeld, portsAt, quietOffset, startOf } from './fakes.mjs'
import { startCase } from './grafana-fakes.mjs'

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

test('a step that waits for a lock ends when the lock folder is removed: it does not run, and the run\'s settings are back', () => {
  const m = madeUp()
  try {
    // the taker's look each second removes the folder: it waits by then, for this spec's own live process
    writeFileSync(join(m.top, 'bin/sleep'), '#!/bin/sh\nrm -rf -- "$STUB_LOCKS"\n')
    chmodSync(join(m.top, 'bin/sleep'), 0o755)
    const lock = join(m.top, 'lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'heavy'), `${process.pid} 1\n`)
    // a taker that goes round for good is killed, and fails the case
    const r = spawnSync('bash', ['-c', 'set -u\n. scripts/ci/lib.sh\nexport SKYGGN_CI_LANES=1\nheld heavy echo ran; echo "rc $?"; trap -p TERM EXIT; env | grep -c "^SKYGGN_CI_"'], { cwd: m.dir, encoding: 'utf8', timeout: 10_000, killSignal: 'SIGKILL', env: m.env({ SKYGGN_CI_LOCK: lock, STUB_LOCKS: lock }) })
    assert.equal(r.error, undefined, `the taker never ended: ${r.stdout}`)
    assert.equal(r.stdout, `waiting for the heavy lock, held by pid ${process.pid}\nno lock folder at ${lock}: the step did not run\nrc 1\n2\n`, r.stderr)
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
  try { return readFileSync(join(CLAIMS, f), 'utf8') === OWN_CLAIM } catch { return false }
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
    // the second block it looks at, after a first it finds busy: its walk steps BLOCKS.step blocks at a time
    const back = (index - BLOCKS.step + count) % count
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
  // a claim of a live process (this one) on the first port of every block both may give
  for (const offset of blockList()) writeFileSync(join(claims, String(portsAt(offset)[0])), `${process.pid}\n`)
  const says = what => `no ${what} ports: every block the specs may take has a port in use, or one claimed in ${claims} by spec processes that still run, as when the specs run twice at once on one machine`
  assert.throws(() => quietOffset(claims), { message: says('quiet') })
  await assert.rejects(freeOffset({}, Math.random, claims), { message: says('free') })
  assert.deepEqual(ownShared(), [])
})

// Every offset BLOCKS holds.
const blockList = () => [...Array(BLOCKS.count).keys()].map(i => BLOCKS.from + i * 10)
// A random for a taker that starts its walk at block `index`.
const at = index => () => (index + 0.5) / BLOCKS.count
// A folder of claims of a test's own, removed when the test ends.
function claimsOf(t) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-ci-lock-claims-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
// The ports a folder of claims holds claims on.
const claimedIn = dir => readdirSync(dir).map(Number).sort((a, b) => a - b)
const sorted = list => [...list].sort((a, b) => a - b)
// The index of a block whose every port is free now, from `start` on, and none of whose ports are in `not`.
async function freeBlock(start, not = []) {
  for (let i = 0; i < BLOCKS.count; i++) {
    const index = (start + i) % BLOCKS.count
    const offset = String(BLOCKS.from + index * 10)
    if (portsAt(offset).some(p => not.includes(p))) continue
    if (await bindsAt(offset)) return index
  }
  throw new Error('no block with every port free')
}

test('no block either taker gives holds a port at or above the temporary ports, where the system picks a port for a listen on port 0', async t => {
  let temporary = 32768
  try { temporary = Number(readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8').trim().split(/\s+/)[0]) || 32768 } catch {}
  for (const offset of blockList()) assert.ok(Math.max(...portsAt(offset)) < temporary, `${offset}: ${Math.max(...portsAt(offset))}`)
  // quietOffset gives one block a folder of claims, each from a random start; freeOffset at either end of the walk
  const got = []
  for (let i = 0; i < 20; i++) got.push(quietOffset(claimsOf(t)))
  got.push(await freeOffset({}, () => 0, claimsOf(t)), await freeOffset({}, () => 0.999999, claimsOf(t)))
  for (const offset of got) assert.ok(Math.max(...portsAt(offset)) < temporary, `${offset}: ${Math.max(...portsAt(offset))} is a temporary port`)
})

test('quietOffset gives one block for a process however often it is called, and cleanEnv holds it', t => {
  const claims = claimsOf(t)
  const first = quietOffset(claims)
  for (let i = 0; i < 5; i++) assert.equal(quietOffset(claims), first)
  assert.deepEqual(claimedIn(claims), sorted(portsAt(first)))
  const dir = claimsOf(t)
  assert.equal(cleanEnv(dir).SKYGGN_GRAFANA_OFFSET, quietOffset())
  assert.equal(cleanEnv(dir).SKYGGN_GRAFANA_OFFSET, quietOffset())
})

test('a claim whose pid has ended, or lives with another start time, is taken over; one of a living process with its own start time is not', async t => {
  const ownStart = startOf(process.pid)
  if (ownStart === undefined) return t.skip('no /proc here: a claim is the pid alone')
  assert.equal(OWN_CLAIM, `${process.pid} ${ownStart}\n`)
  const gone = spawnSync(process.execPath, ['-e', '0']).pid
  const parent = `${process.ppid} ${startOf(process.ppid)}\n`
  const cases = [
    ['an ended pid', `${gone} ${ownStart}\n`, true],
    ['this pid with another start time', `${process.pid} ${Number(ownStart) + 1}\n`, true],
    ['this process', OWN_CLAIM, false],
    ['a living process', parent, false],
  ]
  let index = 0
  for (const [name, text, takenOver] of cases) {
    index = await freeBlock(index + 1)
    const offset = String(BLOCKS.from + index * 10)
    const claims = claimsOf(t)
    for (const port of portsAt(offset)) writeFileSync(join(claims, String(port)), text)
    const got = await freeOffset({}, at(index), claims)
    if (takenOver) {
      assert.equal(got, offset, name)
      for (const port of portsAt(offset)) assert.equal(readFileSync(join(claims, String(port)), 'utf8'), OWN_CLAIM, name)
    } else {
      assert.notEqual(got, offset, name)
      for (const port of portsAt(offset)) assert.equal(readFileSync(join(claims, String(port)), 'utf8'), text, name)
    }
    // no file of a takeover is left beside the claims
    assert.deepEqual(readdirSync(claims).filter(f => !/^\d+$/.test(f)), [], name)
  }
})

test('a block that shares a port with a claimed block is passed over: a block is taken when any of its ports is', async t => {
  let index = Math.floor(BLOCKS.count / 3)
  do index = await freeBlock(index + 1)
  while (!(await bindsAt(String(BLOCKS.from + (index + 10) * 10))))
  const offset = BLOCKS.from + index * 10
  // offsets 100 apart share a port: one's Loki is the other's Grafana
  const near = offset + 100
  assert.ok(portsAt(offset).some(p => portsAt(near).includes(p)))
  const claims = claimsOf(t)
  for (const port of portsAt(offset)) writeFileSync(join(claims, String(port)), OWN_CLAIM)
  const got = await freeOffset({}, at(index + 10), claims)
  assert.notEqual(got, String(near))
  assert.ok(!portsAt(got).some(p => portsAt(offset).includes(p)), got)
})

test('a block one of whose ports another socket holds, Alloy\'s too, is passed over by either taker, and its claim given back', async t => {
  let start = 0
  for (const [taker, which] of [['quiet', 0], ['quiet', -1], ['free', 0], ['free', -1]]) {
    const index = await freeBlock(start)
    start = index + 50
    const offset = String(BLOCKS.from + index * 10)
    const port = portsAt(offset).at(which)
    const server = createServer()
    await new Promise(done => server.listen({ port, host: '127.0.0.1', exclusive: true }, done))
    try {
      const claims = claimsOf(t)
      const got = taker === 'quiet' ? quietOffset(claims, at(index)) : await freeOffset({}, at(index), claims)
      assert.notEqual(got, offset, `${taker}, port ${port}`)
      // only the block given is claimed
      assert.deepEqual(claimedIn(claims), sorted(portsAt(got)), `${taker}, port ${port}`)
    } finally {
      await new Promise(done => server.close(done))
    }
  }
})

test('a start case gives its block back when it is done, once every port is free, and the process never takes it again', async t => {
  const c = await startCase('absent')
  const files = portsAt(c.offset).map(p => join(CLAIMS, String(p)))
  for (const f of files) assert.equal(readFileSync(f, 'utf8'), OWN_CLAIM, f)
  c.done()
  for (const f of files) assert.ok(!existsSync(f) || readFileSync(f, 'utf8') !== OWN_CLAIM, `${f} is still this process's claim`)
  const index = (Number(c.offset) - BLOCKS.from) / 10
  assert.notEqual(await freeOffset({}, at(index), claimsOf(t)), c.offset)
  // a block with a port in use stays claimed
  const claims = claimsOf(t)
  const held = await freeOffset({}, Math.random, claims)
  const server = createServer()
  await new Promise(done => server.listen({ port: portsAt(held)[0], host: '127.0.0.1', exclusive: true }, done))
  try {
    assert.equal(giveBack(held, claims), false)
    assert.deepEqual(claimedIn(claims), sorted(portsAt(held)))
  } finally {
    await new Promise(done => server.close(done))
  }
  assert.equal(giveBack(held, claims), true)
  assert.deepEqual(claimedIn(claims), [])
})
