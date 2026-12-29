// status --json: the facts status prints, as one JSON document. Each fixture runs both `status` and
// `status --json` on a clean environment, and every text line must be the rendering of its JSON
// field; every key, its type and its values are held here, and the token file is never opened.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { alloyOf, DATA_MARK, PORTS, SERVICES, alloyPort, forwardLines, helpCommands, ports, size } from '../lib/grafana.mjs'
import { cleanEnv, cli, freeOffset, readLogger, strangerStack, stubDocker } from './fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()

const MANIFEST = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))

// What Alloy's /metrics says when the remote refuses the token, while some wait (Alloy's own
// counters, as grafana-fakes.mjs holds them), with one attempt that got no answer in time.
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
// With the stores off (`"stores": "off"`, there only then), Alloy alone: its one service, the data
// folder's count with whether the stores' data is kept there, and no keeps and no last records.
export function shapeWrong(f) {
  const alone = OBJ(f) && 'stores' in f
  const out = keysAre('top', f, ['shape', 'skyggn', ...(alone ? ['stores'] : []), 'services', 'data', 'keeps', 'identity', 'machine', 'gpu', 'forward', 'stray', 'settings', 'last', 'unlisted'])
  if (out.length) return out
  out.push(...is('shape', f.shape === 1), ...is('skyggn', f.skyggn === MANIFEST.version))
  if (alone) out.push(...is('stores', f.stores === 'off'), ...is('stores: a remote', f.forward !== null && f.forward?.share?.length > 0))
  const services = alone ? ['otelcol'] : SERVICES
  out.push(...is('services', Array.isArray(f.services) && f.services.length === services.length))
  f.services.forEach((s, i) => {
    out.push(...keysAre(`services[${i}]`, s, ['service', 'shown', 'up', 'address', 'whose', 'from']))
    out.push(...is(`services[${i}].service`, s.service === services[i]), ...is(`services[${i}].shown`, alone ? s.shown === 'alloy alone' : STR(s.shown)), ...is(`services[${i}].up`, typeof s.up === 'boolean'))
    out.push(...is(`services[${i}].address`, /^http:\/\/127\.0\.0\.1:\d+/.test(s.address)))
    // one that cannot be told is up as its port says
    out.push(...is(`services[${i}].whose`, s.whose === 'unknown' || (s.up ? (alone ? ['this', 'other', 'elsewhere'] : ['this', 'docker', 'other', 'elsewhere']).includes(s.whose) : s.whose === null)))
    out.push(...is(`services[${i}].from`, s.whose === 'elsewhere' ? STR(s.from) : s.from === null))
  })
  out.push(...(f.data?.docker ? keysAre('data', f.data, ['docker', 'project']) : keysAre('data', f.data, ['docker', 'folder', 'bytes', ...(alone ? ['storesKept'] : [])])))
  if (f.data?.docker === true) out.push(...is('data.project', STR(f.data.project)), ...is('data: not alone', !alone))
  else out.push(...is('data.docker', f.data?.docker === false), ...is('data.folder', STR(f.data?.folder)), ...is('data.bytes', f.data?.bytes === null || Number.isInteger(f.data?.bytes)))
  if (alone) out.push(...is('data.storesKept', typeof f.data?.storesKept === 'boolean'), ...is('keeps', f.keeps === null))
  else out.push(...keysAre('keeps', f.keeps, ['text']), ...is('keeps.text', STR(f.keeps?.text)))
  out.push(...is('identity', ['keep', 'drop'].includes(f.identity)), ...is('machine', ['on', 'off'].includes(f.machine)))
  out.push(...keysAre('gpu', f.gpu, ['on', 'poller']), ...is('gpu.on', typeof f.gpu?.on === 'boolean'), ...is('gpu.poller', f.gpu?.poller === null || (f.gpu?.on && Number.isInteger(f.gpu.poller))))
  out.push(...is('stray', f.stray === null || (STR(f.stray) && f.forward === null)))
  if (f.forward !== null) {
    const w = f.forward
    out.push(...is('forward.differs', w.differs === null || STR(w.differs)))
    out.push(...keysAre('forward', w, ['url', 'user', 'share', 'running', 'differs', 'label', 'tokenFile', 'token', 'tokenRead', 'replaced', 'answers', 'state', 'where', 'port']))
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
  if (alone) return [...out, ...is('last', f.last === null), ...is('unlisted', Array.isArray(f.unlisted) && f.unlisted.length === 0)]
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
  const alone = f.stores === 'off'
  for (const s of f.services) {
    const away = { elsewhere: `  (from ${s.from}, not ${cache})`, docker: '  (Docker)', other: '  (not started by this command)' }[s.whose] ?? ''
    // alone: up, nothing is kept here; down, what is sent meanwhile is lost; another's, whose alone
    const means = !alone ? '' : !s.up ? ': what Claude Code sends now is lost; start brings it back' : s.whose === 'other' ? '' : '; nothing is kept here'
    const row = `${pad(s.shown)}${s.up ? 'up  ' : 'down'}  ${s.address}${means}`
    // why it cannot be told is said on the row alone
    out.push(s.whose === 'unknown' ? new RegExp(`^${row.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}  \\(cannot tell whose: .+\\)$`) : `${row}${away}`)
  }
  const held = !alone || f.data.bytes === null ? '' : `: alloy's queue, logs and state${f.data.storesKept ? ', and the stores\' data kept for start --stores on' : ''}`
  out.push(`${pad('data')}${f.data.docker ? `Docker's volumes (compose project ${f.data.project})` : `${f.data.folder} (${f.data.bytes === null ? 'none yet' : size(f.data.bytes)}${held})`}`)
  if (!alone) out.push(`${pad('keeps')}${f.keeps.text}`)
  if (f.identity === 'keep' && !alone) out.push(`${pad('identity')}kept in the stores (start --identity keep): start --identity drop holds it back; a remote never gets it`)
  // alone the machine's figures go with the group machine: --machine on alone collects nothing
  const unshared = alone && !f.forward?.share?.includes('machine')
  if (f.machine === 'off') out.push(`${pad('machine')}off: the machine's memory and load are not collected (start --machine on ${unshared ? 'and share <groups> with machine collect' : 'collects'} them)`)
  if (f.gpu.on && alone && !f.gpu.poller && !f.forward.share.includes('machine')) out.push(`${pad('gpu')}on, no figures: with the stores off they go with the group machine, which is not shared (share <groups> with machine sends them)`)
  else if (f.gpu.on) out.push(`${pad('gpu')}on, every 30 s: ${f.gpu.poller ? `the poller runs (pid ${f.gpu.poller})` : 'the poller does not run: start starts it'}; start --gpu off stops it`)
  if (f.forward) {
    const w = f.forward
    const fwd = { url: w.url, user: w.user, share: w.share, label: w.label ?? undefined, tokenFile: w.tokenFile }
    const running = w.running ?? undefined
    out.push(...(w.share.length
      ? forwardLines(fwd, w.state, { where: w.where, port: w.port, answers: w.answers, trouble: w.token, replaced: w.replaced, running })
      : forwardLines(fwd, null, { running })))
    if (w.differs) out.push(`${pad('  running')}${w.differs}`)
  }
  if (f.stray) out.push(`${pad('forward')}${f.stray}`)
  out.push(`${pad('settings')}${f.settings.file}`, `${pad('  claude')}${f.settings.claude}`, `${pad('  skyggn')}${f.settings.skyggn}`, `${pad('  reports')}${f.settings.reports}`)
  if (alone) return out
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
    // the same compose project, made from another folder: not this command's, which start refuses to make again
    docker.madeIn('/made-up/other-skyggn/grafana')
    const other = await both(c.env)
    assert.deepEqual(shapeWrong(other.facts), [])
    assert.deepEqual(disagree(other.text.out, other.facts), [])
    assert.deepEqual(other.facts.services.map(s => s.whose), SERVICES.map(() => 'other'))
    assert.deepEqual(other.facts.data, { docker: true, project: 'skyggn-grafana' })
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

// --- the stores off: Alloy alone ---

// A saved remote with the stores off, sending `share`.
function aloneRemote(c, { share = ['usage', 'sessions'], extra = {} } = {}) {
  const tokenFile = remote(c, { share })
  const saved = JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'))
  writeFileSync(c.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ ...saved, stores: 'off', ...extra }))
  return tokenFile
}
// A server on each port of the stores and Grafana at the env's offset that counts every connection
// made to it: the ports status must not ask while the stores are off.
async function countingStores(env) {
  const ps = ports(env)
  const keys = PORTS.filter(p => p.service !== 'otelcol').map(p => p.key)
  const asked = Object.fromEntries(keys.map(k => [k, 0]))
  const servers = []
  for (const k of keys) {
    const server = createServer((q, r) => { q.resume(); r.end('{}') })
    server.on('connection', () => { asked[k]++ })
    await new Promise(done => server.listen(ps[k], '127.0.0.1', done))
    servers.push(server)
  }
  return { asked: () => Object.entries(asked).filter(([, n]) => n), close: () => servers.forEach(s => s.close()) }
}
// A `docker` first on the PATH that writes down each time it is run.
function loggedDocker(c) {
  const log = join(c.dir, 'docker.log')
  writeFileSync(log, '')
  mkdirSync(c.env.PATH.split(':')[0], { recursive: true })
  writeFileSync(join(c.env.PATH.split(':')[0], 'docker'), `#!/bin/sh\necho "$*" >> '${log}'\necho 'Docker Compose version v5.7.0'\n`, { mode: 0o755 })
  return () => readFileSync(log, 'utf8')
}
// Alloy alone as this command's own: a process of the cache's Alloy program, named in the pid file.
function ownAlloy(c, kind) {
  const bin = join(c.env.SKYGGN_GRAFANA_CACHE, ALLOY.id, ALLOY.bin)
  mkdirSync(dirname(bin), { recursive: true })
  copyFileSync('/bin/bash', bin)
  chmodSync(bin, 0o755)
  // a shell that waits on its child, so it is still the cache's program when status looks
  const child = spawn(bin, ['-c', 'sleep 60 & wait'], { detached: true, stdio: 'ignore' })
  child.unref()
  mkdirSync(join(c.env.SKYGGN_GRAFANA_DATA, 'run'), { recursive: true })
  writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, DATA_MARK), '')
  writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'run', 'otelcol.pid'), `${child.pid}\n`)
  writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'run', 'otelcol.kind'), JSON.stringify(kind))
  return () => { try { process.kill(-child.pid, 'SIGKILL') } catch {} }
}

