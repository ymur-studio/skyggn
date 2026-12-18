// The native check's whole run, in the slower lane: every case through the shipped command, with small
// servers in the stack's programs' place (each started as its program from a cache of copies of bash), so
// pids, records, process groups, ports, the namespaces and the stop are real and nothing is downloaded.
// The stores hold the sample once the collector was sent one. Then the Mac's list with darwin faked
// (asMac): stand-ins for sandbox-exec (it sets SKYGGN_SPEC_NO_PS, which asMac's loader reads to fail each
// spawn of /bin/ps) and lsof (the Mac's field form, from this machine's own sockets), Prometheus's stand-in
// answering the Mac's memory figures as the collector it was handed sends them (the plain collector's last
// figures within the minute for a few seconds after Alloy starts, and a swap figure only where the Mac's
// config leaves it on), sandbox-exec refusing a signal or a bind as its profile says (and running no ps
// there), and a zombie planted in tempo's process group that outlives each stop; no claude or gcx on the
// PATH, which doctor would run. Linux's ps reads them: no such run is proof of macOS.
// scripts/specs/native-check.spec.mjs holds the check's pure part, its refusals and a start that fails,
// on every change.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { downloadOf, mb } from '../../lib/grafana.mjs'
import { CASES as BY_SYSTEM, portsAt } from '../../lib/native-check.mjs'
import { callerEnv, fakeCache, freeOffset, giveBack } from '../fakes.mjs'
import { MAC, asMac } from '../grafana-fakes.mjs'

const SCRIPT = fileURLToPath(new URL('../../native-check.mjs', import.meta.url))
const pause = ms => new Promise(done => setTimeout(done, ms))
const CASES = BY_SYSTEM.linux
// the two a machine may not make, each skipped with unshare's reason
const MAY_SKIP = ['empty /proc', 'another pid namespace']

