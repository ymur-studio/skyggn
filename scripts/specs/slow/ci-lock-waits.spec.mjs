// The lock a heavy step holds (held in scripts/ci/lib.sh), where it waits, before a release: a holder that is
// gone or lives, a mark left by a taker, a stop while a taker drops a gone holder, many takers at once. Each run
// of held is lib.sh sourced in a made-up mod (scripts/specs/ci-stubs.mjs), with stubs first on the PATH where a
// test needs them. The lock's own rules on every change are in ci-lock.spec.mjs.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { LONG, RUN_MS, deadPid, held, lockTree as madeUp, overlaps, read } from '../ci-stubs.mjs'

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
