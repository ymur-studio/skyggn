import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  alloyOf, ALLOY_PORT, PORTS, QUEUE_BYTES, SERVICES, versionsOf, alloyArgs, alloyEnv, alloyPort, alloyTemplate, asksFirst, build, collectorExtra,
  commands, confFiles, confSums, config, flagRefusal, nativeSumsOf, forwardLines, forwardQuestion, forwardState, hideSecrets, normalUrl, ports, queueDir,
  queueFileHolds, queueName, readContract, readSaved, render, savedText, savedWith, shownName, switchLine, templateVars, toRefusal, tokenFileId, tokenFileOf, tokenFileRefusal, othersCan, sends, alloyText, changeLines,
  userRefusal, wanted, LABEL_RULE, TOKEN_COMMAND, WINDOWS_LINE, holdsOneToken, labelChangeLine, labelRefusal, ownFlagRefusal, removeRefusal, staleTemps, tempFor,
  tokenCommand, tokenFrom, windowsRefusal, writeRefusal, writeSecret, shellArg, shellPath,
  ALONE_ARGS, DASHBOARDS_ALONE, LINK_ALONE, aloneLines, aloneSending, gpuRuns, joinExtra, machineExtra, machineRuns, restartLine, servicesOf, storesOf,
  storesOffLine, storesOnLine,
  ALLOY_ID, ALONE_TEMPLATE, FORWARD_BASE, NOTHING_TO_SEND, NO_REMOTE_ALONE, SYSTEMS, aloneText, archiveName, runsNatively, forwardText, storesOff, storesRefusal, storesWanted,
} from '../lib/grafana.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()
const VERSIONS = versionsOf()

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const COMPOSE = join(ROOT, 'grafana', 'docker-compose.yml')

// --- nothing changes for a person who asks for neither ---

// The sums each service of a plain stack is started with. A file added under grafana/conf, or any
// edit to it or to docker-compose.yml, changes them, and so restarts every service of every running
// stack once (natively at the next up or start, under Docker at the next start). Change these only
// with a change that means to do that. The cleaning step of the door changed them once: natively the
// collector's alone (its otelcol.yaml), under Docker all five (the compose file names the new image).
// Its wider identity rule and its filter of linked spans changed the collector's alone, both ways.
// The machine's own figures (grafana/conf/otelcol-machine.yaml, read by the collector alone) changed
// the collector's alone natively, and all five under Docker (the compose file mounts and names it).
// Loki's limit on the series one query may read (loki.yaml, for the overview's two charts of skyggn's
// records) changed Loki's alone, both ways. Adding together the counters that only an identity key
// kept apart (otelcol.yaml) changed the collector's alone, both ways, and keeping the largest of a
// gauge's readings that only an identity key kept apart did so again. Every live tail refused
// (loki.yaml) changes Loki's alone natively; Prometheus's CORS flag (the compose file) changes all
// five under Docker, and natively Prometheus's alone. Each native sum takes its service's argument list
// as well as its configs (nativeSumsOf), which changed all five natively and none under Docker.
// Grafana's snapshots kept on this machine and no migration to Grafana Cloud (grafana.ini) change
// Grafana's alone, both ways, and so do grafana.ini's comments. The second config's comment made true
// for macOS (otelcol-machine.yaml) changes the collector's alone, both ways; the Mac's third config
// (otelcol-machine-macos.yaml, HANDED_ONLY) changes none, natively or under Docker, on Linux.
// A new image (the compose file) changes all five under Docker and none natively, where another version's
// program is seen by its folder (otherBuild in scripts/grafana.mjs); a new Alloy changes every sum under Alloy.
// One test, near ALLOY_NATIVE below, holds every pinned sum.
const NATIVE = { prometheus: 'b5d63feca1611256', loki: '51333dad9c5500fa', tempo: '44196f2f2cbc919b', otelcol: '66dec2b939ab1abd', grafana: '48635e910ceb401b' }
const DOCKER = { prometheus: 'a04cfc516e6f7c85', loki: 'ece5a850a0ad980f', tempo: 'faeefb8291cf7226', otelcol: 'c5683c1162e913fc', grafana: '881a10b3b3201627' }
const DOCKER_ADMIN = { ...DOCKER, grafana: 'be13fa6de7f0f1d0' }

// The native sums as the command works them out, on fixed folders and ports: the configs and each
// service's argument list.
const BINS = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
function pinnedNative() {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const vars = templateVars(cfg, '/r')
  return nativeSumsOf(confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)]), commands(cfg, BINS, '/d/conf'))
}

test('a native service\'s sum takes its argument list: an argument changed moves that service\'s sum alone, and the configs still count', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const vars = templateVars(cfg, '/r')
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)])
  const cmds = commands(cfg, BINS, '/d/conf')
  const base = nativeSumsOf(files, cmds)
  assert.deepEqual(base, NATIVE)
  for (const s of SERVICES) {
    // Prometheus without its CORS flag, or any service with one argument more
    const args = s === 'prometheus' ? cmds[s].args.filter(a => !a.startsWith('--web.cors.origin=')) : [...cmds[s].args, '--made-up']
    const moved = nativeSumsOf(files, { ...cmds, [s]: { ...cmds[s], args } })
    assert.deepEqual(SERVICES.filter(x => moved[x] !== base[x]), [s], s)
  }
  // the same arguments, another program or environment: nothing moves, as only the list is summed (up looks
  // at the program itself)
  assert.deepEqual(nativeSumsOf(files, { ...cmds, grafana: { ...cmds.grafana, env: {} } }), base)
  const touched = nativeSumsOf(files.map(([rel, text]) => [rel, rel === 'loki.yaml' ? `${text}# changed\n` : text]), cmds)
  assert.deepEqual(SERVICES.filter(s => touched[s] !== base[s]), ['loki'])
  // what confSums takes beside them still counts for its service alone
  const extra = nativeSumsOf(files, cmds, { otelcol: 'x' })
  assert.deepEqual(SERVICES.filter(s => extra[s] !== base[s]), ['otelcol'])
})

test('no plain sum, port or command gains anything from Alloy being there', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  assert.equal(collectorExtra(cfg, ROOT), undefined)
  // the command hands confSums the collector's extra, which is undefined for the plain one
  const vars = templateVars(cfg, '/r')
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)])
  assert.deepEqual(nativeSumsOf(files, commands(cfg, BINS, '/d/conf'), { otelcol: undefined }), NATIVE)
  assert.equal(Object.keys(cfg.ports).includes('alloyHttp'), false)
  assert.deepEqual(Object.keys(ports({})), PORTS.map(p => p.key))
  // an offset that would put Alloy's port past 65535 is fine for a plain stack
  assert.doesNotThrow(() => config({ SKYGGN_GRAFANA_OFFSET: '54000' }))
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  // the machine's figures are a second config, merged into the first, unless they are off
  assert.deepEqual(commands(cfg, bins, '/d/conf').otelcol, { bin: '/c/otelcol/otelcol', args: ['--config=file:/d/conf/otelcol.yaml', '--config=file:/d/conf/otelcol-machine.yaml'] })
  assert.deepEqual(commands({ ...cfg, machine: 'off' }, bins, '/d/conf').otelcol, { bin: '/c/otelcol/otelcol', args: ['--config=file:/d/conf/otelcol.yaml'] })
  // Alloy is no pinned build of the plain stack: the services, downloads and the check's cache test stay
  assert.deepEqual(SERVICES, ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'])
  assert.ok(!VERSIONS.includes(ALLOY))
  assert.equal(build('otelcol'), VERSIONS.find(v => v.service === 'otelcol'))
  assert.equal(build('otelcol', 'alloy'), ALLOY)
  assert.equal(build('loki', 'alloy'), VERSIONS.find(v => v.service === 'loki'))
  // its templates are in a folder of their own, never under grafana/conf
  assert.ok(!confFiles(join(ROOT, 'grafana', 'conf')).some(([rel, text]) => rel.endsWith('.alloy') || /alloy/i.test(text)))
})

// Alloy's size and sum on each system, as its release publishes them
const ALLOY_PINS = {
  'linux-x64': [180540095, 'e4217fa90d5030aa2a1d4ea2b4300b0a4b54f9a11f5e81f2c83e6f1c80376e57'],
  'linux-arm64': [163378957, '9a04e335264053da88349aa0329b0717a6b3e8f52118b417359e6830ef8c5528'],
  'darwin-arm64': [97562891, 'd5fd7e96b2968e241aa8b8aefa57ecac6b29c976f1f6f6beff03859358c34bec'],
}

test('Alloy is pinned on each system: the v1.22.1 zip of that system, its size and sum, in one folder everywhere', () => {
  assert.deepEqual(Object.keys(ALLOY_PINS), Object.keys(SYSTEMS))
  for (const [system, [size, sum]] of Object.entries(ALLOY_PINS)) {
    const a = alloyOf(system)
    const [os, arch] = system.split('-')
    const cpu = arch === 'x64' ? 'amd64' : arch
    assert.equal(a.service, 'otelcol')
    assert.equal(a.url, `https://github.com/grafana/alloy/releases/download/v1.22.1/alloy-${os}-${cpu}.zip`)
    assert.deepEqual([a.size, a.sha256], [size, sum], system)
    assert.equal(a.id, ALLOY_ID)
    assert.equal(a.bin, `alloy-${os}-${cpu}`)
    assert.equal(build('otelcol', 'alloy', system), a)
    // its archive's name is no other build's, so both can wait in the same dl folder
    assert.ok(!versionsOf(system).some(v => archiveName(v) === archiveName(a)))
  }
})

test('Alloy\'s own port: 12345 plus the offset, or its own variable, and refused past 65535 or on a clash', () => {
  const p = ports({ SKYGGN_GRAFANA_OFFSET: '20000' })
  assert.equal(ALLOY_PORT.base, 12345)
  assert.equal(alloyPort({ SKYGGN_GRAFANA_OFFSET: '20000' }, p), 32345)
  assert.equal(alloyPort({}, ports({})), 12345)
  assert.equal(alloyPort({ SKYGGN_GRAFANA_OFFSET: '20000', SKYGGN_GRAFANA_ALLOY_PORT: '40001' }, p), 40001)
  assert.throws(() => alloyPort({ SKYGGN_GRAFANA_OFFSET: '54000' }, ports({ SKYGGN_GRAFANA_OFFSET: '54000' })),
    /^Error: SKYGGN_GRAFANA_OFFSET 54000 puts alloy past port 65535: SKYGGN_GRAFANA_ALLOY_PORT moves it alone$/)
  assert.throws(() => alloyPort({ SKYGGN_GRAFANA_ALLOY_PORT: '3000' }, ports({})), /port 3000 is given to both grafana and alloyHttp/)
  assert.throws(() => alloyPort({ SKYGGN_GRAFANA_ALLOY_PORT: 'x' }, ports({})), /SKYGGN_GRAFANA_ALLOY_PORT must be a whole number/)
})

const alloyCfg = (forward, env = { SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '20000', SKYGGN_GRAFANA_CONFIG: '/cfg/grafana.json' }) => {
  const cfg = config(env, '/home/x')
  cfg.collector = 'alloy'
  cfg.forward = forward
  cfg.ports.alloyHttp = alloyPort(env, cfg.ports)
  return cfg
}
const FWD = { url: 'https://otlp.example.test/otlp', user: '123456', tokenFile: '/cfg/remote.token', share: ['usage', 'sessions'] }

test('Alloy starts with its usage report off, public preview for the queue, a bounded stop, its port on loopback and its storage in the data folder', () => {
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  const local = commands(alloyCfg(), bins, '/d/conf').otelcol
  assert.equal(local.bin, `/c/otelcol/${ALLOY.bin}`)
  assert.deepEqual(local.args, [
    'run', '/d/conf-alloy/local.alloy', '--server.http.listen-addr=127.0.0.1:32345', '--storage.path=/d/alloy',
    '--disable-reporting', '--stability.level=public-preview', '--feature.component-shutdown-deadline=5s',
  ])
  assert.deepEqual(Object.keys(local.env).filter(k => k.includes('FORWARD')), [])
  assert.equal(local.env.SKYGGN_GRAFANA_BIND, '127.0.0.1')
  assert.equal(local.env.SKYGGN_GRAFANA_OTLP_HTTP_PORT, '24318')
  assert.equal(local.env.SKYGGN_GRAFANA_TEMPO_OTLP_PORT, '24417')
  const fwd = commands(alloyCfg(FWD), bins, '/d/conf').otelcol
  assert.equal(fwd.args[1], '/d/conf-alloy/forward.alloy')
  assert.deepEqual(Object.fromEntries(Object.entries(fwd.env).filter(([k]) => k.includes('FORWARD'))), {
    SKYGGN_GRAFANA_FORWARD_URL: FWD.url, SKYGGN_GRAFANA_FORWARD_USER: '123456',
    SKYGGN_GRAFANA_FORWARD_TOKEN_FILE: '/cfg/remote.token', SKYGGN_GRAFANA_FORWARD_QUEUE_DIR: `/d/alloy/${queueName(FWD)}`,
    // always handed while forwarding, empty with no label, so one in the shell never reaches Alloy
    SKYGGN_GRAFANA_FORWARD_LABEL: '',
  })
  assert.match(queueName(FWD), /^queue-[0-9a-f]{12}$/)
  assert.equal(queueDir(alloyCfg(FWD)), `/d/alloy/${queueName(FWD)}`)
  assert.equal(alloyTemplate(alloyCfg()), 'local.alloy')
  assert.equal(alloyTemplate(alloyCfg(FWD)), 'forward.alloy')
  assert.equal(alloyTemplate(alloyCfg({ ...FWD, share: [] })), 'local.alloy', 'a remote kept with the empty list runs the local template')
  // the other services start as they did
  const plainCfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '20000' }, '/home/x')
  const plain = commands(plainCfg, bins, '/d/conf')
  for (const s of SERVICES.filter(x => x !== 'otelcol')) assert.deepEqual(commands(alloyCfg(), bins, '/d/conf')[s], plain[s], s)
})

