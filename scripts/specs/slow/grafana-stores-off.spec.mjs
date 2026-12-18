// The switch of the stores, in the slower lane: start --stores off on a running native stack and back,
// --stores on --plain from Alloy alone, a switch whose fetch of Alloy fails, and what waits for the remote
// named where it stays when the way changes between Docker and the native stack. Each runs the command on
// a served stack or a stub docker (grafana-fakes.mjs); grafana.spec.mjs holds start --stores off itself,
// its question and its fetch on every change. Nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { alloyOf, DATA_MARK, SERVICES, queueName, restartLine, storesOffLine, storesOnLine } from '../../lib/grafana.mjs'
import { CLI, callerEnv } from '../fakes.mjs'
import { NO_CONFIG, cliAsync, COMPOSE, COMPOSE_ALLOY, lines, servedStack, alloyCase, procText, pidOf, exeOf, stopServed, envOf } from '../grafana-fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()

// The command in these specs never reads a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

test('start --stores off on a running stack stops the stores and Grafana, keeps their data and what waits for the remote, and restarts alloy alone; --stores on brings them back', { timeout: 180_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39986/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  const stores = ['prometheus', 'loki', 'tempo', 'grafana']
  try {
    const full = await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], c.env)
    assert.equal(full.code, 0, full.err + full.out)
    const was = Object.fromEntries(SERVICES.map(svc => [svc, pidOf(data, svc)]))
    writeFileSync(join(queue, 'exporter_logs'), 'waits for the remote')
    writeFileSync(join(data, 'loki', 'kept'), 'a store\'s data')
    const off = await s.run(['start', '--stores', 'off', '--yes', '--settings', c.file], c.env)
    assert.equal(off.code, 0, off.err + off.out)
    const out = lines(off.out)
    assert.deepEqual(out.slice(0, 3), [storesOffLine(stores, data), restartLine(true), out[2]])
    assert.match(out[2], /^alloy ready in \d+ s$/)
    for (const svc of stores) assert.equal(exeOf(was[svc]), '', svc)
    assert.notEqual(pidOf(data, 'otelcol'), was.otelcol)
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'alone.alloy')))
    assert.deepEqual(readdirSync(join(data, 'conf-alloy')), ['alone.alloy'])
    // their data stays, and what waits for the remote stays in the same queue
    assert.equal(readFileSync(join(data, 'loki', 'kept'), 'utf8'), 'a store\'s data')
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, queue)
    assert.equal(readFileSync(join(queue, 'exporter_logs'), 'utf8'), 'waits for the remote')
    // the address of the Grafana that stopped goes from the settings
    assert.ok(out.includes('  - pluginConfigs.skyggn.options.grafanaUrl'), off.out)
    assert.equal(c.saved().stores, 'off')
    // and back
    const on = await s.run(['start', '--stores', 'on', '--yes', '--settings', c.file], c.env)
    assert.equal(on.code, 0, on.err + on.out)
    assert.deepEqual(lines(on.out).slice(0, 2), [storesOnLine, restartLine(true)])
    assert.match(lines(on.out)[2], /^stack ready in \d+ s$/)
    for (const svc of SERVICES) assert.ok(exeOf(pidOf(data, svc)), svc)
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'forward.alloy')))
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, queue)
    assert.equal(readFileSync(join(queue, 'exporter_logs'), 'utf8'), 'waits for the remote')
    assert.ok(lines(on.out).includes(`  + pluginConfigs.skyggn.options.grafanaUrl = "http://127.0.0.1:${c.ports.grafana}"`), on.out)
    assert.ok(lines(on.out).includes(`Grafana: http://127.0.0.1:${c.ports.grafana}`), on.out)
    assert.equal(c.saved().stores, undefined)
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')), { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: ['usage', 'sessions'] } })
  } finally {
    await stopServed(c)
  }
})

