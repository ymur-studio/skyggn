// The backdrop check's pure part: what the probe's clear answered, the error lines, the store's entries,
// and what the runs seen come to, claim by claim, on made-up runs. And how the check, and the install check, ask
// for pgrep: both run in a made-up tree with stand-ins for every program, and end before they start a session.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { NO_NETWORK } from './fakes.mjs'
import { CLEARED, ENGINE_LINES, NONE_STOOD, NO_THEME, THEME_FROM, debugErrors, hasTheme, judge, probeAnswers, screenErrors, storeEntries } from '../lib/backdrop-check.mjs'

const ID = 'thread-one'
const PICKED = { palette: 'paper' }
const session = (clears, more = {}) => ({ clears, id: ID, foot: true, screenErrors: [], debugErrors: [], ...more })
const pressed = clears => session(clears, { picked: 'paper', store: [[ID, PICKED]] })
const printed = clear => ({ clears: [clear], code: 0, errors: [] })
// A run on a build with a theme in which every claim holds.
const GREEN = {
  engine: '2.1.334', version: '0.11.1', requests: 0, modelRequests: 0, left: [],
  runs: {
    aurora: pressed([CLEARED, NONE_STOOD]),
    palette: pressed([CLEARED, CLEARED]),
    none: session([NONE_STOOD]),
    printWith: printed(CLEARED),
    printNone: printed(NONE_STOOD),
  },
}
const OLDER = {
  engine: '2.1.318', version: '0.11.1', requests: 0, modelRequests: 0, left: [],
  runs: { older: session([NO_THEME]), printOlder: printed(NO_THEME) },
}
const withRun = (seen, name, run) => ({ ...seen, runs: { ...seen.runs, [name]: run } })
const failedOf = result => result.claims.filter(c => !c.ok).map(c => c.name)

test('the probe\'s answers are read off a screen with the pane docked, and off a print run', () => {
  const screen = [
    '❯ /backdrop-probe id clear                       │◈ skyggn',
    '  ⎿  backdrop-probe: backdrop-probe says 1        │No agents yet.',
    `     id: ${ID}                                   │`,
    `     clear: ${CLEARED}                     │▸ look`,
    '     backdrop-probe done                         │skyggn 0.11.1  demo: off ▾',
    '❯ /backdrop-probe clear',
    '  ⎿  backdrop-probe: backdrop-probe says 2',
    `     clear: ${NONE_STOOD}`,
    '     backdrop-probe done',
  ].join('\n')
  assert.deepEqual(probeAnswers(screen), [{ n: 1, id: ID, clears: [CLEARED] }, { n: 2, id: '', clears: [NONE_STOOD] }])
  assert.deepEqual(probeAnswers(`backdrop-probe: backdrop-probe says 1\nclear: ${NO_THEME}\nbackdrop-probe done\n`), [{ n: 1, id: '', clears: [NO_THEME] }])
  // An answer not yet ended is not one.
  assert.deepEqual(probeAnswers('backdrop-probe: backdrop-probe says 3\nclear: the theme is cleared\n'), [])
  assert.deepEqual(probeAnswers(''), [])
})

test('a screen\'s error lines, and a debug log\'s', () => {
  assert.deepEqual(screenErrors('● skyggn: hooks module did not load: compiled line 6\n❯ hello\n  ⎿  clear: threw Error: no'), ['● skyggn: hooks module did not load: compiled line 6', '⎿  clear: threw Error: no'])
  assert.deepEqual(screenErrors(`clear: ${CLEARED}\n⚠ Workflows in ~/x weren't loaded because that folder isn't trusted`), [])
  const log = [
    '2026-01-02T03:04:05.000Z [DEBUG] Failed to stat directory /tmp/skyggn-backdrop-a/agents: ENOENT',
    '2026-01-02T03:04:05.000Z [WARN] Workflows in /x were not loaded because /x isn\'t trusted.',
    '2026-01-02T03:04:05.000Z [WARN] hooks module skyggn@inline: a hook threw',
    '2026-01-02T03:04:05.000Z [ERROR] hooks module backdrop-probe@inline failed to load',
    '2026-01-02T03:04:05.000Z [DEBUG] hooks module skyggn@inline loaded (worker)',
  ].join('\n')
  assert.deepEqual(debugErrors(log), [log.split('\n')[2], log.split('\n')[3]])
})

