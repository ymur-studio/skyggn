// The optional Grafana stack: what it runs, on which ports, where its files go, how its configs
// are filled in, and how the person's settings file is edited. The parts with no process or
// network in them, so the specs can test them directly.
import { createHash } from 'node:crypto'
import { createReadStream, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join, normalize, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

// Whether a variable counts as set: a string that is not empty. The one test of it for every
// variable doctor, cleanGcxEnv and the cloud commands read (grafana-cloud.mjs gives it too): an
// empty one is unset.
export const isSet = (env, name) => typeof env?.[name] === 'string' && env[name] !== ''

// The native stack's pinned builds, one entry a system it runs on, keyed `<platform>-<arch>` as Node
// names them (process.platform, process.arch). Each holds the five programs, in the order they are
// started, and Grafana Alloy: the archive (`url`), its size and the sum its release publishes, and the
// program inside what is unpacked (`bin`). `strip` drops the archive's top folder. A program's folder
// in the cache (`id`) is the same on every system. Another system is another entry: every gate asks
// runsNatively, and every figure and name comes from here.
const GH = 'https://github.com'
export const ALLOY_ID = 'alloy-1.22.1'
const builds = (os, cpu, pins) => {
  const of = (service, id, strip, bin, url) => ({ service, id, strip, bin, size: pins[id][0], url, sha256: pins[id][1] })
  return {
    programs: [
      of('prometheus', 'prometheus-3.16.0', 1, 'prometheus', `${GH}/prometheus/prometheus/releases/download/v3.16.0/prometheus-3.16.0.${os}-${cpu}.tar.gz`),
      of('loki', 'loki-3.7.11', 0, `loki-${os}-${cpu}`, `${GH}/grafana/loki/releases/download/v3.7.11/loki-${os}-${cpu}.zip`),
      of('tempo', 'tempo-3.1.2', 0, 'tempo', `${GH}/grafana/tempo/releases/download/v3.1.2/tempo_3.1.2_${os}_${cpu}.tar.gz`),
      // OpenTelemetry's standard build: the one with the transform processor that holds identity back
      of('otelcol', 'otelcol-0.165.0', 0, 'otelcol', `${GH}/open-telemetry/opentelemetry-collector-releases/releases/download/v0.165.0/otelcol_0.165.0_${os}_${cpu}.tar.gz`),
      of('grafana', 'grafana-13.3.4', 1, 'bin/grafana', `https://dl.grafana.com/oss/release/grafana-13.3.4.${os}-${cpu}.tar.gz`),
    ],
    // in the plain collector's place when asked for: never among the programs, so the services, the
    // plain downloads and every plain sum stay as they are. One zip, one program.
    alloy: of('otelcol', ALLOY_ID, 0, `alloy-${os}-${cpu}`, `${GH}/grafana/alloy/releases/download/v1.22.1/alloy-${os}-${cpu}.zip`),
  }
}
export const SYSTEMS = {
  'linux-x64': builds('linux', 'amd64', {
    'prometheus-3.16.0': [113671675, '68727009472a2c02e1ff7f062fd5b3e637285bffc8fc2d340c76fb449d6e0f34'],
    'loki-3.7.11': [48290618, '85063c20203a7c1f24c2eaab3b057ae088a849118a1ee7828351785ce195af79'],
    'tempo-3.1.2': [73062992, '93a1ee385673eb9b9bfc1a02c7ca63493364b68f17418fb428a701f43b504b2b'],
    'otelcol-0.165.0': [47698347, '78570dd4bd6570bc41eb327869ef913bbf91b87dd8170ebebbf43bec71f6370d'],
    'grafana-13.3.4': [494213123, '1672fdcf07c0119f8878717395d72093b5bfb855cd421c8dbac984c9593a8ec9'],
    'alloy-1.22.1': [180540095, 'e4217fa90d5030aa2a1d4ea2b4300b0a4b54f9a11f5e81f2c83e6f1c80376e57'],
  }),
  'linux-arm64': builds('linux', 'arm64', {
    'prometheus-3.16.0': [103819916, 'fd8571b8162f4020232d886f17340bcf92e1722985ae3b4c1d096157826c0fbe'],
    'loki-3.7.11': [42566280, 'd298898ecc1452337db75a5eef71250a541d1d18b8277730ce5987920ec8d1e3'],
    'tempo-3.1.2': [63685555, 'f9576b8b72d9a6eb758bd68a671a28eaeee561343bb4ac7e4405e36df84029a7'],
    'otelcol-0.165.0': [42348046, 'e59c320b90885610e346f3f82d2ceca55c5c30ede1549fd14cce577d175901cd'],
    'grafana-13.3.4': [459506643, '043a933eab36788179f1a020ce33894c854939dc3c08df0f2349accffd0af219'],
    'alloy-1.22.1': [163378957, '9a04e335264053da88349aa0329b0717a6b3e8f52118b417359e6830ef8c5528'],
  }),
  // a Mac with Apple silicon
  'darwin-arm64': builds('darwin', 'arm64', {
    'prometheus-3.16.0': [111599006, 'f7c71b553316f822bdd860a3ea527ebefb2f8e944e5b7dfd419ae2653cf3ba01'],
    'loki-3.7.11': [44670969, '2d5330e71528e27b05e455f1436692f1619cffd5e66945c02c8c4a6c2e9b7c41'],
    'tempo-3.1.2': [66981150, '71b902784f5e711c70bdf125677c7117298f9b3be0c778342a456343528e242f'],
    'otelcol-0.165.0': [45066044, '1d68c0f41011a571199cd9489b04dd554e12091cacba862803a5c8ef0004d32a'],
    'grafana-13.3.4': [480973103, '9be57a06746c0b73ada374c096667ee26844a7c5fc948a49bf9663aeac93e383'],
    'alloy-1.22.1': [97562891, 'd5fd7e96b2968e241aa8b8aefa57ecac6b29c976f1f6f6beff03859358c34bec'],
  }),
}
// Where the native stack runs, as the lines say it: every system SYSTEMS holds.
export const NATIVE_ON = 'Linux (x86_64 or arm64) and macOS (Apple silicon)'

// A system's key in SYSTEMS, from anything with a platform and an arch (process, or doctor's and
// setup's facts); HERE is this process's.
export const systemOf = ({ platform, arch }) => `${platform}-${arch}`
export const HERE = systemOf(process)
// Whether the native stack, and Alloy alone, runs on that system: the one test every gate asks.
export const runsNatively = here => Object.hasOwn(SYSTEMS, systemOf(here))
// An Intel build of Node on a Mac with Apple silicon runs translated, and says x64: asked on
// darwin-x64 alone, where `/usr/sbin/sysctl -in sysctl.proc_translated` prints 1 for it (anything
// else is an Intel Mac). It runs as an Intel Mac does but beside the native stack (intelRefusal), and
// the one line doctor, setup, --native and a bare start say then is INTEL_NODE.
export const TRANSLATED = ['/usr/sbin/sysctl', ['-in', 'sysctl.proc_translated']]
export const asksTranslated = ({ platform, arch }) => platform === 'darwin' && arch === 'x64'
export const translatedSays = out => String(out ?? '').trim() === '1'
export const INTEL_NODE = 'this Node is built for Intel, and the arm64 one runs the stack natively (nodejs.org)'
// What such a Node cannot run itself, `what` (up, --native, this), said in one line.
export const intelNeeds = what => `${INTEL_NODE}: ${what} needs that one`
// Such a Node where Docker cannot run the stack either: the arm64 Node first, then Docker's fix, in one
// line. `why`, dockerVerdict's few words; `fix`, dockerFix's; `run`, the command's own name for itself.
export const intelNoDocker = (why, fix, run = 'this') => `this Node is built for Intel, and ${why}: run ${run} with the arm64 Node (nodejs.org), which runs the stack natively, or ${fix}, then run ${run} again`
// Such a Node beside the native stack, which it cannot run: the line a command that would start or
// restart a service stops with, else null. `translated`, as above; `onFile`, a service of the native
// stack on file that is not gone; `starts`, the command would start the stack from nothing; `docker`,
// --docker typed; `saved`, the way the config file remembers; `nativeData`, nativeDataIn's answer. A
// service on file stops it whatever the flags. With none, a native way remembered, or native data with
// no way remembered, stops a command that would start the stack, unless --docker is typed: nothing is
// started or saved. A Docker way remembered goes on, as the arm64 Node's start would. Else it goes on
// as on an Intel Mac.
export function intelRefusal({ translated, onFile, starts = true, docker, saved, nativeData }) {
  if (!translated) return null
  const line = `${INTEL_NODE}: the stack here runs natively; run this with the arm64 Node`
  if (onFile) return line
  if (starts && !docker && (saved === 'native' || (saved === undefined && nativeData))) return `${line}, or start --docker for another stack, under Docker`
  return null
}
// A system's five programs (none where the native stack does not run), and its Alloy.
export const versionsOf = (system = HERE) => SYSTEMS[system]?.programs ?? []
export const alloyOf = (system = HERE) => SYSTEMS[system]?.alloy
// Whether a program's path is Alloy's, by any system's name for it: what runs is named by the program on
// file, never by this Node's system (an Intel Node on Apple silicon has none of its own).
export const isAlloy = exe => Object.values(SYSTEMS).some(s => String(exe).endsWith(`/${s.alloy.bin}`))

// Started in this order; Grafana last, so its datasources answer when it first asks.
export const SERVICES = ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana']

// What a first start downloads on a system, in bytes: the native stack's five programs, and Alloy's
// more when it forwards (undefined where the native stack does not run). Under Docker, what the
// images take on disk once pulled, each image's size as Docker gives it (not what a pull downloads):
// the five services' images, and Alloy's more when it forwards. Every figure a person reads of these
// comes from here.
export const downloadOf = (system = HERE) => ({
  native: SYSTEMS[system]?.programs.reduce((sum, v) => sum + v.size, 0),
  alloy: alloyOf(system)?.size,
  images: 3063591342,
  alloyImage: 976094974,
})
// A download in whole megabytes (777) or, from a gigabyte, in tenths of one (3.1), as the lines say it.
export const mb = n => Math.round(n / 1e6)
export const gb = n => (n / 1e9).toFixed(1)

// Builds a service ran before, by their folder and program: never fetched or started, only known
// again in a stack started by an earlier version, so it is still found, stopped and restarted.
export const FORMER = { otelcol: [{ id: 'otelcol-otlp-0.165.0', bin: 'otelcol-otlp' }] }

// The build a service runs on a system: Alloy for the collector when `collector` is 'alloy', else the
// pinned one; undefined where the native stack does not run.
export const build = (service, collector, system = HERE) => (service === 'otelcol' && collector === 'alloy' ? alloyOf(system) : versionsOf(system).find(v => v.service === service))

// An archive's name in the cache: the release's own, with the build's id in front where that names no
// version (Loki's, Alloy's), so an older one kept there is never taken for this one.
export const archiveName = v => {
  const name = v.url.slice(v.url.lastIndexOf('/') + 1)
  return name.includes(v.id.slice(v.id.indexOf('-') + 1)) ? name : `${v.id}-${name}`
}

// Every port the stack listens on but Alloy's own (ALLOY_PORT), each with the variable that moves it alone.
export const PORTS = [
  { key: 'grafana', service: 'grafana', base: 3000, env: 'SKYGGN_GRAFANA_PORT' },
  { key: 'otlpGrpc', service: 'otelcol', base: 4317, env: 'SKYGGN_GRAFANA_OTLP_GRPC_PORT' },
  { key: 'otlpHttp', service: 'otelcol', base: 4318, env: 'SKYGGN_GRAFANA_OTLP_HTTP_PORT' },
  { key: 'prometheus', service: 'prometheus', base: 9090, env: 'SKYGGN_GRAFANA_PROMETHEUS_PORT' },
  { key: 'loki', service: 'loki', base: 3100, env: 'SKYGGN_GRAFANA_LOKI_PORT' },
  { key: 'lokiGrpc', service: 'loki', base: 9096, env: 'SKYGGN_GRAFANA_LOKI_GRPC_PORT' },
  { key: 'tempo', service: 'tempo', base: 3200, env: 'SKYGGN_GRAFANA_TEMPO_PORT' },
  // Tempo's own default, 9095, is Loki's too
  { key: 'tempoGrpc', service: 'tempo', base: 9097, env: 'SKYGGN_GRAFANA_TEMPO_GRPC_PORT' },
  { key: 'tempoOtlp', service: 'tempo', base: 4417, env: 'SKYGGN_GRAFANA_TEMPO_OTLP_PORT' },
  { key: 'tempoMemberlist', service: 'tempo', base: 7946, env: 'SKYGGN_GRAFANA_TEMPO_MEMBERLIST_PORT' },
]

function whole(text, name, min, max) {
  if (!/^\d+$/.test(String(text).trim())) throw new Error(`${name} must be a whole number, not "${hideSecrets(String(text))}"`)
  const n = Number(text)
  if (n < min || n > max) throw new Error(`${name} must be between ${min} and ${max}, not ${n}`)
  return n
}

// The port of each key: its base plus SKYGGN_GRAFANA_OFFSET, or the port its own variable names.
export function ports(env = process.env) {
  const offset = env.SKYGGN_GRAFANA_OFFSET ? whole(env.SKYGGN_GRAFANA_OFFSET, 'SKYGGN_GRAFANA_OFFSET', 0, 60000) : 0
  const out = {}
  for (const p of PORTS) {
    const port = env[p.env] ? whole(env[p.env], p.env, 1, 65535) : p.base + offset
    if (port > 65535) throw new Error(`SKYGGN_GRAFANA_OFFSET ${offset} puts ${p.service} past port 65535`)
    const twin = Object.entries(out).find(([, q]) => q === port)
    if (twin) throw new Error(`port ${port} is given to both ${twin[0]} and ${p.key}`)
    out[p.key] = port
  }
  return out
}

// What to change in `env` so it gives the ports the stack runs on: `{ set: {VAR: value}, unset:
// [VAR] }`, the offset most of those ports share and a variable for each port it does not
// explain. Only what differs from `env` is named.
export function startedWith(running, env = process.env) {
  const known = PORTS.filter(p => running[p.key] !== undefined)
  const count = new Map()
  for (const p of known) {
    const k = running[p.key] - p.base
    if (k >= 0 && k <= 60000) count.set(k, (count.get(k) ?? 0) + 1)
  }
  const offset = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0
  const set = {}
  const unset = []
  const want = (name, value) => {
    const now = env[name] ? String(env[name]).trim() : ''
    // an offset of 0 is already what an unset one gives
    if (value === '' && now && !(name === 'SKYGGN_GRAFANA_OFFSET' && Number(now) === 0)) unset.push(name)
    else if (value !== '' && Number(now) !== Number(value)) set[name] = value
  }
  want('SKYGGN_GRAFANA_OFFSET', offset ? String(offset) : '')
  for (const p of known) want(p.env, running[p.key] === p.base + offset ? '' : String(running[p.key]))
  return { set, unset }
}

// When the stack runs on other ports than the environment now gives, the one line that says
// so: both sets, and what to do. Null when they agree. `running` is what `up` wrote down.
export function portClash(running, wanted, env = process.env) {
  const moved = PORTS.filter(p => running[p.key] !== undefined && running[p.key] !== wanted[p.key])
  if (!moved.length) return null
  const list = ps => moved.map(p => `${p.key} ${ps[p.key]}`).join(', ')
  const { set, unset } = startedWith(running, env)
  const fix = [Object.entries(set).map(([k, v]) => `${k}=${v}`).join(' '), unset.length ? `${unset.join(', ')} unset` : '']
    .filter(Boolean).join(', and ')
  return `the stack runs on ${list(running)}, but the environment gives ${list(wanted)}: ` +
    `node scripts/grafana.mjs down first, or run with ${fix}`
}

// How long the stores keep data when nothing says otherwise.
export const KEEP_DAYS = 7

// The roles Grafana gives a visitor with no login. Editor is the least that keeps the dashboards,
// Explore and the trace links working; Admin can add datasources and users, so it is only ever
// asked for. No role can add a plugin: grafana.ini turns plugin_admin_enabled off.
export const ROLES = ['Viewer', 'Editor', 'Admin']
export const ANONYMOUS_ROLE = 'Editor'

// SKYGGN_GRAFANA_ANONYMOUS_ROLE checked, in Grafana's own spelling.
export function anonymousRole(env = process.env) {
  const text = String(env.SKYGGN_GRAFANA_ANONYMOUS_ROLE ?? '').trim()
  if (!text) return ANONYMOUS_ROLE
  const role = ROLES.find(r => r.toLowerCase() === text.toLowerCase())
  if (!role) throw new Error(`SKYGGN_GRAFANA_ANONYMOUS_ROLE must be ${ROLES.join(', ').replace(/, (\w+)$/, ' or $1')}, not "${hideSecrets(text)}"`)
  return role
}

// Where everything goes, from the environment. `retentionDays` is the environment's or the
// default: `keepDays` weighs it against the flag and the config file.
export function config(env = process.env, home = homedir()) {
  return {
    cache: env.SKYGGN_GRAFANA_CACHE || join(home, '.cache', 'skyggn', 'grafana'),
    data: env.SKYGGN_GRAFANA_DATA || join(home, '.local', 'share', 'skyggn', 'grafana'),
    settings: env.SKYGGN_GRAFANA_SETTINGS || join(home, '.claude', 'settings.json'),
    configFile: env.SKYGGN_GRAFANA_CONFIG || join(env.XDG_CONFIG_HOME || join(home, '.config'), 'skyggn', 'grafana.json'),
    retentionDays: env.SKYGGN_GRAFANA_RETENTION_DAYS ? whole(env.SKYGGN_GRAFANA_RETENTION_DAYS, 'SKYGGN_GRAFANA_RETENTION_DAYS', 1, 3650) : KEEP_DAYS,
    anonymousRole: anonymousRole(env),
    ports: ports(env),
  }
}

// --- how long the stores keep data ---

// `--keep`'s value as a number of days, or a line that says what it must be.
export function keepFlag(text) {
  if (text === undefined || String(text).trim() === '') throw new Error('--keep needs a number of days, such as --keep 30')
  if (!/^\d+$/.test(String(text).trim()) || Number(text) < 1 || Number(text) > 3650) throw new Error(`--keep takes a whole number of days from 1 to 3650, not "${hideSecrets(String(text))}"`)
  return Number(text)
}

// The contract of this checkout, read once when first asked for: the groups a saved list is held to.
let OWN_CONTRACT
const ownContract = () => (OWN_CONTRACT ??= readContract(join(dirname(fileURLToPath(import.meta.url)), '..', '..')))

// The one line a saved forward.share that is not a list of groups stops a command with; its value is
// never printed, and no value gets a line of its own.
export const unreadShare = file => `${file}: forward.share is not a list of groups: share <groups> picks what goes`
// The stores off with the empty list: share <groups> writes a list over it, as over one it cannot read.
export const emptyAlone = file => `${file}: "stores": "off" needs something to send, and forward.share is empty: share <groups> picks it, or take "stores" out`

// The two ways start runs the stack, as the config file remembers the last one.
export const WAYS = ['native', 'docker']

// The config file's contents: an object, its `keepDays` checked, `forward.share` a list of the
// contract's groups in its order. Throws one line naming the file.
export function readSaved(text, file, contract = ownContract()) {
  if (!text.trim()) return {}
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${file} is not valid JSON: fix it or delete it`)
  }
  if (!isObject(data)) throw new Error(`${file} does not hold a JSON object: fix it or delete it`)
  const k = data.keepDays
  if (k !== undefined && !(Number.isInteger(k) && k >= 1 && k <= 3650)) {
    throw new Error(`${file}: keepDays must be a whole number of days from 1 to 3650, not ${JSON.stringify(hideSecrets(k))}`)
  }
  if (data.identity !== undefined && data.identity !== 'keep') {
    throw new Error(`${file}: identity must be "keep" or left out, not ${JSON.stringify(hideSecrets(data.identity))}`)
  }
  if (data.machine !== undefined && data.machine !== 'off') {
    throw new Error(`${file}: machine must be "off" or left out, not ${JSON.stringify(hideSecrets(data.machine))}`)
  }
  if (data.gpu !== undefined && data.gpu !== 'on') {
    throw new Error(`${file}: gpu must be "on" or left out, not ${JSON.stringify(hideSecrets(data.gpu))}`)
  }
  if (data.way !== undefined && !WAYS.includes(data.way)) {
    throw new Error(`${file}: way must be "native" or "docker" or left out, not ${JSON.stringify(hideSecrets(data.way))}`)
  }
  if (data.collector !== undefined && data.collector !== 'alloy') {
    throw new Error(`${file}: collector must be "alloy" or left out, not ${JSON.stringify(hideSecrets(data.collector))}`)
  }
  const f = data.forward
  if (f !== undefined) {
    const bad = !isObject(f) || typeof f.url !== 'string' || typeof f.user !== 'string' || !f.user.trim() || typeof f.tokenFile !== 'string' || !isAbsolute(f.tokenFile) ||
      toRefusal(f.url, f.tokenFile) !== null || userRefusal(f.user, f.tokenFile) !== null
    if (bad) throw new Error(`${file}: forward must hold an https url with no secret in it, a user and the token file's full path: fix it or delete it`)
    if (data.collector !== 'alloy') throw new Error(`${file}: forward needs "collector": "alloy": fix it or delete it`)
    // a name exactly as the contract writes it, each once, no need left out: the value is never printed
    if (f.share !== undefined && listRefusal(contract, f.share) !== null) throw new Error(unreadShare(file))
    // a hand edit may hold anything: the value is never printed
    if (f.label !== undefined && (typeof f.label !== 'string' || labelRefusal(f.label) !== null)) throw new Error(`${file}: forward's label must be ${LABEL_RULE}: fix it or delete it`)
    // one remote however its address is spelled: what is compared and summed is the normal form; no
    // saved list is the empty list
    data.forward = { ...f, url: normalUrl(f.url), share: normalList(contract, f.share ?? []) }
  }
  // the stores off: Alloy alone sends to the remote, so it needs one, and something to send it
  if (data.stores !== undefined && data.stores !== 'off') {
    throw new Error(`${file}: stores must be "off" or left out, not ${JSON.stringify(hideSecrets(data.stores))}`)
  }
  if (data.stores === 'off' && !data.forward) throw new Error(`${file}: "stores": "off" sends to a remote alone, and no forward is saved: take "stores" out, or fix it`)
  if (data.stores === 'off' && !data.forward.share.length) throw new Error(emptyAlone(file))
  return data
}

// How many days the stores keep, and what said so: the flag, then the environment, then the
// config file, then the default.
export function keepDays({ flag, env = process.env, saved = {} } = {}) {
  if (flag !== undefined) return { days: flag, from: 'flag' }
  if (env.SKYGGN_GRAFANA_RETENTION_DAYS) return { days: whole(env.SKYGGN_GRAFANA_RETENTION_DAYS, 'SKYGGN_GRAFANA_RETENTION_DAYS', 1, 3650), from: 'env' }
  if (saved.keepDays !== undefined) return { days: saved.keepDays, from: 'file' }
  return { days: KEEP_DAYS, from: 'default' }
}

