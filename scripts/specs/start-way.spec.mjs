// start remembers the way it ran the stack (`way` in the config file, natively or under Docker), and
// a bare start brings back that same stack and its data: the way given, then the way remembered,
// then where the data is, then Docker when it answers, then the native stack; with no way
// remembered and no native data, a docker command that does not answer stops it, naming --native.
// Each run here is the command itself, on a clean environment, with a made-up docker and a cache of
// programs that serve in the stack's place; Docker's verdict and the --docker and --native flags run on
// the start case of grafana-fakes.mjs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { release, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { alloyOf, DATA_MARK, SYSTEMS, intelNeeds, downloadOf, mb, runsNatively, versionsOf, dockerFix, dockerLink, dockerStopped, dockerVerdict, gb, nativeDataIn, readSaved, startWay, wayNeedsVolumes } from '../lib/grafana.mjs'
import { CLI, callerEnv, cleanEnv, cli, endAll, fakeCache, freeOffset, inGroup, servedStack, stackPids, strangerStack, stubDocker } from './fakes.mjs'
import { COMPOSE, asMac, cliAsync, exeOf, pidOf, running, startCase } from './grafana-fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()
const VERSIONS = versionsOf()
const DOWNLOAD = downloadOf()

// The command never reads this machine's Claude Code managed settings: a path no file can be at (under
// a file), which every command run with the caller's environment inherits.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