// Each program of the cache serves in its place: its readiness address, what the stores keep as their
// configs say, the names questions answered empty, and the sample asked of a store answered with one
// record once the collector took a body that holds it (the file SKYGGN_SPEC_LANDED names). Each store's first
// search of the sample answers with an error, as a store still starting does.
const SERVE = `import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
const [bin, ...args] = process.argv.slice(2)
const service = ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana', 'alloy'].find(s => bin.includes('/' + s + '-'))
const arg = p => args.find(a => a.startsWith(p))?.slice(p.length)
const conf = p => readFileSync(arg(p), 'utf8')
const port = {
  prometheus: () => arg('--web.listen-address=').split(':').pop(),
  loki: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  tempo: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  otelcol: () => /http:\\s*\\n\\s*endpoint: [\\d.]+:(\\d+)/.exec(conf('--config=file:'))[1],
  grafana: () => process.env.GF_SERVER_HTTP_PORT,
  alloy: () => process.env.SKYGGN_GRAFANA_OTLP_HTTP_PORT,
}[service]()
const landed = process.env.SKYGGN_SPEC_LANDED
// what the Mac's memory figures would be in Prometheus: the plain collector's once it was handed the Mac's
// third config (its swap figure too, a 0, unless that config turns it off), Alloy's once its keep rule
// lets each of the five names through
const macConf = args.find(a => a.endsWith('/otelcol-machine-macos.yaml'))
if (service === 'otelcol' && macConf) {
  writeFileSync(landed + '.otelcol-macos', '')
  if (!/system\\.paging\\.usage: \\{enabled: false\\}/.test(readFileSync(macConf.slice(macConf.indexOf('file:') + 5), 'utf8'))) writeFileSync(landed + '.otelcol-paging', '')
}
if (service === 'alloy') {
  const text = readFileSync(args[args.indexOf('run') + 1], 'utf8')
  const keeps = [...text.matchAll(/regex\\s*=\\s*"([^"]*node_memory[^"]*)"/g)].map(m => new RegExp('^(?:' + m[1] + ')$'))
  if (['total', 'free', 'inactive', 'swap_total', 'swap_used'].every(n => keeps.some(k => k.test('node_memory_' + n + '_bytes')))) writeFileSync(landed + '.alloy', '')
}
const machine = () => [
  ...(existsSync(landed + '.otelcol-macos') ? [['system_memory_limit_bytes'], ['system_memory_usage_bytes', 'used'], ['system_memory_usage_bytes', 'free'], ['system_memory_usage_bytes', 'inactive']] : []),
  ...(existsSync(landed + '.otelcol-paging') ? [['system_paging_usage_bytes', 'used'], ['system_paging_usage_bytes', 'free']] : []),
  ...(existsSync(landed + '.alloy') ? ['total', 'free', 'inactive', 'swap_total', 'swap_used'].map(n => ['node_memory_' + n + '_bytes']) : []),
]
// the plain collector's used is 6e9, Alloy's 7e9; its last figures stay within the minute 8 s after Alloy starts
const FIGURE = { system_memory_limit_bytes: 13e9, used: 6e9, free: 3e9, inactive: 4e9, node_memory_total_bytes: 13e9, node_memory_free_bytes: 2e9, node_memory_inactive_bytes: 4e9, node_memory_swap_total_bytes: 2e9, node_memory_swap_used_bytes: 1e9 }
const plainLeft = () => existsSync(landed + '.otelcol-macos') && (!existsSync(landed + '.alloy') || Date.now() - statSync(landed + '.alloy').mtimeMs < 8000)
const asked = q => new URL(q.url, 'http://x').searchParams
const memory = q => {
  const query = asked(q).get('query') ?? ''
  const of = /^\\{__name__=~"([^"]*)"/.exec(query)
  if (of) return machine().filter(([n]) => new RegExp('^(?:' + of[1] + ')$').test(n)).map(([n, state]) => ({ metric: { __name__: n, job: 'machine', ...(state ? { state } : {}) }, value: [1, String(FIGURE[state ?? n] ?? 0)] }))
  if (query.startsWith('count(last_over_time({__name__=~"system_')) return plainLeft() ? [{ metric: {}, value: [1, '4'] }] : []
  // a panel's target: a row where it reads a name held, reading the plain collector's used while its
  // figures are within the minute (its branch comes first), else Alloy's
  const held = machine().map(([n]) => n)
  return [...query.matchAll(/\\b(?:system|node)_\\w+/g)].some(m => held.includes(m[0])) ? [{ metric: {}, value: [1, String(plainLeft() || !existsSync(landed + '.alloy') ? 6e9 : 7e9)] }] : []
}
if (service === 'alloy') createServer((q, r) => { q.resume(); r.end(q.url === '/metrics' ? '' : 'Alloy is ready.') }).listen(Number(arg('--server.http.listen-addr=').split(':').pop()), '127.0.0.1')
const kept = {
  prometheus: { '/api/v1/status/flags': () => JSON.stringify({ data: { 'storage.tsdb.retention.time': arg('--storage.tsdb.retention.time=') } }) },
  loki: { '/config': () => conf('-config.file=') },
  tempo: { '/status/config': () => conf('-config.file=') },
}[service] ?? {}
const sample = q => decodeURIComponent(q.url).includes('sample-') && existsSync(landed)
const answer = q => {
  const path = q.url.split('?')[0]
  if (kept[path]) return kept[path]()
  if (path.endsWith('/values')) return path.startsWith('/api/v2/') ? '{"tagValues":[]}' : service === 'loki' ? '{"status":"success"}' : '{"status":"success","data":[]}'
  if (path === '/loki/api/v1/query_range') return JSON.stringify({ data: { result: sample(q) ? [{ stream: {}, values: [['1', 'a record']] }] : [] } })
  if (path === '/api/v1/series' && asked(q).get('match[]') === '{job="machine"}') return JSON.stringify({ data: machine().map(([n, state]) => ({ __name__: n, job: 'machine', ...(state ? { state } : {}) })) })
  if (path === '/api/v1/series') return JSON.stringify({ data: sample(q) ? [{}] : [] })
  if (path === '/api/v1/query') return JSON.stringify({ status: 'success', data: { resultType: 'vector', result: memory(q) } })
  if (path === '/api/search') return JSON.stringify({ traces: sample(q) ? [{}] : [] })
  return path.startsWith('/loki/') ? '{"data":{"result":[]}}' : '{}'
}
let ready = false
createServer((q, r) => {
  let body = ''
  q.on('data', d => { body += d })
  q.on('end', () => {
    if (body.includes('sample-')) writeFileSync(landed, '')
    if (!ready && q.method === 'GET' && decodeURIComponent(q.url).includes('sample-')) {
      ready = true
      r.statusCode = 503
      return r.end('not ready for a search')
    }
    r.end(answer(q))
  })
}).listen(Number(port), '127.0.0.1')
`

