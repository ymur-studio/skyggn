import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateRawSync } from 'node:zlib'

import {
  ALLOY, KEEP_DAYS, PORTS, SERVICES, VERSIONS, alloyPort, agreed, ago, anonymousRole, archiveName, checkArchive, commands, confFiles, confSums,
  config, durationDays, exportKeys, exportState, hideSecrets, holdsOurs, holdsSecret, keepDays, keepFlag, keptBy, layoutOf, portClash, ports,
  queueName, readerOf, readiness, readSaved, render, renderAll, savedText, settingsOff, settingsOn, size, templateVars, unzip,
  forwardQuestion, readContract, ownAccount, withoutAccount, accountOutOfStep, labelChangeLine, tokenFileRefusal, shareList, carried,
  helpCommands, dockerVerdict, managedEnv, managedLine, managedRead, managedOffLine, managedOtel, managedSaid, managedSettingsFile, managedTelemetryOff, NOT_SENDING, NOT_SENDING_APART, readApart, build, nativeSumsOf,
} from '../lib/grafana.mjs'
import { endpointOf, givenAs, grafanaSays, isGiven, readApart as modReadApart } from '../../hooks/export.ts'
import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')
const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-grafana-spec-'))
// The command in these specs never runs on the default ports, which are a person's own stack's,
// nor reads their config file.
const QUIET = quietOffset()
const QUIET_OTLP = 4318 + Number(QUIET)
const NO_CONFIG = join(tmpdir(), `skyggn-grafana-spec-${process.pid}-none.json`)
// a start that saves its way writes it here: the file goes when the spec ends
after(() => rmSync(NO_CONFIG, { force: true }))
// nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- the settings file ---

const KEYS = exportKeys(4318, { grafana: 3000 })
const OFF = exportKeys(4318, { grafana: 3000, details: true })

const LAYOUTS = {
  'two spaces': '{\n  "theme": "dark",\n  "env": {\n    "FOO": "1"\n  }\n}\n',
  'four spaces': '{\n    "theme": "dark",\n    "permissions": {\n        "allow": [\n            "Bash"\n        ]\n    }\n}\n',
  tabs: '{\n\t"model": "opus",\n\t"pluginConfigs": {\n\t\t"other": {\n\t\t\t"options": {}\n\t\t}\n\t}\n}\n',
  'one line': '{"theme":"dark","env":{"FOO":"1"}}',
  'no newline at the end': '{\n  "theme": "dark"\n}',
}

for (const [name, text] of Object.entries(LAYOUTS)) {
  test(`on then off leaves a file laid out with ${name} byte-identical`, () => {
    const on = settingsOn(text, KEYS)
    assert.equal(on.clashes.length, 0)
    assert.equal(on.changed.length, KEYS.length)
    assert.notEqual(on.text, text)
    assert.equal(layoutOf(on.text).indent, layoutOf(text).indent)
    assert.equal(on.text.endsWith('\n'), text.endsWith('\n'))
    const off = settingsOff(on.text, OFF)
    assert.equal(off.text, text)
  })
}

