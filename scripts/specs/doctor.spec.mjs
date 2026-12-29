// doctor: every value of every line against whether it is to fix, what it never prints and never
// reads, the environment its gcx children get, and that a run writes nothing. A child it waits on
// failing and never answering, a stop at a signal while one waits, and the lines' order whatever order
// the waits end in, are in slow/doctor-children.spec.mjs. Its children are the fakes of fakes.mjs on a PATH of their own; no real
// claude, gcx or docker is run.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as realFs from 'node:fs'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { run } from '../lib/child.mjs'
import { FIXES, LINES, TESTED, VALUES, doctor, gather, judge, judgeLine, scrub, secretsOf, summary } from '../lib/doctor.mjs'
import { GCX_VARIABLES, GRAFANA_OVERRIDES, gcxVariableRefusal, isSet, targetFile } from '../lib/grafana-cloud.mjs'
import { downloadOf, config, configDirRefusal, dockerFix, dockerVerdict, exportState, managedLine, managedOffLine, mb, PROXY_SAID, versionsOf } from '../lib/grafana.mjs'
// the downloads of the system the facts below fake, Linux x86_64, unless a case names another
const DOWNLOAD = downloadOf('linux-x64')
import { CLI, GCX_VERSION, GCX_VIEW, GCX_VIEW_BROWSER, doctorRun, fakeCache, fakeClaude, fakeDocker, fakeGcx, inGroup, ioOf, lineOf, ok, pause, program, readLogger, statusOf, userFile, world } from './fakes.mjs'
import { cliAsync, startCase, strangerStack } from './grafana-fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MANIFEST = JSON.parse(readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'))

// --- status --json, as doctor reads it ---

const URL_MADE_UP = 'https://otlp-gateway-made-up.example/otlp'
// A remote as status --json gives it, sending usage and sessions; `state` is Alloy's count.
const forwardOf = (state, { answers = true, url = URL_MADE_UP, label = 'planted-label' } = {}) => ({
  url, user: '135791', share: ['usage', 'sessions'], running: null, label, tokenFile: '/home/you/.config/skyggn/remote.token',
  token: null, tokenRead: false, replaced: false, answers, state, where: '/home/you/.local/share/skyggn/grafana/alloy/queue-0123456789ab', port: 12345,
})
const STATE = { waiting: 0, capacity: 1000, sent: 412, full: 0, dropped: {}, attempts: { 200: 412, 'context.deadlineExceededError': 3 } }
// What status --json says with the stores off: Alloy alone, `whose` or null for down, and the remote.
function aloneStatusOf({ whose = 'this', forward = forwardOf(STATE), claude = 'on, to http://127.0.0.1:4318', skyggn = 'on, to http://127.0.0.1:4318' } = {}) {
  return {
    shape: 1, skyggn: MANIFEST.version, stores: 'off',
    services: [{ service: 'otelcol', shown: 'alloy alone', up: whose !== null, address: 'http://127.0.0.1:4318', whose, from: null }],
    data: { docker: false, folder: '/home/you/.local/share/skyggn/grafana', bytes: 98000, storesKept: false },
    keeps: null, identity: 'drop', machine: 'on', gpu: { on: false, poller: null }, forward,
    settings: { file: '/home/you/.claude/settings.json', claude, skyggn, reports: 'off' },
    last: null, unlisted: [],
  }
}
// The config file keeps the stores off, and status says Alloy alone as `o` gives it.
const alone = (o = {}) => f => tok({})(Object.assign(f, { stores: 'off', saved: { forward: forwardOf(null), error: null }, status: { json: aloneStatusOf(o) } }))

// --- the table: every value of every line, from planted facts ---

