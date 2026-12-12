// Alloy under Docker, read off the files as compose reads them: the override beside the base file,
// merged as compose merges a second -f (FACTS: image and command replace, volumes and ports are
// added, environment and labels are merged). And the Alloy check's pure part: what it sends, how
// its stand-in reads what reaches it, how each list's copy is judged against the contract (presence
// first, then field by field), the check's guards planted where a spec can hold them, the order of
// the check's own proofs, and how it tells a connection that leaves the machine.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

import { BRANCH_ENTRY, COUNTER_GRID, FORWARD_BASE, IDENTITY_KEYS, VERSIONS, groupsOf, labelOf, listText, parseGroups, queueName, readContract, remoteBranch, serviceOf } from '../lib/grafana.mjs'
import { API_IDS, ARN, AGENT_IDS, ENTITY_REFS, REBUILT_AWAY, EVERY_LITERAL, FAMILY, FIVE_LITERAL, FORWARD_COMPONENT, GRID, GRIDLESS, LISTS_LITERAL, MARK_KEYS, MESSAGE_IDS, PAIR, PAIRS, PLANTED, SERVICE, SHAPED, STORES_PRESENCE, alikeIn, arnSent, arnWrong, captureLacks, familyNamesWrong, fieldsKeptWrong, gridCut, gridJudged, gridPoints, gridRequest, gridSums, keysAt, literalsWrong, notJudgedLine, onGrid, spellingsWrong, stackState, startPlan, storesPresenceTick, sumTolerance, basic, boundLine, branchesText, branchesWrong, capturedBodies, deliveryWrong, delivered, entryNameSaid, entryNamesIn, extras, familyJudged, familyWrong, fieldsWrong, guardExtras, identityAt, identityTick, interrupted, isPair, keySetsWrong, labelPartsWrong, labelsByMark, labelTick, labelWrong, leftOut, listenOn, listJudged, logSaid, marksOf, markWrong, modeAfterCommand, noneWrong, notLanded, outsideAsked, outsideList, outsideSockets, pairSums, pairWrong, partsWrong, plantedArrived, plants, recordsIn, recordsMissing, replayOf, replayWrong, shapedIdentityTick, shapedPairSent, shapedPairWrong, shapedSignals, shapedTick, shellWord, skipWhy, storesMarkWrong, strays, sumsOf, sumsWrong, taskTick, teeRecord, tick, unprovenOf, wordAt, sampleVars } from '../lib/grafana-alloy-check.mjs'
import { ALONE_FILE, ALONE_FLAGS, IDENTITY_ATTRS, PROFILE_PATHS, SUPPORT_PATH, aloneCapture, aloneRunWrong, aloneStatusWrong, heldIn, identityValuesAt, loopbackWrong, pageOpen, supportOpen } from '../lib/grafana-alloy-check.mjs'
import { alloyText, forwardText } from '../lib/grafana.mjs'
import { expected } from '../lib/grafana-model.mjs'
import { decode } from '../lib/otlp.mjs'
import { loadBoards, panelsOf } from '../lib/dashboard-files.mjs'
import { ASKS_AT_ONCE, POLL_MS, fill, forwardBatchMs, inOrder, requestOf, targetsOf, triedSince, unfilled } from '../lib/grafana-check.mjs'
import { callerEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const BASE = join(ROOT, 'grafana', 'docker-compose.yml')
const OVERRIDE = join(ROOT, 'grafana', 'docker-compose.alloy.yml')

// --- the block YAML compose files are written in: maps, lists of scalars, flow lists, quotes,
// anchors, aliases and `<<` merges. Enough for these two files, and it refuses what it does not know.
function yaml(text) {
  const anchors = {}
  const lines = text.split('\n').map(l => l.replace(/\s+#.*$/, '').replace(/^#.*$/, '')).map((l, n) => ({ n: n + 1, indent: l.search(/\S/), text: l.trim() })).filter(l => l.text)
  let i = 0
  const scalar = raw => {
    const s = raw.trim()
    if (/^".*"$/.test(s) || /^'.*'$/.test(s)) return s.slice(1, -1)
    if (s.startsWith('*')) {
      if (!(s.slice(1) in anchors)) throw new Error(`no anchor ${s}`)
      return anchors[s.slice(1)]
    }
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(',').map(x => x.trim()).filter(Boolean).map(scalar)
    if (/^[\[{&|>]/.test(s)) throw new Error(`not read here: ${s}`)
    return s
  }
  function block(indent) {
    if (lines[i].text.startsWith('- ')) {
      const list = []
      while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('- ')) list.push(scalar(lines[i++].text.slice(2)))
      return list
    }
    const map = {}
    while (i < lines.length && lines[i].indent === indent) {
      const { text: t, n } = lines[i]
      const m = /^([\w.<-]+):(?:\s+(.*))?$/.exec(t)
      if (!m) throw new Error(`line ${n}: not read here: ${t}`)
      i++
      let value
      let anchor
      let rest = m[2] ?? ''
      if (rest.startsWith('&')) [anchor, rest] = [rest.slice(1).split(/\s+/)[0], rest.slice(1).split(/\s+/).slice(1).join(' ')]
      if (rest === '') value = i < lines.length && lines[i].indent > indent ? block(lines[i].indent) : null
      else value = scalar(rest)
      if (anchor) anchors[anchor] = value
      if (m[1] === '<<') Object.assign(map, value)
      else {
        if (m[1] in map) throw new Error(`line ${n}: ${m[1]} twice`)
        map[m[1]] = value
      }
    }
    return map
  }
  const doc = block(0)
  if (i !== lines.length) throw new Error(`line ${lines[i].n}: not read here`)
  return doc
}

// A second -f merged as compose does: image and command replace; volumes and ports are added to
// the base's; environment and labels are merged by key; a top-level volume joins the project.
function merged(base, over) {
  const out = structuredClone(base)
  for (const [name, svc] of Object.entries(over.services ?? {})) {
    const into = (out.services[name] ??= {})
    for (const [k, v] of Object.entries(svc)) {
      if (k === 'volumes' || k === 'ports') into[k] = [...(into[k] ?? []), ...v]
      else if (k === 'environment' || k === 'labels') into[k] = { ...(into[k] ?? {}), ...v }
      else into[k] = v
    }
  }
  out.volumes = { ...(out.volumes ?? {}), ...(over.volumes ?? {}) }
  return out
}

const base = () => yaml(readFileSync(BASE, 'utf8'))
const over = () => yaml(readFileSync(OVERRIDE, 'utf8'))

test('the base compose file is as it was: a change to it would recreate all five services of every stack', () => {
  // A plain stack's label sums hold the whole file, so the plain collector stays in it and Alloy
  // goes in a second file.
  // Changed on purpose by the collector that cleans at the door (the standard build's image), and
  // by the machine's own figures (the collector's second config, mounted, and its two variables),
  // and by Prometheus's CORS flag.
  assert.equal(createHash('sha256').update(readFileSync(BASE)).digest('hex'), '2f925563de341ba0dbaf80416dd94dee69850e64e381eeffe40294a442115c1e')
  assert.equal(base().services.otelcol.image, 'otel/opentelemetry-collector:0.165.0')
})

test('the override turns the service otelcol into Alloy, and touches nothing else', () => {
  const o = over()
  assert.deepEqual(Object.keys(o).sort(), ['services', 'volumes'])
  assert.deepEqual(Object.keys(o.services), ['otelcol'])
  // its label, depends_on and restart stay the base's: not one is said again
  assert.deepEqual(Object.keys(o.services.otelcol).sort(), ['command', 'environment', 'image', 'ports', 'volumes'])
  assert.deepEqual(o.volumes, { alloy: null })
  const b = base()
  // no variable the base hands every service is set anew
  for (const k of Object.keys(o.services.otelcol.environment)) assert.ok(!(k in b.services.otelcol.environment), `${k} is the base's`)
  // the base's own volumes, untouched
  assert.ok(!Object.keys(b.volumes).includes('alloy'))
})

test('Alloy is pinned, and started with the flags it has natively', () => {
  const svc = merged(base(), over()).services.otelcol
  assert.equal(svc.image, 'grafana/alloy:v1.22.0')
  // the image's entrypoint is alloy: the command starts with run
  assert.deepEqual(svc.command, [
    'run',
    '--server.http.listen-addr=0.0.0.0:12345',
    '--storage.path=/var/lib/alloy/data',
    // never a usage report to stats.grafana.org
    '--disable-reporting',
    // the queue on disk is public preview
    '--stability.level=public-preview',
    // a stop takes about 5 s whatever the remote does
    '--feature.component-shutdown-deadline=5s',
    '/etc/alloy/${SKYGGN_GRAFANA_ALLOY_CONFIG:-local.alloy}',
  ])
  // the plain collector's config flag is gone: command replaces
  assert.ok(!svc.command.some(a => a.startsWith('--config=')))
})

test('the rendered file\'s folder, the token file and the queue are mounted, the folder and the token file read-only and the token in no variable', () => {
  const svc = merged(base(), over()).services.otelcol
  const o = over().services.otelcol
  assert.deepEqual(o.volumes, [
    // the folder the command renders the one file into, never one file: a file renamed into it is read
    '${SKYGGN_GRAFANA_ALLOY_CONF_DIR:-./alloy}:/etc/alloy:ro',
    '${SKYGGN_GRAFANA_FORWARD_TOKEN_FILE:-/dev/null}:/run/skyggn/remote.token:ro',
    'alloy:/var/lib/alloy/data',
  ])
  // the base's mount stays, unread; nothing under grafana/conf is Alloy's
  assert.deepEqual(svc.volumes, ['./conf/otelcol.yaml:/etc/otelcol/otelcol.yaml:ro', './conf/otelcol-machine.yaml:/etc/otelcol/otelcol-machine.yaml:ro', ...o.volumes])
  assert.deepEqual(o.environment, {
    SKYGGN_GRAFANA_FORWARD_URL: '${SKYGGN_GRAFANA_FORWARD_URL:-}',
    SKYGGN_GRAFANA_FORWARD_USER: '${SKYGGN_GRAFANA_FORWARD_USER:-}',
    SKYGGN_GRAFANA_FORWARD_TOKEN_FILE: '/run/skyggn/remote.token',
    // the remote's own folder in the volume, as the command names it; `queue` when none is handed
    SKYGGN_GRAFANA_FORWARD_QUEUE_DIR: '/var/lib/alloy/data/${SKYGGN_GRAFANA_FORWARD_QUEUE:-queue}',
    // this machine's label, empty unless the command hands one
    SKYGGN_GRAFANA_FORWARD_LABEL: '${SKYGGN_GRAFANA_FORWARD_LABEL:-}',
  })
  // the queue is in the volume, right under Alloy's storage, as natively under <data>/alloy
  assert.ok(o.environment.SKYGGN_GRAFANA_FORWARD_QUEUE_DIR.startsWith('/var/lib/alloy/data/'))
  assert.ok(o.volumes.includes('alloy:/var/lib/alloy/data'))
  for (const [k, v] of Object.entries(svc.environment)) assert.doesNotMatch(`${k}=${v}`, /TOKEN(?!_FILE)|PASSWORD|SECRET/, k)
  // the stores' names and the bind still come from the base
  assert.equal(svc.environment.SKYGGN_GRAFANA_BIND, '0.0.0.0')
  assert.equal(svc.environment.SKYGGN_GRAFANA_LOKI_HOST, 'loki')
  assert.equal(svc.labels['skyggn.conf'], '${SKYGGN_GRAFANA_CONF_OTELCOL:-}')
  assert.deepEqual(svc.depends_on, ['prometheus', 'loki', 'tempo'])
})

test('Alloy\'s own server is published on 127.0.0.1 only, beside the two OTLP ports', () => {
  const svc = merged(base(), over()).services.otelcol
  assert.deepEqual(over().services.otelcol.ports, ['127.0.0.1:${SKYGGN_GRAFANA_ALLOY_PORT:-12345}:12345'])
  assert.deepEqual(svc.ports, [
    '127.0.0.1:${SKYGGN_GRAFANA_OTLP_GRPC_PORT:-4317}:4317',
    '127.0.0.1:${SKYGGN_GRAFANA_OTLP_HTTP_PORT:-4318}:4318',
    '127.0.0.1:${SKYGGN_GRAFANA_ALLOY_PORT:-12345}:12345',
  ])
  for (const p of svc.ports) assert.match(p, /^127\.0\.0\.1:/)
})

test('the override\'s comment names every variable it reads', () => {
  const text = readFileSync(OVERRIDE, 'utf8')
  const comments = text.split('\n').filter(l => l.startsWith('#')).join('\n')
  const read = new Set([...text.matchAll(/\$\{(SKYGGN_GRAFANA_\w+)/g)].map(m => m[1]))
  assert.ok(read.size >= 5)
  for (const name of read) assert.match(comments, new RegExp(name), name)
})

test('the YAML reader refuses what it does not read, so a test above cannot pass on a misread', () => {
  assert.throws(() => yaml('a:\n  b: {c: 1}\n'), /not read here/)
  assert.throws(() => yaml('a: 1\na: 2\n'), /twice/)
  assert.deepEqual(yaml('x: &e\n  A: "1"\ny:\n  <<: *e\n  B: 2\nz: [p, "q"]\n'), { x: { A: '1' }, y: { A: '1', B: '2' }, z: ['p', 'q'] })
})

// --- the check's pure part ---

// A protobuf writer for the test only: [field, value] pairs, a value being a string, a Buffer, a
// nested list or a whole number.
function pb(pairs) {
  const varint = n => { const out = []; let v = BigInt(n); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; out.push(b) } while (v); return Buffer.from(out) }
  return Buffer.concat(pairs.map(([no, v]) => {
    if (typeof v === 'number') return Buffer.concat([varint((no << 3) | 0), varint(v)])
    const bytes = Array.isArray(v) ? pb(v) : Buffer.isBuffer(v) ? v : Buffer.from(v)
    return Buffer.concat([varint((no << 3) | 2), varint(bytes.length), bytes])
  }))
}
const kv = (k, v) => [[1, k], [2, [[1, v]]]]

test('the stand-in reads the marks out of OTLP protobuf, as Alloy sends it', () => {
  const logs = pb([[1, [[2, [[2, [[1, Buffer.alloc(8)], [6, kv('event.name', 'tick')], [6, kv('check.mark', 'a-1')]]], [2, [[6, kv('check.mark', 'a-2')]]]]]]]])
  assert.deepEqual(marksOf('logs', logs, false), ['a-1', 'a-2'])
  const traces = pb([[1, [[2, [[2, [[1, Buffer.alloc(16)], [5, 'check.tick'], [9, kv('check.mark', 'a-1')]]]]]]]])
  assert.deepEqual(marksOf('traces', traces, false), ['a-1'])
  // a gauge (5) and a sum (7) hold number points with attributes at 7; a histogram (9) at 9
  const metrics = pb([[1, [[2, [
    [2, [[1, 'check.tick'], [5, [[1, [[7, kv('check.mark', 'g')]]]]]]],
    [2, [[1, 's'], [7, [[1, [[7, kv('check.mark', 's')]]], [1, [[7, kv('other', 'x')]]]]]]],
    [2, [[1, 'h'], [9, [[1, [[9, kv('check.mark', 'h')]]]]]]],
  ]]]]])
  assert.deepEqual(marksOf('metrics', metrics, false), ['g', 's', '', 'h'])
  assert.throws(() => marksOf('logs', logs.subarray(0, logs.length - 3), false), /cut short/)
})

test('a tick carries its mark on its log record, its point and its span, and reads back as JSON', () => {
  const t = tick('run-7', 1700000000000)
  assert.deepEqual(Object.keys(t), ['/v1/logs', '/v1/metrics', '/v1/traces'])
  assert.deepEqual(marksOf('logs', JSON.stringify(t['/v1/logs']), true), ['run-7'])
  assert.deepEqual(marksOf('metrics', Buffer.from(JSON.stringify(t['/v1/metrics'])), true), ['run-7'])
  assert.deepEqual(marksOf('traces', JSON.stringify(t['/v1/traces']), true), ['run-7'])
  assert.equal(t['/v1/logs'].resourceLogs[0].resource.attributes[0].value.stringValue, SERVICE)
  assert.equal(t['/v1/logs'].resourceLogs[0].scopeLogs[0].logRecords[0].timeUnixNano, '1700000000000000000')
  assert.match(t['/v1/traces'].resourceSpans[0].scopeSpans[0].spans[0].traceId, /^[0-9a-f]{32}$/)
})

test('what arrived is told apart: missing, twice, once', () => {
  assert.deepEqual(delivered(['a', 'b', 'c'], ['b', 'c', 'c', 'x']), { missing: ['a'], twice: ['c'] })
  assert.equal(deliveryWrong('the remote', ['a', 'b'], { logs: ['a', 'b'], metrics: ['b', 'a'], traces: ['a', 'b'] }), '')
  assert.equal(deliveryWrong('the remote', ['a', 'b'], { logs: ['a'], metrics: ['a', 'b', 'b'] }), 'the remote: 1 of 2 logs missing (b); the remote: 1 metrics more than once (b)')
})

test('the Authorization the remote wants is Basic over id:token', () => {
  assert.equal(basic('123', 'tok'), `Basic ${Buffer.from('123:tok').toString('base64')}`)
})

test('a connection that leaves the machine is told from loopback and from a listening socket', () => {
  const head = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode'
  const row = (local, remote, inode) => `   0: ${local} ${remote} 01 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0 0 10 0`
  const tcp = [head,
    row('0100007F:62E9', '00000000:0000', 11), // listening on 127.0.0.1
    row('0100007F:9C40', '0100007F:62E9', 12), // to 127.0.0.1
    row('0A00000A:9C41', '22D8B85D:01BB', 13), // to 93.184.216.34:443
    row('0A00000A:9C42', '22D8B85D:01BB', 99), // someone else's
  ].join('\n')
  const tcp6 = [head,
    row('00000000000000000000000001000000:1F90', '00000000000000000000000001000000:9C40', 14), // ::1
    row('0000000000000000FFFF00000100007F:1F90', '0000000000000000FFFF00000100007F:9C40', 15), // ::ffff:127.0.0.1
    row('0000000000000000FFFF00000A00000A:1F90', '0000000000000000FFFF000022D8B85D:01BB', 16), // ::ffff:93.184.216.34
  ].join('\n')
  assert.deepEqual(outsideSockets([tcp, tcp6], [11, 12, 13, 14, 15, 16]), ['93.184.216.34:443', '93.184.216.34:443'])
  assert.deepEqual(outsideSockets([tcp, tcp6], [11, 12, 14, 15]), [])
})

// The check run on a cache holding `ids`, each build's program an empty file, into a folder of
// its own: what it wrote, what it printed, its exit code, and what is in the cache after.
function checkOn(ids) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-alloy-check-'))
  try {
    const cache = join(dir, 'cache')
    mkdirSync(cache)
    for (const { id, bin } of ids) {
      mkdirSync(dirname(join(cache, id, bin)), { recursive: true })
      writeFileSync(join(cache, id, bin), '')
    }
    const env = callerEnv({ SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: '13000' })
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), join(dir, 'out')], { env, encoding: 'utf8', timeout: 30000 })
    return { code: r.status, out: `${r.stdout}${r.stderr}`, got: JSON.parse(readFileSync(join(dir, 'out', 'grafana-alloy.json'), 'utf8')), cache: readdirSync(cache).sort() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('the check, with the stack in the cache but not Alloy, shows as skipped with why, and fetches nothing', () => {
  const { code, out, got, cache } = checkOn(VERSIONS)
  // the result names the build it asked (none yet, at a skip this early) and how long the run took
  assert.deepEqual(got, { status: 'skipped', why: got.why, claude: 'not asked', seconds: got.seconds })
  assert.ok(Number.isInteger(got.seconds))
  // the command it gives fetches into the cache the check was given, on a stack of its own
  assert.match(got.why, /^alloy-1\.22\.0 not in (\S+\/cache): d=\$\(mktemp -d\) && SKYGGN_GRAFANA_CACHE=\1 SKYGGN_GRAFANA_OFFSET=13000 SKYGGN_GRAFANA_DATA="\$d\/data" SKYGGN_GRAFANA_CONFIG="\$d\/grafana\.json" node scripts\/grafana\.mjs up --alloy fetches them on a stack of its own; the same with reset --yes ends it$/)
  assert.doesNotMatch(got.why, /: node scripts\/grafana\.mjs up --alloy/)
  assert.match(out, /^grafana alloy check: skipped: alloy-1\.22\.0 not in /m)
  assert.equal(code, 0, out)
  assert.deepEqual(cache, VERSIONS.map(v => v.id).sort())
})

test('the check, with an empty cache, names every build it lacks', () => {
  const { code, got, cache } = checkOn([])
  assert.equal(got.status, 'skipped')
  assert.match(got.why, /^prometheus-3\.16\.0, loki-3\.7\.10, tempo-3\.1\.1, otelcol-0\.165\.0, grafana-13\.3\.1, alloy-1\.22\.0 not in /)
  assert.equal(code, 0)
  assert.deepEqual(cache, [])
})

test("the outage's missing marks are told by when they were sent", () => {
  const parts = [['sent before Alloy restarted', ['o-0', 'o-1', 'o-2']], ['after', ['o-3', 'o-4']]]
  assert.equal(partsWrong('the remote', parts, { logs: ['o-3', 'o-4'], metrics: ['o-0', 'o-1', 'o-2', 'o-3', 'o-4'], traces: ['o-0', 'o-1', 'o-2', 'o-3', 'o-4', 'o-4'] }),
    'the remote: 3 of 5 logs missing: 3 of the 3 sent before Alloy restarted, 0 of the 2 after; the remote: 1 traces more than once (o-4)')
  assert.equal(partsWrong('the stores', parts, { logs: ['o-0', 'o-1', 'o-2', 'o-3', 'o-4'] }), '')
})

test("the skip line's command quotes a cache path the shell would split, and names the check's offset", () => {
  assert.equal(shellWord('/a/b-c_d.e'), '/a/b-c_d.e')
  assert.equal(shellWord("/my cache/it's"), `'/my cache/it'\\''s'`)
  const why = skipWhy(['alloy-1.22.0'], '/my cache', '13500')
  assert.equal(why, `alloy-1.22.0 not in /my cache: d=$(mktemp -d) && SKYGGN_GRAFANA_CACHE='/my cache' SKYGGN_GRAFANA_OFFSET=13500 SKYGGN_GRAFANA_DATA="$d/data" SKYGGN_GRAFANA_CONFIG="$d/grafana.json" node scripts/grafana.mjs up --alloy fetches them on a stack of its own; the same with reset --yes ends it`)
  // run by a shell, its words are what the command needs, and nothing else is set
  const sh = spawnSync('bash', ['-c', `${why.split(': ').slice(1).join(': ').replace(/ node scripts.*$/, '')} env | grep ^SKYGGN_GRAFANA_ | sort`], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  const vars = Object.fromEntries(sh.stdout.trim().split('\n').map(l => l.split(/=(.*)/s).slice(0, 2)))
  assert.deepEqual(Object.keys(vars), ['SKYGGN_GRAFANA_CACHE', 'SKYGGN_GRAFANA_CONFIG', 'SKYGGN_GRAFANA_DATA', 'SKYGGN_GRAFANA_OFFSET'])
  assert.equal(vars.SKYGGN_GRAFANA_CACHE, '/my cache')
  assert.match(vars.SKYGGN_GRAFANA_DATA, /^\/.+\/data$/)
  rmSync(dirname(vars.SKYGGN_GRAFANA_DATA), { recursive: true, force: true })
})

test("a command stopped by a Ctrl-C is told from one the check's own time limit stopped", () => {
  assert.equal(interrupted({ status: null, signal: 'SIGINT' }), true)
  assert.equal(interrupted({ status: 130, signal: null }), true)
  assert.equal(interrupted({ status: null, signal: 'SIGTERM', error: { code: 'ETIMEDOUT' } }), false)
  assert.equal(interrupted({ status: 1, signal: null }), false)
  assert.equal(interrupted({ status: 0, signal: null }), false)
})

test('the cleanup kills only a stack program from the cache, never a pid the system gave away', () => {
  const seen = [
    { name: 'otelcol', pid: 10, exe: '/c/alloy-1.22.0/alloy-linux-amd64' },
    { name: 'otelcol', pid: 10, exe: '/c/alloy-1.22.0/alloy-linux-amd64' },
    { name: 'loki', pid: 11, exe: '/usr/bin/bash' },
    { name: 'tempo', pid: 12, exe: '' },
    { name: 'grafana', pid: 13, exe: '/cache2/grafana' },
  ]
  assert.deepEqual(strays(seen, '/c/').map(s => s.pid), [10])
  assert.deepEqual(strays(seen, '/c').map(s => s.pid), [10])
})

// What compose makes of `${NAME:-default}` and `${NAME}` in a value, from the variables it is handed.
const interpolate = (value, vars) => value.replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (_, name, dflt = '') => (vars[name] ? vars[name] : dflt))

test('the queue folder in the volume is the one the command names for its remote, and queue when it names none', () => {
  const dir = over().services.otelcol.environment.SKYGGN_GRAFANA_FORWARD_QUEUE_DIR
  assert.equal(interpolate(dir, {}), '/var/lib/alloy/data/queue')
  assert.equal(interpolate(dir, { SKYGGN_GRAFANA_FORWARD_QUEUE: 'queue-3f9a0c41d2e7' }), '/var/lib/alloy/data/queue-3f9a0c41d2e7')
  // the variable the command hands compose under that name, for the remote it forwards to
  const lib = readFileSync(join(ROOT, 'scripts', 'grafana.mjs'), 'utf8')
  assert.match(lib, /SKYGGN_GRAFANA_FORWARD_QUEUE: queueName\(cfg\.forward\)/)
  // a bare folder name, one per address, user and list, never a path out of the volume
  const a = queueName({ url: 'https://a.example/otlp', user: '1', share: ['tools'] })
  assert.match(a, /^queue-[0-9a-f]{12}$/)
  assert.notEqual(a, queueName({ url: 'https://b.example/otlp', user: '1', share: ['tools'] }))
  assert.notEqual(a, queueName({ url: 'https://a.example/otlp', user: '2', share: ['tools'] }))
  assert.notEqual(a, queueName({ url: 'https://a.example/otlp', user: '1', share: ['tools', 'names'] }))
  // the empty list has none: the command hands no queue then
  assert.equal(queueName({ url: 'https://a.example/otlp', user: '1', share: [] }), null)
})

test('the folder the rendered file is mounted from is the one the command writes it into, and the file the one it names', () => {
  const o = over().services.otelcol
  const mount = o.volumes[0]
  assert.equal(interpolate(mount, {}), './alloy:/etc/alloy:ro')
  assert.equal(interpolate(mount, { SKYGGN_GRAFANA_ALLOY_CONF_DIR: '/d/conf-alloy' }), '/d/conf-alloy:/etc/alloy:ro')
  assert.equal(interpolate(o.command.at(-1), { SKYGGN_GRAFANA_ALLOY_CONFIG: 'forward.alloy' }), '/etc/alloy/forward.alloy')
  // a folder, never one file: no mount of the override ends in a file of grafana/alloy
  for (const v of o.volumes) assert.doesNotMatch(interpolate(v, {}).split(':')[0], /\.alloy$/, v)
  // the command hands both: the folder in its data and the one file's name
  const cmd = readFileSync(join(ROOT, 'scripts', 'grafana.mjs'), 'utf8')
  assert.match(cmd, /SKYGGN_GRAFANA_ALLOY_CONF_DIR: join\(cfg\.data, ALLOY_CONF\)/)
  assert.match(cmd, /SKYGGN_GRAFANA_ALLOY_CONFIG: alloyTemplate\(cfg\)/)
})

test('a search for a stand-in\'s port over many taken ones leaves nothing hung on the server, so Node warns of nothing', async () => {
  const taken = []
  for (let i = 0; i < 14; i++) {
    const t = createServer()
    await new Promise(done => t.listen(0, '127.0.0.1', done))
    taken.push(t)
  }
  const server = createServer()
  const warned = []
  const warn = w => warned.push(w.name)
  process.on('warning', warn)
  try {
    for (const t of taken) assert.equal(await listenOn(server, t.address().port), false)
    assert.equal(server.listenerCount('listening'), 0)
    assert.equal(server.listenerCount('error'), 0)
    assert.equal(await listenOn(server, 0), true)
    assert.equal(server.listenerCount('listening'), 0)
    assert.equal(server.listenerCount('error'), 0)
    await new Promise(done => setImmediate(done))
    assert.deepEqual(warned, [])
  } finally {
    process.off('warning', warn)
    server.close()
    for (const t of taken) t.close()
  }
})

test("a failure names the collector's log, and Alloy's only once the collector was shown to be Alloy", () => {
  assert.equal(logSaid('/o/grafana-alloy.otelcol.log', false), " (the collector's log: /o/grafana-alloy.otelcol.log)")
  assert.equal(logSaid('/o/grafana-alloy.otelcol.log', true), " (Alloy's log: /o/grafana-alloy.otelcol.log)")
  assert.equal(logSaid('', true), '')
})


// --- the shaped ticks: records the contract lists ---

const asBodies = (path, json) => [{ signal: { '/v1/logs': 'logs', '/v1/metrics': 'metrics', '/v1/traces': 'traces' }[path], decoded: decode({ '/v1/logs': 'logs', '/v1/metrics': 'metrics', '/v1/traces': 'traces' }[path], JSON.stringify(json), true) }]
const bodiesOf = x => Object.entries(x).flatMap(([path, json]) => asBodies(path, json))
const CONTRACT = readContract(ROOT)
const EVERY = groupsOf(CONTRACT).map(g => g.name)
const listOf = text => parseGroups(text, CONTRACT).list

test('a shaped tick carries its mark where MARK_KEYS reads it, and is three records the contract lists', () => {
  const t = shapedTick('run-7', 1795000000000)
  assert.deepEqual(Object.keys(t), ['/v1/logs', '/v1/metrics', '/v1/traces'])
  for (const [path, body] of Object.entries(t)) {
    const signal = path.slice(4)
    assert.deepEqual(marksOf(signal, JSON.stringify(body), true, MARK_KEYS[signal]), ['run-7'], signal)
    // the check's own mark key is not there: the shaped tick is read by the record's own keys
    assert.deepEqual(marksOf(signal, JSON.stringify(body), true), [''], signal)
  }
  const recs = recordsIn(bodiesOf(t))
  assert.deepEqual(recs.map(r => `${r.signal} ${r.service} ${r.name}`).sort(), Object.entries(SHAPED).map(([s, id]) => `${s} ${id}`).sort())
  // every group carries all three; each list its own part of it
  assert.deepEqual(shapedSignals(expected(CONTRACT, EVERY)), ['metrics', 'logs', 'traces'])
  assert.deepEqual(shapedSignals(expected(CONTRACT, listOf('usage,sessions'))), ['metrics'])
  assert.deepEqual(shapedSignals(expected(CONTRACT, listOf('agents'))), ['logs'])
  assert.deepEqual(shapedSignals(expected(CONTRACT, listOf('prompts'))), ['traces'])
  assert.deepEqual(shapedSignals(expected(CONTRACT, listOf('tools'))), [])
  // what the list carries keeps the mark: the mark's key is one of the record's listed keys
  const want = expected(CONTRACT, EVERY)
  for (const [s, id] of Object.entries(SHAPED)) assert.ok(want.records[s][id].keys.includes(MARK_KEYS[s]), `${s} ${id} ${MARK_KEYS[s]}`)
  // cumulative, as Claude Code sends it
  assert.equal(t['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics[0].sum.aggregationTemporality, 2)
})

test('a shaped identity tick carries identity on every part, an exemplar and a link beside it, and the pair when asked', () => {
  const t = shapedIdentityTick('who-0', 1795000000000)
  const bodies = bodiesOf(t)
  const all = ['User.Email', 'enduser.id', 'organization.id', 'user.account_id', 'user.account_uuid', 'user.email', 'user.id', 'user_email']
  assert.deepEqual(identityAt(bodies, k => IDENTITY_KEYS.test(k)), all)
  const recs = recordsIn(bodies)
  // the exemplar's point and the linked span under the mark with -x after it
  assert.equal(recs.filter(r => r.exemplars?.length).map(r => r.attributes['session.id']).join(), 'who-0-x')
  assert.equal(recs.filter(r => r.links?.length).map(r => r.attributes['session.id']).join(), 'who-0-x')
  assert.ok(!recs.some(r => r.attributes.model === 'pair'))
  // the pair: two cumulative token points that differ only by the account id
  const since = 1795000000000 - 10000
  const [a, b] = [0, 1].map(round => shapedIdentityTick('who-0', 1795000000000 + round * 3000, { run: 'who', round, since })['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics.at(-1))
  for (const m of [a, b]) {
    assert.equal(m.name, 'claude_code.token.usage')
    const [still, counts] = m.sum.dataPoints
    const keys = p => p.attributes.map(x => `${x.key}=${x.value.stringValue}`)
    assert.deepEqual(keys(still).filter(k => !keys(counts).includes(k)).map(k => k.split('=')[0]), ['user.account_uuid'])
    assert.deepEqual(keys(counts).filter(k => !keys(still).includes(k)), [])
    assert.ok(keys(still).includes('session.id=who-pair'))
    assert.ok(BigInt(still.startTimeUnixNano) < BigInt(counts.startTimeUnixNano))
  }
  assert.deepEqual([a.sum.dataPoints[1].asInt, b.sum.dataPoints[1].asInt], PAIR.counts.map(String))
  // at a remote, made one, both rounds once each: what was sent
  const r = { 'service.name': 'claude-code' }
  const pairAt = (still, counts) => metricsBody(r, [sumOf('claude_code.token.usage', [[still + counts, { 'session.id': 'who-pair', model: 'pair', type: 'input' }]])])
  assert.deepEqual(shapedPairSent(), { 'claude_code.token.usage': 212 })
  assert.equal(shapedPairWrong('at the remote', [pairAt(100, 5), pairAt(100, 7)], 'who'), '')
  // handed on as two points alike: the store keeps the first, the one that stands still
  const asTwo = round => metricsBody(r, [sumOf('claude_code.token.usage', [[100, { 'session.id': 'who-pair', type: 'input' }], [PAIR.counts[round], { 'session.id': 'who-pair', type: 'input' }]])])
  assert.equal(shapedPairWrong('at the remote', [asTwo(0), asTwo(1)], 'who'), 'at the remote, the sums are not what was sent: claude_code.token.usage 200, not 212')
  // another run's pair is not this one's; nothing is nothing
  assert.match(shapedPairWrong('at the remote', [pairAt(100, 5), pairAt(100, 7)], 'kept'), /claude_code\.token\.usage 0, not 212/)
  assert.match(shapedPairWrong('at the remote', [], 'who'), /claude_code\.token\.usage 0, not 212/)
})

// --- the tee and the capture fed again ---

test('the tee keeps each request whole and apart, and a replay posts it byte for byte with its type and encoding', () => {
  const body = gzipSync(Buffer.from(JSON.stringify(shapedTick('t-0', 1795000000000)['/v1/logs'])))
  const source = Buffer.from(body)
  const kept = teeRecord({ url: '/v1/logs', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', authorization: 'Basic x' } }, source)
  assert.deepEqual(kept.headers, { 'content-type': 'application/json', 'content-encoding': 'gzip' })
  // a copy of its own: the buffer it came in can be reused
  source.fill(0)
  assert.ok(kept.body.equals(body))
  const plain = teeRecord({ url: '/v1/metrics', headers: {} }, Buffer.from('x'))
  assert.deepEqual(plain.headers, { 'content-type': 'application/x-protobuf' })
  const captured = [kept, teeRecord({ url: '/v1/traces', headers: { 'content-type': 'application/json' } }, Buffer.from(JSON.stringify(shapedTick('t-0', 1795000000000)['/v1/traces'])))]
  const sent = replayOf(captured)
  assert.equal(replayWrong(captured, sent), '')
  // read as the stand-in reads it: gzip undone, JSON read
  assert.deepEqual(capturedBodies(captured).map(b => `${b.signal} ${recordsIn([b])[0].name}`), ['logs task', 'traces claude_code.interaction'])
  // a request that is no OTLP signal is left out
  assert.equal(capturedBodies([teeRecord({ url: '/', headers: {} }, Buffer.from('x')), ...captured]).length, 2)
  // planted: read and written again (the same records, other bytes), the encoding dropped, one left out
  const rewritten = sent.map(s => ({ ...s, body: Buffer.from(JSON.stringify(JSON.parse(s.headers['content-encoding'] ? gunzipSync(s.body) : s.body), null, 1)) }))
  assert.equal(replayWrong(captured, rewritten), 'the replay is not the capture byte for byte: request 0 (/v1/logs), 1 (/v1/traces)')
  assert.equal(replayWrong(captured, [{ ...sent[0], headers: { 'content-type': 'application/json' } }, sent[1]]), 'the replay is not the capture byte for byte: request 0 (/v1/logs)')
  assert.equal(replayWrong(captured, sent.slice(1)), 'the replay posted 1 requests, not the 2 the tee kept')
  // spelled another way: one byte changed at the end
  const flipped = Buffer.from(sent[1].body)
  flipped[flipped.length - 1] ^= 1
  assert.match(replayWrong(captured, [sent[0], { ...sent[1], body: flipped }]), /request 1 \(\/v1\/traces\)$/)
})

test('the check tees the sessions and the plants, keeps only while on, and feeds the capture to the door again after each share', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  for (const want of [
    'if (tee.on && signalOf(kept.path)) tee.captured.push(kept)',
    'out.end(kept.body)',
    'const s = settingsFor(tee.port)',
    "Object.assign(s.env, { OTEL_LOG_USER_PROMPTS: '1', OTEL_LOG_TOOL_DETAILS: '1' })",
    "'--allowedTools', 'Bash,Agent,Workflow,Read,Edit'",
    'post(path, body, { base: TEE })',
    'for (const r of sent) answers.push(await post(r.path, undefined, { raw: r }))',
    'const off = replayWrong(captured, sent)',
  ]) assert.equal(source.split(want).length - 1, 1, want)
  // fed again after each share: none, the five as typed with the label, every group, and to the branches
  assert.equal(source.split('await replay(captured)').length - 1, 3)
  assert.deepEqual(FIVE_LITERAL, ['tools,agents,requests,sessions,usage', ['usage', 'sessions', 'requests', 'agents', 'tools']])
  for (const want of ['const FIVE = FIVE_LITERAL[0]', "await listRun(FIVE, { label: 'desk' })", 'await listRun(listText(EVERY))', "shareTo('none')"]) assert.ok(source.includes(want), want)
  // the sessions start before the tee closes, and the plants go through it
  const on = source.indexOf('tee.on = true')
  const off = source.indexOf('tee.on = false')
  assert.ok(on > 0 && on < source.indexOf('session = await groupsSession()') && source.indexOf('entry = await entrySession()') < off && source.indexOf('post(path, body, { base: TEE })') < off)
})

// --- the plants ---

test('the plants: each kind a list may carry, with the fields and names no list lets go', () => {
  const p = plants('ZQW', 1795000000000)
  const bodies = bodiesOf(p)
  const recs = recordsIn(bodies)
  assert.deepEqual(recs.map(r => `${r.signal} ${r.service} ${r.name}`).sort(), [
    'logs claude-code api_request', 'logs claude-code assistant_response', 'logs claude-code mcp_server_connection', 'logs claude-code tool_decision', 'logs claude-code tool_result', 'logs claude-code tool_result', 'logs claude-code user_prompt',
    'logs skyggn agent', 'logs skyggn session', 'logs skyggn task',
    'metrics claude-code claude_code.commit.count', 'metrics claude-code claude_code.cost.usage', 'metrics claude-code claude_code.lines_of_code.count', 'metrics claude-code claude_code.token.usage', 'metrics claude-code claude_code.token.usage',
    'metrics machine hw.gpu.utilization', 'metrics machine node_load1', 'metrics skyggn skyggn.session.info',
    'traces claude-code claude_code.llm_request',
  ])
  // a model named by a cloud resource name, slashed and bare, on a request, a reply, an agent and the token points
  assert.deepEqual([...new Set(recs.map(r => r.attributes.model).filter(m => m?.startsWith('arn:')))].sort(), [ARN.slashed, ARN.bare])
  assert.equal(ARN.account, '000000000000')
  assert.equal(arnSent(ARN.slashed), 'zeta1')
  assert.equal(arnSent(ARN.bare), 'other')
  assert.equal(arnSent('claude-zeta-1'), 'claude-zeta-1')
  // the ids no list lets go: Anthropic's API ids, the message id on a prompt and a reply
  assert.deepEqual(keysAt(recs, API_IDS).sort(), ['api_request client_request_id', 'api_request request_id', 'assistant_response request_id', 'tool_decision tool_use_id', 'tool_result request_id', 'tool_result tool_use_id'])
  assert.deepEqual(keysAt(recs, MESSAGE_IDS).sort(), ['assistant_response message.uuid', 'user_prompt message.uuid'])
  // the resource's entity refs and dropped count on Claude Code's resource; a log's flags, severity and observed time
  const claude = recs.filter(r => r.service === 'claude-code')
  assert.ok(claude.every(r => r.entityRefs.length === 1 && r.fields.resource.dropped_attributes_count === 2), 'every Claude Code record carries the entity refs and the dropped count')
  for (const r of claude.filter(x => x.signal === 'logs')) assert.deepEqual([r.own.flags, r.own.severity_number, r.own.severity_text, r.own.observed_timestamp > 0], [1, 9, 'INFO', true])
  assert.equal(claude.find(r => r.signal === 'traces').own.flags, 256)
  // every one is a record the contract lists
  const want = expected(CONTRACT, EVERY)
  for (const r of recs) assert.ok(want.records[r.signal][`${r.service} ${r.name}`], `${r.signal} ${r.service} ${r.name}`)
  // the MCP tool's result and the AskUserQuestion one, found again by their durations
  const results = recs.filter(r => r.name === 'tool_result')
  assert.deepEqual(results.map(r => [r.attributes.tool_name, r.attributes.duration_ms]), [[PLANTED.mcpName, PLANTED.mcp], ['AskUserQuestion', PLANTED.ask]])
  // the Claude Code logs: a trace id, a span id, an event name, an agent id, the word in the tool's parameters
  for (const r of recs.filter(x => x.signal === 'logs' && x.service === 'claude-code')) {
    assert.match(r.traceId, /^[0-9a-f]{32}$/)
    assert.match(r.spanId, /^[0-9a-f]{16}$/)
    assert.ok(r.eventName.startsWith('claude_code.'))
    assert.equal(r.attributes.agent_id, 'plant-agent')
  }
  assert.deepEqual(wordAt(bodies, 'ZQW'), [
    'logs claude-code tool_decision tool_parameters', 'logs claude-code tool_result tool_parameters', 'logs skyggn session project', 'metrics skyggn skyggn.session.info project', 'metrics skyggn skyggn.session.info session.pick',
  ])
  // a schema_url on the logs' and the metrics' resources and scopes, one in each signal's entity refs,
  // a description and metadata on the cost
  const json = JSON.stringify(p)
  assert.equal(json.split('"schemaUrl":"https://schema.example.net/plant"').length - 1, 4)
  assert.equal(json.split('"schemaUrl":"https://schema.example.net/entity"').length - 1, 3)
  const cost = p['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics[0]
  assert.ok(cost.description && cost.metadata.length)
  // made-up names only: no real address
  assert.doesNotMatch(json, /@(?!example\.)/)
})

// --- what a remote is handed, written as the branch writes it, for the judges to read ---

// A protobuf writer for OTLP: [field, value] pairs, a value being a string, a Buffer, a nested list,
// a whole number (varint), { f32 } (fixed32: a log's and a span's flags), { f64 } (fixed64: a time,
// or a whole number as sfixed64) or { dbl }.
function enc(pairs) {
  const varint = n => { const out = []; let v = BigInt.asUintN(64, BigInt(n)); do { let b = Number(v & 0x7fn); v >>= 7n; if (v) b |= 0x80; out.push(b) } while (v); return Buffer.from(out) }
  return Buffer.concat(pairs.filter(([, v]) => v !== undefined).map(([no, v]) => {
    if (typeof v === 'number' || typeof v === 'bigint') return Buffer.concat([varint((no << 3) | 0), varint(v)])
    if (v && typeof v === 'object' && 'f32' in v) { const b = Buffer.alloc(4); b.writeUInt32LE(v.f32); return Buffer.concat([varint((no << 3) | 5), b]) }
    if (v && typeof v === 'object' && 'f64' in v) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt.asUintN(64, BigInt(v.f64))); return Buffer.concat([varint((no << 3) | 1), b]) }
    if (v && typeof v === 'object' && 'dbl' in v) { const b = Buffer.alloc(8); b.writeDoubleLE(v.dbl); return Buffer.concat([varint((no << 3) | 1), b]) }
    const bytes = Array.isArray(v) ? enc(v) : Buffer.isBuffer(v) ? v : Buffer.from(v)
    return Buffer.concat([varint((no << 3) | 2), varint(bytes.length), bytes])
  }))
}
const anyOf = v => (v.stringValue !== undefined ? [[1, v.stringValue]] : v.intValue !== undefined ? [[3, BigInt(v.intValue)]] : v.doubleValue !== undefined ? [[4, { dbl: v.doubleValue }]] : v.boolValue !== undefined ? [[2, v.boolValue ? 1 : 0]] : [])
const attrsPb = (no, list) => (list ?? []).map(a => [no, [[1, a.key], [2, anyOf(a.value)]]])
const idOf = hex => (hex ? Buffer.from(hex, 'hex') : undefined)
const timeOf = t => (t === undefined ? undefined : { f64: t })
const pointPb = p => [
  ...attrsPb(7, p.attributes), [2, timeOf(p.startTimeUnixNano)], [3, timeOf(p.timeUnixNano)],
  ...(p.asDouble !== undefined ? [[4, { dbl: Number(p.asDouble) }]] : [[6, { f64: BigInt(p.asInt ?? 0) }]]), [8, p.flags || undefined],
  ...(p.exemplars ?? []).map(e => [5, [...attrsPb(7, e.filteredAttributes), [2, timeOf(e.timeUnixNano)], [6, { f64: BigInt(e.asInt ?? 0) }], [4, idOf(e.spanId)], [5, idOf(e.traceId)]]]),
]
// One OTLP JSON request written as protobuf, every field it holds at its number.
function toPb(signal, doc) {
  const rk = { logs: 'resourceLogs', metrics: 'resourceMetrics', traces: 'resourceSpans' }[signal]
  const sk = { logs: 'scopeLogs', metrics: 'scopeMetrics', traces: 'scopeSpans' }[signal]
  const items = { logs: 'logRecords', metrics: 'metrics', traces: 'spans' }[signal]
  const record = {
    logs: l => [[1, timeOf(l.timeUnixNano)], [11, timeOf(l.observedTimeUnixNano)], [2, l.severityNumber], [3, l.severityText], [5, l.body ? anyOf(l.body) : undefined], ...attrsPb(6, l.attributes),
      [7, l.droppedAttributesCount || undefined], [8, l.flags ? { f32: l.flags } : undefined], [9, idOf(l.traceId)], [10, idOf(l.spanId)], [12, l.eventName]],
    traces: sp => [[1, idOf(sp.traceId)], [2, idOf(sp.spanId)], [3, sp.traceState || undefined], [4, idOf(sp.parentSpanId)], [5, sp.name], [6, sp.kind], [7, timeOf(sp.startTimeUnixNano)], [8, timeOf(sp.endTimeUnixNano)], [16, sp.flags ? { f32: sp.flags } : undefined],
      [10, sp.droppedAttributesCount || undefined], [12, sp.droppedEventsCount || undefined], [14, sp.droppedLinksCount || undefined],
      ...attrsPb(9, sp.attributes), ...(sp.events ?? []).map(e => [11, [[1, timeOf(e.timeUnixNano)], [2, e.name], ...attrsPb(3, e.attributes)]]),
      ...(sp.links ?? []).map(l => [13, [[1, idOf(l.traceId)], [2, idOf(l.spanId)], [3, l.traceState || undefined], ...attrsPb(4, l.attributes)]]),
      ...(sp.status ? [[15, [[2, sp.status.message || undefined], [3, sp.status.code || undefined]]]] : [])],
    metrics: m => [[1, m.name], [2, m.description || undefined], [3, m.unit || undefined],
      ...(m.gauge ? [[5, (m.gauge.dataPoints ?? []).map(p => [1, pointPb(p)])]] : []),
      ...(m.sum ? [[7, [...(m.sum.dataPoints ?? []).map(p => [1, pointPb(p)]), [2, m.sum.aggregationTemporality], [3, m.sum.isMonotonic ? 1 : undefined]]]] : []),
      ...attrsPb(12, m.metadata)],
  }[signal]
  // Resource: 1 attributes, 2 dropped_attributes_count, 3 entity_refs (EntityRef: 1 schema_url, 2 type, 3 id_keys, 4 description_keys)
  const refsPb = refs => (refs ?? []).map(e => [3, [[1, e.schemaUrl || undefined], [2, e.type || undefined], ...(e.idKeys ?? []).map(k => [3, k]), ...(e.descriptionKeys ?? []).map(k => [4, k])]])
  return enc((doc[rk] ?? []).map(r => [1, [
    [1, [...attrsPb(1, r.resource?.attributes), [2, r.resource?.droppedAttributesCount || undefined], ...refsPb(r.resource?.entityRefs)]],
    ...(r[sk] ?? []).map(s => [2, [[1, [...(s.scope?.name ? [[1, s.scope.name]] : []), ...(s.scope?.version ? [[2, s.scope.version]] : []), ...attrsPb(3, s.scope?.attributes), [4, s.scope?.droppedAttributesCount || undefined]]], ...(s[items] ?? []).map(x => [2, record(x)]), [3, s.schemaUrl]]]),
    [3, r.schemaUrl],
  ]]))
}

const kvj = (key, v) => ({ key, value: typeof v === 'number' ? { intValue: String(v) } : { stringValue: v } })
const valueOfKv = a => (a.value?.stringValue ?? (a.value?.intValue !== undefined ? Number(a.value.intValue) : a.value?.doubleValue))
const attrOf = (list, key) => { const a = (list ?? []).find(x => x.key === key); return a ? valueOfKv(a) : undefined }

// What a list's branch hands a remote of one request ([path, OTLP JSON]), as the contract says it
// must: Claude Code's family under its service's name and nothing outside it; resources with their
// listed keys, the label (when set) and the mark, and neither a dropped count nor entity refs (the
// rebuild leaves them behind); scopes empty but for a dropped count; records the list carries with
// their listed keys, a masked name as mcp or other, a log's body its record's fixed name, no event
// name, exemplar, link, trace state or status message, ids only with prompts, an asked result held back;
// points made alike by what was left out made one, their values added. Null when nothing is left.
function branchCopy([path, sent], list, { label } = {}) {
  // a copy of its own: a fault planted in one list's copy never reaches the capture
  const doc = structuredClone(sent)
  const want = expected(CONTRACT, list)
  const signal = path.slice(4)
  const rk = { logs: 'resourceLogs', metrics: 'resourceMetrics', traces: 'resourceSpans' }[signal]
  const sk = { logs: 'scopeLogs', metrics: 'scopeMetrics', traces: 'scopeSpans' }[signal]
  const builtin = new Set(CONTRACT.builtinTools)
  const masked = (w, attrs) => attrs.map(a => (w.masked.includes(a.key) && !builtin.has(String(valueOfKv(a))) ? kvj(a.key, String(valueOfKv(a)).startsWith('mcp__') ? 'mcp' : 'other') : a))
  // a model's cloud resource name goes as what follows its last slash, or other (arnSent)
  const arns = (w, attrs) => attrs.map(a => ((w.arns ?? []).includes(a.key) && typeof valueOfKv(a) === 'string' ? kvj(a.key, arnSent(valueOfKv(a))) : a))
  const keep = (w, attrs) => arns(w, masked(w, (attrs ?? []).filter(a => w.keys.includes(a.key))))
  const resources = []
  for (const r of doc[rk] ?? []) {
    const name = attrOf(r.resource?.attributes, 'service.name')
    if (typeof name !== 'string') continue
    const service = serviceOf(CONTRACT, name)
    if (service === undefined) continue
    const listed = want.resource[service] ?? []
    // rebuilt from its attributes: neither its dropped count nor its entity refs go on
    const resource = { attributes: [kvj('service.name', service), ...(r.resource.attributes ?? []).filter(a => a.key !== 'service.name' && listed.includes(a.key)), ...(label ? [kvj(CONTRACT.label.key, label)] : []), kvj(want.mark.key, want.mark.value)] }
    // a scope cleared but for its dropped count
    const scopeOf = s => (s.scope?.droppedAttributesCount ? { droppedAttributesCount: s.scope.droppedAttributesCount } : {})
    const scopes = []
    for (const s of r[sk] ?? []) {
      if (signal === 'logs') {
        const recs = []
        for (const l of s.logRecords ?? []) {
          const ev = attrOf(l.attributes, 'event.name')
          const w = want.records.logs[`${service} ${ev}`]
          if (!w || want.asks.some(a => a.service === service && a.record === ev && a.values.includes(String(attrOf(l.attributes, a.key))))) continue
          const fixed = CONTRACT.records.find(x => x.signal === 'logs' && x.service === service && x.name === ev)
          const ids = !want.cleared.logs.includes('trace_id')
          recs.push({ timeUnixNano: l.timeUnixNano, observedTimeUnixNano: l.observedTimeUnixNano, severityNumber: l.severityNumber, severityText: l.severityText, flags: l.flags, droppedAttributesCount: l.droppedAttributesCount, body: { stringValue: fixed.body ?? fixed.name },
            attributes: keep(w, l.attributes), ...(ids ? { traceId: l.traceId, spanId: l.spanId } : {}) })
        }
        if (recs.length) scopes.push({ scope: scopeOf(s), logRecords: recs })
      } else if (signal === 'traces') {
        const spans = []
        for (const sp of s.spans ?? []) {
          const w = want.records.traces[`${service} ${sp.name}`]
          if (!w) continue
          spans.push({ traceId: sp.traceId, spanId: sp.spanId, parentSpanId: sp.parentSpanId, name: sp.name, kind: sp.kind, flags: sp.flags, startTimeUnixNano: sp.startTimeUnixNano, endTimeUnixNano: sp.endTimeUnixNano,
            attributes: keep(w, sp.attributes), events: (sp.events ?? []).filter(e => w.events[e.name]).map(e => ({ timeUnixNano: e.timeUnixNano, name: e.name, attributes: (e.attributes ?? []).filter(a => w.events[e.name].includes(a.key)) })),
            droppedAttributesCount: sp.droppedAttributesCount, droppedEventsCount: sp.droppedEventsCount, droppedLinksCount: sp.droppedLinksCount,
            ...(sp.status?.code ? { status: { code: sp.status.code } } : {}) })
        }
        if (spans.length) scopes.push({ scope: scopeOf(s), spans })
      } else {
        const metrics = []
        for (const m of s.metrics ?? []) {
          const w = want.records.metrics[`${service} ${m.name}`]
          if (!w) continue
          const kind = m.gauge ? 'gauge' : 'sum'
          const merged = new Map()
          for (const p of m[kind].dataPoints ?? []) {
            const attrs = keep(w, p.attributes).sort((a, b) => (a.key < b.key ? -1 : 1))
            const id = JSON.stringify([attrs, p.timeUnixNano])
            const value = Number(p.asDouble ?? p.asInt ?? 0)
            const had = merged.get(id)
            if (had) had.asDouble += value
            else merged.set(id, { startTimeUnixNano: p.startTimeUnixNano, timeUnixNano: p.timeUnixNano, asDouble: value, attributes: attrs })
          }
          metrics.push({ name: m.name, unit: m.unit, [kind]: { ...m[kind], dataPoints: [...merged.values()] } })
        }
        if (metrics.length) scopes.push({ scope: scopeOf(s), metrics })
      }
    }
    if (scopes.length) resources.push({ resource, [sk]: scopes })
  }
  return resources.length ? { signal, json: { [rk]: resources } } : null
}

// The capture: a shaped tick, the extras, the same under each planted name, the guard request and the
// plants, each [path, OTLP JSON]; and as the tee keeps them.
const AT = 1795000000000
const WORD = 'ZQW'
const captureDocs = () => [
  ...Object.entries(shapedTick('glist1-0', AT)),
  ...Object.entries(extras(WORD, AT)),
  ...Object.entries({ ...FAMILY.inside, ...FAMILY.outside }).flatMap(([n, s]) => Object.entries(extras(WORD, AT, { service: n, session: s, resourceIdentity: n === 'claude-code-zeta' }))),
  ...Object.entries(guardExtras(AT)),
  ...Object.entries(plants(WORD, AT)),
]
const asCaptured = docs => docs.map(([path, doc]) => ({ path, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(doc)) }))
// What a remote got of `docs` under a list, as the stand-in keeps it ({ signal, decoded, raw }).
// `change(signal, json)` plants a fault in what the branch handed on before it is written.
const remoteOf = (docs, list, { label, change } = {}) => docs.map(d => branchCopy(d, list, { label })).filter(Boolean).map(({ signal, json }) => {
  change?.(signal, json)
  const raw = toPb(signal, json)
  return { signal, decoded: decode(signal, raw, false), raw }
})
// the log records, spans and points of a JSON request, with their service, for a planted fault
const itemsOf = (signal, json) => Object.values(json)[0].flatMap(r => Object.entries(r).filter(([k]) => k.startsWith('scope')).flatMap(([, ss]) => ss.flatMap(s => (s.logRecords ?? s.spans ?? s.metrics ?? []).map(x => ({ x, r, s })))))
const judgeAs = (bodies, text, { label, word = WORD, captured } = {}) => {
  const list = listOf(text)
  return listJudged(bodies, { contract: CONTRACT, list, want: expected(CONTRACT, list), captured, label, word, where: `share ${text}` })
}

const LISTS = ['usage,sessions', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'productivity,sessions', 'detail', 'machine', 'tools,names']

test('a list\'s copy as the contract says it: every list fed the capture passes, field by field, presence first', () => {
  const docs = captureDocs()
  const captured = capturedBodies(asCaptured(docs))
  for (const text of [...LISTS, EVERY.join(','), 'tools,agents,requests,sessions,usage']) {
    const label = text.startsWith('tools,agents') ? 'desk' : undefined
    const bodies = remoteOf(docs, listOf(text), { label })
    assert.equal(judgeAs(bodies, text, { label, captured }), '', text)
    // every body came as protobuf, and the field walk finds nothing held back in it
    for (const b of bodies) assert.deepEqual(fieldsWrong(b.signal, b.raw, CONTRACT, expected(CONTRACT, listOf(text)).cleared), [], text)
  }
  // the two lists in another order are the same list: normalList's order, and the mark says it
  assert.deepEqual(listOf('sessions,usage'), ['usage', 'sessions'])
})

test('presence first: what the capture holds and the list carries must arrive, and what it does not hold is said as unproven', () => {
  const docs = captureDocs()
  const captured = capturedBodies(asCaptured(docs))
  const list = listOf('tools')
  const want = expected(CONTRACT, list)
  const bodies = remoteOf(docs, list)
  assert.deepEqual(keySetsWrong(bodies, captured, want, CONTRACT), [])
  assert.deepEqual(recordsMissing(bodies, captured, want, CONTRACT), [])
  // nothing arrived: every record is missing, and the judge says so before any absence
  assert.deepEqual(recordsMissing([], captured, want, CONTRACT), ['logs claude-code tool_result'])
  assert.match(judgeAs([], 'tools', { captured }), /^at share tools: the remote did not get what the capture holds and the list carries: logs claude-code tool_result; resource of claude-code service\.name/)
  // one key dropped on the way
  const dropped = remoteOf(docs, list, { change: (s, json) => { for (const { x } of itemsOf(s, json)) x.attributes = x.attributes.filter(a => a.key !== 'duration_ms') } })
  assert.equal(judgeAs(dropped, 'tools', { captured }), 'at share tools: the remote did not get what the capture holds and the list carries: logs claude-code tool_result duration_ms')
  // spelled another way: a resource key dropped
  const noVersion = remoteOf(docs, list, { change: (s, json) => { for (const r of Object.values(json)[0]) r.resource.attributes = r.resource.attributes.filter(a => a.key !== 'service.version') } })
  assert.match(judgeAs(noVersion, 'tools', { captured }), /resource of claude-code service\.version$/)
  // the AskUserQuestion result, held back by tools, is not waited for; the asked value is in want
  assert.deepEqual(want.asks.map(a => a.values), [['AskUserQuestion', 'ExitPlanMode']])
  // unproven: a key tools carries that no plant holds is said, never passed; under every group, much more
  const un = unprovenOf(captured, want, CONTRACT)
  assert.deepEqual([un.records, un.keys, un.droppedWhole], [[], ['logs claude-code tool_result event.timestamp'], []])
  // held back and never in the capture: said, so that its absence at the remote is not taken as proof;
  // a held-back key the capture held (the request's model, the tool's parameters) is not in it
  assert.ok(un.heldBack.includes('logs claude-code api_request speed'))
  assert.ok(!un.heldBack.includes('logs claude-code api_request model'))
  assert.ok(!un.heldBack.includes('logs claude-code tool_result tool_parameters'))
  assert.ok(!un.heldBack.some(k => k.startsWith('logs claude-code tool_result ') && want.records.logs['claude-code tool_result'].keys.includes(k.split(' ').at(-1))))
  // a record the capture held only with a link: dropped whole, said by name; held plain beside it, not
  const span = (links) => ({ traceId: 'ab'.repeat(16), spanId: 'cd'.repeat(8), name: 'claude_code.interaction', kind: 1, startTimeUnixNano: String(AT * 1e6), endTimeUnixNano: String(AT * 1e6 + 1000), ...(links ? { links: [{ traceId: 'ef'.repeat(16), spanId: '12'.repeat(8) }] } : {}) })
  const tracesDoc = spans => ['/v1/traces', { resourceSpans: [{ resource: { attributes: [kvj('service.name', 'claude-code')] }, scopeSpans: [{ spans }] }] }]
  const prompts = expected(CONTRACT, listOf('prompts'))
  assert.deepEqual(unprovenOf(capturedBodies(asCaptured([tracesDoc([span(true)])])), prompts, CONTRACT).droppedWhole, ['traces claude-code claude_code.interaction'])
  assert.deepEqual(unprovenOf(capturedBodies(asCaptured([tracesDoc([span(true), span(false)])])), prompts, CONTRACT).droppedWhole, [])
  const every = unprovenOf(captured, expected(CONTRACT, EVERY), CONTRACT)
  assert.ok(every.records.includes('metrics machine system.cpu.time'))
  assert.ok(every.records.length > 10 && every.keys.length > 10)
  // a record the capture does not hold is never one the judge waits for
  assert.ok(!recordsMissing([], captured, expected(CONTRACT, EVERY), CONTRACT).includes('metrics machine system.cpu.time'))
})

// One fault of the check's guards, planted in the copy a list's branch handed on: [why, list, change,
// the words the judge must then fail on]. Each is spelled twice where a text check could be fooled.
const findLog = (json, name) => itemsOf('logs', json).find(({ x }) => attrOf(x.attributes, 'event.name') === name)
const GUARDS = [
  ['a span without prompts', 'tools', null, /^at share tools: a span reached the remote without prompts: claude-code claude_code\.interaction/, { extra: 'prompts' }],
  ['a log\'s trace id without prompts', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.traceId = 'ab'.repeat(16) }, /^at share tools: a log reached the remote with a trace id without prompts: claude-code tool_result$/],
  ['a log\'s span id alone without prompts', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.spanId = 'cd'.repeat(8) }, /a log reached the remote with a trace id without prompts: claude-code tool_result$/],
  ['AskUserQuestion without prompts', 'tools', (s, json) => {
    if (s !== 'logs') return
    const { x, s: scope } = findLog(json, 'tool_result')
    scope.logRecords.push({ ...structuredClone(x), attributes: x.attributes.map(a => (a.key === 'tool_name' ? kvj('tool_name', 'AskUserQuestion') : a.key === 'duration_ms' ? kvj('duration_ms', PLANTED.ask) : a)) })
  }, /^at share tools: tool_result of AskUserQuestion reached the remote without prompts$/],
  ['ExitPlanMode without prompts', 'tools', (s, json) => {
    if (s !== 'logs') return
    const { x, s: scope } = findLog(json, 'tool_result')
    scope.logRecords.push({ ...structuredClone(x), attributes: x.attributes.map(a => (a.key === 'tool_name' ? kvj('tool_name', 'ExitPlanMode') : a)) })
  }, /^at share tools: tool_result of ExitPlanMode reached the remote without prompts$/],
  ['an agent id without agents', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.attributes.push(kvj('agent_id', 'a-1')) }, /^at share tools: an agent id reached the remote without agents: tool_result agent_id$/],
  ['a parent agent id without agents', 'usage,sessions', (s, json) => { if (s === 'metrics') itemsOf(s, json)[0].x.sum?.dataPoints[0].attributes.push(kvj('parent_agent_id', 'a-0')) }, /an agent id reached the remote without agents: claude_code\.token\.usage parent_agent_id/],
  ['the word in a key', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.attributes.push(kvj('note', `a ${WORD}`)) }, /^at share tools: the marked word reached the remote in logs claude-code tool_result note$/],
  ['the word on a resource', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].resource.attributes.push(kvj('host.name', `${WORD}-host`)) }, /the marked word reached the remote in resource host\.name$/],
  ['the word in a body', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.body = { stringValue: `tool ${WORD}` } }, /the marked word reached the remote in logs claude-code tool_result body$/],
  ['a key the list does not carry', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.attributes.push(kvj('speed', 'fast')) }, /^at share tools: the remote got what the list does not carry: tool_result speed$/],
  ['an id of the API\'s', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.attributes.push(kvj('tool_use_id', 'toolu_x')) }, /^at share tools: an id Anthropic's API issued reached the remote: tool_result tool_use_id$/],
  ['an id of the API\'s with every group', EVERY.join(','), (s, json) => { if (s === 'logs') findLog(json, 'api_request')?.x.attributes.push(kvj('request_id', 'req_x'), kvj('client_request_id', 'creq_x')) }, /an id Anthropic's API issued reached the remote: api_request request_id; api_request client_request_id$/],
  ['a message id with prompts', 'prompts', (s, json) => { if (s === 'logs') findLog(json, 'user_prompt')?.x.attributes.push(kvj('message.uuid', 'm-x')) }, /^at share prompts: an id that finds a prompt's or a reply's text reached the remote: user_prompt message\.uuid$/],
  ['a counter of Claude Code\'s without sessions', 'detail', null, /^at share detail: a counter of Claude Code's reached the remote without sessions: claude_code\.commit\.count$/, { extra: 'detail,sessions', signal: 'metrics' }],
  ['a model\'s cloud resource name whole', 'requests', (s, json) => { if (s === 'logs') for (const a of findLog(json, 'api_request')?.x.attributes ?? []) if (a.key === 'model') a.value.stringValue = ARN.slashed }, /^at share requests: a model named by a cloud resource name did not arrive as what follows its last slash, or other: api_request model zeta1$/],
  ['a model\'s cloud resource name whole beside its tail', 'requests', (s, json) => { if (s === 'logs' && findLog(json, 'api_request')) { const { x, s: scope } = findLog(json, 'api_request'); scope.logRecords.push({ ...structuredClone(x), attributes: x.attributes.map(a => (a.key === 'model' ? kvj('model', ARN.bare) : a)) }) } }, /^at share requests: a model's cloud resource name reached the remote whole: api_request model arn:aws:bedrock:us-east-1:0{12}:zeta$/],
  ['the account\'s digits in another key', 'requests', (s, json) => { if (s === 'logs') findLog(json, 'api_request')?.x.attributes.push(kvj('note', `account ${ARN.account}`)) }, /^at share requests: the account's digits of a model's cloud resource name reached the remote in logs claude-code api_request note$/],
  ['a resource\'s entity refs', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].resource.entityRefs = structuredClone(ENTITY_REFS) }, /^at share tools: a resource's entity refs reached the remote: logs of claude-code$/],
  ['a log\'s flags lost', 'tools', (s, json) => { if (s === 'logs') for (const { x } of itemsOf(s, json)) delete x.flags }, /^at share tools: the remote did not get a field the list lets go as the capture held it: logs claude-code tool_result: flags 1$/],
  // what the rebuilt resource leaves behind, arriving: its dropped count, on one signal, then on two
  ['a resource\'s dropped count', 'tools', (s, json) => { if (s === 'logs') for (const r of Object.values(json)[0]) r.resource.droppedAttributesCount = 2 }, /^at share tools: a field the rebuilt resource leaves behind reached the remote: a resource's dropped count \(logs of claude-code\)$/],
  ['a resource\'s dropped count on two signals', 'usage,sessions,requests', (s, json) => { if (s !== 'traces') for (const r of Object.values(json)[0]) r.resource.droppedAttributesCount = 1 }, /^at share usage,sessions,requests: a field the rebuilt resource leaves behind reached the remote: a resource's dropped count \((?=[^)]*metrics of claude-code)(?=[^)]*logs of claude-code)[^)]*\)$/],
  // entity refs beside it: the entity refs' own words come first
  ['a resource\'s entity refs and dropped count', 'tools', (s, json) => { if (s === 'logs') for (const r of Object.values(json)[0]) Object.assign(r.resource, { entityRefs: structuredClone(ENTITY_REFS), droppedAttributesCount: 2 }) }, /^at share tools: a resource's entity refs reached the remote: logs of claude-code$/],
  // the fields the rebuild keeps, each lost on the way
  ['a log\'s dropped count lost', 'tools', (s, json) => { if (s === 'logs') for (const { x } of itemsOf(s, json)) delete x.droppedAttributesCount }, /^at share tools: the remote did not get a field the list lets go as the capture held it: logs claude-code tool_result: dropped_attributes_count 1$/],
  ['a log\'s observed time made its time', 'tools', (s, json) => { if (s === 'logs') for (const { x } of itemsOf(s, json)) x.observedTimeUnixNano = x.timeUnixNano }, /^at share tools: the remote did not get a field the list lets go as the capture held it: logs claude-code tool_result: observed_timestamp \d+$/],
  ['a scope\'s dropped count lost', 'tools', (s, json) => { if (s === 'logs') for (const r of Object.values(json)[0]) for (const sc of r.scopeLogs) sc.scope = {} }, /^at share tools: the remote did not get a field the list lets go as the capture held it: logs claude-code tool_result: scope dropped_attributes_count 1$/],
  ['a span\'s parent lost', 'prompts,requests', (s, json) => { if (s === 'traces') for (const { x } of itemsOf(s, json)) delete x.parentSpanId }, /the remote did not get a field the list lets go as the capture held it: traces claude-code claude_code\.llm_request: parent_span_id [0-9a-f]{16}/],
  ['a span\'s dropped counts lost', 'prompts,requests', (s, json) => { if (s === 'traces') for (const { x } of itemsOf(s, json)) { delete x.droppedEventsCount; delete x.droppedLinksCount } }, /the remote did not get a field the list lets go as the capture held it: traces claude-code claude_code\.llm_request: dropped_events_count 1; traces claude-code claude_code\.llm_request: dropped_links_count 1$/],
  ['a span\'s flags lost', 'prompts,requests', (s, json) => { if (s === 'traces') for (const { x } of itemsOf(s, json)) delete x.flags }, /the remote did not get a field the list lets go as the capture held it: traces claude-code claude_code\.llm_request: flags 256$/],
  ['a record the list does not carry', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').s.logRecords.push({ body: { stringValue: 'claude_code.api_request' }, attributes: [kvj('event.name', 'api_request')] }) }, /the remote got what the list does not carry: logs claude-code api_request$/],
  ['an event name', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.eventName = 'claude_code.tool_result' }, /the remote got what the list does not carry: tool_result event_name$/],
  ['a resource schema_url', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].schemaUrl = 'https://schema.example.net/x' }, /^at share tools: a field reached the remote that the list does not let go: logs claude-code \(resource\): schema_url, which the list holds back$/],
  ['a scope schema_url', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].scopeLogs[0].schemaUrl = 'https://schema.example.net/x' }, /a field reached the remote that the list does not let go: logs claude-code \(scope\): schema_url, which the list holds back$/],
  ['a scope name', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].scopeLogs[0].scope.name = 'com.anthropic.claude_code.events' }, /logs claude-code \(scope\): name, which the list holds back$/],
  ['a metric description', 'usage,sessions', (s, json) => { if (s === 'metrics') itemsOf(s, json)[0].x.description = 'made up' }, /a field reached the remote that the list does not let go: metrics claude-code claude_code\.(token|cost)\.usage: description, which the list holds back/],
  ['the mark left out', 'tools', (s, json) => { for (const r of Object.values(json)[0]) r.resource.attributes = r.resource.attributes.filter(a => a.key !== 'skyggn.share') }, /^at share tools: the mark skyggn\.share is not "tools" on \d+ records: logs of claude-code with no mark$/],
  ['the mark in another order', 'usage,sessions', (s, json) => { for (const r of Object.values(json)[0]) for (const a of r.resource.attributes) if (a.key === 'skyggn.share') a.value.stringValue = 'sessions,usage' }, /the mark skyggn\.share is not "usage,sessions" on \d+ records: metrics of claude-code reading "sessions,usage"/],
  ['an identity key', 'tools', (s, json) => { if (s === 'logs') findLog(json, 'tool_result').x.attributes.push(kvj('user.email', 'a@example.net')) }, /^at share tools: an identity key reached the remote: user\.email$/],
  ['an identity key on a resource, another case', 'tools', (s, json) => { if (s === 'logs') Object.values(json)[0][0].resource.attributes.push(kvj('User.Id', 'f')) }, /an identity key reached the remote: User\.Id$/],
  ['a masked name whole without names', 'tools', (s, json) => { if (s === 'logs') for (const a of findLog(json, 'tool_result').x.attributes) if (a.key === 'tool_name') a.value.stringValue = PLANTED.mcpName }, /^at share tools: a masked name reached the remote whole without names: tool_result tool_name mcp__srv__tool$/],
  ['the MCP name masked with names', 'tools,names', (s, json) => { if (s === 'logs') for (const a of findLog(json, 'tool_result').x.attributes) if (a.key === 'tool_name') a.value.stringValue = 'mcp' }, /^at share tools,names: the planted MCP tool's result reached the remote as mcp, not mcp__srv__tool$/],
  ['two points alike', 'usage,sessions', (s, json) => { if (s === 'metrics') { const m = itemsOf(s, json).find(({ x }) => x.name === 'claude_code.token.usage')?.x; m?.sum.dataPoints.push(structuredClone(m.sum.dataPoints.at(-1))) } }, /^at share usage,sessions: a request to the remote held two points alike: claude_code\.token\.usage /],
  ['the extras short', 'usage,sessions', (s, json) => { if (s === 'metrics') for (const { x } of itemsOf(s, json)) for (const p of x.sum?.dataPoints ?? []) if (attrOf(p.attributes, 'model') === 'extra-pair' && attrOf(p.attributes, 'session.id') === 'groups-extra') p.asDouble = 1 }, /^at share usage,sessions: the extras, the sums are not what was sent: claude_code\.token\.usage \d+, not 60$/],
]

