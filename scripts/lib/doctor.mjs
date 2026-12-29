// doctor: a line on each thing skyggn needs on this machine and whether it works, then what to fix.
// `doctorCmd(words, flags)` is what `node scripts/grafana.mjs doctor` runs: `words` are the words
// after the command, `flags` the parser's values.
//
//   gather(io)      the facts, each child's answer a promise: io = { env, platform, arch, release, node,
//                   cwd, root, home, uid, fs, run, readStatus, waits }
//   judge(facts)    pure: one { label, text, fix, kind } for each of LINES, from the settled facts
//   scrub(line, secrets)  a line as it may be printed
//   LINES, VALUES, FIXES  the labels in order; every kind of value each can give; the kinds that are to fix
//   TESTED, BACKDROP_FROM the Claude Code builds the mod is tested with, and the first the backdrop draws on
//
// It changes none of skyggn's, Claude Code's or gcx's files: its one write is a temporary folder for
// gcx's state and cache, removed after, and at a Ctrl-C too. The token file, gcx's config files and
// the target files are stat'ed, never opened; gcx's config is read through `gcx config view`, which
// gives a token as **REDACTED**. Claude Code's managed settings file, and the managed-settings.d
// folder beside it, are read for the names of the OTEL_ keys their env sets and whether their
// CLAUDE_CODE_ENABLE_TELEMETRY is at an off value, never a value.
// Its children: `claude --version`, gcx (`--version`, and `config path` and `config view` only where
// a config file gcx itself reads exists, on Linux), `docker compose version` and `docker info`,
// `docker volume ls` only where the way start would take turns on this command's volumes, and this
// command's own `status --json`; each waited on with its own limit, its whole group ended then,
// and at a Ctrl-C (SIGINT, SIGTERM or SIGHUP), when doctor stops with one line.
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { homedir, release, tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { atEnd, cleanGcxEnv, run, stopOnSignals } from './child.mjs'
import { GCX_VARIABLES, GRAFANA_OVERRIDES, gcxUserFiles, gcxVariableRefusal, isSet, targetFile } from './grafana-cloud.mjs'
import {
  ALONE_KEPT, ALONE_SHOWN, INTEL_NODE, NATIVE_ON, TRANSLATED, asksTranslated, macNative, translatedSays, alloyOf, downloadOf, runsNatively, systemOf, versionsOf, CLONE_HOW, INSTALLED_ID, IN_WSL, WINDOWS_SIDE, ago, bothLine, claudeAbsent, cloneOffLine, copiesOf, insideInstalled, composeProjectOf, config, configDirRefusal, desktopFolders, dockerFix, dockerLink, dockerStopped, dockerVerdict, exportState, forwardLines, hideSecrets, holdsVolumes,
  listWords, managedRead, managedSaid, managedUnreadLine, managedSettingsFile, mb, nativeDataIn, nodeLine, nodeOld, onWindowsSide, othersCan, parseSettings, proxySaid, readSaved, refusedAt, shellPath, signalsElsewhere, startWay, tokenCommand,
  storesOf, tokenFileOf, tokenFileRefusal, valueAt, wayNeedsVolumes,
} from './grafana.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')

// The builds the mod's calls are run on before a release, and the first whose engine draws a backdrop.
export const TESTED = ['2.1.318', '2.1.341', '2.1.345', '2.1.346', '2.1.347', '2.1.351', '2.1.358']
export const BACKDROP_FROM = '2.1.330'

// The lines, in the order they print.
export const LINES = ['node', 'system', 'native', 'docker', 'claude', 'mod', 'options', 'stack', 'export', 'records', 'remote', 'token file', 'bin', 'gcx', 'gcx config', 'gcx env', 'cloud']
// Every kind of value each line can give, and those of them that are to fix: something here keeps
// skyggn, or what the person set up, from working. A Node before NODE_LEAST, a clone on a Windows
// drive, no Claude Code here, a mod that does not load or an option it cannot take, Docker or tar
// where start needs them, a stack whose data is in both places, a stack, remote, token file or gcx
// config set up that does not work, managed settings over the export, a variable the cloud commands
// refuse, or target files others can read, change or run. An export line of another kind is to fix too, by its own
// word (`fix`), where the copy that loads reads an address skyggn does not send to. Something optional, and this command's
// stack down after a reboot (the next start brings it back), is never one.
export const VALUES = {
  node: ['ok', 'old'],
  system: ['wsl', 'linux', 'macos', 'other', 'windows-side'],
  native: ['ready', 'none', 'some', 'notar', 'elsewhere', 'intel-node'],
  docker: ['ok', 'both', 'absent', 'stopped', 'nocompose', 'refused', 'nodaemon'],
  claude: ['tested', 'between', 'older', 'newer', 'unknown', 'none-mac', 'none-desktop', 'none-wsl', 'none'],
  mod: ['loads', 'installed', 'both', 'absent', 'other', 'unreadable', 'configdir', 'leftover'],
  options: ['none', 'set', 'wrong'],
  stack: ['native', 'docker', 'other', 'down', 'partial', 'unknown', 'strange', 'slow', 'failed', 'unwanted'],
  export: ['on', 'part', 'elsewhere', 'off-up', 'off-down', 'unknown', 'managed'],
  records: ['seen', 'none', 'down', 'unknown', 'remote'],
  remote: ['none', 'set', 'nothing', 'refused', 'silent', 'idle', 'down', 'unknown'],
  'token file': ['none', 'ok', 'refused', 'odd'],
  bin: ['this', 'copy', 'program', 'none'],
  gcx: ['ok', 'unknown', 'none'],
  'gcx config': ['nogcx', 'none', 'ok', 'mac', 'unknown', 'telemetry', 'mode', 'local'],
  'gcx env': ['nogcx', 'clear', 'config', 'context', 'server', 'token', 'override'],
  cloud: ['nogcx', 'none', 'some', 'mode'],
}
export const FIXES = {
  node: ['old'],
  system: ['windows-side'],
  native: ['notar'],
  docker: ['both', 'absent', 'stopped', 'nocompose', 'refused', 'nodaemon'],
  claude: ['none-wsl', 'none'],
  mod: ['absent', 'other', 'unreadable', 'configdir', 'leftover'],
  options: ['wrong'],
  stack: ['partial', 'unknown', 'slow', 'failed'],
  export: ['managed'],
  records: [],
  remote: ['refused', 'silent', 'idle'],
  'token file': ['refused'],
  bin: [],
  gcx: [],
  'gcx config': ['telemetry', 'mode', 'local'],
  'gcx env': ['config', 'context', 'server', 'token', 'override'],
  cloud: ['mode'],
}

// How long each child is given, in ms: `SKYGGN_DOCTOR_WAIT_MS` shortens every one of them, and
// SKYGGN_DOCTOR_WAIT_MS_ followed by one child's key in capitals shortens that child's alone (`ioOf`).
// gcx is gcx --version and gcxConfig its two config calls. status --json waits on Docker's answers in
// turn while a port is held, each within its own limit.
export const WAITS = { claude: 10000, gcx: 10000, gcxConfig: 10000, compose: 15000, info: 20000, volumes: 20000, status: 200000 }

// Words a line leans on, each written once.
const START = 'node scripts/grafana.mjs start'
const SETUP = 'node scripts/grafana.mjs setup'
// Run from a copy installed by name, which setup and start refuse: a command is for a clone.
const inClone = (f, command) => (f.mod?.inside ? `${command} in a clone: ${CLONE_HOW}` : command)
// start or setup, from an Intel Node on Apple silicon: with the arm64 Node, which runs the stack there
const withArm = (f, command) => (f.translated ? `${command} with the arm64 Node` : command)
const PUSH_ONLY = 'needed only to push the dashboards to Grafana Cloud, docs/grafana.md'
const NOGCX = '–'
// npm link's own condition, said once on each bin line that names it
const NPM_LINK = 'where npm\'s global folder is writable by you (never sudo); node scripts/grafana.mjs runs the same without it'

const pad = s => s.padEnd(13)
const secs = ms => `${Math.round(ms / 100) / 10} s`
const plural = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
const firstLine = text => String(text ?? '').trim().split('\n')[0].trim()

// --- the scrub ---

