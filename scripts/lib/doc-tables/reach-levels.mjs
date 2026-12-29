// The levels of what skyggn reaches, held once: the mod alone (the default), a local stack, forwarding
// to a remote, and the dashboards in Grafana Cloud. From these one list come the block `reach-levels`
// of README.md (written by scripts/doc-tables.mjs between its markers: the picture element, the table
// and the line under it), and the staircase picture of the same levels, light and dark, in docs/images/.
// Each figure is read from the file that holds it: the stack's listen address from every place the
// stack names one (every argument and environment key of the native plan in scripts/lib/grafana.mjs, each
// listen key of every config file a service is handed, every port the compose files publish, each read with
// scripts/lib/compose-yaml.mjs, and each endpoint of the Alloy configs), the number of groups
// from the contract, the number of dashboards from grafana/dashboards/, and the pictures' accent from the
// lockup files. Pure but for the reads of the repo's files.
//
//   name                 the block's name
//   PICTURES             { light, dark }: each picture's path, relative to the root
//   read(root)           { bind, groups, dashboards, accent: { light, dark } }; throws unless every
//                        listen address of the stack is one address
//   bindsOf(root, plan)  [[where, address]]: each listen address the stack names, and where (plan: the
//                        native plan's maker, commands unless given); throws for a listen key a config
//                        leaves out (its program then listens on every address), for an argument or
//                        environment key of the native plan it does not read, for a config file a service
//                        is handed that it does not read, and for a receiver, extension, exporter or
//                        Alloy component it does not read
//   publishedOf(doc, file)  [[where, address]]: each port a compose document publishes; throws for a
//                        service on the host's network or with any other network_mode, for a network of
//                        the host's or made elsewhere, for a service that extends another, for a top-level
//                        include and for a port it does not read
//   oneBind(binds)       the one address of that list; throws unless every entry is one address
//   levels(data)         the levels, bottom step first: { name, note, does, gets, leaves, undo, step }
//   alt(data)            the picture element's alt text
//   make(data)           the block's Markdown: the picture element, the table, then the line under it
//   picture(data, mode, all)  the staircase as SVG text, mode 'light' or 'dark', of levels(data) or
//                        the levels given; throws for a line wider than its step
//   LABELS               { does, leaves }: the words each step draws before its does and its leaves line
//   widthOf(text, size)  the width no face draws text wider than, a code span in backticks
//   files(data)          { [path]: svg } for both modes: the files scripts/doc-tables.mjs writes beside
//                        the block
//   colors(data, mode)   the picture's colors: { page, accent, ink, text, muted, tints }
//   contrast(a, b)       WCAG's contrast ratio of two #rrggbb colors
//   word(n)              a count of one to twelve as a word; throws for another
//   SIZE, W              the picture's text sizes and width, in its own units

import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'
import { composeYaml } from '../compose-yaml.mjs'
import { ALLOY_CONF, ALLOY_TEMPLATES, ALONE_TEMPLATE, aloneText, alloyEnv, commands, FORWARD_BASE, forwardText, groupsOf, ports, readContract, renderAll, SERVICES, templateVars } from '../grafana.mjs'

export const name = 'reach-levels'
export const PICTURES = { light: 'docs/images/skyggn-levels-light.svg', dark: 'docs/images/skyggn-levels-dark.svg' }
const LOCKUPS = { light: 'docs/images/skyggn-lockup-light.svg', dark: 'docs/images/skyggn-lockup-dark.svg' }
const COMPOSE = ['grafana/docker-compose.yml', 'grafana/docker-compose.alloy.yml']

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const word = n => {
  if (!Number.isInteger(n) || n < 1 || n >= WORDS.length) throw new Error(`a count this cannot say as a word: ${n}`)
  return WORDS[n]
}
const capital = s => s[0].toUpperCase() + s.slice(1)

// The lockup's one color: the fill of its first outline.
function accentOf(svg, file) {
  const found = svg.match(/\bfill="(#[0-9a-f]{6})"/i)?.[1]
  if (!found) throw new Error(`${file}: no fill color to read`)
  return found.toLowerCase()
}

