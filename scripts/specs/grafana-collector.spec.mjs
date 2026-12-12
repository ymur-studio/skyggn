// Alloy as the collector: --alloy and --plain, Alloy's download, the order the collector starts
// in, every refusal of --to, an unattended start, the token kept to its file, what status says of the
// forwarding, and --plain from forwarding. Forwarding under Docker, the lists of groups, their queues
// and share are in grafana.spec.mjs. The fakes are in grafana-fakes.mjs; nothing here reaches the
// network.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { ALLOY, SERVICES, queueName } from '../lib/grafana.mjs'
import { CLI, callerEnv, fakeCache, endAll as killAll, pause, quietOffset } from './fakes.mjs'
import {
  scratch, NO_CONFIG, zipOf, startAs, binOf, cliAsync, COMPOSE, lines, servedStack, COMPOSE_ALLOY, alloyCase, procText, pidOf, exeOf, stopServed,
  REFUSED_METRICS, envOf, fileOfAnother, NO_FILE_OF_ANOTHER,
} from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The command in these specs never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
// Nor does it read a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- Alloy as the collector, and forwarding a copy to a remote ---

// every process of a group: its leader and what it started
const groupOf = pid => readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => {
  try { return readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[3] === String(pid) } catch { return false }
})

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

test('a token file of another owner is refused in one line before anything starts or is written', { skip: NO_FILE_OF_ANOTHER }, async () => {
  const c = await alloyCase('ok')
  try {
    const { file, uid } = fileOfAnother()
    const r = await cliAsync(['start', '--to', 'https://otlp.example.test/otlp', '--user', '1', '--share', 'usage,sessions', '--token-file', file, '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `${file} is not yours (owner uid ${uid}): put the token in a file of your own, then run this again`)
    assert.equal(r.out, '')
    assert.equal(c.docker.log(), '')
    assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_DATA) && !existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(c.file))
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
