// Whose process it is: the rule of scripts/lib/process.mjs with an injected reader, so every case
// runs on any machine, then the command itself against real small programs that write down each
// signal they get: what start writes down, a pid that cannot be told (stop, down and reset send
// nothing, keep its files and end with 1; start and up refuse), a pid taken over after a reboot, a
// zombie, a record cut short, a stack with no record, an empty /proc, another pid namespace and
// another boot, a record that cannot be written and a program that cannot be run. The fakes are in
// grafana-fakes.mjs; nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { connect, createServer } from 'node:net'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, test } from 'node:test'

import { SERVICES } from '../lib/grafana.mjs'
import { CONNECT_MS, PS, PS_ENV, cannotTellLine, free, freeRead, judge, judgeBare, parseRecord, psArgs, recordOf, seenOf } from '../lib/process.mjs'
import { CLI, callerEnv, endAll as killAll, fakeCache, pause, resolveIn } from './fakes.mjs'
import { MAC_BUILDS, NO_CONFIG, asMac, binOf, cliAsync, faults, lines, running, scratch, servedStack, startAs, startCase, stopServed, taken } from './grafana-fakes.mjs'

after(() => rmSync(NO_CONFIG, { force: true }))
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

const BOOT = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
const NS = readlinkSync('/proc/self/ns/pid')
const startOf = pid => { const t = readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2).split(' ')[19] }
const stateOf = pid => { try { const t = readFileSync(`/proc/${pid}/stat`, 'utf8'); return t.slice(t.lastIndexOf(')') + 2)[0] } catch { return '' } }

// --- the rule, with an injected reader ---

// A reader of a made-up /proc: `procs` by pid, each { signal, stat, exe }; `self` the namespace; any
// path not given throws ENOENT, so an empty object is an empty /proc.
function reader({ procs = {}, boot = 'b1', self = 'pid:[1]' } = {}) {
  const enoent = path => Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' })
  const files = { '/proc/sys/kernel/random/boot_id': boot === undefined ? undefined : `${boot}\n` }
  for (const [pid, p] of Object.entries(procs)) if (p.stat !== undefined) files[`/proc/${pid}/stat`] = p.stat
  const links = { '/proc/self/ns/pid': self }
  for (const [pid, p] of Object.entries(procs)) if (p.exe !== undefined) links[`/proc/${pid}/exe`] = p.exe
  return {
    kill: pid => procs[pid]?.signal ?? 'ESRCH',
    read: path => { if (files[path] === undefined) throw enoent(path); return files[path] },
    link: path => { if (links[path] === undefined) throw enoent(path); return links[path] },
  }
}
const stat = (state, start) => `7 (lo ki) ) ${state} 1 7 7 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 ${start} 1000 10\n`
const REC = { pid: 7, program: '/c/loki-3/loki', start: '500', boot: 'b1', ns: 'pid:[1]' }
const answer = (io, rec = REC) => judge(rec, seenOf(rec.pid, io))

test('the rule: each row of the table, read from a made-up /proc', () => {
  const live = (more = {}) => ({ signal: 'ok', stat: stat('S', '500'), exe: '/c/loki-3/loki', ...more })
  const cases = [
    ['no such pid', {}, 'gone'],
    ['another start', { 7: live({ stat: stat('S', '900') }) }, 'gone'],
    ['another boot', { 7: live() }, 'gone', { boot: 'b2' }],
    ['the same start, a zombie', { 7: live({ stat: stat('Z', '500'), exe: undefined }) }, 'gone'],
    ['the same start, boot and program', { 7: live() }, 'ours'],
    ['alive, its /proc entry not readable', { 7: { signal: 'ok' } }, 'unknown'],
    ['the same start, another program', { 7: live({ exe: '/usr/bin/vim' }) }, 'unknown'],
    ['the same start, the program not readable', { 7: live({ exe: undefined }) }, 'unknown'],
    ['the same start, another user', { 7: live({ signal: 'EPERM', exe: undefined }) }, 'unknown'],
    ['kill 0 says something else', { 7: live({ signal: 'EINVAL' }) }, 'unknown'],
  ]
  for (const [name, procs, want, more] of cases) assert.equal(answer(reader({ procs, ...more })).answer, want, name)
  // a program replaced on disk since it started is still the same program
  assert.equal(answer(reader({ procs: { 7: live({ exe: '/c/loki-3/loki (deleted)' }) } })).answer, 'ours')
  // a record of another pid namespace reads as gone, and says so, whatever its pid is here
  const away = answer(reader({ procs: { 7: live() }, self: 'pid:[2]' }))
  assert.deepEqual([away.answer, away.away], ['gone', 'namespace'])
  assert.equal(answer(reader({ procs: { 7: live() } })).away, undefined)
})

test('the rule: no process outlives its boot, so another boot is gone and never away, whatever the namespace, kill 0 or /proc says', () => {
  const live = { signal: 'ok', stat: stat('S', '500'), exe: '/c/loki-3/loki' }
  const cases = [
    ['another namespace, the pid alive', { 7: live }, 'pid:[2]'],
    ['another namespace, no such pid', {}, 'pid:[2]'],
    ['another user, its /proc entry hidden', { 7: { signal: 'EPERM' } }, 'pid:[1]'],
    ['alive, its /proc entry not readable', { 7: { signal: 'ok' } }, 'pid:[1]'],
    ['kill 0 says something else', { 7: { signal: 'EINVAL' } }, 'pid:[2]'],
  ]
  for (const [name, procs, self] of cases) {
    const got = answer(reader({ procs, self, boot: 'b2' }))
    assert.deepEqual([got.answer, got.away], ['gone', undefined], name)
    assert.match(got.why, /another boot/, name)
  }
  // the same boot in another namespace is still away
  assert.equal(answer(reader({ procs: {}, self: 'pid:[2]' })).away, 'namespace')
})

test('the rule on an empty /proc: nothing says which pid namespace this is, so a pid cannot be told, there or not; with no record too', () => {
  const empty = { kill: pid => (pid === 7 ? 'ok' : 'ESRCH'), read: () => { throw new Error('ENOENT') }, link: () => { throw new Error('ENOENT') } }
  assert.equal(answer(empty).answer, 'unknown')
  assert.equal(answer(empty, { ...REC, pid: 8 }).answer, 'unknown')
  assert.equal(judgeBare(seenOf(7, empty), () => true).answer, 'unknown')
  assert.equal(judgeBare(seenOf(8, empty), () => true).answer, 'unknown')
  // nothing is written down of a start that cannot be read
  assert.equal(recordOf(7, '/c/loki-3/loki', empty), null)
})

test('a stack with no record: its program alone answers, and an error reading it is no longer gone while the pid lives', () => {
  const io = procs => reader({ procs })
  const own = p => (p === '/c/loki-3/loki' ? true : p.startsWith('/other/') ? { elsewhere: '/other' } : false)
  assert.equal(judgeBare(seenOf(7, io({ 7: { signal: 'ok', stat: stat('S', '1'), exe: '/c/loki-3/loki' } })), own).answer, 'ours')
  assert.equal(judgeBare(seenOf(7, io({ 7: { signal: 'ok', stat: stat('S', '1'), exe: '/usr/bin/vim' } })), own).answer, 'gone')
  assert.deepEqual(judgeBare(seenOf(7, io({ 7: { signal: 'ok', stat: stat('S', '1'), exe: '/other/loki' } })), own).elsewhere, '/other')
  assert.equal(judgeBare(seenOf(7, io({ 7: { signal: 'ok', stat: stat('S', '1') } })), own).answer, 'unknown')
  assert.equal(judgeBare(seenOf(7, io({ 7: { signal: 'EPERM', stat: stat('S', '1') } })), own).answer, 'unknown')
  assert.equal(judgeBare(seenOf(7, io({ 7: { signal: 'ok', stat: stat('Z', '1') } })), own).answer, 'gone')
  assert.equal(judgeBare(seenOf(7, io({})), own).answer, 'gone')
})

test('a stack with no record, its pid now another user\'s: it cannot be told, whoever owns the pid file, as a stack in another pid namespace counts its pids there', () => {
  const got = judgeBare(seenOf(7, reader({ procs: { 7: { signal: 'EPERM' } } })), p => p === '/c/loki-3/loki')
  assert.deepEqual([got.answer, got.why], ['unknown', 'it runs as another user'])
})

test('a record is one whole line of JSON; one cut short or missing a field is none', () => {
  const text = `${JSON.stringify(REC)}\n`
  assert.deepEqual(parseRecord(text), REC)
  for (const bad of [text.slice(0, 20), '', 'null', JSON.stringify({ ...REC, ns: undefined }), JSON.stringify({ ...REC, pid: 0 }), JSON.stringify({ ...REC, start: 500 })]) {
    assert.equal(parseRecord(bad), null, bad)
  }
  // the record of this very process, read from the real /proc
  const me = recordOf(process.pid, '/x')
  assert.deepEqual(me, { pid: process.pid, program: '/x', start: startOf(process.pid), boot: BOOT, ns: NS })
})

test('the line for a pid that cannot be told names the service, why and how to see the pid, and never a kill', () => {
  const line = cannotTellLine('loki', 4242, 'it runs as another user', '/d/run', ['loki.pid', 'loki.process'])
  assert.match(line, /loki/)
  assert.match(line, /it runs as another user/)
  assert.match(line, /ps -o pid,lstart,args -p 4242/)
  assert.doesNotMatch(line, /\bkill\b/)
  assert.doesNotMatch(cannotTellLine('loki', 0, 'x', '/d/run', ['loki.process']), /\bkill\b|ps -o/)
  // where ps cannot run: the way out is to run the command outside, and no file is offered for deletion
  const boxed = cannotTellLine('loki', 4242, 'ps cannot run here (a sandbox?)', '/d/run', ['loki.pid', 'loki.process'], { sandbox: true })
  assert.equal(boxed, 'cannot tell whether pid 4242 is loki (ps cannot run here (a sandbox?)): nothing sent to it; run this command outside the sandbox')
})