test('each guard\'s fault planted in what a branch handed on fails on its own words, and the copy without it passes', () => {
  const docs = captureDocs()
  const captured = capturedBodies(asCaptured(docs))
  for (const [why, text, change, words, opts = {}] of GUARDS) {
    const list = listOf(text)
    assert.equal(judgeAs(remoteOf(docs, list), text, { captured }), '', `${why}: the copy without it`)
    const bodies = [...remoteOf(docs, list, { change: change ?? undefined }), ...(opts.extra ? remoteOf(docs, listOf(opts.extra)).filter(b => b.signal === (opts.signal ?? 'traces')) : [])]
    assert.match(judgeAs(bodies, text, { captured }), words, why)
  }
  // the label: none set, then desk, and desk-2 where desk was set
  const five = 'tools,agents,requests,sessions,usage'
  assert.equal(judgeAs(remoteOf(docs, listOf(five), { label: 'desk' }), five, { label: 'desk', captured }), '')
  assert.match(judgeAs(remoteOf(docs, listOf(five)), five, { label: 'desk', captured }), /^at share tools,agents,requests,sessions,usage: \d+ records not labeled "desk": .*with no service\.instance\.id/)
  assert.match(judgeAs(remoteOf(docs, listOf(five), { label: 'desk-2' }), five, { label: 'desk', captured }), /records not labeled "desk": .* with service\.instance\.id "desk-2"/)
  assert.match(judgeAs(remoteOf(docs, listOf(five), { label: 'desk' }), five, { captured }), /the remote got what the list does not carry: resource service\.instance\.id$/)
  // a body that came as JSON is not walked field by field: never passed
  const json = remoteOf(docs, listOf('tools')).map(b => ({ signal: b.signal, decoded: b.decoded }))
  assert.match(judgeAs(json, 'tools', { captured }), /a field reached the remote that the list does not let go: logs: a request came as JSON, which the field walk does not read$/)
  // a cleared id (all zeros) is no id: the copy passes
  const zero = remoteOf(docs, listOf('tools'), { change: (s, j) => { if (s === 'logs') { const { x } = findLog(j, 'tool_result'); x.traceId = '0'.repeat(32); x.spanId = '0'.repeat(16) } } })
  assert.equal(judgeAs(zero, 'tools', { captured }), '')
})

