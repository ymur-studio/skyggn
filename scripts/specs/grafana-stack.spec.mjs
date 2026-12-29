// The stack's command, scripts/grafana.mjs, and its library: the export keys on and off write into
// Claude Code's settings file, the ports, the pinned versions and their archives, the configs it
// renders, the processes it starts and stops (copies of bash under the services' own program paths),
// the settings file's edges, Grafana's, Loki's and Tempo's own settings, what a Docker stack keeps and
// publishes, the reports key, and a stack the command did not start. The fakes are in
// grafana-fakes.mjs; nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  HERE, NATIVE_ON, PORTS, SERVICES, SYSTEMS, alloyOf, build, runsNatively, versionsOf, ago, archiveName, checkArchive, commands, config, exportKeys, exportState, layoutOf, portClash, ports, readiness, render,
  renderAll, settingsOff, settingsOn, size, templateVars, unzip, readContract, managedEnv, managedLine, managedRead, managedOffLine, managedOtel,
  managedSaid, managedSettingsFile, NOT_SENDING, NOT_SENDING_APART, PROXY_SAID, isProxied, readApart, installedReads, installedAlone, copiesOf, holdsInline,
  pluginsRoots, cloneOffLine,
} from '../lib/grafana.mjs'
import { composeYaml } from '../lib/compose-yaml.mjs'
import { bindsOf, oneBind, publishedOf } from '../lib/doc-tables/reach-levels.mjs'
import { endpointOf, givenAs, grafanaSays, isGiven, isProxied as modIsProxied, readApart as modReadApart } from '../../mod/hooks/export.ts'
import { CLI, callerEnv, fakeCache, freeOffset, endAll as killAll, pause, quietOffset } from './fakes.mjs'
import { scratch, NO_CONFIG, LAYOUTS, cli, zipOf, startAs, binOf, running, cliAsync, strangerStack, lines, stubDocker } from './grafana-fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const VERSIONS = versionsOf()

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

// --- the settings file ---

const KEYS = exportKeys(4318, { grafana: 3000 })
const OFF = exportKeys(4318, { grafana: 3000, details: true })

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