// --- the command, against real small programs ---

// A case: a fake cache, a data folder, free ports, and a program that writes each signal it gets
// to its log and runs on. `logger(service, program, record)` starts one as the service and writes its
// pid file, and its record when given one (a function of its pid).
async function processCase() {
  const c = await startCase('absent')
  const data = c.env.SKYGGN_GRAFANA_DATA
  mkdirSync(join(data, 'run'), { recursive: true })
  writeFileSync(join(data, '.skyggn-grafana'), 'skyggn grafana stack data\n')
  const pids = []
  const log = join(c.dir, 'signals.log')
  writeFileSync(log, '')
  const script = `for s in TERM INT HUP QUIT USR1 USR2; do trap "echo $s >> ${log}" $s; done; while :; do sleep 0.1; done`
  return {
    ...c, data, pids, log,
    signals: () => readFileSync(log, 'utf8').trim(),
    run: s => join(data, 'run', s),
    logger: async (service, program, record) => {
      const pid = startAs(data, service, program, script)
      pids.push(pid)
      await pause(150)
      if (record) writeFileSync(join(data, 'run', `${service}.process`), typeof record === 'string' ? record : `${JSON.stringify(record(pid))}\n`)
      return pid
    },
    end: () => { killAll(pids); c.done() },
  }
}
const own = (c, s) => realpathSync(binOf(c.env.SKYGGN_GRAFANA_CACHE, s))
const recordFor = (c, s, more = {}) => pid => ({ pid, program: own(c, s), start: startOf(pid), boot: BOOT, ns: NS, ...more })
const files = c => readdirSync(join(c.data, 'run')).sort()
const isLink = f => { try { return lstatSync(f).isSymbolicLink() } catch { return false } }
// The processes of the group `g` that /proc shows running, by pid and command line.
const groupOf = g => readdirSync('/proc').filter(n => /^\d+$/.test(n)).flatMap(n => {
  try {
    const t = readFileSync(`/proc/${n}/stat`, 'utf8')
    const f = t.slice(t.lastIndexOf(')') + 2).split(' ')
    return Number(f[2]) === g && !'ZX'.includes(f[0]) ? [`${n} ${readFileSync(`/proc/${n}/cmdline`, 'utf8').replace(/\0/g, ' ')}`] : []
  } catch { return [] }
})

test('up writes one record a service, right after its start, beside .pid and .program; down takes them away', { timeout: 60_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 0, u.err + u.out)
    for (const svc of SERVICES) {
      const text = readFileSync(join(data, 'run', `${svc}.process`), 'utf8')
      assert.equal(text.split('\n').length, 2, 'one line')
      const rec = parseRecord(text)
      assert.ok(rec, text)
      assert.equal(rec.pid, Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8')))
      assert.equal(rec.program, readFileSync(join(data, 'run', `${svc}.program`), 'utf8').trim())
      assert.deepEqual([rec.start, rec.boot, rec.ns], [startOf(rec.pid), BOOT, NS])
    }
    const st = await s.run(['status', '--json'], c.env)
    assert.deepEqual(JSON.parse(st.out).services.map(x => x.whose), SERVICES.map(() => 'this'))
    const d = await s.run(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    for (const svc of SERVICES) assert.ok(!existsSync(join(data, 'run', `${svc}.process`)), svc)
  } finally {
    await stopServed(c)
  }
})

test('a pid that cannot be told: stop, down and reset send it nothing, keep its files and end with 1; start and up refuse; status says why', { timeout: 60_000 }, async () => {
  const c = await processCase()
  try {
    // it started when the record says, but runs another program
    const pid = await c.logger('loki', '/bin/bash', recordFor(c, 'loki'))
    // a service of this stack's beside it, which the commands still stop
    const tempo = startAs(c.data, 'tempo', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'tempo'), 'trap "exit 0" TERM; while :; do sleep 0.1; done')
    c.pids.push(tempo)
    await pause(150)
    writeFileSync(c.run('tempo.process'), `${JSON.stringify(recordFor(c, 'tempo')(tempo))}\n`)
    mkdirSync(join(c.data, 'loki'))
    writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
    const before = files(c)
    for (const args of [['up'], ['start', '--native', '--yes', '--settings', c.file]]) {
      const r = await cliAsync(args, c.env)
      assert.equal(r.code, 1, r.out)
      assert.match(r.err, new RegExp(`^cannot tell whether pid ${pid} is loki \\(it started then, but runs .*bash\\).*ps -o pid,lstart,args -p ${pid}`))
      assert.match(r.err, /nothing started/)
      // refused first: nothing said or saved before
      assert.equal(r.out, '')
      assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG))
      assert.deepEqual(files(c), before, 'nothing written, nothing started')
    }
    const st = await cliAsync(['status', '--json'], c.env)
    const loki = JSON.parse(st.out).services.find(x => x.service === 'loki')
    assert.deepEqual([loki.up, loki.whose], [false, 'unknown'])
    assert.match((await cliAsync(['status'], c.env)).out, /^loki +down .*\(cannot tell whose: it started then, but runs /m)
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 1)
    assert.match(d.out, /^stopped tempo; data kept/)
    assert.match(d.err, /cannot tell whether pid \d+ is loki/)
    assert.doesNotMatch(d.out + d.err, /\bkill\b/)
    assert.ok(!running(tempo))
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 1)
    assert.match(s.out, /^cannot tell whether pid \d+ is loki/m)
    // the dry run says it first, and that reset --yes deletes nothing while it stands, in place of a promise
    const dry = await cliAsync(['reset'], c.env)
    assert.equal(dry.code, 1, dry.out)
    assert.match(lines(dry.out)[0], new RegExp(`^cannot tell whether pid ${pid} is loki`))
    assert.match(lines(dry.out).at(-1), /reset --yes deletes nothing while/)
    assert.doesNotMatch(dry.out + dry.err, /add --yes/)
    const z = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(z.code, 1)
    assert.match(z.err.trim(), /nothing deleted$/)
    assert.ok(existsSync(join(c.data, 'loki', 'kept.txt')))
    assert.ok(existsSync(c.run('loki.pid')) && existsSync(c.run('loki.process')))
    assert.ok(running(pid))
    assert.equal(c.signals(), '', 'no signal')
  } finally {
    c.end()
  }
})

// A process of another user's, with its pid above 1, for the case of the same start and EPERM, or
// undefined where none is to be found.
function anothers() {
  const me = process.getuid?.()
  for (const d of readdirSync('/proc').filter(x => /^\d+$/.test(x) && Number(x) > 1)) {
    try { if (statSync(`/proc/${d}`).uid !== me) process.kill(Number(d), 0) } catch (err) { if (err.code === 'EPERM') return Number(d) }
  }
  return undefined
}
const OTHER = anothers()

test('the same start as another user cannot be told, and is sent nothing', { timeout: 30_000, skip: OTHER ? false : 'no process of another user\'s here' }, async () => {
  const c = await processCase()
  try {
    writeFileSync(c.run('loki.pid'), `${OTHER}\n`)
    writeFileSync(c.run('loki.process'), `${JSON.stringify({ pid: OTHER, program: own(c, 'loki'), start: startOf(OTHER), boot: BOOT, ns: NS })}\n`)
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 1)
    assert.match(d.err, new RegExp(`cannot tell whether pid ${OTHER} is loki \\(it runs as another user\\)`))
    assert.ok(existsSync(c.run('loki.pid')))
  } finally {
    c.end()
  }
})

test('a pid taken over after a reboot by the same program, or started after the stack\'s, is gone: no signal, its files cleared', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    const bin = binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki')
    const a = await c.logger('loki', bin, recordFor(c, 'loki', { boot: 'another-boot-id' }))
    const b = await c.logger('tempo', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'tempo'), p => ({ ...recordFor(c, 'tempo')(p), start: String(Number(startOf(p)) - 1) }))
    const st = await cliAsync(['status', '--json'], c.env)
    assert.deepEqual(JSON.parse(st.out).services.filter(x => ['loki', 'tempo'].includes(x.service)).map(x => x.whose), [null, null])
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.equal(d.out.trim(), 'nothing was running')
    assert.ok(running(a) && running(b))
    assert.equal(c.signals(), '')
    assert.deepEqual(files(c), [], 'the files of what is gone are cleared')
  } finally {
    c.end()
  }
})

test('records of another boot written in another pid namespace are gone, not away: stop says nothing was running, sends nothing, and reset deletes', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    const bin = binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki')
    // its pid alive here, and one that is no more
    const a = await c.logger('loki', bin, recordFor(c, 'loki', { boot: 'another-boot-id', ns: 'pid:[1]' }))
    const gone = await c.logger('tempo', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'tempo'), recordFor(c, 'tempo', { boot: 'another-boot-id', ns: 'pid:[1]' }))
    killAll([gone])
    await pause(200)
    mkdirSync(join(c.data, 'loki'))
    writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 0, s.out + s.err)
    assert.match(s.out, /^nothing was running$/m)
    assert.doesNotMatch(s.out + s.err, /another pid namespace/)
    const z = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(z.code, 0, z.out + z.err)
    assert.equal(z.out.trim(), `deleted ${c.data}`)
    assert.ok(running(a))
    assert.equal(c.signals(), '')
  } finally {
    c.end()
  }
})

