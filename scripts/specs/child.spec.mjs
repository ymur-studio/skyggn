// The children doctor, setup and the snapshot script wait on (scripts/lib/child.mjs), the clean
// environment doctor's and setup's specs run in (scripts/specs/fakes.mjs), and the command as a program: its bin entry, its line ends, the
// imports it needs, the Node it runs on, its help, and Windows itself, where every command but the
// help refuses.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { CLOSE_AFTER_EXIT_MS, END_GRACE_MS, KILL_AFTER_MS, cleanGcxEnv, run } from '../lib/child.mjs'
import { gcxEnv, isSet } from '../lib/grafana-cloud.mjs'
import { WINDOWS_LINE, configDirRefusal, helpCommands } from '../lib/grafana.mjs'
import { ALLOWED_ENV, CLI, HANGS, LINKED, NO_NETWORK, binOf, cleanEnv, cliSync, endHangs, fakeClaude, fakeDocker, fakeGcx, hangProgram, quietOffset, readLogger, resolveIn } from './fakes.mjs'
import { cli, madeUp } from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-child-spec-'))
// The command never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
const pause = ms => new Promise(done => setTimeout(done, ms))
// A wait that gives up: `{ hung: true }` when the promise has not settled within `ms`.
const bounded = (promise, ms) => Promise.race([promise, pause(ms).then(() => ({ hung: true }))])
// Whether any process of the group led by `pid` is left, asked for up to a second (a killed
// process is gone once its parent has taken its end).
async function groupLeft(pid) {
  for (let i = 0; i < 20; i++) {
    try { process.kill(-pid, 0) } catch (err) { if (err.code === 'ESRCH') return false }
    await pause(50)
  }
  return true
}

// --- run ---