const HOME = '/home/you'
const HERE = '/home/you/tools/skyggn'
// A WSL machine with the native stack up, the export on, the mod loaded, gcx set up: nothing to fix.
function base() {
  return {
    version: MANIFEST.version, root: HERE, rootReal: HERE, home: HOME, node: '22.23.4', platform: 'linux', arch: 'x64', wsl: true,
    native: { here: true, cache: `${HOME}/.cache/skyggn/grafana`, have: 5, alloy: true, tar: true, dataDir: `${HOME}/.local/share/skyggn/grafana` },
    docker: { kind: 'absent', why: 'no Docker here', line: '' },
    project: 'skyggn-grafana',
    claude: { path: '/usr/local/bin/claude', answer: ok('2.1.341 (Claude Code)'), ms: 10000 },
    mod: { file: `${HOME}/.claude/settings.json`, configDir: false, exists: true, error: null, entries: [{ path: HERE, isThis: true, other: null }], shell: undefined, options: undefined },
    optionTypes: MANIFEST.userConfig,
    endpoint: 'http://127.0.0.1:4318',
    wanted: true, way: 'native',
    saved: { forward: null, error: null },
    status: { json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318', last: { claude: { at: new Date(Date.now() - 120_000).toISOString() }, skyggn: { at: new Date(Date.now() - 40_000).toISOString() } } }) },
    token: { file: `${HOME}/.config/skyggn/remote.token`, remote: false, how: 'node scripts/grafana.mjs token', st: null },
    uid: 1000,
    bin: { path: `${HOME}/.npm/bin/skyggn`, real: `${HERE}/scripts/grafana.mjs`, kind: 'this' },
    gcx: { path: '/usr/local/bin/gcx', version: ok(GCX_VERSION), ms: 10000 },
    gcxConfig: { layers: [{ type: 'user', file: `${HOME}/.config/gcx/config.yaml`, mode: 0o600 }], ignored: [], workdir: null, ran: true, paths: ok('[{"type":"user"}]'), view: ok(JSON.stringify(GCX_VIEW)), ms: 10000, mac: false },
    gcxEnv: gcxEnvOf({}),
    managed: { file: '/etc/claude-code/managed-settings.json', env: {} },
    cloud: { dir: `${HOME}/.config/skyggn/targets`, files: [{ name: 'made-up.json', mode: 0o600 }] },
    now: Date.now(),
  }
}
// Facts whose managed env is `{ name: [value, file] }`.
const managedIs = vars => f => Object.assign(f, { managed: { file: '/m.json', env: Object.fromEntries(Object.entries(vars).map(([k, [value, file]]) => [k, { value, file }])) } })
// an Intel Mac, where the native stack does not run; `apple` is a Mac with Apple silicon, where it does
const macOS = f => Object.assign(f, { platform: 'darwin', arch: 'x64', wsl: false, native: { ...f.native, here: false } })
const apple = f => Object.assign(f, { platform: 'darwin', arch: 'arm64', wsl: false })
const linux = f => Object.assign(f, { wsl: false })
const tok = st => f => Object.assign(f, { token: { ...f.token, remote: true, st: { isFile: true, uid: 1000, mode: 0o600, size: 30, ...st } } })
const claudeSays = text => f => Object.assign(f, { claude: { ...f.claude, answer: ok(text) } })
const options = o => f => Object.assign(f, { mod: { ...f.mod, options: o } })
// skyggn installed by name on in the settings (enabledPlugins["skyggn@skyggn"]), and the mod's other facts
const installed = o => f => Object.assign(f, { mod: { ...f.mod, installed: true, ...o } })
const CLONE_HOW = 'clone skyggn and run setup there \\(README\\.md, Install\\)'
const PROJECT = 'an install by name for one project is in that project\'s settings, which doctor does not read'
const status = s => f => Object.assign(f, { status: s })
// status's line for skyggn where its address is one the mod does not send to, or one read apart; the keys that can hold
// skyggn's address, `refused` the facts where some hold such a one; and what doctor's export line then adds
const UNSENT = 'not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack'
const UNSENT_APART = 'not sending: otlpEndpoint holds a \\ or an @ after a / past its //; write a / \\ or @ in a name or password as %2F %5C %40'
const [AT_PLAIN, AT_INLINE, AT_INSTALLED] = ['skyggn', '"skyggn@inline"', '"skyggn@skyggn"'].map(id => `pluginConfigs.${id}.options.otlpEndpoint`)
const refused = (...keys) => f => Object.assign(f, { mod: { ...f.mod, refused: keys } })
const elsewhere = f => Object.assign(f, { mod: { ...f.mod, elsewhere: true } })
const FORCE = `${AT_PLAIN} holds an address skyggn does not send to: on and start replace it only with --force, and then say where the old one is`
const FORCE_BOTH = `${AT_PLAIN} and ${AT_INLINE} hold an address skyggn does not send to: on and start replace them only with --force, and then say where the old ones are`
const SET_IT = `${AT_INSTALLED} holds an address skyggn does not send to: set it in /config to http://127.0.0.1:4318, the stack's, or empty it`
const OWN_OPTION = 'skyggn installed by name reads its own otlpEndpoint, which on and start do not write: set it in /config to http://127.0.0.1:4318'
// a pattern that takes these words and nothing else
const just = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
// status --json with one service read as cannot tell whose: down, as status says it then
const whoseUnknown = (json, service) => ({ ...json, services: json.services.map(x => (x.service === service ? { ...x, up: false, whose: 'unknown' } : x)) })
const view = v => f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, view: ok(JSON.stringify(v)) } })
const layers = (...l) => f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, layers: l } })
const ignored = (...l) => f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, ignored: l } })
const noGcx = f => Object.assign(f, { gcx: { path: null }, gcxConfig: null })
// gather's gcxEnv fact for an environment, as gather makes it
const gcxEnvOf = env => ({ set: [...GCX_VARIABLES, ...GRAFANA_OVERRIDES].filter(k => isSet(env, k)), refusal: gcxVariableRefusal(env), config: isSet(env, 'GCX_CONFIG'), telemetry: env.GCX_TELEMETRY, dnt: env.DO_NOT_TRACK })
const vars = env => f => Object.assign(f, { gcxEnv: gcxEnvOf(env) })
const DOCKER_OK = { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' }
const hang = { code: null, signal: 'SIGKILL', stdout: '', stderr: '', timedOut: true }

// [label, kind, fix, change to the base facts, the key words (a pattern)]: each line's every value, and
// whether it is to fix as the table of doctor's lines says, written here on its own. The key words are
// the line's start (its value or state) and what to fix, never the whole printed line.
const CASES = [
  ['node', 'ok', false, f => f, /^22\.23\.4/],
  ['node', 'old', true, f => Object.assign(f, { node: '21.7.3' }), /^21\.7\.3.*nodejs\.org, or nvm/],
  ['node', 'old', true, f => Object.assign(f, { node: '18.19.1' }), /^18\.19\.1/],
  // the minor version counts, and a version with its v is printed without it
  ['node', 'old', true, f => Object.assign(f, { node: '22.17.1' }), /^22\.17\.1.* Node 22\.18 or later/],
  ['node', 'old', true, f => Object.assign(f, { node: 'v22.9.0' }), /^22\.9\.0/],
  ['node', 'ok', false, f => Object.assign(f, { node: '22.18.0' }), /^22\.18\.0/],
  ['node', 'ok', false, f => Object.assign(f, { node: 'v23.0.0' }), /^23\.0\.0/],
  ['system', 'wsl', false, f => f, /^Windows, in WSL \(Linux x86_64\)$/],
  ['system', 'linux', false, f => Object.assign(linux(f), { arch: 'arm64' }), /^Linux arm64/],
  ['system', 'macos', false, macOS, /^macOS x86_64/],
  ['system', 'macos', false, apple, /^macOS arm64/],
  // an Intel Node on Apple silicon says x64: the Mac is named as it is
  ['system', 'macos', false, f => Object.assign(macOS(f), { translated: true }), /^macOS on Apple silicon \(this Node is the Intel build\)$/],
  ['system', 'other', false, f => Object.assign(f, { platform: 'freebsd', wsl: false }), /^freebsd x86_64/],
  ['system', 'windows-side', true, f => Object.assign(f, { rootReal: '/mnt/c/Users/you/skyggn' }), /this folder is on a Windows drive.*clone it in your home in WSL/],
  ['native', 'ready', false, f => f, /^the stack can run here without Docker.*its 5 programs and Alloy are in ~\/\.cache\/skyggn\/grafana/],
  ['native', 'ready', false, f => Object.assign(f, { native: { ...f.native, alloy: false } }), /its 5 programs are in/],
  ['native', 'none', false, f => Object.assign(f, { native: { ...f.native, have: 0 } }), new RegExp(`^none of its programs yet: the first native start downloads about ${mb(DOWNLOAD.native)} MB, and Alloy ${mb(DOWNLOAD.alloy)} MB more to forward$`)],
  // on Linux arm64 too, with its own figures
  ['native', 'none', false, f => Object.assign(linux(f), { arch: 'arm64', native: { ...f.native, have: 0 } }), /^none of its programs yet: the first native start downloads about 704 MB, and Alloy 163 MB more to forward$/],
  ['native', 'some', false, f => Object.assign(f, { native: { ...f.native, have: 2 } }), /^2 of 5 of its programs are in ~\/\.cache\/skyggn\/grafana.*the next native start downloads the rest/],
  ['native', 'notar', true, f => Object.assign(f, { native: { ...f.native, have: 0, tar: false } }), /^no tar on the PATH.*the native start unpacks with it/],
  // no tar where start takes Docker's way (no way remembered, Docker answers), or the stack is not wanted: nothing to fix
  ['native', 'notar', false, f => Object.assign(f, { way: undefined, native: { ...f.native, have: 0, tar: false }, docker: { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' } }), /^no tar/],
  ['native', 'notar', false, f => Object.assign(f, { native: { ...f.native, have: 0, tar: false }, wanted: false }), /^no tar/],
  // the native way remembered: start takes it though Docker answers, and fails at the unpacking
  ['native', 'notar', true, f => Object.assign(f, { native: { ...f.native, have: 0, tar: false }, docker: { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' } }), /^no tar/],
  // no way remembered, Docker answering, the native stores' data there: start takes the native way
  ['native', 'notar', true, f => Object.assign(f, { way: undefined, native: { ...f.native, have: 0, tar: false, data: true }, docker: { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' } }), /^no tar/],
  // a native stack of this command's partly up, Docker remembered and answering: start finishes it natively
  ['native', 'notar', true, f => Object.assign(f, { way: 'docker', ours: 2, native: { ...f.native, have: 0, tar: false }, docker: { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' } }), /^no tar/],
  // all five here: tar is not needed
  ['native', 'ready', false, f => Object.assign(f, { native: { ...f.native, tar: false } }), /^the stack can run here/],
  ['native', 'elsewhere', false, macOS, /^not on an Intel Mac: the stack runs under Docker$/],
  // an Intel Node on Apple silicon says x64: the arm64 one runs the stack natively
  ['native', 'intel-node', false, f => Object.assign(macOS(f), { translated: true }), /^this Node is built for Intel, and the arm64 one runs the stack natively \(nodejs\.org\)$/],
  ['native', 'intel-node', false, f => alone()(Object.assign(macOS(f), { translated: true })), /^this Node is built for Intel/],
  // a Mac with Apple silicon: the native stack, with the Mac's own figures
  ['native', 'none', false, f => Object.assign(apple(f), { native: { ...f.native, have: 0 } }), /^none of its programs yet: the first native start downloads about 741 MB, and Alloy 98 MB more to forward$/],
  ['native', 'ready', false, apple, /^the stack can run here without Docker: its 5 programs and Alloy are in ~\/\.cache\/skyggn\/grafana$/],
  // Linux of an arch with no entry in SYSTEMS
  ['native', 'elsewhere', false, f => Object.assign(linux(f), { arch: 'riscv64', native: { ...f.native, here: false } }), /^not on Linux riscv64.*the stack runs under Docker/],
  ['docker', 'ok', false, f => Object.assign(f, { docker: { ok: true, kind: 'ok', compose: 'Docker Compose version v5.7.0' } }), /^answers.*Docker Compose version v5\.7\.0/],
  // no way remembered, the native stores' data and this command's volumes both there: start stops, naming both flags
  ['docker', 'both', true, f => Object.assign(f, { way: undefined, docker: DOCKER_OK, volumes: true, native: { ...f.native, data: true } }),
    /^answers.*start --native or start --docker says which to start/],
  // ... with one of the two alone, or a way remembered, start does not stop: nothing to fix
  ['docker', 'ok', false, f => Object.assign(f, { way: undefined, docker: DOCKER_OK, volumes: false, native: { ...f.native, data: true } }), /^answers/],
  ['docker', 'ok', false, f => Object.assign(f, { way: undefined, docker: DOCKER_OK, volumes: true, native: { ...f.native, data: false } }), /^answers/],
  ['docker', 'ok', false, f => Object.assign(f, { way: 'native', docker: DOCKER_OK, volumes: true, native: { ...f.native, data: true } }), /^answers/],
  ['docker', 'absent', false, f => f, /^no docker command.*the native stack needs none/],
  ['docker', 'nocompose', false, f => Object.assign(f, { docker: { kind: 'nocompose' } }), /^docker compose does not answer.*the native stack needs none/],
  ['docker', 'refused', false, f => Object.assign(f, { docker: { kind: 'refused' } }), /^refuses this shell.*the native stack needs none/],
  ['docker', 'nodaemon', false, f => Object.assign(f, { docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*the native stack needs none/],
  // where the native stack cannot run, Docker is to fix only when the stack is wanted
  ['docker', 'absent', true, macOS, /^no docker command.*install Docker/],
  ['docker', 'nocompose', true, f => Object.assign(macOS(f), { docker: { kind: 'nocompose' } }), /^docker compose does not answer.*install Docker's compose plugin/],
  ['docker', 'refused', true, f => Object.assign(macOS(f), { docker: { kind: 'refused' } }), /^refuses this shell.*log in again after joining the docker group/],
  ['docker', 'nodaemon', true, f => Object.assign(macOS(f), { docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*start Docker/],
  ['docker', 'absent', false, f => Object.assign(macOS(f), { wanted: false }), /^no docker command.*install Docker/],
  ['docker', 'nodaemon', false, f => Object.assign(macOS(f), { wanted: false, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*start Docker/],
  // Docker the way remembered: start runs the stack there, so a Docker that does not answer is to fix
  ['docker', 'nodaemon', true, f => Object.assign(f, { way: 'docker', docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*the stack last ran under it$/],
  // a Mac with Apple silicon: no Docker is nothing to fix, with nothing remembered whatever is set up
  ['docker', 'absent', false, f => Object.assign(apple(f), { way: undefined }), /^no docker command: the native stack needs none$/],
  ['docker', 'nodaemon', false, f => Object.assign(apple(f), { way: undefined, docker: { kind: 'nodaemon' } }), /^its daemon does not answer: the native stack needs none; start --docker runs a stack kept in Docker, once it answers$/],
  ['docker', 'stopped', false, f => Object.assign(apple(f), { way: undefined, docker: { kind: 'stopped' } }), /^the docker command is a link to a path that is not there: the native stack needs none; start --docker/],
  // ... Docker remembered there is to fix, and the native stack is named beside it
  ['docker', 'nodaemon', true, f => Object.assign(apple(f), { way: 'docker', docker: { kind: 'nodaemon' } }), /^its daemon does not answer: start Docker Desktop; the stack last ran under it; start --native runs the native stack, with its own data$/],
  // ... and Docker answering: its volumes alone, or both
  ['docker', 'ok', false, f => Object.assign(apple(f), { way: undefined, docker: DOCKER_OK, volumes: true, native: { ...f.native, data: false } }), /^answers: Docker Compose version v5\.7\.0$/],
  ['docker', 'both', true, f => Object.assign(apple(f), { way: undefined, docker: DOCKER_OK, volumes: true, native: { ...f.native, data: true } }), /^answers.*start --native or start --docker says which to start$/],
  // the way remembered wins over the native stores' data
  ['docker', 'nodaemon', true, f => Object.assign(f, { way: 'docker', native: { ...f.native, data: true }, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*the stack last ran under it/],
  // but a native stack of this command's partly up is finished natively: Docker is not needed
  ['docker', 'nodaemon', false, f => Object.assign(f, { way: 'docker', ours: 3, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*the native stack needs none/],
  // no way remembered, no native data, and a docker command that does not answer: start stops, so
  // it is to fix while a stack is wanted
  ['docker', 'nodaemon', true, f => Object.assign(f, { way: undefined, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*start Docker, or start --native to run the stack natively/],
  ['docker', 'refused', true, f => Object.assign(f, { way: undefined, docker: { kind: 'refused' } }), /^refuses this shell.*log in again after joining the docker group, or start --native to run the stack natively/],
  ['docker', 'nocompose', true, f => Object.assign(f, { way: undefined, docker: { kind: 'nocompose' } }), /^docker compose does not answer.*install Docker's compose plugin, or start --native to run the stack natively/],
  // ... and with nothing of the stack set up, a note that says what start would say
  ['docker', 'nodaemon', false, f => Object.assign(f, { way: undefined, wanted: false, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*nothing of the stack is set up\)/],
  ['docker', 'refused', false, f => Object.assign(f, { way: undefined, wanted: false, docker: { kind: 'refused' } }), /^refuses this shell.*nothing of the stack is set up\)/],
  // a docker command that is a link to a path that is not there: Docker Desktop is not running in
  // WSL, and elsewhere the link is said, to repair or reinstall Docker; start stops on it as on any
  // docker command that does not answer
  ['docker', 'stopped', true, f => Object.assign(f, { way: undefined, docker: { kind: 'stopped' } }), /^Docker Desktop is not running \(the docker command is a link to a path that is not there\).*start Docker Desktop, or start --native to run the stack natively/],
  ['docker', 'stopped', true, f => Object.assign(linux(f), { way: undefined, docker: { kind: 'stopped' } }), /^the docker command is a link to a path that is not there.*repair or reinstall Docker, or start --native to run the stack natively/],
  ['docker', 'stopped', false, f => Object.assign(f, { way: undefined, wanted: false, docker: { kind: 'stopped' } }), /^Docker Desktop is not running \(.*\).*nothing of the stack is set up\)/],
  ['docker', 'stopped', true, f => Object.assign(f, { way: 'docker', docker: { kind: 'stopped' } }), /^Docker Desktop is not running \(.*\).*the stack last ran under it/],
  ['docker', 'stopped', false, f => Object.assign(f, { way: undefined, native: { ...f.native, data: true }, docker: { kind: 'stopped' } }), /^Docker Desktop is not running \(.*\).*the native stack needs none/],
  ['docker', 'stopped', true, f => Object.assign(macOS(f), { docker: { kind: 'stopped' } }), /^the docker command is a link to a path that is not there.*repair or reinstall Docker Desktop/],
  // ... with no docker command at all: the native stack, which needs none
  ['docker', 'absent', false, f => Object.assign(f, { way: undefined }), /^no docker command.*the native stack needs none/],
  // ... nor with the native stores' data
  ['docker', 'nodaemon', false, f => Object.assign(f, { way: undefined, native: { ...f.native, data: true }, docker: { kind: 'nodaemon' } }), /^its daemon does not answer.*the native stack needs none/],
  ['claude', 'tested', false, f => f, /^2\.1\.341 on the PATH, a tested build/],
  ['claude', 'tested', false, claudeSays('2.1.318 (Claude Code)'), /^2\.1\.318 on the PATH, a tested build.*the backdrop needs 2\.1\.330 or later/],
  ['claude', 'between', false, claudeSays('2.1.329 (Claude Code)'), /^2\.1\.329.*the backdrop needs 2\.1\.330 or later/],
  ['claude', 'between', false, claudeSays('2.1.330 (Claude Code)'), /^2\.1\.330.*between the tested builds/],
  ['claude', 'between', false, claudeSays('2.1.331 (Claude Code)'), /^2\.1\.331.*between the tested builds/],
  ['claude', 'older', false, claudeSays('2.1.317 (Claude Code)'), /^2\.1\.317.*the backdrop needs 2\.1\.330 or later/],
  ['claude', 'older', false, claudeSays('1.9.999 (Claude Code)'), /^1\.9\.999.*older than the oldest tested/],
  ['claude', 'between', false, claudeSays('2.1.336 (Claude Code)'), /^2\.1\.336.*between the tested builds/],
  ['claude', 'newer', false, claudeSays('2.1.999 (Claude Code)'), new RegExp(`^2\\.1\\.999.*newer than the newest tested, ${TESTED.at(-1).replaceAll('.', '\\.')}`)],
  ['claude', 'newer', false, claudeSays('2.2.0 (Claude Code)'), new RegExp(`^2\\.2\\.0.*newer than the newest tested, ${TESTED.at(-1).replaceAll('.', '\\.')}`)],
  ['claude', 'newer', false, claudeSays('2.1.1000 (Claude Code)'), /^2\.1\.1000.*newer/],
  ['claude', 'unknown', false, claudeSays('Welcome! Some made-up words that are no version at all, and more of them'), /^unknown.*Welcome! Some made-up words that are no/],
  ['claude', 'unknown', false, f => Object.assign(f, { claude: { ...f.claude, answer: hang } }), /^unknown.*no answer in 10 s/],
  ['claude', 'unknown', false, f => Object.assign(f, { claude: { ...f.claude, answer: { code: 1, stdout: '', stderr: 'x', timedOut: false } } }), /^unknown.*it ended with exit 1/],
  // on macOS, the Desktop app in /Applications or ~/Applications brings its own; with neither, none is here
  ['claude', 'none-mac', false, f => Object.assign(macOS(f), { claude: { path: null, desktop: true } }), /^none on the PATH.*the Desktop app brings its own, and the pane's foot says skyggn's version there/],
  ['claude', 'none', true, f => Object.assign(macOS(f), { claude: { path: null, desktop: false } }), /^none on the PATH.*install Claude Code, or the Desktop app/],
  ['claude', 'none-desktop', false, f => Object.assign(f, { claude: { path: null, desktop: true } }), /^none on the PATH.*the Desktop app runs its own Claude Code here/],
  ['claude', 'none-wsl', true, f => Object.assign(f, { claude: { path: null, desktop: false } }), /^none in WSL.*install Claude Code here as on Ubuntu and run node scripts\/grafana\.mjs setup, which writes the settings of the Claude Code that runs here, and one on Windows itself reads its own \(docs\/runbook\.md, 1\)/],
  ['claude', 'none', true, f => Object.assign(linux(f), { claude: { path: null, desktop: true } }), /^none on the PATH.*install Claude Code/],
  ['mod', 'loads', false, f => f, /^~\/\.claude\/settings\.json names this folder.*\/plugin's mods active line tells whether mods load/],
  // this shell's own CLAUDE_CODE_PLUGIN_DIRS is not read: the settings' key is what is judged
  ['mod', 'loads', false, f => Object.assign(f, { mod: { ...f.mod, shell: [{ path: '/x', isThis: false, other: null }] } }), /^~\/\.claude\/settings\.json names this folder.*\/plugin's mods active line tells whether mods load/],
  // absent names an install for one project too, which doctor does not read
  ['mod', 'absent', true, f => Object.assign(f, { mod: { ...f.mod, entries: [] } }), new RegExp(`^~/\\.claude/settings\\.json does not name this folder: node scripts/grafana\\.mjs setup adds it; ${PROJECT}$`)],
  ['mod', 'absent', true, f => Object.assign(f, { mod: { ...f.mod, entries: [], exists: false } }), new RegExp(`^~/\\.claude/settings\\.json is not there: node scripts/grafana\\.mjs setup writes it; ${PROJECT}$`)],
  // skyggn installed by name, turned off: absent, as with none
  ['mod', 'absent', true, installed({ installed: false, entries: [] }), /does not name this folder/],
  // skyggn installed by name alone: it loads, and is nothing to fix
  ['mod', 'installed', false, installed({ entries: [] }), /^skyggn installed by name \(skyggn@skyggn\) loads, by ~\/\.claude\/settings\.json; node scripts\/grafana\.mjs setup loads this folder in its place, and on and start write this folder's options$/],
  // ... and with skyggn@inline turned off, it loads in this folder's place, named or not: the key is named, never setup
  ['mod', 'installed', false, installed({ cloneOff: true }), /^~\/\.claude\/settings\.json names this folder, but turns skyggn@inline off, so skyggn installed by name \(skyggn@skyggn\) loads in this folder's place.*take enabledPlugins\."skyggn@inline" out/],
  ['mod', 'installed', false, installed({ cloneOff: true, entries: [] }), /^~\/\.claude\/settings\.json turns skyggn@inline off, so skyggn installed by name \(skyggn@skyggn\) loads in this folder's place.*take enabledPlugins\."skyggn@inline" out/],
  // skyggn@inline turned off with no installed copy on: nothing loads, to fix
  ['mod', 'absent', true, f => Object.assign(f, { mod: { ...f.mod, cloneOff: true } }), /^~\/\.claude\/settings\.json names this folder, but turns skyggn@inline off, so this folder does not load.*take enabledPlugins\."skyggn@inline" out/],
  // run from the installed copy: on in the settings, or not (an install for one project, which doctor does not read)
  ['mod', 'installed', false, installed({ inside: true, entries: [] }), new RegExp(`^this folder is skyggn installed by name \\(skyggn@skyggn\\), on in ~/\\.claude/settings\\.json; the stack needs a clone: ${CLONE_HOW}$`)],
  ['mod', 'installed', false, installed({ inside: true, installed: false, entries: [] }), new RegExp(`^this folder is skyggn installed by name \\(skyggn@skyggn\\), not on in ~/\\.claude/settings\\.json; an install for one project is in that project's settings, which doctor does not read; the stack needs a clone: ${CLONE_HOW}$`)],
  ['mod', 'installed', false, installed({ inside: true, installed: false, exists: false, entries: [] }), new RegExp(`^this folder is skyggn installed by name \\(skyggn@skyggn\\), and ~/\\.claude/settings\\.json is not there; an install for one project is in that project's settings, which doctor does not read; the stack needs a clone: ${CLONE_HOW}$`)],
  // ... its own folder named: it loads as a clone, until an update removes that folder
  ['mod', 'installed', false, installed({ inside: true }), new RegExp(`^~/\\.claude/settings\\.json names this folder, skyggn installed by name, which Claude Code removes at an update: ${CLONE_HOW}$`)],
  ['mod', 'installed', false, installed({ inside: true, cloneOff: true, entries: [{ path: `${HOME}/src/skyggn`, isThis: false, other: '0.15.2' }] }), /^this folder is skyggn installed by name/],
  // both: the clone named loads in the installed copy's place, as Claude Code says nowhere on screen
  ['mod', 'both', false, installed({}), /^~\/\.claude\/settings\.json names this folder, which loads in place of skyggn installed by name \(skyggn@skyggn\)/],
  ['mod', 'both', false, installed({ inside: true, entries: [{ path: `${HOME}/src/skyggn`, isThis: false, other: '0.15.2' }] }), /^~\/\.claude\/settings\.json names a clone, ~\/src\/skyggn, which loads in this installed copy's place/],
  ['mod', 'both', false, installed({ inside: true, installed: false, entries: [{ path: `${HOME}/src/skyggn`, isThis: false, other: '0.15.2' }] }), /names a clone, ~\/src\/skyggn, which loads in this installed copy's place/],
  // another skyggn named beside the installed copy is still another copy
  ['mod', 'other', true, installed({ entries: [{ path: `${HOME}/old/skyggn`, isThis: false, other: '0.14.0' }] }), /^~\/\.claude\/settings\.json names another skyggn, ~\/old\/skyggn \(0\.14\.0\).*one copy at a time/],
  ['mod', 'other', true, f => Object.assign(f, { mod: { ...f.mod, entries: [{ path: `${HOME}/old/skyggn`, isThis: false, other: '0.14.0' }] } }), /^~\/\.claude\/settings\.json names another skyggn, ~\/old\/skyggn \(0\.14\.0\).*one copy at a time/],
  ['mod', 'other', true, f => Object.assign(f, { mod: { ...f.mod, entries: [{ path: HERE, isThis: true, other: null }, { path: `${HOME}/old/skyggn`, isThis: false, other: '0.14.0' }] } }), /names this folder and another skyggn/],
  ['mod', 'unreadable', true, f => Object.assign(f, { mod: { ...f.mod, error: `${HOME}/.claude/settings.json is not valid JSON` } }), /^~\/\.claude\/settings\.json is not valid JSON.*fix it, then run this again/],
  ['mod', 'configdir', true, f => Object.assign(f, { mod: { ...f.mod, configDir: configDirRefusal({ CLAUDE_CONFIG_DIR: '/home/you/claude-alt' }) } }), /^CLAUDE_CONFIG_DIR is set, so Claude Code reads its settings in \/home\/you\/claude-alt.*put export SKYGGN_GRAFANA_SETTINGS=\/home\/you\/claude-alt\/settings\.json in your shell's profile, so every command writes the file Claude Code reads/],
  // a hooks/hooks.json left at this clone's top beside mod/'s: neither module loads, whether the settings name this
  // folder, name it beside skyggn installed by name, or do not name it yet
  ['mod', 'leftover', true, f => Object.assign(f, { mod: { ...f.mod, leftover: `${HERE}/hooks/hooks.json` } }), /^~\/tools\/skyggn\/hooks\/hooks\.json names a hooks module beside mod\/hooks\/hooks\.json, so Claude Code loads neither.*move this folder's hooks\/ out of it/],
  ['mod', 'leftover', true, installed({ leftover: `${HERE}/hooks/hooks.json` }), /^~\/tools\/skyggn\/hooks\/hooks\.json names a hooks module beside mod\/hooks\/hooks\.json, so Claude Code loads neither.*move this folder's hooks\/ out of it/],
  // ... where this folder is not named, Claude Code would load neither once setup names it
  ['mod', 'leftover', true, f => Object.assign(f, { mod: { ...f.mod, entries: [], leftover: `${HERE}/hooks/hooks.json` } }), /^~\/tools\/skyggn\/hooks\/hooks\.json names a hooks module beside mod\/hooks\/hooks\.json, so Claude Code would load neither once node scripts\/grafana\.mjs setup names this folder.*move this folder's hooks\/ out of it/],
  ['mod', 'leftover', true, installed({ entries: [], leftover: `${HERE}/hooks/hooks.json` }), /, so Claude Code would load neither once node scripts\/grafana\.mjs setup names this folder/],
  ['mod', 'leftover', true, f => Object.assign(f, { mod: { ...f.mod, entries: [{ path: `${HERE}/mod`, isThis: false, own: true, other: null }], leftover: `${HERE}/hooks/hooks.json` } }), /, so Claude Code would load neither once node scripts\/grafana\.mjs setup names this folder/],
  // this clone's own mod/ named: it loads, and is no other copy; setup names the clone's root in its place
  ['mod', 'loads', false, f => Object.assign(f, { mod: { ...f.mod, entries: [{ path: `${HERE}/mod`, isThis: false, own: true, other: null }] } }), /^~\/\.claude\/settings\.json names this clone's own plugin folder, ~\/tools\/skyggn\/mod, which loads.*node scripts\/grafana\.mjs setup names this folder, the clone's root, in its place/],
  ['mod', 'both', false, installed({ entries: [{ path: `${HERE}/mod`, isThis: false, own: true, other: null }] }), /^~\/\.claude\/settings\.json names this clone's own plugin folder, ~\/tools\/skyggn\/mod, which loads in place of skyggn installed by name \(skyggn@skyggn\).*node scripts\/grafana\.mjs setup names this folder, the clone's root, in its place/],
  ['mod', 'loads', false, f => Object.assign(f, { mod: { ...f.mod, entries: [{ path: HERE, isThis: true, own: false, other: null }, { path: `${HERE}/mod`, isThis: false, own: true, other: null }] } }), /^~\/\.claude\/settings\.json names this folder/],
  ['mod', 'absent', true, f => Object.assign(f, { mod: { ...f.mod, cloneOff: true, entries: [{ path: `${HERE}/mod`, isThis: false, own: true, other: null }] } }), /^~\/\.claude\/settings\.json turns skyggn@inline off, so this folder does not load.*take enabledPlugins\."skyggn@inline" out/],
  ['options', 'none', false, f => f, /^none set/],
  ['options', 'set', false, options({ palette: 'ember', hideAfterMinutes: 5, otlpReports: false }), /^3 set, each of its type/],
  ['options', 'wrong', true, options({ otlpReports: 'true' }), /^otlpReports is "true", not true or false.*Claude Code will not load skyggn with it/],
  ['options', 'wrong', true, options({ usage: 1 }), /^usage is 1, not true or false.*Claude Code will not load skyggn with it/],
  // "will not load" only for a true or false option, the type it was seen for: else what skyggn takes
  ['options', 'wrong', true, options({ hideAfterMinutes: '12' }), /^hideAfterMinutes is "12", not a number.*skyggn takes 10 in its place/],
  ['options', 'wrong', true, options({ refreshSeconds: true }), /^refreshSeconds is true, not a number.*skyggn takes 5 in its place/],
  ['options', 'wrong', true, options({ grafanaUrl: 3000 }), /^grafanaUrl is 3000, not a string.*skyggn takes none in its place/],
  ['options', 'wrong', true, options({ backdropCopies: 2 }), /^backdropCopies is 2, not a string.*skyggn takes 2 in its place/],
  ['options', 'wrong', true, options({ backdropCopies: 7 }), /^backdropCopies is 7, not a string.*skyggn takes auto in its place/],
  ['options', 'wrong', true, options({ palette: 'neon' }), /^palette is "neon", not one of grid, paper, warm, lit, hologram, ember, mono.*skyggn takes grid in its place/],
  ['options', 'wrong', true, options({ backdrop: 'waves' }), /^backdrop is "waves", not one of off, rivers, aurora, plumb, eitr, frost, fimbul, blek.*skyggn takes off in its place/],
  ['options', 'wrong', true, options({ backdropLabels: 'left' }), /skyggn takes in the picture in its place/],
  ['options', 'wrong', true, options({ backdropColors: 'red' }), /skyggn takes own in its place/],
  ['options', 'wrong', true, options({ backdropLayer: 'snow' }), /^backdropLayer is "snow", not one of its own, snowfall, ring, breath, gather, off.*skyggn takes its own in its place/],
  ['options', 'wrong', true, options({ otlpReports: 'true', palette: 'neon' }), /^otlpReports is "true", not true or false.*palette is "neon", not one of /],
  // an address that holds a name and a password, with a scheme in front or without one: neither is shown
  ['options', 'wrong', true, options({ usage: 'name:word@example.com:4318' }), /^usage is "\*\*\*@example\.com:4318", not true or false/],
  ['options', 'wrong', true, options({ usage: 'http://name:word@example.com:4318' }), /^usage is "http:\/\/\*\*\*@example\.com:4318", not true or false/],
  // the options of the copy that loads: the installed copy's own key, never the clone's
  ['options', 'none', false, f => installed({ entries: [], installedOptions: undefined })(options({ palette: 'ember' })(f)), /^none set \(skyggn@skyggn\)/],
  ['options', 'set', false, f => installed({ entries: [], installedOptions: { palette: 'ember' } })(options({ palette: 'neon' })(f)), /^1 set \(skyggn@skyggn\), each of its type/],
  ['options', 'wrong', true, f => installed({ entries: [], installedOptions: { palette: 'neon' } })(options({ palette: 'ember' })(f)), /^palette is "neon", not one of /],
  ['options', 'set', false, f => installed({ inside: true, entries: [], installedOptions: { usage: false } })(f), /^1 set \(skyggn@skyggn\), each of its type/],
  ['options', 'set', false, f => installed({ cloneOff: true, installedOptions: { usage: false } })(options({ palette: 'neon' })(f)), /^1 set \(skyggn@skyggn\), each of its type/],
  // ... and the clone's where the clone loads in its place, even with both keys set
  ['options', 'set', false, f => installed({ installedOptions: { palette: 'neon' } })(options({ palette: 'ember', usage: false })(f)), /^2 set, each of its type/],
  ['options', 'none', false, f => installed({ inside: true, entries: [{ path: `${HOME}/src/skyggn`, isThis: false, other: '0.15.2' }], installedOptions: { palette: 'ember' } })(f), /^none set/],
  ['stack', 'native', false, f => f, /^up natively, 5 of 5/],
  ['stack', 'docker', false, status({ json: statusOf({ whose: 'docker' }) }), /^up under Docker \(compose project skyggn-grafana\)/],
  ['stack', 'other', false, status({ json: statusOf({ whose: 'other' }) }), /^up, not started by this command/],
  ['stack', 'down', false, status({ json: statusOf() }), /^down.*node scripts\/grafana\.mjs start/],
  ['stack', 'partial', true, status({ json: statusOf({ whose: 'this', n: 3 }) }), /^3 of 5 up.*node scripts\/grafana\.mjs start/],
  ['stack', 'strange', false, f => Object.assign(f, { wanted: false, status: { json: statusOf({ whose: 'other', n: 1 }) } }), /^1 of 5 of its ports answer, not started by this command/],
  // a pid on file that cannot be told to be the stack's: start, stop, down and reset stop on it, so it is to fix
  ['stack', 'unknown', true, status({ json: whoseUnknown(statusOf(), 'loki') }), /^cannot tell whose loki is: node scripts\/grafana\.mjs status says why$/],
  ['stack', 'unknown', true, status({ json: whoseUnknown(whoseUnknown(statusOf({ whose: 'this' }), 'loki'), 'tempo') }), /^cannot tell whose loki and tempo are: node scripts\/grafana\.mjs status says why$/],
  // alone, and Alloy as the collector: named as status names them
  ['stack', 'unknown', true, alone({ whose: 'unknown' }), /^cannot tell whose alloy is: node scripts\/grafana\.mjs status says why$/],
  ['stack', 'unknown', true, f => alone({ whose: 'unknown' })(f) && Object.assign(f.status.json.services[0], { up: false }) && f, /^cannot tell whose alloy is: /],
  ['stack', 'unknown', true, status({ json: (j => ({ ...j, services: j.services.map(x => (x.service === 'otelcol' ? { ...x, shown: 'alloy', whose: 'unknown' } : x)) }))(statusOf({ whose: 'this' })) }), /^cannot tell whose alloy is: /],
  ['stack', 'slow', true, status({ slow: 200000 }), /^status gave no answer in 200 s.*Docker answers slowly or not at all \(docker compose and docker info\)/],
  ['stack', 'failed', true, status({ failed: 'grafana.json is not valid JSON: fix it or delete it' }), /^status failed.*fix it or delete it/],
  ['stack', 'unwanted', false, f => Object.assign(f, { wanted: false, status: { json: statusOf() } }), /^not set up \(optional\).*node scripts\/grafana\.mjs setup/],
  // from an Intel Node on Apple silicon, start and setup are run with the arm64 Node
  ['stack', 'unwanted', false, f => Object.assign(macOS(f), { translated: true, wanted: false, status: { json: statusOf() } }), /^not set up \(optional\): node scripts\/grafana\.mjs setup with the arm64 Node$/],
  ['stack', 'down', false, f => Object.assign(macOS(f), { translated: true, status: { json: statusOf() } }), /^down: node scripts\/grafana\.mjs start with the arm64 Node$/],
  ['stack', 'partial', true, f => Object.assign(macOS(f), { translated: true, status: { json: statusOf({ whose: 'this', n: 3 }) } }), /^3 of 5 up: node scripts\/grafana\.mjs start with the arm64 Node$/],
  // run from the installed copy, where setup and start refuse: a clone
  ['stack', 'unwanted', false, f => installed({ inside: true, entries: [] })(Object.assign(f, { wanted: false, status: { json: statusOf() } })), new RegExp(`^not set up \\(optional\\): ${CLONE_HOW}$`)],
  ['stack', 'down', false, f => installed({ inside: true, entries: [] })(status({ json: statusOf() })(f)), new RegExp(`^down: node scripts/grafana\\.mjs start in a clone: ${CLONE_HOW}$`)],
  ['stack', 'partial', true, f => installed({ inside: true, entries: [] })(status({ json: statusOf({ whose: 'this', n: 3 }) })(f)), new RegExp(`^3 of 5 up: node scripts/grafana\\.mjs start in a clone: ${CLONE_HOW}$`)],
  ['export', 'on', false, f => f, /^Claude Code's and skyggn's, to this stack/],
  ['export', 'part', false, status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318' }) }), /^Claude Code's to this stack, skyggn's off.*node scripts\/grafana\.mjs on/],
  ['export', 'part', false, status({ json: statusOf({ whose: 'this', skyggn: 'on, to http://127.0.0.1:4318' }) }), /^Claude Code's off, skyggn's to this stack.*node scripts\/grafana\.mjs on/],
  // skyggn's address one the mod does not send to: status says so, doctor reads it as off, and names the key that holds it
  // and the step that works for any key, its command with --force, as the plain one refuses there; to fix, as skyggn sends nothing
  ['export', 'part', true, f => refused(AT_PLAIN)(status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318', skyggn: UNSENT }) })(f)), just(`Claude Code's to this stack, skyggn's off: node scripts/grafana.mjs on --force; ${FORCE}`)],
  ['export', 'off-up', true, f => refused(AT_INLINE)(status({ json: statusOf({ whose: 'this', skyggn: UNSENT }) })(f)), just(`off: node scripts/grafana.mjs on --force; ${FORCE.replace(AT_PLAIN, AT_INLINE)}`)],
  ['export', 'off-down', true, f => refused(AT_PLAIN, AT_INLINE)(status({ json: statusOf({ skyggn: UNSENT }) })(f)), just(`off: node scripts/grafana.mjs start --force turns it on with the stack; ${FORCE_BOTH}`)],
  ['export', 'off-down', true, f => refused(AT_PLAIN)(status({ json: statusOf({ skyggn: UNSENT }) })(Object.assign(macOS(f), { translated: true }))), just(`off: node scripts/grafana.mjs start --force with the arm64 Node turns it on with the stack; ${FORCE}`)],
  // ... --force replaces Claude Code's own address too: how to leave it is said where it is another
  ['export', 'elsewhere', true, f => refused(AT_PLAIN)(status({ json: statusOf({ whose: 'this', claude: 'on, to https://made-up.example (not this stack)', skyggn: UNSENT }) })(f)), just(`Claude Code's to another address, skyggn's off; ${FORCE}, and --skyggn-only beside it leaves Claude Code's own address as it is`)],
  // ... with the telemetry off too, where status says off and the file still holds that address
  ['export', 'off-up', true, f => elsewhere(refused(AT_PLAIN)(status({ json: statusOf({ whose: 'this', skyggn: UNSENT }) })(f))), just(`off: node scripts/grafana.mjs on --force; ${FORCE}, and --skyggn-only beside it leaves Claude Code's own address as it is`)],
  // ... an address read apart, of which status says another sentence
  ['export', 'off-up', true, f => refused(AT_PLAIN)(status({ json: statusOf({ whose: 'this', skyggn: UNSENT_APART }) })(f)), just(`off: node scripts/grafana.mjs on --force; ${FORCE}`)],
  // ... while skyggn@inline over it is empty, or holds the stack's: on and start refuse all the same, and nothing is to fix, as skyggn does not read it
  ['export', 'off-up', false, f => refused(AT_PLAIN)(status({ json: statusOf({ whose: 'this' }) })(f)), just(`off: node scripts/grafana.mjs on --force; ${FORCE}`)],
  ['export', 'on', false, refused(AT_PLAIN), just(`Claude Code's and skyggn's, to this stack; ${FORCE}`)],
  // off with no address at all says nothing of one
  ['export', 'part', false, status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318' }) }), /^Claude Code's to this stack, skyggn's off: node scripts\/grafana\.mjs on$/],
  // the copy installed by name, whose option on and start do not write: its key is named, to fix, run from it too; with
  // Claude Code's half on, on has nothing to turn on and is not named
  ['export', 'part', true, f => installed({ entries: [], refused: [AT_INSTALLED] })(status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318', skyggn: UNSENT }) })(f)), just(`Claude Code's to this stack, skyggn's off; ${SET_IT}`)],
  ['export', 'off-down', true, f => installed({ inside: true, entries: [], refused: [AT_INSTALLED] })(status({ json: statusOf({ skyggn: UNSENT }) })(f)), new RegExp(`${just(SET_IT).source.slice(1)}`)],
  // ... a clone's key that holds such an address beside it, which on and start take for a clash: the command named writes
  // Claude Code's half alone, and that key is named; with that half on no command is named, nor the key
  ['export', 'off-up', false, f => installed({ entries: [], beside: [AT_PLAIN] })(status({ json: statusOf({ whose: 'this' }) })(f)), just(`off: node scripts/grafana.mjs on --claude-only; ${OWN_OPTION}; ${FORCE}`)],
  ['export', 'off-down', true, f => installed({ entries: [], refused: [AT_INSTALLED], beside: [AT_PLAIN, AT_INLINE] })(status({ json: statusOf({ skyggn: UNSENT }) })(f)), just(`off: node scripts/grafana.mjs start --claude-only turns it on with the stack; ${SET_IT}; ${FORCE_BOTH}`)],
  ['export', 'part', false, f => installed({ entries: [], beside: [AT_INLINE] })(status({ json: statusOf({ whose: 'this', skyggn: 'on, to http://127.0.0.1:4318' }) })(f)), just(`Claude Code's off, skyggn's to this stack: node scripts/grafana.mjs on --claude-only; ${FORCE.replace(AT_PLAIN, AT_INLINE)}`)],
  ['export', 'on', false, installed({ entries: [], beside: [AT_PLAIN] }), /^Claude Code's and skyggn's, to this stack$/],
  // managed settings that turn Claude Code's telemetry off: its own export sends nothing, with or
  // without an OTEL_ key, and skyggn's own records still go; the line names the file whose value wins
  ['export', 'managed', true, managedIs({ CLAUDE_CODE_ENABLE_TELEMETRY: ['off', '/d/10-telemetry.json'], OTEL_LOGS_EXPORTER: ['otlp', '/m.json'] }),
    /^\/d\/10-telemetry\.json turns Claude Code's telemetry off \(CLAUDE_CODE_ENABLE_TELEMETRY\).*skyggn's own records \(the mod's otlpEndpoint\) still go/],
  ['export', 'managed', true, managedIs({ CLAUDE_CODE_ENABLE_TELEMETRY: [' No ', '/m.json'] }), /^\/m\.json turns Claude Code's telemetry off /],
  // managed settings that set an OTEL_ key: what on writes does not take, whatever status says
  ['export', 'managed', true, managedIs({ OTEL_EXPORTER_OTLP_ENDPOINT: ['https://made-up.example', '/etc/claude-code/managed-settings.json'] }),
    /^\/etc\/claude-code\/managed-settings\.json sets OTEL_EXPORTER_OTLP_ENDPOINT.*skyggn's own records \(the mod's otlpEndpoint\) still go as on writes them/],
  ['export', 'managed', true, f => managedIs({ OTEL_EXPORTER_OTLP_ENDPOINT: ['x', '/m.json'], OTEL_EXPORTER_OTLP_HEADERS: ['x', '/m.json'], OTEL_LOGS_EXPORTER: ['x', '/m.json'] })(Object.assign(f, { status: { slow: 200000 } })),
    /^\/m\.json sets OTEL_EXPORTER_OTLP_ENDPOINT, OTEL_EXPORTER_OTLP_HEADERS and OTEL_LOGS_EXPORTER.*.+ takes these from there, /],
  // keys from the file and a file of the folder beside it: both named
  ['export', 'managed', true, managedIs({ OTEL_LOGS_EXPORTER: ['x', '/m.json'], OTEL_EXPORTER_OTLP_ENDPOINT: ['x', '/d/20-otel.json'] }),
    /^\/d\/20-otel\.json and \/m\.json set OTEL_EXPORTER_OTLP_ENDPOINT and OTEL_LOGS_EXPORTER/],
  // an exporter selector alone follows per-key precedence: no removal said; with both kinds, the
  // removal names the keys it is about
  ['export', 'managed', true, managedIs({ OTEL_LOGS_EXPORTER: ['otlp', '/m.json'], OTEL_METRICS_EXPORTER: ['otlp', '/m.json'] }),
    /^\/m\.json sets OTEL_LOGS_EXPORTER and OTEL_METRICS_EXPORTER.*skyggn's own records \(the mod's otlpEndpoint\) still go as on writes them/],
  ['export', 'managed', true, managedIs({ OTEL_EXPORTER_OTLP_ENDPOINT: ['x', '/m.json'], OTEL_EXPORTER_OTLP_HEADERS: ['x', '/m.json'], OTEL_LOGS_EXPORTER: ['x', '/m.json'] }),
    /.+ takes these from there, not from the env keys on writes, and removes the developer-set keys that conflict with OTEL_EXPORTER_OTLP_ENDPOINT and OTEL_EXPORTER_OTLP_HEADERS, by Claude Code's rules.*skyggn's own records /],
  ['export', 'elsewhere', false, status({ json: statusOf({ whose: 'this', claude: 'on, to https://made-up.example (not this stack)', skyggn: 'on, to http://127.0.0.1:4318' }) }), /^Claude Code's to another address, skyggn's to this stack/],
  ['export', 'off-up', false, status({ json: statusOf({ whose: 'this' }) }), /^off.*node scripts\/grafana\.mjs on/],
  ['export', 'off-down', false, status({ json: statusOf() }), /^off.*node scripts\/grafana\.mjs start turns it on with the stack/],
  ['export', 'off-down', false, f => Object.assign(macOS(f), { translated: true, status: { json: statusOf() } }), /^off: node scripts\/grafana\.mjs start with the arm64 Node turns it on with the stack$/],
  // run from the installed copy: a clone, and skyggn's half by its own option, as from a clone below
  ['export', 'off-down', false, f => installed({ inside: true, entries: [] })(status({ json: statusOf() })(f)), new RegExp(`^off: node scripts/grafana\\.mjs start in a clone: ${CLONE_HOW} turns it on with the stack; ${just(OWN_OPTION).source.slice(1)}`)],
  ['export', 'off-up', false, f => installed({ inside: true, entries: [] })(status({ json: statusOf({ whose: 'this' }) })(f)), new RegExp(`^off: node scripts/grafana\\.mjs on in a clone: ${CLONE_HOW}; ${just(OWN_OPTION).source.slice(1)}`)],
  ['export', 'part', false, f => installed({ inside: true, entries: [] })(status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318' }) })(f)), just(`Claude Code's to this stack, skyggn's off; ${OWN_OPTION}`)],
  // the installed copy the one that loads, from a clone: skyggn's half off (status reads its own key) is turned on by its own option
  ['export', 'part', false, f => installed({ entries: [] })(status({ json: statusOf({ whose: 'this', claude: 'on, to http://127.0.0.1:4318' }) })(f)), just(`Claude Code's to this stack, skyggn's off; ${OWN_OPTION}`)],
  ['export', 'off-down', false, f => installed({ entries: [] })(status({ json: statusOf() })(f)), just(`off: node scripts/grafana.mjs start turns it on with the stack; ${OWN_OPTION}`)],
  ['export', 'on', false, installed({ entries: [] }), /^Claude Code's and skyggn's, to this stack/],
  ['export', 'unknown', false, status({ failed: 'x' }), /^unknown.*status gave no answer/],
  ['export', 'unknown', false, status({ json: statusOf({ claude: 'the settings file is not valid JSON: nothing written', skyggn: 'the settings file is not valid JSON: nothing written' }) }), /^unknown.*the settings file cannot be read, as the mod line says/],
  ['records', 'seen', false, f => f, /^claude 2 min ago, skyggn 40 s ago/],
  ['records', 'seen', false, status({ json: statusOf({ whose: 'this', last: { claude: { at: new Date(Date.now() - 120_000).toISOString() }, skyggn: { none: true } } }) }), /^claude 2 min ago, skyggn none yet/],
  ['records', 'none', false, status({ json: statusOf({ whose: 'this' }) }), /^none yet/],
  ['records', 'down', false, status({ json: statusOf() }), /^unknown.*the stack is down/],
  ['records', 'unknown', false, status({ json: statusOf({ whose: 'this', last: { claude: { unknown: 'HTTP 500' }, skyggn: { none: true } } }) }), /^unknown.*HTTP 500/],
  ['records', 'unknown', false, status({ slow: 200000 }), /^unknown.*status gave no answer/],
  ['remote', 'none', false, f => f, /^none/],
  ['remote', 'set', false, status({ json: statusOf({ whose: 'this', forward: forwardOf(STATE) }) }), /^set.*answers 200 x412, no answer in time x3 since alloy started/],
  ['remote', 'set', false, status({ json: statusOf({ whose: 'this', forward: forwardOf({ ...STATE, attempts: {} }, { label: null }) }) }), /^set.*no answers yet/],
  ['remote', 'nothing', false, status({ json: statusOf({ whose: 'this', forward: { ...forwardOf(null), share: [] } }) }), /^set, sends nothing.*node scripts\/grafana\.mjs share <groups>/],
  ['remote', 'refused', true, status({ json: statusOf({ whose: 'this', forward: forwardOf({ ...STATE, dropped: { Unauthenticated: 1200 } }) }) }), /^refused.*node scripts\/grafana\.mjs token --yes/],
  ['remote', 'refused', true, status({ json: statusOf({ whose: 'this', forward: forwardOf({ ...STATE, dropped: { PermissionDenied: 3 } }) }) }), /^refused.*HTTP 403, 3 records dropped/],
  ['remote', 'silent', true, status({ json: statusOf({ whose: 'this', forward: forwardOf(null, { answers: false }) }) }), /^set.*node scripts\/grafana\.mjs start/],
  ['remote', 'idle', true, status({ json: statusOf({ whose: 'this', forward: forwardOf(null, { answers: true }) }) }), /alloy on 127\.0\.0\.1:12345 has no forwarding running.*node scripts\/grafana\.mjs start/],
  ['remote', 'down', false, status({ json: statusOf({ forward: forwardOf(null, { answers: false }) }) }), /^set.*node scripts\/grafana\.mjs start/],
  ['remote', 'down', false, f => installed({ inside: true, entries: [] })(status({ json: statusOf({ forward: forwardOf(null, { answers: false }) }) })(f)), new RegExp(`alloy is down with the stack: node scripts/grafana\\.mjs start in a clone: ${CLONE_HOW}$`)],
  ['remote', 'unknown', false, f => Object.assign(f, { status: { slow: 1000 }, saved: { forward: forwardOf(null), error: null } }), /^set.*status gave no answer/],
  ['remote', 'unknown', false, f => Object.assign(f, { status: { failed: 'x' }, saved: { forward: null, error: 'x' } }), /^unknown.*the config file cannot be read, as the stack line says/],
  ['token file', 'none', false, f => f, /^none \(needed only to forward\)/],
  ['token file', 'ok', false, tok({}), /^~\/\.config\/skyggn\/remote\.token.*yours, mode 600, not empty/],
  ['token file', 'ok', false, f => Object.assign(f, { token: { ...f.token, st: { isFile: true, uid: 1000, mode: 0o600, size: 30 } } }), /yours, mode 600, not empty \(no remote is set\)/],
  ['token file', 'refused', true, tok({ mode: 0o644 }), /^~\/\.config\/skyggn\/remote\.token can be read by others \(mode 644\).*chmod 600 ~\/\.config\/skyggn\/remote\.token, or node scripts\/grafana\.mjs token --yes/],
  ['token file', 'refused', true, tok({ size: 0 }), /^~\/\.config\/skyggn\/remote\.token is empty.*put the token in it with node scripts\/grafana\.mjs token --yes/],
  ['token file', 'refused', true, tok({ uid: 1001 }), /is not yours \(owner uid 1001\)/],
  ['token file', 'refused', true, tok({ isFile: false }), /is not a plain file/],
  ['token file', 'refused', true, tok({ mode: 0o000 }), /^~\/\.config\/skyggn\/remote\.token cannot be read by you \(mode 0\).*chmod 600 ~\/\.config\/skyggn\/remote\.token/],
  // a path with a space: the command quoted as a shell takes it, ~/ outside the quotes
  ['token file', 'refused', true, f => Object.assign(tok({ mode: 0o000 })(f), { token: { ...f.token, file: `${HOME}/my files/remote.token`, remote: true, st: { isFile: true, uid: 1000, mode: 0, size: 30 } } }),
    /^~\/my files\/remote\.token cannot be read by you \(mode 0\).*chmod 600 ~\/'my files\/remote\.token'/],
  ['token file', 'refused', true, f => Object.assign(f, { token: { ...f.token, file: `${HOME}/my files/remote.token`, remote: true, st: { isFile: true, uid: 1000, mode: 0o644, size: 30 } } }),
    /^~\/my files\/remote\.token can be read by others \(mode 644\).*chmod 600 ~\/'my files\/remote\.token', or /],
  ['token file', 'refused', true, f => Object.assign(f, { token: { ...f.token, remote: true } }), /^no token file at ~\/\.config\/skyggn\/remote\.token.*put the token in it with node scripts\/grafana\.mjs token \(or by hand, then chmod 600\)/],
  ['token file', 'odd', false, f => Object.assign(f, { token: { ...f.token, st: { isFile: true, uid: 1000, mode: 0o644, size: 30 } } }), /can be read by others \(mode 644\).* \(no remote is set\)/],
  ['bin', 'this', false, f => f, /^skyggn on the PATH runs this folder/],
  ['bin', 'copy', false, f => Object.assign(f, { bin: { path: `${HOME}/.npm/bin/skyggn`, real: `${HOME}/old/skyggn/scripts/grafana.mjs`, kind: 'copy' } }), /^skyggn on the PATH runs another copy of skyggn, ~\/old\/skyggn.*node scripts\/grafana\.mjs runs the same without it/],
  ['bin', 'program', false, f => Object.assign(f, { bin: { path: '/usr/bin/skyggn', real: '/usr/bin/skyggn', kind: 'program' } }), /^skyggn on the PATH is another program, \/usr\/bin\/skyggn.*use node scripts\/grafana\.mjs/],
  ['bin', 'none', false, f => Object.assign(f, { bin: { path: null, real: null, kind: 'none' } }), /^no skyggn on the PATH \(optional\).*node scripts\/grafana\.mjs runs the same without it/],
  // run from the installed copy, a folder an update replaces: npm link is for a clone
  ['bin', 'none', false, f => installed({ inside: true, entries: [] })(Object.assign(f, { bin: { path: null, real: null, kind: 'none' } })), /^no skyggn on the PATH \(optional\).*npm link in a clone makes one, where npm's /],
  ['bin', 'copy', false, f => installed({ inside: true, entries: [] })(Object.assign(f, { bin: { path: `${HOME}/.npm/bin/skyggn`, real: `${HOME}/old/skyggn/scripts/grafana.mjs`, kind: 'copy' } })), /npm link in a clone takes it over, where npm's /],
  ['bin', 'this', false, installed({ inside: true, entries: [] }), /^skyggn on the PATH runs this folder, which Claude Code replaces at an update.*npm link in a clone takes it over, where npm's /],
  ['gcx', 'ok', false, f => f, /^1\.9\.1 on the PATH/],
  ['gcx', 'unknown', false, f => Object.assign(f, { gcx: { ...f.gcx, version: hang } }), /^on the PATH, no version.*no answer in 10 s/],
  ['gcx', 'unknown', false, f => Object.assign(f, { gcx: { ...f.gcx, version: ok('something else') } }), /^on the PATH, no version.*its answer is not one/],
  ['gcx', 'none', false, noGcx, /^not on the PATH \(optional.*needed only to push the dashboards to Grafana Cloud, docs\/grafana\.md\)/],
  ['gcx config', 'ok', false, f => f, /^the user file, mode 600.*the current context has a token/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, credentials: undefined, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example' } } } }), /^the user file, mode 600.*the current context has no token/],
  // the way the current context signs in: auth-method first, then a field of that way that is not empty
  ['gcx config', 'ok', false, view(GCX_VIEW_BROWSER), /^the user file, mode 600.*the current context is signed in through the browser, as you/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'auth-method': 'oauth' } } } }), /the current context is signed in through the browser, as you/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'auth-method': ' OAuth ' } } } }), /the current context is signed in through the browser, as you/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'oauth-token': '**REDACTED**' } } } }), /the current context is signed in through the browser, as you/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'oauth-refresh-token': '**REDACTED**' } } } }), /the current context is signed in through the browser, as you/],
  // a browser sign-in wins over a token left beside it; auth-method token with the token field dropped is a token
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', token: '**REDACTED**', 'auth-method': 'oauth' } } } }), /the current context is signed in through the browser, as you/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'auth-method': 'token' } } } }), /^the user file, mode 600.*the current context has a token/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, stacks: { 'made-up': { grafana: { server: 'https://made-up-stack.example', 'auth-method': '', 'oauth-token': '' } } } }), /the current context has no token/],
  // the browser's fields of another stack, not the current context's, say nothing of it
  ['gcx config', 'ok', false, view({ ...GCX_VIEW_BROWSER, stacks: { ...GCX_VIEW_BROWSER.stacks, 'made-up': { grafana: { server: 'https://made-up-stack.example' } }, other: GCX_VIEW_BROWSER.stacks['made-up'] } }), /the current context has no token/],
  // a user file gcx does not read: named, and to fix when others can read it
  ['gcx config', 'ok', false, ignored({ file: `${HOME}/xdg/gcx/config.yaml`, mode: 0o600 }), /^the user file, mode 600.*the current context has a token/],
  ['gcx config', 'ok', false, ignored({ file: `${HOME}/xdg/gcx/config.yaml`, mode: 0o620 }), /^the user file, mode 600.*telemetry disabled;/],
  ['gcx config', 'mode', true, ignored({ file: `${HOME}/xdg/gcx/config.yaml`, mode: 0o644 }), /^the user file, mode 600.*the current context has a token/],
  ['gcx config', 'mode', true, ignored({ file: `${HOME}/my xdg/gcx/config.yaml`, mode: 0o640 }), /another user file, ~\/my xdg\/gcx\/config\.yaml, which gcx does not read, is mode 640 and can be read by others.*chmod 600 ~\/'my xdg\/gcx\/config\.yaml', or delete it;/],
  ['gcx config', 'ok', false, view({ ...GCX_VIEW, credentials: { keychain: 'on' } }), /keychain on;/],
  ['gcx config', 'ok', false, f => Object.assign(view({ ...GCX_VIEW, diagnostics: undefined })(f), { gcxEnv: { ...f.gcxEnv, telemetry: 'disabled' } }), /telemetry disabled by GCX_TELEMETRY;/],
  ['gcx config', 'ok', false, f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, workdir: `${HOME}/work/.gcx.yaml` } }), /a \.gcx\.yaml in the working folder.*gcx reads it when run from there/],
  ['gcx config', 'none', false, layers(), /^none \(optional.*needed only to push the dashboards to Grafana Cloud, docs\/grafana\.md\)/],
  ['gcx config', 'none', false, f => Object.assign(layers()(f), { gcxConfig: { ...f.gcxConfig, layers: [], workdir: `${HOME}/work/.gcx.yaml` } }), /^none \(optional.*gcx reads it when run from there/],
  ['gcx config', 'telemetry', true, view({ ...GCX_VIEW, diagnostics: undefined }), /telemetry on.*disabled in the user file \(or in a \.gcx\.yaml where gcx runs\) stops it;/],
  // DO_NOT_TRACK=1 is judged as GCX_TELEMETRY=disabled: the lookup stops; another value of it does not count
  ['gcx config', 'ok', false, f => vars({ DO_NOT_TRACK: '1' })(view({ ...GCX_VIEW, diagnostics: undefined })(f)), /^the user file, mode 600.*keychain off/],
  ['gcx config', 'telemetry', true, f => vars({ DO_NOT_TRACK: 'yes' })(view({ ...GCX_VIEW, diagnostics: undefined })(f)), /telemetry on/],
  ['gcx config', 'telemetry', true, f => Object.assign(layers({ type: 'explicit', file: `${HOME}/g.yaml`, mode: 0o600 })(f), { gcxEnv: gcxEnvOf({ GCX_CONFIG: `${HOME}/g.yaml` }) }, { gcxConfig: { ...f.gcxConfig, paths: ok('[{"type":"explicit"}]') } }),
    /^GCX_CONFIG's file, mode 600.*with gcx 1\.9\.1 the telemetry key in a file given by --config did not stop its lookup of stats\.grafana\.org, and GCX_TELEMETRY=disabled or DO_NOT_TRACK=1 does;/],
  ['gcx config', 'ok', false, f => Object.assign(layers({ type: 'explicit', file: `${HOME}/g.yaml`, mode: 0o600 })(f), { gcxEnv: gcxEnvOf({ GCX_CONFIG: `${HOME}/g.yaml`, DO_NOT_TRACK: '1' }) }), /telemetry disabled by DO_NOT_TRACK;/],
  ['gcx config', 'mode', true, layers({ type: 'user', file: `${HOME}/.config/gcx/config.yaml`, mode: 0o644 }), /^the user file.*chmod 600 ~\/\.config\/gcx\/config\.yaml;/],
  // macOS's user file: a space in its path, so the command quotes it, ~/ outside the quotes
  ['gcx config', 'mode', true, f => Object.assign(macOS(layers({ type: 'user', file: `${HOME}/Library/Application Support/gcx/config.yaml`, mode: 0o644 })(f)), { gcxConfig: { ...f.gcxConfig, layers: [{ type: 'user', file: `${HOME}/Library/Application Support/gcx/config.yaml`, mode: 0o644 }], mac: true } }),
    /^the user file.*telemetry and the token not checked on macOS/],
  ['gcx config', 'local', true, layers({ type: 'local', file: `${HERE}/.gcx.yaml`, mode: 0o600 }, { type: 'user', file: `${HOME}/.config/gcx/config.yaml`, mode: 0o600 }), /a \.gcx\.yaml in this folder overrides the user file for gcx run from here \(cloud push never reads it\);/],
  ['gcx config', 'unknown', false, f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, view: hang } }), /^the user file, mode 600.*no answer in 10 s/],
  ['gcx config', 'unknown', false, f => Object.assign(f, { gcxConfig: { ...f.gcxConfig, view: ok('not json') } }), /gcx config view gave nothing.*its answer is not JSON/],
  ['gcx config', 'mac', false, f => Object.assign(macOS(f), { gcxConfig: { ...f.gcxConfig, ran: false, paths: null, view: null, mac: true } }), /^the user file, mode 600.*telemetry and the token not checked on macOS/],
  ['gcx config', 'nogcx', false, noGcx, /^–/],
  ['gcx env', 'clear', false, f => f, /^GCX_CONFIG, GCX_CONTEXT and gcx's GRAFANA_ overrides not set/],
  // every variable set empty is unset
  ['gcx env', 'clear', false, vars(Object.fromEntries([...GCX_VARIABLES, ...GRAFANA_OVERRIDES].map(k => [k, '']))), /^GCX_CONFIG, GCX_CONTEXT and gcx's GRAFANA_ overrides not set/],
  ['gcx env', 'token', true, vars({ GRAFANA_TOKEN: 'planted-token-value' }), /^GRAFANA_TOKEN is set.*unset it \(unset GRAFANA_TOKEN\), so cloud push, cloud learn and the gcx line cloud files prints all read the same context/],
  ['gcx env', 'server', true, vars({ GRAFANA_SERVER: 'https://made-up.example' }), /^GRAFANA_SERVER is set.*gcx 1\.9\.1 refuses your context's token for GRAFANA_SERVER's address/],
  ['gcx env', 'server', true, vars({ GRAFANA_SERVER: 'https://made-up.example', GRAFANA_TOKEN: 'planted-token-value' }), /^GRAFANA_SERVER and GRAFANA_TOKEN are set.*with GRAFANA_TOKEN too, gcx 1\.9\.1 pushes to GRAFANA_SERVER's address with that token/],
  ['gcx env', 'config', true, vars({ GCX_CONFIG: '/home/you/g.yaml' }), /^GCX_CONFIG is set.*unset it \(unset GCX_CONFIG\), so cloud push, cloud learn and the gcx line cloud files prints all read gcx's default config/],
  ['gcx env', 'config', true, vars({ GCX_CONFIG: '/home/you/g.yaml', GCX_CONTEXT: 'planted-context', GRAFANA_ORG_ID: '2' }), /^GCX_CONFIG, GCX_CONTEXT and GRAFANA_ORG_ID are set.*unset them \(unset GCX_CONFIG GCX_CONTEXT GRAFANA_ORG_ID\), so cloud push, cloud learn and the gcx line cloud files prints all read gcx's default config and the same context, and gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's/],
  ['gcx env', 'context', true, vars({ GCX_CONTEXT: 'planted-context' }), /^GCX_CONTEXT is set.*unset it \(unset GCX_CONTEXT\), so gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's/],
  ['gcx env', 'override', true, vars({ GRAFANA_STACK_ID: '4' }), /^GRAFANA_STACK_ID is set.*cloud push, cloud learn and cloud files refuse while it is/],
  ['gcx env', 'nogcx', false, noGcx, /^–/],
  // with no gcx, a variable that is set is still named, and is nothing to fix
  ['gcx env', 'token', false, f => vars({ GRAFANA_TOKEN: 'planted-token-value' })(noGcx(f)), /^GRAFANA_TOKEN is set/],
  ['cloud', 'some', false, f => f, /^1 target file, kept by cloud push or cloud learn/],
  ['cloud', 'none', false, f => Object.assign(f, { cloud: { ...f.cloud, files: [] } }), /^none.*node scripts\/grafana\.mjs cloud push pushes the dashboards and keeps a target file, once for each Cloud stack, from any one machine \(optional\)/],
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { ...f.cloud, files: [{ name: 'planted-target.json', mode: 0o644 }, { name: 'b.json', mode: 0o600 }] } }), /^1 target file can be read by others.*chmod 600 ~\/\.config\/skyggn\/targets\/\*/],
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { dir: `${HOME}/my config/targets`, files: [{ name: 'b.json', mode: 0o644 }] } }), /^1 target file can be read by others.*chmod 600 ~\/'my config\/targets'\/\*/],
  // what others can do is said as the modes give it: change alone, or read and change, over all of them
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { ...f.cloud, files: [{ name: 'a.json', mode: 0o620 }, { name: 'b.json', mode: 0o600 }] } }), /^1 target file can be changed by others.*chmod 600 ~\/\.config\/skyggn\/targets\/\*/],
  // each kind found, with how many files: two files whose modes differ are never called what neither is
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { ...f.cloud, files: [{ name: 'a.json', mode: 0o620 }, { name: 'b.json', mode: 0o604 }] } }), /^1 target file can be read by others, 1 can be changed by others.*chmod 600 ~\/\.config\/skyggn\/targets\/\*/],
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { ...f.cloud, files: [{ name: 'a.json', mode: 0o602 }, { name: 'b.json', mode: 0o640 }, { name: 'c.json', mode: 0o666 }, { name: 'd.json', mode: 0o610 }] } }), /^1 target file can be read and changed by others, 1 can be read by others, 1 can be changed by others, 1 can be run by others.*chmod 600 /],
  ['cloud', 'mode', true, f => Object.assign(f, { cloud: { ...f.cloud, files: [{ name: 'a.json', mode: 0o666 }, { name: 'b.json', mode: 0o664 }] } }), /^2 target files can be read and changed by others.*chmod 600 ~\/\.config\/skyggn\/targets\/\*/],
  ['token file', 'refused', true, tok({ mode: 0o620 }), /^~\/\.config\/skyggn\/remote\.token can be changed by others \(mode 620\).*chmod 600 ~\/\.config\/skyggn\/remote\.token, or node scripts\/grafana\.mjs token --yes/],
  ['cloud', 'nogcx', false, noGcx, /^–/],
  // the stores off: alloy alone, natively, one program in the cache and no tar needed
  ['native', 'ready', false, alone(), /^alloy can run here without Docker.*it is in ~\/\.cache\/skyggn\/grafana/],
  ['native', 'none', false, f => alone()(Object.assign(f, { native: { ...f.native, have: 5, alloy: false, tar: false } })), new RegExp(`^alloy is not in ~/\\.cache/skyggn/grafana: the next start downloads it, about ${mb(DOWNLOAD.alloy)} MB$`)],
  ['native', 'elsewhere', false, f => alone()(macOS(f)), /^not on an Intel Mac: --stores off runs natively on Linux \(x86_64 or arm64\) and macOS \(Apple silicon\) alone; start --stores on runs the stack under Docker$/],
  // Docker is not needed by alloy alone, even where it was the way kept
  ['docker', 'nodaemon', false, f => alone()(Object.assign(f, { way: 'docker', docker: { ok: false, kind: 'nodaemon' } })), /^its daemon does not answer.*alloy alone needs none/],
  ['docker', 'ok', false, f => alone()(Object.assign(f, { way: undefined, docker: DOCKER_OK, volumes: true, native: { ...f.native, data: true } })), /^answers.*Docker Compose version v5\.7\.0/],
  ['stack', 'native', false, alone(), /^alloy alone, up natively.*nothing is kept here/],
  // down after a reboot: start brings it back, and it is no more to fix than a stack that is down
  ['stack', 'down', false, alone({ whose: null, forward: forwardOf(null, { answers: false }) }), /^alloy alone, down.*node scripts\/grafana\.mjs start/],
  ['stack', 'other', false, alone({ whose: 'other' }), /^alloy alone.*node scripts\/grafana\.mjs status says which/],
  ['export', 'on', false, alone(), /^Claude Code's and skyggn's, to alloy here/],
  ['export', 'part', false, alone({ skyggn: 'off' }), /^Claude Code's to alloy here, skyggn's off.*node scripts\/grafana\.mjs on/],
  ['export', 'off-down', false, alone({ whose: null, claude: 'off', skyggn: 'off' }), /^off.*node scripts\/grafana\.mjs start turns it on with alloy/],
  ['records', 'remote', false, alone(), /^at the remote.*nothing is kept here/],
  ['records', 'remote', false, alone({ whose: null }), /^at the remote.*nothing is kept here/],
  ['remote', 'set', false, alone(), /^set.*answers 200 x412, no answer in time x3 since alloy started/],
  ['remote', 'down', false, alone({ whose: null, forward: forwardOf(null, { answers: false }) }), /^set.*node scripts\/grafana\.mjs start/],
  ['remote', 'refused', true, alone({ forward: forwardOf({ ...STATE, dropped: { Unauthenticated: 7 } }) }), /^refused.*HTTP 401, 7 records dropped/],
]
// The kinds that are to fix, as the table of doctor's lines says: FIXES must be this.
const TO_FIX = {
  node: ['old'], system: ['windows-side'], native: ['notar'], docker: ['both', 'absent', 'stopped', 'nocompose', 'refused', 'nodaemon'], claude: ['none-wsl', 'none'],
  mod: ['absent', 'other', 'unreadable', 'configdir', 'leftover'], options: ['wrong'], stack: ['partial', 'unknown', 'slow', 'failed'], export: ['managed'], records: [],
  remote: ['refused', 'silent', 'idle'], 'token file': ['refused'], bin: [], gcx: [], 'gcx config': ['telemetry', 'mode', 'local'],
  'gcx env': ['config', 'context', 'server', 'token', 'override'], cloud: ['mode'],
}

test('every value of every line, against whether it is to fix', () => {
  assert.deepEqual(Object.keys(VALUES), LINES)
  assert.deepEqual(FIXES, TO_FIX)
  for (const l of LINES) for (const k of FIXES[l]) assert.ok(VALUES[l].includes(k), `${l}: ${k}`)
  const seen = Object.fromEntries(LINES.map(l => [l, new Set()]))
  for (const [label, kind, fix, change, words] of CASES) {
    const got = judgeLine(label, change(base()))
    const at = `${label} ${kind} ${fix}: ${got.text}`
    assert.equal(got.kind, kind, at)
    assert.equal(got.fix, fix, at)
    assert.match(got.text, words, at)
    seen[label].add(kind)
  }
  // every value each line can give is walked
  for (const l of LINES) assert.deepEqual([...seen[l]].sort(), [...VALUES[l]].sort(), l)
  // the facts of a machine with everything working: nothing to fix
  const all = judge(base())
  assert.deepEqual(all.map(l => l.label), LINES)
  assert.deepEqual(all.filter(l => l.fix), [])
  assert.equal(summary(all), 'nothing to fix')
  // ... and with skyggn installed by name, alone, beside this folder, or doctor run from it
  for (const mod of [{ installed: true, entries: [] }, { installed: true }, { installed: true, inside: true, entries: [] }]) {
    const lines = judge(installed(mod)(base()))
    assert.equal(summary(lines), 'nothing to fix', JSON.stringify(mod))
  }
  // ... and with this clone's own mod/ named, alone or beside the root, or beside skyggn installed by name
  const own = { path: `${HERE}/mod`, isThis: false, own: true, other: null }
  for (const mod of [{ entries: [own] }, { entries: [{ path: HERE, isThis: true, other: null }, own] }, { installed: true, entries: [own] }]) {
    const f = base()
    const lines = judge(Object.assign(f, { mod: { ...f.mod, ...mod } }))
    assert.equal(summary(lines), 'nothing to fix', JSON.stringify(mod))
  }
})

test('a person on an Intel Mac who wants only the pane in the Desktop app, with no Docker, no config file and no export keys, has nothing to fix', () => {
  const f = Object.assign(macOS(base()), {
    wanted: false, way: undefined, docker: { kind: 'absent' }, claude: { path: null, desktop: true }, status: { json: statusOf() },
    bin: { path: null, real: null, kind: 'none' }, gcx: { path: null }, gcxConfig: null, cloud: { dir: '/x', files: [] },
  })
  const lines = judge(f)
  assert.deepEqual(lines.filter(l => l.fix), [])
  assert.equal(lines.find(l => l.label === 'docker').text, 'no docker command: install Docker Desktop')
  assert.equal(lines.find(l => l.label === 'stack').text, 'not set up (optional): node scripts/grafana.mjs setup')
  // and the same person who has started the stack once is told Docker is to fix
  assert.equal(judgeLine('docker', { ...f, wanted: true }).fix, true)
  // on Apple silicon from an Intel Node: the arm64 Node needs no Docker, which is then nothing to fix
  for (const wanted of [false, true]) {
    const intelNode = judgeLine('docker', { ...f, translated: true, wanted })
    assert.deepEqual([intelNode.text, intelNode.fix], ['no docker command: the arm64 Node needs none, as it runs the stack natively; for the stack under Docker, install Docker Desktop', false], String(wanted))
  }
  // and one with no Desktop app and no claude on the PATH is told to install one
  assert.deepEqual([judgeLine('claude', { ...f, claude: { path: null, desktop: false } }).fix, judgeLine('claude', { ...f, claude: { path: null, desktop: false } }).text], [true, 'none on the PATH: install Claude Code, or the Desktop app'])
})

test('the stores off, alloy alone up with nothing to fix, and down after a reboot with nothing to fix either', () => {
  const lines = judge(alone()(base()))
  assert.equal(summary(lines), 'nothing to fix')
  const text = Object.fromEntries(lines.map(l => [l.label, l.text]))
  assert.deepEqual([text.native, text.stack, text.export, text.records], ['alloy can run here without Docker: it is in ~/.cache/skyggn/grafana', 'alloy alone, up natively; nothing is kept here', 'Claude Code\'s and skyggn\'s, to alloy here', 'at the remote: nothing is kept here'])
  const down = judge(alone({ whose: null, forward: forwardOf(null, { answers: false }) })(base()))
  assert.equal(summary(down), 'nothing to fix')
  // the stores on: nothing of the lines changes with a config file that says nothing of them
  assert.deepEqual(judge(Object.assign(base(), { stores: 'on' })), judge(base()))
})

test('doctor on a Mac, each person: no Docker is nothing to fix where the native stack runs, the Mac\'s figures, a Docker way remembered with the native stack beside it, an Intel Mac and an Intel Node', t => {
  const DOWN_STATUS = { json: statusOf({ whose: null, claude: 'off', skyggn: 'off' }) }
  const fresh = f => Object.assign(apple(f), { wanted: false, way: undefined, native: { ...f.native, have: 0, alloy: false, data: false }, status: DOWN_STATUS })
  const people = [
    ['new, no Docker', f => Object.assign(fresh(f), { docker: { kind: 'absent' } }), { native: 'none of its programs yet: the first native start downloads about 741 MB, and Alloy 98 MB more to forward', docker: 'no docker command: the native stack needs none' }],
    ['new, Docker closed', f => Object.assign(fresh(f), { docker: { kind: 'nodaemon' } }), { docker: 'its daemon does not answer: the native stack needs none; start --docker runs a stack kept in Docker, once it answers' }],
    ['new, Docker open', f => Object.assign(fresh(f), { docker: DOCKER_OK, volumes: false }), { docker: 'answers: Docker Compose version v5.7.0' }],
    ['started by compose by hand, nothing remembered, Docker open', f => Object.assign(fresh(f), { docker: DOCKER_OK, volumes: true }), { docker: 'answers: Docker Compose version v5.7.0' }],
    ['under Docker since an earlier version, Docker open', f => Object.assign(apple(f), { way: 'docker', docker: DOCKER_OK, status: DOWN_STATUS }), { docker: 'answers: Docker Compose version v5.7.0' }],
    ['under Docker since an earlier version, Docker closed', f => Object.assign(apple(f), { way: 'docker', docker: { kind: 'nodaemon' }, status: DOWN_STATUS }), { docker: 'its daemon does not answer: start Docker Desktop; the stack last ran under it; start --native runs the native stack, with its own data' }, ['docker']],
    ['the native stack up, forwarding', f => tok({})(Object.assign(apple(f), { saved: { forward: forwardOf(null), error: null }, docker: { kind: 'absent' } })), { native: 'the stack can run here without Docker: its 5 programs and Alloy are in ~/.cache/skyggn/grafana', docker: 'no docker command: the native stack needs none' }],
    ['alloy alone', f => alone()(apple(f)), { native: 'alloy can run here without Docker: it is in ~/.cache/skyggn/grafana', docker: 'no docker command: alloy alone needs none' }],
    ['an Intel Mac, Docker open', f => Object.assign(macOS(f), { docker: DOCKER_OK, way: 'docker' }), { native: 'not on an Intel Mac: the stack runs under Docker', docker: 'answers: Docker Compose version v5.7.0' }],
    ['an Intel Node on Apple silicon, Docker open', f => Object.assign(macOS(f), { translated: true, docker: DOCKER_OK, way: 'docker' }), { system: 'macOS on Apple silicon (this Node is the Intel build)', native: 'this Node is built for Intel, and the arm64 one runs the stack natively (nodejs.org)' }],
  ]
  for (const [who, make, want, fixes = []] of people) {
    const lines = judge(make(base()))
    t.diagnostic(`${who}:\n${lines.map(l => `${l.label.padEnd(12)} ${l.text}`).join('\n')}\n${summary(lines)}`)
    const text = Object.fromEntries(lines.map(l => [l.label, l.text]))
    for (const [label, words] of Object.entries(want)) assert.equal(text[label], words, `${who}: ${label}`)
    // nothing of the stack is to fix, but what the person must do for the way remembered
    assert.deepEqual(lines.filter(l => ['system', 'native', 'docker', 'stack'].includes(l.label) && l.fix).map(l => l.label), fixes, who)
    if (who.startsWith('an Intel')) continue
    // a Mac with Apple silicon names no Docker-only stack, /proc or a namespace
    assert.doesNotMatch(lines.map(l => l.text).join('\n'), /not on macOS|runs under Docker alone|\/proc|namespace/, who)
  }
})

// With no docker command, or a daemon that does not answer, the fix by system: Docker Desktop on
// macOS (Apple silicon here), Docker in WSL, Docker or its service on Linux. Each row's words are its
// own literal; doctor's docker line, with Docker the way remembered, and the --docker line hold them.
test('no docker command, or a daemon that does not answer: doctor and the --docker line give each system\'s fix', () => {
  const enoent = { error: Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' }) }
  const compose = { code: 0, stdout: 'Docker Compose version v5.7.0\n' }
  const down = { code: 1, stdout: '', stderr: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?' }
  const apart = '; start --native runs the native stack, with its own data'
  for (const [name, make, kind, words, mac] of [
    ['Linux', linux, 'absent', 'install Docker', ''],
    ['Linux', linux, 'nodaemon', 'start Docker (its service)', ''],
    ['WSL', f => f, 'absent', 'install Docker', ''],
    ['WSL', f => f, 'nodaemon', 'start Docker', ''],
    ['macOS', apple, 'absent', 'install Docker Desktop', apart],
    ['macOS', apple, 'nodaemon', 'start Docker Desktop', apart],
  ]) {
    const f = Object.assign(make(base()), { way: 'docker', wanted: true, docker: { kind } })
    const system = { platform: f.platform, wsl: f.wsl }
    assert.equal(dockerFix(kind, system), words, `${name} ${kind}`)
    const line = judgeLine('docker', f)
    const said = kind === 'absent' ? 'no docker command' : 'its daemon does not answer'
    assert.deepEqual([line.text, line.fix], [`${said}: ${words}; the stack last ran under it${mac}`, true], `${name} ${kind}`)
    const verdict = kind === 'absent' ? dockerVerdict(enoent, undefined, system) : dockerVerdict(compose, down, system)
    assert.equal(verdict.line, kind === 'absent' ? `no Docker here (no docker command): ${words}, or leave out --docker` : `Docker's daemon does not answer: ${words}, then run this again`, `${name} ${kind}`)
  }
})

test('doctor asks sysctl whether this Node runs translated on darwin-x64 alone, and reads 1 as an Intel Node on Apple silicon', async () => {
  const w = world()
  try {
    const asked = []
    const io = extra => ioOf(w, { ...extra, run: async (cmd, args, o) => {
      if (cmd === '/usr/sbin/sysctl') { asked.push(args.join(' ')); return ok(extra.says) }
      return run(cmd, args, o)
    } })
    for (const [platform, arch, says, kind] of [['darwin', 'x64', '1\n', 'intel-node'], ['darwin', 'x64', '0\n', 'elsewhere'], ['darwin', 'x64', '', 'elsewhere'], ['darwin', 'arm64', '1\n', 'none'], ['linux', 'x64', '1\n', 'none']]) {
      asked.length = 0
      const l = await lineIn(io({ platform, arch, says }), 'native')
      assert.equal(l.kind, kind, `${platform} ${arch} ${JSON.stringify(says)}: ${l.text}`)
      assert.deepEqual(asked, platform === 'darwin' && arch === 'x64' ? ['-in sysctl.proc_translated'] : [], `${platform} ${arch}`)
    }
  } finally {
    w.done()
  }
})

test('the summary names each line to fix, in order', () => {
  const f = Object.assign(base(), { node: '20.11.0', claude: { path: null, desktop: false }, status: { slow: 200000 } })
  const lines = judge(f)
  assert.equal(summary(lines), '3 to fix: node, claude, stack')
})

// --- the scrub ---

test('the scrub hides each secret whole and every address not on this machine', () => {
  const secrets = ['https://otlp-gateway-made-up.example/otlp', '135791', 'planted-label', 'planted-context', 'ab']
  assert.equal(scrub('status failed: https://otlp-gateway-made-up.example/otlp?k=planted#planted as 135791, label planted-label', secrets), 'status failed: <address> as <hidden>, label <hidden>')
  assert.equal(scrub('context "planted-context": https://made-up-stack.example did not answer', secrets), 'context "<hidden>": <address> did not answer')
  // whole: an id inside a longer number or word is left; a secret too short to tell from a word is left
  assert.equal(scrub('1357910 and x135791 and 135791.', secrets), '1357910 and x135791 and <hidden>.')
  assert.equal(scrub('a tab and ab', secrets), 'a tab and ab')
  // this machine's addresses stay, in every spelling; any other scheme goes
  assert.equal(scrub('http://127.0.0.1:3000 http://localhost:4318/v1 http://[::1]:9 https://127.0.0.1.example.com ssh://made-up.example', []), 'http://127.0.0.1:3000 http://localhost:4318/v1 http://[::1]:9 <address> <address>')
})

// --- a scratch machine: the real fs and the fakes, doctor run in this process or as a program ---

// gather's facts with every wait settled.
async function settled(io) {
  const f = gather(io)
  for (const k of ['docker', 'ours', 'volumes', 'translated', 'claude', 'status', 'gcx', 'gcxConfig']) f[k] = await f[k]
  f.now = Date.now()
  return f
}
const lineIn = async (io, label) => judgeLine(label, await settled(io))

test('mod: the key as this folder, as ~/, through a link, among others; another skyggn; absent; no file; not JSON; CLAUDE_CONFIG_DIR', async () => {
  const w = world()
  try {
    const settings = w.env.SKYGGN_GRAFANA_SETTINGS
    const write = dirs => writeFileSync(settings, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: dirs } }, null, 2))
    const io = ioOf(w)
    const mod = async () => lineIn(io, 'mod')
    assert.deepEqual([(await mod()).kind, (await mod()).fix], ['absent', true])
    assert.match((await mod()).text, /settings\.json is not there: node scripts\/grafana\.mjs setup writes it; an install by name for one project is in that project's settings, which doctor does not read$/)
    write(w.root)
    assert.equal((await mod()).kind, 'loads')
    // as ~/ (the home here holds it), through a link, among others joined by the path delimiter
    const inHome = join(w.home, 'tools', 'skyggn')
    mkdirSync(dirname(inHome), { recursive: true })
    symlinkSync(w.root, inHome)
    write('~/tools/skyggn')
    assert.equal((await mod()).kind, 'loads')
    write(`${join(w.dir, 'elsewhere')}:${inHome}`)
    assert.equal((await mod()).kind, 'loads')
    write(join(w.dir, 'elsewhere'))
    assert.deepEqual([(await mod()).kind, (await mod()).fix], ['absent', true])
    // another skyggn: a folder whose manifest is skyggn's, by its real path
    const other = join(w.dir, 'old-skyggn')
    mkdirSync(join(other, '.claude-plugin'), { recursive: true })
    writeFileSync(join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.14.0' }))
    write(`${w.root}:${other}`)
    assert.match((await mod()).text, new RegExp(`names this folder and another skyggn, ${other} \\(0\\.14\\.0\\): one copy at a time$`))
    write(other)
    assert.deepEqual([(await mod()).kind, (await mod()).fix], ['other', true])
    // a file that is not JSON: its own words, and none of the file's
    writeFileSync(settings, '{"env": {"KEY": sk-planted}')
    const bad = await mod()
    assert.deepEqual([bad.kind, bad.fix, bad.text], ['unreadable', true, `${settings} is not valid JSON: fix it, then run this again`])
    // CLAUDE_CONFIG_DIR without SKYGGN_GRAFANA_SETTINGS; with it, the file it names is read
    write(w.root)
    const configDir = { ...w.env, CLAUDE_CONFIG_DIR: join(w.dir, 'claude') }
    assert.equal((await lineIn(ioOf(w, { env: configDir }), 'mod')).kind, 'loads')
    delete configDir.SKYGGN_GRAFANA_SETTINGS
    const cd = await lineIn(ioOf(w, { env: configDir }), 'mod')
    assert.deepEqual([cd.kind, cd.fix], ['configdir', true])
    assert.equal(cd.text, configDirRefusal(configDir))
    assert.match(cd.text, /^CLAUDE_CONFIG_DIR is set, so Claude Code reads its settings in \S+\/claude: put export SKYGGN_GRAFANA_SETTINGS=\S+\/claude\/settings\.json in your shell's profile/)
    // set to the empty string it is not set: the default file is read
    assert.equal((await lineIn(ioOf(w, { env: { ...configDir, CLAUDE_CONFIG_DIR: '' } }), 'mod')).kind, 'absent')
  } finally {
    w.done()
  }
})

test('mod: this clone\'s own mod/ named, alone or beside the root, loads and is not another skyggn; another clone\'s mod/ is', async () => {
  const w = world()
  try {
    const write = dirs => writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: dirs } }))
    const io = ioOf(w)
    const mod = async () => lineIn(io, 'mod')
    const own = join(w.root, 'mod')
    mkdirSync(join(own, '.claude-plugin'), { recursive: true })
    writeFileSync(join(own, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.18.0' }))
    // mod/ alone: one copy, which loads; setup names the clone's root in its place
    write(own)
    const alone = await mod()
    assert.deepEqual([alone.kind, alone.fix], ['loads', false], alone.text)
    assert.equal(alone.text, `${w.env.SKYGGN_GRAFANA_SETTINGS} names this clone's own plugin folder, ${own}, which loads; node scripts/grafana.mjs setup names this folder, the clone's root, in its place`)
    // ... through a link, and as ~/ where the home holds the clone
    const inHome = join(w.home, 'tools', 'skyggn')
    mkdirSync(dirname(inHome), { recursive: true })
    symlinkSync(w.root, inHome)
    write('~/tools/skyggn/mod')
    assert.deepEqual([(await mod()).kind, (await mod()).fix], ['loads', false])
    // the root and mod/ both named: it loads, as with the root alone
    write(`${w.root}:${own}`)
    const both = await mod()
    assert.deepEqual([both.kind, both.fix], ['loads', false], both.text)
    assert.doesNotMatch(both.text, /another skyggn|one copy at a time/)
    // valid siblings: another clone's mod/ is another skyggn, and a mod/ here with no skyggn manifest is no copy
    const other = join(w.dir, 'old-skyggn', 'mod')
    mkdirSync(join(other, '.claude-plugin'), { recursive: true })
    writeFileSync(join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.14.0' }))
    write(other)
    const elsewhere = await mod()
    assert.deepEqual([elsewhere.kind, elsewhere.fix], ['other', true])
    assert.match(elsewhere.text, new RegExp(`names another skyggn, ${other} \\(0\\.14\\.0\\): one copy at a time$`))
    writeFileSync(join(own, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'another' }))
    write(own)
    assert.deepEqual([(await mod()).kind, (await mod()).fix], ['absent', true])
  } finally {
    w.done()
  }
})

test('mod: a hooks/hooks.json at this clone\'s top that names a module beside mod/\'s is to fix; one that names none, or a copy with no mod/, is not', async () => {
  const w = world()
  try {
    writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root } }))
    const io = ioOf(w)
    const mod = async () => { const l = await lineIn(io, 'mod'); return [l.kind, l.fix] }
    const left = join(w.root, 'hooks', 'hooks.json')
    const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text) }
    // mod/'s own hooks file alone: it loads
    put(join(w.root, 'mod', 'hooks', 'hooks.json'), JSON.stringify({ modules: ['./register.tsx'] }))
    assert.deepEqual(await mod(), ['loads', false])
    // planted: an untracked hooks/hooks.json at the clone's top that names a module
    put(left, JSON.stringify({ description: 'skyggn hooks module', modules: ['./register.tsx'] }))
    const line = await lineIn(io, 'mod')
    assert.deepEqual([line.kind, line.fix], ['leftover', true])
    assert.equal(line.text, `${left} names a hooks module beside mod/hooks/hooks.json, so Claude Code loads neither: move this folder's hooks/ out of it`)
    // ... spelled another way: another module's name, two modules, the keys in another order, no spaces
    for (const modules of [['./old.tsx'], ['./register.tsx', './b.tsx']]) {
      put(left, JSON.stringify({ modules, description: 'x' }))
      assert.deepEqual(await mod(), ['leftover', true], JSON.stringify(modules))
    }
    put(left, '{\n  "modules" : [ "./register.tsx" ]\n}\n')
    assert.deepEqual(await mod(), ['leftover', true], 'with spaces')
    // this folder not named: Claude Code would load neither once setup names it
    writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: join(w.dir, 'elsewhere') } }))
    const unnamed = await lineIn(io, 'mod')
    assert.deepEqual([unnamed.kind, unnamed.fix], ['leftover', true])
    assert.equal(unnamed.text, `${left} names a hooks module beside mod/hooks/hooks.json, so Claude Code would load neither once node scripts/grafana.mjs setup names this folder: move this folder's hooks/ out of it`)
    writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root } }))
    // valid, the same shape: a file that names no module, an empty list, a string, a file that is not JSON
    for (const text of ['{"description":"x"}', '{"modules":[]}', '{"modules":"./register.tsx"}', 'not json']) {
      put(left, text)
      assert.deepEqual(await mod(), ['loads', false], text)
    }
    // a copy installed by name: its own hooks/hooks.json is the mod's, and it has no mod/
    put(left, JSON.stringify({ modules: ['./register.tsx'] }))
    rmSync(join(w.root, 'mod'), { recursive: true, force: true })
    assert.deepEqual(await mod(), ['loads', false])
  } finally {
    w.done()
  }
})

test('mod and options: skyggn installed by name, read from the settings file, and doctor run from the installed copy wherever its plugins folder is', async () => {
  const w = world()
  try {
    const settings = w.env.SKYGGN_GRAFANA_SETTINGS
    const write = data => writeFileSync(settings, JSON.stringify(data, null, 2))
    const io = ioOf(w)
    const both = async (i = io) => { const f = await settled(i); return [judgeLine('mod', f), judgeLine('options', f)].map(l => [l.kind, l.fix, l.text]) }
    // the installed copy alone: it loads, nothing to fix, and its options are its own key's
    write({ enabledPlugins: { 'skyggn@skyggn': true }, pluginConfigs: { skyggn: { options: { palette: 'neon' } }, 'skyggn@skyggn': { options: { palette: 'ember' } } } })
    let [mod, opts] = await both()
    assert.deepEqual(mod.slice(0, 2), ['installed', false])
    assert.deepEqual(opts, ['set', false, '1 set (skyggn@skyggn), each of its type'])
    // turned off, or another value than true: none of it
    write({ enabledPlugins: { 'skyggn@skyggn': false }, pluginConfigs: { 'skyggn@skyggn': { options: { palette: 'ember' } } } })
    ;[mod, opts] = await both()
    assert.deepEqual([mod[0], opts[0]], ['absent', 'none'])
    // this folder named beside it: this folder loads, and reads skyggn@inline over skyggn, key by key
    write({
      env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, enabledPlugins: { 'skyggn@skyggn': true },
      pluginConfigs: { skyggn: { options: { palette: 'ember', usage: 'yes' } }, 'skyggn@inline': { options: { usage: false } }, 'skyggn@skyggn': { options: { palette: 'neon' } } },
    })
    ;[mod, opts] = await both()
    assert.deepEqual(mod.slice(0, 2), ['both', false])
    assert.deepEqual(opts, ['set', false, '2 set, each of its type'])
    write({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, pluginConfigs: { skyggn: { options: { palette: 'ember' } }, 'skyggn@inline': { options: { palette: 'neon' } } } })
    ;[mod, opts] = await both()
    assert.deepEqual([mod[0], opts[0], opts[1]], ['loads', 'wrong', true])
    // skyggn@inline turned off: the installed copy loads in this folder's place
    write({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, enabledPlugins: { 'skyggn@skyggn': true, 'skyggn@inline': false }, pluginConfigs: { skyggn: { options: { palette: 'ember' } } } })
    ;[mod, opts] = await both()
    assert.deepEqual([mod[0], opts], ['installed', ['none', false, 'none set (skyggn@skyggn)']])
    // doctor run from the installed copy: under the cache of ~/.claude/plugins, of the folder
    // CLAUDE_CODE_PLUGIN_CACHE_DIR names (through a link too), of CLAUDE_CONFIG_DIR's, or reached through a link
    const copyAt = plugins => {
      const at = join(plugins, 'cache', 'skyggn', 'skyggn', '0.0.1-spec')
      mkdirSync(join(at, '.claude-plugin'), { recursive: true })
      copyFileSync(join(w.root, '.claude-plugin', 'plugin.json'), join(at, '.claude-plugin', 'plugin.json'))
      return at
    }
    write({ enabledPlugins: { 'skyggn@skyggn': true } })
    const inHome = copyAt(join(w.home, '.claude', 'plugins'))
    ;[mod] = await both(ioOf(w, { root: inHome, cwd: inHome }))
    assert.deepEqual(mod.slice(0, 2), ['installed', false])
    assert.match(mod[2], /^this folder is skyggn installed by name \(skyggn@skyggn\), on in .*settings\.json; the stack needs a clone: clone skyggn and run setup there \(README\.md, Install\)$/)
    const inside = async i => /^this folder is skyggn installed by name /.test((await both(i))[0][2])
    const moved = copyAt(join(w.dir, 'plugins-moved'))
    assert.equal(await inside(ioOf(w, { root: moved, cwd: moved })), false)
    assert.equal(await inside(ioOf(w, { root: moved, cwd: moved, env: { ...w.env, CLAUDE_CODE_PLUGIN_CACHE_DIR: join(w.dir, 'plugins-moved') } })), true)
    symlinkSync(join(w.dir, 'plugins-moved'), join(w.dir, 'plugins-link'))
    assert.equal(await inside(ioOf(w, { root: moved, cwd: moved, env: { ...w.env, CLAUDE_CODE_PLUGIN_CACHE_DIR: join(w.dir, 'plugins-link') } })), true)
    const config = copyAt(join(w.dir, 'claude-config', 'plugins'))
    assert.equal(await inside(ioOf(w, { root: config, cwd: config })), false)
    assert.equal(await inside(ioOf(w, { root: config, cwd: config, env: { ...w.env, CLAUDE_CONFIG_DIR: join(w.dir, 'claude-config') } })), true)
    symlinkSync(inHome, join(w.dir, 'copy-link'))
    assert.equal(await inside(ioOf(w, { root: join(w.dir, 'copy-link'), cwd: w.dir })), true)
    // this folder, a clone, is none of them
    assert.equal(await inside(io), false)
    // not on in this settings file: an install for one project, which doctor does not read
    write({})
    ;[mod] = await both(ioOf(w, { root: inHome, cwd: inHome }))
    assert.match(mod[2], /, not on in .*settings\.json; an install for one project is in that project's settings, which doctor does not read; /)
    // a clone named loads in its place
    write({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, enabledPlugins: { 'skyggn@skyggn': true } })
    ;[mod] = await both(ioOf(w, { root: inHome, cwd: inHome }))
    assert.deepEqual(mod, ['both', false, `${settings} names a clone, ${w.root}, which loads in this installed copy's place`])
  } finally {
    w.done()
  }
})

test('the stack is wanted where the copy that loads sends to it: the installed copy by its own key, a clone by skyggn@inline over skyggn', async () => {
  const w = world()
  try {
    const at = `http://127.0.0.1:${config(w.env, w.home).ports.otlpHttp}`
    const wanted = async data => {
      writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify(data))
      return (await settled(ioOf(w))).wanted
    }
    const on = { 'skyggn@skyggn': true }
    assert.equal(await wanted({ pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } }), true)
    // the installed copy loads, and reads its own key alone
    assert.equal(await wanted({ enabledPlugins: on, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } }), false)
    assert.equal(await wanted({ enabledPlugins: on, pluginConfigs: { 'skyggn@skyggn': { options: { otlpEndpoint: at } } } }), true)
    // this folder named loads in its place
    assert.equal(await wanted({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, enabledPlugins: on, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } } } }), true)
    // a clone reads skyggn@inline over skyggn: an empty address there sends nothing
    assert.equal(await wanted({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, pluginConfigs: { skyggn: { options: { otlpEndpoint: at } }, 'skyggn@inline': { options: { otlpEndpoint: '' } } } }), false)
  } finally {
    w.done()
  }
})

test('options: each of the three types wrong once, a value not among its own, and none set, read from the settings file', async () => {
  const w = world()
  try {
    const io = ioOf(w)
    const set = o => writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ pluginConfigs: { skyggn: { options: o } } }))
    assert.equal((await lineIn(io, 'options')).text, 'none set')
    set({ otlpReports: 'true', hideAfterMinutes: '10', grafanaUrl: 3000, palette: 'neon', backdrop: 'aurora', unknownName: 1 })
    const l = await lineIn(io, 'options')
    assert.deepEqual([l.kind, l.fix], ['wrong', true])
    assert.equal(l.text.split('; ').length, 4)
    set({ backdrop: 'aurora', usage: false })
    assert.deepEqual([(await lineIn(io, 'options')).kind, (await lineIn(io, 'options')).text], ['set', '2 set, each of its type'])
  } finally {
    w.done()
  }
})

