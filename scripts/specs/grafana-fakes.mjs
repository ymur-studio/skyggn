// What the Grafana specs share: the command run as a child with the caller's own environment (cli,
// cliAsync), a stub docker that runs a made-up compose project (stubDocker), a start case around it
// (startCase, alloyCase), the native stack with servers in its programs' place (servedStack), a stack
// this command did not start (strangerStack), a zip writer, the settings layouts on and off keep, and
// the small readers of /proc they use, what a stop must leave of the data (storeData, dataFiles) and
// of a settings file (BEFORE, SESSIONS), whether a port is taken, and a made-up token (madeUp).
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them. Free ports, the stores' answers and the cache of fake programs are in fakes.mjs.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateRawSync } from 'node:zlib'

import { alloyOf, ALLOY_DATA, ALLOY_PORT, SERVICES, versionsOf, ports } from '../lib/grafana.mjs'
import { CLI, callerEnv, fakeCache, freeOffset, giveBack, keepAnswers, endAll as killAll } from './fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()
const VERSIONS = versionsOf()

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-grafana-spec-'))

// The config file the command is handed: never a person's own. Each spec removes it when it ends.
export const NO_CONFIG = join(tmpdir(), `skyggn-grafana-spec-${process.pid}-none.json`)

export const LAYOUTS = {
  'two spaces': '{\n  "theme": "dark",\n  "env": {\n    "FOO": "1"\n  }\n}\n',
  'four spaces': '{\n    "theme": "dark",\n    "permissions": {\n        "allow": [\n            "Bash"\n        ]\n    }\n}\n',
  tabs: '{\n\t"model": "opus",\n\t"pluginConfigs": {\n\t\t"other": {\n\t\t\t"options": {}\n\t\t}\n\t}\n}\n',
  'one line': '{"theme":"dark","env":{"FOO":"1"}}',
  'no newline at the end': '{\n  "theme": "dark"\n}',
}

// A plain file of another owner, which a spec cannot make: one of the system's, as `{ file, uid }`
// with its owner's uid, or undefined where there is none to name. It never names a file of this
// user's own (as root, /etc/hosts is one), nor one whose owner cannot be compared: a command that
// deletes would take such a file. /etc/hosts holds several words, so the one-token rule of
// `token --remove` refuses it for its owner too. A test hands in `me` and `lstat`.
export function fileOfAnother(me = { uid: process.getuid?.() }, lstat = lstatSync) {
  const { uid } = me
  if (typeof uid !== 'number') return undefined
  const file = '/etc/hosts'
  let st
  try { st = lstat(file) } catch { return undefined }
  return st.isFile() && st.uid !== uid ? { file, uid: st.uid } : undefined
}
// Why a test that needs such a file is skipped, or false where there is one.
export const NO_FILE_OF_ANOTHER = fileOfAnother() ? false : 'no file of another owner to name here'

// The command itself, on a throwaway file and data folder: nothing here reaches the network.
export function cli(args, env = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, ...env }) })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

// A zip of the given entries, stored or deflated, as the zip format lays them out.
export function zipOf(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data, deflate, mode = 0o644 } of entries) {
    const body = deflate ? deflateRawSync(data) : data
    const nameBuf = Buffer.from(name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(deflate ? 8 : 0, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(deflate ? 8 : 0, 10)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBuf, body)
    centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + body.length
  }
  const dir = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dir, end])
}

// Starts `script` under a program and names it in the data folder's pid file for `service`.
export function startAs(data, service, program, script, extra = []) {
  mkdirSync(join(data, 'run'), { recursive: true })
  const child = spawn(program, ['-c', script, ...extra], { detached: true, stdio: 'ignore' })
  child.unref()
  writeFileSync(join(data, 'run', `${service}.pid`), `${child.pid}\n`)
  return child.pid
}

export const binOf = (cache, service, collector) => { const v = service === 'otelcol' && collector === 'alloy' ? ALLOY : VERSIONS.find(x => x.service === service); return join(cache, v.id, v.bin) }

export const running = pid => { try { process.kill(pid, 0); return true } catch { return false } }

export function cliAsync(args, env = {}, cli = CLI) {
  return new Promise(done => {
    const child = spawn(process.execPath, [cli, ...args], { env: callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, ...env }) })
    // no terminal and nothing to read: a question asked by mistake reads the end, not a wait
    child.stdin.end()
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
}