for (const kind of HANGS) {
  test(`run ends a child that never answers (${kind}) within its time and 2 s, and leaves nothing of its group`, { timeout: 20_000 }, async () => {
    const dir = scratch()
    try {
      const bin = binOf(dir)
      const file = hangProgram(bin, 'hang', kind)
      const t0 = Date.now()
      const r = await bounded(run(file, [], { env: cleanEnv(dir), ms: 500 }), 5000)
      assert.equal(r.hung, undefined, 'run never returned')
      const took = Date.now() - t0
      assert.ok(took < 500 + 2000, `took ${took} ms`)
      assert.ok(took >= 500, `took ${took} ms`)
      assert.equal(r.timedOut, true)
      assert.equal(r.code, null)
      assert.equal(await groupLeft(r.pid), false, 'a process of the group is left')
    } finally {
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

test('the hang that ignores SIGTERM is ended by SIGKILL, KILL_AFTER_MS after the SIGTERM', { timeout: 20_000 }, async () => {
  const dir = scratch()
  try {
    const file = hangProgram(binOf(dir), 'hang', 'trap')
    const t0 = Date.now()
    // its time is long enough for the hang to have its SIGTERM handler in place
    const r = await bounded(run(file, [], { env: cleanEnv(dir), ms: 3000 }), 3000 + KILL_AFTER_MS + 2000)
    assert.equal(r.hung, undefined, 'run never returned')
    assert.ok(Date.now() - t0 >= 3000 + KILL_AFTER_MS - 100, `${Date.now() - t0} ms`)
    assert.equal(r.signal, 'SIGKILL')
  } finally {
    endHangs(dir)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('run gives a child\'s answer, its code and its stderr, and hands it its input byte for byte', async () => {
  const dir = scratch()
  try {
    const bin = binOf(dir)
    const echo = join(bin, 'echoes')
    writeFileSync(echo, `#!${process.execPath}\nlet t = ''\nprocess.stdin.on('data', d => { t += d })\nprocess.stdin.on('end', () => { process.stdout.write(JSON.stringify([...t].map(c => c.codePointAt(0)))); console.error('to stderr'); process.exit(3) })\n`, { mode: 0o755 })
    const input = 'a line\twith a tab\nand two\n'
    const r = await run(echo, [], { env: cleanEnv(dir), input, ms: 5000 })
    assert.equal(r.code, 3)
    assert.equal(r.timedOut, false)
    assert.equal(r.error, undefined)
    assert.deepEqual(JSON.parse(r.stdout), [...input].map(c => c.codePointAt(0)))
    assert.equal(r.stderr.trim(), 'to stderr')
    // and with no input its stdin is empty, not a wait
    const none = await run(echo, [], { env: cleanEnv(dir), ms: 5000 })
    assert.deepEqual([none.code, none.stdout], [3, '[]'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a child that fails, and one that cannot start, each end at once with what went wrong', async () => {
  const dir = scratch()
  try {
    const bin = binOf(dir)
    fakeClaude(bin, { mode: 'fail' })
    const env = cleanEnv(dir)
    const t0 = Date.now()
    const failed = await run('claude', ['--version'], { env, ms: 5000 })
    assert.deepEqual([failed.code, failed.timedOut, failed.stderr.trim()], [1, false, 'claude: something went wrong'])
    const gone = await run('no-such-program', [], { env, ms: 5000 })
    assert.equal(gone.error?.code, 'ENOENT')
    assert.equal(gone.code, null)
    const plain = join(bin, 'not-runnable')
    writeFileSync(plain, '#!/bin/sh\necho no\n', { mode: 0o644 })
    chmodSync(plain, 0o644)
    const denied = await run(plain, [], { env, ms: 5000 })
    assert.equal(denied.error?.code, 'EACCES')
    assert.ok(Date.now() - t0 < 4000, `${Date.now() - t0} ms`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a child that ends but leaves its own child holding the pipe is done with its code, and what it left is ended', { timeout: 20_000 }, async () => {
  const dir = scratch()
  try {
    const bin = binOf(dir)
    const sleep = resolveIn(process.env, 'sleep') ?? '/bin/sleep'
    const leaves = join(bin, 'leaves')
    writeFileSync(leaves, `#!/bin/sh\necho $$ >> ${join(dir, 'hang.pids')}\necho done\n${sleep} 600 &\nexit 0\n`, { mode: 0o755 })
    const t0 = Date.now()
    const r = await bounded(run(leaves, [], { env: cleanEnv(dir), ms: 10_000 }), 12_000)
    assert.equal(r.hung, undefined, 'run never returned')
    assert.ok(Date.now() - t0 < CLOSE_AFTER_EXIT_MS + 1500, `${Date.now() - t0} ms`)
    assert.deepEqual([r.code, r.timedOut, r.stdout.trim()], [0, false, 'done'])
    assert.equal(await groupLeft(r.pid), false)
  } finally {
    endHangs(dir)
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- a command stopped by a signal ---

// A command in a process of its own that waits through run on one hang of each kind, holds a step
// for its end (a file it writes), and stops at a signal with stopOnSignals.
function signaled(dir) {
  const bin = binOf(dir)
  for (const kind of HANGS) hangProgram(bin, `hang-${kind}`, kind)
  const file = join(dir, 'command.mjs')
  writeFileSync(file, `import { writeFileSync } from 'node:fs'
import { atEnd, run, stopOnSignals } from ${JSON.stringify(pathToFileURL(join(ROOT, 'scripts', 'lib', 'child.mjs')).href)}
stopOnSignals(signal => 'stopped (' + signal + ')')
atEnd(() => writeFileSync(${JSON.stringify(join(dir, 'step-taken'))}, 'yes'))
for (const kind of ${JSON.stringify(HANGS)}) run(${JSON.stringify(bin)} + '/hang-' + kind, [], { ms: 600000 })
`)
  return file
}

for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`at ${signal} a command ends every group run holds, each hang's whole group, takes its steps, says one line and exits ${code}`, { timeout: 20_000 }, async () => {
    const dir = scratch()
    try {
      const file = signaled(dir)
      const child = spawn(process.execPath, [file], { cwd: dir, env: cleanEnv(dir), detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { out += d })
      const ended = new Promise(done => child.on('exit', (c, sig) => done({ code: c, signal: sig })))
      const pids = () => { try { return readFileSync(join(dir, 'hang.pids'), 'utf8').split('\n').filter(Boolean).map(Number) } catch { return [] } }
      for (const t0 = Date.now(); pids().length < HANGS.length && Date.now() - t0 < 10_000;) await pause(50)
      assert.equal(pids().length, HANGS.length, 'the hangs did not start')
      // as a terminal sends it: to the command's whole group, which holds none of the hangs
      process.kill(-child.pid, signal)
      const end = await bounded(ended, END_GRACE_MS + 3000)
      assert.equal(end.hung, undefined, `the command still runs: ${out}`)
      assert.deepEqual([end.code, out], [code, `stopped (${signal})\n`])
      assert.equal(readFileSync(join(dir, 'step-taken'), 'utf8'), 'yes')
      for (const pid of pids()) assert.equal(await groupLeft(pid), false, `the group of ${pid} is left`)
    } finally {
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

// --- gcx's environment ---

test('a gcx child gets PATH, HOME, the config folders and gcx\'s three quiet variables, its state and cache in the given folder, and nothing else', () => {
  const parent = {
    PATH: '/made/up/bin', HOME: '/made/up/home', XDG_CONFIG_HOME: '/made/up/cfg', XDG_CONFIG_DIRS: '/made/up/sys', GCX_CONFIG: '/made/up/gcx.yaml',
    GRAFANA_SERVER: 'https://made-up.example', GRAFANA_TOKEN: 'planted-token', CLAUDECODE: '1', CLAUDE_CODE_PLUGIN_DIRS: '/x', XDG_STATE_HOME: '/mine', XDG_CACHE_HOME: '/mine2',
    GCX_TELEMETRY: 'enabled', NODE_OPTIONS: '--import=/x.mjs',
  }
  assert.deepEqual(cleanGcxEnv(parent, '/made/up/tmp'), {
    PATH: '/made/up/bin', HOME: '/made/up/home', XDG_CONFIG_HOME: '/made/up/cfg', XDG_CONFIG_DIRS: '/made/up/sys', GCX_CONFIG: '/made/up/gcx.yaml',
    GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false',
    XDG_STATE_HOME: '/made/up/tmp/state', XDG_CACHE_HOME: '/made/up/tmp/cache',
  })
  // a variable the parent does not have is left out, not given empty
  assert.deepEqual(Object.keys(cleanGcxEnv({ PATH: '/p', HOME: '/h' }, '/t')).sort(),
    ['GCX_AGENT_MODE', 'GCX_NO_UPDATE_NOTIFIER', 'GCX_TELEMETRY', 'HOME', 'PATH', 'XDG_CACHE_HOME', 'XDG_STATE_HOME'])
})

test('cleanGcxEnv and cloud learn\'s gcxEnv differ in two things alone: XDG_CONFIG_DIRS and GCX_CONFIG passed, state and cache in tmp', () => {
  const parent = {
    PATH: '/made/up/bin', HOME: '/made/up/home', XDG_CONFIG_HOME: '/made/up/cfg', XDG_CONFIG_DIRS: '/made/up/sys', GCX_CONFIG: '/made/up/gcx.yaml',
    GRAFANA_SERVER: 'https://made-up.example', GRAFANA_TOKEN: 'planted-token', GCX_CONTEXT: 'made-up',
  }
  const doctor = cleanGcxEnv(parent, '/made/up/tmp')
  const cloud = gcxEnv(parent)
  const differ = [...new Set([...Object.keys(doctor), ...Object.keys(cloud)])].filter(k => doctor[k] !== cloud[k]).sort()
  // each difference, named: the two config variables doctor passes so gcx reads the files it names,
  // and the state and cache folders doctor's caller removes
  assert.deepEqual(differ, ['GCX_CONFIG', 'XDG_CACHE_HOME', 'XDG_CONFIG_DIRS', 'XDG_STATE_HOME'])
  assert.deepEqual([doctor.XDG_CONFIG_DIRS, doctor.GCX_CONFIG, cloud.XDG_CONFIG_DIRS, cloud.GCX_CONFIG], ['/made/up/sys', '/made/up/gcx.yaml', undefined, undefined])
  assert.deepEqual([doctor.XDG_STATE_HOME, doctor.XDG_CACHE_HOME, cloud.XDG_STATE_HOME, cloud.XDG_CACHE_HOME], ['/made/up/tmp/state', '/made/up/tmp/cache', undefined, undefined])
  // neither passes the GRAFANA_ overrides or GCX_CONTEXT
  for (const env of [doctor, cloud]) for (const k of ['GRAFANA_SERVER', 'GRAFANA_TOKEN', 'GCX_CONTEXT']) assert.equal(k in env, false, k)
})

test('a variable set empty is unset for a gcx child, as for cloud learn\'s: one test of it, isSet', () => {
  const names = ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'XDG_CONFIG_DIRS', 'GCX_CONFIG']
  const empty = Object.fromEntries(names.map(k => [k, '']))
  const env = cleanGcxEnv(empty, '/t')
  for (const k of names) assert.equal(k in env, false, k)
  for (const k of ['PATH', 'HOME', 'XDG_CONFIG_HOME']) assert.equal(k in gcxEnv(empty), false, k)
  // set, each is passed
  const set = Object.fromEntries(names.map(k => [k, `/made/up/${k}`]))
  for (const k of names) assert.equal(cleanGcxEnv(set, '/t')[k], `/made/up/${k}`, k)
  assert.deepEqual([isSet({ A: '' }, 'A'), isSet({}, 'A'), isSet(undefined, 'A'), isSet({ A: 'x' }, 'A'), isSet({ A: ' ' }, 'A')], [false, false, false, true, true])
})

// --- the clean environment ---

test('a clean environment holds no variable of this spec\'s own, loads the network guard in every node child, and docker, gcx and claude are the fakes or nothing', () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    assert.deepEqual(Object.keys(env).filter(k => !ALLOWED_ENV.test(k)), [])
    for (const k of Object.keys(env)) assert.doesNotMatch(k, /^(?:CLAUDE|GRAFANA_|GCX_|DOCKER_)/, k)
    // NODE_OPTIONS loads the guard alone, and one a test gives comes after it
    assert.equal(env.NODE_OPTIONS, NO_NETWORK)
    assert.equal(NO_NETWORK, `--import=${pathToFileURL(join(ROOT, 'scripts', 'specs', 'no-network.mjs')).href}`)
    assert.equal(cleanEnv(dir, { NODE_OPTIONS: '--import=file:///x.mjs' }).NODE_OPTIONS, `${NO_NETWORK} --import=file:///x.mjs`)
    // and the read logger's options, which a spec gives in place of cleanEnv's, load the guard first
    assert.ok(readLogger(join(dir, 'logger'), [dir]).nodeOptions.startsWith(`${NO_NETWORK} --import=`))
    assert.notEqual(env.SKYGGN_GRAFANA_OFFSET ?? '0', '0')
    for (const name of ['docker', 'gcx', 'claude']) assert.equal(resolveIn(env, name), undefined, name)
    // the PATH holds the fakes' folder alone, with links to exactly node, tar, script and sh
    assert.equal(env.PATH, join(dir, 'bin'))
    // a temporary folder a child makes is in the scratch folder too
    assert.equal(env.TMPDIR, join(dir, 'tmp'))
    // and Claude Code's managed settings are a file of the scratch folder, never this machine's
    assert.equal(env.SKYGGN_GRAFANA_MANAGED_SETTINGS, join(dir, 'managed-settings.json'))
    assert.ok(statSync(env.TMPDIR).isDirectory())
    assert.deepEqual(readdirSync(env.PATH).sort(), [...LINKED].filter(n => n === 'node' || resolveIn(process.env, n)).sort())
    fakeClaude(env.PATH)
    fakeGcx(env.PATH)
    fakeDocker(env.PATH)
    for (const name of ['docker', 'gcx', 'claude']) assert.equal(resolveIn(env, name), join(dir, 'bin', name), name)
    // every path the stack's command writes is in the scratch folder
    for (const [k, v] of Object.entries(env)) if (k !== 'SKYGGN_GRAFANA_OFFSET' && k !== 'NODE_OPTIONS') assert.ok(resolve(v).startsWith(dir + '/'), `${k}=${v}`)
    // a variable given is kept, one given undefined taken out
    assert.equal(cleanEnv(dir, { GRAFANA_TOKEN: 'x' }).GRAFANA_TOKEN, 'x')
    assert.equal('HOME' in cleanEnv(dir, { HOME: undefined }), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the command as a program ---

test('package.json\'s bin runs the command itself: named skyggn, private, its file\'s first line node\'s, executable, and the lock\'s root says the same', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'skyggn')
  assert.equal(pkg.private, true)
  assert.deepEqual(pkg.bin, { skyggn: 'scripts/grafana.mjs' })
  const file = join(ROOT, pkg.bin.skyggn)
  assert.ok(existsSync(file), file)
  assert.equal(readFileSync(file, 'utf8').split('\n')[0], '#!/usr/bin/env node')
  assert.notEqual(statSync(file).mode & 0o111, 0, `${file} is not executable`)
  // a later npm install writes these two into the lock's root entry: they are there already
  const root = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')).packages['']
  assert.equal(root.name, pkg.name)
  assert.deepEqual(root.bin, pkg.bin)
})

test('.gitattributes keeps the command and the shell scripts at LF line ends, where a CR would break the first line', t => {
  const git = spawnSync('git', ['--version'], { encoding: 'utf8' })
  if (git.status !== 0) return t.skip('no git here')
  const dir = scratch()
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0)
    copyFileSync(join(ROOT, '.gitattributes'), join(dir, '.gitattributes'))
    const files = ['scripts/grafana.mjs', 'scripts/lib/child.mjs', 'scripts/specs/fakes.mjs', 'scripts/ci.sh', 'scripts/ci-builds.sh', 'scripts/run-tests.sh', ...['lib', 'head', 'sessions', 'stack', 'tests', 'commit'].map(p => `scripts/ci/${p}.sh`)]
    const r = spawnSync('git', ['check-attr', 'text', 'eol', '--', ...files], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    for (const f of files) {
      assert.ok(r.stdout.includes(`${f}: eol: lf\n`), `${f}\n${r.stdout}`)
      assert.ok(r.stdout.includes(`${f}: text: set\n`), `${f}\n${r.stdout}`)
    }
    // the dashboards' generated files keep their own rule
    const json = spawnSync('git', ['check-attr', 'text', '--', 'grafana/dashboards/usage.json'], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(json.stdout, 'grafana/dashboards/usage.json: text: unset\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('.gitattributes marks the snapshot trees as generated, and .gitignore leaves out macOS\'s .DS_Store and a person\'s CLAUDE.local.md', t => {
  const git = spawnSync('git', ['--version'], { encoding: 'utf8' })
  if (git.status !== 0) return t.skip('no git here')
  const dir = scratch()
  try {
    const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    assert.equal(spawnSync('git', ['init', '-q', dir], { env }).status, 0)
    copyFileSync(join(ROOT, '.gitattributes'), join(dir, '.gitattributes'))
    copyFileSync(join(ROOT, '.gitignore'), join(dir, '.gitignore'))
    const attr = spawnSync('git', ['check-attr', 'linguist-generated', '--', 'tests/snapshots/trees.ts', 'tests/off.test.tsx'], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(attr.stdout, 'tests/snapshots/trees.ts: linguist-generated: true\ntests/off.test.tsx: linguist-generated: unspecified\n')
    const ignored = spawnSync('git', ['check-ignore', '--no-index', '--', '.DS_Store', 'docs/.DS_Store', 'CLAUDE.local.md', 'CLAUDE.md', 'docs/guide.md'], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(ignored.stdout, '.DS_Store\ndocs/.DS_Store\nCLAUDE.local.md\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The files git lists in this repo (tracked, and new ones it does not ignore), or null outside a git checkout.
function listedFiles() {
  const r = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) return null
  return r.stdout.split('\0').filter(f => f && existsSync(join(ROOT, f)))
}

// What a checkout with core.autocrlf=true gives each file, under a .gitattributes: a scratch repo
// holding the files, committed, its working files removed and checked out again.
export function checkedOut(files, attributes, env) {
  const dir = scratch()
  const git = (...args) => spawnSync('git', ['-c', 'user.name=Someone', '-c', 'user.email=someone@example.com', ...args], { cwd: dir, env, encoding: 'utf8' })
  try {
    assert.equal(git('init', '-q').status, 0)
    writeFileSync(join(dir, '.gitattributes'), attributes)
    for (const [f, bytes] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true })
      writeFileSync(join(dir, f), bytes)
    }
    for (const step of [['add', '-A'], ['commit', '-q', '-m', 'the files'], ['config', 'core.autocrlf', 'true']]) {
      const r = git(...step)
      assert.equal(r.status, 0, `${step.join(' ')}: ${r.stderr}`)
    }
    for (const f of Object.keys(files)) rmSync(join(dir, f))
    const back = git('checkout', '--', '.')
    assert.equal(back.status, 0, back.stderr)
    const attrs = git('check-attr', 'text', 'eol', '--', ...Object.keys(files)).stdout
    return { attrs, bytes: Object.fromEntries(Object.keys(files).map(f => [f, readFileSync(join(dir, f))])) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('.gitattributes gives every file git lists back byte for byte in a checkout with core.autocrlf=true: text at LF, the pictures and the written dashboards as they are', t => {
  if (spawnSync('git', ['--version']).status !== 0) return t.skip('no git here')
  const listed = listedFiles()
  if (!listed) return t.skip('not a git checkout')
  const env = { PATH: process.env.PATH, HOME: scratch(), GIT_CONFIG_NOSYSTEM: '1' }
  try {
    const attributes = readFileSync(join(ROOT, '.gitattributes'), 'utf8')
    const files = Object.fromEntries(listed.filter(f => f !== '.gitattributes').map(f => [f, readFileSync(join(ROOT, f))]))
    assert.ok(Object.keys(files).some(f => f.endsWith('.png')) && Object.keys(files).some(f => f.endsWith('.md')))
    const { attrs, bytes } = checkedOut(files, attributes, env)
    const changed = Object.keys(files).filter(f => !bytes[f].equals(files[f]))
    assert.deepEqual(changed, [], 'a checkout with core.autocrlf=true changes these')
    for (const f of Object.keys(files)) {
      const text = f.endsWith('.png') || /^grafana\/(dashboards|folders)\/[^/]+\.json$/.test(f) ? 'unset' : 'auto|set'
      assert.match(attrs, new RegExp(`^${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: text: (${text})$`, 'm'), f)
    }
    // planted: without the line for every file, a doc and a dashboard's code come back at CRLF
    const without = checkedOut({ 'docs/a.md': Buffer.from('a\nb\n'), 'internal/x.go': Buffer.from('package x\n') }, attributes.replace('* text=auto eol=lf\n', ''), env)
    assert.equal(without.bytes['docs/a.md'].toString(), 'a\r\nb\r\n')
    assert.equal(without.bytes['internal/x.go'].toString(), 'package x\n')
    // a picture git could take for text (no NUL, mostly printable bytes, a CR LF) comes back as it is; planted: without its line, changed
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`${'A'.repeat(200)}\r\n`)])
    assert.ok(checkedOut({ 'a.png': png }, attributes, env).bytes['a.png'].equals(png))
    assert.ok(!checkedOut({ 'a.png': png }, attributes.replace('*.png binary\n', ''), env).bytes['a.png'].equals(png))
  } finally {
    rmSync(env.HOME, { recursive: true, force: true })
  }
})

// Every module specifier a file names: static imports and re-exports, a bare import, import(),
// and require(), in either kind of quote or a backtick.
export function specifiers(text) {
  const code = withoutComments(text)
  const out = []
  for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"`])([^'"`\n]+)\1/g)) out.push(m[2])
  return out
}
// The text with its comment lines blanked: a line that begins with //, and a /* */ block that
// begins a line. A comment after code is kept, which can only add to what is found.
function withoutComments(text) {
  return text.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '')
}

// The command's files and every file they reach by a relative import, from grafana.mjs and child.mjs.
function importGraph() {
  const seen = new Map()
  const walk = file => {
    if (seen.has(file)) return
    const text = readFileSync(file, 'utf8')
    seen.set(file, specifiers(text))
    for (const s of seen.get(file)) if (s.startsWith('./') || s.startsWith('../')) walk(resolve(dirname(file), s))
  }
  walk(join(ROOT, 'scripts', 'grafana.mjs'))
  // the runner doctor and setup share, whether or not they import it yet
  walk(join(ROOT, 'scripts', 'lib', 'child.mjs'))
  return seen
}

test('the command and every file it imports import only node: modules and their own files: a clone runs it with no npm install', () => {
  const graph = importGraph()
  const files = [...graph.keys()].map(f => relative(ROOT, f))
  for (const f of ['scripts/lib/grafana.mjs', 'scripts/lib/child.mjs', 'scripts/lib/doctor.mjs', 'scripts/lib/setup.mjs']) assert.ok(files.includes(f), `${f} is not reached: ${files.join(', ')}`)
  const outside = [...graph].flatMap(([f, specs]) => specs.filter(s => !s.startsWith('node:') && !s.startsWith('./') && !s.startsWith('../')).map(s => `${relative(ROOT, f)}: ${s}`))
  assert.deepEqual(outside, [])
  // the reader finds every spelling of an import, and none in a comment
  assert.deepEqual(specifiers(`import a from 'pkg-a'\nimport { b } from "pkg-b"\nexport * from 'pkg-c'\nimport 'pkg-d'\nconst e = await import(\`pkg-e\`)\nconst f = require('pkg-f'); import g from 'pkg-g'\n// import h from 'pkg-h'\n/* import i from 'pkg-i' */\n`),
    ['pkg-a', 'pkg-b', 'pkg-c', 'pkg-d', 'pkg-e', 'pkg-f', 'pkg-g'])
  assert.deepEqual(specifiers("const s = 'a word from here'\n"), [])
})

// What only Node 22 has, or Node 20 and 22 and not 18: the files doctor and setup run, and the
// runner they share, use none, so doctor's line about an older Node can be printed on one.
export const NEWER_NODE = [
  { what: 'globSync', re: /\bglobSync\b/ },
  { what: 'import.meta.dirname', re: /\bimport\.meta\.dirname\b/ },
  { what: 'import.meta.filename', re: /\bimport\.meta\.filename\b/ },
  { what: 'Promise.withResolvers', re: /\bwithResolvers\b/ },
  { what: 'Object.groupBy or Map.groupBy', re: /\bgroupBy\b/ },
  { what: 'styleText', re: /\bstyleText\b/ },
  { what: 'import attributes', re: /\b(?:with|assert)\s*\{\s*type\s*:/ },
]
export const newerNode = text => NEWER_NODE.filter(n => n.re.test(withoutComments(text))).map(n => n.what)

test('child.mjs, doctor.mjs and setup.mjs call nothing that Node 18 lacks', () => {
  for (const f of ['child.mjs', 'doctor.mjs', 'setup.mjs']) assert.deepEqual(newerNode(readFileSync(join(ROOT, 'scripts', 'lib', f), 'utf8')), [], f)
  // each is found however it is reached, and a comment naming one is no call
  assert.deepEqual(newerNode("import { globSync as g } from 'node:fs'"), ['globSync'])
  assert.deepEqual(newerNode('const d = import.meta.dirname'), ['import.meta.dirname'])
  assert.deepEqual(newerNode('const f = import.meta.filename'), ['import.meta.filename'])
  assert.deepEqual(newerNode('const { promise } = Promise.withResolvers()'), ['Promise.withResolvers'])
  assert.deepEqual(newerNode('Map.groupBy(xs, f)'), ['Object.groupBy or Map.groupBy'])
  assert.deepEqual(newerNode("import util from 'node:util'; util.styleText('red', s)"), ['styleText'])
  assert.deepEqual(newerNode("import data from './x.json' with { type: 'json' }"), ['import attributes'])
  assert.deepEqual(newerNode('// no globSync, no styleText here\nconst a = 1'), [])
  assert.deepEqual(newerNode("const word = 'grouped by name'"), [])
})

test('--help and -h print the help as the first word or right after a command, exit 0, and read no config', () => {
  const help = cli(['help']).out
  assert.ok(help.includes('\n  help          this list; --help and -h print it too, first or after a command but note and label\n'), 'the help does not name help, --help and -h')
  const named = helpCommands(help)
  assert.deepEqual(named, ['setup', 'start', 'stop', 'up', 'down', 'status', 'doctor', 'on', 'off', 'sample', 'reset', 'share', 'label', 'token', 'usage', 'note', 'cloud', 'help'])
  const dir = scratch()
  try {
    // a config file that is no JSON and an offset no command takes: a read of either stops a command
    const file = join(dir, 'grafana.json')
    writeFileSync(file, '{not json')
    const env = { SKYGGN_GRAFANA_CONFIG: file, SKYGGN_GRAFANA_OFFSET: 'bad', SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_CACHE: join(dir, 'cache'), SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json'), HOME: join(dir, 'home') }
    assert.equal(cli(['status'], env).code, 1, 'the planted config stops a command that reads it')
    const asked = [['--help'], ['-h'], ['--help', '--yes'], ['-h', 'status'], ...named.filter(w => w !== 'note' && w !== 'label').flatMap(w => [[w, '--help'], [w, '-h']])]
    for (const args of asked) {
      const r = cli(args, env)
      assert.deepEqual([r.code, r.out, r.err], [0, help, ''], args.join(' '))
    }
    assert.deepEqual(readdirSync(dir), ['grafana.json'])
    assert.equal(readFileSync(file, 'utf8'), '{not json')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--help and -h keep their place: a token on the line is refused first, note leaves them to the parser, label to its rule, an unknown word to the parser', () => {
  const env = { SKYGGN_GRAFANA_OFFSET: QUIET }
  const token = madeUp()
  for (const args of [['--help', `--token=${token}`], [`--token=${token}`, '-h'], ['status', '--help', '--token', token]]) {
    const r = cli(args, env)
    assert.equal(r.code, 1, args.join(' '))
    assert.match(r.err, /^a token is never given on the command line/, args.join(' '))
    assert.ok(!r.out.includes(token) && !r.err.includes(token), args.join(' '))
  }
  // note's words may begin with a dash: Node's parser speaks, as it does for any option note does not take
  for (const h of ['-h', '--help']) {
    const r = cli(['note', h], env)
    assert.equal(r.code, 1, `note ${h}`)
    assert.ok(r.err.startsWith(`Unknown option '${h}'.`), r.err)
    assert.equal(r.out, '')
  }
  // a label that begins with a dash gets the label's rule
  for (const h of ['-h', '-x', '--help']) {
    const r = cli(['label', h], env)
    assert.equal(r.code, 1, `label ${h}`)
    assert.equal(r.out, '', `label ${h}`)
    if (h === '--help') assert.ok(r.err.startsWith("Unknown option '--help'."), r.err)
    else assert.ok(r.err.startsWith('a label is 1 to 32 letters, digits, dashes or underscores'), r.err)
  }
  // after a word that is no command, and after a command's own word, it is the parser's
  for (const args of [['bogus', '--help'], ['status', '--yes', '-h'], ['share', 'usage', '--help']]) {
    const r = cli(args, env)
    assert.equal(r.code, 1, args.join(' '))
    assert.equal(r.out, '', args.join(' '))
  }
})

test('on Windows itself every command but the help refuses in one line, doctor and setup too, and writes nothing: run it in WSL, whose Claude Code\'s settings it writes', () => {
  const dir = scratch()
  try {
    const stub = join(dir, 'win32.mjs')
    // Windows as Node reports it; the clean environment's guard keeps the network out
    writeFileSync(stub, "Object.defineProperty(process, 'platform', { value: 'win32' })\n")
    const help = cliSync(['help'], cleanEnv(dir)).out
    const env = cleanEnv(dir, { NODE_OPTIONS: `--import=${pathToFileURL(stub).href}` })
    const named = helpCommands(help).filter(w => w !== 'help')
    assert.ok(named.includes('doctor') && named.includes('setup'), named.join(' '))
    const refused = [
      ...named.map(w => [w]),
      ['token', '--stdin'], ['token', '--remove'], ['label', 'desk'], ['label', '--none'], ['share', 'usage,sessions', '--yes'], ['usage', '6'], ['note', 'a made-up note'],
      ['start', '--to', 'https://otlp.example.test/otlp', '--user', '424242', '--share', 'usage,sessions', '--yes', '--settings', join(dir, 's.json')],
      ['on', '--settings', join(dir, 's.json')], ['reset', '--yes'], ['status', '--yes'], ['bogus'],
    ]
    for (const args of refused) {
      // a made-up token on its input, which token --stdin would write were it not refused
      const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: ROOT, input: `${madeUp()}\n` })
      assert.deepEqual([r.status, r.stdout, r.stderr.trim()], [1, '', WINDOWS_LINE], args.join(' '))
    }
    // the help, all three ways, and no word
    for (const args of [[], ['help'], ['--help'], ['-h'], ['status', '--help'], ['token', '-h'], ['doctor', '--help'], ['setup', '-h']]) {
      const r = cliSync(args, env)
      assert.deepEqual([r.code, r.out, r.err], [0, help, ''], args.join(' ') || 'no word')
    }
    // no config, data, cache, settings or token file, and no temporary folder of doctor's
    assert.deepEqual(readdirSync(dir).sort(), ['bin', 'home', 'tmp', 'win32.mjs'])
    assert.deepEqual(readdirSync(join(dir, 'home')), [])
    assert.deepEqual(readdirSync(join(dir, 'tmp')), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('under CLAUDE_CONFIG_DIR without SKYGGN_GRAFANA_SETTINGS, on, off, start and stop refuse with one line and write nothing; --settings, both set, or an empty one go on', () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir, { CLAUDE_CONFIG_DIR: join(dir, 'claude'), SKYGGN_GRAFANA_SETTINGS: undefined })
    const line = configDirRefusal(env)
    assert.equal(line, `CLAUDE_CONFIG_DIR is set, so Claude Code reads its settings in ${join(dir, 'claude')}: put export SKYGGN_GRAFANA_SETTINGS=${join(dir, 'claude', 'settings.json')} in your shell's profile, so every command writes the file Claude Code reads`)
    for (const what of ['on', 'off', 'start', 'stop']) {
      for (const args of [[what], [what, '--yes']]) {
        const r = cliSync(args, env)
        assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', line], args.join(' '))
      }
    }
    assert.deepEqual(readdirSync(dir).sort(), ['bin', 'home', 'tmp'])
    assert.deepEqual(readdirSync(join(dir, 'home')), [])
    // a file named by --settings is the person's own choice; with both set, or CLAUDE_CONFIG_DIR empty, nothing is refused
    const named = cliSync(['off', '--settings', join(dir, 'named.json')], env)
    assert.doesNotMatch(named.err + named.out, /CLAUDE_CONFIG_DIR/)
    for (const extra of [{ SKYGGN_GRAFANA_SETTINGS: join(dir, 'claude', 'settings.json') }, { CLAUDE_CONFIG_DIR: '' }]) {
      const r = cliSync(['off'], { ...env, ...extra })
      assert.doesNotMatch(r.err + r.out, /CLAUDE_CONFIG_DIR/, JSON.stringify(extra))
    }
    // a path a shell would split is quoted
    assert.match(configDirRefusal({ CLAUDE_CONFIG_DIR: '/home/you/my claude' }), /export SKYGGN_GRAFANA_SETTINGS='\/home\/you\/my claude\/settings\.json' in/)
    assert.equal(configDirRefusal({ CLAUDE_CONFIG_DIR: '/x', SKYGGN_GRAFANA_SETTINGS: '' }) !== null, true)
    assert.equal(configDirRefusal({}), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an empty --settings is refused in one line, under CLAUDE_CONFIG_DIR or not, and nothing is written', () => {
  const dir = scratch()
  try {
    // start --docker with no docker here: a start that went past the refusal stops before any download
    for (const extra of [{ CLAUDE_CONFIG_DIR: join(dir, 'claude'), SKYGGN_GRAFANA_SETTINGS: undefined }, { SKYGGN_GRAFANA_SETTINGS: undefined }, {}]) {
      const env = cleanEnv(dir, extra)
      for (const what of [['on'], ['off'], ['start', '--docker'], ['stop'], ['status'], ['down']]) {
        for (const empty of [['--settings='], ['--settings', '']]) {
          const args = [...what, ...empty]
          const r = cliSync(args, env)
          assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', '--settings needs a path'], `${args.join(' ')} ${JSON.stringify(Object.keys(extra))}`)
        }
      }
    }
    assert.deepEqual(readdirSync(dir).sort(), ['bin', 'home', 'tmp'])
    assert.deepEqual(readdirSync(join(dir, 'home')), [])
    // a path given is taken
    const named = cliSync(['off', '--settings', join(dir, 'named.json')], cleanEnv(dir))
    assert.equal(named.err, '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
