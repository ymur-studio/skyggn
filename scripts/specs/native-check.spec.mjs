// The native check (scripts/native-check.mjs) without its real programs: its pure part, what it refuses
// before anything starts, its skip where the native stack does not run, and a start that fails, after
// which it leaves nothing. The whole run with programs that serve in their place is in
// scripts/specs/slow/native-run.spec.mjs; the real one only SKYGGN_CI_PART=stack runs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { NATIVE_ON, SERVICES } from '../lib/grafana.mjs'
import { ALLOW_ALL, CASES, MAC_MEMORY, NO_BIND, NO_PS, NO_SIGNAL, OFFSET, PLAIN_LEFT, PROJECT, ZONES, awayWrong, bareStartWrong, bindBitesWrong, bitesWrong, cannotTellWrong, doctorMacWrong, memoryRowsSaid, noListenWrong, plainLeftWrong, probeSaid, refusedWrong, signalBitesWrong, envFor, filesDiffer, groupsLeft, heldBefore, landedWrong, listening, listensWrong, lsofArgs, memoryQuery, memoryRowsWrong, memoryWrong, moved, notUp, portsAt, refusal, sandboxWrong, startMoved, statusWrong, stillListening, toNote, verdict, vmStat, vmStatSaid, withBoot, withStart } from '../lib/native-check.mjs'
import { systemFigures } from '../lib/grafana-check.mjs'
import { readContract } from '../lib/grafana.mjs'
import { cannotTellLine } from '../lib/process.mjs'
import { lsofFiles, statOf } from '../lib/proc-read.mjs'
import { cleanEnv, fakeCache, freeOffset, giveBack } from './fakes.mjs'

const SCRIPT = fileURLToPath(new URL('../native-check.mjs', import.meta.url))