test('a signal of Claude Code\'s export that a key of its own sends elsewhere: status names it, and on, once it has written', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file }
    const at = `http://127.0.0.1:${QUIET_OTLP}`
    const keyOf = signal => `OTEL_EXPORTER_OTLP_${signal.toUpperCase()}_ENDPOINT`
    const says = signal => `Claude Code's ${signal} go to https://***@otel.example.com/v1?*** by ${keyOf(signal)}, not to this stack`
    const far = 'https://you:made-up-pw@otel.example.com/v1?k=made-up-key'
    const on = { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp', OTEL_METRICS_EXPORTER: 'console, otlp', OTEL_TRACES_EXPORTER: 'otlp', OTEL_EXPORTER_OTLP_ENDPOINT: at }
    const claude = more => exportState(JSON.stringify({ env: { ...on, ...more } }), QUIET_OTLP, { grpc: QUIET_OTLP - 1 }).claude
    for (const signal of ['logs', 'metrics', 'traces']) {
      const key = keyOf(signal)
      assert.equal(claude({ [key]: far }), `on, to ${at}; ${says(signal)}`)
      // with no address for the rest, that signal alone goes; with the telemetry off, nothing does
      assert.equal(claude({ OTEL_EXPORTER_OTLP_ENDPOINT: undefined, [key]: far }), `off; ${says(signal)}`)
      assert.equal(claude({ CLAUDE_CODE_ENABLE_TELEMETRY: undefined, [key]: far }), 'off')
      // nor does it with that signal's exporter off, or another than OTLP
      for (const exporter of [undefined, 'none', 'console']) assert.equal(claude({ [`OTEL_${signal.toUpperCase()}_EXPORTER`]: exporter, [key]: far }), `on, to ${at}`, String(exporter))
      // this stack's own address, with that signal's path, as localhost or at the gRPC port, and a key left blank: nothing said
      for (const here of [`${at}/v1/${signal}`, `http://localhost:${QUIET_OTLP}/v1/${signal}`, `http://127.0.0.1:${QUIET_OTLP - 1}`, '', ' ']) assert.equal(claude({ [key]: here }), `on, to ${at}`, here)
      // another port of this machine, and https at the stack's: neither is this stack
      for (const other of ['http://127.0.0.1:9', at.replace('http:', 'https:')]) assert.equal(claude({ [key]: other }), `on, to ${at}; Claude Code's ${signal} go to ${other} by ${key}, not to this stack`)
      // no http or https address: the key alone, as what it holds may be a name and a password
      assert.equal(claude({ [key]: 'you:made-up-pw@otel.example.com:4318' }), `on, to ${at}; Claude Code's ${signal} go to the address in ${key}, not to this stack`)
      // on writes the rest, names the key once and leaves it; Claude Code's half not written, nothing said
      writeFileSync(file, JSON.stringify({ env: { [key]: far } }))
      const skyggn = cli(['on', '--skyggn-only'], env)
      assert.equal(skyggn.code, 0, skyggn.err)
      assert.ok(!skyggn.out.includes(key), skyggn.out)
      const r = cli(['on'], env)
      assert.equal(r.code, 0, r.err)
      assert.equal(lines(r.out).filter(l => l === says(signal)).length, 1, r.out)
      assert.equal(JSON.parse(readFileSync(file, 'utf8')).env[key], far)
    }
    // two keys, one line
    assert.equal(claude({ [keyOf('logs')]: far, [keyOf('traces')]: far }), `on, to ${at}; ${says('logs')}; ${says('traces')}`)
    // another address for the rest too
    assert.equal(claude({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://otel.example.com', [keyOf('logs')]: far }), `on, to http://otel.example.com (not this stack); ${says('logs')}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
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
    '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', '[::2]', '0.0.0.0', '10.0.0.5', '192.168.1.5', '[fe80::1]', 'host.docker.internal', 'made-up.localhost', 'otel.example.com', '127.0.0.1.example.com', '%6c%6fcalhost', 'evil.example\\@127.0.0.1', 'evil.example@127.0.0.1', '127.0.0.1@evil.example',
    '127.0.0.1\\@evil.example', 'u:p@localhost', 'user\\:pass@otel.example.com', '@127.0.0.1', 'a@', '', '[::1', '127.0.0.1%2f@otel.example.com',
    'u:pw9@127.0.0.1', 'u:pw9@otel.example.com', 'u:pw9/x@127.0.0.1', 'u:12/pw9@otel.example.com', 'u:pw9\\x@127.0.0.1', 'u\\:pw9@x@otel.example.com', 'u:pw9%2Fx%5Cy%40z@otel.example.com']
  const endings = ['', ':4318', '/v1/logs', ':4318/', ':4318/v1/logs/', '/x\\y', ':99999', ':', '?x=1', '#x', ' :4318', '/a@b']
  const given = [...schemes.flatMap(s => hosts.flatMap(h => endings.map(e => s + h + e))), ' http://127.0.0.1:4318 ', 'http://127.0.0.1:4318\n'].filter(at => at.trim())
  for (const at of given) {
    const st = exportState(opts({ otlpEndpoint: at, otlpReports: true }), 4318)
    if (endpointOf(at)) {
      assert.match(st.skyggn, /^on, to /, at)
      // whatever the scheme, the host a URL parser reads is this computer's own: nothing else is ever sent to
      assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(endpointOf(at)).hostname), at)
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
  assert.ok(given.some(at => at.startsWith('https://') && endpointOf(at)))
  assert.ok(given.filter(at => at.startsWith('https://') && at.includes('otel.example.com')).every(at => !endpointOf(at)))
  assert.ok(given.some(at => readApart(at)) && given.some(at => !endpointOf(at) && !readApart(at)))
  // an option of blanks alone is empty, as the mod reads it
  for (const at of ['', '   ', ' \t\n']) {
    assert.deepEqual(exportState(opts({ otlpEndpoint: at, otlpReports: true }), 4318), { claude: 'off', skyggn: 'off', reports: 'off (otlpReports is set, but no otlpEndpoint)' }, JSON.stringify(at))
    assert.equal(grafanaSays({ endpoint: endpointOf(at), given: isGiven(at), reports: false, grafana: '', sent: { ok: false, at: 0 }, sessionId: '' }), 'not sending: otlpEndpoint is empty')
  }
})

test('status judges a web proxy as the mod does, and says it of the settings\' own env block where skyggn would send, with no value of it', () => {
  const proxy = 'http://made-up-name:made-up-word@proxy.example.com:3128'
  const names = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']
  const status = (env, at) => exportState(JSON.stringify({ env, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } }), 4318).skyggn
  // among them what does not name a host: a tab beside it, one bracket alone, brackets round a host that has none
  const lists = [undefined, '', ' ', '*', 'corp.example.com, *', 'localhost,127.0.0.1,::1', 'localhost, 127.0.0.1, ::1', '127.0.0.1', 'localhost', '::1', '[::1]', 'LOCALHOST', '127.0.0.1:4318', '.localhost', '127.0.0.0/8', 'corp.example.com', 'corp.example.com,,127.0.0.1,',
    'localhost,\t127.0.0.1,\t::1', '[::1', '[127.0.0.1],[localhost]', 'localhost 127.0.0.1 ::1', '10.0.0.0/8, corp.example.com 127.0.0.1']
  const seen = new Set()
  for (const at of ['http://127.0.0.1:4318', 'http://LOCALHOST:4318/', 'https://localhost', 'http://[::1]:4318/v1/logs', 'http://127.1:4318']) {
    for (const set of [[], names.map(() => ''), ...names.flatMap((_, i) => [proxy, ' '].map(value => names.map((_, j) => (j === i ? value : undefined))))]) {
      for (const upper of lists) for (const lower of lists) {
        const judged = isProxied(at, set, [upper, lower])
        assert.equal(judged, modIsProxied(endpointOf(at), set, [upper, lower]), JSON.stringify([at, set, upper, lower]))
        const env = Object.fromEntries([...names.map((name, i) => [name, set[i]]), ['NO_PROXY', upper], ['no_proxy', lower]].filter(([, value]) => value !== undefined))
        const said = status(env, at)
        assert.equal(said.endsWith(`; ${PROXY_SAID}`), judged, JSON.stringify([at, env]))
        assert.ok(said.startsWith('on, to ') && !/made-up|corp\.example/.test(said), said)
        seen.add(judged)
      }
    }
  }
  assert.deepEqual([...seen].sort(), [false, true])
  // blanks round the address, one a URL parser refuses among them, are no part of it
  for (const at of [' http://127.0.0.1:4318\n', '\u00a0http://127.0.0.1:4318']) assert.ok(status({ HTTP_PROXY: proxy }, at).endsWith(`; ${PROXY_SAID}`), JSON.stringify(at))
  // where skyggn sends nothing of itself, no proxy is spoken of
  for (const at of ['', 'https://otel.example.com']) assert.ok(!status({ HTTP_PROXY: proxy }, at).includes('proxy'), at)
  // both say what to put where, in the same words
  const says = grafanaSays({ endpoint: 'http://127.0.0.1:4318/v1/logs', reports: false, grafana: '', sent: { ok: false, at: 5 }, sessionId: '', proxied: true }).split('\n')[0]
  assert.match(says, /add localhost,127\.0\.0\.1,::1 to NO_PROXY, and to no_proxy where it is set/)
  assert.equal(PROXY_SAID, 'a web proxy is set in these settings, and skyggn sends nothing under one unless NO_PROXY names this machine: add localhost,127.0.0.1,::1 to it, and to no_proxy where it is set')
})

