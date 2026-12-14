// A real claude in tmux, kept away from the person's own setup: a throwaway config folder (or one
// the caller made), a fake key, and a local server as the API address, so no paid call can happen.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'

const FAKE_KEY = 'sk-ant-skyggn-ci-fake-key-0000000000000000'
const WIDTH = 110
export const HEIGHT = 44
// Which Claude Code to drive. SKYGGN_CLAUDE names another build, such as the Desktop app's own.
export const CLAUDE = process.env.SKYGGN_CLAUDE || 'claude'

export const wait = ms => new Promise(done => setTimeout(done, ms))

// How long a press or typed keys are given to show on the screen, and how often it is looked at
// meanwhile. A loaded machine can take seconds to draw what a quiet one draws at once.
export const PRESS_MS = 10000
// The bound for a press whose effect must show while what it presses still lives, such as the row
// of a worker that ends within seconds: draws took 130 to 420 ms on a loaded machine, so a press
// still unseen after this was lost, and is made again in time.
export const SHORT_PRESS_MS = 3000
export const TYPE_MS = 5000
const LOOK_MS = 100
// How long the pane stands unchanged before a press, and the longest a press waits for that. A
// press made while the pane is still being drawn again, such as on a button just drawn, is often
// not taken.
export const STILL_MS = 800
const STILL_BOUND_MS = 5000

// The pane's side of a screen: what stands right of the bar on each line, and nothing of a line with
// no bar, such as the prompt's and Claude Code's own list of agents under the dock.
export const paneOf = screen => screen.split('\n').map(line => (line.includes('│') ? line.slice(line.indexOf('│') + 1) : '')).join('\n')

// Waits until `region` of the screen, the pane's side unless another is named, has stood unchanged
// for `still` ms, or `bound` ms have passed.
async function steady(capture, region, still, bound, every) {
  const end = Date.now() + bound
  let last = region(capture())
  let since = Date.now()
  while (Date.now() - since < still && Date.now() < end) {
    await wait(every)
    const now = region(capture())
    if (now !== last) {
      last = now
      since = Date.now()
    }
  }
}

// A press that may be a toggle: once the pane (or `region`) stands still (`still`, up to
// `stillBound`), `press()`, then the screen (`capture()`) looked at until it is `shown`, and handed
// back. It is pressed again, once the pane stands still, only after `ms` have passed with the screen
// still reading as before the press (`lost`), so a press whose draw is slow is waited for, never
// pressed over. A screen that reads as neither at the bound is looked at once more `every` ms later,
// since one caught between two draws can read as anything; still neither, it fails, as does the last
// of `tries`.
export async function pressUntil({ press, capture, shown, lost, words, what, ms = PRESS_MS, tries = 3, still = STILL_MS, stillBound = STILL_BOUND_MS, region = paneOf, every = LOOK_MS }) {
  if (typeof lost !== 'function') throw new TypeError(`pressing ${words} needs lost: how the screen reads when the press did not land`)
  for (let n = 1; ; n++) {
    await steady(capture, region, still, stillBound, every)
    try {
      await press()
    } catch (err) {
      // What it presses left the screen as it was pressed again: the earlier press may have landed.
      const screen = capture()
      if (n > 1 && shown(screen)) return screen
      throw err
    }
    const deadline = Date.now() + ms
    let screen
    for (;;) {
      screen = capture()
      if (shown(screen)) return screen
      if (Date.now() >= deadline) break
      await wait(every)
    }
    if (!lost(screen)) {
      await wait(every)
      screen = capture()
      if (shown(screen)) return screen
    }
    if (n >= tries) throw new Error(`pressing ${words} never showed ${what}. Last screen:\n${screen}`)
    if (!lost(screen)) throw new Error(`pressing ${words} showed neither ${what} nor the screen before the press. Screen:\n${screen}`)
  }
}

// Keys sent (`send(line)`), then Enter (`enter()`) once the screen shows the line once more than it
// did before them, so the Enter reaches the engine after the keys it has taken. A screen that never
// shows them in `ms` gets the Enter all the same: what the caller waits for next says what came of it.
export async function typeLine({ line, send, enter, capture, ms = TYPE_MS, every = LOOK_MS / 2 }) {
  const count = screen => screen.split(line).length - 1
  const before = count(capture())
  send(line)
  const deadline = Date.now() + ms
  while (count(capture()) <= before && Date.now() < deadline) await wait(every)
  enter()
}

