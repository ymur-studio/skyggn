// `node scripts/grafana.mjs cloud push [<context>]`, `cloud learn <context>` and `cloud files
// <context>`: the dashboards for a Grafana Cloud stack, pushed with gcx. The pure part
// (scripts/lib/grafana-cloud.mjs) is driven with gcx's own answers, copied from a real gcx 1.9.1
// against a scratch Grafana 13.3.1 with made-up names and uids, the empty answer included. The
// command runs with a fake gcx on the PATH, which writes down what it was given (its arguments,
// folder and whole environment, and the files of the folder it is to check or push), writes a hint
// line to stderr as gcx does for an agent, and answers, fails or never answers (alone, or with a
// child of its own, in its group or out of it), late, or after removing itself, as its folder says,
// for each of its calls: the contexts, the stack's health, the data sources, the check and the push;
// and, for the guided sign-in, gcx's config held as an object it answers its view, its files, its
// two keys and its own sign-in from; at a terminal through script(1). Nothing here reaches a network
// or a real gcx: every call's PATH names the fake's folder before the system's alone. A Ctrl-C typed
// between two of push's steps, when neither a question nor gcx is waiting, cannot be timed from
// here: that gcx is then never started is held by runGcx run directly.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  BROWSER_WAITS, GCX_SET, GCX_VARIABLES, GRAFANA_OVERRIDES, GRANT, PASSED, PICKERS, SET_ARGS, SIGN_IN_PASSED, SIGN_IN_TIMES, STOP_WAITS, TOKEN_CONTEXT, TOKEN_REFUSAL, byHand, cloudCommand, cloudTokenRefusal,
  contextRefusal, contextsArgs, filesWhy, gcxArgs, gcxEnv, gcxLeftovers, gcxLine, gcxSecondsOf, gcxUserFiles, gcxVariableRefusal, healthArgs, heldIn, keptListed, likely, loginArgs, majorOf, manifestsFor,
  pathArgs, pickContext, pickSources, plain, pushArgs, pushCount, pushFolder, pushQuestion, pushRows, runGcx, sameServer, shellArg, shownServer, signInEnv, signInWay, stackAddress, stacksOf, stopWaits,
  strayFiles, targetFile, targetOf, targetWrong, tokenShaped, validateArgs, viewArgs,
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
// the annotation that asks Grafana for the default rights, by file, and what each of the five copies holds
const grants = files => files.map(({ file, resource }) => [file, resource.metadata?.annotations?.[GRANT]])
const FIVE_GRANTED = ['skyggn.json', 'overview.json', 'session.json', 'start.json', 'usage.json'].map(file => [file, 'default'])
// every picker's `current` of a set of files, by file
const currents = files => files.map(({ file, resource }) => [file, (resource.spec?.variables ?? []).filter(v => v.kind === 'DatasourceVariable').map(v => [v.spec.name, v.spec.current])])

test('manifestsFor changes nothing but each picker\'s current, which it sets to the target\'s uid with no text, and the annotation that asks Grafana for the default rights, on every copy', () => {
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
  // each of the five copies asks for the default rights, beside its own annotations; no committed file does
  assert.equal(GRANT, 'grafana.app/grant-permissions')
  assert.deepEqual(grants(out), FIVE_GRANTED)
  assert.deepEqual(grants(before), [['skyggn.json', undefined], ['overview.json', undefined], ['session.json', undefined], ['start.json', undefined], ['usage.json', undefined]])
  assert.deepEqual(out.slice(1).map(f => f.resource.metadata.annotations['grafana.app/folder']), Array(4).fill('skyggn'))
  // with each current put back and the annotation taken off, every file is the committed one, key for key
  const back = structuredClone(out)
  for (const { resource } of back) {
    for (const v of resource.spec?.variables ?? []) if (v.kind === 'DatasourceVariable') v.spec.current = { text: '', value: '' }
    delete resource.metadata.annotations[GRANT]
    if (!Object.keys(resource.metadata.annotations).length) delete resource.metadata.annotations
  }
  assert.deepEqual(back, before)
  // the Folder and start are copies, the committed ones beside the annotation
  assert.notEqual(out[0].resource, before[0].resource)
  assert.deepEqual(out[0].resource, { ...before[0].resource, metadata: { ...before[0].resource.metadata, annotations: { [GRANT]: 'default' } } })
  assert.deepEqual(out[3].resource, { ...before[3].resource, metadata: { ...before[3].resource.metadata, annotations: { ...before[3].resource.metadata.annotations, [GRANT]: 'default' } } })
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

// What the fake gcx answers when its folder says nothing else: one stack, probe, as gcx 1.9.1 lists
// a context it holds a server for; its view, signed in with a token; Grafana 13.3.1's health; a
// check with no errors; all five pushed.
const STACK = 'https://stack.example.test'
const contexts = list => JSON.stringify({ contexts: list.map(([name, server], i) => ({ current: i === 0, name, ...(server ? { server } : {}) })) })
const TOKEN_VIEW = { version: 1, contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, token: '**REDACTED**', 'auth-method': 'token' } } }, 'current-context': 'probe' }
const FAKE_ANSWERS = {
  contexts: { out: contexts([['probe', STACK]]) },
  view: { out: JSON.stringify(TOKEN_VIEW) },
  path: { out: '[]' },
  health: { out: JSON.stringify({ commit: 'made-up', database: 'ok', version: '13.3.1' }) },
  validate: { out: 'No errors found.\n' },
  push: { out: '5 resources pushed, 0 errors\n' },
}
// What gcx writes as its user file where it finds none, and a fresh gcx's config.
const GCX_FIRST_FILE = 'version: 1\ncontexts:\n  default: {}\ncurrent-context: default\n'
const FRESH = { version: 1, contexts: { default: {} }, 'current-context': 'default' }

