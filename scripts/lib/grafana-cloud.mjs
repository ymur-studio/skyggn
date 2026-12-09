// The pure part of `node scripts/grafana.mjs cloud learn <context>` and `cloud files <context>`: the
// dashboards for one Grafana Cloud stack, pushed with gcx, each data source picker opening on that
// stack's own source. `learn` reads what gcx lists for the context and keeps the person's picks, a
// uid for each picker, in the target file `<config>/targets/<context>.json`; `files` writes the
// committed Folder and dashboards into the push folder `<cache>/push/<context>/` with each picker's
// `current` set from that file, and prints the gcx line that pushes them. The command runs gcx and
// asks on the terminal; nothing here runs anything or reads a file.
//
//   contextRefusal(name)      one line when a context name cannot name a target file, else null
//   isSet(env, name)          whether a variable is set: a string, not empty
//   gcxVariableRefusal(env)   one line while GCX_CONFIG, GCX_CONTEXT or one of GRAFANA_OVERRIDES
//                             is set, else null
//   gcxSecondsOf(text)        how long gcx has to answer, from SKYGGN_GRAFANA_GCX_SECONDS's text
//   cloudCommand(verb, name)  cloud learn or cloud files for that context, as a person types it
//   targetFile(cfg, name)     the target file: beside the config file, in targets/
//   pushFolder(cfg, name)     the push folder: beside the cache folder, in push/
//   gcxEnv(parentEnv)         the gcx child's whole environment: an allow-list, never the parent's
//   gcxArgs(name)             what the child is given: the context's data source list, as JSON
//   pickSources(listing)      gcx's list, sorted for each picker: Grafana Cloud's own source first
//   likely(source, picker)    whether a source's uid or name has Grafana Cloud's form for that picker
//   targetOf(picks)           the target file's object: each picker's uid alone, no name
//   targetWrong(text)         one line when a target file's text cannot set the pickers, else null
//   manifestsFor(files, target)  the committed files with each picker's `current` set, nothing else
//   strayFiles(entries, names)  what the push folder holds beside the files cloud files writes
//   gcxLine(name, folder)     the push, for the person to run
//
// `learn` writes uids alone into the target file, never a data source's name; `files` prints the
// types it set and the gcx line, never a uid or a name.

import { dirname, join } from 'node:path'

import { boardOf } from './dashboard-files.mjs'
import { isSet } from './grafana.mjs'

// The dashboards' three data source pickers: the variable, the store's type, its label in the
// dashboards, and the ending of Grafana Cloud's own name for the stack's source of that type.
export const PICKERS = [
  { name: 'metrics', type: 'prometheus', label: 'Metrics', ending: 'prom' },
  { name: 'logs', type: 'loki', label: 'Logs', ending: 'logs' },
  { name: 'traces', type: 'tempo', label: 'Traces', ending: 'traces' },
]

// gcx's list of one context's data sources as JSON, on its stdout.
export const gcxArgs = name => [`--context=${name}`, 'datasources', 'list', '-o', 'json']

// The names of the environment the gcx child gets from this command's own, and the three it gets
// set: no telemetry, no update check, and no hint lines for an agent.
export const PASSED = ['PATH', 'HOME', 'XDG_CONFIG_HOME']
export const GCX_SET = { GCX_TELEMETRY: 'disabled', GCX_NO_UPDATE_NOTIFIER: '1', GCX_AGENT_MODE: 'false' }

// Whether a variable counts as set (the lib's, given here too): a string that is not empty. The one
// test of it for every variable doctor, cleanGcxEnv and the cloud commands read.
export { isSet }

// The child's environment, built from nothing: the allow-list's names that are set, and the three.
// A GRAFANA_SERVER, GRAFANA_TOKEN or GCX_CONFIG in this command's environment could change which
// stack gcx asks, with which token: both commands refuse while one is set (gcxVariableRefusal), and
// nothing but the list is passed.
export function gcxEnv(parentEnv) {
  const env = {}
  for (const k of PASSED) if (isSet(parentEnv, k)) env[k] = parentEnv[k]
  return { ...env, ...GCX_SET }
}

// A context name names the target file and the push folder: one with a slash, a backslash or two
// dots in a row, or one of dots alone (`.` names the folder of every context's push folder), could
// name a file elsewhere, and a control character would reach the terminal.
export function contextRefusal(name) {
  const how = 'node scripts/grafana.mjs cloud learn <context>, with the name of a context in gcx\'s config'
  if (typeof name !== 'string' || name === '') return `no context named: ${how}`
  if (/[/\\]/.test(name) || name.includes('..')) return `a context name with /, \\ or .. is refused: it names a file (${how})`
  if (/^\.+$/.test(name)) return `a context name of dots alone is refused: it names a folder (${how})`
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return `a context name with a control character is refused: ${how}`
  if (name.startsWith('-')) return `a context name beginning with - is refused: ${how}`
  return null
}