test('on keeps every other key and writes the whole block', () => {
  const text = LAYOUTS['two spaces']
  const data = JSON.parse(settingsOn(text, KEYS).text)
  assert.equal(data.theme, 'dark')
  assert.equal(data.env.FOO, '1')
  assert.deepEqual(Object.keys(data)[0], 'theme')
  assert.deepEqual(data.env, {
    FOO: '1',
    CLAUDE_CODE_ENABLE_TELEMETRY: '1',
    OTEL_METRICS_EXPORTER: 'otlp',
    OTEL_LOGS_EXPORTER: 'otlp',
    OTEL_TRACES_EXPORTER: 'otlp',
    CLAUDE_CODE_ENHANCED_TELEMETRY_BETA: '1',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/protobuf',
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
    OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: 'cumulative',
    OTEL_METRICS_INCLUDE_ENTRYPOINT: 'true',
    OTEL_METRIC_EXPORT_INTERVAL: '10000',
    OTEL_METRICS_INCLUDE_ACCOUNT_UUID: 'false',
  })
  assert.deepEqual(data.pluginConfigs, { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:4318', grafanaUrl: 'http://127.0.0.1:3000' } } })
})

test('an empty or missing file gets the block in a fresh object', () => {
  const out = settingsOn('', KEYS)
  assert.equal(JSON.parse(out.text).env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
  assert.ok(out.text.startsWith('{\n  "env"'))
  assert.equal(settingsOff(out.text, OFF).text, '{}\n')
})

test('--no-traces leaves out the two trace lines, --details adds the tool details', () => {
  const names = keys => keys.map(k => k.path.join('.'))
  const plain = names(exportKeys(4318, { grafana: 3000, traces: false }))
  assert.ok(!plain.includes('env.OTEL_TRACES_EXPORTER'))
  assert.ok(!plain.includes('env.CLAUDE_CODE_ENHANCED_TELEMETRY_BETA'))
  assert.equal(plain.length, KEYS.length - 2)
  const details = exportKeys(4318, { details: true })
  assert.deepEqual(details.find(k => k.path[1] === 'OTEL_LOG_TOOL_DETAILS')?.value, '1')
  assert.ok(!names(KEYS).includes('env.OTEL_LOG_TOOL_DETAILS'))
})

test('--claude-only and --skyggn-only write one half each', () => {
  const claude = exportKeys(4318, { skyggn: false })
  assert.ok(claude.every(k => k.path[0] === 'env'))
  const skyggn = exportKeys(4318, { grafana: 3000, claude: false })
  assert.deepEqual(skyggn, [
    { path: ['pluginConfigs', 'skyggn', 'options', 'otlpEndpoint'], value: 'http://127.0.0.1:4318' },
    { path: ['pluginConfigs', 'skyggn', 'options', 'grafanaUrl'], value: 'http://127.0.0.1:3000' },
  ])
  // Grafana's address is skyggn's half
  assert.ok(!exportKeys(4318, { grafana: 3000, skyggn: false }).some(k => k.path.at(-1) === 'grafanaUrl'))
  // off with one half leaves the other
  const both = settingsOn('{}\n', KEYS).text
  const left = JSON.parse(settingsOff(both, exportKeys(4318, { grafana: 3000, claude: false })).text)
  assert.equal(left.pluginConfigs, undefined)
  assert.equal(left.env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
})

test('a key that holds another value stops on with nothing changed', () => {
  const text = '{\n  "env": {\n    "OTEL_LOGS_EXPORTER": "console"\n  }\n}\n'
  const out = settingsOn(text, KEYS)
  assert.equal(out.text, text)
  assert.deepEqual(out.changed, [])
  assert.deepEqual(out.clashes, [{ name: 'env.OTEL_LOGS_EXPORTER', value: 'console' }])
})

test('a path through something that is not an object is a clash too', () => {
  const text = '{\n  "env": "nope"\n}\n'
  const out = settingsOn(text, KEYS)
  assert.equal(out.text, text)
  assert.ok(out.clashes.some(c => c.name.startsWith('env.')))
})

test('--force overwrites a clash and still names it', () => {
  const text = '{\n  "env": {\n    "OTEL_LOGS_EXPORTER": "console"\n  }\n}\n'
  const out = settingsOn(text, KEYS, { force: true })
  assert.deepEqual(out.clashes, [{ name: 'env.OTEL_LOGS_EXPORTER', value: 'console' }])
  assert.equal(JSON.parse(out.text).env.OTEL_LOGS_EXPORTER, 'otlp')
})

test('on twice changes nothing the second time', () => {
  const once = settingsOn('{}\n', KEYS).text
  const twice = settingsOn(once, KEYS)
  assert.equal(twice.text, once)
  assert.deepEqual(twice.changed, [])
})

test('off keeps a value someone changed, and names it', () => {
  const on = JSON.parse(settingsOn('{}\n', KEYS).text)
  on.env.OTEL_METRIC_EXPORT_INTERVAL = '60000'
  const out = settingsOff(JSON.stringify(on, null, 2) + '\n', OFF)
  assert.deepEqual(out.kept, [{ name: 'env.OTEL_METRIC_EXPORT_INTERVAL', value: '60000' }])
  assert.deepEqual(JSON.parse(out.text), { env: { OTEL_METRIC_EXPORT_INTERVAL: '60000' } })
})

test('off removes only the objects it emptied itself', () => {
  const text = '{\n  "env": {},\n  "pluginConfigs": {\n    "skyggn": {\n      "options": {\n        "otlpEndpoint": "http://127.0.0.1:4318"\n      }\n    }\n  }\n}\n'
  const out = settingsOff(text, OFF)
  assert.equal(out.text, '{\n  "env": {}\n}\n')
  // a sibling option keeps its objects
  const shared = '{\n  "pluginConfigs": {\n    "skyggn": {\n      "options": {\n        "otlpEndpoint": "http://127.0.0.1:4318",\n        "quietMinutes": 3\n      }\n    }\n  }\n}\n'
  assert.deepEqual(JSON.parse(settingsOff(shared, OFF).text), { pluginConfigs: { skyggn: { options: { quietMinutes: 3 } } } })
})

test('a file that is not valid JSON, or not an object, is refused', () => {
  assert.throws(() => settingsOn('{"env": ', KEYS, { file: 's.json' }), /s\.json is not valid JSON: nothing written/)
  assert.throws(() => settingsOff('{"env": ', OFF, { file: 's.json' }), /not valid JSON/)
  assert.throws(() => settingsOn('[1]', KEYS), /does not hold a JSON object/)
})

test('status reads whether each half is on, and whether it points at this stack', () => {
  assert.deepEqual(exportState('{}', 4318), { claude: 'off', skyggn: 'off', reports: 'off' })
  assert.deepEqual(exportState(settingsOn('{}', KEYS).text, 4318), { claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318', reports: 'off' })
  assert.match(exportState(settingsOn('{}', KEYS).text, 14318).claude, /not this stack/)
  const full = JSON.stringify({ pluginConfigs: { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:4318/v1/logs' } } } })
  assert.doesNotMatch(exportState(full, 4318).skyggn, /not this stack/)
})

test('status says skyggn sends where the mod sends, and where it does not, the not sending line /skyggn-grafana says', () => {
  const opts = o => JSON.stringify({ pluginConfigs: { skyggn: { options: o } } })
  const modSays = at => grafanaSays({ endpoint: '', given: givenAs(at), reports: false, grafana: '', sent: { ok: false, at: 0 }, sessionId: '' })
  assert.equal(NOT_SENDING, grafanaSays({ endpoint: '', given: true, reports: false, grafana: '', sent: { ok: false, at: 0 }, sessionId: '' }))
  assert.equal(NOT_SENDING_APART, grafanaSays({ endpoint: '', given: 'apart', reports: false, grafana: '', sent: { ok: false, at: 0 }, sessionId: '' }))
  // the mod's own address tests, with the forms a URL parser reads otherwise than the text: a backslash, a
  // user, the forms of 127.0.0.1 and [::1], a dot after localhost, a port past the last, a password holding a /,
  // a \ or both a \ and an @, an @ in the path; each host under each scheme and with each ending, so the two can
  // never disagree on a form one of them reads apart
  const schemes = ['http://', 'https://', 'HTTP://', 'ftp://', '']
  const hosts = ['127.0.0.1', 'localhost', 'LOCALHOST', '[::1]', '127.1', '0x7f.1', '0177.0.0.1', '2130706433', '0x7f000001', '127.0.0.2', '127.255.255.254', '127.0.0.1.', 'localhost.',
    '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', '[::2]', '0.0.0.0', 'otel.example.com', '127.0.0.1.example.com', '%6c%6fcalhost', 'evil.example\\@127.0.0.1', 'evil.example@127.0.0.1', '127.0.0.1@evil.example',
    '127.0.0.1\\@evil.example', 'u:p@localhost', 'user\\:pass@otel.example.com', '@127.0.0.1', 'a@', '', '[::1', '127.0.0.1%2f@otel.example.com',
    'u:pw9@127.0.0.1', 'u:pw9@otel.example.com', 'u:pw9/x@127.0.0.1', 'u:12/pw9@otel.example.com', 'u:pw9\\x@127.0.0.1', 'u\\:pw9@x@otel.example.com', 'u:pw9%2Fx%5Cy%40z@otel.example.com']
  const endings = ['', ':4318', '/v1/logs', ':4318/', ':4318/v1/logs/', '/x\\y', ':99999', ':', '?x=1', '#x', ' :4318', '/a@b']
  const given = [...schemes.flatMap(s => hosts.flatMap(h => endings.map(e => s + h + e))), ' http://127.0.0.1:4318 ', 'http://127.0.0.1:4318\n'].filter(at => at.trim())
  for (const at of given) {
    const st = exportState(opts({ otlpEndpoint: at, otlpReports: true }), 4318)
    if (endpointOf(at)) {
      assert.match(st.skyggn, /^on, to /, at)
      assert.equal(st.reports, 'on', at)
    } else {
      // the same words as the mod's, and why where a reader and a URL parser read the address apart
      assert.equal(st.skyggn, modSays(at), at)
      assert.equal(st.skyggn, readApart(at) ? NOT_SENDING_APART : NOT_SENDING, at)
      assert.equal(st.reports, 'off (otlpReports is set, but skyggn sends nothing)', at)
    }
    assert.equal(readApart(at), modReadApart(at), at)
    // no password is printed, whatever the form
    assert.ok(!st.skyggn.includes('pw9'), at)
  }
  // an address holding a backslash, or an @ after its first /, never counts
  for (const at of given.filter(at => at.includes('\\') || /^\s*\w+:\/\/[^/]*\/.*@/.test(at))) assert.equal(endpointOf(at), '', at)
  assert.ok(given.some(at => at.includes('pw9') && endpointOf(at)))
  assert.ok(given.some(at => endpointOf(at)) && given.some(at => !endpointOf(at)))
  assert.ok(given.some(at => readApart(at)) && given.some(at => !endpointOf(at) && !readApart(at)))
  // an option of blanks alone is empty, as the mod reads it
  for (const at of ['', '   ', ' \t\n']) {
    assert.deepEqual(exportState(opts({ otlpEndpoint: at, otlpReports: true }), 4318), { claude: 'off', skyggn: 'off', reports: 'off (otlpReports is set, but no otlpEndpoint)' }, JSON.stringify(at))
    assert.equal(grafanaSays({ endpoint: endpointOf(at), given: isGiven(at), reports: false, grafana: '', sent: { ok: false, at: 0 }, sessionId: '' }), 'not sending: otlpEndpoint is empty')
  }
})

// The command itself, on a throwaway file and data folder: nothing here reaches the network.
function cli(args, env = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, ...env }) })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

test('the command backs the file up before each on, writes it whole, and on then off restores it', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'settings.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: join(dir, 'unused.json') }
    const original = LAYOUTS['four spaces']
    writeFileSync(file, original, { mode: 0o640 })
    const on = cli(['on', '--settings', file], env)
    assert.equal(on.code, 0, on.err)
    assert.ok(on.out.includes(`+ env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:${QUIET_OTLP}"`), on.out)
    assert.ok(lines(on.out).includes('Claude Code reads these settings when a session starts; a running session may take some of them at once.'), on.out)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), original)
    assert.equal(statSync(file).mode & 0o777, 0o640)
    assert.ok(!existsSync(join(dir, 'unused.json')))
    // off never touches the copy
    writeFileSync(`${file}.before-skyggn-grafana`, 'marked')
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    assert.equal(readFileSync(file, 'utf8'), original)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), 'marked')
    // off took every key of this command's out: the next on copies the file as it is now
    const changed = '{\n    "changed": true\n}\n'
    writeFileSync(file, changed)
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), changed)
    // an on that writes nothing copies nothing
    writeFileSync(`${file}.before-skyggn-grafana`, 'marked')
    assert.match(cli(['on', '--settings', file], env).out, /already on/)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), 'marked')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on names a managed settings file that sets an OTEL_ key, reads it and never writes it, and says nothing of one without', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'settings.json')
    const managed = join(dir, 'managed settings.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_MANAGED_SETTINGS: managed }
    const text = `${JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up.example', OTEL_LOGS_EXPORTER: 'otlp', OTHER: '1' } }, null, 2)}\n`
    writeFileSync(managed, text, { mode: 0o444 })
    const line = `${managed} sets OTEL_EXPORTER_OTLP_ENDPOINT and OTEL_LOGS_EXPORTER: Claude Code's managed settings win over yours, as its documentation says, so Claude Code's own export takes these from there, not from the env keys on writes, and removes the developer-set keys that conflict with OTEL_EXPORTER_OTLP_ENDPOINT, by Claude Code's rules; skyggn's own records (the mod's otlpEndpoint) still go as on writes them`
    const on = cli(['on'], env)
    assert.equal(on.code, 0, on.err)
    assert.ok(lines(on.out).includes(line), on.out)
    // already on: said again
    assert.ok(lines(cli(['on'], env).out).includes(line))
    assert.equal(readFileSync(managed, 'utf8'), text)
    assert.equal(statSync(managed).mode & 0o777, 0o444)
    assert.equal(managedLine(managed, ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_LOGS_EXPORTER']), line)
    // a drop-in of the managed-settings.d folder beside it wins over the file for a key both set
    const drop = join(dir, 'managed-settings.d', '10-otel.json')
    mkdirSync(dirname(drop))
    writeFileSync(drop, JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up-drop.example' } }))
    const both = managedLine([drop, managed], ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_LOGS_EXPORTER'])
    assert.ok(lines(cli(['on'], env).out).includes(both))
    rmSync(dirname(drop), { recursive: true })
    // no OTEL_ key, no file: nothing said
    for (const t of [JSON.stringify({ env: { OTHER: '1' } }), null]) {
      rmSync(managed, { force: true })
      if (t !== null) writeFileSync(managed, t)
      cli(['off'], env)
      const r = cli(['on'], env)
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings/, String(t))
    }
    // text that is not a JSON object: named, as Claude Code refuses to start with it, and nothing
    // else of it said; empty or whitespace alone counts as an object with nothing in it
    for (const t of ['{"env": ', '[]', 'null', '"text"']) {
      writeFileSync(managed, t)
      cli(['off'], env)
      const r = cli(['on'], env)
      assert.equal(r.code, 0, r.err)
      assert.deepEqual(lines(r.out).filter(l => l.includes('managed settings')), [`${managed} is not a JSON object: Claude Code refuses to start while it is there`], t)
    }
    for (const t of ['', ' \n\t\r\n']) {
      writeFileSync(managed, t)
      cli(['off'], env)
      const r = cli(['on'], env)
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings|JSON object|refuses to start/, JSON.stringify(t))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the managed settings file is Claude Code\'s for Linux and macOS, another named by SKYGGN_GRAFANA_MANAGED_SETTINGS, and its OTEL_ keys read from env, with the managed-settings.d folder beside it', () => {
  assert.equal(managedSettingsFile('linux', {}), '/etc/claude-code/managed-settings.json')
  assert.equal(managedSettingsFile('darwin', {}), '/Library/Application Support/ClaudeCode/managed-settings.json')
  assert.equal(managedSettingsFile('win32', {}), null)
  assert.equal(managedSettingsFile('linux', { SKYGGN_GRAFANA_MANAGED_SETTINGS: '/s/m.json' }), '/s/m.json')
  assert.equal(managedSettingsFile('linux', { SKYGGN_GRAFANA_MANAGED_SETTINGS: '' }), '/etc/claude-code/managed-settings.json')
  // files in memory: `read` throws for one that is not there, `list` for a folder that is not
  const at = files => ({
    read: f => { if (!(f in files)) throw new Error('ENOENT'); return files[f] },
    list: d => { const names = Object.keys(files).filter(f => dirname(f) === d).map(f => f.slice(d.length + 1)); if (!names.length) throw new Error('ENOENT'); return names },
  })
  const envOf = files => managedEnv('/s/m.json', at(files))
  assert.deepEqual(managedOtel(envOf({ '/s/m.json': JSON.stringify({ env: { OTEL_B: '1', OTEL_A: '', X: '1' } }) })), ['OTEL_A', 'OTEL_B'])
  for (const t of ['', '{', '[]', 'null', '{"env": []}', '{"env": "OTEL_A"}', '{"otel": {"OTEL_A": 1}}']) assert.deepEqual(managedOtel(envOf({ '/s/m.json': t })), [], t)
  assert.deepEqual(envOf({}), {})
  // text that is not a JSON object is named; an object without an env block, or with one that is
  // not an object, is read and gives nothing; empty or whitespace alone counts as an object with
  // nothing in it, as Claude Code counts an empty file; a file that is not there is not named
  for (const t of ['{', '[]', 'null', '1', '"x"', ' [] ', '\n{\n']) assert.deepEqual(managedRead('/s/m.json', at({ '/s/m.json': t })).unread, ['/s/m.json'], t)
  for (const t of ['{}', '{"env": []}', '{"env": "OTEL_A"}', '', ' ', '\n', ' \t\r\n ']) assert.deepEqual(managedRead('/s/m.json', at({ '/s/m.json': t })), { env: {}, unread: [] }, JSON.stringify(t))
  assert.deepEqual(managedRead('/s/m.json', at({ '/s/m.json': '', '/s/managed-settings.d/10-a.json': '\n' })), { env: {}, unread: [] })
  assert.deepEqual(managedRead('/s/m.json', at({})), { env: {}, unread: [] })
  assert.equal(managedSaid({}, ['/s/m.json']), '/s/m.json is not a JSON object: Claude Code refuses to start while it is there')
  assert.equal(managedSaid({}, ['/a.json', '/b.json']), '/a.json and /b.json are not JSON objects: Claude Code refuses to start while they are there')
  assert.equal(managedSaid({ OTEL_A: { value: 'a', file: '/a.json' } }, ['/b.json']), `${managedLine('/a.json', ['OTEL_A'])}; /b.json is not a JSON object: Claude Code refuses to start while it is there`)
  // telemetry off, with a file that is not an object: the off line, then the line that names it
  assert.equal(managedSaid({ CLAUDE_CODE_ENABLE_TELEMETRY: { value: '0', file: '/a.json' }, OTEL_A: { value: 'a', file: '/a.json' } }, ['/d/50-b.json']), `${managedOffLine('/a.json')}; /d/50-b.json is not a JSON object: Claude Code refuses to start while it is there`)
  // the folder beside the file: its *.json after the file, in alphabetical order, each variable from
  // the last that sets it; a hidden file, another name, a file that is not JSON and one in a folder
  // within it are not read
  const d = '/s/managed-settings.d'
  const merged = envOf({
    '/s/m.json': JSON.stringify({ env: { OTEL_A: 'file', CLAUDE_CODE_ENABLE_TELEMETRY: '1' } }),
    [`${d}/20-b.json`]: JSON.stringify({ env: { OTEL_A: 'b', OTEL_B: 'b' } }),
    [`${d}/10-a.json`]: JSON.stringify({ env: { OTEL_A: 'a', CLAUDE_CODE_ENABLE_TELEMETRY: 'off' } }),
    [`${d}/.30-hidden.json`]: JSON.stringify({ env: { OTEL_C: 'hidden' } }),
    [`${d}/40-c.json.bak`]: JSON.stringify({ env: { OTEL_D: 'bak' } }),
    [`${d}/50-broken.json`]: '{"env": ',
  })
  assert.deepEqual(merged, { OTEL_A: { value: 'b', file: `${d}/20-b.json` }, CLAUDE_CODE_ENABLE_TELEMETRY: { value: 'off', file: `${d}/10-a.json` }, OTEL_B: { value: 'b', file: `${d}/20-b.json` } })
  assert.deepEqual(managedRead('/s/m.json', at({ '/s/m.json': '{}', [`${d}/50-broken.json`]: '{"env": ' })).unread, [`${d}/50-broken.json`])
  assert.equal(managedSaid(merged), managedOffLine(`${d}/10-a.json`))
  // the folder alone, with no file beside it
  assert.equal(managedSaid(envOf({ [`${d}/10-a.json`]: JSON.stringify({ env: { OTEL_A: 'a' } }) })), managedLine(`${d}/10-a.json`, ['OTEL_A']))
  // keys from two files name both, in the keys' order
  assert.equal(managedSaid(envOf({ '/s/m.json': JSON.stringify({ env: { OTEL_B: '1' } }), [`${d}/10-a.json`]: JSON.stringify({ env: { OTEL_A: 'a' } }) })), managedLine([`${d}/10-a.json`, '/s/m.json'], ['OTEL_A', 'OTEL_B']))
  assert.equal(managedSaid(envOf({ '/s/m.json': JSON.stringify({ env: { X: '1' } }) })), null)
  assert.match(managedLine('/m.json', ['OTEL_A']), /^\/m\.json sets OTEL_A: .+ takes this from there, /)
  assert.match(managedLine('/m.json', ['OTEL_A', 'OTEL_B', 'OTEL_C']), /^\/m\.json sets OTEL_A, OTEL_B and OTEL_C: .+ takes these from there, /)
  assert.match(managedLine(['/a.json', '/m.json'], ['OTEL_A', 'OTEL_B']), /^\/a\.json and \/m\.json set OTEL_A and OTEL_B: /)
  // what a managed key removes, by Claude Code's monitoring page: the generic endpoint, the generic
  // protocol and a credential key, generic or one signal's own, remove the developer-set keys that
  // conflict with them; for an exporter selector, a signal's own endpoint or protocol, or the
  // temporality preference the page gives no such removal (beyond detailed beta tracing's
  // BETA_TRACING_ENDPOINT, which the line leaves out), so a line of those alone says none; with both kinds
  // the removal names the keys it is about
  const removal = them => `, and removes the developer-set keys that conflict with ${them}, by Claude Code's rules; `
  for (const key of ['ENDPOINT', 'PROTOCOL', 'HEADERS', 'CLIENT_KEY', 'CLIENT_CERTIFICATE', 'METRICS_HEADERS', 'LOGS_CLIENT_KEY', 'TRACES_CLIENT_CERTIFICATE']) {
    assert.ok(managedLine('/m.json', [`OTEL_EXPORTER_OTLP_${key}`]).includes(`not from the env keys on writes${removal('it')}`), key)
  }
  assert.ok(managedLine('/m.json', ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_HEADERS']).includes(`not from the env keys on writes${removal('them')}`))
  assert.ok(managedLine('/m.json', ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_LOGS_PROTOCOL']).includes(`not from the env keys on writes${removal('OTEL_EXPORTER_OTLP_ENDPOINT')}`))
  // the three keys on writes: the protocol and the endpoint, not the temporality preference
  assert.ok(managedLine('/m.json', ['OTEL_EXPORTER_OTLP_PROTOCOL', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE']).includes(removal('OTEL_EXPORTER_OTLP_PROTOCOL and OTEL_EXPORTER_OTLP_ENDPOINT')))
  for (const keys of [['OTEL_LOGS_EXPORTER'], ['OTEL_LOGS_EXPORTER', 'OTEL_METRICS_EXPORTER', 'OTEL_TRACES_EXPORTER'], ['OTEL_METRIC_EXPORT_INTERVAL'], ['OTEL_EXPORTER_OTLP'], ['OTEL_EXPORTER_OTLPX_ENDPOINT'],
    ['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE'], ['OTEL_EXPORTER_OTLP_METRICS_ENDPOINT'], ['OTEL_EXPORTER_OTLP_LOGS_ENDPOINT'], ['OTEL_EXPORTER_OTLP_TRACES_PROTOCOL'], ['OTEL_EXPORTER_OTLP_HEADERSX'], ['OTEL_EXPORTER_OTLP_CERTIFICATE']]) {
    const line = managedLine('/m.json', keys)
    assert.ok(line.includes('not from the env keys on writes; skyggn\'s own records'), keys.join())
    assert.doesNotMatch(line, /removes|conflict/, keys.join())
  }
  const mixed = managedLine(['/a.json', '/m.json'], ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_HEADERS', 'OTEL_LOGS_EXPORTER', 'OTEL_METRICS_EXPORTER'])
  assert.ok(mixed.includes(`not from the env keys on writes${removal('OTEL_EXPORTER_OTLP_ENDPOINT and OTEL_EXPORTER_OTLP_HEADERS')}`), mixed)
  assert.ok(managedLine('/m.json', ['OTEL_EXPORTER_OTLP_PROTOCOL', 'OTEL_LOGS_EXPORTER']).includes(removal('OTEL_EXPORTER_OTLP_PROTOCOL')))
  assert.equal(managedSaid({ OTEL_LOGS_EXPORTER: { value: 'otlp', file: '/m.json' } }), managedLine('/m.json', ['OTEL_LOGS_EXPORTER']))
  assert.doesNotMatch(managedSaid({ OTEL_LOGS_EXPORTER: { value: 'otlp', file: '/m.json' } }), /removes/)
})

test('the command reads SKYGGN_GRAFANA_SETTINGS and the offset for the address', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const r = cli(['on', '--skyggn-only'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_OFFSET: '10000' })
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { pluginConfigs: { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:14318', grafanaUrl: 'http://127.0.0.1:13000' } } } })
    // skyggn's half alone writes no export settings: the closing line says when the mod reads its own
    assert.equal(lines(r.out).at(-1), 'skyggn reads these when it is next loaded: /reload-plugins in a running thread.')
    assert.doesNotMatch(r.out, /\bexport\b/)
    const off = cli(['off', '--skyggn-only'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_OFFSET: '10000' })
    assert.equal(lines(off.out).at(-1), 'skyggn reads these when it is next loaded: /reload-plugins in a running thread.')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on writes Grafana\'s address as skyggn\'s grafanaUrl, shown like the rest; off takes it out only while it holds that', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file }
    const url = `http://127.0.0.1:${3000 + Number(QUIET)}`
    const on = cli(['on'], env)
    assert.equal(on.code, 0, on.err)
    assert.ok(on.out.split('\n').includes(`  + pluginConfigs.skyggn.options.grafanaUrl = "${url}"`), on.out)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pluginConfigs.skyggn.options.grafanaUrl, url)
    const off = cli(['off'], env)
    assert.ok(off.out.split('\n').includes('  - pluginConfigs.skyggn.options.grafanaUrl'), off.out)
    assert.ok(!existsSync(file))
    // not Claude Code's half
    assert.equal(cli(['on', '--claude-only'], env).code, 0)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pluginConfigs, undefined)
    assert.equal(cli(['off'], env).code, 0)
    // an address the person changed afterwards is theirs
    assert.equal(cli(['on'], env).code, 0)
    const data = JSON.parse(readFileSync(file, 'utf8'))
    data.pluginConfigs.skyggn.options.grafanaUrl = 'https://grafana.example'
    writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
    const kept = cli(['off'], env)
    assert.ok(kept.out.split('\n').includes('  kept pluginConfigs.skyggn.options.grafanaUrl = "https://grafana.example" (not the value on writes)'), kept.out)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { pluginConfigs: { skyggn: { options: { grafanaUrl: 'https://grafana.example' } } } })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the command stops with one line on a clash, on invalid JSON, and on a bad setting', () => {
  const dir = scratch()
  try {
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const clash = join(dir, 'clash.json')
    const text = '{"env":{"OTEL_EXPORTER_OTLP_ENDPOINT":"http://elsewhere:4318"}}'
    writeFileSync(clash, text)
    const r = cli(['on', '--settings', clash], env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim().split('\n').length, 1)
    assert.match(r.err, /env\.OTEL_EXPORTER_OTLP_ENDPOINT already holds "http:\/\/elsewhere:4318": nothing changed/)
    assert.equal(readFileSync(clash, 'utf8'), text)
    assert.ok(!existsSync(`${clash}.before-skyggn-grafana`))
    assert.equal(cli(['on', '--settings', clash, '--force'], env).code, 0)
    assert.equal(JSON.parse(readFileSync(clash, 'utf8')).env.OTEL_EXPORTER_OTLP_ENDPOINT, `http://127.0.0.1:${QUIET_OTLP}`)

    const bad = join(dir, 'bad.json')
    writeFileSync(bad, '{bad')
    const b = cli(['off', '--settings', bad], env)
    assert.equal(b.code, 1)
    assert.equal(b.err.trim(), `${bad} is not valid JSON: nothing written`)
    assert.equal(readFileSync(bad, 'utf8'), '{bad')

    const o = cli(['status'], { ...env, SKYGGN_GRAFANA_OFFSET: 'lots' })
    assert.equal(o.code, 1)
    assert.equal(o.err.trim(), 'SKYGGN_GRAFANA_OFFSET must be a whole number, not "lots"')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reset without --yes deletes nothing, and never a folder that is not the stack\'s', () => {
  const dir = scratch()
  try {
    writeFileSync(join(dir, 'precious.txt'), 'keep')
    const r = cli(['reset', '--yes'], { SKYGGN_GRAFANA_DATA: dir, SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 1)
    assert.match(r.err, /does not look like this stack's data: nothing deleted/)
    assert.ok(existsSync(join(dir, 'precious.txt')))
    writeFileSync(join(dir, '.skyggn-grafana'), '')
    mkdirSync(join(dir, 'loki'))
    const dry = cli(['reset'], { SKYGGN_GRAFANA_DATA: dir, SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(dry.code, 0)
    assert.match(dry.out, /would stop the stack and delete in .*: loki \(.*\); kept: precious\.txt; add --yes/)
    assert.ok(existsSync(join(dir, 'precious.txt')))
    assert.ok(existsSync(join(dir, 'loki')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('help lists every command', () => {
  const r = cli([])
  assert.equal(r.code, 0)
  for (const what of ['setup', 'start', 'stop', 'up', 'down', 'status', 'doctor', 'on | off', 'sample', 'reset --yes']) assert.match(r.out, new RegExp(`^  ${what.replace('|', '\\|')} `, 'm'))
  // stop is start's undo, and stands beside it
  const rows = r.out.split('\n').filter(l => /^ {2}\S/.test(l))
  assert.equal(rows[rows.findIndex(l => l.startsWith('  start ')) + 1].split(/\s+/)[1], 'stop')
  const bad = cli(['launch'])
  assert.equal(bad.code, 1)
  assert.equal(bad.err.trim(), 'no command "launch": node scripts/grafana.mjs help')
  // the made-up session is a sample, the pane's fake agents a demo: the command has one name
  assert.doesNotMatch(r.out, /\bdemo\b/)
  assert.equal(cli(['demo']).err.trim(), 'no command "demo": node scripts/grafana.mjs help')
  // export is Claude Code's word, sending skyggn's: on and start turn on both, off and stop both off
  assert.match(r.out, /^ {2}on \| off {6}Claude Code's export and skyggn's sending to the stack, on or off, in ~\/\.claude\/settings\.json$/m)
  assert.match(r.out, /^ {2}start {9}the first run: start the stack, then turn the export and sending on, asking first$/m)
  assert.match(r.out, /^ {2}stop {10}undo start: turn the export and sending off, then stop the stack; the data stays$/m)
  assert.doesNotMatch(r.out, /turn sending/)
  // what a remote is sent is a list of groups the person picks: the help names no other choice
  assert.ok(r.out.includes('\n  share         what a remote is sent: share alone shows it, share <groups> [--yes] sets it, share none sends nothing\n'))
  assert.ok(r.out.includes('--share <groups>  what a remote is sent: group names joined by commas, or none (nothing unless set, then remembered)'))
  assert.ok(r.out.endsWith('asking first: nothing until share or\n--share picks groups, never identity or words\n'))
})

// --- ports ---

test('the ports are their defaults with no offset', () => {
  assert.deepEqual(ports({}), {
    grafana: 3000, otlpGrpc: 4317, otlpHttp: 4318, prometheus: 9090, loki: 3100,
    lokiGrpc: 9096, tempo: 3200, tempoGrpc: 9097, tempoOtlp: 4417, tempoMemberlist: 7946,
  })
})

test('the offset moves every port, and one variable moves one port alone', () => {
  const moved = ports({ SKYGGN_GRAFANA_OFFSET: '10000' })
  for (const p of PORTS) assert.equal(moved[p.key], p.base + 10000)
  const one = ports({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_LOKI_PORT: '3999' })
  assert.equal(one.loki, 3999)
  assert.equal(one.grafana, 13000)
  assert.equal(ports({ SKYGGN_GRAFANA_PORT: '3001' }).grafana, 3001)
  // every port has its own variable, and every service has a port
  assert.equal(new Set(PORTS.map(p => p.env)).size, PORTS.length)
  assert.deepEqual([...new Set(PORTS.map(p => p.service))].sort(), [...SERVICES].sort())
})

test('a bad offset or port is refused with the variable named', () => {
  assert.throws(() => ports({ SKYGGN_GRAFANA_OFFSET: '-1' }), /SKYGGN_GRAFANA_OFFSET must be a whole number/)
  assert.throws(() => ports({ SKYGGN_GRAFANA_OFFSET: '60001' }), /between 0 and 60000/)
  assert.throws(() => ports({ SKYGGN_GRAFANA_OFFSET: '58000' }), /past port 65535/)
  assert.throws(() => ports({ SKYGGN_GRAFANA_TEMPO_PORT: '70000' }), /SKYGGN_GRAFANA_TEMPO_PORT must be between 1 and 65535/)
  assert.throws(() => ports({ SKYGGN_GRAFANA_LOKI_PORT: '3000' }), /port 3000 is given to both grafana and loki/)
})

test('the folders and retention come from the environment, with defaults under home', () => {
  const d = config({}, '/home/x')
  assert.equal(d.cache, '/home/x/.cache/skyggn/grafana')
  assert.equal(d.data, '/home/x/.local/share/skyggn/grafana')
  assert.equal(d.settings, '/home/x/.claude/settings.json')
  assert.equal(d.retentionDays, 7)
  assert.equal(d.configFile, '/home/x/.config/skyggn/grafana.json')
  assert.equal(config({ XDG_CONFIG_HOME: '/xdg' }, '/home/x').configFile, '/xdg/skyggn/grafana.json')
  const e = config({ SKYGGN_GRAFANA_CACHE: '/c', SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_SETTINGS: '/s.json', SKYGGN_GRAFANA_RETENTION_DAYS: '30', SKYGGN_GRAFANA_CONFIG: '/g.json', XDG_CONFIG_HOME: '/xdg' }, '/home/x')
  assert.deepEqual([e.cache, e.data, e.settings, e.retentionDays, e.configFile], ['/c', '/d', '/s.json', 30, '/g.json'])
})

// --- versions and archives ---

test('every pinned build has a URL, a 64-hex sum, a size and a program', () => {
  assert.deepEqual(VERSIONS.map(v => v.service), SERVICES)
  for (const v of VERSIONS) {
    assert.match(v.url, /^https:\/\/(github\.com|dl\.grafana\.com)\/.+\.(tar\.gz|zip)$/, v.id)
    assert.match(v.sha256, /^[0-9a-f]{64}$/, v.id)
    assert.ok(v.size > 1e6, v.id)
    assert.ok(v.bin && v.id, v.id)
    assert.ok(v.url.includes(v.id.replace(/^otelcol-otlp-/, '').replace(/^\w+-/, '')), `${v.id} names its version in the URL`)
  }
  assert.equal(new Set(VERSIONS.map(archiveName)).size, VERSIONS.length)
})

test('an archive whose sum does not match is refused, naming the file', async () => {
  const dir = scratch()
  try {
    const file = join(dir, 'tiny.tar.gz')
    writeFileSync(file, 'not what was pinned')
    const right = createHash('sha256').update('not what was pinned').digest('hex')
    await checkArchive(file, right)
    await assert.rejects(checkArchive(file, '0'.repeat(64)), err => err.message.startsWith(`${file} does not match its pinned sha256`))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A zip of the given entries, stored or deflated, as the zip format lays them out.
function zipOf(entries) {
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

test('a zip unpacks with Node alone, keeping a program runnable', () => {
  const dir = scratch()
  try {
    const big = Buffer.from('loki '.repeat(1000))
    writeFileSync(join(dir, 'a.zip'), zipOf([
      { name: 'loki-linux-amd64', data: big, deflate: true, mode: 0o755 },
      { name: 'docs/readme.txt', data: Buffer.from('hi') },
    ]))
    unzip(join(dir, 'a.zip'), join(dir, 'out'))
    assert.deepEqual(readFileSync(join(dir, 'out', 'loki-linux-amd64')), big)
    assert.equal(statSync(join(dir, 'out', 'loki-linux-amd64')).mode & 0o777, 0o755)
    assert.equal(readFileSync(join(dir, 'out', 'docs', 'readme.txt'), 'utf8'), 'hi')
    writeFileSync(join(dir, 'b.zip'), zipOf([{ name: '../escape', data: Buffer.from('x') }]))
    assert.throws(() => unzip(join(dir, 'b.zip'), join(dir, 'out2')), /points outside/)
    assert.ok(!existsSync(join(dir, 'escape')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- configs ---

test('render fills both spellings, leaves Grafana\'s own escape, and refuses an unknown name', () => {
  assert.equal(render('a ${X} b ${env:X} c $${__value.raw}', { X: '1' }), 'a 1 b 1 c $${__value.raw}')
  assert.equal(render('$${X} ${X}', { X: '1' }), '$${X} 1')
  assert.throws(() => render('${NOPE}', {}), /no value for \$\{NOPE\}/)
})

test('the rendered configs name the offset ports, the data folder and the retention', () => {
  const cfg = config({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_DATA: '/data/here', SKYGGN_GRAFANA_RETENTION_DAYS: '7' }, '/home/x')
  const files = Object.fromEntries(renderAll(ROOT, templateVars(cfg, ROOT)))
  assert.deepEqual(Object.keys(files).sort(), [
    'grafana.ini', 'loki.yaml', 'otelcol-machine.yaml', 'otelcol.yaml', 'prometheus.yml',
    'provisioning/alerting/.keep', 'provisioning/dashboards/dashboards.yaml', 'provisioning/datasources/datasources.yaml',
    'provisioning/plugins/.keep', 'tempo.yaml',
  ])
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text.replace(/\$\$\{/g, ''), /\$\{/, `${name} still holds a \${...}`)
    // everything binds the loopback address
    assert.doesNotMatch(text, /0\.0\.0\.0/, name)
  }
  const has = (name, ...bits) => bits.forEach(bit => assert.ok(files[name].includes(bit), `${name} lacks ${bit}`))
  has('otelcol.yaml', '127.0.0.1:14317', '127.0.0.1:14318', 'http://127.0.0.1:19090/api/v1/otlp', 'http://127.0.0.1:13100/otlp', '127.0.0.1:14417')
  has('loki.yaml', 'http_listen_port: 13100', 'grpc_listen_port: 19096', '/data/here/loki', 'retention_period: 168h', 'attributes: [event.name]')
  has('tempo.yaml', 'http_listen_port: 13200', 'grpc_listen_port: 19097', '127.0.0.1:14417', 'bind_port: 17946', '/data/here/tempo/wal', 'block_retention: 168h')
  has('provisioning/datasources/datasources.yaml', 'http://127.0.0.1:19090', 'http://127.0.0.1:13100', 'http://127.0.0.1:13200',
    'uid: skyggn-prometheus', 'uid: skyggn-loki', 'uid: skyggn-tempo', "url: '$${__value.raw}'", 'tracesToLogsV2')
  has('provisioning/dashboards/dashboards.yaml', `path: ${join(ROOT, 'grafana', 'dashboards')}`, 'folder: skyggn')
  has('prometheus.yml', '- service.name', '- service.version', '- session.id')
  has('grafana.ini', '[auth.anonymous]\nenabled = true', 'reporting_enabled = false', 'check_for_updates = false', 'preinstall_disabled = true', 'disable_login_form = true')
})

test('Grafana publishes no snapshot outside this machine and offers no migration to Grafana Cloud, natively and under Docker', () => {
  // the file compose mounts, and the one the native stack renders from it
  const rendered = Object.fromEntries(renderAll(ROOT, templateVars(config({}, '/home/x'), ROOT)))['grafana.ini']
  for (const ini of [readFileSync(join(ROOT, 'grafana', 'conf', 'grafana.ini'), 'utf8'), rendered]) {
    assert.match(ini, /^\[snapshots\]\n(?:#[^\n]*\n)*external_enabled = false$/m)
    assert.match(ini, /^\[cloud_migration\]\n(?:#[^\n]*\n)*enabled = false$/m)
    // each key once, so no later line turns it on again
    assert.equal(ini.match(/^\[snapshots\]$/gm)?.length, 1)
    assert.equal(ini.match(/^\[cloud_migration\]$/gm)?.length, 1)
    assert.equal(ini.match(/^external_enabled\b/gm)?.length, 1)
  }
  assert.match(readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8'), /- \.\/conf\/grafana\.ini:\/etc\/grafana\/grafana\.ini:ro$/m)
})

test('each service starts with the offset ports, the rendered configs and the data folder', () => {
  const cfg = config({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_DATA: '/d' }, '/home/x')
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  const c = commands(cfg, bins, '/d/conf')
  assert.equal(c.prometheus.bin, '/c/prometheus/prometheus')
  assert.ok(c.prometheus.args.includes('--web.listen-address=127.0.0.1:19090'))
  assert.ok(c.prometheus.args.includes('--web.enable-otlp-receiver'))
  assert.ok(c.prometheus.args.includes('--enable-feature=created-timestamp-zero-ingestion'))
  assert.ok(c.prometheus.args.includes('--storage.tsdb.retention.time=7d'))
  assert.ok(c.prometheus.args.includes('--storage.tsdb.path=/d/prometheus'))
  assert.deepEqual(c.loki.args, ['-config.file=/d/conf/loki.yaml'])
  assert.equal(c.otelcol.bin, '/c/otelcol/otelcol')
  assert.equal(c.grafana.bin, '/c/grafana/bin/grafana')
  assert.equal(c.grafana.env.GF_SERVER_HTTP_PORT, '13000')
  assert.equal(c.grafana.env.GF_SERVER_HTTP_ADDR, '127.0.0.1')
  assert.equal(c.grafana.env.GF_PATHS_PROVISIONING, '/d/conf/provisioning')
  assert.equal(readiness('otelcol', cfg.ports).url, 'http://127.0.0.1:14318/v1/logs')
  assert.equal(readiness('loki', cfg.ports).url, 'http://127.0.0.1:13100/ready')
})

test('docker-compose mounts the same configs and publishes every port on 127.0.0.1 only', () => {
  const compose = readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8')
  const mounts = [...compose.matchAll(/- \.\/([\w./-]+):/g)].map(m => m[1])
  assert.ok(mounts.length >= 6)
  for (const m of mounts.filter(m => m.startsWith('conf/'))) assert.ok(existsSync(join(ROOT, 'grafana', m)), m)
  const published = [...compose.matchAll(/"([^"]*:\d+)"/g)].map(m => m[1]).filter(p => p.includes('${'))
  assert.ok(published.length >= 6)
  for (const p of published) {
    const [, name, base, inside] = /^127\.0\.0\.1:\$\{(SKYGGN_GRAFANA_\w+):-(\d+)\}:(\d+)$/.exec(p) ?? []
    // each moves with the command's own variable for that port, from the same default
    const port = PORTS.find(q => q.env === name)
    assert.ok(port, p)
    assert.equal(Number(base), port.base, p)
    assert.equal(Number(inside), port.base, p)
  }
  for (const v of VERSIONS) assert.ok(compose.includes(v.id.replace(/^.*-(?=\d)/, '')), `${v.service} at its pinned version`)
  // every variable a template names is set for the containers
  const names = new Set([...readTemplates().matchAll(/\$\{(?:env:)?(SKYGGN_[A-Z_]+)\}/g)].map(m => m[1]))
  for (const n of names) assert.ok(compose.includes(`${n}:`), `compose sets ${n}`)
})

function readTemplates() {
  return ['grafana.ini', 'otelcol.yaml', 'loki.yaml', 'tempo.yaml', 'provisioning/datasources/datasources.yaml', 'provisioning/dashboards/dashboards.yaml']
    .map(f => readFileSync(join(ROOT, 'grafana', 'conf', f), 'utf8')).join('\n')
}

test('times and sizes read short', () => {
  assert.equal(ago(4000), '4 s ago')
  assert.equal(ago(3 * 60e3 + 5000), '3 min ago')
  assert.equal(ago(2 * 3600e3), '2 h ago')
  assert.equal(ago(4 * 86400e3), '4 d ago')
  assert.equal(size(485420117), '485 MB')
  assert.equal(size(1.6e6), '1.6 MB')
  assert.equal(size(2.5e9), '2.5 GB')
})

// --- the stack's processes, played by copies of bash under the services' own program paths ---

// A cache whose every service program is a copy of bash, so a process started from it is, by its
// /proc/<pid>/exe, that service's own program.
function fakeCache(dir, { alloy = true } = {}) {
  const cache = join(dir, 'cache')
  for (const v of alloy ? [...VERSIONS, ALLOY] : VERSIONS) {
    const bin = join(cache, v.id, v.bin)
    mkdirSync(dirname(bin), { recursive: true })
    copyFileSync('/bin/bash', bin)
    chmodSync(bin, 0o755)
  }
  return cache
}

// Starts `script` under a program and names it in the data folder's pid file for `service`.
function startAs(data, service, program, script, extra = []) {
  mkdirSync(join(data, 'run'), { recursive: true })
  const child = spawn(program, ['-c', script, ...extra], { detached: true, stdio: 'ignore' })
  child.unref()
  writeFileSync(join(data, 'run', `${service}.pid`), `${child.pid}\n`)
  return child.pid
}
const binOf = (cache, service, collector) => { const v = service === 'otelcol' && collector === 'alloy' ? ALLOY : VERSIONS.find(x => x.service === service); return join(cache, v.id, v.bin) }
const running = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const killAll = pids => pids.forEach(pid => { try { process.kill(-pid, 'SIGKILL') } catch {} try { process.kill(pid, 'SIGKILL') } catch {} })
const pause = ms => new Promise(done => setTimeout(done, ms))

function cliAsync(args, env = {}, cli = CLI) {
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

test('up refuses a folder that holds other things and no marker, before it writes anything', async () => {
  const dir = scratch()
  try {
    const data = join(dir, 'home')
    mkdirSync(join(data, 'Documents'), { recursive: true })
    writeFileSync(join(data, 'Documents', 'thesis.txt'), 'mine')
    // a fake cache and free ports, so an up that went ahead would neither fetch nor serve
    const r = await cliAsync(['up'], { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: await freeOffset() })
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `${data} does not look like this stack's data: nothing written`)
    assert.deepEqual(readdirSync(data), ['Documents'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reset deletes only what the stack made: a foreign file in a marked folder survives --yes', () => {
  const dir = scratch()
  try {
    const data = join(dir, 'data')
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_OFFSET: QUIET }
    for (const d of ['conf/provisioning', 'run', 'prometheus', 'loki', 'tempo', 'grafana/data']) mkdirSync(join(data, d), { recursive: true })
    writeFileSync(join(data, 'loki', 'chunk'), 'x'.repeat(5000))
    writeFileSync(join(data, '.skyggn-grafana'), '')
    mkdirSync(join(data, 'Documents'))
    writeFileSync(join(data, 'Documents', 'thesis.txt'), 'mine')
    writeFileSync(join(data, '.bashrc'), 'mine too')
    const dry = cli(['reset'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.match(dry.out, /would stop the stack and delete in .*: conf, run, prometheus, loki, tempo, grafana \(\d+ KB\); kept: /)
    assert.match(dry.out, /kept: .*Documents/)
    assert.ok(existsSync(join(data, 'loki', 'chunk')))
    const r = cli(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    // the mark stays with what was kept, so the next up still takes the folder for the stack's
    assert.deepEqual(readdirSync(data).sort(), ['.bashrc', '.skyggn-grafana', 'Documents'])
    assert.equal(readFileSync(join(data, 'Documents', 'thesis.txt'), 'utf8'), 'mine')
    assert.match(r.out, /kept: /)
    assert.equal(cli(['reset', '--yes'], env).out.trim(), `nothing to delete in ${data}`)
    // the stack's own folder goes whole once nothing else is in it
    rmSync(join(data, '.bashrc'))
    rmSync(join(data, 'Documents'), { recursive: true })
    for (const d of ['run', 'loki']) mkdirSync(join(data, d), { recursive: true })
    writeFileSync(join(data, '.skyggn-grafana'), '')
    const again = cli(['reset', '--yes'], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(again.out.trim(), `deleted ${data}`)
    assert.ok(!existsSync(data))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('down signals only a process running the service\'s own program from the cache', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET }
    // a process of someone else's whose command line holds each service's name
    const names = VERSIONS.map(v => v.bin.split('/').pop()).join(' ')
    const other = startAs(data, 'tempo', '/bin/bash', 'while :; do sleep 1; done', [`vim tempo-notes.txt ${names}`])
    pids.push(other)
    const own = startAs(data, 'loki', binOf(cache, 'loki'), 'while :; do sleep 1; done')
    pids.push(own)
    await pause(200)
    assert.match(readFileSync(`/proc/${other}/cmdline`, 'utf8'), /tempo/)
    const r = await cliAsync(['down'], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^stopped loki; data kept/)
    await pause(200)
    assert.ok(running(other), 'the other process still runs')
    assert.ok(!running(own), 'the service was stopped')
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('up writes down each program it starts, so a down told of another cache, or none, still stops it', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const offset = await freeOffset()
    const port = ports({ SKYGGN_GRAFANA_OFFSET: offset }).grafana
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') }
    mkdirSync(data)
    writeFileSync(join(data, '.skyggn-grafana'), '')
    // four services already run, started before programs were written down
    for (const s of SERVICES.filter(x => x !== 'grafana')) pids.push(startAs(data, s, binOf(cache, s), 'while :; do sleep 1; done'))
    // Grafana's program (a copy of bash) is started by up as `<program> server ...`, so bash runs
    // ./server from the data folder: it answers the health check and stays up as that program
    writeFileSync(join(data, 'server'), `"${process.execPath}" -e "require('http').createServer((q, r) => r.end('ok')).listen(${port}, '127.0.0.1')" &\nwait\n`)
    await pause(200)
    const u = await cliAsync(['up'], env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.match(u.out, /grafana +ready/)
    const pid = Number(readFileSync(join(data, 'run', 'grafana.pid'), 'utf8'))
    pids.push(pid)
    assert.equal(readFileSync(join(data, 'run', 'grafana.program'), 'utf8').trim(), realpathSync(binOf(cache, 'grafana')))
    for (const away of [{ SKYGGN_GRAFANA_CACHE: join(dir, 'elsewhere') }, { SKYGGN_GRAFANA_CACHE: '' }]) {
      const st = cli(['status'], { ...env, ...away })
      assert.match(st.out, /^grafana +up /m, 'status finds what up wrote down')
      assert.match(st.out, new RegExp(`^loki +up .*\\(from ${cache}, not `, 'm'))
    }
    // the four started before the record still run from the cache: named, kept, nothing deleted
    const r = await cliAsync(['down'], { ...env, SKYGGN_GRAFANA_CACHE: join(dir, 'elsewhere') })
    assert.equal(r.code, 1)
    assert.match(r.out, /^stopped grafana; data kept/)
    assert.equal(r.err.trim(), `prometheus, loki, tempo, otelcol still run from ${cache}, not from ${join(dir, 'elsewhere')}: run this again with SKYGGN_GRAFANA_CACHE=${cache}`)
    await pause(200)
    assert.ok(!running(pid), 'grafana was stopped')
    assert.ok(!existsSync(join(data, 'run', 'grafana.pid')) && !existsSync(join(data, 'run', 'grafana.program')))
    for (const s of ['prometheus', 'loki', 'tempo', 'otelcol']) assert.ok(existsSync(join(data, 'run', `${s}.pid`)), `${s}.pid kept`)
    assert.ok(existsSync(join(data, 'run', 'ports.json')))
    const z = await cliAsync(['reset', '--yes'], { ...env, SKYGGN_GRAFANA_CACHE: '' })
    assert.equal(z.code, 1)
    assert.match(z.err.trim(), /still run from .*: nothing deleted$/)
    assert.ok(existsSync(join(data, 'loki')))
    assert.match((await cliAsync(['up'], { ...env, SKYGGN_GRAFANA_CACHE: join(dir, 'elsewhere') })).err, /still run from/)
    // with the right cache, down finds and stops the rest
    const again = await cliAsync(['down'], env)
    assert.equal(again.code, 0, again.err)
    assert.match(again.out, /^stopped prometheus, loki, tempo, otelcol; data kept/)
    await pause(200)
    for (const p of pids) assert.ok(!running(p), `pid ${p} stopped`)
    assert.ok(!existsSync(join(data, 'run', 'ports.json')))
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a pid whose process is not the program written down is left alone, whatever the cache', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    // the pid was taken over by another program after the stack went
    const other = startAs(data, 'loki', '/bin/bash', 'while :; do sleep 1; done')
    pids.push(other)
    writeFileSync(join(data, 'run', 'loki.program'), `${realpathSync(binOf(cache, 'loki'))}\n`)
    // a process running a service's program from the cache, but not the one written down
    const copy = startAs(data, 'tempo', binOf(cache, 'tempo'), 'while :; do sleep 1; done')
    pids.push(copy)
    writeFileSync(join(data, 'run', 'tempo.program'), `${join(dir, 'gone', 'tempo')}\n`)
    await pause(200)
    for (const c of [cache, join(dir, 'elsewhere')]) {
      const r = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: c, SKYGGN_GRAFANA_OFFSET: QUIET })
      assert.equal(r.code, 0, r.err)
      assert.equal(r.out.trim(), 'nothing was running')
    }
    await pause(200)
    assert.ok(running(other) && running(copy))
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reset leaves an empty folder the stack never marked, and its dry run says what --yes does', () => {
  const dir = scratch()
  try {
    const data = join(dir, 'empty')
    mkdirSync(data)
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_OFFSET: QUIET }
    const dry = cli(['reset'], env)
    const yes = cli(['reset', '--yes'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.equal(yes.code, 0, yes.err)
    assert.equal(dry.out.trim(), `nothing to delete in ${data}`)
    assert.equal(yes.out.trim(), dry.out.trim())
    assert.ok(existsSync(data))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('down stops the collector first, and the stores only once it is gone', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const log = join(dir, 'order.log')
    // the collector takes a second to drain after TERM; each store writes down when TERM reached it
    pids.push(startAs(data, 'otelcol', binOf(cache, 'otelcol'), `trap 'sleep 1; echo otelcol >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
    for (const s of ['prometheus', 'loki', 'tempo', 'grafana']) {
      pids.push(startAs(data, s, binOf(cache, s), `trap 'echo ${s} >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
    }
    await pause(300)
    const r = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 0, r.err)
    const order = readFileSync(log, 'utf8').trim().split('\n')
    assert.equal(order[0], 'otelcol', order.join(' '))
    assert.deepEqual(order.slice(1).sort(), ['grafana', 'loki', 'prometheus', 'tempo'])
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the ports a stack runs on win over an environment that gives others: one line, down still works', async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') }
    pids.push(startAs(data, 'grafana', binOf(cache, 'grafana'), 'while :; do sleep 1; done'))
    writeFileSync(join(data, 'run', 'ports.json'), JSON.stringify(ports({ SKYGGN_GRAFANA_OFFSET: '10000' })))
    writeFileSync(join(data, '.skyggn-grafana'), '')
    await pause(200)
    for (const what of [['status'], ['on'], ['off'], ['up'], ['sample']]) {
      const r = cli(what, { ...env, SKYGGN_GRAFANA_PORT: '3999' })
      assert.equal(r.code, 1, what)
      assert.equal(r.err.trim(), 'the stack runs on grafana 13000, but the environment gives grafana 3999: node scripts/grafana.mjs down first, or run with SKYGGN_GRAFANA_PORT unset', what)
    }
    assert.ok(!existsSync(join(dir, 's.json')))
    const moved = cli(['status'], { ...env, SKYGGN_GRAFANA_OFFSET: '' })
    assert.match(moved.err.trim(), /grafana 13000, otlpGrpc 14317.*but the environment gives grafana 3000.*or run with SKYGGN_GRAFANA_OFFSET=10000$/)
    const r = await cliAsync(['down'], { ...env, SKYGGN_GRAFANA_PORT: '3999' })
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^stopped grafana/)
    assert.ok(!existsSync(join(data, 'run', 'ports.json')))
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the port check names what moved and the values the stack was started with', () => {
  const at = ports({ SKYGGN_GRAFANA_OFFSET: '10000' })
  assert.equal(portClash(at, at), null)
  assert.equal(portClash({}, at), null)
  assert.equal(portClash(at, ports({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_LOKI_PORT: '3999' }), { SKYGGN_GRAFANA_LOKI_PORT: '3999', SKYGGN_GRAFANA_OFFSET: '10000' }),
    'the stack runs on loki 13100, but the environment gives loki 3999: node scripts/grafana.mjs down first, or run with SKYGGN_GRAFANA_LOKI_PORT unset')
  // unsetting would give offset 0, which clashes again: the line names the value instead
  assert.match(portClash(at, ports({ SKYGGN_GRAFANA_OFFSET: '10001' }), { SKYGGN_GRAFANA_OFFSET: '10001' }), /or run with SKYGGN_GRAFANA_OFFSET=10000$/)
  assert.match(portClash(ports({}), at, { SKYGGN_GRAFANA_OFFSET: '10000' }), /or run with SKYGGN_GRAFANA_OFFSET unset$/)
})

test('following the port check\'s advice gives the ports the stack runs on', () => {
  const cases = [
    [{ SKYGGN_GRAFANA_OFFSET: '13000' }, { SKYGGN_GRAFANA_OFFSET: '13001' }],
    [{ SKYGGN_GRAFANA_OFFSET: '13000' }, {}],
    [{}, { SKYGGN_GRAFANA_OFFSET: '13000' }],
    [{ SKYGGN_GRAFANA_OFFSET: '10000' }, { SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_PORT: '3999' }],
    [{ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_LOKI_PORT: '5000' }, {}],
    [{ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_LOKI_PORT: '5000' }, { SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_LOKI_PORT: '5001' }],
    [{ SKYGGN_GRAFANA_PORT: '8080' }, { SKYGGN_GRAFANA_OFFSET: '0', SKYGGN_GRAFANA_PORT: '8081', SKYGGN_GRAFANA_TEMPO_PORT: '6000' }],
  ]
  for (const [startedEnv, nowEnv] of cases) {
    const running = ports(startedEnv)
    const line = portClash(running, ports(nowEnv), nowEnv)
    assert.ok(line, JSON.stringify(nowEnv))
    const fix = line.slice(line.indexOf(', or run with ') + ', or run with '.length)
    // read the advice back the way a person would follow it
    const env = { ...nowEnv }
    for (const part of fix.split(', and ')) {
      if (part.endsWith(' unset')) for (const name of part.slice(0, -' unset'.length).split(', ')) delete env[name]
      else for (const pair of part.split(' ')) { const [k, v] = pair.split('='); env[k] = v }
    }
    assert.deepEqual(ports(env), running, `${JSON.stringify(nowEnv)} -> ${fix}`)
    assert.equal(portClash(running, ports(env), env), null)
  }
})

test('status leaves the sample\'s sessions out of the last records', async () => {
  const dir = scratch()
  const pids = []
  const server = createHttpServer((req, res) => {
    if (req.url.startsWith('/loki/api/v1/query_range')) queries.push(new URL(req.url, 'http://x').searchParams.get('query'))
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ data: { result: [] } }))
  })
  const queries = []
  try {
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    pids.push(startAs(data, 'loki', binOf(cache, 'loki'), 'while :; do sleep 1; done'))
    await pause(200)
    const r = await cliAsync(['status'], {
      SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET,
      SKYGGN_GRAFANA_LOKI_PORT: String(server.address().port), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'),
    })
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /last claude {2}none yet/)
    assert.ok(queries.length >= 2)
    for (const q of queries) assert.match(q, /^\{service_name(=~"claude-code\|claude-code-\.\*"|="skyggn")\} \| session_id!~"sample-\.\*"$/, q)
  } finally {
    server.close()
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('status asks the stores what they hold over the last day and names what the contract does not list; a store that does not answer costs one line, not the exit code', async () => {
  const dir = scratch()
  const pids = []
  const contract = readContract(ROOT)
  const listed = (signal, service = 'claude-code') => contract.records.filter(r => r.signal === signal && r.service === service).map(r => r.name)
  const STORED = ['claude_code_cost_usage_USD_total', 'claude_code_token_usage_tokens_total', 'claude_code_active_time_seconds_total']
  // what each store holds, by the question asked; `held` is changed between the runs
  let held
  const asked = []
  const serve = store => createHttpServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    asked.push({ store, url })
    const h = held[store]
    if (h === 500) { res.statusCode = 500; return res.end('down for now') }
    // round two's list may be given per name asked ({ name: [...] }, Loki's event names)
    const details = Array.isArray(h.details) ? h.details : h.details?.[/service_name="([^"]*)"/.exec(url.searchParams.get('query') ?? '')?.[1]] ?? []
    const list = url.pathname.endsWith('/service_name/values') || url.pathname.endsWith('/resource.service.name/values') ? h.names
      : url.pathname.endsWith('/event_name/values') || url.pathname.endsWith('/__name__/values') || url.pathname.endsWith('/tag/name/values') ? details
        : null
    res.setHeader('content-type', 'application/json')
    if (url.pathname.startsWith('/loki/api/v1/query_range')) return res.end(JSON.stringify({ data: { result: [] } }))
    if (!list) { res.statusCode = 404; return res.end('{}') }
    // Loki holding none of what is asked answers no data at all (seen on Loki 3.7.10)
    res.end(JSON.stringify(store === 'tempo' ? { tagValues: list.map(value => ({ type: 'string', value })) } : store === 'loki' && !list.length ? { status: 'success' } : { status: 'success', data: list }))
  })
  const servers = { loki: serve('loki'), prometheus: serve('prometheus'), tempo: serve('tempo') }
  try {
    for (const s of Object.values(servers)) await new Promise(done => s.listen(0, '127.0.0.1', done))
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    for (const s of Object.keys(servers)) pids.push(startAs(data, s, binOf(cache, s), 'while :; do sleep 1; done'))
    await pause(200)
    const env = {
      SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'),
      SKYGGN_GRAFANA_LOKI_PORT: String(servers.loki.address().port),
      SKYGGN_GRAFANA_PROMETHEUS_PORT: String(servers.prometheus.address().port),
      SKYGGN_GRAFANA_TEMPO_PORT: String(servers.tempo.address().port),
    }
    const drift = out => lines(out).filter(l => /^(claude names|unlisted) /.test(l))
    const NOT_SENT = ": Claude Code's, not in the contract, so no remote is sent them"
    // presence: each kind the contract does not list is named, a name of another shape counted
    held = {
      loki: { names: ['claude-code', 'claude-code-desktop', 'skyggn'], details: [...listed('logs'), 'feedback_x', 'Feedback Survey'] },
      prometheus: { names: ['claude-code', 'skyggn', 'machine', 'claude-desktop'], details: [...STORED, 'target_info', 'claude_code_new_total'] },
      tempo: { names: ['claude-code'], details: [...listed('traces'), 'claude_code.new'] },
    }
    const before = Date.now()
    const r = await cliAsync(['status'], env)
    const after = Date.now()
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(drift(r.out), [
      'claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code',
      'unlisted     names claude-desktop: not in the contract, so no remote is sent their records',
      `unlisted     events feedback_x and 1 other${NOT_SENT}`,
      `unlisted     metrics claude_code_new_total${NOT_SENT}`,
      `unlisted     spans claude_code.new${NOT_SENT}`,
    ], r.out)
    assert.ok(!r.out.includes('Feedback Survey'), r.out)
    // the questions: the last day, round two of the family's names alone
    const label = asked.filter(a => a.url.pathname.endsWith('/values'))
    for (const { store, url } of label) {
      const scale = store === 'loki' ? 1e6 : 1e-3
      const start = Number(url.searchParams.get('start'))
      const end = Number(url.searchParams.get('end'))
      assert.ok(start >= Math.floor((before - 86_400_000) * scale) && start <= (after - 86_400_000) * scale, `${store} ${url}`)
      assert.ok(end >= Math.floor((before + 60_000) * scale) && end <= (after + 60_000) * scale, `${store} ${url}`)
    }
    const second = label.filter(a => !a.url.pathname.endsWith('service_name/values'))
    assert.deepEqual(second.filter(a => a.store === 'loki').map(a => a.url.searchParams.get('query')).sort(), ['{service_name="claude-code"}', '{service_name="claude-code-desktop"}'])
    assert.deepEqual(second.filter(a => a.store === 'prometheus').map(a => a.url.searchParams.getAll('match[]')), [['{service_name="claude-code"}', '{service_name="claude-code-desktop"}']])
    for (const a of second) for (const n of ['skyggn', 'machine', 'claude-desktop']) assert.ok(!decodeURIComponent(a.url.search).includes(`"${n}"`), `${n}: ${a.url}`)
    // absence, once presence is shown: every store answers only what the contract lists
    held = {
      loki: { names: ['claude-code', 'skyggn'], details: listed('logs') },
      prometheus: { names: ['claude-code', 'skyggn', 'machine'], details: [...STORED, 'target_info'] },
      tempo: { names: ['claude-code'], details: listed('traces') },
    }
    const known = await cliAsync(['status'], env)
    assert.equal(known.code, 0, known.err)
    assert.deepEqual(drift(known.out), [], known.out)
    assert.match(known.out, /last claude {2}none yet/)
    // a fresh Loki that holds nothing answers no data at all: an answer, so nothing is printed of it
    const listedAll = held
    held = { ...listedAll, loki: { names: [], details: [] } }
    const fresh = await cliAsync(['status'], env)
    assert.equal(fresh.code, 0, fresh.err)
    assert.deepEqual(drift(fresh.out), [], fresh.out)
    // round two of two family names, Loki holding events of one alone: the other's unlisted event is named
    held = { ...listedAll, loki: { names: ['claude-code', 'claude-code-zeta'], details: { 'claude-code-zeta': ['made_up_event'] } } }
    const mixed = await cliAsync(['status'], env)
    assert.equal(mixed.code, 0, mixed.err)
    assert.deepEqual(drift(mixed.out), [
      'claude names claude-code-zeta: Claude Code\'s, sent to a remote as claude-code',
      `unlisted     events made_up_event${NOT_SENT}`,
    ], mixed.out)
    held = listedAll
    // a store that does not answer: one line, the exit code as it was, the others still read
    held = { ...held, loki: { ...held.loki, names: ['claude-code', 'claude-code-desktop'] }, tempo: 500 }
    const one = await cliAsync(['status'], env)
    assert.equal(one.code, 0, one.err)
    assert.deepEqual(drift(one.out), [
      'claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code',
      'unlisted     unknown: Tempo did not answer',
    ], one.out)
    // a store that is down is not asked and costs no line
    killAll(pids.splice(2, 1))
    await pause(200)
    asked.length = 0
    const down = await cliAsync(['status'], env)
    assert.equal(down.code, 0, down.err)
    assert.ok(!asked.some(a => a.store === 'tempo' && a.url.pathname.endsWith('/values')), JSON.stringify(asked.map(a => `${a.url}`)))
    assert.deepEqual(drift(down.out), ['claude names claude-code-desktop: Claude Code\'s, sent to a remote as claude-code'], down.out)
  } finally {
    for (const s of Object.values(servers)) s.close()
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

// Where the machine's temporary ports begin: the ones an outgoing connection is given.
const TEMPORARY_FROM = (() => {
  try { return Number(readFileSync('/proc/sys/net/ipv4/ip_local_port_range', 'utf8').trim().split(/\s+/)[0]) || 32768 } catch { return 32768 }
})()

// A free block of ports for a spec's own `up`, found by binding. Every port of it lies below the
// temporary ones (the highest a stack takes is Alloy's, 12345 past the offset), so no other
// process's outgoing connection can be given one between this look and the spec's use of it:
// that happened in full runs now and then while the blocks were picked among them.
async function freeOffset() {
  const from = 14000
  const top = Math.min(TEMPORARY_FROM, 60000) - 12346
  const count = Math.floor((top - from) / 10)
  if (count < 1) throw new Error('no room for a block of ports below the temporary ones')
  const first = Math.floor(Math.random() * count)
  for (let i = 0; i < count; i++) {
    const offset = from + ((first + i * 13) % count) * 10
    const all = Object.values(ports({ SKYGGN_GRAFANA_OFFSET: String(offset) }))
    let ok = true
    for (const port of all) {
      ok = await new Promise(done => {
        const s = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(true)))
      })
      if (!ok) break
    }
    if (ok) return String(offset)
  }
  throw new Error('no free ports')
}

test('each start appends to the service\'s log after a line saying when it started', async () => {
  const dir = scratch()
  try {
    // every program is bash, which refuses the services' arguments and exits at once
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: await freeOffset() }
    for (let i = 0; i < 2; i++) {
      const r = await cliAsync(['up'], env)
      assert.equal(r.code, 1)
      assert.match(r.err, /did not become ready; stopped the stack/)
    }
    const log = readFileSync(join(data, 'run', 'loki.log'), 'utf8')
    const starts = [...log.matchAll(/^--- started (\S+) ---$/gm)]
    assert.equal(starts.length, 2, log)
    assert.ok(starts.every(m => !Number.isNaN(Date.parse(m[1]))))
    // what the first start wrote is still there
    assert.ok(log.indexOf('invalid option') < starts[1].index, log)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a failed download names the address, the reason, and the command that was run, to run again', async () => {
  const dir = scratch()
  try {
    // fetch fails as it does with no network
    const stub = join(dir, 'offline.mjs')
    writeFileSync(stub, `globalThis.fetch = async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND github.com'), { code: 'ENOTFOUND' }) }) }\n`)
    const env = callerEnv({ SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_OFFSET: await freeOffset(), SKYGGN_GRAFANA_CONFIG: NO_CONFIG })
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, CLI, 'up'], { encoding: 'utf8', env })
    assert.equal(r.status, 1)
    const url = VERSIONS[0].url
    assert.equal(r.stderr.trim(), `could not fetch ${url}: getaddrinfo ENOTFOUND github.com; check the network and run node scripts/grafana.mjs up again`)
    assert.ok(!existsSync(join(dir, 'cache', 'dl', `${archiveName(VERSIONS[0])}.part`)))
    // start --native reaches the same download, and its line names start --native, whose export up would leave off
    const s = spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, CLI, 'start', '--native', '--settings', join(dir, 'my settings.json')], { encoding: 'utf8', env })
    assert.equal(s.status, 1, s.stdout)
    assert.equal(s.stderr.trim(), `could not fetch ${url}: getaddrinfo ENOTFOUND github.com; check the network and run node scripts/grafana.mjs start --native --settings '${join(dir, 'my settings.json')}' again`)
    assert.doesNotMatch(s.stderr, /grafana\.mjs up\b/)
    // an archive in the cache whose sum is not the pinned one names the command too
    mkdirSync(join(dir, 'cache', 'dl'), { recursive: true })
    writeFileSync(join(dir, 'cache', 'dl', archiveName(VERSIONS[0])), 'made-up')
    const sum = spawnSync(process.execPath, ['--import', pathToFileURL(stub).href, CLI, 'start', '--native'], { encoding: 'utf8', env })
    assert.equal(sum.status, 1, sum.stdout)
    assert.match(sum.stderr.trim(), /^\S+ does not match its pinned sha256 \(got \w+…, want \w+…\): delete it and run node scripts\/grafana\.mjs start --native again$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('sample asks the OTLP port itself, so a stack with no pid files (Docker) takes it, and prints the address that shows it', async () => {
  const dir = scratch()
  const got = []
  const server = createHttpServer((req, res) => {
    let body = ''
    req.on('data', d => { body += d })
    req.on('end', () => { got.push(req.url); res.end('{}') })
  })
  try {
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_OTLP_HTTP_PORT: String(server.address().port) }
    const r = await cliAsync(['sample'], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^sent \d+ logs, \d+ metrics and \d+ traces bodies/)
    assert.equal(lines(r.out).at(-1), `open http://127.0.0.1:${3000 + Number(QUIET)}/d/skyggn-overview?var-sample=shown`)
    assert.ok(got.includes('/v1/metrics') && got.includes('/v1/traces'))
    assert.ok(!existsSync(join(dir, 'data')))
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('sample with nothing on the OTLP port stops in one line within its 2 s limit', async () => {
  const dir = scratch()
  try {
    const offset = await freeOffset()
    const t0 = Date.now()
    const r = await cliAsync(['sample'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `nothing takes OTLP at http://127.0.0.1:${4318 + Number(offset)}: node scripts/grafana.mjs start`)
    assert.ok(Date.now() - t0 < 5000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- settings edges ---

test('CRLF line ends are kept through on and off', () => {
  const text = '{\r\n  "theme": "dark",\r\n  "env": {\r\n    "FOO": "1"\r\n  }\r\n}\r\n'
  const on = settingsOn(text, KEYS)
  assert.ok(!/[^\r]\n/.test(on.text), 'no bare LF')
  assert.equal(settingsOff(on.text, OFF).text, text)
})

test('a settings file its owner made read-only is not replaced', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'ro.json')
    const text = '{\n  "model": "opus"\n}\n'
    writeFileSync(file, text, { mode: 0o444 })
    const r = cli(['on', '--settings', file], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `${file} is read-only: nothing written`)
    assert.equal(readFileSync(file, 'utf8'), text)
    assert.equal(statSync(file).mode & 0o777, 0o444)
    assert.ok(!existsSync(`${file}.before-skyggn-grafana`))
    // and off the same
    chmodSync(file, 0o644)
    writeFileSync(file, settingsOn(text, KEYS).text)
    chmodSync(file, 0o444)
    const off = cli(['off', '--settings', file], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(off.code, 1)
    assert.match(off.err, /is read-only: nothing written/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on --force prints each value it replaced, and the copy beside holds the file before it', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'b.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET }
    writeFileSync(file, '{\n  "model": "opus"\n}\n')
    assert.equal(cli(['on', '--settings', file], env).code, 0)
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    const mine = '{\n  "model": "opus",\n  "env": {\n    "OTEL_EXPORTER_OTLP_ENDPOINT": "https://corp:4318"\n  }\n}\n'
    writeFileSync(file, mine)
    const r = cli(['on', '--force', '--settings', file], env)
    assert.equal(r.code, 0, r.err)
    assert.ok(r.out.split('\n').includes(`  ~ env.OTEL_EXPORTER_OTLP_ENDPOINT: "https://corp:4318" -> "http://127.0.0.1:${QUIET_OTLP}"`), r.out)
    assert.match(r.out, /^ {2}\+ env\.OTEL_LOGS_EXPORTER = "otlp"$/m)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), mine)
    assert.equal(cli(['off', '--settings', file], env).code, 0)
    assert.equal(readFileSync(`${file}.before-skyggn-grafana`, 'utf8'), mine)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--force over something that is not an object names what it replaced', () => {
  const out = settingsOn('{\n  "env": "nope"\n}\n', KEYS, { force: true })
  assert.deepEqual(out.changed[0], { name: 'env', value: {}, old: 'nope' })
  assert.equal(JSON.parse(out.text).env.OTEL_LOGS_EXPORTER, 'otlp')
})

// --- Grafana's address and home, Loki's message size, Docker's folders ---

test('Grafana answers only under the name the command prints, and opens the overview', () => {
  const cfg = config({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_DATA: '/d' }, '/home/x')
  const ini = Object.fromEntries(renderAll(ROOT, templateVars(cfg, ROOT)))['grafana.ini']
  assert.match(ini, /^\[server\][^[]*^domain = 127\.0\.0\.1$/m)
  assert.match(ini, /^\[server\][^[]*^enforce_domain = true$/m)
  const home = /^\[dashboards\][^[]*^default_home_dashboard_path = (.+)$/m.exec(ini)?.[1]
  assert.equal(home, join(ROOT, 'grafana', 'dashboards', 'overview.json'))
  assert.ok(existsSync(home))
  const c = commands(cfg, Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`])), '/d/conf')
  assert.equal(c.grafana.env.GF_SERVER_ROOT_URL, 'http://127.0.0.1:13000/')
  const compose = readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8')
  assert.match(compose, /GF_SERVER_ROOT_URL: "http:\/\/127\.0\.0\.1:\$\{SKYGGN_GRAFANA_PORT:-3000\}\/"/)
  assert.match(compose, /GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH: \/var\/lib\/grafana-dashboards\/overview\.json/)
})

test('Loki passes answers past gRPC\'s 4 MB between its own parts', () => {
  const loki = readFileSync(join(ROOT, 'grafana', 'conf', 'loki.yaml'), 'utf8')
  for (const key of ['grpc_server_max_recv_msg_size', 'grpc_server_max_send_msg_size', 'max_recv_msg_size', 'max_send_msg_size']) {
    const n = Number(new RegExp(`^\\s*${key}: (\\d+)$`, 'm').exec(loki)?.[1])
    assert.ok(n >= 32 * 1024 * 1024, `${key} ${n}`)
  }
})

test('Loki takes a record up to 24 hours behind its stream, and shows it at once whatever its age', () => {
  // skyggn's records that waited while sending failed come late, into streams every session
  // shares: Loki refuses one more than half of max_chunk_age behind the newest, after the
  // collector has answered, and asks its ingesters only for query_ingesters_within
  const loki = readFileSync(join(ROOT, 'grafana', 'conf', 'loki.yaml'), 'utf8')
  assert.match(loki, /^ingester:\n(?:(?: .*)?\n)*? {2}max_chunk_age: 48h$/m)
  assert.match(loki, /^querier:\n(?:(?: .*)?\n)*? {2}query_ingesters_within: 0$/m)
  // nothing per session in the index: the stream stays shared
  assert.doesNotMatch(loki, /session[._]id/)
  // a record a week old is still taken: no closer limit than the window
  assert.match(loki, /^ {2}reject_old_samples_max_age: 168h$/m)
})

test("Loki answers the overview's Agents at work and Agent tokens with hundreds of agents a day", () => {
  // both take each agent apart before they sum by project, and Loki counts against
  // max_query_series every agent with a record in what one bar looks at (the last half hour; the
  // bar and the day before it), at any range: its default of 500 fails once more agents than that
  // have records there
  const loki = readFileSync(join(ROOT, 'grafana', 'conf', 'loki.yaml'), 'utf8')
  const n = Number(/^limits_config:\n(?:(?: .*)?\n)*? {2}max_query_series: (\d+)$/m.exec(loki)?.[1])
  assert.ok(n >= 10000, `max_query_series ${n}`)
})

test('a web page gets no record from Loki\'s tail and no Access-Control-Allow-Origin from Prometheus, natively and under Docker', () => {
  // every tail is refused: the one key under limits_config, at 0, in the file Docker mounts and in the one up renders
  const cfg = config({ SKYGGN_GRAFANA_OFFSET: '10000', SKYGGN_GRAFANA_DATA: '/d' }, '/home/x')
  const compose = readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8')
  assert.match(compose, /^ {6}- \.\/conf\/loki\.yaml:\/etc\/loki\/loki\.yaml:ro$/m)
  for (const loki of [readFileSync(join(ROOT, 'grafana', 'conf', 'loki.yaml'), 'utf8'), Object.fromEntries(renderAll(ROOT, templateVars(cfg, ROOT)))['loki.yaml']]) {
    assert.match(loki, /^limits_config:\n(?:(?: .*)?\n)*? {2}max_concurrent_tail_requests: 0$/m)
    assert.equal(loki.match(/max_concurrent_tail_requests/g)?.length, 1)
  }
  // and no argument list of Loki's names the limit, so none overrides the 0: the native one and compose's
  const bins = Object.fromEntries(SERVICES.map(s => [s, `/c/${s}`]))
  const lokiCompose = compose.slice(compose.indexOf('\n  loki:'), compose.indexOf('\n  tempo:'))
  assert.match(lokiCompose, /^ {4}command: \[/m)
  for (const text of [commands(cfg, bins, '/d/conf').loki.args.join(' '), lokiCompose]) assert.doesNotMatch(text, /tail[-_]requests/i)
  // one CORS flag in each of Prometheus's argument lists, a text no browser sends as its origin (the
  // flag is matched against the whole Origin)
  const flag = '--web.cors.origin=skyggn-local-only'
  const args = commands(cfg, bins, '/d/conf').prometheus.args
  assert.deepEqual(args.filter(a => /cors/i.test(a)), [flag])
  // compose's list item read as YAML reads it: the same text plain or in quotes
  const prom = compose.slice(compose.indexOf('\n  prometheus:'), compose.indexOf('\n  loki:'))
  const item = l => l.trim().replace(/^- (["'])(.*)\1$/, '- $2')
  assert.deepEqual(prom.split('\n').filter(l => /cors/i.test(l) && !/^\s*#/.test(l)).map(item), [`- ${flag}`])
  for (const valid of [`      - ${flag}`, `      - "${flag}"`, `      - '${flag}'`]) assert.equal(item(valid), `- ${flag}`)
  assert.notEqual(item(`      - "${flag}'`), `- ${flag}`)
})

test('the provisioning folder Docker mounts holds the folders the native up makes', () => {
  for (const d of ['dashboards', 'datasources', 'plugins', 'alerting']) {
    assert.ok(statSync(join(ROOT, 'grafana', 'conf', 'provisioning', d)).isDirectory(), d)
  }
})

test('Tempo files a span up to 30 minutes late under its own time, and searches a new block soon', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d' }, '/home/x')
  const tempo = Object.fromEntries(renderAll(ROOT, templateVars(cfg, ROOT)))['tempo.yaml']
  const slacks = [...tempo.matchAll(/^(\s*)ingestion_time_range_slack: (\d+)m$/gm)].map(m => Number(m[2]))
  // the WAL of the storage, the live store and the block builder
  assert.equal(slacks.length, 3)
  for (const m of slacks) assert.ok(m >= 30, `${m}m`)
  assert.match(tempo, /^ {4}blocklist_poll: 30s$/m)
})

// --- the retention and ports a Docker stack honors ---

test('docker-compose keeps 7 days in all three stores by default, in days for Prometheus and Loki and in hours for Tempo', () => {
  const compose = readFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), 'utf8')
  const comments = compose.split('\n').filter(l => l.startsWith('#')).join('\n')
  assert.match(compose, /- --storage\.tsdb\.retention\.time=\$\{SKYGGN_GRAFANA_RETENTION_DAYS:-7\}d$/m)
  const loki = /^ {2}loki:\n([\s\S]*?)\n {2}\w+:\n/m.exec(compose)?.[1] ?? ''
  assert.match(loki, /^ {6}SKYGGN_GRAFANA_RETENTION: \$\{SKYGGN_GRAFANA_RETENTION_DAYS:-7\}d$/m)
  // Tempo reads only Go durations, which have no days: its retention goes in hours
  const tempo = /^ {2}tempo:\n([\s\S]*?)\n {2}\w+:\n/m.exec(compose)?.[1] ?? ''
  assert.match(tempo, /^ {6}SKYGGN_GRAFANA_RETENTION: \$\{SKYGGN_GRAFANA_RETENTION_HOURS:-168\}h$/m)
  // set on the stores alone: a change of it recreates neither Grafana nor the collector
  const shared = /^x-env: &env\n((?: .*\n)*)/m.exec(compose)?.[1] ?? ''
  assert.ok(shared.includes('SKYGGN_GRAFANA_BIND'))
  assert.doesNotMatch(shared, /RETENTION/)
  assert.doesNotMatch(compose, /30 days|720h|:-30\}/)
  assert.doesNotMatch(compose, /Not run on the machine/)
  assert.match(comments, /SKYGGN_GRAFANA_OFFSET/)
  assert.match(comments, /Not honored: SKYGGN_GRAFANA_OFFSET/)
  for (const name of ['SKYGGN_GRAFANA_RETENTION_DAYS', 'SKYGGN_GRAFANA_RETENTION_HOURS', '--keep']) assert.ok(comments.includes(name), name)
  // every published port's variable is named in the comments, so a person knows to set it for the command too
  for (const [, name] of compose.matchAll(/"127\.0\.0\.1:\$\{(SKYGGN_GRAFANA_\w+):-/g)) assert.match(comments, new RegExp(name), name)
})

// --- the reports ---

test('on --reports writes otlpReports as true, and on then off leaves the file byte-identical', () => {
  const keys = exportKeys(4318, { reports: true })
  assert.deepEqual(keys.at(-1), { path: ['pluginConfigs', 'skyggn', 'options', 'otlpReports'], value: true })
  assert.ok(!KEYS.some(k => k.path.at(-1) === 'otlpReports'))
  assert.ok(!exportKeys(4318, { reports: true, skyggn: false }).some(k => k.path.at(-1) === 'otlpReports'))
  for (const text of Object.values(LAYOUTS)) {
    const on = settingsOn(text, keys)
    assert.equal(JSON.parse(on.text).pluginConfigs.skyggn.options.otlpReports, true)
    assert.equal(settingsOff(on.text, exportKeys(4318, { details: true, reports: true })).text, text)
  }
})

test('off removes otlpReports only while it is still true', () => {
  const offKeys = exportKeys(4318, { details: true, reports: true })
  for (const other of [false, 'true', 1]) {
    const text = JSON.stringify({ pluginConfigs: { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:4318', otlpReports: other } } } }, null, 2) + '\n'
    const out = settingsOff(text, offKeys)
    assert.deepEqual(JSON.parse(out.text), { pluginConfigs: { skyggn: { options: { otlpReports: other } } } })
    assert.deepEqual(out.kept, [{ name: 'pluginConfigs.skyggn.options.otlpReports', value: other }])
  }
})

test('status says whether reports are on, counting only exactly true beside an address', () => {
  const opts = o => JSON.stringify({ pluginConfigs: { skyggn: { options: o } } })
  const at = 'http://127.0.0.1:4318'
  assert.equal(exportState(opts({ otlpEndpoint: at, otlpReports: true }), 4318).reports, 'on')
  // an option of the wrong type stops the whole mod loading, and status says so
  assert.equal(exportState(opts({ otlpEndpoint: at, otlpReports: 'true' }), 4318).reports, 'otlpReports is "true", not true or false: Claude Code will not load skyggn with it')
  assert.equal(exportState(opts({ otlpEndpoint: at, otlpReports: 1 }), 4318).reports, 'otlpReports is 1, not true or false: Claude Code will not load skyggn with it')
  assert.equal(exportState(opts({ otlpEndpoint: at, otlpReports: false }), 4318).reports, 'off')
  assert.equal(exportState(opts({ otlpEndpoint: at }), 4318).reports, 'off')
  assert.equal(exportState(opts({ otlpReports: true }), 4318).reports, 'off (otlpReports is set, but no otlpEndpoint)')
})

test('the command: on --reports writes it, off --reports removes it alone, off removes the rest', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_OFFSET: quietOffset() }
    const original = LAYOUTS['two spaces']
    writeFileSync(file, original)
    const on = cli(['on', '--reports'], env)
    assert.equal(on.code, 0, on.err)
    assert.match(on.out, /^ {2}\+ pluginConfigs\.skyggn\.options\.otlpReports = true$/m)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).pluginConfigs.skyggn.options.otlpReports, true)
    // a plain on after it leaves the reports as they are
    const again = cli(['on'], env)
    assert.match(again.out, /already on/)
    assert.match(again.out, /^reports stay on \(otlpReports is true\): node scripts\/grafana\.mjs off --reports turns them off$/m)
    const offReports = cli(['off', '--reports'], env)
    assert.equal(offReports.code, 0, offReports.err)
    assert.deepEqual(offReports.out.split('\n').filter(l => l.startsWith('  - ')), ['  - pluginConfigs.skyggn.options.otlpReports'])
    const left = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(left.pluginConfigs.skyggn.options.otlpEndpoint, `http://127.0.0.1:${4318 + Number(env.SKYGGN_GRAFANA_OFFSET)}`)
    assert.equal(left.env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
    // on --reports, then a plain off takes everything, the reports too
    assert.equal(cli(['on', '--reports'], env).code, 0)
    const off = cli(['off'], env)
    assert.match(off.out, /^ {2}- pluginConfigs\.skyggn\.options\.otlpReports$/m)
    assert.equal(readFileSync(file, 'utf8'), original)
    // the reports are skyggn's: not with --claude-only
    const r = cli(['on', '--reports', '--claude-only'], env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), '--reports is skyggn\'s option: not with --claude-only')
    assert.equal(readFileSync(file, 'utf8'), original)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// An offset whose ports nobody in these specs listens on; the command only binds them for a moment.
function quietOffset() {
  return String(30000 + Math.floor(Math.random() * 500) * 10)
}

// --- the command beside a stack it did not start (Docker) ---

// Answers 200 on each service's readiness port at `offset`, as a stack run by Docker does; `skip`
// leaves services out. No pid file is written: this command started none of them.
async function strangerStack(offset, skip = [], keep) {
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

test('status reads a service that answers with no pid file of its own as up, not started by this command', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset, ['tempo'])
  try {
    const t0 = Date.now()
    const r = await cliAsync(['status'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') })
    assert.equal(r.code, 0, r.err)
    for (const s of ['prometheus', 'loki', 'otelcol', 'grafana']) assert.match(r.out, new RegExp(`^${s} +up +http://127\\.0\\.0\\.1:\\d+.*\\(not started by this command\\)$`, 'm'), s)
    assert.match(r.out, /^tempo +down +http:\/\/127\.0\.0\.1:\d+$/m)
    // Loki answers, so the last records are asked of it
    assert.match(r.out, /^last claude +none yet$/m)
    assert.match(r.out, /^ {2}reports +off$/m)
    assert.ok(Date.now() - t0 < 5000)
  } finally {
    close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a port taken by something that does not answer as the service does is no stack', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  // a listener on Grafana's port that answers 500 to everything
  const server = createHttpServer((req, res) => { res.statusCode = 500; res.end() })
  await new Promise(done => server.listen(ports({ SKYGGN_GRAFANA_OFFSET: offset }).grafana, '127.0.0.1', done))
  try {
    const r = await cliAsync(['status'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') })
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^grafana +down /m)
    const d = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(d.out.trim(), 'nothing was running')
  } finally {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('down beside a stack it did not start names it and the docker command that stops it', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset)
  try {
    const r = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 0, r.err)
    const compose = join(ROOT, 'grafana', 'docker-compose.yml')
    assert.equal(r.out.trim(), "nothing of this command's was running; prometheus, loki, tempo, otelcol and grafana answer on their ports, " +
      `not started by it: if Docker runs them, docker compose -f ${compose} down stops them`)
    assert.ok(!existsSync(join(dir, 'data')))
  } finally {
    close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('up beside a stack it did not start refuses before anything, saying what to do with it', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset)
  // a port of the collector's that does not answer as one, held as Docker holds it
  const grpc = createServer()
  await new Promise(done => grpc.listen(ports({ SKYGGN_GRAFANA_OFFSET: offset }).otlpGrpc, '127.0.0.1', done))
  // and another port of Loki's: a service that answers explains every port of its own
  const other = createServer()
  const lokiGrpc = ports({ SKYGGN_GRAFANA_OFFSET: offset }).lokiGrpc
  await new Promise(done => other.listen(lokiGrpc, '127.0.0.1', done))
  try {
    const cache = fakeCache(dir)
    const r = await cliAsync(['up'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 1)
    const compose = join(ROOT, 'grafana', 'docker-compose.yml')
    const lines = r.err.trim().split('; ')
    assert.equal(lines[0], 'prometheus, loki, tempo, otelcol and grafana already answer on their ports, not started by this command: ' +
      'use them as they are (status, sample, on and off work beside them), or stop them first (if Docker runs them: ' +
      `docker compose -f ${compose} down)`)
    // every taken port of an answering service is explained by it: none is listed apart
    assert.deepEqual(lines.slice(1), [])
    assert.ok(!existsSync(join(dir, 'data')))
  } finally {
    close()
    grpc.close()
    other.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('up names a taken port apart when its service does not answer', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset, ['tempo'])
  const ps = ports({ SKYGGN_GRAFANA_OFFSET: offset })
  const held = createServer()
  await new Promise(done => held.listen(ps.tempo, '127.0.0.1', done))
  try {
    const r = await cliAsync(['up'], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: fakeCache(dir), SKYGGN_GRAFANA_OFFSET: offset })
    assert.equal(r.code, 1)
    const lines = r.err.trim().split('; ')
    assert.match(lines[0], /^prometheus, loki, otelcol and grafana already answer on their ports/)
    assert.deepEqual(lines.slice(-1), [`port ${ps.tempo} for tempo is in use (SKYGGN_GRAFANA_TEMPO_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)`])
  } finally {
    close()
    held.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// start takes the way the stack ran, which up does not: up runs the native stack alone
test('with the stack down and Docker the way kept, on, sample, usage and note each name start, never up', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const config = join(dir, 'grafana.json')
  writeFileSync(config, JSON.stringify({ way: 'docker' }))
  const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'), SKYGGN_GRAFANA_CONFIG: config }
  try {
    const on = await cliAsync(['on'], env)
    assert.equal(on.code, 0, on.err)
    assert.ok(on.out.split('\n').includes('the stack is down: node scripts/grafana.mjs start'), on.out)
    const sample = await cliAsync(['sample'], env)
    assert.equal(sample.err.trim(), `nothing takes OTLP at http://127.0.0.1:${4318 + Number(offset)}: node scripts/grafana.mjs start`)
    const usage = await cliAsync(['usage'], env)
    assert.equal(usage.err.trim(), `the stack is not running here: prometheus does not answer at 127.0.0.1:${9090 + Number(offset)} (node scripts/grafana.mjs start)`)
    const note = await cliAsync(['note', 'made-up note'], env)
    assert.equal(note.err.trim(), `the stack is not running here: grafana does not answer at 127.0.0.1:${3000 + Number(offset)} (node scripts/grafana.mjs start)`)
    for (const r of [on, sample, usage, note]) assert.doesNotMatch(r.out + r.err, /grafana\.mjs up\b/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on beside a collector it did not start does not call the stack down', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') }
  try {
    const before = await cliAsync(['on'], env)
    assert.match(before.out, /the stack is down/)
    await cliAsync(['off'], env)
    const close = await strangerStack(offset)
    try {
      const r = await cliAsync(['on'], env)
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /the stack is down/)
    } finally {
      close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- start: the first run in one command ---

const COMPOSE = join(ROOT, 'grafana', 'docker-compose.yml')

// What the three stores answer about what they keep, keyed by path, as Prometheus, Loki and Tempo
// write it; a store handed no value keeps 7 days. Also written into the stub docker.
function keepAnswers(days, hours) {
  const d = Number(days) || 7
  const h = Number(hours) || d * 24
  return {
    '/api/v1/status/flags': JSON.stringify({ status: 'success', data: { 'storage.tsdb.retention.time': `${d}d` } }),
    '/config': `table_manager:\n  retention_period: 0s\nlimits_config:\n  retention_period: ${d * 24}h\n  max_query_length: 0s\n`,
    '/status/config': `backend_worker:\n  compaction:\n    block_retention: ${h}h0m0s\n`,
  }
}

// A `docker` that writes down what it was asked and answers as STUB_DOCKER says: `ok`, `refuse`
// (a shell outside the docker group), `nodaemon`, `nocompose`. Its `compose up -d` starts a
// process that answers on each readiness port the command handed it, as the real stack would, and
// its `compose down` ends it; `compose ps` names a container while one runs, or with STUB_PS.
// STUB_IMAGES makes every image be here already, STUB_UP_FAIL makes `compose up` fail before it
// touches anything, as a port taken by something else makes it. With `absent`, the folder holds no
// docker at all.
function stubDocker(dir, mode) {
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
  process.exit(0)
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
}
process.exit(0)
`, { mode: 0o755 })
  }
  return {
    PATH: bin,
    log: () => readFileSync(log, 'utf8'),
    envLog: () => readFileSync(envLog, 'utf8'),
    stop: () => killAll(readFileSync(pids, 'utf8').split('\n').filter(Boolean).map(Number)),
  }
}

// A data folder, a fake cache (whose programs exit at once, so a native start fails fast), free
// ports, a settings file, and a docker of the given kind first on the PATH.
async function startCase(mode) {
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
    done: () => { docker.stop(); rmSync(dir, { recursive: true, force: true }) },
  }
}

const lines = text => text.trim().split('\n')
const nativeFailed = /did not become ready; stopped the stack/

test('start uses a stack that already answers as it is, whoever started it, and says how to undo it', async () => {
  for (const [ps, first] of [
    ['', 'stack already up, not started by this command'],
    ['1', 'stack already up (Docker)'],
  ]) {
    const c = await startCase('ok')
    const close = await strangerStack(c.offset)
    try {
      // --native chooses how to start a stack; one already up is used whatever it says
      // a compose project is this stack only when it publishes the ports the command looks at
      const r = await cliAsync(['start', '--yes', '--native', '--settings', c.file], { ...c.env, STUB_PS: ps, ...(ps ? { STUB_OTHER: `skyggn-grafana:${c.ports.grafana}` } : {}) })
      assert.equal(r.code, 0, r.err)
      assert.equal(lines(r.out)[0], first)
      assert.equal(lines(r.out).at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
      assert.ok(!existsSync(join(c.dir, 'data')))
    } finally {
      close()
      c.done()
    }
  }
})

test('start runs the stack with Docker when Docker can be used here, on the ports the command looks for', async () => {
  const c = await startCase('ok')
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, COMPOSE_PROJECT_NAME: 'mine' })
    assert.equal(r.code, 0, r.err + r.out)
    const out = lines(r.out)
    assert.equal(out[0], 'starting the stack with Docker (the first time pulls its images, about 3.0 GB on disk)')
    assert.match(out[1], /^stack ready in \d+ s$/)
    // compose cannot add an offset: each port goes as its own variable
    assert.match(c.docker.log(), new RegExp(`^compose -p mine -f ${COMPOSE} up -d grafana=${c.ports.grafana} days=7 hours=168 role=Editor$`, 'm'))
    assert.equal(out.at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
    assert.ok(out.includes(`Grafana: http://127.0.0.1:${c.ports.grafana}`))
    assert.ok(out.includes('new Claude Code sessions send to it; a running one starts its export only when started again, but may take other changed settings at once'))
    assert.ok(out.includes('a sample session: node scripts/grafana.mjs sample'))
    const options = JSON.parse(readFileSync(c.file, 'utf8')).pluginConfigs.skyggn.options
    assert.equal(options.otlpEndpoint, `http://127.0.0.1:${c.ports.otlpHttp}`)
    assert.equal(options.grafanaUrl, `http://127.0.0.1:${c.ports.grafana}`)
    assert.ok(out.includes(`  + pluginConfigs.skyggn.options.grafanaUrl = "http://127.0.0.1:${c.ports.grafana}"`))
    // the native stack's folder is never made
    assert.ok(!existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('Docker is judged by dockerVerdict alone: each answer gives its line, and --docker stops with that line', async () => {
  const no = { error: Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' }), status: null, stdout: '', stderr: '' }
  const ok = { status: 0, stdout: 'Docker Compose version v5.7.0\n', stderr: '' }
  const failed = { status: 1, stdout: '', stderr: "docker: 'compose' is not a docker command." }
  const denied = { status: 1, stdout: '', stderr: 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock' }
  const Denied = { ...denied, stderr: 'Permission denied while trying to connect to the docker API at unix:///var/run/docker.sock' }
  const down = { status: 1, stdout: '', stderr: 'failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running' }
  const late = { status: null, error: Object.assign(new Error('spawnSync docker ETIMEDOUT'), { code: 'ETIMEDOUT' }), stdout: '', stderr: '' }
  const lines = {
    absent: 'no Docker here (no docker command): install Docker, or leave out --docker',
    nocompose: 'docker compose does not answer here: install Docker\'s compose plugin, or leave out --docker',
    refused: 'Docker refuses this shell (permission denied): after joining the docker group, log in again (or run newgrp docker), then run this again',
    nodaemon: 'Docker\'s daemon does not answer: start Docker, then run this again',
  }
  const said = (compose, info) => { const v = dockerVerdict(compose, info); return v.ok ? ['ok', v.compose] : [v.kind, v.line] }
  assert.deepEqual(said(no), ['absent', lines.absent])
  assert.deepEqual(said(failed), ['nocompose', lines.nocompose])
  assert.deepEqual(said(late), ['nocompose', lines.nocompose])
  assert.deepEqual(said(ok, denied), ['refused', lines.refused])
  assert.deepEqual(said(ok, Denied), ['refused', lines.refused])
  assert.deepEqual(said(ok, { ...denied, stderr: '', stdout: denied.stderr }), ['refused', lines.refused])
  assert.deepEqual(said(ok, down), ['nodaemon', lines.nodaemon])
  assert.deepEqual(said(ok, late), ['nodaemon', lines.nodaemon])
  assert.deepEqual(said(ok, { status: 0, stdout: '29.9.3\n', stderr: '' }), ['ok', 'Docker Compose version v5.7.0'])
  // the answers as child.mjs's run gives them, with `code` for `status`
  assert.deepEqual(said({ code: 0, stdout: 'Docker Compose version v5.7.0\n' }, { code: 0, stdout: '29.9.3' }), ['ok', 'Docker Compose version v5.7.0'])
  assert.deepEqual(said({ code: 0, stdout: 'x' }, { code: null, timedOut: true, stdout: '' }), ['nodaemon', lines.nodaemon])
  // and the command's own lines are dockerVerdict's: --docker stops with each
  for (const [mode, kind] of [['absent', 'absent'], ['nocompose', 'nocompose'], ['refuse', 'refused'], ['nodaemon', 'nodaemon']]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
      assert.deepEqual([r.code, r.err.trim()], [1, lines[kind]], mode)
    } finally {
      c.done()
    }
  }
})

test('with no docker command, start falls to the native stack and says why; with one that does not answer and no way remembered, it stops, naming --native, and writes nothing', async () => {
  for (const [mode, why] of [
    ['absent', 'no Docker here'],
    ['nocompose', 'no docker compose here'],
    ['refuse', 'Docker refuses this shell'],
    ['nodaemon', 'Docker\'s daemon does not answer'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, mode)
      if (mode === 'absent') {
        assert.equal(lines(r.out)[0], `starting the stack natively (${why})`, mode)
        // the fake programs exit at once: the native start was tried, and nothing was written
        assert.match(r.err, nativeFailed, mode)
      } else {
        assert.equal(r.out, '', mode)
        assert.match(r.err.trim(), new RegExp(`^${why}: .+ and run this again, or start --native to run the stack natively \\(which is then remembered\\)$`), mode)
      }
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/, mode)
      assert.ok(!existsSync(c.file), mode)
    } finally {
      c.done()
    }
  }
})

test('--docker stops in one line when Docker cannot work here; --native starts natively beside a usable Docker', async () => {
  for (const [mode, line] of [
    ['absent', 'no Docker here (no docker command): install Docker, or leave out --docker'],
    ['nocompose', 'docker compose does not answer here: install Docker\'s compose plugin, or leave out --docker'],
    ['refuse', 'Docker refuses this shell (permission denied): after joining the docker group, log in again (or run newgrp docker), then run this again'],
    ['nodaemon', 'Docker\'s daemon does not answer: start Docker, then run this again'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, mode)
      assert.equal(r.err.trim(), line)
      assert.equal(r.out, '', mode)
      assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')), mode)
    } finally {
      c.done()
    }
  }
  const c = await startCase('ok')
  try {
    const n = await cliAsync(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(lines(n.out)[0], 'starting the stack natively')
    assert.match(n.err, nativeFailed)
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    const d = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
    assert.equal(d.code, 0, d.err)
    assert.equal(lines(d.out)[0], 'starting the stack with Docker (the first time pulls its images, about 3.0 GB on disk)')
    const both = await cliAsync(['start', '--docker', '--native'], c.env)
    assert.equal(both.code, 1)
    assert.equal(both.err.trim(), '--docker and --native: choose one')
    const elsewhere = await cliAsync(['up', '--docker'], c.env)
    assert.equal(elsewhere.err.trim(), '--docker and --native are for start')
  } finally {
    c.done()
  }
})

test('off linux x86_64, --native says the native stack cannot run, and with no Docker so does start', async () => {
  const c = await startCase('absent')
  try {
    const arm = join(c.dir, 'arm.mjs')
    // Linux arm64, outside WSL
    writeFileSync(arm, "import os from 'node:os'\nimport { syncBuiltinESMExports } from 'node:module'\nObject.defineProperty(process, 'arch', { value: 'arm64' })\nos.release = () => '6.8.0-made-up-generic'\nsyncBuiltinESMExports()\n")
    const env = callerEnv({ ...c.env })
    delete env.WSL_DISTRO_NAME
    const run = args => spawnSync(process.execPath, ['--import', pathToFileURL(arm).href, CLI, ...args], { encoding: 'utf8', env })
    const n = run(['start', '--native', '--settings', c.file])
    assert.equal(n.status, 1)
    assert.equal(n.stderr.trim(), 'the native stack runs on linux x86_64 only: leave out --native to use Docker')
    const a = run(['start', '--settings', c.file])
    assert.equal(a.status, 1)
    assert.equal(a.stderr.trim(), 'no Docker here, and the native stack runs on linux x86_64 only: install Docker, then run this again')
    assert.ok(!existsSync(join(c.dir, 'data')) && !existsSync(c.file))
  } finally {
    c.done()
  }
})

test('start shows exactly what it then writes, the same lines on prints, and the flags reach the keys', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const before = '{\n    "model": "opus",\n    "env": {\n        "FOO": "1"\n    }\n}\n'
    writeFileSync(c.file, before)
    const twin = join(c.dir, 'twin.json')
    writeFileSync(twin, before)
    const flags = ['--reports', '--no-traces', '--details']
    const r = await cliAsync(['start', '--yes', ...flags, '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err)
    const out = lines(r.out)
    const shown = out.filter(l => l.startsWith('  + '))
    assert.equal(out[out.indexOf(shown[0]) - 1], `to write in ${c.file}:`)
    assert.equal(out[out.indexOf(shown.at(-1)) + 1], `written; as it was before this command first changed it: ${c.file}.before-skyggn-grafana`)
    // what landed in the file is what was shown, key for key
    const flat = (o, at = []) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, [...at, k]) : [[[...at, k].join('.'), v]]))
    const was = new Map(flat(JSON.parse(before)))
    const added = flat(JSON.parse(readFileSync(c.file, 'utf8'))).filter(([k]) => !was.has(k)).map(([k, v]) => `  + ${k} = ${JSON.stringify(v)}`)
    assert.deepEqual(added.sort(), [...shown].sort())
    // the same lines `on` prints for the same flags
    const on = cli(['on', ...flags, '--settings', twin], c.env)
    assert.deepEqual(on.out.split('\n').filter(l => l.startsWith('  + ')), shown)
    assert.equal(readFileSync(twin, 'utf8'), readFileSync(c.file, 'utf8'))
    const names = shown.map(l => l.slice(4, l.indexOf(' = ')))
    assert.ok(names.includes('pluginConfigs.skyggn.options.otlpReports'))
    assert.ok(names.includes('pluginConfigs.skyggn.options.grafanaUrl'))
    assert.ok(names.includes('env.OTEL_LOG_TOOL_DETAILS'))
    assert.ok(!names.includes('env.OTEL_TRACES_EXPORTER') && !names.includes('env.CLAUDE_CODE_ENHANCED_TELEMETRY_BETA'))
  } finally {
    close()
    c.done()
  }
})

test('start with no terminal to ask on and no --yes writes nothing, and says which command does', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const r = await cliAsync(['start', '--reports', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err)
    const out = lines(r.out)
    assert.ok(out.some(l => l.startsWith('  + ')))
    assert.ok(!out.some(l => l.startsWith('write these?')))
    assert.ok(out.includes(`nothing written: no terminal to ask on. node scripts/grafana.mjs on --reports --settings ${c.file} writes it`))
    assert.equal(out.at(-1), `stop the stack: node scripts/grafana.mjs stop --settings ${c.file}`)
    assert.ok(!existsSync(c.file))
  } finally {
    close()
    c.done()
  }
})

test('start says the managed settings file\'s line where it writes the export keys and where it finds them on, as on does: its OTEL_ keys, or the telemetry it turns off', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const managed = join(c.dir, 'managed settings.json')
    const env = { ...c.env, SKYGGN_GRAFANA_MANAGED_SETTINGS: managed }
    const otel = `${JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up.example', OTEL_LOGS_EXPORTER: 'otlp' } })}\n`
    writeFileSync(managed, otel, { mode: 0o444 })
    const line = managedLine(managed, ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_LOGS_EXPORTER'])
    const first = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err)
    const out = lines(first.out)
    assert.equal(out[out.indexOf(line) - 1], 'written', first.out)
    // found on: said after the line that says so
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(lines(again.out)[lines(again.out).indexOf(line) - 1], `already on in ${c.file}`, again.out)
    // on says the same line
    assert.ok(lines(cli(['on', '--settings', c.file], env).out).includes(line))
    assert.equal(readFileSync(managed, 'utf8'), otel)
    // telemetry turned off there: its own line in place of the keys', the value never printed
    for (const value of ['0', 'false', ' FALSE ', 'no', 'Off', 0, false]) {
      chmodSync(managed, 0o644)
      writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: value, OTEL_LOGS_EXPORTER: 'otlp' } }))
      for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
        assert.equal(r.code, 0, r.err)
        assert.ok(lines(r.out).includes(managedOffLine(managed)), `${JSON.stringify(value)}: ${r.out}`)
        assert.ok(!lines(r.out).some(l => l.includes(' sets ')), r.out)
      }
    }
    assert.equal(managedOffLine(managed), `${managed} turns Claude Code's telemetry off (CLAUDE_CODE_ENABLE_TELEMETRY): Claude Code's managed settings win over yours, as its documentation says, so Claude Code's own export, from the env keys skyggn writes, sends nothing here; skyggn's own records (the mod's otlpEndpoint) still go`)
    // a drop-in of the managed-settings.d folder beside the file wins over it: telemetry on there
    // again, so the keys' line names the drop-in for the key it sets last
    const drop = join(c.dir, 'managed-settings.d', '10-on.json')
    mkdirSync(dirname(drop))
    writeFileSync(drop, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp' } }))
    const r = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err)
    assert.ok(lines(r.out).includes(managedLine(drop, ['OTEL_LOGS_EXPORTER'])), r.out)
    assert.ok(!lines(r.out).includes(managedOffLine(managed)), r.out)
    rmSync(dirname(drop), { recursive: true })
    // text that is not a JSON object: named by start and on, as Claude Code refuses to start with it
    writeFileSync(managed, '{"env": ')
    for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
      assert.equal(r.code, 0, r.err)
      assert.deepEqual(lines(r.out).filter(l => l.includes('managed settings')), [`${managed} is not a JSON object: Claude Code refuses to start while it is there`], r.out)
    }
    // an empty file counts as an object with nothing in it: not named
    writeFileSync(managed, '')
    for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings|JSON object|refuses to start/, r.out)
    }
    // telemetry on, or no managed file: no such line
    for (const t of [JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1' } }), null]) {
      rmSync(managed, { force: true })
      if (t !== null) writeFileSync(managed, t)
      const r = await cliAsync(['start', '--settings', c.file], env)
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings|CLAUDE_CODE_ENABLE_TELEMETRY/, String(t))
    }
  } finally {
    close()
    c.done()
  }
})

test('the managed read takes CLAUDE_CODE_ENABLE_TELEMETRY as off at 0, false, no or off, in any casing', () => {
  const off = value => managedTelemetryOff({ CLAUDE_CODE_ENABLE_TELEMETRY: { value, file: '/m.json' } })
  for (const v of ['0', 'false', 'FALSE', ' 0 ', 'no', 'No', 'NO', 'off', 'Off', ' OFF ', 0, false]) assert.equal(off(v), true, JSON.stringify(v))
  for (const v of ['1', 'true', 'yes', 'on', '', 'nope', 'offline', 1, true, null]) assert.equal(off(v), false, JSON.stringify(v))
  assert.equal(managedTelemetryOff({}), false)
})

test('only y or yes writes', () => {
  for (const a of ['y', 'Y', 'yes', 'YES', ' yes ', 'Yes\r']) assert.ok(agreed(a), JSON.stringify(a))
  for (const a of ['', 'n', 'no', 'N', 'ye', 'yess', 'y y', 'sure', undefined, null]) assert.ok(!agreed(a), JSON.stringify(a))
})

// script(1), part of util-linux, runs the command on a pseudo-terminal and feeds it what it is given.
// Found on this PATH: the command's own PATH holds only the stub docker.
const SCRIPT = (process.env.PATH ?? '').split(':').map(d => join(d, 'script')).find(f => existsSync(f) && spawnSync(f, ['--version']).status === 0)

test('on a terminal, start asks once: y or yes writes, n or nothing writes nothing and says how to stop the stack', { skip: !SCRIPT && 'no script(1) here to give the command a terminal' }, async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    for (const [answer, writes] of [['n', false], ['', false], ['no', false], ['y', true], ['yes', true]]) {
      rmSync(c.file, { force: true })
      const command = [process.execPath, CLI, 'start', '--settings', c.file].map(a => `'${a}'`).join(' ')
      // not spawnSync: the stack that answers lives in this process
      const out = (await new Promise(done => {
        const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
        let text = ''
        child.stdout.on('data', d => { text += d })
        // the end of its input would end script's session: it stays open until the command is done
        const limit = setTimeout(() => child.kill('SIGKILL'), 30000)
        child.on('close', () => { clearTimeout(limit); done(text) })
        child.stdin.write(`${answer}\n`)
      })).replace(/\r/g, '')
      assert.equal(out.match(/write these\? \[y\/N\] /g)?.length, 1, `${answer}: ${out}`)
      assert.equal(existsSync(c.file), writes, `${answer}: ${out}`)
      if (writes) assert.match(out, /^undo: node scripts\/grafana\.mjs stop --settings \S+$/m)
      else {
        assert.match(out, /nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
        assert.match(out, /^stop the stack: node scripts\/grafana\.mjs stop --settings \S+$/m)
      }
    }
  } finally {
    close()
    c.done()
  }
})

test('a clash, a file that is not JSON and a read-only file stop start before it asks, or starts anything', async () => {
  const c = await startCase('ok')
  try {
    const cases = [
      ['{"env":{"OTEL_EXPORTER_OTLP_ENDPOINT":"http://elsewhere:4318"}}', 0o644, 'env.OTEL_EXPORTER_OTLP_ENDPOINT already holds "http://elsewhere:4318": nothing changed (--force overwrites)'],
      ['{bad', 0o644, `${c.file} is not valid JSON: nothing written`],
      ['{\n  "model": "opus"\n}\n', 0o444, `${c.file} is read-only: nothing written`],
    ]
    for (const [text, mode, line] of cases) {
      rmSync(c.file, { force: true })
      writeFileSync(c.file, text, { mode })
      const r = await cliAsync(['start', '--settings', c.file], c.env)
      assert.equal(r.code, 1, line)
      assert.equal(r.err.trim(), line)
      assert.equal(r.out, '')
      assert.equal(readFileSync(c.file, 'utf8'), text)
      assert.ok(!existsSync(`${c.file}.before-skyggn-grafana`))
      chmodSync(c.file, 0o644)
    }
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    assert.ok(!existsSync(join(c.dir, 'data')))
    // --force means what it means for on
    writeFileSync(c.file, cases[0][0])
    const close = await strangerStack(c.offset)
    try {
      const f = await cliAsync(['start', '--force', '--yes', '--settings', c.file], c.env)
      assert.equal(f.code, 0, f.err)
      assert.match(f.out, /^ {2}~ env\.OTEL_EXPORTER_OTLP_ENDPOINT: "http:\/\/elsewhere:4318" -> /m)
      // off would remove that key, not put back what it held: the copy has it
      assert.equal(lines(f.out).at(-1), `the values --force replaced are in ${c.file}.before-skyggn-grafana`)
      assert.match(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), /elsewhere:4318/)
    } finally {
      close()
    }
  } finally {
    c.done()
  }
})

test('a second start finds the stack up and the settings on, changes nothing, and says so', async () => {
  const c = await startCase('absent')
  const pids = []
  try {
    // a native stack of this command's, every service running from the cache
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    writeFileSync(join(data, '.skyggn-grafana'), '')
    await pause(200)
    const first = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(first.code, 0, first.err)
    assert.equal(lines(first.out)[0], 'stack already up (native)')
    assert.equal(lines(first.out).at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
    const text = readFileSync(c.file, 'utf8')
    writeFileSync(`${c.file}.before-skyggn-grafana`, 'marked')
    const again = await cliAsync(['start', '--settings', c.file], c.env)
    assert.equal(again.code, 0, again.err)
    assert.deepEqual(lines(again.out).slice(0, 2), ['stack already up (native)', `already on in ${c.file}`])
    assert.ok(!lines(again.out).some(l => l.startsWith('  + ') || l.startsWith('write these?') || l.startsWith('nothing written')))
    assert.equal(readFileSync(c.file, 'utf8'), text)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), 'marked')
    for (const p of pids) assert.ok(running(p), 'nothing was restarted')
  } finally {
    killAll(pids)
    c.done()
  }
})

test('a settings folder that cannot take a new file stops on and start before anything starts', async () => {
  const c = await startCase('ok')
  const locked = join(c.dir, 'locked')
  try {
    mkdirSync(locked)
    chmodSync(locked, 0o555)
    const file = join(locked, 's.json')
    const line = `${locked} cannot be written: nothing written`
    const on = cli(['on', '--settings', file], c.env)
    assert.equal(on.code, 1)
    assert.equal(on.err.trim(), line)
    const r = await cliAsync(['start', '--yes', '--settings', file], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), line)
    assert.equal(r.out, '')
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    assert.ok(!existsSync(join(c.dir, 'data')))
    // a folder not made yet is no reason to refuse: the nearest one there is can take it
    const deep = join(c.dir, 'new', 'folder', 's.json')
    assert.equal(cli(['on', '--settings', deep], c.env).code, 0)
    assert.ok(existsSync(deep))
  } finally {
    chmodSync(locked, 0o755)
    c.done()
  }
})

test('Ctrl-C at the question writes nothing and still says how to stop the stack', { skip: !SCRIPT && 'no script(1) here to give the command a terminal' }, async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    // exec: the command itself is what the terminal signals, not a shell that would die and take the terminal with it
    const command = `exec ${[process.execPath, CLI, 'start', '--settings', c.file].map(a => `'${a}'`).join(' ')}`
    const out = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let isSent = false
      child.stdout.on('data', d => {
        text += d
        // only once the question is out: the terminal turns the key into the signal
        if (!isSent && text.includes('write these? [y/N] ')) {
          isSent = true
          child.stdin.write('\x03')
        }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 30000)
      child.on('close', () => { clearTimeout(limit); done(text) })
    })).replace(/\r/g, '')
    assert.ok(!existsSync(c.file), out)
    assert.match(out, /nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
    assert.match(out, /^stop the stack: /m)
  } finally {
    close()
    c.done()
  }
})

test('start says a first Docker run pulls only while an image is missing', async () => {
  const c = await startCase('ok')
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, STUB_IMAGES: '1' })
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'starting the stack with Docker')
  } finally {
    c.done()
  }
})

test('beside a stack partly up that it did not start, start begins no native one and says what to do', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset, ['grafana'])
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.equal(r.err.trim(), `prometheus, loki, tempo and otelcol already answer, not started by this command, and grafana does not: start the rest where they run (if Docker runs them: docker compose -f ${COMPOSE} up -d), or stop them first (docker compose -f ${COMPOSE} down)`)
    assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')))
  } finally {
    close()
    c.done()
  }
})

// --- stop: what start did, undone ---

// The command line start printed after `undo: `, run as a person would paste it.
function undoArgs(out) {
  const line = lines(out).find(l => l.startsWith('undo: '))
  assert.ok(line, out)
  const words = line.slice('undo: '.length).split(' ')
  assert.deepEqual(words.slice(0, 2), ['node', 'scripts/grafana.mjs'], line)
  return words.slice(2)
}

// Whether something still listens on the port: a port that cannot be bound is taken.
const taken = port => new Promise(done => {
  const s = createServer().once('error', () => done(true)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(false)))
})

const SESSIONS = 'sessions already running keep their export until they end, and skyggn\'s sending until /reload-plugins'
const BEFORE = '{\n    "model": "opus",\n    "env": {\n        "FOO": "1"\n    }\n}\n'

for (const named of [true, false]) {
  test(`start, then the undo line it prints (${named ? 'with --settings' : 'the file from the environment'}), takes the export out and stops the native stack, the collector first`, async () => {
    const c = await startCase('absent')
    const pids = []
    try {
      const data = c.env.SKYGGN_GRAFANA_DATA
      const log = join(c.dir, 'order.log')
      // a native stack of this command's; each service writes down when TERM reached it
      for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), `trap 'echo ${s} >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
      writeFileSync(join(data, '.skyggn-grafana'), '')
      writeFileSync(c.file, BEFORE)
      await pause(200)
      const env = named ? c.env : { ...c.env, SKYGGN_GRAFANA_SETTINGS: c.file }
      const r = await cliAsync(['start', '--yes', ...(named ? ['--settings', c.file] : [])], env)
      assert.equal(r.code, 0, r.err)
      const args = undoArgs(r.out)
      assert.deepEqual(args, named ? ['stop', '--settings', c.file] : ['stop'])
      const added = lines(r.out).filter(l => l.startsWith('  + ')).map(l => l.slice(4, l.indexOf(' = ')))
      assert.ok(added.includes('pluginConfigs.skyggn.options.grafanaUrl'))
      const s = await cliAsync(args, env)
      assert.equal(s.code, 0, s.err)
      assert.equal(s.err, '')
      assert.deepEqual(lines(s.out), [
        `off: ${c.file}`,
        ...added.map(k => `  - ${k}`),
        'stopped prometheus, loki, tempo, otelcol, grafana',
        `data kept in ${data}; node scripts/grafana.mjs reset --yes deletes it`,
        SESSIONS,
      ])
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
      await pause(200)
      for (const p of pids) assert.ok(!running(p), `pid ${p} stopped`)
      assert.equal(readFileSync(log, 'utf8').trim().split('\n')[0], 'otelcol')
      assert.ok(existsSync(join(data, '.skyggn-grafana')), 'the data stays')
      // a second stop finds nothing to do
      const again = await cliAsync(args, env)
      assert.equal(again.code, 0, again.err)
      assert.deepEqual(lines(again.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    } finally {
      killAll(pids)
      c.done()
    }
  })
}

test('stop takes down a stack Docker runs for this compose project, the volumes kept, and the export goes all the same', async () => {
  const c = await startCase('ok')
  try {
    writeFileSync(c.file, BEFORE)
    const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
    const r = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err)
    assert.ok(await taken(c.ports.grafana))
    const s = await cliAsync(undoArgs(r.out), env)
    assert.equal(s.code, 0, s.err)
    const out = lines(s.out)
    assert.equal(out[0], `off: ${c.file}`)
    assert.deepEqual(out.slice(-3), [
      'stopped the Docker stack (compose project mine)',
      `data kept in Docker's volumes; docker compose -p mine -f ${COMPOSE} down -v deletes it`,
      SESSIONS,
    ])
    assert.match(c.docker.log(), new RegExp(`^compose -p mine -f ${COMPOSE} down$`, 'm'))
    assert.doesNotMatch(c.docker.log(), /down -v/)
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    assert.ok(!(await taken(c.ports.grafana)), 'nothing answers')
    const again = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.deepEqual(lines(again.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
    assert.equal(c.docker.log().match(/ down$/gm).length, 1, 'the second stop took nothing down')
    // a down that fails leaves the stack running, and says so with what compose said
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    const failed = await cliAsync(['stop', '--settings', c.file], { ...env, STUB_DOWN_FAIL: '1' })
    assert.equal(failed.code, 1)
    const out2 = lines(failed.out)
    assert.equal(out2[0], `off: ${c.file}`)
    assert.deepEqual(out2.slice(-2), [`still running: docker compose -p mine -f ${COMPOSE} down failed: Error response from daemon: cannot stop container: permission denied`, SESSIONS], failed.out)
    assert.ok(!out2.some(l => l.startsWith('stopped') || l.startsWith('data kept')), failed.out)
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
  } finally {
    c.done()
  }
})

test('beside a stack it cannot stop from here, stop takes the export out, leaves the stack, says what stops it and exits 1', async () => {
  const cases = [
    // once Docker lets the shell in, stop finds the project itself: no project is guessed here
    ['refuse', {}, (g, f) => `still running: the stack at http://127.0.0.1:${g}, not started by this command, and Docker refuses this shell. If Docker runs it: log in again (or run newgrp docker), then node scripts/grafana.mjs stop --settings ${f} again`],
    ['absent', {}, g => `still running: the stack at http://127.0.0.1:${g}, not started by this command: stop it where it was started`],
    ['ok', {}, g => `still running: the stack at http://127.0.0.1:${g}, started neither by this command nor by Docker here: stop it where it was started`],
    ['ok', { other: 'other' }, g => `still running: the stack at http://127.0.0.1:${g}, Docker compose project other, not skyggn-grafana: docker compose -p other -f ${COMPOSE} down stops it`],
    // its own project, answering, with no container `compose ps` lists: named all the same, never called someone else's
    ['ok', { other: 'skyggn-grafana' }, g => `still running: the stack at http://127.0.0.1:${g}, Docker compose project skyggn-grafana: docker compose -p skyggn-grafana -f ${COMPOSE} down stops it`],
  ]
  for (const [mode, { other }, line] of cases) {
    const c = await startCase(mode)
    const close = await strangerStack(c.offset)
    try {
      writeFileSync(c.file, BEFORE)
      assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
      const env = other ? { ...c.env, STUB_OTHER: `${other}:${c.ports.grafana}` } : c.env
      const s = await cliAsync(['stop', '--settings', c.file], env)
      assert.equal(s.code, 1, mode)
      const out = lines(s.out)
      assert.equal(out[0], `off: ${c.file}`, mode)
      assert.deepEqual(out.slice(-2), [line(c.ports.grafana, c.file), SESSIONS], mode)
      assert.ok(!out.includes('nothing was running'), mode)
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE, mode)
      assert.doesNotMatch(c.docker.log(), / down$/m, mode)
      assert.ok(await taken(c.ports.grafana), `${mode}: the stack still runs`)
    } finally {
      close()
      c.done()
    }
  }
})

test('stop with nothing running and nothing on says so in two lines, changes nothing, and again', async () => {
  const c = await startCase('ok')
  try {
    writeFileSync(c.file, BEFORE, { mode: 0o640 })
    const missing = join(c.dir, 'none.json')
    for (const file of [c.file, c.file, missing]) {
      const s = await cliAsync(['stop', '--settings', file], c.env)
      assert.equal(s.code, 0, s.err)
      assert.equal(s.out, `export and sending already off in ${file}\nnothing was running\n`)
    }
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    assert.equal(statSync(c.file).mode & 0o777, 0o640)
    assert.ok(!existsSync(missing) && !existsSync(`${c.file}.before-skyggn-grafana`))
    assert.doesNotMatch(c.docker.log(), / down$/m)
    assert.ok(!existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('a file that is not JSON, a read-only file and a folder that cannot be written stop it before anything is stopped', async () => {
  const c = await startCase('ok')
  const pids = []
  const locked = join(c.dir, 'locked')
  try {
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    const on = settingsOn(BEFORE, exportKeys(c.ports.otlpHttp)).text
    mkdirSync(locked)
    const inLocked = join(locked, 's.json')
    writeFileSync(inLocked, on)
    chmodSync(locked, 0o555)
    await pause(200)
    const cases = [
      [c.file, '{bad', 0o644, `${c.file} is not valid JSON: nothing written`],
      [c.file, on, 0o444, `${c.file} is read-only: nothing written`],
      [inLocked, on, null, `${locked} cannot be written: nothing written`],
    ]
    for (const [file, text, mode, line] of cases) {
      if (mode !== null) {
        rmSync(file, { force: true })
        writeFileSync(file, text, { mode })
      }
      // a Docker stack of this project as well: had stop gone on, it would have taken it down
      const s = await cliAsync(['stop', '--settings', file], { ...c.env, STUB_PS: '1' })
      assert.equal(s.code, 1, line)
      assert.equal(s.err.trim(), line)
      assert.equal(s.out, '', line)
      assert.equal(readFileSync(file, 'utf8'), text, line)
      for (const p of pids) assert.ok(running(p), `${line}: pid ${p} still runs`)
    }
    assert.doesNotMatch(c.docker.log(), / down$/m)
    const part = await cliAsync(['stop', '--reports', '--settings', c.file], c.env)
    assert.equal(part.code, 1)
    assert.equal(part.err.trim(), 'stop takes all of on\'s keys out: --reports is not for it (off --reports, --claude-only and --skyggn-only take out a part)')
  } finally {
    chmodSync(locked, 0o755)
    killAll(pids)
    c.done()
  }
})

test('stop names and keeps a value someone changed, takes out the rest, and still stops the stack', async () => {
  const c = await startCase('absent')
  const pids = []
  try {
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    const on = JSON.parse(settingsOn('{}\n', exportKeys(c.ports.otlpHttp)).text)
    on.env.OTEL_METRIC_EXPORT_INTERVAL = '60000'
    writeFileSync(c.file, JSON.stringify(on, null, 2) + '\n')
    await pause(200)
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 0, s.err)
    const out = s.out.split('\n')
    assert.equal(out[0], `off: ${c.file}`)
    assert.equal(out.find(l => l.includes('kept')), '  kept env.OTEL_METRIC_EXPORT_INTERVAL = "60000" (not the value on writes)')
    assert.ok(!out.includes('  - env.OTEL_METRIC_EXPORT_INTERVAL'))
    assert.ok(out.includes('stopped prometheus, loki, tempo, otelcol, grafana'))
    assert.deepEqual(JSON.parse(readFileSync(c.file, 'utf8')), { env: { OTEL_METRIC_EXPORT_INTERVAL: '60000' } })
    await pause(200)
    for (const p of pids) assert.ok(!running(p), `pid ${p} stopped`)
    // and the next stop says the kept value is all there is
    const again = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(again.out, `nothing to remove in ${c.file}\n  kept env.OTEL_METRIC_EXPORT_INTERVAL = "60000" (not the value on writes)\nnothing was running\n`)
  } finally {
    killAll(pids)
    c.done()
  }
})

test('stop leaves this compose project alone when it runs on other ports than the command\'s', async () => {
  const c = await startCase('ok')
  try {
    // compose lists a container of the project, and what it publishes is not one of these ports
    const elsewhere = Number(c.ports.grafana) + 7
    const s = await cliAsync(['stop', '--settings', c.file], { ...c.env, STUB_PS: '1', STUB_OTHER: `skyggn-grafana:${elsewhere}` })
    assert.equal(s.code, 0, s.err)
    assert.deepEqual(lines(s.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
    assert.doesNotMatch(c.docker.log(), / down$/m)
  } finally {
    c.done()
  }
})

test('a settings file on made from nothing is removed again by off and by stop; one that was there stays', async () => {
  const c = await startCase('absent')
  try {
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    assert.ok(existsSync(c.file) && !existsSync(`${c.file}.before-skyggn-grafana`))
    assert.equal(cli(['off', '--settings', c.file], c.env).code, 0)
    assert.ok(!existsSync(c.file))
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 0, s.err)
    assert.ok(!existsSync(c.file))
    // a file that was there, an empty object too, stays a file
    writeFileSync(c.file, '{}\n')
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    assert.equal(cli(['off', '--settings', c.file], c.env).code, 0)
    assert.equal(readFileSync(c.file, 'utf8'), '{}\n')
  } finally {
    c.done()
  }
})

test('a file made from nothing leaves nothing beside it, and its mark counts only for the file this command wrote', async () => {
  const c = await startCase('absent')
  const beside = () => readdirSync(dirname(c.file)).filter(name => name.startsWith('s.json')).sort()
  const on = () => cli(['on', '--settings', c.file], c.env)
  const off = () => cli(['off', '--settings', c.file], c.env)
  try {
    // an older copy beside a missing file would say there was one: it goes with the first write
    writeFileSync(`${c.file}.before-skyggn-grafana`, 'stale')
    assert.equal(on().code, 0)
    assert.deepEqual(beside(), ['s.json', 's.json.made-by-skyggn-grafana'])
    assert.equal(off().code, 0)
    assert.deepEqual(beside(), [])
    // made by on, removed by hand, and a file of the person's own put there: theirs, copied and kept
    assert.equal(on().code, 0)
    rmSync(c.file)
    const theirs = '{"env":{"CLAUDE_CODE_ENABLE_TELEMETRY":"1"}}\n'
    writeFileSync(c.file, theirs)
    const again = on()
    assert.equal(again.code, 0, again.err)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), theirs)
    assert.ok(!existsSync(`${c.file}.made-by-skyggn-grafana`))
    assert.equal(off().code, 0)
    assert.ok(existsSync(c.file), 'a file the person wrote is never removed')
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), theirs)
    // made by on, then written over by the person with none of on's keys: off has nothing to
    // remove and the mark goes; the next on copies their file
    rmSync(c.file)
    rmSync(`${c.file}.before-skyggn-grafana`)
    assert.equal(on().code, 0)
    writeFileSync(c.file, '{"model":"opus"}\n')
    assert.match(off().out, /^nothing to remove in /m)
    assert.ok(!existsSync(`${c.file}.made-by-skyggn-grafana`))
    assert.equal(on().code, 0)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), '{"model":"opus"}\n')
    assert.equal(off().code, 0)
    assert.deepEqual(JSON.parse(readFileSync(c.file, 'utf8')), { model: 'opus' })
    // made by on and added to by on again: still this command's, and off removes it
    rmSync(c.file)
    rmSync(`${c.file}.before-skyggn-grafana`)
    assert.equal(on().code, 0)
    assert.equal(cli(['on', '--reports', '--settings', c.file], c.env).code, 0)
    assert.deepEqual(beside(), ['s.json', 's.json.made-by-skyggn-grafana'])
    assert.equal(off().code, 0)
    assert.deepEqual(beside(), [])
  } finally {
    c.done()
  }
})

test('status names its own stack under Docker, and a stranger\'s as not started by this command', async () => {
  for (const [ps, word] of [['1', '(Docker)'], ['', '(not started by this command)']]) {
    const c = await startCase('ok')
    const close = await strangerStack(c.offset)
    try {
      const r = await cliAsync(['status', '--settings', c.file], { ...c.env, STUB_PS: ps, ...(ps ? { STUB_OTHER: `skyggn-grafana:${c.ports.grafana}` } : {}) })
      assert.equal(r.code, 0, r.err)
      for (const service of SERVICES) assert.ok(lines(r.out).some(l => l.startsWith(service) && l.includes(' up ') && l.endsWith(word)), `${service}: ${r.out}`)
      // and where its data is: Docker's volumes, not the native stack's folder
      const data = lines(r.out).find(l => l.startsWith('data'))
      if (ps) assert.match(data, /^data +Docker's volumes \(compose project skyggn-grafana\)$/)
      else assert.ok(data.endsWith(`${join(c.dir, 'data')} (none yet)`), data)
    } finally {
      close()
      c.done()
    }
  }
})

// With a stack that answers, status asks it between its lines, so the later lines are written
// after `head` has left.
test('a reader that leaves early (| head) ends the command quietly', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset)
  try {
    const env = callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') })
    const r = await new Promise(done => {
      const child = spawn('bash', ['-c', `set -o pipefail; "${process.execPath}" "${CLI}" status | head -1`], { env })
      let out = ''
      let err = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { err += d })
      child.on('close', code => done({ code, out, err }))
    })
    assert.equal(r.err, '')
    assert.equal(r.code, 0)
    assert.match(r.out, /^prometheus +up/)
  } finally {
    close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('help lines its commands up', () => {
  const rows = cli([]).out.split('\n').filter(l => /^ {2}\S/.test(l))
  assert.ok(rows.length >= 8, rows.join('\n'))
  // each command, then its words from the same column
  assert.deepEqual([...new Set(rows.map(l => l.match(/^ {2}\S+(?: \S+)*? {2,}/)?.[0].length))], [16], rows.join('\n'))
})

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

// The native stack for real but for the programs: the command is run with a loader that has each
// program of the fake cache run a small server in its place, still as that program, so `up`, the
// pid files and `down` work as they do. Each answers its readiness address, and the stores say what
// their rendered config or flag tells them to keep. Every start is written down in `starts`.
function servedStack(dir) {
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
// Loki with no data at all (seen on Loki 3.7.10), Prometheus an empty list, Tempo an empty list
const path = q => q.url.split('?')[0]
const names = q => path(q).endsWith('/values') ? (path(q).startsWith('/api/v2/search/tag/') ? '{"tagValues":[]}' : path(q).includes('/label/') ? (service === 'loki' ? '{"status":"success"}' : '{"status":"success","data":[]}') : undefined) : undefined
createServer((q, r) => { q.resume(); r.end(answer[q.url]?.() ?? names(q) ?? (q.url.startsWith('/loki/') ? '{"data":{"result":[]}}' : '{}')) })
  .listen(Number(port), '127.0.0.1', () => appendFileSync(${JSON.stringify(starts)}, service + '\\n'))
`)
  const loader = join(dir, 'served.mjs')
  writeFileSync(loader, `import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
const real = cp.spawn
const cache = process.env.SKYGGN_GRAFANA_CACHE + '/'
cp.spawn = (bin, args, opts) => (String(bin).startsWith(cache)
  ? real(bin, ['-c', '"$1" "$2" "$0" "\${@:3}" & wait', bin, ${JSON.stringify(process.execPath)}, ${JSON.stringify(serve)}, ...args], opts)
  : real(bin, args, opts))
syncBuiltinESMExports()
`)
  const run = (args, env, cli = CLI) => new Promise(done => {
    const child = spawn(process.execPath, ['--import', pathToFileURL(loader).href, cli, ...args], { env: callerEnv({ ...env }) })
    child.stdin.end()
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
  return { run, starts: () => readFileSync(starts, 'utf8').trim().split('\n').filter(Boolean) }
}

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

// --- Alloy as the collector, and forwarding a copy to a remote ---

const COMPOSE_ALLOY = join(ROOT, 'grafana', 'docker-compose.alloy.yml')

// A free block of ports with Alloy's own port free too.
async function alloyOffset() {
  for (let i = 0; i < 50; i++) {
    const offset = await freeOffset()
    const port = 12345 + Number(offset)
    if (port > 65535) continue
    const ok = await new Promise(done => {
      const s = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(true)))
    })
    if (ok) return offset
  }
  throw new Error('no free ports')
}

// A start case whose ports leave room for Alloy's, with a made-up token file beside the config
// file, as the command looks for it by default: mode 600, ending in a line break.
async function alloyCase(mode) {
  const c = await startCase(mode)
  c.offset = await alloyOffset()
  c.env.SKYGGN_GRAFANA_OFFSET = c.offset
  c.ports = ports({ SKYGGN_GRAFANA_OFFSET: c.offset })
  c.alloyPort = 12345 + Number(c.offset)
  c.token = `glc_spec_${Math.random().toString(36).slice(2)}_MADEUP`
  c.tokenFile = join(c.dir, 'remote.token')
  writeFileSync(c.tokenFile, `${c.token}\n`, { mode: 0o600 })
  c.saved = () => (existsSync(c.env.SKYGGN_GRAFANA_CONFIG) ? JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')) : undefined)
  return c
}

const procText = (pid, what) => { try { return readFileSync(`/proc/${pid}/${what}`, 'utf8').replace(/\0/g, ' ') } catch { return '' } }
// every process of a group: its leader and what it started
const groupOf = pid => readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => {
  try { return readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[3] === String(pid) } catch { return false }
})
const pidOf = (data, s) => Number(readFileSync(join(data, 'run', `${s}.pid`), 'utf8'))
const exeOf = pid => { try { return realpathSync(`/proc/${pid}/exe`) } catch { return '' } }
const stopServed = async (c, cli = CLI) => {
  await cliAsync(['down'], c.env, cli)
  for (const svc of SERVICES) { try { killAll([pidOf(c.env.SKYGGN_GRAFANA_DATA, svc)]) } catch {} }
  c.done()
}

test('with neither flag nothing of Alloy is fetched, started, written or said', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  try {
    const r = await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.doesNotMatch(r.out, /alloy|forward/i)
    assert.deepEqual([...s.starts()].sort(), [...SERVICES].sort())
    assert.ok(exeOf(pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol')).endsWith('/otelcol'))
    assert.ok(!existsSync(join(c.env.SKYGGN_GRAFANA_DATA, 'alloy')) && !existsSync(join(c.env.SKYGGN_GRAFANA_DATA, 'conf-alloy')))
    assert.ok(!existsSync(join(c.env.SKYGGN_GRAFANA_DATA, 'run', 'otelcol.kind')))
    // nothing listens on Alloy's port, and the config file holds the way the stack runs alone
    assert.ok(await new Promise(done => { const x = createServer().once('error', () => done(false)).listen({ port: c.alloyPort, host: '127.0.0.1' }, () => x.close(() => done(true))) }))
    assert.deepEqual(c.saved(), { way: 'native' })
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.match(st.out, /^otelcol {6}up {4}http:\/\/127\.0\.0\.1:/m)
    assert.doesNotMatch(st.out, /alloy|forward/i)
    const d = await s.run(['down'], c.env)
    assert.equal(d.out.trim(), `stopped prometheus, loki, tempo, otelcol, grafana; data kept in ${c.env.SKYGGN_GRAFANA_DATA}`)
  } finally {
    await stopServed(c)
  }
})

test('up --alloy puts Alloy in the collector\'s place alone, remembered; a later up keeps it; --plain goes back; the stores stay up', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    assert.equal((await s.run(['up'], c.env)).code, 0)
    const stores = ['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc))
    writeFileSync(join(data, 'loki', 'kept.txt'), 'the data')
    const a = await s.run(['up', '--alloy'], c.env)
    assert.equal(a.code, 0, a.err + a.out)
    assert.deepEqual(lines(a.out).slice(0, 6).map(l => l.replace(/\d+\.\d s$/, 'N s')), [
      'the collector becomes alloy: restarting it, the stores stay up',
      'prometheus already running', 'loki       already running', 'tempo      already running', 'grafana    already running',
      'alloy      ready     N s',
    ])
    assert.deepEqual(s.starts().slice(5), ['alloy'])
    assert.deepEqual(['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc)), stores)
    assert.equal(readFileSync(join(data, 'loki', 'kept.txt'), 'utf8'), 'the data')
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'native' })
    // Alloy as it runs: its own program, usage report off, its port and storage, the template copied beside the data
    const pid = pidOf(data, 'otelcol')
    assert.ok(exeOf(pid).endsWith(`/${ALLOY.id}/${ALLOY.bin}`))
    const argv = procText(pid, 'cmdline')
    for (const flag of ['run', join(data, 'conf-alloy', 'local.alloy'), `--server.http.listen-addr=127.0.0.1:${c.alloyPort}`, `--storage.path=${join(data, 'alloy')}`,
      '--disable-reporting', '--stability.level=public-preview', '--feature.component-shutdown-deadline=5s']) assert.ok(argv.includes(flag), flag)
    assert.equal(readFileSync(join(data, 'conf-alloy', 'local.alloy'), 'utf8'), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
    // a second run, and a plain up, change nothing
    for (const args of [['up', '--alloy'], ['up']]) {
      const again = await s.run(args, c.env)
      assert.equal(again.out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`, args.join(' '))
    }
    assert.equal(s.starts().length, 6)
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.match(st.out, new RegExp(`^alloy {8}up {4}http://127\\.0\\.0\\.1:${c.ports.otlpHttp} \\(grpc 127\\.0\\.0\\.1:${c.ports.otlpGrpc}\\)$`, 'm'))
    assert.doesNotMatch(st.out, /^otelcol|^forward/m)
    // the sample goes through it as through the plain one
    const sm = await s.run(['sample'], c.env)
    assert.equal(sm.code, 0, sm.err)
    const p = await s.run(['up', '--plain'], c.env)
    assert.equal(p.code, 0, p.err + p.out)
    assert.equal(lines(p.out)[0], 'the collector becomes the plain one again: restarting it, the stores stay up')
    assert.match(p.out, /^otelcol {4}ready/m)
    assert.deepEqual(s.starts().slice(6), ['otelcol'])
    assert.deepEqual(['prometheus', 'loki', 'tempo', 'grafana'].map(svc => pidOf(data, svc)), stores)
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    assert.equal((await s.run(['up', '--plain'], c.env)).out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    // down names what it stopped
    assert.equal((await s.run(['up', '--alloy'], c.env)).code, 0)
    const d = await s.run(['down'], c.env)
    assert.equal(d.out.trim(), `stopped prometheus, loki, tempo, alloy, grafana; data kept in ${data}`)
    assert.ok(!existsSync(join(data, 'run', 'otelcol.kind')))
    // status of a stopped stack names the one remembered
    assert.match((await s.run(['status', '--settings', c.file], c.env)).out, /^alloy {8}down/m)
  } finally {
    await stopServed(c)
  }
})

test('start --alloy and --plain under Docker: the override as a second file, only the collector\'s label changes, and stop takes either down', async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const ups = () => c.docker.log().split('\n').filter(l => l.includes(' up -d '))
  const labels = () => Object.fromEntries(readFileSync(join(c.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t')))
  try {
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    const plain = labels()
    assert.ok(!ups()[0].includes('alloy'), ups()[0])
    const a = await cliAsync(['start', '--alloy', '--settings', c.file], env)
    assert.equal(a.code, 0, a.err + a.out)
    assert.deepEqual(lines(a.out).slice(0, 3).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (Docker)', 'the collector becomes alloy: restarting it, the stores stay up', 'stack ready in N s',
    ])
    assert.equal(ups().length, 2)
    assert.ok(ups()[1].startsWith(`compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} up -d `), ups()[1])
    assert.ok(ups()[1].endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=local.alloy`), ups()[1])
    const alloy = labels()
    assert.deepEqual(SERVICES.filter(s => alloy[s] !== plain[s]), ['otelcol'])
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'docker' })
    assert.ok(!(await cliAsync(['start', '--settings', c.file], env)).out.includes('restarting'))
    assert.equal(ups().length, 2)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.match(st.out, /^alloy {8}up {4}.*\(Docker\)$/m)
    const p = await cliAsync(['start', '--plain', '--settings', c.file], env)
    assert.equal(lines(p.out)[1], 'the collector becomes the plain one again: restarting it, the stores stay up')
    assert.ok(!ups()[2].includes('alloy'), ups()[2])
    assert.deepEqual(labels(), plain)
    // stop hands compose the override while Alloy is remembered, so its service and volume go
    assert.equal((await cliAsync(['start', '--alloy', '--settings', c.file], env)).code, 0)
    const sp = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(sp.code, 0, sp.err + sp.out)
    assert.ok(c.docker.log().split('\n').some(l => l === `compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down`), c.docker.log())
    assert.ok(lines(sp.out).includes(`data kept in Docker's volumes; docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it`), sp.out)
    // after --plain, Alloy's volume is still there: the line that deletes the data names both files,
    // since down -v with the base file alone leaves mine_alloy and what waits in it
    assert.equal((await cliAsync(['start', '--plain', '--settings', c.file], env)).code, 0)
    assert.deepEqual(c.saved(), { way: 'docker' })
    const pp = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(pp.code, 0, pp.err + pp.out)
    assert.ok(c.docker.log().split('\n').includes(`compose -p mine -f ${COMPOSE} down`), c.docker.log())
    const all = `docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v`
    assert.ok(lines(pp.out).includes(`data kept in Docker's volumes; ${all} deletes it`), pp.out)
    // and that line, run, leaves no volume of the project; the base file's alone would have left mine_alloy
    const volumes = () => readFileSync(join(c.dir, 'docker.pids.volumes'), 'utf8').split('\n').filter(Boolean).sort()
    assert.deepEqual(volumes(), ['mine_alloy', 'mine_grafana', 'mine_loki', 'mine_prometheus', 'mine_tempo'])
    spawnSync('docker', ['compose', '-p', 'mine', '-f', COMPOSE, 'down', '-v'], { env: callerEnv({ PATH: `${c.docker.PATH}:${process.env.PATH}` }) })
    assert.deepEqual(volumes(), ['mine_alloy'])
    spawnSync('docker', all.split(' ').slice(1), { env: callerEnv({ PATH: `${c.docker.PATH}:${process.env.PATH}` }) })
    assert.deepEqual(volumes(), [])
    // with no volume of Alloy's left, the base file alone is named, as with no Alloy
    assert.equal((await cliAsync(['start', '--settings', c.file], env)).code, 0)
    const bare = await cliAsync(['stop', '--settings', c.file], env)
    assert.ok(lines(bare.out).includes(`data kept in Docker's volumes; docker compose -p mine -f ${COMPOSE} down -v deletes it`), bare.out)
  } finally {
    c.done()
  }
})

test('Alloy is fetched only when first asked for, its size said first, checked against its sum and unpacked beside the others', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  // the plain builds are there, Alloy is not
  mkdirSync(join(c.dir, 'two'))
  const cache = fakeCache(join(c.dir, 'two'), { alloy: false })
  const zip = zipOf([{ name: ALLOY.bin, data: readFileSync('/bin/bash'), deflate: true }])
  writeFileSync(join(c.dir, 'alloy.zip'), zip)
  const fetched = join(c.dir, 'fetched.log')
  // fetch serves the stand-in zip and writes down every address asked; `pin` makes the stand-in the pinned build
  const stub = (pin) => {
    const file = join(c.dir, `fetch-${pin}.mjs`)
    writeFileSync(file, `import { appendFileSync, readFileSync } from 'node:fs'
import { ALLOY } from ${JSON.stringify(pathToFileURL(join(ROOT, 'scripts', 'lib', 'grafana.mjs')).href)}
const real = globalThis.fetch
${pin ? `ALLOY.sha256 = ${JSON.stringify(createHash('sha256').update(zip).digest('hex'))}` : ''}
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://')) return real(url, opts)
  appendFileSync(${JSON.stringify(fetched)}, url + '\\n')
  return new Response(readFileSync(${JSON.stringify(join(c.dir, 'alloy.zip'))}))
}
`)
    return file
  }
  const s = servedStack(c.dir)
  const env = { ...c.env, SKYGGN_GRAFANA_CACHE: cache }
  const run = (args, pin) => new Promise(done => {
    const loader = join(c.dir, 'served.mjs')
    const child = spawn(process.execPath, ['--import', pathToFileURL(stub(pin)).href, '--import', pathToFileURL(loader).href, CLI, ...args], { env: callerEnv({ ...env }) })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
  try {
    // a plain up fetches nothing
    assert.equal((await run(['up'], false)).code, 0)
    assert.ok(!existsSync(fetched))
    // a zip that is not the pinned one is refused, nothing unpacked
    const bad = await run(['up', '--alloy'], false)
    assert.equal(bad.code, 1)
    assert.deepEqual(lines(bad.out), ['fetching alloy-1.22.0 (181 MB; the plain collector is 47.7 MB)'])
    assert.equal(bad.err.trim(), `${ALLOY.url} does not match its pinned sha256: nothing unpacked`)
    // the plain collector still runs: nothing was stopped for a download that failed
    assert.ok(exeOf(pidOf(env.SKYGGN_GRAFANA_DATA, 'otelcol')).endsWith('/otelcol'))
    assert.ok(!existsSync(join(cache, ALLOY.id)))
    assert.ok(!existsSync(join(cache, 'dl', 'alloy-linux-amd64.zip')))
    // the pinned one is fetched once, unpacked and started
    const good = await run(['up', '--alloy'], true)
    assert.equal(good.code, 0, good.err + good.out)
    assert.deepEqual(lines(good.out).slice(0, 3), ['fetching alloy-1.22.0 (181 MB; the plain collector is 47.7 MB)', 'unpacking alloy-1.22.0', 'the collector becomes alloy: restarting it, the stores stay up'])
    assert.deepEqual(readFileSync(fetched, 'utf8').trim().split('\n'), [ALLOY.url, ALLOY.url])
    assert.equal(statSync(join(cache, ALLOY.id, ALLOY.bin)).mode & 0o777, 0o755)
    assert.ok(existsSync(join(cache, 'dl', 'alloy-linux-amd64.zip')))
    assert.ok(exeOf(pidOf(env.SKYGGN_GRAFANA_DATA, 'otelcol')).endsWith(`/${ALLOY.id}/${ALLOY.bin}`))
    // never again
    assert.equal((await run(['down'], true)).code, 0)
    assert.equal((await run(['up'], true)).code, 0)
    assert.equal(readFileSync(fetched, 'utf8').trim().split('\n').length, 2)
    assert.ok(s)
  } finally {
    await stopServed({ ...c, env })
  }
})

test('the collector goes first with Alloy too, and a kill after 15 s is said', { timeout: 60_000 }, async () => {
  const dir = scratch()
  const pids = []
  try {
    const cache = fakeCache(dir)
    const data = join(dir, 'data')
    const log = join(dir, 'order.log')
    // this Alloy ignores TERM: the command kills it after 15 s, and says so
    pids.push(startAs(data, 'otelcol', binOf(cache, 'otelcol', 'alloy'), `trap 'echo alloy >> ${log}' TERM; while :; do sleep 0.1; done`))
    for (const s of ['prometheus', 'loki', 'tempo', 'grafana']) {
      pids.push(startAs(data, s, binOf(cache, s), `trap 'echo ${s} >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
    }
    await pause(300)
    const r = await cliAsync(['down'], { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET })
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out), ['alloy did not stop within 15 s: killed it', `stopped prometheus, loki, tempo, alloy, grafana; data kept in ${data}`])
    const order = readFileSync(log, 'utf8').trim().split('\n')
    assert.equal(order[0], 'alloy', order.join(' '))
    assert.deepEqual(order.slice(1).sort(), ['grafana', 'loki', 'prometheus', 'tempo'])
  } finally {
    killAll(pids)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('every way --to cannot be used is refused in one line before anything starts or is written', async () => {
  const c = await alloyCase('ok')
  const t = c.tokenFile
  const put = `a token is never given on the command line: put it in ${t} with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again without it`
  // a file token alone would not write is named to it
  const how = file => `node scripts/grafana.mjs token --token-file ${file}`
  const to = 'https://otlp.example.test/otlp'
  const dirAsFile = join(c.dir, 'adir')
  mkdirSync(dirAsFile)
  const empty = join(c.dir, 'empty.token')
  writeFileSync(empty, '\n', { mode: 0o600 })
  const open = join(c.dir, 'open.token')
  writeFileSync(open, c.token, { mode: 0o644 })
  chmodSync(open, 0o644)
  const cases = [
    [['start', '--to', to, '--user', '1', '--token', c.token], put],
    [['start', `--password=${c.token}`], put],
    [['start', '--to', `https://123:${c.token}@otlp.example/otlp`, '--user', '1'], put],
    [['start', '--to', `https://otlp.example/otlp?key=${c.token}`, '--user', '1'], put],
    [['start', '--to', `https://otlp.example/otlp#${c.token}`, '--user', '1'], put],
    [['start', '--to', `http://127.0.0.1:1/otlp#${c.token}`, '--user', '1'], put],
    // a token in the address's place, or left as a stray word, is not repeated back
    [['start', '--to', c.token, '--user', '1'], '--to needs an address such as https://otlp-gateway-<region>.grafana.net/otlp'],
    [['start', '--to', to, '--user', '1', c.token], 'unexpected word after the command, not shown: a token is never given on the command line'],
    [['start', '--user', '1', c.token, 'x'], 'unexpected 2 words after the command, not shown: a token is never given on the command line'],
    [['start', '--to', to, '--user', `1:${c.token}`], put],
    [['start', '--to', 'http://otlp.example/otlp', '--user', '1'], '--to needs an https address (an http one only on 127.0.0.1 or localhost)'],
    // a token behind a scheme, or with a colon in it, parses as an address: still not repeated back
    [['start', '--to', `abc:${c.token}`, '--user', '1'], '--to needs an https address (an http one only on 127.0.0.1 or localhost)'],
    [['start', '--to', `http://${c.token}`, '--user', '1'], '--to needs an https address (an http one only on 127.0.0.1 or localhost)'],
    [['start', '--to', `ftp://host/${c.token}`, '--user', '1'], '--to needs an https address (an http one only on 127.0.0.1 or localhost)'],
    [['start', '--to', `mytoken:${c.token}`, '--user', '4242'], '--to needs an https address (an http one only on 127.0.0.1 or localhost)'],
    // a token given as --user's value: never saved, shown or handed to Alloy
    [['start', '--to', to, '--user', c.token], `--user takes the id alone: the token goes in ${t}`],
    [['start', '--to', to, '--user', 'glsa_made_up_0123'], `--user takes the id alone: the token goes in ${t}`],
    [['start', '--to', to, '--user', 'eyJrIjoiMTIz+/x='], `--user takes the id alone: the token goes in ${t}`],
    [['start', '--to', to], '--to needs --user <id> the first time: the instance id the remote gives'],
    [['start', '--to', to, '--user', '1', '--plain'], '--to needs Alloy: not with --plain'],
    [['start', '--to', to, '--user', '1', '--local'], '--to and --local: choose one'],
    [['up', '--to', to, '--user', '1'], '--to is for start: up takes what start remembered'],
    [['start', '--alloy', '--plain'], '--alloy and --plain: choose one'],
    [['status', '--alloy'], '--alloy, --plain and --local are for start and up'],
    [['start', '--to', to, '--user', '1', '--share', 'usage,sessions', '--token-file', join(c.dir, 'none')], `no token file at ${join(c.dir, 'none')}: put the token in it with ${how(join(c.dir, 'none'))} (or by hand, then chmod 600), then run this again`],
    [['start', '--to', to, '--user', '1', '--share', 'usage,sessions', '--token-file', empty], `${empty} is empty: put the token in it with ${how(empty)} --yes, then run this again`],
    [['start', '--to', to, '--user', '1', '--share', 'usage,sessions', '--token-file', dirAsFile], `${dirAsFile} is not a plain file: put the token in a file there, then run this again`],
    [['start', '--to', to, '--user', '1', '--share', 'usage,sessions', '--token-file', open], `${open} can be read by others (mode 644): chmod 600 ${open}, or ${how(open)} --yes, then run this again`],
    // a file of another owner, which a spec cannot make: one of root's
    [['start', '--to', to, '--user', '1', '--share', 'usage,sessions', '--token-file', '/etc/hostname'], `/etc/hostname is not yours (owner uid ${statSync('/etc/hostname').uid}): put the token in a file of your own, then run this again`],
  ]
  try {
    for (const [args, line] of cases) {
      const r = await cliAsync([...args, '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), line, args.join(' '))
      assert.equal(r.out, '', args.join(' '))
      assert.ok(!r.err.includes(c.token) && !r.out.includes(c.token), args.join(' '))
    }
    assert.equal(c.docker.log(), '')
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_DATA))
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG))
    assert.ok(!existsSync(c.file))
    // the file Alloy reads must be one: missing when forwarding was remembered stops up too; with
    // no Alloy running, no line says one goes on
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: to, user: '1', tokenFile: join(c.dir, 'gone'), share: ['usage', 'sessions'] } }))
    const u = await cliAsync(['up'], c.env)
    assert.equal(u.err.trim(), `no token file at ${join(c.dir, 'gone')}: put the token in it with ${how(join(c.dir, 'gone'))} (or by hand, then chmod 600), then run this again`)
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, '{"collector":"otel"}')
    assert.equal((await cliAsync(['up'], c.env)).err.trim(), `${c.env.SKYGGN_GRAFANA_CONFIG}: collector must be "alloy" or left out, not "otel"`)
    // a token in a saved address's fragment is refused as one on the command line is, and never printed
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: `https://otlp.example/otlp#${c.token}`, user: '1', tokenFile: t } }))
    const frag = await cliAsync(['status'], c.env)
    assert.equal(frag.err.trim(), `${c.env.SKYGGN_GRAFANA_CONFIG}: forward must hold an https url with no secret in it, a user and the token file's full path: fix it or delete it`)
    assert.ok(!frag.out.includes(c.token))
    rmSync(c.env.SKYGGN_GRAFANA_CONFIG)
    // an http loopback remote under Docker is Alloy's own container: refused before anything starts
    const lo = await cliAsync(['start', '--to', 'http://127.0.0.1:1/otlp', '--user', '1', '--share', 'tools', '--yes', '--settings', c.file], c.env)
    assert.equal(lo.code, 1)
    assert.equal(lo.err.trim(), '--to with an http loopback address reaches nothing under Docker, where it is alloy\'s own container: give an https address')
    assert.equal(lo.out, '')
    assert.ok(!c.docker.log().includes(' up '), c.docker.log())
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(c.file) && !existsSync(c.env.SKYGGN_GRAFANA_DATA))
    // one remembered (by hand, or by a native start) is refused there the same, whatever start is given
    // that sends to it (another user is sent only what --share names)
    const hand = JSON.stringify({ collector: 'alloy', forward: { url: 'http://127.0.0.1:1/otlp', user: '1', tokenFile: t, share: ['tools'] } })
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, hand)
    for (const args of [['start'], ['start', '--docker'], ['start', '--user', '2', '--share', 'tools'], ['start', '--alloy']]) {
      const r = await cliAsync([...args, '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), 'forwarding to http://127.0.0.1:1/otlp reaches nothing under Docker, where it is alloy\'s own container: start --to an https address, --local, or --native', args.join(' '))
      assert.equal(r.out, '', args.join(' '))
    }
    assert.ok(!c.docker.log().includes(' up '), c.docker.log())
    assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), hand)
    assert.ok(!existsSync(c.file) && !existsSync(c.env.SKYGGN_GRAFANA_DATA))
    rmSync(c.env.SKYGGN_GRAFANA_CONFIG)
    // and natively it is this machine: --native goes past it, to the question
    const nat = await cliAsync(['start', '--native', '--to', 'http://127.0.0.1:1/otlp', '--user', '1', '--settings', c.file], c.env)
    assert.match(nat.out, /^nothing forwarded: no terminal to ask on/m)
  } finally {
    c.done()
  }
})

test('an http loopback remote is refused only where start would take Docker: with Docker answering, the native way remembered or the native stores\' data take it natively', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  try {
    const args = ['start', '--to', 'http://127.0.0.1:1/otlp', '--user', '1', '--share', 'tools', '--settings', c.file]
    const under = /reaches nothing under Docker/
    // with nothing remembered and no data, Docker answering is the way: refused
    const fresh = await cliAsync(args, c.env)
    assert.equal(fresh.code, 1)
    assert.match(fresh.err, under)
    // the native way remembered: natively, past the refusal to the question
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ way: 'native' }))
    const saved = await cliAsync(args, c.env)
    assert.doesNotMatch(saved.err, under, saved.err)
    assert.match(saved.out, /^nothing forwarded: no terminal to ask on/m, saved.out + saved.err)
    await stopServed(c)
  } catch (err) {
    c.done()
    throw err
  }
  const d = await alloyCase('ok')
  try {
    // nothing remembered, the native stores holding data with the stack's mark: natively too
    mkdirSync(join(d.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
    const r = await cliAsync(['start', '--to', 'http://127.0.0.1:1/otlp', '--user', '1', '--share', 'tools', '--settings', d.file], d.env)
    assert.doesNotMatch(r.err, /reaches nothing under Docker/, r.err)
    assert.match(r.out, /^nothing forwarded: no terminal to ask on/m, r.out + r.err)
    await stopServed(d)
  } catch (err) {
    d.done()
    throw err
  }
})

test('an unattended start never changes what goes: no terminal and no --yes saves no remote, --yes alone keeps a saved list or saves none, --share with --yes saves it as typed', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39999/otlp'
  const kept = { url: remote, user: '42', tokenFile: c.tokenFile }
  try {
    // a new remote, no terminal, no --yes: nothing saved, one line naming the command
    const no = await s.run(['start', '--native', '--to', remote, '--user', '42', '--settings', c.file], c.env)
    assert.equal(no.code, 0, no.err + no.out)
    assert.equal(lines(no.out)[0], `nothing forwarded: no terminal to ask on. node scripts/grafana.mjs start --to ${remote} --user 42 --share <groups> --yes forwards`)
    assert.equal(lines(no.out)[1], 'starting the stack natively')
    // the plain collector: forwarding was asked for, Alloy was not
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    // a new remote with --share none typed: still nothing saved without a terminal or --yes
    const typedNone = await s.run(['start', '--to', remote, '--user', '42', '--share', 'none', '--settings', c.file], c.env)
    assert.equal(typedNone.code, 0, typedNone.err + typedNone.out)
    assert.equal(lines(typedNone.out)[0], `nothing forwarded: no terminal to ask on. node scripts/grafana.mjs start --to ${remote} --user 42 --share none --yes forwards`)
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    // --yes without --share: the remote is kept with nothing sent, and one line says so
    const yes = await s.run(['start', '--to', remote, '--user', '42', '--yes', '--settings', c.file], c.env)
    assert.equal(yes.code, 0, yes.err + yes.out)
    assert.equal(lines(yes.out)[0], 'nothing chosen: share <groups> picks what goes')
    assert.doesNotMatch(yes.out, /forwarding a copy of what|\[y\/N\]|send which/)
    assert.deepEqual(c.saved(), { way: 'native', collector: 'alloy', forward: { ...kept, share: [] } })
    assert.ok(lines(yes.out).includes(`a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`), yes.out)
    // --share with --yes: saved as typed, in the contract's order, no question
    const typed = await s.run(['start', '--share', 'sessions,usage', '--yes', '--settings', c.file], c.env)
    assert.equal(typed.code, 0, typed.err + typed.out)
    assert.doesNotMatch(typed.out, /\[y\/N\]|send which|no terminal/)
    assert.ok(lines(typed.out).includes('usage, sessions start: restarting alloy, the stores stay up'), typed.out)
    assert.ok(lines(typed.out).includes(`forwarding a copy to ${remote} as 42: usage, sessions; start --local stops it`), typed.out)
    assert.deepEqual(c.saved(), { way: 'native', collector: 'alloy', forward: { ...kept, share: ['usage', 'sessions'] } })
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'forward.alloy')))
    assert.ok(existsSync(join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))))
    const n = s.starts().length
    // --yes alone, again with --to: the saved list is kept, nothing restarts
    for (const args of [['start', '--yes'], ['start', '--to', remote, '--user', '42', '--yes'], ['start']]) {
      const again = await s.run([...args, '--settings', c.file], c.env)
      assert.equal(again.code, 0, again.err)
      assert.equal(lines(again.out)[0], 'stack already up (native)', args.join(' '))
      assert.ok(lines(again.out).includes(`forwarding a copy to ${remote} as 42: usage, sessions; start --local stops it`), again.out)
      assert.doesNotMatch(again.out, /nothing chosen|forwarding a copy of what|restarting/)
      assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'], args.join(' '))
      assert.equal(s.starts().length, n)
    }
    // up keeps it and never asks
    const u = await s.run(['up'], c.env)
    assert.equal(u.out.trim(), `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`)
    // another user is a new remote: with no terminal nothing changes, and what was saved goes on
    const other = await s.run(['start', '--user', '43', '--settings', c.file], c.env)
    assert.match(other.out, /^nothing changed: no terminal to ask on\. node scripts\/grafana\.mjs start --to http:\/\/127\.0\.0\.1:39999\/otlp --user 43 --share <groups> --yes changes it$/m)
    assert.doesNotMatch(other.out, /nothing forwarded/)
    assert.equal(c.saved().forward.user, '42')
    assert.equal(s.starts().length, n)
    assert.ok(lines(other.out).includes(`forwarding a copy to ${remote} as 42: usage, sessions; start --local stops it`))
    // a gain with no terminal and no --yes changes nothing, and names the command that does
    const gain = await s.run(['start', '--share', 'usage,sessions,tools', '--settings', c.file], c.env)
    assert.equal(gain.code, 0, gain.err)
    assert.ok(lines(gain.out).includes('nothing changed: no terminal to ask on. node scripts/grafana.mjs start --share usage,sessions,tools --yes changes it'), gain.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    assert.equal(s.starts().length, n)
    // a loss with no terminal goes through, told and not asked
    const loss = await s.run(['start', '--share', 'sessions', '--settings', c.file], c.env)
    assert.equal(loss.code, 0, loss.err)
    assert.ok(lines(loss.out).includes('usage stops: restarting alloy, the stores stay up'), loss.out)
    assert.doesNotMatch(loss.out, /no terminal|\[y\/N\]/)
    assert.deepEqual(c.saved().forward.share, ['sessions'])
    // another user with --yes and no --share is a new remote sent nothing, through --user as through
    // --to: the saved list is the old remote's and is not carried over
    const local = () => {
      const pid = pidOf(data, 'otelcol')
      assert.ok(procText(pid, 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
      assert.deepEqual(Object.keys(envOf(pid)).filter(k => k.startsWith('SKYGGN_GRAFANA_FORWARD')), [])
    }
    for (const [args, user] of [[['--user', '43'], '43'], [['--to', remote, '--user', '44'], '44']]) {
      const moved = await s.run(['start', ...args, '--yes', '--settings', c.file], c.env)
      assert.equal(moved.code, 0, moved.err + moved.out)
      assert.equal(lines(moved.out)[0], 'nothing chosen: share <groups> picks what goes', args.join(' '))
      assert.deepEqual(c.saved().forward, { ...kept, user, share: [] }, args.join(' '))
      assert.ok(lines(moved.out).includes(`a remote is kept, ${remote} as ${user}, and sent nothing: share <groups> picks what goes`), moved.out)
      local()
      // back to 42 with a list, so the next move starts from one
      assert.equal((await s.run(['start', '--to', remote, '--user', '42', '--share', 'sessions', '--yes', '--settings', c.file], c.env)).code, 0)
      assert.deepEqual(c.saved().forward, { ...kept, share: ['sessions'] })
    }
    assert.equal((await s.run(['share', 'none'], c.env)).code, 0)
    // a label on a remote sent nothing waits for the groups share picks: nothing restarts
    const pid = pidOf(data, 'otelcol')
    const labeled = await s.run(['label', 'desk'], c.env)
    assert.equal(labeled.code, 0, labeled.err)
    assert.equal(labeled.out.trim(), 'label desk remembered: it goes with the groups share picks')
    assert.equal(c.saved().forward.label, 'desk')
    const off = await s.run(['label', '--none'], c.env)
    assert.equal(off.out.trim(), 'label taken off (was desk)')
    assert.equal(pidOf(data, 'otelcol'), pid)
    local()
  } finally {
    await stopServed(c)
  }
})

test('the token is nowhere but its file: not in an argument or environment of any process, a config, the config file, a printed line or a log', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39998/otlp'
  const said = []
  const run = async args => { const r = await s.run(args, c.env); said.push(r.out, r.err); return r }
  try {
    assert.equal((await run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file])).code, 0)
    await run(['status', '--settings', c.file])
    await run(['start', '--settings', c.file])
    const pid = pidOf(data, 'otelcol')
    const procs = [pid, ...groupOf(pid).map(Number)]
    assert.ok(procs.length >= 2, String(procs))
    for (const p of procs) {
      for (const what of ['cmdline', 'environ']) assert.ok(!procText(p, what).includes(c.token), `${what} of ${p}`)
    }
    // what Alloy is handed is the file's path
    assert.ok(procText(pid, 'environ').includes(`SKYGGN_GRAFANA_FORWARD_TOKEN_FILE=${c.tokenFile}`))
    assert.ok(procText(pid, 'environ').includes(`SKYGGN_GRAFANA_FORWARD_URL=${remote}`))
    // every process of the stack
    for (const svc of SERVICES) for (const what of ['cmdline', 'environ']) assert.ok(!procText(pidOf(data, svc), what).includes(c.token), `${svc} ${what}`)
    const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
    for (const file of [...walk(data), c.env.SKYGGN_GRAFANA_CONFIG, c.file]) {
      let text = ''
      try { text = readFileSync(file, 'latin1') } catch {}
      assert.ok(!text.includes(c.token), file)
    }
    await run(['down'])
    await run(['reset', '--yes'])
    for (const text of said) assert.ok(!text.includes(c.token))
    assert.equal(readFileSync(c.tokenFile, 'utf8'), `${c.token}\n`)
  } finally {
    await stopServed(c)
  }
})

// What Alloy's /metrics says when the remote refuses the token, while some wait.
const REFUSED_METRICS = `otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 474
otelcol_exporter_sent_log_records_total{component_id="otelcol.exporter.otlphttp.forward",url_path="/otlp/v1/logs"} 15
otelcol_exporter_send_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",error_permanent="true",error_type="Unauthenticated"} 6
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="200"} 3
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="401"} 2
`

test('status says where it forwards and what Alloy says of it, a refused token plain to see; --local keeps Alloy and names what waits; reset says it goes', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, REFUSED_METRICS)
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39997/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const st = await s.run(['status', '--settings', c.file], env)
    const at = lines(st.out).findIndex(l => l.startsWith('forward '))
    assert.equal(lines(st.out)[at - 1].startsWith('keeps '), true, st.out)
    assert.deepEqual(lines(st.out).slice(at, at + 5), [
      `forward      ${remote} as 42, sends usage, sessions; token in ${c.tokenFile}`,
      `  waiting    474 B in ${queue}`,
      '  forwarded  15 records since alloy started',
      `  refused    the token, 6 records dropped (HTTP 401): put a valid one in ${c.tokenFile}`,
      '  answers    200 x3, 401 x2 since alloy started',
    ])
    assert.match(lines(st.out)[3], /^alloy {8}up/)
    // Alloy that does not answer is said
    killAll([pidOf(data, 'otelcol')])
    await pause(300)
    const down = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(down.out).includes(`  state      unknown: alloy does not answer on 127.0.0.1:${c.alloyPort}`), down.out)
    assert.equal((await s.run(['up'], env)).code, 0)
    // --local: forwarding stops, Alloy stays, what waits is named with where it is
    writeFileSync(metrics, REFUSED_METRICS.replace(' 474\n', ' 1500000\n'))
    const local = await s.run(['start', '--local', '--settings', c.file], env)
    assert.equal(local.code, 0, local.err + local.out)
    assert.deepEqual(lines(local.out).slice(0, 4).map(l => l.replace(/\d+ s$/, 'N s')), [
      'stack already up (native)', 'forwarding stops: restarting alloy, the stores stay up',
      `1.5 MB for ${remote} as 42 (usage, sessions) stays in ${queue}: start --to ${remote} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`, 'stack ready in N s',
    ])
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'native' })
    assert.ok(existsSync(queue))
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
    assert.doesNotMatch((await s.run(['status', '--settings', c.file], env)).out, /^forward/m)
    assert.doesNotMatch(local.out, /forwarding a copy/)
    // reset deletes what waits with the rest, and says for which address; Alloy no longer
    // forwards to it, so its folder's size on disk is all that is known
    writeFileSync(join(queue, 'exporter_otlp_http_otelcol.exporter.otlphttp.forward_logs'), 'x'.repeat(4000))
    const dry = await s.run(['reset'], env)
    assert.deepEqual(lines(dry.out).slice(0, 1), [`the queue for ${remote} as 42 (usage, sessions) is in ${queue} (4 KB on disk): reset --yes deletes it`])
    assert.ok(existsSync(queue))
    const r = await s.run(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out), [
      'stopped prometheus, loki, tempo, alloy, grafana', `the queue for ${remote} as 42 (usage, sessions) goes too: ${queue} (4 KB on disk)`, `deleted ${data}`,
    ])
    assert.ok(!existsSync(data))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('--plain from forwarding goes back to the plain collector, names what waits, and remembers neither', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39996/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, 'otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 0\n')
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const p = await s.run(['up', '--plain'], env)
    assert.equal(p.code, 0, p.err + p.out)
    assert.deepEqual(lines(p.out).slice(0, 2), ['the collector becomes the plain one again: restarting it, the stores stay up', `nothing waits for ${remote} as 42 (usage, sessions)`])
    assert.deepEqual(c.saved(), { way: 'native' })
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.ok(existsSync(queue))
    // the stack down, Alloy cannot be asked: the folder and its size on disk are said
    assert.equal((await s.run(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal((await s.run(['down'], env)).code, 0)
    // up --plain and up --local on a stopped stack: the folder is kept, and its size on disk; nothing is said to wait
    writeFileSync(join(queue, 'exporter_logs'), 'x'.repeat(32000))
    const q = await s.run(['up', '--plain'], env)
    assert.equal(q.code, 0, q.err + q.out)
    const kept = `the queue for ${remote} as 42 (usage, sessions) stays in ${queue} (32 KB on disk): start --to ${remote} --user 42 --share usage,sessions sends what it holds, reset --yes deletes it with all the stack's data`
    assert.ok(lines(q.out).includes(kept), q.out)
    // said before where Grafana is, as when Alloy is asked
    assert.ok(lines(q.out).indexOf(kept) < lines(q.out).findIndex(l => l.startsWith('Grafana: ')), q.out)
    assert.doesNotMatch(q.out, /waits/)
    assert.equal(lines(q.out).filter(l => l.startsWith('the queue for')).length, 1)
  } finally {
    await stopServed({ ...c, env })
  }
})

test('under Docker, forwarding is handed to the override as the address, the user and the token file\'s path, never the token', async () => {
  const c = await alloyCase('ok')
  // what the stub's Alloy port answers on /metrics: nothing until the file is written
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', SKYGGN_SPEC_METRICS: metrics }
  const remote = 'https://otlp.example.test/otlp'
  const queue = queueName({ url: remote, user: '42', share: ['usage', 'sessions'] })
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    const up = c.docker.log().split('\n').find(l => l.includes(' up -d '))
    assert.ok(up.startsWith(`compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} up -d `), up)
    assert.ok(up.endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue}`), up)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`forward      ${remote} as 42, sends usage, sessions; token in ${c.tokenFile}`), st.out)
    assert.ok(lines(st.out).includes(`  state      unknown: alloy on 127.0.0.1:${c.alloyPort} has no forwarding running`), st.out)
    writeFileSync(metrics, REFUSED_METRICS)
    const told = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(told.out).includes(`  waiting    474 B in Docker's volume mine_alloy (${queue})`), told.out)
    assert.ok(lines(told.out).includes(`  refused    the token, 6 records dropped (HTTP 401): put a valid one in ${c.tokenFile}`), told.out)
    // --local under Docker: the label changes, compose runs again, the volume keeps what waits
    const l = await cliAsync(['start', '--local', '--settings', c.file], env)
    assert.equal(lines(l.out)[1], 'forwarding stops: restarting alloy, the stores stay up')
    // reset acts on the native data alone: under Docker the line names what deletes the volume
    assert.equal(lines(l.out)[2], `474 B for ${remote} as 42 (usage, sessions) stays in Docker's volume mine_alloy (${queue}): start --to ${remote} --user 42 --share usage,sessions sends it, docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it with all the stack's data, every queue too`)
    assert.doesNotMatch(l.out, /reset --yes/)
    assert.ok(c.docker.log().split('\n').filter(x => x.includes(' up -d ')).at(-1).endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=local.alloy`))
    // the token, as itself or as the remote's header would carry it, in nothing docker was handed
    const b64 = [Buffer.from(`42:${c.token}`).toString('base64'), Buffer.from(c.token).toString('base64')]
    assert.match(c.docker.envLog(), /SKYGGN_GRAFANA_FORWARD_TOKEN_FILE=/)
    for (const text of [c.docker.log(), c.docker.envLog(), r.out, st.out, told.out, l.out]) {
      for (const t of [c.token, ...b64]) assert.ok(!text.includes(t))
    }
  } finally {
    c.done()
  }
})

test('under Docker, a change of list renders the one file in the data folder, hands the override its folder and the list\'s queue, changes the collector\'s label alone, and tells what waits in the old one', async () => {
  const c = await alloyCase('ok')
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', SKYGGN_SPEC_METRICS: metrics }
  const data = c.env.SKYGGN_GRAFANA_DATA
  const conf = join(data, 'conf-alloy')
  const remote = 'https://otlp.example.test/otlp'
  const queue = share => queueName({ url: remote, user: '42', share })
  const lastUp = () => c.docker.log().split('\n').filter(x => x.includes(' up -d ')).at(-1)
  // the label of each service, as the last up handed it to compose
  const sums = () => Object.fromEntries(c.docker.envLog().split(/\n(?=\S)/).filter(b => /^compose .* up -d/.test(b)).at(-1).split('\n')
    .filter(l => l.startsWith('  SKYGGN_GRAFANA_CONF_')).map(l => [l.slice(22, l.indexOf('=')).toLowerCase(), l.slice(l.indexOf('=') + 1)]))
  const handed = name => c.docker.envLog().split(/\n(?=\S)/).filter(b => /^compose .* up -d/.test(b)).at(-1).split('\n').find(l => l.startsWith(`  ${name}=`))?.slice(name.length + 3)
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lastUp().endsWith(`ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue(['usage', 'sessions'])}`), lastUp())
    // the folder, never one file: it holds the rendered file alone, 750 and 640, in the data folder with its mark
    assert.equal(handed('SKYGGN_GRAFANA_ALLOY_CONF_DIR'), conf)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    assert.equal(statSync(conf).mode & 0o777, 0o750)
    assert.equal(statSync(join(conf, 'forward.alloy')).mode & 0o777, 0o640)
    assert.ok(existsSync(join(data, '.skyggn-grafana')))
    assert.match(readFileSync(join(conf, 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: usage, sessions\./m)
    const before = sums()
    writeFileSync(metrics, REFUSED_METRICS)
    // a loss: told, not asked; compose recreates the collector alone, its label the new list's
    const n = await cliAsync(['start', '--share', 'sessions', '--settings', c.file], env)
    assert.equal(n.code, 0, n.err + n.out)
    assert.equal(lines(n.out)[1], 'usage stops: restarting alloy, the stores stay up')
    assert.ok(lines(n.out).includes(`474 B for ${remote} as 42 (usage, sessions) stays in Docker's volume mine_alloy (${queue(['usage', 'sessions'])}): share usage,sessions sends it, docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it with all the stack's data, every queue too`), n.out)
    assert.ok(lastUp().endsWith(`ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue(['sessions'])}`), lastUp())
    assert.notEqual(queue(['sessions']), queue(['usage', 'sessions']))
    const after = sums()
    assert.deepEqual(SERVICES.filter(svc => after[svc] !== before[svc]), ['otelcol'])
    assert.match(readFileSync(join(conf, 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: sessions\./m)
    // the same list again, in another order: nothing runs compose
    const ups = c.docker.log().split('\n').filter(x => x.includes(' up -d ')).length
    const same = await cliAsync(['start', '--share', 'sessions', '--settings', c.file], env)
    assert.equal(same.code, 0, same.err + same.out)
    assert.equal(c.docker.log().split('\n').filter(x => x.includes(' up -d ')).length, ups)
    // share none: the remote is kept, local.alloy alone in the folder, nothing of the remote handed
    const none = await cliAsync(['start', '--share', 'none', '--settings', c.file], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.deepEqual(readdirSync(conf), ['local.alloy'])
    assert.equal(readFileSync(join(conf, 'local.alloy'), 'utf8'), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
    assert.ok(lastUp().endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=local.alloy`), lastUp())
    assert.equal(handed('SKYGGN_GRAFANA_FORWARD_LABEL'), '')
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    assert.ok(lines(none.out).includes(`a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`), none.out)
    // compose failing: the folder still holds the file the running container names, as it was, and
    // the config file says what runs; through share and through start, to another file name and to the same
    const config = c.env.SKYGGN_GRAFANA_CONFIG
    const local = readFileSync(join(conf, 'local.alloy'), 'utf8')
    const failing = { ...env, STUB_UP_FAIL: '1' }
    const failed = `docker compose up failed: Error response from daemon: Bind for 127.0.0.1:1 failed: port is already allocated; ${config} and ${conf} put back as they were`
    for (const args of [['share', 'usage,sessions', '--yes'], ['start', '--share', 'usage,sessions', '--yes', '--settings', c.file]]) {
      const text = readFileSync(config, 'utf8')
      const r = await cliAsync(args, failing)
      assert.equal(r.code, 1, r.out)
      assert.equal(r.err.trim(), failed, args.join(' '))
      assert.deepEqual(readdirSync(conf), ['local.alloy'], args.join(' '))
      assert.equal(readFileSync(join(conf, 'local.alloy'), 'utf8'), local)
      assert.equal(readFileSync(config, 'utf8'), text, args.join(' '))
    }
    // once compose goes through, the other file goes
    assert.equal((await cliAsync(['share', 'usage,sessions', '--yes'], env)).code, 0)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    const wide = readFileSync(join(conf, 'forward.alloy'), 'utf8')
    const held = readFileSync(config, 'utf8')
    const narrower = await cliAsync(['share', 'sessions'], failing)
    assert.equal(narrower.err.trim(), failed)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    assert.equal(readFileSync(join(conf, 'forward.alloy'), 'utf8'), wide)
    assert.equal(readFileSync(config, 'utf8'), held)
    // reset beside this project's Docker stack deletes nothing: its collector mounts the folder
    const down = `docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down`
    const dry = await cliAsync(['reset'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.ok(dry.out.trim().startsWith(`the Docker stack runs (compose project mine), its collector reading ${conf}: reset deletes nothing while it runs; `), dry.out)
    assert.ok(dry.out.trim().endsWith(`; ${down} stops it, then reset --yes deletes in ${data}: .skyggn-grafana, conf-alloy`), dry.out)
    const yes = await cliAsync(['reset', '--yes'], env)
    assert.equal(yes.code, 1, yes.out)
    assert.equal(yes.err.trim(), `the Docker stack runs (compose project mine), its collector reading ${conf}: nothing deleted; ${down} stops it, then reset --yes deletes ${data}`)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    // once it is down, reset deletes the folder
    c.docker.stop()
    const gone = await cliAsync(['reset', '--yes'], env)
    assert.equal(gone.code, 0, gone.err)
    assert.ok(!existsSync(data))
  } finally {
    c.done()
  }
})

test('Alloy\'s own port taken is refused in one line, naming the variable that moves it', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const blocker = createServer().listen(c.alloyPort, '127.0.0.1')
  try {
    await new Promise(done => blocker.once('listening', done))
    const r = await s.run(['up', '--alloy'], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `port ${c.alloyPort} for alloy is in use (SKYGGN_GRAFANA_ALLOY_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)`)
    assert.equal(c.saved(), undefined)
    const moved = await s.run(['up', '--alloy'], { ...c.env, SKYGGN_GRAFANA_ALLOY_PORT: String(c.alloyPort + 1) })
    assert.equal(moved.code, 0, moved.err)
    assert.ok(procText(pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol'), 'cmdline').includes(`--server.http.listen-addr=127.0.0.1:${c.alloyPort + 1}`))
  } finally {
    blocker.close()
    await stopServed(c)
  }
})

// The command on a terminal (script(1)), handed `answer` once it asks: what it printed, \r taken out.
// A line said right after a question on the same line, or on one of its own.
const saidAfter = (out, question, line) => out.split('\n').some(l => l === line || l === `${question}${line}`)
const onTerminal = (c, args, answer) => new Promise(done => {
  const command = [process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')
  const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
  let text = ''
  child.stdout.on('data', d => { text += d })
  const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
  child.on('close', () => { clearTimeout(limit); done(text.replace(/\r/g, '')) })
  child.stdin.write(`${answer}\n`)
})

test('a first start --to asks which groups: the remote\'s lines, the drawn groups, the others under one heading, the question; a typed list is saved, blank saves the remote with none, an unknown name is refused with the ten names', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39994/otlp'
  const contract = readContract(ROOT)
  const row = g => `  ${g.name.padEnd(14)}${g.line}`
  const drawn = contract.groups.filter(g => g.drawn)
  const rest = contract.groups.filter(g => !g.drawn)
  // the question as a person reads it, the remote's lines first (the lib's own spec pins them)
  const asked = [
    ...forwardQuestion({ url: remote, user: '42', tokenFile: c.tokenFile, share: [] }),
    ...drawn.map(row), 'no dashboard reads these:', ...rest.map(row),
  ]
  const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
  const GROUPS = 'the groups are usage, sessions, requests, agents, tools, prompts, productivity, detail, machine, names'
  try {
    // eight first, each read by a shipped panel (to draw, or for more as names is); productivity and
    // detail, which none reads, under the heading
    assert.deepEqual(drawn.map(g => g.name), ['usage', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'machine', 'names'])
    assert.deepEqual(rest.map(g => g.name), ['productivity', 'detail'])
    assert.equal(asked.length, 6 + contract.groups.length + 1)
    assert.equal((await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)).code, 0)
    const args = ['start', '--to', remote, '--user', '42', '--settings', c.file]
    // Ctrl-C at the question is no answer: nothing saved, the plain collector goes on as it was
    const plain = pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol')
    const command = `exec ${[process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')}`
    const cut = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let sent = false
      child.stdout.on('data', d => {
        text += d
        if (!sent && text.includes(QUESTION)) { sent = true; child.stdin.write('\x03') }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
      child.on('close', () => { clearTimeout(limit); done(text) })
    })).replace(/\r/g, '')
    assert.ok(lines(cut).includes(`nothing forwarded: node scripts/grafana.mjs start --to ${remote} --user 42 --share <groups> --yes forwards later`), cut)
    assert.doesNotMatch(cut, /nothing chosen|becomes alloy|a remote is kept/)
    assert.equal(c.saved()?.forward, undefined, cut)
    assert.equal(pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol'), plain)
    assert.ok(exeOf(plain).endsWith('/otelcol'))
    // an unknown name, a need left out, alone, a token: refused with its line, nothing saved
    for (const [answer, line] of [
      ['glc_madeup_answer_value', `a group is not a token: the token goes in ${c.tokenFile} (node scripts/grafana.mjs token puts it there)`],
      ['nope', `no group "nope": ${GROUPS}`],
      ['usage', 'usage needs sessions: its totals add up per session'],
      ['names', 'names alone sends nothing: it adds the real names to what other groups send'],
      ['usage,usage,sessions', 'usage is named twice'],
    ]) {
      const out = await onTerminal(c, args, answer)
      // the terminal echoes what was typed before the command reads it
      const shown = out.slice(0, out.indexOf(QUESTION)).trim().split('\n').filter((l, i) => !(i === 0 && l === answer))
      assert.deepEqual(shown, asked, `${answer}: ${out}`)
      assert.equal(out.split(QUESTION).length, 2, out)
      assert.ok(saidAfter(out, QUESTION, line), `${answer}: ${out}`)
      assert.equal(c.saved()?.forward, undefined, `${answer}: ${out}`)
    }
    // blank: the remote is saved with nothing sent, and one line says so
    const blank = await onTerminal(c, args, '')
    assert.ok(saidAfter(blank, QUESTION, 'nothing chosen: share <groups> picks what goes'), blank)
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    assert.match(blank, new RegExp(`^a remote is kept, ${remote.replace(/[./]/g, '\\$&')} as 42, and sent nothing: share <groups> picks what goes$`, 'm'))
    // the same remote again is no first start: not asked
    const same = await onTerminal(c, args, 'usage,sessions')
    assert.ok(!same.includes(QUESTION), same)
    assert.deepEqual(c.saved().forward.share, [])
    // another user is a new remote: asked again; a typed list, spaces and capitals tidied, is the yes
    const typed = await onTerminal(c, ['start', '--user', '43', '--settings', c.file], ' Sessions , usage ')
    assert.equal(typed.split(QUESTION).length, 2, typed)
    assert.deepEqual(c.saved().forward, { url: remote, user: '43', tokenFile: c.tokenFile, share: ['usage', 'sessions'] })
    assert.match(typed, new RegExp(`^forwarding a copy to ${remote.replace(/[./]/g, '\\$&')} as 43: usage, sessions; start --local stops it$`, 'm'))
    assert.ok(!typed.includes('nothing chosen'), typed)
  } finally {
    await stopServed(c)
  }
})

test('on a terminal, a Ctrl-D at start --to\'s first question ends the input: the next question is answered at once as at its end, a no, and start goes on to its last lines', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39994/otlp'
  const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
  try {
    assert.equal((await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)).code, 0)
    // another settings file, without the keys: start asks to write them after the groups
    const other = join(c.dir, 'other-settings.json')
    const command = `exec ${[process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, 'start', '--to', remote, '--user', '42', '--settings', other].map(a => `'${a}'`).join(' ')}`
    let code
    const out = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let sent = false
      child.stdout.on('data', d => {
        text += d
        if (!sent && text.includes(QUESTION)) { sent = true; setTimeout(() => child.stdin.write('\x04'), 200) }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
      child.on('close', exit => { clearTimeout(limit); code = exit; done(text) })
    })).replace(/\r/g, '')
    // end of input at which: blank, nothing chosen
    assert.ok(saidAfter(out, QUESTION, 'nothing chosen: share <groups> picks what goes'), out)
    // the next question shown and answered at once, as a no
    assert.match(out, /^write these\? \[y\/N\] $/m)
    assert.match(out, /^nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
    assert.equal(existsSync(other), false)
    assert.match(out, /^stop the stack: node scripts\/grafana\.mjs stop --settings \S+$/m)
    assert.equal(code, 0)
  } finally {
    await stopServed(c)
  }
})

