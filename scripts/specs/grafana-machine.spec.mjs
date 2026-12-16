// The machine's own figures (memory, swap, load, CPU use) and the graphics card's (use, memory,
// temperature, power): what collects them on each path, the choice and where it is saved, the
// card's poller against a made-up nvidia-smi on the PATH, the contract's word on them, and --machine
// and --gpu as start and up take them, against a stub docker and a served stack (grafana-fakes.mjs).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  FORWARD_BASE, MACHINE_CONF, SERVICES, forwardText, alloyEnv, commands, confFiles, confSums, config, gpuOf, joinExtra, machineExtra, machineOf, readContract, readSaved,
  remoteBranch, render, savedWith, switchFlag, templateVars,
} from '../lib/grafana.mjs'
import { GPU_ARGS, GPU_FIELDS, MACHINE_SERVICE, gpuBody, gpuTrouble, parseGpus } from '../lib/grafana-gpu.mjs'
import { CLI, callerEnv, endAll as killAll, quietOffset } from './fakes.mjs'
import { NO_CONFIG, cliAsync, lines, pidOf, procText, running, servedStack, startCase } from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The command in these specs never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
// Nor does it read a person's config file: cliAsync hands it NO_CONFIG, which a start that saves its
// way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')
const POLLER = join(ROOT, 'scripts', 'grafana-gpu.mjs')
const code = t => t.split('\n').filter(l => !l.trim().startsWith('//') && !l.trim().startsWith('#')).join('\n')

// --- the choice ---

test('the machine\'s figures are on unless asked off, the card\'s off unless asked on, and each is saved only when it is not the default', () => {
  assert.equal(machineOf({}), 'on')
  assert.equal(machineOf({ machine: 'on' }), 'on')
  assert.equal(machineOf({ machine: 'off' }), 'off')
  assert.equal(gpuOf({}), 'off')
  assert.equal(gpuOf({ gpu: 'off' }), 'off')
  assert.equal(gpuOf({ gpu: 'on' }), 'on')
  assert.equal(switchFlag('machine', 'OFF'), 'off')
  assert.equal(switchFlag('gpu', ' on '), 'on')
  assert.equal(switchFlag('gpu', 'yes'), '--gpu takes on or off, not "yes"')
  assert.equal(switchFlag('machine', undefined), '--machine takes on or off, not ""')
  assert.deepEqual(readSaved('{"machine": "off", "gpu": "on"}', '/c.json'), { machine: 'off', gpu: 'on' })
  assert.throws(() => readSaved('{"machine": "on"}', '/c.json'), /^Error: \/c\.json: machine must be "off" or left out, not "on"$/)
  assert.throws(() => readSaved('{"gpu": "off"}', '/c.json'), /^Error: \/c\.json: gpu must be "on" or left out, not "off"$/)
  assert.throws(() => readSaved('{"gpu": true}', '/c.json'), /gpu must be "on" or left out/)
  // every other key kept; a key at its default taken out
  assert.equal(savedWith('{"keepDays": 30, "gpu": "on"}', { machine: 'off', gpu: undefined }, '/c.json'), '{\n  "keepDays": 30,\n  "machine": "off"\n}\n')
})

test('the plain collector reads the machine\'s figures from a second config, handed to it only while they are on', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  assert.deepEqual(commands(cfg, bins, '/d/conf').otelcol.args, ['--config=file:/d/conf/otelcol.yaml', `--config=file:/d/conf/${MACHINE_CONF}`])
  assert.deepEqual(commands({ ...cfg, machine: 'off' }, bins, '/d/conf').otelcol.args, ['--config=file:/d/conf/otelcol.yaml'])
  // no other service changes with it
  const on = commands(cfg, bins, '/d/conf')
  const off = commands({ ...cfg, machine: 'off' }, bins, '/d/conf')
  for (const s of SERVICES.filter(x => x !== 'otelcol')) assert.deepEqual(off[s], on[s], s)
  // the collector's sum says off, and only then, so a switch restarts the collector alone
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, templateVars(cfg, '/r'))])
  assert.equal(machineExtra(cfg), undefined)
  assert.equal(machineExtra({ machine: 'off' }), 'machine=off')
  assert.equal(joinExtra(undefined, undefined), undefined)
  assert.equal(joinExtra('a', undefined), 'a')
  assert.equal(joinExtra('a', 'b'), 'a\0b')
  const a = confSums(files, { otelcol: machineExtra(cfg) })
  const b = confSums(files, { otelcol: machineExtra({ machine: 'off' }) })
  assert.deepEqual(SERVICES.filter(s => a[s] !== b[s]), ['otelcol'])
  // Alloy is told in its environment
  assert.equal(alloyEnv({ ...cfg, collector: 'alloy' }).SKYGGN_GRAFANA_MACHINE, 'on')
  assert.equal(alloyEnv({ ...cfg, collector: 'alloy', machine: 'off' }).SKYGGN_GRAFANA_MACHINE, 'off')
})

