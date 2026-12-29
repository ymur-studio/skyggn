// How long the stores keep data (--keep and keepDays), the copy beside the settings file, Grafana's
// visitor with no login, configs changed since the stack started, and a plain stack that nothing
// changes. The fakes are in grafana-fakes.mjs; nothing here reaches the network.
import assert from 'node:assert/strict'
import { appendFileSync, chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer as webServer } from 'node:http'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import {
  KEEP_DAYS, SERVICES, anonymousRole, commands, confFiles, confSums, config, durationDays, exportKeys, exportState, hideSecrets, holdsOurs,
  holdsSecret, keepDays, keepFlag, keptBy, ports, readerOf, readSaved, renderAll, savedText, templateVars, build, nativeSumsOf,
} from '../lib/grafana.mjs'
import { contextRefusal } from '../lib/grafana-cloud.mjs'
import { AT_FORMS } from '../lib/grafana-usage.mjs'
import { CLI, fakeCache, freeOffset, keepAnswers, endAll as killAll, pause, quietOffset } from './fakes.mjs'
import { alloyCase, scratch, NO_CONFIG, LAYOUTS, cli, startAs, binOf, cliAsync, strangerStack, COMPOSE, startCase, lines, servedStack, exeOf, pidOf } from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The command in these specs never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
const QUIET_OTLP = 4318 + Number(QUIET)
// Nor does it read a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- how long the stores keep data ---

test('what keeps wins: the flag, then the environment, then the config file, then 7 days', () => {
  assert.equal(KEEP_DAYS, 7)
  assert.deepEqual(keepDays({ env: {} }), { days: 7, from: 'default' })
  assert.deepEqual(keepDays({ env: {}, saved: { keepDays: 30 } }), { days: 30, from: 'file' })
  assert.deepEqual(keepDays({ env: { SKYGGN_GRAFANA_RETENTION_DAYS: '14' }, saved: { keepDays: 30 } }), { days: 14, from: 'env' })
  assert.deepEqual(keepDays({ flag: 90, env: { SKYGGN_GRAFANA_RETENTION_DAYS: '14' }, saved: { keepDays: 30 } }), { days: 90, from: 'flag' })
  assert.throws(() => keepDays({ env: { SKYGGN_GRAFANA_RETENTION_DAYS: 'lots' } }), /SKYGGN_GRAFANA_RETENTION_DAYS must be a whole number/)
})

test('--keep takes a whole number of days from 1 to 3650', () => {
  assert.equal(keepFlag('1'), 1)
  assert.equal(keepFlag('3650'), 3650)
  for (const bad of ['0', '3651', '-3', '7.5', 'abc', '1w']) assert.throws(() => keepFlag(bad), { message: `--keep takes a whole number of days from 1 to 3650, not "${bad}"` })
  for (const none of [undefined, '', ' ']) assert.throws(() => keepFlag(none), { message: '--keep needs a number of days, such as --keep 30' })
})

test('the config file: keepDays checked, every other key kept, a bad file named in one line', () => {
  assert.deepEqual(readSaved('', '/g.json'), {})
  assert.deepEqual(readSaved('{"keepDays": 30, "other": [1]}', '/g.json'), { keepDays: 30, other: [1] })
  assert.throws(() => readSaved('{bad', '/g.json'), { message: '/g.json is not valid JSON: fix it or delete it' })
  assert.throws(() => readSaved('[30]', '/g.json'), { message: '/g.json does not hold a JSON object: fix it or delete it' })
  for (const [v, shown] of [['"30"', '"30"'], ['0', '0'], ['7.5', '7.5'], ['4000', '4000'], ['null', 'null']]) {
    assert.throws(() => readSaved(`{"keepDays": ${v}}`, '/g.json'), { message: `/g.json: keepDays must be a whole number of days from 1 to 3650, not ${shown}` })
  }
  assert.equal(savedText('', 30, '/g.json'), '{\n  "keepDays": 30\n}\n')
  assert.deepEqual(JSON.parse(savedText('{"other": true, "keepDays": 7}', 90, '/g.json')), { other: true, keepDays: 90 })
})

test('what each store keeps is read off what it says of itself', () => {
  for (const [text, days] of [['7d', 7], ['1w', 7], ['12w6d', 90], ['168h', 7], ['2160h0m0s', 90], ['10y', 3650], ['nope', null], ['', null]]) assert.equal(durationDays(text), days, text)
  assert.deepEqual(keptBy(), { prometheus: null, loki: null, tempo: null })
  const a = keepAnswers(30, 720)
  assert.deepEqual(keptBy({ flags: JSON.parse(a['/api/v1/status/flags']).data, loki: a['/config'], tempo: a['/status/config'] }), { prometheus: 30, loki: 30, tempo: 30 })
})