test('the engine\'s check of a native install is not a mod\'s error line, and a line that names a mod still is', () => {
  const at = '2026-01-02T03:04:05.000Z '
  const check = '[ERROR] install check: claude command at /home/you/.local/bin/claude missing or broken'
  // the engine's own, with each reason it gives, a path that holds the mod's name, and a CR LF line end
  const engines = [
    check,
    `${check} (/home/you/.local/bin does not exist)`,
    `${check} (symlink points to /home/you/.local/share/claude/versions/9.9.9)`,
    `${check} (not a valid Claude binary)`,
    `${check}\r`,
    '[ERROR] install check: claude command at /tmp/skyggn-made-up/.local/bin/claude missing or broken',
  ]
  for (const line of engines) {
    assert.deepEqual(debugErrors(`${at}${line}`), [], line)
    assert.deepEqual(debugErrors(line), [], `with no stamp: ${line}`)
  }
  // still an error line: one that names a mod, the words in another place, more after them, another spelling, another message
  const kept = [
    '[ERROR] hooks module skyggn@inline: install check: claude command at /x/claude missing or broken',
    `[ERROR] [skyggn] ${check.slice(8)}`,
    `${check}: skyggn@inline threw`,
    `${check} (/x does not exist) backdrop-probe@inline`,
    `${check} (skyggn@inline)`,
    `${check} (backdrop-probe@inline)`,
    `${check} ([skyggn] threw)`,
    `[ERROR] a hook threw: ${check.slice(8)}`,
    `[ERROR] a hook threw ${check}`,
    `${check} [ERROR] hooks module failed to load`,
    `${check} (one reason) (and another)`,
    '[ERROR] Install check: Claude command at /x/claude missing or broken',
    '[ERROR] install check: something else entirely',
    '[ERROR] install check: claude command at  missing or broken',
    '[ERROR] install check: claude command at /x/another missing or broken',
  ]
  for (const line of kept) assert.deepEqual(debugErrors(`${at}${line}`), [`${at}${line}`], line)
  // the same words at [WARN] name no mod, so they stay out as before; and one such line fails a session
  assert.deepEqual(debugErrors(`${at}[WARN] ${check.slice(8)}`), [])
  assert.deepEqual(debugErrors([`${at}${engines[1]}`, `${at}[ERROR] hooks module skyggn@inline: a hook threw`].join('\n')), [`${at}[ERROR] hooks module skyggn@inline: a hook threw`])
  // one pattern, which takes a whole line
  assert.equal(ENGINE_LINES.length, 1)
  assert.ok(ENGINE_LINES.every(pattern => pattern.source.startsWith('^') && pattern.source.endsWith('$')))
})

test('the store\'s entries: none without a file, a list under the one key, nothing else', () => {
  assert.equal(storeEntries(undefined), undefined)
  assert.deepEqual(storeEntries(JSON.stringify({ 'look-picks-1': [[ID, PICKED]] })), [[ID, PICKED]])
  assert.deepEqual(storeEntries('{}'), [])
  assert.deepEqual(storeEntries('not json'), [])
})

test('a build has the theme from 2.1.330, the build the test gate names', () => {
  assert.equal(THEME_FROM, /^THEME_FROM=(\S+)$/m.exec(readFileSync(new URL('../lib/builds.sh', import.meta.url), 'utf8'))?.[1])
  for (const v of ['2.1.330', '2.1.334', '2.2.0', '3.0.1', '2.1.331-dev']) assert.equal(hasTheme(v), true, v)
  for (const v of ['2.1.318', '2.1.329', '1.9.999', '', undefined, 'claude']) assert.equal(hasTheme(v), false, String(v))
})

test('a run in which every claim holds passes, each claim in words', () => {
  const result = judge(GREEN)
  assert.equal(result.status, 'passed', result.why)
  assert.deepEqual(failedOf(result), [])
  assert.match(result.why, /^Claude Code 2\.1\.334: with backdrop at aurora, a clear after the start answered "the theme is cleared"/)
  assert.match(result.why, /the store kept \{"palette":"paper"\} alone for this thread/)
  assert.match(result.why, /in print mode \(-p\) the same/)
  assert.match(result.why, /the foot said skyggn 0\.11\.1 in each session, and no error line stood/)
  assert.match(result.why, /0 API requests, 0 to the model; no claude it started was left running$/)
})

