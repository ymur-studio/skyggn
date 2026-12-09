// status --json: the facts status prints, as one JSON document. Each fixture runs both `status` and
// `status --json` on a clean environment, and every text line must be the rendering of its JSON
// field; every key, its type and its values are held here, and the token file is never opened.
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { SERVICES, alloyPort, forwardLines, helpCommands, ports, size } from '../lib/grafana.mjs'
import { cleanEnv, cli, freeOffset, readLogger, strangerStack, stubDocker } from './fakes.mjs'

const MANIFEST = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))

// What Alloy's /metrics says when the remote refuses the token, while some wait (Alloy's own
// counters, as grafana.spec.mjs holds them), with one attempt that got no answer in time.
const METRICS = `otelcol_exporter_queue_size{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 474
otelcol_exporter_queue_capacity{component_id="otelcol.exporter.otlphttp.forward",data_type="logs"} 1000
otelcol_exporter_sent_log_records_total{component_id="otelcol.exporter.otlphttp.forward",url_path="/otlp/v1/logs"} 15
otelcol_exporter_enqueue_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward"} 2
otelcol_exporter_send_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",error_permanent="true",error_type="Unauthenticated"} 6
otelcol_exporter_send_failed_log_records_total{component_id="otelcol.exporter.otlphttp.forward",error_permanent="true",error_type="InvalidArgument"} 3
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="200"} 3
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",http_response_status_code="401"} 2
http_client_request_duration_seconds_count{component_id="otelcol.exporter.otlphttp.forward",error_type="context.deadlineExceededError"} 4
`
const URL_MADE_UP = 'https://otlp-gateway-made-up.example/otlp'

// --- the shape ---

const OBJ = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const STR = v => typeof v === 'string'
const keysAre = (where, v, keys) => (OBJ(v) && JSON.stringify(Object.keys(v).sort()) === JSON.stringify([...keys].sort()) ? [] : [`${where}: keys ${OBJ(v) ? Object.keys(v).join(',') : typeof v}, not ${keys.join(',')}`])
const is = (where, ok) => (ok ? [] : [where])