test('claude: none on the PATH in WSL with and without the Desktop app\'s folder, on Linux and on macOS; an answer that is no version', async () => {
  const w = world()
  try {
    const wsl = { release: '5.15.0-made-up-microsoft-standard-WSL2' }
    const said = async extra => { const l = await lineIn(ioOf(w, extra), 'claude'); return [l.kind, l.fix] }
    assert.deepEqual(await said(wsl), ['none-wsl', true])
    // WSL_DISTRO_NAME alone says WSL too
    assert.deepEqual(await said({ env: { ...w.env, WSL_DISTRO_NAME: 'Ubuntu' } }), ['none-wsl', true])
    mkdirSync(join(w.home, '.claude', 'remote'), { recursive: true })
    assert.deepEqual(await said(wsl), ['none-desktop', false])
    assert.deepEqual(await said(), ['none', true])
    // on macOS the Windows engine's folder says nothing: the app in ~/Applications (or /Applications) does
    assert.deepEqual(await said({ platform: 'darwin', arch: 'arm64' }), ['none', true])
    mkdirSync(join(w.home, 'Applications', 'Claude.app'), { recursive: true })
    assert.deepEqual(await said({ platform: 'darwin', arch: 'arm64' }), ['none-mac', false])
    // ... and /Applications, read through the fs doctor is given
    rmSync(join(w.home, 'Applications'), { recursive: true })
    const apps = { ...realFs, statSync: f => (f === '/Applications/Claude.app' ? { isDirectory: () => true, isFile: () => false } : realFs.statSync(f)) }
    assert.deepEqual(await said({ platform: 'darwin', arch: 'arm64', fs: apps }), ['none-mac', false])
    fakeClaude(w.bin, { mode: 'odd' })
    assert.equal((await lineIn(ioOf(w), 'claude')).text, 'unknown: Welcome! Some made-up words that are no')
    fakeClaude(w.bin, { version: '2.1.999' })
    assert.deepEqual(await said(), ['newer', false])
    assert.equal((await lineIn(ioOf(w), 'claude')).text, `2.1.999: newer than the newest tested, ${TESTED.at(-1)}`)
  } finally {
    w.done()
  }
})