const lines = text => text.trim().split('\n')
const savedOf = env => (existsSync(env.SKYGGN_GRAFANA_CONFIG) ? JSON.parse(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8')) : {})

// A scratch folder with a docker of the given kind, a cache of serving programs, free ports and a
// settings file; `arch` runs the command as if on Linux of that arch, outside WSL (`wsl` runs it as in
// WSL), with that system's builds in the cache: NOWHERE where the native stack cannot run, arm64 where
// it runs with other builds than x86_64's; `ubuntu` as on this machine's Linux outside WSL;
// `cache: false` leaves the cache empty, so a native start would begin with its download. `mac`: as on a
// Mac with Apple silicon (asMac, its cache of the Mac's programs), or `'intel'` as on an Intel Mac, where
// sysctl says `translated` ('1' for an Intel Node on Apple silicon, else '0'). On a Mac with Apple
// silicon, `intel` runs a command from an Intel Node there instead (`translated` as above), beside what
// the arm64 one (`run`) started.
async function wayCase(docker, { arch, wsl = false, ubuntu = false, cache = true, mac, translated = '0' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-start-way-spec-'))
  const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: await freeOffset() })
  const stub = stubDocker(dir, docker, env.PATH)
  if (mac === true) {
    const m = asMac(dir)
    Object.assign(env, { SKYGGN_GRAFANA_CACHE: m.cache, NODE_OPTIONS: m.NODE_OPTIONS })
  } else if (cache) fakeCache(dir, { system: arch && `linux-${arch}` })
  const served = servedStack(dir)
  const as = join(dir, 'arch.mjs')
  writeFileSync(as, `import os from 'node:os'
import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
${arch ? `Object.defineProperty(process, 'arch', { value: '${arch}' })` : ''}
${mac === 'intel' ? `Object.defineProperty(process, 'platform', { value: 'darwin' })
Object.defineProperty(process, 'arch', { value: 'x64' })
const real = cp.spawnSync
cp.spawnSync = (file, ...rest) => (file === '/usr/sbin/sysctl' ? { pid: 1, status: 0, signal: null, stdout: ${JSON.stringify(`${translated}
`)}, stderr: '', output: [] } : real(file, ...rest))` : ''}
os.release = () => ${JSON.stringify(wsl ? '5.15.0-made-up-microsoft-standard-WSL2' : '6.8.0-made-up-generic')}
syncBuiltinESMExports()
`)
  const node = arch || ubuntu || mac === 'intel' ? ['--import', pathToFileURL(as).href] : []
  const settings = join(dir, 's.json')
  const x64 = join(dir, 'x64.mjs')
  // sysctl as the command asks it (spawnSync) and as doctor does (spawn)
  writeFileSync(x64, `import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
Object.defineProperty(process, 'arch', { value: 'x64' })
const real = cp.spawnSync
cp.spawnSync = (file, ...rest) => (file === '/usr/sbin/sysctl' ? { pid: 1, status: 0, signal: null, stdout: ${JSON.stringify(`${translated}
`)}, stderr: '', output: [] } : real(file, ...rest))
const spawn = cp.spawn
cp.spawn = (file, args, opts) => (file === '/usr/sbin/sysctl'
  ? spawn(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', ${JSON.stringify(`${translated}
`)}], { ...opts, env: { PATH: process.env.PATH } })
  : spawn(file, args, opts))
syncBuiltinESMExports()
`)
  const intelEnv = { ...env, NODE_OPTIONS: `${env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(x64).href}`.trim() }
  return {
    dir, env, docker: stub, settings,
    start: (...flags) => served.run(['start', '--yes', ...flags, '--settings', settings], env, node),
    run: args => served.run(args, env, node),
    intel: args => served.run(args, intelEnv, node),
    remember: saved => writeFileSync(env.SKYGGN_GRAFANA_CONFIG, JSON.stringify(saved)),
    done: () => {
      stub.stop()
      endAll(stackPids(env.SKYGGN_GRAFANA_DATA))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
const upUnderDocker = log => /\bup -d\b/.test(log)
// A Linux arch with no entry in SYSTEMS: where the native stack cannot run.
const NOWHERE = 'riscv64'
test('the systems these cases fake: arm64 runs the native stack, NOWHERE does not', () => {
  assert.equal(runsNatively({ platform: 'linux', arch: 'arm64' }), true)
  assert.equal(runsNatively({ platform: 'linux', arch: NOWHERE }), false)
})

// --- the way, judged: one row per input ---

const OK = { ok: true }
const DOWN = { ok: false }
const ABSENT = { ok: false, kind: 'absent' }
const REFUSED = { ok: false, kind: 'refused' }
const NOCOMPOSE = { ok: false, kind: 'nocompose' }
// a docker command that is a link to a path that is not there
const STOPPED = { ok: false, kind: 'stopped' }
// Where start stops with no way remembered and no native data: a docker command that does not answer
const DOWN_STOP = { way: null, by: 'docker down', stop: 'docker' }
// A verdict that must not be read: Docker is not asked where the answer does not turn on it.
const UNASKED = { get ok() { throw new Error('Docker was asked') } }
const WAYS = [
  // [what, facts, { way, by, stop? }]
  ['--native where it runs', { native: true, nativeHere: true, saved: 'docker', verdict: UNASKED }, { way: 'native', by: 'flag' }],
  ['--native where it cannot run', { native: true, nativeHere: false, verdict: UNASKED }, { way: 'native', by: 'flag', stop: 'native-only' }],
  ['--docker, Docker answering', { docker: true, nativeHere: true, saved: 'native', nativeData: true, verdict: OK }, { way: 'docker', by: 'flag' }],
  ['--docker, Docker not answering', { docker: true, nativeHere: true, verdict: DOWN }, { way: 'docker', by: 'flag', stop: 'docker' }],
  ['a native stack partly up, docker remembered', { ours: 2, saved: 'docker', nativeHere: true, verdict: UNASKED }, { way: 'native', by: 'partly up' }],
  ['docker remembered, Docker answering', { saved: 'docker', nativeHere: true, nativeData: true, verdict: OK }, { way: 'docker', by: 'saved' }],
  ['docker remembered, Docker not answering', { saved: 'docker', nativeHere: true, verdict: DOWN }, { way: 'docker', by: 'saved', stop: 'docker' }],
  ['native remembered where it runs', { saved: 'native', nativeHere: true, volumes: true, verdict: UNASKED }, { way: 'native', by: 'saved' }],
  ['native remembered where it cannot run, Docker answering', { saved: 'native', nativeHere: false, verdict: OK }, { way: 'docker', by: 'docker answers' }],
  ['native remembered where it cannot run, no Docker', { saved: 'native', nativeHere: false, verdict: DOWN }, { way: 'docker', by: 'no docker', stop: 'none' }],
  ['none remembered: native data and this command\'s volumes', { nativeHere: true, nativeData: true, volumes: true, verdict: OK }, { way: null, by: 'data', stop: 'both' }],
  ['none remembered: native data, Docker answering', { nativeHere: true, nativeData: true, volumes: false, verdict: OK }, { way: 'native', by: 'data' }],
  ['none remembered: native data, Docker not answering', { nativeHere: true, nativeData: true, verdict: DOWN }, { way: 'native', by: 'data' }],
  ['none remembered: native data where it cannot run', { nativeHere: false, nativeData: true, verdict: OK }, { way: 'docker', by: 'docker answers' }],
  ['none remembered: this command\'s volumes, Docker answering', { nativeHere: true, volumes: true, verdict: OK }, { way: 'docker', by: 'data' }],
  // with no way remembered and no native data, a docker command that does not answer stops start,
  // whatever else the data folder holds: a cache alone, a config file, the export keys, pid files
  // beside empty stores, the graphics card's pid file, a store's data without the mark, the mark
  // alone, Alloy's config
  ['none remembered, no native data: its daemon does not answer', { nativeHere: true, verdict: DOWN }, DOWN_STOP],
  ['none remembered, no native data: Docker refuses this shell', { nativeHere: true, verdict: REFUSED }, DOWN_STOP],
  ['none remembered, no native data: docker compose does not answer', { nativeHere: true, verdict: NOCOMPOSE }, DOWN_STOP],
  ['none remembered, no native data: this command\'s volumes, which Docker cannot be asked for', { nativeHere: true, verdict: DOWN }, DOWN_STOP],
  // a docker command that is a link to a path that is not there is a docker command that does not answer
  ['none remembered, no native data: the docker command a link to a path that is not there', { nativeHere: true, verdict: STOPPED }, DOWN_STOP],
  ['none remembered: native data, the docker command a link to a path that is not there', { nativeHere: true, nativeData: true, verdict: STOPPED }, { way: 'native', by: 'data' }],
  ['docker remembered, the docker command a link to a path that is not there', { saved: 'docker', nativeHere: true, verdict: STOPPED }, { way: 'docker', by: 'saved', stop: 'docker' }],
  ['no native stack here, the docker command a link to a path that is not there', { nativeHere: false, verdict: STOPPED }, { way: 'docker', by: 'no docker', stop: 'none' }],
  // no docker command at all: the native stack, whatever the data folder holds
  ['none remembered, no docker command', { nativeHere: true, verdict: ABSENT }, { way: 'native', by: 'no docker' }],
  ['none remembered, no docker command, no native stack', { nativeHere: false, verdict: ABSENT }, { way: 'docker', by: 'no docker', stop: 'none' }],
  ['a fresh machine, or a store\'s data without the mark, Docker answering', { nativeHere: true, verdict: OK }, { way: 'docker', by: 'docker answers' }],
  // where the native stack cannot run, no Docker stops start on its own kind, naming what gets Docker answering
  ['no native stack here, Docker not answering (macOS, or Linux of another arch)', { nativeHere: false, verdict: DOWN }, { way: 'docker', by: 'no docker', stop: 'none' }],
  ['no native stack here, Docker refusing this shell', { nativeHere: false, verdict: REFUSED }, { way: 'docker', by: 'no docker', stop: 'none' }],
]
test('the way start takes: a flag, a native stack partly up, the way remembered, where the data is, a docker command that does not answer stopping it, then Docker when it answers', () => {
  for (const [what, f, want] of WAYS) assert.deepEqual(startWay({ ours: 0, ...f }), want, what)
})

// A kernel release a spec or a test gives (the WSL one names microsoft) is a made-up one, marked so,
// never one copied from a machine.
const RELEASE = /\b\d+\.\d+\.\d+(?:\.\d+)?-[\w.+-]*(?:microsoft|generic)[\w.+-]*/gi
const releasesUnmarked = text => (text.match(RELEASE) ?? []).filter(r => !/made-up/.test(r))
test('every kernel release in the specs and tests is visibly made up', () => {
  const root = join(dirname(new URL(import.meta.url).pathname), '..', '..')
  const walk = d => readdirSync(join(root, d), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
  const files = [...walk('scripts/specs'), ...walk('tests')].filter(f => /\.(mjs|ts|tsx|json)$/.test(f))
  assert.deepEqual(files.flatMap(f => releasesUnmarked(readFileSync(join(root, f), 'utf8')).map(r => `${f}: ${r}`)), [])
  // in-test plants: a WSL release and a plain one as a machine gives them; the valid forms
  // (each split in two here, so this file holds none whole)
  const [wsl, capital, plain] = ['9.9.9.9-' + 'microsoft-standard-WSL2', '9.9.9-' + 'Microsoft-standard-WSL2', '9.9.9-31-' + 'generic']
  assert.deepEqual(releasesUnmarked(`os.release = () => '${wsl}'`), [wsl])
  assert.deepEqual(releasesUnmarked(`{ release: '${capital}' }`), [capital])
  assert.deepEqual(releasesUnmarked(`'${plain}'`), [plain])
  assert.deepEqual(releasesUnmarked("'5.15.0-made-up-microsoft-standard-WSL2' '6.8.0-made-up-generic' /microsoft/i"), [])
})

test('the volumes are worth asking for only beside native data, with Docker answering and nothing before deciding', () => {
  const base = { nativeHere: true, nativeData: true, verdict: OK, ours: 0 }
  assert.equal(wayNeedsVolumes(base), true)
  for (const [what, f] of [['no native data', { nativeData: false }], ['Docker not answering', { verdict: DOWN }], ['a way remembered', { saved: 'native' }],
    ['a flag', { docker: true }], ['a stack partly up', { ours: 1 }], ['no native stack here', { nativeHere: false }]]) {
    assert.equal(wayNeedsVolumes({ ...base, ...f }), false, what)
  }
})

test('native data is a store folder that holds something', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-start-way-spec-'))
  try {
    assert.equal(nativeDataIn(join(dir, 'none')), false)
    for (const s of ['prometheus', 'loki', 'tempo', 'run', 'grafana']) mkdirSync(join(dir, s))
    writeFileSync(join(dir, 'run', 'loki.pid'), '1')
    writeFileSync(join(dir, 'grafana', 'grafana.db'), '')
    assert.equal(nativeDataIn(dir), false)
    writeFileSync(join(dir, 'tempo', 'made-up-block'), '')
    // without the mark the folder is not this stack's
    assert.equal(nativeDataIn(dir), false)
    writeFileSync(join(dir, DATA_MARK), '')
    assert.equal(nativeDataIn(dir), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the way, as start takes it ---

// What a data folder may hold with no native data in it, each one of the made-up worlds the stop
// below was judged on: what a first start that failed at its download leaves (the cache, a config
// file), the export keys, what the native stack leaves with its stores empty, the graphics card's
// pid file, a store's data without the stack's mark (a stranger's), the mark alone, Alloy's config,
// and this command's volumes, which a Docker that does not answer cannot be asked for.
const SVC = ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana']
const put = (c, path, text = '') => {
  mkdirSync(dirname(join(c.env.SKYGGN_GRAFANA_DATA, path)), { recursive: true })
  writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, path), text)
}
const TRACES = [
  ['a cache alone', () => {}],
  ['a config file', c => c.remember({ keepDays: 30 })],
  ['the export keys', async c => assert.equal((await c.run(['on', '--settings', c.settings])).code, 0)],
  ['the native services\' pid files, the stores empty', c => {
    put(c, DATA_MARK, 'skyggn grafana stack data\n')
    for (const s of ['prometheus', 'loki', 'tempo']) mkdirSync(join(c.env.SKYGGN_GRAFANA_DATA, s), { recursive: true })
    for (const s of SVC) put(c, `run/${s}.pid`, '999999999\n')
  }],
  ['the graphics card\'s pid file', c => put(c, 'run/gpu.pid', '999999999\n')],
  ['a store\'s data without the mark', c => put(c, 'loki/made-up-chunk', 'x')],
  ['the mark alone', c => put(c, DATA_MARK, 'skyggn grafana stack data\n')],
  ['the mark and Alloy\'s config', c => { put(c, DATA_MARK, 'skyggn grafana stack data\n'); put(c, 'conf-alloy/config.alloy') }],
  ['this command\'s volumes', c => writeFileSync(join(c.dir, 'docker.pids.volumes'), 'skyggn-grafana_loki\n')],
]
const KINDS = { nodaemon: ['nodaemon', 'Docker\'s daemon does not answer'], refuse: ['refused', 'Docker refuses this shell'], nocompose: ['nocompose', 'no docker compose here'] }

test('nothing remembered, no native data, and a docker command that does not answer: start stops, naming what gets Docker answering and start --native, whatever else the data folder holds', { timeout: 180_000 }, async () => {
  const cases = [
    ...TRACES.map(([what, make]) => ['nodaemon', {}, what, make]),
    ['refuse', {}, ...TRACES[0]], ['nocompose', {}, ...TRACES[5]],
    // on Linux outside WSL, the fix is Docker's own service
    ['nodaemon', { ubuntu: true }, ...TRACES[3]],
  ]
  for (const [mode, system, what, make] of cases) {
    const c = await wayCase(mode, system)
    try {
      await make(c)
      const saved = savedOf(c.env)
      const r = await c.start()
      const [kind, why] = KINDS[mode]
      const fix = dockerFix(kind, { platform: 'linux', wsl: !system.ubuntu && (/microsoft/i.test(release()) || Boolean(c.env.WSL_DISTRO_NAME)) })
      assert.equal(r.code, 1, `${mode} ${what}: ${r.out}`)
      assert.equal(r.err.trim(), `${why}: ${fix} and run this again, or start --native to run the stack natively (which is then remembered)`, `${mode} ${what}`)
      assert.doesNotMatch(r.out, /starting the stack/, `${mode} ${what}`)
      assert.equal(upUnderDocker(c.docker.log()), false, `${mode} ${what}`)
      assert.deepEqual(savedOf(c.env), saved, `${mode} ${what}`)
    } finally {
      c.done()
    }
  }
  // the line's other way: start --native starts the stack natively and remembers it
  const n = await wayCase('nodaemon')
  try {
    const r = await n.start('--native')
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'starting the stack natively')
    assert.equal(savedOf(n.env).way, 'native')
    const again = await n.run(['down'])
    assert.equal(again.code, 0)
    assert.equal(lines((await n.start()).out)[0], 'starting the stack natively')
  } finally {
    n.done()
  }
})

test('a docker on the PATH that is a link to a path that is not there is a docker command that does not answer, by the system\'s words; a link that resolves is run, and no docker at all is none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-start-way-spec-'))
  try {
    const [gone, plain, link, none] = ['gone', 'plain', 'link', 'none'].map(d => join(dir, d))
    for (const d of [gone, plain, link, none]) mkdirSync(d)
    symlinkSync(join(dir, 'made-up-docker-desktop', 'docker'), join(gone, 'docker'))
    writeFileSync(join(plain, 'docker'), '')
    symlinkSync(join(plain, 'docker'), join(link, 'docker'))
    assert.deepEqual(dockerLink([none, gone].join(':')), { path: join(gone, 'docker') })
    // the first docker on the PATH is the one judged: a plain file, or a link that resolves, ends the search
    assert.equal(dockerLink([plain, gone].join(':')), null)
    assert.equal(dockerLink([link, gone].join(':')), null)
    assert.equal(dockerLink(none), null)
    assert.equal(dockerLink(undefined), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const enoent = { error: Object.assign(new Error('spawnSync docker ENOENT'), { code: 'ENOENT' }) }
  const link = { path: '/made-up/bin/docker' }
  const wsl = dockerVerdict(enoent, undefined, { link, platform: 'linux', wsl: true })
  assert.deepEqual(wsl, { kind: 'stopped', why: 'Docker Desktop is not running (the docker command is a link to a path that is not there)', line: 'Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop, then run this again' })
  assert.equal(dockerVerdict(enoent, undefined, { link, platform: 'darwin' }).why, dockerStopped({ platform: 'darwin' }))
  // on macOS and on Linux outside Windows the link itself is what is seen, and the step is to repair
  // or reinstall Docker: only in WSL is it Docker Desktop not running
  assert.deepEqual(dockerVerdict(enoent, undefined, { link, platform: 'darwin', wsl: false }), { kind: 'stopped', why: 'the docker command is a link to a path that is not there', line: 'the docker command is a link to a path that is not there: repair or reinstall Docker Desktop, then run this again' })
  assert.equal(dockerVerdict(enoent, undefined, { link, platform: 'linux', wsl: false }).line, 'the docker command is a link to a path that is not there: repair or reinstall Docker, then run this again')
  assert.equal(dockerVerdict(enoent, undefined, { link: null, platform: 'linux', wsl: true }).kind, 'absent')
  assert.equal(dockerVerdict(enoent).kind, 'absent')
  for (const [system, why, fix] of [
    [{ platform: 'linux', wsl: true }, 'Docker Desktop is not running (the docker command is a link to a path that is not there)', 'start Docker Desktop'],
    [{ platform: 'darwin', wsl: false }, 'the docker command is a link to a path that is not there', 'repair or reinstall Docker Desktop'],
    [{ platform: 'darwin', wsl: true }, 'the docker command is a link to a path that is not there', 'repair or reinstall Docker Desktop'],
    [{ platform: 'win32' }, 'the docker command is a link to a path that is not there', 'repair or reinstall Docker Desktop'],
    [{ platform: 'linux', wsl: false }, 'the docker command is a link to a path that is not there', 'repair or reinstall Docker'],
    [{ platform: 'linux' }, 'the docker command is a link to a path that is not there', 'repair or reinstall Docker'],
  ]) {
    assert.deepEqual([dockerStopped(system), dockerFix('stopped', system)], [why, fix], JSON.stringify(system))
    if (!system.wsl || system.platform !== 'linux') assert.doesNotMatch(`${dockerStopped(system)}: ${dockerFix('stopped', system)}`, /not running|start Docker/, JSON.stringify(system))
  }
})

test('nothing remembered, no native data, and a docker that is a link to a path that is not there: start stops, downloads nothing and keeps no way, and in WSL names Docker Desktop whatever this machine is; a link that resolves to a docker whose daemon does not answer stops it as before', { timeout: 180_000 }, async () => {
  const system = { platform: 'linux', wsl: /microsoft/i.test(release()) }
  const files = d => { try { return readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)])) } catch { return [] } }
  for (const [what, make] of [TRACES[0], TRACES[1]]) {
    const c = await wayCase('dangling', { cache: false })
    try {
      await make(c)
      const saved = savedOf(c.env)
      const r = await c.start()
      assert.equal(r.code, 1, `${what}: ${r.out}${r.err}`)
      assert.equal(r.err.trim(), `${dockerStopped(system)}: ${dockerFix('stopped', system)} and run this again, or start --native to run the stack natively (which is then remembered)`, what)
      assert.doesNotMatch(r.out, /starting the stack|fetching/, what)
      assert.deepEqual(files(c.env.SKYGGN_GRAFANA_CACHE), [], what)
      assert.equal(nativeDataIn(c.env.SKYGGN_GRAFANA_DATA), false, what)
      assert.deepEqual(savedOf(c.env), saved, what)
      assert.equal(savedOf(c.env).way, undefined, what)
      // --docker stops in the same words
      const d = await c.start('--docker')
      assert.equal(d.err.trim(), `${dockerStopped(system)}: ${dockerFix('stopped', system)}, then run this again`, what)
    } finally {
      c.done()
    }
  }
  // in WSL, whatever this machine is: Docker Desktop's words
  const w = await wayCase('dangling', { cache: false })
  try {
    const r = await startAs(w, ['start', '--yes', '--settings', w.settings], { wsl: true })
    assert.deepEqual([r.code, r.err.trim()], [1, 'Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop and run this again, or start --native to run the stack natively (which is then remembered)'])
  } finally {
    w.done()
  }
  const l = await wayCase('linked-nodaemon')
  try {
    const r = await l.start()
    assert.equal(r.code, 1, r.out + r.err)
    assert.equal(r.err.trim(), `Docker's daemon does not answer: ${dockerFix('nodaemon', system)} and run this again, or start --native to run the stack natively (which is then remembered)`)
    assert.match(l.docker.log(), /^compose version$/m)
    assert.equal(savedOf(l.env).way, undefined)
  } finally {
    l.done()
  }
})