// A line as it may be printed: any address not on this machine becomes <address>; then each secret
// (the remote's address, id and label, a gcx server or context name, a target file's name) becomes
// <hidden>, matched whole where it begins or ends in a letter or digit. A secret shorter than three
// characters is left, as it would hide plain words.
export function scrub(line, secrets = []) {
  // an address first, whole: a secret found inside one would leave its query and fragment behind
  let out = String(line).replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, m => (/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/?#]|$)/i.test(m) ? m : '<address>'))
  const list = [...new Set(secrets.filter(s => typeof s === 'string' && s.trim().length >= 3))].sort((a, b) => b.length - a.length)
  for (const s of list) {
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`${/^\w/.test(s) ? '(?<!\\w)' : ''}${esc}${/\w$/.test(s) ? '(?!\\w)' : ''}`, 'g'), '<hidden>')
  }
  return out
}

// --- the facts ---

const realFs = { statSync, readFileSync, readdirSync, realpathSync, mkdtempSync, rmSync }

// The environment's own config paths, read without the values config() may refuse (a port, a role,
// days): every path still comes from config(), as for every command. One set empty is unset.
const PATH_VARS = ['SKYGGN_GRAFANA_CACHE', 'SKYGGN_GRAFANA_DATA', 'SKYGGN_GRAFANA_SETTINGS', 'SKYGGN_GRAFANA_CONFIG', 'XDG_CONFIG_HOME']
function pathsOf(env, home) {
  const only = Object.fromEntries(PATH_VARS.filter(k => isSet(env, k)).map(k => [k, env[k]]))
  return config(only, home)
}

const statOf = (fs, file) => { try { return fs.statSync(file) } catch { return undefined } }
const isFile = (fs, file) => Boolean(statOf(fs, file)?.isFile())
const realOf = (fs, file) => { try { return fs.realpathSync(file) } catch { return resolve(file) } }

// The first `name` on the PATH that is a file any may run, or undefined.
function onPath(fs, env, name) {
  for (const d of String(env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const f = join(d, name)
    const st = statOf(fs, f)
    if (st?.isFile() && st.mode & 0o111) return f
  }
  return undefined
}

// A skyggn folder's version, by its manifest: null when it is not a skyggn, undefined when unread.
function skyggnAt(fs, dir) {
  try {
    const m = JSON.parse(fs.readFileSync(join(dir, '.claude-plugin', 'plugin.json'), 'utf8'))
    return m?.name === 'skyggn' ? String(m.version ?? '?') : null
  } catch {
    return null
  }
}

// What the settings file says of the mod, and of its options. Its text never leaves this function.
function modFacts(io, paths, { otlpHttp, otlpGrpc } = {}) {
  const { fs, env, home } = io
  const file = paths.settings
  const rootReal = realOf(fs, io.root)
  // `configDir`: the line every command that writes the settings refuses with, or null; `inside`:
  // this folder is a copy installed by name; `installed`, `cloneOff`: what enabledPlugins says; `refused`:
  // the keys that hold an address skyggn does not send to, of the copy that loads; `beside`: a clone's, where the
  // installed copy loads; `elsewhere`: Claude Code's own address is set and is not this stack's, with its telemetry on or
  // off; `signals`: what of Claude Code's export goes past the stack, and that a web proxy in the settings could carry
  // skyggn's records
  const out = {
    file, configDir: configDirRefusal(env), exists: false, error: null, entries: [], options: undefined, installedOptions: undefined, text: '',
    inside: insideInstalled(rootReal, env, home, p => realOf(fs, p)), installed: false, cloneOff: false,
    refused: [], beside: [], elsewhere: false, signals: [],
  }
  const expand = p => (p === '~' ? home : p.startsWith('~/') ? join(home, p.slice(2)) : p)
  // `own`: this clone's own plugin folder, mod/, which loads the same mod and is no other copy
  const modReal = realOf(fs, join(io.root, 'mod'))
  const entriesOf = value => String(value).split(delimiter).filter(Boolean).map(p => {
    const at = resolve(expand(p))
    const real = realOf(fs, at)
    const skyggn = real === rootReal ? null : skyggnAt(fs, real)
    const own = real === modReal && skyggn !== null
    return { path: at, isThis: real === rootReal, own, other: own ? null : skyggn }
  })
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
    out.exists = true
  } catch (err) {
    if (err.code !== 'ENOENT') out.error = `${file} cannot be read (${err.code ?? 'an error'})`
    return out
  }
  out.text = text
  let data
  try {
    data = parseSettings(text, file)
  } catch (err) {
    // parseSettings's own words, never JSON.parse's message, which quotes the file
    out.error = err.message.replace(/: nothing written$/, '')
    return out
  }
  const dirs = valueAt(data, ['env', 'CLAUDE_CODE_PLUGIN_DIRS'])
  if (typeof dirs === 'string') out.entries = entriesOf(dirs)
  // the options of each copy: a clone's (`options`) and the one installed by name's
  const copies = copiesOf(data)
  Object.assign(out, { options: copies.cloneOptions, installedOptions: copies.installedOptions, installed: copies.installed, cloneOff: copies.cloneOff })
  out.refused = refusedAt(data, { installed: installedLoads(out) })
  out.beside = installedLoads(out) ? refusedAt(data) : []
  const own = valueAt(data, ['env', 'OTEL_EXPORTER_OTLP_ENDPOINT'])
  out.elsewhere = typeof own === 'string' && own.trim() !== '' && own.replace(/\/+$/, '').replace(/\/v1\/logs$/, '') !== `http://127.0.0.1:${otlpHttp}`
  out.signals = [...signalsElsewhere(data, otlpHttp, otlpGrpc), ...proxySaid(data, { installed: installedLoads(out) })]
  return out
}

// A hooks/hooks.json at this clone's top that names a module, beside mod/hooks/hooks.json: Claude Code then
// loads neither module. Its path, or null. A copy installed by name has no mod/, so its own hooks/hooks.json,
// which is the mod's, gives null.
function leftoverHooks(fs, root) {
  const file = join(root, 'hooks', 'hooks.json')
  if (!isFile(fs, join(root, 'mod', 'hooks', 'hooks.json')) || !isFile(fs, file)) return null
  try {
    const modules = JSON.parse(fs.readFileSync(file, 'utf8'))?.modules
    return Array.isArray(modules) && modules.length > 0 ? file : null
  } catch {
    return null
  }
}