test('it refuses an offset that puts any port on a default one, an offset the stack does not take, and data in the default data folder', () => {
  const home = '/home/someone'
  const ok = { under: '/tmp/x', home }
  assert.equal(refusal({ ...ok, offset: String(OFFSET) }), null)
  assert.match(refusal({ ...ok, offset: '0' }), /^SKYGGN_GRAFANA_OFFSET 0 puts grafana on 3000, a port a person's own stack takes by default/)
  // one port on another service's default: Grafana's at 3100, Loki's
  assert.match(refusal({ ...ok, offset: '100' }), /puts grafana on 3100/)
  assert.match(refusal({ ...ok, offset: 'x' }), /SKYGGN_GRAFANA_OFFSET must be a whole number/)
  assert.match(refusal({ ...ok, offset: '60000' }), /past port 65535/)
  for (const under of [`${home}/.local/share/skyggn/grafana`, `${home}/.local/share/skyggn/grafana/tmp`]) {
    assert.match(refusal({ offset: String(OFFSET), under, home }), /a person's own stack's data folder/, under)
  }
  assert.equal(refusal({ offset: String(OFFSET), under: `${home}/.local/share/skyggn/grafana-other`, home }), null)
  // Alloy's own port is one of the ports
  assert.equal(portsAt(OFFSET).alloyHttp, 12345 + OFFSET)
})

test('each command runs with no SKYGGN_GRAFANA_ setting of the caller\'s, no Docker host, its own folders and offset, and the refusing docker first', () => {
  const env = envFor({ PATH: '/usr/bin', HOME: '/h', SKYGGN_GRAFANA_PORT: '3000', SKYGGN_GRAFANA_RETENTION_DAYS: '1', SKYGGN_GRAFANA_DATA: '/theirs', DOCKER_HOST: 'tcp://x', COMPOSE_PROJECT_NAME: 'skyggn-grafana' },
    { offset: '14000', data: '/s/data', cache: '/s/cache', configFile: '/s/grafana.json', settings: '/s/settings.json', bin: '/s/bin' })
  assert.deepEqual(env, {
    PATH: '/s/bin:/usr/bin', HOME: '/h', COMPOSE_PROJECT_NAME: PROJECT, SKYGGN_GRAFANA_OFFSET: '14000', SKYGGN_GRAFANA_DATA: '/s/data',
    SKYGGN_GRAFANA_CACHE: '/s/cache', SKYGGN_GRAFANA_CONFIG: '/s/grafana.json', SKYGGN_GRAFANA_SETTINGS: '/s/settings.json',
  })
  assert.notEqual(PROJECT, 'skyggn-grafana')
})

const statusOf = (whose, more = {}) => JSON.stringify({ shape: 1, services: SERVICES.map(service => ({ service, shown: service, up: true, whose, ...more[service] })) })

test('status is read whole: every service listed, each with the answer asked for, and no JSON or no service is wrong', () => {
  assert.deepEqual(statusWrong(statusOf('this'), 'this'), [])
  // an empty list never passes for every service being its own
  assert.deepEqual(statusWrong(JSON.stringify({ services: [] }), 'this'), [`it lists no service, not ${SERVICES.join(', ')}`])
  assert.match(statusWrong(JSON.stringify({ services: JSON.parse(statusOf('this')).services.slice(1) }), 'this')[0], /^it lists loki/)
  assert.deepEqual(statusWrong(statusOf('this', { tempo: { whose: 'other' } }), 'this'), ['tempo is other and up, not this and up'])
  assert.deepEqual(statusWrong(statusOf('this', { tempo: { up: false } }), 'this'), ['tempo is this and down, not this and up'])
  // unknown is up as its port says
  assert.deepEqual(statusWrong(statusOf('unknown', { loki: { up: false } }), 'unknown'), [])
  assert.deepEqual(statusWrong(statusOf('this'), 'this', { otelcol: 'alloy' }), ['otelcol is shown as otelcol, not alloy'])
  assert.match(statusWrong('refused: nothing', 'this')[0], /^status --json printed no JSON: refused: nothing/)
})

test('a process is the one it was only with the same pid and start, and a line of each kind is read for every service', () => {
  const recs = Object.fromEntries(SERVICES.map((s, i) => [s, { pid: 100 + i, start: '5' }]))
  assert.deepEqual(moved(recs, { ...recs }), [])
  assert.deepEqual(moved(recs, { ...recs, loki: { pid: 101, start: '6' } }), ['loki'])
  assert.deepEqual(moved(recs, { ...recs, tempo: undefined }), ['tempo'])
  const pids = Object.fromEntries(SERVICES.map(s => [s, recs[s].pid]))
  const lines = SERVICES.map(s => `cannot tell whether pid ${pids[s]} is ${s === 'otelcol' ? 'alloy' : s} (/proc cannot be read for it): nothing sent to it`).join('\n')
  assert.deepEqual(cannotTellWrong(lines, pids), [])
  assert.deepEqual(cannotTellWrong(lines.replace(`pid ${pids.grafana} `, 'pid 1 '), pids), [`no line says it cannot tell whether pid ${pids.grafana} is grafana`])
  assert.deepEqual(cannotTellWrong(`${lines}\nkill 104 stops it`, pids), ['a line says kill: kill 104 stops it'])
  // the namespace line as the command prints it: every service, then the way out naming each file on file
  const files = SERVICES.flatMap(s => [`${s}.pid`, `${s}.process`])
  const said = `${files.slice(0, -1).join(', ')} and ${files.at(-1)}`
  const away = `prometheus, loki, tempo, otelcol and grafana were started in another pid namespace, where they may still run: nothing sent, /d/run kept; if they run nowhere now (their container, or Windows' Linux side, was started again), delete ${said} in /d/run`
  assert.deepEqual(awayWrong(`stopping\n${away}\n`, files), [])
  assert.deepEqual(awayWrong(away.replace('tempo, ', ''), files), [`the line does not name tempo: ${away.replace('tempo, ', '')}`])
  assert.deepEqual(awayWrong('nothing was running', files), ['no line says the stack was started in another pid namespace'])
  // planted: the way out gone, a file left out of it, a start offered
  const bare = away.split('; if ')[0]
  assert.deepEqual(awayWrong(bare, files), [`the line ends with no way out: ${bare}`])
  const short = away.replace('tempo.process, ', '')
  assert.deepEqual(awayWrong(short, files), [`the way out does not name tempo.process: ${short}`])
  const start = `${away}, or run start`
  assert.ok(awayWrong(start, files).includes(`the line offers a start: ${start}`), awayWrong(start, files).join('\n'))
})

test('before the sample the stores are asked again while one answers with an error, up to 60 s, and a store that holds some is taken at once', async () => {
  // a clock that moves only when the check waits
  const clockOf = answers => {
    let t = 0
    let asked = 0
    return { read: async () => answers[Math.min(asked++, answers.length - 1)], sleep: async ms => { t += ms }, now: () => t, asked: () => asked, at: () => t }
  }
  const none = { loki: 0, prometheus: 0, tempo: 0 }
  const notReady = { ...none, tempo: 'unknown (HTTP 500)' }
  // not ready twice, then ready: the third answer
  const late = clockOf([notReady, notReady, none])
  assert.deepEqual(await heldBefore(late.read, { sleep: late.sleep, now: late.now }), none)
  assert.equal(late.asked(), 3)
  // never ready: asked until 60 s, then its answer is given
  const never = clockOf([notReady])
  assert.deepEqual(await heldBefore(never.read, { sleep: never.sleep, now: never.now }), notReady)
  assert.equal(never.at(), 60000)
  assert.equal(never.asked(), 21)
  // a store that holds the sample already: given at once, beside an error too
  for (const held of [{ ...none, loki: 2 }, { ...notReady, loki: 2 }]) {
    const at = clockOf([held, none])
    assert.deepEqual(await heldBefore(at.read, { sleep: at.sleep, now: at.now }), held)
    assert.equal(at.asked(), 1)
  }
  // every store answers none: asked once
  const ready = clockOf([none])
  assert.deepEqual(await heldBefore(ready.read, { sleep: ready.sleep, now: ready.now }), none)
  assert.equal(ready.asked(), 1)
})

test('a record is noted only when it is the stack\'s own when read, and a noted one is never replaced', () => {
  const good = { pid: 5, start: '9', boot: 'a' }
  const noted = new Map([[good.pid, good]])
  // the same pid on file again with another boot's id: not noted over the good one
  const altered = { ...good, boot: 'b' }
  const fresh = { pid: 6, start: '9', boot: 'a' }
  const strange = { pid: 7, start: '9', boot: 'b' }
  const ours = rec => rec.boot === 'a'
  assert.deepEqual(toNote(noted, [altered, fresh, strange], ours), [fresh])
  assert.deepEqual(toNote(noted, [{ ...good }], () => true), [])
  assert.deepEqual(toNote(new Map(), [good, strange], ours), [good])
})

test('the sample lands only where none was before and every store holds it after; a stop frees ports only of a stack that held them', () => {
  const none = { loki: 0, prometheus: 0, tempo: 0 }
  assert.deepEqual(landedWrong(none, { loki: 3, prometheus: 2, tempo: 1 }), [])
  assert.deepEqual(landedWrong({ ...none, tempo: 1 }, { loki: 3, prometheus: 2, tempo: 1 }), ['before the sample the stores answered loki 0, prometheus 0, tempo 1, not none'])
  assert.deepEqual(landedWrong({ ...none, loki: 'unknown (HTTP 500)' }, {}), ['before the sample the stores answered loki unknown (HTTP 500), prometheus 0, tempo 0, not none'])
  assert.deepEqual(landedWrong(none, { loki: 3, prometheus: 0, tempo: 'unknown (HTTP 404)' }), ['after the sample: loki 3, prometheus 0, tempo unknown (HTTP 404)'])
  const recs = Object.fromEntries(SERVICES.map(s => [s, { pid: 1, start: '1' }]))
  const ready = ['prometheus', 'loki', 'tempo', 'otlpHttp', 'grafana']
  assert.deepEqual(notUp(recs, ready), [])
  // nothing taken: no stop can show a port freed
  assert.deepEqual(notUp(recs, []), SERVICES.map(s => `${s}'s port free`))
  assert.deepEqual(notUp({ ...recs, loki: undefined }, ready), ['no record of loki'])
})

test('/proc\'s stat is read past a name with blanks and brackets, a zombie of a group is no process left, and another boot is written whole', () => {
  const stat = '4242 (a (b) c) S 1 4240 4240 0 -1 4194560 1 0 0 0 0 0 0 0 20 0 1 0 98765 1 1'
  assert.deepEqual(statOf(stat), { pid: 4242, state: 'S', pgrp: 4240, start: '98765' })
  const table = [{ pid: 1, pgrp: 7, state: 'S' }, { pid: 2, pgrp: 7, state: 'Z' }, { pid: 3, pgrp: 8, state: 'R' }, { pid: 4, pgrp: 7, state: 'Z<' }, { pid: 5, pgrp: 7, state: 'ZN' }, { pid: 6, pgrp: 7, state: 'S<s' }]
  assert.deepEqual(groupsLeft(table, [7]), [table[0], table[5]])
  assert.deepEqual(groupsLeft(table, [9]), [])
  assert.deepEqual(JSON.parse(withBoot('{"pid":5,"program":"/p","start":"9","boot":"a","ns":"pid:[1]"}', 'b')), { pid: 5, program: '/p', start: '9', boot: 'b', ns: 'pid:[1]' })
  assert.deepEqual(filesDiffer({ a: '1', b: '2' }, { a: '1', b: '3', c: '' }), ['b', 'c'])
})

test('the check passes only with no case failed and one at least, and names each case it skipped', () => {
  assert.deepEqual(verdict([]), { status: 'failed', why: 'no case ran' })
  assert.deepEqual(verdict([{ name: 'a', status: 'passed' }, { name: 'b', status: 'failed', why: 'port 3 is free' }]), { status: 'failed', why: 'b failed: port 3 is free' })
  assert.deepEqual(verdict([{ name: 'a', status: 'passed' }, { name: 'b', status: 'skipped', why: 'no unshare' }]), { status: 'passed', why: '1 cases passed, 1 skipped (b), each named below' })
})

// --- a Mac's cases ---

// What a Mac's vm_stat printed (the try's machine).
const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                     5219.
Pages active:                                 424173.
Pages inactive:                               347889.
Pages speculative:                             76182.
Pages throttled:                                   0.
Pages wired down:                              63085.
Pages purgeable:                                1400.
"Translation faults":                        8603634.
Pages occupied by compressor:                      0.
`

test('each system has its list: a Mac\'s needs no /proc and no namespace, and both start first and reset last', () => {
  assert.deepEqual(CASES.macos, ['start', 'status', 'memory figures', 'sample', 'start again', 'ps that cannot run', 'signals refused', 'another start on file', 'stop', 'a taken port', 'may not listen', 'a cache behind a link', 'start after stop', 'up with Alloy', 'a bare start', 'reset'])
  assert.ok(!CASES.macos.some(c => /proc|namespace|boot/.test(c)))
  for (const list of Object.values(CASES)) assert.deepEqual([list[0], list.at(-1)], ['start', 'reset'])
  // the two zones: neither UTC, and neither locale C, and not each other's
  for (const z of Object.values(ZONES)) {
    assert.doesNotMatch(z.TZ, /^(UTC|GMT|Etc\/)/)
    assert.doesNotMatch(z.LC_ALL, /^(C|POSIX)(\.|$)/)
    assert.equal(z.LANG, z.LC_ALL)
  }
  assert.notEqual(ZONES.start.TZ, ZONES.read.TZ)
  assert.notEqual(ZONES.start.LC_ALL, ZONES.read.LC_ALL)
})

test('a start moved by a minute keeps the form ps prints, past a day, a month and a year, and a day from 1 to 9 keeps its blank', () => {
  for (const [start, minutes, moved] of [
    ['Wed Dec 16 19:44:48 2026', 1, 'Wed Dec 16 19:45:48 2026'],
    ['Sun Dec  6 23:59:30 2026', 1, 'Mon Dec  7 00:00:30 2026'],
    ['Thu Dec 31 23:59:59 2026', 1, 'Fri Jan  1 00:00:59 2027'],
    ['Tue Mar  1 00:00:10 2022', -1, 'Mon Feb 28 23:59:10 2022'],
  ]) assert.equal(startMoved(start, minutes), moved, start)
  for (const bad of ['Wed Dec 6 19:44:48 2026', '98765', 'Wed Foo 16 19:44:48 2026', '']) assert.throws(() => startMoved(bad, 1), /not a start as ps prints it/, bad)
  assert.deepEqual(JSON.parse(withStart('{"pid":5,"program":"/p","start":"Wed Dec 16 19:44:48 2026","boot":"macos","ns":"macos"}', 'Wed Dec 16 19:45:48 2026')), { pid: 5, program: '/p', start: 'Wed Dec 16 19:45:48 2026', boot: 'macos', ns: 'macos' })
})

test('lsof is read by its fields: what listens on 127.0.0.1 alone passes, every other address and a taken port lsof does not show are wrong', () => {
  const ports = { prometheus: 23090, loki: 23100, grafana: 23000 }
  assert.deepEqual(lsofArgs([23090, 23100]), ['-nP', '-iTCP:23090,23100', '-Ts', '-F', 'pfPnT'])
  // a Mac's form: f begins each file; a connection's two ends are no listener; other T lines say nothing
  const text = ['p501', 'f7', 'PTCP', 'n127.0.0.1:23090', 'TST=LISTEN', 'TQR=0', 'TQS=0', 'f9', 'PTCP', 'n127.0.0.1:23090->127.0.0.1:50122', 'TST=ESTABLISHED',
    'p502', 'f5', 'PTCP', 'n*:23100', 'TST=LISTEN', 'f6', 'PTCP', 'n[::1]:23000', 'TST=LISTEN', 'p503', 'f3', 'PTCP', 'n127.0.0.1:50122->127.0.0.1:23090', 'TST=ESTABLISHED', ''].join('\n')
  const l = listening(lsofFiles(text))
  assert.deepEqual(l, [{ pid: 501, address: '127.0.0.1', port: 23090 }, { pid: 502, address: '*', port: 23100 }, { pid: 502, address: '[::1]', port: 23000 }])
  assert.deepEqual(listensWrong(l, ports, ['prometheus', 'loki', 'grafana']), ['port 23100 (loki) listens on *, not 127.0.0.1 alone (pid 502)', 'port 23000 (grafana) listens on [::1], not 127.0.0.1 alone (pid 502)'])
  assert.deepEqual(listensWrong(l.slice(0, 1), ports, ['prometheus']), [])
  // a port taken that lsof does not show: what it shows proves nothing
  assert.deepEqual(listensWrong([], ports, ['prometheus']), ['lsof shows nothing listening on port 23090 (prometheus), which is taken'])
  // with no f field, a field that comes again begins the next file (Linux's lsof, asked without f)
  assert.deepEqual(listening(lsofFiles('p7\nPTCP\nn127.0.0.1:23090\nTST=LISTEN\nPTCP\nn0.0.0.0:23100\nTST=LISTEN\n')), [{ pid: 7, address: '127.0.0.1', port: 23090 }, { pid: 7, address: '0.0.0.0', port: 23100 }])
  assert.deepEqual(stillListening(l, ports), ['port 23090 (prometheus) still listens (pid 501)', 'port 23100 (loki) still listens (pid 502)', 'port 23000 (grafana) still listens (pid 502)'])
  assert.deepEqual(stillListening([{ pid: 1, address: '127.0.0.1', port: 9 }], ports), [])
})

test('a sandbox bites when a shell inside it gets no row of ps, and the lines inside it say to run the command outside and offer no file to delete', () => {
  assert.match(NO_PS, /^\(version 1\)\(allow default\)\(deny process-exec \(literal "\/bin\/ps"\)\)$/)
  assert.equal(ALLOW_ALL, '(version 1)(allow default)')
  assert.equal(bitesWrong({ status: 126, stdout: '', stderr: '/bin/sh: /bin/ps: Operation not permitted\n' }), '')
  assert.equal(bitesWrong({ status: 1, stdout: '  PID TTY           TIME CMD\n', stderr: '' }), '')
  assert.match(bitesWrong({ status: 0, stdout: '  PID TTY           TIME CMD\n 4242 ??         0:00.01 /bin/sh -c /bin/ps -p $$\n', stderr: '' }), /^\/bin\/ps still runs inside the sandbox: it printed 4242 /)
  assert.match(bitesWrong({ status: 0, stdout: '', stderr: '' }), /ended 0 with no row of ps/)
  assert.match(bitesWrong({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) }), /could not be run: ENOENT/)
  const pids = Object.fromEntries(SERVICES.map((s, i) => [s, 700 + i]))
  const said = SERVICES.map(s => cannotTellLine(s, pids[s], 'ps cannot run here (a sandbox?)', '/d/run', [`${s}.pid`], { sandbox: true })).join('\n')
  assert.deepEqual(sandboxWrong(said, pids), [])
  assert.deepEqual(cannotTellWrong(said, pids), [])
  const offered = SERVICES.map(s => cannotTellLine(s, pids[s], 'ps cannot run here (a sandbox?)', '/d/run', [`${s}.pid`])).join('\n')
  const wrongs = sandboxWrong(offered, pids)
  assert.equal(wrongs.length, SERVICES.length + 1)
  assert.match(wrongs[0], /^the line of prometheus does not say to run the command outside the sandbox/)
  assert.match(wrongs.at(-1), /^a line offers a file to delete: cannot tell whether pid 700 /)
})

test('a Mac\'s memory figures: the plain collector\'s used, free and inactive add up to the limit, Alloy\'s five names are all there, and each Memory query gives a row', () => {
  // the contract's names marked macOS, as Prometheus stores them
  const marked = systemFigures(readContract(fileURLToPath(new URL('../..', import.meta.url)))).macos
  assert.deepEqual([...marked].sort(), [...MAC_MEMORY.alloy.names, 'system.memory.usage'].sort())
  assert.equal(MAC_MEMORY.otelcol.usage, 'system_memory_usage_bytes')
  assert.match(memoryQuery('otelcol'), /system_memory_usage_bytes\|system_memory_limit_bytes", job="machine"/)
  for (const n of MAC_MEMORY.alloy.names) assert.ok(memoryQuery('alloy').includes(n), n)
  // the try's figures: 7986003968 + 3022372864 + 4024008704 is the limit, 15032385536
  const row = (name, value, state) => ({ metric: { __name__: name, job: 'machine', ...(state ? { state } : {}) }, value: [1, String(value)] })
  const plain = [row('system_memory_limit_bytes', 15032385536), row('system_memory_usage_bytes', 7986003968, 'used'), row('system_memory_usage_bytes', 3022372864, 'free'), row('system_memory_usage_bytes', 4024008704, 'inactive')]
  const ok = memoryWrong(plain, 'otelcol')
  assert.deepEqual([ok.wrong, ok.used], [[], 7986003968])
  assert.match(ok.said, /^Prometheus holds used 7\.99 GB, free 3\.02 GB and inactive 4\.02 GB, which add up to the limit 15\.03 GB$/)
  assert.deepEqual(memoryWrong(plain.slice(0, 3), 'otelcol').wrong, ['Prometheus holds no system_memory_usage_bytes with state inactive'])
  assert.deepEqual(memoryWrong(plain.slice(1), 'otelcol').wrong, ['Prometheus holds no system_memory_limit_bytes'])
  assert.match(memoryWrong([row('system_memory_limit_bytes', 15032385536), ...plain.slice(1, 3), row('system_memory_usage_bytes', 2e9, 'inactive')], 'otelcol').wrong[0], /^used, free and inactive add up to \d+, not the limit 15032385536$/)
  assert.deepEqual(memoryWrong([], 'otelcol').wrong, ['Prometheus holds no system_memory_usage_bytes with state used, free, inactive'])
  const alloy = MAC_MEMORY.alloy.names.map((n, i) => row(n, (5 - i) * 1e9))
  assert.deepEqual(memoryWrong(alloy, 'alloy').wrong, [])
  assert.equal(memoryWrong(alloy, 'alloy').used, 5e9 - 4e9 - 3e9)
  assert.deepEqual(memoryWrong(alloy.filter(r => r.metric.__name__ !== 'node_memory_swap_used_bytes'), 'alloy').wrong, ['Prometheus holds no node_memory_swap_used_bytes'])
  assert.deepEqual(memoryWrong(alloy.map(r => (r.metric.__name__ === 'node_memory_total_bytes' ? row('node_memory_total_bytes', 0) : r)), 'alloy').wrong, ['node_memory_total_bytes is 0'])
  assert.deepEqual(memoryRowsWrong([{ refId: 'A', rows: 1, value: 5e9 }, { refId: 'B', rows: 0 }, { refId: 'C', error: 'HTTP 400' }], 'alloy', 5e9), ["Memory's B gives no row", "Memory's C gives an error: HTTP 400"])
  // under the plain collector a Mac sends no swap: its line gives no row, and a row there is wrong
  const rows = (c, a = 7986003968) => [{ refId: 'A', rows: 1, value: a }, { refId: 'B', rows: 1, value: 7e9 }, { refId: 'C', rows: c, value: c ? 0 : NaN }]
  assert.deepEqual(memoryRowsWrong(rows(0), 'otelcol', 7986003968), [])
  assert.deepEqual(memoryRowsWrong(rows(1), 'otelcol', 7986003968), ["Memory's C gives a row under the plain collector, which sends no swap figure on a Mac"])
  assert.match(memoryRowsSaid(rows(0), 'otelcol', 7986003968), /^Memory's A, B each give a row, and C none: the plain collector sends no swap figure on a Mac$/)
  // under Alloy each gives a row, and A reads Alloy's own used, within a few percent
  assert.deepEqual(memoryRowsWrong(rows(0), 'alloy', 7986003968), ["Memory's C gives no row"])
  assert.deepEqual(memoryRowsWrong(rows(1, 8.1e9), 'alloy', 7986003968), [])
  assert.deepEqual(memoryRowsWrong(rows(1, 11.01e9), 'alloy', 7986003968), ["Memory's A reads 11.01 GB, not Alloy's used 7.99 GB"])
  assert.match(memoryRowsSaid(rows(1), 'alloy', 7986003968), /^Memory's A, B, C each give a row, A reading 7\.99 GB against Alloy's used 7\.99 GB$/)
  // the plain collector's last figures within the minute Memory reads: no proof of Alloy's while they are there
  for (const n of ['system_memory_usage_bytes', 'system_memory_limit_bytes', 'system_paging_usage_bytes']) assert.ok(PLAIN_LEFT.includes(n), n)
  assert.match(PLAIN_LEFT, /^count\(last_over_time\(\{__name__=~".*", job="machine"\}\[1m\]\)\)$/)
  assert.deepEqual(plainLeftWrong([{ metric: {}, value: [1, '4'] }]), ["the plain collector's figures are still within the minute (4 series)"])
  assert.deepEqual(plainLeftWrong([]), [])
  assert.deepEqual(plainLeftWrong(undefined), [])
  // vm_stat, for the record
  const v = vmStat(VM_STAT)
  assert.deepEqual(v, { page: 16384, free: 5219 * 16384, active: 424173 * 16384, inactive: 347889 * 16384, speculative: 76182 * 16384, wired: 63085 * 16384, compressed: 0 })
  assert.match(vmStatSaid(v, 7986003968), /^vm_stat: active 6\.95 GB, wired 1\.03 GB, compressed 0\.00 GB \(together 7\.98 GB\), inactive 5\.70 GB, speculative 1\.25 GB, free 0\.09 GB; Prometheus's used 7\.99 GB$/)
  assert.equal(vmStat('no such text'), null)
  assert.equal(vmStatSaid(null, 1), 'vm_stat printed no page size')
})

test('where signals are refused, a TERM to its own child is shown refused first, and stop and down each say every service cannot be stopped or told, and nothing stopped', () => {
  assert.match(NO_SIGNAL, /\(deny signal\)\(allow signal \(signal-number 0\)\)/)
  const probe = (stdout, more = {}) => ({ status: 0, stdout, stderr: '', ...more })
  assert.deepEqual(probeSaid(probe('ok\nEPERM\n')), { zero: 'ok', term: 'EPERM' })
  assert.deepEqual(probeSaid(probe('')), { zero: 'nothing', term: 'nothing' })
  assert.equal(signalBitesWrong(probe('ok\nEPERM\n'), true), '')
  assert.equal(signalBitesWrong(probe('EPERM\nEPERM\n'), true), '')
  assert.equal(signalBitesWrong(probe('ok\nok\n'), true), "a TERM from inside the sandbox reached a child of the check's own (it said ok)")
  assert.equal(signalBitesWrong(probe('ok\nEPERM\n'), false), "a TERM from inside the sandbox reached a child of the check's own (it said EPERM, and the child ended)")
  assert.match(signalBitesWrong(probe('', { status: 71, stderr: 'sandbox-exec: bad profile' }), true), /^a TERM from inside the sandbox said nothing, not EPERM \(it ended 71: sandbox-exec: bad profile\)$/)
  assert.equal(signalBitesWrong({ error: Object.assign(new Error('x'), { code: 'ENOENT' }) }, true), 'sandbox-exec could not be run: ENOENT')
  const pids = { prometheus: 700, loki: 701, tempo: 702, otelcol: 703, grafana: 704 }
  const cannotTell = SERVICES.map(s => cannotTellLine(s, pids[s], 'ps cannot run here (a sandbox?)', '/d/run', [], { sandbox: true })).join('\n')
  const refused = SERVICES.map(s => `cannot stop ${s} (pid ${pids[s]}): the system refused the signal (a sandbox?): run this command outside the sandbox`).join('\n')
  assert.deepEqual(refusedWrong(cannotTell, pids), [])
  assert.deepEqual(refusedWrong(refused, pids), [])
  // one service left unsaid, one that stopped, a KILL
  assert.deepEqual(refusedWrong(refused.split('\n').slice(1).join('\n'), pids), ['no line says prometheus (pid 700) cannot be stopped or told'])
  assert.deepEqual(refusedWrong(`${refused}\nstopped grafana`, pids), ['a line says it stopped something: stopped grafana'])
  assert.deepEqual(refusedWrong(`${refused}\nloki did not stop within 15 s: killed it`, pids), ['a line says it stopped something: loki did not stop within 15 s: killed it'])
})

test('where a bind is refused, a listen is shown refused first, and start says it may not listen, naming no port in use', () => {
  assert.match(NO_BIND, /\(deny network-bind\)/)
  assert.equal(bindBitesWrong({ status: 0, stdout: 'EPERM\n' }), '')
  assert.equal(bindBitesWrong({ status: 0, stdout: 'EACCES\n' }), '')
  assert.equal(bindBitesWrong({ status: 0, stdout: 'ok\n' }), 'a listen on 127.0.0.1 inside the sandbox said ok, not EPERM or EACCES')
  assert.equal(bindBitesWrong({ status: 0, stdout: '' }), 'a listen on 127.0.0.1 inside the sandbox said nothing, not EPERM or EACCES')
  const line = 'this command may not listen on 127.0.0.1 here (a sandbox?): run it outside the sandbox'
  assert.deepEqual(noListenWrong(`${line}\n`), [])
  assert.deepEqual(noListenWrong('port 14090 for prometheus is in use (SKYGGN_GRAFANA_PROMETHEUS_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)\n'), [
    'no line says this command may not listen on 127.0.0.1 here (a sandbox?)',
    'a line says a port is in use: port 14090 for prometheus is in use (SKYGGN_GRAFANA_PROMETHEUS_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)',
  ])
})

test('a bare start on a Mac with no docker command: natively with no reason after it, the way saved native, and doctor names no Docker to fix', () => {
  assert.deepEqual(bareStartWrong('starting the stack natively\nstack ready in 9 s\n', 'native'), [])
  assert.deepEqual(bareStartWrong('starting the stack natively (its data is in /d)\n', 'native'), ['start said "starting the stack natively (its data is in /d)", not "starting the stack natively" with no reason after it'])
  assert.deepEqual(bareStartWrong('starting the stack with Docker\n', undefined), ['start said "starting the stack with Docker", not "starting the stack natively" with no reason after it', 'the way saved is none, not native'])
  assert.deepEqual(bareStartWrong('nothing\n', 'native'), ['start said no starting line, not "starting the stack natively" with no reason after it'])
  const doctor = (docker, native, fix = '2 to fix: claude, mod') => `skyggn doctor: 0.21.0 in /x\nnode         22.0.0\nnative       ${native}\ndocker       ${docker}\n${fix}\n`
  const sizes = 'none of its programs yet: the first native start downloads about 741 MB, and Alloy 98 MB more'
  const good = doctor('no docker command: the native stack needs none', `${sizes} to forward`)
  assert.deepEqual(doctorMacWrong(good, sizes), [])
  assert.deepEqual(doctorMacWrong(doctor('no docker command: install Docker', `${sizes} to forward`, '3 to fix: docker, claude, mod'), sizes), [
    'its docker line is "no docker command: install Docker", not "no docker command: the native stack needs none"',
    'it counts docker to fix',
  ])
  // Linux's sizes on a Mac
  assert.deepEqual(doctorMacWrong(doctor('no docker command: the native stack needs none', 'none of its programs yet: the first native start downloads about 768 MB, and Alloy 181 MB more to forward'), sizes), [
    `its native line is "none of its programs yet: the first native start downloads about 768 MB, and Alloy 181 MB more to forward", not "${sizes}…"`,
  ])
  assert.deepEqual(doctorMacWrong('', sizes), ['its docker line is missing, not "no docker command: the native stack needs none"', `its native line is missing, not "${sizes}…"`])
})

// The check run in `dir` with the environment given over a clean one: its exit, its output and its record.
function checkRun(dir, extra = {}, node = []) {
  const out = join(dir, 'out')
  const r = spawnSync(process.execPath, [...node, SCRIPT, out], { encoding: 'utf8', timeout: 120_000, env: cleanEnv(dir, extra) })
  const file = join(out, 'native.json')
  return { code: r.status, text: `${r.stdout}${r.stderr}`, record: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined, tmp: readdirSync(join(dir, 'tmp')) }
}

test('a refusal starts nothing and fails; where the native stack does not run, it is skipped, naming why', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-spec-'))
  try {
    const zero = checkRun(dir, { SKYGGN_GRAFANA_OFFSET: '0' })
    assert.equal(zero.code, 1, zero.text)
    assert.equal(zero.record.status, 'failed')
    assert.match(zero.record.why, /^refused, nothing started: SKYGGN_GRAFANA_OFFSET 0 puts grafana on 3000/)
    assert.deepEqual(zero.tmp, [])
    // its data would go in the default data folder: TMPDIR there
    const theirs = join(dir, 'home', '.local', 'share', 'skyggn', 'grafana', 'tmp')
    mkdirSync(theirs, { recursive: true })
    const inData = checkRun(dir, { TMPDIR: theirs })
    assert.equal(inData.code, 1, inData.text)
    assert.match(inData.record.why, /a person's own stack's data folder: set TMPDIR to another folder$/)
    assert.deepEqual(readdirSync(theirs), [])
    const as = join(dir, 'riscv64.mjs')
    writeFileSync(as, "Object.defineProperty(process, 'arch', { value: 'riscv64' })\n")
    const none = checkRun(dir, {}, ['--import', pathToFileURL(as).href])
    assert.equal(none.code, 0, none.text)
    assert.deepEqual([none.record.status, none.record.why, none.record.cases], ['skipped', `the stack runs on ${NATIVE_ON} only, not linux riscv64`, []])
    assert.deepEqual(none.tmp, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a start that fails ends the check failed on its first case, saying what start printed, with nothing left in TMPDIR or on its ports', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-spec-'))
  const offset = await freeOffset()
  try {
    // each program a copy of bash, which ends at once on the service's arguments
    const r = checkRun(dir, { SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 1, r.text)
    assert.deepEqual(r.record.cases.map(c => [c.name, c.status]), [['start', 'failed']])
    assert.match(r.record.cases[0].why, /^start --native --yes ended 1: .*did not become ready/)
    assert.match(r.text, /^failed start: /m)
    assert.deepEqual(r.tmp, [])
    assert.match(readFileSync(join(dir, 'out', 'native.commands.log'), 'utf8'), /^\$ start --native --yes: exit 1/m)
  } finally {
    giveBack(offset)
    rmSync(dir, { recursive: true, force: true })
  }
})