// The config file with `keepDays` set, every other key kept.
export function savedText(text, days, file) {
  return savedWith(text, { keepDays: days }, file)
}

// The config file with each key of `patch` set, or taken out where its value is undefined; every
// other key kept.
export function savedWith(text, patch, file, contract = ownContract()) {
  const data = { ...readSaved(text, file, contract) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete data[key]
    else data[key] = value
  }
  // a list is written in the contract's order, whatever order it was typed in
  if (data.forward?.share) data.forward = { ...data.forward, share: normalList(contract, data.forward.share) }
  return `${JSON.stringify(data, null, 2)}\n`
}

// A duration as the stores print it, in days: Prometheus and Loki write `12w6d` or `1w`, Tempo
// `168h0m0s`. Null when it is not one.
export function durationDays(text) {
  const s = String(text ?? '').trim()
  if (!/^(\d+(\.\d+)?(y|w|d|h|ms|m|s|us|µs|ns))+$/.test(s)) return null
  const unit = { y: 365 * 86400, w: 7 * 86400, d: 86400, h: 3600, m: 60, s: 1, ms: 1e-3, us: 1e-6, µs: 1e-6, ns: 1e-9 }
  let secs = 0
  for (const [, n, , u] of s.matchAll(/(\d+(\.\d+)?)(y|w|d|h|ms|m|s|us|µs|ns)/g)) secs += Number(n) * unit[u]
  return Math.round((secs / 86400) * 1000) / 1000
}

// What each store keeps, read off what it says of itself: Prometheus's flags (its answer's
// `data`), Loki's /config and Tempo's /status/config (YAML text). Null for what cannot be read.
export function keptBy({ flags, loki, tempo } = {}) {
  const section = (yaml, name) => (new RegExp(`^${name}:\\n((?:[ \\t].*\\n?|\\n)*)`, 'm').exec(yaml ?? '')?.[1] ?? '')
  const value = (yaml, key) => new RegExp(`^\\s*${key}: *(\\S+)`, 'm').exec(yaml)?.[1]
  return {
    prometheus: durationDays(flags?.['storage.tsdb.retention.time']),
    loki: durationDays(value(section(loki, 'limits_config'), 'retention_period')),
    tempo: durationDays(value(section(tempo, 'backend_worker'), 'block_retention')),
  }
}

// "7 days", "1 day".
export const daysText = n => `${n} ${n === 1 ? 'day' : 'days'}`

// The values the config templates name. The same names are set by docker-compose.yml.
export function templateVars(cfg, root) {
  const p = cfg.ports
  return {
    SKYGGN_GRAFANA_BIND: '127.0.0.1',
    SKYGGN_GRAFANA_DATA: cfg.data,
    SKYGGN_GRAFANA_DASHBOARDS: join(root, 'grafana', 'dashboards'),
    SKYGGN_GRAFANA_RETENTION: `${cfg.retentionDays * 24}h`,
    SKYGGN_GRAFANA_PROMETHEUS_HOST: '127.0.0.1',
    SKYGGN_GRAFANA_LOKI_HOST: '127.0.0.1',
    SKYGGN_GRAFANA_TEMPO_HOST: '127.0.0.1',
    SKYGGN_GRAFANA_ANONYMOUS_ROLE: cfg.anonymousRole ?? ANONYMOUS_ROLE,
    SKYGGN_GRAFANA_IDENTITY: identityOf(cfg),
    ...Object.fromEntries(PORTS.map(q => [q.env, String(p[q.key])])),
  }
}

// --- the machine's own figures, and the graphics card's ---

// The machine's memory, swap, load and CPU use, every 30 s into Prometheus beside the rest: on unless
// asked off (start --machine off, saved as "machine": "off"). The plain collector reads them with its
// host_metrics receiver from grafana/conf/otelcol-machine.yaml, handed to it as a second config only
// while on; Alloy with its unix exporter, which reads SKYGGN_GRAFANA_MACHINE. Nothing per process,
// no host name or machine id (no resource detection), and the door's identity step in front of them.
export const machineOf = cfg => (cfg?.machine === 'off' ? 'off' : 'on')
// The graphics card's use, memory, temperature and power, every 30 s: off unless asked for (start
// --gpu on, saved as "gpu": "on"). A poller of skyggn's own (scripts/grafana-gpu.mjs) reads
// nvidia-smi and sends what it says to the collector's own port, on both paths.
export const gpuOf = cfg => (cfg?.gpu === 'on' ? 'on' : 'off')
// The plain collector's second config, under grafana/conf: the machine's receiver and its pipeline.
export const MACHINE_CONF = 'otelcol-machine.yaml'
// Its third, on macOS alone: the memory's use by state, which is all the collector reads of a Mac's
// memory beside the whole (it has no available figure there). Handed after MACHINE_CONF, only by the
// native stack on macOS while the machine's figures are on: never on Linux, never under Docker.
export const MACHINE_MAC_CONF = 'otelcol-machine-macos.yaml'

// `--machine`'s or `--gpu`'s value, or a line that says what it must be.
export function switchFlag(name, text) {
  const t = String(text ?? '').trim().toLowerCase()
  if (t === 'on' || t === 'off') return t
  return `--${name} takes on or off, not "${hideSecrets(String(text ?? ''))}"`
}

// What the collector's sum adds for the machine's figures: nothing while on (the default), so a sum
// says off only when it is.
export const machineExtra = cfg => (machineOf(cfg) === 'off' ? 'machine=off' : undefined)
// Two parts of a sum's extra text joined, undefined when neither has any.
export const joinExtra = (...parts) => (parts.some(p => p !== undefined) ? parts.filter(p => p !== undefined).join('\0') : undefined)

// --- identity at the door ---

// Identity, as the collector holds it back before any store sees it, in any case: every attribute
// whose key starts user., organization., identity. or enduser. (Claude Code's user.email,
// user.account_uuid, user.account_id, user.id, organization.id; identity. is what Claude Code itself
// counts as identity beside user.; enduser. is OpenTelemetry's own), and the bare and underscore
// names a sender might use instead (user, user_email, organization_id, ...). Never every user_:
// Claude Code's user_prompt and user_prompt_length are a prompt and its length, not identity.
// One rule, written into grafana/conf/otelcol.yaml, grafana/alloy/*.alloy (the door) and the
// remote's identity step (remoteBranch): a spec holds each to IDENTITY_OTTL.
export const IDENTITY_PREFIXES = ['user', 'organization', 'identity', 'enduser']
export const IDENTITY_NAMES = ['user', 'organization', 'enduser', 'user_id', 'user_email', 'user_name', 'user_uuid', 'user_account_uuid', 'user_account_id',
  'organization_id', 'organization_uuid', 'organization_name', 'enduser_id']
const IDENTITY_SOURCE = `^((${IDENTITY_PREFIXES.join('|')})\\.|(${IDENTITY_NAMES.join('|')})$)`
export const IDENTITY_KEYS = new RegExp(IDENTITY_SOURCE, 'i')
// The same rule as an OTTL regular expression (Go's), as it stands between the statement's quotes
// once OTTL has read its escapes.
export const IDENTITY_OTTL = `(?i)${IDENTITY_SOURCE}`
// The same keys as each store names them: Prometheus and Loki turn the dot into an underscore, so
// there any name starting user_, organization_, identity_ or enduser_ counts (wider than the door:
// a sender's own user_prompt would count too, and the contract places user_prompt and
// user_prompt_length on spans alone, which Tempo holds);
// Tempo keeps the dot and reads as the door does (its user_prompt is a prompt, not identity).
const STORED = new RegExp(`^((${IDENTITY_PREFIXES.join('|')})_|(${IDENTITY_PREFIXES.join('|')})$)`, 'i')
export const IDENTITY_STORED = { prometheus: STORED, loki: STORED, tempo: IDENTITY_KEYS }

// Points that differed only by a key that is then deleted (identity at the door and on the remote's
// path) or narrowed away (a key the chosen groups leave out, a tool name masked to mcp or other) are one
// series to the store or the remote that gets them, which keeps the first point of the two and drops
// the other. So right after each such step they are made one: a counter's (a sum's) added together,
// since each counted its own share and the sum is what was counted; a gauge's the largest, since each
// is a reading of one thing at one moment, and adding readings would count it twice (skyggn's
// session point, value 1, stays 1). Only points of one time are made one: aggregate_on_attributes
// keeps points of other times apart, as Alloy 1.22.0 does. The cumulative one keeps the oldest start.
// No record the contract names is a histogram, and nothing makes one alike: none is touched.
export const MERGE_STATEMENTS = [
  'aggregate_on_attributes("sum") where type == METRIC_DATA_TYPE_SUM',
  'aggregate_on_attributes("max") where type == METRIC_DATA_TYPE_GAUGE',
]
// A counter that is a double, as the remote's merges add it. A merge hands its points on in an order
// that changes from one request to the next, and a merge after it adds them in that order: three or
// more doubles can then add up to two values a last bit apart, and a remote reads the lower as the
// counter's reset (Alloy 1.22.0 does so through the door's merge, remote_identity's and
// the groups').
// So on the remote's path, before its first merge (remote_identity's datapoint block, after its
// identity delete), each point of a monotonic double sum goes to the nearest 2^-30: it moves by 2^-31
// at most, and a sum of such points below 8,388,608 is exact in any order (the every-list spec adds
// made-up groups in many orders). An int point reads 0.0 here and stays an int; a gauge, a sum that
// may go down and a point of 1,048,576 or more go as they came. The stores are fed before it.
export const COUNTER_GRID = 'set(value_double, Double(Int(value_double * 1073741824.0 + 0.5)) / 1073741824.0) where metric.type == METRIC_DATA_TYPE_SUM and metric.is_monotonic == true and value_double > 0.0 and value_double < 1048576.0'

// What the stores get of identity: 'keep' only when asked for (start --identity keep, saved as
// "identity": "keep"), else 'drop'. A remote never gets it, whatever this says.
export const identityOf = cfg => (cfg?.identity === 'keep' ? 'keep' : 'drop')

// `--identity`'s value, or a line that says what it must be.
export function identityFlag(text) {
  const t = String(text ?? '').trim().toLowerCase()
  if (t === 'keep' || t === 'drop') return t
  return `--identity takes keep or drop, not "${hideSecrets(String(text ?? ''))}"`
}

// What each store holds whose name is identity: `names` is { prometheus, loki, tempo } of the
// label, field or tag names each store lists. Empty lists when none.
export function identityIn(names) {
  const out = {}
  for (const [store, list] of Object.entries(names)) out[store] = [...new Set(list)].filter(n => IDENTITY_STORED[store]?.test(n)).sort()
  return out
}

// Fills `${NAME}` and otelcol's `${env:NAME}`. `$${...}` is Grafana's own escape and is left for
// Grafana. A name with no value is an error, so a typo never reaches a config as an empty port.
export function render(text, vars) {
  return text.replace(/(?<!\$)\$\{(?:env:)?([A-Z][A-Z0-9_]*)\}/g, (_, name) => {
    if (!(name in vars)) throw new Error(`no value for \${${name}}`)
    return vars[name]
  })
}

// Every file under a folder of configs as it is, as [relative path, text], sorted.
export function confFiles(base) {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
  return walk(base).sort().map(file => [relative(base, file), readFileSync(file, 'utf8')])
}

// Every file under grafana/conf, filled in, as [relative path, text].
export function renderAll(root, vars) {
  return confFiles(join(root, 'grafana', 'conf')).map(([rel, text]) => [rel, render(text, vars)])
}

// The service that reads a config file, by its path under grafana/conf; null for one no single
// service owns, which counts for all of them.
export function readerOf(rel) {
  const first = rel.split(/[\\/]/)[0]
  if (first === 'grafana.ini' || first === 'provisioning') return 'grafana'
  return { 'prometheus.yml': 'prometheus', 'loki.yaml': 'loki', 'tempo.yaml': 'tempo', 'otelcol.yaml': 'otelcol', [MACHINE_CONF]: 'otelcol', [MACHINE_MAC_CONF]: 'otelcol' }[first] ?? null
}

// The configs under grafana/conf that a service reads only where it is handed them by name, on one
// system: each counts in a sum, and is written into the data folder, only where it is handed, so
// a stack that is never handed it sums and writes what it did before the file was added.
export const HANDED_ONLY = [MACHINE_MAC_CONF]
// Which of them a native stack's argument lists (`cmds`, from commands) hand over.
export const handedOf = cmds => HANDED_ONLY.filter(rel => SERVICES.some(s => (cmds[s]?.args ?? []).some(a => a.endsWith(`/${rel}`))))
// Configs as [relative path, text] without those of HANDED_ONLY that `handed` does not name.
export const handedFiles = (files, handed = []) => files.filter(([rel]) => !HANDED_ONLY.includes(rel) || handed.includes(rel))

// A short sum of what each service reads, from configs as [relative path, text], so a service
// started from other configs than these can be told apart. `extra` adds text to one service's
// sum, or to all of them under '*'. A file of HANDED_ONLY counts only when `handed` names it (Docker
// is handed none). Dashboards are no config: Grafana reads them from disk live.
export function confSums(files, extra = {}, handed = []) {
  const out = {}
  for (const s of SERVICES) {
    const hash = createHash('sha256')
    for (const [rel, text] of handedFiles(files, handed)) {
      const by = readerOf(rel)
      if (by === null || by === s) hash.update(`${rel}\0${text}\0`)
    }
    for (const key of ['*', s]) if (extra[key] !== undefined) hash.update(`${key}\0${extra[key]}\0`)
    out[s] = hash.digest('hex').slice(0, 16)
  }
  return out
}

// What each service of the native stack is started from, as confSums sums it: its configs as `files`
// ([relative path, text], rendered), its argument list (`cmds`, from commands), and `extra` as confSums
// takes it. So an update that changes a service's arguments restarts it at the next up or start, with its
// data kept, as one that changes its configs does.
export function nativeSumsOf(files, cmds, extra = {}) {
  return confSums(files, Object.fromEntries(SERVICES.map(s => [s, [`args\0${cmds[s].args.join('\0')}`, ...(extra[s] === undefined ? [] : [extra[s]])].join('\0')])), handedOf(cmds))
}

// How each service is started: program, arguments and extra environment. `conf` is the folder
// of rendered configs, `bins` the unpacked folder of each service, `platform` the system's.
export function commands(cfg, bins, conf, platform = process.platform) {
  const p = cfg.ports
  const at = s => join(bins[s], build(s, cfg.collector).bin)
  return {
    prometheus: {
      bin: at('prometheus'),
      args: [
        `--config.file=${join(conf, 'prometheus.yml')}`,
        `--web.listen-address=127.0.0.1:${p.prometheus}`,
        `--storage.tsdb.path=${join(cfg.data, 'prometheus')}`,
        `--storage.tsdb.retention.time=${cfg.retentionDays}d`,
        '--web.enable-otlp-receiver',
        // a 0 at a series' start, so increase() counts a session from its first token: measured for OTLP on
        // 3.16.0 (the flag's page names scrape formats), for a series that starts within about an hour of the newest sample
        '--enable-feature=created-timestamp-zero-ingestion',
        // a web page gets no Access-Control-Allow-Origin: the flag is a whole-text match, and no browser
        // sends this origin; Grafana asks from its own server
        '--web.cors.origin=skyggn-local-only',
      ],
    },
    loki: { bin: at('loki'), args: [`-config.file=${join(conf, 'loki.yaml')}`] },
    tempo: { bin: at('tempo'), args: [`-config.file=${join(conf, 'tempo.yaml')}`] },
    otelcol: cfg.collector === 'alloy'
      ? { bin: at('otelcol'), args: alloyArgs(cfg, join(cfg.data, ALLOY_CONF, alloyTemplate(cfg))), env: alloyEnv(cfg) }
      // the machine's receiver is a second config, merged into the first, only while it is on; on
      // macOS a third after it turns on the memory's use by state
      : { bin: at('otelcol'), args: [`--config=file:${join(conf, 'otelcol.yaml')}`, ...(machineOf(cfg) === 'on' ? [MACHINE_CONF, ...(platform === 'darwin' ? [MACHINE_MAC_CONF] : [])].map(f => `--config=file:${join(conf, f)}`) : [])] },
    grafana: {
      bin: at('grafana'),
      args: ['server', `--homepath=${bins.grafana}`, `--config=${join(conf, 'grafana.ini')}`],
      env: {
        GF_SERVER_HTTP_ADDR: '127.0.0.1',
        GF_SERVER_HTTP_PORT: String(p.grafana),
        // with enforce_domain, a page reached under any other name is sent here
        GF_SERVER_ROOT_URL: `http://127.0.0.1:${p.grafana}/`,
        GF_PATHS_DATA: join(cfg.data, 'grafana', 'data'),
        GF_PATHS_LOGS: join(cfg.data, 'grafana', 'logs'),
        GF_PATHS_PLUGINS: join(cfg.data, 'grafana', 'plugins'),
        GF_PATHS_PROVISIONING: join(conf, 'provisioning'),
      },
    },
  }
}

// What answers once a service is ready. The collector has no health endpoint: an empty OTLP
// export answers 200 once it listens.
export function readiness(service, p) {
  return {
    prometheus: { url: `http://127.0.0.1:${p.prometheus}/-/ready` },
    loki: { url: `http://127.0.0.1:${p.loki}/ready` },
    tempo: { url: `http://127.0.0.1:${p.tempo}/ready` },
    otelcol: { url: `http://127.0.0.1:${p.otlpHttp}/v1/logs`, method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } },
    grafana: { url: `http://127.0.0.1:${p.grafana}/api/health` },
  }[service]
}

// The port each service's readiness address is on.
export const READY_PORT = { prometheus: 'prometheus', loki: 'loki', tempo: 'tempo', otelcol: 'otlpHttp', grafana: 'grafana' }

// What a person reaches each service at.
export function address(service, p) {
  return {
    grafana: `http://127.0.0.1:${p.grafana}`,
    otelcol: `http://127.0.0.1:${p.otlpHttp} (grpc 127.0.0.1:${p.otlpGrpc})`,
    prometheus: `http://127.0.0.1:${p.prometheus}`,
    loki: `http://127.0.0.1:${p.loki}`,
    tempo: `http://127.0.0.1:${p.tempo}`,
  }[service]
}

export async function sha256File(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

// Throws, naming the file, when its sum is not the one pinned.
export async function checkArchive(path, sha256) {
  const got = await sha256File(path)
  if (got !== sha256) throw new Error(`${path} does not match its pinned sha256 (got ${got.slice(0, 12)}…, want ${sha256.slice(0, 12)}…)`)
}

// Unpacks a zip with Node alone: not every machine has unzip. Stored and deflated entries only.
export function unzip(file, dest) {
  const buf = readFileSync(file)
  let end = buf.length - 22
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error(`${file} is not a zip`)
  const count = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`${file}: broken central directory`)
    const method = buf.readUInt16LE(at + 10)
    const size = buf.readUInt32LE(at + 20)
    const nameLen = buf.readUInt16LE(at + 28)
    const extraLen = buf.readUInt16LE(at + 30)
    const commentLen = buf.readUInt16LE(at + 32)
    const mode = buf.readUInt32LE(at + 38) >>> 16
    const local = buf.readUInt32LE(at + 42)
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen)
    at += 46 + nameLen + extraLen + commentLen
    const path = normalize(name)
    if (isAbsolute(path) || path.startsWith('..')) throw new Error(`${file}: entry ${name} points outside`)
    if (name.endsWith('/')) {
      mkdirSync(join(dest, path), { recursive: true })
      continue
    }
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(start, start + size)
    const data = method === 0 ? raw : method === 8 ? inflateRawSync(raw) : null
    if (!data) throw new Error(`${file}: entry ${name} uses compression ${method}`)
    mkdirSync(dirname(join(dest, path)), { recursive: true })
    writeFileSync(join(dest, path), data)
    if (mode & 0o777) chmodSync(join(dest, path), mode & 0o777)
  }
}

// --- the settings file ---

// The keys `on` writes. `port` is the collector's OTLP HTTP port. `grafana` is Grafana's port:
// skyggn's `grafanaUrl`, so /skyggn-grafana can link to the session. `reports` is skyggn's
// second option: each ended agent's final report goes too.
// `identity` 'keep' leaves out OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false, which otherwise takes the two
// account keys off the export at the source (off metrics, events and spans); the collector holds
// back the rest of identity, and the account keys too, whatever the source sends.
// `inline` writes skyggn's keys under `skyggn@inline` too, which a clone reads over `skyggn`, key by
// key: Claude Code's own options dialog for a clone saves every value it shows there.
export function exportKeys(port, { grafana, traces = true, details = false, claude = true, skyggn = true, reports = false, identity = 'drop', inline = false } = {}) {
  const endpoint = `http://127.0.0.1:${port}`
  const env = [
    ['CLAUDE_CODE_ENABLE_TELEMETRY', '1'],
    ['OTEL_METRICS_EXPORTER', 'otlp'],
    ['OTEL_LOGS_EXPORTER', 'otlp'],
    ...(traces ? [['OTEL_TRACES_EXPORTER', 'otlp'], ['CLAUDE_CODE_ENHANCED_TELEMETRY_BETA', '1']] : []),
    ['OTEL_EXPORTER_OTLP_PROTOCOL', 'http/protobuf'],
    ['OTEL_EXPORTER_OTLP_ENDPOINT', endpoint],
    ['OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE', 'cumulative'],
    ['OTEL_METRICS_INCLUDE_ENTRYPOINT', 'true'],
    ['OTEL_METRIC_EXPORT_INTERVAL', '10000'],
    ...(identity === 'keep' ? [] : [ACCOUNT_KEY]),
    ...(details ? [['OTEL_LOG_TOOL_DETAILS', '1']] : []),
  ]
  const options = [
    ['otlpEndpoint', endpoint],
    ...(grafana !== undefined ? [['grafanaUrl', `http://127.0.0.1:${grafana}`]] : []),
    ...(reports ? [['otlpReports', true]] : []),
  ]
  const ids = ['skyggn', ...(inline ? [CLONE_ID] : [])]
  return [
    ...(claude ? env.map(([k, value]) => ({ path: ['env', k], value })) : []),
    ...(skyggn ? ids.flatMap(id => options.map(([k, value]) => ({ path: ['pluginConfigs', id, 'options', k], value }))) : []),
  ]
}

// Whether the settings' text holds a `skyggn@inline` object: where on and start write skyggn's keys
// too. False for a file that cannot be read.
export function holdsInline(text) {
  try { return isObject(valueAt(parseSettings(text), ['pluginConfigs', CLONE_ID])) } catch { return false }
}

// The source's own switch for the account keys, written while identity is held back.
export const ACCOUNT_KEY = ['OTEL_METRICS_INCLUDE_ACCOUNT_UUID', 'false']

// The key `on` and `start` take out once identity is kept, while it holds the value they wrote.
export const accountKey = () => [{ path: ['env', ACCOUNT_KEY[0]], value: ACCOUNT_KEY[1] }]