// What the manifest says each option is: { name: { type, options } }.
function optionTypes(fs, root) {
  try {
    return JSON.parse(fs.readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8')).userConfig ?? {}
  } catch {
    return {}
  }
}

// The files gcx reads its config from, by stat alone: [{ type, file, mode }] in gcx's order; the
// other user files found, which gcx does not read, as `ignored` ([{ file, mode }]); and the working
// folder's .gcx.yaml, which gcx reads only when run from there. gcx's user file is the first found
// of gcxUserFiles: HOME's .config first, then XDG_CONFIG_HOME's folder (on macOS without it,
// Application Support's); gcx reads that one alone.
function gcxLayers(io) {
  const { fs, env, home, platform } = io
  const out = []
  const ignored = []
  const fileOf = file => {
    const st = statOf(fs, file)
    return st?.isFile() ? { file, mode: st.mode & 0o777 } : undefined
  }
  const add = (type, file) => {
    const f = fileOf(file)
    if (f) out.push({ type, ...f })
  }
  if (isSet(env, 'GCX_CONFIG')) add('explicit', resolve(env.GCX_CONFIG))
  else {
    add('local', join(io.root, '.gcx.yaml'))
    for (const f of gcxUserFiles(env, home, platform).map(fileOf).filter(Boolean)) {
      if (out.some(l => l.type === 'user')) ignored.push(f)
      else out.push({ type: 'user', ...f })
    }
    for (const d of (isSet(env, 'XDG_CONFIG_DIRS') ? env.XDG_CONFIG_DIRS : '/etc/xdg').split(':').filter(Boolean)) add('system', join(d, 'gcx', 'config.yaml'))
  }
  const here = join(io.cwd, '.gcx.yaml')
  const workdir = resolve(io.cwd) !== resolve(io.root) && isFile(fs, here) ? here : null
  return { layers: out.filter((l, i) => out.findIndex(x => x.file === l.file) === i), ignored, workdir }
}

// gcx's answers: its version, then, on Linux and where a config file it reads is there, `config path`
// and `config view`, each in a clean environment whose state and cache folders are removed after,
// and at a Ctrl-C. A folder that cannot be made (TMPDIR naming a file, say) runs no gcx child: gcx
// would write its state and cache in the person's own folders.
async function gcxFacts(io, path) {
  if (!path) return { gcx: { path: null }, config: null }
  const { fs } = io
  const under = tempRoot(io.env)
  let tmp
  try {
    tmp = fs.mkdtempSync(join(under, 'skyggn-doctor-'))
  } catch (err) {
    const { layers, ignored, workdir } = gcxLayers(io)
    const failed = { under, code: err.code ?? 'an error' }
    return { gcx: { path, version: null, tmpFailed: failed }, config: { layers, ignored, workdir, ran: false, paths: null, view: null, ms: io.waits.gcxConfig, mac: io.platform === 'darwin', tmpFailed: failed } }
  }
  const remove = () => fs.rmSync(tmp, { recursive: true, force: true })
  const drop = atEnd(remove)
  try {
    const env = cleanGcxEnv(io.env, tmp)
    const ask = (args, ms) => io.run(path, args, { env, cwd: io.root, ms })
    const version = await ask(['--version'], io.waits.gcx)
    const { layers, ignored, workdir } = gcxLayers(io)
    const gate = io.platform === 'linux' && layers.length > 0
    let paths = null
    let view = null
    if (gate) [paths, view] = await Promise.all([ask(['config', 'path', '-o', 'json'], io.waits.gcxConfig), ask(['config', 'view', '-o', 'json'], io.waits.gcxConfig)])
    return { gcx: { path, version, ms: io.waits.gcx }, config: { layers, ignored, workdir, ran: gate, paths, view, ms: io.waits.gcxConfig, mac: io.platform === 'darwin' } }
  } finally {
    drop()
    remove()
  }
}
// The folder temporary folders are made under: the environment's TMPDIR, else the system's.
const tempRoot = env => (isSet(env, 'TMPDIR') ? env.TMPDIR : tmpdir())

// WSL: Linux whose kernel release names Microsoft, or a WSL distribution's variable.
const wslOf = io => io.platform === 'linux' && (/microsoft/i.test(io.release ?? '') || Boolean(io.env?.WSL_DISTRO_NAME))

// Docker as this shell can use it: compose first, then the daemon only when compose answered.
async function dockerFacts(io) {
  const compose = await io.run('docker', ['compose', 'version'], { env: io.env, ms: io.waits.compose })
  const answered = !compose.error && !compose.timedOut && compose.code === 0
  const info = answered ? await io.run('docker', ['info', '--format', '{{.ServerVersion}}'], { env: io.env, ms: io.waits.info }) : undefined
  return dockerVerdict(compose, info, { link: dockerLink(io.env.PATH), platform: io.platform, wsl: wslOf(io) })
}

// Whether this command's Docker volumes are there, as `docker volume ls` lists them: false when
// Docker cannot say.
async function volumesFacts(io, project) {
  const r = await io.run('docker', ['volume', 'ls', '--filter', `name=${project}_`, '--format', '{{.Name}}'], { env: io.env, ms: io.waits.volumes })
  return ended(r) && holdsVolumes(r.stdout, project)
}

// This command's own status, as one JSON document: { json }, { failed: its first line }, or { slow: ms }.
async function statusFacts(io) {
  const r = io.readStatus
    ? await io.readStatus()
    : await io.run(process.execPath, [CLI, 'status', '--json'], { env: io.env, cwd: io.root, ms: io.waits.status })
  if (r.timedOut) return { slow: io.waits.status }
  if (r.error) return { failed: `${r.error.code ?? 'it could not start'}` }
  if (r.code !== 0) return { failed: firstLine(r.stderr).slice(0, 200) || `exit ${r.code ?? r.signal}` }
  let json
  try {
    json = JSON.parse(r.stdout)
  } catch {
    return { failed: 'its answer is not JSON' }
  }
  // the shape this reads: services, settings, last records and the remote; with the stores off
  // there are no last records to read
  const last = json?.stores === 'off' || (json?.last?.claude && json?.last?.skyggn)
  const shaped = json?.shape === 1 && Array.isArray(json.services) && json.settings && last && 'forward' in json
  return shaped ? { json } : { failed: 'its answer is not the shape doctor reads' }
}

// Every fact: those of this machine's files at once, each child's answer a promise.
export function gather(io) {
  const { fs, env, home } = io
  const paths = pathsOf(env, home)
  let cfg = null
  try { cfg = config(env, home) } catch {}
  const version = skyggnAt(fs, io.root)
  // the config file, read for its way, its remote and its token file: never the token itself
  const saved = { exists: isFile(fs, paths.configFile), data: {}, error: null }
  if (saved.exists) {
    try { saved.data = readSaved(fs.readFileSync(paths.configFile, 'utf8'), paths.configFile) } catch (err) { saved.error = err.message }
  }
  const mod = modFacts(io, paths, cfg?.ports)
  let exportToThis = false
  if (cfg && mod.text) {
    try {
      const s = exportState(mod.text, cfg.ports.otlpHttp, { installed: installedLoads(mod) })
      exportToThis = [s.claude, s.skyggn].some(x => x.startsWith('on, to ') && !x.includes('(not this stack)'))
    } catch {}
  }
  const nativeHere = runsNatively(io)
  const have = versionsOf(systemOf(io)).filter(v => isFile(fs, join(paths.cache, v.id, v.bin))).length
  const alloy = alloyOf(systemOf(io))
  const fwd = saved.data.forward
  const tokenFile = fwd?.tokenFile ?? tokenFileOf(paths)
  const st = statOf(fs, tokenFile)
  const binPath = onPath(fs, env, 'skyggn')
  const binReal = binPath ? realOf(fs, binPath) : null
  const binOther = binReal && binReal !== join(realOf(fs, io.root), 'scripts', 'grafana.mjs') && binReal.endsWith(`${sep}scripts${sep}grafana.mjs`)
    ? skyggnAt(fs, dirname(dirname(binReal))) : null
  const gcxPath = onPath(fs, env, 'gcx')
  const claudePath = onPath(fs, env, 'claude')
  // the folder cloud push and cloud learn keep their target files in
  const targets = dirname(targetFile(paths, 'x'))
  let names = []
  try { names = fs.readdirSync(targets).filter(n => n.endsWith('.json')) } catch {}
  const gcx = gcxFacts(io, gcxPath)
  const docker = dockerFacts(io)
  const status = statusFacts(io)
  // what the way start would take turns on (startOf): the services of this command's native stack
  // that run, waited on from status only where a pid file says one may (so the lines before the
  // stack line need not wait for it), the native stores' data, and this command's Docker volumes,
  // asked only where the answer turns on them
  let pids = false
  try { pids = fs.readdirSync(join(paths.data, 'run')).some(n => n.endsWith('.pid')) } catch {}
  const ours = pids ? status.then(st => (st.json ? st.json.services.filter(x => x.up && x.whose === 'this').length : 0)) : Promise.resolve(0)
  const nativeData = nativeDataIn(paths.data, d => fs.readdirSync(d))
  const project = composeProjectOf(env, (() => { try { return fs.readFileSync(join(io.root, 'grafana', 'docker-compose.yml'), 'utf8') } catch { return '' } })())
  const volumes = Promise.all([docker, ours]).then(([verdict, n]) => (
    wayNeedsVolumes({ ours: n, saved: saved.data.way, nativeHere, verdict, nativeData, platform: io.platform }) ? volumesFacts(io, project) : undefined))
  // an Intel Node on a Mac with Apple silicon, asked on darwin-x64 alone
  const translated = asksTranslated(io) ? io.run(TRANSLATED[0], TRANSLATED[1], { env: io.env, ms: io.waits.claude }).then(r => ended(r) && translatedSays(r.stdout)) : Promise.resolve(false)
  // Claude Code's managed settings (the file and the managed-settings.d folder beside it), read for
  // the names of the OTEL_ keys they set and whether they turn its telemetry off, and nothing else
  const managedFile = io.managedFile !== undefined ? io.managedFile : managedSettingsFile(io.platform, env)
  const managed = managedFile ? managedRead(managedFile, { read: f => fs.readFileSync(f, 'utf8'), list: d => fs.readdirSync(d) }) : { env: {}, unread: [] }
  return {
    version, root: io.root, rootReal: realOf(fs, io.root), home, node: io.node, platform: io.platform, arch: io.arch,
    wsl: wslOf(io),
    native: { here: nativeHere, cache: paths.cache, have, alloy: Boolean(alloy) && isFile(fs, join(paths.cache, alloy.id, alloy.bin)), tar: Boolean(onPath(fs, env, 'tar')), data: nativeData, dataDir: paths.data },
    docker,
    project,
    ours,
    volumes,
    translated,
    claude: claudePath
      ? io.run(claudePath, ['--version'], { env, ms: io.waits.claude }).then(answer => ({ path: claudePath, answer, ms: io.waits.claude }))
      : Promise.resolve({ path: null, desktop: desktopFolders(io.platform, home).some(d => Boolean(statOf(fs, d)?.isDirectory())) }),
    mod: { ...mod, text: undefined, leftover: leftoverHooks(fs, io.root) },
    optionTypes: optionTypes(fs, io.root),
    // the address the stack's collector takes records at
    endpoint: cfg ? `http://127.0.0.1:${cfg.ports.otlpHttp}` : null,
    wanted: saved.exists || exportToThis,
    way: saved.data.way,
    // 'off' when the config file keeps the stores off: Alloy alone, natively
    stores: storesOf(saved.data),
    saved: { forward: fwd ?? null, error: saved.error },
    status,
    token: { file: tokenFile, remote: Boolean(fwd), how: tokenCommand(paths, tokenFile), st: st ? { isFile: st.isFile(), uid: st.uid, mode: st.mode & 0o777, size: st.size } : null },
    uid: io.uid,
    bin: { path: binPath ?? null, real: binReal, kind: !binPath ? 'none' : binReal === join(realOf(fs, io.root), 'scripts', 'grafana.mjs') ? 'this' : binOther ? 'copy' : 'program' },
    gcx: gcx.then(g => g.gcx),
    gcxConfig: gcx.then(g => g.config),
    // the variables cloud push, cloud learn and cloud files refuse while set, by name, and their
    // line; the two that turn gcx's telemetry off
    gcxEnv: { set: [...GCX_VARIABLES, ...GRAFANA_OVERRIDES].filter(k => isSet(env, k)), refusal: gcxVariableRefusal(env), config: isSet(env, 'GCX_CONFIG'), telemetry: env.GCX_TELEMETRY, dnt: env.DO_NOT_TRACK },
    managed: { file: managedFile, env: managed.env, unread: managed.unread },
    cloud: { dir: targets, files: names.map(n => ({ name: n, mode: (statOf(fs, join(targets, n))?.mode ?? 0) & 0o777 })) },
  }
}

// The facts each line waits for, beyond those known at once.
const NEEDS = { system: ['translated'], native: ['docker', 'ours', 'volumes', 'translated'], docker: ['docker', 'ours', 'volumes'], claude: ['claude'], stack: ['status', 'translated'], export: ['status', 'translated'], records: ['status'], remote: ['status'], gcx: ['gcx', 'gcxConfig'], 'gcx config': ['gcx', 'gcxConfig'], 'gcx env': ['gcx'], cloud: ['gcx'] }

// An address's host, which a failing program may name alone ("lookup <host>: no such host"); none
// for this machine's.
const hostOf = url => {
  try {
    const h = new URL(url).hostname
    return /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(h) ? null : h
  } catch {
    return null
  }
}

// What is never printed, from the facts known: the remote's address (and its host), id and label, as
// saved and as status says them; gcx's servers (and their hosts) and context names; the target
// files' names.
export function secretsOf(facts) {
  const out = []
  for (const f of [facts.saved?.forward, facts.status?.json?.forward]) {
    if (!f) continue
    for (const v of [f.url, hideSecrets(f.url), hostOf(f.url), f.user, f.label]) if (typeof v === 'string') out.push(v)
  }
  const view = viewOf(facts.gcxConfig)
  if (view) {
    for (const s of Object.values(view.stacks ?? {})) if (typeof s?.grafana?.server === 'string') out.push(s.grafana.server, hostOf(s.grafana.server) ?? '')
    for (const c of Object.keys(view.contexts ?? {})) out.push(c)
    if (typeof view['current-context'] === 'string') out.push(view['current-context'])
  }
  for (const f of facts.cloud?.files ?? []) out.push(f.name, f.name.replace(/\.json$/, ''))
  return out
}

// --- the judgment, line by line ---

const tilde = (p, home) => (p === home ? '~' : home && p.startsWith(home + sep) ? `~${p.slice(home.length)}` : p)
const parts = v => String(v).split('.').map(Number)
const cmp = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0 }
const ended = r => r && !r.error && !r.timedOut && r.code === 0
// Why a child gave no answer, in a few words.
const whyNot = (r, ms) => (r.timedOut ? `no answer in ${secs(ms)}` : r.error ? `${r.error.code ?? 'it could not start'}` : `it ended with ${r.code === null ? r.signal : `exit ${r.code}`}`)
function viewOf(c) {
  if (!c?.view || !ended(c.view)) return null
  try { const v = JSON.parse(c.view.stdout); return v && typeof v === 'object' ? v : null } catch { return null }
}
const systemName = f => (f.platform === 'darwin' ? 'macOS' : f.platform === 'linux' ? 'Linux' : f.platform)
const archName = a => (a === 'x64' ? 'x86_64' : a)
const up = s => s.json?.services?.filter(x => x.up) ?? []
// The way a bare start would take, from the facts (startWay).
const startOf = f => startWay({
  ours: f.ours ?? 0, saved: f.way, nativeHere: f.native.here, verdict: f.docker, nativeData: f.native.data, volumes: f.volumes, platform: f.platform,
})
const allUp = s => Boolean(s.json) && up(s).length === s.json.services.length
// The stores off, Alloy alone: as the config file keeps it, for the lines before status's answer,
// and as status says it, for those after.
const aloneSaved = f => f.stores === 'off'
const aloneNow = s => s.json?.stores === 'off'
// What skyggn runs by for an option it cannot take, as mod/hooks/register.tsx reads each: its default
// (the manifest's, '' as none), but backdropCopies, which takes a count of 1 to 3 as a word or a
// number. A true or false option of another type is never read: Claude Code does not load skyggn.
function takes(name, value, t) {
  if (name === 'backdropCopies') {
    const n = value === 'auto' ? 'auto' : typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN
    return [1, 2, 3].includes(n) ? String(n) : 'auto'
  }
  return t.default === '' || t.default === undefined ? 'none' : String(t.default)
}

