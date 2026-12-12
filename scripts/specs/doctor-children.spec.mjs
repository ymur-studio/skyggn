// doctor's children: each one it waits on (claude, gcx, docker and the stack's status --json) failing
// and never answering, each of the two ways, and a Ctrl-C, a SIGTERM or a SIGHUP while one never
// answers. doctor runs as a program on a scratch machine (world and program, in fakes.mjs); its
// children are the fakes of fakes.mjs, and no real claude, gcx or docker is run.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { SERVICES } from '../lib/grafana.mjs'
import { CLI, WAIT, bounded, doctorRun, fakeClaude, fakeDocker, fakeGcx, guarded, lineOf, pause, program, resolveIn, world } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Whether a process of the given pids still runs.
const alive = pid => { try { process.kill(pid, 0); return true } catch (err) { return err.code !== 'ESRCH' } }
const hangPids = dir => { try { return readFileSync(join(dir, 'hang.pids'), 'utf8').split('\n').filter(Boolean).map(Number) } catch { return [] } }
async function noneLeft(dir) {
  for (let i = 0; i < 20; i++) {
    if (!hangPids(dir).some(alive)) return true
    await pause(50)
  }
  return false
}

// A stack that is down and not set up, as status --json gives it: nothing on it is to fix.
const DOWN = { shape: 1, services: SERVICES.map(service => ({ service, up: false, whose: null })), settings: { claude: 'off', skyggn: 'off' }, last: { claude: { unknown: 'Loki is down' }, skyggn: { unknown: 'Loki is down' } }, forward: null }

// A module for NODE_OPTIONS (after the guard) that makes the status child fail or never answer, `kind` as
// the fakes', or ('down') answer DOWN at once, before grafana.mjs loads.
function statusFault(w, kind) {
  const file = join(w.dir, 'status-fault.mjs')
  const pids = JSON.stringify(join(w.dir, 'hang.pids'))
  writeFileSync(file, `import { appendFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
if (process.argv.includes('status') && process.argv.includes('--json')) {
  const kind = ${JSON.stringify(kind)}
  if (kind === 'down') { process.stdout.write(JSON.stringify(${JSON.stringify(DOWN)}) + '\\n'); process.exit(0) }
  if (kind === 'fail') { console.error('status: made-up failure'); process.exit(1) }
  appendFileSync(${pids}, process.pid + '\\n')
  if (kind === 'trap') process.on('SIGTERM', () => {})
  if (kind === 'sh') appendFileSync(${pids}, spawn(${JSON.stringify(resolveIn(process.env, 'sleep') ?? '/bin/sleep')}, ['600'], { stdio: 'inherit' }).pid + '\\n')
  setInterval(() => {}, 1000)
}
`)
  return guarded(`--import=${pathToFileURL(file).href}`)
}