test('on a terminal, a list that gains a group asks, naming what starts and what stops: n changes nothing, y saves it', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39990/otlp'
  const line = name => readContract(ROOT).groups.find(g => g.name === name).line
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], c.env)).code, 0)
    for (const [answer, changes] of [['n', false], ['', false], ['y', true]]) {
      const out = await onTerminal(c, ['start', '--share', 'usage,sessions,requests', '--settings', c.file], answer)
      const at = out.indexOf('send these? [y/N] ')
      assert.ok(at > 0, out)
      assert.deepEqual(out.slice(0, at).split('\n').slice(-3, -1), [`  starts   requests: ${line('requests')}`, '  stops    tools'], out)
      assert.equal(out.match(/\[y\/N\]/g).length, 1, out)
      assert.deepEqual(c.saved().forward.share, changes ? ['usage', 'sessions', 'requests'] : ['usage', 'sessions', 'tools'], `${answer}: ${out}`)
      if (changes) assert.match(out, /^requests starts and tools stops: restarting alloy, the stores stay up$/m)
      else assert.ok(saidAfter(out, 'send these? [y/N] ', 'nothing changed: node scripts/grafana.mjs start --share usage,sessions,requests --yes changes it'), out)
    }
    // up never asks, and takes no list
    const u = await onTerminal(c, ['up'], 'y')
    assert.ok(!u.includes('[y/N]'), u)
    const refused = await s.run(['up', '--share', 'usage,sessions'], c.env)
    assert.equal(refused.err.trim(), '--share is for start: up takes what start remembered')
  } finally {
    await stopServed(c)
  }
})