test('the field walk reads every field by its number, a field the contract names no place for included', () => {
  const contract = CONTRACT
  const cleared = expected(contract, listOf('tools')).cleared
  const log = extra => enc([[1, [[1, attrsPb(1, [kvj('service.name', 'claude-code')])], [2, [[1, []], [2, [[1, { f64: 1n }], [6, [[1, 'event.name'], [2, [[1, 'tool_result']]]]], ...extra]]]]]]])
  assert.deepEqual(fieldsWrong('logs', log([]), contract, cleared), [])
  assert.deepEqual(fieldsWrong('logs', log([[4, 7]]), contract, cleared), ['logs claude-code tool_result: field 4, which the contract names no place for'])
  assert.deepEqual(fieldsWrong('logs', log([[12, 'claude_code.tool_result']]), contract, cleared), ['logs claude-code tool_result: event_name, which the list holds back'])
  assert.deepEqual(fieldsWrong('logs', log([[9, Buffer.alloc(16, 1)]]), contract, cleared), ['logs claude-code tool_result: trace_id, which the list holds back'])
  // a cleared id, all zeros, is none
  assert.deepEqual(fieldsWrong('logs', log([[9, Buffer.alloc(16)], [10, Buffer.alloc(8)]]), contract, cleared), [])
  // with prompts the ids go
  assert.deepEqual(fieldsWrong('logs', log([[9, Buffer.alloc(16, 1)]]), contract, expected(contract, EVERY).cleared), [])
  // a span's status message, never sent; its code under every group
  const span = status => enc([[1, [[1, attrsPb(1, [kvj('service.name', 'claude-code')])], [2, [[2, [[5, 'claude_code.llm_request'], [15, status]]]]]]]])
  assert.deepEqual(fieldsWrong('traces', span([[3, 2]]), contract, expected(contract, EVERY).cleared), [])
  assert.deepEqual(fieldsWrong('traces', span([[2, 'boom'], [3, 2]]), contract, expected(contract, EVERY).cleared), ['traces claude-code claude_code.llm_request: status message, which no list lets go'])
  // a field of the request itself, or of a resource's records, the contract names no place for
  assert.deepEqual(fieldsWrong('logs', enc([[2, 'x']]), contract, cleared), ['logs: field 2 of the request, which the contract names no place for'])
  assert.deepEqual(fieldsWrong('logs', enc([[1, [[1, attrsPb(1, [kvj('service.name', 'claude-code')])], [9, 'x']]]]), contract, cleared), ['logs claude-code: field 9 of a resource\'s records, which the contract names no place for'])
})

