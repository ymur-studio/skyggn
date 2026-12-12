// `node scripts/grafana.mjs cloud push [<context>]`, `cloud learn <context>` and `cloud files
// <context>`: the dashboards for one Grafana Cloud stack, pushed with gcx, each data source picker
// opening on that stack's own source. `learn` reads what gcx lists for the context and keeps the
// person's picks, a uid for each picker, in the target file `<config>/targets/<context>.json`;
// `files` writes the committed Folder and dashboards into the push folder `<cache>/push/<context>/`
// with each picker's `current` set from that file, and prints the gcx line that pushes them; `push`
// does both when needed, has the stack check the files, shows what goes where, and after a typed
// yes pushes them with gcx. First the pure part, then the three runs (cloudLearn, cloudFiles,
// cloudPush), each taking `io`, what scripts/grafana.mjs owns: its ask, its stop and Stop, its
// clearStale, its SECRET_FS and its reader of the committed files. Nothing runs at import.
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
//   manifestsFor(files, target)  the committed files with each picker's `current` set, nothing else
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
//
// `learn` writes uids alone into the target file, never a data source's name; `files` prints the
// types it set and the gcx line, never a uid or a name; nothing here prints what gcx says, which may
// hold its config's lines.

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { boardOf } from './dashboard-files.mjs'
import { agreed, isSet, writeSecret } from './grafana.mjs'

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
// (gcxVariableRefusal), and nothing but the list is passed.
export function gcxEnv(parentEnv) {
  const env = {}
  for (const k of PASSED) if (isSet(parentEnv, k)) env[k] = parentEnv[k]
  return { ...env, ...GCX_SET }
}