test('the stores off: one alloy alone row, down with what is lost and up with nothing kept here, the data line, the remote\'s lines, no keeps or last records, and no store, Grafana or Docker asked', { timeout: 60_000 }, async () => {
  const c = await fixture()
  aloneRemote(c, { extra: { identity: 'keep', gpu: 'on', machine: 'off' } })
  const docker = loggedDocker(c)
  const stores = await countingStores(c.env)
  const otlp = ports(c.env).otlpHttp
  const row = `http://127.0.0.1:${otlp} (grpc 127.0.0.1:${ports(c.env).otlpGrpc})`
  let stopAlloy = () => {}
  let alloy = () => {}
  try {
    // down: what Claude Code sends meanwhile is lost
    const down = await both(c.env)
    assert.deepEqual(shapeWrong(down.facts), [])
    assert.deepEqual(disagree(down.text.out, down.facts), [])
    assert.equal(down.facts.stores, 'off')
    assert.deepEqual(down.facts.services, [{ service: 'otelcol', shown: 'alloy alone', up: false, address: row, whose: null, from: null }])
    assert.deepEqual([down.facts.keeps, down.facts.last, down.facts.unlisted], [null, null, []])
    assert.deepEqual(down.facts.data, { docker: false, folder: c.env.SKYGGN_GRAFANA_DATA, bytes: null, storesKept: false })
    const said = down.text.out.split('\n')
    assert.equal(said[0], `alloy alone  down  ${row}: what Claude Code sends now is lost; start brings it back`)
    assert.equal(said[1], `data         ${c.env.SKYGGN_GRAFANA_DATA} (none yet)`)
    // identity kept is the stores' alone, and the card's figures go with the group machine, not shared
    assert.ok(said.includes('gpu          on, no figures: with the stores off they go with the group machine, which is not shared (share <groups> with machine sends them)'), down.text.out)
    assert.doesNotMatch(down.text.out, /^(keeps|identity|last claude|last skyggn|unlisted|prometheus|loki|tempo|grafana) /m)
    // machine not shared: --machine on alone would collect nothing, and the line says what does
    assert.ok(said.includes('machine      off: the machine\'s memory and load are not collected (start --machine on and share <groups> with machine collect them)'), down.text.out)
    assert.ok(said.includes(`forward      ${URL_MADE_UP} as 135791, sends usage, sessions; token in ${join(c.dir, 'remote.token')}`), down.text.out)
    assert.ok(said.includes('  state      unknown: alloy does not answer on 127.0.0.1:' + alloyPort(c.env, ports(c.env))), down.text.out)
    // up, as this command's own: nothing is kept here; the folder holds alloy's queue, logs and state
    stopAlloy = ownAlloy(c, { collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', share: ['usage', 'sessions'] }, stores: 'off' })
    alloy = await alloyMetrics(c.env, METRICS)
    const up = await both(c.env)
    assert.deepEqual(shapeWrong(up.facts), [])
    assert.deepEqual(disagree(up.text.out, up.facts), [])
    assert.deepEqual(up.facts.services.map(s => [s.shown, s.up, s.whose]), [['alloy alone', true, 'this']])
    const upSaid = up.text.out.split('\n')
    assert.equal(upSaid[0], `alloy alone  up    ${row}; nothing is kept here`)
    assert.match(upSaid[1], new RegExp(`^data {9}${c.env.SKYGGN_GRAFANA_DATA.replace(/[./]/g, '\\$&')} \\(\\d+ KB: alloy's queue, logs and state\\)$`))
    assert.ok(upSaid.includes('  waiting    474 B in ' + up.facts.forward.where), up.text.out)
    // the stores' data kept from before the switch is named beside it
    mkdirSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki', 'kept'), 'a store\'s data')
    const kept = await both(c.env)
    assert.deepEqual(disagree(kept.text.out, kept.facts), [])
    assert.equal(kept.facts.data.storesKept, true)
    assert.match(kept.text.out.split('\n')[1], /: alloy's queue, logs and state, and the stores' data kept for start --stores on\)$/)
    // nothing asked of a store, of Grafana or of Docker, by either
    assert.deepEqual(stores.asked(), [])
    assert.equal(docker(), '')
  } finally {
    alloy()
    stopAlloy()
    stores.close()
    c.done()
  }
})