// doctor's wait on the child that never answers, in milliseconds, set for it alone through
// SKYGGN_DOCTOR_WAIT_MS_ and its `wait` key: the run takes that long, while every other child keeps
// WAIT to answer in, on a slow, busy processor too (the gcx config rows' other config call shares
// their key, and so HANG). status --json then answers DOWN at once, unless it is the one that never
// answers, so that doctor's own end follows the hung child's on a slow processor too. Where one fails,
// each gets WAIT, and status --json is the real one.
const HANG = 3000
const S = HANG / 1000
// Each child doctor waits on, its key in doctor's limits, how to make it fail or never answer, and the line it then prints.
const CHILDREN = [
  { what: 'claude --version', label: 'claude', wait: 'CLAUDE', set: (w, m) => fakeClaude(w.bin, { mode: m }), fail: /^unknown: it ended with exit 1$/, hang: new RegExp(`^unknown: no answer in ${S} s$`) },
  { what: 'gcx --version', label: 'gcx', wait: 'GCX', set: (w, m) => fakeGcx(w.bin, { modes: { '--version': m } }), fail: /^on the PATH, no version: it ended with exit 1$/, hang: new RegExp(`^on the PATH, no version: no answer in ${S} s$`) },
  { what: 'gcx config path', label: 'gcx config', wait: 'GCXCONFIG', set: (w, m) => fakeGcx(w.bin, { modes: { 'config path': m } }), fail: /; gcx config path gave nothing: it ended with exit 1 \(Error: something went wrong\)$/, hang: new RegExp(`; gcx config path gave nothing: no answer in ${S} s$`) },
  { what: 'gcx config view', label: 'gcx config', wait: 'GCXCONFIG', set: (w, m) => fakeGcx(w.bin, { modes: { 'config view': m } }), fail: /; gcx config view gave nothing: it ended with exit 1$/, hang: new RegExp(`; gcx config view gave nothing: no answer in ${S} s$`) },
  { what: 'docker compose version', label: 'docker', wait: 'COMPOSE', set: (w, m) => fakeDocker(w.bin, { compose: m }), fail: /^docker compose does not answer: install Docker's compose plugin, or start --native to run the stack natively$/, hang: /^docker compose does not answer: install Docker's compose plugin, or start --native to run the stack natively$/, fix: true, wanted: true },
  { what: 'docker info', label: 'docker', wait: 'INFO', set: (w, m) => fakeDocker(w.bin, { info: m }), fail: /^its daemon does not answer: start Docker, or start --native to run the stack natively$/, hang: /^its daemon does not answer: start Docker, or start --native to run the stack natively$/, fix: true, wanted: true },
  { what: 'status --json', label: 'stack', wait: 'STATUS', env: (w, m) => ({ NODE_OPTIONS: statusFault(w, m) }), fail: /^status failed: status: made-up failure$/, hang: new RegExp(`^status gave no answer in ${S} s: Docker answers slowly or not at all \\(docker compose and docker info\\)$`), fix: true },
]
for (const c of CHILDREN) {
  for (const mode of ['fail', 'sh', 'trap']) {
    test(`a ${c.what} that ${mode === 'fail' ? 'fails' : `never answers (${mode})`}: doctor ends within its wait and 2 s, says so on its line, and leaves nothing of it running`, { timeout: 30_000 }, async () => {
      const w = world()
      try {
        const wait = mode === 'fail' ? WAIT : HANG
        const short = `SKYGGN_DOCTOR_WAIT_MS_${c.wait}`
        const base = program(w, mode === 'fail' ? {} : { [short]: String(HANG) })
        c.set?.(w, mode)
        const env = { ...base, ...(c.env?.(w, mode) ?? (mode === 'fail' ? {} : { NODE_OPTIONS: statusFault(w, 'down') })) }
        // a stack wanted (a config file there), so a docker line start stops on is to fix
        if (c.wanted) writeFileSync(env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ keepDays: 30 }))
        // when the child that never answers started (its pid is there) and when its whole group had
        // ended: looked at every 20 ms, for at most 15 s and 1 s past doctor's end
        let over = 0
        const hang = mode === 'fail' ? null : (async () => {
          let at = null
          for (const t0 = Date.now(); Date.now() - t0 < 15000 && !(over && Date.now() - over > 1000); await pause(20)) {
            const pids = hangPids(w.dir)
            if (!at && pids.length) at = Date.now()
            if (at && !pids.some(alive)) return { at, gone: Date.now() }
          }
          return { at, gone: null }
        })()
        const r = await doctorRun(env, { limit: 15000 })
        over = Date.now()
        assert.equal(r.hung, undefined, 'doctor never ended')
        // doctor's whole run: the longest wait it gives a child, the 1.7 s a group that ignores SIGTERM
        // is given, and doctor's own end
        assert.ok(r.ms < WAIT + 2000 + 1000, `${r.ms} ms`)
        if (mode !== 'fail') {
          const { at, gone } = await hang
          assert.ok(at, 'no hang was started')
          assert.ok(gone, `the child that never answers still runs after doctor ended: ${hangPids(w.dir).filter(alive).join(', ')}`)
          // from the hung child's start to its group's end, and to doctor's: its own wait, and the same
          // 1.7 s and 1 s
          const took = gone - at
          assert.ok(took < wait + 2000 + 1000, `${took} ms: the child that never answers is not held to ${short}=${HANG}`)
          assert.ok(over - at < wait + 2000 + 1000, `${over - at} ms from the child that never answers to doctor's end`)
        }
        const line = lineOf(r.out, c.label)
        assert.match(line ?? '', mode === 'fail' ? c.fail : c.hang, r.out)
        assert.equal(r.code, c.fix ? 1 : 0, r.out)
        assert.equal(await noneLeft(w.dir), true, `left running: ${hangPids(w.dir).filter(alive).join(', ')}`)
        if (mode !== 'fail') assert.ok(hangPids(w.dir).length > 0, 'no hang was started')
      } finally {
        w.done()
      }
    })
  }
}