// The host of "host:port", or of "[host]:port".
const hostOf = text => String(text).replace(/:[^:\]]*$/, '').replace(/^\[(.*)\]$/, '$1')
// The address a listen value names: "host:port", "[host]:port", a host alone or a bare IPv6 address; a port with no
// host listens on every address. Throws for a host that is no address.
const ADDRESS = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]*:[0-9a-f:.]*|localhost)$/i
function listenOf(where, value) {
  const v = String(value ?? '')
  const host = /^\[|^[^:]*:[^:]*$/.test(v) ? hostOf(v) : v
  if (host === '') return '0.0.0.0'
  if (!ADDRESS.test(host)) throw new Error(`${where}: an address this does not read: ${v}`)
  return host
}

// What each argument and environment key of the native plan (commands) names, by service and key (an argument's key
// is what comes before its =): 'listens', an address the service listens on, read as a bind; 'reaches', an address it
// sends to or names to a person, never one it listens on; 'conf', a config file under grafana/conf, which configBinds
// reads; 'plain', no address. A key not listed whose name speaks of an address is read as one it listens on; any other
// key throws, as one may open a port of its own (the collector's --set writes any config key).
const SPEAKS = /listen|addr|endpoint|bind|host|url/i
const PLAN = {
  prometheus: {
    args: { '--config.file': 'conf', '--web.listen-address': 'listens', '--storage.tsdb.path': 'plain', '--storage.tsdb.retention.time': 'plain', '--web.enable-otlp-receiver': 'plain', '--enable-feature': 'plain', '--web.cors.origin': 'plain' },
  },
  loki: { args: { '-config.file': 'conf' } },
  tempo: { args: { '-config.file': 'conf' } },
  otelcol: { args: { '--config': 'conf' } },
  // Alloy in the collector's place: its one file (run <file>) is what alloyBinds reads
  alloy: {
    args: { run: 'plain', '--server.http.listen-addr': 'listens', '--storage.path': 'plain', '--disable-reporting': 'plain', '--stability.level': 'plain', '--feature.component-shutdown-deadline': 'plain', '--server.http.enable-pprof': 'plain', '--server.http.disable-support-bundle': 'plain' },
    env: {
      SKYGGN_GRAFANA_BIND: 'listens', SKYGGN_GRAFANA_OTLP_GRPC_PORT: 'plain', SKYGGN_GRAFANA_OTLP_HTTP_PORT: 'plain', SKYGGN_GRAFANA_PROMETHEUS_HOST: 'reaches', SKYGGN_GRAFANA_PROMETHEUS_PORT: 'plain',
      SKYGGN_GRAFANA_LOKI_HOST: 'reaches', SKYGGN_GRAFANA_LOKI_PORT: 'plain', SKYGGN_GRAFANA_TEMPO_HOST: 'reaches', SKYGGN_GRAFANA_TEMPO_OTLP_PORT: 'plain', SKYGGN_GRAFANA_IDENTITY: 'plain', SKYGGN_GRAFANA_MACHINE: 'plain',
      SKYGGN_GRAFANA_FORWARD_URL: 'reaches', SKYGGN_GRAFANA_FORWARD_USER: 'plain', SKYGGN_GRAFANA_FORWARD_TOKEN_FILE: 'plain', SKYGGN_GRAFANA_FORWARD_QUEUE_DIR: 'plain', SKYGGN_GRAFANA_FORWARD_LABEL: 'plain',
    },
  },
  grafana: {
    args: { server: 'plain', '--homepath': 'plain', '--config': 'conf' },
    env: { GF_SERVER_HTTP_ADDR: 'listens', GF_SERVER_HTTP_PORT: 'plain', GF_SERVER_ROOT_URL: 'reaches', GF_PATHS_DATA: 'plain', GF_PATHS_LOGS: 'plain', GF_PATHS_PLUGINS: 'plain', GF_PATHS_PROVISIONING: 'plain' },
  },
}
for (const [s, { args = {}, env = {} }] of Object.entries(PLAN)) {
  for (const [k, kind] of Object.entries({ ...args, ...env })) if (kind === 'plain' && SPEAKS.test(k)) throw new Error(`reach-levels PLAN: ${s}'s ${k} speaks of an address, so it is not plain`)
}
const WHO = { prometheus: 'Prometheus', loki: 'Loki', tempo: 'Tempo', otelcol: 'the collector', grafana: 'Grafana' }

// Every listen address the stack names: the templates' bind, every argument and environment key of each native
// service (planBinds), each port every compose file under grafana/ publishes (publishedOf), each listen key of every
// config file a native service or a compose collector is handed (configBinds), and each endpoint of the Alloy configs
// (alloyBinds). plan is the native plan's maker, commands unless given (a spec hands one changed).
export function bindsOf(root, plan = commands) {
  const base = { ports: ports({}), data: 'data', retentionDays: 1 }
  const files = Object.fromEntries(renderAll(root, templateVars(base, root)))
  const named = { loki: [], tempo: [], otelcol: [] }
  const alloyRun = []
  const out = [['the templates (templateVars)', templateVars(base, root).SKYGGN_GRAFANA_BIND], ...planBinds(root, base, files, named, alloyRun, plan)]
  const composed = readdirSync(join(root, 'grafana')).filter(f => /^docker-compose.*\.ya?ml$/.test(f)).map(f => `grafana/${f}`).sort()
  for (const f of COMPOSE) if (!composed.includes(f)) throw new Error(`${f}: no such file to read`)
  for (const file of composed) {
    const doc = composeYaml(readFileSync(join(root, file), 'utf8'))
    const found = publishedOf(doc, file)
    if (!found.length) throw new Error(`${file}: no published port to read`)
    out.push(...found)
    named.otelcol.push(...composeConfigs(doc, file, files))
  }
  out.push(...configBinds(files, named))
  const alloy = { ...base, collector: 'alloy' }
  const read = alloyBinds(root, alloyEnv(alloy).SKYGGN_GRAFANA_BIND, alloyEnv({ ...alloy, stores: 'off' }).SKYGGN_GRAFANA_BIND)
  for (const [where, f] of alloyRun) if (!read.runs.includes(f)) throw new Error(`${where}: Alloy runs ${f}, which this does not read`)
  out.push(...read.binds)
  return out
}

// The native plan (commands) of every way it starts: the plain collector with the machine's figures on and off, and
// Alloy with nothing sent, sending to a remote, and alone. Each argument and environment key of each service is read
// by PLAN: each listen address it names, as [where, address]; each config file it is handed goes in named (Loki's,
// Tempo's and each plain collector's list, in order), and the file Alloy runs in alloyRun. A config file under no
// rendered file of grafana/conf throws, and so does a service handed none that runs on its defaults.
function planBinds(root, base, files, named, alloyRun, plan) {
  const bins = Object.fromEntries(SERVICES.map(s => [s, 'bin']))
  const share = groupsOf(readContract(root)).map(g => g.name)
  const forward = { url: 'https://remote.invalid/otlp', user: 'someone', tokenFile: 'token', share, label: '' }
  const plans = [
    ['', base], [' with the machine off', { ...base, machine: 'off' }],
    ['', { ...base, collector: 'alloy' }], [' sending', { ...base, collector: 'alloy', forward }], [' alone', { ...base, collector: 'alloy', stores: 'off', forward }],
  ]
  const out = new Map()
  for (const [how, cfg] of plans) {
    for (const [service, { args = [], env = {} }] of Object.entries(plan(cfg, bins, 'conf'))) {
      const kind = service === 'otelcol' && cfg.collector === 'alloy' ? 'alloy' : service
      if (!PLAN[kind]) throw new Error(`the native plan's service ${service}, which this does not read`)
      const who = `${kind === 'alloy' ? 'Alloy' : WHO[service]}${service === 'otelcol' ? how : ''}`
      const confs = []
      const take = (where, key, value, listed) => {
        const as = listed ?? (SPEAKS.test(key) ? 'listens' : null)
        if (as === null) throw new Error(`${where}, which this does not read: it may open a port of its own`)
        if (as === 'listens') {
          const address = listenOf(where, value)
          out.set(`${who} (${key})\0${address}`, [`${who} (${key})`, address])
        }
        if (as === 'conf') confs.push([where, value])
      }
      for (const a of args) {
        const where = `${who}: the argument ${a}`
        // the one file Alloy runs, in <data>/conf-alloy
        if (kind === 'alloy' && !a.startsWith('-') && a.endsWith('.alloy')) {
          if (dirname(a) !== join(cfg.data, ALLOY_CONF)) throw new Error(`${where}: a file outside ${join(cfg.data, ALLOY_CONF)}, which this does not read`)
          alloyRun.push([where, basename(a)])
          continue
        }
        const eq = a.indexOf('=')
        const key = eq < 0 ? a : a.slice(0, eq)
        const listed = PLAN[kind].args[key]
        if (eq < 0 && (listed === 'listens' || listed === 'conf' || (!listed && SPEAKS.test(key)))) throw new Error(`${where}: its value in the next argument, which this does not read`)
        take(where, key, eq < 0 ? undefined : a.slice(eq + 1), listed)
      }
      for (const [k, v] of Object.entries(env)) take(`${who}: the environment's ${k}=${v}`, k, v, PLAN[kind].env?.[k])
      // each config file, as a file of grafana/conf the native stack renders; the plain collector's by --config=file:
      const rels = confs.map(([where, value]) => {
        if (kind === 'otelcol' && !String(value).startsWith('file:')) throw new Error(`${where}: a config not in a file, which this does not read`)
        const rel = relative('conf', kind === 'otelcol' ? value.slice('file:'.length) : value)
        if (rel.startsWith('..') || isAbsolute(rel) || !(rel in files)) throw new Error(`${where}: no file of grafana/conf, so this reads none of it`)
        return rel
      })
      if ((kind === 'loki' || kind === 'tempo' || kind === 'otelcol') && !rels.length) throw new Error(`${who} is handed no config file, so it runs on its defaults, which this does not read`)
      if (named[kind]) named[kind].push(kind === 'otelcol' ? [`${who}`, rels] : rels)
    }
  }
  return [...out.values()]
}

// Each config list a compose file hands a collector: each service's --config arguments, in order, each a file of
// grafana/conf by the service's mounts (./conf/<file>:<path>). A ${VARIABLE:-default} is read as its default, which
// compose reads when the command hands none; another value, a command in one line, a config not in a file and a path no
// mount of grafana/conf gives each throw.
function composeConfigs(doc, file, files) {
  const out = []
  for (const [service, svc] of Object.entries(doc?.services ?? {})) {
    const command = svc?.command
    if (command == null) continue
    if (!Array.isArray(command)) {
      if (String(command).includes('--config')) throw new Error(`${file}: the command of ${service} in one line, which this does not read: ${command}`)
      continue
    }
    const rels = []
    for (const a of command.map(String)) {
      if (!/^--config(?:=|$)/.test(a)) continue
      const where = `${file}: the argument ${a} of ${service}`
      if (a === '--config') throw new Error(`${where}: its value in the next argument, which this does not read`)
      let value = a.slice('--config='.length)
      const variable = value.match(/^\$\{[A-Z_][A-Z0-9_]*:-(.*)\}$/)
      if (variable) value = variable[1]
      if (value.includes('${') || !value.startsWith('file:')) throw new Error(`${where}: a config not in a file, which this does not read`)
      const path = value.slice('file:'.length)
      const mount = (svc.volumes ?? []).map(v => (typeof v === 'string' ? v.split(':') : [v?.source, v?.target])).find(([, target]) => target === path)
      const rel = mount && String(mount[0]).startsWith('./conf/') ? mount[0].slice('./conf/'.length) : null
      if (rel === null || !(rel in files)) throw new Error(`${where}: ${path} is no file of grafana/conf mounted there, so this reads none of it`)
      rels.push(rel)
    }
    if (rels.length) out.push([`${file} (${service})`, rels])
  }
  return out
}

// The receivers of a collector's config that open no port, by kind.
const NO_PORT = ['host_metrics']
// The collector's extensions that listen, by kind, each on its endpoint; any other extension throws.
const LISTENING_EXTENSIONS = ['health_check', 'pprof', 'zpages']
// The collector's exporters that open no port (each sends to an address it is given), by kind; any other throws,
// as one may serve (the prometheus exporter does).
const SENDING_EXPORTERS = ['otlp', 'otlp_grpc', 'otlp_http', 'otlphttp']
// Each listen key of every config file a service is handed (named: Loki's and Tempo's files, and each list of files a
// collector is handed, natively or by compose), as the native stack renders it (renderAll of templateVars), read as
// YAML: Loki's and Tempo's servers (HTTP and gRPC), Tempo's OTLP receiver and its memberlist, and each OTLP receiver
// and each listening extension of the collector's configs. Each program listens on every address where its key is left
// out, so a key left out throws; so do a receiver, an extension or an exporter this does not read, and the collector's
// own metrics left on (they are served on an address of their own).
function configBinds(files, named) {
  const out = []
  const need = (where, value) => {
    if (value == null || value === '' || typeof value === 'object') throw new Error(`${where}: no listen address, so it listens on every address`)
    out.push([where, value])
  }
  // each OTLP receiver's protocols, each with its endpoint (host:port); another receiver throws unless it opens no port
  const receivers = (file, path, list) => {
    for (const [name, r] of Object.entries(list ?? {})) {
      const kind = name.split('/')[0]
      if (NO_PORT.includes(kind)) continue
      const protocols = Object.entries(r?.protocols ?? {})
      if (kind !== 'otlp' || !protocols.length) throw new Error(`grafana/conf/${file}: the receiver ${name}, which this does not read`)
      for (const [p, v] of protocols) need(`grafana/conf/${file} (${path}.${name}.protocols.${p}.endpoint)`, typeof v?.endpoint === 'string' ? hostOf(v.endpoint) : v?.endpoint)
    }
  }
  const read = f => {
    if (!(f in files)) throw new Error(`grafana/conf/${f}: no such file to read`)
    return composeYaml(files[f])
  }
  const each = list => [...new Set(list)]
  for (const f of each([...named.loki.flat(), ...named.tempo.flat()])) {
    const server = read(f).server
    for (const k of ['http_listen_address', 'grpc_listen_address']) need(`grafana/conf/${f} (server.${k})`, server?.[k])
  }
  for (const f of each(named.tempo.flat())) {
    const tempo = read(f)
    receivers(f, 'distributor.receivers', tempo.distributor?.receivers)
    const members = tempo.memberlist?.bind_addr
    if (!Array.isArray(members) || !members.length) need(`grafana/conf/${f} (memberlist.bind_addr)`, null)
    for (const m of members) need(`grafana/conf/${f} (memberlist.bind_addr)`, m)
  }
  // each list's files are merged in order, so its first holds the collector's own metrics off, and each later one may
  // only say so again
  const firsts = new Set(named.otelcol.map(([, list]) => list[0]))
  for (const f of each(named.otelcol.flatMap(([, list]) => list))) {
    const conf = read(f)
    receivers(f, 'receivers', conf.receivers)
    for (const name of Object.keys(conf.exporters ?? {})) if (!SENDING_EXPORTERS.includes(name.split('/')[0])) throw new Error(`grafana/conf/${f}: the exporter ${name}, which this does not read`)
    for (const [name, e] of Object.entries(conf.extensions ?? {})) {
      if (!LISTENING_EXTENSIONS.includes(name.split('/')[0])) throw new Error(`grafana/conf/${f}: the extension ${name}, which this does not read`)
      need(`grafana/conf/${f} (extensions.${name}.endpoint)`, typeof e?.endpoint === 'string' ? hostOf(e.endpoint) : e?.endpoint)
    }
    const telemetry = conf.service?.telemetry
    for (const k of Object.keys(telemetry ?? {})) if (!['metrics', 'logs'].includes(k)) throw new Error(`grafana/conf/${f}: service.telemetry.${k}, which this does not read`)
    const metrics = telemetry?.metrics
    if ((firsts.has(f) || metrics !== undefined) && JSON.stringify(metrics) !== JSON.stringify({ level: 'none' })) throw new Error(`grafana/conf/${f} (service.telemetry.metrics): the collector's own metrics are not level: none, so it serves them on an address this does not read`)
  }
  return out
}

// The Alloy components that listen, by kind, each with the blocks that give an endpoint; and the kinds that open
// no port (each reads, sends or works on what it is handed; an exporter's figures are served on Alloy's own page,
// whose address bindsOf reads from the plan). Any other kind throws, as Alloy's receivers listen on every address
// unless they name one.
const ALLOY_LISTENS = { 'otelcol.receiver.otlp': ['grpc', 'http'] }
const ALLOY_NO_PORT = ['discovery.relabel', 'local.file', 'otelcol.auth.basic', 'otelcol.exporter.otlp', 'otelcol.exporter.otlphttp', 'otelcol.receiver.prometheus', 'otelcol.storage.file',
  'prometheus.exporter.unix', 'prometheus.relabel', 'prometheus.scrape']
const noStrings = line => line.replace(/"(?:[^"\\]|\\.)*"/g, '""')
// Each listen address of the Alloy configs, and the names of the files Alloy may run that it reads: every .alloy file
// under grafana/alloy, and the forward config as start renders it for every group, with the stores on (forward.alloy)
// and alone (alone.alloy). Read by top-level block: each must be a component
// (kind "label" {, closed by a } at the line's start), and each line outside one a comment. An endpoint is the
// bind's variable (sys.env("SKYGGN_GRAFANA_BIND") + ":" ...), which Alloy's environment gives as `bind` (or
// `alone` for Alloy alone), or a "host:port" string; any other throws, and so does a listening block with none.
function alloyBinds(root, bind, alone) {
  const dir = join(root, 'grafana', 'alloy')
  const texts = readdirSync(dir).filter(f => f.endsWith('.alloy')).sort().map(f => [`grafana/alloy/${f}`, readFileSync(join(dir, f), 'utf8'), bind])
  const contract = readContract(root)
  const forward = forwardText(readFileSync(join(dir, FORWARD_BASE), 'utf8'), contract, groupsOf(contract).map(g => g.name))
  texts.push([`grafana/alloy/${FORWARD_BASE} rendered for every group`, forward, bind], [`grafana/alloy/${FORWARD_BASE} rendered for every group, Alloy alone`, aloneText(forward), alone])
  const runs = [...texts.slice(0, -2).map(([f]) => f.slice('grafana/alloy/'.length)), ALLOY_TEMPLATES[1], ALONE_TEMPLATE]
  const out = []
  for (const [file, text, host] of texts) {
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim() || line.startsWith('//')) continue
      const head = line.match(/^([a-z][\w]*(?:\.[\w]+)+) "([^"]*)" \{$/)
      if (!head) throw new Error(`${file}: line ${i + 1}: a line outside a component this does not read: ${line}`)
      const end = lines.findIndex((l, k) => k > i && l.startsWith('}'))
      if (end < 0 || lines[end] !== '}') throw new Error(`${file}: line ${i + 1}: the component ${head[1]} "${head[2]}" has no end this reads`)
      const [, kind, label] = head
      const body = lines.slice(i + 1, end)
      i = end
      if (ALLOY_NO_PORT.includes(kind) || kind.startsWith('otelcol.processor.')) continue
      if (!ALLOY_LISTENS[kind]) throw new Error(`${file}: the component ${kind} "${label}", which this does not read`)
      // each block that listens, one level in, and its endpoint one level further
      let depth = 0
      let block = null
      const found = {}
      for (const l of body) {
        const at = depth
        const opened = depth === 0 && l.match(/^\s*(\w+)\s*\{(.*)$/)
        if (opened && ALLOY_LISTENS[kind].includes(opened[1])) {
          if (opened[2].trim()) throw new Error(`${file}: the block ${opened[1]} of ${kind} "${label}" on one line, which this does not read: ${l.trim()}`)
          block = opened[1]
          found[block] = null
        }
        const endpoint = at === 1 && block && l.match(/^\s*endpoint\s*=\s*(.*?)\s*$/)
        if (endpoint) found[block] = endpoint[1]
        for (const ch of noStrings(l)) depth += ch === '{' ? 1 : ch === '}' ? -1 : 0
        if (depth === 0) block = null
      }
      for (const [b, expr] of Object.entries(found)) {
        const where = `${file} (${kind} "${label}" ${b}.endpoint)`
        if (expr == null) throw new Error(`${where}: no listen address, so it listens on every address`)
        if (/^sys\.env\("SKYGGN_GRAFANA_BIND"\)\s*\+\s*":"\s*\+/.test(expr)) out.push([where, host])
        else if (/^"[^"]*"$/.test(expr)) out.push([where, hostOf(expr.slice(1, -1)) || '0.0.0.0'])
        else throw new Error(`${where}: an endpoint this does not read: ${expr}`)
      }
    }
  }
  return { binds: out, runs }
}

