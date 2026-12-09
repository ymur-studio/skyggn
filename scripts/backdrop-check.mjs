#!/usr/bin/env node
// Proves the backdrop's put-back at a start on the real engine, with no model behind it. The engine has
// no way to read the theme that stands, and in a terminal nothing draws one; but a clear says in its
// reason whether one stood. So a second small mod, a fixture of this check alone
// (scripts/fixtures/backdrop-probe: never loaded with the mod, outside hooks/, so the mod's call types and hooks never
// count it), is loaded beside the mod from a throwaway copy, and `/backdrop-probe clear` asks.
//
// On a build with a theme (2.1.330 and later), each in a throwaway config with a local recorder as the
// API address, which counts every request and answers none:
// - backdrop at aurora: a clear after the start answers that a theme was cleared (the put-back);
//   with no option the same clear answers that none stood, and no store file stands (read only once
//   the put-back was shown);
// - backdropColors at palette beside it: the put-back stands, a palette press in the terminal's fold
//   sets the theme again (a second clear finds one), and the store keeps the palette alone for the
//   thread; at its own the same press sets nothing (read only once the set again was shown);
// - print mode (-p), with the option and without: the same two answers, exit 0.
// No error line on any screen, in any print run's output or in any debug log, and the pane's foot says
// the mod's version. On a build with no theme it starts a session and a print run with both options:
// the session starts, the foot says the version, no error line, no store file, the probe finds no
// theme; the result is then skipped, never passed, since no put-back is proved there.
//
//   node scripts/backdrop-check.mjs     SKYGGN_CLAUDE=<build> for another build; writes .ci/backdrop.json
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { debugErrors, hasTheme, judge, probeAnswers, screenErrors, storeEntries } from './lib/backdrop-check.mjs'
import { CLAUDE, startSession, toolsMissing, wait } from './lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.ci')
const VERSION = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/plugin.json'), 'utf8')).version
// The whole check's bound: whatever still runs then is stopped, and the check fails saying so.
const LIMIT_MS = 5 * 60_000
// The palette a press picks: any but the default (grid).
const PICK = 'paper'
const FAKE_KEY = 'sk-ant-skyggn-ci-fake-key-0000000000000000'
const AURORA = { backdrop: 'aurora' }
const settingsOf = options => (options ? { pluginConfigs: { skyggn: { options } } } : {})
mkdirSync(OUT, { recursive: true })
// The record holds this run alone: an earlier run's screens, on another build, go first.
for (const name of readdirSync(OUT)) if (name.startsWith('backdrop.')) rmSync(join(OUT, name), { force: true })

