// `node scripts/grafana.mjs cloud push [<context>]`, `cloud learn <context>` and `cloud files
// <context>`: the dashboards for one Grafana Cloud stack, pushed with gcx, each data source picker
// opening on that stack's own source. `learn` reads what gcx lists for the context and keeps the
// person's picks, a uid for each picker, in the target file `<config>/targets/<context>.json`;
// `files` writes the committed Folder and dashboards into the push folder `<cache>/push/<context>/`
// with each picker's `current` set from that file, and prints the gcx line that pushes them; `push`
// does both when needed, has the stack check the files, shows what goes where, and after a typed
// yes pushes them with gcx. First the pure part, then the three runs (cloudLearn, cloudFiles,
// cloudPush), each taking `io`, what scripts/grafana.mjs hands it: its ask, the stop and Stop it
// imports from scripts/lib/download.mjs, its clearStale, its SECRET_FS and its reader of the
// committed files. Nothing runs at import.
//
//   contextRefusal(name, verb)  one line when a context name cannot name a target file, else null
//   isSet(env, name)          whether a variable is set: a string, not empty
//   gcxVariableRefusal(env, verb)  one line while GCX_CONFIG, GCX_CONTEXT or one of
//                             GRAFANA_OVERRIDES is set, else null
//   gcxSecondsOf(text)        how long gcx has to answer, from SKYGGN_GRAFANA_GCX_SECONDS's text
//   cloudCommand(verb, name)  cloud push, learn or files for that context, as a person types it
//   targetFile(cfg, name)     the target file: beside the config file, in targets/
//   pushFolder(cfg, name)     the push folder: beside the cache folder, in push/
//   gcxEnv(parentEnv)         the gcx child's whole environment: an allow-list, never the parent's
//   gcxArgs(name)             what the child is given: the context's data source list, as JSON
//   pickSources(listing)      gcx's list, sorted for each picker: Grafana Cloud's own source first
//   likely(source, picker)    whether a source's uid or name has Grafana Cloud's form for that picker
//   targetOf(picks)           the target file's object: each picker's uid alone, no name
//   targetWrong(text, file, how)  one line when a target file's text cannot set the pickers, else null
//   manifestsFor(files, target)  the committed files with the annotation GRANT and each picker's
//                             `current` set, nothing else
//   strayFiles(entries, names)  what the push folder holds beside the files cloud files writes
//   gcxLine(name, folder)     the push, for the person to run
//   contextsArgs(), healthArgs(name), validateArgs(name, folder), pushArgs(name, folder)
//                             what push gives gcx: its contexts, the stack's health, the check
//                             of the push folder, the push of it
//   stacksOf(answer)          gcx's contexts that name a stack, with its address
//   pickContext(stacks, names, given)  the context push takes, or one line saying why none
//   shownServer(server)       a stack's address as the terminal shows it, and whether to link it
//   majorOf(answer)           Grafana's version from the stack's health
//   keptListed(listing, target)  the picker whose kept uid the stack no longer lists, else null
//   pushCount(text)           gcx's count of what it pushed, else null
//   pushRows(files, name, shown, first), pushQuestion(files, name)  what push shows, and asks
//   plain(text)               a value as the terminal shows it: a control character becomes ?
//   tokenShaped(word)         whether a word looks like a token
//   cloudTokenRefusal(args)   one line when a word of the command line looks like a token, else null
//   stackAddress(text)        the stack's address and gcx context from what was typed, or a refusal
//   sameServer(server, address)  whether gcx saved the context at that address
//   heldIn(view)              whether gcx's config holds anything a sign-in could change
//   gcxUserFiles(env, home, platform)  the user config files gcx may read, in gcx's order
//   filesWhy(...)             why gcx's config file cannot be checked as one plain file of yours, or null
//   signInWay(view, context)  how gcx signed in to a context: a token or the browser, or a refusal
//   stopWaits(view, context)  how long a stop of gcx waits for it, by how the context signed in
//   gcxLeftovers(names)       gcx's temporary copies of its config among a folder's names
//   byHand(context, address)  the three gcx lines of the sign-in, for the person to run
//   viewArgs(), pathArgs(), SET_ARGS, loginArgs(context, address)  what the sign-in gives gcx
//   signInEnv(parentEnv)      the sign-in's environment: gcxEnv's, and TERM
//   stopGroup(child, waits)   gcx's group asked to end, then made to, settled once gcx has ended
//   runGcx(args, run, said), runSignIn(args, run)  a gcx call with its output hidden, and the
//                             sign-in, which has the terminal
//
// `learn` writes uids alone into the target file, never a data source's name; `files` prints the
// types it set and the gcx line, never a uid or a name; nothing here prints what gcx says, which may
// hold its config's lines, but gcx's own sign-in, which writes on the terminal itself.

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'

import { boardOf } from './dashboard-files.mjs'
import { agreed, hideSecrets, holdsSecret, isSet, writeSecret } from './grafana.mjs'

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
// stack gcx asks, with which token: the three cloud commands refuse while one is set
// (gcxVariableRefusal), and nothing but the list is passed. The sign-in call alone also gets TERM
// (signInEnv), so gcx can draw its menus and its masked prompt.
export function gcxEnv(parentEnv) {
  const env = {}
  for (const k of PASSED) if (isSet(parentEnv, k)) env[k] = parentEnv[k]
  return { ...env, ...GCX_SET }
}

// A context name names the target file and the push folder: one with a slash, a backslash or two
// dots in a row, or one of dots alone (`.` names the folder of every context's push folder), could
// name a file elsewhere, and a control character would reach the terminal. One that holds what is
// never printed (holdsSecret) would be repeated by the lines after this one: gcx's config can hold
// such a name, so its line says to rename it. No refusal repeats the name. `verb` names the command
// the line points to: push's own, else learn's.
export function contextRefusal(name, verb = 'learn') {
  const how = `node scripts/grafana.mjs cloud ${verb === 'push' ? 'push' : 'learn'} <context>, with the name of a context in gcx's config`
  if (typeof name !== 'string' || name === '') return `no context named: ${how}`
  if (/[/\\]/.test(name) || name.includes('..')) return `a context name with /, \\ or .. is refused: it names a file (${how})`
  if (/^\.+$/.test(name)) return `a context name of dots alone is refused: it names a folder (${how})`
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return `a context name with a control character is refused: ${how}`
  if (name.startsWith('-')) return `a context name beginning with - is refused: ${how}`
  if (holdsSecret(name)) return `a context name that reads as an address with a password, a query string or a fragment is refused: rename it in gcx, then run this again (${how})`
  return null
}

// GCX_CONFIG names the config file gcx reads in place of its default one, and GCX_CONTEXT the
// context gcx takes when it is given no --context (a --context wins over it).
// learn passes neither to gcx, while the push line runs in the person's shell, and so does a gcx
// command they run without --context, such as `gcx config check`. So while either is set (not
// empty) here, the three cloud commands refuse: learn, push and the push line then read one config,
// gcx's default, and a gcx command without --context takes that config's current context.
export const GCX_VARIABLES = ['GCX_CONFIG', 'GCX_CONTEXT']

// gcx's runtime overrides: every variable the table of gcx 1.9.1's own setup guide gives as
// overriding the selected context's fields at runtime (`gcx agent skills get setup-gcx`, "Path C:
// Environment Variables"), in its order. learn's gcx child gets none of them (gcxEnv), while the
// push line runs in the person's shell with any that is set there. So while one is set (not empty)
// here, the three cloud commands refuse, as for GCX_VARIABLES, and learn and the push line read the
// same context.
// Even with a --context given, GRAFANA_STACK_ID may make `gcx config check` call an on-prem context a
// Grafana Cloud one, and GRAFANA_PROXY_ENDPOINT may make the configuration invalid.
export const GRAFANA_OVERRIDES = [
  'GRAFANA_SERVER', 'GRAFANA_TOKEN', 'GRAFANA_USER', 'GRAFANA_PASSWORD', 'GRAFANA_ORG_ID', 'GRAFANA_STACK_ID', 'GRAFANA_PROXY_ENDPOINT',
  'GRAFANA_TLS_CERT_FILE', 'GRAFANA_TLS_KEY_FILE', 'GRAFANA_TLS_CA_FILE',
  'GRAFANA_CLOUD_TOKEN', 'GRAFANA_CLOUD_API_URL', 'GRAFANA_CLOUD_OAUTH_URL', 'GRAFANA_CLOUD_STACK',
]