test('the templates: the plain collector\'s fan-out, and the copy to the remote with its token from a file and its queue on disk', () => {
  const dir = join(ROOT, 'grafana', 'alloy')
  assert.deepEqual(readdirSync(dir).sort(), ['forward.base.alloy', 'local.alloy'])
  const local = readFileSync(join(dir, 'local.alloy'), 'utf8')
  const code = t => t.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  // the file Alloy runs is rendered for the saved list: three lists stand for the rest, which the
  // every-list spec (grafana-groups) holds one by one
  for (const share of [['usage', 'sessions'], ['tools'], ['usage', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'productivity', 'detail', 'machine', 'names']]) {
  const forward = alloyText(alloyCfg({ ...FWD, share }), ROOT)
  const list = share.join(',')
  // the same three stores, at the same paths, as grafana/conf/otelcol.yaml sends them
  for (const t of [local, forward]) {
    assert.match(code(t), /"\/api\/v1\/otlp"/)
    assert.match(code(t), /"\/otlp"/)
    assert.match(code(t), /otelcol\.exporter\.otlp "tempo"[\s\S]*insecure = true/)
    assert.equal([...code(t).matchAll(/flush_timeout = "2s"/g)].length, 3)
    // the receiver listens where it is told: its own default is every address
    assert.match(code(t), /endpoint = sys\.env\("SKYGGN_GRAFANA_BIND"\) \+ ":" \+ sys\.env\("SKYGGN_GRAFANA_OTLP_GRPC_PORT"\)/)
    assert.match(code(t), /endpoint = sys\.env\("SKYGGN_GRAFANA_BIND"\) \+ ":" \+ sys\.env\("SKYGGN_GRAFANA_OTLP_HTTP_PORT"\)/)
    assert.doesNotMatch(t, /\$\{/)
  }
  // the local one sends nowhere else, and reads no token
  // (forward_to is how a prometheus component hands on what it read: the machine's figures)
  assert.doesNotMatch(code(local).replace(/\bforward_to\b/g, ''), /forward|FORWARD|auth|local\.file|storage/)
  const f = code(forward)
  // the token: a secret file, trimmed of its line break, into the top-level password (client_auth does not build in 1.22.0)
  assert.match(f, /local\.file "forward_token" \{\s*filename\s*= sys\.env\("SKYGGN_GRAFANA_FORWARD_TOKEN_FILE"\)\s*is_secret = true\s*\}/)
  assert.match(f, /password = string\.trim_space\(convert\.nonsensitive\(local\.file\.forward_token\.content\)\)/)
  assert.match(f, /username = sys\.env\("SKYGGN_GRAFANA_FORWARD_USER"\)/)
  assert.doesNotMatch(f, /client_auth|SKYGGN_GRAFANA_FORWARD_TOKEN"/)
  // every record is cleaned at the door first, then goes to the stores and, cleaned again, to the
  // remote's path, which alone goes through a batch processor, so its full queue never fails the sender
  for (const t of [code(local), f]) assert.match(t, /otelcol\.receiver\.otlp "door" \{[\s\S]*?output \{\s*metrics = \[otelcol\.processor\.transform\.identity\.input\]\s*logs\s*= \[otelcol\.processor\.transform\.identity\.input\]\s*traces\s*= \[otelcol\.processor\.transform\.identity\.input\]/)
  for (const signal of ['metrics', 'logs', 'traces']) {
    const local = { metrics: 'otelcol.exporter.otlphttp.prometheus', logs: 'otelcol.exporter.otlphttp.loki', traces: 'otelcol.exporter.otlp.tempo' }[signal]
    assert.match(f, new RegExp(`${signal}\\s*= \\[${local.replace(/\./g, '\\.')}\\.input, otelcol\\.processor\\.transform\\.remote_identity\\.input\\]`), signal)
    // each step of the remote's branch hands the signal to the next, read in the step's own block (up
    // to its closing brace), whatever the list: the rebuild of each resource right after the identity
    // filter, the mark's step last, then the batch
    const chain = ['transform.remote_identity', 'filter.remote_identity', 'groupbyattrs.remote_resource', 'transform.remote_name', 'filter.remote_groups', 'transform.remote_groups', 'transform.remote_label', 'transform.remote_mark', 'batch.forward']
    for (const [i, step] of chain.slice(0, -1).entries()) {
      const [kind, id] = step.split('.')
      const at = f.indexOf(`otelcol.processor.${kind} "${id}" {`)
      assert.ok(at >= 0, `${list} has no ${step}`)
      const own = f.slice(at, f.indexOf('\n}\n', at) + 2)
      const outs = [...own.matchAll(new RegExp(`^ {4}${signal}\\s*= \\[([^\\]]*)\\]`, 'gm'))].map(m => m[1])
      assert.deepEqual(outs, [`otelcol.processor.${chain[i + 1]}.input`], `${list} ${step} ${signal}`)
    }
  }
  assert.match(f, /otelcol\.processor\.batch "forward" \{[\s\S]*?logs\s*= \[otelcol\.exporter\.otlphttp\.forward\.input\]/)
  // the queue: on disk, in bytes, 32 MiB a signal, never given up on, given back by compaction
  assert.match(f, /storage\s*= otelcol\.storage\.file\.forward\.handler/)
  assert.match(f, /sizer\s*= "bytes"/)
  assert.match(f, new RegExp(`queue_size = ${QUEUE_BYTES}\\b`))
  assert.equal(QUEUE_BYTES, 32 * 1024 * 1024)
  assert.match(f, /max_elapsed_time = "0s"/)
  assert.match(f, /directory = sys\.env\("SKYGGN_GRAFANA_FORWARD_QUEUE_DIR"\)/)
  assert.match(f, /on_start\s*= true/)
  assert.match(f, /rebound_needed_threshold_mib\s*= 32/)
  assert.match(f, /rebound_trigger_threshold_mib = 4/)
  assert.match(f, /endpoint = sys\.env\("SKYGGN_GRAFANA_FORWARD_URL"\)/)
  assert.doesNotMatch(f, /block_on_overflow = true/)
  // every name the rendered file reads is one the command sets natively
  const env = alloyEnv(alloyCfg({ ...FWD, share }))
  for (const t of [local, forward]) for (const [, name] of code(t).matchAll(/sys\.env\("([A-Z_]+)"\)/g)) assert.ok(name in env, name)
  }
  // and a local Alloy gets none of the remote's: with no remote, or one kept with the empty list
  const names = new Set([...code(local).matchAll(/sys\.env\("([A-Z_]+)"\)/g)].map(m => m[1]))
  for (const cfg of [alloyCfg(), alloyCfg({ ...FWD, share: [] })]) {
    for (const name of names) assert.ok(name in alloyEnv(cfg), name)
    assert.equal(alloyText(cfg, ROOT), local)
  }
})

test('the collector\'s sum under Alloy covers its build, template, start and forwarding, never the token, and only the collector\'s', () => {
  const vars = templateVars(alloyCfg(), '/r')
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)])
  const plain = confSums(files)
  const sum = cfg => confSums(files, { otelcol: collectorExtra(cfg, ROOT) })
  const a = sum(alloyCfg())
  assert.deepEqual(SERVICES.filter(s => a[s] !== plain[s]), ['otelcol'])
  const f = sum(alloyCfg(FWD))
  assert.notEqual(f.otelcol, a.otelcol)
  assert.notEqual(sum(alloyCfg({ ...FWD, url: 'https://other.example/otlp' })).otelcol, f.otelcol)
  assert.notEqual(sum(alloyCfg({ ...FWD, user: '9' })).otelcol, f.otelcol)
  assert.deepEqual(sum(alloyCfg(FWD)), f)
  // a change of list changes the collector's alone; the same list in another order changes nothing
  const tools = sum(alloyCfg({ ...FWD, share: ['tools'] }))
  assert.notEqual(tools.otelcol, f.otelcol)
  assert.deepEqual(SERVICES.filter(s => tools[s] !== f[s]), ['otelcol'])
  // a remote kept with the empty list runs as none: the collector's sum is the local one's
  assert.equal(sum(alloyCfg({ ...FWD, share: [] })).otelcol, a.otelcol)
  // what is summed is the text Alloy runs, rendered for the list, never a file of the checkout alone
  assert.ok(collectorExtra(alloyCfg(FWD), ROOT).includes(JSON.stringify(alloyText(alloyCfg(FWD), ROOT))))
  const extra = collectorExtra(alloyCfg(FWD), ROOT)
  assert.match(extra, /"tokenFile":"\/cfg\/remote\.token"/)
  // under Docker it covers the port, not the native folders
  const docker = collectorExtra(alloyCfg(FWD), ROOT, 'docker')
  assert.doesNotMatch(docker, /\/d\/alloy/)
  assert.match(docker, /"port":32345/)
})

test('the config file remembers the collector and the forwarding beside keepDays, never a token, and a bad one is named', () => {
  assert.deepEqual(readSaved('{"collector":"alloy"}', 'f'), { collector: 'alloy' })
  assert.throws(() => readSaved('{"collector":"plain"}', 'f'), /^Error: f: collector must be "alloy" or left out, not "plain"$/)
  const fwd = { collector: 'alloy', forward: FWD }
  // a saved list is read in the contract's order; none saved is the empty list
  assert.deepEqual(readSaved(JSON.stringify(fwd), 'f'), fwd)
  assert.deepEqual(readSaved(JSON.stringify({ collector: 'alloy', forward: { ...FWD, share: ['sessions', 'usage'] } }), 'f'), fwd)
  const { share: _, ...bare } = FWD
  assert.deepEqual(readSaved(JSON.stringify({ collector: 'alloy', forward: bare }), 'f'), { collector: 'alloy', forward: { ...bare, share: [] } })
  // and is written back in that order, every other key as it was
  assert.deepEqual(JSON.parse(savedWith(JSON.stringify({ keepDays: 3, ...fwd }), { keepDays: 4 }, 'f')), { keepDays: 4, ...fwd })
  assert.deepEqual(JSON.parse(savedWith('{}', { collector: 'alloy', forward: { ...FWD, share: ['sessions', 'usage'] } }, 'f')), fwd)
  const bad = /^Error: f: forward must hold an https url with no secret in it, a user and the token file's full path: fix it or delete it$/
  for (const forward of [{ ...FWD, url: 'http://example.com/otlp' }, { ...FWD, url: 'https://a:b@x/otlp' }, { ...FWD, url: 'https://x/otlp#glc_abc' }, { ...FWD, user: '' }, { ...FWD, tokenFile: 'rel' }, 'x']) {
    assert.throws(() => readSaved(JSON.stringify({ collector: 'alloy', forward }), 'f'), bad, JSON.stringify(forward))
  }
  assert.throws(() => readSaved(JSON.stringify({ forward: FWD }), 'f'), /^Error: f: forward needs "collector": "alloy": fix it or delete it$/)
  // a key set, a key taken out, every other kept
  assert.equal(savedWith('{\n  "keepDays": 30\n}\n', { collector: 'alloy', forward: undefined }, 'f'), '{\n  "keepDays": 30,\n  "collector": "alloy"\n}\n')
  assert.equal(savedWith(JSON.stringify({ keepDays: 30, ...fwd }), { collector: undefined, forward: undefined }, 'f'), '{\n  "keepDays": 30\n}\n')
  assert.equal(savedText('{"x":1}', 9, 'f'), '{\n  "x": 1,\n  "keepDays": 9\n}\n')
})

test('each remote and list has a queue of its own: one folder per address, user and list, whatever the token file or the list\'s order', () => {
  const other = { ...FWD, url: 'https://otlp-other.example.test/otlp' }
  // made up of the address, the user and the list alone, so a fixed one stays fixed
  assert.equal(queueName(FWD), queueName({ ...FWD }))
  assert.equal(queueName(FWD), queueName({ ...FWD, tokenFile: '/elsewhere/tok' }))
  assert.notEqual(queueName(FWD), queueName(other))
  assert.notEqual(queueName(FWD), queueName({ ...FWD, user: '654321' }))
  // what waited under one list never goes under another; the list in another order is the same queue
  assert.notEqual(queueName(FWD), queueName({ ...FWD, share: ['usage', 'sessions', 'requests'] }))
  assert.notEqual(queueName(FWD), queueName({ ...FWD, share: ['sessions'] }))
  assert.equal(queueName(FWD), queueName({ ...FWD, share: ['sessions', 'usage'] }))
  // sha256 of the address, the user and the list sorted by code point, each apart
  const sum = what => `queue-${createHash('sha256').update(what).digest('hex').slice(0, 12)}`
  assert.equal(queueName({ ...FWD, share: ['tools', 'agents'] }), sum(`${FWD.url}\0${FWD.user}\0agents,tools`))
  // the empty list sends nothing and has no queue
  assert.equal(queueName({ ...FWD, share: [] }), null)
  assert.throws(() => queueDir(alloyCfg({ ...FWD, share: [] })), /^Error: the empty list has no queue$/)
  // a user and an address that run into each other are still two
  assert.notEqual(queueName({ url: 'https://a/otlp', user: '12', share: ['tools'] }), queueName({ url: 'https://a/otlp1', user: '2', share: ['tools'] }))
  assert.notEqual(queueDir(alloyCfg(FWD)), queueDir(alloyCfg(other)))
  assert.equal(queueDir(alloyCfg(other), FWD), queueDir(alloyCfg(FWD)))
  // one remote however it is spelled: the host's case, a default port, a trailing slash
  for (const [x, y] of [
    ['http://127.0.0.1:39001/otlp', 'http://127.0.0.1:39001/otlp/'], ['http://localhost:39001/otlp', 'http://LOCALHOST:39001/otlp'],
    ['https://otlp.example/otlp', 'https://otlp.example:443/otlp'], ['https://Otlp.Example/otlp', 'https://otlp.example:443/otlp/'],
    ['http://localhost/otlp', 'http://localhost:80/otlp'], ['https://otlp.example', 'https://otlp.example/'],
  ]) {
    assert.equal(queueName({ url: x, user: '42', share: ['tools'] }), queueName({ url: y, user: '42', share: ['tools'] }), `${x} ${y}`)
    assert.equal(normalUrl(x), normalUrl(y), `${x} ${y}`)
  }
  assert.equal(normalUrl('HTTPS://OTLP.example:443/OTLP/'), 'https://otlp.example/OTLP')
  assert.equal(normalUrl('https://otlp.example:4443/otlp'), 'https://otlp.example:4443/otlp')
  // the path's own case is the remote's to read, and so is a second slash
  assert.notEqual(queueName({ url: 'https://x/otlp', user: '1', share: ['tools'] }), queueName({ url: 'https://x/OTLP', user: '1', share: ['tools'] }))
  assert.notEqual(normalUrl('https://x/otlp//'), normalUrl('https://x/otlp'))
  // saved and asked about in that form
  const cfgN = config({ SKYGGN_GRAFANA_CONFIG: '/s/grafana.json' }, '/home/x')
  assert.equal(wanted({ to: ' https://OTLP.example:443/otlp/ ', user: '1' }, {}, cfgN).forward.url, 'https://otlp.example/otlp')
  const handSpelled = readSaved(JSON.stringify({ collector: 'alloy', forward: { ...FWD, url: 'https://OTLP.example:443/otlp/' } }), 'f')
  assert.equal(handSpelled.forward.url, 'https://otlp.example/otlp')
  assert.equal(asksFirst({ collector: 'alloy', forward: { ...FWD, url: 'https://otlp.example/otlp' } }, handSpelled), false)
  // Alloy is told its own remote's folder
  assert.equal(alloyEnv(alloyCfg(other)).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, `/d/alloy/${queueName(other)}`)
})

// A queue file as otelcol.storage.file writes it (bbolt): two meta pages, a freelist, and the
// bucket `default` holding the queue's bookkeeping (`qmv0`) and each waiting batch under its index.
const PAGE = 4096
function boltPage(id, flags, elements) {
  // elements: leaf [key, value, flags] or branch [key, pgid]
  const body = []
  const head = Buffer.alloc(16 + elements.length * 16)
  head.writeBigUInt64LE(BigInt(id), 0)
  head.writeUInt16LE(flags, 8)
  head.writeUInt16LE(elements.length, 10)
  let at = head.length
  elements.forEach(([key, value], i) => {
    const e = 16 + i * 16
    const k = Buffer.from(key)
    if (flags === 0x01) {
      head.writeUInt32LE(at - e, e)
      head.writeUInt32LE(k.length, e + 4)
      head.writeBigUInt64LE(BigInt(value), e + 8)
      body.push(k)
      at += k.length
      return
    }
    head.writeUInt32LE(elements[i][2] ?? 0, e)
    head.writeUInt32LE(at - e, e + 4)
    head.writeUInt32LE(k.length, e + 8)
    head.writeUInt32LE(value.length, e + 12)
    body.push(k, value)
    at += k.length + value.length
  })
  return Buffer.concat([head, ...body])
}
const bucketValue = (root, inline) => Buffer.concat([(() => { const b = Buffer.alloc(16); b.writeBigUInt64LE(BigInt(root), 0); return b })(), inline ?? Buffer.alloc(0)])
function boltFile(entries, { inline = true, branch = false } = {}) {
  const pages = []
  const meta = (id, txid) => {
    const b = Buffer.alloc(PAGE)
    b.writeBigUInt64LE(BigInt(id), 0)
    b.writeUInt16LE(0x04, 8)
    b.writeUInt32LE(0xed0cdaed, 16)
    b.writeUInt32LE(2, 20)
    b.writeUInt32LE(PAGE, 24)
    b.writeBigUInt64LE(3n, 32)
    b.writeBigUInt64LE(2n, 48)
    b.writeBigUInt64LE(BigInt(txid), 64)
    return b
  }
  pages.push(meta(0, 4), meta(1, 5), boltPage(2, 0x10, []))
  const leaf = id => boltPage(id, 0x02, entries)
  let rootBucket
  if (inline) rootBucket = boltPage(3, 0x02, [['default', bucketValue(0, leaf(0)), 0x01]])
  else if (!branch) rootBucket = boltPage(3, 0x02, [['default', bucketValue(4), 0x01]])
  else rootBucket = boltPage(3, 0x02, [['default', bucketValue(5), 0x01]])
  pages.push(rootBucket)
  if (!inline) pages.push(leaf(4))
  if (branch) pages.push(boltPage(5, 0x01, [['1', 4]]))
  return Buffer.concat(pages.map(p => Buffer.concat([p, Buffer.alloc(PAGE - p.length)])))
}

test('what a queue file holds is read off it: the batches waiting, never the queue\'s own bookkeeping', () => {
  const qmv0 = ['qmv0', Buffer.from('190100000000000000210100000000000000', 'hex')]
  // an empty queue: three files of 32 KB each, holding only where it reads and writes
  assert.equal(queueFileHolds(Buffer.concat([boltFile([qmv0]), Buffer.alloc(32768 - 5 * PAGE)])), 0)
  assert.equal(queueFileHolds(boltFile([qmv0], { inline: false })), 0)
  // batches wait under their index, in digits
  const waiting = [['12', Buffer.alloc(700)], ['13', Buffer.alloc(300)], qmv0]
  for (const how of [{}, { inline: false }, { inline: false, branch: true }]) assert.equal(queueFileHolds(boltFile(waiting, how)), 1000, JSON.stringify(how))
  // the newer meta page is the one read: an older root says nothing of now
  const older = boltFile(waiting, { inline: false })
  older.writeBigUInt64LE(1n, PAGE + 64)
  older.writeBigUInt64LE(99n, PAGE + 32)
  assert.equal(queueFileHolds(older), 1000)
  // what is not such a file cannot be read: null, never 0
  for (const not of [Buffer.from('for A alone'), Buffer.alloc(0), Buffer.alloc(32768), boltFile(waiting).subarray(0, 3 * PAGE)]) assert.equal(queueFileHolds(not), null)
})

test('which file the token file is: its device and inode, never what it holds or when it changed', () => {
  const st = (over = {}) => ({ dev: 2080, ino: 41, size: 39, mtimeMs: 1, ctimeMs: 1, ...over })
  assert.match(tokenFileId(st()), /^[0-9a-f]{8}$/)
  assert.equal(tokenFileId(st()), tokenFileId(st({ size: 80, mtimeMs: 9, ctimeMs: 9 })))
  assert.notEqual(tokenFileId(st()), tokenFileId(st({ ino: 42 })))
  assert.notEqual(tokenFileId(st()), tokenFileId(st({ dev: 2081 })))
  assert.equal(tokenFileId(undefined), 'none')
})

test('a flag that is not for the command, a pair that contradicts, or a token on the command line: one line', () => {
  const t = '/c/remote.token'
  const token = `a token is never given on the command line: put it in ${t} with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again without it`
  for (const argv of [['start', '--token', 'x'], ['start', '--token=x'], ['up', '--password=x'], ['start', '--api-key', 'x'], ['start', '--secret=x']]) {
    assert.equal(flagRefusal('start', {}, argv, t), token, argv.join(' '))
  }
  assert.equal(flagRefusal('start', { 'token-file': '/x' }, ['start', '--token-file', '/x'], t), null)
  assert.equal(flagRefusal('start', { to: 'https://x/otlp', user: '123:glc_x' }, [], t), token)
  assert.equal(flagRefusal('up', { to: 'https://x/otlp' }, [], t), '--to is for start: up takes what start remembered')
  assert.equal(flagRefusal('status', { user: '1' }, [], t), '--user is for start: up takes what start remembered')
  assert.equal(flagRefusal('down', { alloy: true }, [], t), '--alloy, --plain and --local are for start and up')
  assert.equal(flagRefusal('up', { alloy: true, plain: true }, [], t), '--alloy and --plain: choose one')
  assert.equal(flagRefusal('start', { to: 'https://x/otlp', plain: true }, [], t), '--to needs Alloy: not with --plain')
  assert.equal(flagRefusal('start', { to: 'https://x/otlp', local: true }, [], t), '--to and --local: choose one')
  assert.equal(flagRefusal('up', { local: true, plain: true }, [], t), '--plain stops forwarding too: leave out --local')
  assert.equal(flagRefusal('up', { local: true }, [], t), null)
  assert.equal(flagRefusal('start', { alloy: true, to: 'https://x/otlp', user: '1' }, [], t), null)
})

test('the remote\'s address: https, or http on this machine alone, and never with a name, password or query in it', () => {
  const t = '/c/remote.token'
  assert.equal(toRefusal('https://otlp.example.test/otlp', t), null)
  for (const ok of ['http://127.0.0.1:39001/otlp', 'http://localhost:4318/otlp', 'http://[::1]:4318/otlp']) assert.equal(toRefusal(ok, t), null, ok)
  // what was typed is never repeated, whatever scheme it parses under: it may be the token
  const https = '--to needs an https address (an http one only on 127.0.0.1 or localhost)'
  for (const no of ['http://otlp.example/otlp', 'ftp://x/otlp', 'abc:glc_abc', 'http://glc_abc', 'ftp://host/glc_abc', 'mytoken:glc_abc', 'HTTP://glc_abc.example']) {
    assert.equal(toRefusal(no, t), https, no)
  }
  // a value that is no address is not repeated back: it may be the token, in the address's place
  assert.equal(toRefusal('otlp.example', t), '--to needs an address such as https://otlp-gateway-<region>.grafana.net/otlp')
  assert.equal(toRefusal('glc_abc', t), '--to needs an address such as https://otlp-gateway-<region>.grafana.net/otlp')
  const token = `a token is never given on the command line: put it in ${t} with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again without it`
  for (const secret of ['https://123456:glc_abc@otlp.example/otlp', 'https://glc_abc@otlp.example/otlp', 'https://otlp.example/otlp?token=glc_abc', 'http://u:p@127.0.0.1:1/otlp',
    'https://otlp.example/otlp#glc_abc', 'http://127.0.0.1:39001/otlp#glc_abc', 'https://otlp.example/otlp#', 'https://otlp.example/otlp?#glc_abc', 'otlp.example#glc_abc']) {
    assert.equal(toRefusal(secret, t), token, secret)
    assert.ok(!toRefusal(secret, t).includes('glc_abc'))
    // and should one ever be printed, what it holds is hidden
    if (secret.includes('://')) assert.ok(!hideSecrets(secret).includes('glc_abc'), secret)
  }
  assert.equal(userRefusal(undefined, t), '--to needs --user <id> the first time: the instance id the remote gives')
  assert.equal(userRefusal('123:abc', t), `--user takes the id alone: the token goes in ${t}`)
  // a token given as the user: Grafana's prefixes, or what no name holds
  for (const no of ['glc_eyJvIjoiMTIzIn0', 'GLSA_abc_123', ' glc_x', 'a b', 'eyJrIjoi+/x=', 'a/b', 'a=b', 'a#b', 'a?b', 'a\tb']) {
    assert.equal(userRefusal(no, t), `--user takes the id alone: the token goes in ${t}`, no)
  }
  for (const ok of ['123456', 'me@example.com', 'svc-account_1.prod']) assert.equal(userRefusal(ok, t), null, ok)
  // remembered by hand, it is refused there too
  assert.throws(() => readSaved(JSON.stringify({ collector: 'alloy', forward: { ...FWD, user: 'glc_abc' } }), 'f'), /^Error: f: forward must hold/)
})

test('the token file must be a plain, non-empty file of yours that no one else can read, change or run', () => {
  const st = (over = {}) => ({ isFile: () => true, uid: 1000, mode: 0o100600, ...over })
  const f = '/c/remote.token'
  assert.equal(tokenFileRefusal(f, undefined, 1000, false), `no token file at ${f}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again`)
  assert.equal(tokenFileRefusal(f, st({ isFile: () => false }), 1000, false), `${f} is not a plain file: put the token in a file there, then run this again`)
  assert.equal(tokenFileRefusal(f, st({ uid: 0 }), 1000, false), `${f} is not yours (owner uid 0): put the token in a file of your own, then run this again`)
  assert.equal(tokenFileRefusal(f, st({ mode: 0o100644 }), 1000, false), `${f} can be read by others (mode 644): chmod 600 ${f}, or node scripts/grafana.mjs token --yes, then run this again`)
  assert.equal(tokenFileRefusal(f, st({ mode: 0o100640 }), 1000, false), `${f} can be read by others (mode 640): chmod 600 ${f}, or node scripts/grafana.mjs token --yes, then run this again`)
  // what others can do is said as the mode gives it: change it alone, read and change it, run it alone
  for (const [mode, words] of [[0o100620, 'can be changed by others'], [0o100602, 'can be changed by others'], [0o100622, 'can be changed by others'], [0o100660, 'can be read and changed by others'],
    [0o100606, 'can be read and changed by others'], [0o100666, 'can be read and changed by others'], [0o100610, 'can be run by others'], [0o100601, 'can be run by others'], [0o100654, 'can be read by others']]) {
    assert.equal(tokenFileRefusal(f, st({ mode }), 1000, false), `${f} ${words} (mode ${(mode & 0o777).toString(8)}): chmod 600 ${f}, or node scripts/grafana.mjs token --yes, then run this again`, mode.toString(8))
  }
  assert.deepEqual([0o600, 0o400, 0o700, 0o044, 0o022, 0o066, 0o011].map(othersCan), [null, null, null, 'can be read by others', 'can be changed by others', 'can be read and changed by others', 'can be run by others'])
  assert.equal(tokenFileRefusal(f, st(), 1000, true), `${f} is empty: put the token in it with node scripts/grafana.mjs token --yes, then run this again`)
  // the command that puts the token there names a file that is not the one token writes by default
  const how = 'node scripts/grafana.mjs token --token-file /c/other.token'
  assert.equal(tokenFileRefusal('/c/other.token', undefined, 1000, false, how), `no token file at /c/other.token: put the token in it with ${how} (or by hand, then chmod 600), then run this again`)
  assert.equal(tokenFileRefusal('/c/other.token', st({ mode: 0o100604 }), 1000, false, how), `/c/other.token can be read by others (mode 604): chmod 600 /c/other.token, or ${how} --yes, then run this again`)
  assert.equal(tokenFileRefusal(f, st(), 1000, false), null)
  assert.equal(tokenFileRefusal(f, st({ mode: 0o100400 }), 1000, false), null)
  // by default beside the config file, so a moved config file moves it too
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/s/grafana.json' }, '/home/x')
  assert.equal(tokenFileOf(cfg), '/s/remote.token')
  assert.equal(tokenFileOf(config({}, '/home/x')), '/home/x/.config/skyggn/remote.token')
  assert.equal(tokenFileOf(cfg, '/t/tok'), '/t/tok')
})

test('what a run asks for: the flags over what is remembered, --to implying Alloy, --local and --plain taking forwarding away', () => {
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/s/grafana.json' }, '/home/x')
  const none = {}
  assert.deepEqual(wanted({}, none, cfg), { collector: undefined, forward: undefined })
  assert.deepEqual(wanted({ alloy: true }, none, cfg), { collector: 'alloy', forward: undefined })
  assert.deepEqual(wanted({}, { collector: 'alloy' }, cfg), { collector: 'alloy', forward: undefined })
  assert.deepEqual(wanted({ plain: true }, { collector: 'alloy', forward: FWD }, cfg), { collector: undefined, forward: undefined })
  const to = { to: 'https://otlp.example/otlp', user: '42' }
  // a new remote is sent nothing until a list is picked
  assert.deepEqual(wanted(to, none, cfg), { collector: 'alloy', forward: { url: 'https://otlp.example/otlp', user: '42', tokenFile: '/s/remote.token', share: [] } })
  assert.throws(() => wanted({ to: 'https://otlp.example/otlp' }, none, cfg), /^Error: --to needs --user <id> the first time/)
  // the user and the token file are remembered: a new address needs neither again
  const saved = { collector: 'alloy', forward: FWD }
  assert.deepEqual(wanted({ to: 'https://b.example/otlp' }, saved, cfg).forward, { url: 'https://b.example/otlp', user: '123456', tokenFile: '/cfg/remote.token', share: [] })
  assert.deepEqual(wanted({}, saved, cfg), saved)
  assert.deepEqual(wanted({ alloy: true }, saved, cfg), saved)
  assert.deepEqual(wanted({ local: true }, saved, cfg), { collector: 'alloy', forward: undefined })
  // --local stops forwarding alone: a plain collector stays plain, and nothing is fetched for it
  assert.deepEqual(wanted({ local: true }, none, cfg), { collector: undefined, forward: undefined })
  assert.deepEqual(wanted({ local: true, alloy: true }, none, cfg), { collector: 'alloy', forward: undefined })
  // another user is another remote: sent nothing unless --share says what; the same user keeps the list
  assert.deepEqual(wanted({ user: '7' }, saved, cfg).forward, { ...FWD, user: '7', share: [] })
  assert.deepEqual(wanted({ user: FWD.user }, saved, cfg).forward, FWD)
  // the list: --share, tidied into the contract's order, else the remote's own, else none; another remote starts with none
  assert.deepEqual(wanted({ ...to, share: 'requests,usage,sessions' }, none, cfg).forward.share, ['usage', 'sessions', 'requests'])
  assert.deepEqual(wanted({ ...to, share: ' Sessions , USAGE ' }, none, cfg).forward.share, ['usage', 'sessions'])
  assert.deepEqual(wanted({ ...to, share: 'none' }, none, cfg).forward.share, [])
  const groups = 'the groups are usage, sessions, requests, agents, tools, prompts, productivity, detail, machine, names'
  assert.throws(() => wanted({ ...to, share: 'most' }, none, cfg), new RegExp(`^Error: no group "most": ${groups}$`))
  assert.throws(() => wanted({ ...to, share: 'usage' }, none, cfg), /^Error: usage needs sessions: its totals add up per session$/)
  assert.deepEqual(wanted({}, saved, cfg).forward.share, ['usage', 'sessions'])
  assert.deepEqual(wanted({ to: FWD.url }, saved, cfg).forward.share, ['usage', 'sessions'])
  assert.deepEqual(wanted({ to: 'https://b.example/otlp' }, saved, cfg).forward.share, [])
  assert.deepEqual(wanted({ share: 'tools' }, saved, cfg), { collector: 'alloy', forward: { ...FWD, share: ['tools'] } })
  assert.throws(() => wanted({ share: 'tools' }, none, cfg), /^Error: --share goes with --to <address>$/)
  assert.throws(() => wanted({ user: '7' }, none, cfg), /^Error: --user and --token-file go with --to <address>$/)
  assert.throws(() => wanted({ to: 'http://otlp.example/otlp', user: '1' }, none, cfg), /^Error: --to needs an https address/)
  // asked first: new, or another address or user; not for another token file alone
  assert.equal(asksFirst(wanted(to, none, cfg), none), true)
  assert.equal(asksFirst(saved, saved), false)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, url: 'https://b.example/otlp' } }, saved), true)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, user: '7' } }, saved), true)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, tokenFile: '/other' } }, saved), false)
  assert.equal(asksFirst({ collector: 'alloy' }, saved), false)
  // and when the list gains a group; one that only loses sends less, and is not asked
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, share: ['usage', 'sessions', 'tools'] } }, saved), true)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, share: ['sessions', 'tools'] } }, saved), true)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, share: ['sessions'] } }, saved), false)
  assert.equal(asksFirst({ ...saved, forward: { ...FWD, share: [] } }, saved), false)
})