test('nothing remembered and no docker command at all: start takes the native stack, whatever the data folder holds', { timeout: 120_000 }, async () => {
  for (const [what, make] of [TRACES[0], TRACES[1], TRACES[2], TRACES[3], TRACES[4], TRACES[5]]) {
    const c = await wayCase('absent')
    try {
      await make(c)
      const r = await c.start()
      assert.equal(lines(r.out)[0], 'starting the stack natively (no Docker here)', `${what}: ${r.err}${r.out}`)
      assert.doesNotMatch(r.out + r.err, /ran under Docker|start --native/, what)
      // a data folder that holds something without the stack's mark is not taken: the native up refuses
      // it, in its own words
      if (/graphics card|without the mark/.test(what)) assert.match(r.err, /does not look like this stack's data: nothing written$/m)
      else assert.deepEqual([r.code, savedOf(c.env).way], [0, 'native'], `${what}: ${r.err}`)
    } finally {
      c.done()
    }
  }
})

test('nothing remembered and the native stores holding data: start starts natively though Docker answers; with this command\'s volumes too, it stops, naming both flags', { timeout: 90_000 }, async () => {
  const c = await wayCase('ok')
  try {
    mkdirSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
    writeFileSync(join(c.env.SKYGGN_GRAFANA_DATA, DATA_MARK), 'skyggn grafana stack data\n')
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], `starting the stack natively (its data is in ${c.env.SKYGGN_GRAFANA_DATA})`)
    assert.equal(upUnderDocker(c.docker.log()), false, c.docker.log())
    assert.equal(savedOf(c.env).way, 'native')
  } finally {
    c.done()
  }
  const d = await wayCase('ok')
  try {
    mkdirSync(join(d.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, DATA_MARK), 'skyggn grafana stack data\n')
    writeFileSync(join(d.dir, 'docker.pids.volumes'), 'skyggn-grafana_loki\n')
    const r = await d.start()
    assert.equal(r.code, 1, r.out)
    assert.equal(r.err.trim(), `the stack's data is both in ${d.env.SKYGGN_GRAFANA_DATA} (natively) and in Docker's volumes (compose project skyggn-grafana): start --native or start --docker says which to start`)
    assert.equal(upUnderDocker(d.docker.log()), false)
    assert.equal(savedOf(d.env).way, undefined)
    // a flag says which
    const n = await d.start('--docker')
    assert.equal(n.code, 0, n.err + n.out)
    assert.equal(savedOf(d.env).way, 'docker')
  } finally {
    d.done()
  }
})

