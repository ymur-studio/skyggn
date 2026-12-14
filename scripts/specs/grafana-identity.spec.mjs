// Identity held back at the door: the pure part, the configs the collector reads, and the OTLP reader
// the wire capture and the Alloy check use.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { IDENTITY_ATTRS, identityTick, keysByMark } from '../lib/grafana-alloy-check.mjs'
import { identityWrong, lokiNames, promNames, settingsFor, tempoNames } from '../lib/grafana-check.mjs'
import {
  ACCOUNT_KEY, FORMER, IDENTITY_KEYS, IDENTITY_NAMES, IDENTITY_OTTL, IDENTITY_PREFIXES, IDENTITY_STATEMENT, MERGE_STATEMENTS, VERSIONS, accountKey, accountOutOfStep, commands, ownAccount, withoutAccount, alloyEnv, build, confFiles, confSums, config, exportKeys, identityFlag, identityIn, identityOf,
  readSaved, render, savedWith, settingsOff, settingsOn, templateVars, FORWARD_BASE, forwardText, readContract,
} from '../lib/grafana.mjs'
import { attributeRows, decode, isIdentity, signalOf } from '../lib/otlp.mjs'
import { IDENTITY as AGENTS_SAY } from './docs-pins/agents.mjs'
import { IDENTITY as GRAFANA_SAYS } from './docs-pins/grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = rel => readFileSync(join(ROOT, rel), 'utf8')

// --- what identity is ---

test('identity is every key starting user., organization., identity. or enduser., the bare and underscore names, in any case, and nothing else', () => {
  // what both engine builds send (privacy/wire-keys.md), and what the engine's own code counts as identity
  for (const k of ['user.email', 'user.account_uuid', 'user.account_id', 'user.id', 'organization.id', 'user.groups', 'identity.source', 'user.anything.new']) assert.ok(IDENTITY_KEYS.test(k), k)
  // another case, OpenTelemetry's enduser., and the names a hand-made sender might use
  for (const k of ['User.Email', 'USER.ID', 'Organization.Id', 'enduser.id', 'EndUser.Role', 'user', 'USER', 'organization', 'enduser', 'user_id', 'user_email', 'User_Email', 'user_name', 'user_uuid',
    'user_account_uuid', 'user_account_id', 'organization_id', 'organization_uuid', 'organization_name', 'enduser_id']) assert.ok(IDENTITY_KEYS.test(k), k)
  // a prompt is words, not identity; user_agent.* is a client; and nothing of the dashboards' is
  for (const k of ['user_prompt', 'user_prompt_length', 'User_Prompt', 'user_agent.original', 'user_agent', 'user_prompt.x', 'user_ids', 'username', 'userid', 'session.id', 'agent_id', 'organizationid',
    'users.x', 'event.name', 'terminal.type', 'service.name', 'identity', 'identity_source', 'enduser_name']) assert.ok(!IDENTITY_KEYS.test(k), k)
  // the label a person gives a machine is theirs to send, not identity: holding identity back never drops it
  for (const k of ['service.instance.id', 'service_instance_id', 'instance']) assert.ok(!IDENTITY_KEYS.test(k), k)
  assert.deepEqual(identityIn({ prometheus: ['instance', 'service_instance_id'], loki: ['service_instance_id'], tempo: ['service.instance.id'] }), { prometheus: [], loki: [], tempo: [] })
  assert.equal(isIdentity('user.email'), true)
  assert.equal(isIdentity('User.Email'), true)
  assert.equal(isIdentity('user_prompt'), false)
  // one rule: the OTTL text is the same expression, case-insensitive by Go's (?i)
  assert.equal(IDENTITY_OTTL, `(?i)${IDENTITY_KEYS.source}`)
  assert.equal(IDENTITY_KEYS.flags, 'i')
  assert.deepEqual(IDENTITY_PREFIXES, ['user', 'organization', 'identity', 'enduser'])
  assert.ok(!IDENTITY_NAMES.some(n => /^user_prompt/.test(n)))
  assert.equal(IDENTITY_STATEMENT, `delete_matching_keys(attributes, "${IDENTITY_OTTL.replace(/\\/g, '\\\\')}")`)
})

test('each store names identity its own way: Prometheus and Loki with an underscore, Tempo with the dot', () => {
  const got = identityIn({
    prometheus: ['__name__', 'job', 'user_email', 'user_id', 'organization_id', 'session_id', 'user_id'],
    loki: ['service_name', 'user_account_uuid', 'user_prompt_length', 'event_name'],
    // Tempo keeps the dots: user_prompt is the interaction span's prompt, not identity
    tempo: ['user.email', 'user_prompt', 'user_prompt_length', 'session.id', 'organization.id'],
  })
  assert.deepEqual(got, { prometheus: ['organization_id', 'user_email', 'user_id'], loki: ['user_account_uuid', 'user_prompt_length'], tempo: ['organization.id', 'user.email'] })
  // Loki's user_prompt_length would be the one false alarm: no event of the engine carries such a key (wire-keys.md)
  // another case, enduser and the bare names, as each store names them
  const more = identityIn({ prometheus: ['User_Email', 'USER_ID', 'enduser_id', 'user', 'job'], loki: ['Organization_Name', 'enduser', 'service_name'], tempo: ['User.Email', 'user_email', 'enduser.id', 'user', 'user_agent.original', 'user_prompt'] })
  assert.deepEqual(more, { prometheus: ['USER_ID', 'User_Email', 'enduser_id', 'user'], loki: ['Organization_Name', 'enduser'], tempo: ['User.Email', 'enduser.id', 'user', 'user_email'] })
})