// What others can do with a file, as othersCan says it, in the order the cloud line names them.
const OTHERS_CAN = ['can be read and changed by others', 'can be read by others', 'can be changed by others', 'can be run by others']

// The export line where no managed setting is over the export, from what status says, which reads
// skyggn's half from the copy that loads.
function exportOf(s, f) {
  if (!s.json) return { kind: 'unknown', text: 'unknown: status gave no answer' }
  const st = s.json.settings
  // skyggn's line says `not sending: ...` where its address is one the mod does not send to: off, as it sends. Claude
  // Code's may end with the signals that go elsewhere, and skyggn's with a proxy in the settings, after a `; `
  const of = x => (/^off(;|$)/.test(x) || x.startsWith('not sending: ') ? 'off' : x.startsWith('on, to ') ? (x.includes('(not this stack)') ? 'other' : 'this') : null)
  const [c, k] = [of(st.claude), of(st.skyggn)]
  if (c === null || k === null) return { kind: 'unknown', text: 'unknown: the settings file cannot be read, as the mod line says' }
  // alone, what takes the export here is alloy
  const [here, stack] = aloneNow(s) ? ['alloy here', 'alloy'] : ['this stack', 'the stack']
  const { refused = [], signals = [] } = f.mod
  const byName = installedLoads(f.mod)
  // where a clone's key holds an address skyggn does not send to, on and start refuse without --force: the command named works
  const force = refused.length && !byName ? ' --force' : ''
  // ... a clone's key beside the installed copy, where on has Claude Code's half alone to turn on: --claude-only leaves
  // that key as it is
  const beside = byName && c === 'off' ? f.mod.beside ?? [] : []
  const flag = beside.length ? ' --claude-only' : force
  const on = inClone(f, `node scripts/grafana.mjs on${flag}`)
  // a key that holds an address skyggn does not send to: the installed copy's own, which on and start do not write, is
  // set by hand; a clone's, either of its two, is one they take for a clash, and --force then replaces Claude Code's own
  // address too, with its telemetry on or off. Else the installed copy's half off, whose option is set by hand wherever doctor
  // runs from
  const holds = keys => `${keys.join(' and ')} ${keys.length > 1 ? 'hold' : 'holds'} an address skyggn does not send to`
  const clash = keys => `${holds(keys)}: on and start replace ${keys.length > 1 ? 'them' : 'it'} only with --force, and then say where the old ${keys.length > 1 ? 'ones are' : 'one is'}${c === 'other' || f.mod.elsewhere ? ', and --skyggn-only beside it leaves Claude Code\'s own address as it is' : ''}`
  let own = ''
  if (refused.length) own = byName ? `${holds(refused)}: set it in /config to ${f.endpoint}, the stack's, or empty it` : clash(refused)
  else if (byName && k === 'off') own = `skyggn installed by name reads its own otlpEndpoint, which on and start do not write: set it in /config to ${f.endpoint}`
  // to fix where the copy that loads reads such an address: a key it does not read is named and no more
  const line = (kind, text) => ({ kind, text: [text, own, beside.length ? clash(beside) : '', ...signals].filter(Boolean).join('; '), fix: st.skyggn.startsWith('not sending: ') })
  if (c === 'this' && k === 'this') return line('on', `Claude Code's and skyggn's, to ${here}`)
  if (c === 'off' && k === 'off') return allUp(s) ? line('off-up', `off: ${on}`) : line('off-down', `off: ${inClone(f, withArm(f, `${START}${flag}`))} turns it on with ${stack}`)
  const say = (who, x) => `${who} ${x === 'this' ? `to ${here}` : x === 'other' ? 'to another address' : 'off'}`
  const kind = c === 'other' || k === 'other' ? 'elsewhere' : 'part'
  // on turns on Claude Code's half and a clone's: it has nothing to turn on where the installed copy's alone is off
  return line(kind, `${say('Claude Code\'s', c)}, ${say('skyggn\'s', k)}${kind === 'part' && !(byName && k === 'off') ? `: ${on}` : ''}`)
}