// The top-level keys of a compose file this reads, beside the x- ones compose leaves alone.
const TOP = ['name', 'version', 'services', 'networks', 'volumes', 'configs', 'secrets']
// A port as compose writes it: a number, a range, or ${VAR:-number}.
const PORT = /^(?:\d+(?:-\d+)?|\$\{[A-Z_]+:-\d+\})$/
// A short port line's parts, split at each colon outside a ${…} and a [host].
function partsOf(text) {
  const parts = ['']
  let depth = 0
  for (const ch of text) {
    if (ch === '{' || ch === '[') depth++
    if (ch === '}' || ch === ']') depth--
    if (ch === ':' && !depth) parts.push('')
    else parts[parts.length - 1] += ch
  }
  return parts
}
// Each port a compose document publishes, and the address it is open on: [[where, address]]. Every service's
// ports, in the short form ("[host:][hostport:]port[/protocol]") and the long one (target, published,
// host_ip), as compose reads them: a port with no host, or an empty one, is open on every address (0.0.0.0),
// as Docker publishes it. A service on the host's own network publishes nothing and listens on every
// address it binds, so it throws; so do a service that extends another, a top-level include (each brings
// in ports from elsewhere) and a port this does not read.
export function publishedOf(doc, file) {
  const out = []
  // a key compose reads at the top that brings in another file's services (include), or one this does not know
  for (const k of Object.keys(doc ?? {})) if (!TOP.includes(k) && !k.startsWith('x-')) throw new Error(`${file}: the top-level key ${k}, which this does not read${k === 'include' ? ' (it brings in the services of another file)' : ''}`)
  // a network of the host's, or one made elsewhere, which may be the host's
  for (const [name, n] of Object.entries(doc?.networks ?? {})) {
    if (name === 'host' || n?.external || n?.driver === 'host' || n?.name === 'host') throw new Error(`${file}: the network ${name} is the host's or made elsewhere (${JSON.stringify(n)}), where every address a service binds may be open`)
  }
  for (const [service, svc] of Object.entries(doc?.services ?? {})) {
    const mode = svc?.network_mode
    if (String(mode ?? '').trim() === 'host') throw new Error(`${file}: the service ${service} is on the host's network (network_mode: host), where every address it binds is open`)
    // any other network_mode (a variable, another service's or container's network) may be the host's
    if (mode != null) throw new Error(`${file}: the service ${service} sets network_mode: ${mode}, which this does not read: it may put the service on the host's network`)
    const nets = Array.isArray(svc?.networks) ? svc.networks : Object.keys(svc?.networks ?? {})
    if (nets.some(n => String(n).trim() === 'host')) throw new Error(`${file}: the service ${service} is on the host's network (networks: host), where every address it binds is open`)
    if (svc?.extends != null) throw new Error(`${file}: the service ${service} extends another (extends), whose ports this does not read`)
    const list = svc?.ports ?? []
    if (!Array.isArray(list)) throw new Error(`${file}: the ports of ${service} are no list`)
    for (const p of list) {
      if (typeof p === 'string') {
        const parts = partsOf(p.replace(/\/(?:tcp|udp|sctp)$/, ''))
        // [port], [hostport, port] or [host, hostport, port]; a hostport left empty is one Docker picks
        const [hostPort, port] = parts.length === 1 ? ['', parts[0]] : parts.slice(-2)
        if (parts.length > 3 || !PORT.test(port) || !(PORT.test(hostPort) || (hostPort === '' && parts.length !== 2))) throw new Error(`${file}: a port of ${service} this does not read: ${p}`)
        const host = parts.length === 3 ? parts[0].replace(/^\[(.*)\]$/, '$1') : ''
        out.push([`${file} (${service}: ${p})`, host || '0.0.0.0'])
      } else if (p && typeof p === 'object' && !Array.isArray(p)) {
        const extra = Object.keys(p).filter(k => !['target', 'published', 'host_ip', 'protocol', 'mode', 'name', 'app_protocol'].includes(k))
        if (extra.length || !PORT.test(String(p.target ?? '')) || (p.published != null && !PORT.test(String(p.published)))) throw new Error(`${file}: a port of ${service} this does not read: ${JSON.stringify(p)}`)
        out.push([`${file} (${service}: target ${p.target}${p.published != null ? `, published ${p.published}` : ''}${p.host_ip ? `, host_ip ${p.host_ip}` : ''})`, p.host_ip ? String(p.host_ip).replace(/^\[(.*)\]$/, '$1') : '0.0.0.0'])
      } else throw new Error(`${file}: a port of ${service} this does not read: ${JSON.stringify(p)}`)
    }
  }
  return out
}