// What Alloy's /metrics says of the remote's exporter: `n` bytes waiting.
const waitingMetrics = n => `otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} ${n}\n`
const envOf = pid => Object.fromEntries(procText(pid, 'environ').split(' ').filter(Boolean).map(kv => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]))

test('what waits for one remote stays in its own queue when forwarding moves to another, named truly, and goes only to it', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(2000))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39993/otlp'
  const b = 'http://127.0.0.1:39992/otlp'
  const qa = join(data, 'alloy', queueName({ url: a, user: '42', share: ['usage', 'sessions'] }))
  const qb = join(data, 'alloy', queueName({ url: b, user: '42', share: ['usage', 'sessions'] }))
  try {
    assert.equal((await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qa)
    // a copy of what is forwarded: no one else's to read
    assert.equal(statSync(qa).mode & 0o777, 0o750)
    // what waits for A, as Alloy's queue holds it on disk
    writeFileSync(join(qa, 'exporter_logs'), 'for A alone')
    const moved = await s.run(['start', '--to', b, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(moved.code, 0, moved.err + moved.out)
    assert.ok(lines(moved.out).includes('forwarding changes: restarting alloy, the stores stay up'), moved.out)
    assert.ok(lines(moved.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${qa}: start --to ${a} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), moved.out)
    // Alloy now forwards to B from B's own queue; A's is on disk, untouched
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qb)
    assert.equal(readFileSync(join(qa, 'exporter_logs'), 'utf8'), 'for A alone')
    assert.deepEqual(readdirSync(qb), [])
    // status names the remembered one alone
    writeFileSync(join(qb, 'exporter_logs'), 'for B alone')
    const st = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`  waiting    2 KB in ${qb}`), st.out)
    assert.ok(!st.out.includes(qa))
    // reset says how much waits for which, and deletes nothing without --yes
    const dry = await s.run(['reset'], env)
    assert.deepEqual(lines(dry.out).slice(0, -1).sort(), [
      `2 KB waits for ${b} as 42 (usage, sessions): reset --yes deletes it`,
      `the queue for ${a} as 42 (usage, sessions) is in ${qa} (0 KB on disk): reset --yes deletes it`,
    ].sort())
    // forwarding to A again takes A's queue up where it was
    const back = await s.run(['start', '--to', a, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(back.code, 0, back.err + back.out)
    assert.ok(lines(back.out).includes(`2 KB for ${b} as 42 (usage, sessions) stays in ${qb}: start --to ${b} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), back.out)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qa)
    assert.equal(readFileSync(join(qa, 'exporter_logs'), 'utf8'), 'for A alone')
    // a new user is another queue too
    const other = await s.run(['start', '--user', '7', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(other.code, 0, other.err + other.out)
    assert.ok(lines(other.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${qa}: start --to ${a} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), other.out)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, join(data, 'alloy', queueName({ url: a, user: '7', share: ['usage', 'sessions'] })))
    writeFileSync(metrics, waitingMetrics(0))
    const r = await s.run(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out).slice(1, -1).sort(), [
      `the queue for ${a} as 42 (usage, sessions) goes too: ${qa} (0 KB on disk)`,
      `the queue for ${b} as 42 (usage, sessions) goes too: ${qb} (0 KB on disk)`,
    ].sort())
    assert.ok(!existsSync(data))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('each remote and list waits in a queue of its own: a change of list names what waits in the old one, how share sends it and what deletes it', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(2000))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39991/otlp'
  const q = (...share) => join(data, 'alloy', queueName({ url: a, user: '42', share }))
  const cmdline = () => procText(pidOf(data, 'otelcol'), 'cmdline')
  try {
    const wide = await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], env)
    assert.equal(wide.code, 0, wide.err + wide.out)
    assert.ok(lines(wide.out).includes(`forwarding a copy to ${a} as 42: usage, sessions, tools; start --local stops it`), wide.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions', 'tools'])
    assert.ok(cmdline().includes(join(data, 'conf-alloy', 'forward.alloy')), cmdline())
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, q('usage', 'sessions', 'tools'))
    // the list in another order names the same queue
    assert.equal(q('tools', 'usage', 'sessions'), q('usage', 'sessions', 'tools'))
    writeFileSync(join(q('usage', 'sessions', 'tools'), 'exporter_logs'), 'queued with tools')
    // a loss: not asked, told, and what waited stays in its own queue
    const narrower = await s.run(['start', '--share', 'usage,sessions', '--settings', c.file], env)
    assert.equal(narrower.code, 0, narrower.err + narrower.out)
    assert.doesNotMatch(narrower.out, /no terminal to ask on|\[y\/N\]/)
    assert.ok(lines(narrower.out).includes('tools stops: restarting alloy, the stores stay up'), narrower.out)
    assert.ok(lines(narrower.out).includes(`2 KB for ${a} as 42 (usage, sessions, tools) stays in ${q('usage', 'sessions', 'tools')}: share usage,sessions,tools sends it, reset --yes deletes it with all the stack's data`), narrower.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, q('usage', 'sessions'))
    assert.equal(readFileSync(join(q('usage', 'sessions', 'tools'), 'exporter_logs'), 'utf8'), 'queued with tools')
    assert.deepEqual(readdirSync(q('usage', 'sessions')), [])
    // the queues' record names each list
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'alloy', 'queues.json'), 'utf8'))[queueName({ url: a, user: '42', share: ['usage', 'sessions'] })], { url: a, user: '42', share: ['usage', 'sessions'] })
    // status says the list from the config file
    const st = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`forward      ${a} as 42, sends usage, sessions; token in ${c.tokenFile}`), st.out)
    // share alone lists the saved one
    const listed = await s.run(['share'], env)
    assert.equal(lines(listed.out)[0], 'sends usage, sessions')
    // reset names each queue with its list
    writeFileSync(join(q('usage', 'sessions'), 'exporter_logs'), 'x')
    const dry = await s.run(['reset'], env)
    assert.deepEqual(lines(dry.out).slice(0, -1).sort(), [
      `2 KB waits for ${a} as 42 (usage, sessions): reset --yes deletes it`,
      `the queue for ${a} as 42 (usage, sessions, tools) is in ${q('usage', 'sessions', 'tools')} (0 KB on disk): reset --yes deletes it`,
    ].sort())
    // share none: the remote is kept and sends nothing; what waited stays, named with its list
    const none = await s.run(['start', '--share', 'none', '--settings', c.file], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.ok(lines(none.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${q('usage', 'sessions')}: share usage,sessions sends it, reset --yes deletes it with all the stack's data`), none.out)
    assert.ok(cmdline().includes(join(data, 'conf-alloy', 'local.alloy')), cmdline())
    writeFileSync(metrics, waitingMetrics(0))
    assert.equal((await s.run(['reset', '--yes'], env)).code, 0)
    assert.ok(!existsSync(data))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('a remote with no list runs the local template: the rendered file is local.alloy byte for byte, no forward variable, no queue, no token file needed, the remote kept', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39989/otlp'
  // no token file at all: a remote sent nothing needs none
  rmSync(c.tokenFile)
  try {
    const r = await s.run(['start', '--native', '--to', remote, '--user', '42', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    const pid = pidOf(data, 'otelcol')
    assert.ok(exeOf(pid).endsWith(`/${ALLOY.id}/${ALLOY.bin}`))
    assert.ok(procText(pid, 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
    assert.deepEqual(readdirSync(join(data, 'conf-alloy')), ['local.alloy'])
    assert.equal(readFileSync(join(data, 'conf-alloy', 'local.alloy'), 'utf8'), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
    assert.deepEqual(Object.keys(envOf(pid)).filter(k => k.startsWith('SKYGGN_GRAFANA_FORWARD')), [])
    assert.deepEqual(readdirSync(join(data, 'alloy')).filter(x => x.startsWith('queue')), [])
    assert.ok(!existsSync(join(data, 'alloy', 'queues.json')))
    // the kind file says the remote and its empty list; status says it sends nothing and asks Alloy nothing
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')), { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: [] } })
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.equal(st.code, 0, st.err)
    const at = lines(st.out).findIndex(l => l.startsWith('forward '))
    assert.deepEqual(lines(st.out).slice(at, at + 2), [`forward      ${remote} as 42, sends nothing: share <groups> picks what goes`, `settings     ${c.file}`])
    // up keeps it so
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 0, u.err)
    assert.equal(pidOf(data, 'otelcol'), pid)
  } finally {
    await stopServed(c)
  }
})

test('a saved share that is not a list of groups stops start, up, share and status with one line naming the key, and nothing is touched; share <groups> and share none write over it; down still runs', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39988/otlp'
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const line = `${config}: forward.share is not a list of groups: share <groups> picks what goes`
  const saved = share => JSON.stringify({ collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, ...(share === undefined ? {} : { share }) } })
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], c.env)).code, 0)
    const pid = pidOf(data, 'otelcol')
    const n = s.starts().length
    // a string, a number, an unknown name, a name in capitals, a need left out, names alone, a name twice: one line each, the value never printed
    for (const bad of ['most', 3, ['usage', 'sessions', 'bogus'], ['Usage', 'sessions'], ['usage'], ['names'], ['usage', 'usage', 'sessions'], { usage: true }, null]) {
      const text = saved(bad)
      writeFileSync(config, text)
      for (const args of [['start', '--settings', c.file], ['up'], ['share'], ['status', '--settings', c.file]]) {
        const r = await s.run(args, c.env)
        assert.equal(r.code, 1, `${JSON.stringify(bad)} ${args[0]}: ${r.out}`)
        assert.equal(r.err.trim(), line, `${JSON.stringify(bad)} ${args[0]}`)
        if (args[0] !== 'status') assert.equal(r.out, '', `${JSON.stringify(bad)} ${args[0]}`)
        for (const word of ['most', 'bogus', 'Usage']) assert.ok(!r.err.includes(word))
      }
      assert.equal(readFileSync(config, 'utf8'), text)
      assert.equal(pidOf(data, 'otelcol'), pid)
      assert.equal(s.starts().length, n)
    }
    // the valid forms of the same shape: none saved, the empty list, one group, two in another order
    for (const [good, list] of [[undefined, []], [[], []], [['sessions'], ['sessions']], [['sessions', 'usage'], ['usage', 'sessions']]]) {
      writeFileSync(config, saved(good))
      const r = await s.run(['share'], c.env)
      assert.equal(r.code, 0, `${JSON.stringify(good)}: ${r.err}`)
      assert.equal(lines(r.out)[0], list.length ? `sends ${list.join(', ')}` : 'sends nothing: share <groups> picks what goes')
      const st = await s.run(['status', '--settings', c.file], c.env)
      assert.equal(st.code, 0, `${JSON.stringify(good)}: ${st.err}`)
    }
    // share <groups> writes over a value it cannot read, as the line says
    writeFileSync(config, saved('most'))
    const over = await s.run(['share', 'usage,sessions', '--yes'], c.env)
    assert.equal(over.code, 0, over.err + over.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    // and so does share none, whatever the value's shape: the file holds the empty list, status reads it
    for (const bad of ['most', 3, null, ['usage'], ['names'], ['usage', 'usage', 'sessions'], { a: 1 }]) {
      writeFileSync(config, saved(bad))
      const none = await s.run(['share', 'none'], c.env)
      assert.equal(none.code, 0, `${JSON.stringify(bad)}: ${none.err}${none.out}`)
      assert.doesNotMatch(none.out, /share already/)
      assert.equal(lines(none.out).at(-1), `a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`, JSON.stringify(bad))
      assert.deepEqual(c.saved(), { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: [] } }, JSON.stringify(bad))
      assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
      const st = await s.run(['status', '--settings', c.file], c.env)
      assert.equal(st.code, 0, `${JSON.stringify(bad)}: ${st.err}`)
    }
    // with the stack down too: remembered, and written
    assert.equal((await s.run(['down'], c.env)).code, 0)
    writeFileSync(config, saved(['names']))
    const later = await s.run(['share', 'none'], c.env)
    assert.equal(later.out.trim(), 'remembered: the next start sends nothing')
    assert.deepEqual(c.saved().forward.share, [])
    assert.equal((await s.run(['status', '--settings', c.file], c.env)).code, 0)
    assert.equal((await s.run(['up'], c.env)).code, 0)
    // down still runs under a bad value
    writeFileSync(config, saved(['bogus']))
    const d = await s.run(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.match(d.out, /^stopped /)
  } finally {
    await stopServed(c)
  }
})