// Whether a process of that id is still there. No id, no process.
function isRunning(pid) {
  if (!(pid > 0)) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// Ends the tmux server on `socket`, removes its socket file, and waits up to 5 s for the process in
// its pane to end. tmux is reached with `env`, the environment it was started with: with no TMUX
// variable, as a session starts it, its socket is looked for where it is. The server leaves the
// socket file behind, which goes with it. A socket with no server answers nothing, and is let be.
export function stopServer(socket, env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TMUX/.test(k)))) {
  const [pane, ...path] = String(spawnSync('tmux', ['-L', socket, 'display-message', '-p', '-t', 'ci', '#{pane_pid} #{socket_path}'], { encoding: 'utf8', env }).stdout ?? '').trim().split(' ')
  const pid = Number(pane)
  const sock = path.join(' ')
  spawnSync('tmux', ['-L', socket, 'kill-server'], { env })
  if (sock && isAbsolute(sock)) rmSync(sock, { force: true })
  for (let tries = 0; tries < 50 && isRunning(pid); tries++) spawnSync('sleep', ['0.1'])
}

export function toolsMissing() {
  if (spawnSync('tmux', ['-V']).status !== 0) return 'tmux is not installed'
  if (spawnSync(CLAUDE, ['--version']).status !== 0) return `${CLAUDE} did not run`
  return ''
}

// `answer(req, body, res)` stands in for the API. `flags` go to claude. `promptMs` is how long
// claude gets to show its prompt. `account` is put in the throwaway config as the signed-in account
// Claude Code would keep there (made-up values only), so its export names it as it names a real one;
// `oauthToken`, a made-up one, signs in by it instead of the fake key. Only ever run with no
// network but loopback (scripts/probes/wire-capture.mjs runs itself so), since a sign-in may be checked.
// The command line tmux starts claude with: the throwaway config, the fake key (or `oauthToken`),
// the local server as the API's address, telemetry and other outside traffic off, then the session's
// own variables (`env`, { NAME: value }), then the build with the mod and `flags`. A name is one
// of SESSION_VARIABLES, so none can point the engine, its export or its traffic anywhere but the
// local stand-in (a provider's switch, a proxy, an API's or an exporter's address); a value letters,
// digits and . _ : / -: anything else throws, so nothing in one is split or read by the shell. `root`
// null writes no --plugin-dir: the session loads what its config installed. Pure.
export const SESSION_VARIABLES = ['CLAUDE_CODE_ENTRYPOINT']
export function sessionCommand({ config, port, oauthToken, root, flags = [], env = {} }) {
  const own = Object.entries(env).map(([name, value]) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error(`a session's variable is named in capitals, digits and _: not ${JSON.stringify(name)}`)
    if (!SESSION_VARIABLES.includes(name)) throw new Error(`a session's variable is one of ${SESSION_VARIABLES.join(', ')}: not ${name}`)
    if (typeof value !== 'string' || !/^[A-Za-z0-9._:/-]+$/.test(value)) throw new Error(`the session's variable ${name} holds letters, digits and . _ : / - alone: not ${JSON.stringify(value)}`)
    return ` ${name}=${value}`
  }).join('')
  return `env CLAUDE_CONFIG_DIR=${config} ${oauthToken ? `CLAUDE_CODE_OAUTH_TOKEN=${oauthToken}` : `ANTHROPIC_API_KEY=${FAKE_KEY}`} ANTHROPIC_BASE_URL=http://127.0.0.1:${port} DISABLE_TELEMETRY=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1${own} ${CLAUDE}${root === null ? '' : ` --plugin-dir ${root}`} ${flags.join(' ')}`
}

// The folders a session's throwaway config trusts: `root`, `cwd` and every folder above each.
// The engine may warn under the prompt, in three lines, of workflows it did not load from an
// untrusted folder above the session's (one that holds a saved workflow): in a short terminal
// those lines take the rows the band draws on. Pure.
export function trustedFolders(root, cwd = root) {
  const above = p => { const out = []; for (let at = p; ; at = dirname(at)) { out.push(at); if (dirname(at) === at) return out } }
  return [...new Set([root, cwd].flatMap(above))]
}