test('the question shows where it goes, as whom, that identity and words never go, where the token is and how much may wait; then the groups, the drawn ones first', () => {
  assert.deepEqual(forwardQuestion(FWD), [
    'forwarding a copy of what the stack receives, the groups you pick:',
    '  to       https://otlp.example.test/otlp as 123456',
    '  user     not a secret: it is saved and shown',
    '  never    identity (user.*, organization.*, identity.*, enduser.*) and words (prompt text, project names, commands)',
    '  token    read by Alloy from /cfg/remote.token',
    // the cap is of OTLP; the files take about 1.6 times that (measured: 105 MB with two of three full)
    '  waiting  on disk while the remote is away: up to 32 MiB of OTLP a signal, about 155 MB on disk with all three full',
  ])
  // the list does not change the remote's lines: the groups follow them
  assert.deepEqual(forwardQuestion({ ...FWD, share: [] }), forwardQuestion(FWD))
  // what starts and what stops, in the contract's order, each started one with its line
  const contract = readContract(ROOT)
  const line = name => contract.groups.find(g => g.name === name).line
  assert.deepEqual(changeLines(contract, ['usage', 'sessions', 'tools'], ['requests', 'sessions', 'usage', 'agents']), [
    `  starts   requests: ${line('requests')}`,
    `  starts   agents: ${line('agents')}`,
    '  stops    tools',
  ])
  assert.deepEqual(changeLines(contract, ['tools'], ['tools']), [])
})