test('a stack with no record whose pid is now another user\'s, its pid file written by this user: status cannot tell, up refuses and names loki.pid; with that file deleted, up starts', { timeout: 60_000, skip: OTHER ? false : 'no process of another user\'s here' }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const run = join(c.env.SKYGGN_GRAFANA_DATA, 'run')
  try {
    mkdirSync(run, { recursive: true })
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
    // as 0.20.0 left it, the pid now another user's
    writeFileSync(join(run, 'loki.pid'), `${OTHER}\n`)
    writeFileSync(join(run, 'loki.program'), `${own(c, 'loki')}\n`)
    const st = await cliAsync(['status', '--json'], c.env)
    assert.equal(JSON.parse(st.out).services.find(x => x.service === 'loki').whose, 'unknown', st.out)
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 1, u.out)
    assert.match(u.err, new RegExp(`^cannot tell whether pid ${OTHER} is loki \\(it runs as another user\\).*delete loki\\.pid in ${run}; nothing started`))
    assert.ok(!s.starts().includes('loki'))
    rmSync(join(run, 'loki.pid'))
    const again = await s.run(['up'], c.env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.ok(s.starts().includes('loki'))
  } finally {
    await stopServed(c)
  }
})

test('a zombie is gone: on file, and as a service ends under a parent that never reaps it, down does not wait for it', { timeout: 30_000 }, async () => {
  const c = await processCase()
  const parents = []
  try {
    const bin = binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki')
    // a service whose parent never asks how it ended (a container with no init): `exec sleep` reaps nothing
    const p = spawn('/bin/sh', ['-c', `"${bin}" -c 'trap "exit 0" TERM; while :; do sleep 0.1; done' & echo $!; exec sleep 60`], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
    parents.push(p.pid)
    const pid = Number(await new Promise(done => p.stdout.once('data', d => done(String(d).trim()))))
    p.stdout.destroy()
    p.unref()
    await pause(150)
    writeFileSync(c.run('loki.pid'), `${pid}\n`)
    writeFileSync(c.run('loki.process'), `${JSON.stringify(recordFor(c, 'loki')(pid))}\n`)
    const t0 = Date.now()
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.match(d.out, /^stopped loki; data kept/)
    assert.ok(Date.now() - t0 < 8000, `down took ${Date.now() - t0} ms`)
    assert.equal(stateOf(pid), 'Z', 'it waits for its parent')
    assert.deepEqual(files(c), [])
    // a zombie already on file, with a record and without
    for (const record of [true, false]) {
      writeFileSync(c.run('loki.pid'), `${pid}\n`)
      writeFileSync(c.run('loki.program'), `${own(c, 'loki')}\n`)
      if (record) writeFileSync(c.run('loki.process'), `${JSON.stringify(recordFor(c, 'loki')(pid))}\n`)
      const again = await cliAsync(['down'], c.env)
      assert.equal(again.code, 0, again.err)
      assert.equal(again.out.trim(), 'nothing was running')
      assert.deepEqual(files(c), [])
    }
  } finally {
    killAll(parents)
    c.end()
  }
})

test('a record cut short cannot be told while its pid lives, and is gone once it does not', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    const pid = await c.logger('loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), '{"pid": 1')
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 1)
    assert.match(d.err, new RegExp(`cannot tell whether pid ${pid} is loki \\(.*loki\\.process is not a whole record\\)`))
    assert.ok(running(pid))
    assert.equal(c.signals(), '')
    assert.ok(existsSync(c.run('loki.process')))
    killAll([pid])
    await pause(200)
    const again = await cliAsync(['down'], c.env)
    assert.equal(again.code, 0, again.err)
    assert.deepEqual(files(c), [])
  } finally {
    c.end()
  }
})

test('a stack with no record is stopped by its program alone, as before; a record of an older pid beside it does not decide', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    // an older clone started it after this one's stack had stopped: .pid and .program, and a stale record
    const pid = startAs(c.data, 'loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), `trap "echo TERM >> ${c.log}; exit 0" TERM; while :; do sleep 0.1; done`)
    c.pids.push(pid)
    await pause(150)
    writeFileSync(c.run('loki.program'), `${own(c, 'loki')}\n`)
    writeFileSync(c.run('loki.process'), `${JSON.stringify({ pid: pid + 100000, program: own(c, 'loki'), start: '1', boot: BOOT, ns: NS })}\n`)
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.match(d.out, /^stopped loki; data kept/)
    assert.match(c.signals(), /TERM/)
    assert.deepEqual(files(c), [])
  } finally {
    c.end()
  }
})

test('this clone\'s stack stopped by an older clone: the record left alone, with no pid file, says gone', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    // the older clone took away .pid and .program, and left the record, whose pid now runs another program
    const pid = await c.logger('loki', '/bin/bash', p => ({ pid: p, program: own(c, 'loki'), start: '1', boot: BOOT, ns: NS }))
    rmSync(c.run('loki.pid'))
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.equal(d.out.trim(), 'nothing was running')
    assert.ok(running(pid))
    assert.deepEqual(files(c), [])
  } finally {
    c.end()
  }
})

// The command run inside `unshare` with these flags and a first step before it, or why it cannot be here.
const UNSHARE = resolveIn(process.env, 'unshare')
const inside = (flags, first, args, env) => spawnSync(UNSHARE, [...flags, '/bin/sh', '-c', `${first} && exec "$0" "$@"`, process.execPath, CLI, ...args], { encoding: 'utf8', env: callerEnv(env), timeout: 30_000 })
const cannot = (flags, first) => {
  if (!UNSHARE) return 'no unshare on the PATH'
  const r = spawnSync(UNSHARE, [...flags, '/bin/sh', '-c', first], { encoding: 'utf8', timeout: 10_000 })
  return r.status === 0 ? false : `unshare ${flags.join(' ')} fails here (${(r.stderr || `exit ${r.status}`).trim()})`
}
const EMPTY_PROC = ['-rm']
// the command's own PATH holds only the stub docker: mount is named by its path
const MOUNT = resolveIn(process.env, 'mount')
const EMPTY_FIRST = `${MOUNT} -t tmpfs none /proc`
const NO_EMPTY = MOUNT ? cannot(EMPTY_PROC, EMPTY_FIRST) : 'no mount on the PATH'
const OWN_PIDS = ['-rpf', '--mount-proc']
const NO_OWN_PIDS = cannot(OWN_PIDS, 'true')
const BOXED = ['-rpfm']
const NO_BOXED = MOUNT ? cannot(BOXED, EMPTY_FIRST) : 'no mount on the PATH'

test('with an empty /proc, status and stop cannot tell: nothing sent, the files kept, exit 1; up starts nothing that stays', { timeout: 60_000, skip: NO_EMPTY }, async () => {
  const c = await processCase()
  try {
    const pid = await c.logger('loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), recordFor(c, 'loki'))
    // and one from before there was a record
    const old = await c.logger('tempo', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'tempo'))
    writeFileSync(c.run('tempo.program'), `${own(c, 'tempo')}\n`)
    const before = files(c)
    const st = inside(EMPTY_PROC, EMPTY_FIRST, ['status', '--json'], c.env)
    assert.equal(st.status, 0, st.stderr)
    assert.deepEqual(JSON.parse(st.stdout).services.filter(x => ['loki', 'tempo'].includes(x.service)).map(x => x.whose), ['unknown', 'unknown'])
    const d = inside(EMPTY_PROC, EMPTY_FIRST, ['down'], c.env)
    assert.equal(d.status, 1, d.stdout)
    assert.match(d.stderr, new RegExp(`cannot tell whether pid ${pid} is loki \\(/proc cannot be read for it\\)`))
    assert.match(d.stderr, new RegExp(`cannot tell whether pid ${old} is tempo`))
    assert.deepEqual(files(c), before)
    assert.ok(running(pid) && running(old))
    assert.equal(c.signals(), '')
  } finally {
    c.end()
  }
})