test('--share and share take a list of groups: a name that is no group is refused with the ten names, a need left out or a name twice with its line; one line otherwise, never a token or a key repeated', async () => {
  const c = await alloyCase('absent')
  const GROUPS = 'the groups are usage, sessions, requests, agents, tools, prompts, productivity, detail, machine, names'
  const NOT_SHOWN = `no group (not shown: it is long, or holds what no name does): ${GROUPS}`
  const TOKEN = `a group is not a token: the token goes in ${c.tokenFile} (node scripts/grafana.mjs token puts it there); one typed on the command line is in your shell's history, so take it out of there, and replace the token if others can read that history`
  const madeUp = 'glc_eyJmadeupNotReal0token0value'
  try {
    for (const [args, line] of [
      [['up', '--share', 'usage,sessions'], '--share is for start: up takes what start remembered'],
      [['start', '--share', 'every'], `no group "every": ${GROUPS}`],
      [['start', '--share', 'usage,sessions'], '--share goes with --to <address>'],
      [['start', '--plain', '--share', 'usage,sessions'], '--share is for forwarding, which needs Alloy: not with --plain'],
      [['start', '--local', '--share', 'usage,sessions'], '--share and --local: choose one'],
      // one refusal for every value that is no group, whatever it looks like
      [['share', 'every'], `no group "every": ${GROUPS}`],
      [['share', 'Most,usage'], `no group "most": ${GROUPS}`],
      [['share', ''], `no group "": ${GROUPS}`],
      [['share', 'usage,,sessions'], `no group "": ${GROUPS}`],
      [['share', 'none,usage'], `no group "none": ${GROUPS}`],
      [['share', 'usage'], 'usage needs sessions: its totals add up per session'],
      [['share', 'productivity'], 'productivity needs sessions: its totals add up per session'],
      [['share', 'names'], 'names alone sends nothing: it adds the real names to what other groups send'],
      [['share', 'usage,usage,sessions'], 'usage is named twice'],
      [['share', 'usage,sessions', 'tools'], 'share takes one list, such as share usage,sessions,requests'],
      [['share', '--to', 'https://otlp.example.net/otlp'], '--to is not for share: share [<groups>] [--yes]'],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'usage'], 'usage needs sessions: its totals add up per session'],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'Tools,tools'], 'tools is named twice'],
      // a token, in any case, beside a group or alone: refused as the label refuses one, never repeated
      [['share', madeUp], TOKEN],
      [['share', `usage,${madeUp.toUpperCase()}`], TOKEN],
      [['share', 'GLSA_madeup_value'], TOKEN],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', `sessions,${madeUp}`], TOKEN],
      // a line break, a terminal escape, 3,000 characters, a look-alike letter: not shown, one line
      [['share', 'us\nage'], NOT_SHOWN],
      [['share', 'u\x1b[31mred'], NOT_SHOWN],
      [['share', 'x'.repeat(3000)], NOT_SHOWN],
      [['share', 'us\u0430ge,sessions'], NOT_SHOWN],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'sessions,\x1b]0;x\x07'], NOT_SHOWN],
      // capitals are tidied and shown, as are 32 plain characters
      [['share', 'Bogus'], `no group "bogus": ${GROUPS}`],
      [['share', 'a'.repeat(32)], `no group "${'a'.repeat(32)}": ${GROUPS}`],
      [['share', 'a'.repeat(33)], NOT_SHOWN],
    ]) {
      const r = await cliAsync([...args, '--settings', c.file].filter((x, i, l) => !(args[0] === 'share' && (x === '--settings' || l[i - 1] === '--settings'))), c.env)
      assert.equal(r.code, 1, `${args.join(' ')}: ${r.out}`)
      assert.equal(r.err.trim(), line, args.join(' '))
      assert.equal(r.out, '', args.join(' '))
      assert.equal(r.err.trim().split('\n').length, 1, args.join(' '))
      assert.ok(!/[\x00-\x1f\x7f]/.test(r.err.trim()), args.join(' '))
      assert.ok(!r.err.toLowerCase().includes(madeUp.toLowerCase().slice(4)), args.join(' '))
    }
    assert.equal(c.saved(), undefined)
    // share alone with no remote: what to start first, then the groups a first start could pick
    const alone = await cliAsync(['share'], c.env)
    assert.equal(alone.code, 0, alone.err)
    assert.equal(lines(alone.out)[0], 'no remote: start --to <address> --user <id> first')
    assert.deepEqual(lines(alone.out).slice(1), shareList(readContract(ROOT), [], undefined).slice(1))
    // the valid forms of the same shapes: capitals and spaces tidied, none alone
    for (const ok of ['USAGE,sessions', ' sessions , usage ', 'none', 'tools,names']) {
      const r = await cliAsync(['share', ok], c.env)
      assert.equal(r.err.trim(), 'share sets what goes to a remote: start --to <address> --user <id> first', ok)
    }
  } finally {
    await stopServed(c)
  }
})

