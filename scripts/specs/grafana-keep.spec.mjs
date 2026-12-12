// How long the stores keep data (--keep and keepDays), the copy beside the settings file, Grafana's
// visitor with no login, configs changed since the stack started, and a plain stack that nothing
// changes. The fakes are in grafana-fakes.mjs; nothing here reaches the network.
import assert from 'node:assert/strict'
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  KEEP_DAYS, SERVICES, anonymousRole, commands, confFiles, confSums, config, durationDays, exportKeys, exportState, hideSecrets, holdsOurs,
  holdsSecret, keepDays, keepFlag, keptBy, ports, readerOf, readSaved, renderAll, savedText, templateVars, build, nativeSumsOf,
} from '../lib/grafana.mjs'
import { CLI, fakeCache, freeOffset, keepAnswers, endAll as killAll, pause, quietOffset } from './fakes.mjs'
import { scratch, NO_CONFIG, LAYOUTS, cli, startAs, binOf, cliAsync, strangerStack, COMPOSE, startCase, lines, servedStack } from './grafana-fakes.mjs'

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

test('help shows --keep <days> for start and for up', () => {
  const out = cli([]).out.split('\n')
  for (const what of ['start', 'up']) {
    const at = out.findIndex(l => l.startsWith(`  ${what} `))
    assert.match(out[at + 1], /^ {18}--keep <days>/, what)
  }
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
  for (const rel of ['scripts/grafana.mjs', 'scripts/lib/grafana.mjs', 'scripts/lib/grafana-drift.mjs', 'scripts/grafana-gpu.mjs', 'scripts/lib/grafana-gpu.mjs', 'grafana/docker-compose.yml', 'grafana/contract/records.v1.json']) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    copyFileSync(join(ROOT, rel), join(root, rel))
  }
  for (const rel of ['grafana/conf', 'grafana/dashboards']) cpSync(join(ROOT, rel), join(root, rel), { recursive: true })
  return { root, cli: join(root, 'scripts', 'grafana.mjs'), compose: join(root, 'grafana', 'docker-compose.yml') }
}

test('each service\'s sum covers the configs it reads, and no dashboard', () => {
  assert.equal(readerOf('grafana.ini'), 'grafana')
  assert.equal(readerOf('provisioning/datasources/datasources.yaml'), 'grafana')
  assert.equal(readerOf('loki.yaml'), 'loki')
  assert.equal(readerOf('otelcol.yaml'), 'otelcol')
  // the machine's figures: the collector's second config, read by it alone
  assert.equal(readerOf('otelcol-machine.yaml'), 'otelcol')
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