test('system: in WSL, this folder on a Windows drive is named and is to fix', async () => {
  const w = world()
  try {
    const fs = { ...realFs, realpathSync: p => (p === w.root ? '/mnt/c/Users/you/skyggn' : realFs.realpathSync(p)) }
    const l = await lineIn(ioOf(w, { fs, release: '5.15.0-made-up-microsoft-standard-WSL2' }), 'system')
    assert.deepEqual([l.kind, l.fix, l.text], ['windows-side', true, 'Windows, in WSL (Linux x86_64); this folder is on a Windows drive: clone it in your home in WSL'])
    assert.equal((await lineIn(ioOf(w, { release: '5.15.0-made-up-microsoft-standard-WSL2' }), 'system')).kind, 'wsl')
    assert.equal((await lineIn(ioOf(w), 'system')).text, 'Linux x86_64')
  } finally {
    w.done()
  }
})

test('bin: a link to this folder\'s command, one into another npm prefix\'s skyggn, another program, none', async () => {
  const w = world()
  try {
    const io = ioOf(w)
    assert.equal((await lineIn(io, 'bin')).kind, 'none')
    const npmBin = join(w.dir, 'prefix', 'bin')
    mkdirSync(npmBin, { recursive: true })
    const withNpm = ioOf(w, { env: { ...w.env, PATH: `${npmBin}:${w.env.PATH}` } })
    symlinkSync(join(w.root, 'scripts', 'grafana.mjs'), join(npmBin, 'skyggn'))
    assert.equal((await lineIn(withNpm, 'bin')).text, 'skyggn on the PATH runs this folder')
    // npm link of another copy: <prefix>/lib/node_modules/skyggn is a link to it, and the bin a link into that
    rmSync(join(npmBin, 'skyggn'))
    const other = join(w.dir, 'copy')
    mkdirSync(join(other, '.claude-plugin'), { recursive: true })
    mkdirSync(join(other, 'scripts'), { recursive: true })
    writeFileSync(join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.14.0' }))
    writeFileSync(join(other, 'scripts', 'grafana.mjs'), '', { mode: 0o755 })
    mkdirSync(join(w.dir, 'prefix', 'lib', 'node_modules'), { recursive: true })
    symlinkSync(other, join(w.dir, 'prefix', 'lib', 'node_modules', 'skyggn'))
    symlinkSync('../lib/node_modules/skyggn/scripts/grafana.mjs', join(npmBin, 'skyggn'))
    assert.equal((await lineIn(withNpm, 'bin')).text, `skyggn on the PATH runs another copy of skyggn, ${other}: npm link in this folder takes it over, where npm's global folder is writable by you (never sudo); node scripts/grafana.mjs runs the same without it`)
    rmSync(join(npmBin, 'skyggn'))
    writeFileSync(join(npmBin, 'skyggn'), '#!/bin/sh\n', { mode: 0o755 })
    assert.equal((await lineIn(withNpm, 'bin')).text, `skyggn on the PATH is another program, ${join(npmBin, 'skyggn')}: npm link here would stop with EEXIST; use node scripts/grafana.mjs`)
    for (const k of ['none', 'this', 'copy', 'program']) assert.ok(!FIXES.bin.includes(k))
  } finally {
    w.done()
  }
})

const gcxCalls = gcx => gcx.calls().map(c => c.args.join(' '))

test('gcx config: a user file; a .gcx.yaml here; GCX_CONFIG; mode 644; telemetry, keychain and the token as gcx\'s view says', async () => {
  const w = world()
  try {
    let gcx = fakeGcx(w.bin)
    const io = ioOf(w)
    userFile(w)
    assert.equal((await lineIn(io, 'gcx config')).text, 'the user file, mode 600; telemetry disabled; keychain off; the current context has a token')
    assert.deepEqual(gcxCalls(gcx).sort(), ['--version', 'config path -o json', 'config view -o json'])
    // every call ran from this folder
    assert.deepEqual([...new Set(gcx.calls().map(c => c.cwd))], [w.root])
    gcx = fakeGcx(w.bin, { view: { ...GCX_VIEW, diagnostics: undefined, credentials: undefined } })
    const on = await lineIn(io, 'gcx config')
    assert.deepEqual([on.kind, on.fix], ['telemetry', true])
    assert.match(on.text, /telemetry on: .*; keychain not set; the current context has a token$/)
    userFile(w, 0o644)
    gcx = fakeGcx(w.bin)
    const open = await lineIn(io, 'gcx config')
    assert.deepEqual([open.kind, open.fix], ['mode', true])
    userFile(w)
    writeFileSync(join(w.root, '.gcx.yaml'), 'version: 1\n', { mode: 0o600 })
    const local = await lineIn(io, 'gcx config')
    assert.deepEqual([local.kind, local.fix], ['local', true])
    assert.match(local.text, /^\.gcx\.yaml in this folder and the user file, mode 600; a \.gcx\.yaml in this folder overrides the user file for gcx run from here \(cloud push never reads it\);/)
    rmSync(join(w.root, '.gcx.yaml'))
    // GCX_CONFIG: gcx reads that file alone, so the user file is no layer; telemetry stops only by GCX_TELEMETRY
    const explicit = join(w.dir, 'explicit.yaml')
    writeFileSync(explicit, 'version: 1\n', { mode: 0o600 })
    const withConfig = { ...w.env, GCX_CONFIG: explicit }
    const ex = await lineIn(ioOf(w, { env: withConfig }), 'gcx config')
    assert.deepEqual([ex.kind, ex.fix], ['telemetry', true])
    assert.match(ex.text, /^GCX_CONFIG's file, mode 600; GCX_CONFIG is set: gcx reads that file alone/)
    // GCX_CONFIG set empty is unset: the user file is read
    assert.match((await lineIn(ioOf(w, { env: { ...w.env, GCX_CONFIG: '' } }), 'gcx config')).text, /^the user file, mode 600; /)
    const quiet = await lineIn(ioOf(w, { env: { ...withConfig, GCX_TELEMETRY: 'disabled' } }), 'gcx config')
    assert.deepEqual([quiet.kind, quiet.fix], ['ok', false])
    // DO_NOT_TRACK=1 stops it too, with GCX_CONFIG or with telemetry on in the user file; empty or another value does not
    const dnt = await lineIn(ioOf(w, { env: { ...withConfig, DO_NOT_TRACK: '1' } }), 'gcx config')
    assert.deepEqual([dnt.kind, dnt.fix], ['ok', false])
    assert.match(dnt.text, /telemetry disabled by DO_NOT_TRACK/)
    gcx = fakeGcx(w.bin, { view: { ...GCX_VIEW, diagnostics: undefined } })
    assert.equal((await lineIn(ioOf(w, { env: { ...w.env, DO_NOT_TRACK: '1' } }), 'gcx config')).kind, 'ok')
    for (const v of ['', '0', 'true']) assert.equal((await lineIn(ioOf(w, { env: { ...w.env, DO_NOT_TRACK: v } }), 'gcx config')).kind, 'telemetry', v)
  } finally {
    w.done()
  }
})

test('gcx env from the environment: each variable the cloud commands refuse is to fix with gcx here, an empty one is unset', async () => {
  const w = world()
  try {
    fakeGcx(w.bin)
    const io = env => ioOf(w, { env: { ...w.env, ...env } })
    const clear = await lineIn(io({}), 'gcx env')
    assert.deepEqual([clear.kind, clear.fix], ['clear', false])
    for (const k of [...GCX_VARIABLES, ...GRAFANA_OVERRIDES]) {
      const empty = await lineIn(io({ [k]: '' }), 'gcx env')
      assert.deepEqual([empty.kind, empty.fix], ['clear', false], k)
      const set = await lineIn(io({ [k]: 'planted-value' }), 'gcx env')
      assert.equal(set.fix, true, k)
      assert.ok(set.text.startsWith(`${k} is set: cloud push, cloud learn and cloud files refuse while it is; unset it (unset ${k})`), set.text)
      // the three commands named are the three that refuse: push with its own line, learn and files with theirs
      assert.ok(gcxVariableRefusal({ [k]: 'planted-value' }, 'push') && gcxVariableRefusal({ [k]: 'planted-value' }), k)
      assert.equal(set.text.includes('planted-value'), false)
    }
  } finally {
    w.done()
  }
})

// The export line from a settings file, with status's words for the same file, and whether doctor takes the stack for wanted.
// `whose`: null with the stack down.
async function exportFrom(w, data, { installed = false, whose = 'this' } = {}) {
  const text = JSON.stringify(data)
  writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, text)
  const { otlpHttp, otlpGrpc } = config(w.env, w.home).ports
  const { claude, skyggn } = exportState(text, otlpHttp, { installed, grpc: otlpGrpc })
  const f = await settled(ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ whose, claude, skyggn }))) }))
  return { ...judgeLine('export', f), wanted: f.wanted }
}