test('a native start remembers native, and a bare start after a stop starts natively again', { timeout: 60_000 }, async () => {
  const c = await wayCase('absent')
  try {
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'starting the stack natively (no Docker here)')
    assert.equal(savedOf(c.env).way, 'native')
    assert.equal((await c.run(['down'])).code, 0)
    const again = await c.start()
    assert.equal(again.code, 0, again.err + again.out)
    assert.equal(lines(again.out)[0], 'starting the stack natively')
    assert.equal(savedOf(c.env).way, 'native')
  } finally {
    c.done()
  }
})

test('a start under Docker remembers docker', { timeout: 60_000 }, async () => {
  const c = await wayCase('ok')
  try {
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.equal(savedOf(c.env).way, 'docker')
    // and its other keys are as they were: the way is one more key, nothing taken
    assert.deepEqual(Object.keys(readSaved(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), 'f')), ['way'])
  } finally {
    c.done()
  }
})

test('with native remembered, a bare start starts natively though Docker answers', { timeout: 60_000 }, async () => {
  const c = await wayCase('ok')
  try {
    c.remember({ keepDays: 30, way: 'native' })
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'starting the stack natively')
    assert.equal(upUnderDocker(c.docker.log()), false, c.docker.log())
    assert.deepEqual(savedOf(c.env), { keepDays: 30, way: 'native' })
  } finally {
    c.done()
  }
})

test('with docker remembered, a bare start runs Docker; one that does not answer stops it, naming --native', { timeout: 60_000 }, async () => {
  const c = await wayCase('ok')
  try {
    c.remember({ way: 'docker' })
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
  } finally {
    c.done()
  }
  for (const [mode, why] of [['absent', 'no Docker here'], ['nodaemon', 'Docker\'s daemon does not answer'], ['refuse', 'Docker refuses this shell']]) {
    const d = await wayCase(mode)
    try {
      d.remember({ way: 'docker' })
      const r = await d.start()
      assert.equal(r.code, 1, mode)
      assert.equal(r.err.trim(), `${why}, and the stack last ran under Docker: once Docker answers, run this again; start --native runs the native stack, with its own data`)
      assert.equal(existsSync(d.env.SKYGGN_GRAFANA_DATA), false, mode)
      assert.equal(savedOf(d.env).way, 'docker')
    } finally {
      d.done()
    }
  }
})

test('--docker and --native win over the way remembered, and are remembered', { timeout: 90_000 }, async () => {
  const c = await wayCase('ok')
  try {
    c.remember({ way: 'native' })
    const r = await c.start('--docker')
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.equal(savedOf(c.env).way, 'docker')
    assert.equal((await c.run(['stop', '--settings', c.settings])).code, 0)
    const n = await c.start('--native')
    assert.equal(n.code, 0, n.err + n.out)
    assert.equal(lines(n.out)[0], 'starting the stack natively')
    assert.equal(savedOf(c.env).way, 'native')
  } finally {
    c.done()
  }
})

test('with nothing remembered, start runs Docker when it answers and the native stack where there is no docker command', { timeout: 60_000 }, async () => {
  for (const [mode, first, way] of [['ok', /^starting the stack with Docker/, 'docker'], ['absent', /^starting the stack natively \(no Docker here\)$/, 'native']]) {
    const c = await wayCase(mode)
    try {
      const r = await c.start()
      assert.equal(r.code, 0, r.err + r.out)
      assert.match(lines(r.out)[0], first)
      assert.equal(savedOf(c.env).way, way)
    } finally {
      c.done()
    }
  }
})

test('native remembered where the native stack cannot run: the rule with nothing remembered', { timeout: 60_000 }, async () => {
  const c = await wayCase('ok', { arch: NOWHERE })
  try {
    c.remember({ way: 'native' })
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.equal(savedOf(c.env).way, 'docker')
  } finally {
    c.done()
  }
  const d = await wayCase('absent', { arch: NOWHERE })
  try {
    d.remember({ way: 'native' })
    const r = await d.start()
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), 'no Docker here, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: install Docker, then run this again')
  } finally {
    d.done()
  }
})

test('on Linux arm64 the native stack runs from its own builds; with Docker answering and nothing saved, start still takes Docker', { timeout: 90_000 }, async () => {
  const arm = SYSTEMS['linux-arm64']
  const c = await wayCase('absent', { arch: 'arm64' })
  try {
    const r = await c.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(savedOf(c.env).way, 'native')
    // each service runs arm64's program from the cache, never x86_64's
    for (const v of arm.programs) assert.ok(exeOf(pidOf(c.env.SKYGGN_GRAFANA_DATA, v.service)).endsWith(`/${v.id}/${v.bin}`), v.service)
  } finally {
    c.done()
  }
  const d = await wayCase('ok', { arch: 'arm64' })
  try {
    const r = await d.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.equal(savedOf(d.env).way, 'docker')
  } finally {
    d.done()
  }
})

test('where no stack can run, start\'s fix follows what Docker said and the system: install Docker, start it, or start its service', { timeout: 60_000 }, async () => {
  for (const [docker, wsl, fix] of [
    ['nodaemon', false, 'Docker\'s daemon does not answer, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: start Docker (its service), then run this again'],
    ['nocompose', false, 'no docker compose here, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: install Docker\'s compose plugin, then run this again'],
    ['refuse', false, 'Docker refuses this shell, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: log in again after joining the docker group, then run this again'],
    ['absent', true, 'no Docker here, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: install Docker, then run this again'],
    ['nodaemon', true, 'Docker\'s daemon does not answer, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: start Docker, then run this again'],
  ]) {
    const c = await wayCase(docker, { arch: NOWHERE, wsl })
    try {
      const r = await c.start()
      assert.equal(r.code, 1, `${docker} ${wsl}: ${r.out}`)
      assert.equal(r.err.trim(), fix, `${docker} ${wsl}`)
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    } finally {
      c.done()
    }
  }
})