// Every key of the document, its type and its values: a list of what is wrong, empty when nothing is.
export function shapeWrong(f) {
  const out = keysAre('top', f, ['shape', 'skyggn', 'services', 'data', 'keeps', 'identity', 'machine', 'gpu', 'forward', 'settings', 'last', 'unlisted'])
  if (out.length) return out
  out.push(...is('shape', f.shape === 1), ...is('skyggn', f.skyggn === MANIFEST.version))
  out.push(...is('services', Array.isArray(f.services) && f.services.length === SERVICES.length))
  f.services.forEach((s, i) => {
    out.push(...keysAre(`services[${i}]`, s, ['service', 'shown', 'up', 'address', 'whose', 'from']))
    out.push(...is(`services[${i}].service`, s.service === SERVICES[i]), ...is(`services[${i}].shown`, STR(s.shown)), ...is(`services[${i}].up`, typeof s.up === 'boolean'))
    out.push(...is(`services[${i}].address`, /^http:\/\/127\.0\.0\.1:\d+/.test(s.address)))
    out.push(...is(`services[${i}].whose`, s.up ? ['this', 'docker', 'other', 'elsewhere'].includes(s.whose) : s.whose === null))
    out.push(...is(`services[${i}].from`, s.whose === 'elsewhere' ? STR(s.from) : s.from === null))
  })
  out.push(...(f.data?.docker ? keysAre('data', f.data, ['docker', 'project']) : keysAre('data', f.data, ['docker', 'folder', 'bytes'])))
  if (f.data?.docker === true) out.push(...is('data.project', STR(f.data.project)))
  else out.push(...is('data.docker', f.data?.docker === false), ...is('data.folder', STR(f.data?.folder)), ...is('data.bytes', f.data?.bytes === null || Number.isInteger(f.data?.bytes)))
  out.push(...keysAre('keeps', f.keeps, ['text']), ...is('keeps.text', STR(f.keeps?.text)))
  out.push(...is('identity', ['keep', 'drop'].includes(f.identity)), ...is('machine', ['on', 'off'].includes(f.machine)))
  out.push(...keysAre('gpu', f.gpu, ['on', 'poller']), ...is('gpu.on', typeof f.gpu?.on === 'boolean'), ...is('gpu.poller', f.gpu?.poller === null || (f.gpu?.on && Number.isInteger(f.gpu.poller))))
  if (f.forward !== null) {
    const w = f.forward
    out.push(...keysAre('forward', w, ['url', 'user', 'share', 'running', 'label', 'tokenFile', 'token', 'tokenRead', 'replaced', 'answers', 'state', 'where', 'port']))
    out.push(...is('forward.url', /^https?:\/\//.test(w.url) && !/[?#]/.test(w.url)), ...is('forward.user', STR(w.user)), ...is('forward.share', Array.isArray(w.share) && w.share.every(STR)))
    out.push(...is('forward.running', w.running === null || (Array.isArray(w.running) && w.running.every(STR))), ...is('forward.label', w.label === null || STR(w.label)))
    out.push(...is('forward.tokenFile', STR(w.tokenFile)), ...is('forward.token', w.token === null || STR(w.token)), ...is('forward.tokenRead', w.tokenRead === false))
    out.push(...is('forward.replaced', typeof w.replaced === 'boolean'))
    const sending = w.share.length > 0
    out.push(...is('forward.answers', sending ? typeof w.answers === 'boolean' : w.answers === null))
    out.push(...is('forward.where', sending ? STR(w.where) : w.where === null), ...is('forward.port', sending ? Number.isInteger(w.port) : w.port === null))
    if (w.state !== null) {
      out.push(...keysAre('forward.state', w.state, ['waiting', 'capacity', 'sent', 'full', 'dropped', 'attempts']))
      for (const k of ['waiting', 'capacity', 'sent', 'full']) out.push(...is(`forward.state.${k}`, typeof w.state[k] === 'number'))
      for (const k of ['dropped', 'attempts']) out.push(...is(`forward.state.${k}`, OBJ(w.state[k]) && Object.values(w.state[k]).every(n => typeof n === 'number')))
    }
  }
  out.push(...keysAre('settings', f.settings, ['file', 'claude', 'skyggn', 'reports']))
  for (const k of ['file', 'claude', 'skyggn', 'reports']) out.push(...is(`settings.${k}`, STR(f.settings?.[k])))
  out.push(...keysAre('last', f.last, ['claude', 'skyggn']))
  for (const k of ['claude', 'skyggn']) {
    const l = f.last?.[k]
    const one = OBJ(l) && Object.keys(l).length === 1
    out.push(...is(`last.${k}`, one && ((STR(l.at) && !Number.isNaN(Date.parse(l.at)) && new Date(l.at).toISOString() === l.at) || l.none === true || STR(l.unknown))))
  }
  out.push(...is('unlisted', Array.isArray(f.unlisted) && f.unlisted.every(STR)))
  return out
}

// --- the text as the JSON says it ---

// The lines status prints, from the JSON alone: a string for each, or a pattern for a time said as
// an age. `cache` is the stack's cache, which a line of a service run from elsewhere names.
export function render(f, { cache } = {}) {
  const pad = s => s.padEnd(13)
  const out = []
  for (const s of f.services) {
    const away = { elsewhere: `  (from ${s.from}, not ${cache})`, docker: '  (Docker)', other: '  (not started by this command)' }[s.whose] ?? ''
    out.push(`${pad(s.shown)}${s.up ? 'up  ' : 'down'}  ${s.address}${away}`)
  }
  out.push(`${pad('data')}${f.data.docker ? `Docker's volumes (compose project ${f.data.project})` : `${f.data.folder} (${f.data.bytes === null ? 'none yet' : size(f.data.bytes)})`}`)
  out.push(`${pad('keeps')}${f.keeps.text}`)
  if (f.identity === 'keep') out.push(`${pad('identity')}kept in the stores (start --identity keep): start --identity drop holds it back; a remote never gets it`)
  if (f.machine === 'off') out.push(`${pad('machine')}off: the machine's memory and load are not collected (start --machine on collects them)`)
  if (f.gpu.on) out.push(`${pad('gpu')}on, every 30 s: ${f.gpu.poller ? `the poller runs (pid ${f.gpu.poller})` : 'the poller does not run: start starts it'}; start --gpu off stops it`)
  if (f.forward) {
    const w = f.forward
    const fwd = { url: w.url, user: w.user, share: w.share, label: w.label ?? undefined, tokenFile: w.tokenFile }
    const running = w.running ?? undefined
    out.push(...(w.share.length
      ? forwardLines(fwd, w.state, { where: w.where, port: w.port, answers: w.answers, trouble: w.token, replaced: w.replaced, running })
      : forwardLines(fwd, null, { running })))
  }
  out.push(`${pad('settings')}${f.settings.file}`, `${pad('  claude')}${f.settings.claude}`, `${pad('  skyggn')}${f.settings.skyggn}`, `${pad('  reports')}${f.settings.reports}`)
  for (const k of ['claude', 'skyggn']) {
    const l = f.last[k]
    out.push(l.at ? new RegExp(`^last ${k} +(\\d+ (s|min|h|d)|just now)( ago)?`) : `${pad(`last ${k}`)}${l.none ? 'none yet' : `unknown (${l.unknown})`}`)
  }
  out.push(...f.unlisted)
  return out
}

// The text's lines that are not as the JSON renders them: [] when the two agree.
function disagree(text, f, opts) {
  const lines = text.replace(/\n$/, '').split('\n')
  const want = render(f, opts)
  const out = []
  for (let i = 0; i < Math.max(lines.length, want.length); i++) {
    const w = want[i]
    const ok = w instanceof RegExp ? w.test(lines[i] ?? '') : w === lines[i]
    if (!ok) out.push(`line ${i + 1}: ${JSON.stringify(lines[i])}, the JSON says ${w}`)
  }
  return out
}

// Both runs on one fixture: { text, json, facts }, each run's exit code and stderr checked.
async function both(env, extra = []) {
  const text = await cli(['status', ...extra], env)
  const json = await cli(['status', '--json', ...extra], env)
  assert.equal(text.code, 0, text.err)
  assert.equal(json.code, 0, json.err)
  assert.equal(json.err, '')
  // exactly one document, and nothing else on stdout
  const facts = JSON.parse(json.out)
  assert.equal(json.out, `${JSON.stringify(facts, null, 2)}\n`)
  return { text, json, facts }
}

async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-status-json-spec-'))
  const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: await freeOffset() })
  return { dir, env, done: () => rmSync(dir, { recursive: true, force: true }) }
}