test('the mark on every resource: the list in the contract\'s order, read off what a remote got', () => {
  const docs = captureDocs()
  const bodies = remoteOf(docs, listOf('usage,sessions'))
  assert.equal(markWrong(bodies, 'skyggn.share', 'usage,sessions'), '')
  assert.match(markWrong(bodies, 'skyggn.share', 'sessions,usage'), /^the mark skyggn\.share is not "sessions,usage" on \d+ records: metrics of claude-code reading "usage,sessions"/)
  assert.equal(markWrong([], 'skyggn.share', 'tools'), 'the remote got no record to read the mark skyggn.share on')
  // the contract's mark is the key the model wants
  assert.equal(CONTRACT.mark.key, 'skyggn.share')
  assert.deepEqual(expected(CONTRACT, listOf('sessions,usage')).mark, { key: 'skyggn.share', value: 'usage,sessions' })
  // the stores hold none of it: each count 0 once each answered for the check's own key; an answer missing is no answer
  const seen = { 'Prometheus target_info': 1, Loki: 2, Tempo: 1 }
  assert.equal(storesMarkWrong('skyggn.share', { 'Prometheus target_info': 0, Loki: 0, Tempo: 0 }, seen), '')
  assert.equal(storesMarkWrong('skyggn.share', { 'Prometheus target_info': 2, Loki: 0, Tempo: -1 }, seen), 'the stores answer for the mark skyggn.share: Prometheus target_info 2, Tempo did not answer')
  // presence first: a store that never answered for check.share has its silence not judged, a leg that is never above zero included
  assert.equal(storesMarkWrong('skyggn.share', { 'Prometheus target_info': 0, Loki: 0, Tempo: 0 }), 'the stores did not answer for check.share posted to the door in Prometheus target_info, Loki, Tempo: their silence on the mark skyggn.share is not judged')
  assert.equal(storesMarkWrong('skyggn.share', { 'Prometheus target_info': 0, Loki: 0, Tempo: 0 }, { ...seen, Tempo: 0 }), 'the stores did not answer for check.share posted to the door in Tempo: their silence on the mark skyggn.share is not judged')
  assert.equal(storesMarkWrong('skyggn.share', { 'Prometheus target_info': 0, Loki: 0, Tempo: 0 }, { ...seen, Loki: -1 }), 'the stores did not answer for check.share posted to the door in Loki (no answer): their silence on the mark skyggn.share is not judged')
  // the presence post: a log, a point and a span, each resource carrying the key of the mark's shape, under the check's own service
  const p = recordsIn(bodiesOf(storesPresenceTick(AT)))
  assert.deepEqual(p.map(r => r.signal), ['logs', 'metrics', 'traces'])
  assert.ok(p.every(r => r.service === SERVICE && r.resource.includes(STORES_PRESENCE.key)))
  assert.equal(STORES_PRESENCE.key.split('.').length, CONTRACT.mark.key.split('.').length)
  // the check asks the stores the same way for both keys, presence first, and no series but target_info
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.ok(source.includes('presence = await storesAnswer(STORES_PRESENCE.key)') && source.indexOf('presence = await storesAnswer(STORES_PRESENCE.key)') < source.indexOf('return storesMarkWrong(contract.mark.key, await storesAnswer(contract.mark.key), presence)'))
  assert.ok(!source.includes("'Prometheus series': series"))
})

test('none: presence first, then the folder, Alloy\'s exporters and the stand-in each say nothing goes', () => {
  const template = readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8')
  const ok = { ticked: true, forwardSeen: true, files: ['local.alloy'], text: template, template, metrics: 'alloy_build_info 1', after: 0 }
  // a /metrics that did not answer, or answered with no series of Alloy's, is no answer
  assert.equal(noneWrong({ ...ok, metrics: '' }), "after share none Alloy's /metrics did not answer: what it sends is not judged")
  assert.equal(noneWrong({ ...ok, metrics: 'up 1\nprocess_cpu_seconds_total 2' }), "after share none what answered for Alloy's /metrics names no alloy_ series: what it sends is not judged")
  assert.equal(noneWrong({ ...ok, metrics: '# HELP x\nalloy_component_controller_running_components 12' }), '')
  assert.equal(noneWrong(ok), '')
  assert.equal(noneWrong({ ...ok, ticked: false }), 'after share none no shaped tick reached the stores: what reached the remote is not judged')
  assert.equal(noneWrong({ ...ok, forwardSeen: false }), `Alloy's /metrics never named ${FORWARD_COMPONENT} while it forwarded: its absence is not judged`)
  // the guard of the empty list: the template picked by the remote alone renders forward.alloy
  assert.equal(noneWrong({ ...ok, files: ['forward.alloy'] }), 'after share none the rendered folder holds forward.alloy, not local.alloy alone')
  assert.equal(noneWrong({ ...ok, files: ['forward.alloy', 'local.alloy'] }), 'after share none the rendered folder holds forward.alloy, local.alloy, not local.alloy alone')
  assert.equal(noneWrong({ ...ok, text: `${template}\n// more` }), 'after share none local.alloy is not grafana/alloy/local.alloy as it is')
  assert.equal(noneWrong({ ...ok, metrics: `alloy_build_info 1\notelcol_exporter_sent{component_id="${FORWARD_COMPONENT}"} 3` }), `after share none Alloy's /metrics names ${FORWARD_COMPONENT}`)
  assert.equal(noneWrong({ ...ok, after: 2 }), 'after share none the stand-in got 2 requests')
  assert.equal(noneWrong({ ...ok, after: 1 }), 'after share none the stand-in got 1 request')
  // the exporter's name is the one the forward template gives it
  assert.ok(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8').includes('otelcol.exporter.otlphttp "forward" {'))
  // the count none judges is of every request the stand-in got, whatever it answered (a 401 or a 404
  // keeps no body): counted before any answer, and read off that count, never off the bodies kept
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.equal(noneCountWrong(source), '')
  const bodiesKept = source.replace('after: remote.requests - from', 'after: remote.bodies.length - from')
  assert.equal(noneCountWrong(bodiesKept), "none counts the stand-in's requests off what it kept, not off every request it got")
  assert.equal(noneCountWrong(bodiesKept.replace('const from = remote.requests\n', 'const from = remote.bodies.length\n')), "none counts the stand-in's requests off what it kept, not off every request it got")
  const after401 = source.replace('      st.requests++\n', '').replace('      if (req.method !== \'POST\' || !m) return answer(404)\n', "      if (req.method !== 'POST' || !m) return answer(404)\n      st.requests++\n")
  assert.notEqual(after401, source)
  assert.equal(noneCountWrong(after401), 'the stand-in counts a request after it may answer 401 or 404: a refused request would go uncounted')
  assert.equal(noneCountWrong(source.replace('      st.requests++\n', '')), 'the stand-in counts no request')
})
// Where none's count of the stand-in's requests is not of every request it got: '' when it is.
function noneCountWrong(source) {
  const handler = source.slice(source.indexOf('function standIn()'), source.indexOf("answer(200)", source.indexOf('function standIn()')))
  const counted = handler.indexOf('st.requests++')
  if (counted < 0) return 'the stand-in counts no request'
  const firstAnswer = Math.min(...['return answer(401)', 'return answer(404)', 'return answer(400)'].map(s => handler.indexOf(s)).filter(i => i >= 0))
  if (counted > firstAnswer) return 'the stand-in counts a request after it may answer 401 or 404: a refused request would go uncounted'
  const none = source.slice(source.indexOf("if (!(await readyFor('none'"), source.indexOf("prove('none', 'passed'"))
  if (!none.includes('const from = remote.requests\n') || !none.includes('after: remote.requests - from') || /remote\.bodies/.test(none)) return "none counts the stand-in's requests off what it kept, not off every request it got"
  return ''
}

// --- one group a branch ---

test('one Alloy with a branch for each list: the door hands each every signal, each ends in its own batch, exporter and path', () => {
  const base = readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8')
  const lists = LISTS.map(listOf)
  const standIn = 'http://127.0.0.1:39100/otlp'
  const text = branchesText(base, CONTRACT, lists, standIn)
  assert.deepEqual(branchesWrong(text, lists, standIn), [])
  for (const [i, list] of lists.entries()) {
    assert.ok(text.includes(`endpoint = "${standIn}/g/${listText(list)}"`), listText(list))
    assert.ok(text.includes(`otelcol.processor.transform "remote_mark_g${i}" {`), listText(list))
  }
  assert.ok(!text.includes(BRANCH_ENTRY))
  // the stand-in's path for a branch is the one it reads its list from
  assert.match(`/otlp/g/${listText(lists[0])}/v1/logs`, /^\/otlp(?:\/g\/([a-z,]+))?\/v1\/(logs|metrics|traces)$/)
  // valid: the lists in another order
  const other = [...lists].reverse()
  assert.deepEqual(branchesWrong(branchesText(base, CONTRACT, other, standIn), other, standIn), [])
  // planted: one branch's last step back on the remote's own batch
  const markBlock = text.slice(text.indexOf('otelcol.processor.transform "remote_mark_g3" {'))
  const end = markBlock.indexOf('\n}\n')
  const planted = text.replace(markBlock.slice(0, end), markBlock.slice(0, end).replaceAll('otelcol.processor.batch.g3.input', 'otelcol.processor.batch.forward.input'))
  assert.notEqual(planted, text)
  assert.deepEqual(branchesWrong(planted, lists, standIn), [`${listText(lists[3])}'s branch ends in otelcol.processor.batch.forward.input, not otelcol.processor.batch.g3.input alone`])
  // planted: the door hands one branch two signals; an exporter to the wrong path; the untagged entry kept
  assert.deepEqual(branchesWrong(text.replace(`${BRANCH_ENTRY.replace('.remote_identity.', '.remote_identity_g5.')}, `, ''), lists, standIn), [`the door hands ${listText(lists[5])}'s branch 2 signals, not 3`])
  assert.deepEqual(branchesWrong(text.replace(`/g/${listText(lists[7])}"`, '/g/detailx"'), lists, standIn), [`${listText(lists[7])}'s exporter does not send to ${standIn}/g/${listText(lists[7])}`])
  assert.ok(branchesWrong(`${text}\n// ${BRANCH_ENTRY}`, lists, standIn).includes(`the untagged ${BRANCH_ENTRY} is named`))
  // a stand-in off loopback or without a path is refused before anything is written
  assert.throws(() => branchesText(base, CONTRACT, lists, 'http://example.net/otlp'), /a stand-in is a loopback address with a path/)
  assert.throws(() => branchesText(base, CONTRACT, lists, 'http://127.0.0.1:39100'), /a stand-in is a loopback address with a path/)
})

test('the check runs the ten lists in one Alloy, as up starts it, and up starts the stack\'s own again', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const block = source.slice(source.indexOf("at = 'one group a branch'"), source.indexOf("at = 'a change of list'"))
  assert.ok(block.includes('const LISTS = LISTS_LITERAL.map(([, list]) => list)'))
  assert.deepEqual(LISTS_LITERAL.map(([t]) => t), LISTS)
  for (const want of ['branchesWrong(text, LISTS, standIn, { gridless: GRID.list })', 'writeFileSync(file, text)', "commands(cfg2, bins, join(work, 'data', 'conf')).otelcol", 'cfg2.ports.alloyHttp = alloyPort', 'await replay(captured)',
    "const again = command('up')", 'listJudged(ofBranch(list), { contract, list, want: expected(contract, list), captured: capturedB, label: undefined, word: WORD'])
    assert.ok(block.includes(want), want)
})

// --- the bound, and presence before absence in the check's source ---

test('the run is bounded at 13 minutes: past it the check fails at the proof it was at', () => {
  assert.equal(boundLine(13, 'groups'), 'bound: past 13 min at groups')
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.equal(source.split('const BOUND_MS = 13 * 60_000').length - 1, 1)
  assert.equal(source.split("setTimeout(() => finish({ status: 'failed', why: boundLine(BOUND_MS / 60_000, at), proofs }), BOUND_MS)").length - 1, 1)
  // each proof names itself before it starts
  for (const name of ['alloy runs', 'dashboards', 'machine', 'forwarding', 'identity', 'the token', 'the label', 'groups', 'none', 'lists', 'one group a branch', 'a change of list', 'two remotes', 'an outage', 'a held stop', 'a refused token', 'every POST 200', 'down and reset', 'alone runs', 'alone sends', 'the token alone', 'alone stops']) {
    assert.equal(source.split(`at = '${name}'`).length - 1, 1, name)
  }
})

test('each proof\'s line ends with its time and its record holds its ms; a poll asks every POLL_MS, the refused token\'s every 2 s', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  // skip, not judged and prove each write through the clock, and nothing writes a proof past it
  assert.equal(source.split('const ms = clock.record(name, ').length - 1, 3)
  assert.doesNotMatch(source, /\bproofs(\[[^\]]+\]|\.\w+)\s*=(?!=)|Object\.assign\(proofs/)
  assert.match(source, /^const clock = proofClock\(proofs, began\)$/m)
  assert.ok(source.indexOf('const began = Date.now()') < source.indexOf('const clock = proofClock(proofs, began)'))
  // the record: seconds and afterMs at one instant, after the stack is cleaned up
  assert.equal(source.split('r = { ...timed({ ...r, claude: ENGINE_VERSION }, { began, done: Date.now(), clock }), ...(unproven.length ? { unproven } : {}) }').length - 1, 1)
  assert.ok(source.indexOf('const killed = cleanUp(') < source.indexOf('...timed({ ...r'))
  // the poll: POLL_MS unless told, and the bound is the deadline as given
  assert.match(source, /async function until\(wrong, ms, every = POLL_MS\) \{\n {2}const deadline = Date\.now\(\) \+ ms\n(?: {4}.*\n| {2}.*\n)*? {4}await wait\(every\)\n {2}\}\n\}/)
  assert.doesNotMatch(source, /await wait\(2000\)\n {2}\}\n\}/)
  // one poll asks every 2 s: the refused token's, whose every pass runs status through spawnSync
  const told = [...source.matchAll(/[})], \d+, (\d+)\)/g)]
  assert.deepEqual(told.map(m => m[1]), ['2000'])
  const refused = source.slice(source.indexOf("at = 'a refused token'"), source.indexOf("at = 'every POST 200'"))
  assert.ok(refused.includes("const status = command('status')") && refused.includes('}, 60000, 2000)'), 'the refused token\'s poll')
  assert.match(source, /function command\(\.\.\.args\) \{\n {2}const r = spawnSync\(/)
})

test('the forward batch\'s timeout is read off the shipped file, and a remote that is away is waited on until Alloy tried it after the last tick and that timeout passed', () => {
  assert.equal(forwardBatchMs(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8')), 2000)
  assert.equal(forwardBatchMs('otelcol.processor.batch "forward" {\n  timeout = "750ms"\n  output {\n    logs = [x.input]\n  }\n}'), 750)
  // planted: another batch's timeout, or none at all, is never taken for the forward batch's
  assert.throws(() => forwardBatchMs('otelcol.processor.batch "other" {\n  timeout = "2s"\n}\notelcol.processor.batch "forward" {\n}'), /names no timeout/)
  assert.throws(() => forwardBatchMs(''), /names no timeout/)
  const at = 1795000000000
  assert.equal(triedSince([at + 300], at, at + 2500, 2500), '')
  assert.equal(triedSince([at - 1000, at], at, at + 2600, 2500), '')
  // a try from before the last tick does not count, nor one before the batch had its time
  assert.equal(triedSince([at - 1], at, at + 9000, 2500), 'no try at the remote yet')
  assert.equal(triedSince([at + 10], at, at + 2499, 2500), "the forward batch's 2500 ms not passed")
  assert.equal(triedSince([], at, at, 2500), "no try at the remote yet, the forward batch's 2500 ms not passed")
  // the check: the stand-in notes each connection it drops while away, the three waits for a try are
  // this poll, bounded at 5.5 s after the last tick, and no fixed wait stands in for one
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.match(source, /st\.server\.on\('connection', socket => \{\n {4}if \(st\.mode !== 'gone'\) return\n {4}st\.tried\.push\(Date\.now\(\)\)\n {4}socket\.destroy\(\)\n {2}\}\)/)
  assert.ok(source.includes("const FORWARD_BATCH_MS = forwardBatchMs(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8'))"))
  assert.ok(source.includes('const triedAway = st => until(async () => triedSince(st.tried, lastTick, Date.now(), FORWARD_BATCH_MS + POLL_MS), lastTick + 5500 - Date.now())'))
  const tries = [...source.matchAll(/\/\/ Alloy has tried the (?:remote|first) and holds what came(?: for it)?\n\s+(.*)\n/g)].map(m => m[1])
  assert.deepEqual(tries, ['await triedAway(remote)', 'await triedAway(remote)', 'await triedAway(remote)'])
})

test('a run of ticks hands back at its last post: the gap is between ticks, never after the last', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const body = name => source.slice(source.indexOf(name), source.indexOf('return marks', source.indexOf(name)))
  for (const [name, gap] of [['async function ticks(', 'if (i > from) await wait(every)'], ['async function identityTicks(', 'if (i) await wait(300)'], ['const sendLabeled = async (', 'if (i) await wait(300)']]) {
    const loop = body(name)
    assert.ok(loop.length > 100, name)
    assert.ok(loop.includes(gap), `${name} waits between ticks`)
    // the gap comes before a tick's post, so nothing waits after the last
    assert.ok(loop.indexOf(gap) < loop.indexOf('post(path, body)'), name)
    assert.equal(loop.split('await wait(').length - 1, 1, `${name} waits once a tick`)
  }
  // the last tick's time, for the wait on a remote that is away
  assert.ok(body('async function ticks(').includes('lastTick = Date.now()\n    await Promise.all(Object.entries(shapedTick(mark, lastTick))'))
})

test('the label\'s proof asks the stores last, after the steps that do not wait on them', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const proof = source.slice(source.indexOf('// --- this machine\'s label at the remote ---'), source.indexOf("prove('the label', 'passed'"))
  const landedAt = proof.indexOf('await until(() => landed(')
  for (const step of ["sendLabeled('labnone', 3, 'example-host')", "command('label', 'desk-2')", "ticks('labx', 0, 2)"]) assert.ok(proof.indexOf(step) > 0 && proof.indexOf(step) < landedAt, step)
})

// The check's order, read off its source: each text there once, and each pair [before, after] in that
// order. Presence comes before absence in every proof, a refused post fails, and every line names the
// claude build the run saw.
const ONCE = [
  "if (!failed && refused) failed = `${refused[0]} was answered ${refused[1]}`",
  "if (refused.length) return `the capture fed again after share ${typed} was answered ${[...new Set(refused)].join(', ')}`",
  "if (refused.length) wrong = `the capture fed to the branches was answered ${[...new Set(refused)].join(', ')}`",
  "wrong = refused.length ? `the capture fed again after share none was answered ${[...new Set(refused)].join(', ')}`",
  "console.log(`${status.padEnd(7)} ${name}: ${why.split('\\n')[0]} (claude ${ENGINE_VERSION})${logSaid(log, isAlloy())}${tookSaid(ms)}`)",
  "console.log(`skipped ${name}: ${why} (claude ${ENGINE_VERSION})${tookSaid(ms)}`)",
  'const un = unprovenOf(capturedB, wantEvery, contract)',
  "console.log(`unproven on claude ${ENGINE_VERSION}: the contract's system.* figures never exist under Alloy, whose unix exporter sends node_*`)",
  "const judged = familyJudged(mine(), { ...ctx, answered: plantAnswers, outsideHeld, local, wantEntry: WANT_ENTRY_PROOF })",
  // none's tick and a list's asked of the stores once each, in the wait before the capture is fed again
  "deliveryWrong('the stores', marks, await localMarks('gnone'))",
  "deliveryWrong('the stores', marks, await localMarks(mark))",
  // no claude or no tmux: the groups' session is skipped, never passed
  "if (noClaude) skip('groups', `${noClaude}: the session with every group on runs a real claude in tmux; the lists are fed the plants alone`)",
]
const ORDER = [
  // the groups: presence at the remote, then the local presence of what must not arrive, then the judges
  ["await until(async () => (ready() ? '' : 'not yet'), 90000)", 'outsideHeld[name] = !(await promHolds('],
  ['outsideHeld[name] = !(await promHolds(', 'const judged = familyJudged(mine()'],
  ["await until(async () => (ready() ? '' : 'not yet'), 90000)", "const list = listJudged(bodies, { contract, list: EVERY"],
  // none: the tick in the stores, then the capture fed again, then the judge
  ["const ticked = !(await until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000))", "const { answers } = await replay(captured)\n    const refused = answers.filter(a => a !== '200')\n    await wait(8000)\n"],
  ["const ticked = !(await until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000))", 'noneWrong({ ticked, forwardSeen'],
  // a list: in force in the stores and at the remote, then the capture, then presence, then the judge
  ["const inForce = await until(async () => [\n    deliveryWrong('the stores', marks, await localMarks(mark)),\n", "if (inForce) return `after share ${typed}: ${inForce}`"],
  ["if (inForce) return `after share ${typed}: ${inForce}`", 'const { sent, answers } = await replay(captured)'],
  ['const { sent, answers } = await replay(captured)', "await until(async () => (recordsMissing(sinceAt(from), capturedB, want, contract).length ? 'not yet' : ''), 60000)"],
  ["await until(async () => (recordsMissing(sinceAt(from), capturedB, want, contract).length ? 'not yet' : ''), 60000)", 'const judged = listJudged(sinceAt(from)'],
  // the branches: every branch present, then each judged
  ["await until(async () => (LISTS.some(list => recordsMissing(ofBranch(list), capturedB, expected(contract, list), contract).length) ? 'not yet' : ''), 90000)", 'wrong = listJudged(ofBranch(list)'],
  // the lists: what the capture must hold before any list's absences count
  ['const lacks = captureLacks(capturedB)', "wrong = await listRun(FIVE, { label: 'desk' })"],
  // the stores: the presence key posted before the groups' proof, asked before the mark
  ['await Promise.all(Object.entries(storesPresenceTick(Date.now())).map(([path, body]) => post(path, body)))', "at = 'groups'"],
  ['presence = await storesAnswer(STORES_PRESENCE.key)', 'return storesMarkWrong(contract.mark.key, await storesAnswer(contract.mark.key), presence)'],
]
function orderWrong(source) {
  for (const text of ONCE) if (source.split(text).length - 1 !== 1) return `there ${source.split(text).length - 1} times, not once: ${text.slice(0, 60)}`
  for (const [a, b] of ORDER) {
    const i = source.indexOf(a)
    const j = source.indexOf(b)
    if (i < 0 || j < 0) return `not found: ${(i < 0 ? a : b).slice(0, 60)}`
    if (i > j) return `out of order: ${b.slice(0, 60)} before ${a.slice(0, 60)}`
  }
  return ''
}