test('share names the model rule beside the tool rule: a model\'s name beginning arn: goes as what follows its last slash', () => {
  const contract = readContract(ROOT)
  const ARN = ": a model's name beginning arn: goes as what follows its last slash, or as other with none"
  const arnLines = (c, list) => shareList(c, list, undefined).filter(l => l.endsWith(ARN))
  // one line under goes:, naming every kept key the contract masks so, in its own order
  for (const list of [['usage', 'sessions'], ['requests'], ['agents'], ['prompts']]) {
    const keys = [...new Set(carried(contract, list).records.flatMap(r => r.arns))]
    assert.ok(keys.length > 0, list.join())
    assert.deepEqual(arnLines(contract, list), [`  ${keys.join(', ')}${ARN}`], list.join())
  }
  // a list that keeps no model says none, and nothing says it with the mask taken out of the contract
  assert.deepEqual(arnLines(contract, ['tools']), [])
  const plain = JSON.parse(JSON.stringify(contract))
  const unmask = attrs => { for (const a of attrs ?? []) if (a.mask === 'model-arn') delete a.mask }
  for (const r of plain.records) unmask(r.attributes)
  for (const svc of Object.values(plain.services)) for (const attrs of Object.values(svc.shared ?? {})) unmask(attrs)
  assert.deepEqual(arnLines(plain, ['usage', 'sessions']), [])
  // the tool rule stands beside it on its records
  assert.ok(shareList(contract, ['tools'], undefined).some(l => l.endsWith('(tool_name: built-in tools by name, others as mcp or other)')))
})

