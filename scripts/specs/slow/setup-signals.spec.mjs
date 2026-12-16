// setup's children, in the slower lane: each of step 2's start, step 3's token and step 3's start --to
// under a Ctrl-C, in the three ways a child never answers and as a child that ignores Ctrl-C and SIGTERM;
// a SIGTERM and a SIGHUP while step 2's start runs; a Ctrl-C and a SIGTERM while status never answers;
// and the waits setup makes itself on Docker and on status, each falling to its default within its
// limit, with the line that says what it waits on. setup runs in a process of its own (harness, in
// setup-fakes.mjs) with programs for its children, or in this process with an io of its own; no real
// docker or stack is run. setup.spec.mjs holds a Ctrl-C that a step's child answers as a no on every change.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { runSetup, setupIo } from '../../lib/setup.mjs'
import { cleanEnv, endHangs, fakeDocker, freeOffset, hangProgram, resolveIn, strangerStack } from '../fakes.mjs'
import { CHILD_STEPS, DOCKER_ABSENT, DOCKER_OK, bounded, childCase, groupGone, harness, kept, pidsOf, scratch, statusFacts, underCtrlC, wait } from '../setup-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// A child that ignores SIGINT and SIGTERM, with a sleep of its own in its group; its pid is written
// once its handlers are in place.
function deafProgram(bin, name) {
  const file = join(bin, name)
  writeFileSync(file, `#!${process.execPath}
const fs = require('fs')
const pids = ${JSON.stringify(join(dirname(bin), 'hang.pids'))}
process.on('SIGINT', () => fs.appendFileSync(${JSON.stringify(join(dirname(bin), 'deaf.sigint'))}, 'x'))
process.on('SIGTERM', () => {})
require('child_process').spawn(${JSON.stringify(resolveIn(process.env, 'sleep') ?? '/bin/sleep')}, ['600'], { stdio: 'ignore' })
fs.appendFileSync(pids, process.pid + '\\n')
setInterval(() => {}, 1000)
`, { mode: 0o755 })
  return file
}

for (const name of Object.keys(CHILD_STEPS)) {
  for (const kind of ['node', 'sh', 'trap']) {
    test(`${name} that never answers (${kind}) ends at the Ctrl-C passed on to its group, and setup stops there`, { timeout: 30_000 }, async () => {
      const c = childCase(name, (bin, n) => hangProgram(bin, n, kind))
      try {
        const r = await underCtrlC(c.dir, c.env, c.file)
        assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
        assert.equal(r.end.code, 1, r.text())
        assert.match(r.text(), new RegExp(`setup stopped at ${c.step.at.replace(/[()]/g, '\\$&')}: what is done stays`))
        // no later step
        assert.doesNotMatch(r.text(), /^done: /m)
        for (const pid of pidsOf(c.dir)) {
          const t0 = Date.now()
          while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
          assert.ok(groupGone(pid), `group ${pid} left`)
        }
      } finally {
        endHangs(c.dir)
        rmSync(c.dir, { recursive: true, force: true })
      }
    })
  }
  test(`${name} that ignores Ctrl-C and SIGTERM: one Ctrl-C does not end setup, a second ends the child's group within 7 s`, { timeout: 30_000 }, async () => {
    const c = childCase(name, deafProgram)
    try {
      const r = await underCtrlC(c.dir, c.env, c.file, { sigints: 2, gap: 1000 })
      // after the first, setup and its child still ran, and the child was told
      assert.equal(r.seen[0].hung, true, 'setup ended at the first Ctrl-C')
      assert.equal(readFileSync(join(c.dir, 'deaf.sigint'), 'utf8'), 'x')
      assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
      assert.ok(r.took < 7000, `${r.took} ms`)
      assert.equal(r.end.code, 1)
      assert.match(r.text(), new RegExp(`setup stopped at ${c.step.at.replace(/[()]/g, '\\$&')}: what is done stays`))
      // the child and its sleep: none of the group is left
      const [pid] = pidsOf(c.dir)
      const t0 = Date.now()
      while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
      assert.ok(groupGone(pid), `group ${pid} left`)
    } finally {
      endHangs(c.dir)
      rmSync(c.dir, { recursive: true, force: true })
    }
  })
}