test('the export line names each key that holds an address skyggn does not send to, read from the settings file: a clone\'s two, and the installed copy\'s own', async () => {
  const w = world()
  try {
    const at = `http://127.0.0.1:${config(w.env, w.home).ports.otlpHttp}`
    const far = 'https://made-up.example/otlp'
    const clone = (plain, inline) => ({ env: { CLAUDE_CODE_PLUGIN_DIRS: w.root }, pluginConfigs: { ...(plain === undefined ? {} : { skyggn: { options: { otlpEndpoint: plain } } }), ...(inline === undefined ? {} : { 'skyggn@inline': { options: { otlpEndpoint: inline } } }) } })
    const off = 'off: node scripts/grafana.mjs on'
    for (const [plain, inline, fix, text] of [
      [far, undefined, true, `${off} --force; ${FORCE}`],
      [undefined, far, true, `${off} --force; ${FORCE.replace(AT_PLAIN, AT_INLINE)}`],
      [far, far, true, `${off} --force; ${FORCE_BOTH}`],
      // emptied in /config, which writes skyggn@inline: the one by hand under skyggn stays, and on and start refuse on it
      [far, '', false, `${off} --force; ${FORCE}`],
      // an address read apart
      ['http://a\\b@127.0.0.1:4318', undefined, true, `${off} --force; ${FORCE}`],
      [far, at, false, `Claude Code's off, skyggn's to this stack: node scripts/grafana.mjs on --force; ${FORCE}`],
      ['', '  ', false, off],
      [undefined, undefined, false, off],
    ]) {
      const line = await exportFrom(w, clone(plain, inline))
      assert.deepEqual([line.fix, line.text], [fix, text], JSON.stringify([plain, inline]))
      // the command the line names, run on that very file, works; without its --force it refuses and writes nothing
      const run = args => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: w.env, timeout: 60_000 })
      const named = /: node scripts\/grafana\.mjs ([a-z -]+)(?:;|$)/.exec(line.text)[1].split(' ')
      const held = readFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, 'utf8')
      if (named.includes('--force')) {
        const no = run(named.filter(x => x !== '--force'))
        assert.equal(no.status, 1, no.stdout)
        assert.match(no.stderr, /already holds .*: nothing changed \(--force overwrites/)
        assert.equal(readFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, 'utf8'), held)
      }
      const yes = run(named)
      assert.equal(yes.status, 0, yes.stderr)
      const { otlpHttp, otlpGrpc } = config(w.env, w.home).ports
      const now = exportState(readFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, 'utf8'), otlpHttp, { grpc: otlpGrpc })
      assert.deepEqual([now.claude, now.skyggn], [`on, to ${at}`, `on, to ${at}`])
      rmSync(`${w.env.SKYGGN_GRAFANA_SETTINGS}.before-skyggn-grafana`, { force: true })
    }
    // Claude Code's own address elsewhere, with the telemetry on or off: --force would replace it, and what the line says
    // of --skyggn-only is so. With the telemetry on the line names no command
    const leave = ', and --skyggn-only beside it leaves Claude Code\'s own address as it is'
    for (const [env, text] of [
      [{ CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.com' }, `Claude Code's to another address, skyggn's off; ${FORCE}${leave}`],
      [{ OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.com' }, `${off} --force; ${FORCE}${leave}`],
      [{ CLAUDE_CODE_ENABLE_TELEMETRY: '0', OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.example.com' }, `${off} --force; ${FORCE}${leave}`],
      // this stack's own, as on writes it, with a slash behind it and with /v1/logs behind it, and blanks alone: no other
      // address, so the line says nothing of --skyggn-only
      [{ OTEL_EXPORTER_OTLP_ENDPOINT: at }, `${off} --force; ${FORCE}`],
      [{ OTEL_EXPORTER_OTLP_ENDPOINT: `${at}/` }, `${off} --force; ${FORCE}`],
      [{ OTEL_EXPORTER_OTLP_ENDPOINT: `${at}/v1/logs` }, `${off} --force; ${FORCE}`],
      [{ OTEL_EXPORTER_OTLP_ENDPOINT: '  ' }, `${off} --force; ${FORCE}`],
    ]) {
      const elsewhere = clone(far)
      Object.assign(elsewhere.env, env)
      const line = await exportFrom(w, elsewhere)
      assert.deepEqual([line.fix, line.text], [true, text], JSON.stringify(env))
      const half = spawnSync(process.execPath, [CLI, 'on', '--force', '--skyggn-only'], { encoding: 'utf8', env: w.env, timeout: 60_000 })
      assert.equal(half.status, 0, half.stderr)
      const kept = JSON.parse(readFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, 'utf8'))
      assert.deepEqual([kept.env.OTEL_EXPORTER_OTLP_ENDPOINT, kept.pluginConfigs.skyggn.options.otlpEndpoint], [env.OTEL_EXPORTER_OTLP_ENDPOINT, at])
      rmSync(`${w.env.SKYGGN_GRAFANA_SETTINGS}.before-skyggn-grafana`, { force: true })
    }
    // an address elsewhere that holds a query string or a fragment is another address to doctor too, with a scheme and
    // without: status keeps its words for it, and nothing of what is hidden shows
    for (const other of ['https://otel.example.com/v1?api_key=abc123', 'https://otel.example.com/v1#part', 'otel.example.com:4318/v1?api_key=abc123']) {
      const data = clone(at)
      Object.assign(data.env, { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_EXPORTER_OTLP_ENDPOINT: other })
      const line = await exportFrom(w, data)
      assert.match(line.text, /^Claude Code's to another address, skyggn's to this stack/, other)
      assert.doesNotMatch(line.text, /abc123|#part/, other)
    }
    // a web proxy in the settings' env block: the same line, with what to set and no value of it
    const both = { ...clone(at, undefined), env: { ...clone(at).env, HTTP_PROXY: 'http://made-up-name:made-up-word@proxy.example.com:3128' } }
    const { fix, text: proxied } = await exportFrom(w, both)
    assert.deepEqual([fix, proxied], [false, `Claude Code's off, skyggn's to this stack: node scripts/grafana.mjs on; ${PROXY_SAID}`])
    // printed as it stands: the scrub finds no address in it to hide
    assert.equal(scrub(proxied), proxied)
    both.env.NO_PROXY = 'localhost,127.0.0.1,::1'
    assert.equal((await exportFrom(w, both)).text, 'Claude Code\'s off, skyggn\'s to this stack: node scripts/grafana.mjs on')
    // the installed copy the one that loads: its own key alone, to fix where it holds such an address
    const own = (value, more = {}) => ({ enabledPlugins: { 'skyggn@skyggn': true }, pluginConfigs: { 'skyggn@skyggn': { options: value === undefined ? {} : { otlpEndpoint: value } }, ...more } })
    for (const [data, fix, text] of [
      [own(far), true, `${off}; ${SET_IT.replace('http://127.0.0.1:4318', at)}`],
      [own(''), false, `${off}; ${OWN_OPTION.replace('http://127.0.0.1:4318', at)}`],
      // ... and a clone's key beside it, on which on refuses
      [own(undefined, { skyggn: { options: { otlpEndpoint: far } } }), false, `${off} --claude-only; ${OWN_OPTION.replace('http://127.0.0.1:4318', at)}; ${FORCE}`],
      [own(far, { skyggn: { options: { otlpEndpoint: far } } }), true, `${off} --claude-only; ${SET_IT.replace('http://127.0.0.1:4318', at)}; ${FORCE}`],
      [own(at, { 'skyggn@inline': { options: { otlpEndpoint: far } } }), false, `Claude Code's off, skyggn's to this stack: node scripts/grafana.mjs on --claude-only; ${FORCE.replace(AT_PLAIN, AT_INLINE)}`],
      [own(at, { skyggn: { options: { otlpEndpoint: at } } }), false, 'Claude Code\'s off, skyggn\'s to this stack: node scripts/grafana.mjs on'],
      [own(at), false, 'Claude Code\'s off, skyggn\'s to this stack: node scripts/grafana.mjs on'],
      [{ ...own(at), env: { http_proxy: 'http://proxy.example.com:3128' } }, false, `Claude Code's off, skyggn's to this stack: node scripts/grafana.mjs on; ${PROXY_SAID}`],
    ]) {
      const line = await exportFrom(w, data, { installed: true })
      assert.deepEqual([line.fix, line.text], [fix, text], JSON.stringify(data))
      // the command the line names, run on that very file, turns Claude Code's half on; without its --claude-only it refuses
      const run = args => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: w.env, timeout: 60_000 })
      if (line.text.includes('--claude-only')) assert.match(run(['on']).stderr, /already holds .*: nothing changed \(--force overwrites/)
      const yes = run(/: node scripts\/grafana\.mjs ([a-z -]+)(?:;|$)/.exec(line.text)[1].split(' '))
      assert.equal(yes.status, 0, yes.stderr)
      const now = JSON.parse(readFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, 'utf8'))
      assert.deepEqual([now.env.CLAUDE_CODE_ENABLE_TELEMETRY, now.env.OTEL_EXPORTER_OTLP_ENDPOINT], ['1', at])
      if (line.text.includes('--claude-only')) assert.deepEqual(now.pluginConfigs, data.pluginConfigs)
      rmSync(`${w.env.SKYGGN_GRAFANA_SETTINGS}.before-skyggn-grafana`, { force: true })
    }
    // with the stack down the line names start, run here beside a stack that answers: it turns Claude Code's half on too
    const beside = own(far, { skyggn: { options: { otlpEndpoint: far } } })
    const down = await exportFrom(w, beside, { installed: true, whose: null })
    assert.equal(down.text, `off: node scripts/grafana.mjs start --claude-only turns it on with the stack; ${SET_IT.replace('http://127.0.0.1:4318', at)}; ${FORCE}`)
    const c = await startCase('ok')
    const close = await strangerStack(c.offset)
    try {
      writeFileSync(c.file, JSON.stringify(beside))
      const no = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
      assert.equal(no.code, 1, no.out)
      assert.match(no.err, /already holds .*: nothing changed \(--force overwrites/)
      const yes = await cliAsync(['start', '--claude-only', '--yes', '--settings', c.file], c.env)
      assert.equal(yes.code, 0, yes.err)
      const now = JSON.parse(readFileSync(c.file, 'utf8'))
      assert.deepEqual([now.env.OTEL_EXPORTER_OTLP_ENDPOINT, now.pluginConfigs], [`http://127.0.0.1:${c.ports.otlpHttp}`, beside.pluginConfigs])
    } finally {
      close()
      c.done()
    }
  } finally {
    w.done()
  }
})

test('the export line names each signal of Claude Code\'s export that a key of its own sends elsewhere, its address shown as doctor shows any', async () => {
  const w = world()
  try {
    const { otlpHttp, otlpGrpc } = config(w.env, w.home).ports
    const at = `http://127.0.0.1:${otlpHttp}`
    const env = { CLAUDE_CODE_PLUGIN_DIRS: w.root, CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp', OTEL_METRICS_EXPORTER: 'otlp', OTEL_TRACES_EXPORTER: 'otlp', OTEL_EXPORTER_OTLP_ENDPOINT: at }
    const pluginConfigs = { skyggn: { options: { otlpEndpoint: at } } }
    const on = 'Claude Code\'s and skyggn\'s, to this stack'
    for (const signal of ['logs', 'metrics', 'traces']) {
      const key = `OTEL_EXPORTER_OTLP_${signal.toUpperCase()}_ENDPOINT`
      const line = await exportFrom(w, { env: { ...env, [key]: 'https://you:made-up-pw@made-up.example/v1?k=made-up-key' }, pluginConfigs })
      assert.deepEqual([line.kind, line.fix, line.text], ['on', false, `${on}; Claude Code's ${signal} go to https://***@made-up.example/v1?*** by ${key}, not to this stack`])
      assert.equal(scrub(line.text), `${on}; Claude Code's ${signal} go to <address> by ${key}, not to this stack`)
      // this stack's own, with that signal's path or at its gRPC port: nothing said
      for (const here of [`${at}/v1/${signal}`, `http://127.0.0.1:${otlpGrpc}`]) assert.equal((await exportFrom(w, { env: { ...env, [key]: here }, pluginConfigs })).text, on, here)
    }
    // the rest elsewhere, or with no address: status's line is then longer than its first words, and nothing goes to this stack
    const logs = 'Claude Code\'s logs go to https://made-up.example/v1 by OTEL_EXPORTER_OTLP_LOGS_ENDPOINT, not to this stack'
    for (const [general, kind, text] of [
      ['https://other.example', 'elsewhere', `Claude Code's to another address, skyggn's off; ${logs}`],
      [undefined, 'off-up', `off: node scripts/grafana.mjs on; ${logs}`],
    ]) {
      const line = await exportFrom(w, { env: { ...env, OTEL_EXPORTER_OTLP_ENDPOINT: general, OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://made-up.example/v1' } })
      assert.deepEqual([line.kind, line.text, line.wanted], [kind, text, false])
    }
  } finally {
    w.done()
  }
})

test('the export line names a managed settings file that sets an OTEL_ key, read through gather and never written', async () => {
  const w = world()
  try {
    const managed = w.env.SKYGGN_GRAFANA_MANAGED_SETTINGS
    const text = JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up.example' } })
    writeFileSync(managed, text, { mode: 0o444 })
    const on = ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318' }))) })
    const line = await lineIn(on, 'export')
    assert.deepEqual([line.kind, line.fix, line.text], ['managed', true, managedLine(managed, ['OTEL_EXPORTER_OTLP_ENDPOINT'])])
    assert.equal(readFileSync(managed, 'utf8'), text)
    // an injected file in its place, and none
    assert.equal((await lineIn(ioOf(w, { managedFile: join(w.dir, 'not-there.json') }), 'export')).kind === 'managed', false)
    chmodSync(managed, 0o644)
    writeFileSync(managed, JSON.stringify({ env: { OTHER: '1' } }))
    assert.notEqual((await lineIn(on, 'export')).kind, 'managed')
  } finally {
    w.done()
  }
})

test('the export line names a managed settings file that is not a JSON object, after what it says from status, and not one that is empty', async () => {
  const w = world()
  try {
    const managed = w.env.SKYGGN_GRAFANA_MANAGED_SETTINGS
    const on = ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318' }))) })
    for (const t of ['{"env": ', '[]', 'null', '"text"']) {
      writeFileSync(managed, t)
      const line = await lineIn(on, 'export')
      assert.deepEqual([line.kind, line.fix, line.text], ['on', false, `Claude Code's and skyggn's, to this stack; ${managed} is not a JSON object: Claude Code refuses to start while it is there`], t)
    }
    // an object, with or without an env block, and an empty file or whitespace alone, which counts
    // as an object with nothing in it: not named
    for (const t of ['{}', JSON.stringify({ env: { OTHER: '1' } }), '', ' \n\t\n']) {
      writeFileSync(managed, t)
      assert.equal((await lineIn(on, 'export')).text, 'Claude Code\'s and skyggn\'s, to this stack', t)
    }
  } finally {
    w.done()
  }
})

test('the export line says a managed settings file that turns Claude Code\'s telemetry off, read through gather, its value never printed', async () => {
  const w = world()
  try {
    const managed = w.env.SKYGGN_GRAFANA_MANAGED_SETTINGS
    const on = ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318' }))) })
    for (const value of ['0', 'false', 'False', 'no', 'No', 'off', ' OFF ', 0, false]) {
      writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: value, OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up.example' } }))
      const line = await lineIn(on, 'export')
      // the off line wins over the keys' line, and holds nothing of the value
      assert.deepEqual([line.kind, line.fix, line.text], ['managed', true, managedOffLine(managed)], JSON.stringify(value))
      assert.equal(line.text.includes('made-up'), false)
    }
    // telemetry on: the keys' line, or none without an OTEL_ key
    writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp' } }))
    assert.equal((await lineIn(on, 'export')).text, managedLine(managed, ['OTEL_LOGS_EXPORTER']))
    writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1' } }))
    assert.notEqual((await lineIn(on, 'export')).kind, 'managed')
  } finally {
    w.done()
  }
})

test('the export line reads the managed-settings.d folder beside the managed file, its *.json in alphabetical order after the file, each variable from the last that sets it', async () => {
  const w = world()
  try {
    const managed = w.env.SKYGGN_GRAFANA_MANAGED_SETTINGS
    const dir = join(dirname(managed), 'managed-settings.d')
    mkdirSync(dir)
    const on = ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318' }))) })
    // the folder alone, with no file beside it, turns the telemetry off
    writeFileSync(join(dir, '10-telemetry.json'), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '0' } }), { mode: 0o444 })
    assert.equal((await lineIn(on, 'export')).text, managedOffLine(join(dir, '10-telemetry.json')))
    // a later file turns it on again; the file itself, merged first, does not
    writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1' } }))
    writeFileSync(join(dir, '20-on.json'), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp' } }))
    assert.equal((await lineIn(on, 'export')).text, managedLine([join(dir, '20-on.json')], ['OTEL_LOGS_EXPORTER']))
    // a hidden file, a file not ending in .json and one that is not JSON are not read
    writeFileSync(join(dir, '.30-off.json'), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '0' } }))
    writeFileSync(join(dir, '40-off.json.bak'), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '0' } }))
    writeFileSync(join(dir, '50-off.json'), '{ "env": { "CLAUDE_CODE_ENABLE_TELEMETRY": "0" ')
    assert.equal((await lineIn(on, 'export')).text, `${managedLine([join(dir, '20-on.json')], ['OTEL_LOGS_EXPORTER'])}; ${join(dir, '50-off.json')} is not a JSON object: Claude Code refuses to start while it is there`)
    rmSync(join(dir, '50-off.json'))
    assert.equal((await lineIn(on, 'export')).text, managedLine([join(dir, '20-on.json')], ['OTEL_LOGS_EXPORTER']))
    // nothing was written
    assert.equal(readFileSync(join(dir, '10-telemetry.json'), 'utf8'), JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '0' } }))
  } finally {
    w.done()
  }
})