// A folder holding a fake gcx and what it answers. It writes down each call: its arguments, folder,
// whole environment, and which of stdin, stdout and stderr is a terminal. Its data source list
// (`datasources list`): `mode` is ok, fail, hang, hang-child or big, `listing` what ok prints. Its
// other calls answer as `answers.json` in the folder says for each (`contexts`, `view`, `path`,
// `set`, `login`, `health`, `validate`, `push`: `{ mode, code, out, err, delay }`), else as a stack
// named probe, at https://stack.example.test, signed in with a token, on Grafana 13.3.1, whose check
// finds no errors and which takes all five; `{ vanish: true }` for a call removes the fake after it,
// and `from: n` keeps an answer to the n-th call of its verb and the later ones.
// Any call's mode may also be fail, hang, hang-child, escape, big, slow-stop (at SIGINT, ends 1 s
// later and writes `stopped`), refresh (the same, 3 s later), stubborn (only SIGKILL ends it),
// stubborn-tmp (the same, after leaving gcx's temporary copy of its config), leader-child (ends at
// SIGINT, leaving a child of its own in its group that does not); each writes the signals it gets to
// `signals`, and `ready` once it waits for them. A call that fails prints, on stderr, a made-up token
// as gcx may print its config's lines. A hint line goes to stderr on every call but the sign-in.
// With `state.json` in the folder, gcx's config as an object: the contexts, the view (each secret
// redacted) and the config files listed come from it, `config set` and `login` write it (through a
// temporary copy beside the user file, then a rename), and a first call makes the user file where
// gcx would. `login` asks as gcx does, on the terminal it is given: the way (3 picks the token), the
// token unseen, and grafana.com (3 skips it, 1 is the browser, 2 a token typed unseen); its
// `answers.json` entry `{ mode, proxy }` picks token, browser, abort, wrong-server, none or fail.
const MADE_UP_TOKEN = 'glsa_spec_MADEUP_not_a_token'
function fakeGcx(dir, mode, listing = ONE) {
  const bin = join(dir, 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'gcx'), `#!${process.execPath}
const { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')
const here = ${JSON.stringify(bin)}
const argv = process.argv.slice(2)
const tty = [0, 1, 2].map(fd => require('node:tty').isatty(fd))
appendFileSync(join(here, 'calls.jsonl'), JSON.stringify({ argv, cwd: process.cwd(), env: process.env, pid: process.pid, ppid: process.ppid, local: existsSync('.gcx.yaml'), tty }) + '\\n')
const has = w => argv.includes(w)
const verb = argv[0] === 'login' ? 'login' : has('config') && has('set') ? 'set' : has('config') && has('view') ? 'view' : has('config') && has('path') ? 'path'
  : has('list-contexts') ? 'contexts' : has('/api/health') ? 'health' : has('validate') ? 'validate' : has('push') ? 'push' : 'list'
if (verb !== 'login') process.stderr.write('{"class":"hint","summary":"a hint line, as gcx writes one for an agent"}\\n')
const asked = existsSync(join(here, 'answers.json')) ? JSON.parse(readFileSync(join(here, 'answers.json'), 'utf8'))[verb] ?? {} : {}
// which call of its verb this is: an answer with \`from\` holds from that call on
const countAt = join(here, 'count-' + verb)
const nth = (existsSync(countAt) ? Number(readFileSync(countAt, 'utf8')) : 0) + 1
writeFileSync(countAt, String(nth))
const told = nth >= (asked.from ?? 1) ? asked : {}
const answer = { ...${JSON.stringify(FAKE_ANSWERS)}[verb], ...told }
if (verb === 'validate' || verb === 'push') {
  const folder = argv[argv.indexOf('-p') + 1]
  appendFileSync(join(here, 'folders.jsonl'), JSON.stringify({ verb, folder, files: existsSync(folder) ? readdirSync(folder).sort() : null }) + '\\n')
}
// gone from the PATH for every call after this one
if (told.vanish) require('node:fs').unlinkSync(join(here, 'gcx'))
// gcx's config, where the folder holds it: its user file in gcx's order, HOME's .config first
const statePath = join(here, 'state.json')
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : undefined
const homeFile = join(process.env.HOME, '.config', 'gcx', 'config.yaml')
const files = [homeFile, ...(process.env.XDG_CONFIG_HOME ? [join(process.env.XDG_CONFIG_HOME, 'gcx', 'config.yaml')] : [])]
const userFile = () => files.find(f => existsSync(f))
if (state && ['contexts', 'view', 'path', 'set', 'login'].includes(verb) && !userFile()) {
  mkdirSync(dirname(homeFile), { recursive: true, mode: 0o755 })
  writeFileSync(homeFile, ${JSON.stringify(GCX_FIRST_FILE)}, { mode: 0o600 })
}
const save = () => {
  const file = userFile() ?? homeFile
  const tmp = join(dirname(file), 'config.yaml-' + process.pid + '.tmp')
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\\n', { mode: 0o600 })
  renameSync(tmp, file)
  writeFileSync(statePath, JSON.stringify(state, null, 2))
}
const noted = sig => appendFileSync(join(here, 'signals'), sig + '\\n')
const ready = () => appendFileSync(join(here, 'ready'), verb + '\\n')
const mode = verb === 'list' ? readFileSync(join(here, 'mode'), 'utf8').trim() : answer.mode ?? (verb === 'login' ? 'token' : 'ok')
if (verb === 'login' && ['token', 'browser', 'abort', 'wrong-server', 'none', 'fail'].includes(mode)) signIn()
else if (mode === 'fail') { process.stderr.write('Error: Authentication failed (made up)\\ntoken: ${MADE_UP_TOKEN}\\n'); process.exit(answer.code ?? 3) }
// never answers, and ends by itself after a minute, so a run that fails leaves none behind for long
else if (mode === 'hang') { setTimeout(() => {}, 60000); ready() }
else if (mode === 'hang-child') {
  // a child of its own in gcx's group, which never answers either
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  setTimeout(() => {}, 60000)
}
else if (mode === 'escape') {
  // a child of its own in a session of its own, outside gcx's group, holding gcx's stdout and stderr
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  setTimeout(() => {}, 60000)
}
else if (mode === 'slow-stop' || mode === 'refresh') {
  // ends a while after a SIGINT, as gcx finishes its write; a SIGTERM ends it at once
  process.on('SIGINT', () => { noted('SIGINT'); setTimeout(() => { writeFileSync(join(here, 'stopped'), verb + '\\n'); process.exit(5) }, mode === 'refresh' ? 3000 : 1000) })
  setTimeout(() => {}, 60000)
  ready()
}
else if (mode === 'stubborn' || mode === 'stubborn-tmp') {
  // a write gcx began, cut short: its temporary copy beside the user file
  if (mode === 'stubborn-tmp') { const at = dirname(userFile() ?? homeFile); mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'config.yaml-123456.tmp'), 'a made-up half-written copy\\n', { mode: 0o600 }) }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => noted(sig))
  setTimeout(() => {}, 60000)
  ready()
}
else if (mode === 'leader-child') {
  // a child of its own in gcx's group that does not end at SIGINT, while gcx does
  const c = require('node:child_process').spawn(process.execPath, ['-e', 'process.on("SIGINT", () => {}); setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  appendFileSync(join(here, 'children'), c.pid + '\\n')
  process.on('SIGINT', () => { noted('SIGINT'); process.exit(5) })
  setTimeout(() => {}, 60000)
  setTimeout(ready, 300)
}
else if (mode === 'big') process.stdout.write(Buffer.alloc(17 * 1024 * 1024, 32))
else if (verb === 'list') process.stdout.write(readFileSync(join(here, 'listing.json')))
else if (verb === 'set') {
  const [key, value] = argv.slice(argv.indexOf('set') + 1)
  if (!(key === 'diagnostics.telemetry' && value === 'disabled') && !(key === 'credentials.keychain' && value === 'off')) { process.stderr.write('Error: invalid path (made up)\\n'); process.exit(2) }
  if (state) {
    const [top, leaf] = key.split('.')
    state[top] = { ...(state[top] ?? {}), [leaf]: value }
    save()
    // the user file made a link after the write
    if (told.link) { const f = userFile(); renameSync(f, f + '.real'); symlinkSync(f + '.real', f) }
  }
  process.exit(0)
}
else if (state && ['contexts', 'view', 'path'].includes(verb) && told.out === undefined) {
  const server = c => state.stacks?.[c?.stack]?.grafana?.server
  const redacted = e => Object.fromEntries(Object.entries(e ?? {}).map(([k, v]) => [k, ['token', 'password', 'oauth-token', 'oauth-refresh-token'].includes(k) && v ? '**REDACTED**' : v]))
  const out = verb === 'contexts' ? { contexts: Object.entries(state.contexts ?? {}).map(([name, c]) => ({ name, current: state['current-context'] === name, ...(server(c) ? { server: server(c) } : {}) })) }
    : verb === 'path' ? (userFile() ? [{ path: userFile(), type: 'user', priority: 2, modified: false }] : [])
    : { ...state,
      ...(state.stacks ? { stacks: Object.fromEntries(Object.entries(state.stacks).map(([k, s]) => [k, { ...s, ...(s.grafana ? { grafana: redacted(s.grafana) } : {}) }])) } : {}),
      ...(state.cloud ? { cloud: Object.fromEntries(Object.entries(state.cloud).map(([k, c]) => [k, redacted(c)])) } : {}) }
  process.stdout.write(JSON.stringify(out), () => process.exit(0))
}
else setTimeout(() => {
  // each stream written whole before the exit
  process.stderr.write(answer.err ?? '', () => process.stdout.write(answer.out ?? '', () => process.exit(answer.code ?? 0)))
}, answer.delay ?? 0)

// gcx login <context> --server <address>, asking as gcx does on the terminal it was given
function signIn() {
  const ctx = argv[1]
  const server = argv[argv.indexOf('--server') + 1]
  const say = text => process.stderr.write(text)
  let typed = ''
  process.stdin.setEncoding('utf8')
  // one line, or with the terminal raw, what comes before Enter
  const line = raw => new Promise(done => {
    const take = () => {
      const i = raw ? typed.search(/[\\r\\n]/) : typed.indexOf('\\n')
      if (i < 0) return false
      const got = typed.slice(0, i)
      typed = typed.slice(i + 1)
      process.stdin.off('data', more)
      process.stdin.pause()
      done(got)
      return true
    }
    const more = d => { typed += d; take() }
    if (!take()) { process.stdin.on('data', more); process.stdin.resume() }
  })
  // the terminal is raw before the prompt shows, as a real password prompt has it, so a token typed
  // the moment the prompt shows is never echoed
  const unseen = async prompt => { process.stdin.setRawMode(true); say(prompt); const got = await line(true); process.stdin.setRawMode(false); say('\\n'); return got }
  const done = (at, grafana, cloud) => {
    state.contexts = { ...state.contexts, [ctx]: { stack: ctx, ...(cloud ? { cloud: ctx } : {}) } }
    state.stacks = { ...state.stacks, [ctx]: { grafana: { server: at, ...grafana } } }
    if (cloud) state.cloud = { ...state.cloud, [ctx]: cloud }
    state['current-context'] = ctx
    save()
    process.stdout.write('Logged in to ' + at + '\\n', () => process.exit(0))
  }
  ;(async () => {
    if (mode === 'fail') { say('Error: authentication failed (made up)\\n'); process.exit(3) }
    say('Creating new context "' + ctx + '"\\n')
    if (mode === 'browser') {
      say("Opening browser to authenticate...\\nIf browser doesn't open, visit:\\n  https://made-up.example.test/a/grafana-assistant-app/cli/auth\\nVerification code: MADE-UP-CODE\\n")
      await line()
      return done(server, { 'auth-method': 'oauth', 'oauth-token': 'gat_spec_MADEUP_access', 'oauth-refresh-token': 'gar_spec_MADEUP_refresh', 'oauth-token-expires-at': '2026-12-13T01:00:00Z', 'oauth-refresh-expires-at': '2027-01-13T00:00:00Z', 'proxy-endpoint': answer.proxy ?? 'https://made-up-assistant.grafana.net' })
    }
    say('Authentication method\\n  1. OAuth (browser)\\n  2. OAuth (browser on another computer)\\n  3. Service account token\\n')
    await line()
    if (mode === 'abort') { say('Aborted.\\n'); process.exit(0) }
    const token = await unseen('Service account token: ')
    say('Also log in to Grafana Cloud (grafana.com)?\\n  1. OAuth (browser)\\n  2. Paste a Cloud Access Policy token\\n  3. Skip\\n')
    const also = (await line()).trim()
    let cloud
    if (also === '1') cloud = { 'auth-method': 'oauth', 'oauth-token': 'gat_spec_MADEUP_cloud' }
    if (also === '2') cloud = { token: await unseen('Grafana Cloud API token: ') }
    done(mode === 'wrong-server' ? 'https://other.grafana.net' : server, mode === 'none' ? {} : { token, 'auth-method': 'token' }, cloud)
  })()
}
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

// The command at a terminal (script(1)). `steps` are [what the screen shows next, what is typed,
// and, for some, what must be so before it is typed], each typed once its pattern shows after the
// last one. Ends with the command's exit code; killed after `cap` ms.
function atTerminal(p, args, steps = [], shape = c => `exec ${c}`, cap = 20000) {
  return new Promise(done => {
    const command = shape([process.execPath, CLI, ...args].map(a => `'${a}'`).join(' '))
    const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { cwd: p.repo, env: p.env })
    let out = ''
    let from = 0
    let step = 0
    let waiting = false
    const started = Date.now()
    const next = () => {
      while (step < steps.length && !waiting) {
        const m = steps[step][0].exec(out.slice(from))
        if (!m) break
        from += m.index + m[0].length
        const [, typed, ready] = steps[step]
        if (!ready) { child.stdin.write(typed); step += 1; continue }
        waiting = true
        const poll = setInterval(() => {
          if (!ready()) return
          clearInterval(poll)
          waiting = false
          child.stdin.write(typed)
          step += 1
          next()
        }, 20)
        child.on('close', () => clearInterval(poll))
      }
    }
    child.stdout.on('data', d => {
      out += d.toString().replace(/\r/g, '')
      next()
    })
    const limit = setTimeout(() => child.kill('SIGKILL'), cap)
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
    assert.deepEqual(callsOf(p.bin).map(c => c.argv), [viewArgs(), gcxArgs('probe')])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, one source of each type and a yes: the uids alone are kept, 600 in a folder made 700 under the config\'s folder; gcx ran in a folder of its own, taken away after, with the allow-list alone, saw no .gcx.yaml, and its stderr was not shown', { skip: noScript }, async () => {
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
    // gcx's view first, for how long a stop waits, then the data sources
    const calls = callsOf(p.bin)
    assert.equal(calls.length, 2)
    assert.deepEqual(calls.map(c => c.argv), [['--no-color', 'config', 'view', '-o', 'json'], ['--context=probe', 'datasources', 'list', '-o', 'json']])
    // a folder made for the run under the temporary folder, not the repository's, and not the push folder
    assert.equal(calls[1].cwd, calls[0].cwd)
    for (const c of calls) {
      assert.equal(dirname(c.cwd), p.tmp)
      assert.match(c.cwd.slice(p.tmp.length + 1), /^skyggn-gcx-\w{6}$/)
      assert.ok(!c.cwd.startsWith(ROOT) && c.cwd !== p.repo)
      assert.equal(c.local, false)
      assert.deepEqual(c.env, { PATH: p.env.PATH, HOME: p.env.HOME, XDG_CONFIG_HOME: p.env.XDG_CONFIG_HOME, GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
    }
    // what gcx wrote on its stderr never reaches the terminal
    assert.ok(!r.out.includes('a hint line'), r.out)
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

test('at a terminal, gcx that fails, never answers, is interrupted, answers no list or is missing: one line each, none of gcx\'s words, nothing written, and gcx is not left running', { skip: noScript }, async () => {
  for (const listing of [ONE, SEVERAL, EMPTY]) {
    const fails = person('fail', listing)
    try {
      const r = await atTerminal(fails, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      // gcx's words, which may hold its config's lines, never reach the terminal: the line names the check that shows them
      assert.ok(!r.out.includes('Authentication failed') && !r.out.includes(MADE_UP_TOKEN) && !r.out.includes('a hint line'), r.out)
      assert.ok(r.out.includes('probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), r.out)
      nothingWritten(fails, 'fails')
      // any other exit
      writeFileSync(join(fails.bin, 'answers.json'), JSON.stringify({ list: { code: 1 } }))
      const other = await atTerminal(fails, ['cloud', 'learn', 'probe'])
      assert.equal(other.code, 1, other.out)
      assert.ok(other.out.includes('gcx did not list the data sources of context probe (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), other.out)
      assert.ok(!other.out.includes(MADE_UP_TOKEN), other.out)
      nothingWritten(fails, 'fails with exit 1')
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
      assert.deepEqual(verbsOf(hangs.bin), ['view', 'list'])
      assert.equal(alive(callsOf(hangs.bin)[1].pid), false, 'the gcx that never answered is killed')
      assert.deepEqual(fakesRunning(hangs.bin), [])
    } finally {
      rmSync(hangs.dir, { recursive: true, force: true })
    }
  }
  // Ctrl-C while gcx has not answered, with a time limit far off
  const ctrlC = person('hang')
  ctrlC.env.SKYGGN_GRAFANA_GCX_SECONDS = '60'
  try {
    // typed once gcx runs: once it has written down its call
    const r = await atTerminal(ctrlC, ['cloud', 'learn', 'probe'], [[/asking gcx for the data sources of context probe \(it has 60 s to answer\)\n/, '\u0003', () => callsOf(ctrlC.bin).length === 2]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('nothing written\n'), r.out)
    assert.ok(r.ms < 10000, `${r.ms} ms`)
    nothingWritten(ctrlC, 'Ctrl-C')
    assert.deepEqual(verbsOf(ctrlC.bin), ['view', 'list'])
    assert.equal(alive(callsOf(ctrlC.bin)[1].pid), false, 'the interrupted gcx is killed')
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
      assert.deepEqual(grants(written), FIVE_GRANTED, mode)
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

test('the help names cloud, push first, then learn and files, and what each does', () => {
  const r = spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.ok(r.stdout.includes([
    '  cloud         the dashboards for a Grafana Cloud stack, pushed with gcx, each picker set to a data source of that stack',
    '                  push [<context>]  in your own terminal: shows what goes where, asks, then pushes with gcx, to gcx\'s only stack or the one named',
    '                  learn <context>  in your own terminal: lists the stack\'s data sources through gcx\'s context, keeps your picks',
    '                  files <context>  writes the dashboards with those picks into a folder of its own, prints the gcx line that pushes it',
    '  help ',
  ].join('\n')), r.stdout)
})

test('cloud takes push, learn or files and one context name, no flag, and refuses a name that could name a file elsewhere', async () => {
  const p = person('ok')
  try {
    const flag = '--yes is not for cloud: node scripts/grafana.mjs cloud push [<context>], cloud learn <context> or cloud files <context>, with no flag'
    const cases = [
      [['cloud'], 'cloud takes push [<context>], learn <context> or files <context>: node scripts/grafana.mjs help'],
      [['cloud', 'pull', 'probe'], 'cloud takes push [<context>], learn <context> or files <context>: node scripts/grafana.mjs help'],
      [['cloud', 'learn'], 'no context named: node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config'],
      [['cloud', 'files', 'probe', 'extra'], 'unexpected extra after cloud files <context>'],
      [['cloud', 'files', 'probe', '--yes'], flag],
      [['cloud', 'learn', 'probe', '--yes'], flag],
      [['cloud', 'push', '--yes'], flag],
      [['cloud', 'push', 'probe', '--force'], flag.replace('--yes', '--force')],
      [['cloud', 'push', 'probe', 'extra'], 'unexpected extra after cloud push <context>'],
      [['cloud', 'push', ''], 'no context named: node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config'],
      [['cloud', 'push', '../probe'], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config)'],
      [['cloud', 'push', '-'], 'a context name beginning with - is refused: node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config'],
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
    assert.deepEqual(callsOf(p.bin).map(c => c.argv), [viewArgs(), ['--context=my stack', 'datasources', 'list', '-o', 'json']])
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

// --- cloud push ---

test('push gives gcx its contexts, the stack\'s health, the check and the push, each through --context and never a flag that writes elsewhere, deletes or logs', () => {
  assert.deepEqual(contextsArgs(), ['--no-color', 'config', 'list-contexts', '-o', 'json'])
  assert.deepEqual(healthArgs('my-stack'), ['--context=my-stack', '--no-color', 'api', '/api/health', '-o', 'json'])
  assert.deepEqual(validateArgs('my-stack', '/c/push/my-stack'), ['--context=my-stack', '--no-color', 'resources', 'validate', '-p', '/c/push/my-stack', '--on-error=fail', '-o', 'text'])
  assert.deepEqual(pushArgs('my-stack', '/c/push/my-stack'), ['--context=my-stack', '--no-color', 'resources', 'push', '-p', '/c/push/my-stack', '--omit-manager-fields', '--on-error=fail', '-o', 'text'])
  for (const args of [contextsArgs(), healthArgs('x'), validateArgs('x', '/f'), pushArgs('x', '/f')]) {
    for (const never of ['--config', '--include-managed', '--dry-run', '-v', '--insecure-log-http-payload', '--agent', '-X', '-d', 'delete', 'login']) assert.ok(!args.includes(never), `${args.join(' ')}: ${never}`)
  }
})

test('the context push takes: gcx\'s only stack, or the one named; never gcx\'s current one, and each other case one line naming what to do', () => {
  const answer = { contexts: [{ current: true, name: 'default' }, { current: false, name: 'my-stack', server: STACK }, { name: 'other-stack', server: 'https://other.example.net' }, { name: 'blank', server: '' }, { server: 'https://no-name.example.net' }, null] }
  const stacks = stacksOf(answer)
  assert.deepEqual(stacks, [{ name: 'my-stack', server: STACK }, { name: 'other-stack', server: 'https://other.example.net' }])
  for (const bad of [null, {}, { contexts: {} }, [], 'contexts']) assert.throws(() => stacksOf(bad), /^Error: gcx did not answer with a list of contexts$/, JSON.stringify(bad))
  const names = ['default', 'my-stack', 'other-stack', 'blank']
  const one = [stacks[0]]
  assert.deepEqual(pickContext(one, names, undefined), { name: 'my-stack', server: STACK, only: true })
  assert.deepEqual(pickContext(stacks, names, 'other-stack'), { name: 'other-stack', server: 'https://other.example.net', only: false })
  const sign = 'as docs/grafana.md says (The dashboards in Grafana Cloud)'
  assert.deepEqual(pickContext([], ['default'], undefined), { refusal: `gcx has no context with a stack: sign gcx in to yours ${sign}, then run this again; nothing written` })
  // several: refused, whichever is current
  assert.deepEqual(pickContext(stacks, names, undefined), { refusal: 'gcx has 2 stacks, my-stack and other-stack: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written' })
  assert.equal(pickContext([...stacks, { name: 'c', server: STACK }], names, undefined).refusal, 'gcx has 3 stacks, my-stack, other-stack and c: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written')
  assert.equal(pickContext(one, names, 'my-stak').refusal, 'gcx has no context my-stak: its stack is my-stack; nothing written')
  assert.equal(pickContext(stacks, names, 'my-stak').refusal, 'gcx has no context my-stak: its stacks are my-stack and other-stack; nothing written')
  assert.equal(pickContext([], ['default'], 'my-stak').refusal, `gcx has no context my-stak, and no context with a stack: sign gcx in to yours ${sign}; nothing written`)
  assert.equal(pickContext(stacks, names, 'default').refusal, `gcx's context default has no stack: sign gcx in to yours under that name ${sign}, or name another; nothing written`)
  // a control character in a name gcx gives is shown as ?
  assert.equal(pickContext([{ name: 'a\u001b[2J', server: STACK }, { name: 'b', server: STACK }], [], undefined).refusal, 'gcx has 2 stacks, a?[2J and b: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written')
})

test('a stack\'s address as push shows it: no user, password or query, no trailing slash, no control character; linked only when http: or https:', () => {
  assert.deepEqual(shownServer('https://stack.example.test/'), { shown: STACK, link: true })
  assert.deepEqual(shownServer('https://someone:made-up-secret@stack.example.test/sub/path/?token=made-up#x'), { shown: 'https://stack.example.test/sub/path', link: true })
  assert.deepEqual(shownServer('http://127.0.0.1:3000'), { shown: 'http://127.0.0.1:3000', link: true })
  assert.deepEqual(shownServer('ftp://example.net/x'), { shown: 'ftp://example.net/x', link: false })
  assert.deepEqual(shownServer('not an address\u001b'), { shown: 'not an address?', link: false })
  assert.equal(shownServer('x'.repeat(300)).shown.length, 200)
  // a user and password never shown, whatever the address's scheme, and in text that is none
  for (const [server, shown] of [
    ['ftp://someone:made-up-secret@example.net/x', 'ftp://example.net/x'],
    ['grpc://someone:made-up-secret@example.net:1', 'grpc://example.net:1'],
    ['someone:made-up-secret@stack.example.test', 'stack.example.test'],
    ['https://someone:made-up-secret@[bad', '[bad'],
  ]) {
    assert.deepEqual(shownServer(server), { shown, link: false }, server)
    assert.ok(!shownServer(server).shown.includes('made-up-secret'), server)
  }
})

test('Grafana\'s version, gcx\'s count of a push, and a kept uid the stack no longer lists, each read from gcx\'s answer', () => {
  assert.deepEqual(majorOf({ version: '13.3.1', database: 'ok' }), { version: '13.3.1', major: 13 })
  assert.deepEqual(majorOf({ version: '12.4.0' }), { version: '12.4.0', major: 12 })
  for (const bad of [{}, null, { version: 13 }, { version: 'thirteen' }, { version: '' }, 'x']) assert.deepEqual(majorOf(bad), {}, JSON.stringify(bad))
  assert.deepEqual(pushCount('5 resources pushed, 0 errors\n'), { pushed: 5, errors: 0 })
  assert.deepEqual(pushCount('x\n4 resources pushed, 1 errors\nwarn: 1 resource(s) failed to push\n'), { pushed: 4, errors: 1 })
  assert.deepEqual(pushCount('1 resource pushed, 1 error\n0 resources pushed, 5 errors'), { pushed: 0, errors: 5 })
  assert.equal(pushCount('No errors found.'), null)
  assert.equal(keptListed(ONE, TARGET), null)
  assert.equal(keptListed(SEVERAL, TARGET).name, 'metrics')
  assert.equal(keptListed({ datasources: ONE.datasources.map(s => (s.type === 'tempo' ? { ...s, type: 'jaeger' } : s)) }, TARGET).name, 'traces')
  assert.throws(() => keptListed({}, TARGET), /gcx did not answer with a list of data sources/)
})

