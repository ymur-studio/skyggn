// scripts/lib/session.mjs's own rules, with no tmux: a session's command line and the folders it trusts,
// the press helper and typed keys on a stand-in pane, the pane's side of a screen, and a session with no
// folder refused before anything is made. The tests that start tmux are in slow/session-tmux.spec.mjs.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SESSION = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../lib/session.mjs')).href

test('a session\'s own variables go on its command line, and a name or value a shell would split or read is refused', async () => {
  const { sessionCommand, CLAUDE } = await import(SESSION)
  const at = { config: '/t/cfg', port: 4321, root: '/t/mod', flags: ['--permission-mode', 'default'] }
  // with none, the line holds the fixed variables alone
  const today = `env CLAUDE_CONFIG_DIR=/t/cfg ANTHROPIC_API_KEY=sk-ant-skyggn-ci-fake-key-0000000000000000 ANTHROPIC_BASE_URL=http://127.0.0.1:4321 DISABLE_TELEMETRY=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ${CLAUDE} --plugin-dir /t/mod --permission-mode default`
  assert.equal(sessionCommand(at), today)
  assert.equal(sessionCommand({ ...at, env: {} }), today)
  assert.equal(sessionCommand({ ...at, oauthToken: 'made-up' }), today.replace('ANTHROPIC_API_KEY=sk-ant-skyggn-ci-fake-key-0000000000000000', 'CLAUDE_CODE_OAUTH_TOKEN=made-up'))
  // root null: no folder by --plugin-dir, so the session loads what its config installed; any other root is named
  assert.equal(sessionCommand({ ...at, root: null }), today.replace(' --plugin-dir /t/mod', ''))
  assert.equal(sessionCommand({ ...at, root: null }).includes('--plugin-dir'), false)
  assert.equal(sessionCommand({ ...at, root: '/t/other' }), today.replace(' --plugin-dir /t/mod', ' --plugin-dir /t/other'))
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

test('a session with no folder to open in is refused before anything is made', async () => {
  const { startSession } = await import(SESSION)
  // a temp folder of its own, so a config folder made before the refusal would show in it
  const tmp = mkdtempSync(join(tmpdir(), 'skyggn-session-spec-'))
  const before = process.env.TMPDIR
  process.env.TMPDIR = tmp
  try {
    // with no cwd, the session opens in root, here null
    for (const [cwd, said] of [[undefined, 'null'], [null, 'null'], [7, '7']]) {
      await assert.rejects(startSession(null, () => {}, [], {}, { promptMs: 1, cwd }), { message: `a session opens in a folder: give root or cwd, not ${said}` }, String(cwd))
    }
    assert.deepEqual(readdirSync(tmp), [])
  } finally {
    if (before === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = before
    rmSync(tmp, { recursive: true, force: true })
  }
})