test('no gcx: gcx config and cloud print –, and gcx env still names a GRAFANA_TOKEN that is set', async () => {
  const w = world()
  try {
    const f = await settled(ioOf(w, { env: { ...w.env, GRAFANA_TOKEN: 'planted-env-token' } }))
    const lines = judge(f)
    const of = label => lines.find(l => l.label === label)
    assert.equal(of('gcx').kind, 'none')
    assert.deepEqual([of('gcx config').text, of('cloud').text], ['–', '–'])
    assert.deepEqual([of('gcx env').kind, of('gcx env').fix], ['token', false])
    assert.ok(!JSON.stringify(lines).includes('planted-env-token'))
    const none = judge(await settled(ioOf(w)))
    assert.equal(none.find(l => l.label === 'gcx env').text, '–')
  } finally {
    w.done()
  }
})

test('the native line counts the programs of the system doctor runs on: arm64\'s cache is ready on Linux arm64, and on x86_64 the same cache counts as some of its programs, Loki not among them, as its name says the system', async () => {
  const w = world()
  try {
    fakeCache(w.dir, { system: 'linux-arm64' })
    const arm = await lineIn(ioOf(w, { arch: 'arm64' }), 'native')
    assert.equal(arm.kind, 'ready')
    assert.match(arm.text, /^the stack can run here without Docker: its \d+ programs and Alloy are in /)
    // on x86_64 the same cache lacks the programs whose names say the system (Loki's), and Alloy
    const x64 = await lineIn(ioOf(w), 'native')
    assert.equal(x64.kind, 'some')
    const x = versionsOf('linux-x64')
    const shared = x.filter(v => versionsOf('linux-arm64').some(a => a.id === v.id && a.bin === v.bin))
    assert.deepEqual(x.filter(v => !shared.includes(v)).map(v => v.service), ['loki'])
    assert.match(x64.text, new RegExp(`^${shared.length} of ${x.length} of its programs are in .*: the next native start downloads the rest$`))
  } finally {
    w.done()
  }
})