// Answers 200 on each service's readiness port at `offset`, as a stack run by Docker does; `skip`
// leaves services out. No pid file is written: this command started none of them.
export async function strangerStack(offset, skip = [], keep) {
  const ps = ports({ SKYGGN_GRAFANA_OFFSET: offset })
  const keys = { prometheus: 'prometheus', loki: 'loki', tempo: 'tempo', otelcol: 'otlpHttp', grafana: 'grafana' }
  const servers = []
  for (const [s, key] of Object.entries(keys)) {
    if (skip.includes(s)) continue
    const server = createHttpServer((req, res) => {
      req.resume()
      res.setHeader('content-type', 'application/json')
      // what it keeps, when told; Loki's answer to the last-record question: nothing yet
      const told = keep ? keepAnswers(keep)[req.url] : undefined
      res.end(told ?? (req.url.startsWith('/loki/') ? JSON.stringify({ data: { result: [] } }) : '{}'))
    })
    await new Promise(done => server.listen(ps[key], '127.0.0.1', done))
    servers.push(server)
  }
  return () => servers.forEach(x => x.close())
}

export const COMPOSE = join(ROOT, 'grafana', 'docker-compose.yml')

// A `docker` that writes down what it was asked and answers as STUB_DOCKER says: `ok`, `refuse`
// (a shell outside the docker group), `nodaemon`, `nocompose`. Its `compose up -d` starts a
// process that answers on each readiness port the command handed it, as the real stack would, and
// its `compose down` ends it; `compose ps` names a container while one runs, or with STUB_PS.
// STUB_IMAGES makes every image be here already, STUB_UP_FAIL makes `compose up` fail before it
// touches anything, as a port taken by something else makes it. With `absent`, the folder holds no
// docker at all.
export function stubDocker(dir, mode) {
  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  const log = join(dir, 'docker.log')
  const envLog = join(dir, 'docker.env.log')
  const pids = join(dir, 'docker.pids')
  writeFileSync(log, '')
  writeFileSync(envLog, '')
  writeFileSync(pids, '')
  if (mode !== 'absent') {
    writeFileSync(join(bin, 'docker'), `#!${process.execPath}
const fs = require('fs')
const { spawn } = require('child_process')
const keepAnswers = ${keepAnswers.toString()}
const args = process.argv.slice(2)
const e = process.env
const mode = ${JSON.stringify(mode)}
// under Alloy, what the override is handed: its port and template, and where it forwards
const alloyVars = ['ALLOY_PORT', 'ALLOY_CONFIG', 'FORWARD_URL', 'FORWARD_USER', 'FORWARD_TOKEN_FILE', 'FORWARD_QUEUE'].filter(k => e['SKYGGN_GRAFANA_' + k] !== undefined).map(k => ' ' + k + '=' + e['SKYGGN_GRAFANA_' + k]).join('')
// and every SKYGGN_* and COMPOSE_* variable of each call, whatever its name, for the specs to search
fs.appendFileSync(${JSON.stringify(envLog)}, args.join(' ') + '\\n' + Object.keys(e).filter(k => /^(SKYGGN_|COMPOSE_)/.test(k)).sort().map(k => '  ' + k + '=' + e[k] + '\\n').join(''))
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + (args.includes('up') ? ' grafana=' + e.SKYGGN_GRAFANA_PORT + ' days=' + e.SKYGGN_GRAFANA_RETENTION_DAYS + ' hours=' + e.SKYGGN_GRAFANA_RETENTION_HOURS + ' role=' + e.SKYGGN_GRAFANA_ANONYMOUS_ROLE + alloyVars : '') + '\\n')
if (args[0] === 'compose' && args[1] === 'version') {
  if (mode === 'nocompose') { console.error("docker: 'compose' is not a docker command."); process.exit(1) }
  console.log('Docker Compose version v5.7.0'); process.exit(0)
}
// STUB_REFUSE=1: Docker refuses this shell from now on, whatever ran before
if (e.STUB_REFUSE && args[1] !== 'version') { console.error('permission denied while trying to connect to the docker API at unix:///var/run/docker.sock'); process.exit(1) }
if (args[0] === 'info') {
  if (mode === 'refuse') { console.error('permission denied while trying to connect to the docker API at unix:///var/run/docker.sock'); process.exit(1) }
  if (mode === 'nodaemon') { console.error('Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?'); process.exit(1) }
  console.log('29.9.3'); process.exit(0)
}
if (args.includes('config')) { if (e.STUB_IMAGES) console.log('grafana/grafana:13.3.1'); process.exit(0) }
if (args[0] === 'image') process.exit(e.STUB_IMAGES ? 0 : 1)
// another compose project publishing a port here, as \`docker ps\` lists it: STUB_OTHER=<project>:<port>
// and what this stub's own \`up\` published, under the project it was given
const published = ${JSON.stringify(pids)} + '.published'
// each service's label skyggn.conf, as this stub's own \`up\` was handed it, and the collector's
// skyggn.identity, as the compose file sets it (a stack from before it has none: write '')
const labels = ${JSON.stringify(pids)} + '.labels'
const identityLabel = ${JSON.stringify(pids)} + '.identity'
// the folder each container of a project was made from, running or stopped, as compose labels it
// (com.docker.compose.project.working_dir): the folder of the first file this stub's own up was
// handed, or what a spec wrote with madeIn; STUB_PS_A_FAIL makes the question fail
const madeFrom = ${JSON.stringify(pids)} + '.made'
if (args[0] === 'ps' && args.includes('-a')) {
  if (e.STUB_PS_A_FAIL) { console.error('Error response from daemon: something went wrong'); process.exit(1) }
  const asked = (args.find(a => a.startsWith('label=com.docker.compose.project=')) ?? '').slice('label=com.docker.compose.project='.length)
  const rows = fs.existsSync(madeFrom) ? fs.readFileSync(madeFrom, 'utf8').split('\\n').filter(Boolean).map(r => r.split('\\t')) : []
  for (const [p, folder] of rows) if (p === asked) for (let i = 0; i < 5; i++) console.log(folder)
  process.exit(0)
}
if (args[0] === 'ps' && args.includes('--filter')) {
  const file = args.join(' ').includes('skyggn.identity') ? identityLabel : labels
  if (fs.existsSync(file)) process.stdout.write(fs.readFileSync(file, 'utf8'))
  process.exit(0)
}
if (args[0] === 'ps') {
  if (e.STUB_OTHER) { const [p, port] = e.STUB_OTHER.split(':'); console.log(p + '\\t127.0.0.1:' + port + '->3000/tcp') }
  if (fs.existsSync(published)) process.stdout.write(fs.readFileSync(published, 'utf8'))
  process.exit(0)
}
const started = () => fs.readFileSync(${JSON.stringify(pids)}, 'utf8').split('\\n').filter(Boolean).map(Number)
// the named volumes a project's up made, as compose makes them: <project>_alloy only from the override
const volumes = ${JSON.stringify(pids)} + '.volumes'
const project = args.includes('-p') ? args[args.indexOf('-p') + 1] : 'skyggn-grafana'
const listed = () => (fs.existsSync(volumes) ? fs.readFileSync(volumes, 'utf8').split('\\n').filter(Boolean) : [])
if (args[0] === 'volume' && args[1] === 'ls') {
  const name = (args.find(a => a.startsWith('name=')) ?? 'name=').slice(5)
  for (const v of listed()) if (v.includes(name)) console.log(v)
  process.exit(0)
}
const withOverride = args.some(a => a.endsWith('docker-compose.alloy.yml'))
if (args.includes('ps')) { if (e.STUB_PS || started().length) console.log('0123abcd'); process.exit(0) }
// down ends what up started, and returns once it is gone, as compose does
if (args.includes('down')) {
  if (e.STUB_DOWN_FAIL) { console.error('Error response from daemon: cannot stop container: permission denied'); process.exit(1) }
  // down -v takes the volumes of the files it is handed, and leaves the others
  if (args.includes('-v')) fs.writeFileSync(volumes, listed().filter(v => !v.startsWith(project + '_') || (v === project + '_alloy' && !withOverride)).map(v => v + '\\n').join(''))
  for (const pid of started()) { try { process.kill(-pid, 'SIGKILL') } catch {} try { process.kill(pid, 'SIGKILL') } catch {} }
  const until = Date.now() + 5000
  const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
  while (Date.now() < until && started().some(alive)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  fs.writeFileSync(${JSON.stringify(pids)}, '')
  fs.rmSync(published, { force: true })
  fs.rmSync(labels, { force: true })
  fs.rmSync(identityLabel, { force: true })
  fs.rmSync(madeFrom, { force: true })
  process.exit(0)
}
// STUB_UP_WAIT=<file>: compose is still pulling, nothing touched yet. It writes the file and waits, until a signal
// ends it as it ends compose; with STUB_UP_DEAF it ignores all but a kill, and a child of its own holds the pipe on
if (args.includes('up') && e.STUB_UP_WAIT) {
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { fs.appendFileSync(e.STUB_UP_WAIT, sig + '\\n'); if (!e.STUB_UP_DEAF) process.exit(130) })
  if (e.STUB_UP_DEAF) spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'], { stdio: ['ignore', 'inherit', 'inherit'] })
  fs.writeFileSync(e.STUB_UP_WAIT, 'pulling\\n')
  setTimeout(() => process.exit(9), 60000)
  return
}
if (args.includes('up') && e.STUB_UP_FAIL) { console.error('Error response from daemon: Bind for 127.0.0.1:1 failed: port is already allocated'); process.exit(1) }
if (args.includes('up')) {
  const ports = [e.SKYGGN_GRAFANA_PORT, e.SKYGGN_GRAFANA_OTLP_HTTP_PORT, e.SKYGGN_GRAFANA_PROMETHEUS_PORT, e.SKYGGN_GRAFANA_LOKI_PORT, e.SKYGGN_GRAFANA_TEMPO_PORT, ...(e.SKYGGN_GRAFANA_ALLOY_PORT ? [e.SKYGGN_GRAFANA_ALLOY_PORT] : [])]
  // a second up recreates what it was handed anew, as compose does when a service's settings changed
  for (const pid of started()) { try { process.kill(-pid, 'SIGKILL') } catch {} }
  fs.writeFileSync(${JSON.stringify(pids)}, '')
  // each store says what it keeps, as the real ones do, from what compose handed it
  const server = "const h = require('http'); const answer = " + JSON.stringify(keepAnswers(e.SKYGGN_GRAFANA_RETENTION_DAYS, e.SKYGGN_GRAFANA_RETENTION_HOURS)) + "; for (const p of " + JSON.stringify(ports) + ") { const s = h.createServer((q, r) => { q.resume(); r.setHeader('content-type', 'application/json'); r.end(answer[q.url] ?? (q.url === '/metrics' ? (() => { try { return require('fs').readFileSync(process.env.SKYGGN_SPEC_METRICS, 'utf8') } catch { return '' } })() : q.url.startsWith('/loki/') ? JSON.stringify({ data: { result: [] } }) : '{}')) }); const go = () => s.listen(Number(p), '127.0.0.1'); s.on('error', () => setTimeout(go, 50)); go() }"
  const child = spawn(process.execPath, ['-e', server], { detached: true, stdio: 'ignore' })
  child.unref()
  fs.appendFileSync(${JSON.stringify(pids)}, child.pid + '\\n')
  const made = [...new Set([...listed(), ...['prometheus', 'loki', 'tempo', 'grafana'].map(v => project + '_' + v), ...(withOverride ? [project + '_alloy'] : [])])]
  fs.writeFileSync(volumes, made.map(v => v + '\\n').join(''))
  fs.writeFileSync(labels, ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'].map(s => s + '\\t' + (e['SKYGGN_GRAFANA_CONF_' + s.toUpperCase()] ?? '') + '\\n').join(''))
  fs.writeFileSync(identityLabel, 'otelcol\\t' + (e.SKYGGN_GRAFANA_IDENTITY || 'drop') + '\\n')
  const at = args.indexOf('-p')
  fs.writeFileSync(published, (at >= 0 ? args[at + 1] : 'skyggn-grafana') + '\\t' + ports.map(p => '127.0.0.1:' + p + '->3000/tcp').join(', ') + '\\n')
  // compose labels each container with the folder of the first file it was handed
  const first = args[args.indexOf('-f') + 1]
  fs.writeFileSync(madeFrom, (at >= 0 ? args[at + 1] : 'skyggn-grafana') + '\\t' + require('path').dirname(first) + '\\n')
  // STUB_UP_LATE=<file>: all is made, and compose waits yet: a signal then still ends it with 130, as it ends compose
  if (e.STUB_UP_LATE) {
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { fs.appendFileSync(e.STUB_UP_LATE, sig + '\\n'); process.exit(130) })
    fs.writeFileSync(e.STUB_UP_LATE, 'made\\n')
    setTimeout(() => process.exit(9), 60000)
    return
  }
}
process.exit(0)
`, { mode: 0o755 })
  }
  return {
    PATH: bin,
    log: () => readFileSync(log, 'utf8'),
    envLog: () => readFileSync(envLog, 'utf8'),
    stop: () => killAll(readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number)),
    // the project's containers, running or not, as made from `folder`: another folder's up, say
    madeIn: (folder, project = 'skyggn-grafana') => writeFileSync(`${pids}.made`, `${project}\t${folder}\n`),
  }
}