test('what push shows before its question, and the question, name the folder and each dashboard by the files\' own names', () => {
  const files = manifestsFor(COMMITTED(), TARGET)
  assert.deepEqual(pushRows(files, 'my-stack', STACK, true), [
    `no errors; what goes to my-stack, at ${STACK}:`,
    '  the folder skyggn, and in it skyggn-overview, skyggn-session, skyggn-start and skyggn-usage',
    '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
    '  each Metrics, Logs and Traces menu on the source picked above',
  ])
  assert.equal(pushRows(files, 'my stack', STACK, false)[3], "  each Metrics, Logs and Traces menu on the source kept for my stack (node scripts/grafana.mjs cloud learn 'my stack' picks again)")
  assert.equal(pushQuestion(files, 'my-stack'), 'replace the folder skyggn and its 4 dashboards in my-stack, edits made there included? [y/N] ')
  assert.equal(plain('a\u0007b'), 'a?b')
})

test('cloud push refuses GCX_CONFIG, GCX_CONTEXT and each of gcx\'s runtime overrides in a line of its own, naming each and never its value; learn\'s line names cloud learn and the gcx line cloud files prints', () => {
  const why = 'and run this again, so cloud push and gcx run in this shell read the same config and context; nothing written'
  assert.equal(gcxVariableRefusal({ GRAFANA_SERVER: 'https://made-up.example' }, 'push'), `GRAFANA_SERVER is set: unset it (unset GRAFANA_SERVER) ${why}`)
  const line = gcxVariableRefusal({ GRAFANA_TOKEN: MADE_UP_TOKEN, GRAFANA_SERVER: 'x', GCX_CONTEXT: 'other' }, 'push')
  assert.equal(line, `GCX_CONTEXT, GRAFANA_SERVER and GRAFANA_TOKEN are set: unset them (unset GCX_CONTEXT GRAFANA_SERVER GRAFANA_TOKEN) ${why}`)
  for (const k of [...GCX_VARIABLES, ...GRAFANA_OVERRIDES]) assert.equal(gcxVariableRefusal({ [k]: 'v' }, 'push'), `${k} is set: unset it (unset ${k}) ${why}`, k)
  assert.equal(gcxVariableRefusal({}, 'push'), null)
  assert.equal(gcxVariableRefusal({ GCX_CONFIG: 'x' }), gcxVariableRefusal({ GCX_CONFIG: 'x' }, 'learn'))
  assert.equal(contextRefusal('', 'push'), 'no context named: node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config')
  assert.equal(contextRefusal('', 'files'), contextRefusal(''))
})

// A scratch person for cloud push: the fake gcx's answers for each call, and 30 s for each of its
// several calls, as person gives a gcx meant to answer.
function pusher(answers = {}, listing = ONE, seconds = '30') {
  const p = person('ok', listing)
  p.env.SKYGGN_GRAFANA_GCX_SECONDS = seconds
  writeFileSync(join(p.bin, 'answers.json'), JSON.stringify(answers))
  return p
}
// what each gcx call was, in order, as the fake tells them apart
const verbOf = argv => (argv[0] === 'login' ? 'login' : argv.includes('config') && argv.includes('set') ? 'set' : argv.includes('config') && argv.includes('view') ? 'view' : argv.includes('config') && argv.includes('path') ? 'path'
  : argv.includes('list-contexts') ? 'contexts' : argv.includes('/api/health') ? 'health' : argv.includes('validate') ? 'validate' : argv.includes('push') ? 'push' : 'list')
