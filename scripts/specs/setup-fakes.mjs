// What the setup specs share: setup run on scratch files with every outside thing made up (runCase,
// kept), status --json's answer (statusFacts), Docker's verdicts, and setup in a process of its own,
// a group of its own, with a step's child under a signal (harness, childCase, underCtrlC).
// setup.spec.mjs and slow/setup-signals.spec.mjs use it.
// Not a spec: CI runs scripts/specs/*.spec.mjs and scripts/specs/slow/*.spec.mjs, and this file only
// serves them.
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { dockerVerdict } from '../lib/grafana.mjs'
import { runSetup, setupIo } from '../lib/setup.mjs'
import { cleanEnv } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SETUP = pathToFileURL(join(ROOT, 'scripts', 'lib', 'setup.mjs')).href

export const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-setup-spec-'))
export const wait = ms => new Promise(done => setTimeout(done, ms))
// A wait that gives up: `{ hung: true }` when `promise` has not settled within `ms`.
export const bounded = (promise, ms) => {
  let timer
  return Promise.race([promise, new Promise(done => { timer = setTimeout(() => done({ hung: true }), ms) })]).finally(() => clearTimeout(timer))
}
export const groupGone = pid => { try { process.kill(-pid, 0); return false } catch { return true } }
export const pidsOf = dir => { try { return readFileSync(join(dir, 'hang.pids'), 'utf8').split('\n').filter(Boolean).map(Number) } catch { return [] } }

// Docker's answers, as dockerVerdict judges them: one that answers, and no docker command.
export const COMPOSE_OK = { status: 0, stdout: 'Docker Compose version v5.7.0\n' }
export const DOCKER_OK = dockerVerdict(COMPOSE_OK, { status: 0, stdout: '29.9.3\n' })
export const DOCKER_ABSENT = dockerVerdict({ error: { code: 'ENOENT' } })
// Linux x86_64 (where the native stack runs), outside Windows' Linux side: where every step may be offered.
export const linux = { platform: 'linux', arch: 'x64', wsl: false }
// An answer of runCase that is a Ctrl-C, and one that is the end of input.
export const CTRL_C = Symbol('Ctrl-C')
export const EOF = Symbol('end of input')

// status --json's answer for a stack `UP`-like state.
export function statusFacts({ up, way = 'native', exportOn = up, remote = false, alone = false }) {
  const whose = up ? { native: 'this', docker: 'docker', other: 'other' }[way] : null
  const on = 'on, to http://127.0.0.1:4318'
  // with the stores off, as status --json says alloy alone: its one service, and the remote it needs
  const services = alone ? ['otelcol'] : ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana']
  return {
    shape: 1,
    ...(alone ? { stores: 'off' } : {}),
    services: services.map(service => ({ service, up, whose })),
    settings: exportOn ? { claude: on, skyggn: on } : { claude: 'off', skyggn: 'off' },
    forward: remote || alone ? { url: 'https://otlp-gateway-made-up.example/otlp' } : null,
  }
}