test('a switch says one line, and nothing when the collector stays as it is', () => {
  const plain = { collector: undefined }
  const alloy = { collector: 'alloy' }
  const fwd = { collector: 'alloy', forward: FWD }
  const list = share => ({ collector: 'alloy', forward: { ...FWD, share } })
  assert.equal(switchLine(plain, plain), null)
  assert.equal(switchLine(alloy, alloy), null)
  assert.equal(switchLine(fwd, { ...fwd, forward: { ...FWD } }), null)
  assert.equal(switchLine(plain, alloy), 'the collector becomes alloy: restarting it, the stores stay up')
  assert.equal(switchLine(plain, fwd), 'the collector becomes alloy: restarting it, the stores stay up')
  assert.equal(switchLine(fwd, plain), 'the collector becomes the plain one again: restarting it, the stores stay up')
  assert.equal(switchLine(alloy, fwd), 'forwarding starts: restarting alloy, the stores stay up')
  assert.equal(switchLine(fwd, alloy), 'forwarding stops: restarting alloy, the stores stay up')
  assert.equal(switchLine(fwd, { ...fwd, forward: { ...FWD, url: 'https://b.example/otlp' } }), 'forwarding changes: restarting alloy, the stores stay up')
  // what starts and what stops, by name
  assert.equal(switchLine(fwd, list(['usage', 'sessions', 'tools'])), 'tools starts: restarting alloy, the stores stay up')
  assert.equal(switchLine(fwd, list(['usage', 'sessions', 'requests', 'tools'])), 'requests, tools start: restarting alloy, the stores stay up')
  assert.equal(switchLine(list(['usage', 'sessions', 'tools']), fwd), 'tools stops: restarting alloy, the stores stay up')
  assert.equal(switchLine(list(['sessions', 'tools']), list(['sessions', 'requests'])), 'requests starts and tools stops: restarting alloy, the stores stay up')
  assert.equal(switchLine(list(['usage', 'sessions', 'tools']), list(['sessions'])), 'usage, tools stop: restarting alloy, the stores stay up')
  // a remote kept with the empty list runs as none: no restart to keep it, one to send to it
  assert.equal(switchLine(alloy, list([])), null)
  assert.equal(switchLine(list([]), alloy), null)
  assert.equal(switchLine(list([]), { collector: 'alloy', forward: { ...FWD, share: [], label: 'desk' } }), null)
  assert.equal(switchLine(list([]), fwd), 'usage, sessions start: restarting alloy, the stores stay up')
  assert.equal(switchLine(fwd, list([])), 'usage, sessions stop: restarting alloy, the stores stay up')
  assert.equal(shownName('otelcol', 'alloy'), 'alloy')
  assert.equal(shownName('otelcol', undefined), 'otelcol')
  assert.equal(shownName('loki', 'alloy'), 'loki')
})

// What Alloy 1.22.0's /metrics holds of the remote's exporter, as run here: a refused token after a
// few sends, retries while the remote was away, and a full queue.
const METRICS = `# HELP otelcol_exporter_queue_size Current size of the retry queue
otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",component_path="/",data_type="logs"} 1905
otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",component_path="/",data_type="metrics"} 0
otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.loki",component_path="/",data_type="logs"} 7
otelcol_exporter_queue_capacity{component_id="otelcol.exporter.otlphttp.forward",component_path="/",data_type="logs"} 3.3554432e+07
otelcol_exporter_sent_log_records_total{component_id="otelcol.exporter.otlphttp.forward",component_path="/",server_port="39001",url_path="/otlp/v1/logs"} 470
otelcol_exporter_sent_spans_total{component_id="otelcol.exporter.otlphttp.forward",component_path="/",server_port="39001",url_path="/otlp/v1/traces"} 7
otelcol_exporter_sent_log_records_total{component_id="otelcol.exporter.otlphttp.loki",component_path="/"} 999
otelcol_exporter_send_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",component_path="/",error_permanent="true",error_type="Unauthenticated"} 6
otelcol_exporter_send_failed_spans_total{component_id="otelcol.exporter.otlphttp.forward",component_path="/",error_permanent="true",error_type="InvalidArgument"} 2
otelcol_exporter_enqueue_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",component_path="/"} 213
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",component_path="/",http_request_method="POST",http_response_status_code="200"} 213
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",component_path="/",http_request_method="POST",http_response_status_code="401"} 3
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",component_path="/",error_type="net.OpError",http_request_method="POST"} 92
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.loki",component_path="/",http_request_method="POST",http_response_status_code="200"} 50
`