// A data folder, a fake cache (whose programs exit at once, so a native start fails fast), free
// ports (Alloy's too), a settings file, and a docker of the given kind first on the PATH. done() gives
// the block back to the other spec files once every port of it is free.
export async function startCase(mode) {
  const dir = scratch()
  const docker = stubDocker(dir, mode)
  const offset = await freeOffset()
  const file = join(dir, 's.json')
  const env = {
    PATH: docker.PATH, SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: fakeCache(dir),
    SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 'unused.json'), COMPOSE_PROJECT_NAME: '',
    SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'),
  }
  return {
    dir, docker, offset, file, env, ports: ports({ SKYGGN_GRAFANA_OFFSET: offset }),
    done: () => { docker.stop(); rmSync(dir, { recursive: true, force: true }); giveBack(offset) },
  }
}

export const lines = text => text.trim().split('\n')

// Whether something still listens on the port: a port that cannot be bound is taken.
export const taken = port => new Promise(done => {
  const s = createServer().once('error', () => done(true)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(false)))
})
// What stop says last of the sessions already running, and a settings file of the person's own that
// stop must give back as it was.
export const SESSIONS = 'sessions already running keep their export until they end, and skyggn\'s sending until /reload-plugins'
export const BEFORE = '{\n    "model": "opus",\n    "env": {\n        "FOO": "1"\n    }\n}\n'
// A made-up token: no one's, never a real one.
export const madeUp = () => `glc_spec_${Math.random().toString(36).slice(2)}_MADEUP`