// A person's own OTEL_METRICS_INCLUDE_ACCOUNT_UUID: `text` is the settings file, `before` the copy of
// it from before this command first changed it ('' when there is none). Any value but the one on
// writes is theirs; that value is theirs only while the copy holds it too (else on wrote it). Theirs
// is left as it is by on, start, off and stop, and is never a clash: the collector holds identity
// back whatever the source sends. Undefined when the file holds none, or only what on wrote.
export function ownAccount(text, before = '') {
  const of = t => { try { const env = JSON.parse(t || '{}')?.env; return isObject(env) ? env[ACCOUNT_KEY[0]] : undefined } catch { return undefined } }
  const value = of(text)
  if (value === undefined) return undefined
  if (value !== ACCOUNT_KEY[1]) return value
  return of(before) === ACCOUNT_KEY[1] ? value : undefined
}
// The keys without the account switch, for a file that holds the person's own.
export const withoutAccount = keys => keys.filter(k => !(k.path[0] === 'env' && k.path[1] === ACCOUNT_KEY[0]))
// Whether the file's account switch is out of step with the choice: the export on (its endpoint at
// `port`), the switch not the person's own, and held where identity is kept or missing where it is
// held back.
export function accountOutOfStep(text, before, port, identity) {
  let env
  try { env = JSON.parse(text || '{}')?.env } catch { return false }
  if (!isObject(env) || env.OTEL_EXPORTER_OTLP_ENDPOINT !== `http://127.0.0.1:${port}`) return false
  if (ownAccount(text, before) !== undefined) return false
  return identity === 'keep' ? env[ACCOUNT_KEY[0]] === ACCOUNT_KEY[1] : env[ACCOUNT_KEY[0]] === undefined
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
export const keyName = path => path.map(part => (/^[\w-]+$/.test(part) ? part : `"${part}"`)).join('.')

// The file's own layout: its indent (none for a one-line file), its line end and whether it
// ends in one.
export function layoutOf(text) {
  if (!text.trim()) return { indent: '  ', newline: true, eol: '\n' }
  const indent = /\n([ \t]+)\S/.exec(text)?.[1] ?? (text.trim().includes('\n') ? '  ' : '')
  return { indent, newline: text.endsWith('\n'), eol: text.includes('\r\n') ? '\r\n' : '\n' }
}

export function parseSettings(text, file = 'the settings file') {
  if (!text.trim()) return {}
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${file} is not valid JSON: nothing written`)
  }
  if (!isObject(data)) throw new Error(`${file} does not hold a JSON object: nothing written`)
  return data
}

function show(data, layout) {
  const eol = layout.eol ?? '\n'
  return JSON.stringify(data, null, layout.indent).replace(/\n/g, eol) + (layout.newline ? eol : '')
}

// Adds the keys. A key holding another value, or a path through something that is not an
// object, is a clash: with any clash and no `force`, nothing changes. With `force`, each value
// replaced is in `changed` with its `old` one, so the person sees what they lost; each entry of
// `changed` carries its `path`, since a name quotes a part that is not a word.
export function settingsOn(text, keys, { force = false, file } = {}) {
  const data = parseSettings(text, file)
  const changed = []
  const clashes = []
  for (const { path, value } of keys) {
    let node = data
    let blocked = false
    for (const [i, part] of path.slice(0, -1).entries()) {
      if (node[part] === undefined) node[part] = {}
      else if (!isObject(node[part])) {
        if (!force) { blocked = true; break }
        const name = keyName(path.slice(0, i + 1))
        clashes.push({ name, value: node[part] })
        changed.push({ name, value: {}, old: node[part], path: path.slice(0, i + 1) })
        node[part] = {}
      }
      node = node[part]
    }
    const leaf = path[path.length - 1]
    if (blocked) {
      clashes.push({ name: keyName(path), value: 'not an object' })
      continue
    }
    if (node[leaf] === value) continue
    const old = node[leaf]
    if (old !== undefined) {
      clashes.push({ name: keyName(path), value: old })
      if (!force) continue
    }
    node[leaf] = value
    changed.push(old === undefined ? { name: keyName(path), value, path } : { name: keyName(path), value, old, path })
  }
  if (clashes.length && !force) return { text, changed: [], clashes }
  return { text: changed.length ? show(data, layoutOf(text)) : text, changed, clashes }
}

// Removes each key only while it holds the value `on` writes; a changed one is kept and named.
// An object left empty by a removal goes too; one that was empty before stays.
export function settingsOff(text, keys, { file } = {}) {
  const data = parseSettings(text, file)
  const changed = []
  const kept = []
  for (const { path, value } of keys) {
    const chain = [data]
    for (const part of path.slice(0, -1)) {
      const next = chain[chain.length - 1][part]
      if (!isObject(next)) break
      chain.push(next)
    }
    if (chain.length !== path.length) continue
    const leaf = path[path.length - 1]
    const node = chain[chain.length - 1]
    if (node[leaf] === undefined) continue
    if (node[leaf] !== value) {
      kept.push({ name: keyName(path), value: node[leaf] })
      continue
    }
    delete node[leaf]
    changed.push({ name: keyName(path), value })
    for (let i = chain.length - 1; i > 0 && !Object.keys(chain[i]).length; i--) delete chain[i - 1][path[i - 1]]
  }
  return { text: changed.length ? show(data, layoutOf(text)) : text, changed, kept }
}

// A value as it may be printed: everything an address holds from // to its last @ (a name and a password,
// which may hold an @, a / or a \ themselves) becomes ***, and so do its query string and its fragment,
// which may hold a token. An address with no scheme in front (name:word@host, or :word@host) is told by a colon with no
// blank after it and an @ later on: all to that @ becomes ***. Its query string and its fragment are told by what stands
// before the ? or the #: no blank, and a dot, a colon or a name hidden by then. `NO_NAME` is how a text begins that holds
// these marks and is no such address: one with a scheme, which is hidden by then, or a path. The function is for a
// value a person set, or a line that repeats one: a sentence or a program's own message may lose some of its text.
const NO_NAME = String.raw`(?![^\s":]*:\/\/|\/(?!\/)|\.{1,2}\/|~\/|[a-z]:[\\/])`
const BARE_WHOLE = new RegExp(String.raw`^(\s*)${NO_NAME}[^\s":]*:(?=\S).*@`, 'is')
const BARE_INSIDE = new RegExp(String.raw`(?<![^\s"])${NO_NAME}[^\s":]*:[^\s"]*@`, 'gi')
// what stands before the mark, which is one of `marks`
const before = marks => String.raw`${NO_NAME}(?=[^\s"${marks}]*(?:[.:]|\*{3}@))[^\s"${marks}]*`
const QUERY_WHOLE = new RegExp(String.raw`^(\s*${before('?#')})\?(?=\S)[^#]*`, 'i')
const PART_WHOLE = new RegExp(String.raw`^(\s*${before('#')})#(?=\S).*`, 'is')
const QUERY_INSIDE = new RegExp(String.raw`(?<![^\s"])(${before('?#')})\?[^#\s"]+`, 'gi')
const PART_INSIDE = new RegExp(String.raw`(?<![^\s"])(${before('#')})#[^\s"]+`, 'gi')
export function hideSecrets(value) {
  if (typeof value === 'string') {
    return value
      // the whole value an address: a name and password may hold anything
      .replace(/^(\s*[a-z][a-z0-9+.-]*:\/\/).*@/is, '$1***@')
      .replace(/^(\s*[a-z][a-z0-9+.-]*:\/\/[^?#]*)\?[^#]*/i, '$1?***')
      .replace(/^(\s*[a-z][a-z0-9+.-]*:\/\/[^#]*)#.*/is, '$1#***')
      // an address inside other text ends at a blank or a quote
      .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s"]*@/gi, '$1***@')
      .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^?#\s"]*)\?[^#\s"]+/gi, '$1?***')
      .replace(/\b([a-z][a-z0-9+.-]*:\/\/[^#\s"]*)#(?!\*\*\*)[^\s"]+/gi, '$1#***')
      // with no scheme in front: the whole value, then inside other text
      .replace(BARE_WHOLE, '$1***@')
      .replace(BARE_INSIDE, '***@')
      .replace(QUERY_WHOLE, '$1?***')
      .replace(PART_WHOLE, '$1#***')
      .replace(QUERY_INSIDE, '$1?***')
      .replace(PART_INSIDE, '$1#***')
  }
  if (Array.isArray(value)) return value.map(hideSecrets)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, hideSecrets(inner)]))
  return value
}

// Whether a value holds what is never printed: a name and password, a query string or a fragment, in an address.
export const holdsSecret = value => JSON.stringify(hideSecrets(value)) !== JSON.stringify(value)

// The value at a path in the parsed settings, or undefined.
export function valueAt(data, path) {
  let node = data
  for (const part of path) {
    if (!isObject(node)) return undefined
    node = node[part]
  }
  return node
}

// Whether the settings hold any key this command writes at the value it writes there: a file this
// command has already changed. `keys` is every key it can write (exportKeys with every part on).
export function holdsOurs(text, keys) {
  let data
  try {
    data = text.trim() ? JSON.parse(text) : {}
  } catch {
    return false
  }
  if (!isObject(data)) return false
  // an address of this machine counts on any port: one written at another offset is this command's too
  const local = v => typeof v === 'string' && /^http:\/\/127\.0\.0\.1:\d+$/.test(v)
  return keys.some(k => {
    const v = valueAt(data, k.path)
    return v === k.value || (local(v) && local(k.value))
  })
}

// What /skyggn-grafana says while skyggn's otlpEndpoint holds an address it does not send to (grafanaSays in
// mod/hooks/export.ts; grafana-stack.spec holds the two equal): NOT_SENDING_APART for a form a reader and a URL parser
// read apart, NOT_SENDING for any other.
export const NOT_SENDING = 'not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack'
export const NOT_SENDING_APART = 'not sending: otlpEndpoint holds a \\ or an @ after a / past its //; write a / \\ or @ in a name or password as %2F %5C %40'

// Whether an option's value is an http or https address that holds a \, or an @ after the first / past //, as
// the mod reads it (readApart in mod/hooks/export.ts, which grafana-stack.spec holds equal).
export function readApart(value) {
  if (typeof value !== 'string') return false
  const given = value.trim()
  if (!/^https?:\/\//.test(given)) return false
  return given.includes('\\') || given.replace(/^https?:\/\//, '').split('/').slice(1).join('/').includes('@')
}

// Whether skyggn sends to its otlpEndpoint option, by the mod's own rule (endpointOf in mod/hooks/export.ts, which
// grafana-stack.spec holds equal): http or https, plain visible ASCII with a host and nothing after the path, no
// backslash and no @ after the first / past //, then the host a URL parser reads, as the engine's fetch reads
// it: this computer's own, for http and https alike.
export function skyggnSends(value) {
  if (typeof value !== 'string') return false
  const given = value.trim()
  if (!/^https?:\/\//.test(given) || /[^\x21-\x7e]|[?#\\]/.test(given)) return false
  const [authority = '', ...path] = given.replace(/^https?:\/\//, '').split('/')
  if (path.join('/').includes('@')) return false
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1)
  if (!(hostPort.startsWith('[') ? /^\[[^\]]+\]/.test(hostPort) : hostPort.split(':')[0])) return false
  const base = given.replace(/\/+$/, '')
  let u
  try {
    u = new URL(base.endsWith('/v1/logs') ? base : `${base}/v1/logs`)
  } catch {
    return false
  }
  return LOOPBACK.has(u.hostname)
}

// Whether a web proxy could carry what goes to an address of skyggn's, by the values of the variables that set one
// and of NO_PROXY and no_proxy, as the mod judges it (isProxied in mod/hooks/export.ts, which grafana-stack.spec
// holds equal).
export function isProxied(endpoint, proxies, spared) {
  const { hostname } = new URL(endpoint)
  const names = ['*', hostname, hostname.replace(/^\[|\]$/g, '')]
  const isNamed = list => list.split(/[ ,]+/).some(entry => names.includes(entry.toLowerCase()))
  const isSpared = spared.some(Boolean) && spared.every(list => list === undefined || isNamed(list))
  return proxies.some(Boolean) && !isSpared
}

// What status, doctor, on and start add where the settings' env block sets a web proxy that could carry skyggn's
// records, else none. This shell's own variables are not read: a session may have been started from another.
export const PROXY_SAID = 'a web proxy is set in these settings, and skyggn sends nothing under one unless NO_PROXY names this machine: add localhost,127.0.0.1,::1 to it, and to no_proxy where it is set'
export function proxySaid(data, { installed = false } = {}) {
  const copies = copiesOf(data)
  const at = ((installed ? copies.installedOptions : copies.cloneOptions) ?? {}).otlpEndpoint
  const values = names => names.map(name => valueAt(data, ['env', name])).map(value => (typeof value === 'string' ? value : undefined))
  // trimmed as skyggnSends trims it: a URL parser refuses some blanks that trim takes off
  return skyggnSends(at) && isProxied(at.trim(), values(['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']), values(['NO_PROXY', 'no_proxy'])) ? [PROXY_SAID] : []
}

// Each signal of Claude Code's export that a key of its own sends past this stack, in a sentence: by Claude Code's
// monitoring page that key wins over OTEL_EXPORTER_OTLP_ENDPOINT. None while the telemetry is off, and none for a
// signal whose exporter key does not name otlp. The second switch traces need (CLAUDE_CODE_ENHANCED_TELEMETRY_BETA) is
// not looked at: where in doubt, it is said. `port` and `grpc` are the stack's OTLP ports, over HTTP and gRPC: an
// address at either is this stack's, whether that signal's protocol fits it or not.
const SIGNAL_KEYS = [['logs', 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT'], ['metrics', 'OTEL_EXPORTER_OTLP_METRICS_ENDPOINT'], ['traces', 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT']]
export function signalsElsewhere(data, port, grpc) {
  const env = isObject(data.env) ? data.env : {}
  if (env.CLAUDE_CODE_ENABLE_TELEMETRY !== '1') return []
  const isSent = signal => String(env[`OTEL_${signal.toUpperCase()}_EXPORTER`] ?? '').split(',').some(x => x.trim() === 'otlp')
  const isHere = at => {
    try {
      const u = new URL(at)
      return u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname) && [port, grpc].map(String).includes(u.port)
    } catch {
      return false
    }
  }
  // a value that is no http or https address is not shown: the sentence names its key
  const where = key => (/^\s*https?:\/\//i.test(env[key]) ? `${hideSecrets(env[key])} by ${key}` : `the address in ${key}`)
  return SIGNAL_KEYS.filter(([signal, key]) => isSent(signal) && typeof env[key] === 'string' && env[key].trim() && !isHere(env[key]))
    .map(([signal, key]) => `Claude Code's ${signal} go to ${where(key)}, not to this stack`)
}

// The keys that hold an address skyggn does not send to, of the copy that loads: the one installed by
// name's own (`installed`), else a clone's two, each of which on and start take for a clash.
export function refusedAt(data, { installed = false } = {}) {
  return (installed ? [INSTALLED_ID] : ['skyggn', CLONE_ID]).map(id => ['pluginConfigs', id, 'options', 'otlpEndpoint']).filter(path => {
    const at = valueAt(data, path)
    return typeof at === 'string' && at.trim() && !skyggnSends(at)
  }).map(keyName)
}

// What the settings say about the export, for `status`. skyggn's half is read from the options of the
// copy that loads: the one installed by name's own (`installed`), else a clone's (copiesOf). `port` and `grpc` are the
// stack's OTLP ports, over HTTP and gRPC.
export function exportState(text, port, { installed = false, grpc } = {}) {
  const data = parseSettings(text)
  const env = isObject(data.env) ? data.env : {}
  const mine = `http://127.0.0.1:${port}`
  const claudeOn = env.CLAUDE_CODE_ENABLE_TELEMETRY === '1' && Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT)
  const copies = copiesOf(data)
  const options = (installed ? copies.installedOptions : copies.cloneOptions) ?? {}
  const option = options.otlpEndpoint
  // what is never printed is hidden in the address before these words stand behind it: a query string or a fragment
  // would take them with it
  const where = url => (String(url).replace(/\/+$/, '').replace(/\/v1\/logs$/, '') === mine ? hideSecrets(url) : `${hideSecrets(url)} (not this stack)`)
  // an option of blanks alone is empty, as /skyggn-grafana reads it (isGiven in mod/hooks/export.ts)
  const given = typeof option === 'string' && option.trim() !== ''
  const sending = given && skyggnSends(option)
  // skyggn counts the option only when it is exactly true, and only beside an address it sends to
  // and Claude Code refuses to load the mod at all with an option of the wrong type
  const odd = options.otlpReports !== undefined && typeof options.otlpReports !== 'boolean'
  const reports = odd
    ? `otlpReports is ${JSON.stringify(hideSecrets(options.otlpReports))}, not true or false: Claude Code will not load skyggn with it`
    : options.otlpReports === true ? (sending ? 'on' : given ? 'off (otlpReports is set, but skyggn sends nothing)' : 'off (otlpReports is set, but no otlpEndpoint)') : 'off'
  return {
    claude: [claudeOn ? `on, to ${where(env.OTEL_EXPORTER_OTLP_ENDPOINT)}` : 'off', ...signalsElsewhere(data, port, grpc)].join('; '),
    skyggn: sending ? [`on, to ${where(option)}`, ...proxySaid(data, { installed })].join('; ') : given ? (readApart(option) ? NOT_SENDING_APART : NOT_SENDING) : 'off',
    reports,
  }
}

// The one answer to start's question that writes: y or yes, in any case. Anything else, or
// nothing, is no.
export const agreed = answer => /^\s*y(es)?\s*$/i.test(String(answer ?? ''))

// "12 s ago", "3 min ago", "2 h ago", "4 d ago".
export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

// "730 MB", "1.6 MB", "12 KB".
export function size(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${bytes >= 1e8 ? Math.round(bytes / 1e6) : (bytes / 1e6).toFixed(1)} MB`
  return `${Math.round(bytes / 1e3)} KB`
}

// --- Alloy as the collector, and forwarding a copy to a remote ---
//
// The remote's queue belongs to the remote and its list: one folder per address, user and list of
// groups, named `queue-<12 hex>` (queueName(fwd): a short sum of the three), right under Alloy's storage folder:
// <data>/alloy/queue-<12 hex> natively, /var/lib/alloy/data/queue-<12 hex> in Docker's volume.
// Under Docker the command hands compose the folder's name alone, no slash, as
// SKYGGN_GRAFANA_FORWARD_QUEUE (for example `SKYGGN_GRAFANA_FORWARD_QUEUE=queue-3f9a0c41d2e7`),
// only while it sends something; the override puts it under /var/lib/alloy/data, `queue` when not handed.
//
// The collector is the stack's OTLP door on 4317 and 4318, whichever program plays it; inside the
// code its key stays `otelcol`. The plain collector (OpenTelemetry's standard otelcol build, which
// holds identity back) is the default. Grafana Alloy plays it when asked for (`--alloy`), and is the
// one that can forward to a remote OTLP address (`--to`) a copy of what its chosen groups carry
// (`--share`), never identity, with the token read by Alloy itself from a file.
//
// What the command calls here:
//   alloyOf(system), ALLOY_ID     the pinned build and its folder; build(service, collector) picks it for 'otelcol'
//   ALLOY_PORT, alloyPort(env, ports)  its own HTTP server (UI, /metrics): 12345 + the offset, or
//                                 SKYGGN_GRAFANA_ALLOY_PORT; throws one line past 65535 or on a clash
//   ALLOY_CONF, ALLOY_DATA, queueDir(cfg, fwd)  <data>/conf-alloy (the one file Alloy runs, rendered
//                                 at start), <data>/alloy (its storage), <data>/alloy/queue-<sum> (that
//                                 remote's queue for that list)
//   queueName(fwd), QUEUE_RECORD  the queue folder's name, null for the empty list; <data>/alloy/queues.json,
//                                 which address, user and list each queue folder there is for
//   tokenFileId(st)               a short sum of which file the token file is (device and inode)
//   sends(cfg)                    whether a remote is sent anything: one is saved, and its list is not empty
//   ALLOY_TEMPLATES, alloyTemplate(cfg)  the rendered file's name: 'forward.alloy' when it sends, else 'local.alloy';
//                                 'alone.alloy' (ALONE_TEMPLATE) with the stores off
//   alloyText(cfg, root, contract)  that file's text: grafana/alloy/local.alloy as it is, or the base
//                                 with the remote's branch rendered for the saved list; with the stores
//                                 off, that with the stores cut out (aloneText)
//   alloyArgs(cfg, file), alloyEnv(cfg)  how Alloy is started natively (commands() uses them)
//   collectorExtra(cfg, root)     what a service's sum adds for the collector: undefined when plain,
//                                 so every plain sum stays as it was; the rendered text and the list,
//                                 never the token
//   tokenFileOf(cfg, given)       --token-file, else remote.token beside the config file
//   flagRefusal(what, flags, argv)  one line for a flag that is not for this command, a pair that
//                                 contradicts, or a token on the command line; null when fine
//   wanted(flags, saved, cfg, here)  { collector, forward } this run asks for, and stores: 'off' when
//                                 they are off, or throws one line
//   toRefusal(url, tokenFile), userRefusal(user, tokenFile), tokenFileRefusal(file, st, uid, blank)
//   asksFirst(want, saved)        whether a start must ask first: a new remote, or a list that gains a group
//   forwardQuestion(fwd)          the remote's lines shown before the question
//   changeLines(contract, had, want)  one line per group a list change starts, with what it carries,
//                                 and one per group it stops
//   switchLine(had, want)         the one line a switch on a running stack says, or null
//   shownName(s, collector)       'alloy' in otelcol's place under Alloy
//   forwardState(metrics)         what Alloy's /metrics says of the forwarding, or null
//   forwardLines(fwd, state, ...) status's lines about it
export const ALLOY_PORT = { key: 'alloyHttp', service: 'otelcol', base: 12345, env: 'SKYGGN_GRAFANA_ALLOY_PORT' }
export const ALLOY_CONF = 'conf-alloy'
export const ALLOY_DATA = 'alloy'
// the two names the one file in <data>/conf-alloy takes with the stores on: nothing sent, or a copy to the remote
export const ALLOY_TEMPLATES = ['local.alloy', 'forward.alloy']
// the remote's queue, a cap per signal (logs, metrics, traces): 32 MiB of OTLP each, which takes
// about 1.6 times that on disk: about 155 MB with all three full
export const QUEUE_BYTES = 33554432
export const QUEUE_DISK = '32 MiB of OTLP a signal, about 155 MB on disk with all three full'
// beside the queue folders: which address and user each is for, so reset can say
export const QUEUE_RECORD = 'queues.json'

// Alloy's own HTTP port. It exists only when Alloy is the collector, so a plain stack is never
// refused for a port it does not use.
export function alloyPort(env = process.env, others = {}) {
  const offset = env.SKYGGN_GRAFANA_OFFSET ? whole(env.SKYGGN_GRAFANA_OFFSET, 'SKYGGN_GRAFANA_OFFSET', 0, 60000) : 0
  const own = env[ALLOY_PORT.env]
  const port = own ? whole(own, ALLOY_PORT.env, 1, 65535) : ALLOY_PORT.base + offset
  if (port > 65535) throw new Error(`SKYGGN_GRAFANA_OFFSET ${offset} puts alloy past port 65535: ${ALLOY_PORT.env} moves it alone`)
  const twin = Object.entries(others).find(([, q]) => q === port)
  if (twin) throw new Error(`port ${port} is given to both ${twin[0]} and ${ALLOY_PORT.key}`)
  return port
}

// An address in one form, so one remote is one remote however it is typed: the host in lower
// case, a default port left out, one trailing slash off the path. Text that is no address is
// given back as it is.
export function normalUrl(text) {
  let u
  try {
    u = new URL(String(text).trim())
  } catch {
    return String(text)
  }
  const path = u.pathname.endsWith('/') ? u.pathname.slice(0, -1) : u.pathname
  return `${u.protocol}//${u.host}${path}${u.search}${u.hash}`
}

// One queue per address, user and list of groups: what waits for one remote, or under one list,
// never goes to another. The list is sorted by code point, so its order names no other queue. None
// for the empty list, which sends nothing. The label is left out on purpose: a change of label keeps
// the queue, and what waits in it goes with the label it was given.
export const queueName = fwd => {
  const share = fwd.share ?? []
  if (!share.length) return null
  const what = `${normalUrl(fwd.url)}\0${fwd.user}\0${[...share].sort().join(',')}`
  return `queue-${createHash('sha256').update(what).digest('hex').slice(0, 12)}`
}
export const queueDir = (cfg, fwd = cfg.forward) => {
  const name = queueName(fwd)
  if (!name) throw new Error('the empty list has no queue')
  return join(cfg.data, ALLOY_DATA, name)
}

// What one of a queue's files holds, read off the file (bbolt, as otelcol.storage.file writes it):
// the bytes of the batches that wait, each kept under its index in digits; 0 when it holds only its
// own bookkeeping, as an empty queue's three 32 KB files do; null when it cannot be read as one.
export function queueFileHolds(buf) {
  try {
    const at = (pg, size) => {
      if (!Number.isSafeInteger(pg) || pg < 2 || (pg + 1) * size > buf.length) throw new Error('page')
      return pg * size
    }
    // the two meta pages: the newer valid one says where the root bucket is
    const metas = [0, 1].map(i => {
      const o = i * (i ? buf.readUInt32LE(24) : 0) + 16
      return { magic: buf.readUInt32LE(o), size: buf.readUInt32LE(o + 8), root: Number(buf.readBigUInt64LE(o + 16)), txid: buf.readBigUInt64LE(o + 48) }
    }).filter(m => m.magic === 0xed0cdaed && m.size >= 512)
    if (!metas.length) return null
    const meta = metas.sort((x, y) => (y.txid > x.txid ? 1 : -1))[0]
    let held = 0
    let seen = 0
    const page = (b, off, size, depth) => {
      if (depth > 64 || ++seen > 1e6) throw new Error('loop')
      const flags = b.readUInt16LE(off + 8)
      const count = b.readUInt16LE(off + 10)
      for (let i = 0; i < count; i++) {
        const e = off + 16 + i * 16
        // a branch element points at a page further down
        if (flags & 0x01) { const pg = Number(b.readBigUInt64LE(e + 8)); page(buf, at(pg, size), size, depth + 1); continue }
        if (!(flags & 0x02)) throw new Error('kind')
        const kind = b.readUInt32LE(e)
        const pos = e + b.readUInt32LE(e + 4)
        const ks = b.readUInt32LE(e + 8)
        const vs = b.readUInt32LE(e + 12)
        if (pos + ks + vs > b.length) throw new Error('size')
        if (kind & 0x01) {
          // a bucket: its root page, or a page of its own written inline after its header
          const root = Number(b.readBigUInt64LE(pos + ks))
          if (root) page(buf, at(root, size), size, depth + 1)
          else page(b.subarray(pos + ks + 16, pos + ks + vs), 0, size, depth + 1)
        } else if (/^\d+$/.test(b.toString('latin1', pos, pos + ks))) held += vs
      }
    }
    page(buf, at(meta.root, meta.size), meta.size, 0)
    return held
  } catch {
    return null
  }
}

// Which file the token file is now, never what it holds or when it changed: a single-file mount
// under Docker keeps the file it was given, so one renamed over it is another file.
export const tokenFileId = st => (st ? createHash('sha256').update(`${st.dev}:${st.ino}`).digest('hex').slice(0, 8) : 'none')

// Whether a remote is sent anything: one is saved and its list is not empty. A remote kept with the
// empty list runs local.alloy, makes no queue and is handed no forward variable.
export const sends = cfg => Boolean(cfg?.forward) && Array.isArray(cfg.forward.share) && cfg.forward.share.length > 0
export const alloyTemplate = cfg => (storesOff(cfg) ? ALONE_TEMPLATE : ALLOY_TEMPLATES[sends(cfg) ? 1 : 0])

// The text of the one file Alloy runs: local.alloy as it is when nothing is sent, else the base with
// the remote's branch rendered from the contract for the saved list; with the stores off, that text
// with the stores cut out (aloneText), and never for the empty list.
export function alloyText(cfg, root, contract = readContract(root)) {
  const dir = join(root, 'grafana', 'alloy')
  if (storesOff(cfg)) {
    if (!sends(cfg)) throw new Error(NOTHING_TO_SEND)
    return aloneText(forwardText(readFileSync(join(dir, FORWARD_BASE), 'utf8'), contract, cfg.forward.share))
  }
  return sends(cfg) ? forwardText(readFileSync(join(dir, FORWARD_BASE), 'utf8'), contract, cfg.forward.share) : readFileSync(join(dir, ALLOY_TEMPLATES[0]), 'utf8')
}

// --- the stores off: Alloy alone ---
//
// `start --stores off` (and `up`) runs Grafana Alloy alone, natively where the stack runs: no Prometheus,
// Loki, Tempo or Grafana here, and what the person shares goes to the remote. Saved as "stores": "off"
// beside the forward it needs, and only with a list that is not empty; `--stores on` takes it out.
//
//   storesOf(cfg), storesOff(cfg)  'on' or 'off' for a config or a saved file; whether they are off
//   servicesOf(cfg)               the services this stack runs: SERVICES, or ['otelcol'] alone
//   ALONE_TEMPLATE                the file Alloy runs alone, in <data>/conf-alloy beside nothing else
//   storesWanted(flags, saved)    'on' or 'off' for this run: --stores, else what was saved
//   storesRefusal(flags, saved, here)  one line for what cannot go with the stores off, or null
//   NOTHING_TO_SEND, NO_REMOTE_ALONE  the lines for the empty list and for no remote
//   machineRuns(cfg), gpuRuns(cfg)  whether the machine's figures are read and the card's poller
//                                 runs: with the stores off, only while the group machine is shared
//   ALONE_ARGS                    what Alloy alone is started with beside alloyArgs' own: no
//                                 profiling pages, no support bundle
//   aloneLines(fwd, theirs)       the last lines of start and up with the stores off
//   ALONE_SHOWN, ALONE_KEPT, ALONE_LOST, GPU_UNSHARED  status's and doctor's words for alloy alone
//   storesOffLine(data), storesOnLine  the lines of the switch, off and back on
export const storesOf = cfg => (cfg?.stores === 'off' ? 'off' : 'on')
export const storesOff = cfg => storesOf(cfg) === 'off'
export const servicesOf = cfg => (storesOff(cfg) ? ['otelcol'] : SERVICES)
export const ALONE_TEMPLATE = 'alone.alloy'
export const NOTHING_TO_SEND = '--stores off needs something to send: --share <groups>'
export const NO_REMOTE_ALONE = '--stores off sends to a remote alone: --to <address> --user <id>'
// up takes what start remembered: the same two lines, naming the commands that set them
const UP_LINES = { [NOTHING_TO_SEND]: '--stores off needs something to send: share <groups> picks it', [NO_REMOTE_ALONE]: '--stores off sends to a remote alone: start --stores off --to <address> --user <id>' }
// --stores as given, else what the config file remembers: 'on' or 'off'.
export const storesWanted = (flags, saved) => (flags.stores === undefined ? storesOf(saved) : switchFlag('stores', flags.stores) === 'off' ? 'off' : 'on')

// What cannot go with the stores off, before anything is read or started: one line, or null when
// the stores are on or nothing stands in the way. `here` is { platform, arch, what }: the system, and
// the command (start or up). The remote and the list are wanted's to judge.
export function storesRefusal(flags, saved, { platform = process.platform, arch = process.arch, what = 'start', translated = false } = {}) {
  if (storesWanted(flags, saved) !== 'off') return null
  if (!runsNatively({ platform, arch })) {
    if (platform === 'darwin' && translated) return `--stores off runs natively on ${NATIVE_ON} alone: ${INTEL_NODE}`
    return `--stores off runs natively on ${NATIVE_ON} alone; ${platform === 'darwin' ? 'on an Intel Mac, ' : ''}start --stores on runs the stack under Docker`
  }
  // off as typed now, or as the config file remembers it: a remembered one is undone by --stores on
  const typed = flags.stores !== undefined
  if (flags.plain) return typed ? '--stores off runs alloy alone: not with --plain' : `--plain runs the stores' own collector, and they are off: ${what} --stores on --plain`
  if (flags.local) return `--local stops forwarding, which leaves alloy alone nothing: ${what === 'up' ? 'down' : 'stop'}, or ${what} --stores on --local`
  if (flags.keep !== undefined) return `--keep is how long the stores keep data, and they are off${typed ? '' : `: ${what} --stores on --keep <days>`}`
  if (flags.identity !== undefined && identityFlag(flags.identity) === 'keep') return `--identity keep gives the stores identity, and they are off; a remote never gets it${typed ? '' : `: ${what} --stores on --identity keep`}`
  if (flags.identity === undefined && saved.identity === 'keep') return `identity is kept in the stores (start --identity keep), and they are off: ${what} --identity drop --stores off`
  if (flags.docker) return `--stores off runs natively, on ${NATIVE_ON}, and on Windows in WSL: ${typed ? 'leave out --docker' : 'start --stores on --docker'}`
  if (what === 'start' && !flags.native && saved.way === 'docker') return '--stores off runs natively, and the stack here runs under Docker: stop, then start --stores off --native; start --stores on --docker goes back to it'
  return null
}

// What start and up say last with the stores off: what is sent and where, where the dashboards come
// from (the Cloud stack's, put there once from any one machine by `cloud push`, which the person runs
// and nothing here does), and, unless the person has set one (`theirs`), how a session's link is had.
export const DASHBOARDS_ALONE = 'the dashboards go to each Cloud stack once, from any one machine, and again after an update of skyggn: node scripts/grafana.mjs cloud push in your own terminal, unless another machine pushed them (docs/grafana.md, The dashboards in Grafana Cloud)'
export const LINK_ALONE = 'a link to each session: set grafanaUrl in /config to your Grafana Cloud\'s address'
export const aloneSending = fwd => `sending to ${hideSecrets(fwd.url)} as ${fwd.user}: ${listWords(fwd.share)}; nothing is kept here`
export const aloneLines = (fwd, theirs) => [aloneSending(fwd), DASHBOARDS_ALONE, ...(theirs ? [] : [LINK_ALONE])]
// What status and doctor call the one program, and what its row says up and down.
export const ALONE_SHOWN = 'alloy alone'
export const ALONE_KEPT = 'nothing is kept here'
export const ALONE_LOST = 'what Claude Code sends now is lost; start brings it back'
// The card's line in status while it is on and its figures go nowhere: the group machine not shared.
export const GPU_UNSHARED = 'on, no figures: with the stores off they go with the group machine, which is not shared (share <groups> with machine sends them)'
// The switch: the services of the stack that stop or start, and the collector restarted beside them.
// `same` says whether what waits for the remote stays in the queue Alloy goes on with.
export const storesOffLine = (stopped, data) => (stopped.length > 1
  ? `${listedAnd(stopped)} stop; their data stays in ${data}: start --stores on starts them again`
  : `${stopped[0]} stops; its data stays in ${data}: start --stores on starts it again`)
export const storesOnLine = 'prometheus, loki, tempo and grafana start; what went to the remote while they were off is there alone'
export const restartLine = same => `the collector's config changed: restarting alloy${same ? '; what waits for the remote stays' : ''}`
const listedAnd = ss => (ss.length > 1 ? `${ss.slice(0, -1).join(', ')} and ${ss[ss.length - 1]}` : ss[0])

// Whether the machine's figures are read, and whether the card's poller runs: as machine and gpu
// say, and with the stores off only while the group machine is shared, since the remote is then
// all that would take them.
const machineShared = cfg => !storesOff(cfg) || (sends(cfg) && cfg.forward.share.includes('machine'))
export const machineRuns = cfg => machineOf(cfg) === 'on' && machineShared(cfg)
export const gpuRuns = cfg => gpuOf(cfg) === 'on' && machineShared(cfg)

// With the stores off, Alloy's profiling pages and its support bundle are closed: the bundle would gather
// what Alloy's own page shows, the remote, the user and the label (never the token).
export const ALONE_ARGS = ['--server.http.enable-pprof=false', '--server.http.disable-support-bundle']

export function alloyArgs(cfg, file) {
  return [
    'run', file,
    `--server.http.listen-addr=127.0.0.1:${cfg.ports.alloyHttp}`,
    `--storage.path=${join(cfg.data, ALLOY_DATA)}`,
    // Alloy reports usage to stats.grafana.org unless told not to
    '--disable-reporting',
    // the remote's queue on disk (otelcol.storage.file) is public preview
    '--stability.level=public-preview',
    // a stop takes about 5 s whatever the remote does; what is in flight to it stays on disk
    '--feature.component-shutdown-deadline=5s',
    ...(storesOff(cfg) ? ALONE_ARGS : []),
  ]
}

// What the templates read from the environment: addresses, the remote's address and user, the
// token file's path, and the label. Never the token: Alloy reads the file itself. The label is
// always handed while a remote is sent anything, empty when none is set, so one in the person's
// shell never reaches Alloy. With the stores off, no store's address: the file Alloy runs alone
// names none.
export function alloyEnv(cfg) {
  const p = cfg.ports
  return {
    SKYGGN_GRAFANA_BIND: '127.0.0.1',
    SKYGGN_GRAFANA_OTLP_GRPC_PORT: String(p.otlpGrpc),
    SKYGGN_GRAFANA_OTLP_HTTP_PORT: String(p.otlpHttp),
    ...(storesOff(cfg) ? {} : {
      SKYGGN_GRAFANA_PROMETHEUS_HOST: '127.0.0.1',
      SKYGGN_GRAFANA_PROMETHEUS_PORT: String(p.prometheus),
      SKYGGN_GRAFANA_LOKI_HOST: '127.0.0.1',
      SKYGGN_GRAFANA_LOKI_PORT: String(p.loki),
      SKYGGN_GRAFANA_TEMPO_HOST: '127.0.0.1',
      SKYGGN_GRAFANA_TEMPO_OTLP_PORT: String(p.tempoOtlp),
    }),
    SKYGGN_GRAFANA_IDENTITY: identityOf(cfg),
    // the unix exporter's figures are scraped unless this says off
    SKYGGN_GRAFANA_MACHINE: machineRuns(cfg) ? 'on' : 'off',
    ...(sends(cfg) ? {
      SKYGGN_GRAFANA_FORWARD_URL: cfg.forward.url,
      SKYGGN_GRAFANA_FORWARD_USER: cfg.forward.user,
      SKYGGN_GRAFANA_FORWARD_TOKEN_FILE: cfg.forward.tokenFile,
      SKYGGN_GRAFANA_FORWARD_QUEUE_DIR: queueDir(cfg),
      SKYGGN_GRAFANA_FORWARD_LABEL: cfg.forward.label ?? '',
    } : {}),
  }
}

// What the collector's sum adds under Alloy: its build, the text it runs as rendered, how it is
// started and where it sends what to. Undefined for the plain collector, so its sums are what they
// always were. A remote kept with the empty list adds nothing of it: the collector runs as with none.
// With the stores off it adds that too, so a switch either way restarts Alloy; with them on, nothing.
export function collectorExtra(cfg, root, how = 'native') {
  if (cfg.collector !== 'alloy') return undefined
  const name = alloyTemplate(cfg)
  const text = alloyText(cfg, root)
  const f = sends(cfg) ? { url: cfg.forward.url, user: cfg.forward.user, tokenFile: cfg.forward.tokenFile, share: cfg.forward.share, ...(cfg.forward.label ? { label: cfg.forward.label } : {}) } : null
  const started = how === 'native' ? { args: alloyArgs(cfg, join(cfg.data, ALLOY_CONF, name)), env: alloyEnv(cfg) } : { port: cfg.ports.alloyHttp }
  return JSON.stringify({ build: ALLOY_ID, template: name, text, forward: f, ...started, ...(storesOff(cfg) ? { stores: 'off' } : {}) })
}

export const tokenFileOf = (cfg, given) => (given ? resolve(given) : join(dirname(cfg.configFile), 'remote.token'))

// The command that puts the token in `file`: `token` alone writes the default file, or the one
// forwarding remembers, so another file is named.
export const TOKEN_COMMAND = 'node scripts/grafana.mjs token'
export const tokenCommand = (cfg, file) => (file === tokenFileOf(cfg) ? TOKEN_COMMAND : `${TOKEN_COMMAND} --token-file ${shellPath(file)}`)
// The line every refusal of a token on the command line says.
const putLine = (file, how) => `a token is never given on the command line: put it in ${file} with ${how} (or by hand, then chmod 600), then run this again without it`

const TOKENISH = /^--(token|password|passwd|pass|secret|api-?key|key|auth|authorization)(=|$)/i
const FOR_START = ['to', 'user', 'token-file', 'share']
// the flags of the label and token commands, for no other
const OWN_FLAGS = { none: 'label', stdin: 'token', remove: 'token' }

// A flag that is not for this command, two that contradict, or a token on the command line: one
// line that says what to do, before anything starts. Null when fine. `argv` is the command line as
// given, so a flag the parser would refuse in its own words is caught first. `how` is the command
// that puts the token in `tokenFile`.
export function flagRefusal(what, flags, argv = [], tokenFile = '~/.config/skyggn/remote.token', how = TOKEN_COMMAND) {
  const put = putLine(tokenFile, how)
  if (argv.some(a => TOKENISH.test(a))) return put
  const own = Object.keys(OWN_FLAGS).find(f => flags[f] !== undefined && what !== OWN_FLAGS[f])
  if (own) return `--${own} is for ${OWN_FLAGS[own]}: node scripts/grafana.mjs help`
  if (flags.label !== undefined && what !== 'start') return '--label is for start: label <name> sets it alone'
  const forStart = FOR_START.filter(f => flags[f] !== undefined)
  if (forStart.length && what !== 'start') return `--${forStart[0]} is for start: up takes what start remembered`
  if ((flags.alloy || flags.plain || flags.local) && what !== 'start' && what !== 'up') return '--alloy, --plain and --local are for start and up'
  if (flags.alloy && flags.plain) return '--alloy and --plain: choose one'
  if (flags.to !== undefined && flags.plain) return '--to needs Alloy: not with --plain'
  if (flags.to !== undefined && flags.local) return '--to and --local: choose one'
  if (flags.share !== undefined && flags.plain) return '--share is for forwarding, which needs Alloy: not with --plain'
  if (flags.share !== undefined && flags.local) return '--share and --local: choose one'
  if (flags.label !== undefined && flags.plain) return '--label goes with forwarding, which needs Alloy: not with --plain'
  if (flags.label !== undefined && flags.local) return '--label goes with forwarding: not with --local'
  if (flags.local && flags.plain) return '--plain stops forwarding too: leave out --local'
  if (flags.user !== undefined && /[:\s]/.test(flags.user)) return put
  return null
}

// The flags the token and the label commands take, each its own: one line for any other, null when fine.
export function ownFlagRefusal(what, flags) {
  const takes = { token: ['token-file', 'stdin', 'remove', 'yes'], label: ['none'] }[what]
  const other = Object.keys(flags).find(f => flags[f] !== undefined && !takes.includes(f))
  if (other === undefined) return null
  if (what === 'label' && other === 'label') return '--label is for start: label <name> sets it alone'
  return what === 'token'
    ? `--${other} is not for token: token [--stdin] [--remove] [--yes] [--token-file <file>]`
    : `--${other} is not for label: label <name> sets it, label --none takes it off`
}

// --- this machine's label at a remote ---

// What a label may be, said in every line that refuses one.
export const LABEL_RULE = '1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit'
// A label: the person's own name for this machine, set on what a remote is sent. Never guessed.
// No dot, no @, no space: nothing that reads as an address, a host or a mail can be typed, and it
// goes into an OTTL statement as it is. One line when it cannot be one, null when it can; the
// value is never repeated (it may be a token).
export function labelRefusal(text, tokenFile = '~/.config/skyggn/remote.token', how = TOKEN_COMMAND) {
  const t = typeof text === 'string' ? text : ''
  if (TOKEN_PREFIX.test(t.trim())) return `a label is not a token: the token goes in ${tokenFile} (${how} puts it there); one typed on the command line is in your shell's history, so take it out of there, and replace the token if others can read that history`
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(t)) return `a label is ${LABEL_RULE} (no dot, no @: nothing that reads as an address)`
  return null
}

// The line that says what a change of label means at the remote, once the collector restarted with
// it: every metric series there starts anew under the new label, and what waited goes as it was.
export const labelChangeLine = label => `the remote counts from here under ${label ? `the label ${label}` : 'no label'}, as new series; what already waits for it goes with the label it had`

// --- the help ---

// The commands scripts/grafana.mjs's help lists, read off its rows: `on | off` is two, `reset --yes`
// is reset. The command, its spec and the docs' spec all take the list from here.
export const helpCommands = help => help.split('\n').filter(l => /^ {2}\S/.test(l)).flatMap(l => l.trim().split(/ {2,}/)[0].split(' | ').map(w => w.split(' ')[0]))
// The two flags that print the help, as the first word or right after a command.
export const HELP_WORDS = ['--help', '-h']

// --- the token's file ---

// On Windows itself (a Windows shell, not WSL) every command of scripts/grafana.mjs but the help
// refuses in this one line: the settings it writes are those of a Claude Code that runs in WSL, the
// token file is kept there, and on Windows Node knows no owner and makes file modes up, so nothing
// true can be said of a token file.
export const WINDOWS_LINE = 'on Windows, run this in WSL: it writes the settings of the Claude Code that runs there, and keeps the token file there; a Claude Code on Windows itself reads its own settings'
export const windowsRefusal = (platform = process.platform) => (platform === 'win32' ? WINDOWS_LINE : null)

// The system as doctor's system line and setup name it in WSL, before the Linux and its CPU.
export const IN_WSL = 'Windows, in WSL'

// A folder in WSL under /mnt/<drive>/ is on a Windows drive: doctor and setup say so in this one
// line, for a clone there.
export const WINDOWS_SIDE = 'this folder is on a Windows drive: clone it in your home in WSL'
export const onWindowsSide = path => /^\/mnt\/[a-z]\//i.test(String(path ?? ''))

// --- a command line a person is given ---

// A word as a shell takes it: as it is when it holds nothing a shell reads, else in single quotes.
// A path from the home (`~/…`) keeps `~/` outside the quotes, so the shell still expands it.
export const shellArg = v => (/^[\w./:@%+=-]+$/.test(String(v)) ? String(v) : `'${String(v).replace(/'/g, `'\\''`)}'`)
export const shellPath = p => (p === '~' ? p : String(p).startsWith('~/') ? `~/${shellArg(String(p).slice(2))}` : shellArg(p))

// --- Docker, as this shell can use it ---

// Whether Docker can run the stack from this shell, judged from two answers: `docker compose
// version`'s, then `docker info`'s (undefined when compose did not answer). Each answer is a child's
// end as spawnSync or child.mjs's run gives it: `{ error, status | code, stdout, stderr }`.
// `{ ok, kind, compose }` when it can; else `{ kind, why, line }`: a few words for start's own line,
// and the whole line `--docker` stops with. `kind` is absent, stopped, nocompose, refused or nodaemon.
// `here`: `{ link, platform, wsl }`, `link` being dockerLink's answer for the PATH the command ran
// with. Where no docker command could be run and a `docker` on the PATH is a link to a path that is
// not there, the kind is `stopped`, a docker command that does not answer, not `absent`: a docker
// link to a path that is not there is how Docker Desktop's link reads when Desktop is not running.
// The fix for absent and nodaemon is dockerFix's, by `here`'s system.
export function dockerVerdict(compose, info, here = {}) {
  const ended = r => r && !r.error && !r.timedOut && (r.status ?? r.code) === 0
  if (compose?.error?.code === 'ENOENT' && here.link) {
    const why = dockerStopped(here)
    return { kind: 'stopped', why, line: `${why}: ${dockerFix('stopped', here)}, then run this again` }
  }
  if (compose?.error?.code === 'ENOENT') return { kind: 'absent', why: 'no Docker here', line: `no Docker here (no docker command): ${dockerFix('absent', here)}, or leave out --docker` }
  if (!ended(compose)) return { kind: 'nocompose', why: 'no docker compose here', line: 'docker compose does not answer here: install Docker\'s compose plugin, or leave out --docker' }
  const version = String(compose.stdout ?? '').trim().split('\n')[0]
  if (ended(info)) return { ok: true, kind: 'ok', compose: version }
  if (/permission denied/i.test(`${info?.stderr ?? ''}${info?.stdout ?? ''}`)) {
    return {
      kind: 'refused',
      why: 'Docker refuses this shell',
      line: 'Docker refuses this shell (permission denied): after joining the docker group, log in again (or run newgrp docker), then run this again',
    }
  }
  return { kind: 'nodaemon', why: 'Docker\'s daemon does not answer', line: `Docker's daemon does not answer: ${dockerFix('nodaemon', here)}, then run this again` }
}
// The first `docker` on a PATH that is a link to a path that is not there, as `{ path }`, or null.
// A docker found before it that is not such a link ends the search: that one is what runs.
export function dockerLink(path, { lstat = lstatSync, stat = statSync } = {}) {
  for (const dir of String(path ?? '').split(delimiter).filter(Boolean)) {
    const file = join(dir, 'docker')
    let entry
    try { entry = lstat(file) } catch { continue }
    if (!entry.isSymbolicLink()) return null
    try { stat(file) } catch (err) { if (err.code === 'ENOENT') return { path: file } }
    return null
  }
  return null
}
// Where Docker is likely Docker Desktop: macOS, Windows and WSL. In WSL it cannot be told from
// Docker Engine run there.
export const dockerDesktop = ({ platform, wsl }) => platform === 'darwin' || platform === 'win32' || Boolean(wsl)
// The few words for a docker link to a path that is not there, which is how Docker Desktop's link
// reads in WSL when Desktop is not running; elsewhere the link itself is what is said.
const LINK_GONE = 'the docker command is a link to a path that is not there'
const linuxSide = ({ platform, wsl }) => platform === 'linux' && Boolean(wsl)
export const dockerStopped = system => (linuxSide(system) ? `Docker Desktop is not running (${LINK_GONE})` : LINK_GONE)
// What gets Docker answering, by dockerVerdict's kind and the system. No docker command (absent)
// or a daemon that does not answer (nodaemon): Docker Desktop's words on macOS and Windows, Docker's
// in WSL (Docker Engine may run there), Docker or its service on Linux. A docker link to a path that
// is not there (stopped): start Docker Desktop in WSL, else repair or reinstall Docker Desktop, or
// Docker on Linux. dockerVerdict's `--docker` line and doctor's docker line take stopped, absent and
// nodaemon from here; setup's step 2 and start's stops where Docker does not answer take every kind.
// In WSL on x86_64 or arm64 only the no-way-remembered stop of setup and of start is met.
export function dockerFix(kind, system) {
  const desktop = dockerDesktop(system)
  const app = system.platform === 'darwin' || system.platform === 'win32'
  if (kind === 'nocompose') return 'install Docker\'s compose plugin'
  if (kind === 'refused') return 'log in again after joining the docker group'
  if (kind === 'absent') return app ? 'install Docker Desktop' : 'install Docker'
  if (kind === 'stopped') return linuxSide(system) ? 'start Docker Desktop' : desktop ? 'repair or reinstall Docker Desktop' : 'repair or reinstall Docker'
  return app ? 'start Docker Desktop' : linuxSide(system) ? 'start Docker' : 'start Docker (its service)'
}

// --- the way start takes ---

// The file that marks a data folder as this stack's, and the stores whose folders hold the native
// stack's data. Native data is a marked folder whose stores hold something: `list` gives a folder's
// entries (readdirSync), and throws for one that is not there.
export const DATA_MARK = '.skyggn-grafana'
export const NATIVE_STORES = ['prometheus', 'loki', 'tempo']
export function nativeDataIn(data, list = readdirSync) {
  try { if (!list(data).includes(DATA_MARK)) return false } catch { return false }
  return NATIVE_STORES.some(s => { try { return list(join(data, s)).length > 0 } catch { return false } })
}

// This command's compose project, whose volumes are `<project>_<name>`: COMPOSE_PROJECT_NAME, else
// the compose file's own name.
export const composeProjectOf = (env, composeText) => env.COMPOSE_PROJECT_NAME || (/^name: *(\S+)/m.exec(composeText ?? '')?.[1] ?? 'grafana')
// Whether `docker volume ls --format {{.Name}}`'s answer holds a volume of that project.
export const holdsVolumes = (stdout, project) => String(stdout ?? '').split('\n').some(v => v.trim().startsWith(`${project}_`))

// The way `start` takes, judged once for start, setup's default and doctor's docker and native
// lines. `f`:
//   native, docker   the flags;
//   ours             how many services of this command's native stack run (a stack partly up);
//   saved            the way the config file remembers, or undefined;
//   nativeHere       whether the native stack runs on this machine (runsNatively);
//   verdict          dockerVerdict's answer;
//   nativeData       whether the native stores' folders hold data (nativeDataIn);
//   volumes          whether this command's Docker volumes are there: asked only while Docker
//                    answers, and read only then.
// In order: a flag; a native stack of this command's partly up (start finishes it); the saved way
// (a native one passed over where the native stack cannot run); with none saved, where the data
// is (native data, or Docker's volumes); with none saved and no native data, a docker command that
// is there and does not answer stops start where the native stack can run, which never picks a way
// while Docker is installed and down; then Docker when it answers, else the native stack.
// Gives `{ way, by }`, and `stop` with a kind when start stops instead: `native-only` (--native
// where it cannot run), `docker` (Docker does not answer where start needs it: --docker, the saved
// way, or, by `docker down`, a docker command here with no way saved and no native data), `both`
// (data natively and in Docker's volumes), `none` (no Docker, and no native stack here). `way` is
// null for `both` and for `docker down`, where start takes neither way until it is told.
// `platform` is the system's (process.platform for start, the facts' for setup and doctor). On a Mac
// where the native stack runs (macNative) the native stack is the default: with no way remembered,
// Docker's volumes are asked for whenever Docker answers, and only they, or native data beside them,
// take start elsewhere; a docker command that is there and does not answer gives the native stack
// by `docker down`, which start does not remember, so a later start with Docker answering still
// finds a stack kept in Docker; no docker command, or nothing anywhere, gives it by `default`.
export const macNative = f => f.platform === 'darwin' && Boolean(f.nativeHere)
export function startWay(f) {
  // Docker is asked only where the answer turns on it: `verdict` may be a getter
  const ok = () => f.verdict?.ok === true
  const docker = by => (ok() ? { way: 'docker', by } : { way: 'docker', by, stop: 'docker' })
  if (f.native) return f.nativeHere ? { way: 'native', by: 'flag' } : { way: 'native', by: 'flag', stop: 'native-only' }
  if (f.docker) return docker('flag')
  if (f.ours > 0) return { way: 'native', by: 'partly up' }
  if (f.saved === 'docker') return docker('saved')
  if (f.saved === 'native' && f.nativeHere) return { way: 'native', by: 'saved' }
  if (f.saved === undefined && macNative(f)) {
    const nativeData = Boolean(f.nativeData)
    if (ok()) {
      if (nativeData && f.volumes === true) return { way: null, by: 'data', stop: 'both' }
      if (f.volumes === true) return { way: 'docker', by: 'data' }
      return { way: 'native', by: nativeData ? 'data' : 'default' }
    }
    return { way: 'native', by: f.verdict?.kind === 'absent' ? 'default' : 'docker down' }
  }
  // with no way remembered, where the data is says where the stack ran
  if (f.saved === undefined) {
    const nativeData = Boolean(f.nativeHere && f.nativeData)
    if (nativeData && f.volumes === true && ok()) return { way: null, by: 'data', stop: 'both' }
    if (nativeData) return { way: 'native', by: 'data' }
    if (f.volumes === true && ok()) return { way: 'docker', by: 'data' }
    if (f.nativeHere && !ok() && f.verdict?.kind !== 'absent') return { way: null, by: 'docker down', stop: 'docker' }
  }
  if (ok()) return { way: 'docker', by: 'docker answers' }
  if (f.nativeHere) return { way: 'native', by: 'no docker' }
  return { way: 'docker', by: 'no docker', stop: 'none' }
}
// start's line where the stack's data is both in the native data folder and in this command's Docker
// volumes, with no way remembered: start stops with it, and doctor's docker line says it.
// start's line on a Mac where the native stack runs, with no way remembered and no native data, when
// a docker command is there and does not answer (`why` and `kind`, dockerVerdict's; with no compose,
// what is missing is its plugin): start runs the native stack, remembers no way, and says where a
// stack kept in Docker still is.
export const volumesUnseen = (why, kind) => `${why}, so Docker's volumes were not looked at: start --docker runs a stack kept there, once ${kind === 'nocompose' ? 'Docker\'s compose plugin is installed' : 'Docker answers'}`
export const bothLine = (data, project) => `the stack's data is both in ${data} (natively) and in Docker's volumes (compose project ${project}): start --native or start --docker says which to start`

// Whether startWay's answer turns on the volumes, so they are worth asking Docker for: Docker
// answers, nothing before them decides, and the native stores hold data (with none, a Docker that
// answers is the way whether or not its volumes are there); on a Mac where the native stack runs,
// whatever the native stores hold.
export const wayNeedsVolumes = f => !f.native && !f.docker && !(f.ours > 0) && f.saved === undefined &&
  Boolean(f.nativeHere && (f.nativeData || macNative(f))) && f.verdict?.ok === true

// --- the Node they run on ---

// The oldest Node the command, doctor and setup are run on, and the line an older one gets.
export const NODE_LEAST = '22.18'
export const NODE_NEEDS = `Node ${NODE_LEAST} or later`
// A version as Node gives it (with or without its v) is older than NODE_LEAST.
export function nodeOld(version) {
  const [major, minor] = String(version).replace(/^v/, '').split('.').map(n => Number(n) || 0)
  const [m0, n0] = NODE_LEAST.split('.').map(Number)
  return major < m0 || (major === m0 && minor < n0)
}
export const nodeLine = version => `${String(version).replace(/^v/, '')}: the stack's command, doctor and setup run on ${NODE_NEEDS}: nodejs.org, or nvm`

// --- a Claude Code here ---

// Where no claude is on the PATH: what runs Claude Code here, as doctor's claude line and setup's
// first step say it: `{ kind, here, text }`, `here` true where a Desktop app is there to run one
// (`desktop`: one of desktopFolders is there). A Claude Code loads skyggn when its own settings name
// this folder: setup writes the settings of the Claude Code that runs here, and one on Windows
// itself reads its own settings.
export function claudeAbsent({ platform, wsl, desktop }) {
  if (platform === 'darwin' && desktop) return { kind: 'none-mac', here: true, text: 'none on the PATH: the Desktop app brings its own, and the pane\'s foot says skyggn\'s version there' }
  if (platform === 'darwin') return { kind: 'none', here: false, text: 'none on the PATH: install Claude Code, or the Desktop app' }
  if (wsl && desktop) return { kind: 'none-desktop', here: true, text: 'none on the PATH: the Desktop app runs its own Claude Code here, and the pane\'s foot says skyggn\'s version there' }
  if (wsl) return { kind: 'none-wsl', here: false, text: 'none in WSL: install Claude Code here as on Ubuntu and run node scripts/grafana.mjs setup, which writes the settings of the Claude Code that runs here, and one on Windows itself reads its own (docs/runbook.md, 1)' }
  return { kind: 'none', here: false, text: 'none on the PATH: install Claude Code' }
}
// Where a Desktop app's Claude Code is looked for: the app in /Applications or ~/Applications on
// macOS; in WSL, the folder of the engine the Windows app runs there.
export const desktopFolders = (platform, home) => (platform === 'darwin'
  ? ['/Applications/Claude.app', join(home, 'Applications', 'Claude.app')]
  : [join(home, '.claude', 'remote')])

// --- Claude Code's managed settings ---

// The managed settings file of this system, read and never written: by Claude Code's documentation
// its keys win over every file of the person's, so a managed OTEL_* takes the place of the one on
// writes, and a managed CLAUDE_CODE_ENABLE_TELEMETRY at an off value turns Claude Code's own export
// off whatever on writes. SKYGGN_GRAFANA_MANAGED_SETTINGS names another file in its place; null where
// none is known.
export function managedSettingsFile(platform = process.platform, env = process.env) {
  if (isSet(env, 'SKYGGN_GRAFANA_MANAGED_SETTINGS')) return env.SKYGGN_GRAFANA_MANAGED_SETTINGS
  if (platform === 'linux') return '/etc/claude-code/managed-settings.json'
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode/managed-settings.json'
  return null
}
// The env that file and the `managed-settings.d` folder beside it give Claude Code, merged as its
// documentation says: the file first, then every `*.json` of the folder in alphabetical order (none
// whose name starts with a dot), each variable from the last that sets it. `read` gives a file's
// text and `list` a folder's names; a file or folder that is not there or cannot be read gives
// nothing, a file whose text is empty or only whitespace counts as `{}` (Claude Code counts an empty
// one so), and a file whose text is not a JSON object gives nothing and is named in `unread`.
// Gives `{ env: { name: { value, file } }, unread: [file] }`. Claude Code's other managed sources are
// not read: server-managed settings, MDM profiles, the Windows registry, and the Windows file and its
// `managed-settings.d` in `C:\Program Files\ClaudeCode\`. Once `wslInheritsWindowsSettings` is on, a
// Claude Code in WSL reads the Windows ones, and `/etc/claude-code/` only when no
// Windows admin document is there (its managed settings page).
export function managedRead(file, { read = f => readFileSync(f, 'utf8'), list = readdirSync } = {}) {
  const env = {}
  const unread = []
  const take = f => {
    let text
    try { text = read(f) } catch { return }
    if (!String(text).trim()) return
    let data
    try { data = JSON.parse(text) } catch { unread.push(f); return }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { unread.push(f); return }
    const block = data.env
    if (!block || typeof block !== 'object' || Array.isArray(block)) return
    for (const [name, value] of Object.entries(block)) env[name] = { value, file: f }
  }
  take(file)
  const dir = join(dirname(file), 'managed-settings.d')
  let names = []
  try { names = list(dir) } catch {}
  for (const name of names.filter(n => n.endsWith('.json') && !n.startsWith('.')).sort()) take(join(dir, name))
  return { env, unread }
}
// The env alone, as managedRead gives it.
export const managedEnv = (file, io) => managedRead(file, io).env
// The OTEL_ keys that env sets, by name alone (a value may hold a header).
export const managedOtel = env => Object.keys(env).filter(k => /^OTEL_/.test(k)).sort()
// Whether it turns Claude Code's telemetry off: CLAUDE_CODE_ENABLE_TELEMETRY at an off value, `0`,
// `false`, `no` or `off` in any casing, as Claude Code's documentation reads a variable that turns
// a behavior on or off. The value is read for that alone.
export function managedTelemetryOff(env) {
  const v = env.CLAUDE_CODE_ENABLE_TELEMETRY?.value
  return v !== undefined && v !== null && ['0', 'false', 'no', 'off'].includes(String(v).trim().toLowerCase())
}
// The line doctor's export line, on and start say of that env, or null: the off line, else the
// OTEL_ keys' line, each naming the files that set what it says; then, for the files that are not
// a JSON object (`unread`), the line that names them.
export function managedSaid(env, unread = []) {
  const keys = managedOtel(env)
  const said = managedTelemetryOff(env) ? managedOffLine(env.CLAUDE_CODE_ENABLE_TELEMETRY.file)
    : keys.length ? managedLine([...new Set(keys.map(k => env[k].file))], keys) : null
  return [said, unread.length ? managedUnreadLine(unread) : null].filter(Boolean).join('; ') || null
}
const these = list => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0])
// The line for managed files whose text is not a JSON object: by Claude Code's managed settings
// page, Claude Code refuses to start while such a file is there.
export const managedUnreadLine = files => `${these(files)} ${files.length > 1 ? 'are not JSON objects: Claude Code refuses to start while they are' : 'is not a JSON object: Claude Code refuses to start while it is'} there`
// The line where it turns the telemetry off: Claude Code's own export stops, and skyggn's own records
// still go.
export const managedOffLine = file => `${file} turns Claude Code's telemetry off (CLAUDE_CODE_ENABLE_TELEMETRY): Claude Code's managed settings win over yours, as its documentation says, so Claude Code's own export, from the env keys skyggn writes, sends nothing here; skyggn's own records (the mod's otlpEndpoint) still go`
// The line where it sets an OTEL_ key, and does not turn the telemetry off: `files` is one file or
// a list of them. By Claude Code's monitoring page, a managed OTEL_EXPORTER_OTLP_ENDPOINT,
// OTEL_EXPORTER_OTLP_PROTOCOL or credential key (OTEL_EXPORTER_OTLP_HEADERS, _CLIENT_KEY,
// _CLIENT_CERTIFICATE, or one signal's own) removes the developer-set keys that conflict with it; for
// the other keys (an exporter selector, which follows per-key precedence, a signal's own endpoint or
// protocol, the temporality preference) the page gives no such removal, beyond detailed beta tracing's
// BETA_TRACING_ENDPOINT, which the line leaves out: the line says the removal of the first kind only,
// naming those keys where the files set both kinds.
export const managedLine = (files, keys) => {
  const where = [files].flat()
  const otlp = keys.filter(k => /^OTEL_EXPORTER_OTLP_(?:ENDPOINT|PROTOCOL|(?:(?:METRICS|LOGS|TRACES)_)?(?:HEADERS|CLIENT_KEY|CLIENT_CERTIFICATE))$/.test(k))
  const them = otlp.length === keys.length ? (keys.length > 1 ? 'them' : 'it') : these(otlp)
  const removes = otlp.length ? `, and removes the developer-set keys that conflict with ${them}, by Claude Code's rules` : ''
  return `${these(where)} ${where.length > 1 ? 'set' : 'sets'} ${these(keys)}: Claude Code's managed settings win over yours, as its documentation says, so Claude Code's own export takes ${keys.length > 1 ? 'these' : 'this'} from there, not from the env keys on writes${removes}; skyggn's own records (the mod's otlpEndpoint) still go as on writes them`
}

// --- Claude Code's settings folder ---

// Claude Code reads its settings in CLAUDE_CONFIG_DIR's folder while that is set; the commands that
// write the settings file write SKYGGN_GRAFANA_SETTINGS's file, else ~/.claude/settings.json. So
// while the one is set (not empty) and the other is not, they refuse with this line; else null.
export function configDirRefusal(env = process.env) {
  const dir = env.CLAUDE_CONFIG_DIR
  if (!isSet(env, 'CLAUDE_CONFIG_DIR') || isSet(env, 'SKYGGN_GRAFANA_SETTINGS')) return null
  const arg = shellArg(join(resolve(dir), 'settings.json'))
  return `CLAUDE_CONFIG_DIR is set, so Claude Code reads its settings in ${resolve(dir)}: put export SKYGGN_GRAFANA_SETTINGS=${arg} in your shell's profile, so every command writes the file Claude Code reads`
}

// --- skyggn installed by name, and a clone ---

// Claude Code's ids for skyggn: installed by name from its own marketplace, and loaded from a folder
// (a clone named in CLAUDE_CODE_PLUGIN_DIRS, or --plugin-dir).
export const INSTALLED_ID = 'skyggn@skyggn'
export const CLONE_ID = 'skyggn@inline'
// Where a command that needs a clone points.
export const CLONE_HOW = 'clone skyggn and run setup there (README.md, Install)'

// The plugins folders this shell can name, each holding Claude Code's copies installed by name
// under cache/: CLAUDE_CODE_PLUGIN_CACHE_DIR's, the one in CLAUDE_CONFIG_DIR's folder, and
// ~/.claude/plugins. A leading ~ in CLAUDE_CODE_PLUGIN_CACHE_DIR is home, as Claude Code reads it.
const expandHome = (p, home) => (p === '~' ? home : p.startsWith('~/') ? join(home, p.slice(2)) : p)
export function pluginsRoots(env, home) {
  return [...new Set([
    ...(isSet(env, 'CLAUDE_CODE_PLUGIN_CACHE_DIR') ? [resolve(expandHome(env.CLAUDE_CODE_PLUGIN_CACHE_DIR, home))] : []),
    ...(isSet(env, 'CLAUDE_CONFIG_DIR') ? [join(resolve(env.CLAUDE_CONFIG_DIR), 'plugins')] : []),
    join(home, '.claude', 'plugins'),
  ])]
}

// Whether a folder, by its real path, is a copy installed by name: inside the cache of one of those
// plugins folders, each read through `real` (a real path) too.
export function insideInstalled(folder, env, home, real = p => p) {
  return pluginsRoots(env, home).some(root => {
    const cache = real(join(root, 'cache')) ?? join(root, 'cache')
    return folder.startsWith(cache + sep)
  })
}

// What the parsed settings say of the two copies: whether the one installed by name is on, whether
// a clone is turned off (which lets the installed copy load), and the options each reads. The
// installed copy reads its own key alone; a clone reads `skyggn`, then `skyggn@inline` over it, key
// by key, as Claude Code merges them.
export function copiesOf(data) {
  const optionsOf = id => {
    const o = valueAt(data, ['pluginConfigs', id, 'options'])
    return isObject(o) ? o : undefined
  }
  const [plain, inline] = [optionsOf('skyggn'), optionsOf(CLONE_ID)]
  return {
    installed: valueAt(data, ['enabledPlugins', INSTALLED_ID]) === true,
    cloneOff: valueAt(data, ['enabledPlugins', CLONE_ID]) === false,
    installedOptions: optionsOf(INSTALLED_ID),
    cloneOptions: plain || inline ? { ...plain, ...inline } : undefined,
  }
}

// Whether the copy installed by name is the one that loads, by the settings' text: it is on, or this
// folder is that copy (`inside`), and no folder in CLAUDE_CODE_PLUGIN_DIRS is a skyggn (`isSkyggn` of
// its path), or a clone is turned off. False for a file that cannot be read.
export function installedAlone(text, isSkyggn, home, inside = false) {
  let data
  try { data = parseSettings(text) } catch { return false }
  const c = copiesOf(data)
  if (!c.installed && !inside) return false
  if (c.cloneOff) return true
  const dirs = valueAt(data, ['env', 'CLAUDE_CODE_PLUGIN_DIRS'])
  return !(typeof dirs === 'string' && dirs.split(delimiter).filter(Boolean).some(p => isSkyggn(resolve(expandHome(p, home)))))
}

// What on and start say while the copy installed by name is the one that loads: they write a clone's
// options, and that copy sends where its own says. `port` is the collector's OTLP HTTP port, `inside` whether
// the command runs from the installed copy, where setup refuses. `readsItsOwn` is in setup's last line too.
export const readsItsOwn = port => `reads its own options, which on and start do not write: its records reach this stack while its otlpEndpoint, set in /config, is http://127.0.0.1:${port}`
export const installedReads = (port, inside = false) => `skyggn installed by name (${INSTALLED_ID}) ${readsItsOwn(port)}; ${inside
  ? `for a clone in its place, ${CLONE_HOW}`
  : 'node scripts/grafana.mjs setup loads this folder in its place'}`

// What on, start, setup and doctor say while the settings turn a clone off (enabledPlugins), which
// setup does not change: `file` as shown, `installed` whether the copy installed by name is on,
// `named` whether the file names this folder.
export const cloneOffLine = (file, installed, named = false) => `${file} ${named ? 'names this folder, but ' : ''}turns ${CLONE_ID} off, so ${installed
  ? `skyggn installed by name (${INSTALLED_ID}) loads in this folder's place`
  : 'this folder does not load'}: take enabledPlugins."${CLONE_ID}" out`

// What setup and start say run from a copy installed by name, which Claude Code replaces at an update.
export const INSIDE_INSTALLED = `this folder is skyggn installed by name, which Claude Code replaces at each update: ${CLONE_HOW}`

// A token's shape: one line, no spaces and no other key (a tab, an arrow's escape, a paste marker),
// at most 4096. `{ token }`, or `{ refused }`, one line that never repeats it.
function tokenShape(raw) {
  const lines = String(raw ?? '').split(/\r?\n/).filter(l => l.trim() !== '')
  if (!lines.length) return { refused: 'nothing given: no token written' }
  if (lines.length > 1) return { refused: 'more than one line came: nothing written, and nothing of it was shown' }
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(lines[0].replace(/\r$/, '')) || /\t/.test(lines[0])) return { refused: 'the token holds a key that is no letter, digit or sign (a tab, an arrow, an escape): nothing written' }
  const t = lines[0].trim()
  if (/^(basic|bearer)\s|^authorization\s*:/i.test(t)) return { refused: 'that looks like a whole header: the token alone goes here, nothing written' }
  if (/\s/.test(t)) return { refused: 'the token is one line with no spaces: nothing written' }
  if (t.length > 4096) return { refused: 'that is longer than a token: nothing written' }
  return { token: t }
}

// The token from what was typed or piped in: its shape, and neither the instance id (digits alone)
// nor Grafana's Basic value (the id and the token together, in base64).
export function tokenFrom(raw) {
  const got = tokenShape(raw)
  if (got.refused) return got
  const t = got.token
  if (/^\d+$/.test(t)) return { refused: 'that is digits alone, as the instance id is (--user takes it): the token goes here, nothing written' }
  if (t.length >= 8 && t.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(t)) {
    const text = Buffer.from(t, 'base64').toString('utf8')
    if (/^\d+:[\x21-\x7e]+$/.test(text)) return { refused: 'that is the id and the token together, as Grafana shows them for a header: the token alone goes here, nothing written' }
  }
  return { token: t }
}

// Whether a file's text has a token's shape, for token --remove: one line, no spaces.
export const holdsOneToken = text => tokenShape(text).token !== undefined

// The token written so no one else may read it at any moment: a folder made 700 when missing, a
// file of its own made 600 from its first byte (an exclusive create, which never follows a link),
// written, synced, then renamed over the file, so Alloy never reads it half written. `fs` is
// node:fs (a spec hands a recording one). Hands back the first folder it made, or undefined.
export function writeSecret(file, text, fs, pid = process.pid) {
  const dir = dirname(file)
  const made = fs.existsSync(dir) ? undefined : fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const tmp = tempFor(file, pid)
  let fd
  let mine = false
  try {
    fd = fs.openSync(tmp, 'wx', 0o600)
    mine = true
    fs.writeSync(fd, `${text}\n`)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = undefined
    fs.renameSync(tmp, file)
  } catch (err) {
    if (fd !== undefined) try { fs.closeSync(fd) } catch {}
    // only a file this write made is taken away: one that was there is not this write's
    if (mine) try { fs.rmSync(tmp, { force: true }) } catch {}
    throw err
  }
  return made
}
// The temporary file a write goes through, beside the file: <file>.skyggn-<pid>.tmp
export const tempFor = (file, pid) => `${file}.skyggn-${pid}.tmp`
// The temporary files of earlier writes that ended before their rename (a kill), among a folder's
// names, with the pid each was written by.
export function staleTemps(names, file) {
  const base = file.slice(dirname(file).length + 1)
  return names.flatMap(n => (n.startsWith(`${base}.skyggn-`) && /^\d+\.tmp$/.test(n.slice(base.length + 8)) ? [{ name: n, pid: Number(n.slice(base.length + 8, -4)) }] : []))
}

// One line when the token cannot be written to `file`, null when it can. `file` and `dir` are their
// lstat and stat (undefined when missing), `uid` the person's (undefined where there is none);
// `near`, when the folder is missing, the nearest one that is there ({ path, st }), held to the
// same rule, since the folders made in it could be swapped by others.
export function writeRefusal(file, st, dirSt, uid, yes, near) {
  const [dir, d] = dirSt || !near ? [dirname(file), dirSt] : [near.path, near.st]
  if (d && !d.isDirectory()) return `${dir} is not a folder: nothing written`
  if (d && uid !== undefined && d.uid !== uid) return `${dir} is not yours (owner uid ${d.uid}): put the token in a folder of your own (--token-file <file>), nothing written`
  if (d && d.mode & 0o022) return `${dir} can be changed by others: chmod 700 ${shellPath(dir)}, then run this again`
  if (!st) return null
  if (st.isSymbolicLink()) return `${file} is a link: nothing written; write the file it points to, or remove the link`
  if (!st.isFile()) return `${file} is not a plain file: nothing written`
  if (uid !== undefined && st.uid !== uid) return `${file} is not yours (owner uid ${st.uid}): nothing written`
  if (!yes) return `${file} is there already: token --yes replaces it`
  return null
}

// One line when `file` must not be deleted by token --remove, null when it may: only a plain file
// of the person's own (by lstat, so never a link) that holds one token. `text` is what it holds.
export function removeRefusal(file, st, uid, text) {
  if (st.isSymbolicLink()) return `${file} is a link: nothing deleted (remove the link itself if that is what you mean)`
  if (!st.isFile()) return `${file} is not a plain file: nothing deleted`
  if (uid !== undefined && st.uid !== uid) return `${file} is not yours (owner uid ${st.uid}): nothing deleted`
  if (!holdsOneToken(text)) return `${file} does not hold one token (one line, no spaces): nothing deleted`
  return null
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

// One line when the remote's address cannot be used, null when it can: never printed with what
// it holds before an @, after a ? or after a #, and a value that is no address is not printed at
// all (it may be the token, given in the address's place).
export function toRefusal(url, tokenFile = '~/.config/skyggn/remote.token', how = TOKEN_COMMAND) {
  const text = String(url ?? '').trim()
  let u
  try {
    u = new URL(text)
  } catch {
    if (holdsSecret(text) || /[@#]/.test(text)) return putLine(tokenFile, how)
    return '--to needs an address such as https://otlp-gateway-<region>.grafana.net/otlp'
  }
  if (u.username || u.password || u.search || u.hash || text.includes('#') || holdsSecret(text)) return putLine(tokenFile, how)
  if (u.protocol === 'https:') return null
  if (u.protocol === 'http:' && LOOPBACK.has(u.hostname)) return null
  // what was typed is never repeated: it may be the token behind a scheme of its own
  return '--to needs an https address (an http one only on 127.0.0.1 or localhost)'
}

// A user id cannot be told from a token in general: one that starts as Grafana's tokens do, or
// holds what a name would not (a colon, a space, a slash, an equals sign...), is taken for one.
const TOKEN_PREFIX = /^(glc|glsa)_/i
export function userRefusal(user, tokenFile) {
  if (typeof user !== 'string' || !user.trim()) return '--to needs --user <id> the first time: the instance id the remote gives'
  if (TOKEN_PREFIX.test(user.trim()) || !/^[A-Za-z0-9._@-]+$/.test(user.trim())) return `--user takes the id alone: the token goes in ${tokenFile}`
  return null
}

// What other users can do with a file of this mode, in the words a refusal says: read it (a read
// bit of the group or others), change it (a write bit), or both; run it, where only an execute bit
// is set; null where the mode gives them nothing.
export function othersCan(mode) {
  const read = mode & 0o044
  const write = mode & 0o022
  if (read && write) return 'can be read and changed by others'
  if (read) return 'can be read by others'
  if (write) return 'can be changed by others'
  return mode & 0o011 ? 'can be run by others' : null
}

// One line when Alloy must not read this token file, null when it may. `st` is the file's stat
// (following a link), undefined when there is none; `blank` whether it holds nothing but space;
// `how` the command that puts the token there.
export function tokenFileRefusal(file, st, uid, blank, how = TOKEN_COMMAND) {
  if (!st) return `no token file at ${file}: put the token in it with ${how} (or by hand, then chmod 600), then run this again`
  if (!st.isFile()) return `${file} is not a plain file: put the token in a file there, then run this again`
  if (uid !== undefined && st.uid !== uid) return `${file} is not yours (owner uid ${st.uid}): put the token in a file of your own, then run this again`
  const mode = st.mode & 0o777
  if (mode & 0o077) return `${file} ${othersCan(mode)} (mode ${mode.toString(8)}): chmod 600 ${shellPath(file)}, or ${how} --yes, then run this again`
  if (blank) return `${file} is empty: put the token in it with ${how} --yes, then run this again`
  return null
}

// The groups a run sends: --share, else what that remote's saved list holds, else none. Throws one line.
function shareOf(flags, had, tokenFile, how) {
  if (flags.share === undefined) return had?.share ?? []
  const { list, refusal } = parseGroups(flags.share, ownContract(), { tokenFile, how })
  if (refusal) throw new Error(refusal)
  return list
}

// The collector and forwarding this run asks for, from its flags and what the config file
// remembers: `{ collector, forward }`, collector undefined for the plain one, and `stores: 'off'`
// beside them when the stores are off (with them on, the key is not there). Throws one line. `here`
// is storesRefusal's: the system and the command.
export function wanted(flags, saved, cfg, here) {
  if (storesWanted(flags, saved) !== 'off') return wantedCollector(flags, saved, cfg)
  const no = storesRefusal(flags, saved, here)
  if (no) throw new Error(no)
  const want = wantedCollector(flags, saved, cfg)
  const line = l => (here?.what === 'up' ? UP_LINES[l] : l)
  if (!want.forward) throw new Error(line(NO_REMOTE_ALONE))
  // a new remote with no --share is asked for its list on a terminal; --yes never picks one
  const fresh = !saved.forward || saved.forward.url !== want.forward.url || saved.forward.user !== want.forward.user
  if (!want.forward.share.length && (flags.share !== undefined || !fresh || flags.yes)) throw new Error(line(NOTHING_TO_SEND))
  return { ...want, stores: 'off' }
}

function wantedCollector(flags, saved, cfg) {
  if (flags.plain) return { collector: undefined, forward: undefined }
  const had = saved.forward
  const tokenFile = tokenFileOf(cfg, flags['token-file'] ?? had?.tokenFile)
  const how = tokenCommand(cfg, tokenFile)
  // the label names this machine, not the remote: --label, else the remembered one, kept across a
  // new address; never a default
  if (flags.label !== undefined) {
    const no = labelRefusal(flags.label, tokenFile, how)
    if (no) throw new Error(no)
  }
  const label = flags.label ?? had?.label
  const labeled = f => (label ? { ...f, label } : f)
  if (flags.to !== undefined) {
    const no = toRefusal(flags.to, tokenFile, how)
    if (no) throw new Error(no)
    const user = flags.user ?? had?.user
    const bad = userRefusal(user, tokenFile)
    if (bad) throw new Error(bad)
    // the list is the remote's: another remote starts with none unless --share says otherwise
    const same = had && had.url === normalUrl(flags.to) && had.user === user.trim()
    return { collector: 'alloy', forward: labeled({ url: normalUrl(flags.to), user: user.trim(), tokenFile, share: shareOf(flags, same ? had : undefined, tokenFile, how) }) }
  }
  if ((flags.user !== undefined || flags['token-file'] !== undefined || flags.share !== undefined || flags.label !== undefined) && !flags.local) {
    if (!had) {
      const alone = what => flags[what] !== undefined && ['user', 'token-file', 'share', 'label'].every(f => f === what || flags[f] === undefined)
      throw new Error(alone('label') ? 'a label rides on forwarding: start --to <address> --user <id> --label <name> first'
        : alone('share') ? '--share goes with --to <address>' : '--user and --token-file go with --to <address>')
    }
    const bad = userRefusal(flags.user ?? had.user, tokenFile)
    if (bad) throw new Error(bad)
    // another user is another remote: it starts with none unless --share says otherwise, as --to does
    const user = (flags.user ?? had.user).trim()
    return { collector: 'alloy', forward: labeled({ url: had.url, user, tokenFile, share: shareOf(flags, user === had.user ? had : undefined, tokenFile, how) }) }
  }
  // --local stops forwarding alone: a plain collector stays as it is
  const collector = flags.alloy ? 'alloy' : saved.collector
  const forward = flags.local || collector !== 'alloy' || !had ? undefined : labeled({ url: had.url, user: had.user, tokenFile: had.tokenFile, share: shareOf(flags, had, tokenFile, how) })
  return { collector: collector === 'alloy' ? 'alloy' : undefined, forward }
}

// Whether two forwardings go to one remote: the same address, user and token file.
const oneRemote = (a, b) => Boolean(a && b) && a.url === b.url && a.user === b.user && a.tokenFile === b.tokenFile

// Whether a start must ask first: a new remote (none saved, or another address or user), or a list
// that gains a group. A list that only loses is told, not asked.
export const asksFirst = (want, saved) => Boolean(want.forward) && (!saved.forward || saved.forward.url !== want.forward.url || saved.forward.user !== want.forward.user ||
  want.forward.share.some(g => !saved.forward.share.includes(g)))

// The remote's lines, shown before a start asks: where, as whom, the label, the token's file, what
// may wait, and what never goes. Before the stack is started, so before it is known whether the
// queue will be a folder or Docker's volume. With the stores off (`alone`) nothing is kept here, and
// what goes is no copy: the head line says so.
export function forwardQuestion(fwd, { alone = false } = {}) {
  return [
    alone ? 'sending what you pick to a remote with Alloy alone; nothing is kept here:' : 'forwarding a copy of what the stack receives, the groups you pick:',
    `  to       ${hideSecrets(fwd.url)} as ${fwd.user}`,
    '  user     not a secret: it is saved and shown',
    ...(fwd.label ? [`  label    ${fwd.label}, as service.instance.id on every record: everyone who reads the remote sees it`] : []),
    '  never    identity (user.*, organization.*, identity.*, enduser.*) and words (prompt text, project names, commands)',
    `  token    read by Alloy from ${fwd.tokenFile}`,
    `  waiting  on disk while the remote is away: up to ${QUEUE_DISK}`,
  ]
}

// What a change of list starts and stops, one line a group, each started one with its line.
export function changeLines(contract, had, want) {
  const { starts, stops } = listChange(contract, had, want)
  const lineOf = name => groupsOf(contract).find(g => g.name === name).line
  return [...starts.map(g => `  starts   ${g}: ${lineOf(g)}`), ...stops.map(g => `  stops    ${g}`)]
}

// "usage starts", "usage, sessions start".
const turning = (list, verb) => `${listWords(list)} ${verb}${list.length === 1 ? 's' : ''}`

// The line a switch on a running stack says, null when the collector stays as it is. `had` and
// `want` are `{ collector, forward }`. A remote kept with the empty list runs as none. With the stores
// off (`want.stores`) there are none to stay up, and the line ends at the restart.
export function switchLine(had, want) {
  const was = had.collector === 'alloy' ? 'alloy' : 'plain'
  const now = want.collector === 'alloy' ? 'alloy' : 'plain'
  if (storesOff(want)) {
    const line = switchLine({ ...had, stores: undefined }, { ...want, stores: undefined })
    return line && line.replace(/, the stores stay up$/, '')
  }
  const stay = 'the stores stay up'
  if (was !== now) return now === 'alloy' ? `the collector becomes alloy: restarting it, ${stay}` : `the collector becomes the plain one again: restarting it, ${stay}`
  if (now === 'plain') return null
  const [a, b] = [had.forward, want.forward]
  if (!sends(had) && !sends(want)) return null
  if (!oneRemote(a, b)) return !sends(had) ? `forwarding starts: restarting alloy, ${stay}` : !sends(want) ? `forwarding stops: restarting alloy, ${stay}` : `forwarding changes: restarting alloy, ${stay}`
  const starts = b.share.filter(g => !a.share.includes(g))
  const stops = a.share.filter(g => !b.share.includes(g))
  const parts = []
  if (starts.length && stops.length) parts.push(`${listWords(starts)} start${starts.length === 1 ? 's' : ''} and ${turning(stops, 'stop')}`)
  else if (starts.length) parts.push(turning(starts, 'start'))
  else if (stops.length) parts.push(turning(stops, 'stop'))
  // the label goes only with something sent
  const [hadLabel, label] = [a.label, b.label]
  if (sends(want) && hadLabel !== label) parts.push(label ? `the label becomes ${label} (was ${hadLabel ?? 'none'})${hadLabel ? '' : ', as service.instance.id'}` : `the label is taken off (was ${hadLabel})`)
  return parts.length ? `${parts.join(' and ')}: restarting alloy, ${stay}` : null
}

export const shownName = (s, collector) => (s === 'otelcol' && collector === 'alloy' ? 'alloy' : s)

// What Alloy's own /metrics says of the remote's exporter: what waits (bytes), what was sent and
// refused since it started, what was dropped for good by its reason, and every attempt by its
// answer. Null when no such exporter is there.
export function forwardState(text) {
  const mine = 'component_id="otelcol.exporter.otlphttp.forward"'
  const out = { waiting: 0, capacity: 0, sent: 0, full: 0, dropped: {}, attempts: {} }
  let seen = false
  for (const line of String(text ?? '').split('\n')) {
    if (line.startsWith('#') || !line.includes(mine)) continue
    const value = Number(line.slice(line.lastIndexOf(' ') + 1))
    if (!Number.isFinite(value)) continue
    const name = line.slice(0, line.indexOf('{'))
    const label = key => new RegExp(`[{,]${key}="([^"]*)"`).exec(line)?.[1]
    if (name === 'http_client_request_duration_seconds_count') {
      const k = label('http_response_status_code') ?? label('error_type') ?? '?'
      out.attempts[k] = (out.attempts[k] ?? 0) + value
      continue
    }
    if (!name.startsWith('otelcol_exporter_')) continue
    seen = true
    if (name === 'otelcol_exporter_queue_size') out.waiting += value
    else if (name === 'otelcol_exporter_queue_capacity') out.capacity += value
    else if (name.startsWith('otelcol_exporter_sent_')) out.sent += value
    else if (name.startsWith('otelcol_exporter_enqueue_failed_')) out.full += value
    else if (name.startsWith('otelcol_exporter_send_failed_')) {
      const k = label('error_type') ?? '?'
      out.dropped[k] = (out.dropped[k] ?? 0) + value
    }
  }
  return seen ? out : null
}

// The error types a remote's answer is counted under when it drops data for good.
const REFUSED = { Unauthenticated: '401', PermissionDenied: '403', InvalidArgument: '400', Unimplemented: '404', Unknown: '413 or another' }
const ANSWER = { 'net.OpError': 'no connection', 'context.deadlineExceededError': 'no answer in time' }
// an answer as a person reads it: a status code, plain words, or the type Alloy gave it named as one
const answerWord = k => (/^\d+$/.test(k) ? k : ANSWER[k] ?? `another error (${k})`)
const count = n => Math.round(n).toLocaleString('en-US')

// status's lines about the forwarding, read from the saved config: where it goes and its list; the
// list the running collector was started with when it is another (`running`, from the kind file);
// then, while something is sent, what Alloy says of it, or that it does not answer (`state` null).
// `where` is where the queue waits; `trouble` the token file's refusal when it has one now,
// `replaced` whether the file the container holds is no longer the one on disk.
export function forwardLines(fwd, state, { where, port, answers = true, trouble, replaced = false, running } = {}) {
  const pad = s => s.padEnd(13)
  const list = fwd.share ?? []
  const lines = [list.length
    ? `${pad('forward')}${hideSecrets(fwd.url)} as ${fwd.user}, sends ${listWords(list)}; token in ${fwd.tokenFile}`
    : `${pad('forward')}${hideSecrets(fwd.url)} as ${fwd.user}, sends nothing: share <groups> picks what goes`]
  const sameList = (x, y) => x.length === y.length && x.every(g => y.includes(g))
  if (running && !sameList(running, list)) lines.push(`${pad('  running')}${listWords(running)}: start sends the saved list`)
  if (!list.length) return lines
  if (fwd.label) lines.push(`${pad('  label')}${fwd.label}, as service.instance.id: label --none takes it off`)
  else if (list.includes('machine')) lines.push(`${pad('  label')}none: with machine on, two such machines are one at the remote`)
  // alloy goes on with the token it read last only while it answers with its forwarding running
  if (trouble) lines.push(`${pad('  token')}${trouble.slice(0, trouble.indexOf(': '))}: ${answers && state ? 'alloy goes on with the token it read last' : 'start needs it'}; fix it, or start --local`)
  else if (replaced) lines.push(`${pad('  token')}${fwd.tokenFile} is not the file alloy's container holds: start takes the new token`)
  if (!answers) return [...lines, `${pad('  state')}unknown: alloy does not answer on 127.0.0.1:${port}`]
  if (!state) return [...lines, `${pad('  state')}unknown: alloy on 127.0.0.1:${port} has no forwarding running`]
  lines.push(`${pad('  waiting')}${state.waiting ? bytes(state.waiting) : 'nothing'} in ${where}`)
  lines.push(`${pad('  forwarded')}${count(state.sent)} records since alloy started${state.full ? `; ${count(state.full)} refused, the queue full` : ''}`)
  const token = (state.dropped.Unauthenticated ?? 0) + (state.dropped.PermissionDenied ?? 0)
  if (token) lines.push(`${pad('  refused')}the token, ${count(token)} records dropped (HTTP ${state.dropped.Unauthenticated ? '401' : '403'}): put a valid one in ${fwd.tokenFile}`)
  const other = Object.entries(state.dropped).filter(([k]) => k !== 'Unauthenticated' && k !== 'PermissionDenied' && state.dropped[k])
  if (other.length) lines.push(`${pad('  dropped')}${other.map(([k, n]) => `${count(n)} (HTTP ${REFUSED[k] ?? k})`).join(', ')}: the remote refused them for good`)
  const tries = Object.entries(state.attempts).filter(([, n]) => n).map(([k, n]) => `${answerWord(k)} x${count(n)}`)
  if (tries.length) lines.push(`${pad('  answers')}${tries.join(', ')} since alloy started`)
  return lines
}

// What waits, in bytes: "474 B" below a kilobyte, else as size() says.
export const bytes = n => (n < 1e3 ? `${Math.round(n)} B` : size(n))

// --- what a remote is sent: named groups, read from the contract ---
//
// grafana/contract/records.v1.json lists every record the stack takes in (Claude Code's metrics,
// events and spans; skyggn's records and its point; the machine's figures) in one group each, and
// every attribute, span event and record field with its place: with its record, with a group, with
// two groups, always, words, never or label. A remote is sent what the groups chosen carry and
// nothing else: the remote's branch is rendered at start from the contract for the saved list by
// remoteBranch(), so a record, an attribute, a span event or a field the contract does not list for
// that list does not go. Every group is off until it is chosen; an empty list runs local.alloy, with
// no door to the remote. Identity and words never go.
//
//   CONTRACT, readContract(root)  the contract's path and its parsed contents
//   groupsOf(contract)            the groups in order: [{ name, line, drawn }]
//   parseGroups(text, contract)   a typed list (--share, share, the question's answer): { list } or { refusal }
//   listRefusal(contract, list)   null, or the one line that refuses a list (an unknown name, a name
//                                 twice, a group without one it needs, a group that sends nothing alone)
//   normalList(contract, list)    the list in the contract's order
//   listText(list), listWords(list)  usage,sessions or none; usage, sessions or nothing
//   listChange(contract, had, want)  { starts, stops }, each in the contract's order
//   groupLines(contract)          the question's lines: the groups a dashboard reads, then the rest
//   markOf(contract)              the mark's resource key: which groups this machine sends
//   carried(contract, list)       what the list carries, record by record, with the label and the mark apart
//   familyOf(contract)            each service's family: the prefix a build's longer name begins with
//   serviceOf(contract, name)     which service of the contract a sender's name is, or undefined: the
//                                 one place a name is judged
//   familyMatcher(contract, service)  a Loki matcher of a service's names: its key and its family's
//   safe(name)                    the name, when it can be written into a statement as it is; else throws
//   labelOf(contract)             the label's resource key and the variable the branch reads it from
//   remoteBranch(contract, list, { tag, next })  the Alloy text of the remote's branch for a list
//   FORWARD_BASE, BRANCH_START, BRANCH_END, BRANCH_ENTRY  the base template, the lines its branch
//                                 goes between, and the branch's first input
//   forwardText(base, contract, list)  the base with the remote's branch rendered for the list
//   aloneText(text)               forwardText's text with the stores cut out: what Alloy runs alone
//   shareList(contract, list, label)  what the list sends and what it does not, for share

export const CONTRACT = join('grafana', 'contract', 'records.v1.json')
export const readContract = root => JSON.parse(readFileSync(join(root, CONTRACT), 'utf8'))

// The groups, in the contract's order: name, the line a person reads, and whether a shipped
// dashboard reads it.
export function groupsOf(contract) {
  if (!Array.isArray(contract?.groups) || !contract.groups.length) throw new Error('the contract names no groups')
  return contract.groups.map(g => ({ name: safe(g.name), line: g.line, drawn: g.drawn === true }))
}
const groupNames = contract => groupsOf(contract).map(g => g.name)

// An item that is no group, as a refusal shows it: quoted when it is at most 32 plain printable
// characters and does not start as Grafana's tokens do, else said not to be shown. So a refusal is
// one line, sends no key to the terminal, and repeats no token.
const shownItem = item => (/^[\x20-\x7e]{0,32}$/.test(item) && !TOKEN_PREFIX.test(item.trim()) ? `"${hideSecrets(item)}"` : '(not shown: it is long, or holds what no name does)')

// The one line that refuses a list, or null. An empty list is no refusal: it sends nothing.
export function listRefusal(contract, list) {
  const names = groupNames(contract)
  if (!Array.isArray(list)) return `a list of groups, not ${typeof list}`
  for (const g of list) if (typeof g !== 'string' || !names.includes(g)) return `no group ${shownItem(String(g))}: the groups are ${names.join(', ')}`
  for (const g of names) if (list.filter(x => x === g).length > 1) return `${g} is named twice`
  for (const [g, need] of Object.entries(contract.needs ?? {})) {
    for (const n of need) if (!names.includes(n) || !names.includes(g)) throw new Error(`the contract's needs name "${names.includes(g) ? n : g}", no group`)
    const missing = need.filter(n => !list.includes(n))
    if (list.includes(g) && missing.length) return `${g} needs ${missing.join(' and ')}: its totals add up per session`
  }
  for (const g of contract.alone ?? []) {
    if (!names.includes(g)) throw new Error(`the contract's alone names "${g}", no group`)
    if (list.length === 1 && list[0] === g) {
      const line = contract.groups.find(x => x.name === g).line
      return `${g} alone sends nothing: it ${line.split(':')[0]}`
    }
  }
  return null
}

// A list as typed (--share, share <groups>, the question's answer): group names joined by commas,
// spaces and capitals tidied; none alone is the empty list. { list } in the contract's order, or
// { refusal } with one line. An item that starts as Grafana's tokens do is refused as the label
// refuses one, never repeated (`tokenFile` and `how` say where the token goes; `typed` false for
// the question's answer, which is in no shell's history); another is shown as shownItem says.
export function parseGroups(text, contract, { tokenFile = '~/.config/skyggn/remote.token', how = TOKEN_COMMAND, typed = true } = {}) {
  const names = groupNames(contract)
  const items = String(text ?? '').split(',').map(s => s.trim().toLowerCase())
  if (items.length === 1 && items[0] === 'none') return { list: [] }
  if (items.some(item => TOKEN_PREFIX.test(item))) {
    return { refusal: `a group is not a token: the token goes in ${tokenFile} (${how} puts it there)${typed ? '; one typed on the command line is in your shell\'s history, so take it out of there, and replace the token if others can read that history' : ''}` }
  }
  for (const item of items) if (!names.includes(item)) return { refusal: `no group ${shownItem(item)}: the groups are ${names.join(', ')}` }
  const refusal = listRefusal(contract, items)
  return refusal ? { refusal } : { list: normalList(contract, items) }
}

// A list in the contract's order, each name once. Throws on a name that is no group.
export function normalList(contract, list) {
  const names = groupNames(contract)
  for (const g of list) if (!names.includes(g)) throw new Error(`no group "${hideSecrets(String(g))}"`)
  return names.filter(g => list.includes(g))
}

export const listText = list => (list.length ? list.join(',') : 'none')
export const listWords = list => (list.length ? list.join(', ') : 'nothing')

// What a change of list starts and stops, each in the contract's order.
export function listChange(contract, had, want) {
  return { starts: normalList(contract, want.filter(g => !had.includes(g))), stops: normalList(contract, had.filter(g => !want.includes(g))) }
}

// The question's lines at a first start --to: each group a shipped dashboard reads, one line each,
// then the others under one heading.
export function groupLines(contract) {
  const groups = groupsOf(contract)
  const line = g => `  ${g.name.padEnd(14)}${g.line}`
  const rest = groups.filter(g => !g.drawn)
  return [...groups.filter(g => g.drawn).map(line), ...(rest.length ? ['no dashboard reads these:', ...rest.map(line)] : [])]
}

// The mark: the resource key a remote's copy says its groups under.
export function markOf(contract) {
  const m = contract.mark
  if (!m || typeof m.key !== 'string') throw new Error('the contract names no mark')
  return { key: safe(m.key) }
}

// Whether something placed at `place` goes under the groups `on`. Throws on a place the contract
// should not hold, so an entry its spec missed never passes silently.
function goesWith(place, on, names, what) {
  if (place === 'record' || place === 'always') return true
  if (place === 'words' || place === 'never' || place === 'label') return false
  if (typeof place === 'string' && names.includes(place)) return on.has(place)
  if (typeof place === 'string' && /^[a-z]+\+[a-z]+$/.test(place) && place.split('+').every(g => names.includes(g))) return place.split('+').every(g => on.has(g))
  throw new Error(`the contract places ${what} at ${JSON.stringify(place)}: no such place`)
}

// The masks a key's entry may carry: builtin-tools (a tool's name goes as itself when it is a
// built-in tool, else as mcp or other, unless the place of its whole value is on) and model-arn (a
// model's value that begins arn:, a cloud provider's resource name with the account's number in it,
// goes as what follows its last slash, whatever the list).
const MASKS = ['builtin-tools', 'model-arn']

// What a list carries, record by record: { resource: { service: [keys] }, records: [{ signal,
// service, name, body, status, keys, masked (the tool names masked), arns (the model names
// masked), events: [{ name, keys }] }], label, mark: { key,
// value }, cleared: { resource, scope, metrics, logs, traces } (the record fields that do not go),
// clearTrace, asks: [{ service, record, key, values }] }. A record goes when its group and every
// group it needs are on; a key on it when its place lets it. The label and the mark are apart from
// every service's resource keys, so a sender's own value of either never survives a keep_keys.
// Throws on a refused list, on a place it does not know, and on a name that could not be written
// into a statement as it is.
export function carried(contract, list) {
  const refusal = listRefusal(contract, list)
  if (refusal) throw new Error(refusal)
  const names = groupNames(contract)
  const on = new Set(list)
  const label = labelOf(contract)
  const mark = markOf(contract)
  const goes = (place, what) => goesWith(place, on, names, what)
  const keep = (attrs, where) => [...new Set(attrs.filter(a => goes(a.place, `${where} ${a.key}`)).map(a => safe(a.key)))]
  const records = []
  for (const r of contract.records) {
    if (!names.includes(r.group)) throw new Error(`the contract puts ${r.name} in ${JSON.stringify(r.group)}: no group`)
    for (const n of r.needs ?? []) if (!names.includes(n)) throw new Error(`${r.name} needs ${JSON.stringify(n)}: no group`)
    if (!on.has(r.group) || !(r.needs ?? []).every(n => on.has(n))) continue
    const shared = contract.services[r.service]?.shared?.[r.signal]
    if (!shared && !contract.services[r.service]) throw new Error(`${r.name} is of ${r.service}, no service`)
    const attrs = [...(shared ?? []), ...r.attributes]
    const keys = keep(attrs, r.name)
    for (const a of attrs) if (a.mask !== undefined && !MASKS.includes(a.mask)) throw new Error(`${r.name} ${a.key} is masked as ${JSON.stringify(a.mask)}: no such mask`)
    records.push({
      signal: r.signal, service: safe(r.service), name: safe(r.name), body: r.body ? safe(r.body) : undefined, status: r.status,
      keys,
      masked: [...new Set(attrs.filter(a => a.mask === 'builtin-tools' && keys.includes(a.key) && !goes(a.whole ?? 'never', `${r.name} ${a.key}'s whole name`)).map(a => a.key))],
      arns: [...new Set(attrs.filter(a => a.mask === 'model-arn' && keys.includes(a.key)).map(a => a.key))],
      events: (r.events ?? []).filter(e => goes(e.place, `${r.name} ${e.name}`)).map(e => ({ name: safe(e.name), keys: keep(e.attributes, `${r.name} ${e.name}`) })),
    })
  }
  const resource = {}
  for (const [service, s] of Object.entries(contract.services)) {
    if (!records.some(r => r.service === service)) continue
    resource[safe(service)] = keep(s.resource, service).filter(k => k !== label.key && k !== mark.key)
  }
  const cleared = {}
  for (const [kind, fields] of Object.entries(contract.fields ?? {})) cleared[kind] = fields.filter(f => !goes(f.place, `the ${kind} field ${f.field}`)).map(f => f.field)
  const asks = []
  for (const r of records) {
    for (const v of contract.records.find(x => x.signal === r.signal && x.service === r.service && x.name === r.name).valueNeeds ?? []) {
      for (const n of v.needs ?? []) if (!names.includes(n)) throw new Error(`${r.name}'s ${v.key} needs ${JSON.stringify(n)}: no group`)
      if ((v.needs ?? []).every(n => on.has(n))) continue
      if (!r.keys.includes(v.key) || !Array.isArray(v.is) || !v.is.length) throw new Error(`${r.name}'s ${v.key} cannot be held back by value: it is not one of its keys, or names no value`)
      asks.push({ service: r.service, record: r.name, key: safe(v.key), values: v.is.map(safe) })
    }
  }
  const clearTrace = records.some(r => r.signal === 'logs') && ['trace_id', 'span_id'].some(f => (cleared.logs ?? []).includes(f))
  return { resource, records, label, mark: { key: mark.key, value: normalList(contract, list).join(',') }, cleared, clearTrace, asks }
}

// A service's family (services[<key>].family in the contract): the names a build may give its export
// beside the service's own key, each beginning with the family's prefix (claude-code- for
// claude-code, so claude-code-desktop is Claude Code's). [{ service, prefix }], for every service
// that has one. Throws on a prefix that is not text, could not be written into a statement as it
// is, or does not begin with its own service's key and a hyphen (so no family reaches past its
// service: claude-code alone would take claude-codex); and on a family that would take another
// service's key, or another family's names (a prefix that begins another's), since serviceOf and
// the remote's statements, which run one after another, would then answer two ways.
export function familyOf(contract) {
  const out = []
  for (const [service, s] of Object.entries(contract.services)) {
    if (s.family === undefined) continue
    const prefix = s.family?.prefix
    if (typeof prefix !== 'string') throw new Error(`the contract's family of ${service} names no prefix`)
    safe(prefix)
    if (!prefix.startsWith(`${service}-`)) throw new Error(`the contract's family of ${service} begins "${prefix}": a family's prefix begins with its service and a hyphen, "${service}-"`)
    out.push({ service: safe(service), prefix })
  }
  for (const f of out) {
    const key = Object.keys(contract.services).find(k => k !== f.service && k.startsWith(f.prefix))
    if (key !== undefined) throw new Error(`the contract's family of ${f.service} begins "${f.prefix}", which takes the service ${key}: a family takes no other service's key`)
    const other = out.find(g => g !== f && g.prefix.startsWith(f.prefix))
    if (other) throw new Error(`the contract's family of ${f.service} begins "${f.prefix}", which takes the family of ${other.service} ("${other.prefix}"): no family's prefix begins another's`)
  }
  return out
}

// Which service of the contract a sender's name is: the service whose key it is, or whose family's
// prefix it begins with (as written: case counts); undefined for any other name, and for no name.
// The one place a name is judged: the remote's branch, share and status all ask it.
export function serviceOf(contract, name) {
  const families = familyOf(contract)
  if (typeof name !== 'string') return undefined
  if (Object.hasOwn(contract.services, name)) return name
  return families.find(f => name.startsWith(f.prefix))?.service
}

// A Loki or Prometheus matcher of the names serviceOf puts under `service` (every service with a
// family when none is given): service_name=~"claude-code|claude-code-.*", each `.` of a key or a
// prefix written [.] so it matches itself alone (a store's regular expression matches the whole
// value). Throws when no such service has a family.
export function familyMatcher(contract, service) {
  const families = familyOf(contract).filter(f => service === undefined || f.service === service)
  if (!families.length) throw new Error(`the contract names no family${service === undefined ? '' : ` of ${service}`}`)
  const dots = s => s.replaceAll('.', '[.]')
  return `service_name=~"${[...new Set(families.flatMap(f => [dots(f.service), `${dots(f.prefix)}.*`]))].join('|')}"`
}

// A name from the contract that is written into the remote's statements as it is: the name, or
// throws. status asks it of a name a store hands back before writing that into a question.
export function safe(s) {
  if (!/^[A-Za-z0-9_.-]+$/.test(s)) throw new Error(`the contract names "${s}": only letters, digits, _ . and - can be written into the remote's statements`)
  return s
}

// The contract's label: the resource key a remote is sent this machine's label under, and the
// variable the branch reads it from. Throws when the contract has none, or one that could not be
// written into a statement.
export function labelOf(contract) {
  const l = contract.label
  if (!l || typeof l.key !== 'string' || typeof l.env !== 'string') throw new Error('the contract names no label: its key and its variable')
  if (!/^SKYGGN_GRAFANA_[A-Z_]+$/.test(l.env)) throw new Error(`the contract names the variable "${l.env}": only SKYGGN_GRAFANA_ and capitals can be read`)
  return { key: safe(l.key), env: l.env }
}

// OTTL's string literal of a text, and Alloy's of an OTTL statement.
const ottlString = text => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
const alloyString = text => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
// The OTTL statement that holds identity back (IDENTITY_OTTL), as it is written between Alloy's quotes.
export const IDENTITY_STATEMENT = `delete_matching_keys(attributes, ${ottlString(IDENTITY_OTTL)})`
const IDENTITY_DELETE = alloyString(IDENTITY_STATEMENT)
const CONTEXTS = { metric: ['resource', 'scope', 'datapoint'], log: ['resource', 'scope', 'log'], trace: ['resource', 'scope', 'span', 'spanevent'] }
const SIGNAL = { metric: 'metrics', log: 'logs', trace: 'traces' }
const KINDS = ['metric', 'log', 'trace']

// A statement block of a transform: `kind` metric, log or trace. Never an empty one.
const block = (kind, context, statements) => {
  if (!statements.length) throw new Error(`an empty ${kind} block in the ${context} context`)
  return [
    `  ${kind}_statements {`,
    `    context    = "${context}"`,
    ...(statements.length === 1 && !statements[0].startsWith('`')
      ? [`    statements = [${statements[0]}]`]
      : ['    statements = [', ...statements.map(s => `      ${s},`), '    ]']),
    '  }',
  ].join('\n')
}
const outputTo = target => [
  '  output {',
  ...KINDS.map(k => `    ${SIGNAL[k].padEnd(7)} = [${target}]`),
  '  }',
].join('\n')
const raw = s => {
  if (s.includes('`')) throw new Error('a statement cannot hold a backtick')
  return `\`${s}\``
}
const keyList = keys => `[${keys.map(k => `"${k}"`).join(', ')}]`
// A comment of the branch, its words wrapped at 110 characters a line.
const comment = text => {
  const lines = ['//']
  for (const w of text.split(' ')) {
    if (lines.at(-1) !== '//' && `${lines.at(-1)} ${w}`.length > 110) lines.push('//')
    lines[lines.length - 1] += ` ${w}`
  }
  return lines
}
const either = (path, names) => (names.length === 1 ? `${path} == "${names[0]}"` : `(${names.map(n => `${path} == "${n}"`).join(' or ')})`)

// A record field that does not go, as the branch clears it: by the context it is read in. A field
// the contract holds back that is in neither table stops the rendering.
const CLEARS = {
  resource: { schema_url: 'set(schema_url, "")' },
  scope: { attributes: 'keep_keys(attributes, [])', name: 'set(name, "")', version: 'set(version, "")', schema_url: 'set(schema_url, "")' },
  metrics: { description: 'set(description, "")', metadata: 'keep_keys(metadata, [])' },
  logs: { event_name: 'set(event_name, "")', trace_id: 'set(trace_id, TraceID(0x00000000000000000000000000000000))', span_id: 'set(span_id, SpanID(0x0000000000000000))' },
  traces: { trace_state: 'set(trace_state, "")' },
}
// A field no statement can clear, and the step of the branch that keeps it from the remote: an
// exemplar's and a span link's attributes cannot be cleaned, so a point or a span with one is
// dropped (the identity filter, `filter`); a resource's entity refs have no path in the statements,
// so each resource is rebuilt from its attributes alone, which leaves them behind (remote_resource,
// `rebuild`), and leaves its dropped count behind too, as Alloy 1.22.0 does. A contract that lets
// one of them go is refused at render.
const DROPS = {
  metrics: { exemplars: { by: 'filter', path: 'datapoint', condition: 'Len(exemplars) > 0', why: 'its attributes cannot be cleaned' } },
  traces: { links: { by: 'filter', path: 'span', condition: 'Len(links) > 0', why: 'its attributes cannot be cleaned' } },
  resource: {
    entity_refs: { by: 'rebuild', why: 'no statement can reach them, and the rebuilt resource leaves them behind' },
    dropped_attributes_count: { by: 'rebuild', why: 'the rebuilt resource leaves it behind' },
  },
}
// A span's own ids are not in the table: a span goes only when they may go too.
const clearsOf = (kind, fields) => fields.map(f => {
  const s = CLEARS[kind]?.[f]
  if (s) return s
  if (DROPS[kind]?.[f]) return null
  throw new Error(`the contract holds back the ${kind} field ${f}, which the branch cannot clear`)
}).filter(Boolean)

const FORWARD_NEXT = 'otelcol.processor.batch.forward.input'

// The Alloy text of the remote's branch for a list, each step taking all three signals and handing
// them to the next alone (a step that takes a signal it has no output for refuses the door's batch):
// the remote's identity step (with the counter grid before its merge), its filter of exemplars and
// links, the rebuild of each resource from its attributes, the family's name step (when the contract
// has a family), the groups' filter of records and their transform of keys and fields, the label's
// step and the mark's, the last, which alone feeds `next`. `tag` is added to every
// component's label, so two branches can stand side by side. Throws on the empty list and on a
// refused one.
export function remoteBranch(contract, list, { tag = '', next = FORWARD_NEXT } = {}) {
  if (!/^[A-Za-z0-9_]*$/.test(tag)) throw new Error(`a branch's tag is letters, digits and _: not "${tag}"`)
  if (!/^[A-Za-z0-9_.]+$/.test(next)) throw new Error(`a branch's next step is a component's input: not "${next}"`)
  if (Array.isArray(list) && !list.length) throw new Error('an empty list sends nothing: the local template runs, with no branch')
  const c = carried(contract, list)
  const groups = normalList(contract, list)
  const families = familyOf(contract)
  const fieldPlace = (kind, field) => (contract.fields?.[kind] ?? []).find(f => f.field === field)?.place
  for (const [kind, drops] of Object.entries(DROPS)) {
    for (const [field, d] of Object.entries(drops)) if (fieldPlace(kind, field) !== 'never') throw new Error(`the contract lets the ${kind} field ${field} go: ${d.why}`)
  }
  const name = id => `${id}${tag}`
  const input = id => `otelcol.processor.${id.replace(' ', '.')}${tag}.input`
  const NAME_STEP = families.length > 0
  const out = []
  out.push([
    '// Identity never goes to a remote: held back again on the remote\'s path, whatever',
    '// SKYGGN_GRAFANA_IDENTITY says. No option forwards it.',
    `otelcol.processor.transform "${name('remote_identity')}" {`,
    '  // a statement that fails drops the batch, so nothing passes uncleaned',
    '  error_mode = "propagate"',
    '',
    ...Object.entries(CONTEXTS).flatMap(([kind, contexts]) => [
      // a point's keys, then a double counter's point on the grid before any merge of the remote's path (COUNTER_GRID)
      ...contexts.map(ctx => block(kind, ctx, [`"${IDENTITY_DELETE}"`, ...(ctx === 'datapoint' ? [raw(COUNTER_GRID)] : [])])),
      // points that only an identity key kept apart are one series now: made one (MERGE_STATEMENTS)
      ...(kind === 'metric' ? [block(kind, 'metric', MERGE_STATEMENTS.map(raw))] : []),
    ]),
    '',
    outputTo(input('filter remote_identity')),
    '}',
  ].join('\n'))
  out.push([
    '// An exemplar\'s and a span link\'s attributes cannot be cleaned: a point with an exemplar and a span',
    '// with a link do not go to a remote (Claude Code and skyggn send neither).',
    `otelcol.processor.filter "${name('remote_identity')}" {`,
    '  error_mode = "propagate"',
    '',
    '  metrics {',
    `    ${DROPS.metrics.exemplars.path} = [${raw(DROPS.metrics.exemplars.condition)}]`,
    '  }',
    '  traces {',
    `    ${DROPS.traces.links.path} = [${raw(DROPS.traces.links.condition)}]`,
    '  }',
    '',
    outputTo(input('groupbyattrs remote_resource')),
    '}',
  ].join('\n'))
  // DROPS' rebuild: with no keys each resource is made again from its attributes alone. With
  // Alloy 1.22.0, a scope's name, version and attributes, a metric's unit and description, its
  // points, a log with its ids and a span with its events go on under it as they came; a scope's schema
  // address does not (the groups' step clears it anyway), nor the resource's dropped count. Before the name step and the groups' steps,
  // so each reads a rebuilt resource, and before the groups' merge, which makes one the alike points
  // of two resources it may join.
  out.push([
    '// A resource\'s entity refs (a type and ids a sender may add beside its attributes) have no path in',
    '// the statements: each resource is rebuilt from its attributes alone, which leaves them behind, and',
    '// its dropped count with them.',
    `otelcol.processor.groupbyattrs "${name('remote_resource')}" {`,
    outputTo(input(NAME_STEP ? 'transform remote_name' : 'filter remote_groups')),
    '}',
  ].join('\n'))

  // A build may name its export by where it runs (claude-code-desktop): the remote's copy is sent
  // the service's own name. On the remote's copy alone (after the fan-out at the door), before the
  // groups' filter and keep_keys read service.name, and after remote_identity's merge, which joins
  // points within one resource, and the rebuild of each resource.
  if (NAME_STEP) {
    const svc = 'attributes["service.name"]'
    // IsString first: a resource with no name, or a name that is not text, stops at the first term
    const statements = families.map(f => raw(`set(${svc}, "${f.service}") where IsString(${svc}) and HasPrefix(${svc}, "${f.prefix}")`))
    out.push([
      ...families.map(f => `// ${f.service}'s records under a name that begins ${f.prefix} go on as ${f.service}: the longer name`),
      '// tells where the session ran, which the remote is not sent.',
      `otelcol.processor.transform "${name('remote_name')}" {`,
      '  // a statement that fails drops the batch, so no record passes with its longer name',
      '  error_mode = "propagate"',
      '',
      ...KINDS.map(kind => block(kind, 'resource', statements)),
      '',
      outputTo(input('filter remote_groups')),
      '}',
    ].join('\n'))
  }

  const of = signal => c.records.filter(r => r.signal === signal)
  const services = signal => [...new Set(of(signal).map(r => r.service))]
  const PATH = { metrics: 'metric.name', logs: 'attributes["event.name"]', traces: 'name' }
  // a record the list carries: by its service and its name (a metric's, an event's event.name, a span's)
  const known = signal => services(signal).map(svc =>
    `(resource.attributes["service.name"] == "${svc}" and ${either(PATH[signal], of(signal).filter(r => r.service === svc).map(r => r.name))})`).join(' or ')
  const drop = signal => (of(signal).length ? raw(`not (${known(signal)})`) : raw('true'))
  const asks = c.asks.map(a => raw(`resource.attributes["service.name"] == "${a.service}" and ${PATH.logs} == "${a.record}" and ${either(`attributes["${a.key}"]`, a.values)}`))
  const events = [...new Set(of('traces').flatMap(r => r.events.map(e => e.name)))]
  out.push([
    ...comment(`What the groups ${listWords(groups)} carry, by record: every other record goes no further, and a value these groups hold back drops its record. Rendered from grafana/contract/records.v1.json: a record the contract does not list for these groups does not go.`),
    `otelcol.processor.filter "${name('remote_groups')}" {`,
    '  error_mode = "propagate"',
    '',
    '  metrics {',
    `    metric = [${drop('metrics')}]`,
    '  }',
    '  logs {',
    ...(asks.length ? ['    log_record = [', `      ${drop('logs')},`, ...asks.map(a => `      ${a},`), '    ]'] : [`    log_record = [${drop('logs')}]`]),
    '  }',
    '  traces {',
    `    span      = [${drop('traces')}]`,
    ...(of('traces').length ? [`    spanevent = [${raw(events.length ? `not (${either('name', events)})` : 'true')}]`] : []),
    '  }',
    '',
    outputTo(input('transform remote_groups')),
    '}',
  ].join('\n'))

  const where = (svc, path, n) => `where resource.attributes["service.name"] == "${svc}" and ${path} == "${n}"`
  // the masks of a block, before its keeps: a tool's name, then a model's resource name (what is
  // left of one after the slash's statement that still begins arn: has no slash, and goes as other)
  const masks = recs => {
    const keys = [...new Set(recs.flatMap(r => r.masked))]
    const tools = contract.builtinTools.map(t => { if (!/^[A-Za-z]+$/.test(t)) throw new Error(`the contract names the tool "${t}"`); return t })
    const arns = [...new Set(recs.flatMap(r => r.arns))]
    return [
      ...keys.flatMap(k => [
        raw(`set(attributes["${k}"], "mcp") where attributes["${k}"] != nil and IsMatch(attributes["${k}"], "^mcp__")`),
        raw(`set(attributes["${k}"], "other") where attributes["${k}"] != nil and not IsMatch(attributes["${k}"], "^(${[...tools, 'mcp'].join('|')})$")`),
      ]),
      ...arns.flatMap(k => [
        raw(`replace_pattern(attributes["${k}"], "^arn:.*/", "") where attributes["${k}"] != nil and IsMatch(attributes["${k}"], "^arn:")`),
        raw(`set(attributes["${k}"], "other") where attributes["${k}"] != nil and IsMatch(attributes["${k}"], "^arn:")`),
      ]),
    ]
  }
  const blocks = []
  for (const kind of KINDS) {
    const signal = SIGNAL[kind]
    const recs = of(signal)
    if (!recs.length) continue
    blocks.push(block(kind, 'resource', [
      ...services(signal).map(svc => raw(`keep_keys(attributes, ${keyList(c.resource[svc])}) where attributes["service.name"] == "${svc}"`)),
      ...clearsOf('resource', c.cleared.resource ?? []).map(raw),
    ]))
    // a scope's name, version and attributes are the sender's words: none goes
    const scope = clearsOf('scope', c.cleared.scope ?? [])
    if (scope.length) blocks.push(block(kind, 'scope', scope.map(raw)))
    const own = clearsOf(signal, c.cleared[signal] ?? [])
    if (kind === 'metric') {
      // a metric's description and notes are the sender's words (its unit stays: Prometheus makes it part of the name)
      if (own.length) blocks.push(block(kind, 'metric', own.map(raw)))
      blocks.push(block(kind, 'datapoint', [...masks(recs), ...recs.map(r => raw(`keep_keys(attributes, ${keyList(r.keys)}) ${where(r.service, PATH.metrics, r.name)}`))]))
      // points that only a key left out, or a masked name, kept apart are one series at the
      // remote now: made one (MERGE_STATEMENTS), so its sums are what was sent
      blocks.push(block(kind, 'metric', MERGE_STATEMENTS.map(raw)))
    }
    if (kind === 'log') {
      blocks.push(block(kind, 'log', [
        ...masks(recs),
        // a log's body is its fixed name, whatever came
        ...recs.map(r => raw(`set(body, "${r.body ?? r.name}") ${where(r.service, PATH.logs, r.name)}`)),
        ...own.filter(s => !/^set\((trace|span)_id,/.test(s)).map(raw),
        ...recs.map(r => raw(`keep_keys(attributes, ${keyList(r.keys)}) ${where(r.service, PATH.logs, r.name)}`)),
        // the trace of a prompt goes with prompts alone: cleared on every log
        ...own.filter(s => /^set\((trace|span)_id,/.test(s)).map(raw),
      ]))
    }
    if (kind === 'trace') {
      blocks.push(block(kind, 'span', [
        ...masks(recs),
        // a span's status message is an error's text
        raw('set(status.message, "")'),
        ...own.map(raw),
        ...recs.map(r => raw(`keep_keys(attributes, ${keyList(r.keys)}) ${where(r.service, PATH.traces, r.name)}`)),
      ]))
      const evs = recs.flatMap(r => r.events)
      blocks.push(block(kind, 'spanevent', evs.length ? evs.map(e => raw(`keep_keys(attributes, ${keyList(e.keys)}) where name == "${e.name}"`)) : [raw('keep_keys(attributes, [])')]))
    }
  }
  if (!blocks.length) throw new Error(`the groups ${listWords(groups)} carry no record`)
  out.push([
    ...comment(`What the groups ${listWords(groups)} carry of each record: its listed attributes, span events and fields, nothing else. Rendered from grafana/contract/records.v1.json: what the contract does not list for these groups does not go.`),
    `otelcol.processor.transform "${name('remote_groups')}" {`,
    '  error_mode = "propagate"',
    '',
    blocks.join('\n'),
    '',
    outputTo(input('transform remote_label')),
    '}',
  ].join('\n'))
  out.push(labelStep(c.label, name('remote_label'), input('transform remote_mark')))
  out.push(markStep(c.mark, name('remote_mark'), next))
  return `${out.join('\n\n')}\n`
}

// The label's step: the label the person chose for this machine, read from its variable, set on the
// resource of every record of every signal the list let through, whatever its service; nothing when
// the variable is empty, as the command hands it when no label is set. After every narrowing, so the
// groups' keep_keys keep it; before the batch and the queue, so what waits on disk keeps the label it
// was given. The stores never see it: they are fed before the branch.
function labelStep({ key, env }, id, to) {
  const value = `\\"" + sys.env("${env}") + "\\"`
  const statement = `"set(attributes[\\"${key}\\"], ${value}) where ${value} != \\"\\""`
  return [
    '// This machine\'s label, the person\'s own choice (start --label, or label <name>): on every record',
    '// a remote is sent, as one resource attribute; nothing when none is set.',
    `otelcol.processor.transform "${id}" {`,
    '  error_mode = "propagate"',
    '',
    ...KINDS.map(kind => block(kind, 'resource', [statement])),
    '',
    outputTo(to),
    '}',
  ].join('\n')
}

// The mark's step, the branch's last: which groups this machine sends, on the resource of every
// record the remote is sent, after everything else. The stores never see it.
function markStep({ key, value }, id, to) {
  if (!/^[a-z,]+$/.test(value)) throw new Error(`the mark's value "${value}" is not a list of groups`)
  return [
    ...comment(`The groups this machine sends (${value}), on every record a remote is sent, as one resource attribute: set last, on the remote's copy alone.`),
    `otelcol.processor.transform "${id}" {`,
    '  error_mode = "propagate"',
    '',
    ...KINDS.map(kind => block(kind, 'resource', [raw(`set(attributes["${key}"], "${value}")`)])),
    '',
    outputTo(to),
    '}',
  ].join('\n')
}

// The base template the forwarding collector runs (grafana/alloy/): the door, the stores, identity
// and the remote's exporter, with nothing between the two lines its branch is rendered between.
export const FORWARD_BASE = 'forward.base.alloy'
export const BRANCH_START = '// --- the copy to the remote: what its list lets go ---'
export const BRANCH_END = '// --- the remote\'s branch ends here ---'
// The branch's first step's input: the door's fan-out names it, and nothing else of the base does.
export const BRANCH_ENTRY = 'otelcol.processor.transform.remote_identity.input'

// The base with the remote's branch rendered for `list` between its two lines: everything else as
// in `base`. Throws on the empty list (it runs local.alloy) and on a refused one.
export function forwardText(base, contract, list) {
  const a = base.indexOf(BRANCH_START)
  const b = base.indexOf(BRANCH_END)
  if (a < 0 || b < a) throw new Error('the forward template has no remote\'s branch to render')
  const branch = remoteBranch(contract, list)
  const note = comment(`Groups sent: ${listWords(normalList(contract, list))}. Rendered at start from ${CONTRACT.split('\\').join('/')} by remoteBranch() in scripts/lib/grafana.mjs.`).join('\n')
  return `${base.slice(0, a + BRANCH_START.length)}\n${note}\n\n${branch}\n${base.slice(b)}`
}

// The stores' three exporters in the forward template, each block's first line, in their order, and
// the identity filter's fan-out to each beside the remote's branch: what aloneText cuts and narrows.
const STORE_BLOCKS = ['otelcol.exporter.otlphttp "prometheus" {', 'otelcol.exporter.otlphttp "loki" {', 'otelcol.exporter.otlp "tempo" {']
const FAN_OUT = [['metrics', 'otelcol.exporter.otlphttp.prometheus.input'], ['logs   ', 'otelcol.exporter.otlphttp.loki.input'], ['traces ', 'otelcol.exporter.otlp.tempo.input']]
// The comment lines the forward template says of the stores, and what the file Alloy runs alone says
// in their place: the template keeps them, so the full stack's text and sum stay as they are.
const ALONE_WORDS = [
  ["// skyggn's OTLP door under Alloy with a copy forwarded: the plain collector's cleaning step and fan-out",
    "// skyggn's OTLP door under Alloy alone, the stores off (start --stores off): the plain collector's cleaning step"],
  ["// (grafana/conf/otelcol.yaml), the stores, and a copy to a remote OTLP/HTTP endpoint (such as Grafana Cloud's OTLP",
    "// (grafana/conf/otelcol.yaml) and what goes to a remote OTLP/HTTP endpoint (such as Grafana Cloud's OTLP"],
  ['//   its 200 once the local exporters have the data, and what the remote\'s queue refuses is counted in',
    '//   its 200 once the batch has the data, and what the remote\'s queue refuses is counted in'],
  ['// The door\'s cleaning step, before any store sees a record: identity, every attribute whose key starts',
    '// The door\'s cleaning step, before the remote\'s branch sees a record: identity, every attribute whose key starts'],
  ["// The machine's own figures, every 30 s, unless SKYGGN_GRAFANA_MACHINE says off (node scripts/grafana.mjs",
    "// The machine's own figures, every 30 s, unless SKYGGN_GRAFANA_MACHINE says off, as it does with the stores off"],
  ['// start --machine off): memory in all and available, swap in all and free (on macOS memory in all, free and',
    '// unless the group machine is shared and start --machine is on: memory in all and available, swap in all and free (on macOS memory in all, free and'],
  ['// after this step stores no span with a link while identity is held back. An exemplar\'s are not cleaned',
    '// after this step passes no span with a link while identity is held back. An exemplar\'s are not cleaned'],
  ['// either: Prometheus, as the stack runs it, keeps no exemplar. Claude Code sends neither.',
    '// either: a point with an exemplar does not go to the remote. Claude Code sends neither.'],
  ['  // Counters that only an identity key kept apart are one counter once it is gone, and a store keeps',
    '  // Counters that only an identity key kept apart are one counter once it is gone, and the remote\'s store keeps'],
  ['// Stores no span with a link while identity is held back (its attributes cannot be cleaned).',
    '// Passes no span with a link while identity is held back (its attributes cannot be cleaned).'],
]
// How many times `part` is in `text`.
const timesIn = (text, part) => text.split(part).length - 1

// What Alloy runs alone, with the stores off: `text`, which forwardText renders for a list, with the
// stores' three exporters cut out and the identity filter's fan-out narrowed to the remote's branch.
// Every other line is as forwardText renders it but the comment lines ALONE_WORDS names. Throws
// one line when a block it expects is not there, or when the branch is empty: with nothing shared
// there is nothing to run.
export function aloneText(text) {
  const a = text.indexOf(BRANCH_START)
  const b = text.indexOf(BRANCH_END)
  if (a < 0 || b < a) throw new Error('the forward template has no remote\'s branch to render')
  if (!text.slice(a + BRANCH_START.length, b).trim()) throw new Error('an empty list sends nothing: with the stores off there is nothing to run')
  let head = text.slice(0, a)
  // the stores' blocks: each once, in order, and nothing else between the first and the branch
  const at = STORE_BLOCKS.map(line => head.indexOf(`\n${line}\n`))
  if (STORE_BLOCKS.some(line => timesIn(head, `\n${line}\n`) !== 1) || at.some((p, i) => i && p < at[i - 1])) {
    throw new Error('the forward template has moved: the stores\' three exporters are not where aloneText cuts them')
  }
  // from the comment lines right above the first block
  let cut = at[0] + 1
  while (cut > 0) {
    const prev = head.lastIndexOf('\n', cut - 2) + 1
    if (!head.slice(prev, cut - 1).startsWith('//')) break
    cut = prev
  }
  const blocks = head.slice(cut).split('\n').filter(l => /^\S/.test(l) && !l.startsWith('//') && l !== '}')
  if (blocks.join('\n') !== STORE_BLOCKS.join('\n')) throw new Error('the forward template has moved: something other than the stores stands between them and the remote\'s branch')
  head = head.slice(0, cut)
  // the fan-out: the remote's branch alone
  for (const [kind, store] of FAN_OUT) {
    const line = `    ${kind} = [${store}, ${BRANCH_ENTRY}]\n`
    if (timesIn(head, line) !== 1) throw new Error(`the forward template has moved: the identity filter's ${kind.trim()} fan-out is not where aloneText narrows it`)
    head = head.replace(line, `    ${kind} = [${BRANCH_ENTRY}]\n`)
  }
  for (const [was, now] of ALONE_WORDS) {
    if (timesIn(head, `${was}\n`) !== 1) throw new Error(`the forward template has moved: its comment "${was.slice(3, 40)}…" is not where aloneText rewords it`)
    head = head.replace(`${was}\n`, `${now}\n`)
  }
  const alone = head + text.slice(a)
  if (/PROMETHEUS|LOKI|TEMPO|exporter\.otlphttp\.(prometheus|loki)|exporter\.otlp\.tempo/.test(alone.split('\n').filter(l => !l.trim().startsWith('//')).join('\n'))) {
    throw new Error('the forward template has moved: a store is still named once the stores are cut out')
  }
  return alone
}

// What a list sends and what it does not, for share: the list, each group on and off with its
// line, then every record and key that goes, the label (`label`: the remembered one, or undefined
// for none) and the mark, then what does not go.
export function shareList(contract, list, label) {
  const groups = groupsOf(contract)
  const want = normalList(contract, list)
  const pad = g => `  ${g.name.padEnd(14)}${g.line}`
  const out = [
    want.length ? `sends ${listWords(want)}` : 'sends nothing: share <groups> picks what goes',
    `read from ${CONTRACT.split('\\').join('/')}`,
    '',
    'on:', ...(want.length ? groups.filter(g => want.includes(g.name)).map(pad) : ['  none']),
    'off:', ...(groups.length > want.length ? groups.filter(g => !want.includes(g.name)).map(pad) : ['  none']),
    '',
  ]
  if (!want.length) return [...out, 'goes: nothing']
  const c = carried(contract, want)
  out.push('goes:')
  const families = familyOf(contract)
  for (const [svc, keys] of Object.entries(c.resource)) {
    out.push(`  resource of ${svc}: ${keys.join(' ') || '(none)'}`)
    for (const f of families.filter(x => x.service === svc)) out.push(`  ${svc}'s family: a name beginning ${f.prefix} goes as ${svc}`)
  }
  out.push(`  label on every record: ${label ? `${c.label.key} = ${label}` : 'none (a label is optional: label <name> sets one)'}`)
  out.push(`  mark on every record: ${c.mark.key} = ${c.mark.value}`)
  for (const r of c.records) {
    out.push(`  ${r.signal} ${r.service} ${r.name}: ${r.keys.join(' ')}${r.masked.length ? `  (${r.masked.join(', ')}: built-in tools by name, others as mcp or other)` : ''}`)
    for (const e of r.events) out.push(`    span event ${e.name}: ${e.keys.join(' ')}`)
  }
  const arns = [...new Set(c.records.flatMap(r => r.arns))]
  if (arns.length) out.push(`  ${arns.join(', ')}: a model's name beginning arn: goes as what follows its last slash, or as other with none`)
  if (c.records.some(r => r.signal === 'logs')) out.push('  every log\'s body is its fixed event name')
  if (c.records.some(r => r.signal === 'traces')) out.push('  no span status message')
  out.push('', 'does not go:')
  const goes = new Set(c.records.map(r => `${r.signal} ${r.service} ${r.name}`))
  for (const signal of ['metrics', 'logs', 'traces']) {
    const names = contract.records.filter(r => r.signal === signal && !goes.has(`${r.signal} ${r.service} ${r.name}`)).map(r => r.name)
    if (names.length) out.push(`  ${signal}, whole: ${names.join(', ')}`)
  }
  // identity and words are on most records: said once
  const everywhere = { identity: new Set(), words: new Set() }
  for (const r of contract.records.filter(x => goes.has(`${x.signal} ${x.service} ${x.name}`))) {
    const attrs = [...(contract.services[r.service].shared[r.signal] ?? []), ...r.attributes]
    const kept = c.records.find(x => x.signal === r.signal && x.service === r.service && x.name === r.name).keys
    const left = attrs.filter(a => !kept.includes(a.key))
    for (const a of left) if (everywhere[a.class]) everywhere[a.class].add(a.key)
    const rest = [...new Set(left.filter(a => !everywhere[a.class]).map(a => a.key))]
    if (rest.length) out.push(`  of ${r.signal} ${r.service} ${r.name}: ${rest.join(' ')}`)
  }
  for (const a of c.asks) out.push(`  logs ${a.service} ${a.record} where ${a.key} is ${a.values.join(' or ')}`)
  for (const [k, keys] of Object.entries(everywhere)) if (keys.size) out.push(`  ${k}, wherever ${k === 'words' ? 'they are' : 'it is'}: ${[...keys].sort().join(' ')}`)
  if (c.clearTrace) out.push('  a log\'s trace id and span id')
  out.push('  any record, attribute, span event or field the contract does not list')
  return out
}