test('what Alloy\'s /metrics says of the forwarding, the remote\'s exporter alone', () => {
  assert.deepEqual(forwardState(METRICS), {
    waiting: 1905, capacity: 33554432, sent: 477, full: 213, dropped: { Unauthenticated: 6, InvalidArgument: 2 }, attempts: { 200: 213, 401: 3, 'net.OpError': 92 },
  })
  assert.equal(forwardState('otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.loki"} 1\n'), null)
  assert.equal(forwardState(''), null)
  assert.deepEqual(forwardLines(FWD, forwardState(METRICS), { where: '/d/alloy/queue', port: 32345 }), [
    'forward      https://otlp.example.test/otlp as 123456, sends usage, sessions; token in /cfg/remote.token',
    '  waiting    2 KB in /d/alloy/queue',
    '  forwarded  477 records since alloy started; 213 refused, the queue full',
    '  refused    the token, 6 records dropped (HTTP 401): put a valid one in /cfg/remote.token',
    '  dropped    2 (HTTP 400): the remote refused them for good',
    '  answers    200 x213, 401 x3, no connection x92 since alloy started',
  ])
  assert.deepEqual(forwardLines(FWD, null, { port: 32345, answers: false }), [
    'forward      https://otlp.example.test/otlp as 123456, sends usage, sessions; token in /cfg/remote.token',
    '  state      unknown: alloy does not answer on 127.0.0.1:32345',
  ])
  const quiet = forwardState('otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 0\n')
  assert.deepEqual(forwardLines(FWD, quiet, { where: 'q', port: 1 }).slice(1), ['  waiting    nothing in q', '  forwarded  0 records since alloy started'])
  // an error type with no plain word of its own is named as one, never a bare Go type
  const odd = forwardState(`${METRICS}http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",error_type="errors.errorString"} 30\n`)
  assert.equal(forwardLines(FWD, odd, { where: 'q', port: 1 }).at(-1), '  answers    200 x213, 401 x3, no connection x92, another error (errors.errorString) x30 since alloy started')
  // the token file's own trouble, and under Docker a file the container no longer holds: one row each
  const gone = tokenFileRefusal('/cfg/remote.token', undefined, 1000, false)
  assert.deepEqual(forwardLines(FWD, quiet, { where: 'q', port: 1, trouble: gone }).slice(0, 3), [
    'forward      https://otlp.example.test/otlp as 123456, sends usage, sessions; token in /cfg/remote.token',
    '  token      no token file at /cfg/remote.token: alloy goes on with the token it read last; fix it, or start --local',
    '  waiting    nothing in q',
  ])
  const open = tokenFileRefusal('/cfg/remote.token', { isFile: () => true, uid: 1000, mode: 0o100644 }, 1000, false)
  assert.equal(forwardLines(FWD, quiet, { where: 'q', port: 1, trouble: open })[1],
    '  token      /cfg/remote.token can be read by others (mode 644): alloy goes on with the token it read last; fix it, or start --local')
  assert.equal(forwardLines(FWD, null, { port: 1, answers: false, replaced: true })[1],
    '  token      /cfg/remote.token is not the file alloy\'s container holds: start takes the new token')
  assert.equal(forwardLines(FWD, quiet, { where: 'q', port: 1 }).length, 3)
  // a fragment is hidden as a query is
  assert.equal(forwardLines({ ...FWD, url: 'https://h/otlp#glc_abc' }, null, { port: 1, answers: false })[0], 'forward      https://h/otlp#*** as 123456, sends usage, sessions; token in /cfg/remote.token')
})

test('status says the saved list, the running one when it is another, and the one remote that can take two machines for one', () => {
  const quiet = forwardState('otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 0\n')
  // a remote kept with the empty list: one line, nothing asked of Alloy
  assert.deepEqual(forwardLines({ ...FWD, share: [] }, null, { port: 1, answers: false }), [
    'forward      https://otlp.example.test/otlp as 123456, sends nothing: share <groups> picks what goes',
  ])
  // the running collector started with another list
  assert.deepEqual(forwardLines(FWD, quiet, { where: 'q', port: 1, running: ['tools'] }).slice(0, 2), [
    'forward      https://otlp.example.test/otlp as 123456, sends usage, sessions; token in /cfg/remote.token',
    '  running    tools: start sends the saved list',
  ])
  assert.equal(forwardLines({ ...FWD, share: [] }, null, { running: ['usage', 'sessions'] })[1], '  running    usage, sessions: start sends the saved list')
  assert.equal(forwardLines(FWD, quiet, { where: 'q', port: 1, running: [] })[1], '  running    nothing: start sends the saved list')
  // the same list in another order, or no Alloy of this command's running: no line
  for (const running of [['sessions', 'usage'], ['usage', 'sessions'], undefined]) {
    assert.deepEqual(forwardLines(FWD, quiet, { where: 'q', port: 1, running }), forwardLines(FWD, quiet, { where: 'q', port: 1 }), String(running))
    assert.ok(!forwardLines(FWD, quiet, { where: 'q', port: 1, running }).some(l => l.startsWith('  running')))
  }
  // machine on and no label: two such machines are one at the remote; a label, or no machine, says nothing of it
  const machine = { ...FWD, share: ['usage', 'sessions', 'machine'] }
  assert.equal(forwardLines(machine, quiet, { where: 'q', port: 1 })[1], '  label      none: with machine on, two such machines are one at the remote')
  assert.equal(forwardLines({ ...machine, label: 'desk' }, quiet, { where: 'q', port: 1 })[1], '  label      desk, as service.instance.id: label --none takes it off')
  assert.ok(!forwardLines({ ...machine, label: 'desk' }, quiet, { where: 'q', port: 1 }).some(l => l.includes('two such machines')))
  assert.ok(!forwardLines(FWD, quiet, { where: 'q', port: 1 }).some(l => l.startsWith('  label')))
})

// --- this machine's label, and the token command's pure part ---

const LABEL_LINE = `a label is ${LABEL_RULE} (no dot, no @: nothing that reads as an address)`

test('a label is 1 to 32 letters, digits, dashes or underscores from a letter or a digit: nothing else, and never repeated back', () => {
  assert.equal(LABEL_RULE, '1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit')
  for (const ok of ['desk', 'desk-2', 'lab_1', 'a', '7', 'Desk2', 'x'.repeat(32), '2nd-box_B']) assert.equal(labelRefusal(ok, '/c/remote.token'), null, ok)
  // no dot: nothing that reads as a host or an address can be typed, whatever it ends in
  const no = ['', ' ', 'x'.repeat(33), 'a b', '-desk', '_desk', '.desk', 'desk.v2', 'home.lab', 'desk.example.net', '192.0.2.7', 'me@example.net', '@desk', 'desk"', "desk'", 'désk', 'desk\n', 'desk\t', 'a/b', 'a:b', 'a=b', 'a+b']
  for (const bad of no) {
    assert.equal(labelRefusal(bad, '/c/remote.token'), LABEL_LINE, JSON.stringify(bad))
    if (bad.trim()) assert.ok(!labelRefusal(bad, '/c/remote.token').includes(bad.trim()), bad)
  }
  for (const bad of [undefined, null, 42, ['desk']]) assert.equal(labelRefusal(bad), LABEL_LINE, String(bad))
  // a token given as the label is told where the token goes, and not repeated
  for (const tok of ['glc_abc', 'GLSA_x', 'glc_eyJvIjoiMTIzIn0=', ' glc_x']) {
    assert.equal(labelRefusal(tok, '/c/remote.token'), `a label is not a token: the token goes in /c/remote.token (${TOKEN_COMMAND} puts it there); one typed on the command line is in your shell's history, so take it out of there, and replace the token if others can read that history`, tok)
  }
})

test('the label is remembered in the forward block, read back as it is, and a bad one written by hand is named and never printed', () => {
  const saved = { collector: 'alloy', forward: { ...FWD, label: 'desk' } }
  assert.deepEqual(readSaved(JSON.stringify(saved), 'f'), saved)
  const bad = /^Error: f: forward's label must be 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit: fix it or delete it$/
  for (const label of ['', 'desk.example.net', 'glc_abc', 'a b', 7, null, 'x'.repeat(33)]) {
    assert.throws(() => readSaved(JSON.stringify({ collector: 'alloy', forward: { ...FWD, label } }), 'f'), bad, JSON.stringify(label))
  }
  // written back with the rest of the forward block
  assert.deepEqual(JSON.parse(savedWith(JSON.stringify(saved), { keepDays: 3 }, 'f')), { ...saved, keepDays: 3 })
})

test('--label: checked, kept with the remote, carried to a new address, never guessed; refused without forwarding', () => {
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/s/grafana.json' }, '/home/x')
  const to = { to: 'https://otlp.example/otlp', user: '42' }
  assert.deepEqual(wanted({ ...to, label: 'desk' }, {}, cfg).forward, { url: 'https://otlp.example/otlp', user: '42', tokenFile: '/s/remote.token', share: [], label: 'desk' })
  // no label asked for, none remembered: none at all, never a default from the machine
  for (const w of [wanted(to, {}, cfg), wanted({}, { collector: 'alloy', forward: FWD }, cfg)]) assert.equal('label' in w.forward, false)
  const saved = { collector: 'alloy', forward: { ...FWD, label: 'desk' } }
  assert.equal(wanted({}, saved, cfg).forward.label, 'desk')
  assert.equal(wanted({ to: 'https://b.example/otlp' }, saved, cfg).forward.label, 'desk')
  assert.equal(wanted({ share: 'tools' }, saved, cfg).forward.label, 'desk')
  assert.deepEqual(wanted({ label: 'desk-2' }, saved, cfg), { collector: 'alloy', forward: { ...FWD, label: 'desk-2' } })
  assert.deepEqual(wanted({ label: 'desk' }, { collector: 'alloy', forward: FWD }, cfg).forward, { ...FWD, label: 'desk' })
  // --local and --plain forget the remote, and its label with it
  assert.deepEqual(wanted({ local: true }, saved, cfg), { collector: 'alloy', forward: undefined })
  assert.deepEqual(wanted({ plain: true }, saved, cfg), { collector: undefined, forward: undefined })
  assert.throws(() => wanted({ label: 'desk' }, {}, cfg), /^Error: a label rides on forwarding: start --to <address> --user <id> --label <name> first$/)
  assert.throws(() => wanted({ label: 'desk', share: 'tools' }, {}, cfg), /^Error: --user and --token-file go with --to <address>$/)
  assert.throws(() => wanted({ ...to, label: 'desk.example.net' }, {}, cfg), new RegExp(`^Error: ${LABEL_LINE.replace(/[().:@]/g, '\\$&')}$`))
  assert.throws(() => wanted({ ...to, label: 'glc_x' }, {}, cfg), /^Error: a label is not a token: the token goes in \/s\/remote\.token/)
  // a new label is told, not asked: it sends nothing more of the person's data
  assert.equal(asksFirst(wanted({ label: 'desk' }, { collector: 'alloy', forward: FWD }, cfg), { collector: 'alloy', forward: FWD }), false)
})

test('the label is handed to Alloy always while something is sent, empty with none, covered by the collector\'s sum, and kept out of the queue\'s name', () => {
  const f = FWD
  assert.equal(alloyEnv(alloyCfg(f)).SKYGGN_GRAFANA_FORWARD_LABEL, '')
  assert.equal(alloyEnv(alloyCfg({ ...f, label: 'desk' })).SKYGGN_GRAFANA_FORWARD_LABEL, 'desk')
  // a local Alloy reads none, and is handed none: with no remote, or one sent nothing
  assert.equal('SKYGGN_GRAFANA_FORWARD_LABEL' in alloyEnv(alloyCfg()), false)
  assert.equal('SKYGGN_GRAFANA_FORWARD_LABEL' in alloyEnv(alloyCfg({ ...f, share: [], label: 'desk' })), false)
  const vars = templateVars(alloyCfg(), '/r')
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)])
  const sum = cfg => confSums(files, { otelcol: collectorExtra(cfg, ROOT) }).otelcol
  assert.notEqual(sum(alloyCfg({ ...f, label: 'desk' })), sum(alloyCfg(f)))
  assert.notEqual(sum(alloyCfg({ ...f, label: 'desk' })), sum(alloyCfg({ ...f, label: 'desk-2' })))
  assert.match(collectorExtra(alloyCfg({ ...f, label: 'desk' }), ROOT, 'docker'), /"label":"desk"/)
  assert.doesNotMatch(collectorExtra(alloyCfg(f), ROOT, 'docker'), /"label"/)
  // one queue whatever the label: what waits keeps going to the same remote
  for (const label of ['desk', 'desk-2', undefined]) assert.equal(queueName({ ...f, label }), queueName(f), String(label))
  assert.equal(queueDir(alloyCfg({ ...f, label: 'desk' })), queueDir(alloyCfg(f)))
})

test('a change of label says one line; the stores stay up', () => {
  const fwd = { collector: 'alloy', forward: FWD }
  const desk = { collector: 'alloy', forward: { ...FWD, label: 'desk' } }
  assert.equal(switchLine(fwd, desk), 'the label becomes desk (was none), as service.instance.id: restarting alloy, the stores stay up')
  assert.equal(switchLine(desk, { collector: 'alloy', forward: { ...desk.forward, label: 'desk-2' } }), 'the label becomes desk-2 (was desk): restarting alloy, the stores stay up')
  assert.equal(switchLine(desk, fwd), 'the label is taken off (was desk): restarting alloy, the stores stay up')
  assert.equal(switchLine(desk, { collector: 'alloy', forward: { ...desk.forward } }), null)
  assert.equal(switchLine(desk, { collector: 'alloy', forward: { ...desk.forward, share: ['usage', 'sessions', 'tools'], label: 'desk-2' } }), 'tools starts and the label becomes desk-2 (was desk): restarting alloy, the stores stay up')
  assert.equal(switchLine(desk, { collector: 'alloy', forward: { ...desk.forward, url: 'https://b.example/otlp' } }), 'forwarding changes: restarting alloy, the stores stay up')
  assert.equal(labelChangeLine('desk'), 'the remote counts from here under the label desk, as new series; what already waits for it goes with the label it had')
  assert.equal(labelChangeLine(undefined), 'the remote counts from here under no label, as new series; what already waits for it goes with the label it had')
})