// The probe's copy, the print runs' configs and every debug log live in one throwaway folder.
let scratch
let live
const children = new Set()
function tidyUp() {
  try {
    live?.close()
  } catch {}
  for (const child of children) child.kill('SIGKILL')
  if (scratch) rmSync(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
}

function finish(result) {
  tidyUp()
  writeFileSync(join(OUT, 'backdrop.json'), JSON.stringify(result, null, 2))
  for (const claim of result.claims ?? []) console.log(`${claim.ok ? 'passed' : 'FAILED'}  ${claim.words}`)
  console.log(`backdrop check: ${result.status}${result.why ? `: ${result.why}` : ''}`)
  process.exit(result.status === 'failed' ? 1 : 0)
}

const missing = toolsMissing()
if (missing) finish({ status: 'skipped', why: missing })

process.on('uncaughtException', err => finish({ status: 'failed', why: `the check itself broke: ${String(err?.message ?? err)}` }))
setTimeout(() => finish({ status: 'failed', why: `the check ran past its bound of ${LIMIT_MS / 60_000} minutes and was stopped` }), LIMIT_MS).unref()

scratch = mkdtempSync(join(tmpdir(), 'skyggn-backdrop-'))
const PROBE = join(scratch, 'backdrop-probe')
cpSync(join(ROOT, 'scripts/fixtures/backdrop-probe'), PROBE, { recursive: true })
const ENGINE = (spawnSync(CLAUDE, ['--version'], { encoding: 'utf8' }).stdout ?? '').trim().split(/\s+/)[0] ?? ''

// Every request any run makes, and those that would have reached a model.
const requests = []
const recorder = (req, _body, res) => {
  requests.push(`${req.method} ${req.url}`)
  res.writeHead(503, { 'content-type': 'application/json' })
  res.end('{"type":"error","error":{"type":"api_error","message":"recorder"}}')
}

const pane = screen => screen.split('\n').map(line => line.slice(line.indexOf('│') + 1)).join('\n')
const storeOf = config => {
  const folder = join(config, 'plugins/store')
  const file = existsSync(folder) ? readdirSync(folder).find(name => name.startsWith('skyggn_')) : undefined
  return file ? storeEntries(readFileSync(join(folder, file), 'utf8')) : undefined
}
const readLog = file => (existsSync(file) ? readFileSync(file, 'utf8') : '')

// A press can land between two draws, so it is sent again, but only once the screen has had time to answer.
async function pressUntil(session, words, shown, what) {
  for (let tries = 1; ; tries++) {
    await session.clickText(words)
    try {
      return await session.until(shown, 4000, what)
    } catch (err) {
      if (tries === 3) throw err
    }
  }
}

// The probe asked, and its answer number `n` read off the screen.
async function ask(session, words, n) {
  await session.type(`/backdrop-probe ${words}`)
  const screen = await session.until(s => probeAnswers(s).some(a => a.n === n), 20000, `the probe's answer ${n}`)
  return { screen, answer: probeAnswers(screen).find(a => a.n === n) }
}

// One interactive session: the probe's clear after the start, the pane's foot, and with `press` a palette
// picked in the look fold, the store read and the probe's clear asked again.
async function interactive(name, options, press) {
  const debug = join(scratch, `${name}.debug.log`)
  const run = { clears: [], id: '', foot: false, screenErrors: [], debugErrors: [] }
  const screens = []
  let session
  try {
    session = live = await startSession(ROOT, recorder, ['--plugin-dir', PROBE, '--debug-file', debug], settingsOf(options))
    const first = await ask(session, 'id clear', 1)
    screens.push(first.screen)
    run.id = first.answer.id
    run.clears.push(first.answer.clears[0])
    run.storeAtStart = storeOf(session.config)
    await session.type('/skyggn')
    const opened = await session.until(s => /skyggn \d+\.\d+\.\d+/.test(pane(s)), 15000, "the pane's foot")
    screens.push(opened)
    run.foot = pane(opened).includes(`skyggn ${VERSION}`)
    if (press) {
      await wait(800)
      await pressUntil(session, '▸ look', s => /pane colors: [^▾▴\n]+ ▾/.test(pane(s)), 'the look fold to open')
      await pressUntil(session, 'pane colors: ', s => /pane colors: [^▾▴\n]+ ▴/.test(pane(s)), "the palette's menu to open")
      // A click on an open menu's option was not seen to land in tmux; the keys pick as a person's keys do,
      // the menu holding the focus once a press opened it: one down from the default, then enter.
      await wait(500)
      session.keys('Down')
      await wait(300)
      session.keys('Enter')
      screens.push(await session.until(s => new RegExp(`pane colors: ${PICK} ▾`).test(pane(s)), 8000, `${PICK} to be picked`))
      run.picked = PICK
      const deadline = Date.now() + 10000
      while (!storeOf(session.config)?.length && Date.now() < deadline) await wait(300)
      // The set again goes after the pick is written.
      await wait(1500)
      run.store = storeOf(session.config)
      // The menu keeps the keys' focus after a pick: a click on the prompt's line gives it back.
      const rows = session.capture().split('\n')
      const prompt = rows.findLastIndex(line => line.startsWith('❯'))
      if (prompt < 0) throw new Error(`no prompt line on the screen:\n${rows.join('\n')}`)
      await session.click(4, prompt + 1)
      await wait(500)
      const second = await ask(session, 'clear', 2)
      screens.push(second.screen)
      run.clears.push(second.answer.clears[0])
    }
    screens.push(session.capture())
    run.debugErrors = debugErrors(readLog(debug))
  } catch (err) {
    run.broke = `${name}: ${String(err.message ?? err).split('\n')[0]}`
    if (session) screens.push(session.capture())
  } finally {
    run.screenErrors = [...new Set(screens.flatMap(screenErrors))]
    writeFileSync(join(OUT, `backdrop.${name}.txt`), screens.join('\n\n----\n\n'))
    try {
      session?.close()
    } catch (err) {
      console.log(`could not tidy up after a session: ${String(err.message ?? err)}`)
    }
    live = undefined
  }
  return run
}

// One print run (-p) of the probe's clear, in a throwaway config of its own, stopped after a minute.
async function printRun(name, options, port) {
  const config = join(scratch, `${name}.config`)
  const debug = join(scratch, `${name}.debug.log`)
  mkdirSync(config)
  writeFileSync(join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', customApiKeyResponses: { approved: [FAKE_KEY.slice(-20)], rejected: [] } }))
  writeFileSync(join(config, 'settings.json'), JSON.stringify(settingsOf(options)))
  // As startSession: a check started from inside Claude Code must not look like a child session.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|TMUX)/.test(k))),
    CLAUDE_CONFIG_DIR: config, ANTHROPIC_API_KEY: FAKE_KEY, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  }
  const child = spawn(CLAUDE, ['-p', '/backdrop-probe clear', '--plugin-dir', ROOT, '--plugin-dir', PROBE, '--debug-file', debug], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  let output = ''
  child.stdout.on('data', chunk => { output += chunk })
  child.stderr.on('data', chunk => { output += chunk })
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000)
  const code = await new Promise(done => child.on('close', (status, signal) => done(signal ? signal : status)))
  clearTimeout(timer)
  children.delete(child)
  writeFileSync(join(OUT, `backdrop.${name}.txt`), output)
  const answer = probeAnswers(output).at(-1)
  return { clears: answer?.clears ?? [], code, errors: [...screenErrors(output), ...debugErrors(readLog(debug))], ...(answer ? {} : { broke: `${name}: the probe gave no answer (exit ${code})` }) }
}

const server = createServer((req, res) => {
  let body = ''
  req.on('data', chunk => { body += chunk })
  req.on('end', () => recorder(req, body, res))
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const { port } = server.address()

const runs = {}
if (hasTheme(ENGINE)) {
  runs.aurora = await interactive('aurora', AURORA, true)
  runs.palette = await interactive('palette', { ...AURORA, backdropColors: 'palette' }, true)
  runs.none = await interactive('none', undefined, false)
  runs.printWith = await printRun('print-aurora', AURORA, port)
  runs.printNone = await printRun('print-none', undefined, port)
} else {
  runs.older = await interactive('older', { ...AURORA, backdropColors: 'palette' }, false)
  runs.printOlder = await printRun('print-older', { ...AURORA, backdropColors: 'palette' }, port)
}
server.close()

// What is still running of what the check started: a claude with the probe's copy on its line.
await wait(1000)
const left = (spawnSync('pgrep', ['-f', PROBE], { encoding: 'utf8' }).stdout ?? '').trim().split('\n').filter(Boolean).map(pid => `process ${pid}`)
const modelRequests = requests.filter(r => /\/v1\/messages/.test(r) && !/count_tokens/.test(r)).length
writeFileSync(join(OUT, 'backdrop.requests.txt'), requests.join('\n'))
const result = judge({ engine: ENGINE, version: VERSION, runs, requests: requests.length, modelRequests, left })
finish({ ...result, engine: ENGINE, runs })