// Whether the copy installed by name is the one that loads: doctor runs from it, or the settings turn
// it on, and no clone is named, or the one named is turned off.
function installedLoads(m) {
  const clone = m.entries.some(e => e.isThis || e.own || e.other)
  return m.inside || m.installed ? !clone || m.cloneOff : false
}

const JUDGE = {
  node(f) {
    return nodeOld(f.node) ? { kind: 'old', text: nodeLine(f.node) } : { kind: 'ok', text: String(f.node).replace(/^v/, '') }
  },

  system(f) {
    const here = `${systemName(f)} ${archName(f.arch)}`
    if (f.wsl) {
      const text = `${IN_WSL} (${here})`
      return onWindowsSide(f.rootReal) ? { kind: 'windows-side', text: `${text}; ${WINDOWS_SIDE}` } : { kind: 'wsl', text }
    }
    // an Intel Node on Apple silicon says x64: the Mac is named as it is
    if (f.platform === 'darwin' && f.translated) return { kind: 'macos', text: 'macOS on Apple silicon (this Node is the Intel build)' }
    return { kind: f.platform === 'darwin' ? 'macos' : f.platform === 'linux' ? 'linux' : 'other', text: here }
  },

  native(f) {
    const n = f.native
    const system = f.platform === 'darwin' ? 'an Intel Mac' : `${systemName(f)}${f.platform === 'linux' ? ` ${archName(f.arch)}` : ''}`
    // an Intel Node on Apple silicon runs as on an Intel Mac, and the arm64 one runs the stack natively
    if (!n.here && f.translated) return { kind: 'intel-node', text: INTEL_NODE }
    // alone, one program, which unpacks without tar
    if (aloneSaved(f)) {
      if (!n.here) return { kind: 'elsewhere', text: `not on ${system}: --stores off runs natively on ${NATIVE_ON} alone; start --stores on runs the stack under Docker` }
      if (n.alloy) return { kind: 'ready', text: `alloy can run here without Docker: it is in ${tilde(n.cache, f.home)}` }
      return { kind: 'none', text: `alloy is not in ${tilde(n.cache, f.home)}: the next start downloads it, about ${mb(downloadOf(systemOf(f)).alloy)} MB` }
    }
    if (!n.here) return { kind: 'elsewhere', text: `not on ${system}: the stack runs under Docker` }
    const total = versionsOf(systemOf(f)).length
    if (n.have === total) return { kind: 'ready', text: `the stack can run here without Docker: its ${total} programs${n.alloy ? ' and Alloy' : ''} are in ${tilde(n.cache, f.home)}` }
    if (!n.tar) {
      // to fix when start would take the native way for a stack that is wanted, and fail at the unpacking
      const fix = f.wanted && startOf(f).way === 'native'
      return { kind: 'notar', fix, text: 'no tar on the PATH: the native start unpacks with it' }
    }
    const download = downloadOf(systemOf(f))
    const rest = `about ${mb(download.native)} MB, and Alloy ${mb(download.alloy)} MB more to forward`
    if (n.have === 0) return { kind: 'none', text: `none of its programs yet: the first native start downloads ${rest}` }
    return { kind: 'some', text: `${n.have} of ${total} of its programs are in ${tilde(n.cache, f.home)}: the next native start downloads the rest` }
  },

  docker(f) {
    const v = f.docker
    const words = {
      ok: () => `answers: ${v.compose}`,
      absent: () => ['no docker command', dockerFix('absent', f)],
      stopped: () => [dockerStopped(f), dockerFix('stopped', f)],
      nocompose: () => ['docker compose does not answer', 'install Docker\'s compose plugin'],
      refused: () => ['refuses this shell', 'log in again after joining the docker group'],
      nodaemon: () => ['its daemon does not answer', dockerFix('nodaemon', f)],
    }[v.kind]()
    // alone, start runs natively whatever Docker says
    if (aloneSaved(f) && f.native.here) return v.kind === 'ok' ? { kind: 'ok', text: words } : { kind: v.kind, fix: false, text: `${words[0]}: ${ALONE_SHOWN} needs none` }
    if (v.kind === 'ok') {
      // start stops where the stack's data is both natively and in Docker's volumes, with no way remembered
      if (startOf(f).stop === 'both') return { kind: 'both', fix: true, text: `${words}; ${bothLine(tilde(f.native.dataDir, f.home), f.project)}` }
      return { kind: 'ok', text: words }
    }
    // to fix wherever start stops on it: Docker the way remembered, or, with no way remembered and
    // no native data, a docker command here that does not answer; with nothing of the stack set up
    // (no way remembered, no native data, no config file, the export off), that last is a note
    const start = startOf(f)
    // on a Mac where the native stack runs, beside the Docker way remembered: the native stack, which needs none
    const mac = macNative({ platform: f.platform, nativeHere: f.native.here })
    if (start.stop === 'docker') {
      const then = start.by === 'saved' ? `; the stack last ran under it${mac ? '; start --native runs the native stack, with its own data' : ''}` : ', or start --native to run the stack natively'
      if (start.by === 'docker down' && !f.wanted) return { kind: v.kind, fix: false, text: `${words[0]}: ${words[1]}${then} (optional: nothing of the stack is set up)` }
      return { kind: v.kind, fix: true, text: `${words[0]}: ${words[1]}${then}` }
    }
    // a Mac's native start while a docker command does not answer: where a stack kept in Docker still is
    if (start.by === 'docker down') return { kind: v.kind, fix: false, text: `${words[0]}: the native stack needs none; start --docker runs a stack kept in Docker, once it answers` }
    // and where the native stack cannot run, for a stack that is wanted
    if (start.way !== 'docker') return { kind: v.kind, fix: false, text: `${words[0]}: the native stack needs none` }
    // an Intel Node on Apple silicon: the arm64 Node runs the stack with no Docker
    if (f.platform === 'darwin' && f.translated) return { kind: v.kind, fix: false, text: `${words[0]}: the arm64 Node needs none, as it runs the stack natively; for the stack under Docker, ${dockerFix(v.kind, f)}` }
    return { kind: v.kind, fix: f.wanted, text: `${words[0]}: ${words[1]}` }
  },

  claude(f) {
    const c = f.claude
    if (!c.path) {
      const { kind, text } = claudeAbsent({ platform: f.platform, wsl: f.wsl, desktop: c.desktop })
      return { kind, text }
    }
    const answer = firstLine(c.answer.stdout)
    const v = /^(\d+\.\d+\.\d+)\b/.exec(answer)?.[1]
    if (!ended(c.answer) || !v) return { kind: 'unknown', text: `unknown: ${ended(c.answer) ? answer.slice(0, 40).trimEnd() || 'no answer' : whyNot(c.answer, c.ms)}` }
    const backdrop = cmp(v, BACKDROP_FROM) < 0 ? `; the backdrop needs ${BACKDROP_FROM} or later` : ''
    const [lo, hi] = [TESTED[0], TESTED[TESTED.length - 1]]
    if (TESTED.includes(v)) return { kind: 'tested', text: `${v} on the PATH, a tested build${backdrop}` }
    if (cmp(v, lo) < 0) return { kind: 'older', text: `${v}: older than the oldest tested, ${lo}${backdrop}` }
    if (cmp(v, hi) > 0) return { kind: 'newer', text: `${v}: newer than the newest tested, ${hi}${backdrop}` }
    return { kind: 'between', text: `${v}: between the tested builds${backdrop}` }
  },

  mod(f) {
    const m = f.mod
    const file = tilde(m.file, f.home)
    if (m.configDir) return { kind: 'configdir', text: m.configDir }
    if (m.error) return { kind: 'unreadable', text: `${tilde(m.error, f.home)}: fix it, then run this again` }
    if (m.inside) {
      // run from a copy installed by name: a clone named loads in its place, unless turned off; this
      // copy's own folder named loads as a clone too, until an update removes it
      const clone = m.entries.find(e => e.other)
      if (clone && !m.cloneOff) return { kind: 'both', text: `${file} names a clone, ${tilde(clone.path, f.home)}, which loads in this installed copy's place` }
      if (m.entries.some(e => e.isThis) && !m.cloneOff) return { kind: 'installed', text: `${file} names this folder, skyggn installed by name, which Claude Code removes at an update: ${CLONE_HOW}` }
      const where = m.installed ? `on in ${file}` : `${m.exists ? `not on in ${file}` : `and ${file} is not there`}; an install for one project is in that project's settings, which doctor does not read`
      return { kind: 'installed', text: `this folder is skyggn installed by name (${INSTALLED_ID}), ${where}; the stack needs a clone: ${CLONE_HOW}` }
    }
    const named = m.entries.some(e => e.isThis)
    // a hooks module at this clone's top, beside mod/'s: Claude Code loads neither once this folder is named
    if (m.leftover) {
      const loads = named ? 'so Claude Code loads neither' : `so Claude Code would load neither once ${SETUP} names this folder`
      return { kind: 'leftover', text: `${tilde(m.leftover, f.home)} names a hooks module beside mod/hooks/hooks.json, ${loads}: move this folder's hooks/ out of it` }
    }
    const others = m.entries.filter(e => e.other)
    if (others.length) {
      const o = others[0]
      return { kind: 'other', text: `${file} names ${named ? 'this folder and ' : ''}another skyggn, ${tilde(o.path, f.home)} (${o.other}): one copy at a time` }
    }
    const own = m.entries.find(e => e.own)
    // a clone turned off (enabledPlugins): the installed copy loads in this folder's place, or none does
    if (m.cloneOff && m.installed) return { kind: 'installed', text: cloneOffLine(file, true, named) }
    if (m.cloneOff && named) return { kind: 'absent', text: cloneOffLine(file, false, true) }
    if (m.cloneOff && own) return { kind: 'absent', text: cloneOffLine(file, false) }
    if (named) {
      if (m.installed) return { kind: 'both', text: `${file} names this folder, which loads in place of skyggn installed by name (${INSTALLED_ID})` }
      return { kind: 'loads', text: `${file} names this folder; /plugin's mods active line tells whether mods load` }
    }
    // this clone's own mod/ alone: it loads; setup names this folder, the clone's root, in its place
    if (own) {
      const instead = m.installed ? ` in place of skyggn installed by name (${INSTALLED_ID})` : ''
      return { kind: m.installed ? 'both' : 'loads', text: `${file} names this clone's own plugin folder, ${tilde(own.path, f.home)}, which loads${instead}; ${SETUP} names this folder, the clone's root, in its place` }
    }
    if (m.installed) return { kind: 'installed', text: `skyggn installed by name (${INSTALLED_ID}) loads, by ${file}; ${SETUP} loads this folder in its place, and on and start write this folder's options` }
    const project = 'an install by name for one project is in that project\'s settings, which doctor does not read'
    if (!m.exists) return { kind: 'absent', text: `${file} is not there: ${SETUP} writes it; ${project}` }
    return { kind: 'absent', text: `${file} does not name this folder: ${SETUP} adds it; ${project}` }
  },

  options(f) {
    // the options of the copy that loads: the one installed by name's own key, or a clone's
    const installed = installedLoads(f.mod)
    const set = (installed ? f.mod.installedOptions : f.mod.options) ?? {}
    const names = Object.keys(set)
    const key = installed ? ` (${INSTALLED_ID})` : ''
    if (!names.length) return { kind: 'none', text: `none set${key}` }
    const wrong = []
    for (const name of names) {
      const t = f.optionTypes[name]
      if (!t) continue
      const value = set[name]
      const shown = JSON.stringify(hideSecrets(value))?.slice(0, 40)
      const instead = `skyggn takes ${takes(name, value, t)} in its place`
      if (t.type === 'boolean' && typeof value !== 'boolean') wrong.push(`${name} is ${shown}, not true or false: Claude Code will not load skyggn with it`)
      else if (t.type === 'number' && typeof value !== 'number') wrong.push(`${name} is ${shown}, not a number: ${instead}`)
      else if (t.type === 'string' && typeof value !== 'string') wrong.push(`${name} is ${shown}, not a string: ${instead}`)
      else if (Array.isArray(t.options) && !t.options.includes(value)) wrong.push(`${name} is ${shown}, not one of ${t.options.join(', ')}: ${instead}`)
    }
    if (wrong.length) return { kind: 'wrong', text: wrong.join('; ') }
    return { kind: 'set', text: `${names.length} set${key}, each of its type` }
  },

  stack(f) {
    const s = f.status
    if (s.slow) return { kind: 'slow', text: `status gave no answer in ${secs(s.slow)}: Docker answers slowly or not at all (docker compose and docker info)` }
    if (s.failed) return { kind: 'failed', text: `status failed: ${s.failed}` }
    const svc = s.json.services
    const ups = up(s)
    // a pid on file that cannot be told to be the stack's: start, stop, down and reset stop on it,
    // alone too; named as status names it
    const unknown = svc.filter(x => x.whose === 'unknown').map(x => (aloneNow(s) ? 'alloy' : x.shown ?? x.service))
    if (unknown.length) return { kind: 'unknown', text: `cannot tell whose ${unknown.length > 1 ? `${unknown.slice(0, -1).join(', ')} and ${unknown.at(-1)} are` : `${unknown[0]} is`}: node scripts/grafana.mjs status says why` }
    // alone, its one row; down after a reboot is no more to fix than a stack that is down
    if (aloneNow(s)) {
      if (!ups.length) return { kind: 'down', text: `${ALONE_SHOWN}, down: what Claude Code sends now is lost; ${inClone(f, withArm(f, START))}` }
      if (ups[0].whose === 'other') return { kind: 'other', text: `${ALONE_SHOWN}: its port answers, not started by this command: node scripts/grafana.mjs status says which` }
      return { kind: 'native', text: `${ALONE_SHOWN}, up natively; ${ALONE_KEPT}` }
    }
    if (!ups.length) return f.wanted ? { kind: 'down', text: `down: ${inClone(f, withArm(f, START))}` } : { kind: 'unwanted', text: `not set up (optional): ${f.mod?.inside ? CLONE_HOW : withArm(f, SETUP)}` }
    if (ups.length < svc.length) {
      return f.wanted
        ? { kind: 'partial', text: `${ups.length} of ${svc.length} up: ${inClone(f, withArm(f, START))}` }
        : { kind: 'strange', text: `${ups.length} of ${svc.length} of its ports answer, not started by this command: node scripts/grafana.mjs status says which` }
    }
    if (svc.every(x => x.whose === 'docker')) return { kind: 'docker', text: `up under Docker (compose project ${s.json.data?.project})` }
    if (svc.every(x => x.whose === 'this' || x.whose === 'elsewhere')) return { kind: 'native', text: `up natively, ${svc.length} of ${svc.length}` }
    return { kind: 'other', text: 'up, not started by this command' }
  },

  export(f) {
    const s = f.status
    // managed settings that turn the telemetry off, or set an OTEL_ key: what on writes does not
    // take, whatever status says
    const managed = managedSaid(f.managed?.env ?? {})
    // a managed file that is not a JSON object is named, after what the line says
    const unread = f.managed?.unread?.length ? `; ${managedUnreadLine(f.managed.unread)}` : ''
    if (managed) return { kind: 'managed', text: `${managed}${unread}` }
    const line = exportOf(s, f)
    return { ...line, text: `${line.text}${unread}` }
  },

  records(f) {
    const s = f.status
    if (!s.json) return { kind: 'unknown', text: 'unknown: status gave no answer' }
    if (aloneNow(s)) return { kind: 'remote', text: `at the remote: ${ALONE_KEPT}` }
    const l = s.json.last
    const word = x => (x.at ? ago(f.now - Date.parse(x.at)) : x.none ? 'none yet' : null)
    if ([l.claude, l.skyggn].every(x => x.unknown === 'Loki is down')) return { kind: 'down', text: 'unknown: the stack is down' }
    if (l.claude.none && l.skyggn.none) return { kind: 'none', text: 'none yet' }
    if (word(l.claude) === null || word(l.skyggn) === null) return { kind: 'unknown', text: `unknown: ${(l.claude.unknown ?? l.skyggn.unknown)}` }
    return { kind: 'seen', text: `claude ${word(l.claude)}, skyggn ${word(l.skyggn)}` }
  },

  remote(f) {
    const s = f.status
    if (f.saved.error) return { kind: 'unknown', text: 'unknown: the config file cannot be read, as the stack line says' }
    const w = s.json?.forward ?? (s.json ? null : f.saved.forward)
    if (!w) return { kind: 'none', text: 'none' }
    const share = w.share ?? []
    if (!share.length) return { kind: 'nothing', text: 'set, sends nothing: node scripts/grafana.mjs share <groups>' }
    const head = `set: sends ${listWords(share)}; label ${w.label ? 'set' : 'not set'}`
    if (!s.json) return { kind: 'unknown', text: `${head}; its answers unknown: status gave no answer` }
    const stackUp = allUp(s)
    if (!w.answers || !w.state) {
      if (!stackUp) return { kind: 'down', text: `${head}; alloy is down${aloneNow(s) ? '' : ' with the stack'}: ${inClone(f, START)}` }
      return w.answers
        ? { kind: 'idle', text: `${head}; alloy on 127.0.0.1:${w.port} has no forwarding running: ${inClone(f, START)}` }
        : { kind: 'silent', text: `${head}; alloy does not answer on 127.0.0.1:${w.port}: ${inClone(f, START)}` }
    }
    const refused = (w.state.dropped.Unauthenticated ?? 0) + (w.state.dropped.PermissionDenied ?? 0)
    if (refused) return { kind: 'refused', text: `refused: HTTP ${w.state.dropped.Unauthenticated ? '401' : '403'}, ${refused.toLocaleString('en-US')} records dropped: node scripts/grafana.mjs token --yes` }
    // the words status prints of the answers, Alloy's own count of them
    const lines = forwardLines({ url: 'https://x.invalid', user: 'x', share, tokenFile: w.tokenFile }, w.state, { where: w.where, port: w.port, answers: true })
    const answers = lines.find(l => l.startsWith(pad('  answers')))?.slice(13)
    return { kind: 'set', text: `${head}; ${answers ? `answers ${answers}` : 'no answers yet'}` }
  },

  'token file'(f) {
    const t = f.token
    const file = tilde(t.file, f.home)
    const st = t.st && { isFile: () => t.st.isFile, uid: t.st.uid, mode: t.st.mode }
    if (!st && !t.remote) return { kind: 'none', text: 'none (needed only to forward)' }
    let no = tokenFileRefusal(file, st, f.uid, Boolean(t.st && t.st.size === 0), t.how)
    // Alloy reads it as you
    if (!no && !(t.st.mode & 0o400)) no = `${file} cannot be read by you (mode ${t.st.mode.toString(8)}): chmod 600 ${shellPath(file)}`
    if (no) {
      const text = no.replace(/, then run this again$/, '')
      return { kind: t.remote ? 'refused' : 'odd', text: t.remote ? text : `${text} (no remote is set)` }
    }
    return { kind: 'ok', text: `${file}: yours, mode ${t.st.mode.toString(8)}, not empty${t.remote ? '' : ' (no remote is set)'}` }
  },

  bin(f) {
    const b = f.bin
    // a copy installed by name is replaced at an update: npm link is for a clone
    const at = f.mod?.inside ? 'in a clone' : 'in this folder'
    if (b.kind === 'none') return { kind: 'none', text: `no skyggn on the PATH (optional): npm link ${at} makes one, ${NPM_LINK}` }
    if (b.kind === 'this') return { kind: 'this', text: f.mod?.inside ? `skyggn on the PATH runs this folder, which Claude Code replaces at an update: npm link in a clone takes it over, ${NPM_LINK}` : 'skyggn on the PATH runs this folder' }
    if (b.kind === 'copy') return { kind: 'copy', text: `skyggn on the PATH runs another copy of skyggn, ${tilde(dirname(dirname(b.real)), f.home)}: npm link ${at} takes it over, ${NPM_LINK}` }
    return { kind: 'program', text: `skyggn on the PATH is another program, ${tilde(b.path, f.home)}: npm link here would stop with EEXIST; use node scripts/grafana.mjs` }
  },

  gcx(f) {
    const g = f.gcx
    if (!g.path) return { kind: 'none', text: `not on the PATH (optional: ${PUSH_ONLY})` }
    if (g.tmpFailed) return { kind: 'unknown', text: 'on the PATH, not asked: no folder for its state, as the gcx config line says' }
    const v = /^gcx version (\S+)/.exec(firstLine(g.version.stdout))?.[1]
    if (ended(g.version) && v) return { kind: 'ok', text: `${v} on the PATH` }
    return { kind: 'unknown', text: `on the PATH, no version: ${ended(g.version) ? 'its answer is not one' : whyNot(g.version, g.ms)}` }
  },

  'gcx config'(f) {
    const c = f.gcxConfig
    if (!f.gcx.path) return { kind: 'nogcx', text: NOGCX }
    const note = c.workdir ? ['a .gcx.yaml in the working folder: gcx reads it when run from there'] : []
    if (!c.layers.length) return { kind: 'none', text: [`none (optional: ${PUSH_ONLY})`, ...note].join('; ') }
    if (c.tmpFailed) return { kind: 'unknown', text: [`a folder for gcx's state could not be made under ${tilde(c.tmpFailed.under, f.home)} (${c.tmpFailed.code}): no gcx config command run`, ...note].join('; ') }
    const name = { explicit: 'GCX_CONFIG\'s file', local: '.gcx.yaml in this folder', user: 'the user file', system: 'the system file' }
    // the layers gcx says it reads, else those found by stat
    let types = c.layers.map(l => l.type)
    if (c.paths && ended(c.paths)) {
      try { const p = JSON.parse(c.paths.stdout); if (Array.isArray(p) && p.length) types = p.map(l => l.type) } catch {}
    }
    const out = [[...new Set(types)].map(t => name[t] ?? t).join(' and ')]
    const fixes = []
    // the files that may hold a token are yours alone
    for (const l of c.layers.filter(x => x.type !== 'system')) {
      if (l.mode & 0o077) {
        out.push(`${name[l.type]} is mode ${l.mode.toString(8)}: chmod 600 ${shellPath(tilde(l.file, f.home))}`)
        fixes.push('mode')
      }
    }
    if (!fixes.length) out[0] += `, mode ${(c.layers.find(x => x.type !== 'system') ?? c.layers[0]).mode.toString(8)}`
    // a user file gcx does not read may still hold an old token: its mode is named when others can read it
    for (const l of c.ignored ?? []) {
      const shown = tilde(l.file, f.home)
      if (l.mode & 0o044) {
        out.push(`another user file, ${shown}, which gcx does not read, is mode ${l.mode.toString(8)} and can be read by others: chmod 600 ${shellPath(shown)}, or delete it`)
        fixes.push('mode')
      } else out.push(`another user file, ${shown}, which gcx does not read`)
    }
    if (c.layers.some(l => l.type === 'local')) {
      out.push('a .gcx.yaml in this folder overrides the user file for gcx run from here (cloud push never reads it)')
      fixes.push('local')
    }
    if (c.mac) return { kind: fixes[0] ?? 'mac', text: [...out, 'telemetry and the token not checked on macOS', ...note].join('; ') }
    const view = viewOf(c)
    if (!view) {
      return { kind: fixes[0] ?? 'unknown', text: [...out, `gcx config view gave nothing: ${ended(c.view) ? 'its answer is not JSON' : whyNot(c.view, c.ms)}`, ...note].join('; ') }
    }
    // gcx 1.9.1, which the lines below name: its config commands look up stats.grafana.org, and
    // GCX_TELEMETRY=disabled, DO_NOT_TRACK=1, or the key in the user file or in a .gcx.yaml where gcx
    // runs, stops that; the key in a file given by --config does not
    if (f.gcxEnv.telemetry === 'disabled') out.push('telemetry disabled by GCX_TELEMETRY')
    else if (f.gcxEnv.dnt === '1') out.push('telemetry disabled by DO_NOT_TRACK')
    else if (f.gcxEnv.config) {
      out.push('GCX_CONFIG is set: gcx reads that file alone; with gcx 1.9.1 the telemetry key in a file given by --config did not stop its lookup of stats.grafana.org, and GCX_TELEMETRY=disabled or DO_NOT_TRACK=1 does')
      fixes.push('telemetry')
    } else if (view.diagnostics?.telemetry === 'disabled') out.push('telemetry disabled')
    else {
      out.push('telemetry on: gcx 1.9.1 looks up stats.grafana.org at its config commands; GCX_TELEMETRY=disabled, DO_NOT_TRACK=1, or diagnostics: telemetry: disabled in the user file (or in a .gcx.yaml where gcx runs) stops it')
      fixes.push('telemetry')
    }
    const keychain = view.credentials?.keychain
    out.push(keychain === 'off' || keychain === false ? 'keychain off' : keychain === undefined ? 'keychain not set' : 'keychain on')
    // how the current context signs in, as cloud push reads it: its auth-method first, then a field
    // gcx keeps for that way that is not empty; a value is never read further
    const ctx = view.contexts?.[view['current-context']]
    const entry = view.stacks?.[ctx?.stack]?.grafana
    const filled = v => typeof v === 'string' && v !== ''
    const method = String(entry?.['auth-method'] ?? '').trim().toLowerCase()
    if (method === 'oauth' || filled(entry?.['oauth-token']) || filled(entry?.['oauth-refresh-token'])) out.push('the current context is signed in through the browser, as you')
    else out.push(method === 'token' || filled(entry?.token) ? 'the current context has a token' : 'the current context has no token')
    // a config path that failed says why, once every name it could hold is known
    if (c.paths && !ended(c.paths)) out.push(`gcx config path gave nothing: ${whyNot(c.paths, c.ms)}${firstLine(c.paths.stderr) ? ` (${firstLine(c.paths.stderr).slice(0, 120)})` : ''}`)
    return { kind: fixes[0] ?? 'ok', text: [...out, ...note].join('; ') }
  },

  'gcx env'(f) {
    const e = f.gcxEnv
    const gcx = Boolean(f.gcx.path)
    if (!e.set.length) return gcx ? { kind: 'clear', text: 'GCX_CONFIG, GCX_CONTEXT and gcx\'s GRAFANA_ overrides not set' } : { kind: 'nogcx', text: NOGCX }
    // the first set names the kind; with gcx on the PATH each is to fix, as cloud push, cloud learn
    // and cloud files refuse while one is set, and their own line says why
    const first = e.set[0]
    const kind = { GCX_CONFIG: 'config', GCX_CONTEXT: 'context', GRAFANA_SERVER: 'server', GRAFANA_TOKEN: 'token' }[first] ?? 'override'
    const parts = [refusedHere(e.refusal, e.set.length)]
    // what gcx 1.9.1 does with GRAFANA_SERVER, alone and with GRAFANA_TOKEN
    if (e.set.includes('GRAFANA_SERVER')) {
      parts.push(e.set.includes('GRAFANA_TOKEN')
        ? 'with GRAFANA_TOKEN too, gcx 1.9.1 pushes to GRAFANA_SERVER\'s address with that token'
        : 'gcx 1.9.1 refuses your context\'s token for GRAFANA_SERVER\'s address')
    }
    return { kind, fix: gcx, text: parts.join('; ') }
  },

  cloud(f) {
    if (!f.gcx.path) return { kind: 'nogcx', text: NOGCX }
    const files = f.cloud.files
    // none: the command that pushes the dashboards and keeps a target file, for the person to run;
    // doctor never runs it
    if (!files.length) return { kind: 'none', text: 'none: node scripts/grafana.mjs cloud push pushes the dashboards and keeps a target file, once for each Cloud stack, from any one machine (optional)' }
    // what others can do with them, each kind found named with how many files its mode gives it to
    const open = files.filter(x => x.mode & 0o077)
    if (open.length) {
      const count = k => open.filter(x => othersCan(x.mode) === k).length
      const said = OTHERS_CAN.filter(count).map((k, i) => `${i ? count(k) : plural(count(k), 'target file')} ${k}`)
      return { kind: 'mode', text: `${said.join(', ')}: chmod 600 ${shellPath(tilde(f.cloud.dir, f.home))}/*` }
    }
    return { kind: 'some', text: `${plural(files.length, 'target file')}, kept by cloud push or cloud learn` }
  },
}