// A saved remote that sends usage and sessions, with its token file at `mode` holding `token`.
function remote(c, { mode = 0o600, token = 'made-up-token-value\n', share = ['usage', 'sessions'] } = {}) {
  const tokenFile = join(c.dir, 'remote.token')
  writeFileSync(tokenFile, token, { mode })
  chmodSync(tokenFile, mode)
  writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share, label: 'planted-label' } }))
  return tokenFile
}
// Alloy's own port answering /metrics with `body`, as Alloy does.
async function alloyMetrics(env, body) {
  const port = alloyPort(env, ports(env))
  const server = createServer((q, r) => { q.resume(); r.end(q.url === '/metrics' ? body : 'Alloy is ready.') })
  await new Promise(done => server.listen(port, '127.0.0.1', done))
  return () => server.close()
}

// --- the fixtures ---

test('all down: every key, and the text is the JSON rendered', { timeout: 30_000 }, async () => {
  const c = await fixture()
  try {
    const { text, facts } = await both(c.env)
    assert.deepEqual(shapeWrong(facts), [])
    assert.deepEqual(disagree(text.out, facts), [])
    assert.deepEqual(facts.services.map(s => [s.service, s.up, s.whose]), SERVICES.map(s => [s, false, null]))
    assert.deepEqual(facts.data, { docker: false, folder: c.env.SKYGGN_GRAFANA_DATA, bytes: null })
    assert.deepEqual([facts.identity, facts.machine, facts.gpu, facts.forward], ['drop', 'on', { on: false, poller: null }, null])
    assert.deepEqual(facts.settings, { file: c.env.SKYGGN_GRAFANA_SETTINGS, claude: 'off', skyggn: 'off', reports: 'off' })
    assert.deepEqual(facts.last, { claude: { unknown: 'Loki is down' }, skyggn: { unknown: 'Loki is down' } })
    // a data folder that holds something is counted in bytes, as the line says it
    mkdirSync(c.env.SKYGGN_GRAFANA_DATA, { recursive: true })
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'f'), 'x'.repeat(2500))
    const held = await both(c.env)
    assert.equal(held.facts.data.bytes, 2500)
    assert.deepEqual(disagree(held.text.out, held.facts), [])
  } finally {
    c.done()
  }
})