// `cwd` opens the session in another folder than `root` (trusted too); the mod is still `root`'s.
// `env` sets variables of the session's own on its command line (sessionCommand), such as the entry
// point a build names its export by; the CLAUDE* variables of the shell the check runs in stay out.
// The session hands back its throwaway `config` folder, so a check can read what the engine kept there
// (a mod's store under `plugins/store/`) before `close` removes it. `config` given names a folder the
// caller made and keeps, such as one `claude plugin install` wrote: its settings file is left as it is,
// its .claude.json gets the session's keys over its own (its trusted folders kept), and `close` leaves
// the folder. With `root` null the session loads no folder by --plugin-dir, and opens in `cwd`.
// `onStart(close)` gets the session's close as soon as tmux has started, before the wait for the
// prompt, so a caller stopped in that wait (by a signal or its own bound) can end tmux and claude.
export async function startSession(root, answer, flags = [], settings = {}, { promptMs = 30000, account, oauthToken, cwd = root, env: own = {}, config: given, onStart } = {}) {
  // a variable it refuses, or a session with no folder to open in, is refused before anything is made
  sessionCommand({ config: '', port: 0, root, flags, env: own })
  if (typeof cwd !== 'string') throw new Error(`a session opens in a folder: give root or cwd, not ${JSON.stringify(cwd)}`)
  const socket = `skyggn-ci-${process.pid}`
  const config = given ?? mkdtempSync(join(tmpdir(), 'skyggn-ci-'))
  const kept = given && existsSync(join(config, '.claude.json')) ? JSON.parse(readFileSync(join(config, '.claude.json'), 'utf8')) : {}
  writeFileSync(join(config, '.claude.json'), JSON.stringify({
    ...kept,
    hasCompletedOnboarding: true,
    theme: 'dark',
    customApiKeyResponses: { approved: [FAKE_KEY.slice(-20)], rejected: [] },
    projects: { ...kept.projects, ...Object.fromEntries(trustedFolders(root ?? cwd, cwd).map(p => [p, { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true }])) },
    ...(account ? { oauthAccount: account } : {}),
  }))
  if (!given) writeFileSync(join(config, 'settings.json'), JSON.stringify(settings))
  // A check started from inside Claude Code must not look like a child session.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|TMUX)/.test(k)))
  const tmux = (...args) => execFileSync('tmux', ['-L', socket, ...args], { encoding: 'utf8', env })

  const requests = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      requests.push(`${req.method} ${req.url}`)
      answer(req, body, res)
    })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()

  // claude goes on writing its config for a moment after it is told to go. A throwaway folder is
  // removed once claude has gone (stopServer waits for it): removed sooner, it comes back, or its
  // removal fails half way. A second call does nothing.
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    stopServer(socket, env)
    server.close()
    if (!given) rmSync(config, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
  tmux('start-server', ';', 'set-option', '-g', 'remain-on-exit', 'on', ';', 'new-session', '-d', '-s', 'ci', '-x', String(WIDTH), '-y', String(HEIGHT), '-c', cwd,
    sessionCommand({ config, port, oauthToken, root, flags, env: own }))
  // tmux and claude are up: the caller holds close from here, so a stop while the prompt is awaited
  // can end them
  onStart?.(close)

  const capture = () => tmux('capture-pane', '-p', '-t', 'ci')
  const until = async (test, ms, what) => {
    const deadline = Date.now() + ms
    for (;;) {
      const screen = capture()
      if (test(screen)) return screen
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}. Last screen:\n${screen}`)
      await wait(300)
    }
  }
  const type = line => typeLine({ line, capture, send: keys => tmux('send-keys', '-t', 'ci', '-l', keys), enter: () => tmux('send-keys', '-t', 'ci', 'Enter') })
  // A left click at a screen cell, as a terminal reports one. Both are counted from 1.
  const click = async (column, row) => {
    for (const end of ['M', 'm']) {
      tmux('send-keys', '-t', 'ci', '-l', `\u001b[<0;${column};${row}${end}`)
      await wait(60)
    }
  }
  // Clicks the first place the words show in the pane, right of the bar: never on a line with no bar,
  // where Claude Code's own list of agents under the dock can name the same agent.
  const clickText = async words => {
    const rows = capture().split('\n')
    const at = rows.map(line => (line.includes('│') ? line.indexOf(words, line.indexOf('│') + 1) : -1))
    const row = at.findIndex(column => column >= 0)
    if (row < 0) throw new Error(`nothing in the pane says ${words}. Screen:\n${rows.join('\n')}`)
    await click([...rows[row].slice(0, at[row])].length + 2, row + 1)
  }
  // The words pressed where they first show in the pane (`at`, another click, in their place), until
  // the screen shows what the press does: pressUntil, with its `lost`, its bounds (`ms`, `tries`,
  // `still`) and `region`.
  const press = (words, shown, what, { at = () => clickText(words), ...bounds } = {}) => pressUntil({ press: at, capture, shown, words, what, ...bounds })
  // /skyggn typed, and the screen once the pane's foot names the mod's version.
  const openPane = async (ms = 20000) => {
    await type('/skyggn')
    return until(screen => /skyggn \d+\.\d+\.\d+/.test(paneOf(screen)), ms, "the pane's foot")
  }
  const keys = (...names) => tmux('send-keys', '-t', 'ci', ...names)
  // The terminal at another size. Under 110 columns a pane leaves the dock for a box above the prompt.
  const resize = (width, height) => tmux('resize-window', '-t', 'ci', '-x', String(width), '-y', String(height))
  // A session that never shows its prompt is handed to no caller, so none can close it: what
  // was started is tidied up here, and the caller hears why.
  try {
    await until(s => /❯|>\s/.test(s), promptMs, 'the prompt')
  } catch (err) {
    close()
    throw err
  }
  await wait(1500)
  return { capture, until, type, click, clickText, press, openPane, keys, resize, close, requests, config }
}
