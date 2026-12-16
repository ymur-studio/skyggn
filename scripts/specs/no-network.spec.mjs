// The guard that keeps spec runs on this computer (no-network.mjs): a node child that loads it is
// refused every connection off this computer, at once and in the guard's words, and still reaches a
// server on this computer; the stack's command, sent to its first download, stops on the refusal.
// The cases that could reach the network if the guard failed to load run in a namespace with no
// network (unshare -rn), so a broken guard still sends nothing; where no such namespace can be made,
// they are skipped, saying why, and never run outside one. A spec also hands a child the caller's
// own environment only through fakes.mjs's callerEnv, which leaves out the caller's
// CLAUDE_CONFIG_DIR and names a settings file of the spec's own.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { codeOf } from '../lib/code.mjs'
import { CLI, NO_NETWORK, callerEnv, cleanEnv, resolveIn } from './fakes.mjs'
import { isLoopback, refusal } from './no-network.mjs'

const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-no-network-spec-'))
const UNSHARE = resolveIn(process.env, 'unshare')
// Whether a namespace with no network can be made here, and why not.
const noNamespace = (() => {
  if (!UNSHARE) return 'no unshare on the PATH: the cases that need a namespace with no network are not run'
  const r = spawnSync(UNSHARE, ['-rn', 'true'], { stdio: 'ignore' })
  return r.status === 0 ? false : `unshare -rn true fails here (exit ${r.status ?? r.error?.code}): the cases that need a namespace with no network are not run`
})()

