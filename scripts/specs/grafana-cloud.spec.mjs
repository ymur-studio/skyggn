// `node scripts/grafana.mjs cloud learn <context>` and `cloud files <context>`: the dashboards for a
// Grafana Cloud stack, pushed with gcx. The pure part (scripts/lib/grafana-cloud.mjs) is driven with
// gcx's own answers, copied from a real gcx 1.9.1 against a scratch Grafana 13.3.1 with made-up
// names and uids, the empty answer included. The command runs with a fake gcx on the PATH, which
// writes down what it was given (its arguments, folder and whole environment), writes a hint line
// to stderr as gcx does for an agent, and answers, fails or never answers (alone, or with a child of
// its own) as its folder says; at a terminal through script(1). Nothing here reaches a network or a
// real gcx.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  GCX_SET, GCX_VARIABLES, GRAFANA_OVERRIDES, PASSED, PICKERS, cloudCommand, contextRefusal, gcxArgs, gcxEnv, gcxLine, gcxSecondsOf, gcxVariableRefusal, likely, manifestsFor, pickSources, pushFolder,
  shellArg, strayFiles, targetFile, targetOf, targetWrong,
} from '../lib/grafana-cloud.mjs'
import { config } from '../lib/grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')
const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), 'skyggn-cloud-spec-')))
const SCRIPT = ['/usr/bin', '/bin', ...(process.env.PATH ?? '').split(':')].map(d => join(d, 'script')).find(f => existsSync(f) && spawnSync(f, ['--version']).status === 0)
const noScript = !SCRIPT && 'no script(1) here to give the command a terminal'

// --- gcx's answers, in the shape a real gcx 1.9.1 gives (`datasources list -o json`) ---

const source = (uid, name, type, isDefault = false) => ({ uid, name, type, url: 'http://127.0.0.1:1', access: 'proxy', default: isDefault, readOnly: false })
// one source of each type
const ONE = { datasources: [
  source('target-logs-a', 'Target Loki A', 'loki'),
  source('target-prom-a', 'Target Prometheus A', 'prometheus', true),
  source('target-traces-a', 'Target Tempo A', 'tempo'),
] }
// a Cloud-like stack: its own sources in Grafana Cloud's form, beside Cloud's others
const SEVERAL = { datasources: [
  source('grafanacloud-usage', 'grafanacloud-usage', 'prometheus'),
  source('grafanacloud-ml-metrics', 'grafanacloud-ml-metrics', 'prometheus'),
  source('grafanacloud-madeupstack-prom', 'grafanacloud-madeupstack-prom', 'prometheus'),
  source('target-prom-b', 'Target Prometheus B', 'prometheus', true),
  source('grafanacloud-madeupstack-alert-state-history', 'grafanacloud-madeupstack-alert-state-history', 'loki'),
  source('grafanacloud-logs', 'grafanacloud-madeupstack-logs', 'loki'),
  source('grafanacloud-traces', 'grafanacloud-madeupstack-traces', 'tempo'),
] }
// what gcx answers for a stack with no data source at all
const EMPTY = { datasources: [] }
const NO_TEMPO = { datasources: ONE.datasources.filter(s => s.type !== 'tempo') }
const order = (listing, name) => pickSources(listing).find(p => p.name === name).sources.map(s => s.uid)

test('pickSources reads gcx\'s answer: each picker\'s sources of its type, none when the stack has none, and refuses what is no list', () => {
  const one = pickSources(ONE)
  assert.deepEqual(one.map(p => [p.name, p.type, p.label]), [['metrics', 'prometheus', 'Metrics'], ['logs', 'loki', 'Logs'], ['traces', 'tempo', 'Traces']])
  assert.deepEqual(one.map(p => p.sources.map(s => [s.uid, s.name, s.default])), [[['target-prom-a', 'Target Prometheus A', true]], [['target-logs-a', 'Target Loki A', false]], [['target-traces-a', 'Target Tempo A', false]]])
  assert.deepEqual(pickSources(EMPTY).map(p => p.sources), [[], [], []])
  assert.deepEqual(pickSources(NO_TEMPO).map(p => p.sources.length), [1, 1, 0])
  // a source with no uid cannot be picked
  assert.deepEqual(order({ datasources: [{ name: 'No uid', type: 'prometheus' }, source('', 'Empty uid', 'prometheus'), ...ONE.datasources] }, 'metrics'), ['target-prom-a'])
  for (const bad of [null, [], {}, { datasources: null }, { datasources: {} }, 'datasources', 1]) assert.throws(() => pickSources(bad), /^Error: gcx did not answer with a list of data sources$/, JSON.stringify(bad))
})

test('the likely source first: Grafana Cloud\'s own form by uid or name is offered first and taken on Enter; with none, the stack\'s default first', () => {
  // the stack's Prometheus listed third, behind two of Cloud's own that are not the stack's
  assert.deepEqual(order(SEVERAL, 'metrics'), ['grafanacloud-madeupstack-prom', 'target-prom-b', 'grafanacloud-usage', 'grafanacloud-ml-metrics'])
  // by name alone (the uid generic), and the alert history never
  assert.deepEqual(order(SEVERAL, 'logs'), ['grafanacloud-logs', 'grafanacloud-madeupstack-alert-state-history'])
  // no match: the default first, the rest in the list's order
  const none = { datasources: [source('p1', 'Prom one', 'prometheus'), source('p2', 'Prom two', 'prometheus'), source('p3', 'Prom three', 'prometheus', true), source('p4', 'Prom four', 'prometheus')] }
  assert.deepEqual(order(none, 'metrics'), ['p3', 'p1', 'p2', 'p4'])
  // no match and no default of the type: the list's order
  assert.deepEqual(order({ datasources: [source('p2', 'B', 'prometheus'), source('p1', 'A', 'prometheus'), source('l1', 'L', 'loki', true)] }, 'metrics'), ['p2', 'p1'])
  // exactly grafanacloud-prom, by uid, beats the default
  assert.deepEqual(order({ datasources: [source('x', 'X', 'prometheus', true), source('grafanacloud-prom', 'Their own', 'prometheus')] }, 'metrics'), ['grafanacloud-prom', 'x'])
  const metrics = PICKERS[0]
  const logs = PICKERS[1]
  const traces = PICKERS[2]
  const is = (uid, picker, name = 'Some name') => likely({ uid, name }, picker)
  for (const uid of ['grafanacloud-prom', 'grafanacloud-madeupstack-prom', 'grafanacloud-a-b-prom']) assert.ok(is(uid, metrics), uid)
  assert.ok(is('grafanacloud-logs', logs) && is('grafanacloud-madeupstack-logs', logs) && is('grafanacloud-traces', traces) && is('grafanacloud-madeupstack-traces', traces))
  assert.ok(is('abc123', metrics, 'grafanacloud-madeupstack-prom'), 'by name')
  // never: Cloud's others, another picker's ending, and each near miss at either end
  for (const uid of ['grafanacloud-usage', 'grafanacloud-ml-metrics', 'grafanacloud-madeupstack-alert-state-history', 'grafanacloud-madeupstack-logs',
    'grafanacloud-madeupstack-prom-copy', 'grafanacloud-madeupstack-promx', 'grafanacloud-prom2', 'my-grafanacloud-madeupstack-prom', 'xgrafanacloud-prom', 'grafanacloud--prom', 'grafanacloudprom', 'Grafanacloud-prom']) {
    assert.ok(!is(uid, metrics) && !is('abc123', metrics, uid), uid)
  }
  assert.ok(!is('grafanacloud-madeupstack-logs-copy', logs) && !is('grafanacloud-madeupstack-traces2', traces))
  // a near miss listed before the stack's own is not offered first
  assert.deepEqual(order({ datasources: [source('grafanacloud-madeupstack-prom-copy', 'copy', 'prometheus'), source('grafanacloud-madeupstack-prom', 'own', 'prometheus')] }, 'metrics'), ['grafanacloud-madeupstack-prom', 'grafanacloud-madeupstack-prom-copy'])
  assert.deepEqual(order({ datasources: [source('copy-grafanacloud-madeupstack-prom', 'copy', 'prometheus'), source('grafanacloud-madeupstack-prom', 'own', 'prometheus')] }, 'metrics'), ['grafanacloud-madeupstack-prom', 'copy-grafanacloud-madeupstack-prom'])
})