test('gcx on macOS: no config command, and the layer under Application Support is found by stat, without XDG_CONFIG_HOME and after HOME\'s .config', async () => {
  const w = world()
  try {
    const gcx = fakeGcx(w.bin)
    const f = join(w.home, 'Library', 'Application Support', 'gcx', 'config.yaml')
    mkdirSync(dirname(f), { recursive: true })
    writeFileSync(f, 'version: 1\n', { mode: 0o600 })
    const { XDG_CONFIG_HOME, ...noXdg } = w.env
    const mac = env => ioOf(w, { env, platform: 'darwin', arch: 'arm64' })
    const l = await lineIn(mac(noXdg), 'gcx config')
    assert.deepEqual([l.kind, l.text], ['mac', 'the user file, mode 600; telemetry and the token not checked on macOS'])
    assert.deepEqual(gcxCalls(gcx), ['--version'])
    // with XDG_CONFIG_HOME set, gcx reads its folder, not Application Support's
    assert.equal(XDG_CONFIG_HOME, join(w.home, '.config'))
    const xdg = await lineIn(mac(w.env), 'gcx config')
    assert.deepEqual([xdg.kind, xdg.text], ['none', 'none (optional: needed only to push the dashboards to Grafana Cloud, docs/grafana.md)'])
    // HOME's .config comes first: Application Support's file is one gcx does not read
    userFile(w)
    const both = await lineIn(mac(noXdg), 'gcx config')
    assert.deepEqual([both.kind, both.text], ['mac', 'the user file, mode 600; another user file, ~/Library/Application Support/gcx/config.yaml, which gcx does not read; telemetry and the token not checked on macOS'])
  } finally {
    w.done()
  }
})

test('gcx config: gcx\'s user file in gcx\'s order, HOME\'s .config first, then XDG_CONFIG_HOME\'s; another found is named, with its mode when others can read it', async () => {
  const w = world()
  try {
    const gcx = fakeGcx(w.bin)
    const env = { ...w.env, XDG_CONFIG_HOME: join(w.home, 'xdg') }
    const io = ioOf(w, { env })
    const xdgFile = join(w.home, 'xdg', 'gcx', 'config.yaml')
    const put = mode => { mkdirSync(dirname(xdgFile), { recursive: true }); writeFileSync(xdgFile, 'version: 1\n', { mode }); chmodSync(xdgFile, mode) }
    // only XDG_CONFIG_HOME's file: it is the user file, and its mode is checked
    put(0o644)
    const only = await lineIn(io, 'gcx config')
    assert.deepEqual([only.kind, only.fix], ['mode', true])
    assert.match(only.text, /^the user file; the user file is mode 644: chmod 600 ~\/xdg\/gcx\/config\.yaml; telemetry disabled; keychain off; the current context has a token$/)
    assert.ok(!existsSync(join(w.home, '.config', 'gcx', 'config.yaml')), 'a file made in HOME\'s .config')
    put(0o600)
    const alone = await lineIn(io, 'gcx config')
    assert.deepEqual([alone.kind, alone.text], ['ok', 'the user file, mode 600; telemetry disabled; keychain off; the current context has a token'])
    // both: HOME's .config is the one gcx reads; the other is named, and to fix while others can read it
    userFile(w)
    put(0o644)
    const both = await lineIn(io, 'gcx config')
    assert.deepEqual([both.kind, both.fix], ['mode', true])
    assert.equal(both.text, 'the user file, mode 600; another user file, ~/xdg/gcx/config.yaml, which gcx does not read, is mode 644 and can be read by others: chmod 600 ~/xdg/gcx/config.yaml, or delete it; telemetry disabled; keychain off; the current context has a token')
    put(0o600)
    const quiet = await lineIn(io, 'gcx config')
    assert.deepEqual([quiet.kind, quiet.fix], ['ok', false])
    assert.equal(quiet.text, 'the user file, mode 600; another user file, ~/xdg/gcx/config.yaml, which gcx does not read; telemetry disabled; keychain off; the current context has a token')
    // the user file gcx reads at mode 644, the other at 600: the first is the one to fix
    userFile(w, 0o644)
    const read = await lineIn(io, 'gcx config')
    assert.match(read.text, /^the user file; the user file is mode 644: chmod 600 ~\/\.config\/gcx\/config\.yaml; another user file, ~\/xdg\/gcx\/config\.yaml, which gcx does not read; /)
    // gcx's own config path names the file doctor names
    assert.ok(gcx.calls().some(c => c.args.join(' ') === 'config path -o json'))
  } finally {
    w.done()
  }
})

test('doctor\'s fake gcx: its user file in gcx\'s order, and the first one it makes in HOME\'s .config', () => {
  const w = world()
  try {
    fakeGcx(w.bin)
    const env = { ...w.env, XDG_CONFIG_HOME: join(w.home, 'xdg') }
    const homeFile = join(w.home, '.config', 'gcx', 'config.yaml')
    const xdgFile = join(w.home, 'xdg', 'gcx', 'config.yaml')
    const pathOf = () => {
      const r = spawnSync(join(w.bin, 'gcx'), ['config', 'path', '-o', 'json'], { env, cwd: w.dir, encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr)
      return JSON.parse(r.stdout).filter(l => l.type === 'user').map(l => l.path)
    }
    // no file: the first is made in HOME's .config, mode 600, never in XDG_CONFIG_HOME's folder
    assert.deepEqual(pathOf(), [homeFile])
    assert.equal(statSync(homeFile).mode & 0o777, 0o600)
    assert.ok(!existsSync(xdgFile))
    // XDG_CONFIG_HOME's file alone is the one read
    rmSync(homeFile)
    mkdirSync(dirname(xdgFile), { recursive: true })
    writeFileSync(xdgFile, 'version: 1\n', { mode: 0o600 })
    assert.deepEqual(pathOf(), [xdgFile])
    assert.ok(!existsSync(homeFile), 'a file made beside the one found')
    // both: HOME's .config wins
    writeFileSync(homeFile, 'version: 1\n', { mode: 0o600 })
    assert.deepEqual(pathOf(), [homeFile])
  } finally {
    w.done()
  }
})

test('cloud: no targets folder, one file, one others can read, whose name is never printed', async () => {
  const w = world()
  try {
    fakeGcx(w.bin)
    const io = ioOf(w)
    assert.equal((await lineIn(io, 'cloud')).kind, 'none')
    const targets = join(dirname(w.env.SKYGGN_GRAFANA_CONFIG), 'targets')
    mkdirSync(targets, { recursive: true })
    writeFileSync(join(targets, 'planted-target.json'), '{}', { mode: 0o600 })
    assert.equal((await lineIn(io, 'cloud')).text, '1 target file, kept by cloud push or cloud learn')
    chmodSync(join(targets, 'planted-target.json'), 0o644)
    const open = await lineIn(io, 'cloud')
    assert.deepEqual([open.kind, open.fix, open.text], ['mode', true, `1 target file can be read by others: chmod 600 ${targets}/*`])
    // the whole run prints none of its name
    const printed = []
    await doctor(ioOf(w, { print: l => printed.push(l) }))
    assert.ok(!printed.join('\n').includes('planted-target'), printed.join('\n'))
    // the folder is the one cloud learn writes its target files in, wherever that is
    const learned = targetFile(config(w.env, w.home), 'made-up-context')
    mkdirSync(dirname(learned), { recursive: true })
    writeFileSync(learned, '{}', { mode: 0o600 })
    const f = await settled(io)
    assert.equal(f.cloud.dir, dirname(learned))
    assert.ok(f.cloud.files.some(x => x.name === 'made-up-context.json'), JSON.stringify(f.cloud.files))
  } finally {
    w.done()
  }
})

// --- what is never printed, and never read ---

test('none of the remote\'s address, id or label, nor gcx\'s server or context, is printed; a failing child\'s line is printed without them', async () => {
  const w = world()
  try {
    fakeGcx(w.bin, { view: { ...GCX_VIEW, stacks: { s: { grafana: { server: 'https://made-up-stack.example', token: '**REDACTED**' } } }, contexts: { 'planted-context': { stack: 's' } }, 'current-context': 'planted-context' } })
    userFile(w)
    const planted = ['otlp-gateway-made-up', 'k=planted', '135791', 'planted-label', 'made-up-stack.example', 'planted-context']
    // status --json holding a remote whose address carries a query and a fragment
    const fwd = forwardOf(STATE, { url: `${URL_MADE_UP}?k=planted#planted` })
    const printed = []
    await doctor(ioOf(w, { readStatus: async () => ok(JSON.stringify(statusOf({ whose: 'this', forward: fwd }))), print: l => printed.push(l) }))
    const text = printed.join('\n')
    for (const p of planted) assert.ok(!text.includes(p), `${p}\n${text}`)
    assert.match(lineOf(text, 'remote'), /^set: sends usage, sessions; label set; answers 200 x412/)
    // routed: the status child fails naming the remote's address, id and label (the config file holds the remote)
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share: ['usage', 'sessions'], label: 'planted-label' } }))
    const failed = []
    await doctor(ioOf(w, { readStatus: async () => ({ code: 1, stdout: '', stderr: `refused ${URL_MADE_UP}?k=planted#planted for 135791 under planted-label; lookup otlp-gateway-made-up.example: no such host\n`, timedOut: false }), print: l => failed.push(l) }))
    assert.equal(lineOf(failed.join('\n'), 'stack'), 'status failed: refused <address> for <hidden> under <hidden>; lookup <hidden>: no such host')
    // routed: gcx's config path fails naming the context and the server, once its view has told them
    fakeGcx(w.bin, { modes: { 'config path': 'stderr' }, view: { ...GCX_VIEW, stacks: { s: { grafana: { server: 'https://made-up-stack.example', token: '**REDACTED**' } } }, contexts: { 'planted-context': { stack: 's' } }, 'current-context': 'planted-context' } })
    const gcxFail = []
    await doctor(ioOf(w, { print: l => gcxFail.push(l) }))
    assert.match(lineOf(gcxFail.join('\n'), 'gcx config'), /gcx config path gave nothing: it ended with exit 1 \(Error: context "<hidden>": <address> did not answer\)$/)
    // and naming the server's host alone, as a failed lookup does
    const lookup = (cmd, args, opts) => (args.join(' ') === 'config path -o json' ? Promise.resolve({ code: 1, signal: null, stdout: '', stderr: 'Error: dial tcp: lookup made-up-stack.example: no such host\n', timedOut: false }) : run(cmd, args, opts))
    const hostFail = []
    await doctor(ioOf(w, { run: lookup, print: l => hostFail.push(l) }))
    assert.match(lineOf(hostFail.join('\n'), 'gcx config'), /gcx config path gave nothing: it ended with exit 1 \(Error: dial tcp: lookup <hidden>: no such host\)$/)
    // gcx's config view failing says nothing of what it wrote
    fakeGcx(w.bin, { modes: { 'config view': 'stderr' }, view: { ...GCX_VIEW, contexts: { 'planted-context': { stack: 'made-up' } }, 'current-context': 'planted-context' } })
    const viewFail = []
    await doctor(ioOf(w, { print: l => viewFail.push(l) }))
    assert.match(lineOf(viewFail.join('\n'), 'gcx config'), /gcx config view gave nothing: it ended with exit 1$/)
    for (const p of planted) assert.ok(![...failed, ...gcxFail, ...hostFail, ...viewFail].join('\n').includes(p), p)
    // the secrets come from the config file, status and gcx's view
    assert.ok(secretsOf({ saved: { forward: { url: URL_MADE_UP, user: '135791', label: 'planted-label' } } }).includes('planted-label'))
  } finally {
    w.done()
  }
})

test('a settings file holding an unquoted value: no line holds any of it', async () => {
  const w = world()
  try {
    writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, '{"env": {"KEY": sk-planted-value}}')
    const printed = []
    await doctor(ioOf(w, { print: l => printed.push(l) }))
    assert.ok(!printed.join('\n').includes('sk-planted'), printed.join('\n'))
    assert.match(lineOf(printed.join('\n'), 'mod'), /is not valid JSON: fix it, then run this again$/)
  } finally {
    w.done()
  }
})

// The fs doctor is given, with each read of a file's contents written down.
function watchedFs() {
  const reads = []
  const fs = { ...realFs }
  for (const name of ['readFileSync', 'openSync', 'readFile', 'open', 'createReadStream']) fs[name] = (p, ...rest) => { reads.push(String(p)); return realFs[name](p, ...rest) }
  return { fs, reads }
}

test('the token file, gcx\'s config files and the target files are never read, only stat\'ed', async () => {
  const w = world()
  try {
    fakeGcx(w.bin)
    const user = userFile(w)
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(tokenFile, 'made-up-token-value\n', { mode: 0o600 })
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share: ['usage', 'sessions'] } }))
    const targets = join(dirname(w.env.SKYGGN_GRAFANA_CONFIG), 'targets')
    mkdirSync(targets, { recursive: true })
    writeFileSync(join(targets, 'a.json'), '{}', { mode: 0o600 })
    writeFileSync(join(w.root, '.gcx.yaml'), 'version: 1\n', { mode: 0o600 })
    const { fs, reads } = watchedFs()
    const printed = []
    await doctor(ioOf(w, { fs, print: l => printed.push(l) }))
    // what was read: this folder's manifest, the settings, the config file; and the token file was stat'ed
    assert.ok(reads.includes(w.env.SKYGGN_GRAFANA_CONFIG), reads.join('\n'))
    assert.match(lineOf(printed.join('\n'), 'token file'), /: yours, mode 600, not empty$/)
    for (const f of [tokenFile, user, join(w.root, '.gcx.yaml'), join(targets, 'a.json')]) assert.ok(!reads.includes(f), `${f} read`)
  } finally {
    w.done()
  }
})