test('a way that is neither is refused in the config file\'s own words, by start and by status', { timeout: 30_000 }, async () => {
  const c = await wayCase('absent')
  try {
    for (const bad of ['podman', 'Native', '', 1, null]) {
      c.remember({ way: bad })
      const line = `${c.env.SKYGGN_GRAFANA_CONFIG}: way must be "native" or "docker" or left out, not ${JSON.stringify(bad)}`
      for (const args of [['start', '--yes', '--settings', c.settings], ['status']]) {
        const r = await c.run(args)
        assert.deepEqual([r.code, r.err.trim()], [1, line], `${args[0]} ${JSON.stringify(bad)}`)
      }
      assert.equal(existsSync(c.env.SKYGGN_GRAFANA_DATA), false)
    }
    // both ways, and none, are read
    for (const way of ['native', 'docker', undefined]) assert.deepEqual(readSaved(JSON.stringify({ way }), 'f'), way ? { way } : {})
  } finally {
    c.done()
  }
})

test('up remembers native; a start beside a stack this command did not start remembers nothing', { timeout: 60_000 }, async () => {
  const c = await wayCase('absent')
  try {
    c.remember({ way: 'docker' })
    const r = await c.run(['up'])
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(savedOf(c.env).way, 'native')
  } finally {
    c.done()
  }
  const d = await wayCase('absent')
  const close = await strangerStack(d.env.SKYGGN_GRAFANA_OFFSET)
  try {
    const r = await d.start()
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'stack already up, not started by this command')
    assert.equal(savedOf(d.env).way, undefined)
  } finally {
    close()
    d.done()
  }
})

test('what a first start downloads comes from the pinned builds, and start --docker names the images\' size, Alloy\'s added where Alloy is the collector', { timeout: 60_000 }, async () => {
  assert.equal(DOWNLOAD.native, VERSIONS.reduce((n, v) => n + v.size, 0))
  assert.equal(DOWNLOAD.alloy, ALLOY.size)
  // each system's own figures, as a person there reads them; none where the native stack does not run
  for (const system of Object.keys(SYSTEMS)) assert.deepEqual([downloadOf(system).native, downloadOf(system).alloy], [versionsOf(system).reduce((n, v) => n + v.size, 0), alloyOf(system).size])
  assert.deepEqual([mb(downloadOf('linux-x64').native), mb(downloadOf('linux-x64').alloy)], [777, 181])
  assert.deepEqual([mb(downloadOf('linux-arm64').native), mb(downloadOf('linux-arm64').alloy)], [712, 163])
  assert.deepEqual([downloadOf('linux-riscv64').native, downloadOf('linux-riscv64').alloy], [undefined, undefined])
  // the images' figure start says, by its key words: the plain collector's images, then with Alloy's
  for (const [flags, size] of [[['--docker'], DOWNLOAD.images], [['--docker', '--alloy'], DOWNLOAD.images + DOWNLOAD.alloyImage]]) {
    const c = await wayCase('ok')
    try {
      const r = await c.start(...flags)
      const first = lines(r.out)[0]
      assert.ok(first.includes('with Docker') && first.includes('pulls its images') && first.includes(`about ${gb(size)} GB`), `${flags.join(' ')}: ${r.out}${r.err}`)
    } finally {
      c.done()
    }
  }
})

// --- Docker's verdict and the flags, as start takes them on the start case of grafana-fakes.mjs ---

const nativeFailed = /did not become ready; stopped the stack/

test('start runs the stack with Docker when Docker can be used here, on the ports the command looks for', async () => {
  const c = await startCase('ok')
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, COMPOSE_PROJECT_NAME: 'mine' })
    assert.equal(r.code, 0, r.err + r.out)
    const out = lines(r.out)
    assert.equal(out[0], 'starting the stack with Docker (the first time pulls its images, about 3.1 GB on disk)')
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

// The command run for a case of startCase as on Linux outside WSL, with `wsl` as in WSL, or with `mac`
// as on a Mac with Apple silicon, whatever this machine is: process.platform and os.release pinned by
// a loader (process.arch too on the Mac), and the caller's WSL_DISTRO_NAME left out (`distro` in its
// place). The run leads a process group of its own, killed whatever happens: past a minute the case
// fails.
async function startAs(c, args, { wsl = false, mac = false, distro } = {}) {
  const loader = join(c.dir, mac ? 'as-mac.mjs' : wsl ? 'as-wsl.mjs' : 'as-linux.mjs')
  writeFileSync(loader, `import os from 'node:os'\nimport { syncBuiltinESMExports } from 'node:module'\nObject.defineProperty(process, 'platform', { value: ${JSON.stringify(mac ? 'darwin' : 'linux')} })\n${mac ? `Object.defineProperty(process, 'arch', { value: 'arm64' })\n` : ''}os.release = () => ${JSON.stringify(mac ? '24.0.0-made-up-darwin' : wsl ? '5.15.0-made-up-microsoft-standard-WSL2' : '6.8.0-made-up-generic')}\nsyncBuiltinESMExports()\n`)
  const env = callerEnv({ ...c.env })
  delete env.WSL_DISTRO_NAME
  if (distro) env.WSL_DISTRO_NAME = distro
  const r = await inGroup(process.execPath, ['--import', pathToFileURL(loader).href, CLI, ...args], env, 60_000)
  assert.ok(!r.hung && !r.error, `${args.join(' ')}: ${r.hung ? 'no end within a minute' : r.error?.message}`)
  return r
}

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
    nodaemon: 'Docker\'s daemon does not answer: start Docker (its service), then run this again',
  }
  // in WSL, Docker's own words: it may be Docker Desktop or Docker Engine there
  const inWsl = { ...lines, nodaemon: 'Docker\'s daemon does not answer: start Docker, then run this again' }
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
  // and the command's own lines are dockerVerdict's: --docker stops with each, on Linux and in WSL
  for (const [mode, kind] of [['absent', 'absent'], ['nocompose', 'nocompose'], ['refuse', 'refused'], ['nodaemon', 'nodaemon']]) {
    const c = await startCase(mode)
    try {
      const r = await startAs(c, ['start', '--docker', '--yes', '--settings', c.file])
      assert.deepEqual([r.code, r.err.trim()], [1, lines[kind]], mode)
      const w = await startAs(c, ['start', '--docker', '--yes', '--settings', c.file], { wsl: true })
      assert.deepEqual([w.code, w.err.trim()], [1, inWsl[kind]], `${mode} in WSL`)
    } finally {
      c.done()
    }
  }
})

test('nothing remembered, no native data, and a daemon that does not answer: start stops naming Docker in WSL, by its release or WSL_DISTRO_NAME, and Docker\'s service on Linux outside WSL, whatever this machine is', { timeout: 180_000 }, async () => {
  for (const [shape, fix] of [[{ wsl: true }, 'start Docker'], [{ distro: 'Made-Up-Distro' }, 'start Docker'], [{}, 'start Docker (its service)']]) {
    const c = await startCase('nodaemon')
    const what = JSON.stringify(shape)
    try {
      const r = await startAs(c, ['start', '--yes', '--settings', c.file], shape)
      assert.deepEqual([r.code, r.err.trim()], [1, `Docker's daemon does not answer: ${fix} and run this again, or start --native to run the stack natively (which is then remembered)`], what)
      assert.doesNotMatch(r.out, /starting the stack/, what)
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/, what)
      assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_CONFIG) && !existsSync(c.file), what)
    } finally {
      c.done()
    }
  }
})