test('the target file holds each picker\'s uid alone, and one that cannot set the pickers is refused in a line that repeats no value', () => {
  const picks = { metrics: { uid: 'u-m', name: 'Target Prometheus A', type: 'prometheus' }, logs: { uid: 'u-l', name: 'Target Loki A' }, traces: { uid: 'u-t', name: 'Target Tempo A' } }
  assert.deepEqual(targetOf(picks), { metrics: { uid: 'u-m' }, logs: { uid: 'u-l' }, traces: { uid: 'u-t' } })
  const good = JSON.stringify(targetOf(picks))
  assert.equal(targetWrong(good, 'f.json'), null)
  const cases = [
    ['{', /^f\.json is not JSON/],
    ['[]', /^f\.json does not hold a JSON object/],
    ['null', /^f\.json does not hold a JSON object/],
    ['"secret-ish"', /^f\.json does not hold a JSON object/],
    [JSON.stringify({ metrics: { uid: 'u-m' }, logs: { uid: 'u-l' } }), /^f\.json has no traces picker/],
    [JSON.stringify({ metrics: 'u-m', logs: { uid: 'u-l' }, traces: { uid: 'u-t' } }), /^f\.json has no metrics picker/],
    [JSON.stringify({ metrics: { uid: 4242 }, logs: { uid: 'u-l' }, traces: { uid: 'u-t' } }), /^f\.json's metrics uid is not a string with something in it/],
    [JSON.stringify({ metrics: { uid: 'u-m' }, logs: { uid: '' }, traces: { uid: 'u-t' } }), /^f\.json's logs uid is not a string with something in it/],
    [JSON.stringify({ metrics: { uid: 'u-m' }, logs: { uid: 'u-l' }, traces: { name: 'Target Tempo A' } }), /^f\.json's traces uid is not a string with something in it/],
  ]
  for (const [text, line] of cases) {
    const said = targetWrong(text, 'f.json')
    assert.match(said ?? '', line, text)
    for (const v of ['u-m', 'u-l', '4242', 'secret-ish', 'Target Tempo A']) assert.ok(!said.includes(v), `${said} repeats ${v}`)
  }
})

// The committed files as cloud files reads them.
const committed = dir => readdirSync(join(ROOT, dir)).filter(f => f.endsWith('.json')).sort().map(f => ({ file: f, resource: JSON.parse(readFileSync(join(ROOT, dir, f), 'utf8')) }))
const COMMITTED = () => [...committed('grafana/folders'), ...committed('grafana/dashboards')]
const TARGET = { metrics: { uid: 'target-prom-a' }, logs: { uid: 'target-logs-a' }, traces: { uid: 'target-traces-a' } }
// every picker's `current` of a set of files, by file
const currents = files => files.map(({ file, resource }) => [file, (resource.spec?.variables ?? []).filter(v => v.kind === 'DatasourceVariable').map(v => [v.spec.name, v.spec.current])])

test('manifestsFor changes nothing but each picker\'s current, which it sets to the target\'s uid with no text', () => {
  const before = COMMITTED()
  const kept = structuredClone(before)
  const out = manifestsFor(before, TARGET)
  // the input is left as it was
  assert.deepEqual(before, kept)
  assert.deepEqual(out.map(f => f.file), ['skyggn.json', 'overview.json', 'session.json', 'start.json', 'usage.json'])
  // the committed pickers are empty; the pushed ones hold the target's uids
  assert.deepEqual(currents(before).flatMap(([, ps]) => ps.map(([, c]) => JSON.stringify(c))), Array(9).fill('{"text":"","value":""}'))
  const want = [['metrics', { text: '', value: 'target-prom-a' }], ['logs', { text: '', value: 'target-logs-a' }], ['traces', { text: '', value: 'target-traces-a' }]]
  assert.deepEqual(currents(out), [['skyggn.json', []], ['overview.json', want], ['session.json', want], ['start.json', []], ['usage.json', want]])
  // with each current put back, every file is the committed one, key for key
  const back = structuredClone(out)
  for (const { resource } of back) for (const v of resource.spec?.variables ?? []) if (v.kind === 'DatasourceVariable') v.spec.current = { text: '', value: '' }
  assert.deepEqual(back, before)
  // the Folder and start are copies, equal
  assert.notEqual(out[0].resource, before[0].resource)
  assert.deepEqual(out[0].resource, before[0].resource)
  assert.deepEqual(out[3].resource, before[3].resource)
  // every query's export label is kept, so an import by hand still asks for each source
  const labels = files => JSON.stringify(files).match(/"grafana\.app\/export-label":"\w+"/g).length
  assert.equal(labels(out), labels(before))
  assert.ok(labels(out) > 0)
  // a picker it does not know, one of another type, and a dashboard that is not v2 each throw
  const planted = (edit) => { const files = COMMITTED(); edit(files.find(f => f.file === 'session.json').resource); return () => manifestsFor(files, TARGET) }
  // each refusal of a picker says what the dashboards' pickers are, and that the file is not one cloud files knows
  const known = '; the dashboards\' pickers are metrics (prometheus), logs (loki) and traces (tempo), so this is not a file cloud files knows'
  assert.throws(planted(r => { r.spec.variables.find(v => v.spec.name === 'logs').spec.name = 'events' }), { message: `session.json: a data source picker this does not know, "events"${known}` })
  assert.throws(planted(r => { r.spec.variables.find(v => v.spec.name === 'traces').spec.pluginId = 'loki' }), { message: `session.json: the traces picker is for "loki", not tempo${known}` })
  assert.throws(planted(r => { r.apiVersion = 'dashboard.grafana.app/v2beta1' }), /session\.json is "dashboard\.grafana\.app\/v2beta1" "Dashboard", not dashboard\.grafana\.app\/v2 Dashboard/)
})

test('a context name with /, \\ or .., of dots alone, with a control character or a leading dash is refused; the target file and push folder follow the overridden folders', () => {
  for (const name of ['a/b', '../x', '..', 'a\\b', 'x..y', '/abs', 'a\nb', 'a\u001bb', '-x', '', undefined, '.', '...']) assert.ok(contextRefusal(name), JSON.stringify(name))
  for (const name of ['probe', 'my-stack', 'stack_1', 'a.b', 'Prod stack', '.probe', 'probe.']) assert.equal(contextRefusal(name), null, name)
  assert.match(contextRefusal('a/b'), /^a context name with \/, \\ or \.\. is refused/)
  // a name of dots alone: `.` would name the push/ folder itself, the folder of every context's push folder
  assert.match(contextRefusal('.'), /^a context name of dots alone is refused: it names a folder/)
  const cfg = config({ SKYGGN_GRAFANA_CONFIG: '/scratch/cfg/grafana.json', SKYGGN_GRAFANA_CACHE: '/scratch/cache/grafana' }, '/home/someone')
  assert.equal(targetFile(cfg, 'probe'), '/scratch/cfg/targets/probe.json')
  assert.equal(pushFolder(cfg, 'probe'), '/scratch/cache/push/probe')
  const home = config({}, '/home/someone')
  assert.equal(targetFile(home, 'probe'), '/home/someone/.config/skyggn/targets/probe.json')
  assert.equal(pushFolder(home, 'probe'), '/home/someone/.cache/skyggn/push/probe')
})

test('the gcx child\'s environment is exactly the allow-list and the three gcx variables: no GRAFANA_SERVER, GRAFANA_TOKEN or anything else of this one\'s', () => {
  assert.deepEqual(PASSED, ['PATH', 'HOME', 'XDG_CONFIG_HOME'])
  assert.deepEqual(GCX_SET, { GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
  const parent = { PATH: '/p', HOME: '/h', XDG_CONFIG_HOME: '/x', GRAFANA_SERVER: 'http://127.0.0.1:1', GRAFANA_TOKEN: 'glsa_madeup', GRAFANA_ORG_ID: '2', GCX_CONFIG: '/elsewhere.yaml', GCX_TELEMETRY: 'enabled', GCX_AGENT_MODE: 'true', CLAUDECODE: '1', DO_NOT_TRACK: '0', USER: 'nobody' }
  assert.deepEqual(gcxEnv(parent), { PATH: '/p', HOME: '/h', XDG_CONFIG_HOME: '/x', GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
  // what is not set, or set empty, is not passed
  assert.deepEqual(gcxEnv({ PATH: '/p', XDG_CONFIG_HOME: '' }), { PATH: '/p', ...GCX_SET })
  assert.deepEqual(gcxEnv(undefined), GCX_SET)
  assert.deepEqual(gcxArgs('probe'), ['--context=probe', 'datasources', 'list', '-o', 'json'])
  assert.equal(gcxLine('probe', '/c/push/probe'), 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p /c/push/probe --omit-manager-fields')
  assert.equal(gcxLine("my stack's", '/c d/push/x'), "GCX_NO_UPDATE_NOTIFIER=1 gcx '--context=my stack'\\''s' resources push -p '/c d/push/x' --omit-manager-fields")
  // the commands printed back quote the name as the push line does
  assert.deepEqual([shellArg('probe'), shellArg('my stack'), shellArg("it's"), shellArg('a$b')], ['probe', "'my stack'", "'it'\\''s'", "'a$b'"])
  assert.equal(cloudCommand('files', 'my stack'), "node scripts/grafana.mjs cloud files 'my stack'")
  assert.equal(cloudCommand('learn', 'probe'), 'node scripts/grafana.mjs cloud learn probe')
})

test('GCX_CONFIG or GCX_CONTEXT set is refused in one line naming it; unset or empty, neither is', () => {
  assert.deepEqual(GCX_VARIABLES, ['GCX_CONFIG', 'GCX_CONTEXT'])
  const config = "cloud learn and the gcx line cloud files prints both read gcx's default config"
  const context = "gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's"
  assert.equal(gcxVariableRefusal({ GCX_CONFIG: '/elsewhere.yaml' }), `GCX_CONFIG is set: unset it (unset GCX_CONFIG) and run this again, so ${config}; nothing written`)
  assert.equal(gcxVariableRefusal({ GCX_CONTEXT: 'other' }), `GCX_CONTEXT is set: unset it (unset GCX_CONTEXT) and run this again, so ${context}; nothing written`)
  assert.equal(gcxVariableRefusal({ GCX_CONFIG: '/e.yaml', GCX_CONTEXT: 'other' }), `GCX_CONFIG and GCX_CONTEXT are set: unset them (unset GCX_CONFIG GCX_CONTEXT) and run this again, so ${config}, and ${context}; nothing written`)
  // the line names the variable alone, never its value
  assert.ok(!gcxVariableRefusal({ GCX_CONFIG: '/secret-path.yaml' }).includes('secret-path'))
  for (const env of [{}, undefined, { GCX_CONFIG: '' }, { GCX_CONTEXT: '' }, { GCX_TELEMETRY: 'enabled', GCX_AGENT_MODE: 'true', GRAFANA_URL: 'x' }]) assert.equal(gcxVariableRefusal(env), null, JSON.stringify(env))
})

test('each of gcx\'s runtime overrides set is refused in one line naming each set, never its value; unset or empty, none is', () => {
  // the table of gcx 1.9.1's own setup guide (gcx agent skills get setup-gcx, Path C), in its order
  assert.deepEqual(GRAFANA_OVERRIDES, [
    'GRAFANA_SERVER', 'GRAFANA_TOKEN', 'GRAFANA_USER', 'GRAFANA_PASSWORD', 'GRAFANA_ORG_ID', 'GRAFANA_STACK_ID', 'GRAFANA_PROXY_ENDPOINT',
    'GRAFANA_TLS_CERT_FILE', 'GRAFANA_TLS_KEY_FILE', 'GRAFANA_TLS_CA_FILE',
    'GRAFANA_CLOUD_TOKEN', 'GRAFANA_CLOUD_API_URL', 'GRAFANA_CLOUD_OAUTH_URL', 'GRAFANA_CLOUD_STACK',
  ])
  const same = 'cloud learn and the gcx line cloud files prints both read the same context'
  // one
  for (const k of GRAFANA_OVERRIDES) assert.equal(gcxVariableRefusal({ [k]: 'made-up-value' }), `${k} is set: unset it (unset ${k}) and run this again, so ${same}; nothing written`, k)
  // several, in the list's order whatever the environment's
  assert.equal(gcxVariableRefusal({ GRAFANA_STACK_ID: '4', GRAFANA_TOKEN: 'glsa_spec_MADEUP_not_a_token', GRAFANA_SERVER: 'http://127.0.0.1:1' }),
    `GRAFANA_SERVER, GRAFANA_TOKEN and GRAFANA_STACK_ID are set: unset them (unset GRAFANA_SERVER GRAFANA_TOKEN GRAFANA_STACK_ID) and run this again, so ${same}; nothing written`)
  const all = Object.fromEntries(GRAFANA_OVERRIDES.map(k => [k, 'glsa_spec_MADEUP_not_a_token']))
  const line = gcxVariableRefusal(all)
  assert.ok(line.startsWith(`${GRAFANA_OVERRIDES.slice(0, -1).join(', ')} and GRAFANA_CLOUD_STACK are set: unset them (unset ${GRAFANA_OVERRIDES.join(' ')}) and run`), line)
  assert.ok(!line.includes('MADEUP'), line)
  // with the GCX_ variables, each kind's reason
  assert.equal(gcxVariableRefusal({ GCX_CONFIG: '/e.yaml', GRAFANA_ORG_ID: '2' }), "GCX_CONFIG and GRAFANA_ORG_ID are set: unset them (unset GCX_CONFIG GRAFANA_ORG_ID) and run this again, so cloud learn and the gcx line cloud files prints both read gcx's default config and the same context; nothing written")
  assert.equal(gcxVariableRefusal({ GCX_CONTEXT: 'other', GRAFANA_USER: 'u' }), `GCX_CONTEXT and GRAFANA_USER are set: unset them (unset GCX_CONTEXT GRAFANA_USER) and run this again, so ${same}, and gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's; nothing written`)
  // empty taken as unset; a GRAFANA_ name the guide does not give is not refused
  assert.equal(gcxVariableRefusal(Object.fromEntries(GRAFANA_OVERRIDES.map(k => [k, '']))), null)
  assert.equal(gcxVariableRefusal({ GRAFANA_URL: 'http://127.0.0.1:1', GRAFANA_TLS_INSECURE: '1' }), null)
})

test('SKYGGN_GRAFANA_GCX_SECONDS: unset or empty is 60, a whole number from 1 to 3600 is taken, anything else is refused in one line', () => {
  for (const [text, seconds] of [[undefined, 60], ['', 60], ['1', 1], ['3600', 3600], ['007', 7], ['60', 60]]) assert.deepEqual(gcxSecondsOf(text), { seconds }, JSON.stringify(text))
  for (const text of ['0', '3601', '1.5', '60s', '-1', ' 5', '1e3', 'sixty', '\u001b']) {
    assert.deepEqual(gcxSecondsOf(text), { wrong: `SKYGGN_GRAFANA_GCX_SECONDS must be a whole number from 1 to 3600, not "${text.replace('\u001b', '?')}"` }, JSON.stringify(text))
  }
})

// --- the command, with a fake gcx ---

// A folder holding a fake gcx and what it answers: `mode` is ok, fail or hang; `listing` what ok prints.
function fakeGcx(dir, mode, listing = ONE) {
  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'gcx'), `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const here = ${JSON.stringify(bin)}
appendFileSync(join(here, 'calls.jsonl'), JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: process.env, pid: process.pid, local: existsSync('.gcx.yaml') }) + '\\n')
process.stderr.write('{"class":"hint","summary":"a hint line, as gcx writes one for an agent"}\\n')
const mode = readFileSync(join(here, 'mode'), 'utf8').trim()
if (mode === 'fail') { process.stderr.write('Error: Authentication failed (made up)\\n'); process.exit(3) }
// never answers, and ends by itself after a minute, so a run that fails leaves none behind for long
if (mode === 'hang') setTimeout(() => {}, 60000)
else if (mode === 'hang-child') {
  // a child of its own in gcx's group, which never answers either
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  setTimeout(() => {}, 60000)
}
else if (mode === 'big') process.stdout.write(Buffer.alloc(17 * 1024 * 1024, 32))
else process.stdout.write(readFileSync(join(here, 'listing.json')))
`)
  chmodSync(join(bin, 'gcx'), 0o755)
  writeFileSync(join(bin, 'mode'), mode)
  writeFileSync(join(bin, 'listing.json'), `${JSON.stringify(listing, null, 2)}\n`)
  return bin
}
const callsOf = bin => (existsSync(join(bin, 'calls.jsonl')) ? readFileSync(join(bin, 'calls.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [])

// A scratch person: their config and cache folders, a home, a folder standing for the repository
// they run the command from (with a .gcx.yaml of its own), and a parent environment that holds
// what must never reach gcx. A gcx that never answers has 3 s; one meant to answer, with its answer or
// its failure, has 30 s and ends as soon as it answers.
function person(mode, listing) {
  const dir = scratch()
  const bin = fakeGcx(dir, mode, listing)
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  writeFileSync(join(repo, '.gcx.yaml'), 'version: 1\n')
  const env = {
    PATH: `${bin}:/usr/bin:/bin`, HOME: join(dir, 'home'), XDG_CONFIG_HOME: join(dir, 'xdg'), SHELL: '/bin/sh',
    SKYGGN_GRAFANA_CONFIG: join(dir, 'cfg', 'grafana.json'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache', 'grafana'), SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'),
    SKYGGN_GRAFANA_OFFSET: '31000', SKYGGN_GRAFANA_GCX_SECONDS: mode.startsWith('hang') ? '3' : '30',
    GRAFANA_URL: 'http://127.0.0.1:1', GCX_TELEMETRY: 'enabled', GCX_AGENT_MODE: 'true', CLAUDECODE: '1', TMPDIR: join(dir, 'tmp'),
  }
  mkdirSync(env.TMPDIR)
  return { dir, bin, repo, env, tmp: env.TMPDIR, target: join(dir, 'cfg', 'targets', 'probe.json'), push: join(dir, 'cache', 'push', 'probe') }
}
// Nothing written: no target file, no cache folder (the push folder is cloud files' alone), and the
// folder gcx ran in taken away.
const nothingWritten = (p, what) => {
  assert.deepEqual(filesUnder(join(p.dir, 'cfg')), [], what)
  assert.ok(!existsSync(join(p.dir, 'cfg', 'targets')), `${what}: targets/ made`)
  assert.ok(!existsSync(join(p.dir, 'cache')), `${what}: the cache folder made`)
  assert.deepEqual(readdirSync(p.tmp), [], `${what}: gcx's folder left`)
}

// The command with its stdin a pipe that is closed: no terminal.
function piped(p, args) {
  return new Promise(done => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: p.repo, env: p.env })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
    child.stdin.end()
  })
}

// The command at a terminal (script(1)). `steps` are [what the screen shows next, what is typed],
// each typed once its pattern shows after the last one. Ends with the command's exit code.
function atTerminal(p, args, steps = [], shape = c => `exec ${c}`) {
  return new Promise(done => {
    const command = shape([process.execPath, CLI, ...args].map(a => `'${a}'`).join(' '))
    const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { cwd: p.repo, env: p.env })
    let out = ''
    let from = 0
    let step = 0
    const started = Date.now()
    child.stdout.on('data', d => {
      out += d.toString().replace(/\r/g, '')
      while (step < steps.length) {
        const m = steps[step][0].exec(out.slice(from))
        if (!m) break
        from += m.index + m[0].length
        child.stdin.write(steps[step][1])
        step += 1
      }
    })
    const limit = setTimeout(() => child.kill('SIGKILL'), 20000)
    child.on('close', code => { clearTimeout(limit); done({ code, out, steps: step, ms: Date.now() - started }) })
  })
}
const filesUnder = dir => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)])) : [])
const modeOf = path => (statSync(path).mode & 0o777).toString(8)
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
// whether a process is gone: ended, or a zombie no one has reaped yet; waits up to two seconds
async function gone(pid) {
  for (let i = 0; i < 40; i++) {
    let state = ''
    try { state = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '')[0] } catch {}
    if (!alive(pid) || state === 'Z') return true
    await new Promise(r => setTimeout(r, 50))
  }
  return false
}
// the processes still running the fake gcx of a folder
const fakesRunning = bin => readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => { try { return readFileSync(`/proc/${d}/cmdline`, 'utf8').includes(join(bin, 'gcx')) } catch { return false } })