test('start --stores on --plain on alloy alone goes back to the whole stack with the plain collector, as --plain always does: the remote is forgotten, what waits for it kept', { timeout: 180_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39983/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  try {
    const alone = await s.run(['start', '--stores', 'off', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], c.env)
    assert.equal(alone.code, 0, alone.err + alone.out)
    writeFileSync(join(queue, 'exporter_logs'), 'waits for the remote')
    assert.deepEqual(s.starts(), ['alloy'])
    // what the refusal of --plain with the stores off names
    const r = await s.run(['start', '--identity', 'drop', '--stores', 'on', '--plain', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    const out = lines(r.out)
    assert.deepEqual(out.slice(0, 2), [storesOnLine, 'the collector becomes the plain one again: restarting it'])
    assert.ok(out.includes(`the queue for ${remote} as 42 (usage, sessions) stays in ${queue} (0 KB on disk): start --to ${remote} --user 42 --share usage,sessions sends what it holds, reset --yes deletes it with all the stack's data`), r.out)
    assert.match(out[3], /^stack ready in \d+ s$/)
    assert.ok(out.includes(`Grafana: http://127.0.0.1:${c.ports.grafana}`), r.out)
    // the whole stack, the plain collector its door; alloy alone stopped
    assert.deepEqual(s.starts().slice(1).sort(), [...SERVICES].sort())
    for (const svc of SERVICES) assert.ok(exeOf(pidOf(data, svc)), svc)
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'), exeOf(pidOf(data, 'otelcol')))
    // the file: no stores, no Alloy and no remote, as after start --plain from forwarding; what waited stays on disk
    assert.deepEqual(c.saved(), { way: 'native' })
    assert.equal(readFileSync(join(queue, 'exporter_logs'), 'utf8'), 'waits for the remote')
    // and alloy alone again from there takes the remote anew
    const again = await s.run(['start', '--stores', 'off', '--yes', '--settings', c.file], c.env)
    assert.deepEqual([again.code, again.err.trim()], [1, '--stores off sends to a remote alone: --to <address> --user <id>'])
  } finally {
    await stopServed(c)
  }
})

test('alloy alone ran natively: once the stores come back under Docker, what waits for its remote is named in the data folder, not in Docker\'s volume', { timeout: 60_000 }, async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'https://otlp.example.test/otlp'
  const forward = { url: remote, user: '42', tokenFile: c.tokenFile, share: ['usage', 'sessions'] }
  const queue = join(data, 'alloy', queueName(forward))
  try {
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward, stores: 'off', way: 'docker' }))
    mkdirSync(queue, { recursive: true })
    writeFileSync(join(queue, 'exporter_logs'), 'waits for the remote')
    const r = await cliAsync(['start', '--stores', 'on', '--plain', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.ok(lines(r.out).some(l => l.startsWith(`the queue for ${remote} as 42 (usage, sessions) stays in ${queue} (`)), r.out)
    assert.doesNotMatch(r.out, /Docker's volume/)
  } finally {
    c.done()
  }
})

test('a running native stack switched to alloy alone fetches alloy before anything is saved: a fetch that fails leaves the config file and the stack as they were', { timeout: 180_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  // fetch answers every https address with what is not the pinned build
  const stub = join(c.dir, 'fetch.mjs')
  writeFileSync(stub, `const real = globalThis.fetch
globalThis.fetch = async (url, opts) => (String(url).startsWith('https://') ? new Response('not the pinned build') : real(url, opts))
`)
  try {
    const full = await s.run(['start', '--native', '--plain', '--yes', '--settings', c.file], c.env)
    assert.equal(full.code, 0, full.err + full.out)
    const was = readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
    const pids = Object.fromEntries(SERVICES.map(svc => [svc, pidOf(data, svc)]))
    // alloy not in the cache: the switch must fetch it
    rmSync(join(c.env.SKYGGN_GRAFANA_CACHE, ALLOY.id), { recursive: true, force: true })
    rmSync(join(c.env.SKYGGN_GRAFANA_CACHE, 'dl'), { recursive: true, force: true })
    const r = await new Promise(done => {
      const child = spawn(process.execPath, ['--import', pathToFileURL(join(c.dir, 'served.mjs')).href, '--import', pathToFileURL(stub).href, CLI,
        'start', '--stores', 'off', '--to', 'http://127.0.0.1:39911/otlp', '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], { env: callerEnv(c.env) })
      child.stdin.end()
      let out = ''
      let err = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { err += d })
      child.on('close', code => done({ code, out, err }))
    })
    assert.equal(r.code, 1, r.out)
    assert.equal(r.err.trim(), `${ALLOY.url} does not match its pinned sha256: nothing unpacked`)
    assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), was)
    for (const svc of SERVICES) assert.equal(pidOf(data, svc), pids[svc], svc)
    for (const svc of SERVICES) assert.ok(exeOf(pids[svc]), svc)
  } finally {
    await stopServed(c)
  }
})

test('alloy alone ran natively: under Docker the same remote and list are a queue in another place, so what waits in the data folder is named, with the way that sends it', { timeout: 60_000 }, async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'https://otlp.example.test/otlp'
  const forward = { url: remote, user: '42', tokenFile: c.tokenFile, share: ['usage', 'sessions'] }
  const queue = join(data, 'alloy', queueName(forward))
  try {
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward, stores: 'off', way: 'native' }))
    mkdirSync(queue, { recursive: true })
    writeFileSync(join(data, DATA_MARK), 'skyggn grafana stack data\n')
    writeFileSync(join(queue, 'exporter_logs'), 'waits for the remote')
    const r = await cliAsync(['start', '--stores', 'on', '--docker', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lines(r.out).some(l => l.startsWith(`the queue for ${remote} as 42 (usage, sessions) stays in ${queue} (`) && l.includes(': stop, then start --stores off --native sends what it holds, reset --yes deletes it')), r.out)
    // and back: once alloy alone runs again, what waits in Docker's volume is named
    const back = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(back.code, 0, back.err + back.out)
    const volume = `Docker's volume mine_alloy (${queueName(forward)})`
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward, way: 'docker' }))
    const alone = await servedStack(c.dir).run(['start', '--stores', 'off', '--native', '--yes', '--settings', c.file], env)
    assert.equal(alone.code, 0, alone.err + alone.out)
    assert.ok(lines(alone.out).some(l => l === `the queue for ${remote} as 42 (usage, sessions) stays in ${volume}: stop, then start --stores on --docker sends what it holds, docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it with all the stack's data, every queue too`), alone.out + alone.err)
  } finally {
    await stopServed(c)
  }
})