test('the stores off with another\'s program on the collector\'s port: up, whose it is, and nothing said of what is kept', { timeout: 30_000 }, async () => {
  const c = await fixture()
  aloneRemote(c, { share: ['usage', 'sessions', 'machine'], extra: { gpu: 'on' } })
  const docker = loggedDocker(c)
  const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET, { skip: ['prometheus', 'loki', 'tempo', 'grafana'] })
  try {
    const { text, facts } = await both(c.env)
    // whose it is is not asked of Docker: alloy alone never runs under it
    assert.equal(docker(), '')
    assert.deepEqual(shapeWrong(facts), [])
    assert.deepEqual(disagree(text.out, facts), [])
    assert.deepEqual(facts.services.map(s => [s.up, s.whose]), [[true, 'other']])
    assert.match(text.out.split('\n')[0], /^alloy alone {2}up {4}http:\/\/127\.0\.0\.1:\d+ \(grpc 127\.0\.0\.1:\d+\) {2}\(not started by this command\)$/)
    // the group machine shared: the card's line is as with the stores on
    assert.ok(text.out.includes('gpu          on, every 30 s: the poller does not run: start starts it; start --gpu off stops it'), text.out)
  } finally {
    close()
    c.done()
  }
})

test('the shape check and the rendering each catch a fact taken out or changed', () => {
  const f = {
    shape: 1, skyggn: MANIFEST.version,
    services: SERVICES.map(s => ({ service: s, shown: s, up: true, address: 'http://127.0.0.1:1', whose: 'other', from: null })),
    data: { docker: false, folder: '/f', bytes: null }, keeps: { text: '7 days' }, identity: 'drop', machine: 'on', gpu: { on: false, poller: null },
    forward: null, stray: null, settings: { file: '/s', claude: 'off', skyggn: 'off', reports: 'off' }, last: { claude: { none: true }, skyggn: { at: '2026-01-01T00:00:00.000Z' } }, unlisted: [],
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
  // the stores off: one service, no keeps and no last records, a remote that sends
  const a = {
    ...f, stores: 'off', services: [{ service: 'otelcol', shown: 'alloy alone', up: false, address: 'http://127.0.0.1:1', whose: null, from: null }],
    data: { docker: false, folder: '/f', bytes: 2000, storesKept: false }, keeps: null, last: null,
    forward: { url: 'https://x.example/otlp', user: '1', share: ['usage'], running: null, differs: null, label: null, tokenFile: '/t', token: null, tokenRead: false, replaced: false, answers: false, state: null, where: '/q', port: 1 },
  }
  assert.deepEqual(shapeWrong(a), [])
  assert.notDeepEqual(shapeWrong({ ...a, stray: 'one remote saved, and another sent to' }), [])
  assert.notDeepEqual(shapeWrong({ ...a, forward: { ...a.forward, differs: true } }), [])
  assert.notDeepEqual(shapeWrong({ ...a, stores: 'on' }), [])
  assert.notDeepEqual(shapeWrong({ ...a, last: f.last }), [])
  assert.notDeepEqual(shapeWrong({ ...a, keeps: f.keeps }), [])
  assert.notDeepEqual(shapeWrong({ ...a, services: f.services }), [])
  assert.notDeepEqual(shapeWrong({ ...a, forward: null }), [])
  assert.notDeepEqual(shapeWrong({ ...a, data: { docker: false, folder: '/f', bytes: 2000 } }), [])
  const aloneText = render(a).join('\n')
  assert.deepEqual(disagree(aloneText, a), [])
  assert.notDeepEqual(disagree(`${aloneText}\nkeeps        7 days`, a), [])
  assert.notDeepEqual(disagree(aloneText.replace(': what Claude Code sends now is lost', ''), a), [])
})