// GCX_CONFIG names the config file gcx reads in place of its default one, and GCX_CONTEXT the
// context gcx takes when it is given no --context (gcx 1.9.1, run offline; a --context wins over it).
// learn passes neither to gcx, while the push line runs in the person's shell, and so does a gcx
// command they run without --context, such as `gcx config check`. So while either is set (not
// empty) here, both commands refuse: learn and the push then read one config, gcx's default, and a
// gcx command without --context takes that config's current context.
export const GCX_VARIABLES = ['GCX_CONFIG', 'GCX_CONTEXT']

// gcx's runtime overrides: every variable the table of gcx 1.9.1's own setup guide gives as
// overriding the selected context's fields at runtime (`gcx agent skills get setup-gcx`, "Path C:
// Environment Variables"), in its order. learn's gcx child gets none of them (gcxEnv), while the
// push line runs in the person's shell with any that is set there. So while one is set (not empty)
// here, both commands refuse, as for GCX_VARIABLES, and learn and the push read the same context.
// Seen offline with gcx 1.9.1 and a --context given: GRAFANA_STACK_ID makes `gcx config check` call
// an on-prem context a Grafana Cloud one, and GRAFANA_PROXY_ENDPOINT makes the configuration invalid.
export const GRAFANA_OVERRIDES = [
  'GRAFANA_SERVER', 'GRAFANA_TOKEN', 'GRAFANA_USER', 'GRAFANA_PASSWORD', 'GRAFANA_ORG_ID', 'GRAFANA_STACK_ID', 'GRAFANA_PROXY_ENDPOINT',
  'GRAFANA_TLS_CERT_FILE', 'GRAFANA_TLS_KEY_FILE', 'GRAFANA_TLS_CA_FILE',
  'GRAFANA_CLOUD_TOKEN', 'GRAFANA_CLOUD_API_URL', 'GRAFANA_CLOUD_OAUTH_URL', 'GRAFANA_CLOUD_STACK',
]

// The line names each variable set, never its value, and says what unsetting each kind gives.
export function gcxVariableRefusal(env) {
  const set = [...GCX_VARIABLES, ...GRAFANA_OVERRIDES].filter(k => isSet(env, k))
  if (!set.length) return null
  const names = set.length > 1 ? `${set.slice(0, -1).join(', ')} and ${set.at(-1)} are` : `${set[0]} is`
  const read = [isSet(env, 'GCX_CONFIG') && "gcx's default config", GRAFANA_OVERRIDES.some(k => isSet(env, k)) && 'the same context'].filter(Boolean)
  const so = [
    read.length && `cloud learn and the gcx line cloud files prints both read ${read.join(' and ')}`,
    isSet(env, 'GCX_CONTEXT') && "gcx config check and any gcx command run without --context take the config's current context, not GCX_CONTEXT's",
  ].filter(Boolean)
  return `${names} set: unset ${set.length > 1 ? 'them' : 'it'} (unset ${set.join(' ')}) and run this again, so ${so.join(', and ')}; nothing written`
}

// How long gcx has to answer, from SKYGGN_GRAFANA_GCX_SECONDS's text: unset or empty, 60 seconds;
// else a whole number from 1 to 3600, or a line saying it is not one.
export function gcxSecondsOf(text) {
  if (text === undefined || text === '') return { seconds: 60 }
  if (!/^\d+$/.test(text) || Number(text) < 1 || Number(text) > 3600) return { wrong: `SKYGGN_GRAFANA_GCX_SECONDS must be a whole number from 1 to 3600, not "${String(text).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?')}"` }
  return { seconds: Number(text) }
}

// `<config>` is the folder of the config file (SKYGGN_GRAFANA_CONFIG's, else ~/.config/skyggn), and
// `<cache>` the folder above the stack's cache (SKYGGN_GRAFANA_CACHE's, else ~/.cache/skyggn).
export const targetFile = (cfg, name) => join(dirname(cfg.configFile), 'targets', `${name}.json`)
export const pushFolder = (cfg, name) => join(dirname(cfg.cache), 'push', name)

// Grafana Cloud's own form for a stack's source of the picker's type, by uid or by name:
// grafanacloud-<anything>-prom (-logs, -traces), or exactly grafanacloud-prom (-logs, -traces).
export const likely = (source, picker) => {
  const form = new RegExp(`^grafanacloud-(?:.+-)?${picker.ending}$`)
  return form.test(source.uid) || form.test(source.name)
}