test('the question and status name the label when one is set, and say nothing of one when not', () => {
  const q = forwardQuestion({ ...FWD, label: 'desk' })
  assert.equal(q[3], '  label    desk, as service.instance.id on every record: everyone who reads the remote sees it')
  assert.deepEqual(q.filter((l, i) => i !== 3), forwardQuestion(FWD))
  assert.ok(!forwardQuestion(FWD).some(l => l.startsWith('  label')))
  const quiet = forwardState('otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 0\n')
  assert.deepEqual(forwardLines({ ...FWD, label: 'desk' }, quiet, { where: 'q', port: 1 }).slice(0, 3), [
    'forward      https://otlp.example.test/otlp as 123456, sends usage, sessions; token in /cfg/remote.token',
    '  label      desk, as service.instance.id: label --none takes it off',
    '  waiting    nothing in q',
  ])
  assert.ok(!forwardLines(FWD, quiet, { where: 'q', port: 1 }).some(l => l.includes('label')))
})

test('the label and token commands\' flags are their own: refused for every other command, and theirs refuse every other flag', () => {
  for (const what of ['start', 'up', 'status', 'share', 'down', 'on']) {
    assert.equal(flagRefusal(what, { none: true }), '--none is for label: node scripts/grafana.mjs help', what)
    assert.equal(flagRefusal(what, { stdin: true }), '--stdin is for token: node scripts/grafana.mjs help', what)
    assert.equal(flagRefusal(what, { remove: true }), '--remove is for token: node scripts/grafana.mjs help', what)
  }
  for (const what of ['up', 'status', 'down']) assert.equal(flagRefusal(what, { label: 'desk' }), '--label is for start: label <name> sets it alone', what)
  assert.equal(flagRefusal('start', { label: 'desk', to: 'https://x/otlp', user: '1' }), null)
  assert.equal(flagRefusal('start', { label: 'desk', local: true }), '--label goes with forwarding: not with --local')
  assert.equal(flagRefusal('start', { label: 'desk', plain: true }), '--label goes with forwarding, which needs Alloy: not with --plain')
  // the token and the label commands
  assert.equal(ownFlagRefusal('token', { stdin: true, yes: true, 'token-file': '/x', remove: undefined }), null)
  for (const f of ['to', 'user', 'share', 'alloy', 'none', 'label', 'settings']) {
    assert.equal(ownFlagRefusal('token', { [f]: 'x' }), `--${f} is not for token: token [--stdin] [--remove] [--yes] [--token-file <file>]`, f)
  }
  assert.equal(ownFlagRefusal('label', { none: true }), null)
  assert.equal(ownFlagRefusal('label', { label: 'desk' }), '--label is for start: label <name> sets it alone')
  for (const f of ['to', 'token-file', 'stdin', 'yes', 'share']) assert.equal(ownFlagRefusal('label', { [f]: 'x' }), `--${f} is not for label: label <name> sets it, label --none takes it off`, f)
  // on Windows itself, one line: WSL, whose Claude Code's settings it writes and where the token file is
  assert.equal(windowsRefusal('win32'), WINDOWS_LINE)
  assert.equal(WINDOWS_LINE, 'on Windows, run this in WSL: it writes the settings of the Claude Code that runs there, and keeps the token file there; a Claude Code on Windows itself reads its own settings')
  for (const p of ['linux', 'darwin']) assert.equal(windowsRefusal(p), null)
  // the token command named for a file token alone would not write
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/s/grafana.json' }, '/home/x')
  assert.equal(tokenCommand(cfg, '/s/remote.token'), 'node scripts/grafana.mjs token')
  assert.equal(tokenCommand(cfg, '/t/tok'), 'node scripts/grafana.mjs token --token-file /t/tok')
})

// Made-up values alone: an id of the tests' own and tokens that are no one's.
const MADE_UP = 'glc_MadeUpSpecToken_0123456789abcdef'

test('the token from what was typed or piped: one line, no spaces, no control key, no header, not the id and token together; never repeated', () => {
  assert.deepEqual(tokenFrom(`${MADE_UP}\n`), { token: MADE_UP })
  assert.deepEqual(tokenFrom(`  ${MADE_UP}  \r\n\n`), { token: MADE_UP })
  assert.deepEqual(tokenFrom('plain-made-up.token_1+/='), { token: 'plain-made-up.token_1+/=' })
  const cases = [
    ['', 'nothing given: no token written'],
    ['\n \n', 'nothing given: no token written'],
    [`${MADE_UP}\nsecond`, 'more than one line came: nothing written, and nothing of it was shown'],
    [`${MADE_UP}\u001b[A`, 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written'],
    [`\u001b[200~${MADE_UP}\u001b[201~`, 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written'],
    [`${MADE_UP}\tx`, 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written'],
    [`${MADE_UP}\u007f`, 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written'],
    [`Basic ${MADE_UP}`, 'that looks like a whole header: the token alone goes here, nothing written'],
    [`Authorization: Basic ${MADE_UP}`, 'that looks like a whole header: the token alone goes here, nothing written'],
    [`Bearer ${MADE_UP}`, 'that looks like a whole header: the token alone goes here, nothing written'],
    [`${MADE_UP} x`, 'the token is one line with no spaces: nothing written'],
    [Buffer.from(`424242:${MADE_UP}`).toString('base64'), 'that is the id and the token together, as Grafana shows them for a header: the token alone goes here, nothing written'],
    ['x'.repeat(4100), 'that is longer than a token: nothing written'],
    // the instance id pasted first, where the token goes
    ['424242', 'that is digits alone, as the instance id is (--user takes it): the token goes here, nothing written'],
    ['  424242\n', 'that is digits alone, as the instance id is (--user takes it): the token goes here, nothing written'],
  ]
  for (const [raw, line] of cases) {
    assert.deepEqual(tokenFrom(raw), { refused: line }, JSON.stringify(raw.slice(0, 40)))
    assert.ok(!line.includes(MADE_UP))
  }
  // base64 that is no id and token pair passes: a token may be base64 itself
  assert.deepEqual(tokenFrom(Buffer.from('made up bytes, no pair').toString('base64')), { token: Buffer.from('made up bytes, no pair').toString('base64') })
  // an older API key, base64 of JSON with colons in it, and base64 of a name before a colon: no id, so no pair
  for (const ok of [Buffer.from('{"k":"MadeUpKey0123","n":"made-up","id":424242}').toString('base64'), Buffer.from('made:up-token').toString('base64')]) assert.deepEqual(tokenFrom(ok), { token: ok }, ok)
  // digits with a letter, or digits beside a sign, are no id
  for (const ok of ['424242x', '4242-4242']) assert.deepEqual(tokenFrom(ok), { token: ok }, ok)
  assert.equal(holdsOneToken(`${MADE_UP}\n`), true)
  assert.equal(holdsOneToken('line one\nline two\n'), false)
  assert.equal(holdsOneToken(''), false)
  // --remove reads the shape alone: a file that holds the id by a slip may still go
  assert.equal(holdsOneToken('424242\n'), true)
})

// A node:fs that writes down each call and does it in a folder of its own.
function recordingFs(real, calls) {
  const wrap = name => (...args) => { calls.push([name, ...args.map(a => (typeof a === 'string' && a.includes(MADE_UP) ? '<the token>' : a))]); return real[name](...args) }
  return Object.fromEntries(['existsSync', 'mkdirSync', 'openSync', 'writeSync', 'fsyncSync', 'closeSync', 'renameSync', 'rmSync', 'chmodSync', 'writeFileSync'].map(n => [n, wrap(n)]))
}

test('the token is written 600 from its first byte, in a folder made 700, through a file of its own renamed over the old one', async () => {
  const fs = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = fs.mkdtempSync(join(tmpdir(), 'skyggn-secret-spec-'))
  const mask = process.umask(0)
  try {
    const file = join(dir, 'made', 'deeper', 'remote.token')
    const calls = []
    const made = writeSecret(file, MADE_UP, recordingFs(fs, calls), 4242)
    assert.equal(made, join(dir, 'made'))
    assert.deepEqual(calls.map(c => c[0]), ['existsSync', 'mkdirSync', 'openSync', 'writeSync', 'fsyncSync', 'closeSync', 'renameSync'])
    assert.deepEqual(calls[1].slice(1), [join(dir, 'made', 'deeper'), { recursive: true, mode: 0o700 }])
    // the file is created exclusive with its mode: it never exists wider, and never through a link
    assert.deepEqual(calls[2].slice(1), [tempFor(file, 4242), 'wx', 0o600])
    assert.deepEqual(calls[6].slice(1), [tempFor(file, 4242), file])
    assert.equal(tempFor(file, 4242), `${file}.skyggn-4242.tmp`)
    assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    for (const d of [join(dir, 'made'), join(dir, 'made', 'deeper')]) assert.equal(fs.statSync(d).mode & 0o777, 0o700, d)
    assert.equal(fs.readFileSync(file, 'utf8'), `${MADE_UP}\n`)
    assert.equal(tokenFileRefusal(file, fs.statSync(file), process.getuid(), false), null)
    // replaced: a new file renamed over, the folder left as it is, nothing left beside
    const before = fs.statSync(file).ino
    const again = []
    assert.equal(writeSecret(file, 'glc_MadeUpSecond', recordingFs(fs, again), 4243), undefined)
    assert.deepEqual(again.map(c => c[0]), ['existsSync', 'openSync', 'writeSync', 'fsyncSync', 'closeSync', 'renameSync'])
    assert.notEqual(fs.statSync(file).ino, before)
    assert.deepEqual(fs.readdirSync(dirname(file)), ['remote.token'])
    // a temporary file there already (another write's, or planted) is never written through: nothing changes, and it stays
    fs.writeFileSync(tempFor(file, 4244), 'planted')
    assert.throws(() => writeSecret(file, 'glc_MadeUpThird', fs, 4244), /EEXIST/)
    assert.equal(fs.readFileSync(file, 'utf8'), 'glc_MadeUpSecond\n')
    assert.equal(fs.readFileSync(tempFor(file, 4244), 'utf8'), 'planted')
    // the temporary files of writes a kill ended, by name
    assert.deepEqual(staleTemps(['remote.token', 'remote.token.skyggn-17.tmp', 'remote.token.skyggn-x.tmp', 'other.skyggn-3.tmp', 'remote.token.skyggn-9.tmp.bak'], file), [{ name: 'remote.token.skyggn-17.tmp', pid: 17 }])
  } finally {
    process.umask(mask)
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('every path in a command line a person is given is quoted as a shell takes it, ~/ outside the quotes', () => {
  assert.deepEqual(['/a/b', 'a b', "it's", '/x/$HOME', ''].map(shellArg), ['/a/b', "'a b'", `'it'\\''s'`, "'/x/$HOME'", "''"])
  assert.deepEqual(['~', '~/a b/c', '~/plain', '/abs/a b', '~someone/x'].map(shellPath), ['~', "~/'a b/c'", '~/plain', "'/abs/a b'", "'~someone/x'"])
  const spaced = '/home/you/my files/remote.token'
  assert.equal(tokenCommand(config({}, '/home/you'), spaced), `node scripts/grafana.mjs token --token-file '${spaced}'`)
  const st = { isFile: () => true, isSymbolicLink: () => false, uid: 1000, mode: 0o100644, size: 9 }
  assert.match(tokenFileRefusal(spaced, st, 1000, false), new RegExp(`: chmod 600 '/home/you/my files/remote\\.token', or `))
  const dir = { isDirectory: () => true, uid: 1000, mode: 0o40777 }
  assert.equal(writeRefusal('/home/you/my files/remote.token', undefined, dir, 1000, false), "/home/you/my files can be changed by others: chmod 700 '/home/you/my files', then run this again")
})

test('where the token cannot be written, and what token --remove will not delete: one line each', () => {
  const f = '/c/remote.token'
  const st = (over = {}) => ({ isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false, uid: 1000, mode: 0o100600, ...over })
  const dir = (over = {}) => st({ isFile: () => false, isDirectory: () => true, mode: 0o40700, ...over })
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false), null)
  assert.equal(writeRefusal(f, undefined, dir(), 1000, false), null)
  assert.equal(writeRefusal(f, undefined, dir({ mode: 0o40755 }), 1000, false), null)
  assert.equal(writeRefusal(f, st(), dir(), 1000, true), null)
  assert.equal(writeRefusal(f, st(), dir(), 1000, false), `${f} is there already: token --yes replaces it`)
  assert.equal(writeRefusal(f, st({ isSymbolicLink: () => true, isFile: () => false }), dir(), 1000, true), `${f} is a link: nothing written; write the file it points to, or remove the link`)
  assert.equal(writeRefusal(f, st({ isFile: () => false }), dir(), 1000, true), `${f} is not a plain file: nothing written`)
  assert.equal(writeRefusal(f, st({ uid: 0 }), dir(), 1000, true), `${f} is not yours (owner uid 0): nothing written`)
  assert.equal(writeRefusal(f, undefined, dir({ mode: 0o40777 }), 1000, false), '/c can be changed by others: chmod 700 /c, then run this again')
  assert.equal(writeRefusal(f, undefined, dir({ mode: 0o40770 }), 1000, false), '/c can be changed by others: chmod 700 /c, then run this again')
  assert.equal(writeRefusal(f, undefined, dir({ uid: 0, mode: 0o41777 }), 1000, false), '/c is not yours (owner uid 0): put the token in a folder of your own (--token-file <file>), nothing written')
  assert.equal(writeRefusal(f, undefined, st(), 1000, false), '/c is not a folder: nothing written')
  // a folder that is missing: the nearest one there is held to the same rule, and named
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false, { path: '/', st: dir() }), null)
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false, { path: '/', st: dir({ mode: 0o40755 }) }), null)
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false, { path: '/', st: dir({ mode: 0o41777 }) }), '/ can be changed by others: chmod 700 /, then run this again')
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false, { path: '/', st: dir({ uid: 0 }) }), '/ is not yours (owner uid 0): put the token in a folder of your own (--token-file <file>), nothing written')
  assert.equal(writeRefusal(f, undefined, undefined, 1000, false, { path: '/', st: st() }), '/ is not a folder: nothing written')
  // the folder itself, when there, is the one judged, whatever lies above it
  assert.equal(writeRefusal(f, undefined, dir(), 1000, false, { path: '/', st: dir({ mode: 0o41777 }) }), null)
  // where there is no owner to compare (no getuid), only the modes are read
  assert.equal(writeRefusal(f, st({ uid: 0 }), dir({ uid: 0 }), undefined, true), null)
  // --remove: only a plain file of yours that holds one token
  assert.equal(removeRefusal(f, st(), 1000, `${MADE_UP}\n`), null)
  assert.equal(removeRefusal(f, st(), 1000, 'line one\nline two\n'), `${f} does not hold one token (one line, no spaces): nothing deleted`)
  assert.equal(removeRefusal(f, st(), 1000, 'a key with spaces'), `${f} does not hold one token (one line, no spaces): nothing deleted`)
  assert.equal(removeRefusal(f, st({ isSymbolicLink: () => true, isFile: () => false }), 1000, MADE_UP), `${f} is a link: nothing deleted (remove the link itself if that is what you mean)`)
  assert.equal(removeRefusal(f, st({ isFile: () => false }), 1000, ''), `${f} is not a plain file: nothing deleted`)
  assert.equal(removeRefusal(f, st({ uid: 0 }), 1000, MADE_UP), `${f} is not yours (owner uid 0): nothing deleted`)
})