test('the rendered native configs and the Prometheus flag hold the number for all three stores, and a query may span all of it', () => {
  const cfg = { ...config({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_DATA: '/d' }, '/home/x'), retentionDays: 90 }
  const files = Object.fromEntries(renderAll(ROOT, templateVars(cfg, ROOT)))
  assert.match(files['loki.yaml'], /^ {2}retention_period: 2160h$/m)
  assert.equal(files['tempo.yaml'].match(/^ +block_retention: 2160h$/gm)?.length, 2)
  assert.ok(commands(cfg, Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`])), '/d/conf').prometheus.args.includes('--storage.tsdb.retention.time=90d'))
  // Loki's own limit on a query's range is 30 days and Tempo's on a search's 7: neither applies here
  assert.match(files['loki.yaml'], /^limits_config:\n(?: .*\n)*? {2}max_query_length: 0$/m)
  assert.match(files['tempo.yaml'], /^query_frontend:\n {2}search:\n {4}max_duration: 0$/m)
  // and the same files under Docker
  assert.match(readFileSync(join(ROOT, 'grafana', 'conf', 'loki.yaml'), 'utf8'), /max_query_length: 0/)
})

test('--keep out of range, not a number, missing its value or on another command: one line, nothing started or written', async () => {
  const c = await startCase('ok')
  try {
    const cases = [
      [['start', '--keep', '0'], '--keep takes a whole number of days from 1 to 3650, not "0"'],
      [['start', '--keep', '9999'], '--keep takes a whole number of days from 1 to 3650, not "9999"'],
      [['up', '--keep', 'week'], '--keep takes a whole number of days from 1 to 3650, not "week"'],
      [['start', '--yes', '--keep'], '--keep needs a number of days, such as --keep 30'],
      [['start', '--keep', '--yes'], '--keep needs a number of days, such as --keep 30'],
      [['status', '--keep', '30'], '--keep is for start and up'],
    ]
    for (const [args, line] of cases) {
      const r = await cliAsync([...args, '--settings', c.file], c.env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), line, args.join(' '))
      assert.equal(r.out, '', args.join(' '))
    }
    assert.equal(c.docker.log(), '')
    assert.ok(!existsSync(c.file) && !existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('a config file that is not valid JSON, or holds no such number, stops start, up and status in one line before anything', async () => {
  const c = await startCase('ok')
  try {
    const file = c.env.SKYGGN_GRAFANA_CONFIG
    for (const [text, line] of [
      ['{"keepDays": 7', `${file} is not valid JSON: fix it or delete it`],
      ['{"keepDays": "30"}', `${file}: keepDays must be a whole number of days from 1 to 3650, not "30"`],
    ]) {
      writeFileSync(file, text)
      for (const args of [['start', '--yes'], ['start', '--yes', '--keep', '30'], ['up'], ['status']]) {
        const r = await cliAsync([...args, '--settings', c.file], c.env)
        assert.equal(r.code, 1, args.join(' '))
        assert.equal(r.err.trim(), line, args.join(' '))
        assert.equal(r.out, '', args.join(' '))
      }
      assert.equal(readFileSync(file, 'utf8'), text)
    }
    assert.equal(c.docker.log(), '')
    assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('under Docker, start hands compose the number for all three stores, Tempo in hours; the flag is saved, the environment is not', async () => {
  const c = await startCase('ok')
  try {
    const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
    const ups = () => c.docker.log().split('\n').filter(l => / up -d /.test(l)).map(l => l.slice(l.indexOf(' days=') + 1, l.indexOf(' role=')))
    // the environment wins over the default, and is not written down
    const e = await cliAsync(['start', '--yes', '--settings', c.file], { ...env, SKYGGN_GRAFANA_RETENTION_DAYS: '3' })
    assert.equal(e.code, 0, e.err)
    assert.deepEqual(ups(), ['days=3 hours=72'])
    assert.deepEqual(JSON.parse(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8')), { way: 'docker' }, 'the environment is not saved: the way alone is')
    assert.ok(!lines(e.out).some(l => l.startsWith('keeps ')), 'nothing was set')
    // a plain start without it goes back to the default: the stack is changed to keep 7
    const d = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(d.code, 0, d.err)
    assert.deepEqual(lines(d.out).slice(0, 3).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (Docker)', 'keeping 7 days (was 3): restarting the stores', 'stack ready in N s',
    ])
    assert.deepEqual(ups(), ['days=3 hours=72', 'days=7 hours=168'])
    // the flag wins over the environment, and is saved
    const f = await cliAsync(['start', '--keep', '30', '--settings', c.file], { ...env, SKYGGN_GRAFANA_RETENTION_DAYS: '3' })
    assert.equal(f.code, 0, f.err)
    assert.ok(lines(f.out).includes('keeping 30 days (was 7): restarting the stores'), f.out)
    assert.deepEqual(ups().at(-1), 'days=30 hours=720')
    assert.deepEqual(JSON.parse(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8')), { way: 'docker', keepDays: 30 })
    // one closing line, under Grafana's address
    assert.equal(lines(f.out)[lines(f.out).indexOf(`Grafana: http://127.0.0.1:${c.ports.grafana}`) + 1], 'keeps 30 days: --keep <days> changes it')
    // remembered: the next start without the flag keeps the same, and restarts nothing
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(ups().length, 3)
    assert.ok(!lines(again.out).some(l => l.startsWith('keep')), again.out)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.match(st.out, /^keeps {8}30 days$/m)
    const next = await cliAsync(['status', '--settings', c.file], { ...env, SKYGGN_GRAFANA_RETENTION_DAYS: '14' })
    assert.match(next.out, /^keeps {8}30 days; the next start keeps 14 days: node scripts\/grafana\.mjs start applies it$/m)
  } finally {
    c.done()
  }
})

test('beside a stack that is not its own, start leaves what it keeps as it is and says what would change it', async () => {
  for (const [mode, line, how] of [
    ['refuse', 'it keeps 7 days, not 30: left as it is. If Docker runs it, log in again (or run newgrp docker), then run start again', 'start applies it if Docker runs this stack, from a shell Docker lets in'],
    ['absent', 'it keeps 7 days, not 30: left as it is; restart it where it was started, with SKYGGN_GRAFANA_RETENTION_DAYS=30 and SKYGGN_GRAFANA_RETENTION_HOURS=720', 'this stack is not this command\'s, so restart it where it was started'],
  ]) {
    const c = await startCase(mode)
    const close = await strangerStack(c.offset, [], 7)
    try {
      const r = await cliAsync(['start', '--yes', '--keep', '30', '--settings', c.file], c.env)
      assert.equal(r.code, 0, r.err)
      const out = lines(r.out)
      assert.deepEqual(out.slice(0, 2), ['stack already up, not started by this command', line], mode)
      assert.ok(!out.some(l => l.startsWith('keeps ')), mode)
      assert.doesNotMatch(c.docker.log(), / up -d /, mode)
      // the flag is remembered all the same, and status tells the truth about the stack
      assert.deepEqual(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')), { keepDays: 30 })
      const st = await cliAsync(['status', '--settings', c.file], c.env)
      // and never says start applies it to a stack start leaves alone
      assert.ok(lines(st.out).includes(`keeps        7 days; the next start keeps 30 days: ${how}`), `${mode}: ${st.out}`)
      // with nothing different, nothing is said
      const same = await cliAsync(['start', '--yes', '--keep', '7', '--settings', c.file], c.env)
      assert.deepEqual(lines(same.out).filter(l => l.startsWith('it keeps')), [], mode)
    } finally {
      close()
      c.done()
    }
  }
})

test('the native stack: start --keep restarts the stores once, says so and keeps the data; with nothing different nothing restarts', { timeout: 60_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const env = c.env
  try {
    const first = await s.run(['start', '--native', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err + first.out)
    assert.equal(lines(first.out)[0], 'starting the stack natively')
    assert.ok(!lines(first.out).some(l => l.startsWith('keep')), first.out)
    assert.deepEqual([...s.starts()].sort(), [...SERVICES].sort())
    assert.match(readFileSync(join(data, 'conf', 'loki.yaml'), 'utf8'), /retention_period: 168h/)
    writeFileSync(join(data, 'loki', 'kept.txt'), 'the data')

    const keep = await s.run(['start', '--keep', '90', '--settings', c.file], env)
    assert.equal(keep.code, 0, keep.err + keep.out)
    const out = lines(keep.out)
    assert.deepEqual(out.slice(0, 3).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (native)', 'keeping 90 days (was 7): restarting the stores', 'stack ready in N s',
    ])
    assert.equal(out[out.indexOf(`Grafana: http://127.0.0.1:${c.ports.grafana}`) + 1], 'keeps 90 days: --keep <days> changes it')
    assert.equal(out.filter(l => l.startsWith('keep')).length, 2)
    assert.equal(out.at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
    // the collector and the three stores once more; Grafana went on
    assert.deepEqual(s.starts().slice(5).sort(), ['loki', 'otelcol', 'prometheus', 'tempo'])
    assert.match(readFileSync(join(data, 'conf', 'loki.yaml'), 'utf8'), /retention_period: 2160h/)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')
    assert.match(readFileSync(`/proc/${readFileSync(join(data, 'run', 'prometheus.pid'), 'utf8').trim()}/cmdline`, 'utf8'), /retention\.time=90d/)
    const st = await s.run(['status', '--settings', c.file], env)
    assert.match(st.out, /^keeps {8}90 days$/m)

    // nothing different: nothing restarts, nothing more is said
    const again = await s.run(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(s.starts().length, 9)
    assert.ok(!lines(again.out).some(l => l.startsWith('keep')), again.out)

    // the remembered value changed: a plain start applies it, once
    writeFileSync(env.SKYGGN_GRAFANA_CONFIG, '{\n  "keepDays": 14\n}\n')
    const changed = await s.run(['start', '--settings', c.file], env)
    assert.ok(lines(changed.out).includes('keeping 14 days (was 90): restarting the stores'), changed.out)
    assert.ok(lines(changed.out).includes('keeps 14 days: --keep <days> changes it'), changed.out)
    assert.equal(s.starts().length, 13)
    assert.equal((await s.run(['start', '--settings', c.file], env)).out.includes('restarting'), false)
    assert.equal(s.starts().length, 13)

    // up --keep does the same for the native stack
    const u = await s.run(['up', '--keep', '5'], env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.equal(lines(u.out)[0], 'keeping 5 days (was 14): restarting the stores')
    assert.equal(lines(u.out).at(-1), 'keeps 5 days: --keep <days> changes it')
    assert.deepEqual(JSON.parse(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8')), { keepDays: 5, way: 'native' })
    assert.equal(s.starts().length, 17)
    const same = await s.run(['up'], env)
    assert.equal(same.out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    assert.equal(s.starts().length, 17)
  } finally {
    await cliAsync(['down'], env)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
    c.done()
  }
})

test('a compose project that runs on other ports is not this stack: start restarts nothing of it', async () => {
  const c = await startCase('ok')
  const close = await strangerStack(c.offset, [], 7)
  try {
    // compose lists a container of the project, published on a port the command does not look at
    const env = { ...c.env, STUB_PS: '1', STUB_OTHER: `skyggn-grafana:${Number(c.ports.grafana) + 7}` }
    const r = await cliAsync(['start', '--yes', '--keep', '30', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err)
    assert.equal(lines(r.out)[0], 'stack already up, not started by this command')
    assert.ok(lines(r.out)[1].startsWith('it keeps 7 days, not 30: left as it is'), r.out)
    assert.doesNotMatch(c.docker.log(), / up -d/)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes('keeps        7 days; the next start keeps 30 days: this stack is not this command\'s, so restart it where it was started'), st.out)
  } finally {
    close()
    c.done()
  }
})

test('--keep below zero or given twice stops in one line; a number already saved is not written again', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset, [], 14)
  try {
    const neg = await cliAsync(['start', '--keep', '-1', '--settings', c.file], c.env)
    assert.equal(neg.code, 1)
    assert.equal(neg.err.trim(), '--keep takes a whole number of days from 1 to 3650, not "-1"')
    const twice = await cliAsync(['start', '--keep', '30', '--keep', '60', '--settings', c.file], c.env)
    assert.equal(twice.code, 1)
    assert.equal(twice.err.trim(), '--keep given twice: say it once')
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(c.file))
    // the same number, laid out another way, in a file its owner made read-only: nothing to write, so no refusal
    mkdirSync(dirname(c.env.SKYGGN_GRAFANA_CONFIG), { recursive: true })
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, '{"keepDays":14}', { mode: 0o444 })
    const same = await cliAsync(['start', '--yes', '--keep', '14', '--settings', c.file], c.env)
    assert.equal(same.code, 0, same.err)
    assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), '{"keepDays":14}')
  } finally {
    close()
    c.done()
  }
})

test('up --keep is remembered only once up has gone through', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset, [], 7)
  try {
    const r = await cliAsync(['up', '--keep', '50'], c.env)
    assert.equal(r.code, 1)
    assert.match(r.err, /already answer on their ports, not started by this command/)
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG))
  } finally {
    close()
    c.done()
  }
})

