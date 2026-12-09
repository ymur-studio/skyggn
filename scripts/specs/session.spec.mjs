// A session that never shows its prompt must leave nothing behind: no tmux server, no local
// server, no config folder. Tried with a stand-in for claude that answers its version and then
// only waits, in a temp folder of its own.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { callerEnv } from './fakes.mjs'

const SESSION = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../lib/session.mjs')).href
const skip = spawnSync('tmux', ['-V']).status !== 0 ? 'tmux is not installed' : false

// Starts a session in a process of its own, as each check does, and says what was left once it
// failed: the error, whether its tmux server still answers, and what is in its temp folder.
const PROBE = `
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const { startSession } = await import(process.env.SESSION)
let failed = ''
try {
  const session = await startSession(process.cwd(), (_req, _body, res) => res.end('{}'), [], {}, { promptMs: 1500 })
  session.close()
} catch (err) {
  failed = String(err.message).split('\\n')[0]
}
const isServerUp = spawnSync('tmux', ['-L', 'skyggn-ci-' + process.pid, 'has-session', '-t', 'ci']).status === 0
console.log(JSON.stringify({ failed, isServerUp, left: readdirSync(process.env.TMPDIR) }))
`

test('a session whose prompt never shows is tidied up before the caller hears of it', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    const fake = join(tmp, 'claude-that-waits')
    writeFileSync(fake, '#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\nexec sleep 600\n')
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    spawnSync('mkdir', [home])
    // Left with a listening server, the probe would never end by itself: the time limit is the check.
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', PROBE], {
      encoding: 'utf8', cwd: tmp, timeout: 30000,
      env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION }),
    })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const { failed, isServerUp, left } = JSON.parse(run.stdout.trim().split('\n').pop())
    assert.equal(failed, 'timed out waiting for the prompt. Last screen:')
    assert.equal(isServerUp, false, 'the tmux server is still up')
    assert.deepEqual(left, [], 'the config folder was left behind')
    assert.deepEqual(readdirSync(home), [])
  } finally {
    // Whatever the outcome, nothing of the stand-in outlives the spec.
    if (pid) spawnSync('tmux', ['-L', `skyggn-ci-${pid}`, 'kill-server'])
    rmSync(tmp, { recursive: true, force: true })
  }
})

// tmux as a session starts it: with no TMUX variable, so its socket is where none of them says.
const bare = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TMUX/.test(k)))