// A file of made-up data in each store's folder and Alloy's, as a stack that ran keeps there.
export function storeData(data) {
  for (const d of ['prometheus', 'loki', 'tempo', 'grafana', ALLOY_DATA]) {
    mkdirSync(join(data, d, 'kept'), { recursive: true })
    writeFileSync(join(data, d, 'kept', 'made-up.db'), `${d}'s made-up data\n`)
  }
}
// Each file under a data folder, but the pid files under run/ that a stop takes out, with its text: what a stop
// must leave as it is ("stop; the data stays until you delete it").
export function dataFiles(data) {
  const walk = rel => readdirSync(join(data, rel), { withFileTypes: true }).flatMap(e => {
    const path = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? (path === 'run' ? [] : walk(path)) : [[path, e.isFile() ? readFileSync(join(data, path), 'latin1') : '(not a file)']]
  })
  return Object.fromEntries(walk('').sort(([a], [b]) => a.localeCompare(b)))
}

// script(1), part of util-linux, runs the command on a pseudo-terminal and feeds it what it is given.
// Found on this PATH: the command's own PATH holds only the stub docker.
export const SCRIPT = (process.env.PATH ?? '').split(':').map(d => join(d, 'script')).find(f => existsSync(f) && spawnSync(f, ['--version']).status === 0)