test('the check shows presence before it judges absence, fails a refused post, and names the claude build on every line', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.equal(orderWrong(source), '')
  const listWait = "  await until(async () => (recordsMissing(sinceAt(from), capturedB, want, contract).length ? 'not yet' : ''), 60000)\n"
  const groupsWait = "    await until(async () => (ready() ? '' : 'not yet'), 90000)\n"
  const outsideLine = source.slice(source.indexOf('    for (const [name, s] of outsideAsked(contract, planted))'), source.indexOf('\n', source.indexOf('    for (const [name, s] of outsideAsked(contract, planted))')) + 1)
  const judgedLine = "    const judged = familyJudged(mine(), { ...ctx, answered: plantAnswers, outsideHeld, local, wantEntry: WANT_ENTRY_PROOF })\n"
  for (const [why, planted] of [
    ['a list\'s presence wait after its judge', source.replace(listWait, '').replace('  if (judged) return judged\n', `  if (judged) return judged\n${listWait}`)],
    ['a list\'s presence wait gone', source.replace(listWait, '')],
    ['the groups judged before the wait', source.replace(groupsWait, '').replace('    const kept = await wordsKept(session)\n', `${groupsWait}    const kept = await wordsKept(session)\n`)],
    ['the local presence asked after the judge', source.replace(outsideLine, '').replace(judgedLine, `${judgedLine}${outsideLine}`)],
    ['a refused replay not failed', source.replace("if (refused.length) return `the capture fed again", "if (false) return `the capture fed again")],
    ['a refused plant not failed', source.replace("if (!failed && refused) failed =", "if (false) failed =")],
    ['the build dropped from a line', source.replace("${why.split('\\n')[0]} (claude ${ENGINE_VERSION})", "${why.split('\\n')[0]}")],
    ['the unproven left unsaid', source.replace("  console.log(`unproven on claude ${ENGINE_VERSION}: the contract's system.* figures never exist under Alloy, whose unix exporter sends node_*`)\n", '')],
    ['none judged before its tick', source.replace("const ticked = !(await until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000))", 'const ticked = true')],
    // the capture fed again while the tick may still wait in Alloy's batch to a store, its answer read after
    ['none\'s capture fed before its tick is in the stores', source.replace("    const ticked = !(await until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000))\n", "    const tickedAt = until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000)\n").replace("    await wait(8000)\n    const dir = ", "    await wait(8000)\n    const ticked = !(await tickedAt)\n    const dir = ")],
    ['a list\'s capture fed before its tick is in the stores', source.replace("  const inForce = await until(async () => [\n    deliveryWrong('the stores', marks, await localMarks(mark)),\n    deliveryWrong('the remote', marks, Object.fromEntries(signals.map(s => [s, remoteMarks(mark)[s]]))),\n  ].filter(Boolean).join('; '), 60000)\n", "  const storesAt = until(async () => deliveryWrong('the stores', marks, await localMarks(mark)), 60000)\n  const remoteAt = await until(async () => deliveryWrong('the remote', marks, Object.fromEntries(signals.map(s => [s, remoteMarks(mark)[s]]))), 60000)\n  const inForce = remoteAt && [await storesAt, remoteAt].filter(Boolean).join('; ')\n").replace("  await wait(5000)\n  const judged = listJudged(", "  await wait(5000)\n  const storesIn = await storesAt\n  if (storesIn) return `after share ${typed}: ${storesIn}`\n  const judged = listJudged(")],
    ['a list in force at the remote alone',source.replace("    deliveryWrong('the stores', marks, await localMarks(mark)),\n    deliveryWrong('the remote', marks,", "    deliveryWrong('the remote', marks,")],
    ['the branches judged before they arrived', source.replace("      await until(async () => (LISTS.some(list => recordsMissing(ofBranch(list), capturedB, expected(contract, list), contract).length) ? 'not yet' : ''), 90000)\n", '')],
  ]) {
    assert.notEqual(planted, source, why)
    assert.notEqual(orderWrong(planted), '', why)
  }
})

test('a check that left a proof out ends skipped, never passed, and names it', () => {
  assert.deepEqual(leftOut({ status: 'passed', why: 'a; b', proofs: { a: { status: 'passed', why: 'a' }, b: { status: 'passed', why: 'b' } } }).status, 'passed')
  const r = leftOut({ status: 'passed', why: 'x', proofs: { a: { status: 'passed', why: 'a' }, groups: { status: 'skipped', why: 'groups left out: tmux is not installed' }, b: { status: 'passed', why: 'b' } } })
  assert.equal(r.status, 'skipped')
  assert.equal(r.why, 'groups left out: tmux is not installed; the other 2 passed')
  // a failure stays a failure
  assert.equal(leftOut({ status: 'failed', why: 'f', proofs: { a: { status: 'failed', why: 'f' }, groups: { status: 'skipped', why: 's' } } }).status, 'failed')
})

test("a stand-in's mode never changes right after a command: the loop turns first", () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.deepEqual(modeAfterCommand(source), [])
  assert.match(source, /const turn = \(\) => wait\(200\)/)
  assert.ok(source.split('setMode(').length > 12, 'the check still switches its stand-ins')
  // the mode changed the moment the command was back, so a request sent while the remote was away was taken
  const before = ["setMode(remote, 'gone')", "const queued = await ticks('lvq', 0, 6)", 'await wait(5000)', "const narrow = shareTo('usage,sessions', '--yes')", "const said = ''", "setMode(remote, 'ok')"].join('\n')
  const faults = modeAfterCommand(before)
  assert.equal(faults.length, 1)
  assert.match(faults[0], /^line 6: setMode\(remote, 'ok'\) follows const narrow = shareTo\('usage,sessions', '--yes'\) with no turn of the loop between$/)
  assert.deepEqual(modeAfterCommand(before.replace("setMode(remote, 'ok')", "await turn()\nsetMode(remote, 'ok')")), [])
  // spelled another way: forwardTo, and command itself
  assert.equal(modeAfterCommand("const move = forwardTo(second)\nsetMode(remote, 'ok')").length, 1)
  assert.equal(modeAfterCommand("const down = command('down')\nconst took = 1\nsetMode(remote, 'ok')").length, 1)
  assert.equal(modeAfterCommand("const back = command('start')\nif (x) prove('lists')\n{\n  // a comment that says await\n  setMode(remote, 'gone')\n}").length, 1)
  // a command inside another function is not this mode's
  assert.deepEqual(modeAfterCommand("const a = command('up')\nfunction cleanUp() {\n  setMode(st, 'gone')\n}"), [])
})

// --- what a remote got, read whole ---

test('a task shaped as skyggn sends one carries its mark as its id, and its words: agents keeps the id and none of the words', () => {
  const bodies = asBodies('/v1/logs', taskTick('lvt-1', 1795000000000, WORD))
  const [r] = recordsIn(bodies)
  assert.equal(r.service, 'skyggn')
  assert.equal(r.name, 'task')
  assert.equal(r.attributes.task_id, 'lvt-1')
  assert.deepEqual(wordAt(bodies, WORD), ['logs skyggn task body', 'logs skyggn task host.name', 'logs skyggn task project', 'logs skyggn task session.pick', 'logs skyggn task task.name'])
  assert.deepEqual(identityAt(bodies, k => IDENTITY_KEYS.test(k)), ['user.email'])
  const agents = expected(CONTRACT, listOf('agents'))
  assert.ok(agents.records.logs['skyggn task'].keys.includes('task_id'))
  // the session's keys go with sessions: under agents alone they are outside too
  assert.deepEqual(outsideList(bodies, agents, CONTRACT), ['task body', 'task host.name', 'task project', 'task session.id', 'task session.pick', 'task session.started_at', 'task task.name', 'task user.email'])
  assert.deepEqual(outsideList(bodies, expected(CONTRACT, listOf('sessions,agents')), CONTRACT), ['task body', 'task host.name', 'task project', 'task session.pick', 'task task.name', 'task user.email'])
  // a list without agents: the whole record is outside
  assert.deepEqual(outsideList(bodies, expected(CONTRACT, listOf('usage,sessions')), CONTRACT), ['logs skyggn task'])
})

test('what a remote got is read whole: records, points and spans with every key wherever it sits, a span\'s events and status, and identity on any part', () => {
  const t = identityTick('m-1', 1795000000000)
  const bodies = [...asBodies('/v1/logs', t['/v1/logs']), ...asBodies('/v1/metrics', t['/v1/metrics']), ...asBodies('/v1/traces', t['/v1/traces'])]
  bodies[2].decoded[0].scopes[0].spans[0].status = { message: 'boom ZQW', code: 2 }
  const recs = recordsIn(bodies)
  assert.deepEqual(recs.map(r => `${r.signal} ${r.service} ${r.name}`), [`logs ${SERVICE} tick`, `metrics ${SERVICE} check.tick`, `metrics ${SERVICE} check.exemplar`, `traces ${SERVICE} check.tick`, `traces ${SERVICE} check.linked`])
  assert.deepEqual(recs[3].events.map(e => e.name), ['check.event'])
  assert.equal(recs[3].status, 'boom ZQW')
  assert.deepEqual(wordAt(bodies, 'ZQW'), [`traces ${SERVICE} check.tick status`])
  const all = ['User.Email', 'enduser.id', 'organization.id', 'user.account_id', 'user.account_uuid', 'user.email', 'user.id', 'user_email']
  assert.deepEqual(identityAt(bodies, k => IDENTITY_KEYS.test(k)), all)
  // none of the Grafana check's own ticks is a record the contract lists: every group sends none of them
  const every = expected(CONTRACT, EVERY)
  assert.deepEqual(outsideList(bodies, every, CONTRACT), [`logs ${SERVICE} tick`, `metrics ${SERVICE} check.exemplar`, `metrics ${SERVICE} check.tick`, `traces ${SERVICE} check.linked`, `traces ${SERVICE} check.tick`])
  // a span the contract lists, read against every group: an unlisted key, event, event key, status and resource key are each named
  const span = { resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: 'claude-code' } }, { key: 'made.up', value: { stringValue: '6.1' } }] }, scopeSpans: [{ scope: { name: 's' }, spans: [{
    traceId: '0'.repeat(32), spanId: '1'.repeat(16), name: 'claude_code.llm_request', startTimeUnixNano: '1', endTimeUnixNano: '2', status: { message: 'err' },
    attributes: [{ key: 'model', value: { stringValue: 'm' } }, { key: 'error', value: { stringValue: 'x' } }],
    events: [{ name: 'tool.output', attributes: [] }],
  }] }] }] }
  assert.deepEqual(outsideList(asBodies('/v1/traces', span), every, CONTRACT), ['claude_code.llm_request error', 'claude_code.llm_request event tool.output', 'claude_code.llm_request status message', 'resource made.up'])
})

// --- points that become alike: the pair, the remote's requests and its sums ---

test('Prometheus\'s pair: one series that adds up and rises while identity is held back, two while it is kept', () => {
  const s = (labels, values) => ({ metric: { __name__: 'claude_code_token_usage_tokens_total', session_id: 'who-pair', type: 'input', ...labels }, values: values.map((v, i) => [1700000000 + i, String(v)]) })
  assert.equal(pairWrong([s({}, [0, 105, 107])], 'drop'), '')
  assert.equal(pairWrong([s({}, [105, 107])], 'drop'), '')
  assert.match(pairWrong([s({}, [0, 100, 100])], 'drop'), /reads 100, 100, not 105 rising to 107/)
  assert.match(pairWrong([s({}, [5, 7])], 'drop'), /not 105 rising to 107/)
  assert.match(pairWrong([s({}, [105, 105])], 'drop'), /not 105 rising to 107/)
  assert.match(pairWrong([], 'drop'), /holds 0 series of the pair, not one: none/)
  assert.match(pairWrong([s({ user_account_uuid: 'x' }, [100]), s({}, [5, 7])], 'drop'), /holds 2 series of the pair, not one/)
  assert.match(pairWrong([s({ user_id: 'f' }, [105, 107])], 'drop'), /carries user_id/)
  assert.equal(pairWrong([s({ user_account_uuid: 'x', user_id: 'f' }, [0, 100, 100]), s({ user_id: 'f' }, [0, 5, 7])], 'keep'), '')
  assert.match(pairWrong([s({}, [105, 107])], 'keep'), /holds 1 series of the pair, not two/)
  assert.match(pairWrong([s({ user_account_uuid: 'x' }, [100]), s({}, [5])], 'keep'), /end at 5 and 100, not 7 and 100/)
})

// A request to a stand-in as the stand-in keeps it: { signal, decoded }.
function metricsBody(resource, metrics) { return { signal: 'metrics', decoded: decode('metrics', JSON.stringify({ resourceMetrics: [{ resource: { attributes: Object.entries(resource).map(([key, v]) => ({ key, value: { stringValue: v } })) }, scopeMetrics: [{ scope: {}, metrics }] }] }), true) } }
const kvs = o => Object.entries(o).map(([key, v]) => ({ key, value: { stringValue: v } }))
function sumOf(name, points) { return { name, sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: points.map(([v, attrs, time = '1700000000000000000']) => ({ startTimeUnixNano: '1690000000000000000', timeUnixNano: time, asDouble: v, attributes: kvs(attrs) })) } } }

test('two points alike in one request are found: same resource, name, attributes and time; another time is another sample', () => {
  const r = { 'service.name': 'claude-code', 'service.version': '1' }
  const ok = metricsBody(r, [sumOf('claude_code.cost.usage', [[10, { 'session.id': 's', model: 'm', effort: 'high' }], [3, { 'session.id': 's', model: 'm', effort: 'low' }]])])
  assert.deepEqual(alikeIn([ok]), [])
  // effort left out on the way and the two handed on as they were: two points of one series
  const twice = metricsBody(r, [sumOf('claude_code.cost.usage', [[10, { 'session.id': 's', model: 'm' }], [3, { model: 'm', 'session.id': 's' }]])])
  assert.deepEqual(alikeIn([twice]), ['claude_code.cost.usage {model=m,session.id=s}'])
  const times = metricsBody(r, [sumOf('claude_code.cost.usage', [[10, { 'session.id': 's' }, '1700000000000000000'], [12, { 'session.id': 's' }, '1700000002000000000']])])
  assert.deepEqual(alikeIn([times]), [])
  assert.deepEqual(alikeIn([ok, metricsBody(r, [sumOf('claude_code.cost.usage', [[10, { 'session.id': 's', model: 'm', effort: 'high' }]])])]), [])
  const other = { signal: 'metrics', decoded: [...ok.decoded, ...metricsBody({ ...r, 'service.version': '2' }, [sumOf('claude_code.cost.usage', [[10, { 'session.id': 's', model: 'm', effort: 'high' }]])]).decoded] }
  assert.deepEqual(alikeIn([other]), [])
  const g = metricsBody({ 'service.name': 'skyggn' }, [{ name: 'skyggn.session.info', gauge: { dataPoints: [1, 1].map(() => ({ timeUnixNano: '1', asInt: '1', attributes: kvs({ 'session.id': 's' }) })) } }])
  assert.deepEqual(alikeIn([g]), ['skyggn.session.info {session.id=s}'])
  assert.deepEqual(alikeIn([{ signal: 'logs', decoded: [] }]), [])
  const pt = decode('metrics', JSON.stringify({ resourceMetrics: [{ scopeMetrics: [{ metrics: [sumOf('x', [[2.5, {}]])] }] }] }), true)[0].scopes[0].metrics[0].points[0]
  assert.equal(pt.value, 2.5)
  assert.equal(pt.time, '1700000000000000000')
  assert.equal(pt.start, '1690000000000000000')
})

test('the extras\' sums against what was sent, by the metrics each list carries, and they become alike where a list leaves keys out', () => {
  const x = extras(WORD, AT)
  const bodies = bodiesOf(x)
  assert.deepEqual(pairSums(), { 'claude_code.token.usage': 60, 'claude_code.code_edit_tool.decision': 5 })
  assert.deepEqual(pairSums(expected(CONTRACT, EVERY)), pairSums())
  assert.deepEqual(pairSums(expected(CONTRACT, listOf('usage,sessions'))), { 'claude_code.token.usage': 60 })
  assert.deepEqual(pairSums(expected(CONTRACT, listOf('tools'))), {})
  assert.deepEqual(sumsOf(bodies, isPair), pairSums())
  // the exemplar's point is no pair: a remote never gets its exemplar
  assert.ok(!recordsIn(bodies).some(p => isPair(p) && p.attributes.model === 'extra'))
  assert.equal(sumsWrong('the extras', pairSums(), { 'claude_code.token.usage': 11, 'claude_code.code_edit_tool.decision': 2 }), 'the extras, the sums are not what was sent: claude_code.token.usage 11, not 60; claude_code.code_edit_tool.decision 2, not 5')
  // under usage,sessions (agent.name left out, an identity key held back) the token points become alike;
  // the branch's copy makes them one and adds them up
  const copy = remoteOf(Object.entries(x), listOf('usage,sessions'))
  assert.deepEqual(sumsOf(copy, isPair), { 'claude_code.token.usage': 60 })
  assert.ok(recordsIn(copy).filter(isPair).length < PAIRS.tokens.length)
  // under every group, the decisions' MCP names kept whole with names: two points still
  assert.equal(recordsIn(remoteOf(Object.entries(x), EVERY)).filter(r => isPair(r) && r.name === 'claude_code.code_edit_tool.decision').length, 2)
})

// --- the label's proof, its pure part ---

// A labelTick's bodies as the stand-in reads them, with `label` set on every resource, as the
// label's step sets it (undefined: as sent).
function labeledBodies(mark, label, instance) {
  const out = []
  for (const [path, body] of Object.entries(labelTick(mark, Date.now(), instance))) {
    const signal = path.slice(4)
    const copy = structuredClone(body)
    for (const r of copy[{ metrics: 'resourceMetrics', logs: 'resourceLogs', traces: 'resourceSpans' }[signal]]) {
      if (label !== undefined) r.resource.attributes = [...r.resource.attributes.filter(a => a.key !== 'service.instance.id'), { key: 'service.instance.id', value: { stringValue: label } }]
    }
    out.push({ signal, decoded: decode(signal, Buffer.from(JSON.stringify(copy)), true) })
  }
  return out
}

test('the label\'s proof: what it sends is records the contract lists, and its readers find a record without the label, a wrong one, a sender\'s own, or a source that sent nothing', () => {
  const KEY = labelOf(CONTRACT).key
  assert.equal(KEY, 'service.instance.id')
  const sent = labeledBodies('lab-0', undefined)
  assert.deepEqual(recordsIn(sent).map(r => `${r.signal} ${r.service} ${r.name}`).sort(), ['logs claude-code api_request', 'logs skyggn task', 'metrics claude-code claude_code.token.usage', 'traces claude-code claude_code.llm_request'])
  const usage = expected(CONTRACT, listOf('usage,sessions'))
  assert.deepEqual(outsideList(sent.filter(b => b.signal === 'metrics'), usage, CONTRACT), [])
  // labeled: carried with the run's label alone, its value judged by labelWrong
  const desk = labeledBodies('lab-1', 'desk')
  assert.deepEqual(outsideList(desk.filter(b => b.signal === 'metrics'), usage, CONTRACT), ['resource service.instance.id'])
  assert.deepEqual(outsideList(desk.filter(b => b.signal === 'metrics'), usage, CONTRACT, { label: 'desk' }), [])
  const all = { signals: ['metrics', 'logs', 'traces'], services: ['claude-code', 'skyggn'] }
  assert.equal(labelWrong(desk, KEY, 'desk', all), '')
  assert.equal(labelWrong(desk, KEY, 'desk-2'), '4 records not labeled "desk-2": metrics of claude-code with service.instance.id "desk"; logs of claude-code with service.instance.id "desk"; logs of skyggn with service.instance.id "desk"; traces of claude-code with service.instance.id "desk"')
  assert.equal(labelWrong(sent, KEY, 'desk', all), '4 records not labeled "desk": metrics of claude-code with no service.instance.id; logs of claude-code with no service.instance.id; logs of skyggn with no service.instance.id; traces of claude-code with no service.instance.id')
  assert.match(labelWrong([...desk, ...labeledBodies('lab-2', undefined).filter(b => b.signal === 'traces')], KEY, 'desk'), /^1 records not labeled "desk": traces of claude-code with no service\.instance\.id$/)
  assert.equal(labelWrong(desk.filter(b => b.signal !== 'traces'), KEY, 'desk', { ...all, services: [...all.services, 'machine'] }), 'nothing came of traces, machine')
  const own = labeledBodies('labnone-0', undefined, 'example-host')
  assert.equal(recordsIn(own).every(r => r.resource.includes(KEY)), true)
  assert.match(labelWrong(own, KEY, undefined, all), /^4 records not labeled with none: metrics of claude-code with service\.instance\.id "example-host"/)
  assert.equal(labelWrong(labeledBodies('labnone-1', undefined), KEY, undefined, all), '')
  const byMark = labelsByMark([...labeledBodies('labq-0', 'desk'), ...labeledBodies('labq-1', 'desk-2'), ...labeledBodies('labq-2', 'desk'), ...labeledBodies('labq-2', 'desk-2')], KEY)
  assert.deepEqual(byMark, { 'labq-0': ['desk'], 'labq-1': ['desk-2'], 'labq-2': ['desk', 'desk-2'] })
  assert.equal(labelPartsWrong([['desk', ['labq-0']], ['desk-2', ['labq-1']]], byMark), '')
  assert.equal(labelPartsWrong([['desk', ['labq-0', 'labq-2']], ['desk-2', ['labq-1', 'labq-3']]], byMark),
    'of the ticks sent under desk, labq-2 came with desk and desk-2; of the ticks sent under desk-2, labq-3 came with nothing')
  // the shaped ticks are found by their marks too
  assert.deepEqual(labelsByMark(bodiesOf(shapedTick('labq-9', AT)), KEY), { 'labq-9': ['(none)'] })
  // the queue's name holds no label: a change keeps what waits in the same folder
  const fwd = { url: 'https://otlp.example.net/otlp', user: '424242', share: EVERY }
  assert.equal(queueName({ ...fwd, label: 'desk' }), queueName({ ...fwd, label: 'desk-2' }))
  assert.equal(queueName({ ...fwd, label: 'desk' }), queueName(fwd))
})

test('the check proves the label with every group sent, never in the stores, absent when unset, and kept across a change while ticks wait', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const at = source.indexOf("prove('the label', 'passed'")
  const block = source.slice(source.indexOf("// --- this machine's label at the remote ---"), at)
  assert.ok(at > 0 && block.length > 1000)
  // before the groups, and off again at its end, so the groups run with no label
  assert.ok(at < source.indexOf("prove('groups', 'passed'"))
  for (const want of ["command('label', 'desk')", "command('label', '--none')", "sendLabeled('labnone', 3, 'example-host')", "command('label', 'desk-2')",
    "labelPartsWrong([['desk', first], ['desk-2', then]]", "services: ['claude-code', 'skyggn', 'machine']", '{instance=~"desk.*"}', 'service_instance_id=~"desk.*"', 'resource.service.instance.id =~ "desk.*"', 'target_info']) {
    assert.ok(block.includes(want), want)
  }
  assert.ok(block.lastIndexOf("command('label', '--none')") > block.indexOf("command('label', 'desk-2')"))
})