test('a stack this command did not start, with and without a last record: each service up and whose, the last record\'s time', { timeout: 30_000 }, async () => {
  const c = await fixture()
  try {
    const at = Date.now() - 125_000
    const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET, { skip: ['tempo'], lastAt: at })
    try {
      const { text, facts } = await both(c.env)
      assert.deepEqual(shapeWrong(facts), [])
      assert.deepEqual(disagree(text.out, facts), [])
      assert.deepEqual(facts.services.map(s => [s.service, s.up, s.whose]), SERVICES.map(s => [s, s !== 'tempo', s === 'tempo' ? null : 'other']))
      assert.deepEqual(facts.last.claude, { at: new Date(at).toISOString() })
      assert.match(text.out, /^last claude {2}2 min ago$/m)
    } finally {
      close()
    }
    const empty = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET)
    try {
      const { text, facts } = await both(c.env)
      assert.deepEqual(disagree(text.out, facts), [])
      assert.deepEqual(facts.last, { claude: { none: true }, skyggn: { none: true } })
    } finally {
      empty()
    }
  } finally {
    c.done()
  }
})

test('the stack under Docker, this command\'s compose project: whose is docker and the data is its volumes', { timeout: 60_000 }, async () => {
  const c = await fixture()
  const docker = stubDocker(c.dir, 'ok', c.env.PATH)
  try {
    const started = await cli(['start', '--docker', '--yes', '--settings', c.env.SKYGGN_GRAFANA_SETTINGS], c.env)
    assert.equal(started.code, 0, started.err + started.out)
    const { text, facts } = await both(c.env)
    assert.deepEqual(shapeWrong(facts), [])
    assert.deepEqual(disagree(text.out, facts), [])
    assert.deepEqual(facts.services.map(s => s.whose), SERVICES.map(() => 'docker'))
    assert.deepEqual(facts.data, { docker: true, project: 'skyggn-grafana' })
    assert.equal(facts.settings.claude.startsWith('on'), true, facts.settings.claude)
  } finally {
    docker.stop()
    c.done()
  }
})