test('share shows the list and what goes; share <groups> saves it and restarts the collector alone; share none keeps the remote', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39987/otlp'
  const kept = { url: remote, user: '42', tokenFile: c.tokenFile }
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const stores = SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x))
    // share alone: the list, then what goes and what does not, as the lib says it
    const shown = await s.run(['share'], env)
    assert.equal(shown.code, 0, shown.err)
    assert.deepEqual(lines(shown.out), shareList(readContract(ROOT), ['usage', 'sessions'], undefined).join('\n').trim().split('\n'))
    // a gain needs --yes without a terminal, and changes nothing without it
    const asked = await s.run(['share', 'usage,sessions,tools'], env)
    assert.equal(asked.code, 1)
    assert.equal(asked.err.trim(), 'nothing changed: no terminal to ask on. share usage,sessions,tools --yes changes it')
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions'] })
    // with --yes: saved in the contract's order; the collector alone restarts, the stores stay
    const pid = pidOf(data, 'otelcol')
    const more = await s.run(['share', 'tools,sessions,usage', '--yes'], env)
    assert.equal(more.code, 0, more.err + more.out)
    assert.equal(lines(more.out)[0], 'tools starts: restarting alloy, the stores stay up')
    assert.equal(lines(more.out).at(-1), `forwarding a copy to ${remote} as 42: usage, sessions, tools; start --local stops it`)
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    assert.notEqual(pidOf(data, 'otelcol'), pid)
    assert.deepEqual(SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x)), stores)
    assert.match(readFileSync(join(data, 'conf-alloy', 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: usage, sessions, tools\./m)
    // a swap gains a group too, though the list keeps its length: no terminal, no --yes, nothing changes
    const swap = await s.run(['share', 'usage,sessions,requests'], env)
    assert.equal(swap.code, 1)
    assert.equal(swap.err.trim(), 'nothing changed: no terminal to ask on. share usage,sessions,requests --yes changes it')
    assert.equal(swap.out, '')
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    // the token file is checked before anything is saved: gone, the list and the collector stay as they were
    const wide = pidOf(data, 'otelcol')
    const token = readFileSync(c.tokenFile, 'utf8')
    rmSync(c.tokenFile)
    const noToken = await s.run(['share', 'usage,sessions,tools,requests', '--yes'], env)
    assert.equal(noToken.code, 1)
    assert.equal(noToken.err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again; alloy goes on forwarding with the token it read last until this is fixed, or start --local`)
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    assert.equal(pidOf(data, 'otelcol'), wide)
    writeFileSync(c.tokenFile, token, { mode: 0o600 })
    // the same list again: nothing changes
    const same = await s.run(['share', 'usage,tools,sessions'], env)
    assert.equal(same.out.trim(), 'share already usage,sessions,tools: nothing changed')
    // a loss needs no --yes and says what stops
    const less = await s.run(['share', 'sessions'], env)
    assert.equal(less.code, 0, less.err + less.out)
    assert.equal(lines(less.out)[0], 'usage, tools stop: restarting alloy, the stores stay up')
    // share none: the remote kept, sent nothing, the local template running
    const none = await s.run(['share', 'none'], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.deepEqual(c.saved().forward, { ...kept, share: [] })
    assert.equal(lines(none.out).at(-1), `a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`)
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
    assert.deepEqual(SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x)), stores)
    assert.deepEqual(lines((await s.run(['share'], env)).out)[0], 'sends nothing: share <groups> picks what goes')
    // the stack down: remembered for the next start, nothing started
    assert.equal((await s.run(['down'], env)).code, 0)
    const later = await s.run(['share', 'tools', '--yes'], env)
    assert.equal(later.out.trim(), 'remembered: the next start sends tools')
    assert.deepEqual(c.saved().forward.share, ['tools'])
    assert.ok(!SERVICES.some(x => { try { process.kill(pidOf(data, x), 0); return true } catch { return false } }))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('status says the saved list, the running one when it is another, and that two machines are one at the remote with machine on and no label', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39986/otlp'
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const status = async () => lines((await s.run(['status', '--settings', c.file], env)).out)
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions,machine', '--yes', '--settings', c.file], env)).code, 0)
    let st = await status()
    let at = st.findIndex(l => l.startsWith('forward '))
    assert.deepEqual(st.slice(at, at + 2), [`forward      ${remote} as 42, sends usage, sessions, machine; token in ${c.tokenFile}`, '  label      none: with machine on, two such machines are one at the remote'])
    assert.ok(!st.some(l => l.startsWith('  running')))
    // the config file changed by hand under a running collector: status says what runs, read from the kind file
    const saved = JSON.parse(readFileSync(config, 'utf8'))
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, share: ['sessions', 'usage'] } }))
    st = await status()
    at = st.findIndex(l => l.startsWith('forward '))
    assert.deepEqual(st.slice(at, at + 2), [`forward      ${remote} as 42, sends usage, sessions; token in ${c.tokenFile}`, '  running    usage, sessions, machine: start sends the saved list'])
    // the same list in another order adds no line
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, share: ['machine', 'sessions', 'usage'] } }))
    assert.ok(!(await status()).some(l => l.startsWith('  running')))
    // with a label, machine on says the label, never the line for none
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, label: 'desk' } }))
    st = await status()
    assert.ok(st.includes('  label      desk, as service.instance.id: label --none takes it off'), st.join('\n'))
    assert.ok(!st.some(l => l.includes('two such machines')))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('one remote is one queue however its address is spelled: another spelling asks nothing and changes nothing', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  // a token file of its own, not the one beside the config file
  const own = join(c.dir, 'keys', 'cloud token')
  mkdirSync(dirname(own))
  writeFileSync(own, `${c.token}\n`, { mode: 0o600 })
  const remote = 'http://localhost/otlp'
  try {
    const first = await s.run(['start', '--native', '--to', 'http://LocalHost:80/otlp/', '--user', '42', '--token-file', own, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err + first.out)
    // saved in its one form
    const saved = c.saved()
    assert.deepEqual(saved, { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: own, share: ['usage', 'sessions'] }, way: 'native' })
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_URL, remote)
    const pid = pidOf(data, 'otelcol')
    const n = s.starts().length
    for (const spelled of [remote, 'http://localhost/otlp/', 'http://LOCALHOST/otlp', 'http://localhost:80/otlp', 'HTTP://LocalHost:80/otlp/']) {
      // no --yes and no terminal: a change would be asked about, and declined
      const r = await s.run(['start', '--to', spelled, '--settings', c.file], env)
      assert.equal(r.code, 0, r.err + r.out)
      assert.doesNotMatch(r.out, /forwarding a copy of what|nothing forwarded|forwarding not changed|restarting|stays in|nothing waits/, spelled)
      assert.ok(lines(r.out).includes(`forwarding a copy to ${remote} as 42: usage, sessions; start --local stops it`), r.out)
      assert.deepEqual(c.saved(), saved)
      assert.equal(pidOf(data, 'otelcol'), pid)
      assert.equal(s.starts().length, n)
    }
    assert.deepEqual(readdirSync(join(data, 'alloy')).filter(x => x.startsWith('queue-')), [queueName({ url: remote, user: '42', share: ['usage', 'sessions'] })])
    // what waits names its user, and the command that forwards it names the token file it needs
    writeFileSync(metrics, waitingMetrics(2000))
    const local = await s.run(['start', '--local', '--settings', c.file], env)
    assert.equal(local.code, 0, local.err + local.out)
    const q = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
    assert.ok(lines(local.out).includes(`2 KB for ${remote} as 42 (usage, sessions) stays in ${q}: start --to ${remote} --user 42 --token-file '${own}' --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), local.out)
    assert.ok(!local.out.includes(c.token))
  } finally {
    await stopServed({ ...c, env })
  }
})