// The cloud commands' refusal (gcxVariableRefusal's line) as doctor says it: the variables named,
// that cloud push, cloud learn and cloud files refuse while they are set, and what unsetting them
// gives: push's gcx child gets none of them, so it reads what learn and the gcx line read.
function refusedHere(line, n) {
  const m = /^(.+) set: (unset (?:it|them) \(unset [^)]*\)) and run this again, so (.+); nothing written$/.exec(line ?? '')
  if (!m) return line
  const so = m[3].replace('cloud learn and the gcx line cloud files prints both read', 'cloud push, cloud learn and the gcx line cloud files prints all read')
  return `${m[1]} set: cloud push, cloud learn and cloud files refuse while ${n > 1 ? 'they are' : 'it is'}; ${m[2]}, so ${so}`
}

// One line's judgment: { label, text, fix, kind }. `fix` is the line's own when it says, else
// whether its kind is one to fix.
export function judgeLine(label, facts) {
  const r = JUDGE[label](facts)
  return { label, kind: r.kind, text: r.text, fix: r.fix ?? FIXES[label].includes(r.kind) }
}
export const judge = facts => LINES.map(label => judgeLine(label, facts))

// The summary: `nothing to fix`, or how many lines are to fix and their labels.
export const summary = lines => {
  const fix = lines.filter(l => l.fix).map(l => l.label)
  return fix.length ? `${fix.length} to fix: ${fix.join(', ')}` : 'nothing to fix'
}