// The line names each variable set, never its value, and says what unsetting each kind gives.
// cloud push refuses the same names: its gcx child never sees them, but each says the person meant
// another config or stack than the one push would use, and a gcx command they run in this shell
// (the check a failure names) would read it.
export function gcxVariableRefusal(env, verb = 'learn') {
  const set = [...GCX_VARIABLES, ...GRAFANA_OVERRIDES].filter(k => isSet(env, k))
  if (!set.length) return null
  const names = set.length > 1 ? `${set.slice(0, -1).join(', ')} and ${set.at(-1)} are` : `${set[0]} is`
  if (verb === 'push') return `${names} set: unset ${set.length > 1 ? 'them' : 'it'} (unset ${set.join(' ')}) and run this again, so cloud push and gcx run in this shell read the same config and context; nothing written`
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

// `<config>` is the folder of the config file (SKYGGN_GRAFANA_CONFIG's, else skyggn/ under XDG_CONFIG_HOME or ~/.config), and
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
// `how` is the command that writes it again, as push names it; cloud files names it shorter.
export function targetWrong(text, file = 'the target file', how) {
  const again = short => `${how ?? short} writes it again`
  let target
  try {
    target = JSON.parse(text)
  } catch {
    return `${file} is not JSON: ${again('node scripts/grafana.mjs cloud learn <context>')}`
  }
  if (!target || typeof target !== 'object' || Array.isArray(target)) return `${file} does not hold a JSON object: ${again('cloud learn')}`
  for (const p of PICKERS) {
    const uid = target[p.name]?.uid
    if (!target[p.name] || typeof target[p.name] !== 'object') return `${file} has no ${p.name} picker: ${again('cloud learn')}`
    if (typeof uid !== 'string' || uid === '') return `${file}'s ${p.name} uid is not a string with something in it: ${again('cloud learn')}`
  }
  return null
}

// What a refusal of a picker says beside it: the pickers cloud files sets, so a file holding
// another is not a dashboard of this repository as cloud files knows them.
const PICKERS_SAID = `the dashboards' pickers are ${PICKERS.map(p => `${p.name} (${p.type})`).join(', ').replace(/, ([^,]*)$/, ' and $1')}, so this is not a file cloud files knows`

// The annotation that asks Grafana for a resource's default rights when it makes it: the one who
// makes it gets Admin, the Editor and Viewer roles Edit and View. Grafana reads it on a create
// alone. Grafana Cloud grants a new folder no rights without it, so a folder made without it holds
// none for gcx's service account, and the dashboards cannot be filed in it.
export const GRANT = 'grafana.app/grant-permissions'

// The committed files ({ file, resource }) as the push takes them: each with the annotation GRANT
// set to `default` beside its own annotations, each dashboard's data source pickers with `current`
// set to `{ text: '', value: <the target's uid> }`, and nothing else changed. Each is a copy.
// Throws one line for a dashboard that is not one, and for a picker this does not know or of
// another type.
export function manifestsFor(files, target) {
  return files.map(({ file, resource }) => {
    const copy = structuredClone(resource)
    if (copy?.metadata && typeof copy.metadata === 'object') copy.metadata.annotations = { ...(copy.metadata.annotations ?? {}), [GRANT]: 'default' }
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

// cloud push, learn or files for a context, as the person types it again: the name quoted as the
// push line quotes it.
export const cloudCommand = (verb, name) => `node scripts/grafana.mjs cloud ${verb} ${shellArg(name)}`

// The push of the push folder, as `docs/grafana.md` gives it.
export const gcxLine = (name, folder) => `GCX_NO_UPDATE_NOTIFIER=1 gcx ${shellArg(`--context=${name}`)} resources push -p ${shellArg(folder)} --omit-manager-fields`

// A value of gcx's answer as the terminal shows it: a control character becomes ?.
export const plain = s => String(s).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?')

// --- cloud push: what it gives gcx, and what it reads of gcx's answers ---

// gcx's contexts as JSON, read from its config alone: no stack is asked.
export const contextsArgs = () => ['--no-color', 'config', 'list-contexts', '-o', 'json']
// The stack's health, Grafana's version in it: a GET of /api/health through the context.
export const healthArgs = name => [`--context=${name}`, '--no-color', 'api', '/api/health', '-o', 'json']
// The stack's own check of the push folder's files: nothing is stored.
export const validateArgs = (name, folder) => [`--context=${name}`, '--no-color', 'resources', 'validate', '-p', folder, '--on-error=fail', '-o', 'text']
// The push of the push folder: each resource made, or put over the one with its uid; with no
// manager fields, so no path of this machine reaches the stack.
export const pushArgs = (name, folder) => [`--context=${name}`, '--no-color', 'resources', 'push', '-p', folder, '--omit-manager-fields', '--on-error=fail', '-o', 'text']

// gcx's contexts that name a stack, `{ name, server }` in gcx's order, from its answer
// `{ contexts: [{ name, server, current }] }`: a context with no server (a fresh gcx's `default`)
// names none. Throws one line when the answer is no list of contexts.
export function stacksOf(answer) {
  if (!answer || typeof answer !== 'object' || !Array.isArray(answer.contexts)) throw new Error('gcx did not answer with a list of contexts')
  return answer.contexts.filter(c => c && typeof c.name === 'string' && c.name !== '' && typeof c.server === 'string' && c.server !== '').map(c => ({ name: c.name, server: c.server }))
}
// The names of all of gcx's contexts, a stack or not.
export const contextNames = answer => answer.contexts.filter(c => c && typeof c.name === 'string' && c.name !== '').map(c => c.name)

// Names in a line: `a`, `a and b`, `a, b and c`.
const listed = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''))
const SIGN_IN = 'as docs/grafana.md says (The dashboards in Grafana Cloud)'

// The line for gcx's only stack when its name looks like a token: the name is never shown.
export const TOKEN_CONTEXT = 'gcx has a context whose name looks like a token (not shown): rename it in gcx, then run this again; nothing written'

// The context push takes: the one named, or with none named gcx's only context with a stack, never
// gcx's current one. `{ name, server, only }`, or `{ refusal }`: one line naming what to do. A stack
// whose name looks like a token is never taken without its name, and never named: a list counts it.
// What is never printed is hidden in each name a list shows (hideSecrets).
export function pickContext(stacks, names, given) {
  const shown = stacks.filter(s => !tokenShaped(s.name)).map(s => plain(hideSecrets(s.name)))
  const hidden = stacks.length - shown.length
  const them = hidden ? [...shown, hidden > 1 ? `${hidden} whose names look like tokens (not shown)` : 'one whose name looks like a token (not shown)'] : shown
  if (given === undefined) {
    if (stacks.length === 1) return hidden ? { refusal: TOKEN_CONTEXT } : { ...stacks[0], only: true }
    if (!stacks.length) return { refusal: `gcx has no context with a stack: sign gcx in to yours ${SIGN_IN}, then run this again; nothing written` }
    return { refusal: `gcx has ${stacks.length} stacks, ${listed(them)}: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written` }
  }
  const named = stacks.find(s => s.name === given)
  if (named) return { ...named, only: false }
  if (names.includes(given)) return { refusal: `gcx's context ${plain(given)} has no stack: sign gcx in to yours under that name ${SIGN_IN}, or name another; nothing written` }
  if (!stacks.length) return { refusal: `gcx has no context ${plain(given)}, and no context with a stack: sign gcx in to yours ${SIGN_IN}; nothing written` }
  return { refusal: `gcx has no context ${plain(given)}: its ${stacks.length > 1 ? 'stacks are' : 'stack is'} ${listed(them)}; nothing written` }
}

// A stack's address as the terminal shows it: its scheme, host and path alone, so no user or
// password, no query, no fragment, and no trailing slash; a control character as ?; `link` when it
// is an http: or https: address the dashboards' link can follow. Text that is no address with a
// host is shown from after its last @, so a user and password before one never show, cut to 200
// characters, with no link.
export function shownServer(server) {
  const text = String(server)
  let url
  try { url = new URL(text) } catch {}
  if (url?.host) return { shown: plain(`${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`), link: url.protocol === 'http:' || url.protocol === 'https:' }
  return { shown: plain(text.slice(text.lastIndexOf('@') + 1).slice(0, 200)), link: false }
}

// Grafana's version from the stack's health (`{ version: '13.3.1', ... }`): `{ version, major }`,
// or `{}` when it holds none that can be read.
export function majorOf(answer) {
  const version = answer && typeof answer === 'object' ? answer.version : undefined
  const m = typeof version === 'string' ? version.match(/^(\d+)\./) : null
  return m ? { version: plain(version.slice(0, 40)), major: Number(m[1]) } : {}
}

// The first picker whose kept uid the stack no longer lists with that picker's type, else null.
// Throws as pickSources does when the answer is no list of data sources.
export function keptListed(listing, target) {
  const list = listing?.datasources
  if (!listing || typeof listing !== 'object' || !Array.isArray(list)) throw new Error('gcx did not answer with a list of data sources')
  return PICKERS.find(p => !list.some(s => s && s.uid === target[p.name].uid && s.type === p.type)) ?? null
}

// gcx's count of a push (`5 resources pushed, 0 errors`), the last in what it said on either
// stream: `{ pushed, errors }`, else null.
export function pushCount(text) {
  const all = [...String(text).matchAll(/(\d+) resources? pushed, (\d+) errors?/g)]
  return all.length ? { pushed: Number(all.at(-1)[1]), errors: Number(all.at(-1)[2]) } : null
}

const folderOf = files => plain(files.find(f => f.resource?.kind === 'Folder')?.resource?.metadata?.name ?? 'skyggn')
const boardsOf = files => files.filter(f => f.resource?.kind === 'Dashboard')

// What push shows once the stack's check found no errors: where the files go, what each does
// there, and what the menus open on.
export function pushRows(files, name, shown, first) {
  const boards = boardsOf(files).map(f => plain(f.resource.metadata?.name))
  return [
    `no errors; what goes to ${plain(name)}, at ${shown}:`,
    `  the folder ${folderOf(files)}, and in it ${listed(boards)}`,
    '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
    first ? '  each Metrics, Logs and Traces menu on the source picked above'
      : `  each Metrics, Logs and Traces menu on the source kept for ${plain(name)} (${cloudCommand('learn', name)} picks again)`,
  ]
}
// The question before the push.
export const pushQuestion = (files, name) => `replace the folder ${folderOf(files)} and its ${boardsOf(files).length} dashboards in ${plain(name)}, edits made there included? [y/N] `

// --- the token rule ---

// The flags a token may be given under: the names the command's own rule refuses (TOKENISH in the
// lib).
const TOKEN_FLAGS = ['token', 'password', 'passwd', 'pass', 'secret', 'api-key', 'apikey', 'key', 'auth', 'authorization']

// Whether a word looks like a token. Case is ignored for the prefixes: glsa_ or glc_ anywhere in it
// (a service account's token, a Cloud access policy's), or gat_ or gar_ at its start (gcx's browser
// sign-in). Or it starts with eyJ and has 16 characters or more (an older API key, a JSON web token).
// Or it has 32 characters or more, all letters, digits and _ + / = -, no dot, and is hex digits
// alone or holds an upper-case letter, a lower-case letter and a digit. A long context name of
// lower-case words, dashes and digits passes.
export function tokenShaped(word) {
  if (typeof word !== 'string') return false
  if (/glsa_|glc_/i.test(word) || /^ga[tr]_/i.test(word)) return true
  if (word.startsWith('eyJ') && word.length >= 16) return true
  if (word.length < 32 || !/^[\w+/=-]+$/.test(word)) return false
  return /^[0-9a-f]+$/i.test(word) || (/[A-Z]/.test(word) && /[a-z]/.test(word) && /\d/.test(word))
}

// The line for a word of a cloud command that looks like a token: it never holds the word.
export const TOKEN_REFUSAL = "that looks like a token, not a context name (not shown): a token typed on the command line is in your shell's history, so take it out of there, and replace it if others can read that history; cloud takes no token, gcx asks for its own; nothing written"

// TOKEN_REFUSAL when any word of the command line looks like a token, else null. A word is looked at
// as it is; a flag also by its name without the dashes and before =, and by its value after =. A
// flag named as a token's (TOKEN_FLAGS) is refused too. scripts/grafana.mjs asks this before its
// parser, which would print a flag it does not know, and before any line that names a word.
export function cloudTokenRefusal(args) {
  for (const a of Array.isArray(args) ? args : []) {
    if (typeof a !== 'string' || a === '--') continue
    if (tokenShaped(a)) return TOKEN_REFUSAL
    if (!a.startsWith('-')) continue
    const at = a.indexOf('=')
    const name = (at < 0 ? a : a.slice(0, at)).replace(/^-+/, '')
    if (TOKEN_FLAGS.includes(name.toLowerCase()) || tokenShaped(name) || (at >= 0 && tokenShaped(a.slice(at + 1)))) return TOKEN_REFUSAL
  }
  return null
}

// --- the guided sign-in: its pure part ---

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const emptyObject = v => isObject(v) && Object.keys(v).length === 0
const filled = v => typeof v === 'string' && v.trim() !== ''

// The refusals of the address typed: none of them holds what was typed.
const NO_ADDRESS = 'no address given: nothing written'
const TOKEN_ADDRESS = "that looks like a token, not your stack's address (not shown): gcx asks for the token itself, after the yes; nothing written"
const NOT_CLOUD = "that is no Grafana Cloud stack's address, https://<stack>.grafana.net (not shown): for another address, sign gcx in by hand as docs/grafana.md says (Pushed with gcx); nothing written"

// The stack's address and gcx's context for it, from what the person typed: `{ address, context }`,
// or `{ refusal }`. Blanks around it are dropped. It must be https://<stack>.grafana.net, where
// <stack> is 1 to 63 letters, digits or dashes, not starting or ending with a dash, case ignored; a
// path, a query and a fragment after it are dropped (the browser's bar holds them), while a user, a
// password, a port or any other host is refused. Text holding glsa_, glc_, gat_ or gar_, or a word
// shaped like a token, is refused as one. The context is <stack> in lower case, and the address
// https://<context>.grafana.net.
export function stackAddress(text) {
  const t = String(text ?? '').trim()
  if (!t) return { refusal: NO_ADDRESS }
  if (/gl(?:sa|c)_|ga[tr]_/i.test(t) || t.split(/\s+/).some(tokenShaped)) return { refusal: TOKEN_ADDRESS }
  if (/[\s\u0000-\u001f\u007f-\u009f]/.test(t)) return { refusal: NOT_CLOUD }
  const m = /^https:\/\/([a-z0-9-]{1,63})\.grafana\.net(?:[/?#].*)?$/i.exec(t)
  if (!m || m[1].startsWith('-') || m[1].endsWith('-')) return { refusal: NOT_CLOUD }
  const context = m[1].toLowerCase()
  if (contextRefusal(context, 'push') || tokenShaped(context)) return { refusal: NOT_CLOUD }
  return { address: `https://${context}.grafana.net`, context }
}

// An https: address of a host alone: no user, password or port, no query or fragment, no path but /.
const BARE = /^https:\/\/([^/?#@:\s]+)\/?$/i

// Whether the server gcx saved for a context is the address the person gave: both bare https:
// addresses (BARE) of the same host, case ignored.
export function sameServer(server, address) {
  if (typeof server !== 'string' || typeof address !== 'string' || !BARE.test(server) || !BARE.test(address)) return false
  try { return new URL(server).hostname === new URL(address).hostname } catch { return false }
}

// Whether gcx's config (`gcx config view -o json`) holds anything a sign-in could change or that is
// the person's: a stack, a Grafana Cloud entry, a context with anything in it, or a keychain choice
// other than off. A fresh gcx's empty `default` context holds nothing, and neither do its version,
// its current context, its telemetry choice or its resources. What is no object holds something.
export function heldIn(view) {
  if (!isObject(view)) return true
  for (const k of ['stacks', 'cloud']) if (view[k] !== undefined && !emptyObject(view[k])) return true
  if (view.contexts !== undefined && (!isObject(view.contexts) || !Object.values(view.contexts).every(emptyObject))) return true
  if (view.credentials !== undefined && !isObject(view.credentials)) return true
  const keychain = view.credentials?.keychain
  return keychain !== undefined && String(keychain).trim().toLowerCase() !== 'off'
}

// The user config files gcx may read, in gcx's order, the first found alone read: HOME's .config,
// then XDG_CONFIG_HOME's when it is set, else on macOS its Application Support folder. None without
// a home. gcx makes a new one in HOME's .config.
export function gcxUserFiles(env, home, platform) {
  if (typeof home !== 'string' || home === '') return []
  const files = [join(home, '.config', 'gcx', 'config.yaml')]
  if (isSet(env, 'XDG_CONFIG_HOME')) files.push(join(env.XDG_CONFIG_HOME, 'gcx', 'config.yaml'))
  else if (platform === 'darwin') files.push(join(home, 'Library', 'Application Support', 'gcx', 'config.yaml'))
  return [...new Set(files)]
}

// Why gcx's config file cannot be taken as one plain file of the person's, under their home.
const MANY_FILES = 'gcx has more than one config file, or one outside your home folder'
const LINKED = "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder"
const NOT_YOURS = "gcx's config file, or a folder above it, is not yours"

// Null when gcx's config file is one plain file of the person's, under their home, with no link
// above it there; else why not. `files` are gcxUserFiles's, `look(path)` gives `{ kind, uid }`
// (kind file, dir, link, other or none), `uid` is the person's (undefined skips the owner checks),
// `rows` what `gcx config path -o json` listed (undefined skips them), and `one` asks for exactly one
// file found. The rules, in order: more than one found; the one found no plain file; the file (the
// one found, else the first of `files`) outside the home; the rows not exactly one `user` row naming
// that file while it is there, or none while it is not; then each folder from the file's up to the
// home missing (gcx makes it), or a folder of the person's; and the file theirs.
export function filesWhy({ files, home, uid, look, rows, one = false }) {
  const found = files.filter(f => look(f).kind !== 'none')
  if (found.length > 1 || (one && found.length !== 1)) return MANY_FILES
  if (found.length === 1 && look(found[0]).kind !== 'file') return LINKED
  const file = found[0] ?? files[0]
  if (typeof file !== 'string' || typeof home !== 'string' || home === '') return MANY_FILES
  const rel = relative(home, file)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return MANY_FILES
  if (rows !== undefined) {
    if (!Array.isArray(rows) || rows.length > 1) return MANY_FILES
    if (rows.length === 1 && (!found.length || !isObject(rows[0]) || rows[0].type !== 'user' || rows[0].path !== file)) return MANY_FILES
    if (!rows.length && found.length) return MANY_FILES
  }
  for (let d = dirname(file); d !== home && d !== dirname(d); d = dirname(d)) {
    const { kind, uid: owner } = look(d)
    if (kind === 'none') continue
    if (kind !== 'dir') return LINKED
    if (uid !== undefined && owner !== uid) return NOT_YOURS
  }
  if (found.length && uid !== undefined && look(found[0]).uid !== uid) return NOT_YOURS
  return null
}

// A sign-in through the browser, and one with a token, in an entry of gcx's config: by its
// auth-method first, then by a field gcx keeps for that way that is not empty. A value is never read
// further, and a redacted one counts as set.
const methodOf = e => String(e?.['auth-method'] ?? '').trim().toLowerCase()
const browserIn = e => isObject(e) && (methodOf(e) === 'oauth' || filled(e['oauth-token']) || filled(e['oauth-refresh-token']))
const tokenIn = e => isObject(e) && (methodOf(e) === 'token' || filled(e.token))
// A context's Grafana entry (its stack's `grafana`) and its Grafana Cloud entry, in gcx's view.
const entriesOf = (view, context) => {
  const c = isObject(view) && isObject(view.contexts) ? view.contexts[context] : undefined
  const grafana = isObject(c) && typeof c.stack === 'string' && isObject(view.stacks) && isObject(view.stacks[c.stack]) ? view.stacks[c.stack].grafana : undefined
  const cloud = isObject(c) && typeof c.cloud === 'string' && isObject(view.cloud) ? view.cloud[c.cloud] : undefined
  return { grafana, cloud }
}

// How gcx signed in to a context, from its view: `{ way: 'token' | 'browser', cloud }`, `cloud` how
// its Grafana Cloud (grafana.com) entry signs in, if at all; or `{ refusal }`, one line naming the
// context, never a value. A browser sign-in must go through an https: address of Grafana Cloud's.
export function signInWay(view, context) {
  const ctx = plain(context)
  const { grafana, cloud } = entriesOf(view, context)
  const also = browserIn(cloud) ? 'browser' : tokenIn(cloud) ? 'token' : undefined
  if (browserIn(grafana)) {
    let proxy
    try { proxy = new URL(grafana['proxy-endpoint']) } catch {}
    if (!proxy || proxy.protocol !== 'https:' || proxy.username || proxy.password || proxy.port || !proxy.hostname.endsWith('.grafana.net')) return { refusal: `gcx's browser sign-in for ${ctx} goes through an address that is not Grafana Cloud's: nothing pushed; ${checkLine(context)} says which` }
    return { way: 'browser', cloud: also }
  }
  if (tokenIn(grafana)) return { way: 'token', cloud: also }
  return { refusal: `gcx's context ${ctx} holds no token and no browser sign-in: nothing pushed; ${checkLine(context)} says why` }
}

// How long a stop of gcx waits for it (stopGroup), in milliseconds: SIGINT, then SIGTERM after
// `term`, then SIGKILL after `kill` more. gcx ends at SIGINT, and at SIGTERM at once. A context
// signed in through the browser gets one long wait and no SIGTERM, since gcx may be writing a
// refreshed sign-in to its file, which it finishes for up to 30 s past a cancel; `say` is the line
// printed then.
export const STOP_WAITS = { term: 2000, kill: 2000 }
export const BROWSER_WAITS = { kill: 35000, say: 'waiting up to 35 s for gcx to end, so it keeps its sign-in' }

// The waits for gcx's calls on a context, from gcx's view: the browser's when its Grafana or Grafana
// Cloud entry signs in through the browser, or when the view could not be read.
export const stopWaits = (view, context) => {
  if (!isObject(view)) return BROWSER_WAITS
  const { grafana, cloud } = entriesOf(view, context)
  return browserIn(grafana) || browserIn(cloud) ? BROWSER_WAITS : STOP_WAITS
}

// gcx's temporary copies of its config file among a folder's names: what a write of gcx's cut short
// leaves, which may hold a token.
export const gcxLeftovers = names => names.filter(n => typeof n === 'string' && n.startsWith('config.yaml-') && n.endsWith('.tmp')).sort()

// The three gcx lines of the sign-in, for the person to run in their own terminal: the context
// quoted as a shell takes it, unless it is the placeholder.
const A_CONTEXT = '<context>'
const AN_ADDRESS = 'https://<stack>.grafana.net'
export function byHand(context = A_CONTEXT, address = AN_ADDRESS) {
  const who = context === A_CONTEXT ? context : shellArg(context)
  const where = address === AN_ADDRESS ? address : shellArg(address)
  return [
    `GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled`,
    `GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off`,
    `GCX_NO_UPDATE_NOTIFIER=1 gcx login ${who} --server ${where}`,
  ]
}

// What the sign-in gives gcx: its merged config with every secret redacted, the config files it
// reads, the two keys, and the login, which asks the person itself. None holds a flag that answers
// for the person, a token, another config or another context.
export const viewArgs = () => ['--no-color', 'config', 'view', '-o', 'json']
export const pathArgs = () => ['--no-color', 'config', 'path', '-o', 'json']
export const SET_ARGS = [['config', 'set', 'diagnostics.telemetry', 'disabled'], ['config', 'set', 'credentials.keychain', 'off']]
export const loginArgs = (context, address) => ['login', context, '--server', address]

// The sign-in's environment: gcxEnv's, and TERM when it is set.
export const SIGN_IN_PASSED = ['TERM']
export const signInEnv = parentEnv => ({ ...gcxEnv(parentEnv), ...Object.fromEntries(SIGN_IN_PASSED.filter(k => isSet(parentEnv, k)).map(k => [k, parentEnv[k]])) })

// The sign-in's time limit is this many times gcx's seconds: the person types there.
export const SIGN_IN_TIMES = 10

// --- the runs ---

// What gcx may print on its stdout before it is stopped, and what of its stderr is kept, its end,
// where a push's count comes last: never shown.
const GCX_MOST = 16 * 1024 * 1024
const GCX_ERR_MOST = 64 * 1024
// How long the streams of a gcx that has ended are still read: a process it started outside its
// group may hold them open.
const GCX_GRACE_MS = 500

// gcx started in the run's folder, in a process group and session of its own: the one place gcx is
// started. The terminal's Ctrl-C then reaches this command alone, and a stop reaches gcx's group.
const startGcx = (args, run, stdio, env) => spawn('gcx', args, { cwd: run.cwd, env, stdio, detached: true })

// The line a Ctrl-C was typed on, ended: written at once, so a terminal that is gone is a throw
// caught here, not an error event that would end this command.
const lineEnd = () => { try { writeSync(1, '\n') } catch {} }

// One stop for each child: a second call joins the first.
const stops = new WeakMap()

// gcx's process group asked to end, then made to: SIGINT, then SIGTERM after `waits.term` ms (when
// given), then SIGKILL after `waits.kill` ms more; `waits.say` printed first. gcx removes its
// temporary copy of its config on its way out at SIGINT. Once gcx has ended, the rest of its group
// gets SIGKILL, once. Settles when gcx has ended, or 1 s after the SIGKILL whatever happens. The
// line is written at once, so a terminal that is gone is a throw caught here, not an error event
// that would end this command before gcx has.
export function stopGroup(child, waits = STOP_WAITS) {
  if (stops.has(child)) return stops.get(child)
  const stopping = new Promise(done => {
    const timers = []
    const group = sig => { try { process.kill(-child.pid, sig) } catch {} }
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      timers.forEach(clearTimeout)
      done()
    }
    const ended = () => { group('SIGKILL'); settle() }
    if (child.exitCode !== null || child.signalCode !== null) return ended()
    child.once('exit', ended)
    if (waits.say) try { writeSync(1, `${waits.say}\n`) } catch {}
    group('SIGINT')
    let at = 0
    if (waits.term !== undefined) {
      at += waits.term
      timers.push(setTimeout(() => group('SIGTERM'), at))
    }
    timers.push(setTimeout(() => { group('SIGKILL'); timers.push(setTimeout(settle, 1000)) }, at + waits.kill))
  })
  stops.set(child, stopping)
  return stopping
}

// gcx run as a child in `run.cwd`, with the allow-list's environment alone, its stdin closed, in a
// process group of its own; its stdout and stderr read, never printed (on a config it refuses, gcx
// may print that config's lines). `{ how, code, signal, out, err }`: `how` is 'missing' when it could
// not be run (`error` then says why), 'late' when it did not end in `run.seconds`, 'interrupted' at
// a Ctrl-C (or one taken before it started, or once the run is ending, when it never runs) and
// 'long' past GCX_MOST, each of those three with gcx's process group stopped (stopGroup, with
// `run.waits`): gcx and every process of its own still in that group, not one that left it; else
// `how` is undefined. The first of the three stands. Once gcx has ended, what its streams gave by
// then, or GCX_GRACE_MS later, is its answer. `run.child` is gcx while it runs, and
// `run.stopChild` stops it. `said` is printed once a Ctrl-C is taken here.
export function runGcx(args, run, said) {
  if (run.interrupted || run.ending) return Promise.resolve({ how: 'interrupted' })
  return new Promise(done => {
    let settled = false
    let exited = false
    let how
    let grace
    const out = []
    const err = []
    let size = 0
    let errSize = 0
    const child = startGcx(args, run, ['ignore', 'pipe', 'pipe'], gcxEnv(process.env))
    run.child = child
    run.stopChild = () => stopGroup(child, run.waits)
    const stop = why => {
      if (exited) return
      how ??= why
      stopGroup(child, run.waits)
    }
    const onInt = () => { run.interrupted = true; lineEnd(); stop('interrupted') }
    const limit = setTimeout(() => stop('late'), run.seconds * 1000)
    const answer = (code, signal) => ({ how, code, signal, out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).subarray(-GCX_ERR_MOST).toString('utf8') })
    const end = result => {
      if (settled) return
      settled = true
      clearTimeout(limit)
      clearTimeout(grace)
      process.off('SIGINT', onInt)
      run.child = undefined
      run.stopChild = undefined
      done(result)
    }
    process.on('SIGINT', onInt)
    if (said) console.log(said)
    child.on('error', error => end({ how: 'missing', error }))
    child.stdout.on('data', c => {
      size += c.length
      // past the cap, the answer is cut, so it is no answer, whether gcx has ended or not
      if (size > GCX_MOST) { how ??= 'long'; stop('long') } else out.push(c)
    })
    child.stderr.on('data', c => {
      err.push(c)
      errSize += c.length
      while (errSize - err[0].length >= GCX_ERR_MOST) errSize -= err.shift().length
    })
    child.on('exit', (code, signal) => {
      exited = true
      clearTimeout(limit)
      grace = setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); end(answer(code, signal)) }, GCX_GRACE_MS)
    })
    child.on('close', (code, signal) => end(answer(code, signal)))
  })
}

// gcx's sign-in, `gcx login`, run with the terminal: stdin, stdout and stderr inherited, so gcx asks
// the person itself and its words show; nothing of it is read here. With signInEnv's environment, in
// its own group and session as every gcx call. `{ how, code, signal }`, or `{ how: 'missing', error }`
// when it could not be run. `how` is 'interrupted' at a Ctrl-C this command gets (gcx then gets its
// SIGINT through stopGroup), 'late' past SIGN_IN_TIMES times `run.seconds`, 'ended' when the run is
// ended (SIGHUP, SIGTERM); else undefined. A Ctrl-C at one of gcx's own prompts is a key gcx reads.
export function runSignIn(args, run) {
  if (run.interrupted || run.ending) return Promise.resolve({ how: 'interrupted' })
  return new Promise(done => {
    let settled = false
    let how
    let child
    let limit
    const onInt = () => { run.interrupted = true; lineEnd(); stop('interrupted') }
    const end = result => {
      if (settled) return
      settled = true
      clearTimeout(limit)
      process.off('SIGINT', onInt)
      run.child = undefined
      run.stopChild = undefined
      done(result)
    }
    const stop = why => {
      how ??= why
      return stopGroup(child, run.waits)
    }
    try {
      child = startGcx(args, run, 'inherit', signInEnv(process.env))
    } catch (error) {
      return end({ how: 'missing', error })
    }
    run.child = child
    run.stopChild = () => stop('ended')
    limit = setTimeout(() => stop('late'), run.seconds * SIGN_IN_TIMES * 1000)
    process.on('SIGINT', onInt)
    child.on('error', error => end({ how: 'missing', error }))
    child.on('exit', (code, signal) => end({ how, code, signal }))
  })
}

// How long gcx has to answer: SKYGGN_GRAFANA_GCX_SECONDS, else 60 seconds (gcxSecondsOf).
function gcxSeconds(io) {
  const { seconds, wrong } = gcxSecondsOf(process.env.SKYGGN_GRAFANA_GCX_SECONDS)
  if (wrong) io.stop(`${wrong}: nothing written`)
  return seconds
}

// gcx runs in a folder made for this run alone, empty, so it reads no .gcx.yaml (it reads one only
// in the folder it runs from).
function gcxFolder(io) {
  try {
    return mkdtempSync(join(tmpdir(), 'skyggn-gcx-'))
  } catch (err) {
    return io.stop(`could not make a folder for gcx to run in under ${tmpdir()} (${err.code ?? err.message}): nothing written`)
  }
}

// gcx's exit as a line says it.
const exitOf = got => (got.signal ? `ended by ${got.signal}` : `exit ${got.code}`)
// The gcx command that says why a context failed, for the person to run.
const checkLine = name => `GCX_NO_UPDATE_NOTIFIER=1 gcx ${shellArg(`--context=${name}`)} config check`
// What a stack's refusal of the files most likely means: the folder skyggn was made there before,
// with no rights for gcx's service account (GRANT says why), and Edit on it for that account mends
// it. The stack's check refuses such a Folder with a 403, and a push files no dashboard in it.
const FOLDER_RIGHTS = "the folder skyggn there was made before, by an earlier push with gcx or by hand, with no rights for gcx's service account, so give that account Edit on it (Dashboards, the folder skyggn, Folder actions, Manage permissions)"
const GCX_GONE = `gcx is not on the PATH: install it ${SIGN_IN}, then run this again; nothing written`
// The same, ending with what is true then.
const goneThen = end => GCX_GONE.replace('nothing written', end)
// cloud learn's, which names no sign-in
const LEARN_GONE = "gcx is not on the PATH: install it as Grafana's docs say; nothing written"

// The one line for a gcx call that did not end by itself, or could not be run; `end` is what is
// true now ('nothing written', 'nothing pushed'), `what` what more than its answer it gave.
function stopGcx(io, got, seconds, end, what, gone) {
  if (got.how === 'missing') io.stop(got.error?.code === 'ENOENT' ? gone : `gcx could not be run (${got.error?.code ?? got.error?.message}): ${end}`)
  if (got.how === 'interrupted') io.stop(end)
  if (got.how === 'late') io.stop(`gcx did not answer in ${seconds} s: ${end} (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`)
  if (got.how === 'long') io.stop(`gcx answered more than ${what}: ${end}`)
}

// gcx's list of a context's data sources, read, or one line: learn's, and push's for its call.
// `end` is what is true then: in push after gcx's guided sign-in, nothing pushed.
function listingOf(io, got, name, seconds, push, end = 'nothing written') {
  stopGcx(io, got, seconds, end, 'a list of data sources', push ? goneThen(end) : LEARN_GONE)
  // gcx's exit 3 is a sign-in refused (`gcx help exit-codes`)
  if (got.code === 3) io.stop(`${plain(name)} refused gcx's sign-in (gcx exit 3): ${checkLine(name)} says why; ${end}`)
  if (got.code !== 0) io.stop(`gcx did not list the data sources of context ${name} (${exitOf(got)}): ${checkLine(name)} says why; ${end}`)
  try {
    const listing = JSON.parse(got.out)
    pickSources(listing)
    return listing
  } catch {
    return io.stop(`gcx did not answer with a list of data sources: ${end}`)
  }
}

// A source as the person sees it among the candidates.
const sourceText = s => `${plain(s.name)} (uid ${plain(s.uid)})${s.default ? ', the stack\'s default' : ''}`

// The person's pick for each picker from the stack's list, kept as uids in the target file after a
// typed yes. The target's object, or null at a no. In push, a no keeps nothing and pushes nothing,
// and the kept line names no next command but the learn this step does. `end` is what is true at a
// stop.
async function keepPicks(io, cfg, name, listing, push, end = 'nothing written') {
  const file = targetFile(cfg, name)
  const picked = pickSources(listing)
  const missing = picked.filter(p => !p.sources.length)
  if (missing.length) io.stop(`context ${name} lists no ${missing.map(p => `${p.type} data source (the ${p.label} picker's)`).join(' and no ')}: ${end}`)
  const picks = {}
  for (const p of picked) {
    if (p.sources.length === 1) {
      console.log(`${p.label} (${p.type}): ${sourceText(p.sources[0])}, the only one`)
      picks[p.name] = p.sources[0]
      continue
    }
    console.log(`${p.label} (${p.type}), ${p.sources.length} data sources:`)
    p.sources.forEach((s, i) => console.log(`  ${i + 1}. ${sourceText(s)}`))
    const answer = await io.ask(`${p.label}: which? (Enter takes 1) `)
    if (answer === null) io.stop(end)
    const said = answer.trim() || '1'
    if (!/^\d+$/.test(said) || Number(said) < 1 || Number(said) > p.sources.length) io.stop(`"${plain(said)}" is none of 1 to ${p.sources.length}: ${end}`)
    picks[p.name] = p.sources[Number(said) - 1]
  }
  const yes = await io.ask(`keep these for context ${name} in ${file}? [y/N] `)
  if (yes === null) io.stop(end)
  if (!agreed(yes)) {
    console.log(push ? 'nothing kept: nothing pushed' : 'nothing written')
    return null
  }
  io.clearStale(file, process.getuid?.())
  // the highest folder of the target file's that is not there yet, so a write that fails takes away
  // the folders it made
  let made
  for (let d = dirname(file); !existsSync(d) && d !== dirname(d); d = dirname(d)) made = d
  const target = targetOf(picks)
  try {
    writeSecret(file, JSON.stringify(target, null, 2), io.SECRET_FS)
  } catch (err) {
    if (made) for (let d = dirname(file); ; d = dirname(d)) { try { rmdirSync(d) } catch { break } if (d === made) break }
    io.stop(`could not write ${file} (${err.code ?? err.message}): ${end}`)
  }
  const mode = (statSync(file).mode & 0o777).toString(8)
  console.log(push ? `kept in ${file}, readable by you alone (mode ${mode})` : `kept in ${file}, readable by you alone (mode ${mode}): ${cloudCommand('files', name)} writes the dashboards for it`)
  // learned in passing: the command that does this step by hand
  if (push) console.log(`by hand, cloud learn does this step: ${cloudCommand('learn', name)}`)
  return target
}

// `cloud learn <context>`: what the context's stack lists, through gcx, and the person's pick for
// each picker, kept as uids in the target file after a typed yes; at a terminal alone. gcx's view of
// its config is read first, for how long a stop of gcx waits (stopWaits).
export async function cloudLearn(io, cfg, name) {
  // stdin to read the answers from, stdout to show the sources and the questions on
  if (!process.stdin.isTTY || !process.stdout.isTTY) io.stop(`no terminal to ask on: run ${cloudCommand('learn', name)} in your own terminal; nothing written`)
  const seconds = gcxSeconds(io)
  // removed once gcx has ended: learn writes nothing but the target file
  const run = { cwd: gcxFolder(io), seconds, interrupted: false }
  let got
  try {
    const view = await runGcx(viewArgs(), run)
    stopGcx(io, view, seconds, 'nothing written', "gcx's config", LEARN_GONE)
    let seen
    try { seen = view.code === 0 ? JSON.parse(view.out) : undefined } catch {}
    run.waits = stopWaits(seen, name)
    got = await runGcx(gcxArgs(name), run, `asking gcx for the data sources of context ${name} (it has ${seconds} s to answer)`)
  } finally {
    rmSync(run.cwd, { recursive: true, force: true })
  }
  await keepPicks(io, cfg, name, listingOf(io, got, name, seconds, false), false)
}

const lstatOr = file => { try { return lstatSync(file) } catch { return undefined } }

// The committed Folder and dashboards, each picker's `current` set from the target file's text,
// written into the push folder, whose older copies of those files are removed first. A push folder
// holding anything else (a dashboard left from an older push, a file of the person's) is refused,
// naming each, and nothing is written. Its line names the types it set, never a uid or a data
// source's name. In push, the push folder must be a folder of the person's own, not a link, and is
// made readable by them alone, and push's line names the files and the folder. The files written,
// as manifestsFor gives them, and the text of each by its name.
function writeFiles(io, cfg, name, text, push) {
  const end = push ? 'nothing pushed' : 'nothing written'
  let files
  try {
    files = manifestsFor([...io.committed(join('grafana', 'folders')), ...io.committed(join('grafana', 'dashboards'))], JSON.parse(text))
  } catch (err) {
    io.stop(`${err.message}: ${end}`)
  }
  const names = files.map(f => f.file)
  if (new Set(names).size !== names.length) io.stop(`two committed files share a name (${names.join(', ')}): ${end}`)
  const folder = pushFolder(cfg, name)
  const texts = new Map(files.map(f => [f.file, `${JSON.stringify(f.resource, null, 2)}\n`]))
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    if (push) {
      // gcx reads the folder this path names: a link would send it, and the writes, elsewhere
      const st = lstatSync(folder)
      if (!st.isDirectory()) io.stop(`${plain(folder)} is a link, not a folder: nothing pushed`)
      if (process.getuid && st.uid !== process.getuid()) io.stop(`${plain(folder)} is not yours: nothing pushed`)
      chmodSync(folder, 0o700)
    }
    // a folder made just now holds nothing, so a refusal here leaves nothing written
    const stray = strayFiles(readdirSync(folder), names)
    if (stray.length) {
      const them = stray.length > 1 ? 'them' : 'it'
      io.stop(push
        ? `${folder} holds ${stray.map(plain).join(', ')}, which cloud push does not write and would push: remove ${them}, then run ${cloudCommand('push', name)} again; nothing pushed`
        : `${folder} holds ${stray.map(plain).join(', ')}, which cloud files does not write, and the gcx line pushes the whole folder: remove ${them}, then run ${cloudCommand('files', name)} again; nothing written`)
    }
    for (const n of names) {
      const st = lstatOr(join(folder, n))
      if (st && !st.isFile()) io.stop(`${join(folder, n)} is not a file: ${end}`)
    }
    for (const n of names) rmSync(join(folder, n), { force: true })
    // in push each is made new, never written through a link put there since it was removed
    for (const f of files) writeFileSync(join(folder, f.file), texts.get(f.file), { mode: 0o600, flag: push ? 'wx' : 'w' })
  } catch (err) {
    if (err instanceof io.Stop) throw err
    io.stop(push ? `could not write ${folder} (${err.code ?? err.message}): nothing pushed` : `could not write ${folder} (${err.code ?? err.message})`)
  }
  const dashboards = files.filter(f => f.resource?.kind === 'Dashboard').length
  console.log(push ? `wrote the ${files.length} files to ${folder}` : `wrote ${folder}: the Folder and ${dashboards} dashboards, each prometheus, loki and tempo picker set to the source cloud learn kept for context ${name}`)
  return { files, folder, texts }
}

// Whether the push folder holds exactly the files written, each a file with the text written.
function asWritten(folder, texts) {
  try {
    if (readdirSync(folder).sort().join('\n') !== [...texts.keys()].sort().join('\n')) return false
    return [...texts].every(([n, t]) => lstatSync(join(folder, n)).isFile() && readFileSync(join(folder, n), 'utf8') === t)
  } catch {
    return false
  }
}

// The target file's text, or one line: missing (`missing` says what then), unreadable, or one that
// cannot set the pickers (`how` the command that writes it again). Null when it is missing and push
// is to run learn in its place.
function targetText(io, cfg, name, missing, how) {
  const file = targetFile(cfg, name)
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT' && !missing) return null
    io.stop(err.code === 'ENOENT' ? missing : `${file} cannot be read: ${err.code ?? err.message}`)
  }
  const wrong = targetWrong(text, file, how)
  if (wrong) io.stop(wrong)
  return text
}

// `cloud files <context>`: the push folder written from the target file, then the gcx line that
// pushes the whole folder.
export async function cloudFiles(io, cfg, name) {
  const text = targetText(io, cfg, name, `no target file for context ${name} at ${targetFile(cfg, name)}: ${cloudCommand('learn', name)} writes it`)
  const { folder } = writeFiles(io, cfg, name, text, false)
  console.log('push it with gcx:')
  console.log(`  ${gcxLine(name, folder)}`)
}

// `cloud push [<context>]`: at a terminal alone, the context (the one named, or gcx's only stack,
// or, where gcx has nothing yet, the one gcx's own sign-in makes), its Grafana's version, learn's
// picks when there is no target file, the push folder written, the stack's own check of it; then
// what goes where, a typed yes, and the push. Every gcx call runs in one empty folder of its own,
// removed at the end, with a Ctrl-C noted for the whole run, so one between two steps stops at the
// next with that step's line, never between. A SIGHUP (the terminal closed) or SIGTERM ends the
// run: gcx's group stopped and waited for (stopGroup), its folder removed, the line of what is true
// then (`run.end`), and exit 129 or 143. Once the run is ending, the flow's own stops print nothing.
export async function cloudPush(io, cfg, given) {
  const command = given === undefined ? 'node scripts/grafana.mjs cloud push' : cloudCommand('push', given)
  if (!process.stdin.isTTY || !process.stdout.isTTY) io.stop(`no terminal to ask on: run ${command} in your own terminal; nothing written`)
  const seconds = gcxSeconds(io)
  // `end` is what a stop by a signal prints, `none` what the flow's own stops say nothing came to
  const run = { cwd: gcxFolder(io), seconds, interrupted: false, end: 'nothing written', none: 'nothing written', asking: false, ending: false }
  // alone, a Ctrl-C between the steps ends the line it was typed on; at a question or during a gcx
  // call, theirs does
  const held = () => { run.interrupted = true; if (process.listenerCount('SIGINT') === 1) lineEnd() }
  const ended = code => () => {
    if (run.ending) return
    run.ending = true
    const finish = () => {
      rmSync(run.cwd, { recursive: true, force: true })
      run.beforeEnd?.()
      // the terminal may be gone
      try { writeSync(2, `${run.asking ? '\n' : ''}${run.end}\n`) } catch {}
      process.exit(code)
    }
    if (run.stopChild) run.stopChild().then(finish, finish)
    else finish()
  }
  const hup = ended(129)
  const term = ended(143)
  process.on('SIGINT', held)
  process.on('SIGHUP', hup)
  process.on('SIGTERM', term)
  // each question is asked once what was typed before it showed is dropped: a line typed ahead (a
  // second y at the question before, or one typed while gcx ran) is no answer to it
  const asking = { ...io,
    ask: async question => {
      await dropTyped()
      if (run.interrupted) return null
      run.asking = true
      try { return await io.ask(question) } finally { run.asking = false }
    },
    // once the run is ending, its own end prints the line
    stop: (line, code) => { if (run.ending) throw new io.Stop(''); return io.stop(line, code) },
  }
  try {
    await pushFlow(asking, cfg, given, run)
  } finally {
    // the end a signal started exits, after gcx has ended
    if (run.ending) await new Promise(() => {})
    process.off('SIGINT', held)
    process.off('SIGHUP', hup)
    process.off('SIGTERM', term)
    rmSync(run.cwd, { recursive: true, force: true })
  }
}

// What the terminal holds that was typed before now, read and dropped.
async function dropTyped() {
  if (process.stdin.readableEnded) return
  const drop = () => {}
  process.stdin.on('data', drop)
  process.stdin.resume()
  await new Promise(done => setTimeout(done, 50))
  process.stdin.off('data', drop)
  process.stdin.pause()
}

// The terminal handed over: what was typed before is dropped, and this command stops reading the
// terminal, which Node does one tick after a pause, so every key typed after this is gcx's.
async function releaseInput() {
  await dropTyped()
  process.stdin.pause()
  await new Promise(done => setImmediate(done))
}

// The terminal back in its usual mode: a gcx stopped at a prompt of its own may leave it raw.
const cooked = () => { try { if (process.stdin.isTTY) process.stdin.setRawMode(false) } catch {} }

// A question whose answer is not shown as it is typed (io.askUnseen), once what was typed before is
// dropped. A Ctrl-C taken before it answers as one typed there.
async function askHidden(io, run, question) {
  await dropTyped()
  if (run.interrupted) return { text: '', more: false, canceled: 'ctrl-c' }
  run.asking = true
  try { return await io.askUnseen(question) } finally { run.asking = false }
}

// A path's kind and owner, never following a link: file, dir, link, other, or none when it is not
// there.
const look = path => {
  try {
    const st = lstatSync(path)
    return { kind: st.isSymbolicLink() ? 'link' : st.isFile() ? 'file' : st.isDirectory() ? 'dir' : 'other', uid: st.uid }
  } catch (err) {
    return { kind: err.code === 'ENOENT' || err.code === 'ENOTDIR' ? 'none' : 'other' }
  }
}

// gcx's user config files, for the environment gcx is given.
const userFiles = () => gcxUserFiles(process.env, process.env.HOME, process.platform)

// The three lines of the sign-in by hand, with the placeholders.
function byHandSaid() {
  console.log('sign gcx in by hand, in your own terminal:')
  for (const line of byHand()) console.log(`  ${line}`)
}

// Why the guided sign-in is not offered here, or null. It needs this command's stderr to be the
// terminal too, where gcx writes its sign-in; gcx's view to hold nothing yet (heldIn); and its config
// file, as gcx lists it, to be one plain file of the person's (filesWhy). Nothing is written.
async function gateWhy(io, run) {
  if (!process.stderr.isTTY) return "this command's error output is not the terminal, where gcx's sign-in writes"
  let got = await runGcx(viewArgs(), run)
  stopGcx(io, got, run.seconds, 'nothing written', "gcx's config", GCX_GONE)
  let view
  try { view = got.code === 0 ? JSON.parse(got.out) : undefined } catch {}
  if (view === undefined) return 'gcx config view gave no answer cloud push could read'
  if (heldIn(view)) return "gcx's config holds a stack, a Grafana Cloud entry, a context in use or a keychain choice other than off"
  got = await runGcx(pathArgs(), run)
  stopGcx(io, got, run.seconds, 'nothing written', "gcx's config files", GCX_GONE)
  let rows
  try { rows = got.code === 0 ? JSON.parse(got.out) : null } catch { rows = null }
  return filesWhy({ files: userFiles(), home: process.env.HOME, uid: process.getuid?.(), look, rows })
}

// gcx's temporary copies of its config in `folder`, named, never opened or deleted.
function leftoversSaid(folder) {
  let names = []
  try { names = gcxLeftovers(readdirSync(folder)) } catch {}
  if (names.length) console.log(`gcx left ${listed(names.map(plain))} in ${plain(folder)}, which may hold a token: delete ${names.length > 1 ? 'them' : 'it'}`)
}

// The guided sign-in, where gcx has no stack and nothing in its config: the stack's address, asked
// unseen; the three gcx lines it runs, and a typed yes; the two keys set; gcx's own sign-in with the
// terminal; then gcx's contexts and view read again, since gcx's exit 0 is no proof. gcx asks for
// the token itself: nothing here reads, holds or passes one. The context for the rest of the push,
// or null where the person said no (nothing more is done, and the run ends 0). Where the gate finds
// a reason, the three lines by hand and today's line.
async function signIn(io, run, names) {
  const { seconds } = run
  const why = await gateWhy(io, run)
  if (why) {
    console.log(`cloud push starts gcx's sign-in only where gcx has nothing yet: ${why}`)
    byHandSaid()
    io.stop(pickContext([], names, undefined).refusal)
  }
  console.log("gcx has no stack yet: cloud push can start gcx's own sign-in, in this terminal")
  const typed = await askHidden(io, run, "your stack's address, from your browser's bar (not shown as you type): ")
  if (typed.canceled === 'ctrl-c') io.stop('nothing written')
  if (typed.more) io.stop('more than one line came: nothing written, and nothing of it was shown')
  const { address, context, refusal } = stackAddress(typed.text)
  if (refusal) io.stop(refusal)
  if (names.includes(context)) io.stop(`gcx has a context ${context} already: sign gcx in by hand under another name as docs/grafana.md says (Pushed with gcx); nothing written`)
  console.log(`${address}, as gcx's context ${context}`)
  console.log('cloud push runs these, the same as by hand:')
  for (const line of byHand(context, address)) console.log(`  ${line}`)
  console.log('keychain off holds for every later gcx sign-in of yours on this machine: gcx keeps each token in its file, where any program you run can read it')
  console.log('after the yes, gcx asks you itself: pick "Service account token", paste the token of a service account with the role Editor, then pick "Skip"; if gcx asks "Save the context anyway?", answer no')
  const yes = await io.ask("start gcx's sign-in? [y/N] ")
  if (yes === null) io.stop('nothing written')
  // a token pasted here, as the line above asks for one: the terminal showed it as it was typed
  if (!agreed(yes) && yes.trim().split(/\s+/).some(tokenShaped)) io.stop('that looked like a token, and your terminal showed it as you pasted it: clear the screen; gcx asks for the token itself, after the yes; nothing written')
  if (!agreed(yes)) {
    console.log('nothing written')
    return null
  }

  // the two keys: gcx's output stays hidden
  run.end = 'nothing pushed'
  run.none = 'nothing pushed'
  const gone = goneThen('nothing pushed')
  // gcx's folder for its config: where a write of its own cut short leaves its temporary copy
  const folder = () => dirname(userFiles().find(f => look(f).kind !== 'none') ?? userFiles()[0] ?? join(process.env.HOME ?? '', '.config', 'gcx', 'config.yaml'))
  const left = () => { if (!run.ending) leftoversSaid(folder()) }
  run.beforeEnd = () => leftoversSaid(folder())
  for (const args of SET_ARGS) {
    const got = await runGcx(args, run)
    if (got.how && got.how !== 'missing') left()
    stopGcx(io, got, seconds, 'nothing pushed', "gcx's answer", gone)
    if (got.code !== 0) io.stop(`gcx could not set ${args[2]} (gcx ${exitOf(got)}): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed`)
  }
  const after = filesWhy({ files: userFiles(), home: process.env.HOME, uid: process.getuid?.(), look, one: true })
  if (after) io.stop(`${after}, after gcx config set: nothing pushed`)

  // gcx's own sign-in, with the terminal
  await releaseInput()
  const stopped = 'stopped while gcx signed in: nothing pushed; run node scripts/grafana.mjs cloud push again'
  run.end = stopped
  let got = await runSignIn(loginArgs(context, address), run)
  if (got.how === 'missing') io.stop(got.error?.code === 'ENOENT' ? gone : `gcx could not be run (${got.error?.code ?? got.error?.message}): nothing pushed`)
  if (got.how || got.code !== 0) cooked()
  if (got.how) {
    left()
    io.stop(got.how === 'late' ? `gcx's sign-in did not end in ${seconds * SIGN_IN_TIMES} s and was stopped: nothing pushed; run node scripts/grafana.mjs cloud push again (SKYGGN_GRAFANA_GCX_SECONDS gives it ten times its value)` : stopped)
  }
  if (got.code !== 0) io.stop(`gcx did not sign in to ${context} (gcx ${exitOf(got)}): nothing pushed; what gcx printed above says why`)
  run.end = 'nothing pushed'
  run.beforeEnd = undefined

  // exit 0 is no proof: the context, at that address, in gcx's own list
  got = await runGcx(contextsArgs(), run)
  stopGcx(io, got, seconds, 'nothing pushed', 'a list of contexts', gone)
  if (got.code !== 0) io.stop(`gcx did not list its contexts (${exitOf(got)}): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed`)
  let saved
  try { saved = stacksOf(JSON.parse(got.out)).find(s => s.name === context) } catch { io.stop('gcx did not answer with a list of contexts: nothing pushed') }
  if (!saved) io.stop(`gcx saved no sign-in for ${context} (gcx exit 0): nothing pushed; run node scripts/grafana.mjs cloud push again to sign in`)
  if (!sameServer(saved.server, address)) io.stop(`gcx's context ${context} is not at ${address}: nothing pushed; ${checkLine(context)} says where it is`)

  // which way gcx signed in, from its view, never a value
  got = await runGcx(viewArgs(), run)
  stopGcx(io, got, seconds, 'nothing pushed', "gcx's config", gone)
  let view
  try { view = got.code === 0 ? JSON.parse(got.out) : undefined } catch {}
  if (view === undefined) io.stop('gcx config view gave no answer cloud push could read: nothing pushed')
  const way = signInWay(view, context)
  if (way.refusal) io.stop(way.refusal)
  run.waits = stopWaits(view, context)
  if (way.way === 'token') console.log(`gcx is signed in to ${context} with a service account token`)
  else {
    console.log(`gcx is signed in to ${context} through your browser: gcx now acts as you there, with your own role, and keeps that sign-in in its file`)
    const go = await io.ask('go on with the browser sign-in? [y/N] ')
    if (go === null) io.stop('nothing pushed')
    if (!agreed(go)) {
      console.log(`nothing pushed: gcx keeps the browser sign-in for ${context}, and a later cloud push takes it as gcx's only stack; docs/grafana.md says how to sign in with a service account's token instead (Pushed with gcx)`)
      return null
    }
  }
  // the sign-in to grafana.com gcx may have kept beside it
  if (way.cloud) {
    console.log(way.cloud === 'browser'
      ? `gcx is also signed in to grafana.com for ${context} through your browser: gcx acts as you there, with your own role, and keeps that sign-in in its file`
      : `gcx also keeps a Cloud access policy token for ${context} in its file`)
    const go = await io.ask('go on with that grafana.com sign-in kept? [y/N] ')
    if (go === null) io.stop('nothing pushed')
    if (!agreed(go)) {
      console.log(`nothing pushed: gcx keeps the grafana.com sign-in for ${context}, and a later cloud push takes ${context} as gcx's only stack; docs/grafana.md says how to sign in with Skip at grafana.com instead (Pushed with gcx)`)
      return null
    }
  }
  return { name: context, server: saved.server, only: true, guided: true }
}

async function pushFlow(io, cfg, given, run) {
  const { seconds } = run
  // the context: gcx's own list, read from its config with the environment and folder the push has
  let got = await runGcx(contextsArgs(), run)
  stopGcx(io, got, seconds, 'nothing written', 'a list of contexts', GCX_GONE)
  if (got.code !== 0) io.stop(`gcx did not list its contexts (${exitOf(got)}): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing written`)
  let stacks
  let names
  try {
    const answer = JSON.parse(got.out)
    stacks = stacksOf(answer)
    names = contextNames(answer)
  } catch {
    io.stop('gcx did not answer with a list of contexts: nothing written')
  }
  let picked
  if (given === undefined && !stacks.length) {
    // gcx has no stack: its own sign-in, guided
    picked = await signIn(io, run, names)
    if (!picked) return
  } else {
    picked = pickContext(stacks, names, given)
    if (picked.refusal) {
      if (!stacks.length) byHandSaid()
      io.stop(picked.refusal)
    }
  }
  const { name } = picked
  const none = run.none
  const refused = contextRefusal(name, 'push')
  if (refused) io.stop(refused)
  const folder = pushFolder(cfg, name)
  // gcx's -p reads its text as comma-separated values: a comma splits it, a quote is refused, and a
  // line break ends it
  if (/[,"\n\r]/.test(folder)) io.stop(`the push folder ${plain(folder)} has a comma, a quote or a line break in its path, which gcx does not read as one path: name a context without one, or set SKYGGN_GRAFANA_CACHE to a folder without one; ${none}`)
  const text = targetText(io, cfg, name, undefined, cloudCommand('learn', name))
  const first = text === null
  const ctx = plain(name)
  const { shown, link } = shownServer(picked.server)

  // Grafana's version, before any question and any file
  console.log(picked.only
    ? `gcx's only stack is ${ctx}, at ${shown}: asking it for its Grafana's version (gcx has ${seconds} s for each answer)`
    : `asking ${ctx}, at ${shown}, for its Grafana's version (gcx has ${seconds} s for each answer)`)
  // how gcx signed in, where this run did not just sign it in, for how long a stop of gcx waits (stopWaits)
  if (!picked.guided) {
    got = await runGcx(viewArgs(), run)
    stopGcx(io, got, seconds, none, "gcx's config", goneThen(none))
    let view
    try { view = got.code === 0 ? JSON.parse(got.out) : undefined } catch {}
    run.waits = stopWaits(view, name)
  }
  got = await runGcx(healthArgs(name), run)
  stopGcx(io, got, seconds, none, 'its Grafana\'s health', goneThen(none))
  if (got.code === 3) io.stop(`${ctx} refused gcx's sign-in (gcx exit 3): ${checkLine(name)} says why; ${none}`)
  if (got.code === 6) io.stop(`${ctx} runs a Grafana older than 12 (gcx exit 6): these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); ${none}`)
  if (got.code !== 0) io.stop(`gcx could not ask ${ctx} (gcx ${exitOf(got)}): ${checkLine(name)} says why; ${none}`)
  let health
  try { health = majorOf(JSON.parse(got.out)) } catch { health = {} }
  if (health.major !== undefined && health.major < 13) io.stop(`${ctx} runs Grafana ${health.version}: these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); ${none}`)
  console.log(health.major !== undefined ? `${ctx} runs Grafana ${health.version}` : `${ctx} did not say its Grafana's version: these dashboards need 13 or newer`)

  // the data sources: learn's picks when there is no target file, else each kept uid still listed
  if (first) console.log(`no target file for ${ctx}: asking it for its data sources, for the Metrics, Logs and Traces menus`)
  got = await runGcx(gcxArgs(name), run)
  const listing = listingOf(io, got, name, seconds, true, none)
  let target
  if (first) {
    target = await keepPicks(io, cfg, name, listing, true, none)
    if (!target) return
    run.end = 'nothing pushed'
  } else {
    target = JSON.parse(text)
    const gone = keptListed(listing, target)
    if (gone) io.stop(`${ctx} lists no ${gone.type} data source with the uid kept for the ${gone.label} menu: ${cloudCommand('learn', name)} picks again; ${none}`)
  }
  if (run.interrupted) io.stop(run.end)
  const { files, texts } = writeFiles(io, cfg, name, JSON.stringify(target), true)
  run.end = 'nothing pushed'
  const n = files.length

  // the stack's own check of the files: nothing is stored
  console.log(`asking ${ctx} to check the ${n} files (gcx's validate)`)
  got = await runGcx(validateArgs(name, folder), run)
  stopGcx(io, got, seconds, 'nothing pushed', 'a check of the files', GCX_GONE.replace('nothing written', 'nothing pushed'))
  if (got.code === 3) io.stop(`${ctx} refused gcx's sign-in (gcx exit 3): ${checkLine(name)} says why; nothing pushed`)
  if (got.code === 4) io.stop(`${ctx} found errors in the files (gcx exit 4): GCX_NO_UPDATE_NOTIFIER=1 gcx ${shellArg(`--context=${name}`)} resources validate -p ${shellArg(folder)} names them; a 403 on the Folder most likely means ${FOLDER_RIGHTS}; nothing pushed`)
  if (got.code !== 0) io.stop(`gcx could not have ${ctx} check the files (gcx ${exitOf(got)}): ${checkLine(name)} says why; nothing pushed`)

  // what goes where, and the yes
  for (const row of pushRows(files, name, shown, first)) console.log(row)
  // learned in passing: the push by hand, as cloud files prints it
  console.log('by hand, the push is:')
  console.log(`  ${gcxLine(name, folder)}`)
  if (run.interrupted) io.stop('nothing pushed')
  const yes = await io.ask(pushQuestion(files, name))
  if (yes === null) io.stop('nothing pushed')
  if (!agreed(yes)) return console.log('nothing pushed')
  if (run.interrupted) io.stop('nothing pushed')
  const again = `${cloudCommand('push', name)} again`
  // what gcx is given is what was checked and shown: the folder as it was written, nothing added
  if (!asWritten(folder, texts)) io.stop(`${plain(folder)} changed after the check: run ${again}; nothing pushed`)

  // the push
  const may = `some of the ${n} may be in ${ctx}`
  console.log(`pushing the ${n} to ${ctx}`)
  run.end = `stopped while gcx pushed: ${may}; run ${again} to push all ${n}`
  got = await runGcx(pushArgs(name, folder), run)
  if (got.how === 'missing') io.stop(`gcx could not be run (${got.error?.code ?? got.error?.message}): nothing pushed`)
  if (got.how === 'late') io.stop(`gcx did not finish pushing in ${seconds} s and was stopped: ${may}; run ${again} to push all ${n} (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`)
  if (got.how === 'interrupted') io.stop(run.end)
  if (got.how === 'long') io.stop(`gcx answered more than a push's count and was stopped: ${may}; run ${again} to push all ${n}`)
  const said = pushCount(`${got.out}\n${got.err}`)
  // a count of more than it was given is no count of these files
  const count = said && said.pushed + said.errors <= n ? said : null
  const pushed = count ? `gcx pushed ${count.pushed} of the ${n}` : may
  if (got.code === 3) io.stop(`${ctx} refused the push (gcx exit 3): pushing needs gcx signed in with the Editor role there; ${pushed}; ${checkLine(name)} says why`)
  // every file refused, the Folder too, is no copy at the top of Dashboards: the role is the likely cause
  if (count && count.pushed === 0 && count.errors === n && (got.code === 4 || got.code === 0)) io.stop(`${ctx} refused all ${n} (gcx exit ${got.code}), so nothing is pushed: pushing needs gcx signed in with the Editor role there (docs/grafana.md, Pushed with gcx, step 1); with that role, run ${again}`)
  if (count && count.errors > 0 && (got.code === 4 || got.code === 0)) io.stop(`gcx pushed ${count.pushed} of the ${n} to ${ctx}, ${count.errors} refused (gcx exit ${got.code}): most likely ${FOLDER_RIGHTS}; a copy of one of the dashboards that an Admin made at the top of Dashboards also refuses it, so delete that copy (docs/grafana.md, Pushed with gcx, says how to find either); then run ${again}`)
  if (got.code === 4) io.stop(`gcx pushed some of the ${n} to ${ctx}, not all (gcx exit 4): run ${again} to push all ${n}`)
  if (got.code !== 0) io.stop(`gcx's push to ${ctx} ${got.signal ? `was ended by ${got.signal}` : `ended with exit ${got.code}`}: ${pushed}; ${checkLine(name)} says why, then run ${again}`)
  if (said && !count) io.stop(`gcx counted ${said.pushed} pushed and ${said.errors} refused, more than the ${n} it was given (gcx exit 0): ${may}; run ${again} to push all ${n}`)
  if (count && count.pushed < n) {
    const left = n - count.pushed
    io.stop(`gcx pushed ${count.pushed} of the ${n} to ${ctx} and named no error (gcx exit 0): the ${left > 1 ? `other ${left} are as they were` : 'other is as it was'} there (docs/grafana.md, Pushed with gcx)`)
  }
  console.log(count
    ? `pushed ${n} of ${n} to ${ctx}: one push serves every machine that sends to it`
    : `gcx pushed the ${n} to ${ctx} and named no error (gcx exit 0): one push serves every machine that sends to it`)
  const overview = boardsOf(files).find(f => f.file === 'overview.json')?.resource?.metadata?.name
  if (link && overview) console.log(`open ${shown}/d/${plain(overview)}`)
}