test('from another pid namespace with an empty /proc, where no pid of the stack is to be seen: reset deletes nothing, down keeps the files, and both say why', { timeout: 60_000, skip: NO_BOXED }, async () => {
  const c = await processCase()
  try {
    const pid = await c.logger('loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), recordFor(c, 'loki'))
    mkdirSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki'))
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki', 'kept.txt'), 'the data')
    const before = files(c)
    const line = new RegExp(`cannot tell whether pid ${pid} is loki \\(/proc cannot be read here, so it may run in another pid namespace\\)`)
    for (const args of [['down'], ['reset', '--yes']]) {
      const r = inside(BOXED, EMPTY_FIRST, args, c.env)
      assert.equal(r.status, 1, `${args}: ${r.stdout}`)
      assert.match(r.stderr, line, String(args))
    }
    assert.ok(existsSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki', 'kept.txt')))
    assert.deepEqual(files(c), before)
    assert.ok(running(pid))
    assert.equal(c.signals(), '')
  } finally {
    c.end()
  }
})

test('up under an empty /proc writes nothing of a start it cannot read, and leaves nothing of it running', { timeout: 60_000, skip: NO_EMPTY }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  try {
    const r = spawnSync(UNSHARE, [...EMPTY_PROC, '/bin/sh', '-c', `${EMPTY_FIRST} && exec "$0" "$@"`, process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, 'up'], { encoding: 'utf8', env: callerEnv(c.env), timeout: 30_000 })
    assert.equal(r.status, 1, r.stdout)
    assert.match(r.stderr, /cannot be read in \/proc: stopped it, nothing written of it/)
    assert.ok(!readdirSync(join(c.env.SKYGGN_GRAFANA_DATA, 'run')).some(f => f.endsWith('.pid') || f.endsWith('.process')))
    await pause(1000)
    assert.deepEqual(s.starts(), [], 'nothing of it went on to listen')
  } finally {
    await stopServed(c)
  }
})

test('a record that cannot be written right after the start: the service stopped, neither file left, one line with the code; the next up starts it', { timeout: 90_000 }, async () => {
  for (const file of ['loki.process', 'loki.pid']) {
    const c = await startCase('absent')
    const s = servedStack(c.dir)
    const run = join(c.env.SKYGGN_GRAFANA_DATA, 'run')
    try {
      // a link into a folder that is not there: no write through it can be made
      mkdirSync(run, { recursive: true })
      writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
      symlinkSync(join(c.dir, 'no-such-folder', 'x'), join(run, file))
      // each program's group holds a child before anything is written down: the leader alone stopped leaves it
      const groups = join(c.dir, 'groups.txt')
      const u = await s.run(['up'], { ...c.env, SKYGGN_SPEC_GROUP_FIRST: groups })
      assert.equal(u.code, 1, `${file}: ${u.out}`)
      assert.equal(u.err.trim(), `loki could not be written down in ${run} (ENOENT): stopped it`, file)
      const loki = Number(readFileSync(groups, 'utf8').split('\n').find(l => l.includes('/loki-')).split(' ')[0])
      await pause(300)
      assert.deepEqual(groupOf(loki), [], `${file}: loki's group is left`)
      for (const f of ['loki.pid', 'loki.process']) assert.ok(!existsSync(join(run, f)) && !isLink(join(run, f)), `${file}: ${f} left`)
      await pause(1000)
      assert.ok(!s.starts().includes('loki'), `${file}: loki went on to listen`)
      assert.ok(!(await taken(c.ports.loki)), `${file}: loki's port is taken`)
      const again = await s.run(['up'], c.env)
      assert.equal(again.code, 0, again.err + again.out)
      assert.ok(s.starts().includes('loki'))
    } finally {
      await stopServed(c)
    }
  }
})

test('a program that cannot be run says so, with its error and path, and nothing of it is on file', { timeout: 60_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const run = join(c.env.SKYGGN_GRAFANA_DATA, 'run')
  try {
    const bin = binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki')
    chmodSync(bin, 0o644)
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 1, u.out)
    assert.equal(u.err.trim(), `loki could not be started: EACCES (${bin})`)
    assert.ok(!existsSync(join(run, 'loki.pid')) && !existsSync(join(run, 'loki.process')))
  } finally {
    await stopServed(c)
  }
})