// A node child, in a namespace with no network, in an environment cleanEnv builds (so it loads the
// guard): its exit code and what it printed.
function inNamespace(args, env, ms = 60000) {
  return new Promise(done => {
    const child = spawn(UNSHARE, ['-rn', ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    const timer = setTimeout(() => child.kill('SIGKILL'), ms)
    child.on('close', code => { clearTimeout(timer); done({ code, out, err }) })
  })
}

// Each call the guard covers, run in a child: the time to its refusal and its words.
const CALLS = {
  'fetch of an https address': "await fetch('https://192.0.2.1/a?b=c')",
  'fetch of an http address': "await fetch('http://192.0.2.1/a?b=c')",
  'http.get': "await new Promise((ok, no) => { try { http.get('http://192.0.2.1/a?b=c').on('error', no) } catch (e) { no(e) } })",
  'https.get': "await new Promise((ok, no) => { try { https.get('https://192.0.2.1/a?b=c').on('error', no) } catch (e) { no(e) } })",
  'http.request with a hostname in its options over the address': "await new Promise((ok, no) => { try { http.request(new URL('http://127.0.0.1/a?b=c'), { hostname: '192.0.2.1' }).on('error', no).end() } catch (e) { no(e) } })",
  'http.get by its named import': "await new Promise((ok, no) => { try { namedGet('http://192.0.2.1/a?b=c').on('error', no) } catch (e) { no(e) } })",
  'net.connect': "await new Promise((ok, no) => { try { net.connect(443, '192.0.2.1').on('error', no) } catch (e) { no(e) } })",
  'tls.connect': "await new Promise((ok, no) => { try { tls.connect(443, '192.0.2.1').on('error', no) } catch (e) { no(e) } })",
  'a dgram send': "await new Promise((ok, no) => { try { dgram.createSocket('udp4').send('x', 53, '192.0.2.1', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'a dgram send of five arguments on a bound socket': "await new Promise((ok, no) => { try { const s = dgram.createSocket('udp4'); s.on('error', no); s.bind(0, '127.0.0.1', () => { try { s.send(Buffer.from('xyz'), 0, 3, 9, '192.0.2.1', e => { s.close(); e ? no(e) : ok() }) } catch (e) { s.close(); no(e) } }) } catch (e) { no(e) } })",
  'a udp6 dgram send': "await new Promise((ok, no) => { try { dgram.createSocket('udp6').send('x', 53, '2001:db8::1', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'a dgram connect, then a send': "await new Promise((ok, no) => { try { const s = dgram.createSocket('udp4'); s.on('error', no); s.connect(53, '192.0.2.1', e => { if (e) return no(e); s.send('x', e2 => (e2 ? no(e2) : ok())) }) } catch (e) { no(e) } })",
  'dns.lookup of a name': "await new Promise((ok, no) => { try { dns.lookup('example.invalid', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'dns.promises.lookup of a name': "await dns.promises.lookup('example.invalid')",
  'a dns question to a name server': "await dns.promises.resolve4('example.invalid')",
  'dns.resolve4 with a callback': "await new Promise((ok, no) => { try { dns.resolve4('example.invalid', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'a dns.Resolver\'s resolve4': "await new Promise((ok, no) => { try { new dns.Resolver().resolve4('example.invalid', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'a dns.promises.Resolver\'s resolve4': "await new dns.promises.Resolver().resolve4('example.invalid')",
  'dns.reverse of an address': "await new Promise((ok, no) => { try { dns.reverse('192.0.2.1', e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
  'dns.lookupService of an address off this computer': "await new Promise((ok, no) => { try { dns.lookupService('192.0.2.1', 80, e => (e ? no(e) : ok())) } catch (e) { no(e) } })",
}
const HOSTS = {
  ...Object.fromEntries(['dns.lookup of a name', 'dns.promises.lookup of a name', 'a dns question to a name server', 'dns.resolve4 with a callback', 'a dns.Resolver\'s resolve4', 'a dns.promises.Resolver\'s resolve4'].map(w => [w, 'example.invalid'])),
  'a udp6 dgram send': '2001:db8::1',
}
// The calls whose refusal is a socket's connect. Every other call here is refused with no socket
// connected, which the program counts: fetch, and http and https by their own guards for a URL, an
// options hostname over it and a named import. Two http forms are not among them, so nothing here
// shows them refused before a socket: an options host with no hostname, which the http guard reads
// as the host, and an empty hostname beside a host, which the http guard takes as this computer's
// own and the socket's guard refuses at its connect.
const AT_THE_SOCKET = new Set(['net.connect', 'tls.connect'])
const program = call => `import dgram from 'node:dgram'
import dns from 'node:dns'
import http, { get as namedGet } from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
// every socket's connect, counted after the guard's own
const connect = net.Socket.prototype.connect
let sockets = 0
net.Socket.prototype.connect = function (...args) { sockets += 1; return connect.apply(this, args) }
const t0 = Date.now()
try { ${call}; console.log('went') } catch (e) { console.log(JSON.stringify({ ms: Date.now() - t0, message: e.message, sockets })) }`

test('the guard\'s refusal, and what is this computer\'s own', () => {
  assert.equal(refusal('192.0.2.1'), 'no-network: 192.0.2.1 refused: spec runs stay on this computer')
  for (const h of ['127.0.0.1', '127.1.2.3', '::1', '[::1]', '0:0:0:0:0:0:0:1', 'localhost', 'LOCALHOST', '::ffff:127.0.0.1', undefined, '']) assert.equal(isLoopback(h), true, String(h))
  for (const h of ['192.0.2.1', '10.0.0.1', '0.0.0.0', '::', '::2', '::ffff:192.0.2.1', 'example.invalid', 'localhost.', 'LOCALHOST.', 'localhost.example', '127.0.0.1.example', 'github.com']) assert.equal(isLoopback(h), false, h)
})

test('a node child that loads the guard is refused fetch, http, https, net, tls, dgram and dns off this computer within 2 s, in the guard\'s words, all but net and tls before any socket', { skip: noNamespace, timeout: 240_000 }, async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    assert.equal(env.NODE_OPTIONS, NO_NETWORK)
    for (const [what, call] of Object.entries(CALLS)) {
      const r = await inNamespace([process.execPath, '--input-type=module', '-e', program(call)], env, 30000)
      assert.equal(r.code, 0, `${what}: ${r.err}`)
      const got = JSON.parse(r.out.trim())
      assert.equal(got.message, refusal(HOSTS[what] ?? '192.0.2.1'), what)
      assert.ok(got.ms < 2000, `${what}: ${got.ms} ms`)
      assert.equal(got.sockets, AT_THE_SOCKET.has(what) ? 1 : 0, `${what}: sockets connected`)
      // no path or query of an address is printed
      assert.doesNotMatch(r.out + r.err, /\/a\?b=c|b=c/, what)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a node child that loads the guard still reaches a server on this computer, on a port picked at random', { timeout: 60_000 }, async () => {
  const dir = scratch()
  const server = createServer((q, r) => r.end('answered here'))
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  try {
    const env = cleanEnv(dir)
    const { port } = server.address()
    const body = `const a = await (await fetch('http://127.0.0.1:${port}/')).text()
const b = await (await fetch('http://localhost:${port}/')).text()
const http = (await import('node:http')).default
const c = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: ${port} }, r => { let t = ''; r.on('data', d => { t += d }); r.on('end', () => ok(t)) }).on('error', no))
console.log([a, b, c].join(','))`
    const r = await new Promise(done => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', body], { env, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''
      let err = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { err += d })
      child.on('close', code => done({ code, out, err }))
    })
    assert.equal(r.code, 0, r.err)
    assert.equal(r.out.trim(), 'answered here,answered here,answered here')
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('start --native --yes with no program in the cache reaches its first download and stops on the guard\'s refusal, the cache left with no file', { skip: noNamespace, timeout: 120_000 }, async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const r = await inNamespace([process.execPath, CLI, 'start', '--native', '--yes'], env)
    assert.equal(r.code, 1, r.out + r.err)
    assert.match(r.out, /^fetching prometheus-[\d.]+ \(\d+ MB\)$/m)
    // the command's own failure line, holding the guard's
    assert.match(r.err.trim(), new RegExp(`^could not fetch https://github\\.com/\\S+: ${refusal('github.com').replace(/[.]/g, '\\.')}; check the network and run node scripts/grafana\\.mjs start --native --yes again$`))
    const files = d => { try { return readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)])) } catch { return [] } }
    assert.deepEqual(files(env.SKYGGN_GRAFANA_CACHE), [])
    assert.ok(!existsSync(join(env.SKYGGN_GRAFANA_DATA, 'prometheus')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The lines of a spec's code (its strings and comments blanked) that hand a child the whole of
// process.env: spread into an object, or given as the env itself.
const wholeEnv = text => codeOf(text, true).split('\n').flatMap((l, i) => (/\.\.\.\s*process\.env\b(?!\s*[.?[])|\benv\s*:\s*process\.env\b(?!\s*[.?[])/.test(l) ? [i + 1] : []))

test('every spec spreads the caller\'s environment into a child only through callerEnv, which leaves out CLAUDE_CONFIG_DIR and names a settings file of its own', () => {
  // every .mjs of the specs' folder and of scripts/specs/slow, where the slower ones are
  const specs = dirname(fileURLToPath(import.meta.url))
  const files = ['', 'slow'].flatMap(d => readdirSync(join(specs, d)).filter(n => n.endsWith('.mjs') && n !== 'fakes.mjs').map(n => (d ? `${d}/${n}` : n)))
  assert.ok(files.includes('slow/doctor-children.spec.mjs'), files.join(' '))
  const wrong = files.flatMap(n => wholeEnv(readFileSync(join(specs, n), 'utf8')).map(at => `${n}:${at}`))
  assert.deepEqual(wrong, [])
  // in-test plants: each way of handing the whole of it, and the valid forms
  assert.deepEqual(wholeEnv("spawn(x, [], { env: { ...process.env, A: '1' } })"), [1])
  assert.deepEqual(wholeEnv('const env = {...process.env}'), [1])
  assert.deepEqual(wholeEnv('spawnSync(x, [], { env: process.env })'), [1])
  assert.deepEqual(wholeEnv("spawn(x, [], { env: callerEnv({ PATH: `${dir}:${process.env.PATH}` }) })\nconst f = `{ ...process.env }`\n// { ...process.env }"), [])
  // callerEnv itself
  const had = process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR = '/made-up/claude-config'
  try {
    const env = callerEnv({ A: '1', PATH: undefined })
    assert.equal('CLAUDE_CONFIG_DIR' in env, false)
    assert.equal(env.A, '1')
    assert.equal('PATH' in env, false)
    assert.match(env.SKYGGN_GRAFANA_SETTINGS, /skyggn-spec-settings-[^/]+\/settings\.json$/)
    assert.equal(callerEnv({ SKYGGN_GRAFANA_SETTINGS: '/made-up/s.json' }).SKYGGN_GRAFANA_SETTINGS, '/made-up/s.json')
  } finally {
    if (had === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = had
  }
})