// Each program of the cache, a copy of bash, runs the small server and waits for it. With `zombie`, tempo's
// first leaves a zombie in its process group whose parent has left for a session of its own, so the zombie
// (niced: Linux's ps prints it `ZN`) outlives the stop that ends the group.
const WRAP = '"$1" "$2" "$0" "${@:3}" & wait'
const ZOMBIE = `case "$0" in */tempo-*) (sh -c 'nice -n 5 true & exec setsid sleep 600' &) ;; esac; ${WRAP}`

// The loader every command of the check runs with in `dir`: each program of the cache started as the
// small server, and `more`, code of the loader's own after it.
function served(dir, more = '', { zombie = false } = {}) {
  const serve = join(dir, 'serve.mjs')
  writeFileSync(serve, SERVE)
  const loader = join(dir, 'served.mjs')
  writeFileSync(loader, `import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const real = cp.spawn
const cache = process.env.SKYGGN_GRAFANA_CACHE + '/'
cp.spawn = (bin, args, opts) => (String(bin).startsWith(cache)
  ? real(bin, ['-c', ${JSON.stringify(zombie ? ZOMBIE : WRAP)}, bin, ${JSON.stringify(process.execPath)}, ${JSON.stringify(serve)}, ...args], opts)
  : real(bin, args, opts))
${more}
syncBuiltinESMExports()
`)
  return loader
}