test('the stores\' answers are read for every name they hold', () => {
  assert.deepEqual(promNames({ status: 'success', data: ['__name__', 'user_id'] }), ['__name__', 'user_id'])
  assert.deepEqual(promNames({}), [])
  assert.deepEqual(lokiNames({ data: { result: [{ stream: { service_name: 'a', user_email: 'x' } }, { stream: { service_name: 'b', event_name: 'e' } }] } }).sort(), ['event_name', 'service_name', 'user_email'])
  assert.deepEqual(tempoNames({ scopes: [{ name: 'resource', tags: ['service.name'] }, { name: 'span', tags: ['user.id', 'service.name'] }] }).sort(), ['service.name', 'user.id'])
  assert.equal(identityWrong({ prometheus: [], loki: [], tempo: [] }, 'none'), '')
  assert.equal(identityWrong({ prometheus: ['user_id'], loki: [], tempo: ['user.id'] }, 'none'), 'prometheus holds user_id; tempo holds user.id')
  assert.equal(identityWrong({ prometheus: ['user_id'], loki: ['user_id'], tempo: ['user.id'] }, 'some'), '')
  assert.equal(identityWrong({ prometheus: ['user_id'], loki: [], tempo: [] }, 'some'), 'with identity kept, loki, tempo hold none of it')
})

// --- the choice ---

test('identity is held back unless keep is asked for, and keep alone is saved', () => {
  assert.equal(identityOf({}), 'drop')
  assert.equal(identityOf(undefined), 'drop')
  assert.equal(identityOf({ identity: 'keep' }), 'keep')
  assert.equal(identityOf({ identity: 'drop' }), 'drop')
  assert.equal(identityOf({ identity: 'KEEP' }), 'drop')
  assert.equal(identityFlag('keep'), 'keep')
  assert.equal(identityFlag(' Drop '), 'drop')
  assert.equal(identityFlag('yes'), '--identity takes keep or drop, not "yes"')
  assert.equal(identityFlag(undefined), '--identity takes keep or drop, not ""')
  // an address-like value is never printed with a secret in it
  assert.match(identityFlag('https://u:p@h/'), /\*\*\*/)
  assert.deepEqual(readSaved('{"identity":"keep"}', 'f'), { identity: 'keep' })
  assert.throws(() => readSaved('{"identity":"drop"}', 'f'), /^Error: f: identity must be "keep" or left out, not "drop"$/)
  assert.throws(() => readSaved('{"identity":true}', 'f'), /identity must be "keep" or left out/)
  assert.equal(savedWith('{"keepDays":3,"identity":"keep"}', { identity: undefined }, 'f'), '{\n  "keepDays": 3\n}\n')
})

test('on writes the account switch while identity is held back, and leaves it out when kept', () => {
  const drop = exportKeys(4318, { grafana: 3000 })
  const keep = exportKeys(4318, { grafana: 3000, identity: 'keep' })
  const has = keys => keys.some(k => k.path.join('.') === 'env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID' && k.value === 'false')
  assert.equal(has(drop), true)
  assert.equal(has(keep), false)
  assert.deepEqual(ACCOUNT_KEY, ['OTEL_METRICS_INCLUDE_ACCOUNT_UUID', 'false'])
  assert.deepEqual(accountKey(), [{ path: ['env', 'OTEL_METRICS_INCLUDE_ACCOUNT_UUID'], value: 'false' }])
  // nothing of skyggn's half changes, and --skyggn-only writes no env at all
  assert.deepEqual(drop.filter(k => k.path[0] !== 'env'), keep.filter(k => k.path[0] !== 'env'))
  assert.equal(has(exportKeys(4318, { claude: false })), false)
  // off takes it out as it takes out every key on writes, and keeps one the person set otherwise
  const on = settingsOn('', drop).text
  assert.equal(JSON.parse(on).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')
  assert.equal(settingsOff(on, drop).text, '{}\n')
  const theirs = settingsOff('{"env":{"OTEL_METRICS_INCLUDE_ACCOUNT_UUID":"true"}}', drop)
  assert.deepEqual(theirs.kept, [{ name: 'env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID', value: 'true' }])
  // the check's own settings follow the same rule
  assert.equal(settingsFor(4318).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, 'false')
  assert.equal(settingsFor(4318, { identity: 'keep' }).env.OTEL_METRICS_INCLUDE_ACCOUNT_UUID, undefined)
})

test('the choice reaches the plain collector\'s config and Alloy\'s environment, and changes the collector\'s sum alone', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  assert.equal(templateVars(cfg, '/r').SKYGGN_GRAFANA_IDENTITY, 'drop')
  assert.equal(templateVars({ ...cfg, identity: 'keep' }, '/r').SKYGGN_GRAFANA_IDENTITY, 'keep')
  assert.equal(alloyEnv(cfg).SKYGGN_GRAFANA_IDENTITY, 'drop')
  assert.equal(alloyEnv({ ...cfg, identity: 'keep' }).SKYGGN_GRAFANA_IDENTITY, 'keep')
  const sums = vars => confSums(confFiles(join(ROOT, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)]))
  const drop = sums(templateVars(cfg, '/r'))
  const keep = sums(templateVars({ ...cfg, identity: 'keep' }, '/r'))
  assert.deepEqual(Object.keys(drop).filter(s => drop[s] !== keep[s]), ['otelcol'])
  // rendered, the condition compares two words: keep lets identity through, anything else holds it back
  const rendered = render(read('grafana/conf/otelcol.yaml'), templateVars(cfg, '/r'))
  assert.match(rendered, /where "drop" != "keep"/)
})