const verbsOf = bin => callsOf(bin).map(c => verbOf(c.argv))
// the files of the folder gcx was to check or push, as it saw them
const foldersOf = bin => (existsSync(join(bin, 'folders.jsonl')) ? readFileSync(join(bin, 'folders.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [])
const FIVE = ['overview.json', 'session.json', 'skyggn.json', 'start.json', 'usage.json']
const ENV = p => ({ PATH: p.env.PATH, HOME: p.env.HOME, XDG_CONFIG_HOME: p.env.XDG_CONFIG_HOME, GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' })
// gcx's words, which may hold its config's lines, never on the terminal
const noGcxWords = out => !out.includes('a hint line') && !out.includes('Authentication failed') && !out.includes(MADE_UP_TOKEN) && !out.includes('No errors found') && !out.includes('resources pushed')
const SURE = /edits made there included\? \[y\/N\] $/
// The three lines of the sign-in by hand, as push prints them where it starts no sign-in.
const BY_HAND = [
  'sign gcx in by hand, in your own terminal:',
  '  GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx login <context> --server https://<stack>.grafana.net',
].join('\n')
// None of a secret's spellings is in what was shown: as it is, in lower and upper case, and its
// first and last twelve characters.
function noSpelling(out, secret) {
  for (const s of [secret, secret.toLowerCase(), secret.toUpperCase(), secret.slice(0, 12), secret.slice(-12)]) assert.ok(!out.includes(s), `${JSON.stringify(s)} shown: ${out}`)
}

test('cloud push at a terminal, the first time: the version, learn\'s picks kept after a yes, the files written and checked, what goes where, and after a second yes the push; every gcx call in one empty folder, removed, with the allow-list alone', { skip: noScript }, async () => {
  const p = pusher()
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [[/\? \[y\/N\] $/, 'y\n'], [SURE, 'yes\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(r.out, [
      `gcx's only stack is probe, at ${STACK}: asking it for its Grafana's version (gcx has 30 s for each answer)`,
      'probe runs Grafana 13.3.1',
      'no target file for probe: asking it for its data sources, for the Metrics, Logs and Traces menus',
      'Metrics (prometheus): Target Prometheus A (uid target-prom-a), the stack\'s default, the only one',
      'Logs (loki): Target Loki A (uid target-logs-a), the only one',
      'Traces (tempo): Target Tempo A (uid target-traces-a), the only one',
      `keep these for context probe in ${p.target}? [y/N] y`,
      `kept in ${p.target}, readable by you alone (mode 600)`,
      'by hand, cloud learn does this step: node scripts/grafana.mjs cloud learn probe',
      `wrote the 5 files to ${p.push}`,
      'asking probe to check the 5 files (gcx\'s validate)',
      `no errors; what goes to probe, at ${STACK}:`,
      '  the folder skyggn, and in it skyggn-overview, skyggn-session, skyggn-start and skyggn-usage',
      '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
      '  each Metrics, Logs and Traces menu on the source picked above',
      'by hand, the push is:',
      `  GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p ${p.push} --omit-manager-fields`,
      'replace the folder skyggn and its 4 dashboards in probe, edits made there included? [y/N] yes',
      'pushing the 5 to probe',
      'pushed 5 of 5 to probe: one push serves every machine that sends to it',
      `open ${STACK}/d/skyggn-overview`,
      '',
    ].join('\n'))
    const calls = callsOf(p.bin)
    assert.deepEqual(calls.map(c => c.argv), [contextsArgs(), viewArgs(), healthArgs('probe'), gcxArgs('probe'), validateArgs('probe', p.push), pushArgs('probe', p.push)])
    // one folder for every call, made for the run under the temporary folder, empty of .gcx.yaml, and taken away
    assert.equal(new Set(calls.map(c => c.cwd)).size, 1)
    assert.equal(dirname(calls[0].cwd), p.tmp)
    assert.match(calls[0].cwd.slice(p.tmp.length + 1), /^skyggn-gcx-\w{6}$/)
    assert.ok(calls.every(c => !c.local))
    assert.deepEqual(readdirSync(p.tmp), [])
    for (const c of calls) assert.deepEqual(c.env, ENV(p), c.argv.join(' '))
    // the stack checked and got the five files cloud files writes, and nothing else
    assert.deepEqual(foldersOf(p.bin), [{ verb: 'validate', folder: p.push, files: FIVE }, { verb: 'push', folder: p.push, files: FIVE }])
    const written = ['skyggn.json', 'overview.json', 'session.json', 'start.json', 'usage.json'].map(file => ({ file, resource: JSON.parse(readFileSync(join(p.push, file), 'utf8')) }))
    assert.deepEqual(written, manifestsFor(COMMITTED(), TARGET))
    assert.deepEqual(grants(written), FIVE_GRANTED)
    assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), TARGET)
    assert.equal(modeOf(p.target), '600')
    assert.equal(modeOf(p.push), '700')
    assert.ok(noGcxWords(r.out), r.out)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push at a terminal with the target file kept: no learn question, each kept uid checked against the stack\'s list, the summary says the picks are kept; a named context is taken whether current or not', { skip: noScript }, async () => {
  const p = pusher({ contexts: { out: contexts([['a-current', 'https://current.example.net'], ['probe', STACK]]) } }, SEVERAL)
  const target = { metrics: { uid: 'target-prom-b' }, logs: { uid: 'grafanacloud-logs' }, traces: { uid: 'grafanacloud-traces' } }
  try {
    learned(p, target)
    const r = await atTerminal(p, ['cloud', 'push', 'probe'], [[SURE, 'y\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(r.out, [
      `asking probe, at ${STACK}, for its Grafana's version (gcx has 30 s for each answer)`,
      'probe runs Grafana 13.3.1',
      `wrote the 5 files to ${p.push}`,
      'asking probe to check the 5 files (gcx\'s validate)',
      `no errors; what goes to probe, at ${STACK}:`,
      '  the folder skyggn, and in it skyggn-overview, skyggn-session, skyggn-start and skyggn-usage',
      '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
      '  each Metrics, Logs and Traces menu on the source kept for probe (node scripts/grafana.mjs cloud learn probe picks again)',
      'by hand, the push is:',
      `  GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p ${p.push} --omit-manager-fields`,
      'replace the folder skyggn and its 4 dashboards in probe, edits made there included? [y/N] y',
      'pushing the 5 to probe',
      'pushed 5 of 5 to probe: one push serves every machine that sends to it',
      `open ${STACK}/d/skyggn-overview`,
      '',
    ].join('\n'))
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate', 'push'])
    // gcx's view, read for how long a stop waits, then every call through the context
    assert.deepEqual(callsOf(p.bin)[1].argv, viewArgs())
    assert.ok(callsOf(p.bin).slice(2).every(c => c.argv[0] === '--context=probe'))
    assert.deepEqual(JSON.parse(readFileSync(join(p.push, 'session.json'), 'utf8')), manifestsFor(COMMITTED(), target).find(f => f.file === 'session.json').resource)
    // the target file as it was
    assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), target)
    // valid, and a second push the same: gcx's push again, nothing else changed
    const again = await atTerminal(p, ['cloud', 'push', 'probe'], [[SURE, 'y\n']])
    assert.deepEqual([again.code, again.out], [0, r.out])
    assert.deepEqual(readdirSync(p.push).sort(), FIVE)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push writes nothing to the stack without a typed yes: n, Enter, Ctrl-D or any other word push nothing and end 0; Ctrl-C pushes nothing and ends 1; a no at learn\'s question keeps and writes nothing', { skip: noScript }, async () => {
  for (const [typed, code] of [['n\n', 0], ['\n', 0], ['no\n', 0], ['sure\n', 0], ['\u0004', 0], ['\u0003', 1]]) {
    const p = pusher()
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], [[SURE, typed]])
      assert.equal(r.code, code, `${JSON.stringify(typed)}: ${r.out}`)
      assert.ok(r.out.endsWith('nothing pushed\n'), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'], JSON.stringify(typed))
      // the push folder and the target file stay
      assert.deepEqual(readdirSync(p.push).sort(), FIVE)
      assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), TARGET)
      assert.deepEqual(readdirSync(p.tmp), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  for (const [typed, code, end] of [['n\n', 0, 'nothing kept: nothing pushed\n'], ['\n', 0, 'nothing kept: nothing pushed\n'], ['\u0003', 1, 'nothing written\n']]) {
    const p = pusher()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[/keep these for context probe in .*\? \[y\/N\] $/, typed]])
      assert.equal(r.code, code, r.out)
      assert.ok(r.out.endsWith(end), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list'])
      nothingWritten(p, JSON.stringify(typed))
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push takes gcx\'s only stack or the one named, and otherwise refuses in one line before asking the stack anything, writing nothing', { skip: noScript }, async () => {
  const sign = 'as docs/grafana.md says (The dashboards in Grafana Cloud)'
  for (const [list, args, line] of [
    [[['probe', STACK], ['other', 'https://other.example.net']], [], 'gcx has 2 stacks, probe and other: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written'],
    [[['default'], ['other', STACK]], ['probe'], 'gcx has no context probe: its stack is other; nothing written'],
    // a name given with no stack: the three lines by hand, and no sign-in offered
    [[['default']], ['probe'], `${BY_HAND}\ngcx has no context probe, and no context with a stack: sign gcx in to yours ${sign}; nothing written`],
    [[['probe'], ['other', STACK]], ['probe'], `gcx's context probe has no stack: sign gcx in to yours under that name ${sign}, or name another; nothing written`],
    [[['a/b', STACK]], [], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config)'],
    // a stack whose name looks like a token: never taken without its name, never named
    [[[MADE_UP_TOKEN, STACK]], [], TOKEN_CONTEXT],
    [[['probe', STACK], [MADE_UP_TOKEN, STACK]], [], 'gcx has 2 stacks, probe and one whose name looks like a token (not shown): name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written'],
    [[[MADE_UP_TOKEN.toUpperCase(), STACK], [MADE_UP_TOKEN, STACK]], ['probe'], 'gcx has no context probe: its stacks are 2 whose names look like tokens (not shown); nothing written'],
  ]) {
    const p = pusher({ contexts: { out: contexts(list) } })
    try {
      const r = await atTerminal(p, ['cloud', 'push', ...args])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `${line}\n`)
      assert.deepEqual(verbsOf(p.bin), ['contexts'])
      noSpelling(r.out, MADE_UP_TOKEN)
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  for (const [answer, line] of [
    [{ mode: 'fail', code: 1 }, 'gcx did not list its contexts (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing written'],
    [{ out: 'Error: not JSON\n' }, 'gcx did not answer with a list of contexts: nothing written'],
    [{ out: '{"contexts":{}}' }, 'gcx did not answer with a list of contexts: nothing written'],
    [{ mode: 'big' }, 'gcx answered more than a list of contexts: nothing written'],
  ]) {
    const p = pusher({ contexts: answer })
    try {
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `${line}\n`)
      assert.ok(noGcxWords(r.out), r.out)
      nothingWritten(p, line)
      assert.deepEqual(fakesRunning(p.bin), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push refuses a Grafana older than 13, and a context gcx cannot sign in to, before any question or file; a version it cannot read is said, and the stack\'s check decides', { skip: noScript }, async () => {
  const older = 'these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); nothing written'
  for (const [answer, line] of [
    [{ out: JSON.stringify({ version: '12.4.0' }) }, `probe runs Grafana 12.4.0: ${older}`],
    [{ mode: 'fail', code: 6 }, `probe runs a Grafana older than 12 (gcx exit 6): ${older}`],
    [{ mode: 'fail', code: 3 }, 'probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written'],
    [{ mode: 'fail', code: 1 }, 'gcx could not ask probe (gcx exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written'],
    [{ mode: 'big' }, 'gcx answered more than its Grafana\'s health: nothing written'],
  ]) {
    const p = pusher({ health: answer })
    try {
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `gcx's only stack is probe, at ${STACK}: asking it for its Grafana's version (gcx has 30 s for each answer)\n${line}\n`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health'])
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  const p = pusher({ health: { out: '{"database":"ok"}' } })
  try {
    learned(p)
    const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes('\nprobe did not say its Grafana\'s version: these dashboards need 13 or newer\nwrote the 5 files to '), r.out)
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push stops when the stack\'s check fails, never asks, never pushes, and names the gcx command that says why', { skip: noScript }, async () => {
  for (const [answer, line] of [
    [{ mode: 'fail', code: 4 }, push => `probe found errors in the files (gcx exit 4): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources validate -p ${push} names them; a 403 on the Folder most likely means the folder skyggn there was made before, by an earlier push with gcx or by hand, with no rights for gcx's service account, so give that account Edit on it (Dashboards, the folder skyggn, Folder actions, Manage permissions); nothing pushed`],
    [{ mode: 'fail', code: 3 }, () => 'probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed'],
    [{ mode: 'fail', code: 1 }, () => 'gcx could not have probe check the files (gcx exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed'],
    [{ mode: 'hang' }, () => 'gcx did not answer in 3 s: nothing pushed (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)'],
  ]) {
    // a gcx meant to answer has 30 s; the hang 3 s, which the calls before it share, since one
    // variable bounds every call of the run
    const p = pusher({ validate: answer }, ONE, answer.mode === 'hang' ? '3' : '30')
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`asking probe to check the 5 files (gcx's validate)\n${line(p.push)}\n`), r.out)
      assert.ok(!r.out.includes('[y/N]') && noGcxWords(r.out), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'])
      assert.deepEqual(readdirSync(p.tmp), [])
      assert.deepEqual(fakesRunning(p.bin), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push after the yes: a push gcx did not finish ends 1 in one line saying what is true now, from gcx\'s count when it gave one, and the command that finishes it', { skip: noScript }, async () => {
  const again = 'node scripts/grafana.mjs cloud push probe again'
  const check = 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check'
  // a part refused: the folder made before with no rights for the service account first, then an Admin's copy
  const partial = `most likely the folder skyggn there was made before, by an earlier push with gcx or by hand, with no rights for gcx's service account, so give that account Edit on it (Dashboards, the folder skyggn, Folder actions, Manage permissions); a copy of one of the dashboards that an Admin made at the top of Dashboards also refuses it, so delete that copy (docs/grafana.md, Pushed with gcx, says how to find either); then run ${again}`
  for (const [answer, code, line] of [
    [{ code: 4, out: '4 resources pushed, 1 errors\n', err: 'warn: 1 resource(s) failed to push\n' }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    // the count read on either stream
    [{ code: 4, out: '', err: '4 resources pushed, 1 errors\n' }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    [{ code: 4, out: '' }, 1, `gcx pushed some of the 5 to probe, not all (gcx exit 4): run ${again} to push all 5`],
    // every file refused, the Folder too: the role, not a copy at the top of Dashboards
    [{ code: 4, out: '0 resources pushed, 5 errors\n' }, 1, `probe refused all 5 (gcx exit 4), so nothing is pushed: pushing needs gcx signed in with the Editor role there (docs/grafana.md, Pushed with gcx, step 1); with that role, run ${again}`],
    [{ code: 0, out: '4 resources pushed, 0 errors\n' }, 1, 'gcx pushed 4 of the 5 to probe and named no error (gcx exit 0): the other is as it was there (docs/grafana.md, Pushed with gcx)'],
    [{ mode: 'fail', code: 3 }, 1, `probe refused the push (gcx exit 3): pushing needs gcx signed in with the Editor role there; some of the 5 may be in probe; ${check} says why`],
    [{ code: 3, out: '0 resources pushed, 5 errors\n' }, 1, `probe refused the push (gcx exit 3): pushing needs gcx signed in with the Editor role there; gcx pushed 0 of the 5; ${check} says why`],
    [{ mode: 'fail', code: 1 }, 1, `gcx's push to probe ended with exit 1: some of the 5 may be in probe; ${check} says why, then run ${again}`],
    [{ mode: 'hang' }, 1, `gcx did not finish pushing in 3 s and was stopped: some of the 5 may be in probe; run ${again} to push all 5 (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`],
    [{ mode: 'big' }, 1, `gcx answered more than a push's count and was stopped: some of the 5 may be in probe; run ${again} to push all 5`],
    // the count kept from the end of a long stderr
    [{ code: 4, out: '', err: `${'made-up gcx words\n'.repeat(12000)}4 resources pushed, 1 errors\n` }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    // a count of more than the five sent is no count of them
    [{ code: 0, out: '7 resources pushed, 0 errors\n' }, 1, `gcx counted 7 pushed and 0 refused, more than the 5 it was given (gcx exit 0): some of the 5 may be in probe; run ${again} to push all 5`],
    [{ code: 0, out: '5 resources pushed, 1 errors\n' }, 1, `gcx counted 5 pushed and 1 refused, more than the 5 it was given (gcx exit 0): some of the 5 may be in probe; run ${again} to push all 5`],
    [{ code: 4, out: '5 resources pushed, 1 errors\n' }, 1, `gcx pushed some of the 5 to probe, not all (gcx exit 4): run ${again} to push all 5`],
    // a gcx that started a child outside its group, which holds its streams: the time limit still ends the call
    [{ mode: 'escape' }, 1, `gcx did not finish pushing in 3 s and was stopped: some of the 5 may be in probe; run ${again} to push all 5 (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`],
    // valid: exit 0 with no count read is said as gcx's, with no count
    [{ code: 0, out: '' }, 0, `gcx pushed the 5 to probe and named no error (gcx exit 0): one push serves every machine that sends to it\nopen ${STACK}/d/skyggn-overview`],
    [{ code: 0, out: '5 resources pushed, 0 errors\n' }, 0, `pushed 5 of 5 to probe: one push serves every machine that sends to it\nopen ${STACK}/d/skyggn-overview`],
  ]) {
    // a gcx meant to answer has 30 s; the hang and the escape 3 s, which the calls before them
    // share, since one variable bounds every call of the run
    const p = pusher({ push: answer }, ONE, answer.mode === 'hang' || answer.mode === 'escape' ? '3' : '30')
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n']])
      assert.equal(r.code, code, r.out)
      assert.ok(r.out.endsWith(`pushing the 5 to probe\n${line}\n`), r.out)
      assert.ok(noGcxWords(r.out), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate', 'push'])
      assert.deepEqual(readdirSync(p.tmp), [])
      assert.deepEqual(fakesRunning(p.bin), [])
      // the escaped child holds gcx's streams for 8 s from the push's start: the run ends before
      if (answer.mode === 'escape') assert.ok(r.ms < 7500, `${r.ms} ms`)
    } finally {
      for (const pid of existsSync(join(p.bin, 'children')) ? readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // Ctrl-C while gcx pushes, with a time limit far off: gcx's group killed, and the line
  const p = pusher({ push: { mode: 'hang' } }, ONE, '60')
  try {
    learned(p)
    const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n'], [/pushing the 5 to probe\n/, '\u0003', () => verbsOf(p.bin).includes('push')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`stopped while gcx pushed: some of the 5 may be in probe; run ${again} to push all 5\n`), r.out)
    assert.ok(r.ms < 10000, `${r.ms} ms`)
    assert.ok(await gone(callsOf(p.bin).at(-1).pid), 'the interrupted gcx is killed')
    assert.deepEqual(readdirSync(p.tmp), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push refuses a kept data source the stack no longer lists, a push folder holding a file it does not write, a push folder with a comma in its path, and no gcx on the PATH, each before the stack\'s check', { skip: noScript }, async () => {
  // a kept uid gone, or listed with another type: nothing written
  for (const listing of [SEVERAL, { datasources: ONE.datasources.map(s => (s.type === 'prometheus' ? { ...s, type: 'loki' } : s)) }]) {
    const p = pusher({}, listing)
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith('probe runs Grafana 13.3.1\nprobe lists no prometheus data source with the uid kept for the Metrics menu: node scripts/grafana.mjs cloud learn probe picks again; nothing written\n'), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list'])
      assert.ok(!existsSync(join(p.dir, 'cache')))
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // a file of the person's in the push folder
  const stray = pusher()
  try {
    learned(stray)
    mkdirSync(stray.push, { recursive: true })
    writeFileSync(join(stray.push, 'old.json'), 'theirs\n')
    writeFileSync(join(stray.push, 'notes.txt'), 'theirs\n')
    const r = await atTerminal(stray, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`${stray.push} holds notes.txt, old.json, which cloud push does not write and would push: remove them, then run node scripts/grafana.mjs cloud push probe again; nothing pushed\n`), r.out)
    assert.deepEqual(verbsOf(stray.bin), ['contexts', 'view', 'health', 'list'])
    assert.deepEqual(readdirSync(stray.push).sort(), ['notes.txt', 'old.json'])
  } finally {
    rmSync(stray.dir, { recursive: true, force: true })
  }
  // a comma, a quote or a line break in the push folder's path, which gcx's -p reads as comma-separated values
  for (const odd of ['ca,che', 'ca"che', 'ca\nche', 'ca\rche']) {
    const comma = pusher()
    comma.env.SKYGGN_GRAFANA_CACHE = join(comma.dir, odd, 'grafana')
    try {
      const r = await atTerminal(comma, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `the push folder ${plain(join(comma.dir, odd, 'push', 'probe'))} has a comma, a quote or a line break in its path, which gcx does not read as one path: name a context without one, or set SKYGGN_GRAFANA_CACHE to a folder without one; nothing written\n`, JSON.stringify(odd))
      assert.deepEqual(verbsOf(comma.bin), ['contexts'])
      assert.ok(!existsSync(join(comma.dir, odd)))
    } finally {
      rmSync(comma.dir, { recursive: true, force: true })
    }
  }
  const none = pusher()
  none.env.PATH = join(none.dir, 'empty')
  try {
    const r = await atTerminal(none, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, 'gcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing written\n')
    nothingWritten(none, 'no gcx')
  } finally {
    rmSync(none.dir, { recursive: true, force: true })
  }
})

test('cloud push with no terminal, or one alone, or a variable that steers gcx set, refuses before gcx runs and writes nothing', async () => {
  for (const args of [[], ['probe'], ['my stack']]) {
    const p = pusher()
    try {
      const r = await piped(p, ['cloud', 'push', ...args])
      const command = ['node scripts/grafana.mjs cloud push', ...args.map(shellArg)].join(' ')
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `no terminal to ask on: run ${command} in your own terminal; nothing written`])
      assert.deepEqual(callsOf(p.bin), [])
      nothingWritten(p, args.join(' '))
      // a variable set: its line first, before the terminal is looked at
      Object.assign(p.env, { GRAFANA_SERVER: 'https://made-up.example', GRAFANA_TOKEN: MADE_UP_TOKEN })
      const v = await piped(p, ['cloud', 'push', ...args])
      assert.deepEqual([v.code, v.out, v.err.trim()], [1, '', 'GRAFANA_SERVER and GRAFANA_TOKEN are set: unset them (unset GRAFANA_SERVER GRAFANA_TOKEN) and run this again, so cloud push and gcx run in this shell read the same config and context; nothing written'])
      assert.deepEqual(callsOf(p.bin), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  if (!SCRIPT) return
  for (const shape of [c => `printf 'y\\ny\\n' | ${c}`, c => `${c} | cat`]) {
    const p = pusher()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [], shape)
      assert.ok(r.out.includes('no terminal to ask on: run node scripts/grafana.mjs cloud push in your own terminal; nothing written\n'), r.out)
      assert.deepEqual(callsOf(p.bin), [])
      nothingWritten(p, 'one terminal')
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push drops what was typed before a question showed: a second y at the keep question, a line typed ahead at a pick, or a y typed while the stack checks the files, answers no question', { skip: noScript }, async () => {
  const p = pusher()
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [[/keep these for context probe in .*\? \[y\/N\] $/, 'y\ny\n'], [SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.endsWith('nothing pushed\n'), r.out)
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'])
    // the first y, typed at its own question, kept the picks
    assert.deepEqual(JSON.parse(readFileSync(p.target, 'utf8')), TARGET)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
  // a line typed ahead at a pick answers neither the next pick nor the keep question
  const KEEP = /keep these for context probe in .*\? \[y\/N\] $/
  for (const steps of [
    [[/Metrics: which\? \(Enter takes 1\) $/, '\ny\n'], [/Logs: which\? \(Enter takes 1\) $/, '\n'], [KEEP, 'n\n']],
    [[/Metrics: which\? \(Enter takes 1\) $/, '\n'], [/Logs: which\? \(Enter takes 1\) $/, '\ny\n'], [KEEP, 'n\n']],
  ]) {
    const several = pusher({}, SEVERAL)
    try {
      const r = await atTerminal(several, ['cloud', 'push'], steps)
      assert.equal(r.code, 0, r.out)
      assert.ok(r.out.endsWith('nothing kept: nothing pushed\n'), r.out)
      nothingWritten(several, 'typed ahead at a pick')
    } finally {
      rmSync(several.dir, { recursive: true, force: true })
    }
  }
  const q = pusher({ validate: { delay: 1500 } })
  try {
    learned(q)
    const r = await atTerminal(q, ['cloud', 'push'], [[/asking probe to check the 5 files \(gcx's validate\)\n/, 'y\n', () => verbsOf(q.bin).includes('validate')], [SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.endsWith('nothing pushed\n'), r.out)
    assert.deepEqual(verbsOf(q.bin), ['contexts', 'view', 'health', 'list', 'validate'])
  } finally {
    rmSync(q.dir, { recursive: true, force: true })
  }
})

test('cloud push ended by SIGTERM or SIGHUP, during a gcx call or at the question: gcx\'s group killed, its folder removed, the line of what is true then, and exit 143 or 129', { skip: noScript }, async () => {
  const again = 'node scripts/grafana.mjs cloud push probe again'
  // the command's own pid: the parent of the fake gcx it ran
  const signal = (p, verb, sig) => () => {
    const call = callsOf(p.bin).find((c, i) => verbsOf(p.bin)[i] === verb)
    if (!call) return false
    process.kill(call.ppid, sig)
    return true
  }
  for (const [what, answers, steps, code, end, verbs] of [
    ['SIGTERM while gcx pushes', { push: { mode: 'hang' } }, p => [[SURE, 'y\n'], [/pushing the 5 to probe\n/, '', signal(p, 'push', 'SIGTERM')]], 143, `pushing the 5 to probe\nstopped while gcx pushed: some of the 5 may be in probe; run ${again} to push all 5\n`, ['contexts', 'view', 'health', 'list', 'validate', 'push']],
    ['SIGTERM while the stack checks the files', { validate: { mode: 'hang' } }, p => [[/asking probe to check/, '', signal(p, 'validate', 'SIGTERM')]], 143, 'asking probe to check the 5 files (gcx\'s validate)\nnothing pushed\n', ['contexts', 'view', 'health', 'list', 'validate']],
    ['SIGHUP at the question', {}, p => [[SURE, '', signal(p, 'validate', 'SIGHUP')]], 129, 'edits made there included? [y/N] \nnothing pushed\n', ['contexts', 'view', 'health', 'list', 'validate']],
  ]) {
    const p = pusher(answers, ONE, '60')
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], steps(p))
      assert.equal(r.code, code, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(end), `${what}: ${r.out}`)
      assert.ok(r.ms < 10000, `${what}: ${r.ms} ms`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      for (const c of callsOf(p.bin)) assert.ok(await gone(c.pid), `${what}: gcx left running`)
      assert.deepEqual(readdirSync(p.tmp), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push gives gcx the folder as it was written, checked and shown: a file added, rewritten or removed while the question waits stops it, nothing pushed', { skip: noScript }, async () => {
  for (const [what, change] of [
    ['a file added', p => writeFileSync(join(p.push, 'zz-added.json'), '{}\n')],
    ['a file rewritten', p => writeFileSync(join(p.push, 'overview.json'), '{}\n')],
    ['a file removed', p => rmSync(join(p.push, 'start.json'))],
  ]) {
    const p = pusher()
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n', () => { change(p); return true }]])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`[y/N] y\n${p.push} changed after the check: run node scripts/grafana.mjs cloud push probe again; nothing pushed\n`), `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'], what)
      assert.deepEqual(readdirSync(p.tmp), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push refuses a push folder that is a link, a target file it cannot read naming the command that writes it again, a sign-in refused at the data sources, and a gcx gone before the check', { skip: noScript }, async () => {
  // a link where the push folder goes: nothing written where it points
  const link = pusher()
  const elsewhere = join(link.dir, 'elsewhere')
  try {
    learned(link)
    mkdirSync(elsewhere)
    mkdirSync(dirname(link.push), { recursive: true })
    symlinkSync(elsewhere, link.push)
    const r = await atTerminal(link, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`probe runs Grafana 13.3.1\n${link.push} is a link, not a folder: nothing pushed\n`), r.out)
    assert.deepEqual(readdirSync(elsewhere), [])
    assert.deepEqual(verbsOf(link.bin), ['contexts', 'view', 'health', 'list'])
  } finally {
    rmSync(link.dir, { recursive: true, force: true })
  }
  // valid: an older push folder of mode 755 is made 700
  const loose = pusher()
  try {
    learned(loose)
    mkdirSync(loose.push, { recursive: true, mode: 0o755 })
    chmodSync(loose.push, 0o755)
    const r = await atTerminal(loose, ['cloud', 'push'], [[SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(modeOf(loose.push), '700')
  } finally {
    rmSync(loose.dir, { recursive: true, force: true })
  }
  const notJson = pusher()
  try {
    learned(notJson)
    writeFileSync(notJson.target, '{')
    const r = await atTerminal(notJson, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, `${notJson.target} is not JSON: node scripts/grafana.mjs cloud learn probe writes it again\n`)
    assert.deepEqual(verbsOf(notJson.bin), ['contexts'])
  } finally {
    rmSync(notJson.dir, { recursive: true, force: true })
  }
  const refused = pusher()
  try {
    writeFileSync(join(refused.bin, 'mode'), 'fail')
    const r = await atTerminal(refused, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('no target file for probe: asking it for its data sources, for the Metrics, Logs and Traces menus\nprobe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), r.out)
    assert.ok(noGcxWords(r.out), r.out)
    nothingWritten(refused, 'refused at the data sources')
  } finally {
    rmSync(refused.dir, { recursive: true, force: true })
  }
  const vanished = pusher({ list: { vanish: true } })
  try {
    learned(vanished)
    const r = await atTerminal(vanished, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('asking probe to check the 5 files (gcx\'s validate)\ngcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing pushed\n'), r.out)
    assert.deepEqual(readdirSync(vanished.tmp), [])
  } finally {
    rmSync(vanished.dir, { recursive: true, force: true })
  }
})

test('cloud push to an address that is not http: or https: pushes, and prints no link', { skip: noScript }, async () => {
  const p = pusher({ contexts: { out: contexts([['probe', 'ftp://example.net']]) } })
  try {
    learned(p)
    const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.startsWith('gcx\'s only stack is probe, at ftp://example.net: asking'), r.out)
    assert.ok(r.out.endsWith('pushed 5 of 5 to probe: one push serves every machine that sends to it\n'), r.out)
    assert.ok(!r.out.includes('open '), r.out)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('runGcx starts no gcx once a Ctrl-C was noted, and otherwise runs it in the run\'s folder with the allow-list alone', async () => {
  const dir = scratch()
  const bin = fakeGcx(dir, 'ok')
  const saved = Object.fromEntries(['PATH', 'HOME', 'XDG_CONFIG_HOME'].map(k => [k, process.env[k]]))
  try {
    process.env.PATH = bin
    process.env.HOME = join(dir, 'home')
    delete process.env.XDG_CONFIG_HOME
    assert.deepEqual(await runGcx(contextsArgs(), { cwd: dir, seconds: 5, interrupted: true }), { how: 'interrupted' })
    assert.deepEqual(callsOf(bin), [])
    // valid: no Ctrl-C noted, gcx runs and its answer is read
    const got = await runGcx(contextsArgs(), { cwd: dir, seconds: 5, interrupted: false })
    assert.deepEqual([got.how, got.code, JSON.parse(got.out)], [undefined, 0, JSON.parse(FAKE_ANSWERS.contexts.out)])
    assert.deepEqual(callsOf(bin).map(c => [c.cwd, c.env]), [[dir, { PATH: bin, HOME: join(dir, 'home'), ...GCX_SET }]])
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the token rule ---

// Words shaped like tokens, each made up, and real context names.
const TOKEN_WORDS = [
  'glsa_AbCdEfGhIjKlMnOpQrStUvWxYz012345_0a1b2c3d', 'glsa_x', 'GLSA_short', MADE_UP_TOKEN,
  'glc_eyJvIjoiMTIzNDU2IiwibiI6InN0YWNrLTEyMzQ1Ni1obS1yZWFkIiwiayI6IkFCQ0RFRkdIIiwibSI6eyJyIjoidXMifX0=',
  'gat_MadeUpAccessToken0123', 'gar_MadeUpRefresh',
  'eyJrIjoiYWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoiLCJuIjoieCIsImlkIjoxfQ==', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl',
  'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MEFCQ0RFRkdISUpL', '0123456789abcdef0123456789abcdef', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6', 'aB3_dEf9-hIj2kLm5nOp8qRs1tUv4wXy7z',
  // after other text: a scheme, a label, a letter, a variable
  'Bearer glsa_AbCdEf0123', 'token:glsa_AbCdEf0123', 'xglsa_AbCdEf0123', 'X=glsa_x', 'https://glc_abc@example.net',
]
const CONTEXT_NAMES = [
  'cloud', 'prod-eu', 'my_stack', 'probe', 'my-stack', 'stack_1', 'a.b', 'Prod stack', '.probe', 'default', 'mystack-prod', 'skyggn',
  'prod-eu-west-2-observability-stack-for-team', 'my-grafana-internal-example-com', 'Team_Prod_Stack_Number_Two_East',
  'a-really-long-context-name-with-dashes-and-digits-2026', 'ACME-PROD-EU-WEST-2-OBSERVABILITY-01', 'stack.with.dots.MixedCase0123456789xyz',
]

test('tokenShaped refuses each token form and passes real context names', () => {
  for (const w of TOKEN_WORDS) assert.equal(tokenShaped(w), true, w)
  for (const w of CONTEXT_NAMES) assert.equal(tokenShaped(w), false, w)
  // what the rule costs: names refused though they may be real
  for (const w of ['eyJupiterStackProduction', 'gar_den-stack', 'gat_e', 'deadbeefdeadbeefdeadbeefdeadbeef', 'Prod0Stack0For0The0Team0Number01']) assert.equal(tokenShaped(w), true, w)
  // valid: one character short of each length, and one case alone
  for (const w of ['eyJabcdefghijkl', 'deadbeefdeadbeefdeadbeefdeadbee', 'prod0stack0for0the0team0number01', 'PROD0STACK0FOR0THE0TEAM0NUMBER01']) assert.equal(tokenShaped(w), false, w)
  for (const w of [undefined, null, 42, ['glsa_x'], { glsa_: 1 }]) assert.equal(tokenShaped(w), false, String(w))
})

test('cloudTokenRefusal looks at every word, a flag\'s name and a flag\'s value', () => {
  assert.equal(TOKEN_REFUSAL, "that looks like a token, not a context name (not shown): a token typed on the command line is in your shell's history, so take it out of there, and replace it if others can read that history; cloud takes no token, gcx asks for its own; nothing written")
  for (const args of [
    ['push', 'glsa_x'], ['push', 'probe', 'glc_abc'], ['push', '--to=glsa_abc'], ['push', '--glsa_abc'], ['push', '--token'], ['push', '--password=x'], ['push', '--', 'glsa_x'],
    ['cloud', 'push', MADE_UP_TOKEN], ['--', 'cloud', 'push', MADE_UP_TOKEN], ['files', '0123456789abcdef0123456789abcdef'], ['learn', 'GLSA_MADEUP_upper_SPELLING'],
    // a flag's value, and a flag's name, that only the parts show: the whole word starts with dashes
    ['push', '--to=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'], ['push', '--to=gat_MadeUpAccessToken0123'], ['push', '--gat_abc'], ['push', '--Api-Key=x'], ['push', '-key'],
  ]) assert.equal(cloudTokenRefusal(args), TOKEN_REFUSAL, args.join(' '))
  for (const args of [['push', 'probe'], ['push', '--yes'], ['learn', 'prod-eu'], ['cloud', 'files', 'my_stack'], ['push', '--to=probe'], ['push', '--'], ['push', '--keep=30'], [], ['push', 'a.b', 'Prod stack']]) assert.equal(cloudTokenRefusal(args), null, args.join(' '))
  assert.equal(cloudTokenRefusal(undefined), null)
})

test('stackAddress takes https://<stack>.grafana.net alone, and its refusals hold none of the typed text', () => {
  for (const [typed, context] of [
    ['https://probe.grafana.net', 'probe'], ['https://Probe.Grafana.Net/', 'probe'], ['  https://my-stack.grafana.net  ', 'my-stack'],
    // what a browser's bar holds after the host: dropped
    ['https://probe.grafana.net/d/skyggn-overview?orgId=1#x', 'probe'], ['https://probe.grafana.net?orgId=1', 'probe'], ['https://probe.grafana.net#top', 'probe'], ['https://a1-b2.grafana.net/x', 'a1-b2'],
  ]) assert.deepEqual(stackAddress(typed), { address: `https://${context}.grafana.net`, context }, typed)
  const R1 = 'no address given: nothing written'
  const R2 = "that looks like a token, not your stack's address (not shown): gcx asks for the token itself, after the yes; nothing written"
  const R3 = "that is no Grafana Cloud stack's address, https://<stack>.grafana.net (not shown): for another address, sign gcx in by hand as docs/grafana.md says (Pushed with gcx); nothing written"
  for (const [typed, line] of [
    ['', R1], ['   ', R1], [undefined, R1],
    [MADE_UP_TOKEN, R2], ['https://glsa_abc.grafana.net', R2], ['https://probe.grafana.net glc_xyz', R2], ['GLSA_MADEUP_upper_SPELLING', R2], ['https://probe.grafana.net/?t=gat_abc', R2], ['Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MEFCQ0RFRkdISUpL', R2],
    ['probe.grafana.net', R3], ['http://probe.grafana.net', R3], ['https://probe.grafana.net:443', R3], ['https://probe.grafana.net:8443/x', R3], ['https://u:p@probe.grafana.net', R3], ['https://u@probe.grafana.net', R3],
    ['https://a.b.grafana.net', R3], ['https://probe.example.net', R3], ['https://-probe.grafana.net', R3], ['https://probe-.grafana.net', R3], ['https://grafana.net', R3],
    ['https://probe.grafana.net.example.net', R3], ['https://probe.grafana.network', R3], ['https://probe.grafana.net/a b', R3], ['https://probe.grafana.net/\u001b[2J', R3],
    [`https://p${'x'.repeat(63)}.grafana.net`, R3],
    // 63 hex digits: a name shaped like a token
    [`https://${'a'.repeat(63)}.grafana.net`, R3],
    // the name is token-shaped
    ['https://0123456789abcdef0123456789abcdef.grafana.net', R3],
  ]) {
    const got = stackAddress(typed)
    assert.deepEqual(got, { refusal: line }, JSON.stringify(typed))
    const t = String(typed ?? '').trim()
    if (t) for (const spelling of [t, t.toLowerCase(), t.toUpperCase()]) assert.ok(!got.refusal.includes(spelling), `${got.refusal} holds ${spelling}`)
  }
  // valid: 63 letters
  assert.equal(stackAddress(`https://p${'x'.repeat(62)}.grafana.net`).context, `p${'x'.repeat(62)}`)
})

test('sameServer compares scheme, host, port and path', () => {
  for (const [server, address] of [['https://probe.grafana.net', 'https://probe.grafana.net'], ['https://probe.grafana.net/', 'https://probe.grafana.net'], ['https://PROBE.Grafana.net', 'https://probe.grafana.net']]) assert.equal(sameServer(server, address), true, server)
  for (const server of ['http://probe.grafana.net', 'https://probe.grafana.net:443', 'https://probe.grafana.net/x', 'https://u@probe.grafana.net', 'https://u:p@probe.grafana.net', 'https://probe.grafana.net?a=1',
    'https://probe.grafana.net#x', 'https://other.grafana.net', 'https://probe.grafana.net.example.net', 'probe.grafana.net', '', 'not an address', undefined, 42]) {
    assert.equal(sameServer(server, 'https://probe.grafana.net'), false, String(server))
  }
  assert.equal(sameServer('https://probe.grafana.net', 'https://probe.grafana.net/x'), false)
})

test('heldIn: an empty default is nothing; a stack, a cloud entry, a context in use or a keychain choice is something', () => {
  for (const view of [FRESH, { ...FRESH, diagnostics: { telemetry: 'disabled' }, credentials: { keychain: 'off' } }, { ...FRESH, credentials: { keychain: ' OFF ' } }, { version: 1 }, { ...FRESH, stacks: {}, cloud: {}, resources: { x: 1 } }]) {
    assert.equal(heldIn(view), false, JSON.stringify(view))
  }
  for (const view of [
    { ...FRESH, stacks: { x: { grafana: { token: '**REDACTED**' } } } }, { ...FRESH, cloud: { x: {} } }, { contexts: { default: { stack: 'x' } } }, { contexts: { a: { datasources: {} } } },
    { ...FRESH, credentials: { keychain: 'on' } }, { ...FRESH, credentials: { keychain: false } }, { ...FRESH, credentials: 'on' }, { contexts: [] }, { contexts: { default: null } }, { stacks: [] },
    null, [], 'view', 1,
  ]) assert.equal(heldIn(view), true, JSON.stringify(view))
})

test('gcxUserFiles: HOME\'s .config first, then XDG_CONFIG_HOME, macOS\'s Application Support only without it', () => {
  assert.deepEqual(gcxUserFiles({ XDG_CONFIG_HOME: '/x' }, '/h', 'linux'), ['/h/.config/gcx/config.yaml', '/x/gcx/config.yaml'])
  assert.deepEqual(gcxUserFiles({}, '/h', 'linux'), ['/h/.config/gcx/config.yaml'])
  assert.deepEqual(gcxUserFiles({ XDG_CONFIG_HOME: '' }, '/h', 'linux'), ['/h/.config/gcx/config.yaml'])
  assert.deepEqual(gcxUserFiles({ XDG_CONFIG_HOME: '/h/.config' }, '/h', 'linux'), ['/h/.config/gcx/config.yaml'])
  assert.deepEqual(gcxUserFiles({}, '/h', 'darwin'), ['/h/.config/gcx/config.yaml', '/h/Library/Application Support/gcx/config.yaml'])
  assert.deepEqual(gcxUserFiles({ XDG_CONFIG_HOME: '/x' }, '/h', 'darwin'), ['/h/.config/gcx/config.yaml', '/x/gcx/config.yaml'])
  for (const home of [undefined, '', 42]) assert.deepEqual(gcxUserFiles({ XDG_CONFIG_HOME: '/x' }, home, 'linux'), [], String(home))
})

test('filesWhy: one plain file of yours, no link above it, the one gcx names', () => {
  const MANY = 'gcx has more than one config file, or one outside your home folder'
  const LINK = "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder"
  const OWNER = "gcx's config file, or a folder above it, is not yours"
  const home = '/h'
  const files = gcxUserFiles({ XDG_CONFIG_HOME: '/h/xdg' }, home, 'linux')
  const [file, xdgFile] = files
  const row = path => [{ path, type: 'user', priority: 2, modified: false }]
  // the paths that are there, each with its kind and owner; anything else is not there
  const at = table => path => table[path] ?? { kind: 'none' }
  const mine = { '/h/.config': { kind: 'dir', uid: 7 }, '/h/.config/gcx': { kind: 'dir', uid: 7 }, [file]: { kind: 'file', uid: 7 } }
  const why = (table, rows, more = {}) => filesWhy({ files, home, uid: 7, look: at(table), rows, ...more })
  for (const [what, table, rows, want, more] of [
    ['none found and no rows', {}, [], null],
    ['one file and its row', mine, row(file), null],
    ['one file in XDG_CONFIG_HOME under home, and its row', { '/h/xdg': { kind: 'dir', uid: 7 }, '/h/xdg/gcx': { kind: 'dir', uid: 7 }, [xdgFile]: { kind: 'file', uid: 7 } }, row(xdgFile), null],
    ['no rows asked for', mine, undefined, null],
    ['the owner not known', { ...mine, [file]: { kind: 'file', uid: 9 } }, row(file), null, { uid: undefined }],
    ['two found', { ...mine, [xdgFile]: { kind: 'file', uid: 7 } }, row(file), MANY],
    ['the file a link', { ...mine, [file]: { kind: 'link', uid: 7 } }, row(file), LINK],
    ['the file a folder', { ...mine, [file]: { kind: 'dir', uid: 7 } }, row(file), LINK],
    ['~/.config a link', { ...mine, '/h/.config': { kind: 'link', uid: 7 } }, row(file), LINK],
    ['~/.config/gcx a link', { ...mine, '/h/.config/gcx': { kind: 'link', uid: 7 } }, row(file), LINK],
    ['~/.config/gcx no folder', { ...mine, '/h/.config/gcx': { kind: 'other', uid: 7 } }, row(file), LINK],
    ['the file of another uid', { ...mine, [file]: { kind: 'file', uid: 9 } }, row(file), OWNER],
    ['a folder of another uid', { ...mine, '/h/.config/gcx': { kind: 'dir', uid: 9 } }, row(file), OWNER],
    ['a row of type system', mine, [{ path: file, type: 'system' }], MANY],
    ['a row naming another path', mine, row(xdgFile), MANY],
    ['two rows', mine, [...row(file), ...row(file)], MANY],
    ['rows that are no list', mine, { path: file }, MANY],
    ['rows unread', mine, null, MANY],
    ['one found, no rows', mine, [], MANY],
    ['a row while none is found', {}, row(file), MANY],
    ['none found, one asked for', {}, undefined, MANY, { one: true }],
    ['one found, one asked for', mine, undefined, null, { one: true }],
  ]) assert.equal(why(table, rows, more), want, what)
  // the file outside home: gcx's order with XDG_CONFIG_HOME elsewhere
  const outside = gcxUserFiles({ XDG_CONFIG_HOME: '/elsewhere' }, home, 'linux')
  assert.equal(filesWhy({ files: outside, home, uid: 7, look: at({ [outside[1]]: { kind: 'file', uid: 7 } }), rows: row(outside[1]) }), MANY)
  assert.equal(filesWhy({ files: [], home: undefined, uid: 7, look: at({}), rows: [] }), MANY)
})

test('signInWay reads the way from gcx\'s view, never a value; stopWaits waits long for a browser sign-in', () => {
  const view = (grafana, cloud) => ({ contexts: { probe: { stack: 'probe', ...(cloud ? { cloud: 'probe' } : {}) } }, stacks: { probe: { grafana: { server: 'https://probe.grafana.net', ...grafana } } }, ...(cloud ? { cloud: { probe: cloud } } : {}) })
  const BROWSER = { 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'oauth-refresh-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' }
  const check = 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check'
  const R13 = `gcx's context probe holds no token and no browser sign-in: nothing pushed; ${check} says why`
  const R14 = `gcx's browser sign-in for probe goes through an address that is not Grafana Cloud's: nothing pushed; ${check} says which`
  for (const [what, v, want] of [
    ['a token', view({ token: '**REDACTED**', 'auth-method': 'token' }), { way: 'token', cloud: undefined }],
    ['a token by its auth-method alone', view({ 'auth-method': 'token' }), { way: 'token', cloud: undefined }],
    ['a token by its field alone', view({ token: '**REDACTED**' }), { way: 'token', cloud: undefined }],
    ['the browser by auth-method', view(BROWSER), { way: 'browser', cloud: undefined }],
    ['the browser by auth-method alone', view({ 'auth-method': ' OAuth ', 'proxy-endpoint': 'https://x.grafana.net' }), { way: 'browser', cloud: undefined }],
    ['the browser by oauth-token alone', view({ 'oauth-token': '**REDACTED**', 'proxy-endpoint': 'https://x.grafana.net/' }), { way: 'browser', cloud: undefined }],
    ['the browser before a token', view({ ...BROWSER, token: '**REDACTED**' }), { way: 'browser', cloud: undefined }],
    ['a token, and grafana.com through the browser', view({ token: '**REDACTED**' }, { 'auth-method': 'oauth', 'oauth-token': '**REDACTED**' }), { way: 'token', cloud: 'browser' }],
    ['a token, and a Cloud access policy token', view({ token: '**REDACTED**' }, { token: '**REDACTED**' }), { way: 'token', cloud: 'token' }],
    ['a token, and an empty grafana.com entry', view({ token: '**REDACTED**' }, {}), { way: 'token', cloud: undefined }],
    ['the browser through 127.0.0.1', view({ ...BROWSER, 'proxy-endpoint': 'http://127.0.0.1:1' }), { refusal: R14 }],
    ['the browser through another host', view({ ...BROWSER, 'proxy-endpoint': 'https://grafana.net.example.net' }), { refusal: R14 }],
    ['the browser through no address', view({ 'auth-method': 'oauth' }), { refusal: R14 }],
    ['neither', view({}), { refusal: R13 }],
    ['neither, empty fields', view({ token: '', 'oauth-token': '  ' }), { refusal: R13 }],
    ['the context missing', { contexts: {}, stacks: {} }, { refusal: R13 }],
    ['no view', null, { refusal: R13 }],
  ]) {
    const got = signInWay(v, 'probe')
    assert.deepEqual(got, want, what)
    assert.ok(!JSON.stringify(got).includes('REDACTED'), what)
  }
  assert.equal(stopWaits(view({ token: '**REDACTED**' }), 'probe'), STOP_WAITS)
  assert.equal(stopWaits(view(BROWSER), 'probe'), BROWSER_WAITS)
  assert.equal(stopWaits(view({ token: '**REDACTED**' }, { 'oauth-token': '**REDACTED**' }), 'probe'), BROWSER_WAITS)
  assert.equal(stopWaits(undefined, 'probe'), BROWSER_WAITS)
  assert.equal(stopWaits(view({ token: '**REDACTED**' }), 'other'), STOP_WAITS)
  assert.deepEqual(STOP_WAITS, { term: 2000, kill: 2000 })
  assert.deepEqual(BROWSER_WAITS, { kill: 35000, say: 'waiting up to 35 s for gcx to end, so it keeps its sign-in' })
})

test('gcxLeftovers names gcx\'s temporary files alone', () => {
  assert.deepEqual(gcxLeftovers(['config.yaml', 'config.yaml-restore-4.tmp', 'other.tmp', 'config.yaml.bak', 'config.yaml-123.tmp', 'config.yaml.tmp']), ['config.yaml-123.tmp', 'config.yaml-restore-4.tmp'])
  assert.deepEqual(gcxLeftovers([]), [])
})

test('the sign-in\'s arguments and environment: no flag answers for the person, TERM alone added', () => {
  assert.deepEqual(loginArgs('probe', 'https://probe.grafana.net'), ['login', 'probe', '--server', 'https://probe.grafana.net'])
  assert.deepEqual(SET_ARGS, [['config', 'set', 'diagnostics.telemetry', 'disabled'], ['config', 'set', 'credentials.keychain', 'off']])
  assert.deepEqual(viewArgs(), ['--no-color', 'config', 'view', '-o', 'json'])
  assert.deepEqual(pathArgs(), ['--no-color', 'config', 'path', '-o', 'json'])
  for (const args of [loginArgs('probe', 'https://probe.grafana.net'), ...SET_ARGS, viewArgs(), pathArgs()]) {
    for (const never of ['--yes', '-y', '--oauth', '--token', '--cloud-token', '--allow-server-override', '--config', '--context', '--basic-auth']) assert.ok(!args.some(a => a === never || a.startsWith(`${never}=`)), `${args.join(' ')}: ${never}`)
  }
  assert.deepEqual(SIGN_IN_PASSED, ['TERM'])
  assert.equal(SIGN_IN_TIMES, 10)
  const parent = { PATH: '/p', HOME: '/h', TERM: 'xterm-256color', GRAFANA_TOKEN: MADE_UP_TOKEN, DISPLAY: ':0', LANG: 'C.UTF-8', COLORTERM: 'truecolor', SSH_TTY: '/dev/pts/1' }
  assert.deepEqual(signInEnv(parent), { ...gcxEnv(parent), TERM: 'xterm-256color' })
  assert.deepEqual(signInEnv({ PATH: '/p', TERM: '' }), gcxEnv({ PATH: '/p' }))
  assert.deepEqual(byHand(), [
    'GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
    'GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
    'GCX_NO_UPDATE_NOTIFIER=1 gcx login <context> --server https://<stack>.grafana.net',
  ])
  assert.deepEqual(byHand('my stack', 'https://probe.grafana.net'), [
    'GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
    'GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
    "GCX_NO_UPDATE_NOTIFIER=1 gcx login 'my stack' --server https://probe.grafana.net",
  ])
})

// --- the stop that waits, runGcx run directly ---

// A fake gcx for runGcx run in this process: PATH names the fake's folder and the system's alone, and
// HOME, XDG_CONFIG_HOME and XDG_STATE_HOME are scratch folders, each put back after; so no gcx of
// the machine's is ever run, and no config of a person's is read.
async function withFake(answers, body) {
  const dir = scratch()
  const bin = fakeGcx(dir, 'ok')
  writeFileSync(join(bin, 'answers.json'), JSON.stringify(answers))
  const keys = ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME']
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]))
  try {
    Object.assign(process.env, { PATH: `${bin}:/usr/bin:/bin`, HOME: join(dir, 'home'), XDG_CONFIG_HOME: join(dir, 'xdg'), XDG_STATE_HOME: join(dir, 'state') })
    return await body({ dir, bin })
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v
    // what the fake left running, by the pids it wrote down
    for (const c of callsOf(bin)) try { process.kill(c.pid, 'SIGKILL') } catch {}
    for (const pid of existsSync(join(bin, 'children')) ? readFileSync(join(bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(dir, { recursive: true, force: true })
  }
}
const until = async (ok, ms = 10000) => { for (const end = Date.now() + ms; !ok() && Date.now() < end;) await new Promise(r => setTimeout(r, 20)) }
const readyFor = (bin, verb) => existsSync(join(bin, 'ready')) && readFileSync(join(bin, 'ready'), 'utf8').split('\n').includes(verb)
const signalsOf = bin => (existsSync(join(bin, 'signals')) ? readFileSync(join(bin, 'signals'), 'utf8') : '')
// runGcx on gcx's contexts, and a Ctrl-C to it once the fake waits: runGcx's own SIGINT listener
// alone is called, none of this process's others
async function interrupted(bin, run) {
  const before = process.listeners('SIGINT')
  const got = runGcx(contextsArgs(), run)
  const mine = process.listeners('SIGINT').filter(l => !before.includes(l))
  assert.equal(mine.length, 1)
  await until(() => readyFor(bin, 'contexts'))
  const started = Date.now()
  mine[0]('SIGINT')
  return { got: await got, ms: Date.now() - started }
}

test('runGcx stops gcx with SIGINT and waits for it', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'slow-stop' } }, async ({ dir, bin }) => {
    const run = { cwd: dir, seconds: 30, interrupted: false }
    const { got } = await interrupted(bin, run)
    assert.equal(got.how, 'interrupted')
    assert.equal(run.interrupted, true)
    assert.ok(existsSync(join(bin, 'stopped')), 'gcx ended by itself, after its write')
    assert.equal(signalsOf(bin), 'SIGINT\n')
    assert.equal(got.code, 5)
    assert.deepEqual(verbsOf(bin), ['contexts'])
    assert.equal(run.child, undefined)
    assert.equal(run.stopChild, undefined)
  })
})

test('runGcx sends SIGTERM, then SIGKILL, to a gcx that does not end', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'stubborn' } }, async ({ dir, bin }) => {
    const { got, ms } = await interrupted(bin, { cwd: dir, seconds: 30, interrupted: false })
    assert.equal(got.how, 'interrupted')
    assert.equal(signalsOf(bin), 'SIGINT\nSIGTERM\n')
    assert.equal(got.signal, 'SIGKILL')
    assert.ok(await gone(callsOf(bin)[0].pid), 'gcx is gone')
    assert.ok(ms >= STOP_WAITS.term + STOP_WAITS.kill - 200, `${ms} ms`)
    assert.ok(ms < 8000, `${ms} ms`)
  })
})

test('runGcx\'s time limit stops gcx the same way', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'stubborn' } }, async ({ dir, bin }) => {
    const started = Date.now()
    const got = await runGcx(contextsArgs(), { cwd: dir, seconds: 1, interrupted: false })
    assert.equal(got.how, 'late')
    assert.equal(signalsOf(bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(bin)[0].pid), 'gcx is gone')
    assert.ok(Date.now() - started >= 1000 + STOP_WAITS.term + STOP_WAITS.kill - 200)
  })
})

test('runGcx waits long for a gcx signed in through the browser, with no SIGTERM, and says so', { timeout: 60000 }, async () => {
  await withFake({ contexts: { mode: 'refresh' } }, async ({ dir, bin }) => {
    const { got, ms } = await interrupted(bin, { cwd: dir, seconds: 30, interrupted: false, waits: BROWSER_WAITS })
    assert.equal(got.how, 'interrupted')
    // the fake writes its file 3 s after SIGINT, past the 2 s a stop gives a gcx signed in with a token
    assert.ok(existsSync(join(bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(bin), 'SIGINT\n')
    assert.ok(ms >= 2800 && ms < 10000, `${ms} ms`)
  })
})

test('a stop ends the rest of gcx\'s group once gcx has ended', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'leader-child' } }, async ({ dir, bin }) => {
    const { got } = await interrupted(bin, { cwd: dir, seconds: 30, interrupted: false })
    assert.equal(got.how, 'interrupted')
    const children = readFileSync(join(bin, 'children'), 'utf8').trim().split('\n').map(Number)
    assert.equal(children.length, 1)
    assert.ok(await gone(children[0]), 'the child gcx left in its group is gone')
  })
})

test('no spec case reaches a gcx outside the fake: one first on this process\'s PATH, as ~/.local/bin is, is never run', { timeout: 60000 }, async () => {
  const dir = scratch()
  const trap = join(dir, 'home', '.local', 'bin')
  mkdirSync(trap, { recursive: true })
  writeFileSync(join(trap, 'gcx'), `#!/bin/sh\necho ran >> ${JSON.stringify(join(dir, 'trap-ran'))}\nexit 1\n`)
  chmodSync(join(trap, 'gcx'), 0o755)
  const path = process.env.PATH
  try {
    process.env.PATH = `${trap}:${path}`
    // runGcx run here, as the cases above run it
    await withFake({}, async ({ dir: d, bin }) => {
      const got = await runGcx(contextsArgs(), { cwd: d, seconds: 30, interrupted: false })
      assert.equal(got.code, 0)
      assert.deepEqual(verbsOf(bin), ['contexts'])
    })
    // the command, as every person's case runs it
    const p = pusher()
    try {
      const r = await piped(p, ['cloud', 'files', 'probe'])
      assert.equal(r.code, 1, r.err)
      if (SCRIPT) {
        const t = await atTerminal(p, ['cloud', 'push'], [[/\? \[y\/N\] $/, 'n\n']])
        assert.equal(t.code, 0, t.out)
        assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list'])
      }
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
    assert.ok(!existsSync(join(dir, 'trap-ran')), 'a gcx outside the fake ran')
    // valid: the trap does run when it is first on the PATH a call is given
    spawnSync(join(trap, 'gcx'), [], { env: { PATH: '/usr/bin:/bin' } })
    assert.ok(existsSync(join(dir, 'trap-ran')))
  } finally {
    process.env.PATH = path
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the guided sign-in, at a terminal ---

// A person for the guided sign-in: gcx's config as `state` (a fresh gcx's by default), its sign-in
// as `login` says (`{ mode, proxy }`), the other calls as `answers` say, and TERM as a terminal sets
// it. `gcxDir` is where gcx keeps its user file.
function signer(login = {}, state = FRESH, answers = {}, seconds = '30') {
  const p = pusher({ ...answers, login }, ONE, seconds)
  writeFileSync(join(p.bin, 'state.json'), JSON.stringify(state))
  p.env.TERM = 'xterm-256color'
  p.gcxDir = join(p.env.HOME, '.config', 'gcx')
  return p
}
const stateOf = p => JSON.parse(readFileSync(join(p.bin, 'state.json'), 'utf8'))
const ADDRESS = /\(not shown as you type\): $/
const START = /start gcx's sign-in\? \[y\/N\] $/
const KEEP = /keep these for context probe in .*\? \[y\/N\] $/
// the steps of a sign-in with a token: the address, the yes, then gcx's own questions, the token
// typed at its unseen prompt; `cloud` is the pick at grafana.com's question (3 skips it)
const GUIDED = (typed = MADE_UP_TOKEN, cloud = '3') => [
  [ADDRESS, 'https://probe.grafana.net\n'],
  [START, 'y\n'],
  [/ {2}3\. Service account token\n/, '3\n'],
  [/Service account token: $/, `${typed}\r`],
  [/ {2}3\. Skip\n/, `${cloud}\n`],
]
const PROBE = 'https://probe.grafana.net'
// what push prints from the offer to the yes, for probe
const OFFER = [
  "gcx has no stack yet: cloud push can start gcx's own sign-in, in this terminal",
  "your stack's address, from your browser's bar (not shown as you type): ",
  `${PROBE}, as gcx's context probe`,
  'cloud push runs these, the same as by hand:',
  '  GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
  `  GCX_NO_UPDATE_NOTIFIER=1 gcx login probe --server ${PROBE}`,
  'keychain off holds for every later gcx sign-in of yours on this machine: gcx keeps each token in its file, where any program you run can read it',
  'after the yes, gcx asks you itself: pick "Service account token", paste the token of a service account with the role Editor, then pick "Skip"; if gcx asks "Save the context anyway?", answer no',
]
// gcx's own words at its sign-in with a token, as the fake asks, with what the terminal echoes
const GCX_ASKS = [
  'Creating new context "probe"',
  'Authentication method',
  '  1. OAuth (browser)',
  '  2. OAuth (browser on another computer)',
  '  3. Service account token',
  '3',
  'Service account token: ',
  'Also log in to Grafana Cloud (grafana.com)?',
  '  1. OAuth (browser)',
  '  2. Paste a Cloud Access Policy token',
  '  3. Skip',
]
const SIGNED_VERBS = ['contexts', 'view', 'path', 'set', 'set', 'login', 'contexts', 'view']
const NO_STACK = 'gcx has no context with a stack: sign gcx in to yours as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing written'
// what the gate prints where it offers no sign-in
const noOffer = why => `cloud push starts gcx's sign-in only where gcx has nothing yet: ${why}\n${BY_HAND}\n${NO_STACK}\n`
const sends = (p, verb, sig) => () => {
  if (!readyFor(p.bin, verb)) return false
  process.kill(callsOf(p.bin).find(c => verbOf(c.argv) === verb).ppid, sig)
  return true
}

test('cloud push with gcx\'s empty default: the address unseen, the three lines and the yes, gcx\'s own sign-in with the terminal, then today\'s push', { skip: noScript, timeout: 60000 }, async () => {
  const p = signer()
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [...GUIDED(), [KEEP, 'y\n'], [SURE, 'yes\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(r.out, [
      ...OFFER,
      "start gcx's sign-in? [y/N] y",
      ...GCX_ASKS,
      '3',
      `Logged in to ${PROBE}`,
      'gcx is signed in to probe with a service account token',
      `gcx's only stack is probe, at ${PROBE}: asking it for its Grafana's version (gcx has 30 s for each answer)`,
      'probe runs Grafana 13.3.1',
      'no target file for probe: asking it for its data sources, for the Metrics, Logs and Traces menus',
      'Metrics (prometheus): Target Prometheus A (uid target-prom-a), the stack\'s default, the only one',
      'Logs (loki): Target Loki A (uid target-logs-a), the only one',
      'Traces (tempo): Target Tempo A (uid target-traces-a), the only one',
      `keep these for context probe in ${p.target}? [y/N] y`,
      `kept in ${p.target}, readable by you alone (mode 600)`,
      'by hand, cloud learn does this step: node scripts/grafana.mjs cloud learn probe',
      `wrote the 5 files to ${p.push}`,
      'asking probe to check the 5 files (gcx\'s validate)',
      `no errors; what goes to probe, at ${PROBE}:`,
      '  the folder skyggn, and in it skyggn-overview, skyggn-session, skyggn-start and skyggn-usage',
      '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
      '  each Metrics, Logs and Traces menu on the source picked above',
      'by hand, the push is:',
      `  GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p ${p.push} --omit-manager-fields`,
      'replace the folder skyggn and its 4 dashboards in probe, edits made there included? [y/N] yes',
      'pushing the 5 to probe',
      'pushed 5 of 5 to probe: one push serves every machine that sends to it',
      `open ${PROBE}/d/skyggn-overview`,
      '',
    ].join('\n'))
    const calls = callsOf(p.bin)
    assert.deepEqual(calls.map(c => verbOf(c.argv)), [...SIGNED_VERBS, 'health', 'list', 'validate', 'push'])
    assert.deepEqual(calls.slice(0, 8).map(c => c.argv), [contextsArgs(), viewArgs(), pathArgs(), ...SET_ARGS, loginArgs('probe', PROBE), contextsArgs(), viewArgs()])
    // the sign-in alone has the terminal, and TERM beside the allow-list
    for (const c of calls) {
      const login = verbOf(c.argv) === 'login'
      assert.deepEqual(c.tty, login ? [true, true, true] : [false, false, false], c.argv.join(' '))
      assert.deepEqual(c.env, login ? { ...ENV(p), TERM: 'xterm-256color' } : ENV(p), c.argv.join(' '))
    }
    // nothing echoed where the address was typed
    assert.ok(r.out.includes("(not shown as you type): \nhttps://probe.grafana.net, as gcx's context probe\n"), r.out)
    // the token reached gcx alone: in its file, never on the screen
    noSpelling(r.out, MADE_UP_TOKEN)
    const state = stateOf(p)
    assert.equal(state.stacks.probe.grafana.token, MADE_UP_TOKEN)
    assert.deepEqual([state.diagnostics, state.credentials, state.contexts.probe], [{ telemetry: 'disabled' }, { keychain: 'off' }, { stack: 'probe' }])
    assert.deepEqual(readdirSync(p.gcxDir), ['config.yaml'])
    assert.deepEqual(readdirSync(p.tmp), [])
    assert.ok(!r.out.includes('a hint line'), r.out)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('the sign-in is not started without a typed yes: n, Enter, Ctrl-D and any other word write nothing and end 0; Ctrl-C ends 1, and so does a token pasted there', { skip: noScript, timeout: 120000 }, async () => {
  const PASTED = 'that looked like a token, and your terminal showed it as you pasted it: clear the screen; gcx asks for the token itself, after the yes; nothing written'
  for (const [typed, code] of [['n\n', 0], ['\n', 0], ['\u0004', 0], ['sure\n', 0], ['no\n', 0], ['\u0003', 1], [`${MADE_UP_TOKEN}\n`, 1], [`  paste ${MADE_UP_TOKEN.toUpperCase()}\n`, 1]]) {
    const p = signer()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, typed]])
      assert.equal(r.code, code, `${JSON.stringify(typed)}: ${r.out}`)
      assert.ok(r.out.endsWith('nothing written\n') && r.out.includes("start gcx's sign-in? [y/N] "), `${JSON.stringify(typed)}: ${r.out}`)
      assert.ok(!r.out.includes('Creating new context'), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'], JSON.stringify(typed))
      assert.deepEqual(stateOf(p), FRESH)
      nothingWritten(p, JSON.stringify(typed))
      // a token at the question: the terminal's echo showed it, and the line after says so without it
      if (/glsa_/i.test(typed)) assert.ok(r.out.endsWith(`[y/N] ${typed}${PASTED}\n`), r.out)
      else assert.ok(!r.out.includes(PASTED), r.out)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('Ctrl-C at the address, or more than one line pasted there, asks nothing more and writes nothing', { skip: noScript, timeout: 60000 }, async () => {
  for (const [typed, line] of [['\u0003', 'nothing written'], [`${PROBE}\nextra\n`, 'more than one line came: nothing written, and nothing of it was shown'], [`${PROBE}\n${MADE_UP_TOKEN}\n`, 'more than one line came: nothing written, and nothing of it was shown']]) {
    const p = signer()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, typed]])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`(not shown as you type): \n${line}\n`), r.out)
      assert.ok(!r.out.includes('probe.grafana.net') && !r.out.includes('extra'), r.out)
      noSpelling(r.out, MADE_UP_TOKEN)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'])
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('each refused address is never shown, and nothing runs after it', { skip: noScript, timeout: 90000 }, async () => {
  const R2 = "that looks like a token, not your stack's address (not shown): gcx asks for the token itself, after the yes; nothing written"
  const R3 = "that is no Grafana Cloud stack's address, https://<stack>.grafana.net (not shown): for another address, sign gcx in by hand as docs/grafana.md says (Pushed with gcx); nothing written"
  for (const [typed, line, state] of [
    ['', 'no address given: nothing written'],
    [MADE_UP_TOKEN, R2],
    ['GLSA_MADEUP_upper_SPELLING', R2],
    ['http://probe.grafana.net', R3],
    ['https://probe.grafana.net:443', R3],
    [PROBE, 'gcx has a context probe already: sign gcx in by hand under another name as docs/grafana.md says (Pushed with gcx); nothing written', { ...FRESH, contexts: { default: {}, probe: {} } }],
  ]) {
    const p = signer({}, state)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${typed}\n`]])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`(not shown as you type): \n${line}\n`), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'], typed)
      if (typed.startsWith('http')) for (const s of [typed, typed.toLowerCase(), typed.toUpperCase()]) assert.ok(!r.out.includes(s), r.out)
      else if (typed) noSpelling(r.out, typed)
      nothingWritten(p, typed)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push offers no sign-in on a gcx that holds something, or whose file it cannot check: today\'s line and the three lines by hand', { skip: noScript, timeout: 120000 }, async () => {
  const HELD = "gcx's config holds a stack, a Grafana Cloud entry, a context in use or a keychain choice other than off"
  const VIEW = 'gcx config view gave no answer cloud push could read'
  const MANY = 'gcx has more than one config file, or one outside your home folder'
  const LINK = "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder"
  const twoRows = p => JSON.stringify([{ path: join(p.gcxDir, 'config.yaml'), type: 'user' }, { path: '/etc/xdg/gcx/config.yaml', type: 'system' }])
  const file = (path, text = GCX_FIRST_FILE) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text, { mode: 0o600 }) }
  for (const [what, why, verbs, state, answers = {}, setup = () => {}] of [
    ['a stack entry with a token and no server', HELD, ['contexts', 'view'], { ...FRESH, contexts: { default: {}, probe: { stack: 'probe' } }, stacks: { probe: { grafana: { token: MADE_UP_TOKEN } } } }],
    ['a grafana.com entry', HELD, ['contexts', 'view'], { ...FRESH, cloud: { probe: { token: MADE_UP_TOKEN } } }],
    ['a context naming no stack there', HELD, ['contexts', 'view'], { ...FRESH, contexts: { default: { stack: 'gone' } } }],
    ['the keychain turned on', HELD, ['contexts', 'view'], { ...FRESH, credentials: { keychain: 'on' } }],
    ['gcx config view fails', VIEW, ['contexts', 'view'], FRESH, { view: { mode: 'fail', code: 1 } }],
    ['gcx config view is no JSON', VIEW, ['contexts', 'view'], FRESH, { view: { out: 'Error: not JSON\n' } }],
    ['gcx config path lists two rows', MANY, ['contexts', 'view', 'path'], FRESH, {}, p => writeFileSync(join(p.bin, 'answers.json'), JSON.stringify({ login: {}, path: { out: twoRows(p) } }))],
    ['gcx config path lists a system file', MANY, ['contexts', 'view', 'path'], FRESH, { path: { out: JSON.stringify([{ path: '/etc/xdg/gcx/config.yaml', type: 'system' }]) } }],
    ['gcx config path fails', MANY, ['contexts', 'view', 'path'], FRESH, { path: { mode: 'fail', code: 1 } }],
    ['gcx config path is no JSON', MANY, ['contexts', 'view', 'path'], FRESH, { path: { out: 'Error: not JSON\n' } }],
    ['a file in both of gcx\'s places', MANY, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.gcxDir, 'config.yaml')); file(join(p.env.XDG_CONFIG_HOME, 'gcx', 'config.yaml')) }],
    ['the user file a link', LINK, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.gcxDir, 'real.yaml')); symlinkSync(join(p.gcxDir, 'real.yaml'), join(p.gcxDir, 'config.yaml')) }],
    ['$HOME/.config a link', LINK, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.dir, 'elsewhere', 'gcx', 'config.yaml')); mkdirSync(p.env.HOME); symlinkSync(join(p.dir, 'elsewhere'), join(p.env.HOME, '.config')) }],
  ]) {
    const p = signer({}, state, answers)
    try {
      setup(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.equal(r.out, noOffer(why), what)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      noSpelling(r.out, MADE_UP_TOKEN)
      nothingWritten(p, what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // this command's error output elsewhere: gcx's sign-in would write there, so none is offered
  const p = signer()
  const err = join(p.dir, 'err.txt')
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [], c => `exec ${c} 2>${err}`)
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, `cloud push starts gcx's sign-in only where gcx has nothing yet: this command's error output is not the terminal, where gcx's sign-in writes\n${BY_HAND}\n`)
    assert.equal(readFileSync(err, 'utf8'), `${NO_STACK}\n`)
    assert.deepEqual(verbsOf(p.bin), ['contexts'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
  // valid: the same gcx with nothing in it is offered the sign-in
  const fresh = signer()
  try {
    const r = await atTerminal(fresh, ['cloud', 'push'], [[ADDRESS, '\u0003']])
    assert.ok(r.out.startsWith(`${OFFER[0]}\n${OFFER[1]}`), r.out)
  } finally {
    rmSync(fresh.dir, { recursive: true, force: true })
  }
})

test('cloud push stops when gcx cannot set a key, when its file becomes a link after the sets, and at a Ctrl-C during a set', { skip: noScript, timeout: 60000 }, async () => {
  const before = [[ADDRESS, `${PROBE}\n`], [START, 'y\n']]
  for (const [what, answers, more, line] of [
    ['a set that fails', { set: { mode: 'fail', code: 2 } }, [], 'gcx could not set diagnostics.telemetry (gcx exit 2): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed'],
    ['the file a link after the sets', { set: { link: true } }, [], "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder, after gcx config set: nothing pushed"],
    ['a Ctrl-C during a set', { set: { mode: 'slow-stop' } }, p => [[/y\n/, '\u0003', () => readyFor(p.bin, 'set')]], 'nothing pushed'],
  ]) {
    const p = signer({}, FRESH, answers)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [...before, ...(typeof more === 'function' ? more(p) : more)])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${what}: ${r.out}`)
      assert.ok(!verbsOf(p.bin).includes('login'), what)
      assert.ok(noGcxWords(r.out), r.out)
      assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')), what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('exit 0 from gcx\'s sign-in is no proof: an abort, another address, or no sign-in in its file stops before the stack is asked', { skip: noScript, timeout: 60000 }, async () => {
  const check = 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check'
  for (const [mode, steps, line, verbs] of [
    ['abort', GUIDED().slice(0, 3), 'gcx saved no sign-in for probe (gcx exit 0): nothing pushed; run node scripts/grafana.mjs cloud push again to sign in', SIGNED_VERBS.slice(0, 7)],
    ['wrong-server', GUIDED(), `gcx's context probe is not at ${PROBE}: nothing pushed; ${check} says where it is`, SIGNED_VERBS.slice(0, 7)],
    ['none', GUIDED(), `gcx's context probe holds no token and no browser sign-in: nothing pushed; ${check} says why`, SIGNED_VERBS],
  ]) {
    const p = signer({ mode })
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, 1, `${mode}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${mode}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, mode)
      noSpelling(r.out, MADE_UP_TOKEN)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a failed sign-in shows gcx\'s own words, and only that call\'s', { skip: noScript, timeout: 30000 }, async () => {
  const p = signer({ mode: 'fail' })
  try {
    const r = await atTerminal(p, ['cloud', 'push'], GUIDED().slice(0, 2))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('[y/N] y\nError: authentication failed (made up)\ngcx did not sign in to probe (gcx exit 3): nothing pushed; what gcx printed above says why\n'), r.out)
    assert.equal(r.out.split('a hint line').length, 1, r.out)
    noSpelling(r.out, MADE_UP_TOKEN)
    assert.deepEqual(verbsOf(p.bin), SIGNED_VERBS.slice(0, 6))
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a browser sign-in is said plainly and asked about, and so is a grafana.com sign-in kept beside a token', { skip: noScript, timeout: 120000 }, async () => {
  const BROWSER_SAID = 'gcx is signed in to probe through your browser: gcx now acts as you there, with your own role, and keeps that sign-in in its file'
  const GO = /go on with the browser sign-in\? \[y\/N\] $/
  const browserSteps = [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/Verification code: MADE-UP-CODE\n/, '\n']]
  // a yes goes on to today's push, to its end
  const yes = signer({ mode: 'browser' })
  try {
    const r = await atTerminal(yes, ['cloud', 'push'], [...browserSteps, [GO, 'y\n'], [KEEP, 'y\n'], [SURE, 'y\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes(`\nLogged in to ${PROBE}\n${BROWSER_SAID}\ngo on with the browser sign-in? [y/N] y\ngcx's only stack is probe, at ${PROBE}: asking`), r.out)
    assert.ok(r.out.endsWith(`open ${PROBE}/d/skyggn-overview\n`), r.out)
    assert.deepEqual(verbsOf(yes.bin), [...SIGNED_VERBS, 'health', 'list', 'validate', 'push'])
  } finally {
    rmSync(yes.dir, { recursive: true, force: true })
  }
  for (const [what, login, steps, code, end, verbs] of [
    ['a no', { mode: 'browser' }, [...browserSteps, [GO, 'n\n']], 0, `${BROWSER_SAID}\ngo on with the browser sign-in? [y/N] n\nnothing pushed: gcx keeps the browser sign-in for probe, and a later cloud push takes it as gcx's only stack; docs/grafana.md says how to sign in with a service account's token instead (Pushed with gcx)\n`, SIGNED_VERBS],
    ['Ctrl-C at the question', { mode: 'browser' }, [...browserSteps, [GO, '\u0003']], 1, '\nnothing pushed\n', SIGNED_VERBS],
    ['a sign-in through an address not Grafana Cloud\'s', { mode: 'browser', proxy: 'http://127.0.0.1:1' }, browserSteps, 1, `\ngcx's browser sign-in for probe goes through an address that is not Grafana Cloud's: nothing pushed; GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says which\n`, SIGNED_VERBS],
    ['grafana.com through the browser, and a no', {}, [...GUIDED(MADE_UP_TOKEN, '1'), [/kept\? \[y\/N\] $/, 'n\n']], 0, "gcx is signed in to probe with a service account token\ngcx is also signed in to grafana.com for probe through your browser: gcx acts as you there, with your own role, and keeps that sign-in in its file\ngo on with that grafana.com sign-in kept? [y/N] n\nnothing pushed: gcx keeps the grafana.com sign-in for probe, and a later cloud push takes probe as gcx's only stack; docs/grafana.md says how to sign in with Skip at grafana.com instead (Pushed with gcx)\n", SIGNED_VERBS],
    ['a Cloud access policy token, and a yes', {}, [...GUIDED(MADE_UP_TOKEN, '2'), [/Grafana Cloud API token: $/, 'glc_spec_MADEUP_cap\r'], [/kept\? \[y\/N\] $/, 'y\n'], [KEEP, 'n\n']], 0, 'gcx is signed in to probe with a service account token\ngcx also keeps a Cloud access policy token for probe in its file\ngo on with that grafana.com sign-in kept? [y/N] y\n', [...SIGNED_VERBS, 'health', 'list']],
  ]) {
    const p = signer(login)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, code, `${what}: ${r.out}`)
      if (what.endsWith('a yes')) {
        assert.ok(r.out.includes(end), `${what}: ${r.out}`)
        assert.ok(r.out.endsWith('nothing kept: nothing pushed\n'), `${what}: ${r.out}`)
        noSpelling(r.out, 'glc_spec_MADEUP_cap')
      } else assert.ok(r.out.endsWith(end), `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      noSpelling(r.out, MADE_UP_TOKEN)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('after a guided sign-in, a later stop says nothing pushed, since gcx\'s file was written', { skip: noScript, timeout: 30000 }, async () => {
  const p = signer({}, FRESH, { health: { mode: 'fail', code: 3 } })
  try {
    const r = await atTerminal(p, ['cloud', 'push'], GUIDED())
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`asking it for its Grafana's version (gcx has 30 s for each answer)\nprobe refused gcx's sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed\n`), r.out)
    assert.deepEqual(verbsOf(p.bin), [...SIGNED_VERBS, 'health'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a gcx gone before its sign-in, or one that cannot list its contexts or show its view after it, stops before the stack is asked: nothing pushed', { skip: noScript, timeout: 60000 }, async () => {
  for (const [what, answers, steps, line, verbs] of [
    ['gcx gone after its second key', { set: { vanish: true, from: 2 } }, GUIDED().slice(0, 2), 'gcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing pushed', SIGNED_VERBS.slice(0, 5)],
    ['its contexts failing after the sign-in', { contexts: { from: 2, mode: 'fail', code: 1 } }, GUIDED(), 'gcx did not list its contexts (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed', SIGNED_VERBS.slice(0, 7)],
    ['its view failing after the sign-in', { view: { from: 2, mode: 'fail', code: 1 } }, GUIDED(), 'gcx config view gave no answer cloud push could read: nothing pushed', SIGNED_VERBS],
  ]) {
    const p = signer({}, FRESH, answers)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${what}: ${r.out}`)
      assert.equal(r.out.split(line).length, 2, `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      assert.ok(noGcxWords(r.out), `${what}: ${r.out}`)
      assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')), what)
      assert.deepEqual(readdirSync(p.tmp), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a SIGTERM while the gate reads gcx\'s view: gcx asked to end and waited for, then exit 143 with the run\'s line alone, once', { skip: noScript, timeout: 60000 }, async () => {
  for (let i = 0; i < 3; i++) {
    const p = signer({}, FRESH, { view: { mode: 'slow-stop' } })
    try {
      // the shell says start, then runs the command in its place
      const r = await atTerminal(p, ['cloud', 'push'], [[/^start\n/, '', sends(p, 'view', 'SIGTERM')]], c => `echo start; exec ${c}`)
      assert.equal(r.code, 143, `${i}: ${r.out}`)
      // neither the gate's reason nor the lines by hand: the flow's own end prints nothing once the run is ending
      assert.equal(r.out, 'start\nnothing written\n', `${i}: ${r.out}`)
      assert.equal(signalsOf(p.bin), 'SIGINT\n', i)
      assert.ok(existsSync(join(p.bin, 'stopped')), `${i}: gcx ended by itself`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view'], i)
      assert.deepEqual(readdirSync(p.tmp), [], i)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a stop during gcx\'s sign-in waits for gcx, and names a temporary file it left', { skip: noScript, timeout: 180000 }, async () => {
  const R15 = 'stopped while gcx signed in: nothing pushed; run node scripts/grafana.mjs cloud push again'
  const typedAt = p => [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '\u0003', () => readyFor(p.bin, 'login')]]
  // a Ctrl-C while gcx waits: gcx asked to end, and its end waited for
  const slow = signer({ mode: 'slow-stop' })
  try {
    const r = await atTerminal(slow, ['cloud', 'push'], typedAt(slow))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`\n${R15}\n`), r.out)
    assert.ok(existsSync(join(slow.bin, 'stopped')), 'gcx ended by itself')
    assert.equal(signalsOf(slow.bin), 'SIGINT\n')
    assert.deepEqual(verbsOf(slow.bin), SIGNED_VERBS.slice(0, 6))
  } finally {
    rmSync(slow.dir, { recursive: true, force: true })
  }
  // a gcx that does not end: SIGTERM, then SIGKILL, and the temporary copy it left named, never deleted
  const stubborn = signer({ mode: 'stubborn-tmp' })
  try {
    const r = await atTerminal(stubborn, ['cloud', 'push'], typedAt(stubborn))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`\ngcx left config.yaml-123456.tmp in ${stubborn.gcxDir}, which may hold a token: delete it\n${R15}\n`), r.out)
    assert.equal(signalsOf(stubborn.bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(stubborn.bin).at(-1).pid), 'gcx is gone')
    assert.deepEqual(readdirSync(stubborn.gcxDir).sort(), ['config.yaml', 'config.yaml-123456.tmp'])
  } finally {
    rmSync(stubborn.dir, { recursive: true, force: true })
  }
  // a sign-in past its limit: ten times gcx's seconds
  const late = signer({ mode: 'hang' }, FRESH, {}, '1')
  try {
    const r = await atTerminal(late, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n']], undefined, 40000)
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith("\ngcx's sign-in did not end in 10 s and was stopped: nothing pushed; run node scripts/grafana.mjs cloud push again (SKYGGN_GRAFANA_GCX_SECONDS gives it ten times its value)\n"), r.out)
    assert.ok(r.ms < 15000, `${r.ms} ms`)
    assert.deepEqual(fakesRunning(late.bin), [])
  } finally {
    rmSync(late.dir, { recursive: true, force: true })
  }
  // SIGTERM to the command while gcx signs in, five times: gcx asked to end first, then exit 143
  // with the line printed once
  for (let i = 0; i < 5; i++) {
    const p = signer({ mode: 'slow-stop' })
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '', sends(p, 'login', 'SIGTERM')]])
      assert.equal(r.code, 143, `${i}: ${r.out}`)
      assert.ok(r.out.endsWith(`[y/N] y\n${R15}\n`), `${i}: ${r.out}`)
      assert.equal(r.out.split(R15).length, 2, `${i}: ${r.out}`)
      assert.ok(signalsOf(p.bin).startsWith('SIGINT\n'), i)
      assert.ok(existsSync(join(p.bin, 'stopped')), `${i}: gcx ended by itself`)
      assert.ok(await gone(callsOf(p.bin).at(-1).pid), `${i}: gcx is gone`)
      assert.deepEqual(readdirSync(p.tmp), [], i)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // SIGTERM to a gcx that leaves its temporary copy: the run's end names it, once, and the flow
  // prints nothing of its own once the run is ending
  const left = signer({ mode: 'stubborn-tmp' })
  try {
    const r = await atTerminal(left, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '', sends(left, 'login', 'SIGTERM')]])
    assert.equal(r.code, 143, r.out)
    assert.ok(r.out.endsWith(`[y/N] y\ngcx left config.yaml-123456.tmp in ${left.gcxDir}, which may hold a token: delete it\n${R15}\n`), r.out)
    assert.equal(r.out.split('gcx left ').length, 2, r.out)
    assert.equal(signalsOf(left.bin), 'SIGINT\nSIGTERM\n')
  } finally {
    rmSync(left.dir, { recursive: true, force: true })
  }
})

test('a stop during any gcx call of cloud push waits for gcx, a while longer for a stack signed in through the browser', { skip: noScript, timeout: 90000 }, async () => {
  // a Ctrl-C while the stack is asked for its health
  const health = pusher({ health: { mode: 'slow-stop' } })
  try {
    const r = await atTerminal(health, ['cloud', 'push'], [[/for each answer\)\n/, '\u0003', () => readyFor(health.bin, 'health')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('nothing written\n'), r.out)
    assert.ok(existsSync(join(health.bin, 'stopped')), 'gcx ended by itself')
    assert.equal(signalsOf(health.bin), 'SIGINT\n')
    nothingWritten(health, 'health')
  } finally {
    rmSync(health.dir, { recursive: true, force: true })
  }
  // SIGTERM while gcx pushes, and a gcx that does not end
  const push = pusher({ push: { mode: 'stubborn' } }, ONE, '60')
  try {
    learned(push)
    const r = await atTerminal(push, ['cloud', 'push'], [[SURE, 'y\n'], [/pushing the 5 to probe\n/, '', sends(push, 'push', 'SIGTERM')]])
    assert.equal(r.code, 143, r.out)
    assert.ok(r.out.endsWith('pushing the 5 to probe\nstopped while gcx pushed: some of the 5 may be in probe; run node scripts/grafana.mjs cloud push probe again to push all 5\n'), r.out)
    assert.equal(signalsOf(push.bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(push.bin).at(-1).pid), 'gcx is gone')
    assert.deepEqual(readdirSync(push.tmp), [])
  } finally {
    rmSync(push.dir, { recursive: true, force: true })
  }
  // a stack signed in through the browser by hand: the stop says it waits, and gcx keeps its write
  const view = { contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' } } } }
  const browser = pusher({ view: { out: JSON.stringify(view) }, health: { mode: 'refresh' } })
  try {
    const r = await atTerminal(browser, ['cloud', 'push'], [[/for each answer\)\n/, '\u0003', () => readyFor(browser.bin, 'health')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('\nwaiting up to 35 s for gcx to end, so it keeps its sign-in\nnothing written\n'), r.out)
    assert.ok(existsSync(join(browser.bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(browser.bin), 'SIGINT\n')
  } finally {
    rmSync(browser.dir, { recursive: true, force: true })
  }
})

// gcx's view of a stack signed in through the browser, by hand
const BROWSER_VIEW = { contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' } } } }

test('the terminal closed while gcx asks a stack signed in through the browser: the long stop still ends gcx, and the run\'s folder is removed', { skip: noScript, timeout: 90000 }, async () => {
  const p = pusher({ view: { out: JSON.stringify(BROWSER_VIEW) }, health: { mode: 'stubborn' } })
  let health
  try {
    const command = `exec ${[process.execPath, CLI, 'cloud', 'push'].map(a => `'${a}'`).join(' ')}`
    const term = spawn(SCRIPT, ['-qec', command, '/dev/null'], { cwd: p.repo, env: p.env })
    term.stdout.resume()
    await until(() => readyFor(p.bin, 'health'), 20000)
    health = callsOf(p.bin).find(c => verbOf(c.argv) === 'health')
    assert.ok(health, 'gcx was asked for the stack\'s health')
    // the terminal gone: the command gets SIGHUP, and every write to the terminal fails
    term.kill('SIGKILL')
    await until(() => !alive(health.ppid), BROWSER_WAITS.kill + 8000)
    assert.ok(await gone(health.ppid), 'the command ended')
    assert.ok(await gone(health.pid), 'gcx was made to end')
    // the browser's stop: SIGINT, then SIGKILL alone
    assert.equal(signalsOf(p.bin), 'SIGINT\n')
    assert.deepEqual(readdirSync(p.tmp), [], "the run's folder removed")
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health'])
  } finally {
    for (const pid of health ? [health.pid, health.ppid] : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud learn reads gcx\'s view first, and waits long for a stack signed in through the browser, with no SIGTERM, and says so', { skip: noScript, timeout: 60000 }, async () => {
  const p = person('refresh')
  writeFileSync(join(p.bin, 'answers.json'), JSON.stringify({ view: { out: JSON.stringify(BROWSER_VIEW) } }))
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/to answer\)\n/, '\u0003', () => readyFor(p.bin, 'list')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('\nwaiting up to 35 s for gcx to end, so it keeps its sign-in\nnothing written\n'), r.out)
    // the fake writes its file 3 s after SIGINT, past the 2 s a stop gives a gcx signed in with a token
    assert.ok(existsSync(join(p.bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(p.bin), 'SIGINT\n')
    assert.deepEqual(callsOf(p.bin).map(c => c.argv), [viewArgs(), gcxArgs('probe')])
    nothingWritten(p, 'learn')
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a word shaped like a token is refused before anything runs, and never printed', async () => {
  const words = ['glsa_x', 'glc_abc', '0123456789abcdef0123456789abcdef', 'GLSA_MADEUP_upper_SPELLING', MADE_UP_TOKEN, 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl']
  const p = person('ok')
  try {
    for (const args of [
      ['cloud', 'push', 'glsa_x'], ['cloud', 'push', 'probe', 'glc_abc'], ['cloud', 'push', '--to=glsa_abc'], ['cloud', 'push', '--glsa_abc'], ['cloud', 'push', '--token'], ['cloud', 'push', '--password=x'],
      ['cloud', 'push', '--', 'glsa_x'], ['cloud', 'files', '0123456789abcdef0123456789abcdef'], ['cloud', 'learn', 'GLSA_MADEUP_upper_SPELLING'], ['cloud', 'files', 'probe', MADE_UP_TOKEN],
      ['--', 'cloud', 'push', MADE_UP_TOKEN], ['--yes', 'cloud', 'push', MADE_UP_TOKEN], ['cloud', 'push', '--to=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl'],
      // after a flag that takes a value, given without =: cloud is still the first word the parser takes
      ['--settings', '/nowhere', 'cloud', 'push', MADE_UP_TOKEN], ['--keep', '30', 'cloud', 'files', MADE_UP_TOKEN], ['--identity', 'keep', 'cloud', 'learn', MADE_UP_TOKEN],
    ]) {
      const r = await piped(p, args)
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', TOKEN_REFUSAL], args.join(' '))
      for (const w of words) if (args.some(a => a.includes(w))) noSpelling(r.err, w)
    }
    assert.deepEqual(callsOf(p.bin), [])
    assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')))
    // real names reach the command's own lines
    for (const name of ['prod-eu', 'my_stack', 'cloud', 'a-really-long-context-name-with-dashes-and-digits-2026']) {
      const r = await piped(p, ['cloud', 'files', name])
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', `no target file for context ${name} at ${join(p.dir, 'cfg', 'targets', `${name}.json`)}: node scripts/grafana.mjs cloud learn ${name} writes it`], name)
    }
    // a command other than cloud keeps its own line for a token flag
    const r = await piped(p, ['status', '--token=x'])
    assert.equal(r.code, 1)
    assert.notEqual(r.err.trim(), TOKEN_REFUSAL)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})