test('no put-back fails the put-back, and the absence is then not read', () => {
  const result = judge(withRun(withRun(GREEN, 'aurora', pressed([NONE_STOOD, NONE_STOOD])), 'none', session([CLEARED])))
  assert.equal(result.status, 'failed')
  assert.deepEqual(failedOf(result), ['the put-back at a start', 'no theme without the option'])
  assert.match(result.why, /the start put no theme back/)
  assert.match(result.why, /no theme without the option: not read, since the put-back was not shown first/)
})

test('a theme with no option fails the absence, and so does a store file at the start', () => {
  assert.match(judge(withRun(GREEN, 'none', session([CLEARED]))).why, /^no theme without the option: .*a theme stood that nothing asked for$/)
  const stored = judge(withRun(GREEN, 'none', session([NONE_STOOD], { storeAtStart: [] })))
  assert.deepEqual(failedOf(stored), ['no theme without the option'])
  assert.match(stored.why, /with no option a store file stood after the start/)
})

test('backdropColors at palette: the put-back, the set again and the palette kept alone, each can fail it', () => {
  const cases = [
    [pressed([NONE_STOOD, CLEARED]), /a clear after the start answered "no theme stood, so nothing was cleared"/],
    [pressed([CLEARED, NONE_STOOD]), /a palette press at palette set no theme again/],
    [{ ...pressed([CLEARED, CLEARED]), store: [[ID, { ...PICKED, colors: 'palette' }]] }, /held \{"palette":"paper","colors":"palette"\}, not the palette alone .*an option was kept as a press/],
    [{ ...pressed([CLEARED, CLEARED]), store: undefined }, /no store file after the palette press/],
    [{ ...pressed([CLEARED, CLEARED]), store: [['thread-two', PICKED]] }, /the store held 1 entries, 0 of them this thread's/],
  ]
  for (const [run, words] of cases) {
    const result = judge(withRun(GREEN, 'palette', run))
    assert.equal(result.status, 'failed')
    assert.deepEqual(failedOf(result), ['the put-back with colors at palette', 'a palette press at its own sets nothing'])
    assert.match(result.why, words)
    assert.match(result.why, /a palette press at its own sets nothing: not read/)
  }
})

test('a palette press at its own that sets a theme fails, once the set again at palette was shown', () => {
  const result = judge(withRun(GREEN, 'aurora', pressed([CLEARED, CLEARED])))
  assert.deepEqual(failedOf(result), ['a palette press at its own sets nothing'])
  assert.match(result.why, /a palette press with colors at its own set a theme/)
})

test('an error line, a foot without the version or a session that broke fails its claim', () => {
  assert.match(judge(withRun(GREEN, 'aurora', { ...pressed([CLEARED, NONE_STOOD]), debugErrors: ['[ERROR] hooks module skyggn@inline: a hook threw'] })).why, /^the put-back at a start: an error line: \[ERROR\] hooks module skyggn@inline/)
  assert.match(judge(withRun(GREEN, 'palette', { ...pressed([CLEARED, CLEARED]), screenErrors: ['● skyggn: hooks module did not load'] })).why, /an error line: ● skyggn/)
  assert.match(judge(withRun(GREEN, 'aurora', { ...pressed([CLEARED, NONE_STOOD]), foot: false })).why, /the pane's foot did not say skyggn 0\.11\.1/)
  assert.match(judge(withRun(GREEN, 'aurora', { broke: 'aurora: timed out waiting for the pane\'s foot' })).why, /^the put-back at a start: aurora: timed out/)
})

test('print mode: the put-back and its absence, an exit that is not 0, an error line', () => {
  assert.match(judge(withRun(GREEN, 'printWith', printed(NONE_STOOD))).why, /^print mode: with backdrop at aurora: the clear answered "no theme stood.*with no option: not read/)
  assert.match(judge(withRun(GREEN, 'printNone', printed(CLEARED))).why, /^print mode: with no option: the clear answered "the theme is cleared"/)
  assert.match(judge(withRun(GREEN, 'printNone', { ...printed(NONE_STOOD), code: 1 })).why, /with no option: exit 1/)
  assert.match(judge(withRun(GREEN, 'printWith', { ...printed(CLEARED), errors: ['[ERROR] x'] })).why, /with backdrop at aurora: an error line: \[ERROR\] x/)
})

test('model requests, a process left and a probe that contradicts the build each fail the check', () => {
  assert.match(judge({ ...GREEN, modelRequests: 2 }).why, /^the model: 2 model requests reached the stand-in$/)
  assert.match(judge({ ...GREEN, left: ['process 1234'] }).why, /^the tidy-up: still running at the end: process 1234$/)
  // pgrep gave no answer: not read, which is no sign that nothing is left
  assert.equal(judge({ ...GREEN, left: null }).why, 'the tidy-up: what still runs was not read')
  assert.match(judge(withRun(GREEN, 'none', session([NO_THEME]))).why, /the build: Claude Code 2\.1\.334 is 2\.1\.330 or later, yet the probe found no theme/)
  assert.match(judge(withRun(OLDER, 'older', session([NONE_STOOD]))).why, /the build: Claude Code 2\.1\.318 is before 2\.1\.330, yet the probe's clear was answered/)
})

test('the backdrop check and the install check are skipped where pgrep cannot be started, and go on where it takes no -V', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  // each check, and the first thing past its look for programs that a made-up tree makes it stop at
  for (const [check, name, past] of [
    ['backdrop-check', 'backdrop check', /^backdrop check: failed: the check itself broke: ENOENT.* mkdtemp /m],
    ['install-check', 'install check', /^install check: failed: plugin\.json's repository is not one on GitHub: /m],
  ]) {
    const dir = mkdtempSync(join(tmpdir(), 'skyggn-pgrep-spec-'))
    try {
      for (const d of ['bin', 'tmp', '.claude-plugin']) mkdirSync(join(dir, d))
      for (const f of [`${check}.mjs`, 'lib']) cpSync(join(root, 'scripts', f), join(dir, 'scripts', f), { recursive: true })
      writeFileSync(join(dir, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.0.1', repository: 'https://example.com/made-up' }))
      writeFileSync(join(dir, '.claude-plugin/marketplace.json'), '{}')
      const put = (program, text) => writeFileSync(join(dir, 'bin', program), `#!/bin/sh\n${text}\n`, { mode: 0o755 })
      for (const program of ['tmux', 'claude', 'git']) put(program, 'exit 0')
      const run = () => spawnSync(process.execPath, [join(dir, 'scripts', `${check}.mjs`)], {
        encoding: 'utf8', timeout: 20_000,
        // the backdrop check makes its scratch folder past the look, and this one has no place to be
        env: { PATH: join(dir, 'bin'), HOME: dir, TMPDIR: join(dir, check === 'backdrop-check' ? 'no-such-folder' : 'tmp'), NODE_OPTIONS: NO_NETWORK, SKYGGN_CLAUDE: join(dir, 'bin/claude') },
      })
      const none = run()
      assert.deepEqual([none.status, none.stdout], [0, `${name}: skipped: pgrep is not installed\n`], none.stderr)
      // a pgrep with no -V option: a usage error for it, an answer for -f
      put('pgrep', 'case "$1" in -f) exit 1;; esac\necho "pgrep: illegal option" >&2\nexit 2')
      const bare = run()
      assert.match(bare.stdout, past, bare.stderr)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('a build with no theme is skipped, never passed, and says so; a fault there fails it', () => {
  const result = judge(OLDER)
  assert.equal(result.status, 'skipped')
  assert.match(result.why, /^Claude Code 2\.1\.318 has no theme, so the put-back is not proved on it: /)
  assert.match(result.why, /the foot said skyggn 0\.11\.1, no error line, no store file, and the probe found no theme/)
  assert.equal(judge(withRun(OLDER, 'older', { ...session([NO_THEME]), screenErrors: ['skyggn: hook threw'] })).status, 'failed')
  assert.match(judge(withRun(OLDER, 'older', session([NO_THEME], { storeAtStart: [] }))).why, /a store file stood after the start/)
  assert.match(judge(withRun(OLDER, 'printOlder', { ...printed(NO_THEME), code: 1 })).why, /^print mode on a build with no theme: exit 1$/)
})