test('a saved remote that sends, Alloy answering: the address, id, list, label and every count, and the token file never opened', { timeout: 30_000 }, async () => {
  const c = await fixture()
  const tokenFile = remote(c)
  const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET)
  const alloy = await alloyMetrics(c.env, METRICS)
  try {
    const { text, facts } = await both(c.env)
    assert.deepEqual(shapeWrong(facts), [])
    assert.deepEqual(disagree(text.out, facts), [])
    const w = facts.forward
    assert.deepEqual([w.url, w.user, w.share, w.label, w.tokenFile, w.token, w.tokenRead, w.answers], [URL_MADE_UP, '135791', ['usage', 'sessions'], 'planted-label', tokenFile, null, false, true])
    assert.deepEqual(w.state, { waiting: 474, capacity: 1000, sent: 15, full: 2, dropped: { Unauthenticated: 6, InvalidArgument: 3 }, attempts: { 200: 3, 401: 2, 'context.deadlineExceededError': 4 } })
    assert.equal(w.port, alloyPort(c.env, ports(c.env)))
    // each line the remote's facts make is in the text, each count as the JSON holds it
    for (const l of ['  label      planted-label', '  forwarded  15 records since alloy started; 2 refused, the queue full', '  refused    the token, 6 records dropped (HTTP 401)', '  dropped    3 (HTTP 400)', '  answers    200 x3, 401 x2, no answer in time x4 since alloy started']) {
      assert.ok(text.out.split('\n').some(x => x.startsWith(l)), `${l}\n${text.out}`)
    }
    // the text reads the token file to see it is not blank; --json does not open it, nor does any process it starts
    const logger = readLogger(join(c.dir, 'logger'), [tokenFile])
    const watched = { ...c.env, NODE_OPTIONS: logger.nodeOptions }
    assert.equal((await cli(['status'], watched)).code, 0)
    assert.ok(logger.reads().some(r => r.path === tokenFile), 'the logger saw no read of the text status: it does not work')
    const before = logger.reads().length
    const j = await cli(['status', '--json'], watched)
    assert.equal(j.code, 0, j.err)
    assert.deepEqual(logger.reads().slice(before), [])
  } finally {
    alloy()
    close()
    c.done()
  }
})

test('a saved remote with Alloy silent, and one that sends nothing: the lines the JSON makes', { timeout: 30_000 }, async () => {
  const c = await fixture()
  remote(c)
  const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET)
  try {
    const silent = await both(c.env)
    assert.deepEqual(shapeWrong(silent.facts), [])
    assert.deepEqual(disagree(silent.text.out, silent.facts), [])
    assert.deepEqual([silent.facts.forward.answers, silent.facts.forward.state], [false, null])
    remote(c, { share: [] })
    const nothing = await both(c.env)
    assert.deepEqual(shapeWrong(nothing.facts), [])
    assert.deepEqual(disagree(nothing.text.out, nothing.facts), [])
    assert.deepEqual([nothing.facts.forward.share, nothing.facts.forward.port, nothing.facts.forward.where], [[], null, null])
  } finally {
    close()
    c.done()
  }
})

test('a token file others can read is the trouble in both; one of blank characters is blank to the text alone', { timeout: 30_000 }, async () => {
  const c = await fixture()
  const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET)
  const alloy = await alloyMetrics(c.env, METRICS)
  try {
    const tokenFile = remote(c, { mode: 0o644 })
    const open = await both(c.env)
    assert.deepEqual(disagree(open.text.out, open.facts), [])
    assert.equal(open.facts.forward.token, `${tokenFile} can be read by others (mode 644): chmod 600 ${tokenFile}, or node scripts/grafana.mjs token --yes, then run this again`)
    remote(c, { token: '' })
    const empty = await both(c.env)
    assert.deepEqual(disagree(empty.text.out, empty.facts), [])
    assert.match(empty.facts.forward.token, /is empty/)
    // the one difference: a newline alone is blank to the text's read, and not to --json's size
    remote(c, { token: '\n' })
    const blank = await both(c.env)
    assert.equal(blank.facts.forward.token, null)
    assert.deepEqual(blank.text.out.split('\n').filter(l => l.startsWith('  token ')), [`  token      ${tokenFile} is empty: alloy goes on with the token it read last; fix it, or start --local`])
    assert.deepEqual(disagree(blank.text.out.split('\n').filter(l => !l.startsWith('  token ')).join('\n'), blank.facts), [])
  } finally {
    alloy()
    close()
    c.done()
  }
})

test('a settings file that is not JSON, and identity kept, the machine off and the card on: the same words in both', { timeout: 30_000 }, async () => {
  const c = await fixture()
  try {
    writeFileSync(c.env.SKYGGN_GRAFANA_SETTINGS, '{"env": {"KEY": sk-planted}')
    writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ identity: 'keep', machine: 'off', gpu: 'on' }))
    const { text, facts } = await both(c.env)
    assert.deepEqual(shapeWrong(facts), [])
    assert.deepEqual(disagree(text.out, facts), [])
    assert.deepEqual([facts.identity, facts.machine, facts.gpu], ['keep', 'off', { on: true, poller: null }])
    assert.equal(facts.settings.claude, facts.settings.reports)
    assert.ok(facts.settings.claude.length > 0)
    assert.ok(!JSON.stringify(facts).includes('sk-planted'))
  } finally {
    c.done()
  }
})

