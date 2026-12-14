// Identity held back at the door (--identity and the account switch), the machine's own figures and
// the graphics card's (--machine and --gpu), the token command, the help, and this machine's label.
// The fakes are in grafana-fakes.mjs; nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  SERVICES, exportKeys, queueName, ownAccount, withoutAccount, accountOutOfStep, labelChangeLine, tokenFileRefusal, helpCommands,
} from '../lib/grafana.mjs'
import { CLI, callerEnv, endAll as killAll, pause, quietOffset } from './fakes.mjs'
import {
  scratch, NO_CONFIG, cli, startAs, running, cliAsync, COMPOSE, startCase, lines, SCRIPT, servedStack, alloyCase, procText, pidOf, exeOf, stopServed,
  waitingMetrics, envOf, fileOfAnother, NO_FILE_OF_ANOTHER, storeData, dataFiles,
} from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The command in these specs never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
// Nor does it read a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- identity held back at the door ---

test('--identity is for start and up, and takes keep or drop', async () => {
  const c = await startCase('absent')
  try {
    for (const what of ['on', 'off', 'status', 'stop', 'down', 'sample', 'reset']) {
      const r = await cliAsync([what, '--identity', 'keep', '--settings', c.file], c.env)
      assert.equal(r.code, 1, what)
      assert.equal(r.err.trim(), '--identity is for start and up: on and off follow what start remembered', what)
    }
    const bad = await cliAsync(['start', '--identity', 'some', '--settings', c.file], c.env)
    assert.equal(bad.err.trim(), '--identity takes keep or drop, not "some"')
    // refused before anything is written or started
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(c.file) && !existsSync(c.env.SKYGGN_GRAFANA_DATA))
    // a config file that says anything but keep is refused as any bad file is
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, '{"identity":"drop"}\n')
    const file = await cliAsync(['status', '--settings', c.file], c.env)
    assert.equal(file.err.trim(), `${c.env.SKYGGN_GRAFANA_CONFIG}: identity must be "keep" or left out, not "drop"`)
  } finally {
    c.done()
  }
})

test('on writes the account switch beside the other keys while identity is held back, leaves it out and takes it out once kept, and off takes it out', async () => {
  const c = await startCase('absent')
  const env = c.env
  const read = () => JSON.parse(readFileSync(c.file, 'utf8'))
  try {
    const on = await cliAsync(['on', '--settings', c.file], env)
    assert.equal(on.code, 0, on.err)
    assert.ok(lines(on.out).includes('  + env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "false"'), on.out)
    assert.equal(read().env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')
    // kept: on follows what start remembered, and takes its own switch out, saying so
    writeFileSync(env.SKYGGN_GRAFANA_CONFIG, '{ "identity": "keep" }\n')
    const kept = await cliAsync(['on', '--settings', c.file], env)
    assert.equal(kept.code, 0, kept.err)
    assert.deepEqual(lines(kept.out).filter(l => /^ {2}[-+~] /.test(l)), ['  - env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID'])
    assert.equal(read().env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, undefined)
    assert.equal(read().env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
    assert.match((await cliAsync(['on', '--settings', c.file], env)).out, /^already on in /)
    // a value the person set is theirs, kept or not: never a clash, left as it is, said in one line
    const data = read()
    data.env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = 'true'
    writeFileSync(c.file, JSON.stringify(data, null, 2))
    const keptTheirs = await cliAsync(['on', '--settings', c.file], env)
    assert.deepEqual(lines(keptTheirs.out).slice(0, 2), [`already on in ${c.file}`, '  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "true" (yours): it says whether Claude Code sends the two account ids'])
    assert.equal(read().env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'true')
    rmSync(env.SKYGGN_GRAFANA_CONFIG)
    const theirs = await cliAsync(['on', '--settings', c.file], env)
    assert.equal(theirs.code, 0, theirs.err)
    assert.deepEqual(lines(theirs.out).slice(0, 2), [`already on in ${c.file}`, '  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "true" (yours): identity is held back at the collector whatever Claude Code sends'])
    assert.equal(read().env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'true')
    // off takes out the one on wrote (a file on made, holding the rest of on's keys), and leaves the person's
    data.env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = 'false'
    writeFileSync(c.file, JSON.stringify(data, null, 2))
    const off = await cliAsync(['off', '--settings', c.file], env)
    assert.ok(lines(off.out).includes('  - env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID'), off.out)
    assert.equal(existsSync(c.file) ? read().env : undefined, undefined)
  } finally {
    c.done()
  }
})

test('a person\'s own account switch, true or false, is theirs under drop and under keep: on and start leave it and say so, off and stop leave it', async () => {
  for (const own of ['true', 'false']) {
    for (const identity of ['drop', 'keep']) {
      const c = await startCase('absent')
      const env = c.env
      const read = () => JSON.parse(readFileSync(c.file, 'utf8'))
      const why = identity === 'keep' ? 'it says whether Claude Code sends the two account ids' : 'identity is held back at the collector whatever Claude Code sends'
      const line = `  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "${own}" (yours): ${why}`
      try {
        // set by their own hand before this command ever wrote the file
        writeFileSync(c.file, JSON.stringify({ env: { OTEL_METRICS_INCLUDE_ACCOUNT_UUID: own, MY_OWN: 'x' } }, null, 2))
        if (identity === 'keep') writeFileSync(env.SKYGGN_GRAFANA_CONFIG, '{ "identity": "keep" }\n')
        const on = await cliAsync(['on', '--settings', c.file], env)
        assert.equal(on.code, 0, `${own} ${identity}: ${on.err}`)
        assert.ok(lines(on.out).includes(line), `${own} ${identity}: ${on.out}`)
        assert.ok(!lines(on.out).some(l => /^ {2}[-+~] env\.OTEL_METRICS_INCLUDE_ACCOUNT_UUID/.test(l)), on.out)
        assert.equal(read().env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, own)
        assert.equal(read().env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
        // again: nothing to write, the line said again
        const again = await cliAsync(['on', '--settings', c.file], env)
        assert.deepEqual(lines(again.out).slice(0, 2), [`already on in ${c.file}`, line])
        // off takes out what on wrote and leaves theirs, saying so
        const off = await cliAsync(['off', '--settings', c.file], env)
        assert.equal(off.code, 0, off.err)
        assert.ok(lines(off.out).includes(`  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "${own}" (yours)`), off.out)
        assert.ok(!lines(off.out).some(l => /^ {2}- env\.OTEL_METRICS_INCLUDE_ACCOUNT_UUID/.test(l)), off.out)
        assert.deepEqual(read(), { env: { OTEL_METRICS_INCLUDE_ACCOUNT_UUID: own, MY_OWN: 'x' } })
        // a second off: nothing more to take out, theirs still said
        const off2 = await cliAsync(['off', '--settings', c.file], env)
        assert.deepEqual(lines(off2.out), [`kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "${own}" (yours)`, `nothing to remove in ${c.file}`])
      } finally {
        c.done()
      }
    }
  }
})

test('start, with the person\'s own account switch: the stack comes up, nothing refused, their value left and said once; stop leaves it, and every file of the data', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  try {
    writeFileSync(c.file, JSON.stringify({ env: { OTEL_METRICS_INCLUDE_ACCOUNT_UUID: 'true' } }, null, 2))
    const start = await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(start.code, 0, start.err + start.out)
    assert.ok(lines(start.out).includes('  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "true" (yours): identity is held back at the collector whatever Claude Code sends'), start.out)
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'true')
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
    // up --identity keep changes no settings: their switch is theirs, so nothing is out of step to say
    const up = await s.run(['up', '--identity', 'keep'], { ...c.env, SKYGGN_GRAFANA_SETTINGS: c.file })
    assert.equal(up.code, 0, up.err + up.out)
    assert.ok(!up.out.includes('follows the choice'), up.out)
    // the stores' data, which stop leaves until a person deletes it
    storeData(c.env.SKYGGN_GRAFANA_DATA)
    const kept = dataFiles(c.env.SKYGGN_GRAFANA_DATA)
    const stopped = await s.run(['stop', '--settings', c.file], c.env)
    assert.equal(stopped.code, 0, stopped.err + stopped.out)
    assert.ok(lines(stopped.out).includes('  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "true" (yours)'), stopped.out)
    assert.deepEqual(dataFiles(c.env.SKYGGN_GRAFANA_DATA), kept, 'every file of the data folder stays as it was, but the pids under run/')
    assert.deepEqual(JSON.parse(readFileSync(c.file, 'utf8')), { env: { OTEL_METRICS_INCLUDE_ACCOUNT_UUID: 'true' } })
  } finally {
    await stopServed(c)
  }
})

test('up --identity while the export is on says, in one line, that on or start brings the account switch in step', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const env = { ...c.env, SKYGGN_GRAFANA_SETTINGS: c.file }
  const LINE = `env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID in ${c.file} follows the choice at the next on or start: node scripts/grafana.mjs on`
  try {
    const start = await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(start.code, 0, start.err + start.out)
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')
    const keep = await s.run(['up', '--identity', 'keep'], env)
    assert.equal(keep.code, 0, keep.err + keep.out)
    assert.equal(lines(keep.out).filter(l => l === LINE).length, 1, keep.out)
    // up writes no settings: the switch is as it was until on brings it in step
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')
    const on = await s.run(['on', '--settings', c.file], c.env)
    assert.ok(lines(on.out).includes('  - env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID'), on.out)
    // in step now: nothing to say; back to drop, out of step the other way
    assert.ok(!(await s.run(['up', '--identity', 'keep'], env)).out.includes(LINE))
    const drop = await s.run(['up', '--identity', 'drop'], env)
    assert.equal(lines(drop.out).filter(l => l === LINE).length, 1, drop.out)
  } finally {
    await stopServed(c)
  }
})