// --- the stores off: Alloy alone ---

// The collector's sum under Alloy, natively, for fixed configs with the stores on: what a running
// Alloy was started with, so a person who updates sees it restart only when this changes. The stores
// off add to it; with them on they add nothing. Like NATIVE above,
// a change to the forward template or to Alloy's start changes these, and restarts every Alloy once.
const ALLOY_NATIVE = { local: 'afdd35ab6deea091', forward: 'e02b9f852918a9fb', label: '2b124c030eaec229', machine: '7db91e91294b6c47' }
const alloySum = cfg => {
  const files = confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, templateVars(cfg, '/r'))])
  return nativeSumsOf(files, commands(cfg, BINS, '/d/conf'), { otelcol: joinExtra(collectorExtra(cfg, ROOT), machineExtra(cfg)) }).otelcol
}
const MACHINE_FWD = { ...FWD, share: ['usage', 'sessions', 'machine'] }

// One change detector for every pinned sum: the plain stack's, natively and under Docker, and the
// collector's under Alloy with the stores on. A sum that moves restarts the service it is for.
const RESTARTS = 'this change restarts every running stack: say so in the release notes, then pin the new sums'

test('every pinned sum is today\'s: the plain stack\'s natively and under Docker, and the collector\'s under Alloy with the stores on (local, forwarding, with a label, with the machine\'s figures off)', () => {
  const files = confFiles(join(ROOT, 'grafana', 'conf'))
  const compose = readFileSync(COMPOSE, 'utf8').trim()
  const machine = { machine: 'off', identity: 'keep', gpu: 'on' }
  const now = {
    native: pinnedNative(),
    // the command adds what the collector holds back of identity to its sum
    docker: confSums(files, { '*': compose, grafana: 'Editor', otelcol: 'identity=drop' }),
    dockerAdmin: confSums(files, { '*': compose, grafana: 'Admin', otelcol: 'identity=drop' }),
    alloy: {
      local: alloySum(alloyCfg()),
      forward: alloySum(alloyCfg(FWD)),
      label: alloySum(alloyCfg({ ...FWD, label: 'desk' })),
      machine: alloySum(Object.assign(alloyCfg(MACHINE_FWD), machine)),
    },
  }
  const pinned = { native: NATIVE, docker: DOCKER, dockerAdmin: DOCKER_ADMIN, alloy: ALLOY_NATIVE }
  const moved = Object.entries(pinned).flatMap(([way, sums]) => Object.keys(sums).filter(s => now[way][s] !== sums[s]).map(s => `${way} ${s} is now ${now[way][s]}`))
  assert.deepEqual(moved, [], `${RESTARTS}: ${moved.join(', ')}`)
  // "on" said in so many words is the stores left on
  assert.equal(alloySum({ ...alloyCfg(FWD), stores: 'on' }), ALLOY_NATIVE.forward)
  assert.equal(storesOf(alloyCfg(FWD)), 'on')
  assert.deepEqual(servicesOf(alloyCfg(FWD)), SERVICES)
})

test('Alloy alone starts with no profiling pages and no support bundle, is handed no store\'s address, and reads the machine only while it is shared', () => {
  const alone = forward => ({ ...alloyCfg(forward), stores: 'off' })
  const cmd = commands(alone(FWD), BINS, '/d/conf').otelcol
  assert.deepEqual(cmd.args, [
    'run', '/d/conf-alloy/alone.alloy', '--server.http.listen-addr=127.0.0.1:32345', '--storage.path=/d/alloy',
    '--disable-reporting', '--stability.level=public-preview', '--feature.component-shutdown-deadline=5s',
    '--server.http.enable-pprof=false', '--server.http.disable-support-bundle',
  ])
  assert.deepEqual(ALONE_ARGS, cmd.args.slice(-2))
  assert.deepEqual(Object.keys(cmd.env).filter(k => /PROMETHEUS|LOKI|TEMPO/.test(k)), [])
  // every name the file Alloy runs alone reads is handed, and nothing of a store
  const code = alloyText(alone(FWD), ROOT).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  for (const [, name] of code.matchAll(/sys\.env\("([A-Z_]+)"\)/g)) assert.ok(name in cmd.env, name)
  // the machine's figures and the card's: only with the group machine, whatever machine and gpu say
  assert.equal(cmd.env.SKYGGN_GRAFANA_MACHINE, 'off')
  assert.equal(alloyEnv(alone(MACHINE_FWD)).SKYGGN_GRAFANA_MACHINE, 'on')
  assert.equal(alloyEnv({ ...alone(MACHINE_FWD), machine: 'off' }).SKYGGN_GRAFANA_MACHINE, 'off')
  assert.equal(machineRuns(alone(FWD)), false)
  assert.equal(machineRuns(alone(MACHINE_FWD)), true)
  assert.equal(gpuRuns({ ...alone(FWD), gpu: 'on' }), false)
  assert.equal(gpuRuns({ ...alone(MACHINE_FWD), gpu: 'on' }), true)
  assert.equal(gpuRuns(alone(MACHINE_FWD)), false)
  // with the stores on, as machine and gpu say, shared or not
  assert.equal(machineRuns(alloyCfg(FWD)), true)
  assert.equal(gpuRuns({ ...alloyCfg(FWD), gpu: 'on' }), true)
  assert.equal(gpuRuns(config({}, '/home/x')), false)
  // the full stack runs everything else as it did, the stores' services alone set aside
  assert.deepEqual(servicesOf(alone(FWD)), ['otelcol'])
  assert.deepEqual(commands(alloyCfg(FWD), BINS, '/d/conf').otelcol.args.filter(a => ALONE_ARGS.includes(a)), [])
})

test('the switch of the stores either way restarts Alloy, and keeps what waits for the remote: the queue is the same folder', () => {
  const full = alloyCfg(FWD)
  const alone = { ...alloyCfg(FWD), stores: 'off' }
  assert.notEqual(alloySum(alone), alloySum(full))
  assert.notEqual(collectorExtra(alone, ROOT, 'docker'), collectorExtra(full, ROOT, 'docker'))
  assert.equal(queueDir(alone), queueDir(full))
  assert.equal(queueName({ ...FWD, stores: 'off' }), queueName(FWD))
  // what the switch says
  assert.equal(storesOffLine(['prometheus', 'loki', 'tempo', 'grafana'], '/d'), 'prometheus, loki, tempo and grafana stop; their data stays in /d: start --stores on starts them again')
  assert.equal(storesOffLine(['grafana'], '/d'), 'grafana stops; its data stays in /d: start --stores on starts it again')
  assert.equal(storesOnLine, 'prometheus, loki, tempo and grafana start; what went to the remote while they were off is there alone')
  assert.equal(restartLine(true), 'the collector\'s config changed: restarting alloy; what waits for the remote stays')
  assert.equal(restartLine(false), 'the collector\'s config changed: restarting alloy')
})