test('a saved address holding a query or a fragment stops status --json with the config file\'s line, the value printed nowhere', { timeout: 30_000 }, async () => {
  const c = await fixture()
  try {
    const tokenFile = join(c.dir, 'remote.token')
    writeFileSync(tokenFile, 'x\n', { mode: 0o600 })
    for (const url of [`${URL_MADE_UP}?k=planted`, `${URL_MADE_UP}#planted`, `${URL_MADE_UP}?k=planted#planted`]) {
      writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url, user: '135791', tokenFile, share: ['usage'] } }))
      const r = await cli(['status', '--json'], c.env)
      assert.equal(r.code, 1, url)
      assert.equal(r.out, '')
      assert.equal(r.err.trim(), `${c.env.SKYGGN_GRAFANA_CONFIG}: forward must hold an https url with no secret in it, a user and the token file's full path: fix it or delete it`)
      assert.ok(!`${r.out}${r.err}`.includes('planted'))
    }
  } finally {
    c.done()
  }
})

test('--json is refused on every other command, before anything is read or written', { timeout: 60_000 }, async () => {
  const c = await fixture()
  try {
    const help = await cli(['help'], c.env)
    const named = helpCommands(help.out)
    for (const what of ['start', 'stop', 'up', 'down', 'on', 'off', 'sample', 'reset']) {
      const r = await cli([what, '--json'], c.env)
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', '--json is for status'], what)
    }
    // the commands that check their own flags refuse it in their own words
    for (const what of named.filter(w => !['start', 'stop', 'up', 'down', 'on', 'off', 'sample', 'reset', 'status', 'help'].includes(w))) {
      const r = await cli([what, '--json'], c.env)
      assert.equal(r.code, 1, what)
      assert.equal(r.out, '', what)
    }
    assert.deepEqual(readdirSync(c.dir).sort(), ['bin', 'home', 'tmp'])
    assert.deepEqual(readdirSync(join(c.dir, 'tmp')), [])
  } finally {
    c.done()
  }
})

test('the shape check and the rendering each catch a fact taken out or changed', () => {
  const f = {
    shape: 1, skyggn: MANIFEST.version,
    services: SERVICES.map(s => ({ service: s, shown: s, up: true, address: 'http://127.0.0.1:1', whose: 'other', from: null })),
    data: { docker: false, folder: '/f', bytes: null }, keeps: { text: '7 days' }, identity: 'drop', machine: 'on', gpu: { on: false, poller: null },
    forward: null, settings: { file: '/s', claude: 'off', skyggn: 'off', reports: 'off' }, last: { claude: { none: true }, skyggn: { at: '2026-01-01T00:00:00.000Z' } }, unlisted: [],
  }
  assert.deepEqual(shapeWrong(f), [])
  const { identity, ...dropped } = f
  assert.notDeepEqual(shapeWrong(dropped), [])
  assert.notDeepEqual(shapeWrong({ ...f, gpu: { on: 'yes', poller: null } }), [])
  assert.notDeepEqual(shapeWrong({ ...f, last: { claude: { none: true, at: '2026-01-01T00:00:00.000Z' }, skyggn: { none: true } } }), [])
  assert.notDeepEqual(shapeWrong({ ...f, services: f.services.map(s => ({ ...s, up: false })) }), [])
  const text = render(f).map(l => (l instanceof RegExp ? 'last skyggn  5 s ago' : l)).join('\n')
  assert.deepEqual(disagree(text, f), [])
  assert.notDeepEqual(disagree(text.replace('prometheus   up  ', 'prometheus   down'), f), [])
  assert.notDeepEqual(disagree(`${text}\nunlisted     one more`, f), [])
})