test('the account switch: whose it is, the keys without it, and whether a file is out of step with the choice', () => {
  const on = JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318', OTEL_METRICS_INCLUDE_ACCOUNT_UUID: 'false' } })
  const bare = JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318' } })
  // any value but the one on writes is theirs; that one only while the copy from before holds it
  assert.equal(ownAccount('{"env":{"OTEL_METRICS_INCLUDE_ACCOUNT_UUID":"true"}}'), 'true')
  assert.equal(ownAccount('{"env":{"OTEL_METRICS_INCLUDE_ACCOUNT_UUID":false}}'), false)
  assert.equal(ownAccount(on), undefined)
  assert.equal(ownAccount(on, '{"env":{"OTEL_METRICS_INCLUDE_ACCOUNT_UUID":"false"}}'), 'false')
  assert.equal(ownAccount(on, '{"env":{}}'), undefined)
  assert.equal(ownAccount(bare), undefined)
  assert.equal(ownAccount('not json'), undefined)
  const keys = exportKeys(4318, { grafana: 3000 })
  assert.equal(withoutAccount(keys).length, keys.length - 1)
  assert.ok(!withoutAccount(keys).some(k => k.path[1] === 'OTEL_METRICS_INCLUDE_ACCOUNT_UUID'))
  // out of step: the export on, the switch on's, and the choice the other way
  assert.equal(accountOutOfStep(on, '', 4318, 'keep'), true)
  assert.equal(accountOutOfStep(on, '', 4318, 'drop'), false)
  assert.equal(accountOutOfStep(bare, '', 4318, 'drop'), true)
  assert.equal(accountOutOfStep(bare, '', 4318, 'keep'), false)
  // not when the export is off or elsewhere, nor when the switch is the person's own
  assert.equal(accountOutOfStep(on, '', 14318, 'keep'), false)
  assert.equal(accountOutOfStep('{}', '', 4318, 'drop'), false)
  assert.equal(accountOutOfStep(on, '{"env":{"OTEL_METRICS_INCLUDE_ACCOUNT_UUID":"false"}}', 4318, 'keep'), false)
})