test('on a Mac with Apple silicon, --docker with no docker command or a daemon that does not answer names Docker Desktop', { timeout: 120_000 }, async () => {
  for (const [mode, line] of [
    ['absent', 'no Docker here (no docker command): install Docker Desktop, or leave out --docker'],
    ['nodaemon', 'Docker\'s daemon does not answer: start Docker Desktop, then run this again'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await startAs(c, ['start', '--docker', '--yes', '--settings', c.file], { mac: true })
      assert.deepEqual([r.code, r.err.trim(), r.out], [1, line, ''], mode)
      assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')), mode)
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
    ['nodaemon', 'Docker\'s daemon does not answer: start Docker (its service), then run this again'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await startAs(c, ['start', '--docker', '--yes', '--settings', c.file])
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
    assert.equal(lines(d.out)[0], 'starting the stack with Docker (the first time pulls its images, about 3.1 GB on disk)')
    const both = await cliAsync(['start', '--docker', '--native'], c.env)
    assert.equal(both.code, 1)
    assert.equal(both.err.trim(), '--docker and --native: choose one')
    const elsewhere = await cliAsync(['up', '--docker'], c.env)
    assert.equal(elsewhere.err.trim(), '--docker and --native are for start')
  } finally {
    c.done()
  }
})

test('where the native stack has no build, --native says it cannot run, and with no Docker so does start', async () => {
  const c = await startCase('absent')
  try {
    const arm = join(c.dir, 'arch.mjs')
    // Linux of an arch with no entry in SYSTEMS, outside WSL
    writeFileSync(arm, `import os from 'node:os'\nimport { syncBuiltinESMExports } from 'node:module'\nObject.defineProperty(process, 'arch', { value: '${NOWHERE}' })\nos.release = () => '6.8.0-made-up-generic'\nsyncBuiltinESMExports()\n`)
    const env = callerEnv({ ...c.env })
    delete env.WSL_DISTRO_NAME
    const run = args => spawnSync(process.execPath, ['--import', pathToFileURL(arm).href, CLI, ...args], { encoding: 'utf8', env })
    const n = run(['start', '--native', '--settings', c.file])
    assert.equal(n.status, 1)
    assert.equal(n.stderr.trim(), 'the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: leave out --native to use Docker')
    const a = run(['start', '--settings', c.file])
    assert.equal(a.status, 1)
    assert.equal(a.stderr.trim(), 'no Docker here, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: install Docker, then run this again')
    assert.ok(!existsSync(join(c.dir, 'data')) && !existsSync(c.file))
  } finally {
    c.done()
  }
})

// --- a Mac with Apple silicon, and an Intel Mac ---

// The way on a Mac where the native stack runs, with no way remembered: the native stack unless Docker
// answers and holds this command's volumes; a docker command that does not answer gives it by `docker
// down`, which start does not remember. A flag, a stack partly up and a way remembered come first, as
// on Linux. An Intel Mac (no native stack there) keeps Linux's rule, as WAYS has it.
const MAC_WAYS = [
  ['new: Docker answers, no volumes, no native data', { nativeHere: true, volumes: false, verdict: OK }, { way: 'native', by: 'default' }],
  ['no docker command', { nativeHere: true, verdict: ABSENT }, { way: 'native', by: 'default' }],
  ['no docker command, native data', { nativeHere: true, nativeData: true, verdict: ABSENT }, { way: 'native', by: 'default' }],
  ['Docker answers with this command\'s volumes', { nativeHere: true, volumes: true, verdict: OK }, { way: 'docker', by: 'data' }],
  ['Docker answers, native data alone', { nativeHere: true, nativeData: true, volumes: false, verdict: OK }, { way: 'native', by: 'data' }],
  ['Docker answers, native data and volumes', { nativeHere: true, nativeData: true, volumes: true, verdict: OK }, { way: null, by: 'data', stop: 'both' }],
  ...[DOWN, REFUSED, NOCOMPOSE, STOPPED].map(v => [`a docker command that does not answer (${v.kind ?? 'down'})`, { nativeHere: true, verdict: v }, { way: 'native', by: 'docker down' }]),
  ['a docker command that does not answer, native data', { nativeHere: true, nativeData: true, verdict: DOWN }, { way: 'native', by: 'docker down' }],
  ['docker remembered, Docker answering', { saved: 'docker', nativeHere: true, nativeData: true, verdict: OK }, { way: 'docker', by: 'saved' }],
  ['docker remembered, Docker not answering', { saved: 'docker', nativeHere: true, verdict: DOWN }, { way: 'docker', by: 'saved', stop: 'docker' }],
  ['native remembered', { saved: 'native', nativeHere: true, verdict: UNASKED }, { way: 'native', by: 'saved' }],
  ['--native', { native: true, nativeHere: true, verdict: UNASKED }, { way: 'native', by: 'flag' }],
  ['--docker, Docker not answering', { docker: true, nativeHere: true, verdict: DOWN }, { way: 'docker', by: 'flag', stop: 'docker' }],
  ['a native stack partly up', { ours: 2, nativeHere: true, verdict: UNASKED }, { way: 'native', by: 'partly up' }],
  // an Intel Mac: Linux's rule where the native stack cannot run
  ['an Intel Mac, Docker answering', { nativeHere: false, verdict: OK }, { way: 'docker', by: 'docker answers' }],
  ['an Intel Mac, no Docker', { nativeHere: false, verdict: ABSENT }, { way: 'docker', by: 'no docker', stop: 'none' }],
  ['an Intel Mac, Docker not answering', { nativeHere: false, verdict: DOWN }, { way: 'docker', by: 'no docker', stop: 'none' }],
]
test('on a Mac with Apple silicon the native stack is the default, Docker\'s volumes alone take start there, and a docker command that does not answer gives the native stack unremembered; Linux\'s table is WAYS, unchanged', () => {
  for (const [what, f, want] of MAC_WAYS) assert.deepEqual(startWay({ ours: 0, platform: 'darwin', ...f }), want, what)
  // the same facts on Linux are WAYS' rule: the platform alone moves them
  for (const [what, f, want] of WAYS) assert.deepEqual(startWay({ ours: 0, platform: 'linux', ...f }), want, what)
  // the volumes are asked for whenever Docker answers and nothing before decides, native data or none
  const base = { nativeHere: true, nativeData: false, verdict: OK, ours: 0, platform: 'darwin' }
  assert.equal(wayNeedsVolumes(base), true)
  assert.equal(wayNeedsVolumes({ ...base, platform: 'linux' }), false)
  for (const [what, f] of [['Docker not answering', { verdict: DOWN }], ['a way remembered', { saved: 'docker' }], ['a flag', { native: true }], ['a stack partly up', { ours: 1 }], ['an Intel Mac', { nativeHere: false }]]) {
    assert.equal(wayNeedsVolumes({ ...base, ...f }), false, what)
  }
})

// Native data as a native stack leaves it: the mark, and a store that holds something.
const nativeDataPut = env => {
  mkdirSync(join(env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
  writeFileSync(join(env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
  writeFileSync(join(env.SKYGGN_GRAFANA_DATA, DATA_MARK), 'skyggn grafana stack data\n')
}
const volumesPut = c => writeFileSync(join(c.dir, 'docker.pids.volumes'), 'skyggn-grafana_loki\n')
// start's lines but its last ones (the export keys and where Grafana is), the time a start took made N
const firstLines = (out, n = 2) => lines(out).slice(0, n).map(l => l.replace(/ in \d+ s$/, ' in N s'))

test('on a Mac with Apple silicon, a person new to skyggn: with no docker command or Docker answering, start runs the native stack and remembers it; with Docker closed it runs it, says where a stack kept in Docker is, and remembers nothing', { timeout: 180_000 }, async t => {
  for (const docker of ['absent', 'ok']) {
    const c = await wayCase(docker, { mac: true })
    try {
      const r = await c.start()
      t.diagnostic(`new, docker ${docker}: ${r.out}${r.err}`)
      assert.equal(r.code, 0, r.err + r.out)
      assert.deepEqual(firstLines(r.out), ['starting the stack natively', 'stack ready in N s'], docker)
      assert.equal(savedOf(c.env).way, 'native', docker)
      // Docker answering is asked for its volumes; no docker command is asked nothing more
      assert.equal(/volume ls/.test(c.docker.log()), docker === 'ok', c.docker.log())
      assert.equal(upUnderDocker(c.docker.log()), false)
    } finally {
      c.done()
    }
  }
  const c = await wayCase('nodaemon', { mac: true })
  try {
    const r = await c.start()
    t.diagnostic(`new, Docker closed: ${r.out}${r.err}`)
    assert.equal(r.code, 0, r.err + r.out)
    assert.deepEqual(firstLines(r.out, 3), ['Docker\'s daemon does not answer, so Docker\'s volumes were not looked at: start --docker runs a stack kept there, once Docker answers', 'starting the stack natively', 'stack ready in N s'])
    assert.equal(savedOf(c.env).way, undefined)
    assert.equal((await c.run(['down'])).code, 0)
    // with native data by now, Docker still closed: natively again, by its data, still unremembered
    nativeDataPut(c.env)
    const again = await c.start()
    t.diagnostic(`native data, Docker closed: ${again.out}${again.err}`)
    assert.deepEqual(firstLines(again.out), [`starting the stack natively (its data is in ${c.env.SKYGGN_GRAFANA_DATA})`, 'stack ready in N s'])
    assert.equal(savedOf(c.env).way, undefined)
    assert.equal((await c.run(['down'])).code, 0)
    // Docker open now, with a stack kept in its volumes: start finds both and stops
    c.docker.stop()
    c.docker = stubDocker(c.dir, 'ok', c.env.PATH)
    volumesPut(c)
    const both = await c.start()
    t.diagnostic(`native data and volumes, Docker open: ${both.out}${both.err}`)
    assert.equal(both.code, 1, both.out)
    assert.equal(both.err.trim(), `the stack's data is both in ${c.env.SKYGGN_GRAFANA_DATA} (natively) and in Docker's volumes (compose project skyggn-grafana): start --native or start --docker says which to start`)
  } finally {
    c.done()
  }
})

// Docker as another kind from here on, in the same folder
const dockerNow = (c, mode) => { c.docker.stop(); c.docker = stubDocker(c.dir, mode, c.env.PATH) }

test('on a Mac with Apple silicon, a native stack a start finds up with no way remembered is remembered only where a start from nothing would remember it: not with Docker closed or holding its volumes, whether up, partly up, or up with the export off as setup\'s step 2 runs start; with Docker open and no volumes it is', { timeout: 300_000 }, async t => {
  const gone = async pid => { for (let i = 0; i < 50 && running(pid); i++) await new Promise(r => setTimeout(r, 100)) }
  // [what, Docker at the second start, its volumes there, what comes between the starts, the way remembered after]
  for (const [what, docker, volumes, between, want] of [
    ['up, Docker closed', 'nodaemon', false, async () => {}, undefined],
    // a real partly up: tempo's whole group gone, so its port is closed
    ['partly up, Docker closed', 'nodaemon', false, async c => {
      const pid = pidOf(c.env.SKYGGN_GRAFANA_DATA, 'tempo')
      process.kill(-pid, 'SIGKILL')
      await gone(pid)
    }, undefined],
    ['up with the export off, as setup\'s step 2 runs start, Docker closed', 'nodaemon', false, async c => assert.equal((await c.run(['off', '--settings', c.settings])).code, 0), undefined],
    ['up, Docker open holding its volumes', 'ok', true, async () => {}, undefined],
    ['up, Docker open with no volumes', 'ok', false, async () => {}, 'native'],
  ]) {
    const c = await wayCase('nodaemon', { mac: true })
    try {
      const first = await c.start()
      assert.equal(first.code, 0, first.err + first.out)
      assert.equal(savedOf(c.env).way, undefined, what)
      await between(c)
      dockerNow(c, docker)
      if (volumes) volumesPut(c)
      const again = await c.start()
      t.diagnostic(`${what}: ${again.out}${again.err}saved ${JSON.stringify(savedOf(c.env))}`)
      assert.equal(again.code, 0, again.err + again.out)
      assert.equal(savedOf(c.env).way, want, what)
      if (what !== 'up, Docker closed') continue
      // the stack kept in Docker is still found: down, native data by now, Docker open with its volumes
      assert.equal((await c.run(['down'])).code, 0)
      nativeDataPut(c.env)
      dockerNow(c, 'ok')
      volumesPut(c)
      const both = await c.start()
      assert.deepEqual([both.code, both.err.trim()], [1, `the stack's data is both in ${c.env.SKYGGN_GRAFANA_DATA} (natively) and in Docker's volumes (compose project skyggn-grafana): start --native or start --docker says which to start`], both.out)
      assert.equal(upUnderDocker(c.docker.log()), false)
    } finally {
      c.done()
    }
  }
})

test('on a Mac with Apple silicon and a docker command with no compose plugin, start says that the plugin is what Docker\'s volumes wait for', { timeout: 60_000 }, async t => {
  const c = await wayCase('nocompose', { mac: true })
  try {
    const r = await c.start()
    t.diagnostic(`no compose: ${r.out}${r.err}`)
    assert.equal(r.code, 0, r.err + r.out)
    assert.deepEqual(firstLines(r.out, 2), ['no docker compose here, so Docker\'s volumes were not looked at: start --docker runs a stack kept there, once Docker\'s compose plugin is installed', 'starting the stack natively'])
  } finally {
    c.done()
  }
})

test('on a Mac with Apple silicon, a stack kept in Docker: one started by compose by hand runs under Docker while it answers; one remembered since an earlier version stays under Docker, and with Docker closed start names the native stack beside it', { timeout: 180_000 }, async t => {
  const hand = await wayCase('ok', { mac: true })
  try {
    volumesPut(hand)
    const r = await hand.start()
    t.diagnostic(`compose by hand, Docker open: ${r.out}${r.err}`)
    assert.equal(r.code, 0, r.err + r.out)
    assert.match(lines(r.out)[0], /^starting the stack with Docker/)
    assert.equal(upUnderDocker(hand.docker.log()), true)
    assert.equal(savedOf(hand.env).way, 'docker')
  } finally {
    hand.done()
  }
  for (const docker of ['ok', 'nodaemon']) {
    const c = await wayCase(docker, { mac: true })
    try {
      c.remember({ way: 'docker' })
      const r = await c.start()
      t.diagnostic(`docker remembered, docker ${docker}: ${r.out}${r.err}`)
      if (docker === 'ok') {
        assert.equal(r.code, 0, r.err + r.out)
        assert.match(lines(r.out)[0], /^starting the stack with Docker/)
        assert.equal(savedOf(c.env).way, 'docker')
      } else {
        assert.equal(r.code, 1, r.out)
        assert.equal(r.err.trim(), 'Docker\'s daemon does not answer, and the stack last ran under Docker: once Docker answers, run this again; start --native runs the native stack, with its own data')
        assert.doesNotMatch(r.out, /starting/)
      }
    } finally {
      c.done()
    }
  }
})

test('on a Mac with no docker command, the lines for programs already on the stack\'s ports name no compose: start, up and down; start offers to stop them or move the ports they take', { timeout: 120_000 }, async t => {
  const c = await wayCase('absent', { mac: true })
  const close = await strangerStack(c.env.SKYGGN_GRAFANA_OFFSET, { skip: ['grafana'] })
  try {
    const s = await c.start()
    const u = await c.run(['up'])
    const d = await c.run(['down'])
    t.diagnostic(`start: ${s.err}up: ${u.err}down: ${d.out}`)
    assert.equal(s.err.trim(), 'prometheus, loki, tempo and otelcol already answer, not started by this command, and grafana does not: stop them first, or move the stack\'s ports (SKYGGN_GRAFANA_OTLP_HTTP_PORT, SKYGGN_GRAFANA_PROMETHEUS_PORT, SKYGGN_GRAFANA_LOKI_PORT and SKYGGN_GRAFANA_TEMPO_PORT move them, SKYGGN_GRAFANA_OFFSET moves all)')
    assert.match(u.err.trim(), /^prometheus, loki, tempo and otelcol already answer on their ports, not started by this command: use them as they are \(status, sample, on and off work beside them\), or stop them first(;|$)/)
    assert.equal(d.out.trim(), 'nothing of this command\'s was running; prometheus, loki, tempo and otelcol answer on their ports, not started by it')
    for (const r of [s, u, d]) assert.doesNotMatch(r.out + r.err, /compose|Docker/)
  } finally {
    await close()
    c.done()
  }
  // one program of another's, as a Prometheus a person runs on its port
  const one = await wayCase('absent', { mac: true })
  const closeOne = await strangerStack(one.env.SKYGGN_GRAFANA_OFFSET, { skip: ['loki', 'tempo', 'otelcol', 'grafana'] })
  try {
    const s = await one.start()
    assert.equal(s.err.trim(), 'prometheus already answers, not started by this command, and loki, tempo, otelcol and grafana do not: stop it first, or move the stack\'s ports (SKYGGN_GRAFANA_PROMETHEUS_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)')
  } finally {
    await closeOne()
    one.done()
  }
  // with a docker command there, the compose part is said, as on Linux
  const o = await wayCase('ok', { mac: true })
  const closeO = await strangerStack(o.env.SKYGGN_GRAFANA_OFFSET, { skip: ['grafana'] })
  try {
    const d = await o.run(['down'])
    assert.match(d.out.trim(), /not started by it: if Docker runs them, docker compose -f .* down stops them$/)
  } finally {
    await closeO()
    o.done()
  }
})

test('an Intel Mac runs the stack under Docker as before; an Intel Node on Apple silicon says first that the arm64 one runs it natively, then goes on as there', { timeout: 120_000 }, async t => {
  const INTEL = 'this Node is built for Intel, and the arm64 one runs the stack natively (nodejs.org)'
  const NONE = 'no Docker here, and the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: install Docker Desktop, then run this again'
  const INTEL_NONE = 'this Node is built for Intel, and no Docker here: run this with the arm64 Node (nodejs.org), which runs the stack natively, or install Docker Desktop, then run this again'
  // where the command is not up (a build of the native stack wanted by another), the same line says this
  assert.equal(intelNeeds('this command'), `${INTEL}: this command needs that one`)
  for (const translated of ['0', '1']) {
    const c = await wayCase('absent', { mac: 'intel', translated })
    try {
      const r = await c.start()
      const n = await c.start('--native')
      const u = await c.run(['up'])
      t.diagnostic(`intel, translated ${translated}: start: ${r.out}${r.err}--native: ${n.out}${n.err}up: ${u.out}${u.err}`)
      // on Apple silicon one line, the arm64 Node first and Docker Desktop second; an Intel Mac's lines stay
      assert.deepEqual([r.code, r.out.trim(), r.err.trim()], [1, '', translated === '1' ? INTEL_NONE : NONE], translated)
      assert.deepEqual([n.code, n.out.trim(), n.err.trim()], [1, '', translated === '1' ? `${INTEL}: --native needs that one` : 'the native stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only: leave out --native to use Docker'], translated)
      assert.deepEqual([u.code, u.out.trim(), u.err.trim()], [1, '', translated === '1' ? `${INTEL}: up needs that one` : 'the stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only; grafana/docker-compose.yml is the other way'], translated)
      assert.equal(existsSync(c.env.SKYGGN_GRAFANA_DATA), false)
    } finally {
      c.done()
    }
    const d = await wayCase('ok', { mac: 'intel', translated })
    try {
      const r = await d.start()
      t.diagnostic(`intel, translated ${translated}, Docker open: ${r.out}${r.err}`)
      assert.equal(r.code, 0, r.err + r.out)
      assert.deepEqual(lines(r.out).slice(0, translated === '1' ? 2 : 1).map(l => l.replace(/ \(the first time.*$/, '')), [...(translated === '1' ? [INTEL] : []), 'starting the stack with Docker'])
      assert.equal(savedOf(d.env).way, 'docker')
    } finally {
      d.done()
    }
  }
})

test('an Intel Node on Apple silicon beside the native stack stops in one line, whatever the flags, and starts and saves nothing; status, down and doctor work from it and name Alloy as Alloy; an Intel Mac stops in a line too, never a TypeError', { timeout: 300_000 }, async t => {
  const INTEL = 'this Node is built for Intel, and the arm64 one runs the stack natively (nodejs.org)'
  const BESIDE = `${INTEL}: the stack here runs natively; run this with the arm64 Node`
  const ELSE = `${BESIDE}, or start --docker for another stack, under Docker`
  const show = (what, r) => t.diagnostic(`${what}: ${r.code} ${r.out}${r.err}`)
  for (const translated of ['1', '0']) {
    const c = await wayCase('ok', { mac: true, translated })
    try {
      // the native stack with Alloy, started by the arm64 Node, with a remote that is sent nothing yet
      c.remember({ collector: 'alloy', forward: { url: 'https://made-up.example/otlp', user: '135791', tokenFile: join(c.dir, 'remote.token'), share: [] } })
      const up = await c.run(['up'])
      assert.equal(up.code, 0, up.err + up.out)
      const saved = savedOf(c.env)
      const settings = ['--settings', c.settings]
      // [args, what it ends with on an Intel Node there]
      for (const [args, err] of [
        [['start', '--yes', ...settings], BESIDE],
        [['start', '--docker', '--yes', ...settings], BESIDE],
        [['start', '--native', '--yes', ...settings], BESIDE],
        [['up'], BESIDE],
        [['share', 'usage,sessions', '--yes'], BESIDE],
        [['label', 'desk'], BESIDE],
      ]) {
        const r = await c.intel(args)
        show(`translated ${translated}, ${args.slice(0, 2).join(' ')}`, r)
        assert.doesNotMatch(r.err, /Cannot read|TypeError|undefined/, args.join(' '))
        if (translated === '1') assert.deepEqual([r.code, r.err.trim()], [1, err], args.join(' '))
      }
      // an Intel Mac whose data folder holds a stack it cannot run: the line, never a TypeError
      if (translated === '0') {
        const r = await c.intel(['start', '--yes', ...settings])
        assert.deepEqual([r.code, r.err.trim()], [1, 'the stack runs on Linux (x86_64 or arm64) and macOS (Apple silicon) only; grafana/docker-compose.yml is the other way'], r.out)
        continue
      }
      assert.deepEqual(savedOf(c.env), saved)
      assert.equal(upUnderDocker(c.docker.log()), false)
      const st = await c.intel(['status'])
      const doc = await c.intel(['doctor'])
      show('status', st)
      show('doctor', doc)
      assert.match(st.out, /^alloy +up {4}/m)
      assert.doesNotMatch(st.out, /^otelcol/m)
      assert.match(doc.out, /^system +macOS on Apple silicon \(this Node is the Intel build\)$/m)
      const down = await c.intel(['down'])
      show('down', down)
      assert.equal(down.code, 0, down.err)
      assert.match(down.out, /^stopped prometheus, loki, tempo, alloy, grafana; data kept in /)
      // nothing runs now, the native way remembered: a start or up there stops, but with --docker
      nativeDataPut(c.env)
      for (const args of [['start', '--yes', ...settings], ['start', '--native', '--yes', ...settings], ['up']]) {
        const r = await c.intel(args)
        show(`native remembered, ${args.slice(0, 2).join(' ')}`, r)
        assert.deepEqual([r.code, r.err.trim()], [1, ELSE], args.join(' '))
      }
      assert.deepEqual(savedOf(c.env), saved)
      assert.equal(upUnderDocker(c.docker.log()), false)
      // alloy alone, started by the arm64 Node: the same line, though no --stores off is typed here
      writeFileSync(join(c.dir, 'remote.token'), 'glc_made_up_token_for_spec\n', { mode: 0o600 })
      c.remember({ ...saved, forward: { ...saved.forward, share: ['usage', 'sessions'] } })
      const alone = await c.run(['up', '--stores', 'off'])
      assert.equal(alone.code, 0, alone.err + alone.out)
      for (const args of [['start', '--yes', ...settings], ['start', '--docker', '--yes', ...settings], ['up']]) {
        const r = await c.intel(args)
        show(`alone, ${args.slice(0, 2).join(' ')}`, r)
        assert.deepEqual([r.code, r.err.trim()], [1, BESIDE], `alone, ${args.join(' ')}`)
      }
      assert.equal((await c.run(['down'])).code, 0)
      c.remember(saved)
      const docker = await c.intel(['start', '--docker', '--yes', ...settings])
      show('native remembered, start --docker', docker)
      assert.equal(docker.code, 0, docker.err + docker.out)
      assert.match(lines(docker.out)[0], /^starting the stack with Docker/)
    } finally {
      c.done()
    }
  }
  // nothing remembered and native data, Docker open or closed: the same, and nothing remembered after
  for (const docker of ['ok', 'nodaemon']) {
    const c = await wayCase(docker, { mac: true, translated: '1' })
    try {
      nativeDataPut(c.env)
      const r = await c.intel(['start', '--yes', '--settings', c.settings])
      show(`native data, Docker ${docker}`, r)
      assert.deepEqual([r.code, r.out.trim(), r.err.trim()], [1, '', ELSE], docker)
      assert.deepEqual(savedOf(c.env), {})
      assert.equal(upUnderDocker(c.docker.log()), false)
    } finally {
      c.done()
    }
  }
})