// A SIGTERM or a SIGHUP while a step's child runs: setup ends the child's whole group, a child that
// ignores SIGTERM included, says its stop line and nothing after it, and exits with the signal's code.
for (const [signal, code] of [['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`${signal} while step 2's start runs and ignores it: setup ends its whole group, says its stop line last and exits ${code}`, { timeout: 30_000 }, async () => {
    const c = childCase('step 2\'s start', deafProgram)
    try {
      const r = await underCtrlC(c.dir, c.env, c.file, { signal })
      assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
      assert.equal(r.end.code, code, r.text())
      assert.equal(r.text().trim().split('\n').at(-1).trim(), 'setup stopped: what is done stays; node scripts/grafana.mjs doctor says where things are')
      const [pid] = pidsOf(c.dir)
      const t0 = Date.now()
      while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
      assert.ok(groupGone(pid), `group ${pid} left`)
    } finally {
      endHangs(c.dir)
      rmSync(c.dir, { recursive: true, force: true })
    }
  })
}

// A Ctrl-C (and a SIGTERM) while setup waits on status, which never answers: the wait's whole
// group is ended, the stop line is the last line, and nothing of step 2 runs.
for (const kind of ['sh', 'trap']) {
  for (const [signal, code] of [['SIGINT', 1], ['SIGTERM', 143]]) {
    test(`${signal} while status never answers (${kind}): setup ends its group at once, says its stop line last and exits ${code}`, { timeout: 30_000 }, async () => {
      const dir = scratch()
      try {
        const env = cleanEnv(dir)
        writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
        const file = harness(dir, { programs: { status: hangProgram(env.PATH, 'status-hangs', kind) }, docker: DOCKER_ABSENT })
        const r = await underCtrlC(dir, env, file, { signal, within: 5000 })
        assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
        assert.equal(r.end.code, code, r.text())
        assert.equal(r.text().trim().split('\n').at(-1).trim(), 'setup stopped: what is done stays; node scripts/grafana.mjs doctor says where things are')
        assert.doesNotMatch(r.text(), /start it|done: /)
        for (const pid of pidsOf(dir)) {
          const t0 = Date.now()
          while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
          assert.ok(groupGone(pid), `group ${pid} left`)
        }
      } finally {
        endHangs(dir)
        rmSync(dir, { recursive: true, force: true })
      }
    })
  }
}

// The waits setup makes itself, on Docker and on status: through child.mjs's run, each ending at
// its own time limit with the program's whole group, and falling to its stated default.
test('Docker\'s verdict, the volume call and status that fail or never answer fall to their defaults within their limits', { timeout: 120_000 }, async () => {
  const SHORT = 400
  const ANSWER = 10000
  const cases = []
  for (const kind of ['node', 'sh', 'trap', 'fail']) {
    cases.push(['compose', kind, { compose: kind }, io => io.dockerVerdict(), v => assert.equal(v.kind, 'nocompose')])
    cases.push(['info', kind, { info: kind }, io => io.dockerVerdict(), v => assert.equal(v.kind, 'nodaemon')])
    cases.push(['volumes', kind, { volumes: kind }, io => io.volumes(), v => {
      assert.equal(v.found, false)
      assert.equal(v.why, kind === 'fail' ? 'docker volume ls failed' : 'docker volume ls gave no answer in 0 s')
    }])
    cases.push(['status', kind, null, io => io.readStatus(), v => assert.match(v.why, kind === 'fail' ? /^status failed/ : /^status gave no answer in 0 s: Docker answers slowly or not at all \(docker compose and docker info\)$/)])
  }
  for (const [what, kind, docker, ask, judge] of cases) {
    // the short wait for the child meant to hang; a child meant to answer, with its answer or its failure, gets several seconds
    const W = { status: ANSWER, compose: ANSWER, info: ANSWER, volumes: ANSWER, ...(kind === 'fail' ? {} : { [what]: SHORT }) }
    const within = (what === 'info' ? W.compose : 0) + W[what] + 1500 + 2000
    const dir = scratch()
    try {
      const env = cleanEnv(dir)
      fakeDocker(env.PATH, docker ?? {})
      const status = kind === 'fail' ? join(env.PATH, 'status-fails') : hangProgram(env.PATH, 'status-hangs', kind)
      if (kind === 'fail') writeFileSync(status, `#!${process.execPath}\nconsole.error('made-up failure'); process.exit(1)\n`, { mode: 0o755 })
      const io = setupIo({ env, waits: W, command: () => [status, []], root: ROOT })
      const t0 = Date.now()
      // a docker info that never answers is timed from its own start, its pid there, as compose answers first
      let over = false
      const infoHangs = what === 'info' && kind !== 'fail'
      const hungAt = infoHangs ? (async () => {
        for (; !over && Date.now() - t0 < within; await wait(20)) if (pidsOf(dir).length) return Date.now()
        return null
      })() : t0
      const v = await bounded(ask(io), within)
      const endAt = Date.now()
      over = true
      assert.notEqual(v.hung, true, `${what} ${kind} never ended`)
      // a child ended at its short wait before it wrote its pid (a slow start) leaves no start to time
      // from: that ask is held to the whole bound from its own start. One that waited long on docker
      // info has let the child write its pid, so the bound from the child's start still catches it.
      const hung = await hungAt
      const from = hung ?? t0
      const limit = infoHangs && hung !== null ? W[what] + 1500 + 2000 : within
      assert.ok(endAt - from < limit, `${what} ${kind}: ${endAt - from} ms`)
      judge(v)
      for (const pid of pidsOf(dir)) {
        const t1 = Date.now()
        while (!groupGone(pid) && Date.now() - t1 < 1000) await wait(50)
        assert.ok(groupGone(pid), `${what} ${kind}: group ${pid} left`)
      }
    } finally {
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

// A status read that gives no answer in 2 s says what it waits on, once, with its limit; one that
// answers sooner says nothing of it. With a docker whose compose never answers and a stack on the
// ports, the real status waits on Docker, and the stop line names Docker.
test('a slow status read says it waits on Docker and the stack, with its limit; a quick one says nothing of it', { timeout: 60_000 }, async () => {
  const quick = await kept({ answers: ['n', 'skip'], docker: DOCKER_OK })
  assert.equal(quick.printed().filter(l => /waiting on status|asking Docker/.test(l)).length, 0)
  const dir = scratch()
  const offset = await freeOffset()
  const stranger = await strangerStack(offset)
  try {
    const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: offset })
    fakeDocker(env.PATH, { compose: 'trap' })
    writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
    const printed = []
    const io = setupIo({
      env, root: ROOT, flags: { yes: true }, isTTY: false, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec', waits: { status: 4000 },
      print: l => printed.push(l), signals: new EventEmitter(), exit: c => { throw new Error(`exit ${c}`) },
    })
    const t0 = Date.now()
    const code = await runSetup(io)
    assert.equal(code, 1)
    assert.ok(Date.now() - t0 < 4000 + 3000, `${Date.now() - t0} ms`)
    assert.deepEqual(printed.filter(l => /waiting on status/.test(l)).map(l => l.trim()), ['waiting on status, which asks Docker and the stack: up to 4 s'])
    assert.deepEqual(printed.slice(-2), [
      'status gave no answer in 4 s: Docker answers slowly or not at all (docker compose and docker info); setup cannot tell whether the stack is up; node scripts/grafana.mjs status',
      'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are',
    ])
    // the line comes after 2 s, not before
    const at = printed.findIndex(l => /waiting on status/.test(l))
    const heading = printed.findIndex(l => /^2 of 4 /.test(l))
    assert.ok(heading >= 0 && at > heading, printed.join('\n'))
  } finally {
    stranger()
    endHangs(dir)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the slow line waits its 2 s, and the volumes and Docker waits say theirs the same way', async () => {
  const late = ms => new Promise(done => setTimeout(done, ms))
  const printed = []
  const signals = new EventEmitter()
  const dir = scratch()
  try {
    const io = setupIo({
      env: { HOME: join(dir, 'home'), SKYGGN_GRAFANA_SETTINGS: join(dir, 'settings.json'), SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json') },
      flags: { yes: true }, root: ROOT, isTTY: false, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec', print: l => printed.push(l), signals,
      exit: c => { throw new Error(`exit ${c}`) },
      readStatus: async () => { await late(300); return { facts: statusFacts({ up: false }) } },
      dockerVerdict: async () => { await late(300); return DOCKER_OK },
      volumes: async () => { await late(300); return { found: false } },
      startFacts: () => ({ nativeData: true, data: '~/made-up-data' }),
      spawnStep: async () => ({ code: 0, signal: null, error: null, interrupted: false }),
    })
    io.slowAfter = 100
    await runSetup(io)
    const notes = printed.filter(l => /^\s*(waiting on|asking Docker)/.test(l)).map(l => l.trim())
    assert.deepEqual(notes, [
      'waiting on status, which asks Docker and the stack: up to 200 s',
      'asking Docker whether it answers: up to 35 s',
      'asking Docker for this command\'s volumes: up to 20 s',
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