test('on says it of a web proxy in the file it writes skyggn\'s address into, once, and changes neither variable', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const run = (env, ...flags) => {
      writeFileSync(file, JSON.stringify({ env }))
      const r = cli(['on', ...flags], { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file })
      assert.equal(r.code, 0, r.err)
      const kept = JSON.parse(readFileSync(file, 'utf8')).env
      assert.deepEqual([kept.https_proxy, kept.no_proxy], [env.https_proxy, env.no_proxy])
      assert.ok(!/made-up/.test(r.out), r.out)
      return lines(r.out).filter(l => l === PROXY_SAID).length
    }
    const proxy = { https_proxy: 'http://made-up-name:made-up-word@proxy.example.com:3128' }
    assert.deepEqual([run(proxy), run(proxy, '--skyggn-only'), run(proxy, '--claude-only'), run({ ...proxy, no_proxy: 'localhost,127.0.0.1,::1' })], [1, 1, 0, 0])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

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

test('on with skyggn installed by name the copy that loads says in one line that it does not write that copy\'s option, and writes what it writes without it', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file }
    // the address is this stack's, at the offset the command runs with
    const line = installedReads(QUIET_OTLP)
    const said = r => r.out.split('\n').filter(l => l === line).length
    assert.equal(line, `skyggn installed by name (skyggn@skyggn) reads its own options, which on and start do not write: its records reach this stack while its otlpEndpoint, set in /config, is http://127.0.0.1:${QUIET_OTLP}; node scripts/grafana.mjs setup loads this folder in its place`)
    // the installed copy alone: written, and said once; said again where on finds it on
    writeFileSync(file, JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': true } }))
    const on = cli(['on'], env)
    assert.equal(on.code, 0, on.err)
    assert.equal(said(on), 1, on.out)
    const data = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(data.pluginConfigs.skyggn.options.otlpEndpoint, `http://127.0.0.1:${QUIET_OTLP}`)
    assert.equal(data.pluginConfigs['skyggn@skyggn'], undefined)
    const again = cli(['on'], env)
    assert.ok(again.out.startsWith(`already on in ${file}`), again.out)
    assert.equal(said(again), 1, again.out)
    // Claude Code's half alone is no record of skyggn's: nothing said
    assert.equal(said(cli(['on', '--claude-only'], env)), 0)
    // a clone named (this folder, a skyggn) loads in its place: nothing said, unless that clone is turned off
    const named = { ...JSON.parse(readFileSync(file, 'utf8')), env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }
    writeFileSync(file, JSON.stringify(named))
    assert.equal(said(cli(['on'], env)), 0)
    // skyggn@inline turned off: that key is named, never setup, which leaves it; with no installed copy on, nothing loads
    for (const [plugins, installed] of [[{ 'skyggn@skyggn': true, 'skyggn@inline': false }, true], [{ 'skyggn@inline': false }, false]]) {
      writeFileSync(file, JSON.stringify({ ...named, enabledPlugins: plugins }))
      const off = cli(['on'], env)
      assert.equal(said(off), 0, off.out)
      assert.equal(off.out.split('\n').filter(l => l === cloneOffLine(file, installed)).length, 1, off.out)
      assert.equal(said(cli(['on', '--claude-only'], env)), 0)
    }
    assert.equal(cloneOffLine('~/.claude/settings.json', true), "~/.claude/settings.json turns skyggn@inline off, so skyggn installed by name (skyggn@skyggn) loads in this folder's place: take enabledPlugins.\"skyggn@inline\" out")
    assert.equal(cloneOffLine('~/.claude/settings.json', false, true), '~/.claude/settings.json names this folder, but turns skyggn@inline off, so this folder does not load: take enabledPlugins."skyggn@inline" out')
    // the installed copy turned off: nothing said
    writeFileSync(file, JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': false } }))
    assert.equal(said(cli(['on'], env)), 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on run from skyggn installed by name, the copy that loads, points at a clone, never at setup, which refuses there', () => {
  const dir = scratch()
  try {
    // the command's own files in a folder of a plugins folder's cache, as an install by name lays them out
    const plugins = join(dir, 'plugins')
    const copy = join(plugins, 'cache', 'skyggn', 'skyggn', '0.0.1-spec')
    mkdirSync(join(copy, 'scripts', 'lib'), { recursive: true })
    copyFileSync(join(ROOT, 'scripts', 'grafana.mjs'), join(copy, 'scripts', 'grafana.mjs'))
    for (const f of ['grafana.mjs', 'grafana-drift.mjs', 'grafana-gpu.mjs', 'grafana-cloud.mjs', 'process.mjs', 'download.mjs']) copyFileSync(join(ROOT, 'scripts', 'lib', f), join(copy, 'scripts', 'lib', f))
    mkdirSync(join(copy, 'grafana', 'contract'), { recursive: true })
    copyFileSync(join(ROOT, 'grafana', 'contract', 'records.v1.json'), join(copy, 'grafana', 'contract', 'records.v1.json'))
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file, CLAUDE_CODE_PLUGIN_CACHE_DIR: plugins }
    const on = settings => {
      writeFileSync(file, JSON.stringify(settings))
      const r = spawnSync(process.execPath, [join(copy, 'scripts', 'grafana.mjs'), 'on'], { encoding: 'utf8', env: callerEnv({ SKYGGN_GRAFANA_CONFIG: NO_CONFIG, ...env }) })
      assert.equal(r.status, 0, r.stderr)
      return r.stdout.split('\n')
    }
    const [inside, outside] = [installedReads(QUIET_OTLP, true), installedReads(QUIET_OTLP)]
    assert.equal(inside, `skyggn installed by name (skyggn@skyggn) reads its own options, which on and start do not write: its records reach this stack while its otlpEndpoint, set in /config, is http://127.0.0.1:${QUIET_OTLP}; for a clone in its place, clone skyggn and run setup there (README.md, Install)`)
    // on in the settings file, or not there (an install for one project): said once, and never setup's line
    for (const settings of [{ enabledPlugins: { 'skyggn@skyggn': true } }, {}]) {
      const out = on(settings)
      assert.deepEqual([out.filter(l => l === inside).length, out.filter(l => l === outside).length], [1, 0], out.join('\n'))
    }
    // a clone named loads in its place: nothing said
    assert.ok(!on({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT }, enabledPlugins: { 'skyggn@skyggn': true } }).includes(inside))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('on, off and status write and read skyggn@inline beside skyggn: a clone reads it over skyggn, key by key, and Claude Code\'s options dialog for a clone saves every value there', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file }
    const at = `http://127.0.0.1:${QUIET_OTLP}`
    const url = `http://127.0.0.1:${3000 + Number(QUIET)}`
    const write = data => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
    const read = () => JSON.parse(readFileSync(file, 'utf8'))
    const state = () => {
      const r = cli(['status', '--json'], env)
      return JSON.parse(r.out.slice(r.out.indexOf('{'))).settings
    }
    const clone = { CLAUDE_CODE_PLUGIN_DIRS: ROOT }
    // as the dialog leaves them: every value it showed copied into skyggn@inline, otlpReports false among them
    const saved = { quietMinutes: 4, otlpEndpoint: at, otlpReports: false, usage: true }
    write({ env: clone, pluginConfigs: { skyggn: { options: { otlpEndpoint: at, grafanaUrl: url } }, 'skyggn@inline': { options: saved } } })
    const reports = cli(['on', '--reports'], env)
    assert.equal(reports.code, 0, reports.err)
    assert.ok(reports.out.split('\n').includes('  + pluginConfigs."skyggn@inline".options.otlpReports = true'), reports.out)
    assert.deepEqual(read().pluginConfigs['skyggn@inline'].options, { quietMinutes: 4, otlpEndpoint: at, usage: true, otlpReports: true })
    assert.deepEqual(state(), { file, claude: `on, to ${at}`, skyggn: `on, to ${at}`, reports: 'on' })
    // off takes skyggn's keys out of both, and leaves the rest of what the dialog saved
    const off = cli(['off'], env)
    assert.equal(off.code, 0, off.err)
    assert.ok(off.out.split('\n').includes('  - pluginConfigs."skyggn@inline".options.otlpEndpoint'), off.out)
    assert.deepEqual(read(), { env: clone, pluginConfigs: { 'skyggn@inline': { options: { quietMinutes: 4, usage: true } } } })
    assert.deepEqual(state(), { file, claude: 'off', skyggn: 'off', reports: 'off' })
    // on writes skyggn@inline's keys where the file holds that object, and only there
    const on = cli(['on'], env)
    assert.equal(on.code, 0, on.err)
    assert.deepEqual(read().pluginConfigs['skyggn@inline'].options, { quietMinutes: 4, usage: true, otlpEndpoint: at, grafanaUrl: url })
    assert.equal(cli(['off'], env).code, 0)
    write({ env: clone })
    assert.equal(cli(['on'], env).code, 0)
    assert.equal(read().pluginConfigs['skyggn@inline'], undefined)
    assert.equal(cli(['off'], env).code, 0)
    // another address there is a clash, as in skyggn's own key; a Grafana address there is the person's own
    write({ env: clone, pluginConfigs: { 'skyggn@inline': { options: { otlpEndpoint: 'https://otlp.example' } } } })
    const clash = cli(['on'], env)
    assert.equal(clash.code, 1)
    assert.match(clash.err, /^pluginConfigs\."skyggn@inline"\.options\.otlpEndpoint already holds "https:\/\/otlp\.example": nothing changed \(--force overwrites, --claude-only leaves skyggn's options as they are\)$/m)
    // with --skyggn-only or --reports, --claude-only is no way past it: the line names --force alone
    for (const flag of ['--skyggn-only', '--reports']) {
      const alone = cli(['on', flag], env)
      assert.equal(alone.code, 1, alone.out)
      assert.match(alone.err, /^pluginConfigs\."skyggn@inline"\.options\.otlpEndpoint already holds "https:\/\/otlp\.example": nothing changed \(--force overwrites\)$/m, flag)
    }
    // --claude-only passes it, and leaves skyggn's options as they are
    const claude = cli(['on', '--claude-only'], env)
    assert.equal(claude.code, 0, claude.err)
    assert.deepEqual(read().pluginConfigs, { 'skyggn@inline': { options: { otlpEndpoint: 'https://otlp.example' } } })
    assert.equal(cli(['off'], env).code, 0)
    // empty addresses, which the dialog saves for a clone with the rest, are no clash, under either key, and one of
    // blanks alone is empty, as the mod reads it: on writes this stack's in their place
    for (const [id, name] of [['skyggn@inline', '"skyggn@inline"'], ['skyggn', 'skyggn']]) {
      for (const [otlpEndpoint, grafanaUrl] of [['', ''], ['  ', ''], ['', ' \t'], [' ', '  ']]) {
        write({ env: clone, pluginConfigs: { [id]: { options: { otlpEndpoint, grafanaUrl, quietMinutes: 4 } } } })
        const blank = cli(['on'], env)
        const which = `${id} ${JSON.stringify([otlpEndpoint, grafanaUrl])}: ${blank.out}${blank.err}`
        assert.equal(blank.code, 0, which)
        assert.ok(blank.out.split('\n').includes(`  + pluginConfigs.${name}.options.otlpEndpoint = "${at}"`), which)
        assert.deepEqual(read().pluginConfigs[id].options, { quietMinutes: 4, otlpEndpoint: at, grafanaUrl: url }, which)
        assert.equal(cli(['off'], env).code, 0)
      }
    }
    write({ env: clone, pluginConfigs: { 'skyggn@inline': { options: { grafanaUrl: 'https://grafana.example' } } } })
    const theirs = cli(['on'], env)
    assert.ok(theirs.out.split('\n').includes('  kept pluginConfigs."skyggn@inline".options.grafanaUrl = "https://grafana.example" (yours)'), theirs.out)
    assert.deepEqual(read().pluginConfigs, { 'skyggn@inline': { options: { grafanaUrl: 'https://grafana.example', otlpEndpoint: at } }, skyggn: { options: { otlpEndpoint: at } } })
    assert.equal(cli(['off'], env).code, 0)
    // reports that skyggn@inline holds on stay on, and status reads skyggn@inline over skyggn: even an empty address there wins
    write({ env: clone, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } }, 'skyggn@inline': { options: { otlpReports: true } } } })
    assert.match(cli(['on'], env).out, /^reports stay on \(otlpReports is true\)/m)
    assert.equal(state().reports, 'on')
    write({ env: clone, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } }, 'skyggn@inline': { options: { otlpEndpoint: '' } } } })
    assert.equal(state().skyggn, 'off')
    // the installed copy the one that loads: status reads its own key alone
    write({ enabledPlugins: { 'skyggn@skyggn': true }, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } })
    assert.equal(state().skyggn, 'off')
    write({ enabledPlugins: { 'skyggn@skyggn': true }, pluginConfigs: { 'skyggn@skyggn': { options: { otlpEndpoint: at, otlpReports: true } } } })
    assert.deepEqual(state(), { file, claude: 'off', skyggn: `on, to ${at}`, reports: 'on' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('under skyggn@inline: --force finds a hidden value in the copy beside the file; a copy of a file this command wrote leaves its keys out; off says nothing of an otlpReports of false', () => {
  const dir = scratch()
  try {
    const file = join(dir, 's.json')
    const copy = `${file}.before-skyggn-grafana`
    const env = { SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: QUIET, SKYGGN_GRAFANA_SETTINGS: file }
    const at = `http://127.0.0.1:${QUIET_OTLP}`
    const write = (f, data) => writeFileSync(f, JSON.stringify(data, null, 2) + '\n')
    const read = f => JSON.parse(readFileSync(f, 'utf8'))
    // a name and password under skyggn@inline, which the copy beside the file holds too
    const held = { env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1' }, pluginConfigs: { 'skyggn@inline': { options: { otlpEndpoint: 'https://u:pw@otlp.example.test/otlp' } } } }
    write(file, held)
    write(copy, held)
    const forced = cli(['on', '--force'], env)
    assert.equal(forced.code, 0, forced.err + forced.out)
    assert.ok(lines(forced.out).includes(`the values --force replaced are in ${copy}`), forced.out)
    assert.equal(cli(['off'], env).code, 0)
    rmSync(file, { force: true })
    rmSync(copy, { force: true })
    // a file on made from nothing, then given a skyggn@inline object by Claude Code (the mark beside it
    // no longer counts): the copy the next on makes is the file without on's keys, so off takes every one out
    assert.equal(cli(['on'], env).code, 0)
    const made = read(file)
    write(file, { ...made, pluginConfigs: { ...made.pluginConfigs, 'skyggn@inline': { options: { refreshSeconds: 7 } } } })
    const again = cli(['on'], env)
    assert.equal(again.code, 0, again.err)
    assert.ok(lines(again.out).includes(`as it was before this command first changed it: ${copy}`), again.out)
    assert.deepEqual(read(copy), { pluginConfigs: { 'skyggn@inline': { options: { refreshSeconds: 7 } } } })
    const off = cli(['off'], env)
    assert.equal(off.code, 0, off.err)
    assert.doesNotMatch(off.out, /kept|yours/)
    assert.deepEqual(read(file), { pluginConfigs: { 'skyggn@inline': { options: { refreshSeconds: 7 } } } })
    // the options dialog's Save copies otlpReports false into skyggn@inline: the default, kept without a word
    write(file, { ...made, pluginConfigs: { ...made.pluginConfigs, 'skyggn@inline': { options: { otlpEndpoint: at, otlpReports: false, quietMinutes: 4 } } } })
    const quiet = cli(['off'], env)
    assert.equal(quiet.code, 0, quiet.err)
    assert.doesNotMatch(quiet.out, /otlpReports|kept/)
    assert.deepEqual(read(file).pluginConfigs, { 'skyggn@inline': { options: { otlpReports: false, quietMinutes: 4 } } })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('which copy loads, by the settings: the installed one alone or with its clone turned off; the options each reads', () => {
  const home = '/home/you'
  const skyggns = ['/home/you/tools/skyggn', '/opt/old-skyggn']
  const isSkyggn = p => skyggns.includes(p)
  const alone = data => installedAlone(JSON.stringify(data), isSkyggn, home)
  const on = { enabledPlugins: { 'skyggn@skyggn': true } }
  assert.equal(alone(on), true)
  assert.equal(alone({ ...on, env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/mod-a' } }), true)
  for (const dirs of ['/home/you/tools/skyggn', '~/tools/skyggn', '/opt/mod-a:/opt/old-skyggn']) assert.equal(alone({ ...on, env: { CLAUDE_CODE_PLUGIN_DIRS: dirs } }), false, dirs)
  assert.equal(alone({ enabledPlugins: { 'skyggn@skyggn': true, 'skyggn@inline': false }, env: { CLAUDE_CODE_PLUGIN_DIRS: '~/tools/skyggn' } }), true)
  for (const value of [false, 'true', 1, null]) assert.equal(alone({ enabledPlugins: { 'skyggn@skyggn': value } }), false, String(value))
  assert.equal(alone({}), false)
  // a file that cannot be read says nothing
  assert.equal(installedAlone('{"enabledPlugins": ', isSkyggn, home), false)
  assert.equal(installedAlone('', isSkyggn, home), false)
  // run from the installed copy: it loads whatever the settings file says of it, unless a clone is named
  assert.equal(installedAlone('', isSkyggn, home, true), true)
  assert.equal(installedAlone(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '~/tools/skyggn' } }), isSkyggn, home, true), false)
  assert.equal(installedAlone(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '~/tools/skyggn' }, enabledPlugins: { 'skyggn@inline': false } }), isSkyggn, home, true), true)
  // the plugins folders: a leading ~ in CLAUDE_CODE_PLUGIN_CACHE_DIR is home
  assert.deepEqual(pluginsRoots({ CLAUDE_CODE_PLUGIN_CACHE_DIR: '~/plug' }, home), ['/home/you/plug', '/home/you/.claude/plugins'])
  assert.deepEqual(pluginsRoots({ CLAUDE_CODE_PLUGIN_CACHE_DIR: '~' }, home), ['/home/you', '/home/you/.claude/plugins'])
  // skyggn's keys under skyggn@inline too, where the file holds that object
  const inline = exportKeys(4318, { grafana: 3000, reports: true, claude: false, inline: true })
  assert.deepEqual(inline.map(k => k.path.slice(1, 2).concat(k.path.at(-1)).join(' ')), ['skyggn otlpEndpoint', 'skyggn grafanaUrl', 'skyggn otlpReports', 'skyggn@inline otlpEndpoint', 'skyggn@inline grafanaUrl', 'skyggn@inline otlpReports'])
  assert.deepEqual(exportKeys(4318, { grafana: 3000, inline: true, skyggn: false }), exportKeys(4318, { grafana: 3000, skyggn: false }))
  assert.deepEqual(['{"pluginConfigs":{"skyggn@inline":{}}}', '{"pluginConfigs":{"skyggn@inline":1}}', '{"pluginConfigs":{"skyggn":{}}}', '{', ''].map(holdsInline), [true, false, false, false, false])
  // status: skyggn's half by the copy that loads
  const both = JSON.stringify({ pluginConfigs: { skyggn: { options: { otlpEndpoint: 'http://127.0.0.1:4318' } }, 'skyggn@skyggn': { options: { otlpEndpoint: 'http://127.0.0.1:4319' } } } })
  assert.deepEqual([exportState(both, 4318).skyggn, exportState(both, 4318, { installed: true }).skyggn], ['on, to http://127.0.0.1:4318', 'on, to http://127.0.0.1:4319 (not this stack)'])
  // the options: the installed copy its own key alone; a clone skyggn, then skyggn@inline over it, key by key
  const c = copiesOf({ pluginConfigs: { skyggn: { options: { palette: 'ember', usage: true } }, 'skyggn@inline': { options: { usage: false } }, 'skyggn@skyggn': { options: { backdrop: 'aurora' } } } })
  assert.deepEqual([c.cloneOptions, c.installedOptions], [{ palette: 'ember', usage: false }, { backdrop: 'aurora' }])
  assert.deepEqual(copiesOf({ pluginConfigs: { 'skyggn@inline': { options: { usage: false } } } }).cloneOptions, { usage: false })
  assert.deepEqual(copiesOf({ pluginConfigs: { skyggn: { options: ['x'] } } }), { installed: false, cloneOff: false, installedOptions: undefined, cloneOptions: undefined })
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

test('every system\'s pinned builds have a URL of that system, a 64-hex sum, a size and a program, each in the same folder on every system', () => {
  const ids = system => [...versionsOf(system), alloyOf(system)].map(v => v.id)
  const sums = []
  for (const system of Object.keys(SYSTEMS)) {
    const [os, arch] = system.split('-')
    // the archive names the system as each release does: amd64 for Node's x64
    const cpu = arch === 'x64' ? 'amd64' : arch
    assert.deepEqual(versionsOf(system).map(v => v.service), SERVICES, system)
    for (const v of [...versionsOf(system), alloyOf(system)]) {
      assert.match(v.url, /^https:\/\/(github\.com|dl\.grafana\.com)\/.+\.(tar\.gz|zip)$/, v.id)
      assert.match(archiveName(v), new RegExp(`${os}[-_]${cpu}\\.`), `${system} ${v.id}`)
      assert.match(v.sha256, /^[0-9a-f]{64}$/, v.id)
      assert.ok(v.size > 1e6, v.id)
      assert.ok(v.bin && v.id, v.id)
      assert.ok(!/amd64|arm64/.test(v.bin) || v.bin.endsWith(`-${os}-${cpu}`), `${system} ${v.bin}`)
      assert.ok(v.url.includes(v.id.replace(/^otelcol-otlp-/, '').replace(/^\w+-/, '')), `${v.id} names its version in the URL`)
      assert.equal(build(v === alloyOf(system) ? 'otelcol' : v.service, v === alloyOf(system) ? 'alloy' : undefined, system), v)
      sums.push(v.sha256)
    }
    assert.equal(new Set(versionsOf(system).map(archiveName)).size, versionsOf(system).length)
    // each archive's name in the cache holds its version: another version's, kept there, is another file
    for (const v of [...versionsOf(system), alloyOf(system)]) {
      const version = v.id.slice(v.id.indexOf('-') + 1)
      const next = { ...v, id: v.id.replace(version, '99.0.1'), url: v.url.replaceAll(version, '99.0.1') }
      assert.ok(archiveName(v).includes(version), `${system} ${archiveName(v)}`)
      assert.notEqual(archiveName(next), archiveName(v), `${system} ${v.id}`)
    }
    assert.deepEqual(ids(system), ids('linux-x64'), system)
  }
  // no sum is another system's
  assert.equal(new Set(sums).size, sums.length)
  // this machine's builds are its system's
  assert.equal(versionsOf(), versionsOf(HERE))
})

test('runsNatively holds exactly the systems SYSTEMS has, and NATIVE_ON names each of them', () => {
  for (const system of Object.keys(SYSTEMS)) {
    const [platform, arch] = system.split('-')
    assert.equal(runsNatively({ platform, arch }), true, system)
    // a Mac by its name and its processor's: arm64 is Apple silicon
    if (platform === 'darwin') assert.ok(NATIVE_ON.includes(`macOS (${{ arm64: 'Apple silicon' }[arch]})`), system)
    else assert.ok(NATIVE_ON.includes(platform === 'linux' ? 'Linux' : platform) && NATIVE_ON.includes(arch === 'x64' ? 'x86_64' : arch), system)
  }
  // an Intel Mac among the systems where it does not run
  for (const [platform, arch] of [['linux', 'riscv64'], ['linux', 'ia32'], ['darwin', 'x64'], ['win32', 'x64']]) {
    assert.equal(runsNatively({ platform, arch }), false, `${platform} ${arch}`)
    assert.deepEqual([versionsOf(`${platform}-${arch}`), alloyOf(`${platform}-${arch}`), build('loki', undefined, `${platform}-${arch}`)], [[], undefined, undefined])
  }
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
    'grafana.ini', 'loki.yaml', 'otelcol-machine-macos.yaml', 'otelcol-machine.yaml', 'otelcol.yaml', 'prometheus.yml',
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
  // every port it publishes, read as compose reads the file (a << merge, a flow or a block list, any quotes), whether
  // or not it names a variable: each on 127.0.0.1 (publishedOf), each written 127.0.0.1:${VARIABLE:-base}:base
  const doc = composeYaml(compose)
  const published = Object.values(doc.services).flatMap(s => s.ports ?? [])
  assert.ok(published.length >= 6)
  assert.deepEqual(publishedOf(doc, 'grafana/docker-compose.yml').filter(([, host]) => host !== '127.0.0.1'), [])
  for (const p of published) {
    const [, name, base, inside] = /^127\.0\.0\.1:\$\{(SKYGGN_GRAFANA_\w+):-(\d+)\}:(\d+)$/.exec(typeof p === 'string' ? p : JSON.stringify(p)) ?? []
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

// A copy of what the listen reader reads (the configs, the Alloy files, the contract and both compose files), in a
// scratch folder, for one change to it; removed after.
function withStackCopy(f) {
  const dir = scratch()
  try {
    for (const p of ['grafana/contract', 'grafana/conf', 'grafana/alloy', 'grafana/docker-compose.yml', 'grafana/docker-compose.alloy.yml']) cpSync(join(ROOT, p), join(dir, p), { recursive: true })
    return f(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
// The one line of a copied file that holds `words`, changed (or taken out where the change gives null).
function lineChanged(dir, rel, words, change) {
  const lines = readFileSync(join(dir, rel), 'utf8').split('\n')
  const at = lines.flatMap((l, i) => (l.includes(words) ? [i] : []))
  assert.equal(at.length, 1, `${rel}: no one line holds ${words}`)
  const to = change(lines[at[0]])
  lines.splice(at[0], 1, ...(to === null ? [] : [to]))
  writeFileSync(join(dir, rel), lines.join('\n'))
}
// A throw whose words name each of `words`.
const refusedNaming = (f, words) => assert.throws(f, err => {
  for (const w of words) assert.ok(err.message.includes(w), `${err.message}: does not name ${w}`)
  return true
})

test('every listen address the stack names, natively and under Docker, in compose and in every config a service is handed, is 127.0.0.1', () => {
  // the places the stack names a listen address: the native plan's arguments and environment, each port line of both
  // compose files, each listen key of the configs a service is handed, and each endpoint of the Alloy configs
  const binds = bindsOf(ROOT)
  const where = binds.map(([w]) => w)
  for (const w of ['the templates', 'Prometheus', 'Grafana', 'Alloy', 'loki.yaml', 'tempo.yaml', 'otelcol.yaml', '.alloy']) assert.ok(where.some(x => x.includes(w)), w)
  for (const f of ['grafana/docker-compose.yml', 'grafana/docker-compose.alloy.yml']) {
    const lines = (readFileSync(join(ROOT, f), 'utf8').match(/:-\d+\}:\d+"/g) ?? []).length
    assert.ok(lines > 0, f)
    assert.equal(where.filter(x => x.startsWith(`${f} (`)).length, lines, `${f}: each port it publishes is read`)
  }
  assert.equal(oneBind(binds), '127.0.0.1')
  // planted in a config: Loki's listen key taken out, so it listens on every address, its default
  withStackCopy(dir => {
    lineChanged(dir, 'grafana/conf/loki.yaml', 'http_listen_address', () => null)
    refusedNaming(() => oneBind(bindsOf(dir)), ['loki.yaml', 'http_listen_address', 'every address'])
  })
  // planted under Docker: Grafana's port published with no address
  withStackCopy(dir => {
    lineChanged(dir, 'grafana/docker-compose.yml', 'SKYGGN_GRAFANA_PORT:-3000}:3000', l => l.replace('127.0.0.1:', ''))
    refusedNaming(() => oneBind(bindsOf(dir)), ['0.0.0.0', 'docker-compose.yml', 'grafana'])
  })
  // planted on the native lines: the IPv6 any address on Loki's gRPC, 0.0.0.0 on Tempo's
  const flagged = (service, flag) => (cfg, bins, conf) => {
    const plan = commands(cfg, bins, conf)
    return { ...plan, [service]: { ...plan[service], args: [...plan[service].args, flag] } }
  }
  refusedNaming(() => oneBind(bindsOf(ROOT, flagged('loki', '-server.grpc-listen-address=::'))), [':: in Loki', 'grpc-listen-address'])
  refusedNaming(() => oneBind(bindsOf(ROOT, flagged('tempo', '-server.grpc-listen-address=0.0.0.0'))), ['0.0.0.0 in Tempo', 'grpc-listen-address'])
  // planted: a third collector config, with a health check on every address, handed natively, and by compose with its
  // mount beside the machine's
  const THIRD = 'extensions:\n  health_check:\n    endpoint: 0.0.0.0:13133\n\nservice:\n  extensions: [health_check]\n'
  withStackCopy(dir => {
    writeFileSync(join(dir, 'grafana/conf/otelcol-health.yaml'), THIRD)
    const handed = (cfg, bins, conf) => {
      const plan = commands(cfg, bins, conf)
      return cfg.collector === 'alloy' ? plan : { ...plan, otelcol: { ...plan.otelcol, args: [...plan.otelcol.args, '--config=file:conf/otelcol-health.yaml'] } }
    }
    refusedNaming(() => oneBind(bindsOf(dir, handed)), ['0.0.0.0 in grafana/conf/otelcol-health.yaml', 'health_check'])
  })
  withStackCopy(dir => {
    writeFileSync(join(dir, 'grafana/conf/otelcol-health.yaml'), THIRD)
    lineChanged(dir, 'grafana/docker-compose.yml', '--config=${SKYGGN_GRAFANA_MACHINE_CONFIG', l => l.replace(/\]\s*$/, ', "--config=file:/etc/otelcol/otelcol-health.yaml"]'))
    lineChanged(dir, 'grafana/docker-compose.yml', './conf/otelcol-machine.yaml:', l => `${l}\n${l.replaceAll('otelcol-machine', 'otelcol-health')}`)
    refusedNaming(() => oneBind(bindsOf(dir)), ['0.0.0.0 in grafana/conf/otelcol-health.yaml', 'health_check'])
  })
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
    const dry = await cliAsync(['reset'], { ...env, SKYGGN_GRAFANA_CACHE: '' })
    assert.equal(dry.code, 1)
    assert.match(dry.out, /still run from .*\nreset --yes deletes nothing while this stands\n$/)
    assert.doesNotMatch(dry.out, /add --yes/)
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
    // Loki 3.7.10, holding none of what is asked, answers no data at all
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
  assert.deepEqual(out.changed[0], { name: 'env', value: {}, old: 'nope', path: ['env'] })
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

// --- the command beside a stack it did not start (Docker) ---

test('status reads a service that answers with no pid file of its own as up, not started by this command', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset, ['tempo'])
  // a Docker that answers and runs nothing of this compose project: status asks it whose the stack is
  const docker = stubDocker(dir, 'ok')
  try {
    const t0 = Date.now()
    const r = await cliAsync(['status'], { PATH: docker.PATH, COMPOSE_PROJECT_NAME: '', SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') })
    assert.equal(r.code, 0, r.err)
    for (const s of ['prometheus', 'loki', 'otelcol', 'grafana']) assert.match(r.out, new RegExp(`^${s} +up +http://127\\.0\\.0\\.1:\\d+.*\\(not started by this command\\)$`, 'm'), s)
    assert.match(r.out, /^tempo +down +http:\/\/127\.0\.0\.1:\d+$/m)
    // Loki answers, so the last records are asked of it
    assert.match(r.out, /^last claude +none yet$/m)
    assert.match(r.out, /^ {2}reports +off$/m)
    assert.ok(Date.now() - t0 < 5000)
    assert.match(docker.log(), /^compose version$/m)
  } finally {
    close()
    docker.stop()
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