// The whole run: the first line, each line as soon as it and those before it are known, then the
// summary. Gives the exit code: 1 when any line is to fix.
export async function doctor(io) {
  const facts = gather(io)
  facts.now = Date.now()
  io.print(`skyggn doctor: ${facts.version ?? '?'} in ${tilde(io.root, io.home)}`)
  const lines = []
  for (const label of LINES) {
    for (const k of NEEDS[label] ?? []) facts[k] = await facts[k]
    const line = judgeLine(label, facts)
    lines.push(line)
    io.print(scrub(`${pad(label)}${line.text}`, secretsOf(facts)))
  }
  io.print(summary(lines))
  return lines.some(l => l.fix) ? 1 : 0
}

// The io of a real run: this process, its environment, and the children's limits. Both variables are
// for tests: SKYGGN_DOCTOR_WAIT_MS shortens every child's limit, and SKYGGN_DOCTOR_WAIT_MS_<KEY>
// (a key of WAITS in capitals, as SKYGGN_DOCTOR_WAIT_MS_STATUS) shortens that child's alone and wins
// over the first for it, so a test can give one child a short limit and the rest a long one.
export function ioOf(env = process.env) {
  const capOf = k => [env[`SKYGGN_DOCTOR_WAIT_MS_${k.toUpperCase()}`], env.SKYGGN_DOCTOR_WAIT_MS].map(Number).find(n => n > 0)
  const waits = Object.fromEntries(Object.entries(WAITS).map(([k, ms]) => [k, Math.min(ms, capOf(k) ?? ms)]))
  return {
    env, platform: process.platform, arch: process.arch, release: release(), node: process.versions.node, cwd: process.cwd(), root: ROOT,
    home: homedir(), uid: process.getuid?.(), fs: realFs, run, readStatus: null, waits, print: line => console.log(line),
  }
}

export async function doctorCmd(words, flags) {
  const given = Object.keys(flags ?? {}).filter(k => flags[k] !== undefined)
  if (given.length) throw new Error('doctor takes no flags')
  if (words.length) throw new Error(`unexpected ${words.map(hideSecrets).join(' ')}`)
  // a Ctrl-C ends every child doctor waits on, and removes gcx's temporary folder, before it stops
  // and once it stops, no line of what it was doing prints after its stop line
  let stopped = false
  const off = stopOnSignals(signal => `doctor stopped (${signal}): what it waited on is ended, and it changed nothing`, {
    print: line => { console.log(line); stopped = true },
  })
  try {
    const code = await doctor({ ...ioOf(), print: line => { if (!stopped) console.log(line) } })
    if (code) process.exitCode = code
  } finally {
    off()
  }
}