// A context name names the target file and the push folder: one with a slash, a backslash or two
// dots in a row, or one of dots alone (`.` names the folder of every context's push folder), could
// name a file elsewhere, and a control character would reach the terminal. `verb` names the command
// the line points to: push's own, else learn's.
export function contextRefusal(name, verb = 'learn') {
  const how = `node scripts/grafana.mjs cloud ${verb === 'push' ? 'push' : 'learn'} <context>, with the name of a context in gcx's config`
  if (typeof name !== 'string' || name === '') return `no context named: ${how}`
  if (/[/\\]/.test(name) || name.includes('..')) return `a context name with /, \\ or .. is refused: it names a file (${how})`
  if (/^\.+$/.test(name)) return `a context name of dots alone is refused: it names a folder (${how})`
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return `a context name with a control character is refused: ${how}`
  if (name.startsWith('-')) return `a context name beginning with - is refused: ${how}`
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

// The context push takes: the one named, or with none named gcx's only context with a stack, never
// gcx's current one. `{ name, server, only }`, or `{ refusal }`: one line naming what to do.
export function pickContext(stacks, names, given) {
  const them = stacks.map(s => plain(s.name))
  if (given === undefined) {
    if (stacks.length === 1) return { ...stacks[0], only: true }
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

// --- the runs ---

// What gcx may print on its stdout before it is stopped, and what of its stderr is kept, its end,
// where a push's count comes last: never shown.
const GCX_MOST = 16 * 1024 * 1024
const GCX_ERR_MOST = 64 * 1024
// How long the streams of a gcx that has ended are still read: a process it started outside its
// group may hold them open.
const GCX_GRACE_MS = 500

// gcx run as a child in `run.cwd`, with the allow-list's environment alone, its stdin closed, in a
// process group of its own; its stdout and stderr read, never printed (on a config it refuses, gcx
// may print that config's lines). `{ how, code, signal, out, err }`: `how` is 'missing' when it could
// not be run (`error` then says why), 'late' when it did not end in `run.seconds`, 'interrupted' at
// a Ctrl-C (or one taken before it started, when it never runs) and 'long' past GCX_MOST, each of
// those three with gcx's process group killed: gcx and every process of its own still in that group,
// not one that left it; else `how` is undefined, and nothing is killed. The first of the three
// stands. Once gcx has ended, what its streams gave by then, or GCX_GRACE_MS later, is its answer.
// `run.child` is gcx while it runs. `said` is printed once a Ctrl-C is taken here.
export function runGcx(args, run, said) {
  if (run.interrupted) return Promise.resolve({ how: 'interrupted' })
  return new Promise(done => {
    let settled = false
    let exited = false
    let how
    let grace
    const out = []
    const err = []
    let size = 0
    let errSize = 0
    const child = spawn('gcx', args, { cwd: run.cwd, env: gcxEnv(process.env), stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    run.child = child
    const kill = why => {
      if (exited) return
      how ??= why
      try { process.kill(-child.pid, 'SIGKILL') } catch {}
    }
    const onInt = () => { run.interrupted = true; process.stdout.write('\n'); kill('interrupted') }
    const limit = setTimeout(() => kill('late'), run.seconds * 1000)
    const answer = (code, signal) => ({ how, code, signal, out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).subarray(-GCX_ERR_MOST).toString('utf8') })
    const end = result => {
      if (settled) return
      settled = true
      clearTimeout(limit)
      clearTimeout(grace)
      process.off('SIGINT', onInt)
      run.child = undefined
      done(result)
    }
    process.on('SIGINT', onInt)
    if (said) console.log(said)
    child.on('error', error => end({ how: 'missing', error }))
    child.stdout.on('data', c => {
      size += c.length
      // past the cap, the answer is cut, so it is no answer, whether gcx has ended or not
      if (size > GCX_MOST) { how ??= 'long'; kill('long') } else out.push(c)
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
const GCX_GONE = `gcx is not on the PATH: install it ${SIGN_IN}, then run this again; nothing written`

// The one line for a gcx call that did not end by itself, or could not be run; `end` is what is
// true now ('nothing written', 'nothing pushed'), `what` what more than its answer it gave.
function stopGcx(io, got, seconds, end, what, gone) {
  if (got.how === 'missing') io.stop(got.error?.code === 'ENOENT' ? gone : `gcx could not be run (${got.error?.code ?? got.error?.message}): ${end}`)
  if (got.how === 'interrupted') io.stop(end)
  if (got.how === 'late') io.stop(`gcx did not answer in ${seconds} s: ${end} (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`)
  if (got.how === 'long') io.stop(`gcx answered more than ${what}: ${end}`)
}

// gcx's list of a context's data sources, read, or one line: learn's, and push's for its call.
function listingOf(io, got, name, seconds, push) {
  stopGcx(io, got, seconds, 'nothing written', 'a list of data sources', push ? GCX_GONE : 'gcx is not on the PATH: install it as Grafana\'s docs say; nothing written')
  // gcx's exit 3 is a sign-in refused (`gcx help exit-codes`)
  if (got.code === 3) io.stop(`${plain(name)} refused gcx's sign-in (gcx exit 3): ${checkLine(name)} says why; nothing written`)
  if (got.code !== 0) io.stop(`gcx did not list the data sources of context ${name} (${exitOf(got)}): ${checkLine(name)} says why; nothing written`)
  try {
    const listing = JSON.parse(got.out)
    pickSources(listing)
    return listing
  } catch {
    return io.stop('gcx did not answer with a list of data sources: nothing written')
  }
}

// A source as the person sees it among the candidates.
const sourceText = s => `${plain(s.name)} (uid ${plain(s.uid)})${s.default ? ', the stack\'s default' : ''}`

// The person's pick for each picker from the stack's list, kept as uids in the target file after a
// typed yes. The target's object, or null at a no. In push, a no keeps nothing and pushes nothing,
// and the kept line names no next command.
async function keepPicks(io, cfg, name, listing, push) {
  const file = targetFile(cfg, name)
  const picked = pickSources(listing)
  const missing = picked.filter(p => !p.sources.length)
  if (missing.length) io.stop(`context ${name} lists no ${missing.map(p => `${p.type} data source (the ${p.label} picker's)`).join(' and no ')}: nothing written`)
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
    if (answer === null) io.stop('nothing written')
    const said = answer.trim() || '1'
    if (!/^\d+$/.test(said) || Number(said) < 1 || Number(said) > p.sources.length) io.stop(`"${plain(said)}" is none of 1 to ${p.sources.length}: nothing written`)
    picks[p.name] = p.sources[Number(said) - 1]
  }
  const yes = await io.ask(`keep these for context ${name} in ${file}? [y/N] `)
  if (yes === null) io.stop('nothing written')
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
    io.stop(`could not write ${file} (${err.code ?? err.message}): nothing written`)
  }
  const mode = (statSync(file).mode & 0o777).toString(8)
  console.log(push ? `kept in ${file}, readable by you alone (mode ${mode})` : `kept in ${file}, readable by you alone (mode ${mode}): ${cloudCommand('files', name)} writes the dashboards for it`)
  return target
}

// `cloud learn <context>`: what the context's stack lists, through gcx, and the person's pick for
// each picker, kept as uids in the target file after a typed yes; at a terminal alone.
export async function cloudLearn(io, cfg, name) {
  // stdin to read the answers from, stdout to show the sources and the questions on
  if (!process.stdin.isTTY || !process.stdout.isTTY) io.stop(`no terminal to ask on: run ${cloudCommand('learn', name)} in your own terminal; nothing written`)
  const seconds = gcxSeconds(io)
  // removed once gcx has ended: learn writes nothing but the target file
  const run = { cwd: gcxFolder(io), seconds, interrupted: false }
  let got
  try {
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

// `cloud push [<context>]`: at a terminal alone, the context (the one named, or gcx's only stack),
// its Grafana's version, learn's picks when there is no target file, the push folder written, the
// stack's own check of it; then what goes where, a typed yes, and the push. Every gcx call runs in
// one empty folder of its own, removed at the end, with a Ctrl-C noted for the whole run, so one
// between two steps stops at the next with that step's line, never between. A SIGHUP (the terminal
// closed) or SIGTERM ends the run at once: gcx's group killed, its folder removed, the line of what
// is true then (`run.end`), and exit 129 or 143.
export async function cloudPush(io, cfg, given) {
  const command = given === undefined ? 'node scripts/grafana.mjs cloud push' : cloudCommand('push', given)
  if (!process.stdin.isTTY || !process.stdout.isTTY) io.stop(`no terminal to ask on: run ${command} in your own terminal; nothing written`)
  const seconds = gcxSeconds(io)
  const run = { cwd: gcxFolder(io), seconds, interrupted: false, end: 'nothing written', asking: false }
  // alone, a Ctrl-C between the steps ends the line it was typed on; at a question or during a gcx
  // call, theirs does
  const held = () => { run.interrupted = true; if (process.listenerCount('SIGINT') === 1) process.stdout.write('\n') }
  const ended = code => () => {
    if (run.child) try { process.kill(-run.child.pid, 'SIGKILL') } catch {}
    rmSync(run.cwd, { recursive: true, force: true })
    // the terminal may be gone
    try { writeSync(2, `${run.asking ? '\n' : ''}${run.end}\n`) } catch {}
    process.exit(code)
  }
  const hup = ended(129)
  const term = ended(143)
  process.on('SIGINT', held)
  process.on('SIGHUP', hup)
  process.on('SIGTERM', term)
  // each question is asked once what was typed before it showed is dropped: a line typed ahead (a
  // second y at the question before, or one typed while gcx ran) is no answer to it
  const asking = { ...io, ask: async question => {
    await dropTyped()
    if (run.interrupted) return null
    run.asking = true
    try { return await io.ask(question) } finally { run.asking = false }
  } }
  try {
    await pushFlow(asking, cfg, given, run)
  } finally {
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
  const picked = pickContext(stacks, names, given)
  if (picked.refusal) io.stop(picked.refusal)
  const { name } = picked
  const refused = contextRefusal(name, 'push')
  if (refused) io.stop(refused)
  const folder = pushFolder(cfg, name)
  // gcx's -p reads its text as comma-separated values: a comma splits it, a quote is refused, and a
  // line break ends it
  if (/[,"\n\r]/.test(folder)) io.stop(`the push folder ${plain(folder)} has a comma, a quote or a line break in its path, which gcx does not read as one path: name a context without one, or set SKYGGN_GRAFANA_CACHE to a folder without one; nothing written`)
  const text = targetText(io, cfg, name, undefined, cloudCommand('learn', name))
  const first = text === null
  const ctx = plain(name)
  const { shown, link } = shownServer(picked.server)

  // Grafana's version, before any question and any file
  console.log(picked.only
    ? `gcx's only stack is ${ctx}, at ${shown}: asking it for its Grafana's version (gcx has ${seconds} s for each answer)`
    : `asking ${ctx}, at ${shown}, for its Grafana's version (gcx has ${seconds} s for each answer)`)
  got = await runGcx(healthArgs(name), run)
  stopGcx(io, got, seconds, 'nothing written', 'its Grafana\'s health', GCX_GONE)
  if (got.code === 3) io.stop(`${ctx} refused gcx's sign-in (gcx exit 3): ${checkLine(name)} says why; nothing written`)
  if (got.code === 6) io.stop(`${ctx} runs a Grafana older than 12 (gcx exit 6): these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); nothing written`)
  if (got.code !== 0) io.stop(`gcx could not ask ${ctx} (gcx ${exitOf(got)}): ${checkLine(name)} says why; nothing written`)
  let health
  try { health = majorOf(JSON.parse(got.out)) } catch { health = {} }
  if (health.major !== undefined && health.major < 13) io.stop(`${ctx} runs Grafana ${health.version}: these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); nothing written`)
  console.log(health.major !== undefined ? `${ctx} runs Grafana ${health.version}` : `${ctx} did not say its Grafana's version: these dashboards need 13 or newer`)

  // the data sources: learn's picks when there is no target file, else each kept uid still listed
  if (first) console.log(`no target file for ${ctx}: asking it for its data sources, for the Metrics, Logs and Traces menus`)
  got = await runGcx(gcxArgs(name), run)
  const listing = listingOf(io, got, name, seconds, true)
  let target
  if (first) {
    target = await keepPicks(io, cfg, name, listing, true)
    if (!target) return
    run.end = 'nothing pushed'
  } else {
    target = JSON.parse(text)
    const gone = keptListed(listing, target)
    if (gone) io.stop(`${ctx} lists no ${gone.type} data source with the uid kept for the ${gone.label} menu: ${cloudCommand('learn', name)} picks again; nothing written`)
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
  if (got.code === 4) io.stop(`${ctx} found errors in the files (gcx exit 4): GCX_NO_UPDATE_NOTIFIER=1 gcx ${shellArg(`--context=${name}`)} resources validate -p ${shellArg(folder)} names them; nothing pushed`)
  if (got.code !== 0) io.stop(`gcx could not have ${ctx} check the files (gcx ${exitOf(got)}): ${checkLine(name)} says why; nothing pushed`)

  // what goes where, and the yes
  for (const row of pushRows(files, name, shown, first)) console.log(row)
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
  if (count && count.errors > 0 && (got.code === 4 || got.code === 0)) io.stop(`gcx pushed ${count.pushed} of the ${n} to ${ctx}, ${count.errors} refused (gcx exit ${got.code}): a copy an Admin made at the top of Dashboards is often why (docs/grafana.md, Pushed with gcx, says how to find it); delete it there, then run ${again}`)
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