// The one address of bindsOf's list; throws, naming each other address and where, unless all are one.
export function oneBind(binds) {
  if (!binds.length) throw new Error('no listen address to read')
  const bind = binds[0][1]
  const other = binds.filter(([, b]) => b !== bind)
  if (other.length) throw new Error(`the stack listens on more than one address: ${bind}, and ${other.map(([w, b]) => `${b} in ${w}`).join(', ')}`)
  return bind
}

export function read(root) {
  const bind = oneBind(bindsOf(root))
  const groups = readContract(root).groups.length
  const dashboards = readdirSync(join(root, 'grafana', 'dashboards')).filter(f => f.endsWith('.json')).length
  const accent = Object.fromEntries(Object.entries(LOCKUPS).map(([mode, f]) => [mode, accentOf(readFileSync(join(root, f), 'utf8'), f)]))
  return { bind, groups, dashboards, accent }
}

// Each level as the table says it, and its step as the picture says it: what you do and what leaves,
// in fewer words, never more than its cells, and for the stack what it opens. A code span is in
// backticks in both.
export function levels({ bind, groups, dashboards }) {
  return [
    {
      name: 'The mod', note: 'the default',
      does: 'install it by name ([Install](#install))',
      gets: 'the band and the pane',
      leaves: 'nothing from skyggn',
      undo: '`claude plugin uninstall skyggn@skyggn`; its one file and the marketplace entry stay',
      step: { note: 'the default', does: 'install it by name', leaves: 'nothing from skyggn' },
    },
    {
      name: 'A local stack',
      does: 'a clone, then `start`, and a yes to the settings keys it writes',
      gets: `Grafana, its stores and ${word(dashboards)} dashboards, open on \`${bind}\` with no login ([SECURITY.md](SECURITY.md#listeners))`,
      leaves: 'nothing of yours; the first start downloads the stack, and one after an update what is new ([how it is checked](SECURITY.md#outbound-connections))',
      undo: '`stop`; the data stays until you delete it',
      step: { note: `open on \`${bind}\``, does: 'a clone, `start`, one yes', leaves: 'nothing of yours' },
    },
    {
      name: 'A remote',
      does: '`token`, then `start --to` and the groups you pick',
      gets: 'a copy at your remote, such as Grafana Cloud',
      leaves: `the groups you pick (of [${word(groups)}](docs/what-leaves.md)) and any label you give; never your Claude account, email, organization or install id ([limits](docs/grafana.md#known-limits)); the remote learns your account there and your network address`,
      undo: '`start --local` (Alloy alone: `start --stores on --local`); `stop` only pauses it; what was sent stays there',
      step: { does: '`token`, `start --to`, your groups', leaves: `the groups you pick, of ${word(groups)}` },
    },
    {
      name: 'Cloud dashboards',
      does: 'gcx signed in as an Editor, then `cloud push`, and a yes before it stores anything',
      gets: `the ${word(dashboards)} dashboards in your Grafana Cloud stack`,
      leaves: 'the folder `skyggn` and its dashboards, none of your records; the token stays in gcx\'s file ([more](SECURITY.md#outbound-connections))',
      undo: 'delete the folder `skyggn` and the service account there, and gcx\'s file here',
      step: { does: 'gcx, `cloud push`, a yes', leaves: 'the dashboards, no records' },
    },
  ]
}