test('the label\'s proof asks the stores about the label once, and only after each holds what was sent under it', () => {
  assert.equal(notLanded({ prometheus: 3, loki: 1, tempo: 2 }), '')
  assert.equal(notLanded({ prometheus: 3, loki: 0, tempo: -1 }), 'the stores do not hold yet what was sent under the label: loki none, tempo did not answer')
  assert.equal(notLanded({ prometheus: undefined }), 'the stores do not hold yet what was sent under the label: prometheus none')
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const proof = source.slice(source.indexOf('// --- this machine\'s label at the remote ---'), source.indexOf("prove('the label', 'passed'"))
  assert.ok(proof.length > 1000, 'the label\'s proof is found')
  assert.doesNotMatch(proof, /until\(stores\b/)
  const waits = proof.indexOf('await until(() => landed(')
  const asks = proof.indexOf('wrong = await stores()')
  assert.ok(waits > 0 && asks > waits, 'the stores are asked about the label after they hold its records')
  assert.equal(proof.split('await stores()').length, 2, 'asked once')
  for (const q of ['session_id=~"lab-.*"', '{service_name="skyggn"} | task_id=~"lab-.*"', '{ span.session.id =~ "lab-.*" }', "localMarks('labt')"]) assert.ok(proof.includes(q), q)
})

// --- Claude Code's family: a build's longer name ---

// The bodies of an extras call as the stand-in keeps them, its resource's service.name set to `as`
// on the signals of `on` (as the remote's branch would hand it on).
const plantedBodies = (x, as, on = ['metrics', 'logs', 'traces']) => Object.entries(x).flatMap(([path, json]) => {
  const signal = path.slice(4)
  const copy = structuredClone(json)
  if (on.includes(signal) && as !== undefined) for (const r of copy[{ metrics: 'resourceMetrics', logs: 'resourceLogs', traces: 'resourceSpans' }[signal]]) {
    r.resource.attributes = r.resource.attributes.map(a => (a.key === 'service.name' ? { key: a.key, value: { stringValue: as } } : a))
  }
  return [{ signal, decoded: decode(signal, JSON.stringify(copy), true) }]
})
// Hex ids made fixed, so a call's JSON can be pinned.
const fixed = json => JSON.parse(JSON.stringify(json, (k, v) => (k === 'traceId' || k === 'spanId' ? 'x' : v)))

test('the extras go under the service and session they are given; today\'s call sends what it pinned', () => {
  const today = fixed(extras('ZQX', AT))
  assert.deepEqual(Object.keys(today), ['/v1/logs', '/v1/metrics', '/v1/traces'])
  assert.equal(createHash('sha256').update(JSON.stringify(today)).digest('hex').slice(0, 16), '2bb0b6b86d6a07ad')
  const [log] = today['/v1/logs'].resourceLogs[0].scopeLogs[0].logRecords
  assert.deepEqual([log.body.stringValue, log.attributes.map(a => `${a.key}=${a.value.stringValue}`)], ['claude_code.api_request', ['event.name=api_request', 'session.id=groups-extra', 'model=extra']])
  // a trace id and a span id, which no list without prompts lets go
  assert.equal(log.traceId, 'x')
  assert.ok(!JSON.stringify(today['/v1/logs']).includes('ZQX'))
  for (const [service, session] of [['claude-code-zeta', 'groups-zeta'], ['claude-codex', 'groups-out-x']]) {
    const x = extras('ZQX', AT, { service, session })
    const recs = recordsIn(bodiesOf(x))
    assert.equal(recs.length, 1 + 1 + PAIRS.tokens.length + PAIRS.decisions.length + 2)
    assert.deepEqual([...new Set(recs.map(r => r.service))], [service])
    assert.deepEqual([...new Set(recs.map(r => r.attributes['session.id']))], [session])
    assert.ok(!recs.some(r => r.resource.includes('user.email')))
    assert.deepEqual(JSON.parse(JSON.stringify(fixed(x)).replaceAll(service, 'claude-code').replaceAll(session, 'groups-extra')), today)
  }
  const withId = extras('ZQX', AT, { service: 'claude-code-zeta', session: 's', resourceIdentity: true })
  for (const r of recordsIn(bodiesOf(withId))) assert.deepEqual(r.resource, ['service.name', 'service.version', 'user.email'])
  // the pair's reader takes a service and a session, and filter's index is not one
  const zeta = recordsIn(plantedBodies(extras('ZQX', AT, { service: 'claude-code-zeta', session: 'groups-zeta' }), 'claude-code'))
  assert.equal(zeta.filter(r => isPair(r, { session: 'groups-zeta' })).length, PAIRS.tokens.length + PAIRS.decisions.length)
  assert.equal(zeta.filter(r => isPair(r)).length, 0)
  assert.equal(zeta.filter(isPair).length, 0)
  assert.equal(zeta.filter(r => isPair(r, { service: 'claude-code-zeta', session: 'groups-zeta' })).length, 0)
})

test('a family name reaches a remote as claude-code; a name outside it, never', () => {
  const contract = CONTRACT
  const planted = { ...FAMILY.inside, ...FAMILY.outside }
  // membership is serviceOf's, never the list's
  for (const name of Object.keys(FAMILY.inside)) assert.equal(serviceOf(contract, name), 'claude-code', name)
  for (const name of Object.keys(FAMILY.outside)) assert.equal(serviceOf(contract, name), undefined, name)
  const extra = plantedBodies(extras('ZQX', AT), undefined)
  const x = name => extras('ZQX', AT, { service: name, session: planted[name], resourceIdentity: name === 'claude-code-zeta' })
  const strip = bodies => bodies.map(b => ({ ...b, decoded: b.decoded.map(r => ({ ...r, resource: { attributes: Object.fromEntries(Object.entries(r.resource.attributes).filter(([k]) => k !== 'user.email')) } })) }))
  const good = [...extra, ...Object.keys(FAMILY.inside).flatMap(n => strip(plantedBodies(x(n), 'claude-code')))]
  assert.equal(familyWrong(good, contract, planted), '')
  const without = name => good.map(b => ({ ...b, decoded: b.decoded.filter(r => !recordsIn([{ signal: b.signal, decoded: [r] }]).some(rec => rec.attributes['session.id'] === planted[name])) }))
  // the guard of a rename that matches nothing: the longer name reaches the remote as sent
  assert.equal(familyWrong([...without('claude-code-zeta'), ...plantedBodies(x('claude-code-zeta'), undefined)], contract, planted), 'claude-code-zeta\'s records reached the remote as claude-code-zeta')
  // the guard of a prefix widened: a name outside the family reaches it, as claude-code or as sent
  assert.equal(familyWrong([...good, ...plantedBodies(x('claude-codex'), 'claude-code')], contract, planted), 'a name outside the family reached the remote: claude-codex')
  assert.equal(familyWrong([...good, ...plantedBodies(x('my-claude-code-zeta'), undefined)], contract, planted), 'a name outside the family reached the remote: my-claude-code-zeta')
  assert.equal(familyWrong(without('claude-code-desktop'), contract, planted), 'claude-code-desktop\'s records did not reach the remote')
  // only the metrics renamed: the spans and events kept the longer name
  assert.equal(familyWrong([...without('claude-code-zeta'), ...strip(plantedBodies(x('claude-code-zeta'), 'claude-code', ['metrics']))], contract, planted), 'claude-code-zeta\'s records reached the remote as claude-code-zeta')
  // a key more on zeta's api_request than on claude-code's own
  const more = x('claude-code-zeta')
  more['/v1/logs'].resourceLogs[0].scopeLogs[0].logRecords[0].attributes.push({ key: 'prompt.id', value: { stringValue: 'p' } })
  assert.equal(familyWrong([...without('claude-code-zeta'), ...strip(plantedBodies(more, 'claude-code'))], contract, planted),
    'claude-code-zeta\'s api_request event.name model prompt.id session.id against event.name model session.id: other keys than claude-code\'s')
  assert.match(familyWrong([...without('claude-code-zeta'), ...plantedBodies(x('claude-code-zeta'), 'claude-code')], contract, planted), /claude-code-zeta's \(resource\) service\.name service\.version user\.email against service\.name service\.version/)
  const noExtra = good.map(b => ({ ...b, decoded: b.decoded.filter(r => !recordsIn([{ signal: b.signal, decoded: [r] }]).some(rec => rec.attributes['session.id'] === 'groups-extra')) }))
  assert.match(familyWrong(noExtra, contract, planted), /groups-extra's records did not reach the remote, so claude-code-desktop's keys are not compared/)
  // a contract with no family: a name of Claude Code's family it does not take is itself a failure
  const none = structuredClone(contract)
  delete none.services['claude-code'].family
  assert.equal(familyWrong(extra, none, planted), 'the contract\'s family does not take claude-code-desktop, a name of Claude Code\'s family, so no list sends its records; the contract\'s family does not take claude-code-zeta, a name of Claude Code\'s family, so no list sends its records')
})

test('the guard request: three resources, one of the family, one with no name, one with a number for a name', () => {
  const g = guardExtras(AT)
  for (const [path, json] of Object.entries(g)) {
    const resources = Object.values(json)[0]
    assert.equal(resources.length, 3, path)
    assert.deepEqual(resources[0].resource.attributes.find(a => a.key === 'service.name').value, { stringValue: 'claude-code-zeta' }, path)
    assert.equal(resources[1].resource.attributes.find(a => a.key === 'service.name'), undefined, path)
    assert.deepEqual(resources[2].resource.attributes.find(a => a.key === 'service.name').value, { intValue: '7' }, path)
    assert.deepEqual(recordsIn(asBodies(path, json)).map(r => r.attributes['session.id']), ['groups-guard', 'groups-guard-none', 'groups-guard-int'], path)
  }
  // as a branch hands it on: the family's record as claude-code, the other two dropped, nothing outside every group
  const copy = remoteOf(Object.entries(g), EVERY)
  assert.deepEqual(recordsIn(copy).map(r => `${r.signal} ${r.service} ${r.name} ${r.attributes['session.id']}`).sort(), ['logs claude-code api_request groups-guard', 'metrics claude-code claude_code.token.usage groups-guard', 'traces claude-code claude_code.llm_request groups-guard'])
  assert.deepEqual(outsideList(copy, expected(CONTRACT, EVERY), CONTRACT), [])
})

test('the real session\'s name: counted only when the build names itself by its entry point', () => {
  const contract = CONTRACT
  assert.deepEqual(entryNameSaid(contract, '2.1.334', ['claude-code-desktop']), { counts: true, line: 'a real claude 2.1.334 started as the Desktop app starts it named itself claude-code-desktop; the remote got its records as claude-code' })
  const old = entryNameSaid(contract, '2.1.318', ['claude-code'])
  assert.equal(old.counts, false)
  assert.equal(old.line, 'claude 2.1.318 names itself claude-code when started as the Desktop app starts it: the family is shown by the planted records alone on this build')
  assert.deepEqual(entryNameSaid(contract, '2.1.334', ['claude-desktop']), { wrong: 'a real claude 2.1.334 named itself claude-desktop, outside the contract\'s names: no list sends its records' })
  assert.deepEqual(entryNameSaid(contract, '2.1.334', []), { wrong: 'the real session\'s name was not found in Loki' })
  assert.equal(entryNameSaid(contract, '9.9.9', ['claude-code-zeta']).counts, true)
  assert.ok(entryNameSaid(contract, '2.1.334', ['machine']).wrong)
  for (const names of [['claude-code-desktop', 'claude-desktop'], ['claude-desktop', 'claude-code-desktop'], ['claude-code', 'claude-codex']]) {
    const said = entryNameSaid(contract, '2.1.334', names)
    assert.equal(said.counts, undefined, names.join())
    assert.match(said.wrong, /outside the contract's names/, names.join())
  }
  assert.equal(entryNameSaid(contract, '2.1.334', ['claude-code', 'claude-code-desktop']).counts, true)
  assert.deepEqual(entryNameSaid(contract, '2.1.334', ['claude-code'], { wanted: true }), { wrong: 'a real claude 2.1.334 started as the Desktop app starts it named itself claude-code, not a longer name of its family, and the real proof was wanted (SKYGGN_WANT_ENTRY_PROOF=1)' })
  assert.equal(entryNameSaid(contract, '2.1.334', ['claude-code-desktop'], { wanted: true }).counts, true)
  const answer = { status: 'success', data: { resultType: 'streams', result: [
    { stream: { service_name: 'skyggn', session_id: 's' }, values: [] }, { stream: { service_name: 'claude-code-desktop' }, values: [] }, { stream: { service_name: 'claude-code-desktop' }, values: [] },
  ] } }
  assert.deepEqual(entryNamesIn(answer), ['claude-code-desktop'])
  for (const bad of [undefined, {}, { data: {} }, { data: { result: 'x' } }, '<html>']) assert.deepEqual(entryNamesIn(bad), [], JSON.stringify(bad))
})

// The family's proof as the check hands it to familyJudged and plantedArrived, all right: what the
// remote got (the extras, the family as claude-code, the guard's family record as claude-code, the real
// session's records as claude-code), each post answered 200, the outside names held by the local
// Prometheus, the local names kept.
function familyRun() {
  const planted = { ...FAMILY.inside, ...FAMILY.outside }
  const x = name => extras('ZQX', AT, { service: name, session: planted[name] })
  const extra = plantedBodies(extras('ZQX', AT), undefined)
  const family = Object.keys(FAMILY.inside).flatMap(n => plantedBodies(x(n), 'claude-code'))
  const guard = remoteOf(Object.entries(guardExtras(AT)), EVERY)
  const entry = { id: 'zq-entry', names: ['claude-code-desktop'], version: '2.1.334' }
  const real = plantedBodies(extras('ZQX', AT, { service: 'claude-code-desktop', session: entry.id }), 'claude-code')
  const answered = [['the extras', '200'], ...Object.keys(planted).map(n => [`the post of ${n}'s records`, '200']), ['the request with a nameless record beside Claude Code\'s', '200'], ['the plants', '200']]
  return { planted, x, bodies: [...extra, ...family, ...guard, ...real], entry, answered, outsideHeld: { 'claude-codex': true, 'my-claude-code-zeta': true }, local: { zeta: true, key: false, loki: true, tempo: true } }
}

test('presence first, then absence: the family\'s proof judged from planted bodies and store answers', () => {
  const contract = CONTRACT
  const f = familyRun()
  const ctx = { contract, planted: f.planted, entry: f.entry }
  const judge = (over = {}) => familyJudged(over.bodies ?? f.bodies, { ...ctx, answered: f.answered, outsideHeld: f.outsideHeld, local: f.local, ...over })
  const drop = (bodies, session) => bodies.map(b => ({ ...b, decoded: b.decoded.filter(r => !recordsIn([{ signal: b.signal, decoded: [r] }]).some(rec => rec.attributes['session.id'] === session)) }))
  const ok = judge()
  assert.deepEqual(ok, {
    wrong: '', sums: '',
    localName: 'the stores kept claude-code-zeta as sent (Prometheus, Loki and Tempo), none of it under claude-code',
    said: 'a real claude 2.1.334 started as the Desktop app starts it named itself claude-code-desktop; the remote got its records as claude-code',
  })
  assert.equal(plantedArrived(recordsIn(f.bodies), ctx), true)
  assert.deepEqual(outsideAsked(contract, f.planted), [['claude-codex', 'groups-out-x'], ['my-claude-code-zeta', 'groups-out-y']])
  // presence: a family name missing, or under its longer name, the guard's record, the real session
  assert.equal(plantedArrived(recordsIn(drop(f.bodies, f.planted['claude-code-zeta'])), ctx), false)
  assert.equal(plantedArrived(recordsIn([...drop(f.bodies, f.planted['claude-code-zeta']), ...plantedBodies(f.x('claude-code-zeta'), undefined)]), ctx), false)
  assert.equal(plantedArrived(recordsIn(drop(f.bodies, 'groups-guard')), ctx), false)
  assert.equal(plantedArrived(recordsIn(f.bodies), { ...ctx, entry: undefined }), false)
  assert.equal(plantedArrived(recordsIn(drop(f.bodies, f.entry.id)), ctx), false)
  // a refused post is a failure
  assert.equal(judge({ answered: [...f.answered.slice(0, 2), ['the post of claude-codex\'s records', '404']] }).wrong, 'the post of claude-codex\'s records was answered 404')
  assert.equal(judge({ answered: [['the extras', 'ECONNREFUSED']] }).wrong, 'the extras was answered ECONNREFUSED')
  // the guard of IsString left out: the guard request answered 503
  assert.equal(judge({ answered: [...f.answered.slice(0, -2), ['the request with a nameless record beside Claude Code\'s', '503']] }).wrong, 'the request with a nameless record beside Claude Code\'s was answered 503')
  // absence is judged only once the local Prometheus held each outside name's point
  for (const held of [{}, { 'claude-codex': true }, { 'claude-codex': true, 'my-claude-code-zeta': false }, { 'claude-codex': 'yes', 'my-claude-code-zeta': true }]) {
    assert.match(judge({ outsideHeld: held }).wrong, /'s point is not in the local Prometheus: its absence at the remote is not judged$/, JSON.stringify(held))
  }
  assert.equal(judge({ bodies: [...f.bodies, ...plantedBodies(f.x('claude-codex'), 'claude-code')] }).wrong, 'a name outside the family reached the remote: claude-codex')
  assert.equal(judge({ bodies: drop(f.bodies, 'groups-guard') }).wrong, 'the guard request\'s claude-code-zeta point did not reach the remote as claude-code')
  assert.equal(judge({ bodies: drop(f.bodies, f.planted['claude-code-desktop']) }).wrong, 'claude-code-desktop\'s records did not reach the remote')
  const twice = judge({ bodies: [...f.bodies, ...plantedBodies(f.x('claude-code-zeta'), 'claude-code')] })
  assert.match(twice.wrong, /^of claude-code-zeta's points, the sums are not what was sent/)
  assert.equal(twice.sums, twice.wrong)
  // the local names: not asked, or any one of the four answers wrong
  assert.equal(judge({ local: undefined }).wrong, 'the local stores were not asked for claude-code-zeta\'s records')
  assert.equal(judge({ local: { ...f.local, zeta: false } }).wrong, `the local Prometheus holds no point of ${f.planted['claude-code-zeta']} under claude-code-zeta`)
  assert.equal(judge({ local: { ...f.local, key: true } }).wrong, `the local Prometheus holds ${f.planted['claude-code-zeta']}'s points under claude-code: the name was changed on the local path`)
  assert.equal(judge({ local: { ...f.local, key: undefined } }).wrong, `the local Prometheus holds ${f.planted['claude-code-zeta']}'s points under claude-code: the name was changed on the local path`)
  assert.equal(judge({ local: { ...f.local, loki: false } }).wrong, `the local Loki holds no api_request of ${f.planted['claude-code-zeta']} under claude-code-zeta`)
  assert.equal(judge({ local: { ...f.local, tempo: false } }).wrong, `the local Tempo holds no span of ${f.planted['claude-code-zeta']} under claude-code-zeta`)
  // the real session: not run, its records missing, its name outside, or not the family's when wanted
  assert.equal(judge({ entry: undefined }).wrong, 'no real session was started as the Desktop app starts it')
  assert.equal(judge({ bodies: drop(f.bodies, f.entry.id) }).wrong, 'the real session\'s records (claude-code-desktop) did not reach the remote as claude-code')
  assert.match(judge({ entry: { ...f.entry, names: ['claude-code-desktop', 'claude-desktop'] } }).wrong, /named itself claude-desktop, outside the contract's names/)
  const older = { ...f.entry, names: ['claude-code'], version: '2.1.318' }
  assert.deepEqual(judge({ entry: older }), { ...ok, said: 'claude 2.1.318 names itself claude-code when started as the Desktop app starts it: the family is shown by the planted records alone on this build' })
  assert.match(judge({ entry: older, wantEntry: true }).wrong, /the real proof was wanted \(SKYGGN_WANT_ENTRY_PROOF=1\)$/)
})

test("the dashboards proof sends every target with each variable filled and its stores resolved, the sample shown", () => {
  const files = readdirSync(join(ROOT, 'grafana', 'dashboards')).filter(f => f.endsWith('.json')).sort()
  assert.deepEqual(files, ['overview.json', 'session.json', 'start.json', 'usage.json'])
  const session = 'sample-0a0a0a0a-1111-4222-8333-0000000000a1'
  let count = 0
  let oldLeft = 0
  const boards = loadBoards(ROOT)
  assert.deepEqual(boards.map(b => b.file), files)
  for (const dashboard of boards) {
    const sent = targetsOf(dashboard, session, sampleVars(session))
    // every query of every element, counted off the file itself, not through the reader
    const raw = JSON.parse(readFileSync(join(ROOT, 'grafana', 'dashboards', dashboard.file), 'utf8'))
    assert.equal(sent.length, Object.values(raw.spec.elements).flatMap(e => e.spec.data?.spec?.queries ?? []).length, dashboard.name)
    for (const { panel, target } of sent) {
      assert.deepEqual(unfilled(target), [], `${dashboard.name} ${panel} ${target.refId}`)
      assert.doesNotMatch(target.datasource.uid, /\$/, `${dashboard.name} ${panel} ${target.refId}`)
      // the sample shown: a sample matcher hides nothing
      assert.doesNotMatch(target.expr ?? target.query ?? '', /sample-\.\*/, `${dashboard.name} ${panel} ${target.refId}`)
      count++
    }
    // planted: a fill of the session and the sample alone, no dashboard
    for (const q of panelsOf(dashboard).flatMap(p => p.queries)) oldLeft += unfilled(fill(requestOf(q), { session, sample: '^$' })).length > 0
  }
  assert.ok(count > 100, `${count} targets`)
  assert.ok(oldLeft > 0, 'a fill of the session and the sample alone leaves a variable in some target')
  assert.deepEqual(sampleVars(session), { sample: '^$', machine: '.*', run: '', session })
  // the check fills with it, passes the dashboard, and sends no target with a variable left
  const script = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.match(script, /const askTarget = async \(dashboard, \{ id, panel, target \}\) => \{\n\s+\/\/ .*\n\s+const left = unfilled\(target\)\n\s+if \(left\.length\) return \{ [^}]*unfilled: left[^}]*\}\n/)
  // each target of each dashboard asked, ASKS_AT_ONCE at a time, every answer counted and judged
  assert.match(script, /const answers = await inOrder\(targetsOf\(dashboard, session, sampleVars\(session\)\), ASKS_AT_ONCE, t => askTarget\(dashboard, t\)\)\n\s+count \+= answers\.length\n/)
  assert.equal(script.match(/targetsOf\(/g).length, 1)
  assert.doesNotMatch(script, /\bfill\(/)
  // every dashboard file read through the reader, every panel the layout places walked, and each
  // answer judged as the Grafana check judges it: a target with a zero branch must add up to more than 0
  assert.match(script, /for \(const dashboard of loadBoards\(ROOT\)\) \{/)
  assert.doesNotMatch(script, /\.panels\b|\.targets\b|templating/)
  assert.match(script, /rows: rowsOf\(r\), sum: sumOf\(r\), alone: answersAlone\(target\.expr \?\? target\.query\) \}/)
  assert.match(script, /wrong\.push\(\.\.\.panelsWrong\(dashboard\.name, answers\)\)/)
})

// --- the fields the every-group compare reads, the plants alone, the state a proof starts from,
// the check's literals, the family before any wait, and the counter grid ---

const norm = x => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v)))

test('the decoder reads a resource\'s dropped count and entity refs, each schema_url, a log\'s flags and observed time, a metric\'s description and unit, a span\'s flags: alike from protobuf and JSON, and a fixed64 number whole', () => {
  // a log's and a span's flags are fixed32 on the wire (opentelemetry-proto), written here by hand:
  // field 8 of a log record and field 16 of a span, wire type 5, four bytes little-endian
  const fixedFlags = (signal, record) => enc([[1, [[1, attrsPb(1, [kvj('service.name', 'claude-code')])], [2, [[2, record]]]]]])
  assert.equal(decode('logs', fixedFlags('logs', Buffer.from([0x45, 1, 0, 0, 0])), false)[0].scopes[0].records[0].flags, 1)
  assert.equal(decode('traces', fixedFlags('traces', Buffer.from([0x85, 0x01, 0, 1, 0, 0])), false)[0].scopes[0].spans[0].flags, 256)
  // a fixed64 number (wire type 1, eight bytes little-endian) is read whole. No field the decoder
  // reads as a number is fixed64 in opentelemetry-proto, so one is written here by hand: a log's
  // dropped count (field 7, key 0x39) of 2^32 + 3, which the low four bytes alone would read as 3
  assert.equal(decode('logs', fixedFlags('logs', Buffer.from([0x39, 3, 0, 0, 0, 1, 0, 0, 0])), false)[0].scopes[0].records[0].droppedAttributesCount, 4294967299)
  // the writer the specs use puts them so too
  assert.ok(toPb('logs', plants(WORD, AT)['/v1/logs']).includes(Buffer.from([0x45, 1, 0, 0, 0])))
  for (const doc of [plants(WORD, AT), extras(WORD, AT), guardExtras(AT)]) {
    for (const [path, json] of Object.entries(doc)) {
      const signal = path.slice(4)
      assert.deepEqual(norm(decode(signal, toPb(signal, json), false)), norm(decode(signal, JSON.stringify(json), true)), path)
    }
  }
  const p = plants(WORD, AT)
  const claude = d => d.find(r => r.resource.attributes['service.name'] === 'claude-code')
  for (const json of [false, true]) {
    const read = (signal, path) => claude(decode(signal, json ? JSON.stringify(p[path]) : toPb(signal, p[path]), json))
    const logs = read('logs', '/v1/logs')
    assert.equal(logs.resource.droppedAttributesCount, 2)
    assert.deepEqual(logs.resource.entityRefs, ENTITY_REFS)
    assert.equal(logs.schemaUrl, 'https://schema.example.net/plant')
    assert.equal(logs.scopes[0].schemaUrl, 'https://schema.example.net/plant')
    const log = logs.scopes[0].records[0]
    assert.deepEqual([log.flags, log.severityNumber, log.severityText, String(log.observedTime), log.droppedAttributesCount, logs.scopes[0].scopeDropped], [1, 9, 'INFO', `${AT + 2}000000`, 1, 1])
    const cost = read('metrics', '/v1/metrics').scopes[0].metrics.find(m => m.name === 'claude_code.cost.usage')
    assert.ok(cost.description && cost.unit && cost.monotonic && Object.keys(cost.metadata).length, 'the cost: description, unit, monotonic, metadata')
    const span = read('traces', '/v1/traces').scopes[0].spans.find(s => s.name === 'claude_code.llm_request')
    assert.deepEqual([span.flags, span.kind, span.status.code, span.droppedAttributesCount, span.droppedEventsCount, span.droppedLinksCount, span.parentSpanId?.length], [256, 3, 1, 1, 1, 1, 16])
  }
  // a resource with no entity refs, a record with no flags: read as none, never as a value
  const bare = decode('logs', toPb('logs', { resourceLogs: [{ resource: { attributes: [kvj('service.name', 'claude-code')] }, scopeLogs: [{ logRecords: [{ timeUnixNano: '1' }] }] }] }), false)
  assert.deepEqual([bare[0].resource.entityRefs, bare[0].resource.droppedAttributesCount, bare[0].scopes[0].records[0].flags, bare[0].schemaUrl], [[], 0, 0, ''])
})

// The fields the groups and lists proofs' passing lines name, read from the check's source: the
// fields groups says arrived as the capture held them, and the resource's fields groups and lists
// say the rebuilt resource leaves behind. Each phrase of an owner's list is read through WORDS; a
// phrase WORDS does not know is a fault of its own, so a new word in a line is read before it passes.
const OWNERS = { "a log's": 'logs', "a scope's": 'scope', "a span's": 'traces', "a resource's": 'resource', "a metric's": 'metrics' }
const WORDS = {
  flags: () => ['flags'],
  severity: () => ['severity_number', 'severity_text'],
  times: kind => (kind === 'logs' ? ['timestamp', 'observed_timestamp'] : ['start_time', 'end_time']),
  'dropped count': () => ['dropped_attributes_count'],
  'dropped counts': () => ['dropped_attributes_count', 'dropped_events_count', 'dropped_links_count'],
  status: () => ['status_code'],
  parent: () => ['parent_span_id'],
  kind: () => ['kind'],
  unit: () => ['unit'],
  'entity refs': () => ['entity_refs'],
}
// '<kind> <field>' of each phrase of one owner's list ("flags, severity, times and dropped count")
function fieldsNamed(kind, list, wrong) {
  return list.split(/, | and | or /).flatMap(w => {
    if (!WORDS[w]) return (wrong.push(`an unknown phrase in a passing line: ${kind} ${w}`), [])
    return WORDS[w](kind).map(f => `${kind} ${f}`)
  })
}
// The record fields the field walk compares, read from the lib's KEPT_FIELDS (not exported), less
// REBUILT_AWAY: '<kind> <field>'.
function comparedFields(libSource) {
  const block = /\nconst KEPT_FIELDS = \{\n([\s\S]*?)\n\}\n/.exec(libSource)?.[1]
  assert.ok(block, 'KEPT_FIELDS in the lib')
  const kept = [...block.matchAll(/^\s+(\w+): \[([^\]]*)\],?$/gm)].flatMap(([, kind, list]) => [...list.matchAll(/'(\w+)'/g)].map(([, f]) => `${kind} ${f}`))
  const away = REBUILT_AWAY.map(([kind, field]) => `${kind} ${field}`)
  return kept.filter(f => !away.includes(f))
}
// What the two passing lines say wrong of the fields, against the lib: [] when each field groups
// names as held is one the walk compares, and groups and lists each name as left behind exactly a
// resource's entity refs and each field of REBUILT_AWAY.
function passingFieldsWrong(source, libSource) {
  const wrong = []
  const compared = comparedFields(libSource)
  const behind = ['resource entity_refs', ...REBUILT_AWAY.map(([kind, field]) => `${kind} ${field}`)].sort()
  const groups = /prove\('groups', 'passed', `[^`]*`/.exec(source)?.[0] ?? ''
  const lists = /prove\('lists', 'passed', `[^`]*`/.exec(source)?.[0] ?? ''
  const held = /each field it lets go as the capture held it \(([^)]*)\)/.exec(groups)?.[1]
  if (held === undefined) wrong.push('groups names no field it compared')
  else {
    for (const part of held.split(/, (?=an? )/)) {
      const owner = Object.keys(OWNERS).find(o => part.startsWith(`${o} `))
      const named = owner ? fieldsNamed(OWNERS[owner], part.slice(owner.length + 1), wrong) : fieldsNamed('metrics', part.replace(/^an? /, ''), wrong)
      for (const f of named) if (!compared.includes(f)) wrong.push(`groups names as held a field the walk does not compare: ${f}`)
    }
  }
  const groupsBehind = /no ([^,]+) of a resource, which the rebuilt resource leaves behind/.exec(groups)?.[1]
  if (groupsBehind === undefined) wrong.push('groups names nothing the rebuilt resource leaves behind')
  else if (fieldsNamed('resource', groupsBehind, wrong).sort().join() !== behind.join()) wrong.push(`groups names as left behind ${groupsBehind}, not ${behind.join(', ')}`)
  const listsBehind = /\(a resource's ([^)]+) left behind\)/.exec(lists)?.[1]
  if (listsBehind === undefined) wrong.push('lists names nothing the rebuilt resource leaves behind')
  else if (fieldsNamed('resource', listsBehind, wrong).sort().join() !== behind.join()) wrong.push(`lists names as left behind ${listsBehind}, not ${behind.join(', ')}`)
  return wrong
}

test('the groups and lists passing lines name as held only fields the walk compares, and as left behind what the rebuilt resource leaves', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const lib = readFileSync(join(ROOT, 'scripts', 'lib', 'grafana-alloy-check.mjs'), 'utf8')
  assert.deepEqual(passingFieldsWrong(source, lib), [])
  // the walk's fields as the lib holds them: a resource's dropped count is left behind, a scope's is compared
  assert.ok(!comparedFields(lib).includes('resource dropped_attributes_count') && comparedFields(lib).includes('scope dropped_attributes_count'))
  // planted: the groups line's held fields with a resource's dropped count among them
  const held = /each field it lets go as the capture held it \(([^)]*)\)/.exec(source)[1]
  const oldHeld = source.replace(held, "a log's flags, severity and times, a span's flags, a unit, a resource's dropped count")
  assert.deepEqual(passingFieldsWrong(oldHeld, lib), ['groups names as held a field the walk does not compare: resource dropped_attributes_count'])
  // planted: the left-behind words of groups without the dropped count, and of lists gone
  assert.deepEqual(passingFieldsWrong(source.replace('no entity refs or dropped count of a resource, which', 'no entity refs of a resource, which'), lib), ['groups names as left behind entity refs, not resource dropped_attributes_count, resource entity_refs'])
  assert.deepEqual(passingFieldsWrong(source.replace(" (a resource's entity refs and dropped count left behind)", ''), lib), ['lists names nothing the rebuilt resource leaves behind'])
  // planted: a phrase no table reads, and a field the lib does not compare
  assert.deepEqual(passingFieldsWrong(source.replace(held, `${held}, a span's color`), lib), ['an unknown phrase in a passing line: traces color'])
  assert.deepEqual(passingFieldsWrong(source, lib.replace("'unit', 'flags'", "'flags'")), ['groups names as held a field the walk does not compare: metrics unit'])
})

test('the fields the rebuild keeps are compared field by field, and every group compares at least one', () => {
  const docs = captureDocs()
  const captured = capturedBodies(asCaptured(docs))
  for (const text of [...LISTS, EVERY.join(',')]) {
    const list = listOf(text)
    const want = expected(CONTRACT, list)
    const kept = fieldsKeptWrong(remoteOf(docs, list), captured, want, CONTRACT)
    assert.deepEqual(kept.missing, [], text)
    assert.ok(kept.compared > 0, `${text}: nothing compared`)
  }
  // under every group: a log's flags, severity, observed time and dropped count, a scope's dropped
  // count, a span's status, flags, parent and dropped counts; never the resource's dropped count,
  // which the rebuilt resource leaves behind
  const every = fieldsKeptWrong(remoteOf(docs, EVERY), captured, expected(CONTRACT, EVERY), CONTRACT)
  assert.ok(every.compared >= 10)
  const sentEvery = fieldsKeptWrong([], captured, expected(CONTRACT, EVERY), CONTRACT).missing
  for (const f of ['logs claude-code api_request: flags 1', 'logs claude-code api_request: dropped_attributes_count 1', 'logs claude-code api_request: scope dropped_attributes_count 1', 'traces claude-code claude_code.llm_request: flags 256',
    'traces claude-code claude_code.llm_request: dropped_links_count 1', 'traces claude-code claude_code.llm_request: status_code 1']) assert.ok(sentEvery.includes(f), f)
  assert.ok(!sentEvery.some(m => m.includes('resource dropped_attributes_count')), 'the resource\'s dropped count is not expected')
  const lost = remoteOf(docs, EVERY, { change: (s, json) => { if (s === 'logs') for (const { x } of itemsOf(s, json)) { delete x.severityNumber; delete x.observedTimeUnixNano } } })
  const off = fieldsKeptWrong(lost, captured, expected(CONTRACT, EVERY), CONTRACT).missing
  assert.ok(off.includes('logs claude-code api_request: severity_number 9') && off.includes(`logs claude-code api_request: observed_timestamp ${AT + 2}000000`), off.slice(0, 4).join('; '))
  // a capture that held none of them compares nothing, and under every group that fails
  const bareCapture = capturedBodies(asCaptured(docs.map(([path, doc]) => [path, JSON.parse(JSON.stringify(doc, (k, v) => (['flags', 'severityNumber', 'severityText', 'observedTimeUnixNano', 'timeUnixNano', 'startTimeUnixNano', 'endTimeUnixNano', 'droppedAttributesCount', 'droppedEventsCount', 'droppedLinksCount', 'traceId', 'spanId', 'parentSpanId', 'kind', 'status', 'unit'].includes(k) ? undefined : v)))])))
  assert.equal(fieldsKeptWrong([], bareCapture, expected(CONTRACT, EVERY), CONTRACT).compared, 0)
  assert.match(judgeAs(remoteOf(docs, EVERY), EVERY.join(','), { captured: bareCapture }), /the capture held no field every group lets go beside its keys: nothing was compared field by field$/)
  // a capture that held no record a list carries compares nothing, and fails
  assert.equal(judgeAs([], 'machine', { captured: capturedBodies(asCaptured(Object.entries(plants(WORD, AT)).map(([path, doc]) => [path, { [Object.keys(doc)[0]]: Object.values(doc)[0].filter(r => !JSON.stringify(r.resource).includes('"machine"')) }]))) }), 'at share machine: the capture held no record the list carries: nothing was compared')
})

test('the capture holds each thing the lists\' absences are judged by, or the check names what it lacks', () => {
  assert.deepEqual(captureLacks(capturedBodies(asCaptured(captureDocs()))), [])
  // what the check posts through the tee beside the session, no shaped tick: still whole
  const posted = captureDocs().slice(Object.keys(shapedTick('glist1-0', AT)).length)
  assert.deepEqual(captureLacks(capturedBodies(asCaptured(posted))), [])
  // each thing gone from the plants is named
  const without = change => { const p = plants(WORD, AT); change(p); return captureLacks(capturedBodies(asCaptured([...posted.slice(0, -Object.keys(p).length), ...Object.entries(p)]))) }
  assert.deepEqual(without(() => {}), [])
  assert.deepEqual(without(p => { for (const doc of Object.values(p)) for (const r of Object.values(doc)[0]) delete r.resource.entityRefs }), ["a resource's entity refs"])
  assert.deepEqual(without(p => { for (const doc of Object.values(p)) for (const r of Object.values(doc)[0]) delete r.resource.droppedAttributesCount }), ["a resource's dropped count"])
  assert.ok(without(p => { for (const r of p['/v1/metrics'].resourceMetrics) for (const s of r.scopeMetrics) s.metrics = s.metrics.filter(m => m.name !== 'claude_code.commit.count') }).includes('claude_code.commit.count'))
  assert.ok(without(p => { for (const r of p['/v1/logs'].resourceLogs) for (const s of r.scopeLogs) s.logRecords = s.logRecords.filter(l => attrOf(l.attributes, 'event.name') !== 'api_request') }).includes("api_request's request_id"))
  assert.ok(without(p => { for (const r of p['/v1/logs'].resourceLogs) for (const s of r.scopeLogs) for (const l of s.logRecords) delete l.flags }).includes("a log's flags"))
  // the fields planted so a rebuild that wrote its own default would be seen: each gone is named
  assert.deepEqual(without(p => { for (const r of p['/v1/logs'].resourceLogs) for (const s of r.scopeLogs) for (const l of s.logRecords) delete l.droppedAttributesCount }), ["a log's dropped count"])
  assert.deepEqual(without(p => { for (const r of p['/v1/logs'].resourceLogs) for (const s of r.scopeLogs) for (const l of s.logRecords) l.observedTimeUnixNano = l.timeUnixNano }), ["a log's observed time apart from its time"])
  assert.deepEqual(without(p => { for (const r of p['/v1/logs'].resourceLogs) for (const s of r.scopeLogs) delete s.scope.droppedAttributesCount }), ["a scope's dropped count"])
  assert.deepEqual(without(p => { for (const s of p['/v1/traces'].resourceSpans[0].scopeSpans[0].spans) delete s.parentSpanId }), ["a span's parent"])
  assert.deepEqual(without(p => { for (const s of p['/v1/traces'].resourceSpans[0].scopeSpans[0].spans) delete s.droppedLinksCount }), ["a span's dropped counts"])
})

test('the plants alone, without a real claude: every list the check runs is fed records and passes, field by field', () => {
  // what the tee keeps when no claude ran: the extras, the family's, the guard request and the plants
  const docs = captureDocs().slice(Object.keys(shapedTick('glist1-0', AT)).length)
  const captured = capturedBodies(asCaptured(docs))
  assert.deepEqual(captureLacks(captured), [])
  for (const text of [...LISTS_LITERAL.map(([t]) => t), EVERY_LITERAL.join(','), FIVE_LITERAL[0]]) {
    const list = listOf(text)
    const label = text === FIVE_LITERAL[0] ? 'desk' : undefined
    assert.ok(Object.keys(recordsMissing([], captured, expected(CONTRACT, list), CONTRACT)).length > 0, `${text}: the plants hold a record of it`)
    assert.equal(judgeAs(remoteOf(docs, list, { label }), text, { label, captured }), '', text)
  }
})

test('one fault, one line: a proof after a failed one is put back into the state it needs, or says it was not judged', () => {
  const to = 'http://127.0.0.1:39101/otlp'
  const EV = EVERY_LITERAL
  // the lists proof failed with the five saved and the label desk on
  const left = stackState({ forward: { url: to, share: FIVE_LITERAL[1], label: 'desk' } })
  assert.deepEqual(left, { list: FIVE_LITERAL[1], label: 'desk', url: to })
  assert.deepEqual(stackState({}), { list: [], label: undefined, url: undefined })
  const branchNeed = { label: undefined, url: to }
  const changeNeed = { list: EV, label: undefined, url: to }
  assert.deepEqual(startPlan(branchNeed, left, { earlier: ['lists'] }), { commands: [['label', '--none']] })
  assert.deepEqual(startPlan(changeNeed, left, { earlier: ['lists'] }), { commands: [['label', '--none'], ['share', EV.join(','), '--yes']] })
  // forwarded elsewhere: to the stand-in again, the label off, the list put back
  assert.deepEqual(startPlan(changeNeed, { list: ['usage', 'sessions'], label: 'desk', url: 'http://127.0.0.1:39102/otlp' }, { earlier: ['two remotes'] }), { commands: [['to'], ['label', '--none'], ['share', EV.join(','), '--yes']] })
  // as needed: nothing to do, whatever failed before
  assert.deepEqual(startPlan(changeNeed, { list: EV, label: undefined, url: to }, { earlier: ['lists'] }), { commands: [] })
  assert.deepEqual(startPlan({ url: to }, left), { commands: [] })
  // with no proof failed before it, a state not as needed is the stack's own fault, said as such
  assert.equal(startPlan(branchNeed, left).wrong, `the stack sends usage,sessions,requests,agents,tools with label desk to ${to}, not usage,sessions,requests,agents,tools to ${to} as this proof starts from, and no proof before it failed`)
  // a state not put back: one line, not judged
  assert.equal(notJudgedLine(['lists'], left, branchNeed), `lists failed before it and the stack sends usage,sessions,requests,agents,tools with label desk to ${to}, not usage,sessions,requests,agents,tools to ${to}, after it was put back`)
  // the run planted: lists failed with desk left on. Judged from that state, the branch and the
  // change would fail on words not theirs; put back, each says its own truth
  const docs = captureDocs()
  const captured = capturedBodies(asCaptured(docs))
  const apply = (state, commands) => commands.reduce((s, c) => (c[0] === 'to' ? { list: EV, label: s.label, url: to } : c[0] === 'label' ? { ...s, label: c[1] === '--none' ? undefined : c[1] } : { ...s, list: listOf(c[1]) }), state)
  for (const [proof, need, list] of [['one group a branch', branchNeed, listOf('tools')], ['a change of list', changeNeed, EV]]) {
    // left as it was: the label the failed proof set reaches the remote, a fault not this proof's
    assert.match(judgeAs(remoteOf(docs, list, { label: left.label }), listText(list), { captured }), /the remote got what the list does not carry: resource service\.instance\.id$/, proof)
    const after = apply(left, startPlan(need, left, { earlier: ['lists'] }).commands)
    assert.deepEqual(startPlan(need, after), { commands: [] }, proof)
    // put back: its own truth, a pass here, and its own fault's words when one is planted
    assert.equal(judgeAs(remoteOf(docs, list, { label: after.label }), listText(list), { label: after.label, captured }), '', proof)
    const planted = remoteOf(docs, list, { label: after.label, change: (s, json) => { if (s === 'logs') findLog(json, 'tool_result')?.x.attributes.push(kvj('user.email', 'a@example.net')) } })
    assert.equal(judgeAs(planted, listText(list), { label: after.label, captured }), `at share ${listText(list)}: an identity key reached the remote: user.email`, proof)
  }
  // the check: each proof after the first that sets a state starts by readyFor, and a proof not put back says so in one line
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  for (const [name, need] of [['groups', '{ label: undefined, url: to, list: EVERY }'], ['none', '{ url: to }'], ['lists', '{ url: to }'], ['one group a branch', '{ label: undefined, url: to }'], ['a change of list', '{ list: EVERY, label: undefined, url: to }'], ['two remotes', '{ url: to }']]) {
    assert.equal(source.split(`if (!(await readyFor('${name}', ${need}))) {`).length - 1, 1, name)
  }
  assert.equal(source.split("if (startPlan(need, stateNow()).wrong) { notJudged(name, notJudgedLine(earlier, stateNow(), need)); return 'not judged' }").length - 1, 1)
  assert.equal(source.split("console.log(`not judged ${name}: ${why} (claude ${ENGINE_VERSION})${tookSaid(ms)}`)").length - 1, 1)
  // the branch run takes the label from the saved state readyFor put back, never one a failed proof left
  assert.ok(source.indexOf("if (!(await readyFor('one group a branch'") < source.indexOf('forward: saved.forward ?? { url: to, user, tokenFile, share: EVERY }'))
})

test('the check\'s lists are its own literals, held to the contract and parseGroups before any proof', () => {
  assert.equal(literalsWrong(CONTRACT, EVERY, [...LISTS_LITERAL, FIVE_LITERAL]), '')
  assert.deepEqual(LISTS_LITERAL.map(([t]) => t), LISTS)
  // the contract's groups in another order, a list parseGroups reads otherwise, a list it refuses
  assert.equal(literalsWrong(CONTRACT, [...EVERY].reverse(), []), `the contract's groups are ${[...EVERY].reverse().join(',')}, not the check's ${EVERY_LITERAL.join(',')}`)
  assert.equal(literalsWrong(CONTRACT, EVERY, [['tools,agents,requests,sessions,usage', ['tools', 'agents', 'requests', 'sessions', 'usage']]]), 'parseGroups reads "tools,agents,requests,sessions,usage" as usage,sessions,requests,agents,tools, not tools,agents,requests,sessions,usage')
  assert.match(literalsWrong(CONTRACT, EVERY, [['usage', ['usage']]]), /^parseGroups reads "usage" as a refusal \(usage needs sessions/)
  // what the check holds the rebuilt resource leaves behind is at never in the contract: planted,
  // the resource's dropped count let go, and its entry gone
  const moved = structuredClone(CONTRACT)
  moved.fields.resource.find(f => f.field === 'dropped_attributes_count').place = 'record'
  assert.equal(literalsWrong(moved, EVERY, []), 'the contract places the resource field dropped_attributes_count record, not never, which the check holds the rebuilt resource leaves behind')
  const gone = structuredClone(CONTRACT)
  gone.fields.resource = gone.fields.resource.filter(f => f.field !== 'dropped_attributes_count')
  assert.match(literalsWrong(gone, EVERY, []), /resource field dropped_attributes_count nowhere, not never/)
  assert.deepEqual(REBUILT_AWAY.map(([k, f]) => `${k} ${f}`), ['resource dropped_attributes_count'])
  // the check reads them before any proof that forwards
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const at = source.indexOf('const off = literalsWrong(contract, EVERY, [...LISTS_LITERAL, FIVE_LITERAL])')
  assert.ok(at > 0 && at < source.indexOf("at = 'forwarding'"))
  assert.ok(source.includes('const LISTS = LISTS_LITERAL.map(([, list]) => list)') && source.includes('const FIVE = FIVE_LITERAL[0]'))
})

test('a rename that matches nothing is the family\'s own line, before any record is sent', () => {
  assert.equal(familyNamesWrong(CONTRACT), '')
  const x = structuredClone(CONTRACT)
  x.services['claude-code'].family.prefix = 'claude-code-x-'
  assert.equal(familyNamesWrong(x), "the contract's family does not take claude-code-desktop, a name of Claude Code's family, so no list sends its records; the contract's family does not take claude-code-zeta, a name of Claude Code's family, so no list sends its records")
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const at = source.indexOf('const off = familyNamesWrong(contract)')
  assert.ok(at > 0 && at < source.indexOf("at = 'forwarding'") && at < source.indexOf("await until(async () => (ready() ? '' : 'not yet'), 90000)"), 'judged before forwarding and before the groups\' wait')
  assert.ok(source.slice(at, at + 200).includes("prove('groups', 'failed', off)") && source.slice(at, at + 300).includes("end({ status: 'failed', why: off, proofs })"))
})

test('the counter grid: one value a sum, whatever order the merge adds in; without it, the swing', () => {
  // each double group's addends: in every order the sum on the grid is one value; unrounded, more
  const orders = a => (a.length <= 1 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r])))
  const sums = gridSums()
  for (const [s, vs] of Object.entries(GRID.doubles)) {
    const onG = new Set(orders(vs).map(o => o.map(onGrid).reduce((a, b) => a + b, 0)))
    const raw = new Set(orders(vs).map(o => o.reduce((a, b) => a + b, 0)))
    assert.deepEqual([...onG], [sums.grid[s]], s)
    assert.ok(raw.size > 1, `${s}: unrounded, one value in every order, so no swing to show`)
    assert.ok(Math.abs(sums.grid[s] - sums.sent[s]) <= sumTolerance(vs.length), s)
  }
  assert.deepEqual(sums.ints, { 'grid-int': 26 })
  assert.equal(sumTolerance(0), 1e-9)
  assert.equal(sumTolerance(6), 6 * 2 ** -31)
  assert.equal(onGrid(0.1), Math.trunc(0.1 * 2 ** 30 + 0.5) / 2 ** 30)
  // the grid statement as the render writes it: the same text the check cuts for its guard branch
  assert.match(COUNTER_GRID, /^set\(value_double, Double\(Int\(value_double \* 1073741824\.0 \+ 0\.5\)\) \/ 1073741824\.0\) where metric\.type == METRIC_DATA_TYPE_SUM and metric\.is_monotonic == true/)
  // one post: every group's points, its own time; read back by gridPoints
  const req = gridRequest(AT)
  const bodies = asBodies('/v1/metrics', req)
  assert.equal(recordsIn(bodies).length, 6 + 5 + 3 + 4)
  const sessions = Object.keys(sums.sent)
  assert.deepEqual(Object.keys(gridPoints(bodies, GRID.metric, sessions)['grid-six']), [`${AT}000000`])
  // the judge: a branch's answer as times to values
  const answer = (value, { posts = GRID.posts, split = false, from = 0 } = {}) => Object.fromEntries(Array.from({ length: posts }, (_, i) => [String(AT + i), split && i === 3 ? [value(i), value(i)] : [value(i + from)]]))
  const real = { doubles: Object.fromEntries(sessions.map(s => [s, answer(() => sums.grid[s])])), ints: { 'grid-int': answer(() => 26) } }
  const swing = { doubles: Object.fromEntries(sessions.map(s => [s, answer(i => (i % 2 ? sums.sent[s] : sums.sent[s] + 2 ** -50 * (s === 'grid-three' ? 0 : 1)))])) }
  assert.equal(gridJudged({ real, guard: swing }), '')
  assert.equal(spellingsWrong(real.doubles, { metric: GRID.metric, sent: sums.grid, posts: GRID.posts }), '')
  // another session beside them is not read
  assert.equal(spellingsWrong({ ...real.doubles, 'other-session': answer(() => 1) }, { metric: GRID.metric, sent: sums.grid, posts: GRID.posts }), '')
  // a post short, a post as two points, two values, one value but not the grid's sum
  const one = (s, a) => ({ ...real.doubles, [s]: a })
  assert.equal(spellingsWrong(one('grid-five', answer(() => sums.grid['grid-five'], { posts: 49 })), { metric: GRID.metric, sent: sums.grid, posts: 50 }), 'claude_code.cost.usage of grid-five: 49 of 50 posts arrived, so its values are not judged')
  assert.equal(spellingsWrong(one('grid-five', answer(() => sums.grid['grid-five'], { split: true })), { metric: GRID.metric, sent: sums.grid, posts: 50 }), 'claude_code.cost.usage of grid-five arrived as 2 points of one post, not one')
  assert.equal(spellingsWrong(one('grid-six', answer(i => (i < 30 ? sums.sent['grid-six'] : sums.grid['grid-six']))), { metric: GRID.metric, sent: sums.grid, posts: 50 }), `claude_code.cost.usage of grid-six arrived as 2 values of one sum: ${sums.sent['grid-six']} x30, ${sums.grid['grid-six']} x20`)
  assert.equal(spellingsWrong(one('grid-three', answer(() => sums.sent['grid-three'])), { metric: GRID.metric, sent: sums.grid, posts: 50 }), `claude_code.cost.usage of grid-three arrived as ${sums.sent['grid-three']}, not ${sums.grid['grid-three']}`)
  // the real branch without the grid: the swing it shows fails it
  assert.match(gridJudged({ real: { ...real, doubles: swing.doubles }, guard: swing }), /^at the branch of usage,sessions: claude_code\.cost\.usage of grid-six arrived as 2 values of one sum/)
  // the guard that did not swing proves nothing; the guard short is said
  assert.equal(gridJudged({ real, guard: { doubles: real.doubles } }), 'without the grid the guard branch got one value every time: the swing was not shown, so one value at the real branch proves nothing')
  assert.equal(gridJudged({ real, guard: { doubles: { ...swing.doubles, 'grid-three': answer(() => 0.6, { posts: 12 }) } } }), 'at the guard branch without the grid: claude_code.cost.usage of grid-three: 12 of 50 posts arrived, so the swing is not judged')
  assert.equal(gridJudged({ real: { ...real, ints: { 'grid-int': answer(() => 25) } }, guard: swing }), 'at the branch of usage,sessions: claude_code.token.usage of grid-int arrived as 25, not 26')
  // the one value against the sum sent, to n points' 2^-31 each
  assert.equal(sumsWrong('x', { m: sums.sent['grid-six'] }, { m: sums.grid['grid-six'] }, { doubles: { m: 6 } }), '')
  assert.notEqual(sumsWrong('x', { m: sums.sent['grid-six'] }, { m: sums.grid['grid-six'] + 1e-6 }, { doubles: { m: 6 } }), '')
})