// The native stack for real but for the programs: the command is run with a loader that has each
// program of the fake cache run a small server in its place, still as that program, so `up`, the
// pid files and `down` work as they do. Each answers its readiness address, and the stores say what
// their rendered config or flag tells them to keep. Every start is written down in `starts`.
export function servedStack(dir) {
  const serve = join(dir, 'serve.mjs')
  const starts = join(dir, 'starts.log')
  writeFileSync(starts, '')
  writeFileSync(serve, `import { createServer } from 'node:http'
import { appendFileSync, readFileSync } from 'node:fs'
const [bin, ...args] = process.argv.slice(2)
const service = ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana', 'alloy'].find(s => bin.includes('/' + s + '-'))
const arg = p => args.find(a => a.startsWith(p))?.slice(p.length)
// a service the spec wants to fail its start exits at once
if (process.env.SKYGGN_SPEC_FAIL === service) process.exit(3)
if (process.env.SKYGGN_SPEC_GROUP_FIRST) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000)
const conf = p => readFileSync(arg(p), 'utf8')
const port = {
  prometheus: () => arg('--web.listen-address=').split(':').pop(),
  loki: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  tempo: () => /http_listen_port: (\\d+)/.exec(conf('-config.file='))[1],
  otelcol: () => /http:\\s*\\n\\s*endpoint: [\\d.]+:(\\d+)/.exec(conf('--config=file:'))[1],
  grafana: () => process.env.GF_SERVER_HTTP_PORT,
  // Alloy's template reads its ports from the environment
  alloy: () => process.env.SKYGGN_GRAFANA_OTLP_HTTP_PORT,
}[service]()
// Alloy's own HTTP server: /metrics as the file SKYGGN_SPEC_METRICS holds when it is read
if (service === 'alloy') {
  createServer((q, r) => { q.resume(); let m = ''; try { m = readFileSync(process.env.SKYGGN_SPEC_METRICS, 'utf8') } catch {} r.end(q.url === '/metrics' ? m : 'Alloy is ready.') })
    .listen(Number(arg('--server.http.listen-addr=').split(':').pop()), '127.0.0.1')
}
const answer = {
  prometheus: { '/api/v1/status/flags': () => JSON.stringify({ data: { 'storage.tsdb.retention.time': arg('--storage.tsdb.retention.time=') } }) },
  loki: { '/config': () => conf('-config.file=') },
  tempo: { '/status/config': () => conf('-config.file=') },
}[service] ?? {}
// a store asked which names it holds (status, over the last day) holds none, and says so as it does:
// Loki with no data at all, as Loki 3.7.10 answers, Prometheus an empty list, Tempo an empty list
const path = q => q.url.split('?')[0]
const names = q => path(q).endsWith('/values') ? (path(q).startsWith('/api/v2/search/tag/') ? '{"tagValues":[]}' : path(q).includes('/label/') ? (service === 'loki' ? '{"status":"success"}' : '{"status":"success","data":[]}') : undefined) : undefined
createServer((q, r) => { q.resume(); r.end(answer[q.url]?.() ?? names(q) ?? (q.url.startsWith('/loki/') ? '{"data":{"result":[]}}' : '{}')) })
  .listen(Number(port), '127.0.0.1', () => appendFileSync(${JSON.stringify(starts)}, service + '\\n'))
`)
  const loader = join(dir, 'served.mjs')
  // With SKYGGN_SPEC_GROUP_FIRST naming a file, the spawn gives each program back only once /proc shows the
  // wrapper's child in its group, the group written down in that file, and that child serves a second later: so
  // a stop of the leader alone leaves the child behind, and it goes on to listen.
  writeFileSync(loader, `import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const real = cp.spawn
const cache = process.env.SKYGGN_GRAFANA_CACHE + '/'
const first = process.env.SKYGGN_SPEC_GROUP_FIRST
const inGroup = g => fs.readdirSync('/proc').some(n => {
  try { const t = fs.readFileSync('/proc/' + n + '/stat', 'utf8'); return Number(n) !== g && Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[2]) === g } catch { return false }
})
cp.spawn = (bin, args, opts) => {
  if (!String(bin).startsWith(cache)) return real(bin, args, opts)
  const child = real(bin, ['-c', '"$1" "$2" "$0" "\${@:3}" & wait', bin, ${JSON.stringify(process.execPath)}, ${JSON.stringify(serve)}, ...args], opts)
  if (first && child.pid) {
    fs.appendFileSync(first, child.pid + ' ' + bin + '\\n')
    for (let i = 0; i < 100 && !inGroup(child.pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  }
  return child
}
syncBuiltinESMExports()
`)
  // `cut`, a pattern: the run is sent a SIGINT once its output has it
  const run = (args, env, cli = CLI, { cut } = {}) => new Promise(done => {
    const child = spawn(process.execPath, ['--import', pathToFileURL(loader).href, cli, ...args], { env: callerEnv({ ...env }) })
    child.stdin.end()
    let out = ''
    let err = ''
    child.stdout.on('data', d => { const before = cut?.test(out); out += d; if (cut?.test(out) && !before) child.kill('SIGINT') })
    child.stderr.on('data', d => { err += d })
    child.on('close', (code, sig) => done({ code: code ?? sig, out, err }))
  })
  return { run, starts: () => readFileSync(starts, 'utf8').trim().split('\n').filter(Boolean) }
}