test('a native stack from before the door is brought over by the next start: the collector alone restarts, and what the stores hold is said once; keep and drop switch it', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const run = f => join(data, 'run', f)
  const said = out => lines(out).filter(l => l.startsWith('identity is held back'))
  const LINE = 'identity is held back from now on; what the stores took before keeps it until it ages out (7 days) or reset --yes deletes all the stack\'s data'
  try {
    const first = await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(first.code, 0, first.err + first.out)
    // a new stack holds nothing from before: nothing to say
    assert.deepEqual(said(first.out), [])
    assert.equal(readFileSync(run('identity'), 'utf8'), 'drop\n')
    assert.match(readFileSync(join(data, 'conf', 'otelcol.yaml'), 'utf8'), /where "drop" != "keep"/)
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol-0.165.0/otelcol'))
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')

    // the collector as an earlier version left it: the plain build of then, its own sum, no record of identity
    writeFileSync(join(data, 'loki', 'kept.txt'), 'the data')
    const stores = ['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc))
    killAll([pidOf(data, 'otelcol')])
    await pause(300)
    const former = join(c.env.SKYGGN_GRAFANA_CACHE, 'otelcol-otlp-0.165.0', 'otelcol-otlp')
    mkdirSync(dirname(former), { recursive: true })
    copyFileSync('/bin/bash', former)
    chmodSync(former, 0o755)
    const old = startAs(data, 'otelcol', former, 'while :; do sleep 1; done')
    // with no record of its program either, as a stack from before that record: known by the cache's own path
    rmSync(run('otelcol.program'), { force: true })
    writeFileSync(run('otelcol.conf'), '295e0519e15cdb54\n')
    rmSync(run('identity'))
    const st0 = await s.run(['status', '--settings', c.file], c.env)
    assert.match(st0.out, /^otelcol {6}up /m)

    const over = await s.run(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(over.code, 0, over.err + over.out)
    assert.deepEqual(lines(over.out).slice(0, 4).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (native)', 'its configs or its arguments changed since it started: restarting otelcol', LINE, 'stack ready in N s',
    ])
    assert.ok(!running(old))
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol-0.165.0/otelcol'))
    assert.deepEqual(['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc)), stores)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')
    assert.equal(readFileSync(run('identity'), 'utf8'), 'drop\n')
    // once over, nothing more is said or restarted
    const again = await s.run(['start', '--yes', '--settings', c.file], c.env)
    assert.deepEqual(said(again.out), [])
    assert.ok(!again.out.includes('restarting'), again.out)

    // keep: the collector alone restarts letting it through; remembered; status says it; the source's switch goes
    const keep = await s.run(['start', '--identity', 'keep', '--yes', '--settings', c.file], c.env)
    assert.equal(keep.code, 0, keep.err + keep.out)
    assert.ok(lines(keep.out).includes('its configs or its arguments changed since it started: restarting otelcol'), keep.out)
    assert.deepEqual(said(keep.out), [])
    assert.ok(lines(keep.out).includes('  - env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID'), keep.out)
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, undefined)
    assert.match(readFileSync(join(data, 'conf', 'otelcol.yaml'), 'utf8'), /where "keep" != "keep"/)
    assert.deepEqual(c.saved(), { identity: 'keep', way: 'native' })
    assert.deepEqual(['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc)), stores)
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.ok(lines(st.out).includes('identity     kept in the stores (start --identity keep): start --identity drop holds it back; a remote never gets it'), st.out)
    // up keeps what start remembered
    assert.equal((await s.run(['up'], c.env)).out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    // Alloy gets it in its environment, and the switch to Alloy keeps it
    const a = await s.run(['up', '--alloy'], c.env)
    assert.equal(a.code, 0, a.err + a.out)
    assert.match(procText(pidOf(data, 'otelcol'), 'environ'), /(^| )SKYGGN_GRAFANA_IDENTITY=keep( |$)/)
    assert.deepEqual(c.saved(), { collector: 'alloy', identity: 'keep', way: 'native' })

    // drop: the collector alone restarts holding it back, and says the stores keep what they took meanwhile
    const drop = await s.run(['start', '--identity', 'drop', '--yes', '--settings', c.file], c.env)
    assert.equal(drop.code, 0, drop.err + drop.out)
    assert.ok(lines(drop.out).includes('its configs or its arguments changed since it started: restarting alloy'), drop.out)
    assert.deepEqual(said(drop.out), [LINE])
    assert.ok(lines(drop.out).includes('  + env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "false"'), drop.out)
    assert.match(procText(pidOf(data, 'otelcol'), 'environ'), /(^| )SKYGGN_GRAFANA_IDENTITY=drop( |$)/)
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'native' })
    assert.deepEqual(['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc)), stores)
    const st2 = await s.run(['status', '--settings', c.file], c.env)
    assert.ok(!lines(st2.out).some(l => l.startsWith('identity')), st2.out)
  } finally {
    await stopServed(c)
  }
})

test('a Docker stack from before the door is brought over by the next start, said once; keep and drop recreate the collector alone', { timeout: 60_000 }, async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const ups = () => c.docker.log().split('\n').filter(l => l.includes(' up -d '))
  const labels = () => Object.fromEntries(readFileSync(join(c.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t')))
  const handed = () => c.docker.envLog().split('\n').filter(l => l.startsWith('  SKYGGN_GRAFANA_IDENTITY=')).at(-1)
  const said = out => lines(out).filter(l => l.startsWith('identity is held back'))
  const LINE = `identity is held back from now on; what the stores took before keeps it until it ages out (7 days) or docker compose -p mine -f ${COMPOSE} down -v deletes all the stack's data`
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal(handed(), '  SKYGGN_GRAFANA_IDENTITY=drop')
    const now = labels()
    // as a stack started by an earlier version stands: the collector's label of then, no identity label
    writeFileSync(join(c.dir, 'docker.pids.labels'), SERVICES.map(s => `${s}\t${s === 'otelcol' ? 'd6e3397855f1bf33' : now[s]}\n`).join(''))
    writeFileSync(join(c.dir, 'docker.pids.identity'), 'otelcol\t\n')
    const over = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(over.code, 0, over.err + over.out)
    assert.deepEqual(lines(over.out).slice(0, 4).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (Docker)', 'its configs or its arguments changed since it started: restarting otelcol', LINE, 'stack ready in N s',
    ])
    assert.equal(ups().length, 2)
    assert.deepEqual(labels(), now)
    const again = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.deepEqual(said(again.out), [])
    assert.equal(ups().length, 2)
    // keep: only the collector's label changes, and it is handed keep
    const keep = await cliAsync(['start', '--identity', 'keep', '--yes', '--settings', c.file], env)
    assert.equal(keep.code, 0, keep.err + keep.out)
    assert.deepEqual(said(keep.out), [])
    assert.equal(handed(), '  SKYGGN_GRAFANA_IDENTITY=keep')
    assert.deepEqual(SERVICES.filter(s => labels()[s] !== now[s]), ['otelcol'])
    assert.deepEqual(c.saved(), { identity: 'keep', way: 'docker' })
    // drop again: said, since the stores took identity meanwhile
    const drop = await cliAsync(['start', '--identity', 'drop', '--yes', '--settings', c.file], env)
    assert.deepEqual(said(drop.out), [LINE])
    assert.equal(handed(), '  SKYGGN_GRAFANA_IDENTITY=drop')
    assert.deepEqual(labels(), now)
    assert.deepEqual(c.saved(), { way: 'docker' })
  } finally {
    c.done()
  }
})

// --- the machine's own figures and the graphics card's ---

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

// --- the token command, and this machine's label ---

// A made-up token: no one's, never a real one.
const madeUp = () => `glc_spec_${Math.random().toString(36).slice(2)}_MADEUP`
// The command with its stdin fed as `feed` says (a string written and closed, or a function given
// the child), run under umask 000 so a mode is the command's own, not the umask's.
function tokenRun(args, env, feed = '', { preload } = {}) {
  return new Promise(done => {
    const node = [...(preload ? ['--import', pathToFileURL(preload).href] : []), CLI, ...args]
    const child = spawn('/bin/sh', ['-c', 'umask 000; exec "$0" "$@"', process.execPath, ...node], { env: callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, ...env }) })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
    if (typeof feed === 'function') feed(child)
    else child.stdin.end(feed)
  })
}
const modeOf = path => (statSync(path).mode & 0o777).toString(8)
// every file under a folder, with what it holds
const filesUnder = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesUnder(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []))