test('a Grafana address the person set themselves is kept: on writes the rest and says so; --force takes this stack\'s', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_OFFSET: quietOffset() }
    writeFileSync(file, JSON.stringify({ pluginConfigs: { skyggn: { options: { grafanaUrl: 'http://grafana.local:3000' } } } }, null, 2) + '\n')
    const on = cli(['on', '--reports'], env)
    assert.equal(on.code, 0, on.err)
    assert.match(on.out, /^ {2}kept pluginConfigs\.skyggn\.options\.grafanaUrl = "http:\/\/grafana\.local:3000" \(yours\)$/m)
    assert.doesNotMatch(on.out, /^ {2}[+~] pluginConfigs\.skyggn\.options\.grafanaUrl/m)
    const now = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(now.pluginConfigs.skyggn.options.grafanaUrl, 'http://grafana.local:3000')
    assert.equal(now.pluginConfigs.skyggn.options.otlpReports, true)
    assert.equal(now.env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
    // off leaves it too: it never held the value on writes
    assert.equal(cli(['off'], env).code, 0)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pluginConfigs.skyggn.options.grafanaUrl, 'http://grafana.local:3000')
    const forced = cli(['on', '--force'], env)
    assert.equal(forced.code, 0, forced.err)
    assert.match(forced.out, /^ {2}~ pluginConfigs\.skyggn\.options\.grafanaUrl: "http:\/\/grafana\.local:3000" -> "http:\/\/127\.0\.0\.1:\d+"$/m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the copy beside the settings: the file as it was before this command first changed it ---

const COPY = file => `${file}.before-skyggn-grafana`

test('two ons in a row leave the first copy byte for byte, even when the second adds a key', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const original = LAYOUTS.tabs
    writeFileSync(file, original)
    // what start did on a person's own settings: Claude Code's half first, then skyggn's address beside it
    assert.equal(cli(['on', '--claude-only', '--settings', file], env).code, 0)
    assert.equal(readFileSync(COPY(file), 'utf8'), original)
    const second = cli(['on', '--settings', file], env)
    assert.equal(second.code, 0, second.err)
    assert.match(second.out, /^ {2}\+ pluginConfigs\.skyggn\.options\.grafanaUrl = /m)
    assert.ok(lines(second.out).includes(`as it was before this command first changed it: ${COPY(file)}`), second.out)
    assert.equal(readFileSync(COPY(file), 'utf8'), original)
    assert.equal(cli(['on', '--reports', '--details', '--settings', file], env).code, 0)
    assert.equal(readFileSync(COPY(file), 'utf8'), original)
    // keys written at another offset are this command's too
    const elsewhere = { ...env, SKYGGN_GRAFANA_OFFSET: String(Number(QUIET) + 5) }
    assert.equal(cli(['on', '--force', '--settings', file], elsewhere).code, 0)
    assert.equal(readFileSync(COPY(file), 'utf8'), original)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('off, then on, makes a fresh copy: the file holds none of the keys again', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    writeFileSync(file, '{\n  "model": "opus"\n}\n')
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    const now = '{\n  "model": "sonnet"\n}\n'
    writeFileSync(file, now)
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.equal(readFileSync(COPY(file), 'utf8'), now)
    // a key someone changed, which off keeps, is not this command's value: still a fresh copy
    const data = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    const kept = { ...JSON.parse(readFileSync(file, 'utf8')), env: { OTEL_METRIC_EXPORT_INTERVAL: '60000' } }
    writeFileSync(file, JSON.stringify(kept, null, 2) + '\n')
    assert.ok(data.env)
    assert.equal(cli(['on', '--force', '--settings', file], env).code, 0)
    assert.equal(readFileSync(COPY(file), 'utf8'), JSON.stringify(kept, null, 2) + '\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a file that held one of on\'s keys before is copied at the first write, and off or stop never removes it', async () => {
  // stop asks Docker too: the stub that has none
  const c0 = await startCase('absent')
  const { dir, file, env } = c0
  try {
    const cases = [
      // a key set by hand at the value on writes: on changes the file, so it keeps a copy
      { text: '{\n  "env": {\n    "CLAUDE_CODE_ENABLE_TELEMETRY": "1"\n  }\n}\n', on: ['on'] },
      // a Grafana address of this machine, any port: --force replaces it
      { text: '{"pluginConfigs":{"skyggn":{"options":{"grafanaUrl":"http://127.0.0.1:3000"}}}}', on: ['on', '--force'] },
      // the person's own endpoint beside it: the copy holds it, not only the terminal's scrollback
      { text: '{"env":{"CLAUDE_CODE_ENABLE_TELEMETRY":"1","OTEL_EXPORTER_OTLP_ENDPOINT":"https://otel.example.com:4318"}}', on: ['on', '--force'], forced: true },
    ]
    for (const c of cases) {
      for (const how of ['off', 'stop']) {
        rmSync(COPY(file), { force: true })
        writeFileSync(file, c.text)
        const on = cli([...c.on, '--settings', file], env)
        assert.equal(on.code, 0, on.err)
        assert.equal(readFileSync(COPY(file), 'utf8'), c.text)
        assert.ok(lines(on.out).includes(`as it was before this command first changed it: ${COPY(file)}`), on.out)
        if (c.forced) assert.ok(lines(on.out).includes(`the values --force replaced are in ${COPY(file)}`), on.out)
        const off = await cliAsync([how, '--settings', file], env)
        assert.equal(off.code, 0, off.err)
        assert.ok(existsSync(file), `${how} removed ${c.text}`)
        assert.equal(readFileSync(COPY(file), 'utf8'), c.text)
      }
    }
    // off as the first write: a file this command never wrote is copied, not removed
    rmSync(COPY(file), { force: true })
    writeFileSync(file, cases[0].text)
    const off = cli(['off', '--settings', file], env)
    assert.equal(off.code, 0, off.err)
    assert.ok(existsSync(file))
    assert.equal(readFileSync(COPY(file), 'utf8'), cases[0].text)
    assert.ok(lines(off.out).includes(`as it was before this command first changed it: ${COPY(file)}`), off.out)
    // a file on made from nothing still goes, even after off --reports took one key out first
    rmSync(file)
    rmSync(COPY(file))
    assert.equal(cli(['on', '--reports', '--settings', file], env).code, 0)
    assert.equal(cli(['off', '--reports', '--settings', file], env).code, 0)
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.ok(!existsSync(COPY(file)))
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    assert.ok(!existsSync(file) && !existsSync(COPY(file)))
    assert.deepEqual(readdirSync(dir).filter(n => n.startsWith('s.json')), [])
    // one on made, then given a key of the person's: off keeps what is theirs, and the next on copies it
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    const data = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...data, model: 'opus' }, null, 2) + '\n')
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { model: 'opus' })
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.deepEqual(JSON.parse(readFileSync(COPY(file), 'utf8')), { model: 'opus' })
  } finally {
    c0.done()
  }
})

test('the values --force replaced are where the line says: the copy when it holds them, else the ~ lines', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const copyLine = `the values --force replaced are in ${COPY(file)}`
    // a first on: the fresh copy holds what --force replaced
    writeFileSync(file, '{\n  "env": {\n    "OTEL_LOGS_EXPORTER": "console"\n  }\n}\n')
    const first = cli(['on', '--force', '--settings', file], env)
    assert.equal(first.code, 0, first.err)
    assert.ok(lines(first.out).includes(copyLine), first.out)
    assert.equal(JSON.parse(readFileSync(COPY(file), 'utf8')).env.OTEL_LOGS_EXPORTER, 'console')
    // a value changed after the copy was made: the copy is left alone, so the line points at the ~ line, which holds it whole
    const data = JSON.parse(readFileSync(file, 'utf8'))
    data.env.OTEL_METRIC_EXPORT_INTERVAL = '60000'
    writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
    const second = cli(['on', '--force', '--settings', file], env)
    assert.equal(second.code, 0, second.err)
    assert.ok(lines(second.out).includes('  ~ env.OTEL_METRIC_EXPORT_INTERVAL: "60000" -> "10000"'), second.out)
    assert.ok(lines(second.out).includes('the values --force replaced are on the ~ lines above'), second.out)
    assert.equal(JSON.parse(readFileSync(COPY(file), 'utf8')).env.OTEL_LOGS_EXPORTER, 'console')
    // a name and password the ~ line would have to print, and the copy does not keep: refused, nothing changed, nothing shown
    const secret = JSON.parse(readFileSync(file, 'utf8'))
    secret.env.OTEL_EXPORTER_OTLP_ENDPOINT = 'https://me:hunter2@corp.example:4318'
    const text = JSON.stringify(secret, null, 2) + '\n'
    writeFileSync(file, text)
    const refused = cli(['on', '--force', '--settings', file], env)
    assert.equal(refused.code, 1)
    assert.equal(refused.err.trim(), `env.OTEL_EXPORTER_OTLP_ENDPOINT holds a name and password or a query string in an address, which are never printed, and the copy beside ${file} does not keep it: nothing changed; set that value aside, then run this again`)
    assert.doesNotMatch(refused.out + refused.err, /hunter2/)
    assert.equal(readFileSync(file, 'utf8'), text)
    // the same address in a file this command has not changed yet: the fresh copy keeps it, the line hides it
    rmSync(COPY(file))
    writeFileSync(file, '{\n  "env": {\n    "OTEL_EXPORTER_OTLP_ENDPOINT": "https://me:hunter2@corp.example:4318"\n  }\n}\n')
    const hidden = cli(['on', '--force', '--settings', file], env)
    assert.equal(hidden.code, 0, hidden.err)
    assert.doesNotMatch(hidden.out, /hunter2|me:/)
    assert.ok(lines(hidden.out).includes(`  ~ env.OTEL_EXPORTER_OTLP_ENDPOINT: "https://***@corp.example:4318" -> "http://127.0.0.1:${QUIET_OTLP}"`), hidden.out)
    assert.ok(lines(hidden.out).includes(copyLine), hidden.out)
    assert.match(readFileSync(COPY(file), 'utf8'), /me:hunter2@corp/)
    // nor does a clash, or off's kept line, print one
    const clash = cli(['off', '--settings', file], env)
    assert.equal(clash.code, 0)
    writeFileSync(file, '{"env":{"OTEL_EXPORTER_OTLP_ENDPOINT":"https://me:hunter2@corp.example:4318"}}')
    const r = cli(['on', '--settings', file], env)
    assert.equal(r.err.trim(), 'env.OTEL_EXPORTER_OTLP_ENDPOINT already holds "https://***@corp.example:4318": nothing changed (--force overwrites)')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('what marks a file this command changed, and what is never printed', () => {
  const all = exportKeys(4318, { grafana: 3000, details: true, reports: true })
  assert.equal(holdsOurs('', all), false)
  assert.equal(holdsOurs('{"model":"opus"}', all), false)
  assert.equal(holdsOurs('{"env":{"OTEL_LOGS_EXPORTER":"console"}}', all), false)
  assert.equal(holdsOurs('{"env":{"OTEL_LOGS_EXPORTER":"otlp"}}', all), true)
  assert.equal(holdsOurs('{"pluginConfigs":{"skyggn":{"options":{"otlpEndpoint":"http://127.0.0.1:14318"}}}}', all), true)
  assert.equal(holdsOurs('{"pluginConfigs":{"skyggn":{"options":{"otlpEndpoint":"https://corp:4318"}}}}', all), false)
  assert.equal(hideSecrets('https://me:pw@corp:4318/v1'), 'https://***@corp:4318/v1')
  assert.equal(hideSecrets('http://127.0.0.1:4318'), 'http://127.0.0.1:4318')
  assert.deepEqual(hideSecrets({ a: 'http://u@h' }), { a: 'http://***@h' })
  // a password that holds an @ is hidden whole, and so is a query string, which may hold a token
  assert.equal(hideSecrets('https://me:hun@ter2@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://otel.example.com/v1?api_key=SECRETKEY'), 'https://otel.example.com/v1?***')
  assert.equal(hideSecrets('https://me:p@w@otel.example.com:4318/v1/logs?token=abc#top'), 'https://***@otel.example.com:4318/v1/logs?***#***')
  assert.equal(hideSecrets('https://otel.example.com/v1#glc_tok'), 'https://otel.example.com/v1#***')
  assert.equal(hideSecrets('to https://otel.example.com/v1#glc_tok here'), 'to https://otel.example.com/v1#*** here')
  // everything from // to the last @ goes, so a password holding a /, a \ or both a \ and an @ is hidden whole
  assert.equal(hideSecrets('https://otel.example.com/a@b'), 'https://***@b')
  assert.equal(hideSecrets('https://user:12/secret@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://admin:se\\cret@grafana.example.com/x'), 'https://***@grafana.example.com/x')
  assert.equal(hideSecrets('https://admin\\:se@cret@grafana.example.com'), 'https://***@grafana.example.com')
  assert.equal(hideSecrets('on, to https://user:12/secret@otel.example.com (not this stack)'), 'on, to https://***@otel.example.com (not this stack)')
  // inside other text, an address ends at a blank or a quote
  assert.equal(hideSecrets('to https://u:a/b@h1 and "https://v:c\\d@h2" here'), 'to https://***@h1 and "https://***@h2" here')
  assert.equal(hideSecrets('{"to":"https://h1/x","by":"u@h2"}'), '{"to":"https://h1/x","by":"u@h2"}')
  assert.deepEqual(hideSecrets({ a: 'https://h/v1?k=v', b: 'x@y' }), { a: 'https://h/v1?***', b: 'x@y' })
  // a password may hold a space, a tab, a line break or a quote; inside an object too
  assert.equal(hideSecrets('https://me:pa ss@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://me:pa\tss@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://me:pa\nss@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://me:p/a\r\nss@otel.example.com/v1/logs'), 'https://***@otel.example.com/v1/logs')
  assert.equal(hideSecrets('https://me:p/a ss@otel.example.com'), 'https://***@otel.example.com')
  assert.equal(hideSecrets('https://me:pa"ss@otel.example.com/x'), 'https://***@otel.example.com/x')
  assert.deepEqual(hideSecrets({ a: 'https://me:pa"ss@h', b: ['https://u:p@h/x'], c: 3 }), { a: 'https://***@h', b: ['https://***@h/x'], c: 3 })
  assert.equal(holdsSecret('https://me:pa ss@otel.example.com'), true)
  assert.equal(holdsSecret('https://otel.example.com/v1?api_key=SECRETKEY'), true)
  assert.equal(holdsSecret('http://127.0.0.1:4318'), false)
  const state = exportState(JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: 'https://me:pw@corp:4318' } }), 4318)
  assert.equal(state.claude, 'on, to https://***@corp:4318 (not this stack)')
})

