// Reading what `claude plugin validate` prints about the mod.

// The hooks the mod registers, sorted: what scripts/ci.sh holds against tests/allowed-hooks.txt.
//
// An entry is an event and its matcher, `ui.render{component=Pane, requestId=skyggn}`, so a
// comma splits the list only outside braces. Some engine builds add a note in parentheses
// after an entry, `(default matcher key: plugin)`. It is dropped: it does not say what the mod
// listens to, and the list must read the same on every build.
export function hooksOf(log) {
  const out = []
  const plain = log.replace(/\u001b\[[0-9;]*m/g, '')
  for (const [, list] of plain.matchAll(/^.*?\S+\.[cm]?[jt]sx? hooks: (.*)$/gm)) {
    let depth = 0
    let isNote = false
    let entry = ''
    for (const ch of `${list},`) {
      if (isNote) isNote = ch !== ')'
      else if (depth === 0 && ch === '(') isNote = true
      else if (depth === 0 && ch === ',') {
        if (entry.trim()) out.push(entry.trim())
        entry = ''
      } else {
        if (ch === '{') depth++
        if (ch === '}') depth--
        entry += ch
      }
    }
  }
  return out.sort()
}

// The state keys the mod reads and the ones it writes, as validate lists them, each list sorted.
// A note in parentheses after a key is dropped, as for the hooks.
export function stateOf(log) {
  const plain = log.replace(/\u001b\[[0-9;]*m/g, '')
  const keys = what => [...plain.matchAll(new RegExp(`^.*?\\S+\\.[cm]?[jt]sx? state ${what}: (.*)$`, 'gm'))]
    .flatMap(([, list]) => list.replace(/ \([^)]*\)/g, '').split(','))
    .map(key => key.trim())
    .filter(Boolean)
    .sort()
  return { reads: keys('reads'), writes: keys('writes') }
}

// The warnings validate gives, from its report as data (`claude plugin validate --json <file>`), each as one line of text:
// every error and warning of the manifest and of each file it read, each gating hook it lists without a `.catch`,
// its hosts not declared, each of the plugin directory's findings, what the mod provides beyond its one module,
// hooks/register.tsx (its path inside mod/, or that module missing), and each item of what runs beside it. A list on a file, or of what
// it provides or runs, that this reader does not know counts too, item by item, so a build that adds one fails the
// check until the list is read here. Notes, a module's uses and the advice are not warnings. The text validate
// prints is not read: its marks change with the terminal (`❯` in one, `>` in another).
// `kind` is the manifest the report must be of: `plugin` (mod/.claude-plugin/plugin.json, the shipped one) or `marketplace`
// (.claude-plugin/marketplace.json, which provides nothing itself). Throws on a report with no manifest or no
// contents list, of another kind, or with a key at its top that this reader does not know, so a report of another
// shape fails the check and never reads as no warnings.
const NOT_WARNINGS = new Set(['file', 'type', 'notes', 'modules'])
const TOP = new Set(['success', 'strict', 'target', 'manifest', 'contents', 'provides', 'hosts', 'runs', 'advice', 'directory'])
const MODULE = 'hooks/register.tsx'
export function warningsOf(report, kind = 'plugin') {
  const json = typeof report === 'string' ? JSON.parse(report) : report
  if (!json || typeof json.manifest !== 'object' || json.manifest === null || Array.isArray(json.manifest) || !Array.isArray(json.contents)) {
    throw new Error('not a report of claude plugin validate --json: it has no manifest or no contents')
  }
  const unknown = Object.keys(json).filter(key => !TOP.has(key))
  if (unknown.length) throw new Error(`not a report this reader knows: its top holds ${unknown.join(', ')}`)
  if (json.manifest.type !== kind) throw new Error(`not a report of the ${kind} manifest: its manifest is of type ${JSON.stringify(json.manifest.type)}`)
  // An older build has no provides or runs; a marketplace's provides is null, and so are its runs when validate
  // fails. Anything else is an object of lists.
  for (const name of ['provides', 'runs']) {
    const section = json[name]
    if (section === undefined || (section === null && kind === 'marketplace')) continue
    if (section === null || typeof section !== 'object' || Array.isArray(section)) throw new Error(`not a report of claude plugin validate --json: ${name} is no object`)
    for (const [list, items] of Object.entries(section)) {
      if (!Array.isArray(items)) throw new Error(`not a report of claude plugin validate --json: ${name} holds ${list} as no list`)
    }
  }
  const root = String(json.target ?? '').replace(/\.claude-plugin\/(plugin|marketplace)\.json$/, '')
  const out = []
  for (const part of [json.manifest, ...json.contents]) {
    const file = String(part.file ?? '')
    const where = root && file.startsWith(root) ? file.slice(root.length) : file
    for (const [list, items] of Object.entries(part)) {
      if (NOT_WARNINGS.has(list) || items === null || typeof items !== 'object') continue
      if (!Array.isArray(items)) throw new Error(`not a report of claude plugin validate --json: ${where} holds ${list} as no list`)
      for (const item of items) {
        if (list === 'gatingHooks') {
          if (item.hasCatch !== true) out.push(`${item.module} gating hook without .catch: ${item.hook}`)
        } else out.push(`${where}: ${list === 'warnings' ? '' : `${list}: `}${textOf(item)}`)
      }
    }
  }
  // One line for each host named and each part whose hosts were not read, so a new one is a new warning.
  const hosts = json.hosts
  if (hosts && hosts.declared?.plugin !== true) {
    for (const h of [...(hosts.named ?? []), ...(hosts.unread ?? [])]) {
      out.push(`Hosts not declared: ${typeof h === 'string' ? h : `${h.name ?? h.host ?? ''}${h.reason ? ` (${h.reason})` : ''}`}`)
    }
  }
  for (const server of hosts?.declared?.servers ?? []) {
    if (server?.declared !== true) out.push(`Hosts not declared for a server: ${typeof server === 'string' ? server : server?.name}`)
  }
  for (const finding of json.directory?.findings ?? []) {
    out.push(`${[finding.file, finding.field].filter(Boolean).join(' ')}: ${finding.title ?? finding.message} (${finding.code ?? finding.severity})`)
  }
  for (const item of json.directory?.undecided ?? []) out.push(`directory undecided: ${textOf(item)}`)
  if (json.directory?.failure) out.push(`directory failure: ${textOf(json.directory.failure)}`)
  // What the mod provides: its one module, and nothing else; a marketplace provides nothing.
  for (const [list, items] of Object.entries(json.provides ?? {})) {
    const named = items.map(item => (typeof item === 'string' ? item : item?.path ?? item?.name ?? JSON.stringify(item)))
    // each wanted name matches one item at most, so a module named twice is a warning
    const left = list === 'modules' && kind === 'plugin' ? [MODULE] : []
    for (const n of named) {
      const at = left.indexOf(n)
      if (at < 0) out.push(`provides ${list}: ${n}`)
      else left.splice(at, 1)
    }
    for (const w of left) out.push(`provides ${list}: ${w} is missing`)
  }
  if (json.provides && kind === 'plugin' && !('modules' in json.provides)) out.push(`provides modules: ${MODULE} is missing`)
  // What runs beside it: every list empty.
  for (const [list, items] of Object.entries(json.runs ?? {})) for (const item of items) out.push(`runs ${list}: ${textOf(item)}`)
  return out
}

// An item of a report's list as text: a string as it is, else its path, message and code.
function textOf(item) {
  if (typeof item === 'string') return item
  const text = `${item.path ? `${item.path}: ` : ''}${item.message ?? item.title ?? JSON.stringify(item)}`
  return item.code ? `${text} (${item.code})` : text
}

// Each warning with the line of the known list that it is, or none: a warning with none is new. A line is the whole
// warning, or its first sentence, and stands for one warning alone: `tool.call` is not `tool.call{tool=Bash}`, a
// warning that only holds a known line somewhere in its text is new, and so is a second warning of the same text.
export function judgeWarnings(warnings, known) {
  const left = known.split('\n').map(line => line.trim()).filter(Boolean)
  return warnings.map(warning => {
    const at = left.findIndex(line => warning === line || warning.startsWith(`${line}. `))
    return { warning, known: at < 0 ? undefined : left.splice(at, 1)[0] }
  })
}