const cell = text => {
  if (text.includes('|') || text.includes('\n')) throw new Error(`a cell with a bar or a line break: ${text}`)
  return text
}

// The picture's alt: how many steps, which, in order, and what each says.
export const alt = data => {
  const all = levels(data)
  return `${capital(word(all.length))} steps, bottom first: ${all.map(l => `${l.name}${l.note ? ` (${l.note})` : ''}`).join(', ')}. Each says what you do and what leaves this machine.`
}

export function make(data) {
  const rows = levels(data).map(l => `| **${l.name}**${l.note ? ` (${l.note})` : ''} | ${[l.does, l.gets, l.leaves, l.undo].map(cell).join(' | ')} |`)
  return [
    '<picture>',
    `  <source media="(prefers-color-scheme: dark)" srcset="${PICTURES.dark}">`,
    `  <source media="(prefers-color-scheme: light)" srcset="${PICTURES.light}">`,
    `  <img alt="${esc(alt(data))}" src="${PICTURES.light}" width="${W}">`,
    '</picture>',
    '',
    '| | You do | You get | What leaves this machine | To undo |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    '`setup`, `start`, `stop`, `token` and `cloud push` are `node scripts/grafana.mjs` commands, run in a clone; `setup` offers the stack and a remote, asking before each step. [The runbook, section 9](docs/runbook.md#9-taking-it-down) takes each level down in full.',
  ].join('\n')
}

// --- the picture ---

// GitHub's own faces, so the picture draws in what the page draws in; no face is embedded.
const SANS = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`
// The rest of each mode's colors: GitHub's page, text and muted text, light and dark.
const INK = { light: { page: '#ffffff', text: '#1f2328', muted: '#59636e' }, dark: { page: '#0d1117', text: '#e6edf3', muted: '#b1bac4' } }

// The picture's measures, in its own units. GitHub draws it W px wide, and a phone's column of the page
// about 358 px: there a line of SIZE.line draws at SIZE.line * 358 / W, about 13 px.
export const W = 540
const STEP = 108
const INSET = 24
const PAD = 20
const LABEL = 80
// The words before each step's does and leaves lines: what the table's columns You do and What leaves this machine say.
export const LABELS = { does: 'you do', leaves: 'leaves' }
export const SIZE = { name: 25, line: 20 }
const BASE = { name: 35, does: 66, leaves: 94 }
// Each step's tint over the page, bottom step first: from TINT.from, TINT.by more for each step up.
const TINT = { from: 0.05, by: 0.04 }
// A width no face of the stack draws a line wider than, per character, as a share of the size.
const PER_CHAR = { sans: 0.6, mono: 0.62 }

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// A text's runs: plain and code, split at its backticks.
const runs = text => text.split('`').map((t, i) => ({ t, code: i % 2 === 1 })).filter(r => r.t)
export const widthOf = (text, size) => runs(text).reduce((w, r) => w + r.t.length * size * (r.code ? PER_CHAR.mono : PER_CHAR.sans), 0)

// WCAG's relative luminance and contrast, and a color laid over another at an opacity.
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const hex = c => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
const lum = c => {
  const [r, g, b] = rgb(c).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const over = (color, page, opacity) => hex(rgb(color).map((v, i) => v * opacity + rgb(page)[i] * (1 - opacity)))

// The step names' and code's color: the accent where it reads at 4.5 on every step's tint, else the
// accent taken toward the text's side (darker on a light page, lighter on a dark one) until it does.
export function colors(data, mode) {
  if (!INK[mode]) throw new Error(`no mode ${mode}: light or dark`)
  const { page, text, muted } = INK[mode]
  const accent = data.accent[mode]
  const n = levels(data).length
  const tints = Array.from({ length: n }, (_, i) => Number((TINT.from + TINT.by * i).toFixed(2)))
  const grounds = tints.map(t => over(accent, page, t))
  const reads = c => grounds.every(g => contrast(c, g) >= 4.5)
  const toward = lum(page) > 0.5 ? '#000000' : '#ffffff'
  let ink = accent
  for (let k = 0.02; !reads(ink); k += 0.02) {
    if (k > 1) throw new Error(`no shade of ${accent} reads on the steps`)
    ink = over(toward, accent, k)
  }
  return { page, accent, ink, text, muted, tints }
}

const spans = (text, ink) => runs(text).map(r => (r.code ? `<tspan font-family="${MONO}" fill="${ink}">${esc(r.t)}</tspan>` : esc(r.t))).join('')

export function picture(data, mode, all = levels(data)) {
  const { accent, ink, text, muted, tints } = colors(data, mode)
  const height = all.length * STEP
  const said = all.map(l => `${l.name}${l.step.note ? `, ${l.step.note}` : ''}: ${l.step.does}; leaves ${l.step.leaves}`.replace(/`/g, '')).join('. ')
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-label="${esc(said)}.">`,
    `<title>${esc(said)}.</title>`,
  ]
  // the outline: up each riser and across each tread, then down the right edge, on the 2-unit stroke's middle
  const path = ['M1', height - 1]
  all.forEach((l, i) => {
    const x = i * INSET
    const y = height - (i + 1) * STEP
    const room = W - x - PAD * 2
    const head = l.step.note ? `${l.name} · ${l.step.note}` : l.name
    const nameWidth = widthOf(l.name, SIZE.name) + (l.step.note ? widthOf(` · ${l.step.note}`, SIZE.line) : 0)
    if (nameWidth > room) throw new Error(`the step ${l.name}: "${head}" is wider than its step`)
    for (const t of [l.step.does, l.step.leaves]) if (LABEL + widthOf(t, SIZE.line) > room) throw new Error(`the step ${l.name}: "${t}" is wider than its step`)
    path.push(`V${y + 1}`, `H${i + 1 < all.length ? (i + 1) * INSET + 1 : W - 1}`)
    out.push(`<rect x="${x}" y="${y}" width="${W - x}" height="${STEP}" fill="${accent}" fill-opacity="${tints[i]}"/>`)
    // where this step meets the one below, from its riser to the right edge
    if (i) out.push(`<path d="M${x + 1} ${y + STEP}H${W - 1}" fill="none" stroke="${accent}" stroke-width="1" stroke-opacity="0.5"/>`)
    out.push(
      `<text x="${x + PAD}" y="${y + BASE.name}" font-family="${SANS}" font-size="${SIZE.name}" font-weight="700" fill="${ink}">${esc(l.name)}${l.step.note ? `<tspan font-size="${SIZE.line}" font-weight="400" fill="${muted}">&#160;· ${spans(l.step.note, ink)}</tspan>` : ''}</text>`,
      `<text x="${x + PAD}" y="${y + BASE.does}" font-family="${SANS}" font-size="${SIZE.line}" fill="${muted}">${LABELS.does}</text>`,
      `<text x="${x + PAD + LABEL}" y="${y + BASE.does}" font-family="${SANS}" font-size="${SIZE.line}" fill="${text}">${spans(l.step.does, ink)}</text>`,
      `<text x="${x + PAD}" y="${y + BASE.leaves}" font-family="${SANS}" font-size="${SIZE.line}" fill="${muted}">${LABELS.leaves}</text>`,
      `<text x="${x + PAD + LABEL}" y="${y + BASE.leaves}" font-family="${SANS}" font-size="${SIZE.line}" fill="${text}">${spans(l.step.leaves, ink)}</text>`,
    )
  })
  path.push(`V${height - 1}`, 'Z')
  out.push(`<path d="${path.join(' ').replace(/ (?=[VHZ])/g, '')}" fill="none" stroke="${accent}" stroke-width="2"/>`)
  out.push('</svg>')
  return `${out.join('\n')}\n`
}

export const files = data => Object.fromEntries(Object.entries(PICTURES).map(([mode, path]) => [path, picture(data, mode)]))