test('a name and a password in an address with no scheme in front are hidden too, and what holds none is left as it is', () => {
  for (const [given, shown] of [
    ['name:word@example.com:4318', '***@example.com:4318'],
    [' name:word@example.com:4318/v1', ' ***@example.com:4318/v1'],
    ['//name:word@example.com:4318', '***@example.com:4318'],
    // the scheme cut short, or written with one slash or with backslashes
    ['http//name:word@example.com', '***@example.com'],
    ['http:/name:word@example.com', '***@example.com'],
    ['http:\\\\name:word@example.com', '***@example.com'],
    // a name that is an email address or holds a folder of its own; a password that holds an @, a /, a ://, a blank, a quote or a line break; no password
    ['me@example.org:word@example.com', '***@example.com'],
    ['team\\name:word@example.com', '***@example.com'],
    ['name:w@rd@example.com', '***@example.com'],
    ['name:wo/rd@example.com', '***@example.com'],
    ['name:wo://rd@example.com', '***@example.com'],
    ['name:wo rd@example.com', '***@example.com'],
    ['name:wo"rd@example.com', '***@example.com'],
    ['name:wo\nrd@example.com', '***@example.com'],
    ['name:@example.com', '***@example.com'],
    // a password with the name left empty, as a token is often given
    [':word@example.com:4318', '***@example.com:4318'],
    ['on, to :word@example.com:4318 (not this stack)', 'on, to ***@example.com:4318 (not this stack)'],
    ['{"to":":word@example.com"}', '{"to":"***@example.com"}'],
    // inside other text
    ['on, to name:word@example.com:4318 (not this stack)', 'on, to ***@example.com:4318 (not this stack)'],
    ['KEY: name:word@example.com', 'KEY: ***@example.com'],
    ['{"to":"name:word@example.com","by":"u@h2"}', '{"to":"***@example.com","by":"u@h2"}'],
    ['to https://h1/x and name:word@h2', 'to https://h1/x and ***@h2'],
  ]) {
    assert.equal(hideSecrets(given), shown, given)
    assert.equal(holdsSecret(given), true, given)
  }
  for (const text of [
    'example.com:4318', 'localhost:4318/v1/logs', '[::1]:4318', 'KEY: value', 'KEY: me@example.com', 'KEY=value', 'a@b', 'me@example.com', 'mail me@example.com: it is read',
    'git@example.com:owner/repo', 'ssh://example.com:22/owner', '/srv/a:b@c', './a:b@c', '../a:b@c', '~/a:b@c', 'C:\\data\\a@b', 'C:/data/a@b', '10:30', 'at 10:30 me@example.com wrote',
    '2026-12-26T10:30:00Z', 'pluginConfigs."skyggn@inline".options.otlpEndpoint: none', 'to http://127.0.0.1:4318 and me@example.com', 'to=https://***@example.com',
    ':4318', '::1',
  ]) {
    assert.equal(hideSecrets(text), text)
    assert.equal(holdsSecret(text), false, text)
  }
  assert.deepEqual(hideSecrets({ a: 'name:word@h', b: ['name:word@h'], c: 3 }), { a: '***@h', b: ['***@h'], c: 3 })
})

test('a query string and a fragment are hidden with no scheme in front too, in the shape they have behind one, and a mark no address holds is left', () => {
  for (const [given, shown] of [
    ['example.com:4318/v1?api_key=abc123', 'example.com:4318/v1?***'],
    ['example.com:4318/v1#part', 'example.com:4318/v1#***'],
    ['name:word@example.com/v1?api_key=abc123#part', '***@example.com/v1?***#***'],
    // a host with no dot behind a hidden name, a host and its port, a query string that holds a blank or an @
    ['name:word@localhost/v1?api_key=abc123', '***@localhost/v1?***'],
    ['localhost:4318/v1?api_key=abc123', 'localhost:4318/v1?***'],
    ['example.com/v1?api_key=abc 123#a b', 'example.com/v1?***#***'],
    ['example.com/v1#a?b=c', 'example.com/v1#***'],
  ]) {
    assert.equal(hideSecrets(given), shown, given)
    assert.equal(hideSecrets(`http://${given}`), `http://${shown}`, `http://${given}`)
    assert.equal(holdsSecret(given), true, given)
  }
  // inside other text, to the end of the word, which ends at a blank or a double quote
  for (const [given, shown] of [
    ['on, to example.com:4318/v1?api_key=abc123 (made up)', 'on, to example.com:4318/v1?*** (made up)'],
    ['on, to example.com:4318/v1#part (made up)', 'on, to example.com:4318/v1#*** (made up)'],
    ['on, to name:word@example.com/v1?api_key=abc123#part (made up)', 'on, to ***@example.com/v1?***#*** (made up)'],
    ['on, to name:word@localhost/v1?api_key=abc123 (made up)', 'on, to ***@localhost/v1?*** (made up)'],
    ['{"to":"example.com/v1?api_key=abc123","or":"example.com/v1#part"}', '{"to":"example.com/v1?***","or":"example.com/v1#***"}'],
  ]) {
    assert.equal(hideSecrets(given), shown, given)
    assert.equal(holdsSecret(given), true, given)
  }
  for (const text of [
    'example.com:4318', 'example.com:4318/v1/traces', 'what?', '#3', 'issue#12', 'is it 10.5? yes', '10.5? yes', 'example.com?', 'example.com#', 'see example.com# there',
    './notes.md#top', '../a.b?c', '/v1?x=1', '~/a.b?c', 'C:/a.b?c', 'see ./notes.md#top and /v1.2?x=1', '2026-10-14T09:30:00+02:00',
    'https://example.com/v1?***#***', 'to https://example.com/v1?*** and more', 'to=https://example.com/v1#***', 'example.com/v1?***#***',
  ]) {
    assert.equal(hideSecrets(text), text)
    assert.equal(holdsSecret(text), false, text)
  }
})

test('on --force over an address with no scheme that holds a password, a query string or a fragment does as it does behind http://', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const put = at => writeFileSync(file, `${JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: at } }, null, 2)}\n`)
    for (const [given, shown] of [
      [':word@example.com:4318', '***@example.com:4318'],
      ['example.com:4318/v1?api_key=abc123', 'example.com:4318/v1?***'],
      ['example.com:4318/v1#part', 'example.com:4318/v1#***'],
    ]) {
      for (const scheme of ['', 'http://']) {
        // the copy this write makes holds the value: the ~ line hides it, and the last line says where it is
        put(`${scheme}${given}`)
        const yes = cli(['on', '--force', '--settings', file], env)
        assert.equal(yes.code, 0, yes.err)
        assert.ok(lines(yes.out).includes(`  ~ env.OTEL_EXPORTER_OTLP_ENDPOINT: "${scheme}${shown}" -> "http://127.0.0.1:${QUIET_OTLP}"`), yes.out)
        assert.ok(lines(yes.out).includes(`the values --force replaced are in ${COPY(file)}`), yes.out)
        // a copy from before beside the file, which holds another value: replaced, this one would be lost
        const held = readFileSync(file, 'utf8').replace(`"OTEL_EXPORTER_OTLP_ENDPOINT": "http://127.0.0.1:${QUIET_OTLP}"`, `"OTEL_EXPORTER_OTLP_ENDPOINT": "${scheme}${given}"`)
        writeFileSync(file, held)
        writeFileSync(COPY(file), '{}\n')
        const no = cli(['on', '--force', '--settings', file], env)
        assert.equal(no.code, 1, no.out)
        assert.match(no.err, /^env\.OTEL_EXPORTER_OTLP_ENDPOINT holds a name and password or a query string in an address, which are never printed, and the copy beside .* does not keep it: nothing changed; set that value aside, then run this again$/m)
        assert.equal(readFileSync(file, 'utf8'), held)
        assert.doesNotMatch(yes.out + yes.err + no.out + no.err, /word@|abc123|#part/)
        rmSync(COPY(file))
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status says (not this stack) behind an address elsewhere that holds a name and a password, a query string or a fragment, with a scheme and without', () => {
  const port = 4318
  for (const [at, shown] of [
    ['https://example.com/v1?api_key=abc123', 'https://example.com/v1?***'],
    ['https://example.com/v1#part', 'https://example.com/v1#***'],
    ['https://name:word@example.com/v1?api_key=abc123#part', 'https://***@example.com/v1?***#***'],
    ['example.com:4318/v1?api_key=abc123', 'example.com:4318/v1?***'],
    ['example.com:4318/v1#part', 'example.com:4318/v1#***'],
    ['name:word@example.com:4318', '***@example.com:4318'],
  ]) {
    const { claude } = exportState(JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: at } }), port)
    assert.equal(claude, `on, to ${shown} (not this stack)`, at)
  }
  // skyggn's own half, which sends to this machine alone: another port of it has the words, with a name and a password
  // too, and an address with a query string or a fragment is one skyggn does not send to, of which nothing is shown
  const mine = at => exportState(JSON.stringify({ pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } }), port).skyggn
  assert.equal(mine('http://127.0.0.1:4319'), 'on, to http://127.0.0.1:4319 (not this stack)')
  assert.equal(mine('http://name:word@127.0.0.1:4319'), 'on, to http://***@127.0.0.1:4319 (not this stack)')
  for (const at of ['http://127.0.0.1:4319/v1?api_key=abc123', 'http://127.0.0.1:4319/v1#part']) {
    assert.match(mine(at), /^not sending: /, at)
    assert.doesNotMatch(mine(at), /abc123|#part/, at)
  }
  // this stack's own address has no such words behind it
  const here = `http://127.0.0.1:${port}`
  assert.equal(exportState(JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: here } }), port).claude, `on, to ${here}`)
})