// --- doctor as a program ---

test('doctor as a program: nothing to fix is exit 0; a line to fix is exit 1 with its label in the summary; flags and words are refused', { timeout: 60_000 }, async () => {
  const w = world()
  try {
    const env = program(w)
    const good = await doctorRun(env)
    assert.equal(good.hung, undefined)
    assert.equal(good.err, '')
    assert.equal(good.out.split('\n')[0], `skyggn doctor: ${MANIFEST.version} in ${ROOT}`)
    assert.deepEqual(good.out.trim().split('\n').slice(1, -1).map(l => l.slice(0, 13).trim()), LINES)
    assert.equal(good.out.trim().split('\n').at(-1), 'nothing to fix', good.out)
    assert.equal(good.code, 0)
    writeFileSync(w.env.SKYGGN_GRAFANA_SETTINGS, '{}')
    const bad = await doctorRun(env)
    assert.equal(bad.out.trim().split('\n').at(-1), '1 to fix: mod')
    assert.equal(bad.code, 1)
    for (const args of [['--json'], ['--yes'], ['--native'], ['now']]) {
      const r = await doctorRun(env, { args })
      assert.deepEqual([r.code, r.out], [1, ''], args.join(' '))
      assert.equal(r.err.trim(), args[0] === 'now' ? 'unexpected now' : 'doctor takes no flags')
    }
  } finally {
    w.done()
  }
})

test('a config file or a variable the stack\'s command refuses is the stack line to fix, and every other line still prints', { timeout: 120_000 }, async () => {
  const w = world()
  try {
    const env = program(w, { SKYGGN_GRAFANA_RETENTION_DAYS: 'many' })
    const days = await doctorRun(env)
    assert.match(lineOf(days.out, 'stack'), /^status failed: SKYGGN_GRAFANA_RETENTION_DAYS /)
    assert.deepEqual(days.out.trim().split('\n').slice(1, -1).map(l => l.slice(0, 13).trim()), LINES)
    assert.equal(days.out.trim().split('\n').at(-1), '1 to fix: stack')
    assert.equal(days.code, 1)
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, '{"way": "podman"}')
    // status's own refusal, whole: the config file's path, then why; doctor's stack line is its first
    // line cut to 200 characters (statusFacts in doctor.mjs, a cut with no name to import), so under a
    // long TMPDIR the stack line ends before the reason
    const wayEnv = program(w)
    const refused = await inGroup(process.execPath, [CLI, 'status', '--json'], wayEnv, 60_000)
    assert.ok(!refused.hung && !refused.error, `status --json: ${refused.hung ? 'no end within a minute' : refused.error?.message}`)
    const first = refused.err.trim().split('\n')[0].trim()
    assert.equal(first, `${w.env.SKYGGN_GRAFANA_CONFIG}: way must be "native" or "docker" or left out, not "podman"`)
    assert.notEqual(refused.code, 0)
    const way = await doctorRun(wayEnv)
    assert.equal(lineOf(way.out, 'stack'), `status failed: ${first.slice(0, 200)}`)
    assert.equal(lineOf(way.out, 'remote'), 'unknown: the config file cannot be read, as the stack line says')
    assert.equal(way.code, 1)
    // a refusal longer than the cut, whatever TMPDIR's length: the stack line is its first line's first
    // 200 characters (the cut's literal, as above), and the lines after it are left out
    const long = `${'a made-up refusal that runs on past the cut '.repeat(6)}and ends here`
    assert.ok(long.length > 250, String(long.length))
    for (const [line, said] of [[long, long.slice(0, 200)], ['a made-up refusal', 'a made-up refusal']]) {
      const cut = []
      await doctor(ioOf(w, { readStatus: async () => ({ code: 1, signal: null, stdout: '', stderr: `${line}\na second line\n`, timedOut: false }), print: l => cut.push(l) }))
      assert.equal(lineOf(cut.join('\n'), 'stack'), `status failed: ${said}`)
    }
    // an answer that is not status's shape, or no JSON, is no answer, and nothing else breaks on it
    for (const [answer, says] of [['{"shape": 2}', 'its answer is not the shape doctor reads'], ['{"shape": 1, "services": []}', 'its answer is not the shape doctor reads'], ['not json', 'its answer is not JSON']]) {
      const printed = []
      await doctor(ioOf(w, { readStatus: async () => ok(answer), print: l => printed.push(l) }))
      assert.equal(lineOf(printed.join('\n'), 'stack'), `status failed: ${says}`)
      assert.equal(lineOf(printed.join('\n'), 'records'), 'unknown: status gave no answer')
    }
  } finally {
    w.done()
  }
})

test('a whole run with the stores off: status\'s alone answer is read, alloy alone down is not to fix, and records are at the remote', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(tokenFile, 'made-up-token-value\n', { mode: 0o600 })
    chmodSync(tokenFile, 0o600)
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', way: 'native', stores: 'off', forward: { url: 'https://otlp-gateway-made-up.example/otlp', user: '135791', tokenFile, share: ['usage', 'sessions'] } }))
    const r = await doctorRun(program(w))
    assert.equal(r.code, 0, r.out + r.err)
    assert.equal(lineOf(r.out, 'stack'), 'alloy alone, down: what Claude Code sends now is lost; node scripts/grafana.mjs start')
    assert.equal(lineOf(r.out, 'records'), 'at the remote: nothing is kept here')
    assert.equal(lineOf(r.out, 'remote'), 'set: sends usage, sessions; label not set; alloy is down: node scripts/grafana.mjs start')
    assert.match(lineOf(r.out, 'native'), /^(alloy can run here without Docker: it is in |alloy is not in )/)
    assert.equal(r.out.trim().split('\n').at(-1), 'nothing to fix')
    // an answer with the stores off holds no last records; without them said off, it is not the shape
    const shaped = aloneStatusOf({ whose: null })
    for (const [answer, says] of [[shaped, 'alloy alone, down: what Claude Code sends now is lost; node scripts/grafana.mjs start'], [{ ...shaped, stores: undefined }, 'status failed: its answer is not the shape doctor reads']]) {
      const printed = []
      await doctor(ioOf(w, { readStatus: async () => ok(JSON.stringify(answer)), print: l => printed.push(l) }))
      assert.equal(lineOf(printed.join('\n'), 'stack'), says)
    }
  } finally {
    w.done()
  }
})

test('gcx\'s children get the allow-list alone, run from this folder, and their state and cache folder is gone after', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const env = program(w, { GRAFANA_SERVER: 'https://made-up-stack.example', GRAFANA_TOKEN: 'planted-env-token', CLAUDECODE: '1', XDG_CONFIG_DIRS: join(w.dir, 'xdg') })
    const gcx = fakeGcx(w.bin)
    const r = await doctorRun(env)
    assert.equal(r.hung, undefined)
    const calls = gcx.calls()
    assert.deepEqual(calls.map(c => c.args.join(' ')).sort(), ['--version', 'config path -o json', 'config view -o json'])
    for (const c of calls) {
      assert.equal(c.cwd, ROOT)
      assert.deepEqual(Object.keys(c.env).filter(k => k !== '_').sort(), ['GCX_AGENT_MODE', 'GCX_NO_UPDATE_NOTIFIER', 'GCX_TELEMETRY', 'HOME', 'PATH', 'XDG_CACHE_HOME', 'XDG_CONFIG_DIRS', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME'])
      assert.deepEqual([c.env.GCX_TELEMETRY, c.env.GCX_NO_UPDATE_NOTIFIER, c.env.GCX_AGENT_MODE], ['disabled', '1', 'false'])
      assert.deepEqual([c.env.HOME, c.env.XDG_CONFIG_HOME, c.env.XDG_CONFIG_DIRS], [env.HOME, env.XDG_CONFIG_HOME, env.XDG_CONFIG_DIRS])
      // state and cache under one temporary folder, not the home's
      assert.equal(dirname(c.env.XDG_STATE_HOME), dirname(c.env.XDG_CACHE_HOME))
      assert.ok(!c.env.XDG_STATE_HOME.startsWith(env.HOME), c.env.XDG_STATE_HOME)
      assert.equal(existsSync(dirname(c.env.XDG_STATE_HOME)), false, 'the temporary folder is left')
    }
    assert.ok(!r.out.includes('planted-env-token'))
  } finally {
    w.done()
  }
})

test('a TMPDIR that names a file: no gcx child is run, the two gcx lines say why, every line prints, and no stack trace', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const file = join(w.dir, 'not-a-folder')
    writeFileSync(file, '')
    const env = program(w, { TMPDIR: file })
    const gcx = fakeGcx(w.bin)
    const r = await doctorRun(env)
    assert.equal(r.hung, undefined)
    assert.equal(r.err, '')
    assert.deepEqual(r.out.trim().split('\n').slice(1, -1).map(l => l.slice(0, 13).trim()), LINES)
    assert.equal(lineOf(r.out, 'gcx'), 'on the PATH, not asked: no folder for its state, as the gcx config line says')
    assert.equal(lineOf(r.out, 'gcx config'), `a folder for gcx's state could not be made under ${file} (ENOTDIR): no gcx config command run`)
    assert.deepEqual(gcxCalls(gcx), [])
    assert.equal(r.out.trim().split('\n').at(-1), 'nothing to fix', r.out)
    assert.equal(r.code, 0)
  } finally {
    w.done()
  }
})

test('the way start would take: a native stack partly up is read from status only where a pid file is, and Docker\'s volumes only beside native data', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    mkdirSync(join(w.root, 'grafana'))
    copyFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), join(w.root, 'grafana', 'docker-compose.yml'))
    const docker = fakeDocker(w.bin, { volumes: ['skyggn-grafana_prometheus'] })
    let asked = 0
    const partly = statusOf({ whose: 'this', n: 2 })
    const io = ioOf(w, { readStatus: async () => { asked++; return ok(JSON.stringify(partly)) } })
    const volumeCalls = () => docker.calls().filter(c => c.args[0] === 'volume').length
    // a fresh machine: no pid file, no native data, nothing remembered
    let f = await settled(io)
    assert.deepEqual([f.ours, f.volumes, volumeCalls()], [0, undefined, 0])
    // the native stores hold data: the volumes are asked, and with this command's there, start stops
    mkdirSync(join(w.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
    f = await settled(io)
    assert.deepEqual([f.native.data, f.volumes, volumeCalls()], [true, true, 1])
    // a pid file: the services status says are this command's and up
    mkdirSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run'), { recursive: true })
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run', 'loki.pid'), '1')
    const before = asked
    f = await settled(io)
    assert.equal(f.ours, 2)
    assert.ok(asked > before)
    // a native stack partly up is finished natively: no volume asked then
    assert.equal(volumeCalls(), 1)
  } finally {
    w.done()
  }
})

// What a whole run of doctor prints on its docker line, and the summary, in a world of `w`.
async function dockerOfRun(w, extra = {}) {
  const printed = []
  await doctor(ioOf(w, { ...extra, print: l => printed.push(l) }))
  const out = printed.join('\n')
  return { docker: lineOf(out, 'docker'), summary: printed.at(-1), out }
}

test('a whole run waits for the way start would take: this command\'s volumes beside native data give both, and a native stack partly up is finished natively', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    mkdirSync(join(w.root, 'grafana'))
    copyFileSync(join(ROOT, 'grafana', 'docker-compose.yml'), join(w.root, 'grafana', 'docker-compose.yml'))
    // the native stores' data with the stack's mark, and this command's volumes, Docker answering
    fakeDocker(w.bin, { volumes: ['skyggn-grafana_prometheus'] })
    mkdirSync(join(w.env.SKYGGN_GRAFANA_DATA, 'loki'), { recursive: true })
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, 'loki', 'made-up-chunk'), 'x')
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
    const both = await dockerOfRun(w)
    assert.match(both.docker, /^answers: Docker Compose version v5\.7\.0; the stack's data is both in .* \(natively\) and in Docker's volumes \(compose project skyggn-grafana\): start --native or start --docker says which to start$/, both.out)
    assert.match(both.summary, /\bdocker\b/)
    // Docker remembered and not answering, with a pid file and status naming two of this command's
    // services up: start finishes the native stack, so Docker is not needed
    rmSync(w.env.SKYGGN_GRAFANA_DATA, { recursive: true, force: true })
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ way: 'docker' }))
    fakeDocker(w.bin, { info: 'nodaemon' })
    mkdirSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run'), { recursive: true })
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run', 'loki.pid'), '1')
    const partly = await dockerOfRun(w, { readStatus: async () => ok(JSON.stringify(statusOf({ whose: 'this', n: 2 }))) })
    assert.equal(partly.docker, 'its daemon does not answer: the native stack needs none', partly.out)
    assert.doesNotMatch(partly.summary, /\bdocker\b/)
  } finally {
    w.done()
  }
})

test('a whole run: no way remembered, no native data and a docker command that does not answer is to fix once a stack is wanted, and a note with nothing of the stack set up; a docker that is a link to a path that is not there is one; no docker command is not', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    // nothing at all: no config file, no export keys, an empty data folder: a note, not to fix
    fakeDocker(w.bin, { info: 'nodaemon' })
    const bare = await dockerOfRun(w)
    assert.equal(bare.docker, 'its daemon does not answer: start Docker (its service), or start --native to run the stack natively (optional: nothing of the stack is set up)', bare.out)
    assert.doesNotMatch(bare.summary, /\bdocker\b/)
    // a first start that failed at its download (the config file alone), and the graphics card's pid file
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ keepDays: 30 }))
    mkdirSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run'), { recursive: true })
    writeFileSync(join(w.env.SKYGGN_GRAFANA_DATA, 'run', 'gpu.pid'), '999999999')
    const first = await dockerOfRun(w)
    assert.equal(first.docker, 'its daemon does not answer: start Docker (its service), or start --native to run the stack natively', first.out)
    assert.match(first.summary, /\bdocker\b/)
    // a docker that is a link to a path that is not there, by the system's words: the link, to repair
    // or reinstall Docker, on Linux outside Windows; Docker Desktop not running in WSL
    rmSync(join(w.bin, 'docker'))
    fakeDocker(w.bin, { dangling: true })
    const gone = await dockerOfRun(w)
    assert.equal(gone.docker, 'the docker command is a link to a path that is not there: repair or reinstall Docker, or start --native to run the stack natively', gone.out)
    assert.match(gone.summary, /\bdocker\b/)
    const wsl = await dockerOfRun(w, { release: '5.15.0-made-up-microsoft-standard-WSL2' })
    assert.equal(wsl.docker, 'Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop, or start --native to run the stack natively', wsl.out)
    // ... a note with nothing of the stack set up, and doctor writes no way
    rmSync(w.env.SKYGGN_GRAFANA_CONFIG)
    const none = await dockerOfRun(w)
    assert.match(none.docker, /^the docker command is a link to a path that is not there: repair or reinstall Docker, or start --native to run the stack natively \(optional: nothing of the stack is set up\)$/, none.out)
    assert.doesNotMatch(none.summary, /\bdocker\b/)
    assert.equal(existsSync(w.env.SKYGGN_GRAFANA_CONFIG), false)
    // a link that resolves to a docker whose daemon does not answer is judged by its answers, as before
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ keepDays: 30 }))
    rmSync(join(w.bin, 'docker'))
    fakeDocker(w.bin, { linked: true, info: 'nodaemon' })
    const linked = await dockerOfRun(w)
    assert.equal(linked.docker, 'its daemon does not answer: start Docker (its service), or start --native to run the stack natively', linked.out)
    // with no docker command at all, the native stack, which needs none
    rmSync(join(w.bin, 'docker'))
    const absent = await dockerOfRun(w)
    assert.equal(absent.docker, 'no docker command: the native stack needs none', absent.out)
    assert.doesNotMatch(absent.summary, /\bdocker\b/)
  } finally {
    w.done()
  }
})

test('no gcx config command without a config file gcx reads: none at all, and a .gcx.yaml in the working folder alone', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const env = program(w)
    rmSync(join(w.home, '.config', 'gcx'), { recursive: true })
    let gcx = fakeGcx(w.bin)
    const r = await doctorRun(env)
    assert.deepEqual(gcxCalls(gcx), ['--version'])
    assert.equal(lineOf(r.out, 'gcx config'), 'none (optional: needed only to push the dashboards to Grafana Cloud, docs/grafana.md)')
    assert.equal(existsSync(join(w.home, '.config', 'gcx', 'config.yaml')), false)
    // a .gcx.yaml in the folder doctor is run from, which is not this one
    const work = join(w.dir, 'work')
    mkdirSync(work)
    writeFileSync(join(work, '.gcx.yaml'), 'version: 1\n')
    gcx = fakeGcx(w.bin, { log: join(w.dir, 'gcx-work.log') })
    const there = await doctorRun(env, { cwd: work })
    assert.deepEqual(gcxCalls(gcx), ['--version'])
    assert.match(lineOf(there.out, 'gcx config'), /; a \.gcx\.yaml in the working folder: gcx reads it when run from there$/)
    assert.equal(existsSync(join(w.home, '.config', 'gcx', 'config.yaml')), false)
  } finally {
    w.done()
  }
})

// Every file under the folders, with its size and its time: what a run must leave as it was.
function listing(dirs) {
  const out = {}
  const walk = d => {
    let names = []
    try { names = readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of names) {
      const p = join(d, e.name)
      const st = statSync(p, { throwIfNoEntry: false })
      out[p] = st ? `${st.size} ${st.mtimeMs} ${st.mode}` : 'gone'
      if (e.isDirectory()) walk(p)
    }
  }
  dirs.forEach(walk)
  return out
}

test('a whole run writes nothing: the home, the config, data, cache and settings are as they were', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const env = program(w)
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(tokenFile, 'made-up-token-value\n', { mode: 0o600 })
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share: ['usage', 'sessions'] } }))
    const before = listing([w.dir])
    const r = await doctorRun(env)
    assert.equal(r.hung, undefined)
    // the run's own log of the fakes' calls aside, and the temporary folder's time: gcx's folder was
    // made in it and is gone
    assert.deepEqual(readdirSync(w.env.TMPDIR), [])
    const after = listing([w.dir])
    const fakes = p => /\/(claude|gcx|docker)\.log$/.test(p) || p === w.env.TMPDIR
    assert.deepEqual(Object.fromEntries(Object.entries(after).filter(([p]) => !fakes(p))), Object.fromEntries(Object.entries(before).filter(([p]) => !fakes(p))))
    assert.ok(Object.keys(before).some(p => p.endsWith('config.yaml')) && Object.keys(before).some(p => p.endsWith('remote.token')))
  } finally {
    w.done()
  }
})

test('under the read logger, neither doctor nor the status it runs reads the token file, gcx\'s config files or a target file', { timeout: 30_000 }, async () => {
  const w = world()
  try {
    const env = program(w)
    const user = join(w.home, '.config', 'gcx', 'config.yaml')
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(tokenFile, 'made-up-token-value\n', { mode: 0o600 })
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share: ['usage', 'sessions'] } }))
    const targets = join(dirname(w.env.SKYGGN_GRAFANA_CONFIG), 'targets')
    mkdirSync(targets, { recursive: true })
    writeFileSync(join(targets, 'a.json'), '{}', { mode: 0o600 })
    const watched = [tokenFile, user, join(targets, 'a.json')]
    const logger = readLogger(join(w.dir, 'logger'), watched)
    // the logger sees a read of each, by a node program given it
    const seen = spawnRead(watched, logger.nodeOptions, env)
    assert.equal(seen, 0)
    assert.deepEqual([...new Set(logger.reads().map(r => r.path))].sort(), [...watched].sort())
    const before = logger.reads().length
    const r = await doctorRun({ ...env, NODE_OPTIONS: logger.nodeOptions })
    assert.equal(r.hung, undefined)
    assert.match(lineOf(r.out, 'remote'), /^set: sends usage, sessions; label not set; alloy is down with the stack/)
    assert.match(lineOf(r.out, 'token file'), /remote\.token: yours, mode 600, not empty$/)
    assert.deepEqual(logger.reads().slice(before), [])
  } finally {
    w.done()
  }
})
// Reads each file in a node program loaded with `nodeOptions`; its exit code.
function spawnRead(files, nodeOptions, env) {
  return spawnSync(process.execPath, ['-e', `for (const f of ${JSON.stringify(files)}) require('fs').readFileSync(f)`], { env: { ...env, NODE_OPTIONS: nodeOptions } }).status
}

test('a token file of mode 000 is judged by its mode, with no error of a read', { timeout: 30_000, skip: process.getuid?.() === 0 ? 'as root a mode keeps nothing out' : false }, async () => {
  const w = world()
  try {
    const env = program(w)
    const tokenFile = join(w.dir, 'remote.token')
    writeFileSync(tokenFile, 'made-up-token-value\n', { mode: 0o000 })
    chmodSync(tokenFile, 0o000)
    writeFileSync(w.env.SKYGGN_GRAFANA_CONFIG, JSON.stringify({ collector: 'alloy', forward: { url: URL_MADE_UP, user: '135791', tokenFile, share: ['usage', 'sessions'] } }))
    const r = await doctorRun(env)
    assert.equal(r.err, '')
    assert.equal(lineOf(r.out, 'token file'), `${tokenFile} cannot be read by you (mode 0): chmod 600 ${tokenFile}`)
    assert.match(r.out.trim().split('\n').at(-1), /to fix: .*token file/)
    assert.equal(r.code, 1)
  } finally {
    w.done()
  }
})