test('the guard branch: the same list\'s branch with the counter grid cut, beside the real ones', () => {
  const base = readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8')
  const standIn = 'http://127.0.0.1:39100/otlp'
  const lists = LISTS_LITERAL.map(([, l]) => l)
  const text = branchesText(base, CONTRACT, lists, standIn, { gridless: GRID.list })
  assert.deepEqual(branchesWrong(text, lists, standIn, { gridless: GRID.list }), [])
  assert.equal(text.split(COUNTER_GRID).length - 1, lists.length)
  assert.ok(text.includes(`endpoint = "${standIn}/${GRIDLESS.path}/usage,sessions"`))
  // the guard branch holding the grid, a list's branch without it
  const uncut = text.replace('// The guard of the counter grid', `      \`${COUNTER_GRID}\`,\n// The guard of the counter grid`)
  assert.ok(branchesWrong(uncut, lists, standIn, { gridless: GRID.list }).includes(`the counter grid is in ${lists.length + 1} branches, not the ${lists.length} lists' alone`))
  const at = text.indexOf(COUNTER_GRID)
  const lost = text.slice(0, at) + text.slice(at + COUNTER_GRID.length)
  assert.ok(branchesWrong(lost, lists, standIn, { gridless: GRID.list }).includes(`the counter grid is in ${lists.length - 1} branches, not the ${lists.length} lists' alone`))
  // gridCut: once, or it refuses
  const one = remoteBranch(CONTRACT, GRID.list)
  assert.equal(gridCut(one).split(COUNTER_GRID).length - 1, 0)
  assert.equal(gridCut(one).split('\n').length, one.split('\n').length - 1)
  assert.throws(() => gridCut(gridCut(one)), /the counter grid is in the branch 0 times, not once/)
  assert.throws(() => gridCut(`${one}\n${one}`), /the counter grid is in the branch 2 times, not once/)
  // the check: the posts after the lists are judged, both branches waited for, then judged
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  const order = ['wrong = listJudged(ofBranch(list)', "const answer = await post('/v1/metrics', gridRequest(t0 - (GRID.posts - i) * 1000))", 'await until(async () => (Math.min(arrived(both().real), arrived(both().guard)) >= GRID.posts', 'if (!wrong) wrong = gridJudged(got, sums)']
  for (let i = 1; i < order.length; i++) assert.ok(source.indexOf(order[i - 1]) > 0 && source.indexOf(order[i - 1]) < source.indexOf(order[i]), order[i])
})