// gcx's answer read: `{ datasources: [{ uid, name, type, default, ... }] }`, an empty list included.
// For each picker, the sources of its type: those of Grafana Cloud's own form first, then the
// stack's default, then the rest, each group in the list's order. The first is the one taken when
// the person just presses Enter. A source with no uid cannot be picked and is left out. Throws one
// line when the answer is not a list of data sources.
export function pickSources(listing) {
  const list = listing?.datasources
  if (!listing || typeof listing !== 'object' || !Array.isArray(list)) throw new Error('gcx did not answer with a list of data sources')
  const sources = list.filter(s => s && typeof s === 'object' && typeof s.uid === 'string' && s.uid !== '' && typeof s.type === 'string')
    .map(s => ({ uid: s.uid, name: typeof s.name === 'string' ? s.name : '', type: s.type, default: s.default === true }))
  return PICKERS.map(picker => {
    const own = sources.filter(s => s.type === picker.type).map(s => ({ ...s, likely: likely(s, picker) }))
    const first = own.filter(s => s.likely)
    const dflt = own.filter(s => !s.likely && s.default)
    const rest = own.filter(s => !s.likely && !s.default)
    return { ...picker, sources: [...first, ...dflt, ...rest] }
  })
}

// The target file's object from the picks ({ metrics: source, ... }): a uid for each picker, and
// nothing else of the source.
export const targetOf = picks => Object.fromEntries(PICKERS.map(p => [p.name, { uid: picks[p.name].uid }]))

// One line when a target file's text cannot set the pickers: not JSON, not an object, a picker
// missing, or a uid that is not a string with something in it. The line never repeats a value.
export function targetWrong(text, file = 'the target file') {
  let target
  try {
    target = JSON.parse(text)
  } catch {
    return `${file} is not JSON: node scripts/grafana.mjs cloud learn <context> writes it again`
  }
  if (!target || typeof target !== 'object' || Array.isArray(target)) return `${file} does not hold a JSON object: cloud learn writes it again`
  for (const p of PICKERS) {
    const uid = target[p.name]?.uid
    if (!target[p.name] || typeof target[p.name] !== 'object') return `${file} has no ${p.name} picker: cloud learn writes it again`
    if (typeof uid !== 'string' || uid === '') return `${file}'s ${p.name} uid is not a string with something in it: cloud learn writes it again`
  }
  return null
}

// What a refusal of a picker says beside it: the pickers cloud files sets, so a file holding
// another is not a dashboard of this repository as cloud files knows them.
const PICKERS_SAID = `the dashboards' pickers are ${PICKERS.map(p => `${p.name} (${p.type})`).join(', ').replace(/, ([^,]*)$/, ' and $1')}, so this is not a file cloud files knows`

// The committed files ({ file, resource }) as the push takes them: each dashboard's data source
// pickers with `current` set to `{ text: '', value: <the target's uid> }`, and nothing else
// changed; the Folder and a dashboard with no picker as they are. Each is a copy. Throws one line
// for a dashboard that is not one, and for a picker this does not know or of another type.
export function manifestsFor(files, target) {
  return files.map(({ file, resource }) => {
    const copy = structuredClone(resource)
    if (copy?.kind !== 'Dashboard') return { file, resource: copy }
    boardOf(copy, file)
    for (const v of Array.isArray(copy.spec.variables) ? copy.spec.variables : []) {
      if (v?.kind !== 'DatasourceVariable') continue
      const picker = PICKERS.find(p => p.name === v.spec?.name)
      if (!picker) throw new Error(`${file}: a data source picker this does not know, ${JSON.stringify(v.spec?.name)}; ${PICKERS_SAID}`)
      if (v.spec.pluginId !== picker.type) throw new Error(`${file}: the ${picker.name} picker is for ${JSON.stringify(v.spec.pluginId)}, not ${picker.type}; ${PICKERS_SAID}`)
      v.spec.current = { text: '', value: target[picker.name].uid }
    }
    return { file, resource: copy }
  })
}

// The names the push folder holds that cloud files does not write (`names`), sorted: each would be
// pushed with the rest, since the gcx line pushes the whole folder.
export const strayFiles = (entries, names) => entries.filter(n => !names.includes(n)).sort()

// A value as a shell takes it: quoted when it holds anything a shell would read.
export const shellArg = v => (/^[\w./:@%+=-]+$/.test(v) ? v : `'${v.replace(/'/g, `'\\''`)}'`)

// cloud learn or cloud files for a context, as the person types it again: the name quoted as the
// push line quotes it.
export const cloudCommand = (verb, name) => `node scripts/grafana.mjs cloud ${verb} ${shellArg(name)}`

// The push of the push folder, as `docs/grafana.md` gives it.
export const gcxLine = (name, folder) => `GCX_NO_UPDATE_NOTIFIER=1 gcx ${shellArg(`--context=${name}`)} resources push -p ${shellArg(folder)} --omit-manager-fields`
