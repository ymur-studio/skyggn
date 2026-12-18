// The machine's own figures (memory, swap, load, CPU use) and the graphics card's (use, memory,
// temperature, power): what collects them on each path, the choice and where it is saved, the
// card's poller against a made-up nvidia-smi on the PATH, the contract's word on them, and --machine
// and --gpu as start and up take them, against a stub docker and a served stack (grafana-fakes.mjs).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  FORWARD_BASE, HANDED_ONLY, MACHINE_CONF, MACHINE_MAC_CONF, SERVICES, forwardText, alloyEnv, alloyPort, carried, collectorExtra, commands, confFiles, confSums, config, gpuOf,
  handedFiles, handedOf, identityOf, joinExtra, machineExtra, machineOf, nativeSumsOf, readContract, readSaved, readerOf, remoteBranch, render, savedWith, switchFlag, templateVars,
} from '../lib/grafana.mjs'
import { expected } from '../lib/grafana-model.mjs'
import { composeYaml } from '../lib/compose-yaml.mjs'
import { GPU_ARGS, GPU_FIELDS, MACHINE_SERVICE, gpuBody, gpuTrouble, parseGpus } from '../lib/grafana-gpu.mjs'
import { CLI, callerEnv, endAll as killAll, quietOffset } from './fakes.mjs'
import { NO_CONFIG, asMac, cliAsync, lines, pidOf, procText, running, servedStack, startCase } from './grafana-fakes.mjs'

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
  assert.match(c, /^receivers:\n {2}host_metrics:\n {4}collection_interval: 30s\n {4}scrapers:\n/m)
  const scrapers = [...c.slice(c.indexOf('scrapers:'), c.indexOf('\nprocessors:')).matchAll(/^ {6}([a-z]+):/gm)].map(m => m[1])
  assert.deepEqual(scrapers, ['memory', 'paging', 'load', 'cpu'])
  // memory in all and available, not the receiver's own used (it leaves out what can be reclaimed)
  assert.match(c, /system\.memory\.limit: \{enabled: true\}/)
  assert.match(c, /system\.linux\.memory\.available: \{enabled: true\}/)
  assert.match(c, /system\.memory\.usage: \{enabled: false\}/)
  // nothing per process, nothing that names the machine
  assert.doesNotMatch(c, /\bprocess(es)?\b|resourcedetection|host\.name|host\.id|root_path|filesystem|network/)
  // named machine in the transform's resource context, before anything reads the metrics
  assert.match(c, /^ {2}transform\/machine:\n {4}error_mode: propagate\n {4}metric_statements:\n {6}- context: resource\n {8}statements:\n {10}- set\(attributes\["service\.name"\], "machine"\)\n {6}- context: metric\n/m)
  assert.match(c, /aggregate_on_attributes\("sum", \["state"\]\) where metric\.name == "system\.cpu\.time"/)
  // its own pipeline, through the door's identity step, to Prometheus alone
  assert.match(c, /metrics\/machine:\n {6}receivers: \[host_metrics\]\n {6}processors: \[transform\/machine, transform\/identity\]\n {6}exporters: \[otlp_http\/prometheus\]/)
  // what it names from the first config is there
  const base = read('grafana/conf/otelcol.yaml')
  assert.match(base, /^ {2}transform\/identity:/m)
  assert.match(base, /^ {2}otlp_http\/prometheus:/m)
  // it names no variable, so it renders as it is
  assert.doesNotMatch(text, /\$\{/)
})

// What OpenTelemetry's standard build lost at 0.167.0 (the resource, attributes and span processors; the Jaeger and
// Zipkin parts), and a name it keeps only as an alias of another, by kind.
const LOST = ['resource', 'attributes', 'span', 'jaeger', 'zipkin', 'hostmetrics']