test('wordAt reads a log\'s severity text, a metric\'s unit and description, the scope\'s name, version and attributes, each schema_url and the entity refs', () => {
  const p = plants(WORD, AT)
  const put = (change) => { const c = structuredClone(p); change(c); return wordAt(bodiesOf(c), WORD) }
  const before = wordAt(bodiesOf(p), WORD)
  const extra = x => x.filter(w => !before.includes(w))
  const firstLog = c => c['/v1/logs'].resourceLogs[0].scopeLogs[0]
  assert.deepEqual(extra(put(c => { firstLog(c).logRecords[0].severityText = `INFO ${WORD}` })), [`logs claude-code ${attrOf(firstLog(p).logRecords[0].attributes, 'event.name')} severity_text`])
  assert.ok(extra(put(c => { c['/v1/metrics'].resourceMetrics[0].scopeMetrics[0].metrics[0].unit = WORD })).some(w => w.endsWith(' unit')))
  assert.ok(extra(put(c => { firstLog(c).scope.name = WORD })).some(w => w.endsWith(' scope name')))
  assert.ok(extra(put(c => { firstLog(c).scope.version = WORD })).some(w => w.endsWith(' scope version')))
  assert.ok(extra(put(c => { firstLog(c).scope.attributes = [kvj('k', WORD)] })).some(w => w.endsWith(' scope k')))
  assert.ok(extra(put(c => { c['/v1/logs'].resourceLogs[0].schemaUrl = `https://${WORD}.example.net` })).some(w => w.endsWith(' schema_url')))
  assert.ok(extra(put(c => { c['/v1/logs'].resourceLogs[0].resource.entityRefs[0].type = WORD })).some(w => w.endsWith(' entity refs')))
})

// --- Alloy alone: the stores off ---

test('every socket of Alloy alone on loopback: one listening on every interface or near another address fails, and a connection that leaves', () => {
  const head = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode'
  const row = (local, remote, st, inode) => `   0: ${local} ${remote} ${st} 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0 0 10 0`
  const tcp = [head,
    row('0100007F:9445', '00000000:0000', '0A', 11), // listening on 127.0.0.1
    row('0100007F:9C40', '0100007F:9445', '01', 12), // to 127.0.0.1
    row('00000000:9446', '00000000:0000', '0A', 13), // listening on every interface
    row('0A00000A:9C41', '22D8B85D:01BB', '01', 14), // near 10.0.0.10, to 93.184.216.34:443
    row('00000000:9447', '00000000:0000', '0A', 99), // someone else's
    row('0100007F:9C42', '22D8B85D:01BB', '01', 19), // near 127.0.0.1, to 93.184.216.34:443
  ].join('\n')
  const tcp6 = [head,
    row('00000000000000000000000001000000:1F90', '00000000000000000000000000000000:0000', '0A', 15), // ::1
    row('0000000000000000FFFF00000100007F:1F91', '0000000000000000FFFF00000100007F:9C40', '01', 16), // ::ffff:127.0.0.1
    row('00000000000000000000000000000000:1F92', '00000000000000000000000000000000:0000', '0A', 17), // :: (every interface)
  ].join('\n')
  const udp = [head, row('00000000:14E9', '00000000:0000', '07', 18)].join('\n') // udp on every interface
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [11, 12, 15, 16]), { count: 4, wrong: [] })
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [11, 13]).wrong, ['every interface:37958 (listening)'])
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [14]).wrong, ['10.0.0.10:40001'])
  // a loopback near end does not pass a far end that leaves: the far address is named
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [19]), { count: 1, wrong: ['93.184.216.34:443'] })
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [17]).wrong, ['every interface:8082 (listening)'])
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], [18]).wrong, ['every interface:5353'])
  assert.deepEqual(loopbackWrong([tcp, tcp6, udp, ''], []), { count: 0, wrong: [] })
})

// What Alloy 1.22.0 answered with profiling off: a profiling path as any path it does not know, 200
// with its own UI's page, byte for byte; the support bundle 403.
const UI = Buffer.from('<!doctype html><html><head><title>Grafana Alloy</title></head><body><div id="root"></div></body></html>')
const NONE = { path: '/no-such-page-of-the-alloy-check', status: 200, body: UI }
const pageOf = (path, status, body = UI) => ({ path, status, body: Buffer.from(body) })

test('a profiling page is shut when it answers as a path that does not exist, or with no 2xx; the support bundle when it answers no 2xx', () => {
  for (const p of PROFILE_PATHS) assert.equal(pageOpen(pageOf(p, 200), NONE), '', p)
  assert.equal(pageOpen(pageOf('/debug/pprof/', 404, '404 page not found'), NONE), '')
  // a profiling index, under any status
  const index = '<html><body><a href="goroutine?debug=1">goroutine</a></body></html>'
  assert.match(pageOpen(pageOf('/debug/pprof/', 200, index), NONE), /^\/debug\/pprof\/ answers 200 with a profiling index$/)
  assert.match(pageOpen(pageOf('/debug/pprof/', 404, index), NONE), /with a profiling index$/)
  // a profile's bytes, or a page other than the one a path that does not exist gets
  assert.match(pageOpen(pageOf('/debug/pprof/heap', 200, Buffer.from([0x1f, 0x8b, 8, 0])), NONE), /^\/debug\/pprof\/heap answers 200 with 4 bytes, not the page of a path that does not exist$/)
  assert.match(pageOpen(pageOf('/debug/pprof/cmdline', 200, Buffer.concat([UI, Buffer.from(' ')])), NONE), /not the page of a path that does not exist/)
  // the same bytes under another status than the unknown path's are not its page
  assert.notEqual(pageOpen(pageOf('/debug/pprof/', 203), NONE), '')
  // no answer is never shut
  assert.match(pageOpen({ path: '/debug/pprof/', error: 'TimeoutError' }, NONE), /did not answer \(TimeoutError\)/)
  assert.notEqual(pageOpen(pageOf('/debug/pprof/', 200), { path: NONE.path, error: 'TimeoutError' }), '')
  assert.equal(supportOpen(pageOf(SUPPORT_PATH, 403, 'support bundle disabled')), '')
  assert.equal(supportOpen(pageOf(SUPPORT_PATH, 404)), '')
  assert.equal(supportOpen(pageOf(SUPPORT_PATH, 200)), `${SUPPORT_PATH} answers 200`)
  assert.match(supportOpen({ path: SUPPORT_PATH, error: 'TimeoutError' }), /did not answer/)
})

const FIVE_LIST = FIVE_LITERAL[1]
const QUEUE = '/w/data/alloy/queue-0a1b2c3d4e5f'
// status --json with the stores off, as the command printed it (made-up paths and addresses)
const aloneDoc = () => ({
  shape: 1, skyggn: '0.17.0', stores: 'off',
  services: [{ service: 'otelcol', shown: 'alloy alone', up: true, address: 'http://127.0.0.1:37318 (grpc 127.0.0.1:37317)', whose: 'this', from: null }],
  data: { docker: false, folder: '/w/data', bytes: 168640, storesKept: false }, keeps: null, identity: 'drop', machine: 'on', gpu: { on: false, poller: null },
  forward: { url: 'http://127.0.0.1:39101/otlp', user: '424242', share: [...FIVE_LIST], running: [...FIVE_LIST], label: 'desk', tokenFile: '/w/remote.token', token: null, tokenRead: false, replaced: false, answers: true, state: { waiting: 0 }, where: QUEUE, port: 45345 },
  settings: { file: '/w/settings.json', claude: 'on, to http://127.0.0.1:37318', skyggn: 'on, to http://127.0.0.1:37318', reports: 'off' }, last: null, unlisted: [],
})

test('status --json with the stores off: the alone shape, the list, the label and the queue, each else said', () => {
  const want = { list: FIVE_LIST, label: 'desk', queue: QUEUE }
  assert.equal(aloneStatusWrong(aloneDoc(), want), '')
  const off = (change, words) => { const d = aloneDoc(); change(d); assert.match(aloneStatusWrong(d, want), words) }
  off(d => { delete d.stores }, /^status --json says stores undefined, not "off"$/)
  off(d => { d.services.push({ service: 'prometheus', shown: 'prometheus', up: true, whose: 'this' }) }, /services are .*not alloy alone up/)
  off(d => { d.services[0].up = false }, /not alloy alone up/)
  off(d => { d.services[0].whose = 'other' }, /this command's$/)
  off(d => { d.data.storesKept = true }, /no store's data kept$/)
  off(d => { d.keeps = { text: '30 days' } }, /keeps and last/)
  off(d => { d.last = {} }, /keeps and last/)
  off(d => { d.unlisted = ['unlisted     names x'] }, /unlisted/)
  off(d => { d.forward.share = ['usage', 'sessions'] }, /forward shares/)
  off(d => { d.forward.running = null }, /forward shares/)
  off(d => { d.forward.label = null }, /label is null, not "desk"$/)
  off(d => { d.forward.where = '/w/data/alloy/queue-ffffffffffff' }, /queue is/)
  assert.equal(aloneStatusWrong(null, want), 'status --json printed no document')
})

// Alloy alone as the check reads it on a run that passes (made-up paths and pids)
const ALLOY_BIN = '/c/alloy-1.22.0/alloy-linux-amd64'
const ALONE_AT = `/w/data/conf-alloy/${ALONE_FILE}`
const aloneFacts = () => ({
  programs: [{ pid: 4242, exe: ALLOY_BIN }], pid: 4242, alloy: ALLOY_BIN,
  args: [ALLOY_BIN, 'run', ALONE_AT, '--server.http.listen-addr=127.0.0.1:45345', '--storage.path=/w/data/alloy', '--disable-reporting', '--stability.level=public-preview', '--feature.component-shutdown-deadline=5s', ...ALONE_FLAGS],
  file: ALONE_AT, env: { SKYGGN_GRAFANA_BIND: '127.0.0.1', SKYGGN_GRAFANA_IDENTITY: 'drop', SKYGGN_GRAFANA_MACHINE: 'off', SKYGGN_GRAFANA_FORWARD_QUEUE_DIR: QUEUE },
  machine: false, busy: [], sockets: { count: 3, wrong: [] },
  profiles: PROFILE_PATHS.map(p => pageOf(p, 200)), none: NONE, support: pageOf(SUPPORT_PATH, 403, ''),
  doc: aloneDoc(), list: FIVE_LIST, label: 'desk', queue: QUEUE, toQueue: QUEUE, queueHere: true,
  conf: [ALONE_FILE], entries: ['.skyggn-grafana', 'alloy', 'conf-alloy', 'run'],
  // the file the command renders for this list with the stores off
  text: alloyText({ stores: 'off', forward: { url: 'http://127.0.0.1:39101/otlp', user: '424242', tokenFile: '/w/remote.token', share: FIVE_LIST, label: 'desk' } }, ROOT),
})

test('Alloy alone as it runs: one program from its file with profiling and the bundle off, no store anywhere, its pages shut, the alone shape and the queue', () => {
  assert.deepEqual(ALONE_FLAGS, ['--server.http.enable-pprof=false', '--server.http.disable-support-bundle'])
  assert.equal(aloneRunWrong(aloneFacts()), '')
  const stores = forwardText(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8'), CONTRACT, FIVE_LIST)
  for (const [why, change, words] of [
    ['a second program', f => { f.programs.push({ pid: 4243, exe: '/c/prometheus-3.16.0/prometheus' }) }, /programs of the cache that run from the run's folder are .*prometheus.*, not one alloy \(pid 4242\)$/],
    ['no program', f => { f.programs = [] }, /are none, not one alloy/],
    ['another program', f => { f.programs[0].exe = '/c/otelcol-0.165.0/otelcol-contrib' }, /^the one program is \/c\/otelcol/],
    ['another file', f => { f.args[2] = '/w/data/conf-alloy/forward.alloy' }, /not run \/w\/data\/conf-alloy\/alone\.alloy$/],
    ['profiling on', f => { f.args = f.args.filter(a => a !== ALONE_FLAGS[0]) }, /^alloy was started without --server\.http\.enable-pprof=false: /],
    ['the bundle on', f => { f.args = f.args.filter(a => a !== ALONE_FLAGS[1]) }, /^alloy was started without --server\.http\.disable-support-bundle: /],
    ['a second file rendered', f => { f.conf = [ALONE_FILE, 'forward.alloy'] }, /^the rendered folder holds alone\.alloy, forward\.alloy, not alone\.alloy alone$/],
    ['a store folder', f => { f.entries = [...f.entries, 'prometheus'] }, /^the data folder holds prometheus with the stores off$/],
    ['the file names a store', f => { f.text = stores }, /^alone\.alloy names a store: SKYGGN_GRAFANA_PROMETHEUS_$/],
    ['the environment names a store', f => { f.env.SKYGGN_GRAFANA_LOKI_PORT = '36100' }, /^alloy's environment names a store: SKYGGN_GRAFANA_LOKI_PORT$/],
    ['the machine scrape on, machine not shared', f => { f.env.SKYGGN_GRAFANA_MACHINE = 'on' }, /SKYGGN_GRAFANA_MACHINE=on, not off, with machine not shared$/],
    ['the machine scrape off, machine shared', f => { f.machine = true }, /SKYGGN_GRAFANA_MACHINE=off, not on, with machine shared$/],
    ['a store port listens', f => { f.busy = ['prometheus 42090'] }, /^a store's port listens with the stores off: prometheus 42090$/],
    ['no socket read', f => { f.sockets = { count: 0, wrong: [] } }, /sockets could not be read/],
    ['a socket off loopback', f => { f.sockets = { count: 3, wrong: ['every interface:37318 (listening)'] } }, /not on loopback: every interface:37318/],
    ['a profile served', f => { f.profiles[1] = pageOf('/debug/pprof/heap', 200, Buffer.from([0x1f, 0x8b])) }, /^alloy serves a profile: \/debug\/pprof\/heap answers 200/],
    ['the bundle served', f => { f.support = pageOf(SUPPORT_PATH, 200, 'PK') }, /^alloy's support bundle is not refused: /],
    ['status --json not alone', f => { f.doc.stores = undefined }, /^status --json says stores/],
    ['another queue', f => { f.queue = '/w/data/alloy/queue-ffffffffffff'; f.doc.forward.where = f.queue }, /queues in \/w\/data\/alloy\/queue-ffffffffffff, not \/w\/data\/alloy\/queue-0a1b2c3d4e5f, the queue --to has/],
    ['no queue handed', f => { f.queue = ''; f.doc.forward.where = '' }, /queues in no folder/],
    ['the queue not on disk', f => { f.queueHere = false }, /is not on disk$/],
  ]) {
    const f = aloneFacts()
    change(f)
    assert.match(aloneRunWrong(f), words, why)
  }
})

test('what is posted to Alloy alone\'s door: as tools,agents,requests,sessions,usage with label desk carries it, it passes; an identity value under any key is found', () => {
  const kept = aloneCapture(WORD, AT)
  const docs = kept.map(k => [k.path, JSON.parse(k.body.toString('utf8'))])
  const captured = capturedBodies(kept)
  // each kind of record and field the judges need, a record of every group among them, and identity on every part
  assert.deepEqual(captureLacks(captured), [])
  assert.deepEqual(kept.map(k => k.headers), kept.map(() => ({ 'content-type': 'application/json' })))
  for (const [, v] of IDENTITY_ATTRS) assert.ok(identityValuesAt(captured).some(w => w.startsWith(`${v} in `)), v)
  const bodies = remoteOf(docs, FIVE_LIST, { label: 'desk' })
  assert.equal(judgeAs(bodies, FIVE_LITERAL[0], { label: 'desk', captured }), '')
  assert.deepEqual(identityValuesAt(bodies), [])
  // an identity value let through under a key of its own is found by its value
  const leaked = remoteOf(docs, FIVE_LIST, { label: 'desk', change: (signal, json) => { if (signal === 'logs') itemsOf(signal, json)[0].x.attributes.push(kvj('note', IDENTITY_ATTRS[0][1])) } })
  assert.match(identityValuesAt(leaked)[0], new RegExp(`^${IDENTITY_ATTRS[0][1].replaceAll('.', '\\.')} in logs `))
  // without the label, the judge names it
  assert.notEqual(judgeAs(remoteOf(docs, FIVE_LIST), FIVE_LITERAL[0], { label: 'desk', captured }), '')
})

test('the token is looked for by name in every place given, plain and as the Basic header carries it', () => {
  const b64 = Buffer.from('424242:t0k').toString('base64')
  assert.deepEqual(heldIn({ a: 'x t0k y', b: `Basic ${b64}`, c: 'nothing' }, ['t0k', b64]), ['a', 'b'])
  assert.deepEqual(heldIn({ a: 'x' }, ['', undefined]), [])
})

test('Alloy alone in the check: --alone asks no claude and needs Alloy alone in the cache; the whole check runs it after down and reset, presence before absence', () => {
  const source = readFileSync(join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), 'utf8')
  assert.match(source, /^const noClaude = ALONE_ONLY \? '' : toolsMissing\(\)\nif \(!ALONE_ONLY\) ENGINE_VERSION = /m)
  assert.equal(source.split("spawnSync(CLAUDE, ['--version']").length - 1, 1)
  assert.match(source, /^const absent = \[\.\.\.\(ALONE_ONLY \? \[\] : VERSIONS\), ALLOY\]\.filter\(/m)
  // --alone ends before up --alloy; the whole check runs alone once down and reset passed
  assert.ok(source.indexOf('  await aloneProofs()\n  finish(leftOut(verdict(proofs)))\n}') < source.indexOf("const up = command('up', '--alloy')"))
  const after = source.indexOf("if (proofs['down and reset']?.status === 'passed') {")
  assert.ok(after > source.indexOf("at = 'down and reset'") && after < source.lastIndexOf('finish(leftOut(verdict(proofs)))'))
  // the start alone is the person's: stores off, the stand-in, the user, the token's file, the list, the label
  assert.equal(source.split("command('start', '--stores', 'off', '--to', to, '--user', user, '--token-file', tokenFile, '--share', typed, '--label', label, '--yes')").length - 1, 1)
  // presence at the stand-in before the judge and the identity values
  const sends = source.slice(source.indexOf("at = 'alone sends'"), source.indexOf("at = 'the token alone'"))
  const presence = sends.indexOf("await until(async () => (recordsMissing(sinceAt(from), keptB, wantAlone, contract).length ? 'not yet' : ''), 60000)")
  assert.ok(presence > 0 && presence < sends.indexOf('const values = identityValuesAt(got)') && presence < sends.indexOf('listJudged(got,'))
  // how the impure part is wired into the verdicts: an identity value fails alone sends; Alloy's
  // own environment is what the store variables are judged in; the token is looked for plain and as
  // the Basic header carries it; too few pages read is a failure, not a pass
  assert.match(source, /: listJudged\(got, \{[^}]*\}\) \|\| \(values\.length \? `an identity value reached the remote/)
  assert.match(source, /programs, pid, alloy, args, file, env: vars, machine: list\.includes\('machine'\)/)
  assert.match(source, /heldIn\(places, \[token, Buffer\.from\(`\$\{user\}:\$\{token\}`\)\.toString\('base64'\)\]\)/)
  assert.match(source, /if \(unread \|\| pages < 5\)/)
  // the stores-on queue for the same address, user and list is kept as the lists' proof runs it
  assert.match(source, /if \(typed === FIVE_LITERAL\[0\]\) fiveQueue = envOf\(procText\(collectorPid\(\), 'environ'\)\)\.SKYGGN_GRAFANA_FORWARD_QUEUE_DIR/)
})

test('the check with --alone, Alloy not in the cache: skipped naming Alloy alone, its record apart from the whole check\'s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-alloy-check-'))
  try {
    const cache = join(dir, 'cache')
    mkdirSync(cache)
    const env = callerEnv({ SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: '13000' })
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'grafana-alloy-check.mjs'), '--alone', join(dir, 'out')], { env, encoding: 'utf8', timeout: 30000 })
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
    assert.deepEqual(readdirSync(join(dir, 'out')), ['grafana-alloy-alone.json'])
    const got = JSON.parse(readFileSync(join(dir, 'out', 'grafana-alloy-alone.json'), 'utf8'))
    assert.equal(got.status, 'skipped')
    assert.match(got.why, /^alloy-1\.22\.0 not in /)
    assert.match(r.stdout, /^grafana alloy check --alone: skipped: alloy-1\.22\.0 not in /m)
    assert.deepEqual(readdirSync(cache), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