export const COMPOSE_ALLOY = join(ROOT, 'grafana', 'docker-compose.alloy.yml')

// A start case with a made-up token file beside the config file, as the command looks for it by
// default: mode 600, ending in a line break. Its block holds Alloy's port, free as the rest.
export async function alloyCase(mode) {
  const c = await startCase(mode)
  c.alloyPort = ALLOY_PORT.base + Number(c.offset)
  c.token = `glc_spec_${Math.random().toString(36).slice(2)}_MADEUP`
  c.tokenFile = join(c.dir, 'remote.token')
  writeFileSync(c.tokenFile, `${c.token}\n`, { mode: 0o600 })
  c.saved = () => (existsSync(c.env.SKYGGN_GRAFANA_CONFIG) ? JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')) : undefined)
  return c
}

// Faults the command meets, set by variable, for the command alone (not the programs it starts):
//   SKYGGN_SPEC_NO_SIGNAL: every signal but 0 refused (EPERM), as a sandbox refuses one to what it did
//     not start; `SIGKILL` refuses that one alone.
//   SKYGGN_SPEC_PS_AT `<n>:SIGINT`: the n-th /bin/ps is cut by a Ctrl-C, which reaches the command too;
//     `<n>-<m>:ETIMEDOUT`: those do not answer within their limit.
//   SKYGGN_SPEC_NO_BIND `EPERM` or `EACCES`: a listen on 127.0.0.1 fails so.
//   SKYGGN_SPEC_AGAIN `<service>:<record>`: once a stop takes that service's record away, the record is
//     written again, as a start that came meanwhile; every ps from then on does not answer.
//   SKYGGN_SPEC_AGAIN_PID `<service>:<pid>`: once a stop takes that service's record away, a .pid naming
//     that pid is written beside it, as an older clone's start that came meanwhile; ps goes on answering.
const FAULTS = `import cp from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import { syncBuiltinESMExports } from 'node:module'
const env = process.env
if (/grafana\\.mjs$/.test(process.argv[1] ?? '')) {
  const kill = process.kill.bind(process)
  const refused = sig => sig !== 0 && (env.SKYGGN_SPEC_NO_SIGNAL === 'SIGKILL' ? sig === 'SIGKILL' : Boolean(env.SKYGGN_SPEC_NO_SIGNAL))
  process.kill = (pid, sig = 'SIGTERM') => { if (refused(sig)) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM', syscall: 'kill' }); return kill(pid, sig) }
  const [at, what] = (env.SKYGGN_SPEC_PS_AT ?? '').split(':')
  const [from, to = from] = at.split('-').map(Number)
  const realSync = cp.spawnSync
  const timedOut = () => ({ pid: 0, output: null, stdout: '', stderr: '', status: null, signal: 'SIGTERM', error: Object.assign(new Error('spawnSync /bin/ps ETIMEDOUT'), { code: 'ETIMEDOUT' }) })
  let asked = 0
  let again = false
  cp.spawnSync = (file, ...rest) => {
    if (file !== '/bin/ps') return realSync(file, ...rest)
    asked++
    if (again) return timedOut()
    if (asked >= from && asked <= to && what === 'ETIMEDOUT') return timedOut()
    if (asked === from && what === 'SIGINT') { kill(process.pid, 'SIGINT'); return { pid: 0, output: null, stdout: '', stderr: '', status: null, signal: 'SIGINT' } }
    return realSync(file, ...rest)
  }
  if (env.SKYGGN_SPEC_AGAIN) {
    const [s, rec] = [env.SKYGGN_SPEC_AGAIN.slice(0, env.SKYGGN_SPEC_AGAIN.indexOf(':')), env.SKYGGN_SPEC_AGAIN.slice(env.SKYGGN_SPEC_AGAIN.indexOf(':') + 1)]
    const rm = fs.rmSync
    fs.rmSync = (path, ...rest) => { rm(path, ...rest); if (!again && String(path).endsWith('/run/' + s + '.process')) { fs.writeFileSync(path, rec + '\\n'); again = true } }
  }
  if (env.SKYGGN_SPEC_AGAIN_PID) {
    const [s, pid] = env.SKYGGN_SPEC_AGAIN_PID.split(':')
    const rm = fs.rmSync
    let written = false
    fs.rmSync = (path, ...rest) => { rm(path, ...rest); if (!written && String(path).endsWith('/run/' + s + '.process')) { fs.writeFileSync(String(path).replace(/\\.process$/, '.pid'), pid + '\\n'); written = true } }
  }
  if (env.SKYGGN_SPEC_NO_BIND) {
    const listen = net.Server.prototype.listen
    net.Server.prototype.listen = function (...a) {
      if (a[0]?.host !== '127.0.0.1') return listen.apply(this, a)
      process.nextTick(() => this.emit('error', Object.assign(new Error('listen ' + env.SKYGGN_SPEC_NO_BIND), { code: env.SKYGGN_SPEC_NO_BIND, syscall: 'listen' })))
      return this
    }
  }
  syncBuiltinESMExports()
}
`
// The loader of those faults, for NODE_OPTIONS (asMac's has them too).
export function faults(dir) {
  const loader = join(dir, 'faults.mjs')
  writeFileSync(loader, FAULTS)
  return `--import=${pathToFileURL(loader).href}`
}

// The command as on a Mac with Apple silicon, for a spec on Linux: a loader, handed in NODE_OPTIONS
// beside what the caller has there, makes process.platform 'darwin' and process.arch 'arm64' before the
// command reads them, so it reads processes by ps and judges ports as there. Linux's /bin/ps takes the
// same columns, so the real reader runs on live programs; no such run is proof of macOS. `cache` holds
// the Mac's programs by their names there (MAC_BUILDS, SYSTEMS' entry for the Mac), each a stand-in.
// With SKYGGN_SPEC_NO_PS set, the loader fails each spawn of /bin/ps, as a sandbox that may not run it
// does; the faults above come with it.
export const MAC = 'darwin-arm64'
export const MAC_BUILDS = MAC
export function asMac(dir) {
  const loader = join(dir, 'as-mac.mjs')
  writeFileSync(loader, `import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
Object.defineProperty(process, 'platform', { value: 'darwin' })
Object.defineProperty(process, 'arch', { value: 'arm64' })
if (process.env.SKYGGN_SPEC_NO_PS) {
  const real = cp.spawnSync
  const refused = file => Object.assign(new Error('spawnSync ' + file + ' EPERM'), { code: 'EPERM', syscall: 'spawnSync ' + file, path: file })
  cp.spawnSync = (file, ...rest) => (file === '/bin/ps' ? { pid: 0, output: null, stdout: null, stderr: null, status: null, signal: null, error: refused(file) } : real(file, ...rest))
  syncBuiltinESMExports()
}
`)
  const cache = fakeCache(join(dir, 'mac'), { system: MAC_BUILDS })
  return {
    cache,
    // the guard against the network too, whatever the caller has: a planted fault may not fetch
    NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${pathToFileURL(join(ROOT, 'scripts', 'specs', 'no-network.mjs')).href}`, `--import=${pathToFileURL(loader).href}`, faults(dir)].filter(Boolean).join(' '),
    // a service's program in a cache, as the command hands it to spawn there
    bin: (s, from = cache) => { const v = versionsOf(MAC_BUILDS).find(x => x.service === s); return join(from, v.id, v.bin) },
  }
}

export const procText = (pid, what) => { try { return readFileSync(`/proc/${pid}/${what}`, 'utf8').replace(/\0/g, ' ') } catch { return '' } }

export const pidOf = (data, s) => Number(readFileSync(join(data, 'run', `${s}.pid`), 'utf8'))

export const exeOf = pid => { try { return realpathSync(`/proc/${pid}/exe`) } catch { return '' } }

export const stopServed = async (c, cli = CLI) => {
  await cliAsync(['down'], c.env, cli)
  for (const svc of SERVICES) { try { killAll([pidOf(c.env.SKYGGN_GRAFANA_DATA, svc)]) } catch {} }
  c.done()
}

// What Alloy's /metrics says when the remote refuses the token, while some wait.
export const REFUSED_METRICS = `otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 474
otelcol_exporter_sent_log_records_total{component_id="otelcol.exporter.otlphttp.forward",url_path="/otlp/v1/logs"} 15
otelcol_exporter_send_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",error_permanent="true",error_type="Unauthenticated"} 6
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="200"} 3
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="401"} 2
`

// What Alloy's /metrics says of the remote's exporter: `n` bytes waiting.
export const waitingMetrics = n => `otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} ${n}\n`

export const envOf = pid => Object.fromEntries(procText(pid, 'environ').split(' ').filter(Boolean).map(kv => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]))