// A queue file as Alloy's otelcol.storage.file writes it (bbolt, its bucket inline): the
// queue's bookkeeping, and each waiting batch under its index. 32 KB, as Alloy makes them.
function queueFile(batches = []) {
  const PAGE = 4096
  const leaf = entries => {
    const head = Buffer.alloc(16 + entries.length * 16)
    head.writeUInt16LE(0x02, 8)
    head.writeUInt16LE(entries.length, 10)
    const body = []
    let at = head.length
    entries.forEach(([k, v, flags = 0], i) => {
      const e = 16 + i * 16
      head.writeUInt32LE(flags, e)
      head.writeUInt32LE(at - e, e + 4)
      head.writeUInt32LE(Buffer.byteLength(k), e + 8)
      head.writeUInt32LE(v.length, e + 12)
      body.push(Buffer.from(k), v)
      at += Buffer.byteLength(k) + v.length
    })
    return Buffer.concat([head, ...body])
  }
  const file = Buffer.alloc(8 * PAGE)
  for (const i of [0, 1]) {
    const o = i * PAGE
    file.writeUInt16LE(0x04, o + 8)
    file.writeUInt32LE(0xed0cdaed, o + 16)
    file.writeUInt32LE(2, o + 20)
    file.writeUInt32LE(PAGE, o + 24)
    file.writeBigUInt64LE(3n, o + 32)
    file.writeBigUInt64LE(BigInt(i + 1), o + 64)
  }
  file.writeUInt16LE(0x10, 2 * PAGE + 8)
  const own = leaf([['qmv0', Buffer.from('190100000000000000210100000000000000', 'hex')], ...batches.map((n, i) => [String(i + 1), Buffer.alloc(n)])])
  leaf([['default', Buffer.concat([Buffer.alloc(16), own]), 0x01]]).copy(file, 3 * PAGE)
  return file
}

test('reset names only the queues that hold something: a folder of empty files is not records waiting', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39991/otlp'
  const b = 'http://127.0.0.1:39990/otlp'
  const qa = join(data, 'alloy', queueName({ url: a, user: '42', share: ['usage', 'sessions'] }))
  const qa7 = join(data, 'alloy', queueName({ url: a, user: '7', share: ['usage', 'sessions'] }))
  const qb = join(data, 'alloy', queueName({ url: b, user: '42', share: ['usage', 'sessions'] }))
  const signals = ['logs', 'metrics', 'traces'].map(x => `exporter_otlp_http_otelcol.exporter.otlphttp.forward_${x}`)
  try {
    assert.equal((await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal((await s.run(['start', '--user', '7', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal((await s.run(['start', '--to', b, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    // three queues, each three files of 32 KB holding nothing but their bookkeeping
    for (const q of [qa, qa7, qb]) for (const f of signals) writeFileSync(join(q, f), queueFile())
    const dry = await s.run(['reset'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.equal(lines(dry.out).length, 1, dry.out)
    assert.match(dry.out, /^would stop the stack and delete in /)
    // one of them with batches waiting: it alone is named, with its user, and how much
    writeFileSync(join(qa, signals[0]), queueFile([500, 200]))
    writeFileSync(join(qa, signals[2]), queueFile([300]))
    const one = await s.run(['reset'], env)
    assert.deepEqual(lines(one.out).slice(0, -1), [`1 KB waits for ${a} as 42 (usage, sessions): reset --yes deletes it`])
    const r = await s.run(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out), ['stopped prometheus, loki, tempo, alloy, grafana', `deleting what waited for ${a} as 42 (usage, sessions): 1 KB`, `deleted ${data}`])
  } finally {
    await stopServed({ ...c, env })
  }
})

test('stop names the collector that ran: alloy', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  try {
    assert.equal((await s.run(['start', '--native', '--alloy', '--yes', '--settings', c.file], c.env)).code, 0)
    const r = await s.run(['stop', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lines(r.out).includes('stopped prometheus, loki, tempo, alloy, grafana'), r.out)
  } finally {
    await stopServed(c)
  }
})

test('--local on a plain collector changes nothing and says nothing forwards', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    assert.equal((await s.run(['up'], c.env)).code, 0)
    const pid = pidOf(data, 'otelcol')
    const u = await s.run(['up', '--local'], c.env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.deepEqual(lines(u.out), ['nothing forwards: --local leaves the plain collector as it is', `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`])
    const st = await s.run(['start', '--local', '--yes', '--settings', c.file], c.env)
    assert.equal(lines(st.out)[0], 'nothing forwards: --local leaves the plain collector as it is')
    assert.doesNotMatch(st.out, /restarting|alloy/)
    assert.equal(pidOf(data, 'otelcol'), pid)
    assert.ok(exeOf(pid).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    assert.equal(s.starts().length, 5)
  } finally {
    await stopServed(c)
  }
})

test('a reader that leaves early does not end a switch half done: the choice is saved, and the command exits as it would have', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const piped = (args, n) => new Promise(done => {
    const command = [process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')
    // the stub's PATH holds no docker, and must not gain the real one: bash and head by their paths
    const child = spawn('/bin/bash', ['-c', `set -o pipefail; ${command} | /usr/bin/head -${n}`], { env: callerEnv({ ...env }) })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
  try {
    assert.equal((await s.run(['start', '--native', '--to', 'http://127.0.0.1:39991/otlp', '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const p = await piped(['up', '--plain'], 1)
    assert.equal(p.err, '')
    assert.equal(p.code, 0)
    assert.deepEqual(lines(p.out), ['the collector becomes the plain one again: restarting it, the stores stay up'])
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    const l = await piped(['up', '--alloy'], 1)
    assert.equal(l.code, 0, l.err)
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'native' })
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith(`/${ALLOY.bin}`))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('while forwarding is remembered, status says when the token file is gone or open to others; up and start say Alloy goes on with the token it has', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39990/otlp'
  const goesOn = '; alloy goes on forwarding with the token it read last until this is fixed, or start --local'
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const ok = await s.run(['status', '--settings', c.file], env)
    assert.doesNotMatch(ok.out, /^ {2}token /m)
    chmodSync(c.tokenFile, 0o644)
    const open = await s.run(['status', '--settings', c.file], env)
    const at = lines(open.out).findIndex(l => l.startsWith('forward '))
    assert.equal(lines(open.out)[at + 1], `  token      ${c.tokenFile} can be read by others (mode 644): alloy goes on with the token it read last; fix it, or start --local`)
    for (const args of [['up'], ['start', '--yes', '--settings', c.file]]) {
      const r = await s.run(args, env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), `${c.tokenFile} can be read by others (mode 644): chmod 600 ${c.tokenFile}, or node scripts/grafana.mjs token --yes, then run this again${goesOn}`)
    }
    rmSync(c.tokenFile)
    const gone = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(gone.out).includes(`  token      no token file at ${c.tokenFile}: alloy goes on with the token it read last; fix it, or start --local`), gone.out)
    assert.equal((await s.run(['up'], env)).err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again${goesOn}`)
    // with nothing running, no line says alloy goes on
    assert.equal((await s.run(['down'], env)).code, 0)
    const down = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(down.out).includes(`  token      no token file at ${c.tokenFile}: start needs it; fix it, or start --local`), down.out)
    for (const args of [['up'], ['start', '--yes', '--settings', c.file]]) {
      const r = await s.run(args, env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again`, args.join(' '))
    }
    // --local needs no token file, and stops it
    assert.equal((await s.run(['start', '--local', '--yes', '--settings', c.file], env)).code, 0)
    assert.doesNotMatch((await s.run(['status', '--settings', c.file], env)).out, /token/)
  } finally {
    await stopServed({ ...c, env })
  }
})

test('under Docker, a token file replaced by rename: status says the container holds the old one, and start makes the collector again, alone', async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const remote = 'https://otlp.example.test/otlp'
  const labels = () => Object.fromEntries(readFileSync(join(c.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t')))
  const ups = () => c.docker.log().split('\n').filter(l => l.includes(' up -d ')).length
  try {
    assert.equal((await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const first = labels()
    // written in place: the same file, nothing to do
    writeFileSync(c.tokenFile, `${c.token}_2\n`)
    assert.doesNotMatch((await cliAsync(['status', '--settings', c.file], env)).out, /^ {2}token /m)
    const n = ups()
    assert.doesNotMatch((await cliAsync(['start', '--settings', c.file], env)).out, /restarting/)
    assert.equal(ups(), n)
    // a new file renamed over it, as editors and mv do: the container still holds the old one
    const fresh = join(c.dir, 'new.token')
    writeFileSync(fresh, `${c.token}_3\n`, { mode: 0o600 })
    renameSync(fresh, c.tokenFile)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`  token      ${c.tokenFile} is not the file alloy's container holds: start takes the new token`), st.out)
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.equal(lines(again.out)[1], 'the token file is another file now: restarting alloy to read it, the stores stay up')
    assert.equal(ups(), n + 1)
    assert.deepEqual(SERVICES.filter(svc => labels()[svc] !== first[svc]), ['otelcol'])
    assert.doesNotMatch((await cliAsync(['status', '--settings', c.file], env)).out, /^ {2}token /m)
    for (const text of [c.docker.log(), c.docker.envLog()]) assert.ok(!text.includes(c.token))
  } finally {
    c.done()
  }
})

test('a plain stack at offset 54000 works: status and up, and run/ports.json holds no port of Alloy\'s', { timeout: 60_000 }, async t => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const env = { ...c.env, SKYGGN_GRAFANA_OFFSET: '54000' }
  const p = ports({ SKYGGN_GRAFANA_OFFSET: '54000' })
  const free = port => new Promise(done => { const x = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => x.close(() => done(true))) })
  const all = await Promise.all(Object.values(p).map(free))
  if (!all.every(Boolean)) {
    c.done()
    return t.skip('a port of offset 54000 is taken here')
  }
  try {
    const st = await s.run(['status', '--settings', c.file], env)
    assert.equal(st.code, 0, st.err)
    assert.match(st.out, /^otelcol {6}down/m)
    const u = await s.run(['up'], env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.match(u.out, /^otelcol {4}ready/m)
    const written = JSON.parse(readFileSync(join(env.SKYGGN_GRAFANA_DATA, 'run', 'ports.json'), 'utf8'))
    assert.deepEqual(Object.keys(written).sort(), PORTS.map(q => q.key).sort())
    assert.equal((await s.run(['status', '--settings', c.file], env)).code, 0)
  } finally {
    await stopServed({ ...c, env })
  }
})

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

test('start, with the person\'s own account switch: the stack comes up, nothing refused, their value left and said once; stop leaves it', { timeout: 120_000 }, async () => {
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
    const stopped = await s.run(['stop', '--settings', c.file], c.env)
    assert.equal(stopped.code, 0, stopped.err + stopped.out)
    assert.ok(lines(stopped.out).includes('  kept env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID = "true" (yours)'), stopped.out)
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

test('under Docker, start --gpu on starts the card\'s poller once, status says so, --gpu off and stop stop it, and the choice is remembered', { timeout: 60_000 }, async () => {
  const c = await startCase('ok')
  fakeSmiIn(c.docker.PATH)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const env = { ...c.env, SKYGGN_GRAFANA_GPU_EVERY_MS: '200' }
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
    assert.equal(lines(r.out).filter(l => /nvidia-smi|GPU/.test(l)).join('\n'), 'no nvidia-smi here: no GPU figures (the rest of the stack runs)')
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
  const env = { ...c.env, PATH: `${bin}:${c.env.PATH}`, SKYGGN_GRAFANA_GPU_EVERY_MS: '200' }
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
    // one of root's
    const root = await tokenRun(['token', '--remove', '--token-file', '/etc/hostname'], env)
    assert.equal(root.err.trim(), `/etc/hostname is not yours (owner uid ${statSync('/etc/hostname').uid}): nothing deleted`)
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
  assert.match(help, /\| service_instance_id="<name>" \(Loki\)/)
  assert.match(help, /seen by everyone who reads the remote: pick one that says nothing about you/)
})
