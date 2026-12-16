// scripts/lib/session.mjs in real tmux, in the slower lane. A session that never shows its prompt, or whose
// caller is stopped while it waits for one, must leave nothing behind: no tmux server, no local server, no
// config folder. Tried with a stand-in for claude that answers its version and then only waits (or draws the
// lines it is given), in a temp folder of its own. session.spec.mjs holds the session's pure rules and the
// press helper on a stand-in pane on every change.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { callerEnv } from '../fakes.mjs'

const SESSION = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../../lib/session.mjs')).href
const skip = spawnSync('tmux', ['-V']).status !== 0 ? 'tmux is not installed' : false
// Where tmux keeps the socket of a session the probe `pid` started, with no TMUX_TMPDIR.
const socketOf = pid => join('/tmp', `tmux-${process.getuid()}`, `skyggn-ci-${pid}`)

// tmux as a session starts it: with no TMUX variable, so its socket is where none of them says.
const bare = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TMUX/.test(k)))

// Ends the tmux server a probe `pid` started, whatever the test came to: through its socket, then by the server's own
// process id where it still runs, as it does when a broken close removed the socket and left the server. The server is
// found by its command line, which names its socket (skyggn-ci-<pid>), sent TERM, and KILL if it is there 2 s later.
// Its socket file goes too.
function endServer(pid) {
  if (!pid) return
  const socket = `skyggn-ci-${pid}`
  spawnSync('tmux', ['-L', socket, 'kill-server'], { env: bare() })
  const found = spawnSync('pgrep', ['-f', `^([^ ]*/)?tmux(: server \\(.*/${socket}\\)| -L ${socket}( |$))`], { encoding: 'utf8' })
  const servers = String(found.stdout ?? '').split('\n').filter(Boolean).map(Number).filter(p => p > 0 && p !== process.pid)
  const runs = p => { try { process.kill(p, 0); return true } catch { return false } }
  for (const p of servers) try { process.kill(p, 'SIGTERM') } catch {}
  for (let tries = 0; tries < 20 && servers.some(runs); tries++) spawnSync('sleep', ['0.1'])
  for (const p of servers.filter(runs)) try { process.kill(p, 'SIGKILL') } catch {}
  rmSync(socketOf(pid), { force: true })
}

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
    // nor the server's socket file, where tmux puts it with no TMUX_TMPDIR (the session sets none)
    assert.equal(existsSync(socketOf(pid)), false, 'the tmux socket file was left behind')
  } finally {
    // Whatever the outcome, nothing of the stand-in outlives the spec.
    endServer(pid)
    rmSync(tmp, { recursive: true, force: true })
  }
})

// A caller stopped while the session waits for the prompt, as the install check is by a signal or its
// bound: it holds the close onStart handed over, calls it, and says what was left. The stand-in writes
// its own process id (STARTED) and never shows a prompt; the stop comes once it is up.
const STOP_PROBE = `
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
const { startSession } = await import(process.env.SESSION)
let close
process.on('SIGTERM', () => {
  const handed = typeof close
  close?.()
  const isServerUp = spawnSync('tmux', ['-L', 'skyggn-ci-' + process.pid, 'has-session', '-t', 'ci']).status === 0
  console.log(JSON.stringify({ handed, isServerUp, left: readdirSync(process.env.TMPDIR) }))
  process.exit(0)
})
const onStart = c => {
  close = c
  const at = setInterval(() => { if (existsSync(process.env.STARTED)) { clearInterval(at); process.kill(process.pid, 'SIGTERM') } }, 50)
}
await startSession(process.cwd(), (_req, _body, res) => res.end('{}'), [], {}, { promptMs: 10000, onStart })
console.log(JSON.stringify({ handed: 'the session started' }))
`

