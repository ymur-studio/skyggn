// A session that never shows its prompt must leave nothing behind: no tmux server, no local
// server, no config folder. Tried with a stand-in for claude that answers its version and then
// only waits, in a temp folder of its own.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { callerEnv } from './fakes.mjs'

const SESSION = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../lib/session.mjs')).href
const skip = spawnSync('tmux', ['-V']).status !== 0 ? 'tmux is not installed' : false
// Where tmux keeps the socket of a session the probe `pid` started, with no TMUX_TMPDIR.
const socketOf = pid => join('/tmp', `tmux-${process.getuid()}`, `skyggn-ci-${pid}`)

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

// A stand-in for a pane with one toggle: each press flips it, and the screen shows a flip only
// `drawMs` after it, as a loaded engine does. `lands` says which presses take (all, by default).
function toggle({ drawMs = 0, lands = () => true } = {}) {
  const flips = []
  let presses = 0
  return {
    press: () => {
      presses++
      if (lands(presses)) flips.push(Date.now())
    },
    capture: () => (flips.filter(at => Date.now() - at >= drawMs).length % 2 ? '▾ row\n  [ stop ]' : '▸ row'),
    get presses() { return presses },
  }
}
const opened = screen => screen.includes('▾ row')
const folded = screen => screen.includes('▸ row')

test('a press whose draw comes late is waited for and not pressed again, and the screen is handed back as soon as it shows', async () => {
  const { pressUntil } = await import(SESSION)
  // Drawn well after the second's wait between presses of a fixed wait would have pressed again.
  const pane = toggle({ drawMs: 700 })
  const from = Date.now()
  const screen = await pressUntil({ ...pane, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 3000, every: 20 })
  assert.equal(pane.presses, 1)
  assert.ok(opened(screen))
  const took = Date.now() - from
  assert.ok(took >= 700 && took < 2500, `handed back after ${took} ms`)
})

test('a press that did not land is pressed again once its bound has passed with the screen as before it', async () => {
  const { pressUntil } = await import(SESSION)
  const pane = toggle({ drawMs: 100, lands: n => n === 2 })
  const from = Date.now()
  const screen = await pressUntil({ ...pane, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 400, every: 20 })
  assert.equal(pane.presses, 2)
  assert.ok(opened(screen))
  assert.ok(Date.now() - from >= 400, 'pressed again before its bound')
})

test('a press is made at most its tries, each given its whole bound, and then fails with the screen', async () => {
  const { pressUntil } = await import(SESSION)
  const pane = toggle({ lands: () => false })
  const from = Date.now()
  await assert.rejects(pressUntil({ ...pane, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 300, tries: 3, every: 20 }), /^Error: pressing row never showed the open row\. Last screen:\n▸ row$/)
  const took = Date.now() - from
  assert.equal(pane.presses, 3)
  assert.ok(took >= 900 && took < 6000, `gave up after ${took} ms`)
})

test('a press whose screen reads neither as shown nor as before it fails at its bound, and is not pressed again', async () => {
  const { pressUntil } = await import(SESSION)
  let presses = 0
  const from = Date.now()
  await assert.rejects(pressUntil({ press: () => presses++, capture: () => 'viewing row  [ back ]', shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 300, every: 20 }), /^Error: pressing row showed neither the open row nor the screen before the press\. Screen:\nviewing row/)
  assert.equal(presses, 1)
  assert.ok(Date.now() - from >= 300)
  // what the press reads when lost must be said
  await assert.rejects(pressUntil({ press: () => {}, capture: () => '', shown: opened, words: 'row', what: 'the open row' }), TypeError)
})

test('a screen caught between two draws at the bound is looked at once more before the press is judged', async () => {
  const { pressUntil } = await import(SESSION)
  // A bound of 0: one look after each press, then the judgment. `looks` are the screens after the
  // first press, one a look, the last of them kept.
  const after = looks => {
    let presses = 0
    let seen = 0
    return {
      press: () => presses++,
      capture: () => (presses ? looks[Math.min(seen++, looks.length - 1)] : '▸ row'),
      get presses() { return presses },
    }
  }
  // Half drawn, then as before the press: the press was lost, and is made again.
  const lost = after(['▸ r', '▸ row', '▸ row', '▾ row'])
  assert.ok(opened(await pressUntil({ ...lost, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 0, every: 20 })))
  assert.equal(lost.presses, 2)
  // Half drawn, then shown: handed back, with no second press.
  const late = after(['▸ r', '▾ row'])
  assert.ok(opened(await pressUntil({ ...late, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 0, every: 20 })))
  assert.equal(late.presses, 1)
  // Still neither at the second look: it fails, with no second press.
  const neither = after(['▸ r', 'viewing row  [ back ]'])
  await assert.rejects(pressUntil({ ...neither, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 0, every: 20 }), /^Error: pressing row showed neither the open row nor the screen before the press\. Screen:\nviewing row/)
  assert.equal(neither.presses, 1)
})