test('the plain collector\'s second config: memory, swap, load and CPU use every 30 s, nothing per process, no host name, through the door\'s identity step', () => {
  const text = read(`grafana/conf/${MACHINE_CONF}`)
  const c = code(text)
  assert.match(c, /^receivers:\n {2}hostmetrics:\n {4}collection_interval: 30s\n {4}scrapers:\n/m)
  const scrapers = [...c.slice(c.indexOf('scrapers:'), c.indexOf('\nprocessors:')).matchAll(/^ {6}([a-z]+):/gm)].map(m => m[1])
  assert.deepEqual(scrapers, ['memory', 'paging', 'load', 'cpu'])
  // memory in all and available, not hostmetrics's own used (it leaves out what can be reclaimed)
  assert.match(c, /system\.memory\.limit: \{enabled: true\}/)
  assert.match(c, /system\.linux\.memory\.available: \{enabled: true\}/)
  assert.match(c, /system\.memory\.usage: \{enabled: false\}/)
  // nothing per process, nothing that names the machine
  assert.doesNotMatch(c, /\bprocess(es)?\b|resourcedetection|host\.name|host\.id|root_path|filesystem|network/)
  assert.match(c, /- \{key: service\.name, value: machine, action: upsert\}/)
  assert.match(c, /aggregate_on_attributes\("sum", \["state"\]\) where metric\.name == "system\.cpu\.time"/)
  // its own pipeline, through the door's identity step, to Prometheus alone
  assert.match(c, /metrics\/machine:\n {6}receivers: \[hostmetrics\]\n {6}processors: \[resource\/machine, transform\/machine, transform\/identity\]\n {6}exporters: \[otlp_http\/prometheus\]/)
  // what it names from the first config is there
  const base = read('grafana/conf/otelcol.yaml')
  assert.match(base, /^ {2}transform\/identity:/m)
  assert.match(base, /^ {2}otlp_http\/prometheus:/m)
  // it names no variable, so it renders as it is
  assert.doesNotMatch(text, /\$\{/)
})

test('under Docker the collector reads the same second config, mounted read-only alone, and nothing else is mounted for it', () => {
  const compose = read('grafana/docker-compose.yml')
  const otelcol = /^ {2}otelcol:\n([\s\S]*?)\n {2}grafana:\n/m.exec(compose)[1]
  assert.match(otelcol, /^ {4}command: \["--config=file:\/etc\/otelcol\/otelcol\.yaml", "--config=\$\{SKYGGN_GRAFANA_MACHINE_CONFIG:-file:\/etc\/otelcol\/otelcol-machine\.yaml\}"\]$/m)
  assert.match(otelcol, /^ {6}SKYGGN_GRAFANA_MACHINE: \$\{SKYGGN_GRAFANA_MACHINE:-on\}$/m)
  const volumes = /^ {4}volumes:\n((?: {6}- .*\n)+)/m.exec(`${otelcol}\n`)[1].trim().split('\n').map(l => l.trim().slice(2))
  assert.deepEqual(volumes, ['./conf/otelcol.yaml:/etc/otelcol/otelcol.yaml:ro', `./conf/${MACHINE_CONF}:/etc/otelcol/${MACHINE_CONF}:ro`])
  // no host folder, no /proc, /sys or / of the machine, no pid namespace of the host
  assert.doesNotMatch(code(otelcol), /\/proc|\/sys|hostfs|pid: *host|privileged|network_mode/)
  const comments = compose.split('\n').filter(l => l.startsWith('#')).join('\n')
  for (const name of ['SKYGGN_GRAFANA_MACHINE', 'SKYGGN_GRAFANA_MACHINE_CONFIG']) assert.ok(comments.includes(name), name)
})

test('Alloy reads the machine with its unix exporter, every 30 s unless SKYGGN_GRAFANA_MACHINE says off, named machine, into the door', () => {
  // the local template, the forward base, and the forward file as two lists render it: one without
  // the machine's group and one with it alone
  const contract = readContract(ROOT)
  const base = read(`grafana/alloy/${FORWARD_BASE}`)
  const texts = {
    'local.alloy': read('grafana/alloy/local.alloy'), [FORWARD_BASE]: base,
    [`${FORWARD_BASE} for usage,sessions`]: forwardText(base, contract, ['usage', 'sessions']),
    [`${FORWARD_BASE} for machine`]: forwardText(base, contract, ['machine']),
  }
  for (const [name, text] of Object.entries(texts)) {
    const c = code(text)
    assert.match(c, /prometheus\.exporter\.unix "machine" \{\s*set_collectors\s*= \["meminfo", "loadavg", "cpu"\]\s*include_exporter_metrics = false\s*\}/, name)
    // off: the target is dropped, so nothing is read
    assert.match(c, /rule \{\s*target_label = "__machine"\s*replacement\s*= sys\.env\("SKYGGN_GRAFANA_MACHINE"\)\s*\}\s*rule \{\s*source_labels = \["__machine"\]\s*regex\s*= "off"\s*action\s*= "drop"\s*\}/, name)
    // job and instance say machine: no host name in either
    assert.match(c, /target_label = "job"\s*replacement\s*= "machine"/, name)
    assert.match(c, /target_label = "instance"\s*replacement\s*= "machine"/, name)
    assert.match(c, /prometheus\.scrape "machine" \{\s*targets\s*= discovery\.relabel\.machine\.output\s*scrape_interval = "30s"/, name)
    assert.match(c, /regex\s*= "node_memory_\(MemTotal\|MemAvailable\|SwapTotal\|SwapFree\)_bytes\|node_load\(1\|5\|15\)\|node_cpu_seconds_total"\s*action\s*= "keep"/, name)
    // into the door's identity step, like every other record
    assert.match(c, /otelcol\.processor\.transform "machine" \{[\s\S]*?metrics = \[otelcol\.processor\.transform\.identity\.input\]/, name)
    assert.doesNotMatch(c, /"process(es)?"|textfile|filesystem|netdev/, name)
    // the scrape's own words for the host (server, net.host, the instance) are not kept: service.name alone
    assert.match(c, /otelcol\.processor\.transform "machine" \{[\s\S]*?context\s*= "resource"\s*statements = \["keep_keys\(attributes, \[\\"service\.name\\"\]\)"\]/, name)
  }
})

// --- the contract ---

test('the contract lists every figure of the machine and the card as class machine, in the group machine, and no list without machine lets one go', () => {
  const contract = readContract(ROOT)
  const svc = contract.services[MACHINE_SERVICE]
  assert.ok(svc, 'the machine service')
  const recs = contract.records.filter(r => r.service === MACHINE_SERVICE)
  for (const r of recs) {
    assert.equal(r.signal, 'metrics', r.name)
    assert.equal(r.class, 'machine', r.name)
    assert.equal(r.group, 'machine', r.name)
    assert.deepEqual(r.needs ?? [], [], r.name)
    // a figure's keys go with its record, which goes with machine alone
    for (const a of r.attributes) assert.deepEqual([a.class, a.place], ['machine', 'record'], `${r.name} ${a.key}`)
  }
  for (const a of svc.resource) assert.deepEqual([a.key, a.place], ['service.name', 'machine'], a.key)
  // on both paths the resource says machine and nothing else
  assert.deepEqual(svc.resource.map(a => a.key), ['service.name'])
  // what each path sends is there: the plain collector's, Alloy's, the poller's
  const names = new Set(recs.map(r => r.name))
  const plain = ['system.memory.limit', 'system.linux.memory.available', 'system.paging.usage', 'system.cpu.load_average.1m', 'system.cpu.load_average.5m',
    'system.cpu.load_average.15m', 'system.cpu.time', 'system.cpu.logical.count']
  const alloy = ['node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes', 'node_load1', 'node_load5', 'node_load15', 'node_cpu_seconds_total']
  const body = gpuBody([{ index: '0', model: 'X', utilization: 1, memoryUsed: 1, memoryTotal: 1, temperature: 1, power: 1 }])
  const gpu = body.resourceMetrics[0].scopeMetrics[0].metrics.map(m => m.name)
  for (const n of [...plain, ...alloy, ...gpu]) assert.ok(names.has(n), n)
  for (const m of body.resourceMetrics[0].scopeMetrics[0].metrics) {
    const r = recs.find(x => x.name === m.name)
    assert.deepEqual(r.attributes.map(a => a.key).sort(), m.gauge.dataPoints[0].attributes.map(a => a.key).sort(), m.name)
  }
  // a branch without machine lets none of them through, and keeps none of their keys: each group
  // alone that may stand alone, and every group but machine
  const every = contract.groups.map(g => g.name)
  const without = [['usage', 'sessions'], ['requests'], ['agents'], ['tools'], ['prompts'], ['sessions', 'productivity'], ['detail'], every.filter(g => g !== 'machine')]
  for (const list of without) {
    const branch = remoteBranch(contract, list)
    for (const n of names) assert.ok(!branch.includes(`"${n}"`), `${list.join(',')} names ${n}`)
    assert.ok(!branch.includes(`"${MACHINE_SERVICE}"`), list.join(','))
  }
  // with machine, every one of them goes
  for (const list of [['machine'], every]) {
    const branch = remoteBranch(contract, list)
    for (const n of names) assert.ok(branch.includes(`metric.name == "${n}"`), `${list.join(',')} does not name ${n}`)
  }
  // nothing that names a host or a card's serial number or UUID
  const keys = [...svc.resource, ...recs.flatMap(r => r.attributes)].map(a => a.key)
  for (const k of keys) assert.doesNotMatch(k, /host\.(name|id)|machine\.id|serial|uuid/i, k)
})

// --- the card ---

test('nvidia-smi is asked for the whole card\'s use, memory, temperature and power, by index and model, never its serial number or UUID', () => {
  assert.deepEqual(GPU_ARGS, ['--query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw', '--format=csv,noheader,nounits'])
  assert.equal(GPU_FIELDS.length, 7)
  assert.doesNotMatch(GPU_ARGS.join(' '), /uuid|serial|pid|process|compute-apps/i)
})

test('nvidia-smi\'s answer is read a card a line, what it cannot say left out, and a line that is no card ignored', () => {
  assert.deepEqual(parseGpus('0, Example GPU, 37, 6000, 16000, 52, 61.25\n'), [
    { index: '0', model: 'Example GPU', utilization: 37, memoryUsed: 6000, memoryTotal: 16000, temperature: 52, power: 61.25 },
  ])
  const two = parseGpus('0, NVIDIA A, 1, 2, 3, 4, 5.5\r\n1, NVIDIA B, 10, 20, 30, 40, [N/A]\n')
  assert.deepEqual(two.map(g => [g.index, g.model, g.power]), [['0', 'NVIDIA A', 5.5], ['1', 'NVIDIA B', null]])
  // a model name with a comma in it
  assert.equal(parseGpus('2, Card, Model 7, 0, 0, 1, 30, [Not Supported]')[0].model, 'Card, Model 7')
  assert.deepEqual(parseGpus(''), [])
  assert.deepEqual(parseGpus('NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.\n'), [])
  assert.deepEqual(parseGpus('x, Name, 1, 2, 3, 4, 5'), [])
})

test('the body: OpenTelemetry\'s hardware names and units, a point a card, the index and model as attributes, nothing when no card says anything', () => {
  const at = 1764000000000
  const body = gpuBody(parseGpus('0, Example GPU, 37, 6000, 16000, 52, 61.25\n1, Other, 0, 0, 8192, [N/A], [N/A]\n'), at)
  const rm = body.resourceMetrics[0]
  assert.deepEqual(rm.resource.attributes, [{ key: 'service.name', value: { stringValue: 'machine' } }])
  const ms = rm.scopeMetrics[0].metrics
  assert.deepEqual(ms.map(m => [m.name, m.unit]), [['hw.gpu.utilization', '1'], ['hw.gpu.memory.usage', 'By'], ['hw.gpu.memory.limit', 'By'], ['hw.temperature', 'Cel'], ['hw.power', 'W']])
  const point = (name, id) => ms.find(m => m.name === name).gauge.dataPoints.find(p => p.attributes[0].value.stringValue === id)
  assert.equal(point('hw.gpu.utilization', '0').asDouble, 0.37)
  assert.equal(point('hw.gpu.memory.usage', '0').asDouble, 6000 * 1048576)
  assert.equal(point('hw.gpu.memory.limit', '1').asDouble, 8192 * 1048576)
  assert.equal(point('hw.temperature', '0').asDouble, 52)
  assert.equal(point('hw.power', '0').asDouble, 61.25)
  // what the second card could not say is not sent as a number
  assert.equal(point('hw.temperature', '1'), undefined)
  assert.equal(point('hw.power', '1'), undefined)
  assert.deepEqual(point('hw.power', '0').attributes, [
    { key: 'hw.id', value: { stringValue: '0' } }, { key: 'hw.type', value: { stringValue: 'gpu' } }, { key: 'hw.model', value: { stringValue: 'Example GPU' } },
  ])
  assert.equal(point('hw.power', '0').timeUnixNano, String(BigInt(at) * 1000000n))
  assert.equal(gpuBody([]), null)
  assert.equal(gpuBody([{ index: '0', model: 'X', utilization: null, memoryUsed: null, memoryTotal: null, temperature: null, power: null }]), null)
  assert.doesNotMatch(JSON.stringify(body), /uuid|serial|host/i)
})

test('what went wrong with nvidia-smi, in one plain line', () => {
  assert.equal(gpuTrouble({ status: 0 }), null)
  assert.equal(gpuTrouble({ error: { code: 'ENOENT' } }), 'no nvidia-smi here')
  assert.equal(gpuTrouble({ error: { code: 'ETIMEDOUT' } }), 'nvidia-smi did not answer within 10 s')
  assert.equal(gpuTrouble({ status: 9, stderr: 'NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.\n' }),
    'nvidia-smi failed (exit 9: NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.)')
  assert.equal(gpuTrouble({ status: 6 }), 'nvidia-smi failed (exit 6)')
})

// --- the poller, against a made-up nvidia-smi ---

// A folder with a made-up nvidia-smi that prints what the file `answer` holds and exits with the code
// the file `code` holds; `none` leaves it out.
function fakeSmi(dir) {
  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  const smi = join(bin, 'nvidia-smi')
  writeFileSync(join(dir, 'answer'), '')
  writeFileSync(join(dir, 'code'), '0')
  writeFileSync(smi, `#!/bin/sh\necho "$@" >> ${JSON.stringify(join(dir, 'asked'))}\n/bin/cat ${JSON.stringify(join(dir, 'answer'))}\nexit "$(/bin/cat ${JSON.stringify(join(dir, 'code'))})"\n`)
  chmodSync(smi, 0o755)
  return {
    bin,
    answer: (text, code = 0) => { writeFileSync(join(dir, 'answer'), text); writeFileSync(join(dir, 'code'), String(code)) },
    none: () => rmSync(smi),
    asked: () => (existsSync(join(dir, 'asked')) ? readFileSync(join(dir, 'asked'), 'utf8') : ''),
  }
}

// A stand-in collector: every body POSTed to /v1/metrics, parsed.
async function standIn() {
  const got = []
  const server = createServer((q, r) => {
    let body = ''
    q.on('data', d => { body += d })
    q.on('end', () => { if (q.url === '/v1/metrics') got.push(JSON.parse(body)); r.end('{}') })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return { port: server.address().port, got, close: () => new Promise(done => server.close(done)) }
}

const pause = ms => new Promise(done => setTimeout(done, ms))
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
async function until(check, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (check()) return true; await pause(25) }
  return check()
}

function poller(dir, port, path) {
  const pidFile = join(dir, 'gpu.pid')
  let out = ''
  const child = spawn(process.execPath, [POLLER, '--port', String(port), '--pid-file', pidFile, '--every', '100'], {
    env: callerEnv({ PATH: path }), stdio: ['ignore', 'pipe', 'pipe'],
  })
  // kept in memory alone: output still in the pipe when a test kills the poller arrives after its folder is gone
  child.stdout.on('data', d => { out += d })
  writeFileSync(pidFile, `${child.pid}\n`)
  return { child, pidFile, out: () => out, exited: new Promise(done => child.on('exit', code => done(code))) }
}

test('the poller sends the card\'s figures to the collector\'s port, one point a card, from a good answer and from two cards', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-gpu-spec-'))
  const s = await standIn()
  const smi = fakeSmi(dir)
  smi.answer('0, Example GPU, 37, 6000, 16000, 52, 61.25\n')
  const p = poller(dir, s.port, smi.bin)
  try {
    assert.ok(await until(() => s.got.length >= 2), p.out())
    const ms = s.got[0].resourceMetrics[0].scopeMetrics[0].metrics
    assert.deepEqual(ms.map(m => m.name), ['hw.gpu.utilization', 'hw.gpu.memory.usage', 'hw.gpu.memory.limit', 'hw.temperature', 'hw.power'])
    assert.equal(ms[0].gauge.dataPoints[0].asDouble, 0.37)
    assert.match(smi.asked(), /^--query-gpu=index,name,utilization\.gpu,memory\.used,memory\.total,temperature\.gpu,power\.draw --format=csv,noheader,nounits$/m)
    smi.answer('0, NVIDIA A, 1, 2, 3, 4, 5\n1, NVIDIA B, 6, 7, 8, 9, 10\n')
    const before = s.got.length
    assert.ok(await until(() => s.got.length > before + 1))
    const last = s.got.at(-1).resourceMetrics[0].scopeMetrics[0].metrics
    for (const m of last) assert.deepEqual(m.gauge.dataPoints.map(d => d.attributes[0].value.stringValue), ['0', '1'], m.name)
    assert.match(p.out(), /sending the figures of 2 cards/)
  } finally {
    p.child.kill('SIGKILL')
    await s.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the poller carries on when nvidia-smi fails or is missing, sends nothing meanwhile, and sends again once it answers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-gpu-spec-'))
  const s = await standIn()
  const smi = fakeSmi(dir)
  smi.answer('NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.\n', 9)
  const p = poller(dir, s.port, smi.bin)
  try {
    assert.ok(await until(() => /nvidia-smi failed \(exit 9/.test(p.out())), p.out())
    await pause(400)
    assert.equal(s.got.length, 0)
    assert.ok(alive(p.child.pid))
    // said once, not at each reading
    assert.equal(p.out().split('\n').filter(l => l.includes('nvidia-smi failed')).length, 1)
    smi.none()
    assert.ok(await until(() => /no nvidia-smi here: no GPU figures this time/.test(p.out())), p.out())
    await pause(300)
    assert.equal(s.got.length, 0)
    assert.ok(alive(p.child.pid))
    // a card that answers again is sent again
    const again = fakeSmi(dir)
    again.answer('0, Example GPU, 1, 2, 3, 4, 5\n')
    assert.ok(await until(() => s.got.length > 0), p.out())
  } finally {
    p.child.kill('SIGKILL')
    await s.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the poller runs only while its pid file names it: gone or another\'s, it leaves', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-gpu-spec-'))
  const s = await standIn()
  const smi = fakeSmi(dir)
  smi.answer('0, X, 1, 2, 3, 4, 5\n')
  try {
    const a = poller(dir, s.port, smi.bin)
    assert.ok(await until(() => s.got.length > 0))
    rmSync(a.pidFile)
    assert.equal(await a.exited, 0)
    assert.match(a.out(), /the pid file no longer names this poller: leaving/)
    // a second poller named in the file: the first one leaves at its next reading, so two never run on
    const b = poller(dir, s.port, smi.bin)
    const c = poller(dir, s.port, smi.bin)
    assert.equal(await b.exited, 0)
    assert.ok(alive(c.child.pid))
    c.child.kill('SIGKILL')
    // with no file at all from the start, it leaves within its first moments
    const d = spawn(process.execPath, [POLLER, '--port', String(s.port), '--pid-file', join(dir, 'never.pid'), '--every', '100'], { stdio: 'ignore' })
    assert.equal(await new Promise(done => d.on('exit', done)), 0)
  } finally {
    await s.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- --machine and --gpu, as start and up take them ---

// A made-up nvidia-smi beside the stub docker: one card, or one that fails.
function fakeSmiIn(bin, { fails = false } = {}) {
  const smi = join(bin, 'nvidia-smi')
  writeFileSync(smi, fails
    ? '#!/bin/sh\necho "NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver." >&2\nexit 9\n'
    : '#!/bin/sh\necho "0, Example GPU, 37, 6000, 16000, 52, 61.25"\n')
  chmodSync(smi, 0o755)
}
const gpuPid = data => { try { return Number(readFileSync(join(data, 'run', 'gpu.pid'), 'utf8')) } catch { return 0 } }
const isPoller = pid => procText(pid, 'cmdline').includes(join(ROOT, 'scripts', 'grafana-gpu.mjs'))

test('--gpu and --machine are for start and up, take on or off, and are refused before anything starts', async () => {
  for (const [args, line] of [
    [['on', '--gpu', 'on'], '--gpu is for start and up'],
    [['status', '--machine', 'off'], '--machine is for start and up'],
    [['start', '--machine', 'maybe'], '--machine takes on or off, not "maybe"'],
    [['up', '--gpu', '1'], '--gpu takes on or off, not "1"'],
  ]) {
    const r = await cliAsync(args, { SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 1, args.join(' '))
    assert.equal(r.err.trim(), line, args.join(' '))
  }
})

test('under Docker, start --gpu on starts the card\'s poller once, status says so, --gpu off and stop stop it, and the choice is remembered', { timeout: 120_000 }, async () => {
  const c = await startCase('ok')
  fakeSmiIn(c.docker.PATH)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const env = { ...c.env, SKYGGN_GRAFANA_GPU_EVERY_MS: '1000' }
  const pids = []
  try {
    const r = await cliAsync(['start', '--yes', '--gpu', 'on', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lines(r.out).includes('GPU figures every 30 s (nvidia-smi)'), r.out)
    const pid = gpuPid(data)
    pids.push(pid)
    assert.ok(running(pid) && isPoller(pid))
    assert.deepEqual(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).gpu, 'on')
    // it reads the card and sends to the collector's own port
    const log = join(data, 'run', 'gpu.log')
    for (let i = 0; i < 100 && !/sending the figures of 1 card/.test(existsSync(log) ? readFileSync(log, 'utf8') : ''); i++) await pause(50)
    assert.match(readFileSync(log, 'utf8'), /sending the figures of 1 card/)
    // never twice: a second start leaves the one that runs
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(gpuPid(data), pid)
    assert.ok(!again.out.includes('GPU figures every'), again.out)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`gpu          on, every 30 s: the poller runs (pid ${pid}); start --gpu off stops it`), st.out)
    assert.ok(!st.out.includes('machine '), st.out)
    // --gpu off stops it and forgets the choice
    const off = await cliAsync(['start', '--gpu', 'off', '--settings', c.file], env)
    assert.ok(lines(off.out).includes('GPU figures off: stopped the poller'), off.out)
    assert.ok(!running(pid))
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).gpu, undefined)
    assert.ok(!(await cliAsync(['status', '--settings', c.file], env)).out.includes('gpu '))
    // on again, then stop: gone with the stack
    await cliAsync(['start', '--gpu', 'on', '--settings', c.file], env)
    const second = gpuPid(data)
    pids.push(second)
    assert.ok(running(second) && second !== pid)
    const s = await cliAsync(['stop', '--settings', c.file], env)
    assert.ok(lines(s.out).includes('stopped the GPU poller'), s.out)
    assert.ok(!running(second))
    assert.ok(!existsSync(join(data, 'run', 'gpu.pid')))
  } finally {
    killAll(pids.filter(Boolean))
    c.done()
  }
})

test('start --gpu on with no nvidia-smi says so in one plain line and starts the rest; one that fails is tried by the poller', { timeout: 60_000 }, async () => {
  const c = await startCase('ok')
  const data = c.env.SKYGGN_GRAFANA_DATA
  const pids = []
  try {
    const r = await cliAsync(['start', '--yes', '--gpu', 'on', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out).filter(l => /nvidia-smi|\bGPU\b/.test(l)).join('\n'), 'no nvidia-smi here: no GPU figures (the rest of the stack runs)')
    assert.match(c.docker.log(), /\bup -d\b/)
    assert.equal(gpuPid(data), 0)
    // one that fails now: started all the same, and it says why it has nothing yet
    fakeSmiIn(c.docker.PATH, { fails: true })
    const f = await cliAsync(['start', '--settings', c.file], c.env)
    assert.ok(lines(f.out).includes('GPU figures every 30 s, once nvidia-smi answers (nvidia-smi failed (exit 9: NVIDIA-SMI has failed because it couldn\'t communicate with the NVIDIA driver.))'), f.out)
    pids.push(gpuPid(data))
    assert.ok(running(pids[0]))
  } finally {
    await cliAsync(['stop', '--settings', c.file], c.env)
    for (const pid of pids) assert.ok(!running(pid))
    killAll(pids.filter(Boolean))
    c.done()
  }
})

test('under Docker, --machine off hands compose the first config again and SKYGGN_GRAFANA_MACHINE=off, recreates the collector alone, and status says so', { timeout: 60_000 }, async () => {
  const c = await startCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const upEnv = () => c.docker.envLog().split(/\n(?=\S)/).filter(b => /^compose .* up -d/.test(b))
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    assert.match(upEnv().at(-1), /\n {2}SKYGGN_GRAFANA_MACHINE=on\n/)
    assert.match(upEnv().at(-1), /\n {2}SKYGGN_GRAFANA_MACHINE_CONFIG=file:\/etc\/otelcol\/otelcol-machine\.yaml\n/)
    const labels = () => Object.fromEntries(readFileSync(join(c.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t')))
    const before = labels()
    const off = await cliAsync(['start', '--machine', 'off', '--settings', c.file], env)
    assert.equal(off.code, 0, off.err + off.out)
    assert.equal(upEnv().length, 2)
    assert.match(upEnv().at(-1), /\n {2}SKYGGN_GRAFANA_MACHINE=off\n/)
    assert.match(upEnv().at(-1), /\n {2}SKYGGN_GRAFANA_MACHINE_CONFIG=file:\/etc\/otelcol\/otelcol\.yaml\n/)
    assert.ok(lines(off.out).includes('its configs or its arguments changed since it started: restarting otelcol'), off.out)
    const after = labels()
    assert.deepEqual(SERVICES.filter(s => before[s] !== after[s]), ['otelcol'])
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).machine, 'off')
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes('machine      off: the machine\'s memory and load are not collected (start --machine on collects them)'), st.out)
    // remembered: a plain start keeps it off and runs compose no more
    await cliAsync(['start', '--settings', c.file], env)
    assert.equal(upEnv().length, 2)
    const on = await cliAsync(['start', '--machine', 'on', '--settings', c.file], env)
    assert.equal(upEnv().length, 3)
    assert.match(upEnv().at(-1), /\n {2}SKYGGN_GRAFANA_MACHINE=on\n/)
    assert.deepEqual(labels(), before, on.out)
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).machine, undefined)
    assert.ok(!(await cliAsync(['status', '--settings', c.file], env)).out.includes('machine '))
  } finally {
    c.done()
  }
})

test('the native stack: a start whose collector fails readiness stops the card\'s poller with the stack, and leaves no gpu.pid', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const bin = join(c.dir, 'smi')
  mkdirSync(bin)
  fakeSmiIn(bin)
  const env = { ...c.env, PATH: `${bin}:${c.env.PATH}`, SKYGGN_GRAFANA_GPU_EVERY_MS: '1000' }
  const pids = []
  try {
    const first = await s.run(['start', '--native', '--yes', '--gpu', 'on', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err + first.out)
    pids.push(gpuPid(data))
    assert.ok(running(pids[0]) && isPoller(pids[0]))
    // a change that restarts the collector, which then never becomes ready
    const failed = await s.run(['start', '--machine', 'off', '--settings', c.file], { ...env, SKYGGN_SPEC_FAIL: 'otelcol' })
    assert.equal(failed.code, 1, failed.err + failed.out)
    assert.match(failed.err, /^otelcol did not become ready; stopped the stack and the GPU poller\. Log: /m)
    assert.ok(!running(pids[0]), 'the poller outlived the stack')
    assert.ok(!existsSync(join(data, 'run', 'gpu.pid')))
    for (const svc of SERVICES) assert.ok(!existsSync(join(data, 'run', `${svc}.pid`)) || !running(pidOf(data, svc)), svc)
  } finally {
    await cliAsync(['down'], env)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
    killAll(pids.filter(Boolean))
    c.done()
  }
})

test('the native stack: --machine off restarts the collector alone without its second config, on brings it back, and the card\'s poller stops with down', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const bin = join(c.dir, 'smi')
  mkdirSync(bin)
  fakeSmiIn(bin)
  const env = { ...c.env, PATH: `${bin}:${c.env.PATH}` }
  const args = () => procText(pidOf(data, 'otelcol'), 'cmdline')
  const pids = []
  try {
    const first = await s.run(['start', '--native', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err + first.out)
    assert.match(args(), /--config=file:\S+\/conf\/otelcol-machine\.yaml/)
    const off = await s.run(['up', '--machine', 'off'], env)
    assert.equal(off.code, 0, off.err + off.out)
    assert.equal(lines(off.out)[0], 'its configs or its arguments changed since it started: restarting otelcol')
    assert.doesNotMatch(args(), /otelcol-machine\.yaml/)
    assert.equal(s.starts().length, SERVICES.length + 1)
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).machine, 'off')
    const on = await s.run(['up', '--machine', 'on', '--gpu', 'on'], env)
    assert.equal(lines(on.out)[0], 'its configs or its arguments changed since it started: restarting otelcol')
    assert.match(args(), /otelcol-machine\.yaml/)
    assert.ok(lines(on.out).includes('GPU figures every 30 s (nvidia-smi)'), on.out)
    pids.push(gpuPid(data))
    assert.ok(running(pids[0]) && isPoller(pids[0]))
    const d = await cliAsync(['down'], env)
    assert.match(lines(d.out)[0], /^stopped .*, the GPU poller; data kept in /)
    assert.ok(!running(pids[0]))
  } finally {
    await cliAsync(['down'], env)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
    killAll(pids.filter(Boolean))
    c.done()
  }
})