test('a session started with TMUX_TMPDIR set and then closed leaves no server on its socket', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    // It writes its own process id, and at the server's end takes a second more to go, so a close that waits for any
    // other process than the one the session started ends before it does.
    const fake = join(tmp, 'claude-that-waits')
    const started = join(tmp, 'started-pid')
    writeFileSync(fake, `#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\necho $$ > '${started}'\nsleep 600 &\ntrap 'kill $!; sleep 1; exit 0' HUP TERM\nwait\n`)
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    spawnSync('mkdir', [home, join(tmp, 'tmux')])
    // The probe asks for the server where the session started it.
    const probe = PROBE.replace("spawnSync('tmux', ['-L', 'skyggn-ci-' + process.pid, 'has-session', '-t', 'ci'])", "spawnSync('tmux', ['-L', 'skyggn-ci-' + process.pid, 'has-session', '-t', 'ci'], { env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TMUX/.test(k))) })")
    assert.notEqual(probe, PROBE)
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
      encoding: 'utf8', cwd: tmp, timeout: 30000,
      env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION, TMUX_TMPDIR: join(tmp, 'tmux') }),
    })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const { failed, isServerUp } = JSON.parse(run.stdout.trim().split('\n').pop())
    assert.equal(failed, 'timed out waiting for the prompt. Last screen:')
    assert.equal(isServerUp, false, 'the tmux server is still up')
    // The process close() waited for is the one the session started: it was gone before close() returned.
    const own = Number(readFileSync(started, 'utf8'))
    assert.ok(own > 0)
    assert.throws(() => process.kill(own, 0), { code: 'ESRCH' }, 'the session\'s process was still running when close() returned')
  } finally {
    if (pid) spawnSync('tmux', ['-L', `skyggn-ci-${pid}`, 'kill-server'], { env: bare() })
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('a session opened in a folder of its own starts there, with that folder, the mod\'s and every folder above them trusted', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    const seen = join(tmp, 'seen.txt')
    const fake = join(tmp, 'claude-that-tells')
    // where it was started, and the folders its config trusts, then it waits as the other does
    writeFileSync(fake, `#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\n{ pwd; cat "$CLAUDE_CONFIG_DIR/.claude.json"; } > '${seen}'\nexec sleep 600\n`)
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    const folder = join(tmp, 'ZQ-folder')
    spawnSync('mkdir', [home, folder])
    const probe = PROBE.replace('{ promptMs: 1500 }', `{ promptMs: 1500, cwd: ${JSON.stringify(folder)} }`)
    assert.notEqual(probe, PROBE)
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
      encoding: 'utf8', cwd: tmp, timeout: 30000,
      env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION }),
    })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const [where, ...config] = readFileSync(seen, 'utf8').split('\n')
    assert.equal(where, folder)
    // the two folders and every folder above each: a folder above the session's that holds workflows
    // the config does not trust makes 2.1.334 warn under the prompt, over the band's rows
    const above = p => (dirname(p) === p ? [p] : [p, ...above(dirname(p))])
    const want = [...new Set([...above(tmp), ...above(folder)])].sort()
    assert.ok(want.includes('/') && want.includes(dirname(tmp)), want.join(' '))
    assert.deepEqual(Object.keys(JSON.parse(config.join('\n')).projects).sort(), want)
  } finally {
    if (pid) spawnSync('tmux', ['-L', `skyggn-ci-${pid}`, 'kill-server'])
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('a session\'s own variables go on its command line, and a name or value a shell would split or read is refused', async () => {
  const { sessionCommand, CLAUDE } = await import(SESSION)
  const at = { config: '/t/cfg', port: 4321, root: '/t/mod', flags: ['--permission-mode', 'default'] }
  // with none, the line holds the fixed variables alone
  const today = `env CLAUDE_CONFIG_DIR=/t/cfg ANTHROPIC_API_KEY=sk-ant-skyggn-ci-fake-key-0000000000000000 ANTHROPIC_BASE_URL=http://127.0.0.1:4321 DISABLE_TELEMETRY=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ${CLAUDE} --plugin-dir /t/mod --permission-mode default`
  assert.equal(sessionCommand(at), today)
  assert.equal(sessionCommand({ ...at, env: {} }), today)
  assert.equal(sessionCommand({ ...at, oauthToken: 'made-up' }), today.replace('ANTHROPIC_API_KEY=sk-ant-skyggn-ci-fake-key-0000000000000000', 'CLAUDE_CODE_OAUTH_TOKEN=made-up'))
  // the entry point lands after the fixed ones and before the build
  const entry = sessionCommand({ ...at, env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  assert.equal(entry, today.replace(`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ${CLAUDE}`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 CLAUDE_CODE_ENTRYPOINT=claude-desktop ${CLAUDE}`))
  // valid forms of the same shape: a value with / : . _ and -
  assert.ok(sessionCommand({ ...at, env: { CLAUDE_CODE_ENTRYPOINT: '/a/b:c.d' } }).includes(' CLAUDE_CODE_ENTRYPOINT=/a/b:c.d '))
  assert.ok(sessionCommand({ ...at, env: { CLAUDE_CODE_ENTRYPOINT: 'a_b-c' } }).includes(' CLAUDE_CODE_ENTRYPOINT=a_b-c '))
  // faults: each refused; a value a shell would split or read, a name not in capitals, and every
  // variable that could point the engine, its export or its traffic away from the local stand-in
  for (const env of [
    { claude_code_entrypoint: 'x' }, { 'ZQ X': 'x' }, { '2ZQ': 'x' }, { 'ZQ-X': 'x' },
    ...['a b', 'a"b', "a'b", '$HOME', 'a;b', 'a`b`', '', 7, 'a\nb'].map(v => ({ CLAUDE_CODE_ENTRYPOINT: v })),
    { ANTHROPIC_BASE_URL: 'http://127.0.0.1:1' }, { ANTHROPIC_API_KEY: 'x' }, { CLAUDE_CONFIG_DIR: '/x' }, { DISABLE_TELEMETRY: '0' }, { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '0' },
    { CLAUDE_CODE_USE_BEDROCK: '1' }, { CLAUDE_CODE_USE_VERTEX: '1' }, { HTTPS_PROXY: 'http://127.0.0.1:1' }, { HTTP_PROXY: 'x' }, { ALL_PROXY: 'x' }, { NO_PROXY: 'x' },
    { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1' }, { AWS_REGION: 'x' }, { ZQ_X: 'a_b-c' },
  ]) assert.throws(() => sessionCommand({ ...at, env }), /a session's variable|the session's variable/, JSON.stringify(env))
})

test('the folders a session trusts are its own, the mod\'s, and every folder above each', async () => {
  const { trustedFolders } = await import(SESSION)
  assert.deepEqual(trustedFolders('/t/a/mod', '/t/b/work').sort(), ['/', '/t', '/t/a', '/t/a/mod', '/t/b', '/t/b/work'])
  assert.deepEqual(trustedFolders('/t/a/mod').sort(), ['/', '/t', '/t/a', '/t/a/mod'])
  // each once, when one is above the other
  assert.deepEqual(trustedFolders('/t/a', '/t/a/work'), ['/t/a', '/t', '/', '/t/a/work'])
})