test('a press again whose words have gone hands back the screen when the earlier press showed after all, and fails when it did not', async () => {
  const { pressUntil } = await import(SESSION)
  // The first press lands only as its bound ends; the second finds its words gone.
  let screen = '▸ row'
  let presses = 0
  const press = () => {
    if (++presses > 1) {
      screen = '▾ row'
      throw new Error('nothing in the pane says row')
    }
  }
  assert.equal(await pressUntil({ press, capture: () => screen, shown: opened, lost: folded, words: 'row', what: 'the open row', still: 0, ms: 100, every: 20 }), '▾ row')
  // The first press's words missing fails at once.
  await assert.rejects(pressUntil({ press: () => { throw new Error('nothing in the pane says row') }, capture: () => '▾ row', shown: opened, lost: folded, words: 'row', what: 'the open row' }), /nothing in the pane says row/)
})

// A stand-in terminal for typed keys: what is sent shows `echoMs` later on the screen.
function terminal({ echoMs = 0, already = '' } = {}) {
  const events = []
  let sentAt
  let line = ''
  return {
    send: keys => { line = keys; sentAt = Date.now(); events.push('keys') },
    enter: () => events.push(`enter ${sentAt === undefined ? -1 : Date.now() - sentAt}`),
    capture: () => `${already}\n❯ ${sentAt !== undefined && Date.now() - sentAt >= echoMs ? line : ''}`,
    events,
  }
}

test('typed keys get their Enter once the screen shows them, not before and not long after', async () => {
  const { typeLine } = await import(SESSION)
  const term = terminal({ echoMs: 600 })
  await typeLine({ line: 'ZQ-TYPED go', ...term, ms: 3000, every: 20 })
  assert.equal(term.events.length, 2)
  assert.equal(term.events[0], 'keys')
  const after = Number(term.events[1].split(' ')[1])
  assert.ok(after >= 600 && after < 2000, `Enter ${after} ms after the keys`)
  // The same words already on the screen: the Enter waits for them once more.
  const again = terminal({ echoMs: 400, already: '❯ ZQ-TYPED go' })
  await typeLine({ line: 'ZQ-TYPED go', ...again, ms: 3000, every: 20 })
  assert.ok(Number(again.events[1].split(' ')[1]) >= 400, again.events.join(', '))
})

test('typed keys the screen never shows get their Enter at the bound', async () => {
  const { typeLine } = await import(SESSION)
  const events = []
  await typeLine({ line: 'ZQ-TYPED go', capture: () => '❯ ', send: () => events.push(Date.now()), enter: () => events.push(Date.now()), ms: 300, every: 20 })
  assert.equal(events.length, 2)
  assert.ok(events[1] - events[0] >= 300)
})

test("the pane's side of a screen holds what stands right of the bar, and nothing of a line with no bar", async () => {
  const { paneOf } = await import(SESSION)
  assert.equal(paneOf('chat  │● ▸ fake worker\n  ◯ general-purpose  fake worker\n❯ go\n│▸ look'), '● ▸ fake worker\n\n\n▸ look')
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
    if (pid) spawnSync('tmux', ['-L', `skyggn-ci-${pid}`, 'kill-server'])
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

test('a press waits for the pane to stand still first, and presses at its bound a pane that never does', async () => {
  const { pressUntil } = await import(SESSION)
  // The pane is drawn again every look until 400 ms have passed, then stands.
  const from = Date.now()
  let pressedAt
  const drawn = () => `chat │▸ row ${Math.min(Date.now() - from, 400)}`
  await pressUntil({ press: () => { pressedAt = Date.now() - from }, capture: drawn, shown: () => pressedAt !== undefined, lost: () => true, words: 'row', what: 'the open row', still: 300, every: 20 })
  assert.ok(pressedAt >= 700 && pressedAt < 3000, `pressed at ${pressedAt} ms`)
  // A pane drawn again at every look: pressed once the bound has passed.
  const restless = Date.now()
  let at
  await pressUntil({ press: () => { at = Date.now() - restless }, capture: () => `chat │▸ row ${Date.now()}`, shown: () => at !== undefined, lost: () => true, words: 'row', what: 'the open row', still: 300, stillBound: 600, every: 20 })
  assert.ok(at >= 600 && at < 3000, `pressed at ${at} ms`)
  // Another region named: the band left of the bar is drawn again until 400 ms while the pane stands.
  const banded = Date.now()
  let bandAt
  const band = () => `◈ ${Math.min(Date.now() - banded, 400)} │▸ row`
  await pressUntil({ press: () => { bandAt = Date.now() - banded }, capture: band, shown: () => bandAt !== undefined, lost: () => true, words: 'row', what: 'the open row', still: 300, region: screen => screen, every: 20 })
  assert.ok(bandAt >= 700 && bandAt < 3000, `pressed at ${bandAt} ms`)
})