test('status, on and every refusal that names a value a person set print no name and no password of an address with no scheme', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const at = 'name:word@example.com:4318'
    const none = /name:|word@/
    const text = `${JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: at }, pluginConfigs: { skyggn: { options: { otlpReports: at } } } }, null, 2)}\n`
    writeFileSync(file, text)
    // status, as printed and as JSON
    for (const args of [['status'], ['status', '--json']]) {
      const r = cli([...args, '--settings', file], env)
      assert.equal(r.code, 0, r.err)
      assert.match(r.out, /on, to \*\*\*@example\.com:4318 \(not this stack\)/)
      assert.match(r.out, /otlpReports is \\?"\*\*\*@example\.com:4318\\?", not true or false/)
      assert.doesNotMatch(r.out + r.err, none)
    }
    // on: the refusal; with --force the ~ line, which says where the hidden value is
    const no = cli(['on', '--settings', file], env)
    assert.deepEqual([no.code, no.err.trim()], [1, 'env.OTEL_EXPORTER_OTLP_ENDPOINT already holds "***@example.com:4318": nothing changed (--force overwrites)'])
    assert.equal(readFileSync(file, 'utf8'), text)
    const forced = cli(['on', '--force', '--settings', file], env)
    assert.equal(forced.code, 0, forced.err)
    assert.ok(lines(forced.out).includes(`  ~ env.OTEL_EXPORTER_OTLP_ENDPOINT: "***@example.com:4318" -> "http://127.0.0.1:${QUIET_OTLP}"`), forced.out)
    assert.ok(lines(forced.out).includes(`the values --force replaced are in ${COPY(file)}`), forced.out)
    assert.doesNotMatch(forced.out + forced.err, none)
    // off's kept line
    writeFileSync(file, text)
    const off = cli(['off', '--settings', file], env)
    assert.match(off.out, /^ {2}kept env\.OTEL_EXPORTER_OTLP_ENDPOINT = "\*\*\*@example\.com:4318" \(not the value on writes\)$/m)
    assert.doesNotMatch(off.out + off.err, none)
    // a variable, a flag, a word and a key of the config file that hold one
    const saved = join(dir, 'saved.json')
    writeFileSync(saved, JSON.stringify({ keepDays: at }))
    for (const [args, more, said] of [
      [['status'], { SKYGGN_GRAFANA_OFFSET: at }, 'SKYGGN_GRAFANA_OFFSET must be a whole number, not "***@example.com:4318"'],
      [['status'], { SKYGGN_GRAFANA_ANONYMOUS_ROLE: at }, 'SKYGGN_GRAFANA_ANONYMOUS_ROLE must be Viewer, Editor or Admin, not "***@example.com:4318"'],
      [['status'], { SKYGGN_GRAFANA_CONFIG: saved }, `${saved}: keepDays must be a whole number of days from 1 to 3650, not "***@example.com:4318"`],
      [['up', '--keep', at], {}, '--keep takes a whole number of days from 1 to 3650, not "***@example.com:4318"'],
      [['on', at], {}, 'unexpected ***@example.com:4318'],
      [['doctor', at], {}, 'unexpected ***@example.com:4318'],
      [['cloud', 'push', 'made-up', at], {}, 'unexpected ***@example.com:4318 after cloud push <context>'],
      [['note', 'made up', '--at', at], {}, `--at takes a date and a time: ${AT_FORMS}, not "***@example.com:4318"`],
      [['note', 'made up', '--at', `2026-10-14 09:30 ${at}`], {}, `--at takes after the time nothing, Z or +hh:mm / -hh:mm: ${AT_FORMS}, not "2026-10-14 09:30 ***@example.com:4318"`],
      [[at], {}, 'no command "***@example.com:4318": node scripts/grafana.mjs help'],
      [['start', '--keep', `-1${at}`], {}, '--keep takes a whole number of days from 1 to 3650, not "***@example.com:4318"'],
      [['start', '--keep', '-5'], {}, '--keep takes a whole number of days from 1 to 3650, not "-5"'],
      // the name of a context, which the refusal does not repeat
      ...['push', 'learn', 'files'].map(verb => [['cloud', verb, at], {}, contextRefusal(at, verb)]),
    ]) {
      const r = cli(args, { ...env, ...more })
      assert.deepEqual([r.code, r.err.trim()], [1, said], args.join(' '))
      assert.doesNotMatch(r.out + r.err, none)
    }
    // a flag no command knows, in the parser's own words: a name and a password in it are hidden, one that an = cuts goes
    // whole, and a flag that holds none is said to the letter, with a value that holds one or without
    const parserSays = flag => { try { parseArgs({ args: [flag], allowPositionals: true, options: {} }) } catch (err) { return err.message } }
    const madeUpAs = shown => parserSays('--made-up').split('--made-up').join(shown)
    for (const [flag, said] of [
      // the parser writes the flag a second time as a JSON text, which escapes a quote, a backslash and a line break
      ['--name:"wo\\rd\n"@example.com', madeUpAs('***@example.com')],
      // an = straight after the two dashes cuts nothing
      ['--=name:word@example.com', madeUpAs('***@example.com')],
      // a $ behind the @ stands for nothing but itself
      ['--name:word@example.com$&$\'', madeUpAs('***@example.com$&$\'')],
      [`--${at}`, parserSays(`--${at}`).replaceAll(`--${at}`, '***@example.com:4318')],
      ['--name:wo rd@example.com', parserSays('--name:wo rd@example.com').replaceAll('--name:wo rd@example.com', '***@example.com')],
      ['--name:wo=rd@example.com', parserSays('--name:wo').replaceAll('--name:wo', '***')],
      ['--made-up', parserSays('--made-up')],
      [`--made-up=${at}`, parserSays('--made-up')],
    ]) {
      const r = cli(['status', flag], env)
      assert.deepEqual([r.code, r.err.trim()], [1, said], flag)
      assert.doesNotMatch(r.out + r.err, none)
      assert.match(r.err, /^Unknown option /)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- Grafana's visitor with no login ---

test('Grafana\'s visitor with no login is an Editor; SKYGGN_GRAFANA_ANONYMOUS_ROLE=Admin gives an Admin with no login, natively and under Docker', () => {
  const ini = env => /^\[auth\.anonymous\][^[]*^org_role = (\S+)$/m.exec(Object.fromEntries(renderAll(ROOT, templateVars(config(env, '/home/x'), ROOT)))['grafana.ini'])?.[1]
  assert.equal(ini({}), 'Editor')
  assert.equal(ini({ SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }), 'Admin')
  assert.equal(ini({ SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'admin' }), 'Admin')
  assert.equal(anonymousRole({ SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'viewer' }), 'Viewer')
  assert.throws(() => config({ SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'root' }), /^Error: SKYGGN_GRAFANA_ANONYMOUS_ROLE must be Viewer, Editor or Admin, not "root"$/)
  const r = cli(['status'], { SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Owner', SKYGGN_GRAFANA_OFFSET: QUIET })
  assert.equal(r.code, 1)
  assert.equal(r.err.trim(), 'SKYGGN_GRAFANA_ANONYMOUS_ROLE must be Viewer, Editor or Admin, not "Owner"')
  // the raw file Docker mounts names no role of its own, and compose gives Editor unless told
  assert.match(readFileSync(join(ROOT, 'grafana', 'conf', 'grafana.ini'), 'utf8'), /^org_role = \$\{SKYGGN_GRAFANA_ANONYMOUS_ROLE\}$/m)
  const compose = readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8')
  const grafana = compose.slice(compose.indexOf('\n  grafana:'))
  assert.match(grafana, /^ {6}GF_AUTH_ANONYMOUS_ORG_ROLE: \$\{SKYGGN_GRAFANA_ANONYMOUS_ROLE:-Editor\}$/m)
  assert.match(grafana, /^ {6}SKYGGN_GRAFANA_ANONYMOUS_ROLE: \$\{SKYGGN_GRAFANA_ANONYMOUS_ROLE:-Editor\}$/m)
  assert.doesNotMatch(compose + readFileSync(join(ROOT, 'grafana', 'conf', 'grafana.ini'), 'utf8'), /org_role = Admin|ROLE:-Admin/)
  // no role adds a plugin, Admin included, and no comment says one can
  const iniText = readFileSync(join(ROOT, 'grafana', 'conf', 'grafana.ini'), 'utf8')
  assert.match(iniText, /^\[plugins\][^[]*^plugin_admin_enabled = false$/m)
  const lib = readFileSync(join(ROOT, 'scripts', 'lib', 'grafana.mjs'), 'utf8')
  for (const text of [iniText, compose, lib]) {
    const said = text.split('\n').filter(l => /^\s*(#|;|\/\/)/.test(l)).join(' ').replace(/\s*(#|;|\/\/)\s*/g, ' ')
    assert.doesNotMatch(said, /(Admin|gives those)[^.]*plugin(?![_ ]admin)/i)
    assert.doesNotMatch(said, /a user or a plugin/)
  }
})

test('under Docker, start hands compose the role: Editor unless the variable says Admin', async () => {
  const c = await startCase('ok')
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], c.env)).code, 0)
    assert.match(c.docker.log(), / up -d .* role=Editor$/m)
    assert.equal((await cliAsync(['stop', '--settings', c.file], c.env)).code, 0)
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' })).code, 0)
    assert.match(c.docker.log().trim().split('\n').filter(l => / up -d /.test(l)).at(-1), / role=Admin$/)
  } finally {
    c.done()
  }
})

// --- configs changed since the stack started ---

// The command, its library and the stack's files in a scratch folder, so a spec can change a
// config as an update of skyggn would.
function rootCopy(dir) {
  const root = join(dir, 'root')
  for (const rel of ['scripts/grafana.mjs', 'scripts/lib/grafana.mjs', 'scripts/lib/grafana-drift.mjs', 'scripts/grafana-gpu.mjs', 'scripts/lib/grafana-gpu.mjs', 'scripts/lib/process.mjs', 'scripts/lib/download.mjs', 'grafana/docker-compose.yml', 'grafana/contract/records.v1.json']) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    copyFileSync(join(ROOT, rel), join(root, rel))
  }
  for (const rel of ['grafana/conf', 'grafana/dashboards', 'grafana/alloy', 'grafana/contract']) cpSync(join(ROOT, rel), join(root, rel), { recursive: true })
  return { root, cli: join(root, 'scripts', 'grafana.mjs'), compose: join(root, 'grafana', 'docker-compose.yml') }
}

test('each service\'s sum covers the configs it reads, and no dashboard', () => {
  assert.equal(readerOf('grafana.ini'), 'grafana')
  assert.equal(readerOf('provisioning/datasources/datasources.yaml'), 'grafana')
  assert.equal(readerOf('loki.yaml'), 'loki')
  assert.equal(readerOf('otelcol.yaml'), 'otelcol')
  // the machine's figures: the collector's second config, read by it alone
  assert.equal(readerOf('otelcol-machine.yaml'), 'otelcol')
  assert.equal(readerOf('otelcol-machine-macos.yaml'), 'otelcol')
  assert.equal(readerOf('new.yaml'), null)
  const files = confFiles(join(ROOT, 'grafana', 'conf'))
  const base = confSums(files)
  assert.deepEqual(Object.keys(base), SERVICES)
  const touched = confSums(files.map(([rel, text]) => [rel, rel === 'loki.yaml' ? `${text}# changed\n` : text]))
  assert.deepEqual(SERVICES.filter(s => touched[s] !== base[s]), ['loki'])
  assert.deepEqual(SERVICES.filter(s => confSums([...files, ['new.yaml', 'x']])[s] !== base[s]), SERVICES)
  assert.deepEqual(SERVICES.filter(s => confSums(files, { grafana: 'Admin' })[s] !== base[s]), ['grafana'])
  assert.ok(!files.some(([rel]) => rel.endsWith('.json')))
})

test('the native stack: up and start restart once each service that runs another version\'s program, its new one fetched first, and keep the data', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const { root, cli: copy } = rootCopy(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const cache = c.env.SKYGGN_GRAFANA_CACHE
  const env = c.env
  const run = args => s.run(args, env, copy)
  const lib = join(root, 'scripts', 'lib', 'grafana.mjs')
  // an update that pins another version of a program: its folder in the cache, and its address
  const update = (service, version) => {
    const { id } = build(service)
    const old = id.slice(id.indexOf('-') + 1)
    const text = readFileSync(lib, 'utf8')
    assert.ok(text.includes(id), id)
    writeFileSync(lib, text.replaceAll(id, `${service}-${version}`).replaceAll(old, version))
    return { was: join(cache, id), now: join(cache, `${service}-${version}`) }
  }
  try {
    const first = await run(['up'])
    assert.equal(first.code, 0, first.err + first.out)
    assert.equal(s.starts().length, 5)
    writeFileSync(join(data, 'loki', 'kept.txt'), 'the data')
    const sum = readFileSync(join(data, 'run', 'loki.conf'), 'utf8')

    // its new program cannot be had: nothing stops, the old one goes on
    const loki = update('loki', '99.0.1')
    const failed = await run(['up'])
    assert.equal(failed.code, 1, failed.out)
    assert.match(failed.out, /^fetching loki-99\.0\.1 /)
    assert.ok(!failed.out.includes('restarting'), failed.out)
    assert.ok(exeOf(pidOf(data, 'loki')).startsWith(`${loki.was}/`))
    assert.equal(s.starts().length, 5)
    // nor with a second change in the same run, which stops others first: the new program is fetched before
    for (const also of [['--keep', '14'], ['--alloy']]) {
      const both = await run(['up', ...also])
      assert.equal(both.code, 1, both.out)
      assert.match(both.out, /^fetching loki-99\.0\.1 /, also.join(' '))
      assert.ok(!/restarting|becomes/.test(both.out), both.out)
      assert.equal(s.starts().length, 5)
      for (const svc of SERVICES) assert.ok(exeOf(pidOf(data, svc)), `${svc} still runs after up ${also.join(' ')}`)
    }

    // there, it takes the old one's place, the collector first, though no config or argument changed
    cpSync(loki.was, loki.now, { recursive: true })
    const u = await run(['up'])
    assert.equal(u.code, 0, u.err + u.out)
    assert.equal(lines(u.out)[0], 'its program, its configs or its arguments changed since it started: restarting loki and otelcol')
    assert.deepEqual(s.starts().slice(5).sort(), ['loki', 'otelcol'])
    assert.ok(exeOf(pidOf(data, 'loki')).startsWith(`${loki.now}/`))
    assert.equal(readFileSync(join(data, 'run', 'loki.conf'), 'utf8'), sum)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')
    assert.equal((await run(['up'])).out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    assert.equal(s.starts().length, 7)

    // start does the same; the new one's folder is a link to one of another name here, and restarts it once too
    const tempo = update('tempo', '99.0.2')
    const real = join(cache, 'tempo kept elsewhere')
    cpSync(tempo.was, real, { recursive: true })
    symlinkSync(real, tempo.now)
    const st = await run(['start', '--settings', c.file])
    assert.equal(st.code, 0, st.err + st.out)
    assert.deepEqual(lines(st.out).slice(0, 2), ['stack already up (native)', 'its program, its configs or its arguments changed since it started: restarting tempo and otelcol'])
    assert.ok(exeOf(pidOf(data, 'tempo')).startsWith(`${real}/`))
    assert.ok(!(await run(['start', '--settings', c.file])).out.includes('restarting'))
    assert.equal(s.starts().length, 9)
  } finally {
    await cliAsync(['down'], env, copy)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
    c.done()
  }
})

// The copy's pins moved to another version, as an update of skyggn does: its folder in the cache and its address.
function pinned(root, service, version, collector) {
  const lib = join(root, 'scripts', 'lib', 'grafana.mjs')
  const { id } = build(service, collector)
  const text = readFileSync(lib, 'utf8')
  assert.ok(text.includes(id), id)
  const to = `${id.slice(0, id.indexOf('-'))}-${version}`
  writeFileSync(lib, text.replaceAll(id, to).replaceAll(id.slice(id.indexOf('-') + 1), version))
  return { was: id, now: to }
}

test('the native stack: a service that is down has its new program fetched before the ones that run stop', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const { root, cli: copy } = rootCopy(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const cache = c.env.SKYGGN_GRAFANA_CACHE
  const run = args => s.run(args, c.env, copy)
  try {
    assert.equal((await run(['start', '--native', '--yes', '--settings', c.file])).code, 0)
    killAll([pidOf(data, 'grafana')])
    await pause(300)
    // the update has a new Loki, which is there, and a new Grafana, which cannot be had
    const loki = pinned(root, 'loki', '99.0.1')
    cpSync(join(cache, loki.was), join(cache, loki.now), { recursive: true })
    pinned(root, 'grafana', '99.0.3')
    const up = ['prometheus', 'loki', 'tempo', 'otelcol']
    const pids = up.map(svc => pidOf(data, svc))
    const saved = readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
    for (const args of [['start', '--settings', c.file], ['up'], ['up', '--keep', '14'], ['start', '--keep', '14', '--settings', c.file], ['start', '--machine', 'off', '--settings', c.file], ['start', '--keep', '14', '--identity', 'keep', '--settings', c.file]]) {
      const r = await run(args)
      assert.equal(r.code, 1, r.out)
      assert.match(r.out, /^fetching grafana-99\.0\.3 /m, args.join(' '))
      assert.ok(!/restarting/.test(r.out), r.out)
      assert.deepEqual(up.map(svc => pidOf(data, svc)), pids, args.join(' '))
      for (const pid of pids) assert.ok(exeOf(pid), args.join(' '))
      // nor is anything saved that does not run
      assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), saved, args.join(' '))
    }
  } finally {
    await cliAsync(['down'], c.env, copy)
    for (const svc of SERVICES) try { killAll([pidOf(data, svc)]) } catch {}
    c.done()
  }
})

test('the native stack: share and label are saved only once what they restart is there, so a program that cannot be had leaves the file saying what still goes', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const { root, cli: copy } = rootCopy(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const cache = c.env.SKYGGN_GRAFANA_CACHE
  const run = args => s.run(args, c.env, copy)
  try {
    const first = await run(['start', '--native', '--to', 'http://127.0.0.1:39988/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--label', 'desk', '--yes', '--settings', c.file])
    assert.equal(first.code, 0, first.err + first.out)
    const text = readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
    const pid = pidOf(data, 'otelcol')
    const alloy = pinned(root, 'otelcol', '99.0.1', 'alloy')
    // each asked twice: the second is no `already`, since nothing changed
    for (const args of [['share', 'none'], ['share', 'usage,sessions'], ['label', 'other'], ['label', '--none']]) {
      for (const time of [1, 2]) {
        const r = await run(args)
        assert.equal(r.code, 1, `${args.join(' ')}, time ${time}: ${r.out}`)
        assert.match(r.out, /^fetching alloy-99\.0\.1 /, args.join(' '))
        assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), text, args.join(' '))
        assert.equal(pidOf(data, 'otelcol'), pid)
        assert.ok(exeOf(pid), args.join(' '))
      }
    }
    // there, it is done, and said to be
    cpSync(join(cache, alloy.was), join(cache, alloy.now), { recursive: true })
    const none = await run(['share', 'none'])
    assert.equal(none.code, 0, none.err + none.out)
    assert.deepEqual(c.saved().forward.share, [])
    assert.ok(!exeOf(pid))
    assert.equal((await run(['share', 'none'])).out.trim(), 'share already none: nothing changed')
  } finally {
    await cliAsync(['down'], c.env, copy)
    for (const svc of SERVICES) try { killAll([pidOf(data, svc)]) } catch {}
    c.done()
  }
})

