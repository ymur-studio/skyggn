// `node scripts/grafana.mjs cloud push [<context>]`, `cloud learn <context>` and `cloud files
// <context>`: the dashboards for a Grafana Cloud stack, pushed with gcx. The pure part
// (scripts/lib/grafana-cloud.mjs) is driven with gcx's own answers, copied from a real gcx 1.9.1
// against a scratch Grafana 13.3.1 with made-up names and uids, the empty answer included. The
// command runs with a fake gcx on the PATH and, at a terminal, through script(1) (cloud-fakes.mjs).
// Here, on every change: the pure part, and one case at a terminal for each promise of SECURITY.md:
// no terminal, nothing without a typed yes, a line typed ahead dropped, the stop at a signal, the
// stop order, the sign-in's arguments, and the gate that never opens gcx's file. The sign-in's walk,
// the Ctrl-C and gcx-failure cases and the long stops are in slow/grafana-cloud-signin.spec.mjs.
// Nothing here reaches a network or a real gcx: every call's PATH names the fake's folder before the
// system's alone. A Ctrl-C typed between two of push's steps, when neither a question nor gcx is
// waiting, cannot be timed from here: that gcx is then never started is held by runGcx run directly.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import {
  BROWSER_WAITS, GCX_SET, GCX_VARIABLES, GRAFANA_OVERRIDES, GRANT, PASSED, PICKERS, SET_ARGS, SIGN_IN_PASSED, SIGN_IN_TIMES, STOP_WAITS, TOKEN_REFUSAL, byHand, cloudCommand, cloudTokenRefusal,
  contextRefusal, contextsArgs, filesWhy, gcxArgs, gcxEnv, gcxLeftovers, gcxLine, gcxSecondsOf, gcxUserFiles, gcxVariableRefusal, healthArgs, heldIn, keptListed, likely, loginArgs, majorOf,
  manifestsFor, pathArgs, pickContext, pickSources, plain, pushArgs, pushCount, pushFolder, pushQuestion, pushRows, runGcx, sameServer, shellArg, shownServer, signInEnv, signInWay, stackAddress,
  stacksOf, stopWaits, strayFiles, targetFile, targetOf, targetWrong, tokenShaped, validateArgs, viewArgs,
} from '../lib/grafana-cloud.mjs'
import { config } from '../lib/grafana.mjs'
import { readLogger } from './fakes.mjs'
import {
  ADDRESS, atTerminal, callsOf, CLI, contexts, EMPTY, ENV, FAKE_ANSWERS, fakeGcx, filesUnder, FRESH, gone, interrupted, KEEP, learned, MADE_UP_TOKEN, modeOf, noGcxWords, noScript, noSpelling,
  nothingWritten, OFFER, ONE, person, piped, pusher, ROOT, scratch, SCRIPT, SEVERAL, signalsOf, signer, source, STACK, SURE, TARGET, verbsOf, withFake,
} from './cloud-fakes.mjs'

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
  // an address that holds what is never printed, with no scheme in front: refused, and not repeated, with what to do about
  // a name gcx's config can hold; an @ alone is a name's own
  for (const name of ['name:word@example.com:4318', ':word@example.com', 'name:wo rd@example.com', 'example.com?api_key=abc123', 'example.com#part', 'team:me@example.com', 'stack.a#1', 'prod:eu#2']) {
    assert.equal(contextRefusal(name, 'push'), 'a context name that reads as an address with a password, a query string or a fragment is refused: rename it in gcx, then run this again (node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config)', name)
  }
  for (const name of ['me@example.com', 'me@example.com:prod', 'prod:eu', 'example.com:4318', 'stack#12']) assert.equal(contextRefusal(name), null, name)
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
      assert.ok(!`${c.cwd}/`.startsWith(`${ROOT}/`) && c.cwd !== p.repo)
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

test('cloud push names gcx\'s stacks with no name, no password and no query string of one whose name reads as an address', { skip: noScript }, async () => {
  for (const [name, shown] of [['name:word@example.com', '***@example.com'], ['example.com?api_key=abc123', 'example.com?***']]) {
    for (const [given, line] of [
      [[], `gcx has 2 stacks, ${shown} and prod: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written`],
      [['made-up'], `gcx has no context made-up: its stacks are ${shown} and prod; nothing written`],
    ]) {
      const p = pusher({ contexts: { out: contexts([[name, STACK], ['prod', STACK]]) } })
      try {
        const r = await atTerminal(p, ['cloud', 'push', ...given])
        assert.deepEqual([r.code, r.out], [1, `${line}\n`], [name, ...given].join(' '))
        nothingWritten(p, name)
      } finally {
        rmSync(p.dir, { recursive: true, force: true })
      }
    }
  }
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

// the files of the folder gcx was to check or push, as it saw them
const foldersOf = bin => (existsSync(join(bin, 'folders.jsonl')) ? readFileSync(join(bin, 'folders.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [])
const FIVE = ['overview.json', 'session.json', 'skyggn.json', 'start.json', 'usage.json']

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

// --- the guided sign-in's gate ---

test('cloud push\'s gate never opens gcx\'s config file: under the read logger, it reads gcx\'s view and listing and looks at the file, whether gcx holds nothing or a token', { skip: noScript, timeout: 60000 }, async () => {
  const withToken = { ...FRESH, contexts: { default: {}, probe: { stack: 'probe' } }, stacks: { probe: { grafana: { token: MADE_UP_TOKEN } } } }
  for (const [what, state, verbs, said] of [
    ['nothing in gcx', FRESH, ['contexts', 'view', 'path'], OFFER[0]],
    ['a token in gcx', withToken, ['contexts', 'view'], "cloud push starts gcx's sign-in only where gcx has nothing yet"],
  ]) {
    const p = signer({}, state)
    try {
      const file = join(p.gcxDir, 'config.yaml')
      mkdirSync(p.gcxDir, { recursive: true })
      writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
      const logger = readLogger(join(p.dir, 'logger'), [p.gcxDir])
      // the logger sees a read of the file by a node program given it
      assert.equal(spawnSync(process.execPath, ['-e', `require('fs').readFileSync(${JSON.stringify(file)})`], { env: { ...p.env, NODE_OPTIONS: logger.nodeOptions } }).status, 0)
      assert.deepEqual([...new Set(logger.reads().map(r => r.path))], [file], what)
      const before = logger.reads().length
      const r = await atTerminal({ ...p, env: { ...p.env, NODE_OPTIONS: logger.nodeOptions } }, ['cloud', 'push'], [[ADDRESS, '\u0003']])
      assert.ok(r.out.startsWith(said), `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      assert.deepEqual(logger.reads().slice(before), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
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