test('the check runs every case through the command and passes, leaving nothing running and nothing in TMPDIR', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-run-'))
  const offset = await freeOffset()
  try {
    const loader = served(dir)
    mkdirSync(join(dir, 'tmp'))
    const env = callerEnv({
      TMPDIR: join(dir, 'tmp'), SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_SPEC_LANDED: join(dir, 'landed'),
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(loader).href}`,
    })
    const r = spawnSync(process.execPath, [SCRIPT, join(dir, 'out')], { encoding: 'utf8', env, timeout: 280_000 })
    const text = `${r.stdout}${r.stderr}`
    const record = JSON.parse(readFileSync(join(dir, 'out', 'native.json'), 'utf8'))
    assert.equal(r.status, 0, text)
    assert.equal(record.status, 'passed', text)
    assert.deepEqual(record.cases.map(c => c.name), CASES)
    for (const c of record.cases) {
      if (c.status === 'skipped') assert.ok(MAY_SKIP.includes(c.name) && /^(?:no unshare|no mount|unshare )/.test(c.why), `${c.name}: ${c.why}`)
      else assert.equal(c.status, 'passed', `${c.name}: ${c.why}`)
    }
    assert.match(text, /^passed sample: none before; after it Loki holds 1 lines, Prometheus 1 series, Tempo 1 traces of it/m)
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
    // each service's own log kept beside the record
    for (const s of ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana']) assert.ok(existsSync(join(dir, 'out', `native.${s}.log`)), s)
    // every port of its block free again
    for (const port of Object.values(portsAt(offset))) {
      const free = spawnSync(process.execPath, ['-e', `require('net').createServer().once('error', () => process.exit(1)).listen(${port}, '127.0.0.1', function () { this.close() })`])
      assert.equal(free.status, 0, `port ${port} is still taken`)
    }
  } finally {
    giveBack(offset)
    rmSync(dir, { recursive: true, force: true })
  }
})

// The stand-ins a Mac has where this machine has none, first on the check's PATH: sandbox-exec, which
// refuses /bin/ps (alone, or asked of a shell) under a profile that denies running it and otherwise runs
// the command with SKYGGN_SPEC_NO_PS set, and under one that denies a signal or a bind runs it with
// SKYGGN_SPEC_NO_PS (sandbox-exec runs no setuid program) and SKYGGN_SPEC_NO_SIGNAL or
// SKYGGN_SPEC_NO_BIND set, which the command's faults and the probes' (PROBES) read; lsof, which prints
// the Mac's field form of this machine's TCP sockets on the ports asked, from /proc; and tar, a Mac's own,
// which doctor looks for where no folder with a docker command is left on the PATH. Gives the folder.
const LSOF = String.raw`import { readdirSync, readFileSync, readlinkSync } from 'node:fs'
const at = process.argv.find(a => a.startsWith('-iTCP:'))
const ports = new Set((at ?? '').slice(6).split(',').map(Number))
const STATES = { '01': 'ESTABLISHED', '0A': 'LISTEN', '06': 'TIME_WAIT', '08': 'CLOSE_WAIT' }
const v4 = h => h.match(/../g).reverse().map(b => parseInt(b, 16)).join('.')
const address = h => (/^0+$/.test(h) ? '*' : h.length === 8 ? v4(h) : h === '00000000000000000000000001000000' ? '[::1]' : h.startsWith('0000000000000000FFFF0000') ? '[::ffff:' + v4(h.slice(24)) + ']' : '[' + h + ']')
const end = e => { const [h, p] = e.split(':'); return { at: address(h), port: parseInt(p, 16) } }
const sockets = new Map()
for (const t of ['tcp', 'tcp6']) {
  let text = ''
  try { text = readFileSync('/proc/net/' + t, 'utf8') } catch {}
  for (const line of text.split('\n').slice(1).filter(Boolean)) {
    const f = line.trim().split(/\s+/)
    const [near, far] = [end(f[1]), end(f[2])]
    if (ports.has(near.port) || ports.has(far.port)) sockets.set(f[9], { near, far, state: STATES[f[3]] ?? 'UNKNOWN' })
  }
}
const out = []
for (const pid of readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
  let fds = []
  try { fds = readdirSync('/proc/' + pid + '/fd') } catch { continue }
  const mine = []
  for (const fd of fds) {
    let link = ''
    try { link = readlinkSync('/proc/' + pid + '/fd/' + fd) } catch {}
    const s = sockets.get((/^socket:\[(\d+)\]$/.exec(link) ?? [])[1])
    if (s) mine.push('f' + fd, 'PTCP', 'n' + s.near.at + ':' + s.near.port + (s.state === 'LISTEN' ? '' : '->' + s.far.at + ':' + s.far.port), 'TST=' + s.state, 'TQR=0', 'TQS=0')
  }
  if (mine.length) out.push('p' + pid, ...mine)
}
if (out.length) console.log(out.join('\n'))
process.exit(out.length ? 0 : 1)
`
function standIns(dir) {
  const bin = join(dir, 'stand-ins')
  mkdirSync(bin)
  writeFileSync(join(bin, 'lsof.mjs'), LSOF)
  writeFileSync(join(bin, 'lsof'), `#!/bin/sh\nNODE_OPTIONS= exec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(bin, 'lsof.mjs'))} "$@"\n`, { mode: 0o755 })
  writeFileSync(join(bin, 'sandbox-exec'), `#!/bin/sh
[ "$1" = -p ] || { echo "sandbox-exec (a spec's stand-in): -p <profile> only" >&2; exit 64; }
profile=$2; shift 2
case "$profile" in
  *'deny process-exec'*'"/bin/ps"'*)
    if [ "$1" = /bin/ps ]; then echo "sandbox-exec: execvp() of '/bin/ps' failed: Operation not permitted" >&2; exit 71; fi
    if [ "$1" = /bin/sh ] && [ "$2" = -c ]; then case "$3" in */bin/ps*) echo "/bin/sh: /bin/ps: Operation not permitted" >&2; exit 126 ;; esac; fi
    SKYGGN_SPEC_NO_PS=1; export SKYGGN_SPEC_NO_PS ;;
  *'(deny signal)'*)
    SKYGGN_SPEC_NO_PS=1; SKYGGN_SPEC_NO_SIGNAL=1; export SKYGGN_SPEC_NO_PS SKYGGN_SPEC_NO_SIGNAL ;;
  *'(deny network-bind)'*)
    SKYGGN_SPEC_NO_PS=1; SKYGGN_SPEC_NO_BIND=EPERM; export SKYGGN_SPEC_NO_PS SKYGGN_SPEC_NO_BIND ;;
esac
exec "$@"
`, { mode: 0o755 })
  symlinkSync(['/usr/bin/tar', '/bin/tar'].find(t => existsSync(t)), join(bin, 'tar'))
  return bin
}

// What a node -e of the check (its probes) meets inside such a sandbox: a signal but 0 refused, and a
// listen refused, as the variables the stand-in sets say. The command meets them through its faults.
const PROBES = `if (process.execArgv.includes('-e')) {
  const net = await import('node:net')
  if (process.env.SKYGGN_SPEC_NO_SIGNAL) {
    const kill = process.kill.bind(process)
    process.kill = (pid, sig = 'SIGTERM') => { if (sig !== 0) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM', syscall: 'kill' }); return kill(pid, sig) }
  }
  if (process.env.SKYGGN_SPEC_NO_BIND) net.Server.prototype.listen = function () { process.nextTick(() => this.emit('error', Object.assign(new Error('listen ' + process.env.SKYGGN_SPEC_NO_BIND), { code: process.env.SKYGGN_SPEC_NO_BIND, syscall: 'listen' }))); return this }
}`
// This machine's PATH with no claude or gcx, which doctor would run.
const noEngine = () => String(process.env.PATH).split(':').filter(d => d && !existsSync(join(d, 'claude')) && !existsSync(join(d, 'gcx'))).join(':')


test('on a Mac (darwin faked) the check runs its own list through the command and passes, leaving nothing running and nothing in TMPDIR', { timeout: 420_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-mac-'))
  const offset = await freeOffset()
  try {
    const mac = asMac(dir)
    const loader = served(dir, PROBES, { zombie: true })
    mkdirSync(join(dir, 'tmp'))
    const env = callerEnv({
      TMPDIR: join(dir, 'tmp'), SKYGGN_GRAFANA_CACHE: mac.cache, SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_SPEC_LANDED: join(dir, 'landed'),
      PATH: `${standIns(dir)}:${noEngine()}`,
      NODE_OPTIONS: `${mac.NODE_OPTIONS} --import=${pathToFileURL(loader).href}`,
    })
    const r = spawnSync(process.execPath, [SCRIPT, join(dir, 'out')], { encoding: 'utf8', env, timeout: 400_000 })
    const text = `${r.stdout}${r.stderr}`
    const record = JSON.parse(readFileSync(join(dir, 'out', 'native.json'), 'utf8'))
    assert.equal(r.status, 0, text)
    assert.equal(record.status, 'passed', text)
    assert.equal(record.system, 'macos')
    // the Mac's list, whole and in order, and never a skip
    assert.deepEqual(record.cases.map(c => [c.name, c.status]), BY_SYSTEM.macos.map(n => [n, 'passed']), text)
    assert.match(text, /^passed start: nothing fetched: every program was in .*; every service its own and answering, \d+ ports taken, each that listens on 127\.0\.0\.1 alone, start in Asia\/Kolkata/m)
    assert.match(text, /^passed memory figures: Prometheus holds used 6\.00 GB, free 3\.00 GB and inactive 4\.00 GB, which add up to the limit 13\.00 GB; Memory's A, B each give a row, and C none: the plain collector sends no swap figure on a Mac/m)
    assert.match(text, /^for the record, under the plain collector, no vm_stat here$/m)
    assert.match(text, /^for the record, inside the sandbox, kill\(pid, 0\) says ok of a live pid \(prometheus's\) and ESRCH of one that ended$/m)
    assert.match(text, /^passed ps that cannot run: \/bin\/ps -p \$\$ printed no row inside a sandbox that may not run it \(\/bin\/sh: \/bin\/ps: Operation not permitted\)/m)
    assert.match(text, /^passed another start on file: with each start moved by a minute on file/m)
    assert.match(text, /^passed stop: each program ended, the \d+ ports it held are free and none listens/m)
    assert.match(text, /^passed a taken port: beside a listener on 0\.0\.0\.0 at port \d+, the rule calls it taken/m)
    assert.match(text, /^passed a cache behind a link: start through \S+linked-cache fetched nothing/m)
    assert.match(text, /^passed up with Alloy: .*; Prometheus holds Alloy's five memory names: total 13\.00 GB, free 2\.00 GB, inactive 4\.00 GB; Memory's A, B, C each give a row, A reading 7\.00 GB against Alloy's used 7\.00 GB; the plain collector's figures had left the minute \d+ s into the wait/m)
    assert.match(text, /^passed signals refused: inside a sandbox that refuses every signal but 0, a TERM to a child of the check's own said EPERM; there stop and down each ended 1 at once/m)
    assert.match(text, /^for the record, inside sandbox-exec -p '[^']+', kill\(pid, 0\) says ok of a live pid \(prometheus's\), and a TERM to a child of the check's own says EPERM, the child still running$/m)
    assert.match(text, /^for the record, inside that sandbox stop ended 1 in [\d.]+ s: .*cannot tell whether pid \d+ is \w+ \(ps cannot run here/m)
    assert.match(text, /^passed may not listen: inside a sandbox that refuses a bind, a listen on 127\.0\.0\.1 said EPERM; start --native --yes there ended 1, saying this command may not listen/m)
    assert.match(text, new RegExp(String.raw`^passed a bare start: with no data, no docker command and nothing saved, start --yes said "starting the stack natively", no reason after it, and saved the way native; doctor's docker line says the native stack needs none, not to fix, and its native line gives this system's sizes \(about ${mb(downloadOf(MAC).native)} MB, Alloy ${mb(downloadOf(MAC).alloy)} MB\)`, 'm'))
    assert.match(text, /^for the record, pid 1: asked whether it runs, the system says EPERM; ps gives its row; with its own start on file it reads unknown \(this command may not signal it \(another user's, or a sandbox\)\)$/m)
    assert.match(text, /^for the record, the command's rule called port \d+ free in [\d.]+ ms while closed, and taken in [\d.]+ ms beside a listener on 0\.0\.0\.0$/m)
    assert.equal(record.forTheRecord.length, 13, text)
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
    for (const port of Object.values(portsAt(offset))) {
      const free = spawnSync(process.execPath, ['-e', `require('net').createServer().once('error', () => process.exit(1)).listen(${port}, '127.0.0.1', function () { this.close() })`])
      assert.equal(free.status, 0, `port ${port} is still taken`)
    }
  } finally {
    // the planted zombies' parents, each in a session of its own
    killIn(dir)
    await pause(500)
    giveBack(offset)
    rmSync(dir, { recursive: true, force: true })
  }
})

// The pids of the processes whose command line or environment names `dir`, this one aside.
const runningIn = dir => readdirSync('/proc').filter(n => /^\d+$/.test(n) && Number(n) !== process.pid).filter(n => {
  const has = f => { try { return readFileSync(`/proc/${n}/${f}`, 'utf8').includes(dir) } catch { return false } }
  return has('cmdline') || has('environ')
}).map(Number)
const shown = pids => pids.map(p => { try { return `${p}: ${readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0').slice(0, 3).join(' ')}` } catch { return String(p) } })
const zombie = p => { try { return /\) [ZX] /.test(readFileSync(`/proc/${p}/stat`, 'utf8')) } catch { return true } }
const leftIn = dir => shown(runningIn(dir).filter(p => !zombie(p)))
const killIn = dir => { for (const p of runningIn(dir)) { try { process.kill(-p, 'SIGKILL') } catch {} try { process.kill(p, 'SIGKILL') } catch {} } }

// The check started in `dir` with the loader's `more`, its output gathered; `closed` settles with its exit code.
async function checkIn(dir, more) {
  const offset = await freeOffset()
  mkdirSync(join(dir, 'tmp'))
  const env = callerEnv({
    TMPDIR: join(dir, 'tmp'), SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_SPEC_LANDED: join(dir, 'landed'),
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(served(dir, more)).href}`,
  })
  const check = spawn(process.execPath, [SCRIPT, join(dir, 'out')], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  const out = { check, offset, text: '' }
  check.stdout.on('data', d => { out.text += d })
  check.stderr.on('data', d => { out.text += d })
  out.closed = new Promise(done => check.on('close', done))
  return out
}

test('a TERM to the check alone, before start has made the data folder, stops that start first: nothing of it runs after, and TMPDIR is empty', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-stop-'))
  const offset = await freeOffset()
  const held = join(dir, 'held')
  try {
    // start holds 6 s just before it makes the data folder, as on a first run's download
    const loader = served(dir, `const make = fs.mkdirSync
let once = false
fs.mkdirSync = (p, o) => {
  if (!once && p === process.env.SKYGGN_GRAFANA_DATA && process.argv.includes('start')) {
    once = true
    fs.writeFileSync(${JSON.stringify(held)}, String(process.pid))
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6000)
  }
  return make(p, o)
}`)
    mkdirSync(join(dir, 'tmp'))
    const env = callerEnv({
      TMPDIR: join(dir, 'tmp'), SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_SPEC_LANDED: join(dir, 'landed'),
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(loader).href}`,
    })
    const check = spawn(process.execPath, [SCRIPT, join(dir, 'out')], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let text = ''
    check.stdout.on('data', d => { text += d })
    check.stderr.on('data', d => { text += d })
    const closed = new Promise(done => check.on('close', done))
    for (let i = 0; i < 600 && !existsSync(held); i++) await pause(100)
    assert.ok(existsSync(held), `start never came to the data folder: ${text}`)
    // the TERM to its pid alone, the way a job is stopped here
    process.kill(check.pid, 'SIGTERM')
    assert.equal(await closed, 1, text)
    assert.match(text, /^native check: failed: interrupted by SIGTERM/m)
    // past the 6 s the start was held: a start that went on would have made the data folder and started the stack
    await pause(10_000)
    const left = runningIn(dir).map(p => { try { return `${p}: ${readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0').slice(0, 3).join(' ')}` } catch { return String(p) } })
    assert.deepEqual(left, [], 'still running after the check ended')
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
  } finally {
    for (const p of runningIn(dir)) { try { process.kill(-p, 'SIGKILL') } catch {} try { process.kill(p, 'SIGKILL') } catch {} }
    await pause(500)
    giveBack(offset)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a TERM to the check while the stop in another pid namespace is held: that stop is KILLed with its group, nothing of it runs after, and TMPDIR is empty', { timeout: 240_000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-ns-'))
  const [held, went] = [join(dir, 'held'), join(dir, 'went-on')]
  let c
  try {
    // the stop run as pid 1 of its own namespace holds 8 s, then marks that it went on
    c = await checkIn(dir, `if (process.pid === 1 && process.argv.includes('stop')) {
  fs.writeFileSync(${JSON.stringify(held)}, '')
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8000)
  fs.writeFileSync(${JSON.stringify(went)}, '')
}`)
    for (let i = 0; i < 1800 && !existsSync(held) && !/^skipped another pid namespace/m.test(c.text); i++) await pause(100)
    if (!existsSync(held)) {
      c.check.kill('SIGTERM')
      await c.closed
      const why = /^skipped another pid namespace: ((?:no unshare|unshare ).*)$/m.exec(c.text)
      assert.ok(why, `the stop in another pid namespace never came: ${c.text}`)
      return t.skip(why[1])
    }
    process.kill(c.check.pid, 'SIGTERM')
    assert.equal(await c.closed, 1, c.text)
    assert.match(c.text, /^native check: failed: interrupted by SIGTERM/m)
    await pause(10_000)
    assert.ok(!existsSync(went), 'the stop went on after the check ended')
    assert.deepEqual(leftIn(dir), [], 'still running after the check ended')
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
  } finally {
    killIn(dir)
    await pause(500)
    if (c) giveBack(c.offset)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a record altered and not put back after it was noted: the check still stops every program it started, and says so', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-native-alter-'))
  let c
  try {
    // up --alloy leaves loki's record with another boot's id, and nothing puts it back
    c = await checkIn(dir, `if (process.argv.includes('--alloy')) process.on('exit', () => {
  const f = process.env.SKYGGN_GRAFANA_DATA + '/run/loki.process'
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), boot: 'another-boot-id' }) + '\\n')
})`)
    assert.equal(await c.closed, 1, c.text)
    assert.match(c.text, /^native check: failed: still running after the check, stopped by it: pid \d+ \([^)]*loki/m)
    await pause(2000)
    assert.deepEqual(leftIn(dir), [], 'still running after the check ended')
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
  } finally {
    killIn(dir)
    await pause(500)
    if (c) giveBack(c.offset)
    rmSync(dir, { recursive: true, force: true })
  }
})