test('from another pid namespace a running stack looks gone: nothing sent, no file cleared, reset deletes nothing', { timeout: 60_000, skip: NO_OWN_PIDS }, async () => {
  const c = await processCase()
  try {
    const pid = await c.logger('loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), recordFor(c, 'loki'))
    mkdirSync(join(c.data, 'loki'))
    writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
    const before = files(c)
    const d = inside(OWN_PIDS, 'true', ['down'], c.env)
    assert.equal(d.status, 0, d.stderr)
    assert.match(d.stdout, /^loki was started in another pid namespace/m)
    assert.deepEqual(files(c), before)
    const z = inside(OWN_PIDS, 'true', ['reset', '--yes'], c.env)
    assert.equal(z.status, 1, z.stdout)
    assert.match(z.stderr.trim(), /another pid namespace.*delete loki\.pid and loki\.process in .*: nothing deleted$/)
    assert.ok(existsSync(join(c.data, 'loki', 'kept.txt')))
    // where it ran in a namespace that is no more: the files deleted as the line says, reset works
    rmSync(c.run('loki.pid'))
    rmSync(c.run('loki.process'))
    const again = inside(OWN_PIDS, 'true', ['reset', '--yes'], c.env)
    assert.equal(again.status, 0, again.stderr)
    assert.ok(!existsSync(c.data))
    assert.ok(running(pid))
    assert.equal(c.signals(), '')
  } finally {
    c.end()
  }
})

test('a stack with no record that runs in its own pid namespace, its small pid another user\'s here: reset --yes deletes nothing and up refuses', { timeout: 60_000, skip: NO_OWN_PIDS }, async t => {
  const c = await processCase()
  const bin = binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki')
  mkdirSync(join(c.data, 'loki'))
  writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
  // as 0.20.0 starts it there: the program, then .pid and .program, counted in that namespace
  const script = `while :; do sleep 0.1; done`
  const inner = `"${bin}" -c '${script}' & echo $! > ${c.run('loki.pid')}; echo ${own(c, 'loki')} > ${c.run('loki.program')}; wait`
  const box = spawn(UNSHARE, [...OWN_PIDS, '/bin/sh', '-c', inner], { detached: true, stdio: 'ignore' })
  try {
    for (let i = 0; i < 50 && !existsSync(c.run('loki.program')); i++) await pause(100)
    await pause(300)
    const pid = Number(readFileSync(c.run('loki.pid'), 'utf8'))
    let here
    try { process.kill(pid, 0); here = 'ok' } catch (err) { here = err.code }
    if (here !== 'EPERM') return t.skip(`pid ${pid} of that namespace is not another user's here (kill 0 says ${here})`)
    const st = await cliAsync(['status', '--json'], c.env)
    assert.equal(JSON.parse(st.out).services.find(x => x.service === 'loki').whose, 'unknown', st.out)
    const z = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(z.code, 1, z.out)
    assert.match(z.err.trim(), /cannot tell whether pid \d+ is loki .*nothing deleted$/)
    assert.ok(existsSync(join(c.data, 'loki', 'kept.txt')))
    const u = await cliAsync(['up'], c.env)
    assert.equal(u.code, 1, u.out)
    assert.match(u.err, /delete loki\.pid in .*; nothing started/)
    assert.ok(running(box.pid), 'the stack in its namespace still runs')
  } finally {
    try { process.kill(-box.pid, 'SIGKILL') } catch {}
    c.end()
  }
})

test('records of this boot from another pid namespace: down and reset name the files to delete if it runs nowhere now, never start; once they are deleted, reset deletes', { timeout: 30_000 }, async () => {
  const c = await processCase()
  try {
    const pid = await c.logger('loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), recordFor(c, 'loki', { ns: 'pid:[1]' }))
    mkdirSync(join(c.data, 'loki'))
    writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
    const run = join(c.data, 'run')
    const wayOut = new RegExp(`started in another pid namespace.*; if it runs nowhere now \\(its container, or Windows' Linux side, was started again\\), delete loki\\.pid and loki\\.process in ${run}$`)
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.match(d.out.trim(), wayOut)
    // the dry run says it first, and promises nothing
    const dry = await cliAsync(['reset'], c.env)
    assert.equal(dry.code, 1, dry.out)
    const said = lines(dry.out + dry.err)
    assert.match(said[0], wayOut)
    assert.match(said.at(-1), /reset --yes deletes nothing while/)
    assert.doesNotMatch(dry.out + dry.err, /add --yes/)
    const z = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(z.code, 1)
    assert.match(z.err.trim(), /delete loki\.pid and loki\.process in .*: nothing deleted$/)
    for (const out of [d.out, dry.out + dry.err, z.err]) assert.doesNotMatch(out, /\bstart\b/)
    assert.ok(existsSync(join(c.data, 'loki', 'kept.txt')))
    rmSync(c.run('loki.pid'))
    rmSync(c.run('loki.process'))
    const after = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(after.code, 0, after.err)
    assert.equal(after.out.trim(), `deleted ${c.data}`)
    assert.ok(running(pid))
    assert.equal(c.signals(), '')
  } finally {
    c.end()
  }
})

test('the namespace alone never refuses a start: a stack recorded in another pid namespace is started anew, its old pid sent nothing', { timeout: 60_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const pids = []
  try {
    mkdirSync(join(data, 'run'), { recursive: true })
    writeFileSync(join(data, '.skyggn-grafana'), '')
    const log = join(c.dir, 'signals.log')
    writeFileSync(log, '')
    // a pid of this namespace that happens to be the one on file, running the service's program
    const pid = startAs(data, 'loki', binOf(c.env.SKYGGN_GRAFANA_CACHE, 'loki'), `trap "echo TERM >> ${log}" TERM; while :; do sleep 0.1; done`)
    pids.push(pid)
    await pause(150)
    writeFileSync(join(data, 'run', 'loki.process'), `${JSON.stringify({ pid, program: own(c, 'loki'), start: startOf(pid), boot: BOOT, ns: 'pid:[1]' })}\n`)
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.deepEqual([...s.starts()].sort(), [...SERVICES].sort())
    assert.notEqual(Number(readFileSync(join(data, 'run', 'loki.pid'), 'utf8')), pid)
    assert.equal(parseRecord(readFileSync(join(data, 'run', 'loki.process'), 'utf8')).ns, NS)
    assert.ok(running(pid))
    assert.equal(readFileSync(log, 'utf8'), '')
  } finally {
    killAll(pids)
    await stopServed(c)
  }
})

// --- macOS: ps in /proc's place ---

// What ps printed of the five programs on a Mac with Apple silicon (macOS 26; the home folder made up), its
// start padded with blanks, and the try's process that ended and nobody reaped, in the same columns.
const MAC_CACHE = '/Users/x/work/_temp/try/a cache'
const MAC_DATA = '/Users/x/work/_temp/try/data'
const PS_FIVE = [
  [1476, `${MAC_CACHE}/prometheus-3.16.0/prometheus`, ` --config.file=${MAC_DATA}/conf/prometheus.yml --web.listen-address=127.0.0.1:29090 --storage.tsdb.path=${MAC_DATA}/prometheus --storage.tsdb.retention.time=7d --web.enable-otlp-receiver --enable-feature=created-timestamp-zero-ingestion --web.cors.origin=skyggn-local-only`],
  [1478, `${MAC_CACHE}/loki-3.7.10/loki-darwin-arm64`, ` -config.file=${MAC_DATA}/conf/loki.yaml`],
  [1480, `${MAC_CACHE}/tempo-3.1.1/tempo`, ` -config.file=${MAC_DATA}/conf/tempo.yaml`],
  [1482, `${MAC_CACHE}/otelcol-0.165.0/otelcol`, ` --config=file:${MAC_DATA}/conf/otelcol.yaml --config=file:${MAC_DATA}/conf/otelcol-machine.yaml`],
  [1484, `${MAC_CACHE}/grafana-13.3.1/bin/grafana`, ` server --homepath=${MAC_CACHE}/grafana-13.3.1 --config=${MAC_DATA}/conf/grafana.ini`],
]
const MAC_START = 'Wed Dec 16 19:44:48 2026'
const macRow = (pid, state, start, command) => `${String(pid).padStart(5)} ${state.padEnd(4)} ${start.padEnd(28)} ${command}\n`
// A Mac's reader: kill answers in turn from `kill` (its last answer stays), ps as `ps` gives it.
const macIo = (kill, ps) => {
  const said = [kill].flat()
  let asked = 0
  return { kill: () => said[Math.min(asked++, said.length - 1)], ps: () => (typeof ps === 'string' ? { status: 0, stdout: ps, stderr: '' } : ps), read: () => { throw new Error('no /proc') }, link: () => { throw new Error('no /proc') } }
}
const MAC_REC = { pid: 1476, program: PS_FIVE[0][1], start: MAC_START, boot: 'macos', ns: 'macos' }
const macSays = (io, rec = MAC_REC) => judge(rec, seenOf(rec.pid, io, 'darwin'))
const failed = code => ({ status: null, signal: code === 'ETIMEDOUT' ? 'SIGTERM' : null, stdout: null, stderr: null, error: Object.assign(new Error(`spawnSync /bin/ps ${code}`), { code }) })

test('the rule on macOS, on rows as ps prints them there: each row of the table, and no why names /proc, a namespace, a container, Windows or kill', () => {
  const row = (state, command, start = MAC_START, pid = 1476) => macRow(pid, state, start, command)
  const program = MAC_REC.program
  const cases = [
    // [name, kill in turn, ps, want, why, record]
    ...PS_FIVE.map(([pid, prog, args]) => [`ps-five: ${prog.split('/').pop()}`, 'ok', macRow(pid, 'S<s', MAC_START, prog + args), 'ours', /same start/, { ...MAC_REC, pid, program: prog }]),
    ['the program alone, with no argument', 'ok', row('S<s', program), 'ours', /same start/],
    ['as Linux\'s ps prints it: one blank after the start', 'ok', `1476 Ss   ${MAC_START} ${program} -x\n`, 'ours', /same start/],
    ['a day from 1 to 9, with its blank', 'ok', row('Ss', `${program} -x`, 'Sun Dec  6 09:04:05 2026'), 'ours', /same start/, { ...MAC_REC, start: 'Sun Dec  6 09:04:05 2026' }],
    ['the try\'s unreaped row: Z<, <defunct>', 'ok', macRow(1633, 'Z<', 'Wed Dec 16 19:45:01 2026', '<defunct>'), 'gone', /has ended/, { ...MAC_REC, pid: 1633, program: '/bin/sleep', start: 'Wed Dec 16 19:45:01 2026' }],
    ['a live S<s row whose command is <defunct>', 'ok', row('S<s', '<defunct>'), 'unknown', /^it started then, but runs another command$/],
    ['a command ps can only name: (prometheus)', 'ok', row('S<s', '(prometheus)'), 'unknown', /^it started then, but runs another command$/],
    ['the path as the start of a longer one', 'ok', row('S<s', `${program}-old --x`), 'unknown', /another command/],
    ['the path, then a tab', 'ok', row('S<s', `${program}\t--x`), 'unknown', /another command/],
    ['another start: the pid taken over, by the same program too', 'ok', row('S<s', `${program} --x`, 'Wed Dec 16 19:45:01 2026'), 'gone', /started after/],
    ['the same start, and kill may not signal it', 'EPERM', row('S<s', `${program} --x`), 'unknown', /^this command may not signal it \(another user's, or a sandbox\)$/],
    ['the same start, kill refuses, and a zombie', 'EPERM', row('Z', '<defunct>'), 'gone', /has ended/],
    ['no such process: ps is never asked', 'ESRCH', { error: new Error('asked') }, 'gone', /no such process/],
    ['kill says something else', 'EINVAL', '', 'unknown', /^asked whether it runs, the system says EINVAL$/],
    ['a row cut short', 'ok', ' 1476 S<s  Wed Dec 16 19:44\n', 'unknown', /^ps printed what cannot be read$/],
    ['a row with a tab for a blank', 'ok', ` 1476\tS<s  ${MAC_START}     ${program}\n`, 'unknown', /cannot be read/],
    ['two rows', 'ok', row('S<s', program) + row('S<s', program), 'unknown', /cannot be read/],
    ['the row of another pid', 'ok', row('S<s', program, MAC_START, 1477), 'unknown', /cannot be read/],
    ['no row, and the pid gone by the second kill', ['ok', 'ESRCH'], '', 'gone', /no such process/],
    ['no row, and the pid still there', 'ok', '', 'unknown', /^ps says nothing of it$/],
    ['ps cannot run', 'ok', failed('EPERM'), 'unknown', /^ps cannot run here \(a sandbox\?\)$/],
    ['ps cannot run, and the pid gone by the second kill', ['ok', 'ESRCH'], failed('ENOENT'), 'gone', /no such process/],
    ['ps does not answer within 2 s', 'ok', failed('ETIMEDOUT'), 'unknown', /^ps did not answer within 2 s$/],
    ['ps stopped by a signal, a Ctrl-C at the terminal', 'ok', { status: null, signal: 'SIGINT', stdout: '', stderr: '' }, 'unknown', /^ps was stopped \(SIGINT\)$/],
    ['a record written on Linux', 'ok', row('S<s', program), 'gone', /^started on Linux$/, { ...MAC_REC, start: '500', boot: 'b1', ns: 'pid:[1]' }],
    ['another boot cannot be told apart on a Mac: the start decides', 'ok', row('S<s', program, 'Thu Dec 17 08:00:00 2026'), 'gone', /started after/],
  ]
  for (const [name, kill, ps, want, why, rec] of cases) {
    const got = macSays(macIo(kill, ps), rec)
    assert.equal(got.answer, want, `${name}: ${got.why}`)
    assert.match(got.why, why, name)
    assert.doesNotMatch(got.why, /\/proc|namespace|container|Windows|\bkill\b/, name)
    assert.equal(got.sandbox, name === 'ps cannot run' ? true : undefined, name)
    assert.equal(got.away, rec?.ns === 'pid:[1]' ? 'system' : undefined, name)
  }
  // a record of a Mac's read on Linux, its /proc read or empty: the other system's, never cleared
  for (const io of [reader({ procs: { 1476: { signal: 'ok', stat: stat('S', '500'), exe: '/x' } } }), reader({ boot: undefined, self: undefined })]) {
    assert.deepEqual([judge(MAC_REC, seenOf(1476, io, 'linux')).answer, judge(MAC_REC, seenOf(1476, io, 'linux')).away, judge(MAC_REC, seenOf(1476, io, 'linux')).why], ['gone', 'system', 'started on macOS'])
  }
  // with no record: only a pid that is no more, or has ended, says anything
  const bare = (kill, ps) => judgeBare(seenOf(1476, macIo(kill, ps), 'darwin'), () => { throw new Error('no program is read on a Mac') })
  assert.deepEqual([bare('ESRCH', '').answer, bare('ok', row('Z<', '<defunct>')).answer], ['gone', 'gone'])
  assert.deepEqual(bare('ok', row('S<s', program)), { answer: 'unknown', why: 'nothing was written down of its start' })
  assert.deepEqual(bare('ok', failed('EPERM')), { answer: 'unknown', why: 'ps cannot run here (a sandbox?)', sandbox: true })
  assert.match(bare('EPERM', row('S<s', program)).why, /may not signal it/)
  // the record of a start: ps's start kept as printed, the boot and namespace the word macos
  assert.deepEqual(recordOf(1478, PS_FIVE[1][1], macIo('ok', macRow(1478, 'R<s', MAC_START, PS_FIVE[1][1] + PS_FIVE[1][2])), 'darwin'), { pid: 1478, program: PS_FIVE[1][1], start: MAC_START, boot: 'macos', ns: 'macos' })
  assert.equal(recordOf(1478, PS_FIVE[1][1], macIo('ok', failed('EPERM')), 'darwin'), null)
})

test('ps is asked as the rule says: one child by its full path, its environment exactly the three, stdin ignored, 2 s; the real reader reads this process', () => {
  assert.equal(PS, '/bin/ps')
  assert.deepEqual(psArgs(7), ['-ww', '-o', 'pid=', '-o', 'stat=', '-o', 'lstart=', '-o', 'command=', '-p', '7'])
  assert.deepEqual(PS_ENV, { PATH: '/usr/bin:/bin', LC_ALL: 'C', TZ: 'UTC0' })
  const src = readFileSync(new URL('../lib/process.mjs', import.meta.url), 'utf8')
  assert.match(src, /ps: pid => spawnSync\(PS, psArgs\(pid\), \{ encoding: 'utf8', env: PS_ENV, timeout: 2000, stdio: \['ignore', 'pipe', 'pipe'\] \}\)/)
  // Linux's ps takes the same columns: this is no proof of macOS, only of the reader on a live program
  const me = seenOf(process.pid, undefined, 'darwin')
  assert.deepEqual([me.signal, me.ns, me.boot], ['ok', 'macos', 'macos'])
  assert.match(me.state, /^[RS]/)
  assert.match(me.start, /^[A-Z][a-z]{2} [A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d \d{4}$/)
  assert.ok(me.command.startsWith(`${process.argv0} `) || me.command.startsWith(`${process.execPath} `), me.command)
  assert.equal(judge(recordOf(process.pid, me.command.split(' ')[0], undefined, 'darwin'), me).answer, 'ours')
})

test('a port on macOS: a bind that works is followed by a connection, answered is taken, refused or nothing in 500 ms is free; elsewhere no connection is made', async () => {
  const listener = createServer()
  await new Promise(done => listener.listen(0, '127.0.0.1', done))
  const open = listener.address().port
  const shut = createServer()
  await new Promise(done => shut.listen(0, '127.0.0.1', done))
  const closed = shut.address().port
  await new Promise(done => shut.close(done))
  // the seam: a bind that says free, as macOS's does beside a listener on every address
  const bindSaysFree = async () => true
  let dialed = 0
  const counted = port => { dialed++; return connect({ port, host: '127.0.0.1' }) }
  const silent = () => { dialed++; const e = new EventEmitter(); e.destroy = () => {}; return e }
  try {
    assert.equal(await free(open, { platform: 'darwin', bind: bindSaysFree, dial: counted }), false, 'a listener that answers')
    assert.equal(await free(closed, { platform: 'darwin', bind: bindSaysFree, dial: counted }), true, 'a closed port')
    const t0 = Date.now()
    assert.equal(await free(open, { platform: 'darwin', bind: bindSaysFree, dial: silent }), true, 'one that never answers')
    assert.ok(Date.now() - t0 >= CONNECT_MS - 50 && Date.now() - t0 < CONNECT_MS + 1500, `${Date.now() - t0} ms`)
    assert.equal(dialed, 3)
    // on Linux the bind alone decides, and nothing is dialed
    assert.equal(await free(open, { platform: 'linux', bind: bindSaysFree, dial: counted }), true)
    assert.equal(dialed, 3)
    // a bind the system refuses (EPERM or EACCES) is neither: nothing is dialed, and a check's read fails
    for (const platform of ['linux', 'darwin']) {
      assert.equal(await free(open, { platform, bind: async () => 'refused', dial: counted }), 'refused', platform)
      await assert.rejects(freeRead(open, { platform, bind: async () => 'refused', dial: counted }), new RegExp(`^Error: port ${open} cannot be read: this check may not listen on 127\\.0\\.0\\.1 here \\(a sandbox\\?\\)$`), platform)
      assert.equal(await freeRead(closed, { platform }), true, platform)
    }
    assert.equal(dialed, 3)
    // the real bind, on both: a listener on 127.0.0.1 holds its port, a port given back is free
    for (const platform of ['linux', 'darwin']) {
      assert.equal(await free(open, { platform }), false, platform)
      assert.equal(await free(closed, { platform }), true, platform)
    }
  } finally {
    await new Promise(done => listener.close(done))
  }
})

// --- macOS, the command: darwin faked on Linux, so the real reader runs Linux's ps on live programs ---

// A case as processCase, the command as on a Mac (asMac): its cache, and a record in the Mac's form.
async function macCase() {
  const c = await processCase()
  const mac = asMac(c.dir)
  c.env.SKYGGN_GRAFANA_CACHE = mac.cache
  c.env.NODE_OPTIONS = mac.NODE_OPTIONS
  const psStart = pid => seenOf(pid, undefined, 'darwin').start
  // a program as the service, its own signals written to `<service>.signals`, and TERM ends it
  const named = (service, program = mac.bin(service), script) => {
    const log = join(c.dir, `${service}.signals`)
    writeFileSync(log, '')
    const pid = startAs(c.data, service, program, script ?? `trap "echo TERM >> ${log}; exit 0" TERM; trap "echo INT >> ${log}" INT; while :; do sleep 0.1; done`)
    c.pids.push(pid)
    return pid
  }
  const record = (s, pid, more = {}) => writeFileSync(c.run(`${s}.process`), `${JSON.stringify({ pid, program: mac.bin(s), start: psStart(pid), boot: 'macos', ns: 'macos', ...more })}\n`)
  const heard = s => readFileSync(join(c.dir, `${s}.signals`), 'utf8').trim()
  return { ...c, mac, psStart, named, record, heard }
}
const MAC_WORDS = /\/proc|namespace|container|Windows|\bkill\b/

test('on macOS, read by ps: ours is stopped; a dead pid, a pid taken over by another run of the same program and a zombie are gone, sent nothing, their files cleared', { timeout: 60_000 }, async () => {
  const c = await macCase()
  const parents = []
  try {
    const prom = c.named('prometheus')
    const dead = c.named('loki')
    const takenOver = c.named('tempo')
    // a service whose parent never asks how it ended: `exec sleep` reaps nothing
    const p = spawn('/bin/sh', ['-c', `"${c.mac.bin('otelcol')}" -c 'trap "exit 0" TERM; while :; do sleep 0.1; done' & echo $!; exec sleep 60`], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
    parents.push(p.pid)
    const zombieOf = Number(await new Promise(done => p.stdout.once('data', d => done(String(d).trim()))))
    p.stdout.destroy()
    p.unref()
    await pause(1200)
    c.record('prometheus', prom)
    c.record('loki', dead)
    // another run of the same program on the same pid: started at another second
    c.record('tempo', takenOver, { start: c.psStart(takenOver).replace(/:(\d\d) /, (_, sec) => `:${String((Number(sec) + 59) % 60).padStart(2, '0')} `) })
    writeFileSync(c.run('otelcol.pid'), `${zombieOf}\n`)
    c.record('otelcol', zombieOf)
    killAll([dead])
    // the card's poller is not looked for in /proc on a Mac: a pid file naming what Linux would take for it is none there
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, '{"gpu":"on"}\n')
    const poller = spawn('/bin/sh', ['-c', 'sleep 30', join(CLI, '..', 'grafana-gpu.mjs'), '--pid-file', c.run('gpu.pid')], { detached: true, stdio: 'ignore' })
    poller.unref()
    c.pids.push(poller.pid)
    writeFileSync(c.run('gpu.pid'), `${poller.pid}\n`)
    await pause(300)
    const { NODE_OPTIONS, ...linux } = c.env
    assert.equal(JSON.parse((await cliAsync(['status', '--json'], { ...linux, NODE_OPTIONS: process.env.NODE_OPTIONS })).out).gpu.poller, poller.pid)
    const st = await cliAsync(['status', '--json'], c.env)
    assert.equal(st.code, 0, st.err)
    assert.deepEqual(JSON.parse(st.out).services.map(x => [x.service, x.whose]), [['prometheus', 'this'], ['loki', null], ['tempo', null], ['otelcol', 'this'], ['grafana', null]])
    assert.deepEqual(JSON.parse(st.out).gpu, { on: true, poller: null })
    const t0 = Date.now()
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 0, d.err + d.out)
    assert.match(d.out, /^stopped prometheus, otelcol; data kept/)
    assert.ok(Date.now() - t0 < 8000, `down took ${Date.now() - t0} ms`)
    assert.equal(stateOf(zombieOf), 'Z', 'it waits for its parent')
    assert.equal(c.heard('prometheus'), 'TERM')
    assert.ok(!running(prom))
    assert.ok(running(takenOver))
    assert.equal(c.heard('tempo'), '', 'nothing sent to the pid taken over')
    assert.ok(running(poller.pid), 'nothing sent to what Linux would take for the poller')
    assert.deepEqual(files(c), [])
    // the zombie already on file, with its record: nothing was running
    writeFileSync(c.run('otelcol.pid'), `${zombieOf}\n`)
    c.record('otelcol', zombieOf)
    const again = await cliAsync(['down'], c.env)
    assert.equal(again.code, 0, again.err)
    assert.equal(again.out.trim(), 'nothing was running')
    assert.deepEqual(files(c), [])
  } finally {
    killAll(parents)
    c.end()
  }
})

test('on macOS, a pid that runs another program cannot be told and a record written on Linux is the other system\'s: nothing sent, files kept, no argument said, no line names /proc, a namespace, a container or Windows; on Linux, a Mac\'s record is the same', { timeout: 60_000 }, async () => {
  const c = await macCase()
  try {
    const loki = c.named('loki', '/bin/bash')
    const tempo = c.named('tempo')
    await pause(150)
    c.record('loki', loki)
    writeFileSync(c.run('tempo.process'), `${JSON.stringify({ pid: tempo, program: c.mac.bin('tempo'), start: startOf(tempo), boot: BOOT, ns: NS })}\n`)
    mkdirSync(join(c.data, 'loki'))
    writeFileSync(join(c.data, 'loki', 'kept.txt'), 'the data')
    const before = files(c)
    const run = join(c.data, 'run')
    const st = await cliAsync(['status', '--json'], c.env)
    assert.deepEqual(JSON.parse(st.out).services.filter(x => ['loki', 'tempo'].includes(x.service)).map(x => x.whose), ['unknown', null])
    assert.doesNotMatch(st.out, /sleep 0\.1/)
    const row = await cliAsync(['status'], c.env)
    assert.match(row.out, /^loki +down .*\(cannot tell whose: it started then, but runs another command\)$/m)
    const d = await cliAsync(['down'], c.env)
    assert.equal(d.code, 1, d.out)
    assert.match(d.err, new RegExp(`cannot tell whether pid ${loki} is loki \\(it started then, but runs another command\\): nothing sent to it; ps -o pid,lstart,args -p ${loki} shows what it is; if it is not this stack's, delete loki\\.pid and loki\\.process in ${run}`))
    assert.match(d.out, new RegExp(`^tempo was started on Linux, where it may still run: nothing sent, ${run} kept; if it runs nowhere now, delete tempo\\.pid and tempo\\.process in ${run}$`, 'm'))
    const z = await cliAsync(['reset', '--yes'], c.env)
    assert.equal(z.code, 1, z.out)
    assert.match(z.err.trim(), /nothing deleted$/)
    const u = await cliAsync(['up'], c.env)
    assert.equal(u.code, 1, u.out)
    assert.match(u.err.trim(), /nothing started$/)
    for (const r of [st, row, d, z, u]) assert.doesNotMatch(r.out + r.err, new RegExp(`${MAC_WORDS.source}|sleep 0\\.1|TERM`))
    assert.deepEqual(files(c), before)
    assert.ok(existsSync(join(c.data, 'loki', 'kept.txt')))
    assert.ok(running(loki) && running(tempo))
    assert.deepEqual([c.heard('loki'), c.heard('tempo')], ['', ''])
    // the same files read on Linux: loki's record is a Mac's, the other system's there
    const { NODE_OPTIONS, ...linux } = c.env
    const l = await cliAsync(['down'], { ...linux, NODE_OPTIONS: process.env.NODE_OPTIONS })
    assert.match(l.out, new RegExp(`^loki was started on macOS, where it may still run: nothing sent, ${run} kept; if it runs nowhere now, delete loki\\.pid and loki\\.process in ${run}$`, 'm'))
    assert.ok(existsSync(c.run('loki.process')) && running(loki))
    assert.equal(c.heard('loki'), '')
  } finally {
    c.end()
  }
})

test('on macOS, ps that cannot run: status --json ends 0 and cannot tell; stop ends 1, says to run it outside and offers no file to delete; nothing sent, every file kept; up stops what it cannot write down', { timeout: 60_000 }, async () => {
  const c = await macCase()
  try {
    const loki = c.named('loki')
    const tempo = c.named('tempo')
    await pause(150)
    c.record('loki', loki)
    c.record('tempo', tempo)
    const before = files(c)
    const boxed = { ...c.env, SKYGGN_SPEC_NO_PS: '1' }
    const st = await cliAsync(['status', '--json'], boxed)
    assert.equal(st.code, 0, st.err)
    assert.deepEqual(JSON.parse(st.out).services.filter(x => ['loki', 'tempo'].includes(x.service)).map(x => x.whose), ['unknown', 'unknown'])
    const s = await cliAsync(['stop', '--settings', c.file], boxed)
    assert.equal(s.code, 1, s.out + s.err)
    for (const [svc, pid] of [['loki', loki], ['tempo', tempo]]) {
      assert.match(s.out, new RegExp(`^cannot tell whether pid ${pid} is ${svc} \\(ps cannot run here \\(a sandbox\\?\\)\\): nothing sent to it; run this command outside the sandbox$`, 'm'))
    }
    assert.doesNotMatch(s.out + s.err, new RegExp(`${MAC_WORDS.source}|delete`))
    assert.deepEqual(files(c), before)
    assert.ok(running(loki) && running(tempo))
    assert.deepEqual([c.heard('loki'), c.heard('tempo')], ['', ''])
  } finally {
    c.end()
  }
  // a start whose record cannot be read: stopped, nothing on file, nothing left to listen
  const d = await startCase('absent')
  const mac = asMac(d.dir)
  const served = servedStack(d.dir)
  try {
    const u = await served.run(['up'], { ...d.env, SKYGGN_GRAFANA_CACHE: mac.cache, NODE_OPTIONS: mac.NODE_OPTIONS, SKYGGN_SPEC_NO_PS: '1' })
    assert.equal(u.code, 1, u.out)
    assert.equal(u.err.trim(), 'the start of prometheus cannot be read (ps cannot run here (a sandbox?)): stopped it, nothing written of it')
    assert.ok(!readdirSync(join(d.env.SKYGGN_GRAFANA_DATA, 'run')).some(f => f.endsWith('.pid') || f.endsWith('.process')))
    await pause(1000)
    assert.deepEqual(served.starts(), [], 'nothing of it went on to listen')
  } finally {
    await stopServed(d)
  }
})

test('on macOS, up writes the path handed to spawn and ps\'s start, so a cache behind a link is ours to status and down; a cache whose path ps would not print as it is is refused first, naming SKYGGN_GRAFANA_CACHE', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const mac = asMac(c.dir)
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const link = join(c.dir, 'cache-link')
  symlinkSync(mac.cache, link)
  const env = { ...c.env, SKYGGN_GRAFANA_CACHE: link, NODE_OPTIONS: mac.NODE_OPTIONS }
  try {
    const u = await s.run(['up'], env)
    assert.equal(u.code, 0, u.err + u.out)
    for (const svc of SERVICES) {
      const rec = parseRecord(readFileSync(join(data, 'run', `${svc}.process`), 'utf8'))
      assert.deepEqual(rec, { pid: Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8')), program: mac.bin(svc, link), start: seenOf(rec.pid, undefined, 'darwin').start, boot: 'macos', ns: 'macos' }, svc)
      assert.equal(readFileSync(join(data, 'run', `${svc}.program`), 'utf8').trim(), mac.bin(svc, link))
    }
    const st = await s.run(['status', '--json'], env)
    assert.deepEqual(JSON.parse(st.out).services.map(x => x.whose), SERVICES.map(() => 'this'), st.out)
    const pids = SERVICES.map(svc => Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8')))
    const d = await s.run(['down'], env)
    assert.equal(d.code, 0, d.err + d.out)
    assert.deepEqual(readdirSync(join(data, 'run')).filter(f => f.endsWith('.process') || f.endsWith('.pid')), [])
    assert.deepEqual(pids.filter(running), [])
  } finally {
    await stopServed({ ...c, env })
  }
  // a backslash, a tab, a letter beyond ASCII: nothing fetched, nothing started, one line
  for (const odd of ['\\', '\t', 'ö']) {
    const o = await startCase('absent')
    const mo = asMac(o.dir)
    const so = servedStack(o.dir)
    const cache = fakeCache(join(o.dir, `a${odd}b`), { system: MAC_BUILDS })
    const oenv = { ...o.env, SKYGGN_GRAFANA_CACHE: cache, NODE_OPTIONS: mo.NODE_OPTIONS }
    try {
      const r = await so.run(['up'], oenv)
      assert.equal(r.code, 1, JSON.stringify(odd) + r.out)
      assert.equal(lines(r.err).length, 1, r.err)
      assert.equal(r.err.trim(), `the cache folder ${JSON.stringify(cache)} holds a backslash or a character beyond plain ASCII, which ps does not print as it is: set SKYGGN_GRAFANA_CACHE to a folder whose path holds neither`)
      await pause(300)
      assert.deepEqual(so.starts(), [])
      assert.ok(!existsSync(join(o.env.SKYGGN_GRAFANA_DATA, 'run')))
    } finally {
      await stopServed({ ...o, env: oenv })
    }
  }
})

test('a signal the system refuses, kill 0 and ps let through as a sandbox may: down, stop and reset --yes end 1 at once, a line a service that says so and to run it outside, no kill said, every file kept; on Linux too', { timeout: 60_000 }, async () => {
  for (const mac of [true, false]) {
    const c = mac ? await macCase() : await processCase()
    try {
      const pids = {}
      for (const s of ['loki', 'tempo']) {
        if (!mac) { pids[s] = await c.logger(s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), recordFor(c, s)); continue }
        pids[s] = c.named(s)
        await pause(150)
        c.record(s, pids[s])
      }
      const before = files(c)
      const boxed = { ...c.env, SKYGGN_SPEC_NO_SIGNAL: '1', NODE_OPTIONS: mac ? c.env.NODE_OPTIONS : [process.env.NODE_OPTIONS, faults(c.dir)].filter(Boolean).join(' ') }
      for (const args of [['down'], ['stop', '--settings', c.file], ['reset', '--yes']]) {
        const t0 = Date.now()
        const r = await cliAsync(args, boxed)
        const said = r.out + r.err
        assert.ok(Date.now() - t0 < 3000, `${args[0]} took ${Date.now() - t0} ms: ${said}`)
        assert.equal(r.code, 1, `${args[0]}: ${said}`)
        for (const s of ['loki', 'tempo']) assert.ok(said.includes(`cannot stop ${s} (pid ${pids[s]}): the system refused the signal (a sandbox?): run this command outside the sandbox`), `${args[0]}: ${said}`)
        assert.doesNotMatch(said, /killed|did not stop|still running/, args[0])
        if (args[0] === 'reset') assert.match(r.err.trim(), /nothing deleted$/)
        assert.deepEqual(files(c), before, args[0])
      }
      for (const s of ['loki', 'tempo']) {
        assert.ok(running(pids[s]), s)
        assert.equal(mac ? c.heard(s) : c.signals(), '', s)
      }
    } finally {
      c.end()
    }
  }
})

test('a signal the system refuses in a restart: up and start name the collector that runs, go no further, and leave the config file as it was; on both systems', { timeout: 90_000 }, async () => {
  for (const mac of [true, false]) {
    const d = await startCase('absent')
    const m = asMac(d.dir)
    const served = servedStack(d.dir)
    const env = mac ? { ...d.env, SKYGGN_GRAFANA_CACHE: m.cache, NODE_OPTIONS: m.NODE_OPTIONS } : d.env
    const boxed = { ...env, SKYGGN_SPEC_NO_SIGNAL: '1', NODE_OPTIONS: mac ? env.NODE_OPTIONS : [process.env.NODE_OPTIONS, faults(d.dir)].filter(Boolean).join(' ') }
    try {
      const u = await served.run(['up'], env)
      assert.equal(u.code, 0, u.out + u.err)
      const saved = readFileSync(d.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
      for (const args of [['up', '--alloy'], ['start', '--alloy', '--yes', '--settings', d.file], ['start', '--keep', '5', '--yes', '--settings', d.file]]) {
        const r = await served.run(args, boxed)
        assert.equal(r.code, 1, `${mac} ${args.join(' ')}: ${r.out}${r.err}`)
        assert.match(r.err, /cannot stop otelcol \(pid \d+\): the system refused the signal/, `${mac} ${args.join(' ')}`)
        assert.doesNotMatch(r.err, /alloy/, `${mac} ${args.join(' ')}`)
        assert.equal(readFileSync(d.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), saved, `${mac} ${args.join(' ')}`)
      }
      assert.match((await served.run(['status'], env)).out, /^otelcol +up /m)
    } finally {
      await stopServed({ ...d, env })
    }
  }
})

// The processes of this machine whose command line names `path`.
const runningFrom = path => readdirSync('/proc').filter(n => /^\d+$/.test(n)).filter(n => {
  try { return readFileSync(`/proc/${n}/cmdline`, 'utf8').includes(path) && !'ZX'.includes(stateOf(n)) } catch { return false }
}).map(Number)
const groupOfPid = pid => { try { const t = readFileSync(`/proc/${pid}/stat`, 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[2]) } catch { return 0 } }

test('on macOS, a Ctrl-C while ps reads a start: up goes on until what started is on file, then stops, ends 130 and says so; down stops it all, and nothing is left running', { timeout: 60_000 }, async () => {
  const d = await startCase('absent')
  const mac = asMac(d.dir)
  const served = servedStack(d.dir)
  const env = { ...d.env, SKYGGN_GRAFANA_CACHE: mac.cache, NODE_OPTIONS: mac.NODE_OPTIONS }
  const run = join(d.env.SKYGGN_GRAFANA_DATA, 'run')
  const onFile = () => SERVICES.filter(s => existsSync(join(run, `${s}.process`)) && existsSync(join(run, `${s}.pid`)))
  try {
    // the second ps is loki's record: the first, prometheus's, is on file by then
    const u = await served.run(['up'], { ...env, SKYGGN_SPEC_PS_AT: '2:SIGINT' })
    await pause(1000)
    assert.deepEqual(served.starts().sort(), onFile().sort(), 'what runs is on file')
    // each process of the cache is in the group of a pid on file, which down stops whole
    const filed = onFile().map(s => Number(readFileSync(join(run, `${s}.pid`), 'utf8')))
    assert.deepEqual(runningFrom(mac.cache).filter(pid => !filed.includes(groupOfPid(pid))), [])
    assert.equal(u.code, 130, u.out + u.err)
    assert.equal(lines(u.err).at(-1), 'stopped by SIGINT: what started is on file; down stops it')
    const dn = await served.run(['down'], env)
    assert.equal(dn.code, 0, dn.err)
    await pause(300)
    assert.deepEqual(runningFrom(mac.cache), [])
  } finally {
    await stopServed({ ...d, env })
  }
})

test('a record written on the other system refuses up and start, since nothing here tells whether it still runs there, and plain status says why; a start under Docker, which never uses the native data folder, goes on; on both systems', { timeout: 90_000 }, async () => {
  for (const mac of [true, false]) {
    const d = await startCase('ok')
    const m = asMac(d.dir)
    const served = servedStack(d.dir)
    const env = mac ? { ...d.env, SKYGGN_GRAFANA_CACHE: m.cache, NODE_OPTIONS: m.NODE_OPTIONS } : d.env
    const run = join(d.env.SKYGGN_GRAFANA_DATA, 'run')
    mkdirSync(run, { recursive: true })
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), '')
    // tempo as the other system wrote it down, its pid none here
    const rec = mac ? { pid: 4242424, program: '/x/tempo', start: '500', boot: 'b-linux', ns: 'pid:[4026531836]' } : { ...MAC_REC, pid: 4242424 }
    writeFileSync(join(run, 'tempo.process'), `${JSON.stringify(rec)}\n`)
    writeFileSync(join(run, 'tempo.pid'), `${rec.pid}\n`)
    const before = readdirSync(run).sort()
    const line = new RegExp(`^tempo was started on ${mac ? 'Linux' : 'macOS'}, where it may still run: .*delete tempo\\.pid and tempo\\.process in ${run}`, 'm')
    try {
      for (const args of [['up'], ['start', '--native', '--yes', '--settings', d.file]]) {
        const r = await served.run(args, env)
        assert.equal(r.code, 1, `${mac} ${args[0]}: ${r.out}${r.err}`)
        assert.match(r.err, line)
        assert.match(r.err.trim(), /; nothing started$/)
      }
      await pause(300)
      assert.deepEqual(served.starts(), [])
      assert.deepEqual(readdirSync(run).sort(), before)
      assert.match((await served.run(['status'], env)).out, line)
      // --docker, and a bare start with the Docker way remembered: the stack's own volumes, not this folder
      for (const [args, saved] of [[['start', '--docker', '--yes', '--settings', d.file]], [['start', '--yes', '--settings', d.file], { way: 'docker' }]]) {
        if (saved) writeFileSync(d.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify(saved))
        const r = await served.run(args, env)
        assert.equal(r.code, 0, `${mac} ${args.join(' ')}: ${r.out}${r.err}`)
        assert.match(lines(r.out)[0], /^starting the stack with Docker/, `${mac} ${args.join(' ')}`)
        // the next row starts from nothing again
        d.docker.stop()
      }
      assert.deepEqual(served.starts(), [])
      assert.deepEqual(readdirSync(run).sort(), before)
    } finally {
      await stopServed({ ...d, env })
    }
  }
})

test('on macOS, a ps that does not answer is no end: up waits on for the service it asked of, and reset\'s read again says it cannot tell, by the answer', { timeout: 90_000 }, async () => {
  const d = await startCase('absent')
  const mac = asMac(d.dir)
  const served = servedStack(d.dir)
  const env = { ...d.env, SKYGGN_GRAFANA_CACHE: mac.cache, NODE_OPTIONS: mac.NODE_OPTIONS }
  const run = join(d.env.SKYGGN_GRAFANA_DATA, 'run')
  try {
    // ps 1 to 5 are the records; the next ones are up's reads while it waits for the services
    const u = await served.run(['up'], { ...env, SKYGGN_SPEC_PS_AT: '6-8:ETIMEDOUT' })
    assert.equal(u.code, 0, u.out + u.err)
    assert.equal(lines(u.out).filter(l => / ready /.test(l)).length, SERVICES.length, u.out)
    // a start that came while reset stopped the stack, which ps does not answer for
    const again = { pid: process.pid, program: '/x/loki', start: MAC_START, boot: 'macos', ns: 'macos' }
    const z = await served.run(['reset', '--yes'], { ...env, SKYGGN_SPEC_AGAIN: `loki:${JSON.stringify(again)}` })
    assert.equal(z.code, 1, z.out + z.err)
    assert.equal(z.err.trim(), 'cannot tell whether loki still runs (ps did not answer within 2 s): nothing deleted')
  } finally {
    rmSync(join(run, 'loki.process'), { force: true })
    await stopServed({ ...d, env })
  }
})

test('a bind the system refuses is no port in use: up and start say in one line that this command may not listen here, start nothing, and a port below 1024 is named', { timeout: 60_000 }, async () => {
  const cases = [
    // [as on a Mac, the error, the ports, the line]
    [true, 'EPERM', {}, () => 'this command may not listen on 127.0.0.1 here (a sandbox?): run it outside the sandbox'],
    [false, 'EACCES', { SKYGGN_GRAFANA_PORT: '1023' }, () => 'this command may not listen on 127.0.0.1:1023 for grafana here (a port below 1024, or a sandbox?): SKYGGN_GRAFANA_PORT moves it, or run it outside a sandbox'],
  ]
  for (const [mac, code, more, line] of cases) {
    const d = await startCase('absent')
    const m = asMac(d.dir)
    const served = servedStack(d.dir)
    const env = { ...d.env, ...more, SKYGGN_SPEC_NO_BIND: code, ...(mac ? { SKYGGN_GRAFANA_CACHE: m.cache, NODE_OPTIONS: m.NODE_OPTIONS } : { NODE_OPTIONS: [process.env.NODE_OPTIONS, faults(d.dir)].filter(Boolean).join(' ') }) }
    try {
      for (const args of [['up'], ['start', '--native', '--yes', '--settings', d.file]]) {
        const r = await served.run(args, env)
        assert.equal(r.code, 1, `${code} ${args[0]}: ${r.out}${r.err}`)
        assert.equal(r.err.trim(), line(), `${code} ${args[0]}`)
        assert.doesNotMatch(r.out + r.err, /in use/)
      }
      await pause(300)
      assert.deepEqual(served.starts(), [])
    } finally {
      await stopServed(d)
    }
  }
})