test('the native stack: share, label and start leave the collector as it runs where the choice cannot be saved, and a file changed meanwhile as it is; cut while the old one stops, the choice is saved', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const run = (args, env = {}) => s.run(args, { ...c.env, ...env })
  try {
    assert.equal((await run(['start', '--native', '--to', 'http://127.0.0.1:39988/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file])).code, 0)
    const pid = pidOf(data, 'otelcol')
    const text = readFileSync(config, 'utf8')
    chmodSync(config, 0o444)
    for (const args of [['share', 'none'], ['label', 'desk']]) {
      const r = await run(args)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), `${config} is read-only: nothing written`)
      assert.ok(exeOf(pid), args.join(' '))
    }
    chmodSync(config, 0o600)
    // another run's change between this one's first read of the file and its save: a loader makes it, right after
    const other = `${JSON.stringify({ ...JSON.parse(text), keepDays: 30 }, null, 2)}\n`
    const loader = join(c.dir, 'meanwhile.mjs')
    writeFileSync(loader, `import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
const read = fs.readFileSync
let first = true
fs.readFileSync = (file, ...rest) => {
  const text = read(file, ...rest)
  if (first && String(file) === ${JSON.stringify(config)}) { first = false; fs.writeFileSync(file, ${JSON.stringify(other)}) }
  return text
}
syncBuiltinESMExports()
`)
    for (const args of [['share', 'none'], ['label', 'desk'], ['start', '--share', 'none', '--settings', c.file]]) {
      writeFileSync(config, text)
      const r = await run(args, { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(loader).href}`.trim() })
      assert.equal(r.code, 1, `${args.join(' ')}: ${r.out}`)
      assert.equal(r.err.trim(), `${config} was changed meanwhile: nothing changed here, run this again`, args.join(' '))
      assert.equal(readFileSync(config, 'utf8'), other, args.join(' '))
      assert.ok(exeOf(pid), args.join(' '))
    }
    // a record cut short: what runs cannot be told, so it is never said to be so
    const record = join(data, 'run', 'otelcol.process')
    const whole = readFileSync(record, 'utf8')
    writeFileSync(record, whole.slice(0, 20))
    for (const time of [1, 2]) assert.equal((await run(['share', 'none'])).out.trim(), 'remembered: the next start sends nothing; until then the running collector sends what it did', `time ${time}`)
    writeFileSync(record, whole)
    // nor where the record of what it sends says nothing, as a full disk leaves it: its sum tells whether it is so
    const kind = join(data, 'run', 'otelcol.kind')
    const sent = readFileSync(kind, 'utf8')
    writeFileSync(kind, '')
    for (const time of [1, 2]) assert.equal((await run(['share', 'none'])).out.trim(), 'remembered: the next start sends nothing; until then the running collector sends what it did', `kind, time ${time}`)
    assert.ok((await run(['status', '--settings', c.file])).out.split('\n').includes('  running    may still send what it did: start sends the saved list'))
    writeFileSync(config, text)
    assert.equal((await run(['share', 'usage,sessions,tools'])).out.trim(), 'share already usage,sessions,tools: nothing changed')
    writeFileSync(kind, sent)
    // another remote saved, or a label, than the one that runs
    const forward = JSON.parse(text).forward
    for (const change of [{ url: 'http://127.0.0.1:39989/otlp' }, { label: 'desk' }]) {
      writeFileSync(config, JSON.stringify({ ...JSON.parse(text), forward: { ...forward, ...change } }))
      assert.ok((await run(['status', '--settings', c.file])).out.split('\n').includes('  running    usage, sessions, tools to http://127.0.0.1:39988/otlp as 42, no label: start sends as saved'), JSON.stringify(change))
    }
    // no remote in the file, and one that runs
    rmSync(config)
    const stray = 'no remote is saved, and the running alloy still sends usage, sessions, tools to http://127.0.0.1:39988/otlp as 42: start stops it'
    assert.equal((await run(['share', 'none'])).err.trim(), stray)
    assert.ok((await run(['status', '--settings', c.file])).out.split('\n').includes(`forward      ${stray}`))
    writeFileSync(config, text)
    // cut while the old one stops: it is saved, so no later start sends what was turned off
    const cut = await s.run(['share', 'none'], c.env, CLI, { cut: /restarting alloy/ })
    assert.equal(cut.code, 'SIGINT', cut.out)
    assert.deepEqual(c.saved().forward.share, [])
    // and until then the answer is what runs: the old one, where the cut came before it was stopped
    const still = exeOf(pid) !== ''
    assert.equal((await run(['share', 'none'])).out.trim(), still ? 'remembered: the next start sends nothing; until then the running collector sends what it did' : 'share already none; the collector is down: start starts it')
    assert.equal((await run(['start', '--yes', '--settings', c.file])).code, 0)
    assert.equal((await run(['share', 'none'])).out.trim(), 'share already none: nothing changed')
    process.kill(-pidOf(data, 'otelcol'), 'SIGKILL')
    await pause(300)
    assert.equal((await run(['share', 'none'])).out.trim(), 'share already none; the collector is down: start starts it')
    assert.equal((await run(['label', '--none'])).out.trim(), 'no label set; the collector is down: start starts it')
  } finally {
    try { chmodSync(config, 0o600) } catch {}
    await cliAsync(['down'], c.env)
    for (const svc of SERVICES) try { killAll([pidOf(data, svc)]) } catch {}
    c.done()
  }
})

test('the native stack: a port that is taken, or a way that cannot be, is found before the collector is stopped or anything is saved', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const run = (args, env = {}) => s.run(args, { ...c.env, ...env })
  const to = ['--to', 'http://127.0.0.1:39988/otlp', '--user', '42', '--share', 'usage,sessions']
  // each refused, the collector and the file as they were
  const refused = async (all, line, env) => {
    const pid = pidOf(data, 'otelcol')
    const text = readFileSync(config, 'utf8')
    for (const args of all) {
      const r = await run(args, env)
      assert.equal(r.code, 1, `${args.join(' ')}: ${r.out}`)
      assert.match(r.err, line, args.join(' '))
      assert.equal(pidOf(data, 'otelcol'), pid, args.join(' '))
      assert.ok(exeOf(pid), args.join(' '))
      assert.equal(readFileSync(config, 'utf8'), text, args.join(' '))
    }
  }
  const taken = async (port, answer, body) => {
    const held = webServer((q, a) => { a.statusCode = answer; a.end('{}') })
    await new Promise(done => held.listen(port, '127.0.0.1', done))
    try { await body(held.address().port) } finally { held.closeAllConnections(); await new Promise(done => held.close(done)) }
  }
  try {
    // the plain collector runs, and alloy's own port is taken
    assert.equal((await run(['start', '--native', '--yes', '--settings', c.file])).code, 0)
    await taken(c.alloyPort, 200, () => refused([['up', '--alloy'], ['start', ...to, '--yes', '--settings', c.file]], new RegExp(`^port ${c.alloyPort} for alloy is in use`)))
    // nor is the whole stack stopped for alloy alone
    await taken(c.alloyPort, 200, () => refused([['start', '--stores', 'off', ...to, '--yes', '--settings', c.file]], new RegExp(`^port ${c.alloyPort} for alloy is in use`)))
    assert.equal((await run(['start', ...to, '--yes', '--settings', c.file])).code, 0)
    // alloy runs, and a shell that names another port for it, which is taken
    await taken(0, 200, async moved => {
      const line = new RegExp(`^port ${moved} for alloy is in use`)
      const env = { SKYGGN_GRAFANA_ALLOY_PORT: String(moved) }
      await refused([['share', 'none'], ['label', 'desk'], ['start', '--share', 'none', '--settings', c.file], ['up', '--local']], line, env)
    })
    // the collector gone and its port taken: the stores do not stop for alloy alone
    const held = pidOf(data, 'otelcol')
    process.kill(-held, 'SIGKILL')
    await pause(300)
    const loki = pidOf(data, 'loki')
    await taken(c.ports.otlpHttp, 500, async () => {
      assert.equal((await run(['start', '--stores', 'off', '--yes', '--settings', c.file])).code, 1)
      assert.ok(exeOf(loki))
      assert.equal(c.saved().stores, undefined)
    })
    assert.equal((await run(['start', '--yes', '--settings', c.file])).code, 0)
    killAll([pidOf(data, 'grafana')])
    await pause(300)
    // Grafana down, and its port taken: by one that answers as it does, and by one that does not
    const off = [['start', '--local', '--settings', c.file], ['start', '--machine', 'off', '--settings', c.file], ['up', '--local']]
    await taken(c.ports.grafana, 200, () => refused(off, /^grafana already answers on its port, not started by this command/))
    await taken(c.ports.grafana, 500, () => refused(off, new RegExp(`^port ${c.ports.grafana} for grafana is in use`)))
    // compose would only fail beside those that run
    await refused([['start', '--docker', '--local', '--settings', c.file]], /^prometheus, loki, tempo and alloy of the native stack run here: stop first, then start --docker; nothing changed$/m)
    assert.equal(c.docker.log().includes(' up -d'), false)
    // with nothing in the way it is done
    assert.equal((await run(['start', '--local', '--yes', '--settings', c.file])).code, 0)
    assert.equal(c.saved().forward, undefined)
  } finally {
    await cliAsync(['down'], c.env)
    for (const svc of SERVICES) try { killAll([pidOf(data, svc)]) } catch {}
    c.done()
  }
})

test('the native stack: up and start restart once what changed configs or arguments touch, keep the data, and a dashboard restarts nothing', { timeout: 90_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const { root, cli: copy } = rootCopy(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const env = c.env
  const run = args => s.run(args, env, copy)
  try {
    const first = await run(['start', '--native', '--yes', '--settings', c.file])
    assert.equal(first.code, 0, first.err + first.out)
    assert.deepEqual([...s.starts()].sort(), [...SERVICES].sort())
    for (const svc of SERVICES) assert.match(readFileSync(join(data, 'run', `${svc}.conf`), 'utf8'), /^[0-9a-f]{16}\n$/)
    writeFileSync(join(data, 'loki', 'kept.txt'), 'the data')

    // an update brings a new loki.yaml: up restarts Loki, and the collector first so what it holds reaches it
    appendFileSync(join(root, 'grafana', 'conf', 'loki.yaml'), '# changed by an update\n')
    const u = await run(['up'])
    assert.equal(u.code, 0, u.err + u.out)
    assert.equal(lines(u.out)[0], 'its configs or its arguments changed since it started: restarting loki and otelcol')
    assert.deepEqual(s.starts().slice(5).sort(), ['loki', 'otelcol'])
    assert.match(readFileSync(join(data, 'conf', 'loki.yaml'), 'utf8'), /# changed by an update/)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')
    const again = await run(['up'])
    assert.equal(again.out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    assert.equal(s.starts().length, 7)

    // a dashboard is read live: nothing restarts
    appendFileSync(join(root, 'grafana', 'dashboards', 'overview.json'), '\n')
    assert.equal((await run(['up'])).out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    assert.equal(s.starts().length, 7)

    // start does the same, in its own words; what the stores keep did not change, so it says nothing of that
    appendFileSync(join(root, 'grafana', 'conf', 'grafana.ini'), '; changed by an update\n')
    const st = await run(['start', '--settings', c.file])
    assert.equal(st.code, 0, st.err + st.out)
    assert.deepEqual(lines(st.out).slice(0, 3).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (native)', 'its configs or its arguments changed since it started: restarting grafana', 'stack ready in N s',
    ])
    assert.ok(!lines(st.out).some(l => l.startsWith('keep')), st.out)
    assert.deepEqual(s.starts().slice(7), ['grafana'])
    const st2 = await run(['start', '--settings', c.file])
    assert.equal(lines(st2.out)[0], 'stack already up (native)')
    assert.ok(!st2.out.includes('restarting'), st2.out)
    assert.equal(s.starts().length, 8)

    // the role is Grafana's config too
    const admin = await s.run(['up'], { ...env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }, copy)
    assert.equal(lines(admin.out)[0], 'its configs or its arguments changed since it started: restarting grafana')
    assert.match(readFileSync(join(data, 'conf', 'grafana.ini'), 'utf8'), /^org_role = Admin$/m)
    assert.equal(s.starts().length, 9)

    // a stack started before the sum was written: the configs up filled in for it say, as they are in the data folder
    rmSync(join(data, 'run', 'tempo.conf'))
    assert.ok(!(await s.run(['up'], { ...env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }, copy)).out.includes('restarting'))
    appendFileSync(join(data, 'conf', 'tempo.yaml'), '# what an older skyggn filled in\n')
    const old = await s.run(['up'], { ...env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }, copy)
    assert.equal(lines(old.out)[0], 'its configs or its arguments changed since it started: restarting tempo and otelcol')
    assert.equal(s.starts().length, 11)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')

    // an update that changes Prometheus's arguments alone restarts it, the collector first, and keeps its data
    writeFileSync(join(data, 'prometheus', 'kept.txt'), 'the data')
    const lib = join(root, 'scripts', 'lib', 'grafana.mjs')
    const flag = "        '--web.cors.origin=skyggn-local-only',\n"
    assert.equal(readFileSync(lib, 'utf8').split(flag).length, 2)
    writeFileSync(lib, readFileSync(lib, 'utf8').replace(flag, `${flag}        '--made-up-flag',\n`))
    const moved = await s.run(['up'], { ...env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }, copy)
    assert.equal(lines(moved.out)[0], 'its configs or its arguments changed since it started: restarting prometheus and otelcol')
    assert.equal(s.starts().length, 13)
    assert.equal(readFileSync(join(data, 'prometheus', 'kept.txt'), 'utf8'), 'the data')
    assert.ok(!(await s.run(['up'], { ...env, SKYGGN_GRAFANA_ANONYMOUS_ROLE: 'Admin' }, copy)).out.includes('restarting'))
  } finally {
    await cliAsync(['down'], env, copy)
    for (const svc of SERVICES) {
      try { killAll([Number(readFileSync(join(data, 'run', `${svc}.pid`), 'utf8'))]) } catch {}
    }
    c.done()
  }
})

test('under Docker, start runs compose again once when a config changed, and a stack started before the label counts', async () => {
  const c = await startCase('ok')
  const { root, cli: copy, compose } = rootCopy(c.dir)
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const ups = () => c.docker.log().split('\n').filter(l => l.startsWith(`compose -p mine -f ${compose} up -d `)).length
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env, copy)).code, 0)
    assert.equal(ups(), 1)
    const labels = join(c.dir, 'docker.pids.labels')
    assert.deepEqual(readFileSync(labels, 'utf8').trim().split('\n').map(l => l.split('\t')[0]), SERVICES)
    assert.ok(readFileSync(labels, 'utf8').trim().split('\n').every(l => /\t[0-9a-f]{16}$/.test(l)))
    const same = await cliAsync(['start', '--settings', c.file], env, copy)
    assert.equal(lines(same.out)[0], 'stack already up (Docker)')
    assert.ok(!same.out.includes('restarting'), same.out)
    assert.equal(ups(), 1)

    appendFileSync(join(root, 'grafana', 'conf', 'tempo.yaml'), '# changed by an update\n')
    const changed = await cliAsync(['start', '--settings', c.file], env, copy)
    assert.equal(changed.code, 0, changed.err)
    assert.deepEqual(lines(changed.out).slice(0, 3).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (Docker)', 'its configs or its arguments changed since it started: restarting tempo', 'stack ready in N s',
    ])
    assert.ok(!lines(changed.out).some(l => l.startsWith('keep')), changed.out)
    assert.equal(ups(), 2)
    assert.equal(lines((await cliAsync(['start', '--settings', c.file], env, copy)).out)[0], 'stack already up (Docker)')
    assert.equal(ups(), 2)

    // a dashboard changes nothing compose is handed
    appendFileSync(join(root, 'grafana', 'dashboards', 'session.json'), '\n')
    assert.ok(!(await cliAsync(['start', '--settings', c.file], env, copy)).out.includes('restarting'))
    assert.equal(ups(), 2)

    // a stack started before there was a label: every service counts, once
    writeFileSync(labels, SERVICES.map(s => `${s}\t\n`).join(''))
    const unlabeled = await cliAsync(['start', '--settings', c.file], env, copy)
    assert.equal(lines(unlabeled.out)[1], 'its configs or its arguments changed since it started: restarting prometheus, loki, tempo, otelcol and grafana')
    assert.equal(ups(), 3)
    assert.ok(!(await cliAsync(['start', '--settings', c.file], env, copy)).out.includes('restarting'))
    assert.equal(ups(), 3)
  } finally {
    c.done()
  }
})

test('a stack that is not this command\'s is left as it is, whatever its configs', async () => {
  const c = await startCase('ok')
  const { root, cli: copy } = rootCopy(c.dir)
  const close = await strangerStack(c.offset)
  try {
    appendFileSync(join(root, 'grafana', 'conf', 'loki.yaml'), '# changed by an update\n')
    const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env, copy)
    assert.equal(r.code, 0, r.err)
    assert.equal(lines(r.out)[0], 'stack already up, not started by this command')
    assert.ok(!r.out.includes('restarting'), r.out)
    assert.doesNotMatch(c.docker.log(), / up -d/)
  } finally {
    close()
    c.done()
  }
})

test('a stop returns only once the ports are let go, even by a process of the group that outlives its leader', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const offset = await freeOffset()
    const port = ports({ SKYGGN_GRAFANA_OFFSET: offset }).otlpHttp
    // the collector's program starts a child that keeps its port for 1.5 s after a TERM
    const child = `${process.execPath} -e "require('http').createServer((q, r) => r.end()).listen(${port}, '127.0.0.1'); process.on('SIGTERM', () => setTimeout(() => process.exit(0), 1500))" & wait`
    pids.push(startAs(data, 'otelcol', binOf(cache, 'otelcol'), child))
    writeFileSync(join(data, '.skyggn-grafana'), '')
    await pause(500)
    const r = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^stopped otelcol/)
    const free = await new Promise(done => {
      const s = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(true)))
    })
    assert.ok(free, 'the port was still held when down returned')
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- nothing changes for a person who asks for neither ---

test('a plain stack is started with the sums the library works out, natively and under Docker, with nothing added', { timeout: 60_000 }, async () => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    const r = await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    const cfg = config(c.env)
    const bins = Object.fromEntries(SERVICES.map(svc => [svc, join(cfg.cache, build(svc, cfg.collector).id)]))
    const want = nativeSumsOf(renderAll(ROOT, templateVars(cfg, ROOT)), commands(cfg, bins, join(data, 'conf')))
    for (const svc of SERVICES) assert.equal(readFileSync(join(data, 'run', `${svc}.conf`), 'utf8'), `${want[svc]}\n`, svc)
  } finally {
    await cliAsync(['down'], c.env)
    c.done()
  }
  const d = await startCase('ok')
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', d.file], d.env)).code, 0)
    const want = confSums(confFiles(join(ROOT, 'grafana', 'conf')), { '*': readFileSync(COMPOSE, 'utf8').trim(), grafana: 'Editor', otelcol: 'identity=drop' })
    const labels = readFileSync(join(d.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t'))
    assert.deepEqual(Object.fromEntries(labels), want)
    assert.ok(d.docker.log().split('\n').filter(l => l.startsWith('compose -')).every(l => l.includes(` -f ${COMPOSE} `) && !l.includes('alloy')), d.docker.log())
  } finally {
    d.done()
  }
})