// --- the plain collector ---

test('the plain collector is OpenTelemetry\'s standard build, pinned as the others are', () => {
  const v = VERSIONS.find(x => x.service === 'otelcol')
  assert.equal(v.id, 'otelcol-0.165.0')
  assert.equal(v.bin, 'otelcol')
  assert.equal(v.url, 'https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v0.165.0/otelcol_0.165.0_linux_amd64.tar.gz')
  // as the release lists it: 47,698,347 bytes and this sha256
  assert.equal(v.size, 47698347)
  assert.equal(v.sha256, '78570dd4bd6570bc41eb327869ef913bbf91b87dd8170ebebbf43bec71f6370d')
  assert.equal(build('otelcol'), v)
  // the build before it is only known again, never fetched
  assert.deepEqual(FORMER.otelcol, [{ id: 'otelcol-otlp-0.165.0', bin: 'otelcol-otlp' }])
  assert.ok(!VERSIONS.some(x => x.id === 'otelcol-otlp-0.165.0'))
  // and under Docker, the same build's image
  assert.match(read('grafana/docker-compose.yml'), /^ {4}image: otel\/opentelemetry-collector:0\.165\.0$/m)
})

test('the plain collector cleans in each of its three pipelines, everything else as it was', () => {
  const text = read('grafana/conf/otelcol.yaml')
  const code = text.split('\n').filter(l => !l.trim().startsWith('#')).join('\n')
  // one statement, every place OTTL reaches: the resource, the scope, the point, the record, the span, the span's event
  const stmt = `${IDENTITY_STATEMENT} where "\${env:SKYGGN_GRAFANA_IDENTITY}" != "keep"`
  assert.equal(code.split(stmt).length - 1, 1)
  // a span with a link is not stored while identity is held back: its attributes cannot be cleaned
  assert.match(code, /\n {2}filter\/identity:\n {4}error_mode: propagate\n {4}traces:\n {6}span:\n {8}- Len\(links\) > 0 and "\$\{env:SKYGGN_GRAFANA_IDENTITY\}" != "keep"\n/)
  assert.match(code, /error_mode: propagate/)
  // once the keys are gone, counters that only an identity key kept apart are one counter: they are added together,
  // after the points are cleaned, so Prometheus is never handed two points of one series (it keeps the first and drops the other)
  // a gauge's readings that only an identity key kept apart are one reading: the largest is kept
  for (const stmt of MERGE_STATEMENTS) {
    const merge = `${stmt} and "\${env:SKYGGN_GRAFANA_IDENTITY}" != "keep"`
    assert.equal(code.split(merge).length - 1, 1, stmt)
    assert.ok(code.indexOf('{context: datapoint, statements: *identity}') < code.indexOf(merge))
  }
  assert.match(code, new RegExp(`\\n {6}- context: metric\\n {8}statements:\\n${MERGE_STATEMENTS.map(s => ` {10}- ${s.replace(/[()"]/g, c => `\\${c}`)} and [^\\n]*\\n`).join('')}`))
  for (const [kind, contexts] of [['metric', ['resource', 'scope', 'datapoint', 'metric']], ['log', ['resource', 'scope', 'log']], ['trace', ['resource', 'scope', 'span', 'spanevent']]]) {
    const block = new RegExp(`${kind}_statements:\\n((?: {6}- .*\\n(?: {8}.*\\n)*)+)`).exec(code)?.[1] ?? ''
    assert.deepEqual([...block.matchAll(/context: (\w+)/g)].map(m => m[1]), contexts, kind)
  }
  for (const [signal, exporter, processors] of [['metrics', 'otlp_http/prometheus', 'transform/identity'], ['logs', 'otlp_http/loki', 'transform/identity'], ['traces', 'otlp_grpc/tempo', 'transform/identity, filter/identity']]) {
    assert.match(code, new RegExp(`${signal}: \\{receivers: \\[otlp\\], processors: \\[${processors.replaceAll('/', '\\/')}\\], exporters: \\[${exporter.replace('/', '\\/')}\\]\\}`), signal)
  }
  // the receiver's port and the three exporters' queues
  assert.match(code, /endpoint: \$\{env:SKYGGN_GRAFANA_BIND\}:\$\{env:SKYGGN_GRAFANA_OTLP_HTTP_PORT\}/)
  assert.equal([...code.matchAll(/flush_timeout: 2s/g)].length, 3)
  // under Docker the collector reads the choice from its environment, drop when not handed, and says it in a label
  const compose = read('grafana/docker-compose.yml')
  const otelcol = compose.slice(compose.indexOf('\n  otelcol:'), compose.indexOf('\n  grafana:'))
  assert.match(otelcol, /\n {6}SKYGGN_GRAFANA_IDENTITY: \$\{SKYGGN_GRAFANA_IDENTITY:-drop\}\n/)
  assert.match(otelcol, /\n {6}skyggn\.identity: "\$\{SKYGGN_GRAFANA_IDENTITY:-drop\}"\n/)
  // and no other service is handed it, so a change recreates the collector alone
  const services = compose.slice(compose.indexOf('\nservices:'))
  assert.equal(services.replace(otelcol, '').includes('SKYGGN_GRAFANA_IDENTITY'), false)
})

test('Alloy cleans at its door in both templates, and the remote\'s path always, whatever the choice and whatever the list', () => {
  const code = t => t.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  const quoted = IDENTITY_STATEMENT.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const door = `statements = ["${quoted} where \\"" + sys.env("SKYGGN_GRAFANA_IDENTITY") + "\\" != \\"keep\\""]`
  const linked = 'span = ["Len(links) > 0 and \\"" + sys.env("SKYGGN_GRAFANA_IDENTITY") + "\\" != \\"keep\\""]'
  const filterOf = (t, name) => { const at = t.indexOf(`otelcol.processor.filter "${name}"`); return at < 0 ? '' : t.slice(at, t.indexOf('\n}\n', at)) }
  const contexts = block => [...block.matchAll(/(metric|log|trace)_statements \{\s*context\s*= "(\w+)"/g)].map(m => `${m[1]}:${m[2]}`)
  const all = ['metric:resource', 'metric:scope', 'metric:datapoint', 'log:resource', 'log:scope', 'log:log', 'trace:resource', 'trace:scope', 'trace:span', 'trace:spanevent']
  // and right after the points are cleaned, the points that became alike are made one (MERGE_STATEMENTS)
  const merged = [...all.slice(0, 3), 'metric:metric', ...all.slice(3)]
  const mergeAt = (b, when) => {
    const at = b.indexOf('context    = "datapoint"')
    const block = b.slice(b.indexOf('metric_statements {', at), b.indexOf('\n  }\n', b.indexOf('metric_statements {', at)))
    for (const s of MERGE_STATEMENTS) assert.ok(block.includes(when(s)), `${s} in ${block}`)
  }
  const quote = s => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const doorMerge = s => `"${quote(s)} and \\"" + sys.env("SKYGGN_GRAFANA_IDENTITY") + "\\" != \\"keep\\""`
  const blockOf = (t, name) => { const at = t.indexOf(`otelcol.processor.transform "${name}"`); return at < 0 ? '' : t.slice(at, t.indexOf('\n}\n', at)) }
  // the forward file as each of a few lists renders it: two groups, one, the machine's, every group
  const contract = readContract(ROOT)
  const base = read(`grafana/alloy/${FORWARD_BASE}`)
  const every = contract.groups.map(g => g.name)
  const forwards = Object.fromEntries([['usage', 'sessions'], ['tools'], ['machine'], every].map(list => [`${FORWARD_BASE} for ${list.join(',')}`, forwardText(base, contract, list)]))
  const texts = { 'local.alloy': read('grafana/alloy/local.alloy'), [FORWARD_BASE]: base, ...forwards }
  for (const [file, text] of Object.entries(texts)) {
    const t = code(text)
    const b = blockOf(t, 'identity')
    assert.deepEqual(contexts(b), merged, file)
    assert.equal(b.split(door).length - 1, all.length, file)
    mergeAt(b, doorMerge)
    assert.match(b, /error_mode = "propagate"/)
    // the door's step feeds its filter alone, which stores no span with a link while identity is held back
    assert.match(b, /metrics = \[otelcol\.processor\.filter\.identity\.input\]\n {4}logs {4}= \[otelcol\.processor\.filter\.identity\.input\]\n {4}traces {2}= \[otelcol\.processor\.filter\.identity\.input\]/, file)
    const f = filterOf(t, 'identity')
    assert.ok(f.includes(linked), file)
    assert.match(f, /error_mode = "propagate"/)
    assert.match(f, file === 'local.alloy' ? /metrics = \[otelcol\.exporter\.otlphttp\.prometheus\.input\]/ : /metrics = \[otelcol\.exporter\.otlphttp\.prometheus\.input, otelcol\.processor\.transform\.remote_identity\.input\]/, file)
  }
  for (const [file, text] of Object.entries(forwards)) {
    const f = code(text)
    const remote = blockOf(f, 'remote_identity')
    assert.deepEqual(contexts(remote), merged, file)
    assert.equal(remote.split(`"${quoted}"`).length - 1, all.length, file)
    // made one always, as identity is held back always
    mergeAt(remote, s => `\`${s}\``)
    // again after the groups' keep_keys and masks, the last metric step before the batch, for every
    // list that sends a metric
    const groups = blockOf(f, 'remote_groups')
    const metric = contexts(groups).filter(c => c.startsWith('metric:'))
    assert.ok(metric.length || !file.includes('usage'), file)
    if (metric.length) {
      assert.deepEqual(metric, ['metric:resource', 'metric:scope', 'metric:metric', 'metric:datapoint', 'metric:metric'], file)
      mergeAt(groups, s => `\`${s}\``)
    }
    // no option reaches the remote's step
    assert.doesNotMatch(remote, /sys\.env/, file)
    // an exemplar and a span link are never forwarded, whatever the list: their attributes cannot be cleaned
    const unreached = filterOf(f, 'remote_identity')
    assert.match(unreached, /metrics \{\n {4}datapoint = \[`Len\(exemplars\) > 0`\]\n {2}\}/, file)
    assert.match(unreached, /traces \{\n {4}span = \[`Len\(links\) > 0`\]\n {2}\}/, file)
    assert.doesNotMatch(unreached, /sys\.env/, file)
    // the only way to the remote's batch is through those steps: the rebuild of each resource from its
    // attributes alone (a resource's entity refs, which no statement reaches, left behind), the name's step (a family's name
    // made its service's, before anything reads it), the groups' filter and transform, each fed by the
    // step before it alone, the label's step (the one step of the branch that reads a variable: the
    // person's own label), and last the mark's
    const chain = ['remote_identity', 'filter.remote_identity', 'groupbyattrs.remote_resource', 'transform.remote_name', 'filter.remote_groups', 'transform.remote_groups', 'transform.remote_label', 'transform.remote_mark', 'batch.forward']
    for (const [i, step] of chain.slice(1).entries()) {
      const input = new RegExp(`otelcol\\.processor\\.${step.replace('.', '\\.')}\\.input`, 'g')
      assert.equal([...f.matchAll(input)].length, 3, `${file} ${step}`)
      const from = chain[i]
      const fed = from === 'remote_identity' ? remote : f.slice(f.indexOf(`otelcol.processor.${from.split('.')[0]} "${from.split('.')[1]}"`))
      assert.match(fed.slice(0, fed.indexOf('\n}\n') + 1 || undefined), new RegExp(`metrics = \\[otelcol\\.processor\\.${step.replace('.', '\\.')}\\.input\\]`), `${file} ${from} -> ${step}`)
    }
  }
})

test('Prometheus runs without exemplar storage, natively and under Docker: an exemplar\'s attributes are kept nowhere', () => {
  const cfg = config({ SKYGGN_GRAFANA_DATA: '/d', SKYGGN_GRAFANA_OFFSET: '10000' }, '/home/x')
  const args = commands(cfg, Object.fromEntries(VERSIONS.map(v => [v.service, `/c/${v.id}`])), '/conf').prometheus.args
  assert.ok(args.length > 0)
  assert.ok(!args.some(a => /exemplar/i.test(a)), args.join(' '))
  const compose = read('grafana/docker-compose.yml')
  const prom = compose.slice(compose.indexOf('\n  prometheus:'), compose.indexOf('\n  loki:'))
  assert.ok(prom.includes('--web.enable-otlp-receiver'))
  assert.doesNotMatch(prom, /exemplar/i)
  assert.doesNotMatch(read('grafana/conf/prometheus.yml'), /exemplar/i)
})

test('no panel of any dashboard reads identity', () => {
  const files = readdirSync(new URL('../../grafana/dashboards/', import.meta.url)).filter(f => f.endsWith('.json'))
  // the start-here dashboard is words alone, read like the three that ask the stores
  assert.deepEqual(files.sort(), ['overview.json', 'session.json', 'start.json', 'usage.json'])
  for (const file of files) {
    const text = read(`grafana/dashboards/${file}`)
    assert.doesNotMatch(text, /\b(user|organization|identity)[._](email|account|id\b|groups|source)/, file)
    assert.doesNotMatch(text, /user_email|user_account|organization_id|user_id\b|user\.id\b/, file)
  }
})

// --- reading OTLP off the wire ---

// protobuf, written by hand for the spec: each field as [number, value], a value a nested list, a
// string, or { varint } / { fixed64 }
function pb(fields) {
  const varint = n => { const out = []; let v = BigInt(n); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; out.push(b) } while (v); return Buffer.from(out) }
  return Buffer.concat(fields.map(([no, v]) => {
    if (v && typeof v === 'object' && 'varint' in v) return Buffer.concat([varint(no << 3), varint(v.varint)])
    if (v && typeof v === 'object' && 'fixed64' in v) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v.fixed64)); return Buffer.concat([varint((no << 3) | 1), b]) }
    if (v && typeof v === 'object' && 'double' in v) { const b = Buffer.alloc(8); b.writeDoubleLE(v.double); return Buffer.concat([varint((no << 3) | 1), b]) }
    const bytes = Buffer.isBuffer(v) ? v : typeof v === 'string' ? Buffer.from(v) : pb(v)
    return Buffer.concat([varint((no << 3) | 2), varint(bytes.length), bytes])
  }))
}
const kv = (k, s) => [[1, k], [2, [[1, s]]]]

test('a protobuf body is read whole: resource, scope, records, points with exemplars, spans with events, links and status', () => {
  const resource = [[1, kv('service.name', 'claude-code')], [1, kv('user.email', 'a@b.invalid')]]
  const scope = [[1, 'scope'], [2, '1.0'], [3, kv('scope.k', 'v')]]
  // a request: one resource, one scope, its items under field 2
  const request = items => pb([[1, [[1, resource], [2, [[1, scope], ...items.map(i => [2, i])]]]]])

  const record = [[1, { fixed64: 5 }], [5, [[1, 'claude_code.api_error']]], [6, kv('event.name', 'api_error')], [6, kv('user.id', 'f')],
    [6, [[1, 'n'], [2, [[3, { varint: 7 }]]]]], [6, [[1, 'ok'], [2, [[2, { varint: 1 }]]]]]]
  const logs = request([record])
  const [r] = decode('logs', logs)
  assert.deepEqual(r.resource.attributes, { 'service.name': 'claude-code', 'user.email': 'a@b.invalid' })
  assert.deepEqual(r.scopes[0].scope, { name: 'scope', version: '1.0', attributes: { 'scope.k': 'v' } })
  assert.deepEqual(r.scopes[0].records[0].attributes, { 'event.name': 'api_error', 'user.id': 'f', n: 7, ok: true })
  assert.equal(r.scopes[0].records[0].body, 'claude_code.api_error')
  assert.equal(r.scopes[0].records[0].time, '5')

  const exemplar = [[7, kv('user.email', 'x')], [5, Buffer.from('0102', 'hex')]]
  const point = [[7, kv('user.id', 'f')], [4, { double: 1.5 }], [5, exemplar]]
  const metrics = request([[[1, 'claude_code.cost.usage'], [7, [[1, point]]]]])
  const [m] = decode('metrics', metrics)
  const metric = m.scopes[0].metrics[0]
  assert.equal(metric.name, 'claude_code.cost.usage')
  assert.equal(metric.kind, 'sum')
  assert.deepEqual(metric.points[0].attributes, { 'user.id': 'f' })
  assert.deepEqual(metric.points[0].exemplars[0].attributes, { 'user.email': 'x' })
  assert.equal(metric.points[0].exemplars[0].traceId, '0102')

  const event = [[2, 'gen_ai.request.attempt'], [3, [[1, 'attempt'], [2, [[3, { varint: 2 }]]]]]]
  const link = [[1, Buffer.from('cc', 'hex')], [4, kv('organization.id', 'o')]]
  const status = [[2, 'overloaded'], [3, { varint: 2 }]]
  const spanFields = [[1, Buffer.from('aa', 'hex')], [2, Buffer.from('bb', 'hex')], [5, 'claude_code.llm_request'], [9, kv('user.account_uuid', 'u')], [11, event], [13, link], [15, status]]
  const traces = request([spanFields])
  const [t] = decode('traces', traces)
  const span = t.scopes[0].spans[0]
  assert.equal(span.name, 'claude_code.llm_request')
  assert.deepEqual(span.attributes, { 'user.account_uuid': 'u' })
  assert.deepEqual(span.events, [{ time: undefined, name: 'gen_ai.request.attempt', attributes: { attempt: 2 } }])
  assert.deepEqual(span.links[0].attributes, { 'organization.id': 'o' })
  assert.deepEqual(span.status, { message: 'overloaded', code: 2 })

  // every key, by where it sits
  const rows = attributeRows('traces', decode('traces', traces))
  const at = rows.map(x => `${x.where}:${x.key}`)
  for (const k of ['resource:service.name', 'resource:user.email', 'scope:scope.k', 'span:user.account_uuid', 'event:attempt', 'event:(event name)', 'link:organization.id', 'status:status.message']) assert.ok(at.includes(k), k)
  assert.ok(rows.every(x => x.service === 'claude-code' && x.signal === 'traces'))
  const mrows = attributeRows('metrics', decode('metrics', metrics))
  assert.ok(mrows.some(x => x.where === 'exemplar' && x.key === 'user.email' && x.record === 'claude_code.cost.usage'))
  assert.ok(attributeRows('logs', decode('logs', logs)).some(x => x.where === 'body' && x.value === 'claude_code.api_error' && x.record === 'api_error'))
})

test('a JSON body is read into the same shape', () => {
  const t = identityTick('m-1', 1700000000000)
  const logs = decode('logs', JSON.stringify(t['/v1/logs']), true)
  assert.equal(logs[0].scopes[0].records[0].attributes['check.mark'], 'm-1')
  assert.equal(logs[0].resource.attributes['user.email'], 'alloy-check@example.invalid')
  const traces = decode('traces', Buffer.from(JSON.stringify(t['/v1/traces'])), true)
  assert.equal(traces[0].scopes[0].spans[0].events[0].attributes['user.id'], 'f'.repeat(64))
  const metrics = decode('metrics', JSON.stringify(t['/v1/metrics']), true)
  assert.equal(metrics[0].scopes[0].metrics[0].kind, 'gauge')
  assert.throws(() => decode('nope', ''), /no such signal/)
  assert.equal(signalOf('/otlp/v1/logs'), 'logs')
  assert.equal(signalOf('/v1/traces?x=1'), 'traces')
  assert.equal(signalOf('/v1/other'), null)
})

test('the Alloy check\'s identity tick carries identity on every part, and its reader finds each key by mark', () => {
  const t = identityTick('who-0', 1700000000000)
  const names = IDENTITY_ATTRS.map(([k]) => k)
  // Claude Code's five, another case, an underscore name and OpenTelemetry's enduser.
  assert.deepEqual(names, ['user.email', 'user.account_uuid', 'user.account_id', 'user.id', 'organization.id', 'User.Email', 'user_email', 'enduser.id'])
  assert.ok(names.every(n => IDENTITY_KEYS.test(n)))
  for (const [signal, path] of [['logs', '/v1/logs'], ['metrics', '/v1/metrics'], ['traces', '/v1/traces']]) {
    const rows = keysByMark(signal, JSON.stringify(t[path]), true)
    assert.equal(rows.length, signal === 'logs' ? 1 : 2, signal)
    assert.equal(rows[0].mark, 'who-0')
    for (const n of names) assert.ok(rows[0].keys.includes(n), `${signal} ${n}`)
    // beside it, under who-0-x: a point whose exemplar carries it, a span whose link carries it,
    // found by mark although they sit on neither the point's nor the span's own attributes
    if (signal !== 'logs') {
      assert.equal(rows[1].mark, 'who-0-x')
      for (const n of names) assert.ok(rows[1].keys.includes(n), `${signal} -x ${n}`)
    }
  }
  const x = t['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics[1]
  assert.equal(x.gauge.dataPoints[0].attributes.some(a => IDENTITY_KEYS.test(a.key)), false)
  assert.equal(x.gauge.dataPoints[0].exemplars[0].filteredAttributes.length, names.length)
  const linked = t['/v1/traces'].resourceSpans[0].scopeSpans[0].spans[1]
  assert.equal(linked.attributes.some(a => IDENTITY_KEYS.test(a.key)), false)
  assert.equal(linked.links[0].attributes.length, names.length)
  // on the resource, the scope, the record and the span's event too
  const span = t['/v1/traces'].resourceSpans[0]
  assert.ok(span.resource.attributes.some(a => a.key === 'user.email'))
  assert.ok(span.scopeSpans[0].scope.attributes.some(a => a.key === 'organization.id'))
  assert.ok(span.scopeSpans[0].spans[0].events[0].attributes.some(a => a.key === 'user.id'))
})

// --- what the docs say of counters that become one ---

// A person's docs: the README and every page under docs/ but the agents' folder. The stack's
// sentences pinned below are in docs/grafana.md (GRAFANA_SAYS, its pins in docs-pins/grafana.mjs); what no person's doc may say is asked of them all.
const USER = ['README.md', ...readdirSync(join(ROOT, 'docs')).filter(f => f.endsWith('.md')).sort().map(f => `docs/${f}`)]
const GRAFANA = 'docs/grafana.md'
const userDocs = () => USER.map(read).join('\n')
const DOCS = [...USER, 'CLAUDE.md']
// CLAUDE.md is a short core; its topic files under docs/agents hold the rest, and the sentences
// pinned below on the collector and the merge are in collector.md (AGENTS_SAY, in docs-pins/agents.mjs), what the merge leaves out in docs/grafana.md too.
// What no doc may say is asked of the core and of every topic file together.
// Every file under docs/agents, in a folder of it too: CLAUDE.md may name a topic file at any depth.
const filesUnder = dir => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesUnder(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
const TOPICS = filesUnder('docs/agents')
const COLLECTOR = 'docs/agents/collector.md'
const agentDocs = () => ['CLAUDE.md', ...TOPICS].map(read).join('\n')

test('the docs name no build, round or who runs a check', () => {
  assert.ok(TOPICS.includes(COLLECTOR), COLLECTOR)
  for (const f of ['docs/runbook.md', 'docs/guide.md', GRAFANA, 'docs/development.md']) assert.ok(DOCS.includes(f), f)
  for (const f of [...DOCS, ...TOPICS]) {
    const text = read(f)
    for (const bad of AGENTS_SAY.never) assert.doesNotMatch(text, bad, `${f} ${bad}`)
  }
})

test('each start that changes --identity while such sessions are at work is said to add a jump, never only the first', () => {
  assert.doesNotMatch(userDocs(), GRAFANA_SAYS.laterStarts)
  assert.match(read(GRAFANA), GRAFANA_SAYS.eachStart)
  assert.doesNotMatch(`${agentDocs()}\n${userDocs()}`, GRAFANA_SAYS.oneTime)
  assert.match(read(COLLECTOR), AGENTS_SAY.eachLater)
})

test('what a stack that stood still showed once its counters were added together is said in no doc', () => {
  assert.doesNotMatch(`${agentDocs()}\n${userDocs()}`, AGENTS_SAY.beforeFix)
  assert.doesNotMatch(`${agentDocs()}\n${userDocs()}`, AGENTS_SAY.roseAgain)
})

test('that a running session takes a changed setting is said as may, not as a rule', () => {
  assert.doesNotMatch(`${agentDocs()}\n${userDocs()}`, AGENTS_SAY.runningSession)
  assert.match(read(COLLECTOR), AGENTS_SAY.mayTake)
  // planted: the sentence said as a rule, and the wider claim put back
  assert.doesNotMatch(read(COLLECTOR).replace('A running session may take a changed', 'A running session takes a changed'), AGENTS_SAY.mayTake)
  assert.match('A session already running takes that switch within seconds.', AGENTS_SAY.runningSession)
})

test('the merge is claimed for points of one resource and scope, the case of two resources is said in the collector\'s page and the stack\'s known limits, and what ran on a real stack is said', () => {
  const claude = read(COLLECTOR)
  assert.match(read(GRAFANA), GRAFANA_SAYS.merge)
  assert.match(claude, AGENTS_SAY.oneResource)
  assert.match(claude, AGENTS_SAY.noRequest)
  assert.doesNotMatch(`${agentDocs()}\n${userDocs()}`, AGENTS_SAY.noRequestWider)
  assert.match(read(GRAFANA), GRAFANA_SAYS.twoProcesses)
  // both checks run the merge on a real stack, and say so
  assert.match(claude, AGENTS_SAY.addedRising)
  assert.match(claude, AGENTS_SAY.alike)
})

// --- the keys the stack's page names ---

// The keys the door holds back, as the stack's page names them under its heading for identity: each prefix of
// IDENTITY_PREFIXES as `<prefix>.` and each of IDENTITY_NAMES in code, so the page names no fewer keys than the rule
// holds back, and no bare name the rule does not hold back.
function namedKeysWrong(text, prefixes = IDENTITY_PREFIXES, names = IDENTITY_NAMES) {
  const lines = text.split('\n')
  const at = lines.findIndex(l => GRAFANA_SAYS.heading.test(l))
  if (at < 0) return ['docs/grafana.md: no section on who you are']
  const end = lines.findIndex((l, i) => i > at && /^#{1,3} /.test(l))
  const section = lines.slice(at + 1, end < 0 ? undefined : end).join('\n')
  const out = []
  for (const p of prefixes) if (!section.includes(`\`${p}.\``)) out.push(`docs/grafana.md: does not name the prefix ${p}.`)
  for (const n of names) if (!section.includes(`\`${n}\``)) out.push(`docs/grafana.md: does not name ${n}`)
  const listed = section.split('\n').find(l => l.startsWith(GRAFANA_SAYS.names)) ?? ''
  for (const [, n] of listed.matchAll(/`([\w.]+)`/g)) if (!names.includes(n) && !GRAFANA_SAYS.passing.includes(n)) out.push(`docs/grafana.md: names ${n} as held back, which the rule does not hold back`)
  for (const n of GRAFANA_SAYS.passing) if (IDENTITY_KEYS.test(n)) out.push(`docs/grafana.md: says ${n} passes, which the rule holds back`)
  return out
}

test('the stack\'s page names every prefix and every bare name the door holds back, and only those, and the keys it says pass do pass', () => {
  const text = read(GRAFANA)
  assert.deepEqual(namedKeysWrong(text), [])
  // presence: the rule's own lists are read
  assert.ok(IDENTITY_PREFIXES.length === 4 && IDENTITY_NAMES.length > 10)
  // planted, each alone: a name left out, a prefix left out, a name the rule does not hold, a name of the rule's
  // that the page says passes, the heading renamed
  const one = (from, to) => { assert.equal(text.split(from).length, 2, from); return namedKeysWrong(text.replace(from, to)) }
  assert.deepEqual(one('`organization_uuid`, ', ''), ['docs/grafana.md: does not name organization_uuid'])
  assert.deepEqual(one('`enduser.`', '`enduser`'), ['docs/grafana.md: does not name the prefix enduser.'])
  assert.deepEqual(one('`enduser_id`.', '`enduser_id`, `user_prompt_id`.'), ['docs/grafana.md: names user_prompt_id as held back, which the rule does not hold back'])
  assert.deepEqual(namedKeysWrong(text, IDENTITY_PREFIXES, [...IDENTITY_NAMES, 'user_session']), ['docs/grafana.md: does not name user_session'])
  assert.deepEqual(namedKeysWrong(text, IDENTITY_PREFIXES, IDENTITY_NAMES.filter(n => n !== 'user_name')), ['docs/grafana.md: names user_name as held back, which the rule does not hold back'])
  assert.deepEqual(namedKeysWrong(text.replace('### Who you are stays out', '### Who you are')), ['docs/grafana.md: no section on who you are'])
})