test('token --stdin writes the token 600 in a folder made 700, and it is in no argument, variable, printed line or other file', async () => {
  const dir = scratch()
  const env = { SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
  const file = join(dir, 'cfg', 'remote.token')
  const token = madeUp()
  try {
    // held while the pipe is open: the process's arguments and environment lack it
    let seen = ''
    const r = await tokenRun(['token', '--stdin'], env, child => {
      child.stdin.write(`${token}\n`)
      setTimeout(() => {
        seen = procText(child.pid, 'cmdline') + procText(child.pid, 'environ')
        child.stdin.end()
      }, 400)
    })
    assert.equal(r.code, 0, r.err)
    assert.ok(seen.includes('token') && seen.includes('--stdin'), seen.slice(0, 200))
    assert.ok(!seen.includes(token))
    // nor in any process it left behind: it starts none
    const holders = readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => (procText(d, 'cmdline') + procText(d, 'environ')).includes(token))
    assert.deepEqual(holders, [])
    assert.deepEqual(lines(r.out), [`made ${join(dir, 'cfg')}, yours alone (mode 700)`, `token written to ${file}, readable by you alone (mode 600)`])
    assert.equal(modeOf(file), '600')
    assert.equal(modeOf(join(dir, 'cfg')), '700')
    assert.equal(readFileSync(file, 'utf8'), `${token}\n`)
    assert.ok(!r.out.includes(token) && !r.err.includes(token))
    assert.deepEqual(filesUnder(dir).filter(f => readFileSync(f, 'latin1').includes(token)), [file])
    // the file passes what start asks of it
    assert.equal(tokenFileRefusal(file, statSync(file), process.getuid(), false), null)
    // there already: refused without --yes, the file untouched, byte for byte and the same inode
    const ino = statSync(file).ino
    const second = madeUp()
    const no = await tokenRun(['token', '--stdin'], env, `${second}\n`)
    assert.equal(no.code, 1)
    assert.equal(no.err.trim(), `${file} is there already: token --yes replaces it`)
    assert.equal(no.out, '')
    assert.equal(readFileSync(file, 'utf8'), `${token}\n`)
    assert.equal(statSync(file).ino, ino)
    // --yes replaces it with a new file, 600 again; a temporary file a kill left beside it goes
    const stale = `${file}.skyggn-999999.tmp`
    writeFileSync(stale, 'left by a kill', { mode: 0o600 })
    const yes = await tokenRun(['token', '--stdin', '--yes'], env, `${second}\n`)
    assert.equal(yes.code, 0, yes.err)
    assert.deepEqual(lines(yes.out), [`token written to ${file}, readable by you alone (mode 600)`])
    assert.notEqual(statSync(file).ino, ino)
    assert.equal(readFileSync(file, 'utf8'), `${second}\n`)
    assert.ok(!existsSync(stale))
    assert.deepEqual(readdirSync(join(dir, 'cfg')).sort(), ['remote.token'])
    // a folder that is there is left as it is; one others can change is refused
    const open = join(dir, 'open')
    mkdirSync(open, { mode: 0o755 })
    chmodSync(open, 0o755)
    const into = await tokenRun(['token', '--stdin', '--token-file', join(open, 't')], env, `${token}\n`)
    assert.deepEqual(lines(into.out), [`token written to ${join(open, 't')}, readable by you alone (mode 600)`])
    assert.equal(modeOf(open), '755')
    chmodSync(open, 0o775)
    const shared = await tokenRun(['token', '--stdin', '--yes', '--token-file', join(open, 't')], env, `${second}\n`)
    assert.equal(shared.err.trim(), `${open} can be changed by others: chmod 700 ${open}, then run this again`)
    assert.equal(readFileSync(join(open, 't'), 'utf8'), `${token}\n`)
    // folders still to be made in a folder others can change: refused as a file there would be, nothing made
    chmodSync(open, 0o777)
    const deep = await tokenRun(['token', '--stdin', '--token-file', join(open, 'a', 'b', 't')], env, `${token}\n`)
    assert.equal(deep.code, 1)
    assert.equal(deep.err.trim(), `${open} can be changed by others: chmod 700 ${open}, then run this again`)
    assert.ok(!existsSync(join(open, 'a')))
    // and made, 700 each, in a folder of the person's own
    chmodSync(open, 0o755)
    const made = await tokenRun(['token', '--stdin', '--token-file', join(open, 'a', 'b', 't')], env, `${token}\n`)
    assert.equal(made.code, 0, made.err)
    assert.equal(modeOf(join(open, 'a', 'b')), '700')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the token\'s refusals: one line each, nothing written, the token never repeated', async () => {
  const dir = scratch()
  const env = { SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_OFFSET: QUIET }
  const file = join(dir, 'cfg', 'remote.token')
  const token = madeUp()
  const pair = Buffer.from(`424242:${token}`).toString('base64')
  try {
    const cases = [
      [['token', '--stdin'], '', 'nothing given: no token written'],
      [['token', '--stdin'], `${token}\nsecond line\n`, 'more than one line came: nothing written, and nothing of it was shown'],
      [['token', '--stdin'], `Basic ${pair}\n`, 'that looks like a whole header: the token alone goes here, nothing written'],
      [['token', '--stdin'], `${pair}\n`, 'that is the id and the token together, as Grafana shows them for a header: the token alone goes here, nothing written'],
      [['token', '--stdin'], `${token}\u001b[A\n`, 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written'],
      [['token', '--stdin'], `${token} x\n`, 'the token is one line with no spaces: nothing written'],
      [['token', '--stdin'], '424242\n', 'that is digits alone, as the instance id is (--user takes it): the token goes here, nothing written'],
      [['token', token], '', 'token takes no word (not shown): a token typed on the command line is in your shell\'s history, so take it out of there, and replace the token if others can read that history'],
      [['token', `--token=${token}`], '', `a token is never given on the command line: put it in ${file} with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again without it`],
      [['token', '--stdin', '--remove'], '', '--remove and --stdin: choose one'],
      [['token', '--share', 'tools'], '', '--share is not for token: token [--stdin] [--remove] [--yes] [--token-file <file>]'],
      [['token', '--to', 'https://otlp.example.test/otlp'], '', '--to is not for token: token [--stdin] [--remove] [--yes] [--token-file <file>]'],
    ]
    for (const [args, feed, line] of cases) {
      const r = await tokenRun(args, env, feed)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), line, args.join(' '))
      assert.equal(r.out, '', args.join(' '))
      assert.ok(!r.err.includes(token) && !r.err.includes(pair), args.join(' '))
      assert.ok(!existsSync(join(dir, 'cfg')), args.join(' '))
    }
    // no terminal and no pipe asked for: nothing read
    const none = await cliAsync(['token'], env)
    assert.equal(none.err.trim(), 'no terminal to ask on: pipe the token in with token --stdin')
    // a link at the file's place is never replaced by a plain file
    mkdirSync(join(dir, 'cfg'), { mode: 0o700 })
    writeFileSync(join(dir, 'kept'), 'a file of the person\'s own\n')
    const { symlinkSync } = await import('node:fs')
    symlinkSync(join(dir, 'kept'), file)
    const link = await tokenRun(['token', '--stdin', '--yes'], env, `${token}\n`)
    assert.equal(link.err.trim(), `${file} is a link: nothing written; write the file it points to, or remove the link`)
    assert.equal(readFileSync(join(dir, 'kept'), 'utf8'), 'a file of the person\'s own\n')
    const unlinked = await tokenRun(['token', '--remove'], env)
    assert.equal(unlinked.err.trim(), `${file} is a link: nothing deleted (remove the link itself if that is what you mean)`)
    assert.ok(existsSync(join(dir, 'kept')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('token --remove deletes only a file of the person\'s own that holds one token, and says when forwarding still names it', async () => {
  const dir = scratch()
  const config = join(dir, 'grafana.json')
  const env = { SKYGGN_GRAFANA_CONFIG: config, SKYGGN_GRAFANA_OFFSET: QUIET }
  const file = join(dir, 'remote.token')
  try {
    writeFileSync(file, `${madeUp()}\n`, { mode: 0o600 })
    const r = await tokenRun(['token', '--remove'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out), [`deleted ${file}`])
    assert.ok(!existsSync(file))
    const gone = await tokenRun(['token', '--remove'], env)
    assert.deepEqual([gone.code, lines(gone.out)], [0, [`no token file at ${file}: nothing to delete`]])
    // a key file named by a slip: two lines, so not deleted
    const key = join(dir, 'id_made_up')
    writeFileSync(key, '-----BEGIN MADE UP-----\nnot a token\n-----END MADE UP-----\n', { mode: 0o600 })
    const slip = await tokenRun(['token', '--remove', '--token-file', key], env)
    assert.equal(slip.code, 1)
    assert.equal(slip.err.trim(), `${key} does not hold one token (one line, no spaces): nothing deleted`)
    assert.ok(existsSync(key))
    const folder = await tokenRun(['token', '--remove', '--token-file', dir], env)
    assert.equal(folder.err.trim(), `${dir} is not a plain file: nothing deleted`)
    // forwarding remembered with this file: said, and the file still goes
    writeFileSync(file, `${madeUp()}\n`, { mode: 0o600 })
    writeFileSync(config, JSON.stringify({ collector: 'alloy', forward: { url: 'https://otlp.example.test/otlp', user: '424242', tokenFile: file, share: ['usage', 'sessions'] } }))
    const told = await tokenRun(['token', '--remove'], env)
    // no Alloy runs: the next start is what needs the file, not an Alloy going on with it
    assert.deepEqual(lines(told.out), [`deleted ${file}`, 'forwarding to https://otlp.example.test/otlp is still remembered: start needs a token file again; start --local stops it'])
    // and token writes where forwarding reads, and says the next start takes it
    const token = madeUp()
    const put = await tokenRun(['token', '--stdin'], env, `${token}\n`)
    assert.deepEqual(lines(put.out), [`token written to ${file}, readable by you alone (mode 600)`, 'start takes the new token'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('token --remove refuses a file of another owner, and the file stays', { skip: NO_FILE_OF_ANOTHER }, async () => {
  const dir = scratch()
  try {
    const { file, uid } = fileOfAnother()
    const r = await tokenRun(['token', '--remove', '--token-file', file], { SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'), SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `${file} is not yours (owner uid ${uid}): nothing deleted`)
    assert.equal(r.out, '')
    assert.ok(existsSync(file))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a spec is handed a file of another owner only where its owner is known not to be this user', () => {
  const st = (uid, more = {}) => () => ({ uid, isFile: () => true, ...more })
  // another owner's plain file is named, with its owner
  assert.deepEqual(fileOfAnother({ uid: 1000 }, st(0)), { file: '/etc/hosts', uid: 0 })
  assert.deepEqual(fileOfAnother({ uid: 0 }, st(65534)), { file: '/etc/hosts', uid: 65534 })
  // never one of this user's own: as root the system's files are, and token --remove would take one
  assert.equal(fileOfAnother({ uid: 0 }, st(0)), undefined)
  assert.equal(fileOfAnother({ uid: 1000 }, st(1000)), undefined)
  // nor where no owner can be compared, where there is no such file, or where it is no plain file
  assert.equal(fileOfAnother({ uid: undefined }, st(0)), undefined)
  assert.equal(fileOfAnother({ uid: null }, st(0)), undefined)
  assert.equal(fileOfAnother({ uid: 1000 }, () => { throw Object.assign(new Error('no such file'), { code: 'ENOENT' }) }), undefined)
  assert.equal(fileOfAnother({ uid: 1000 }, st(0, { isFile: () => false })), undefined)
  // and the reason a test is skipped for is there exactly when no file is
  assert.equal(Boolean(NO_FILE_OF_ANOTHER), fileOfAnother() === undefined)
})

test('--help and -h print the help as the first word or right after a command, exit 0, and read no config', () => {
  const help = cli(['help']).out
  assert.ok(help.includes('\n  help          this list; --help and -h print it too, first or after a command but note and label\n'), 'the help does not name help, --help and -h')
  const named = helpCommands(help)
  assert.deepEqual(named, ['setup', 'start', 'stop', 'up', 'down', 'status', 'doctor', 'on', 'off', 'sample', 'reset', 'share', 'label', 'token', 'usage', 'note', 'cloud', 'help'])
  const dir = scratch()
  try {
    // a config file that is no JSON and an offset no command takes: a read of either stops a command
    const file = join(dir, 'grafana.json')
    writeFileSync(file, '{not json')
    const env = { SKYGGN_GRAFANA_CONFIG: file, SKYGGN_GRAFANA_OFFSET: 'bad', SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'), HOME: join(dir, 'home') }
    assert.equal(cli(['status'], env).code, 1, 'the planted config stops a command that reads it')
    const asked = [['--help'], ['-h'], ['--help', '--yes'], ['-h', 'status'], ...named.filter(w => w !== 'note' && w !== 'label').flatMap(w => [[w, '--help'], [w, '-h']])]
    for (const args of asked) {
      const r = cli(args, env)
      assert.deepEqual([r.code, r.out, r.err], [0, help, ''], args.join(' '))
    }
    assert.deepEqual(readdirSync(dir), ['grafana.json'])
    assert.equal(readFileSync(file, 'utf8'), '{not json')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--help and -h keep their place: a token on the line is refused first, note leaves them to the parser, label to its rule, an unknown word to the parser', () => {
  const env = { SKYGGN_GRAFANA_OFFSET: QUIET }
  const token = madeUp()
  for (const args of [['--help', `--token=${token}`], [`--token=${token}`, '-h'], ['status', '--help', '--token', token]]) {
    const r = cli(args, env)
    assert.equal(r.code, 1, args.join(' '))
    assert.match(r.err, /^a token is never given on the command line/, args.join(' '))
    assert.ok(!r.out.includes(token) && !r.err.includes(token), args.join(' '))
  }
  // note's words may begin with a dash: Node's parser speaks, as it does for any option note does not take
  for (const h of ['-h', '--help']) {
    const r = cli(['note', h], env)
    assert.equal(r.code, 1, `note ${h}`)
    assert.ok(r.err.startsWith(`Unknown option '${h}'.`), r.err)
    assert.equal(r.out, '')
  }
  // a label that begins with a dash gets the label's rule
  for (const h of ['-h', '-x', '--help']) {
    const r = cli(['label', h], env)
    assert.equal(r.code, 1, `label ${h}`)
    assert.equal(r.out, '', `label ${h}`)
    if (h === '--help') assert.ok(r.err.startsWith("Unknown option '--help'."), r.err)
    else assert.ok(r.err.startsWith('a label is 1 to 32 letters, digits, dashes or underscores'), r.err)
  }
  // after a word that is no command, and after a command's own word, it is the parser's
  for (const args of [['bogus', '--help'], ['status', '--yes', '-h'], ['share', 'usage', '--help']]) {
    const r = cli(args, env)
    assert.equal(r.code, 1, args.join(' '))
    assert.equal(r.out, '', args.join(' '))
  }
})

test('on Windows itself every command but the help refuses in one line: run it in the Linux side (WSL), whose Claude Code\'s settings it writes', async () => {
  const dir = scratch()
  const preload = join(dir, 'win.mjs')
  // Windows as Node reports it, and no network at all
  writeFileSync(preload, "Object.defineProperty(process, 'platform', { value: 'win32' })\nglobalThis.fetch = () => { throw new Error('no network in this spec') }\n")
  const env = { SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'), SKYGGN_GRAFANA_OFFSET: QUIET, HOME: join(dir, 'home'), PATH: join(dir, 'bin') }
  const line = 'on Windows, run this in the Linux side (WSL): it writes the settings of the Claude Code that runs there, and keeps the token file there; a Claude Code on the Windows side reads its own settings'
  const help = cli(['help']).out
  try {
    const named = helpCommands(help).filter(w => w !== 'help')
    assert.ok(named.length >= 14, named.join(' '))
    const refused = [
      ...named.map(w => [w]),
      ['token', '--stdin'], ['token', '--remove'], ['label', 'desk'], ['label', '--none'], ['share', 'usage,sessions', '--yes'], ['usage', '6'], ['note', 'a made-up note'],
      ['start', '--to', 'https://otlp.example.test/otlp', '--user', '424242', '--share', 'usage,sessions', '--yes', '--settings', join(dir, 's.json')],
      ['on', '--settings', join(dir, 's.json')], ['reset', '--yes'], ['status', '--yes'], ['bogus'],
    ]
    for (const args of refused) {
      const r = await tokenRun(args, env, `${madeUp()}\n`, { preload })
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', line], args.join(' '))
    }
    // the help, all three ways, and no word
    for (const args of [[], ['help'], ['--help'], ['-h'], ['status', '--help'], ['token', '-h']]) {
      const r = await tokenRun(args, env, '', { preload })
      assert.deepEqual([r.code, r.out, r.err], [0, help, ''], args.join(' ') || 'no word')
    }
    assert.deepEqual(readdirSync(dir), ['win.mjs'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The token command at a terminal (script(1)): `typing` is handed the child once the prompt shows.
// After the command, the shell reads what is left on the terminal for a second and says it.
function tokenAtTerminal(env, typing, args = []) {
  return new Promise(done => {
    const command = [process.execPath, CLI, 'token', ...args].map(a => `'${a}'`).join(' ')
    const child = spawn(SCRIPT, ['-qec', `${command}; echo "[exit $?]"; read -t 1 rest; echo "[shell got: $rest]"`, '/dev/null'], { env: callerEnv({ ...env }) })
    let out = ''
    let asked = false
    child.stdout.on('data', d => {
      out += d
      if (!asked && /\(not shown\): $/.test(out)) { asked = true; typing(child) }
    })
    const limit = setTimeout(() => child.kill('SIGKILL'), 20000)
    child.on('close', () => { clearTimeout(limit); done(out.replace(/\r/g, '')) })
    if (args.includes('--stdin')) child.stdin.write('')
  })
}
// The command's own node process, found by its arguments.
const tokenPid = () => Number(readdirSync('/proc').filter(d => /^\d+$/.test(d)).find(d => { const c = procText(d, 'cmdline'); return c.includes(CLI) && c.includes(' token') && !c.includes('-qec') }) ?? 0)

test('at a terminal the token is asked for with nothing shown, a second pasted line reaches neither the screen nor the shell, and Ctrl-C writes nothing', { skip: !SCRIPT && 'no script(1) here to give the command a terminal' }, async () => {
  const dir = scratch()
  const env = { SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_OFFSET: QUIET }
  const file = join(dir, 'cfg', 'remote.token')
  try {
    const token = madeUp()
    let seen = ''
    const out = await tokenAtTerminal(env, child => {
      child.stdin.write(token)
      // typed, before Enter: in no argument or variable of the process
      setTimeout(() => {
        const pid = tokenPid()
        seen = `${pid}:${procText(pid, 'cmdline')}${procText(pid, 'environ')}`
        child.stdin.write('\r')
      }, 400)
    })
    assert.match(out, new RegExp(`^token for ${file.replace(/[./]/g, '\\$&')} \\(not shown\\): $`, 'm'))
    assert.ok(!out.includes(token), out)
    assert.ok(/^[1-9]\d*:/.test(seen) && seen.includes(' token'), seen.slice(0, 120))
    assert.ok(!seen.includes(token))
    assert.match(out, /^\[exit 0\]$/m)
    assert.equal(readFileSync(file, 'utf8'), `${token}\n`)
    assert.equal(modeOf(file), '600')
    // a paste of two lines, the second a moment later: nothing written, and neither line is on the screen or reaches the shell
    rmSync(join(dir, 'cfg'), { recursive: true })
    const leak = `LEAK${Math.random().toString(36).slice(2)}`
    const two = await tokenAtTerminal(env, child => {
      child.stdin.write(`${token}\r`)
      setTimeout(() => child.stdin.write(`echo ${leak}\r`), 50)
    })
    assert.ok(two.includes('more than one line came: nothing written, and nothing of it was shown'), two)
    assert.ok(!two.includes(token) && !two.includes(leak), two)
    assert.match(two, /^\[shell got: \]$/m)
    assert.ok(!existsSync(file))
    // Ctrl-C: the person's stop, exit 130 as a shell gives one, so setup reads it as such; Ctrl-D on
    // an empty line: exit 1; and an arrow key typed into it
    const cancel = await tokenAtTerminal(env, child => child.stdin.write(`${token.slice(0, 6)}\u0003`))
    assert.match(cancel, /^nothing written$/m)
    assert.match(cancel, /^\[exit 130\]$/m)
    const ended = await tokenAtTerminal(env, child => child.stdin.write('\u0004'))
    assert.match(ended, /^nothing written$/m)
    assert.match(ended, /^\[exit 1\]$/m)
    const arrow = await tokenAtTerminal(env, child => child.stdin.write(`${token}\u001b[A\r`))
    assert.match(arrow, /^the token holds a key that is no letter, digit or sign \(a tab, an arrow, an escape\): nothing written$/m)
    assert.ok(!existsSync(file))
    // --stdin at a terminal is refused before anything is read
    const tty = await new Promise(done => {
      const command = [process.execPath, CLI, 'token', '--stdin'].map(a => `'${a}'`).join(' ')
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...env }) })
      let text = ''
      child.stdout.on('data', d => { text += d })
      const limit = setTimeout(() => child.kill('SIGKILL'), 20000)
      child.on('close', () => { clearTimeout(limit); done(text.replace(/\r/g, '')) })
    })
    assert.equal(tty.trim(), '--stdin reads a pipe: run token alone to type it unseen')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('label sets, changes and takes off this machine\'s label: the collector alone restarts, the queue stays, the shell\'s value never reaches Alloy', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  // a value in the person's shell is never this machine's label
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics, SKYGGN_GRAFANA_FORWARD_LABEL: 'from-the-shell' }
  const remote = 'http://127.0.0.1:39988/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  const stores = () => ['prometheus', 'loki', 'tempo', 'grafana'].map(x => pidOf(data, x))
  const alloyEnv = () => envOf(pidOf(data, 'otelcol'))
  const queues = () => readdirSync(join(data, 'alloy')).filter(n => /^queue(-[0-9a-f]{12})?$/.test(n))
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    // none set: handed empty, never the shell's, never one guessed from the machine
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, '')
    assert.equal('label' in c.saved().forward, false)
    assert.equal('label' in JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')).forward, false)
    const { hostname, userInfo } = await import('node:os')
    for (const v of [hostname(), userInfo().username]) assert.ok(!JSON.stringify(c.saved()).includes(`"label":"${v}"`))
    const before = stores()
    writeFileSync(join(queue, 'exporter_logs'), 'x'.repeat(1000))
    const set = await s.run(['label', 'desk'], env)
    assert.equal(set.code, 0, set.err + set.out)
    assert.deepEqual(lines(set.out), ['the label becomes desk (was none), as service.instance.id: restarting alloy, the stores stay up', labelChangeLine('desk')])
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, 'desk')
    assert.deepEqual(stores(), before)
    assert.equal(c.saved().forward.label, 'desk')
    assert.equal(JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')).forward.label, 'desk')
    // the same queue, its bytes as they were; nothing said to stay behind
    assert.deepEqual(queues(), [queue.slice(queue.lastIndexOf('/') + 1)])
    assert.equal(readFileSync(join(queue, 'exporter_logs'), 'utf8'), 'x'.repeat(1000))
    assert.equal(Object.keys(JSON.parse(readFileSync(join(data, 'alloy', 'queues.json'), 'utf8'))).length, 1)
    assert.doesNotMatch(set.out, /stays in|nothing waits for/)
    // status and share say it
    const st = await s.run(['status', '--settings', c.file], env)
    const at = lines(st.out).findIndex(l => l.startsWith('forward '))
    assert.equal(lines(st.out)[at + 1], '  label      desk, as service.instance.id: label --none takes it off')
    assert.ok(lines((await s.run(['share'], env)).out).includes('  label on every record: service.instance.id = desk'))
    assert.deepEqual(lines((await s.run(['label', 'desk'], env)).out), ['label already desk: nothing changed'])
    const changed = await s.run(['label', 'desk-2'], env)
    assert.equal(lines(changed.out)[0], 'the label becomes desk-2 (was desk): restarting alloy, the stores stay up')
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, 'desk-2')
    // a token file that would stop Alloy coming back: refused before anything stops
    const alloyPid = pidOf(data, 'otelcol')
    chmodSync(c.tokenFile, 0o644)
    const bad = await s.run(['label', 'desk-3'], env)
    assert.equal(bad.code, 1)
    assert.equal(bad.err.trim(), `${c.tokenFile} can be read by others (mode 644): chmod 600 ${c.tokenFile}, or node scripts/grafana.mjs token --yes, then run this again; alloy goes on forwarding with the token it read last until this is fixed, or start --local`)
    assert.equal(c.saved().forward.label, 'desk-2')
    assert.equal(pidOf(data, 'otelcol'), alloyPid)
    assert.ok(running(alloyPid))
    chmodSync(c.tokenFile, 0o600)
    // a name that cannot be one changes nothing
    const refused = await s.run(['label', 'desk.example.net'], env)
    assert.equal(refused.err.trim(), 'a label is 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit (no dot, no @: nothing that reads as an address)')
    assert.equal(pidOf(data, 'otelcol'), alloyPid)
    const off = await s.run(['label', '--none'], env)
    assert.deepEqual(lines(off.out), ['the label is taken off (was desk-2): restarting alloy, the stores stay up', labelChangeLine(undefined)])
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, '')
    assert.equal('label' in c.saved().forward, false)
    assert.doesNotMatch((await s.run(['status', '--settings', c.file], env)).out, /^ {2}label /m)
    assert.deepEqual(stores(), before)
    // start --label beside the remembered remote: told, not asked, the collector alone again
    const viaStart = await s.run(['start', '--label', 'desk', '--settings', c.file], env)
    assert.equal(viaStart.code, 0, viaStart.err)
    assert.ok(lines(viaStart.out).includes('the label becomes desk (was none), as service.instance.id: restarting alloy, the stores stay up'), viaStart.out)
    assert.doesNotMatch(viaStart.out, /forwarding a copy of what/)
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, 'desk')
    // the stack down: remembered, nothing started
    assert.equal((await s.run(['down'], env)).code, 0)
    const count = s.starts().length
    const down = await s.run(['label', 'desk-4'], env)
    // nothing changes at the remote until the next start: no line of new series
    assert.deepEqual(lines(down.out), ['label desk-4 remembered, as service.instance.id: the next start sends it'])
    assert.equal(s.starts().length, count)
    assert.ok(!SERVICES.some(x => existsSync(join(data, 'run', `${x}.pid`)) && running(pidOf(data, x))))
    assert.equal((await s.run(['up'], env)).code, 0)
    assert.equal(alloyEnv().SKYGGN_GRAFANA_FORWARD_LABEL, 'desk-4')
    // the token file taken away while Alloy forwards with it: Alloy goes on with what it read
    const gone = await s.run(['token', '--remove'], env)
    assert.deepEqual(lines(gone.out), [`deleted ${c.tokenFile}`, `forwarding to ${remote} is still remembered: alloy goes on with the token it read last; start --local stops it`])
  } finally {
    await stopServed({ ...c, env })
  }
})

// Each compose up -d the stub was asked for: its SKYGGN_* variables, as the env log holds them.
const upEnvs = log => log.split(/\n(?! )/).filter(b => b.split('\n')[0].includes(' up -d')).map(b => Object.fromEntries(b.split('\n').slice(1).filter(Boolean).map(l => [l.trim().slice(0, l.trim().indexOf('=')), l.trim().slice(l.trim().indexOf('=') + 1)])))

test('under Docker, the label is handed to the override, empty when none is set whatever the shell holds, and label makes the collector again, alone', async () => {
  const c = await alloyCase('ok')
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', SKYGGN_SPEC_METRICS: metrics, SKYGGN_GRAFANA_FORWARD_LABEL: 'from-the-shell' }
  const remote = 'https://otlp.example.test/otlp'
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(upEnvs(c.docker.envLog()).at(-1).SKYGGN_GRAFANA_FORWARD_LABEL, '')
    const set = await cliAsync(['label', 'desk'], env)
    assert.equal(set.code, 0, set.err + set.out)
    assert.ok(lines(set.out).includes('the label becomes desk (was none), as service.instance.id: restarting alloy, the stores stay up'), set.out)
    assert.equal(lines(set.out).at(-1), labelChangeLine('desk'))
    const [was, now] = upEnvs(c.docker.envLog()).slice(-2)
    assert.equal(now.SKYGGN_GRAFANA_FORWARD_LABEL, 'desk')
    // only the collector's sum changed: compose makes it alone again
    for (const svc of ['PROMETHEUS', 'LOKI', 'TEMPO', 'GRAFANA']) assert.equal(now[`SKYGGN_GRAFANA_CONF_${svc}`], was[`SKYGGN_GRAFANA_CONF_${svc}`], svc)
    assert.notEqual(now.SKYGGN_GRAFANA_CONF_OTELCOL, was.SKYGGN_GRAFANA_CONF_OTELCOL)
    assert.equal(now.SKYGGN_GRAFANA_FORWARD_QUEUE, was.SKYGGN_GRAFANA_FORWARD_QUEUE)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes('  label      desk, as service.instance.id: label --none takes it off'), st.out)
    const off = await cliAsync(['label', '--none'], env)
    assert.equal(off.code, 0, off.err)
    assert.equal(upEnvs(c.docker.envLog()).at(-1).SKYGGN_GRAFANA_FORWARD_LABEL, '')
    // the label is never in a docker argument
    assert.doesNotMatch(c.docker.log(), /desk/)
  } finally {
    c.done()
  }
})

test('share reads the label from the config file alone: none from the shell, and a bad one written by hand stops it as it stops status', async () => {
  const dir = scratch()
  const config = join(dir, 'grafana.json')
  const env = { SKYGGN_GRAFANA_CONFIG: config, SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_FORWARD_LABEL: 'from-the-shell' }
  const forward = { url: 'https://otlp.example.test/otlp', user: '424242', tokenFile: join(dir, 'remote.token'), share: ['usage', 'sessions'] }
  try {
    writeFileSync(config, JSON.stringify({ collector: 'alloy', forward }))
    const none = await cliAsync(['share'], env)
    assert.equal(none.code, 0, none.err)
    assert.ok(lines(none.out).includes('  label on every record: none (a label is optional: label <name> sets one)'), none.out)
    assert.doesNotMatch(none.out, /from-the-shell/)
    writeFileSync(config, JSON.stringify({ collector: 'alloy', forward: { ...forward, label: 'desk.example' } }))
    const line = `${config}: forward's label must be 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit: fix it or delete it`
    for (const args of [['share'], ['share', 'usage,sessions,tools', '--yes']]) {
      const bad = await cliAsync(args, env)
      assert.equal(bad.code, 1, args.join(' '))
      assert.equal(bad.err.trim(), line, args.join(' '))
      assert.equal(bad.out, '', args.join(' '))
    }
    const st = await cliAsync(['status', '--settings', join(dir, 's.json')], { ...env, SKYGGN_GRAFANA_DATA: join(dir, 'data') })
    assert.equal(st.code, 1)
    assert.ok(st.err.includes(line), st.err)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--label, --none, --stdin and --remove are each for their own command: one line otherwise', async () => {
  const cases = [
    [['up', '--label', 'desk'], '--label is for start: label <name> sets it alone'],
    [['status', '--none'], '--none is for label: node scripts/grafana.mjs help'],
    [['down', '--stdin'], '--stdin is for token: node scripts/grafana.mjs help'],
    [['start', '--remove'], '--remove is for token: node scripts/grafana.mjs help'],
    [['start', '--label', 'desk', '--plain'], '--label goes with forwarding, which needs Alloy: not with --plain'],
    [['label', '--to', 'https://otlp.example.test/otlp'], '--to is not for label: label <name> sets it, label --none takes it off'],
    [['label', '--label', 'desk'], '--label is for start: label <name> sets it alone'],
    [['label'], 'label takes one name, such as label desk; label --none takes it off'],
    // one dash first: the label's rule, not the parser's words on a short flag
    [['label', '-desk'], 'a label is 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit (no dot, no @: nothing that reads as an address)'],
    [['label', '-glc_MadeUp'], 'a label is 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit (no dot, no @: nothing that reads as an address)'],
    [['share', '--none'], '--none is not for share: share [<groups>] [--yes]'],
  ]
  for (const [args, line] of cases) {
    const r = await cliAsync(args, { SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 1, args.join(' '))
    assert.equal(r.err.trim(), line, args.join(' '))
  }
  const help = cli([]).out
  assert.match(help, /^ {2}label {9}this machine's name at a remote: label <name> sets it, label --none takes it off; the collector alone restarts$/m)
  assert.match(help, /^ {2}token {9}put the remote's token in its file, asked for and never shown, readable by you alone$/m)
  assert.match(help, /\(metrics\), service_instance_id="<name>" \(Loki\)/)
  assert.match(help, /seen by everyone who reads the remote: pick one that says nothing about you/)
})