test('a caller stopped while the session waits for the prompt ends tmux and claude through the close onStart handed over', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    const fake = join(tmp, 'claude-that-waits')
    const started = join(tmp, 'started-pid')
    writeFileSync(fake, `#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\necho $$ > '${started}'\nexec sleep 600\n`)
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    spawnSync('mkdir', [home])
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', STOP_PROBE], {
      encoding: 'utf8', cwd: tmp, timeout: 30000,
      env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION, STARTED: started }),
    })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const { handed, isServerUp, left } = JSON.parse(run.stdout.trim().split('\n').pop())
    assert.equal(handed, 'function', 'no close was handed over while the prompt was awaited')
    assert.equal(isServerUp, false, 'the tmux server is still up')
    assert.deepEqual(left, [], 'the config folder was left behind')
    assert.equal(existsSync(socketOf(pid)), false, 'the tmux socket file was left behind')
    // the stand-in, the pane's process, was gone when close returned
    const own = Number(readFileSync(started, 'utf8'))
    assert.ok(own > 0)
    assert.throws(() => process.kill(own, 0), { code: 'ESRCH' }, 'the stand-in was still running when close returned')
  } finally {
    endServer(pid)
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('a tmux server whose socket is gone is ended by its process id, as a test that failed leaves it', { skip }, () => {
  // a server named as a probe's, here for this spec's own id, which starts no session of its own
  const socket = `skyggn-ci-${process.pid}`
  let server
  try {
    assert.equal(spawnSync('tmux', ['-L', socket, 'new-session', '-d', '-s', 'ci', 'sleep 600'], { env: bare() }).status, 0)
    server = Number(String(spawnSync('tmux', ['-L', socket, 'display-message', '-p', '-t', 'ci', '#{pid}'], { encoding: 'utf8', env: bare() }).stdout).trim())
    assert.ok(server > 0)
    // its socket removed, as a close that removes the socket and stops nothing does: tmux reaches the server no more
    rmSync(socketOf(process.pid), { force: true })
    assert.notEqual(spawnSync('tmux', ['-L', socket, 'has-session', '-t', 'ci'], { env: bare() }).status, 0)
    assert.doesNotThrow(() => process.kill(server, 0))
    endServer(process.pid)
    assert.throws(() => process.kill(server, 0), { code: 'ESRCH' }, 'the server whose socket was gone still runs')
    // no server at all: nothing to end, and nothing thrown
    assert.doesNotThrow(() => endServer(process.pid))
  } finally {
    endServer(process.pid)
    if (server > 0) try { process.kill(server, 'SIGKILL') } catch {}
  }
})

test('stopServer on a socket with no server answers nothing and throws nothing', { skip }, async () => {
  const { stopServer } = await import(SESSION)
  const socket = `skyggn-ci-none-${process.pid}`
  assert.equal(stopServer(socket, bare()), undefined)
  assert.equal(spawnSync('tmux', ['-L', socket, 'has-session'], { env: bare() }).status === 0, false)
})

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
    endServer(pid)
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
    endServer(pid)
    rmSync(tmp, { recursive: true, force: true })
  }
})

// A stand-in for claude that draws the lines it is given, then keeps every key it is sent in `keys`.
const DRAWS = `
const { startSession } = await import(process.env.SESSION)
const session = await startSession(process.cwd(), (_req, _body, res) => res.end('{}'), [], {}, { promptMs: 5000 })
let said = ''
try {
  await session.clickText('fake w')
} catch (err) {
  said = String(err.message).split('\\n')[0]
}
await new Promise(done => setTimeout(done, 500))
session.close()
console.log(JSON.stringify({ said }))
`
function clicksOn(lines) {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    const keys = join(tmp, 'keys')
    const fake = join(tmp, 'claude-that-draws')
    writeFileSync(fake, `#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\nprintf '%s\\n' ${lines.map(line => `'${line}'`).join(' ')} '❯ '\nstty raw -echo\nexec cat > '${keys}'\n`)
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    spawnSync('mkdir', [home])
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', DRAWS], {
      encoding: 'utf8', cwd: tmp, timeout: 30000,
      env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION }),
    })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const { said } = JSON.parse(run.stdout.trim().split('\n').pop())
    const sent = readFileSync(keys, 'utf8')
    return { said, rows: [...sent.matchAll(/\u001b\[<0;(\d+);(\d+)([Mm])/g)].map(m => `${m[3]} ${m[1]},${m[2]}`) }
  } finally {
    endServer(pid)
    rmSync(tmp, { recursive: true, force: true })
  }
}