test('not a terminal: cloud learn refuses at once, with gcx that answers, fails or never answers, never runs it, and writes nothing', async () => {
  for (const mode of ['ok', 'fail', 'hang']) {
    for (const listing of [ONE, SEVERAL, EMPTY]) {
      const p = person(mode, listing)
      try {
        const r = await piped(p, ['cloud', 'learn', 'probe'])
        assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', 'no terminal to ask on: run node scripts/grafana.mjs cloud learn probe in your own terminal; nothing written'], mode)
        assert.deepEqual(callsOf(p.bin), [], mode)
        nothingWritten(p, mode)
      } finally {
        rmSync(p.dir, { recursive: true, force: true })
      }
    }
  }
})

test('one terminal is not enough: with stdin a pipe and stdout a terminal, or stdout a pipe and stdin a terminal, cloud learn refuses, never runs gcx, and writes nothing', { skip: noScript }, async () => {
  for (const [what, shape] of [
    ['stdin a pipe', c => `printf '\\ny\\n' | ${c}`],
    ['stdout a pipe', c => `${c} | cat`],
  ]) {
    const p = person('ok', ONE)
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [], shape)
      assert.ok(r.out.includes('no terminal to ask on: run node scripts/grafana.mjs cloud learn probe in your own terminal; nothing written\n'), `${what}: ${r.out}`)
      assert.deepEqual(callsOf(p.bin), [], what)
      nothingWritten(p, what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // valid: both a terminal, the same command runs gcx
  const p = person('ok', ONE)
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/\[y\/N\] $/, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(callsOf(p.bin).length, 1)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, one source of each type and a yes: the uids alone are kept, 600 in a folder made 700 under the config\'s folder; gcx ran in a folder of its own, taken away after, with the allow-list alone, saw no .gcx.yaml, and its stderr was not read', { skip: noScript }, async () => {
  const p = person('ok', ONE)
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/keep these for context probe in .*\? \[y\/N\] $/, 'yes\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes('Metrics (prometheus): Target Prometheus A (uid target-prom-a), the stack\'s default, the only one\n'), r.out)
    assert.ok(r.out.includes('Logs (loki): Target Loki A (uid target-logs-a), the only one\n'), r.out)
    assert.ok(r.out.includes(`kept in ${p.target}, readable by you alone (mode 600): node scripts/grafana.mjs cloud files probe writes the dashboards for it\n`), r.out)
    // the wait gcx has, said
    assert.ok(r.out.includes('asking gcx for the data sources of context probe (it has 30 s to answer)\n'), r.out)
    assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), { metrics: { uid: 'target-prom-a' }, logs: { uid: 'target-logs-a' }, traces: { uid: 'target-traces-a' } })
    assert.equal(modeOf(p.target), '600')
    assert.equal(modeOf(dirname(p.target)), '700')
    // the target file holds no name
    for (const s of ONE.datasources) assert.ok(!readFileSync(p.target, 'utf8').includes(s.name), s.name)
    const calls = callsOf(p.bin)
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].argv, ['--context=probe', 'datasources', 'list', '-o', 'json'])
    // a folder made for the run under the temporary folder, not the repository's, and not the push folder
    assert.equal(dirname(calls[0].cwd), p.tmp)
    assert.match(calls[0].cwd.slice(p.tmp.length + 1), /^skyggn-gcx-\w{6}$/)
    assert.ok(!calls[0].cwd.startsWith(ROOT) && calls[0].cwd !== p.repo)
    assert.equal(calls[0].local, false)
    assert.deepEqual(calls[0].env, { PATH: p.env.PATH, HOME: p.env.HOME, XDG_CONFIG_HOME: p.env.XDG_CONFIG_HOME, GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
    // nothing else was written: the target file alone; no cache folder, and gcx's folder taken away
    assert.deepEqual(filesUnder(join(p.dir, 'cfg')), [p.target])
    assert.ok(!existsSync(join(p.dir, 'cache')))
    assert.deepEqual(readdirSync(p.tmp), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, several sources: the likely one is offered first and Enter takes it, a number takes another, and the default is marked', { skip: noScript }, async () => {
  const p = person('ok', SEVERAL)
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/Metrics: which\? \(Enter takes 1\) $/, '\n'], [/Logs: which\? \(Enter takes 1\) $/, '2\n'], [/\[y\/N\] $/, 'y\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes([
      'Metrics (prometheus), 4 data sources:',
      '  1. grafanacloud-madeupstack-prom (uid grafanacloud-madeupstack-prom)',
      '  2. Target Prometheus B (uid target-prom-b), the stack\'s default',
      '  3. grafanacloud-usage (uid grafanacloud-usage)',
      '  4. grafanacloud-ml-metrics (uid grafanacloud-ml-metrics)',
    ].join('\n')), r.out)
    assert.ok(r.out.includes('Traces (tempo): grafanacloud-madeupstack-traces (uid grafanacloud-traces), the only one\n'), r.out)
    assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), { metrics: { uid: 'grafanacloud-madeupstack-prom' }, logs: { uid: 'grafanacloud-madeupstack-alert-state-history' }, traces: { uid: 'grafanacloud-traces' } })
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, a control character in a source\'s name or uid is shown as ?', { skip: noScript }, async () => {
  const p = person('ok', { datasources: [source('target-prom-\u0007a', 'Target\u001b[2JPrometheus', 'prometheus'), ...ONE.datasources.filter(s => s.type !== 'prometheus')] })
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/\[y\/N\] $/, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes('Metrics (prometheus): Target?[2JPrometheus (uid target-prom-?a), the only one\n'), r.out)
    assert.ok(!r.out.includes('\u001b') && !r.out.includes('\u0007'))
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, nothing is written without a typed yes: no, Enter, Ctrl-C at either question, and a number that is none', { skip: noScript }, async () => {
  const cases = [
    ['no at the end', ONE, [[/\[y\/N\] $/, 'no\n']], 0, /\nnothing written\n/],
    ['Enter at the end', ONE, [[/\[y\/N\] $/, '\n']], 0, /\nnothing written\n/],
    ['Ctrl-C at the end', ONE, [[/\[y\/N\] $/, '\u0003']], 1, /nothing written\n/],
    ['Ctrl-C at a pick', SEVERAL, [[/Metrics: which\? \(Enter takes 1\) $/, '\u0003']], 1, /nothing written\n/],
    ['a number that is none', SEVERAL, [[/Metrics: which\? \(Enter takes 1\) $/, '5\n']], 1, /"5" is none of 1 to 4: nothing written\n/],
    ['words for a number', SEVERAL, [[/Metrics: which\? \(Enter takes 1\) $/, 'the first\n']], 1, /"the first" is none of 1 to 4: nothing written\n/],
  ]
  for (const [what, listing, steps, code, line] of cases) {
    const p = person('ok', listing)
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'], steps)
      assert.equal(r.steps, steps.length, `${what}: ${r.out}`)
      assert.equal(r.code, code, `${what}: ${r.out}`)
      assert.match(r.out, line, what)
      assert.ok(!existsSync(p.target), what)
      nothingWritten(p, what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('at a terminal, a stack with no source of a type is refused, naming it, and nothing is written', { skip: noScript }, async () => {
  for (const [listing, line] of [
    [EMPTY, 'context probe lists no prometheus data source (the Metrics picker\'s) and no loki data source (the Logs picker\'s) and no tempo data source (the Traces picker\'s): nothing written'],
    [NO_TEMPO, 'context probe lists no tempo data source (the Traces picker\'s): nothing written'],
  ]) {
    const p = person('ok', listing)
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes(`${line}\n`), r.out)
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('at a terminal, gcx that fails, never answers, is interrupted, answers no list or is missing: one line each, nothing written, and gcx is not left running', { skip: noScript }, async () => {
  for (const listing of [ONE, SEVERAL, EMPTY]) {
    const fails = person('fail', listing)
    try {
      const r = await atTerminal(fails, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes('Error: Authentication failed (made up)\n'), 'gcx\'s own words reach the terminal')
      assert.ok(r.out.includes('gcx did not list the data sources of context probe (exit 3): nothing written; its own words, if it said any, are above\n'), r.out)
      nothingWritten(fails, 'fails')
    } finally {
      rmSync(fails.dir, { recursive: true, force: true })
    }
    const hangs = person('hang', listing)
    try {
      const r = await atTerminal(hangs, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes('gcx did not answer in 3 s: nothing written (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)\n'), r.out)
      assert.ok(r.ms < 13000, `${r.ms} ms`)
      nothingWritten(hangs, 'hangs')
      assert.equal(alive(callsOf(hangs.bin)[0].pid), false, 'the gcx that never answered is killed')
      assert.deepEqual(fakesRunning(hangs.bin), [])
    } finally {
      rmSync(hangs.dir, { recursive: true, force: true })
    }
  }
  // Ctrl-C while gcx has not answered, with a time limit far off
  const ctrlC = person('hang')
  ctrlC.env.SKYGGN_GRAFANA_GCX_SECONDS = '60'
  try {
    // typed once gcx runs: its hint line on stderr reaches the terminal
    const r = await atTerminal(ctrlC, ['cloud', 'learn', 'probe'], [[/asking gcx for the data sources of context probe \(it has 60 s to answer\)\n[^]*"a hint line, as gcx writes one for an agent"\}\n/, '\u0003']])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('nothing written\n'), r.out)
    assert.ok(r.ms < 10000, `${r.ms} ms`)
    nothingWritten(ctrlC, 'Ctrl-C')
    assert.equal(alive(callsOf(ctrlC.bin)[0].pid), false, 'the interrupted gcx is killed')
    assert.deepEqual(fakesRunning(ctrlC.bin), [])
  } finally {
    rmSync(ctrlC.dir, { recursive: true, force: true })
  }
  // an answer past 16 MB, cut off and the group killed
  const big = person('big')
  try {
    const r = await atTerminal(big, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx answered more than a list of data sources: nothing written\n'), r.out)
    nothingWritten(big, 'big')
    assert.deepEqual(fakesRunning(big.bin), [])
  } finally {
    rmSync(big.dir, { recursive: true, force: true })
  }
  // an answer that is no list, and no gcx on the PATH
  const junk = person('ok')
  writeFileSync(join(junk.bin, 'listing.json'), 'Error: not JSON\n')
  try {
    const r = await atTerminal(junk, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx did not answer with a list of data sources: nothing written\n'), r.out)
    nothingWritten(junk, 'junk')
  } finally {
    rmSync(junk.dir, { recursive: true, force: true })
  }
  const none = person('ok')
  none.env.PATH = join(none.dir, 'empty')
  try {
    const r = await atTerminal(none, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx is not on the PATH: install it as Grafana\'s docs say; nothing written\n'), r.out)
    nothingWritten(none, 'no gcx')
  } finally {
    rmSync(none.dir, { recursive: true, force: true })
  }
})

test('at a terminal, a gcx that never answers and has started a child of its own: the time limit kills gcx\'s whole process group, the child too', { skip: noScript }, async () => {
  const p = person('hang-child')
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx did not answer in 3 s: nothing written (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)\n'), r.out)
    const children = readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number)
    assert.equal(children.length, 1)
    assert.ok(await gone(callsOf(p.bin)[0].pid), 'gcx is killed')
    assert.ok(await gone(children[0]), 'the child gcx started is killed with it')
    nothingWritten(p, 'hang-child')
  } finally {
    for (const pid of existsSync(join(p.bin, 'children')) ? readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, SKYGGN_GRAFANA_GCX_SECONDS out of bounds or not a whole number is refused before gcx runs; unset, gcx has 60 s', { skip: noScript }, async () => {
  for (const text of ['0', '3601', '1.5', '60s']) {
    const p = person('ok', ONE)
    p.env.SKYGGN_GRAFANA_GCX_SECONDS = text
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes(`SKYGGN_GRAFANA_GCX_SECONDS must be a whole number from 1 to 3600, not "${text}": nothing written\n`), `${text}: ${r.out}`)
      assert.deepEqual(callsOf(p.bin), [], text)
      nothingWritten(p, text)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // unset, and empty, gcx has 60 seconds; 3600 is taken
  for (const [text, said] of [[undefined, 60], ['', 60], ['3600', 3600]]) {
    const p = person('ok', ONE)
    if (text === undefined) delete p.env.SKYGGN_GRAFANA_GCX_SECONDS
    else p.env.SKYGGN_GRAFANA_GCX_SECONDS = text
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/\[y\/N\] $/, 'n\n']])
      assert.equal(r.code, 0, r.out)
      assert.ok(r.out.includes(`asking gcx for the data sources of context probe (it has ${said} s to answer)\n`), `${text}: ${r.out}`)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('at a terminal, a target file that cannot be written leaves nothing: the folders its write made are taken away', { skip: noScript }, async () => {
  // a context name so long that the target file's temporary name is past the 255 bytes a file name may hold
  const long = `p${'x'.repeat(249)}`
  const p = person('ok', ONE)
  try {
    const r = await atTerminal(p, ['cloud', 'learn', long], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(r.code, 1, r.out)
    assert.match(r.out, /could not write .*\.json \(ENAMETOOLONG\): nothing written\n/)
    nothingWritten(p, 'too long')
    // valid: the config's folder there before the write is kept, and only targets/ goes
    mkdirSync(join(p.dir, 'cfg'))
    const again = await atTerminal(p, ['cloud', 'learn', long], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(again.code, 1, again.out)
    assert.deepEqual(readdirSync(join(p.dir, 'cfg')), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, a TMPDIR that names a file: cloud learn says it could not make gcx\'s folder, exits 1, never runs gcx, and writes nothing', { skip: noScript }, async () => {
  const p = person('ok', ONE)
  try {
    const file = join(p.dir, 'not-a-folder')
    writeFileSync(file, 'a file\n')
    p.env.TMPDIR = file
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`could not make a folder for gcx to run in under ${file} (ENOTDIR): nothing written\n`), r.out)
    assert.deepEqual(callsOf(p.bin), [])
    nothingWritten(p, 'TMPDIR a file')
    assert.equal(readFileSync(file, 'utf8'), 'a file\n')
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

// A target file written as learn writes it.
function learned(p, target = TARGET) {
  mkdirSync(dirname(p.target), { recursive: true, mode: 0o700 })
  writeFileSync(p.target, `${JSON.stringify(target, null, 2)}\n`, { mode: 0o600 })
}

test('cloud files writes the Folder and the dashboards, each picker set from the target file, into the push folder over its own older copies, prints no uid or name, and never runs gcx', async () => {
  for (const mode of ['ok', 'fail', 'hang']) {
    const p = person(mode, SEVERAL)
    const target = { metrics: { uid: 'grafanacloud-madeupstack-prom' }, logs: { uid: 'grafanacloud-logs' }, traces: { uid: 'grafanacloud-traces' } }
    try {
      // a name beside a uid, which learn never writes, is not printed either
      learned(p, { ...target, logs: { uid: 'grafanacloud-logs', name: 'grafanacloud-madeupstack-logs' } })
      // an older push of its own
      mkdirSync(p.push, { recursive: true })
      writeFileSync(join(p.push, 'session.json'), 'an older push\n')
      const r = await piped(p, ['cloud', 'files', 'probe'])
      assert.equal(r.code, 0, r.err)
      assert.equal(r.out, [
        `wrote ${p.push}: the Folder and 4 dashboards, each prometheus, loki and tempo picker set to the source cloud learn kept for context probe`,
        'push it with gcx:',
        `  GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p ${p.push} --omit-manager-fields`,
        '',
      ].join('\n'))
      assert.equal(r.err, '')
      // no uid and no name of the stack's sources in what it printed
      for (const s of SEVERAL.datasources) for (const v of [s.uid, s.name]) assert.ok(!r.out.includes(v), `${mode}: ${v} printed`)
      assert.deepEqual(callsOf(p.bin), [], `${mode}: gcx ran`)
      assert.deepEqual(readdirSync(p.push).sort(), ['overview.json', 'session.json', 'skyggn.json', 'start.json', 'usage.json'])
      const written = ['skyggn.json', 'overview.json', 'session.json', 'start.json', 'usage.json'].map(file => ({ file, resource: JSON.parse(readFileSync(join(p.push, file), 'utf8')) }))
      assert.deepEqual(written, manifestsFor(COMMITTED(), target))
      for (const f of written) assert.equal(modeOf(join(p.push, f.file)), '600')
      // the committed files are as they were
      assert.deepEqual(currents(COMMITTED()).flatMap(([, ps]) => ps.map(([, c]) => c.value)), Array(9).fill(''))
      // run again over its own files, the same
      const again = await piped(p, ['cloud', 'files', 'probe'])
      assert.deepEqual([again.code, again.out], [0, r.out])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud files refuses a push folder holding anything it does not write: a dashboard left from an older push, a file of the person\'s, a folder; each named, and nothing written', async () => {
  const p = person('ok')
  try {
    learned(p)
    mkdirSync(p.push, { recursive: true })
    writeFileSync(join(p.push, 'session.json'), 'an older push\n')
    const line = list => `${p.push} holds ${list}, which cloud files does not write, and the gcx line pushes the whole folder: remove ${list.includes(',') ? 'them' : 'it'}, then run node scripts/grafana.mjs cloud files probe again; nothing written`
    for (const [stray, list] of [
      [['retired.json'], 'retired.json'],
      [['notes.txt'], 'notes.txt'],
      [['retired.json', 'notes.txt'], 'notes.txt, retired.json'],
      [['old/'], 'old'],
    ]) {
      for (const s of stray) if (s.endsWith('/')) mkdirSync(join(p.push, s)); else writeFileSync(join(p.push, s), s === 'retired.json' ? `${JSON.stringify({ apiVersion: 'dashboard.grafana.app/v2', kind: 'Dashboard', metadata: { name: 'skyggn-retired' }, spec: {} })}\n` : 'theirs\n')
      const r = await piped(p, ['cloud', 'files', 'probe'])
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', line(list)], list)
      // nothing written: the older copy and the stray files as they were
      assert.equal(readFileSync(join(p.push, 'session.json'), 'utf8'), 'an older push\n', list)
      assert.deepEqual(readdirSync(p.push).sort(), ['session.json', ...stray.map(s => s.replace('/', ''))].sort(), list)
      for (const s of stray) rmSync(join(p.push, s), { recursive: true, force: true })
    }
    // valid: the strays removed, it writes
    const r = await piped(p, ['cloud', 'files', 'probe'])
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(callsOf(p.bin), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
  assert.deepEqual(strayFiles(['b.json', 'skyggn.json', 'a.txt'], ['skyggn.json']), ['a.txt', 'b.json'])
  assert.deepEqual(strayFiles(['skyggn.json'], ['skyggn.json', 'start.json']), [])
})

test('every name cloud files writes, each dashboard\'s and the Folder\'s and the Folder each dashboard is filed in, is 1 to 40 characters, as Grafana takes a name', () => {
  const written = manifestsFor(COMMITTED(), TARGET)
  const names = written.flatMap(({ file, resource }) => [[`${file} metadata.name`, resource.metadata?.name], ...(resource.kind === 'Dashboard' ? [[`${file} grafana.app/folder`, resource.metadata?.annotations?.['grafana.app/folder']]] : [])])
  assert.equal(names.length, 9)
  // counted in bytes: as many as the characters of a name of ASCII alone, more for any other
  const wrong = list => list.filter(([, n]) => typeof n !== 'string' || n === '' || Buffer.byteLength(n) > 40).map(([at, n]) => `${at} ${JSON.stringify(n)}`)
  assert.deepEqual(wrong(names), [])
  // planted: 41 characters; 39 and a two-byte letter; none
  assert.deepEqual(wrong([['x', 's'.repeat(41)]]), [`x "${'s'.repeat(41)}"`])
  assert.equal(wrong([['x', `${'s'.repeat(39)}é`]]).length, 1)
  assert.equal(wrong([['x', undefined]]).length, 1)
  // valid: 40
  assert.deepEqual(wrong([['x', 's'.repeat(40)]]), [])
})

test('cloud files refuses a target file that is missing or cannot set the pickers, and writes nothing', async () => {
  const p = person('ok')
  try {
    let r = await piped(p, ['cloud', 'files', 'probe'])
    assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `no target file for context probe at ${p.target}: node scripts/grafana.mjs cloud learn probe writes it`])
    assert.ok(!existsSync(join(p.dir, 'cache')))
    learned(p, { metrics: { uid: 'u-m' }, logs: { uid: 'u-l' } })
    r = await piped(p, ['cloud', 'files', 'probe'])
    assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `${p.target} has no traces picker: cloud learn writes it again`])
    learned(p, { metrics: { uid: 42 }, logs: { uid: 'u-l' }, traces: { uid: 'u-t' } })
    r = await piped(p, ['cloud', 'files', 'probe'])
    assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `${p.target}'s metrics uid is not a string with something in it: cloud learn writes it again`])
    assert.ok(!existsSync(join(p.dir, 'cache')))
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('the help names cloud, learn and files, and what each does', () => {
  const r = spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.ok(r.stdout.includes([
    '  cloud         the dashboards for a Grafana Cloud stack, pushed with gcx, each picker set to a data source of that stack',
    '                  learn <context>  in your own terminal: lists the stack\'s data sources through gcx\'s context, keeps your picks',
    '                  files <context>  writes the dashboards with those picks into a folder of its own, prints the gcx line that pushes it',
    '  help ',
  ].join('\n')), r.stdout)
})

test('cloud takes learn or files and one context name, no flag, and refuses a name that could name a file elsewhere', async () => {
  const p = person('ok')
  try {
    const cases = [
      [['cloud'], 'cloud takes learn <context> or files <context>: node scripts/grafana.mjs help'],
      [['cloud', 'push', 'probe'], 'cloud takes learn <context> or files <context>: node scripts/grafana.mjs help'],
      [['cloud', 'learn'], 'no context named: node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config'],
      [['cloud', 'files', 'probe', 'extra'], 'unexpected extra after cloud files <context>'],
      [['cloud', 'files', 'probe', '--yes'], '--yes is not for cloud: node scripts/grafana.mjs cloud learn <context>, or cloud files <context>'],
      [['cloud', 'learn', '../probe'], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config)'],
      [['cloud', 'files', 'a\\b'], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config)'],
      [['cloud', 'files', '..'], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config)'],
      [['cloud', 'files', '.'], 'a context name of dots alone is refused: it names a folder (node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config)'],
      [['cloud', 'learn', '.'], 'a context name of dots alone is refused: it names a folder (node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config)'],
    ]
    for (const [args, line] of cases) {
      const r = await piped(p, args)
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', line], args.join(' '))
    }
    assert.deepEqual(callsOf(p.bin), [])
    assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')))
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud learn and cloud files refuse while GCX_CONFIG, GCX_CONTEXT or one of gcx\'s runtime overrides is set, before a terminal or the target file is looked at, and run gcx for neither', async () => {
  const config = "cloud learn and the gcx line cloud files prints both read gcx's default config"
  const context = "gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's"
  const same = 'cloud learn and the gcx line cloud files prints both read the same context'
  for (const [vars, line] of [
    [{ GCX_CONFIG: 'elsewhere.yaml' }, `GCX_CONFIG is set: unset it (unset GCX_CONFIG) and run this again, so ${config}`],
    [{ GCX_CONTEXT: 'other' }, `GCX_CONTEXT is set: unset it (unset GCX_CONTEXT) and run this again, so ${context}`],
    [{ GCX_CONFIG: 'e.yaml', GCX_CONTEXT: 'other' }, `GCX_CONFIG and GCX_CONTEXT are set: unset them (unset GCX_CONFIG GCX_CONTEXT) and run this again, so ${config}, and ${context}`],
    [{ GRAFANA_STACK_ID: '4' }, `GRAFANA_STACK_ID is set: unset it (unset GRAFANA_STACK_ID) and run this again, so ${same}`],
    [{ GRAFANA_SERVER: 'http://127.0.0.1:1', GRAFANA_TOKEN: 'glsa_spec_MADEUP_not_a_token', GRAFANA_CLOUD_STACK: 'probe' }, `GRAFANA_SERVER, GRAFANA_TOKEN and GRAFANA_CLOUD_STACK are set: unset them (unset GRAFANA_SERVER GRAFANA_TOKEN GRAFANA_CLOUD_STACK) and run this again, so ${same}`],
  ]) {
    const p = person('ok')
    try {
      learned(p)
      Object.assign(p.env, vars)
      for (const verb of ['learn', 'files']) {
        const r = await piped(p, ['cloud', verb, 'probe'])
        assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `${line}; nothing written`], `${verb} ${line}`)
      }
      assert.deepEqual(callsOf(p.bin), [])
      assert.ok(!existsSync(join(p.dir, 'cache')))
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // valid: each set empty, cloud files writes
  const p = person('ok')
  try {
    learned(p)
    Object.assign(p.env, { GCX_CONFIG: '', GCX_CONTEXT: '' }, Object.fromEntries(GRAFANA_OVERRIDES.map(k => [k, ''])))
    const r = await piped(p, ['cloud', 'files', 'probe'])
    assert.equal(r.code, 0, r.err)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a context name with a space: every command learn and files print back quotes it, as the push line does', { skip: noScript }, async () => {
  const p = person('ok', ONE)
  const target = join(p.dir, 'cfg', 'targets', 'my stack.json')
  const push = join(p.dir, 'cache', 'push', 'my stack')
  try {
    let r = await piped(p, ['cloud', 'learn', 'my stack'])
    assert.equal(r.err.trim(), "no terminal to ask on: run node scripts/grafana.mjs cloud learn 'my stack' in your own terminal; nothing written")
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.err.trim(), `no target file for context my stack at ${target}: node scripts/grafana.mjs cloud learn 'my stack' writes it`)
    const t = await atTerminal(p, ['cloud', 'learn', 'my stack'], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(t.code, 0, t.out)
    assert.ok(t.out.includes(`kept in ${target}, readable by you alone (mode 600): node scripts/grafana.mjs cloud files 'my stack' writes the dashboards for it\n`), t.out)
    assert.deepEqual(callsOf(p.bin)[0].argv, ['--context=my stack', 'datasources', 'list', '-o', 'json'])
    mkdirSync(push, { recursive: true })
    writeFileSync(join(push, 'notes.txt'), 'theirs\n')
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.err.trim(), `${push} holds notes.txt, which cloud files does not write, and the gcx line pushes the whole folder: remove it, then run node scripts/grafana.mjs cloud files 'my stack' again; nothing written`)
    rmSync(join(push, 'notes.txt'))
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.code, 0, r.err)
    assert.ok(r.out.endsWith(`  GCX_NO_UPDATE_NOTIFIER=1 gcx '--context=my stack' resources push -p '${push}' --omit-manager-fields\n`), r.out)
    // each printed command, run as printed by a shell, gives the command the one name
    for (const line of [`node scripts/grafana.mjs cloud learn 'my stack'`, `node scripts/grafana.mjs cloud files 'my stack'`]) {
      const words = spawnSync('/bin/sh', ['-c', `printf '%s\\n' ${line.replace('node scripts/grafana.mjs ', '')}`], { encoding: 'utf8' }).stdout.trim().split('\n')
      assert.deepEqual(words.slice(2), ['my stack'], line)
    }
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})