// A Ctrl-C (or a SIGTERM, a SIGHUP) to doctor's own process group, as a terminal sends it, while
// `hang` waits: doctor ends every child's group, removes gcx's temporary folder, says one line and
// exits with the signal's code.
const STOPS = [
  { what: 'docker info', kind: 'trap', set: w => fakeDocker(w.bin, { info: 'trap' }) },
  { what: 'claude --version', kind: 'sh', set: w => fakeClaude(w.bin, { mode: 'sh' }) },
  { what: 'gcx --version', kind: 'trap', set: w => fakeGcx(w.bin, { modes: { '--version': 'trap' } }), tmp: true },
  { what: 'gcx config view', kind: 'sh', set: w => fakeGcx(w.bin, { modes: { 'config view': 'sh' } }), tmp: true },
  { what: 'status --json', kind: 'sh', env: w => ({ NODE_OPTIONS: statusFault(w, 'sh') }) },
]
for (const c of STOPS) {
  for (const [signal, code] of [['SIGINT', 130], ...(c.what === 'gcx --version' ? [['SIGTERM', 143], ['SIGHUP', 129]] : [])]) {
    test(`${signal} while ${c.what} never answers (${c.kind}): doctor ends its whole group, leaves no temporary folder, says one line and exits ${code}`, { timeout: 30_000 }, async () => {
      const w = world()
      let child
      try {
        const env = { ...program(w), SKYGGN_DOCTOR_WAIT_MS: '60000', ...(c.env?.(w) ?? {}) }
        c.set?.(w)
        child = spawn(process.execPath, [CLI, 'doctor'], { env, cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
        let out = ''
        let err = ''
        child.stdout.on('data', d => { out += d })
        child.stderr.on('data', d => { err += d })
        const ended = new Promise(r => child.on('exit', (exit, sig) => r({ code: exit, signal: sig })))
        for (const t0 = Date.now(); !hangPids(w.dir).length && Date.now() - t0 < 15000;) await pause(50)
        assert.ok(hangPids(w.dir).length > 0, `no hang was started: ${out}`)
        if (c.tmp) assert.equal(readdirSync(w.env.TMPDIR).filter(n => n.startsWith('skyggn-doctor-')).length, 1, 'gcx\'s folder is not there while it waits')
        await pause(200)
        process.kill(-child.pid, signal)
        const end = await bounded(ended, 5000)
        assert.equal(end.hung, undefined, `doctor still runs: ${out}`)
        assert.equal(end.code, code, out + err)
        assert.equal(out.trim().split('\n').at(-1), `doctor stopped (${signal}): what it waited on is ended, and it changed nothing`)
        assert.equal(err, '')
        assert.equal(await noneLeft(w.dir), true, `left running: ${hangPids(w.dir).filter(alive).join(', ')}`)
        assert.deepEqual(readdirSync(w.env.TMPDIR), [])
      } finally {
        // doctor's group too, should an assertion stop the test before its signal
        try { process.kill(-child.pid, 'SIGKILL') } catch {}
        w.done()
      }
    })
  }
}