test("a click on words lands in the pane, never on a line with no bar that names them first", { skip }, () => {
  // Claude Code's own list of agents stands under the dock with no bar, and can name an agent
  // before the pane's row does: a click there opens the agent's own view.
  const above = clicksOn(['  ◯ general-purpose  fake worker', 'chat    │● ▸ fake worker'])
  assert.equal(above.said, '')
  // one cell into the words, on the pane's row
  assert.deepEqual(above.rows, ['M 15,2', 'm 15,2'])
  const alone = clicksOn(['  ◯ general-purpose  fake worker'])
  assert.match(alone.said, /^nothing in the pane says fake w\. Screen:$/)
  assert.deepEqual(alone.rows, [])
})

test('a session on a config the caller made loads no folder by --plugin-dir, keeps that config\'s settings and keys, and close leaves the folder', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  let pid
  try {
    const seen = join(tmp, 'seen.txt')
    const fake = join(tmp, 'claude-that-tells')
    // its arguments, where it was started, and the settings and .claude.json of its config, then it waits
    writeFileSync(fake, `#!/bin/sh\nif [ "$1" = --version ]; then echo "0.0.0 (stand-in)"; exit 0; fi\n{ echo "$*"; pwd; cat "$CLAUDE_CONFIG_DIR/settings.json"; echo; cat "$CLAUDE_CONFIG_DIR/.claude.json"; } > '${seen}'\nexec sleep 600\n`)
    chmodSync(fake, 0o755)
    const home = join(tmp, 'home')
    const config = join(tmp, 'installed-config')
    spawnSync('mkdir', [home, config])
    const settings = '{"enabledPlugins":{"skyggn@skyggn":true}}'
    writeFileSync(join(config, 'settings.json'), settings)
    writeFileSync(join(config, '.claude.json'), JSON.stringify({ madeUpKey: 'kept', theme: 'light', projects: { '/elsewhere': { hasTrustDialogAccepted: true } } }))
    const probe = PROBE.replace("startSession(process.cwd(), (_req, _body, res) => res.end('{}'), [], {}, { promptMs: 1500 })", `startSession(null, (_req, _body, res) => res.end('{}'), [], { planted: true }, { promptMs: 1500, cwd: ${JSON.stringify(home)}, config: ${JSON.stringify(config)} })`)
    assert.notEqual(probe, PROBE)
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { encoding: 'utf8', cwd: tmp, timeout: 30000, env: callerEnv({ SKYGGN_CLAUDE: fake, TMPDIR: home, SESSION }) })
    pid = run.pid
    assert.equal(run.status, 0, `the probe did not end by itself: ${run.error ?? run.stderr}`)
    const { failed, isServerUp, left } = JSON.parse(run.stdout.trim().split('\n').pop())
    assert.equal(failed, 'timed out waiting for the prompt. Last screen:')
    assert.equal(isServerUp, false, 'the tmux server is still up')
    // no throwaway config was made
    assert.deepEqual(left, [])
    const [args, where, kept, ...json] = readFileSync(seen, 'utf8').split('\n')
    // no --plugin-dir, and no flags were given: the build is started with no argument at all
    assert.equal(args, '')
    assert.equal(where, home)
    // the settings as the install left them, never those handed to startSession
    assert.equal(kept, settings)
    const claude = JSON.parse(json.join('\n'))
    // its own key kept, the session's keys over its own, its trusted folder kept beside the session's
    assert.equal(claude.madeUpKey, 'kept')
    assert.equal(claude.theme, 'dark')
    assert.equal(claude.hasCompletedOnboarding, true)
    assert.deepEqual(claude.projects['/elsewhere'], { hasTrustDialogAccepted: true })
    assert.deepEqual(claude.projects[home], { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true })
    // the prompt never showed, so the session closed itself, and the folder the caller made is still there as it was
    assert.equal(readFileSync(join(config, 'settings.json'), 'utf8'), settings)
    assert.equal(JSON.parse(readFileSync(join(config, '.claude.json'), 'utf8')).madeUpKey, 'kept')
  } finally {
    endServer(pid)
    rmSync(tmp, { recursive: true, force: true })
  }
})