test('the plain collector\'s configs use nothing the standard build lost, and the door\'s identity step is the last of every pipeline', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  // every file the collector is handed, with the machine's figures on
  const handed = commands(cfg, bins, '/d/conf').otelcol.args.map(a => a.replace(/^--config=file:\/d\/conf\//, ''))
  assert.ok(handed.includes(MACHINE_CONF) && handed.includes('otelcol.yaml'), handed.join(' '))
  for (const rel of handed) {
    const doc = composeYaml(read(`grafana/conf/${rel}`))
    const pipelines = Object.entries(doc.service?.pipelines ?? {})
    const named = [
      ...['receivers', 'processors', 'exporters', 'connectors', 'extensions'].flatMap(k => Object.keys(doc[k] ?? {})),
      ...pipelines.flatMap(([, p]) => [...(p.receivers ?? []), ...(p.processors ?? []), ...(p.exporters ?? [])]),
    ]
    assert.ok(named.length, rel)
    for (const name of named) assert.ok(!LOST.includes(name.split('/')[0]), `${rel}: ${name}`)
    for (const [name, p] of pipelines) {
      // the identity step is in it, and nothing after it but what holds identity back too
      const steps = p.processors ?? []
      const at = steps.indexOf('transform/identity')
      assert.ok(at >= 0, `${rel}: ${name} has no identity step`)
      assert.deepEqual(steps.slice(at).filter(x => !x.endsWith('/identity')), [], `${rel}: ${name}`)
    }
  }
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
    assert.match(c, /regex\s*= "node_memory_\(MemTotal\|MemAvailable\|SwapTotal\|SwapFree\|total\|free\|inactive\|swap_total\|swap_used\)_bytes\|node_load\(1\|5\|15\)\|node_cpu_seconds_total"\s*action\s*= "keep"/, name)
    // into the door's identity step, like every other record
    assert.match(c, /otelcol\.processor\.transform "machine" \{[\s\S]*?metrics = \[otelcol\.processor\.transform\.identity\.input\]/, name)
    assert.doesNotMatch(c, /"process(es)?"|textfile|filesystem|netdev/, name)
    // the scrape's own words for the host (server, net.host, the instance) are not kept: service.name alone
    assert.match(c, /otelcol\.processor\.transform "machine" \{[\s\S]*?context\s*= "resource"\s*statements = \["keep_keys\(attributes, \[\\"service\.name\\"\]\)"\]/, name)
  }
})

// The memory names Alloy's unix exporter gives on each system: on Linux node_memory_<key>_bytes of each
// key of /proc/meminfo (a bracket read as an underscore), on a Mac those of the try's exporter page
// (alloy-exporter.txt).
const MEMINFO = ['MemTotal', 'MemFree', 'MemAvailable', 'Buffers', 'Cached', 'SwapCached', 'Active', 'Inactive', 'Active(anon)', 'Inactive(anon)', 'Active(file)', 'Inactive(file)',
  'Unevictable', 'Mlocked', 'SwapTotal', 'SwapFree', 'Dirty', 'Writeback', 'AnonPages', 'Mapped', 'Shmem', 'KReclaimable', 'Slab', 'SReclaimable', 'SUnreclaim', 'KernelStack',
  'PageTables', 'SecPageTables', 'NFS_Unstable', 'Bounce', 'WritebackTmp', 'CommitLimit', 'Committed_AS', 'VmallocTotal', 'VmallocUsed', 'VmallocChunk', 'Percpu',
  'HardwareCorrupted', 'AnonHugePages', 'ShmemHugePages', 'ShmemPmdMapped', 'FileHugePages', 'FilePmdMapped', 'Balloon', 'Hugetlb', 'DirectMap4k', 'DirectMap2M', 'DirectMap1G']
const LINUX_MEMORY = MEMINFO.map(k => `node_memory_${k.replace('(', '_').replace(')', '')}_bytes`)
const MAC_MEMORY = ['node_memory_active_bytes', 'node_memory_compressed_bytes', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_internal_bytes',
  'node_memory_purgeable_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes', 'node_memory_swapped_in_bytes_total', 'node_memory_swapped_out_bytes_total',
  'node_memory_total_bytes', 'node_memory_wired_bytes']

test('Alloy\'s keep rule is one for both systems: on Linux it keeps the four memory names it kept, on a Mac the five the overview reads, and nothing else of either', () => {
  for (const name of ['local.alloy', FORWARD_BASE]) {
    const c = code(read(`grafana/alloy/${name}`))
    const regex = /prometheus\.relabel "machine" \{[\s\S]*?regex\s*= "([^"]+)"\s*action\s*= "keep"/.exec(c)[1]
    // Prometheus's relabel regexes are anchored at both ends
    const keeps = n => new RegExp(`^(?:${regex})$`).test(n)
    assert.deepEqual(LINUX_MEMORY.filter(keeps), ['node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes'], name)
    assert.deepEqual(MAC_MEMORY.filter(keeps), ['node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes', 'node_memory_total_bytes'], name)
    assert.deepEqual(['node_load1', 'node_load5', 'node_load15', 'node_load10', 'node_cpu_seconds_total', 'node_cpu_guest_seconds_total', 'up', 'scrape_duration_seconds'].filter(keeps), ['node_load1', 'node_load5', 'node_load15', 'node_cpu_seconds_total'], name)
    // its comment says what each system reads
    assert.match(read(`grafana/alloy/${name}`), /reads \/proc on Linux and the system's own counters on macOS/, name)
  }
})

test('on macOS alone the plain collector is handed a third config after the second while the figures are on: the memory\'s use by state on, swap off, and nothing else', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  const args = (c, platform) => commands(c, bins, '/d/conf', platform).otelcol.args
  assert.deepEqual(args(cfg, 'darwin'), ['--config=file:/d/conf/otelcol.yaml', `--config=file:/d/conf/${MACHINE_CONF}`, `--config=file:/d/conf/${MACHINE_MAC_CONF}`])
  assert.deepEqual(args(cfg, 'linux'), ['--config=file:/d/conf/otelcol.yaml', `--config=file:/d/conf/${MACHINE_CONF}`])
  assert.deepEqual(args({ ...cfg, machine: 'off' }, 'darwin'), ['--config=file:/d/conf/otelcol.yaml'])
  // the command's own system unless told
  assert.deepEqual(commands(cfg, bins, '/d/conf').otelcol.args, args(cfg, process.platform))
  // Alloy is handed no config of grafana/conf on either system
  const alloy = { ...cfg, collector: 'alloy' }
  alloy.ports.alloyHttp = alloyPort({}, alloy.ports)
  assert.deepEqual(args(alloy, 'darwin'), args(alloy, 'linux'))
  assert.ok(!args(alloy, 'darwin').some(a => a.includes(MACHINE_MAC_CONF)))
  // every other service is started alike on both systems
  for (const s of SERVICES.filter(x => x !== 'otelcol')) assert.deepEqual(commands(cfg, bins, '/d/conf', 'darwin')[s], commands(cfg, bins, '/d/conf', 'linux')[s], s)
  assert.deepEqual(HANDED_ONLY, [MACHINE_MAC_CONF])
  assert.deepEqual(handedOf(commands(cfg, bins, '/d/conf', 'darwin')), [MACHINE_MAC_CONF])
  assert.deepEqual(handedOf(commands(cfg, bins, '/d/conf', 'linux')), [])
  assert.deepEqual(handedOf(commands({ ...cfg, machine: 'off' }, bins, '/d/conf', 'darwin')), [])
  assert.equal(readerOf(MACHINE_MAC_CONF), 'otelcol')
  // what it holds: the one metric on, merged into the second config's memory scraper, swap off in its
  // paging scraper (a Mac's reads 0 whatever its swap holds), and nothing else
  const text = read(`grafana/conf/${MACHINE_MAC_CONF}`)
  assert.deepEqual(composeYaml(text), { receivers: { host_metrics: { scrapers: { memory: { metrics: { 'system.memory.usage': { enabled: 'true' } } }, paging: { metrics: { 'system.paging.usage': { enabled: 'false' } } } } } } })
  assert.doesNotMatch(text, /\$\{/)
  // the second config turns it off, so Linux's collector never sends it
  assert.match(code(read(`grafana/conf/${MACHINE_CONF}`)), /system\.memory\.usage: \{enabled: false\}/)
  // the words a person may read in it
  assert.match(text, /Available is free plus inactive; used is the rest \(active, wired and\n# compressed\), which is not \w+ Monitor's Memory Used\./)
})

// Every kind of config a stack is started with, natively and under Docker.
const KINDS = {
  plain: {},
  'machine off': { machine: 'off' },
  'identity keep': { identity: 'keep' },
  'machine off, identity keep': { machine: 'off', identity: 'keep' },
  'gpu on': { gpu: 'on' },
  'Grafana Admin': { anonymousRole: 'Admin' },
  'Alloy': { collector: 'alloy' },
  'Alloy, machine off': { collector: 'alloy', machine: 'off' },
  'Alloy, identity keep': { collector: 'alloy', identity: 'keep' },
  'Alloy forwarding machine': { collector: 'alloy', forward: { url: 'https://otlp.example.test/otlp', user: '123456', tokenFile: '/cfg/remote.token', share: ['usage', 'sessions', 'machine'], label: 'desk' } },
  'Alloy forwarding, machine off': { collector: 'alloy', machine: 'off', forward: { url: 'https://otlp.example.test/otlp', user: '123456', tokenFile: '/cfg/remote.token', share: ['usage', 'sessions', 'machine'] } },
  'Alloy alone': { collector: 'alloy', stores: 'off', forward: { url: 'https://otlp.example.test/otlp', user: '123456', tokenFile: '/cfg/remote.token', share: ['machine'] } },
}
const kindCfg = over => {
  const env = { SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '20000', SKYGGN_GRAFANA_CONFIG: '/cfg/grafana.json' }
  const cfg = Object.assign(config(env, '/home/x'), over)
  cfg.ports.alloyHttp = alloyPort(env, cfg.ports)
  return cfg
}

test('the Mac\'s config counts in a sum only where it is handed: every Linux and Docker sum is the same with and without it on disk, and only the Mac\'s collector sum moves with it and with the figures', () => {
  const BINS = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  const compose = read('grafana/docker-compose.yml').trim()
  const composeAlloy = read('grafana/docker-compose.alloy.yml').trim()
  // the configs as they are on disk, and a copy of the folder without the Mac's file
  const bare = mkdtempSync(join(tmpdir(), 'skyggn-mac-conf-'))
  let disk
  try {
    cpSync(join(ROOT, 'grafana', 'conf'), bare, { recursive: true })
    rmSync(join(bare, MACHINE_MAC_CONF))
    disk = { with: confFiles(join(ROOT, 'grafana', 'conf')), without: confFiles(bare) }
  } finally {
    rmSync(bare, { recursive: true, force: true })
  }
  assert.ok(disk.with.some(([rel]) => rel === MACHINE_MAC_CONF) && !disk.without.some(([rel]) => rel === MACHINE_MAC_CONF))
  assert.equal(disk.with.length, disk.without.length + 1)
  // as nativeSums and dockerSums in scripts/grafana.mjs work them out
  const native = (files, cfg, platform) => nativeSumsOf(files.map(([rel, text]) => [rel, render(text, templateVars(cfg, '/r'))]), commands(cfg, BINS, '/d/conf', platform),
    { otelcol: joinExtra(collectorExtra(cfg, ROOT), machineExtra(cfg)) })
  const docker = (files, cfg) => confSums(files, {
    '*': compose, grafana: cfg.anonymousRole,
    otelcol: `${cfg.collector === 'alloy' ? `${composeAlloy}\0${collectorExtra(cfg, ROOT, 'docker')}\0` : ''}identity=${identityOf(cfg)}${machineOf(cfg) === 'off' ? '\0machine=off' : ''}`,
  })
  const moved = (a, b) => SERVICES.filter(s => a[s] !== b[s])
  for (const [kind, over] of Object.entries(KINDS)) {
    const cfg = kindCfg(over)
    assert.deepEqual(native(disk.with, cfg, 'linux'), native(disk.without, cfg, 'linux'), `Linux, ${kind}`)
    if (cfg.stores !== 'off') assert.deepEqual(docker(disk.with, cfg), docker(disk.without, cfg), `Docker, ${kind}`)
    // on a Mac it counts only with the plain collector and the figures on, and for the collector alone
    const mac = moved(native(disk.with, cfg, 'darwin'), native(disk.without, cfg, 'darwin'))
    assert.deepEqual(mac, cfg.collector !== 'alloy' && machineOf(cfg) === 'on' ? ['otelcol'] : [], `macOS, ${kind}`)
    // and the Mac differs from Linux in the collector's sum alone, and only where it is handed
    assert.deepEqual(moved(native(disk.with, cfg, 'darwin'), native(disk.with, cfg, 'linux')), mac, `macOS against Linux, ${kind}`)
  }
  // on a Mac: the figures on and off move the collector's alone, and so does an edit to the file, only while on
  const on = kindCfg({})
  const off = kindCfg({ machine: 'off' })
  assert.deepEqual(moved(native(disk.with, on, 'darwin'), native(disk.with, off, 'darwin')), ['otelcol'])
  const edited = disk.with.map(([rel, text]) => [rel, rel === MACHINE_MAC_CONF ? `${text}# changed\n` : text])
  assert.deepEqual(moved(native(disk.with, on, 'darwin'), native(edited, on, 'darwin')), ['otelcol'])
  assert.deepEqual(moved(native(disk.with, off, 'darwin'), native(edited, off, 'darwin')), [])
  assert.deepEqual(moved(native(disk.with, on, 'linux'), native(edited, on, 'linux')), [])
  assert.deepEqual(moved(docker(disk.with, on), docker(edited, on)), [])
  // a file no service owns still counts for all five (readerOf's null), so readerOf must know this one
  assert.deepEqual(moved(confSums(disk.with), confSums([...disk.with, ['new.yaml', 'x']])), SERVICES)
  assert.deepEqual(moved(confSums(disk.with, {}, [MACHINE_MAC_CONF]), confSums(edited, {}, [MACHINE_MAC_CONF])), ['otelcol'])
  // up writes it into the data folder only where it is handed
  const rels = (cfg, platform) => handedFiles(disk.with, handedOf(commands(cfg, BINS, '/d/conf', platform))).map(([rel]) => rel)
  assert.deepEqual(rels(on, 'linux'), disk.without.map(([rel]) => rel))
  assert.deepEqual(rels(on, 'darwin'), disk.with.map(([rel]) => rel))
  assert.deepEqual(rels(off, 'darwin'), disk.without.map(([rel]) => rel))
  const up = read('scripts/grafana.mjs')
  assert.match(up, /for \(const \[rel, text\] of alone \? \[\] : handedFiles\(renderAll\(ROOT, templateVars\(cfg, ROOT\)\), handedOf\(commands\(cfg, bins\(cfg\), conf\)\)\)\) \{/)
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
  // and a Mac's: the plain collector's memory by state, Alloy's names there
  const mac = ['system.memory.usage', 'node_memory_total_bytes', 'node_memory_free_bytes', 'node_memory_inactive_bytes', 'node_memory_swap_total_bytes', 'node_memory_swap_used_bytes']
  assert.deepEqual(recs.filter(r => r.system === 'macos').map(r => r.name), mac)
  assert.deepEqual(recs.filter(r => r.system === 'linux').map(r => r.name), ['system.linux.memory.available', 'system.paging.usage', 'node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes'])
  assert.deepEqual(recs.filter(r => r.system !== undefined && !['linux', 'macos'].includes(r.system)), [])
  assert.deepEqual(recs.find(r => r.name === 'system.memory.usage').attributes.map(a => [a.key, a.place]), [['state', 'record']])
  for (const n of mac) assert.match(recs.find(r => r.name === n).meaning, /on macOS\)$/, n)
  const body = gpuBody([{ index: '0', model: 'X', utilization: 1, memoryUsed: 1, memoryTotal: 1, temperature: 1, power: 1 }])
  const gpu = body.resourceMetrics[0].scopeMetrics[0].metrics.map(m => m.name)
  for (const n of [...plain, ...alloy, ...mac, ...gpu]) assert.ok(names.has(n), n)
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

test('which system sends a figure is the checks\' alone to read: every list, the branch and the model are the same without it, and every list with machine carries the Mac\'s names', () => {
  const contract = readContract(ROOT)
  const unmarked = structuredClone(contract)
  for (const r of unmarked.records) delete r.system
  assert.ok(contract.records.some(r => r.system !== undefined))
  const every = contract.groups.map(g => g.name)
  const lists = [['machine'], ['usage', 'sessions', 'machine'], every, every.filter(g => g !== 'machine'), ['usage', 'sessions']]
  for (const list of lists) {
    assert.equal(remoteBranch(contract, list), remoteBranch(unmarked, list), list.join(','))
    assert.deepEqual(carried(contract, list), carried(unmarked, list), list.join(','))
    assert.deepEqual(expected(contract, list), expected(unmarked, list), list.join(','))
  }
  // the six go in every list that holds machine, as every machine record does, and in none that does not
  const mac = contract.records.filter(r => r.system === 'macos').map(r => r.name)
  assert.equal(mac.length, 6)
  for (const list of lists) {
    const names = carried(contract, list).records.map(r => r.name)
    for (const n of mac) assert.equal(names.includes(n), list.includes('machine'), `${list.join(',')} ${n}`)
  }
  // the three places that write or model a list read no system: a spec of their text, so a later read is seen
  const lib = read('scripts/lib/grafana.mjs')
  const model = read('scripts/lib/grafana-model.mjs')
  for (const [name, text] of [['remoteBranch', lib], ['carried', lib], ['expected', model]]) {
    const at = text.indexOf(`export function ${name}(`)
    assert.ok(at >= 0, name)
    const body = text.slice(at, text.indexOf('\n}\n', at))
    assert.doesNotMatch(body, /\.system\b|\['system'\]/, name)
  }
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

test('on a Mac the native stack hands the collector the memory\'s states after its second config while the figures are on, writes that file there, and --machine off takes both away', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const mac = asMac(c.dir)
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const env = { ...c.env, SKYGGN_GRAFANA_CACHE: mac.cache, NODE_OPTIONS: mac.NODE_OPTIONS }
  const args = () => procText(pidOf(data, 'otelcol'), 'cmdline')
  const conf = join(data, 'conf')
  try {
    const u = await s.run(['up'], env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.ok(args().includes(`--config=file:${join(conf, 'otelcol.yaml')} --config=file:${join(conf, MACHINE_CONF)} --config=file:${join(conf, MACHINE_MAC_CONF)}`), args())
    assert.equal(readFileSync(join(conf, MACHINE_MAC_CONF), 'utf8'), read(`grafana/conf/${MACHINE_MAC_CONF}`))
    const off = await s.run(['up', '--machine', 'off'], env)
    assert.equal(off.code, 0, off.err + off.out)
    assert.equal(lines(off.out)[0], 'its configs or its arguments changed since it started: restarting otelcol')
    assert.doesNotMatch(args(), /otelcol-machine/)
    const on = await s.run(['up', '--machine', 'on'], env)
    assert.equal(lines(on.out)[0], 'its configs or its arguments changed since it started: restarting otelcol')
    assert.ok(args().includes(`--config=file:${join(conf, MACHINE_CONF)} --config=file:${join(conf, MACHINE_MAC_CONF)}`), args())
    // nothing changed since: nothing restarts
    const again = await s.run(['up'], env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.doesNotMatch(again.out, /restarting/)
  } finally {
    await cliAsync(['down'], env)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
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
    // on Linux the Mac's third config is neither handed nor written
    assert.doesNotMatch(args(), /otelcol-machine-macos/)
    assert.ok(!existsSync(join(data, 'conf', MACHINE_MAC_CONF)))
    assert.ok(existsSync(join(data, 'conf', MACHINE_CONF)))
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