test('with the stores off a switch\'s line names no store, and the question and the last lines say nothing is kept here', () => {
  const fwd = { collector: 'alloy', forward: FWD, stores: 'off' }
  const list = share => ({ collector: 'alloy', forward: { ...FWD, share }, stores: 'off' })
  assert.equal(switchLine(fwd, list(['usage', 'sessions', 'tools'])), 'tools starts: restarting alloy')
  assert.equal(switchLine(fwd, { ...fwd, forward: { ...FWD, url: 'https://b.example/otlp' } }), 'forwarding changes: restarting alloy')
  assert.equal(switchLine(fwd, { ...fwd, forward: { ...FWD, label: 'desk' } }), 'the label becomes desk (was none), as service.instance.id: restarting alloy')
  assert.equal(switchLine({ collector: undefined }, fwd), 'the collector becomes alloy: restarting it')
  assert.equal(switchLine(fwd, { ...fwd }), null)
  // the head line alone changes: the rest is the remote's, as it is with the stores on
  const q = forwardQuestion(FWD, { alone: true })
  assert.equal(q[0], 'sending what you pick to a remote with Alloy alone; nothing is kept here:')
  assert.deepEqual(q.slice(1), forwardQuestion(FWD).slice(1))
  assert.equal(forwardQuestion(FWD)[0], 'forwarding a copy of what the stack receives, the groups you pick:')
  const sending = 'sending to https://otlp.example.test/otlp as 123456: usage, sessions; nothing is kept here'
  assert.equal(aloneSending(FWD), sending)
  assert.equal(aloneSending({ ...FWD, url: 'https://name:secret@b.example/otlp' }), 'sending to https://***@b.example/otlp as 123456: usage, sessions; nothing is kept here')
  assert.deepEqual(aloneLines(FWD), [
    sending,
    'the dashboards go to each Cloud stack once, from any one machine, and again after an update of skyggn: node scripts/grafana.mjs cloud push in your own terminal, unless another machine pushed them (docs/grafana.md, The dashboards in Grafana Cloud)',
    'a link to each session: set grafanaUrl in /config to your Grafana Cloud\'s address',
  ])
  // the one command that runs first, cloud push, and never one that needs another before it
  assert.doesNotMatch(DASHBOARDS_ALONE, /cloud files|cloud learn|gcx /)
  // a grafanaUrl of the person's own: no word on setting one
  assert.deepEqual(aloneLines(FWD, 'https://made-up.example.test'), [sending, DASHBOARDS_ALONE])
  assert.equal(LINK_ALONE, aloneLines(FWD)[2])
  // the docs heading the line names is there
  assert.match(readFileSync(join(ROOT, 'docs', 'grafana.md'), 'utf8'), /^### The dashboards in Grafana Cloud$/m)
})

test('the config file keeps the stores off as "stores": "off", only beside a remote sent something; any other value, no remote or nothing to send is named', () => {
  const fwd = { collector: 'alloy', forward: FWD }
  assert.deepEqual(readSaved(JSON.stringify({ ...fwd, stores: 'off' }), 'f'), { ...fwd, stores: 'off' })
  assert.equal(storesOff(readSaved(JSON.stringify({ ...fwd, stores: 'off' }), 'f')), true)
  // "on" is the stores left out, never written: a value but "off" is the file's to fix
  for (const v of ['on', 'OFF', ' off', false, 0, null, ['off']]) {
    assert.throws(() => readSaved(JSON.stringify({ ...fwd, stores: v }), 'f'), { message: `f: stores must be "off" or left out, not ${JSON.stringify(v)}` }, JSON.stringify(v))
  }
  // an address in it is never printed whole
  assert.throws(() => readSaved(JSON.stringify({ ...fwd, stores: 'https://name:pw@b.example/otlp' }), 'f'), { message: 'f: stores must be "off" or left out, not "https://***@b.example/otlp"' })
  // alloy alone sends to a remote: none saved, or one with nothing to send, is refused, naming the key
  const noRemote = 'f: "stores": "off" sends to a remote alone, and no forward is saved: take "stores" out, or fix it'
  const nothing = 'f: "stores": "off" needs something to send, and forward.share is empty: share <groups> picks it, or take "stores" out'
  for (const data of [{ stores: 'off' }, { collector: 'alloy', stores: 'off' }, { keepDays: 3, stores: 'off' }]) {
    assert.throws(() => readSaved(JSON.stringify(data), 'f'), { message: noRemote }, JSON.stringify(data))
  }
  const { share, ...bare } = FWD
  for (const forward of [bare, { ...FWD, share: [] }]) {
    assert.throws(() => readSaved(JSON.stringify({ collector: 'alloy', forward, stores: 'off' }), 'f'), { message: nothing }, JSON.stringify(forward))
  }
  // a list it cannot read is named as with the stores on, before the stores are judged
  assert.throws(() => readSaved(JSON.stringify({ collector: 'alloy', forward: { ...FWD, share: 'most' }, stores: 'off' }), 'f'), { message: 'f: forward.share is not a list of groups: share <groups> picks what goes' })
  // every other key is kept beside it, and taking it out is the stores on
  const text = JSON.stringify({ ...fwd, stores: 'off', keepDays: 3 })
  assert.equal(readSaved(savedWith(text, { machine: 'off' }, 'f'), 'f').stores, 'off')
  assert.equal('stores' in readSaved(savedWith(text, { stores: undefined }, 'f'), 'f'), false)
  assert.equal(storesOf(readSaved(JSON.stringify(fwd), 'f')), 'on')
})

const HERE = { platform: 'linux', arch: 'x64', what: 'start' }
const UP = { ...HERE, what: 'up' }

test('--stores as given, else as the file says; what cannot go with the stores off is one line each, in its order, and nothing with them on', () => {
  const off = { collector: 'alloy', forward: FWD, stores: 'off' }
  const on = { collector: 'alloy', forward: FWD }
  assert.equal(storesWanted({}, {}), 'on')
  assert.equal(storesWanted({}, off), 'off')
  assert.equal(storesWanted({ stores: 'on' }, off), 'on')
  assert.equal(storesWanted({ stores: ' OFF ' }, on), 'off')
  // where it runs: natively where the stack does, on Linux x86_64 and arm64, and on a Mac with Apple silicon
  for (const here of [{ ...HERE, arch: 'x64' }, { ...HERE, arch: 'arm64' }, { platform: 'darwin', arch: 'arm64' }]) {
    assert.equal(runsNatively(here), true, `${here.platform} ${here.arch}`)
    assert.equal(storesRefusal({ stores: 'off' }, {}, here), null, `${here.platform} ${here.arch}`)
  }
  for (const [platform, arch] of [['linux', 'riscv64'], ['darwin', 'x64'], ['win32', 'x64'], ['freebsd', 'x64']]) assert.equal(runsNatively({ platform, arch }), false, `${platform} ${arch}`)
  // each names the way the stack runs there: under Docker, with the stores on
  const ON = 'Linux (x86_64 or arm64) and macOS (Apple silicon)'
  assert.equal(storesRefusal({ stores: 'off' }, {}, { ...HERE, arch: 'riscv64' }), `--stores off runs natively on ${ON} alone; start --stores on runs the stack under Docker`)
  assert.equal(storesRefusal({ stores: 'off' }, {}, { platform: 'win32', arch: 'x64' }), `--stores off runs natively on ${ON} alone; start --stores on runs the stack under Docker`)
  assert.equal(storesRefusal({ stores: 'off' }, {}, { platform: 'darwin', arch: 'x64' }), `--stores off runs natively on ${ON} alone; on an Intel Mac, start --stores on runs the stack under Docker`)
  // an Intel Node on Apple silicon: the arm64 one runs it
  assert.equal(storesRefusal({ stores: 'off' }, {}, { platform: 'darwin', arch: 'x64', translated: true }), `--stores off runs natively on ${ON} alone: this Node is built for Intel, and the arm64 one runs the stack natively (nodejs.org)`)
  // what is saved off is refused there too, and every other refusal waits behind the system's
  assert.equal(storesRefusal({ plain: true }, off, { platform: 'darwin', arch: 'x64' }), `--stores off runs natively on ${ON} alone; on an Intel Mac, start --stores on runs the stack under Docker`)
  // with the stores on, given or saved, nothing is refused here, whatever else is asked
  const every = { plain: true, local: true, keep: '14', identity: 'keep', docker: true }
  assert.equal(storesRefusal(every, on, HERE), null)
  assert.equal(storesRefusal({ ...every, stores: 'on' }, off, HERE), null)
  assert.equal(storesRefusal(every, on, { platform: 'darwin', arch: 'arm64' }), null)
  // each refusal alone, saved off (naming the --stores on that goes with it) and given with --stores
  // off (naming only what cannot go with it), for start and for up
  const keepLine = '--keep is how long the stores keep data, and they are off'
  const identityLine = '--identity keep gives the stores identity, and they are off; a remote never gets it'
  const dockerLine = '--stores off runs natively, on Linux (x86_64 or arm64) and macOS (Apple silicon), and on Windows in WSL'
  for (const [flags, start, up, given] of [
    [{ plain: true }, '--plain runs the stores\' own collector, and they are off: start --stores on --plain', '--plain runs the stores\' own collector, and they are off: up --stores on --plain', '--stores off runs alloy alone: not with --plain'],
    [{ local: true }, '--local stops forwarding, which leaves alloy alone nothing: stop, or start --stores on --local', '--local stops forwarding, which leaves alloy alone nothing: down, or up --stores on --local', '--local stops forwarding, which leaves alloy alone nothing: stop, or start --stores on --local'],
    [{ keep: '14' }, `${keepLine}: start --stores on --keep <days>`, `${keepLine}: up --stores on --keep <days>`, keepLine],
    [{ identity: 'keep' }, `${identityLine}: start --stores on --identity keep`, `${identityLine}: up --stores on --identity keep`, identityLine],
    [{ identity: ' KEEP' }, `${identityLine}: start --stores on --identity keep`, `${identityLine}: up --stores on --identity keep`, identityLine],
    [{ docker: true }, `${dockerLine}: start --stores on --docker`, `${dockerLine}: start --stores on --docker`, `${dockerLine}: leave out --docker`],
  ]) {
    assert.equal(storesRefusal(flags, off, HERE), start, JSON.stringify(flags))
    assert.equal(storesRefusal(flags, off, UP), up, `up ${JSON.stringify(flags)}`)
    assert.equal(storesRefusal({ ...flags, stores: 'off' }, on, HERE), given, `--stores off ${JSON.stringify(flags)}`)
  }
  // identity kept, as the file remembers it: the stores it is kept in are off, so --identity drop goes with --stores off
  const kept = { ...on, identity: 'keep' }
  assert.equal(storesRefusal({ stores: 'off' }, kept, HERE), 'identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off')
  assert.equal(storesRefusal({}, { ...kept, stores: 'off' }, UP), 'identity is kept in the stores (start --identity keep), and they are off: up --identity drop --stores off')
  assert.equal(storesRefusal({ stores: 'off', identity: 'drop' }, kept, HERE), null)
  assert.equal(storesRefusal({}, kept, HERE), null)
  // --identity drop is what alloy alone does anyway
  assert.equal(storesRefusal({ identity: 'drop' }, off, HERE), null)
  // a way saved as Docker: start says what stops it and goes on natively, and what goes back to it;
  // with --native, or for up, which runs natively, nothing
  const docker = { ...off, way: 'docker' }
  assert.equal(storesRefusal({}, docker, HERE), '--stores off runs natively, and the stack here runs under Docker: stop, then start --stores off --native; start --stores on --docker goes back to it')
  assert.equal(storesRefusal({ native: true }, docker, HERE), null)
  assert.equal(storesRefusal({}, docker, UP), null)
  assert.equal(storesRefusal({}, { ...off, way: 'native' }, HERE), null)
  // the order: the system first, then --plain, --local, --keep, --identity keep, --docker
  assert.equal(storesRefusal({ ...every, stores: 'off' }, on, HERE), '--stores off runs alloy alone: not with --plain')
  assert.equal(storesRefusal({ ...every, plain: false }, off, HERE), '--local stops forwarding, which leaves alloy alone nothing: stop, or start --stores on --local')
  assert.equal(storesRefusal({ keep: '14', identity: 'keep', docker: true }, off, HERE), `${keepLine}: start --stores on --keep <days>`)
  assert.equal(storesRefusal({ identity: 'keep', docker: true }, off, HERE), `${identityLine}: start --stores on --identity keep`)
  assert.equal(storesRefusal({ docker: true }, { ...kept, stores: 'off' }, HERE), 'identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off')
  assert.equal(storesRefusal({ docker: true }, docker, HERE), `${dockerLine}: start --stores on --docker`)
})

test('what a run asks for with the stores off: the remote and its list as with them on, beside "off"; no remote, or nothing to send, refused, and a new remote left to ask', () => {
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/cfg/grafana.json' }, '/home/x')
  const on = { collector: 'alloy', forward: FWD }
  const off = { ...on, stores: 'off' }
  const to = { to: 'https://otlp.example/otlp', user: '42' }
  // given, or remembered: what the stores on would ask for, and the stores off beside it
  assert.deepEqual(wanted({ stores: 'off' }, on, cfg, HERE), { ...on, stores: 'off' })
  assert.deepEqual(wanted({}, off, cfg, HERE), { ...on, stores: 'off' })
  assert.deepEqual(wanted({ stores: 'off', ...to, share: 'usage,sessions' }, {}, cfg, HERE), { collector: 'alloy', forward: { url: 'https://otlp.example/otlp', user: '42', tokenFile: '/cfg/remote.token', share: ['usage', 'sessions'] }, stores: 'off' })
  assert.deepEqual(wanted({ share: 'tools', label: 'desk' }, off, cfg, HERE), { collector: 'alloy', forward: { ...FWD, share: ['tools'], label: 'desk' }, stores: 'off' })
  // the stores on, given over a file that says off: what the stores on always asked for, and no key
  assert.deepEqual(wanted({ stores: 'on' }, off, cfg, HERE), on)
  assert.deepEqual(wanted({}, on, cfg, HERE), on)
  // going back to the whole stack with the plain collector, or with no remote: as --plain and --local always do
  assert.deepEqual(wanted({ stores: 'on', plain: true, identity: 'drop' }, off, cfg, HERE), { collector: undefined, forward: undefined })
  assert.deepEqual(wanted({ stores: 'on', local: true }, off, cfg, HERE), { collector: 'alloy', forward: undefined })
  // storesRefusal's lines first
  assert.throws(() => wanted({ plain: true }, off, cfg, HERE), { message: '--plain runs the stores\' own collector, and they are off: start --stores on --plain' })
  assert.throws(() => wanted({ stores: 'off' }, on, cfg, { ...HERE, arch: 'riscv64' }), { message: '--stores off runs natively on Linux (x86_64 or arm64) and macOS (Apple silicon) alone; start --stores on runs the stack under Docker' })
  // no remote: start names --to, up names the start that sets one
  assert.throws(() => wanted({ stores: 'off' }, {}, cfg, HERE), { message: NO_REMOTE_ALONE })
  assert.equal(NO_REMOTE_ALONE, '--stores off sends to a remote alone: --to <address> --user <id>')
  assert.throws(() => wanted({ stores: 'off' }, { collector: 'alloy' }, cfg, UP), { message: '--stores off sends to a remote alone: start --stores off --to <address> --user <id>' })
  // the empty list: typed, or what that remote kept; with --yes a new remote is never asked for one
  assert.equal(NOTHING_TO_SEND, '--stores off needs something to send: --share <groups>')
  const kept = { collector: 'alloy', forward: { ...FWD, share: [] } }
  for (const [flags, saved] of [
    [{ stores: 'off', ...to, share: 'none' }, {}],
    [{ stores: 'off', share: 'none' }, on],
    [{ stores: 'off' }, kept],
    [{ stores: 'off', to: FWD.url }, kept],
    [{ stores: 'off', ...to, yes: true }, {}],
  ]) assert.throws(() => wanted(flags, saved, cfg, HERE), { message: NOTHING_TO_SEND }, JSON.stringify(flags))
  assert.throws(() => wanted({ stores: 'off' }, kept, cfg, UP), { message: '--stores off needs something to send: share <groups> picks it' })
  // a new remote with no --share and no --yes: start asks for the list on a terminal, and refuses a blank one there
  const fresh = wanted({ stores: 'off', ...to }, {}, cfg, HERE)
  assert.deepEqual(fresh, { collector: 'alloy', forward: { url: 'https://otlp.example/otlp', user: '42', tokenFile: '/cfg/remote.token', share: [] }, stores: 'off' })
  assert.equal(asksFirst(fresh, {}), true)
  assert.deepEqual(wanted({ stores: 'off', to: 'https://b.example/otlp' }, kept, cfg, HERE).forward.share, [])
})

test('with the stores off Alloy runs alone.alloy: the --to text with the stores cut out, never for the empty list; with them on, the files are forward.alloy and local.alloy as rendered', () => {
  const base = readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8')
  const contract = readContract(ROOT)
  const off = { ...alloyCfg(FWD), stores: 'off' }
  assert.equal(ALONE_TEMPLATE, 'alone.alloy')
  assert.equal(alloyTemplate(off), 'alone.alloy')
  assert.equal(alloyText(off, ROOT), aloneText(forwardText(base, contract, FWD.share)))
  assert.notEqual(alloyText(off, ROOT), alloyText(alloyCfg(FWD), ROOT))
  for (const forward of [undefined, { ...FWD, share: [] }]) {
    assert.throws(() => alloyText({ ...alloyCfg(forward), stores: 'off' }, ROOT), { message: NOTHING_TO_SEND }, JSON.stringify(forward))
  }
  // the stores on: local.alloy, or the base with the remote's branch
  assert.equal(alloyTemplate(alloyCfg()), 'local.alloy')
  assert.equal(alloyTemplate(alloyCfg({ ...FWD, share: [] })), 'local.alloy')
  assert.equal(alloyTemplate(alloyCfg(FWD)), 'forward.alloy')
  assert.equal(alloyText(alloyCfg(FWD), ROOT), forwardText(base, contract, FWD.share))
  assert.equal(alloyText(alloyCfg(), ROOT), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
  // the collector's sum covers the file's name and its text
  assert.match(collectorExtra(off, ROOT), /"template":"alone\.alloy"/)
})