// A run of setup on scratch files, everything else made up: `answers` to its questions in order
// (CTRL_C, EOF), `status` the answers of each status read in order (the last one stays), `children`
// what a step's child gives (`{ code }`, `{ interrupted }`...) by its words, `docker` the verdict,
// `translated` whether sysctl says this Node runs translated (asked on darwin-x64 alone).
export function runCase({ answers = [], status = [statusFacts({ up: false })], children = () => ({ code: 0, signal: null, error: null }), flags = {}, docker = DOCKER_ABSENT, volumes = { found: false },
  system = linux, settingsFile, settingsText, env = {}, tokenThere = false, nodeVersion = 'v22.23.4', here = {}, claude = { path: '/usr/local/bin/claude', desktop: false },
  alloyCached = false, windowsSide = false, root = ROOT, saved, translated = false } = {}) {
  const dir = scratch()
  const file = settingsFile ?? join(dir, 'settings.json')
  if (settingsText !== undefined) writeFileSync(file, settingsText)
  // what the config file remembers, as start would have saved it
  if (saved !== undefined) writeFileSync(join(dir, 'grafana.json'), `${JSON.stringify(saved, null, 2)}\n`)
  const printed = []
  const asked = []
  const seen = []
  const spawned = []
  let reads = 0
  let dockerAsked = 0
  let volumesAsked = 0
  let code
  const signals = new EventEmitter()
  const vars = { HOME: join(dir, 'home'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'), ...env }
  for (const k of Object.keys(vars)) if (vars[k] === undefined) delete vars[k]
  const io = setupIo({
    env: vars,
    flags, root, ...system, isTTY: !flags.yes, nodeVersion, version: '0.0.0-spec',
    print: line => { printed.push(line); seen.push(line) },
    signals,
    exit: c => { throw new Error(`exit ${c}`) },
    ask: async q => {
      asked.push(q)
      seen.push(`? ${q}`)
      if (!answers.length) throw new Error(`asked more than the test answers: ${q}`)
      const a = answers.shift()
      return a === CTRL_C ? null : a === EOF ? undefined : a
    },
    spawnStep: async args => {
      spawned.push(args)
      return { code: 0, signal: null, error: null, interrupted: false, ...children(args, { config: join(dir, 'grafana.json') }) }
    },
    readStatus: async () => {
      reads++
      const s = status[Math.min(reads - 1, status.length - 1)]
      return s && s.why ? s : s ? { facts: s } : { why: 'status gave no answer in 200 s' }
    },
    dockerVerdict: async () => { dockerAsked++; return docker },
    volumes: async () => { volumesAsked++; return volumes },
    startFacts: () => here,
    tokenFile: () => join(dir, 'remote.token'),
    exists: f => (f === join(dir, 'remote.token') ? tokenThere : existsSync(f)),
    claude: () => claude,
    alloyCached: () => alloyCached,
    translated: async () => translated,
  })
  // this folder as if on a Windows drive, seen from the Linux side
  if (windowsSide) {
    const facts = io.settings
    io.settings = () => ({ ...facts(), windowsSide: true })
  }
  const done = runSetup(io).then(c => { code = c }).finally(() => rmSync(dir, { recursive: true, force: true }))
  return {
    done,
    code: () => code, printed: () => printed, asked: () => asked, seen: () => seen, spawned: () => spawned, reads: () => reads, dockerAsked: () => dockerAsked, volumesAsked: () => volumesAsked,
    file,
  }
}

// A case whose settings file is kept: in a folder of the test's own.
export async function kept(opts = {}) {
  const dir = scratch()
  const file = join(dir, 'settings.json')
  if (opts.settingsText !== undefined) writeFileSync(file, opts.settingsText)
  try {
    const c = runCase({ ...opts, settingsFile: file, settingsText: undefined })
    await c.done
    const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined
    return { ...c, text }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// A run of setup in a process of its own (a group of its own, as a terminal's job is), every
// outside thing real but for what each of status, start, token and start --to runs: `programs`
// maps those to files. `answers` answer setup's own questions; with none, it asks the terminal.
export function harness(dir, { programs, answers, flags = {}, docker }) {
  const config = join(dir, 'harness.json')
  writeFileSync(config, JSON.stringify({ programs, answers, flags, docker, tokenFile: join(dir, 'remote.token') }))
  const file = join(dir, 'harness.mjs')
  writeFileSync(file, `import { readFileSync, existsSync } from 'node:fs'
import { runSetup, setupIo } from ${JSON.stringify(SETUP)}
const c = JSON.parse(readFileSync(${JSON.stringify(config)}, 'utf8'))
const which = args => (args[0] === 'status' ? 'status' : args[0] === 'token' ? 'token' : args.includes('--to') ? 'startTo' : 'start')
const io = setupIo({
  flags: c.flags, isTTY: true, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec',
  command: args => [c.programs[which(args)], args],
  ask: c.answers ? async q => { process.stdout.write(q + '\\n'); return c.answers.length ? c.answers.shift() : null } : undefined,
  dockerVerdict: c.docker ? async () => c.docker : undefined,
  volumes: async () => ({ found: false }),
  tokenFile: () => c.tokenFile,
})
process.exitCode = await runSetup(io)
`)
  return file
}

// A program that prints status --json's answer: up natively with the export on once `<dir>/up`
// is there, else down.
export function statusProgram(dir) {
  const file = join(dir, 'status-program')
  writeFileSync(file, `#!${process.execPath}
const fs = require('fs')
const up = fs.existsSync(${JSON.stringify(join(dir, 'up'))})
const on = 'on, to http://127.0.0.1:4318'
console.log(JSON.stringify({ shape: 1, services: ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'].map(service => ({ service, up, whose: up ? 'this' : null })),
  settings: up ? { claude: on, skyggn: on } : { claude: 'off', skyggn: 'off' }, forward: null }))
`, { mode: 0o755 })
  return file
}

// Starts the harness detached (its own group), waits until the step's child has written its pid,
// sends `sigints` Ctrl-Cs to setup's group, `gap` ms apart, and waits for setup's end.
export async function underCtrlC(dir, env, file, { sigints = 1, gap = 1000, within = 10000, signal = 'SIGINT' } = {}) {
  const child = spawn(process.execPath, [file], { env, cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', d => { text += d })
  child.stderr.on('data', d => { text += d })
  const ended = new Promise(done => child.on('exit', (code, signal) => done({ code, signal })))
  const t0 = Date.now()
  while (!pidsOf(dir).length && Date.now() - t0 < 10000) await wait(50)
  await wait(300)
  const seen = []
  for (let i = 0; i < sigints; i++) {
    if (i) {
      await wait(gap)
      seen.push(await bounded(ended, 0))
    }
    try { process.kill(-child.pid, signal) } catch {}
  }
  const sent = Date.now()
  const end = await bounded(ended, within)
  return { end, text: () => text, took: Date.now() - sent, seen, pid: child.pid }
}

// The three steps whose child gets the terminal, each set up to reach its child.
export const CHILD_STEPS = {
  'step 2\'s start': { answers: ['y', 'y'], flags: { native: true }, key: 'start', at: 'step 2 (the stack)', up: false },
  'step 3\'s token': { answers: ['y', 'y'], key: 'token', at: 'step 3 (the remote)', up: true },
  'step 3\'s start --to': { answers: ['y', 'https://otlp-gateway-made-up.example/otlp', '135791', ''], key: 'startTo', at: 'step 3 (the remote)', up: true, token: true },
}

export function childCase(name, program) {
  const step = CHILD_STEPS[name]
  const dir = scratch()
  const env = cleanEnv(dir)
  const bin = env.PATH
  const programs = { status: statusProgram(dir), start: join(bin, 'start-ok'), token: join(bin, 'token-ok'), startTo: join(bin, 'start-to-ok') }
  for (const k of ['start-ok', 'token-ok', 'start-to-ok']) writeFileSync(join(bin, k), `#!${process.execPath}\nprocess.exit(0)\n`, { mode: 0o755 })
  programs[step.key] = program(bin, `${step.key}-under-test`)
  if (step.up) writeFileSync(join(dir, 'up'), '')
  if (step.token) writeFileSync(join(dir, 'remote.token'), 'made-up\n', { mode: 0o600 })
  writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
  const file = harness(dir, { programs, answers: step.answers, flags: step.flags, docker: DOCKER_ABSENT })
  return { dir, env, file, step }
}
