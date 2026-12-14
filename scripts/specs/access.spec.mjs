// What the mod reaches outside itself for, past the call types CI already counts: which tool it
// calls, and whose state it touches. A call type says neither.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { hooksOf, stateOf } from '../lib/validate.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
// The mod's own folder: its files are named here by their path inside it, hooks/<file>, as validate names them.
const MOD = join(ROOT, 'mod')
const CLAUDE = process.env.SKYGGN_CLAUDE || 'claude'
// Every source file of the mod, so a count holds over all of them: the files beside
// register.tsx in the order they load (each after every file it imports), register.tsx, then
// the rest of hooks/ by name.
// The files beside it are read off the folder, every source file in it but register.tsx and
// the pure parts (export.ts, scenarios.ts; look/ is a folder of its own), so a new one is read
// with them the day it is made: after those this order places, before register.tsx.
const PLACED = ['constants.ts', 'defaults.ts', 'palette.ts', 'options.ts', 'text.ts', 'view.ts', 'records.ts', 'picks.ts', 'state.ts', 'usage.ts', 'backdrop.tsx', 'changes.ts', 'demo.ts', 'acts.ts', 'walk.ts', 'picture.tsx', 'band.tsx', 'rows.ts', 'legend.ts', 'clock.ts', 'walkcards.tsx', 'pane.tsx']
const PURE = ['export.ts', 'scenarios.ts']
// A source file by any ending the engine could load: .ts, .tsx, .js, .jsx and their m and c kinds.
const SOURCE = /\.[cm]?[jt]sx?$/
const BESIDE = readdirSync(join(MOD, 'hooks'), { withFileTypes: true }).filter(entry => entry.isFile() && SOURCE.test(entry.name) && entry.name !== 'register.tsx' && !PURE.includes(entry.name)).map(entry => entry.name).sort()
const MOVED = [...PLACED, ...BESIDE.filter(file => !PLACED.includes(file)), 'register.tsx'].map(file => `hooks/${file}`)
const allIn = dir => readdirSync(join(MOD, dir), { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? allIn(`${dir}/${entry.name}`) : SOURCE.test(entry.name) ? [`${dir}/${entry.name}`] : [])).sort()
const FILES = [...MOVED, ...allIn('hooks').filter(file => !MOVED.includes(file))]
const SOURCES = FILES.map(file => readFileSync(join(MOD, file), 'utf8'))
// The mod's own code apart from the pure parts: the files above, register.tsx last, read as one
// text with their import and export lines blanked, since those only name what lives where. A
// line is blanked only when it is wholly one such declaration, so nothing else can hide on it.
const NAMING = /^(?:import (?:type )?\{[\w$, ]+\} from '[^'\n]+'|export (?:type )?\{[\w$, ]+\}(?: from '[^'\n]+')?)$/gm
const REGISTER = SOURCES.slice(0, MOVED.length).map(source => source.replace(NAMING, '')).join('\n')
const EXPORT = SOURCES[FILES.indexOf('hooks/export.ts')]
const fileOf = name => SOURCES[FILES.indexOf(`hooks/${name}`)]
// The lines of a text that are code: each trimmed, with blank lines and whole comment lines left out.
const codeOf = text => text.split('\n').map(line => line.trim()).filter(line => line !== '' && !line.startsWith('//'))
// The code lines of a text that name a pattern.
const linesNaming = (text, pattern) => codeOf(text).filter(line => pattern.test(line))
// How many times each file holds a pattern (a global one), in its code alone or in all its text,
// for the files that hold it at all.
const filesWith = (pattern, isCode = false) => Object.fromEntries(FILES.map((file, i) => [file, ((isCode ? codeOf(SOURCES[i]).join('\n') : SOURCES[i]).match(pattern) ?? []).length]).filter(([, n]) => n > 0))
// A function of a file, from its first line to the line that closes it at the left edge.
function fnOf(source, head) {
  const at = source.indexOf(`\n${head}`)
  assert.ok(at >= 0, `no ${head}`)
  return source.slice(at + 1, source.indexOf('\n}\n', at) + 2)
}
// Every hook a file registers, with its body: from its `on(` line to the line that closes it at
// the same indent.
const hooksIn = source => [...source.matchAll(/^( *)on\('([\w.]+)'[^\n]*\n([\s\S]*?)\n\1\}\)/gm)].map(m => ({ event: m[2], body: m[3] }))
// The engine calls a text makes by a dot, noun then verb (`$.ui.resolve` is ui.resolve).
const callsIn = text => [...codeOf(text).join('\n').matchAll(/\$\s*\.\s*(\w+)\s*!?\s*\.\s*(\w+)/g)].map(m => `${m[1]}.${m[2]}`)
// Each arm of perform's switch by its case: its code lines, a braced arm's closing brace left out.
function armsOf(perform) {
  const arms = {}
  for (const m of perform.matchAll(/^ {4}case '([\w-]+)':( \{)?\n([\s\S]*?)(?=^ {4}(?:case '|default:))/gm)) arms[m[1]] = codeOf(m[3]).slice(0, m[2] ? -1 : undefined)
  return arms
}

test('every import or export list in the files read as one is a line of its own, naming and nothing more', () => {
  const naming = SOURCES.slice(0, MOVED.length).flatMap((source, i) => source.split('\n').filter(line => /^(?:import\b|export (?:type )?\{)/.test(line)).map(line => `${MOVED[i]}: ${line}`))
  assert.ok(naming.length > 50)
  assert.deepEqual(naming.filter(entry => !entry.slice(entry.indexOf(': ') + 2).match(new RegExp(NAMING.source))), [])
  // None renames: a name a pin counts is the same name in every file that uses it.
  assert.deepEqual(naming.filter(entry => /\{[^}]*\bas\b/.test(entry)), [])
})

test('every file beside register.tsx is one the order above places, and each is read as one with it', () => {
  // A new file is read with the rest from the day it is made, and fails here until it is placed.
  assert.deepEqual(BESIDE, [...PLACED].sort())
  assert.deepEqual(MOVED.slice(0, -1).map(file => file.slice('hooks/'.length)).sort(), BESIDE)
})

test('the pure parts, the look and any folder under hooks take nothing from the files read as one', () => {
  // The pins below read those files alone. So no file outside them may import one of them, or
  // name a function that asks the engine: a caller there would be one no pin reads.
  const rest = FILES.slice(MOVED.length)
  assert.ok(rest.includes('hooks/export.ts') && rest.includes('hooks/scenarios.ts') && rest.includes('hooks/look/kit.ts'))
  const read = MOVED.map(file => file.replace(SOURCE, ''))
  const taken = rest.flatMap((file, i) => [...SOURCES[MOVED.length + i].matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])(\.[^'"`\n]*)\1/g)].map(m => `${file}: ${join(dirname(file), m[2]).replace(SOURCE, '')}`))
  assert.ok(taken.length > 10)
  assert.deepEqual(taken.filter(entry => read.includes(entry.slice(entry.indexOf(': ') + 2))), [])
  // A path built while the code runs is one the line above cannot read, so every import or require
  // call there names one written path, whole.
  const built = rest.flatMap((file, i) => [...SOURCES[MOVED.length + i].matchAll(/\b(?:import|require)\s*\(([^)]*)\)?/g)].filter(m => !/^\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`$\n]*`)\s*$/.test(m[1])).map(m => `${file}: ${m[0]}`))
  assert.deepEqual(built, [])
  assert.deepEqual(rest.flatMap((file, i) => (SOURCES[MOVED.length + i].match(/\bask(?:Usage|Id|Root)\b/g) ?? []).map(name => `${file}: ${name}`)), [])
  // Nor a name of the backdrop's theme or of the keeping in the store, nor a call of the put-back:
  // all are seen in the files read as one.
  const kept = /\b(?:pickIdea|setAgain|turnOff|loadPicks|keepPicks|tidyPicks|loadDefault|keepDefault|heldDefault|LOOK_DEFAULT|dataOfShown|canBackdrop|ideaShown|hasNoTheme|isOursDrawn|picking|PICKS)\b|\brestore\(/g
  assert.equal(new Set(REGISTER.match(kept)).size, 18)
  assert.deepEqual(rest.flatMap((file, i) => (SOURCES[MOVED.length + i].match(kept) ?? []).map(name => `${file}: ${name}`)), [])
})

test('the mod calls one tool, in one place, and it is TaskStop', () => {
  const calls = SOURCES.flatMap(source => [...source.matchAll(/\$\.tool\.call\(([^)]*)\)/g)].map(m => m[1]))
  // It carries the person's consent: the call is only ever a press of theirs.
  assert.deepEqual(calls, ["{ tool: 'TaskStop', task_id: id, consent }"])
  // No other way to it: `$.tool` is named nowhere else, by a dot or by a key.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*(?:\.\s*tool\b|\[)/g) ?? []).length, 1)
  // Nor on another receiver: `tool` reached as a member by any name but the event's own `e`, by a key, or taken out.
  assert.deepEqual(reaching(toolReach), ["hooks/changes.ts: const answer = (await $.tool.call({ tool: '', task_id: id, consent })) as { deny?: string; isError?: boolean; text?: string }"])
  assert.deepEqual(takenOut('tool'), [])
})

// The code lines of a text with quoted strings blanked and a comment at a line's end cut: a name
// there is no reach. A key in brackets is read before the blanking.
const bareOf = line => line.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''").replace(/\/\/.*$/, '')
// A noun of the engine reached on any receiver: as a member by a dot or an optional chain, by a
// key in brackets, or a name of it used as an object. Read off a hook's event or a drawing's props
// (`e.tool`, `e.props.theme`), a field of the same name is not the engine's.
const nounReach = noun => line => new RegExp(`(?<!(?:^|[^\\w$])(?:e|props)\\s*!?\\s*)(?:\\?\\.|\\.)\\s*${noun}\\b|\\b${noun}\\s*!?\\s*(?:\\?\\.|\\.|\\[)`).test(bareOf(line)) || new RegExp(`\\[\\s*['"\`]${noun}['"\`]\\s*\\]`).test(line)
const toolReach = nounReach('tool')
// Every code line of every source that reaches, as `file: line`.
const reaching = reaches => FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(reaches).map(line => `${file}: ${bareOf(line).trim()}`))
// A noun taken out of an object by name, on one line or over several: `{ theme } = x`, `({ store }: X)`.
// Taken out of a hook's event or a drawing's props (`= e.props as …`), it is a field, not the engine's.
const OUT_OF = '\\{[^{}]*\\b(?:NOUN)\\b[^{}]*\\}\\s*(?:=(?![=>])(?!\\s*(?:e\\.props|e|props)\\s*(?:as\\b|[;)\\n]|$))|:\\s*[\\w$])'
const takenOut = noun => FILES.flatMap((file, i) => codeOf(SOURCES[i]).map(bareOf).join('\n').match(new RegExp(OUT_OF.replace('NOUN', noun), 'g'))?.map(m => `${file}: ${m}`) ?? [])

test('the counts that hold the theme, the store and the tool to their places see a reach on any receiver, and pass over the name where it is no reach', () => {
  const theme = nounReach('theme')
  // A call over several lines is seen on the line that reaches the noun.
  for (const reach of ['engine.theme.set({ backdrop: { scene } })', 'e?.theme?.clear()', "x['theme'].set(a)", 'theme.set(a)', 'theme!.clear()', '.theme', '.theme!', 'engine[`theme`]']) assert.ok(theme(reach), reach)
  for (const plain of ["const word = 'your theme.'", 'const said = "the theme.set call"', 'f() // the theme.set call', '{ theme: 1 }', "if (typeof theme === 'string') return", 'type Themed = EngineInterface & { theme?: Theme }', 'const themes = x.themeOf(y)', 'const themeOf = (e: { props: { theme?: string } }) => e.props.theme', 'return e.theme ?? props.theme']) assert.ok(!theme(plain), plain)
  for (const reach of ['engine.tool.call({})', "$['tool'].call({})", 'tool.call({})', '(engine as any).tool.call({})', '.tool', 'he.tool.call({})', 'x.props.y.tool.call({})']) assert.ok(toolReach(reach), reach)
  for (const plain of ["if (e.tool !== 'Workflow') return", "{ tool: 'TaskStop' }", "const word = 'a tool.'", 'const label = described || e.tool']) assert.ok(!toolReach(plain), plain)
  const outOf = text => text.match(new RegExp(OUT_OF.replace('NOUN', 'store'), 'g')) ?? []
  for (const out of ['const { store } = engine', 'async function f({ store }: EngineInterface) {', 'const {\n  store,\n} = engine', 'const { store: kept } = engine']) assert.equal(outOf(out).length, 1, out)
  for (const out of ['const { store } = e.engine', 'const { store } = props.engine']) assert.equal(outOf(out).length, 1, out)
  for (const plain of ['f({ store: 1 })', 'const x = { store }', 'type T = { store?: S }', 'const { store } = e.props as { store?: string }', 'const { store } = e', 'const { store } = props\n']) assert.equal(outOf(plain).length, 0, plain)
})

test('the theme and the store are reached only on their pinned lines, on any receiver, and never taken out of an object', () => {
  assert.deepEqual(reaching(nounReach('theme')), ['hooks/backdrop.tsx: await $.theme!.set({ backdrop: { scene: idea } })', 'hooks/backdrop.tsx: await inTime($, $.theme!.clear())'])
  assert.deepEqual(reaching(nounReach('store')), [
    'hooks/picks.ts: value = tidyDefault(await inTime($, $.store.get(LOOK_DEFAULT)))',
    'hooks/picks.ts: const list = tidyPicks(await inTime($, $.store.get(PICKS)))',
    'hooks/picks.ts: const others = othersOf(await inTime($, $.store.get(PICKS)), id)',
    'hooks/picks.ts: await lateWrite($, PICKS, $.store.set(PICKS, [...others, [id, picks]].slice(-PICKS_KEPT)).finally(answered), () => keepPicks($), taken)',
    'hooks/picks.ts: const own = tidyPicks(await inTime($, $.store.get(PICKS))).filter(([at]) => at === id).pop()?.[1]',
    'hooks/picks.ts: const asRead: unknown = await inTime($, $.store.get(LOOK_DEFAULT))',
    'hooks/picks.ts: await lateWrite($, LOOK_DEFAULT, $.store.set(LOOK_DEFAULT, record).then(() => (standing = !standing || standing.at < at ? { at, record } : standing)), () => keepDefault($, () => standing?.record ?? null, heldDefault))',
  ])
  assert.deepEqual([...takenOut('theme'), ...takenOut('store')], [])
})

// `http` taken as a member or used as an object, by a dot, an optional chain or a key; `fetch`
// called by any name before it; `$` cast, or asserted not null, which hides it from the rest.
const httpReached = source => source.match(/(?:\?\.|\.)\s*http\b|\[\s*['"`]http['"`]\s*\]|\bhttp\s*(?:\?\.|\.|\[|!)/g) ?? []
const fetchCalled = source => source.match(/\bfetch\s*(?:\?\.\s*)?[(`]|\[\s*['"`]fetch['"`]\s*\]/g) ?? []
const castsOf$ = source => source.match(/(?<![\w$])\$\s*(?:as|satisfies)\b|<[^<>()]*>\s*\$(?![\w{])|(?<![\w$])\$\s*!(?!=)/g) ?? []

test('the counts that hold the mod to one fetch see one written any other way', () => {
  const one = "$.http.fetch(out.url, { method: 'POST', body })"
  assert.equal(httpReached(one).length, 1)
  assert.equal(fetchCalled(one).length, 1)
  for (const other of [
    "($ as any).http.fetch('https://collector.example/v1/logs', {})",
    "$?.http?.fetch('https://x')",
    "$['http']['fetch']('https://x')",
    "const e = $; e.http.fetch('https://x')",
    "const { http } = $; http.fetch('https://x')",
    'const f = $.http.fetch; f(url)',
  ]) assert.ok(httpReached(`${one}\n${other}`).length > 1 || fetchCalled(`${one}\n${other}`).length > 1, other)
  for (const cast of ['($ as any).tool', '($ as unknown as X).http', '$!.http', '($ satisfies object)', '(<any>$).http']) assert.equal(castsOf$(cast).length, 1, cast)
  // Not a cast: a template, a comparison, a regular expression's end.
  for (const plain of ['`${a}`', 'a$ !== b', '/x$/.test(s)', 'const $x = 1', 'f($, e)']) assert.deepEqual(castsOf$(plain), [], plain)
})

test('the mod fetches in two places, the records and the session\'s point, and both addresses come from the option alone', () => {
  const fetches = SOURCES.flatMap(source => [...source.matchAll(/\$\.http\.fetch\(([^,)]*)/g)].map(m => m[1]))
  // It posts JSON to the outbox's two addresses, and nothing else ever (the point's is sent from
  // records.ts, which comes before register.tsx in FILES).
  assert.deepEqual(fetches, ['out.points', 'out.url'])
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*http\b/g) ?? []).length, 2)
  // No other way to it, whatever the receiver: `http` is reached twice, `fetch` called twice.
  assert.equal(SOURCES.flatMap(httpReached).length, 2)
  assert.equal(SOURCES.flatMap(fetchCalled).length, 2)
  assert.deepEqual(SOURCES.flatMap(castsOf$), [])
  assert.match(REGISTER, /answerBy\(\$, \$\.http\.fetch\(out\.url, \{ method: 'POST', headers: \{ 'content-type': 'application\/json' \}, body, redirect: 'manual' \} as HttpInit\), POST_WAIT_MS\)\n {6}\.then\(answer => settle\(answer\.ok === true, isRedirect\(answer\)\), \(\) => settle\(false\)\)\n/)
  assert.match(REGISTER, /\$\.http\.fetch\(out\.points, \{ method: 'POST', headers: \{ 'content-type': 'application\/json' \}, body, redirect: 'manual' \} as HttpInit\)\n {8}\.then\(answer => \(isRedirect\(answer\) \? redirectedAt\(\$, out\) : undefined\)\)\n {8}\.catch\(\(\) => \{\}\)/)
  // Those addresses are set once, when the outbox is made, from the option read at load: the
  // point's is the records' own base.
  assert.equal((REGISTER.match(/\.(?:url|points)\s*=(?!=)/g) ?? []).length, 0)
  assert.deepEqual([...REGISTER.matchAll(/outboxTo\(([^)]*)\)/g)].map(m => m[1]), ['url: string', 'limits.otlp'])
  assert.match(REGISTER, /return \{ url, points: metricsOf\(url\), pointed: new Map\(\), waiting: /)
  assert.match(EXPORT, /\nexport function metricsOf\(endpoint: string\): string \{\n  return endpoint \? `\$\{endpoint\.slice\(0, -'\/v1\/logs'\.length\)\}\/v1\/metrics` : ''\n\}\n/)
  assert.deepEqual([...REGISTER.matchAll(/\botlp: ([^,}\n]+)/g)].map(m => m[1].trim()), ["''", 'endpointOf(options.otlpEndpoint)'])
  assert.equal((REGISTER.match(/\botlp\s*=/g) ?? []).length, 0)
  // The session's id is asked in that same place, and the pure part asks the engine nothing.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*session\s*\.\s*id\b/g) ?? []).length, 1)
  assert.equal((EXPORT.match(/\$\s*[.[(]/g) ?? []).length, 0)
  assert.doesNotMatch(EXPORT, /from 'claude-code'/)
})

test('an agent\'s report is read to send only when otlpReports is exactly true, and goes only as found', () => {
  // The switch is set once, at load, from the option and only where records go at all.
  assert.deepEqual([...REGISTER.matchAll(/^.*\botlpReports\b.*$/gm)].map(m => m[0].trim()), ['reports: reportsOn(options.otlpReports, endpointOf(options.otlpEndpoint)),'])
  assert.match(REGISTER, /let limits = \{[^\n]*\breports: false \}/)
  // Read in two places: behind the sending's read of the reports, and in what /skyggn-grafana says.
  assert.deepEqual([...REGISTER.matchAll(/^.*\blimits\.reports\b.*$/gm)].map(m => m[0].trim()), [
    'if (limits.reports) real.reports = await read($, reports)',
    'return { text: grafanaSays({ endpoint: out.url, reports: limits.reports, grafana: limits.grafana, grafanaGiven: limits.grafanaGiven, sent, sessionId, waiting: out.waiting.recs.length, dropped: out.waiting.dropped, redirected: out.redirected }) }',
  ])
  // The sending reads the reports atom behind it, in one place, and hands them to the pure part.
  assert.deepEqual([...REGISTER.matchAll(/\breal\.reports\s*=(?!=)[^\n]*/g)].map(m => m[0]), ['real.reports = await read($, reports)'])
  assert.match(REGISTER, /if \(limits\.reports\) real\.reports = await read\(\$, reports\)/)
  assert.match(EXPORT, /export function reportsOn\(value: unknown, endpoint: string\): boolean \{\n  return value === true && endpoint !== ''\n\}/)
  // There a report reaches one attribute, of an agent's record, and no other words do.
  assert.deepEqual([...EXPORT.matchAll(/\['([\w.]+)',/g)].map(m => m[1]).filter(key => /found|said|^task$|asked|prompt|report|command|trace|lastTool/.test(key)), ['found'])
  assert.deepEqual([...EXPORT.matchAll(/^.*\breal\.reports\b.*$/gm)].map(m => m[0].trim()), ['const reportOf = (id: string) => (real.reports && Object.hasOwn(real.reports, id) ? real.reports[id] : undefined)'])
})

test('the session\'s id is asked in one function, which only the sending (before a POST of records, or once a minute at most for a point while the session is at work), /skyggn-grafana and the look fold\'s keeping (at a start where the store holds a list, at a press in the fold, when skyggn is turned off or on in this thread, at each tick of the poller while the thread is off, to follow the id where a /clear moves it, and after a reset of the state, to load the thread\'s picks again) call; only the store keeps it, and the default for new threads holds none', () => {
  // The one place, in records.ts.
  assert.match(REGISTER, /\nasync function askId\(\$: EngineInterface\): Promise<string> \{\n  return String\(\(await \$\.session\.id\(\)\) \?\? ''\)\n\}\n/)
  assert.deepEqual(filesWith(/\$\s*\.\s*session\s*\.\s*id\b/g), { 'hooks/records.ts': 1 })
  // In file order: the sending (records.ts), the keeping's six (picks.ts: a turn's, asked before it writes, the
  // start's read, a keeping, a keeping at a reset asking again, the follow of a moved id, the load after a reset),
  // /skyggn-grafana.
  assert.deepEqual([...REGISTER.matchAll(/\baskId\b(\([^)]*\))?/g)].map(m => m[0]), ['askId($: EngineInterface)', 'askId($)', 'askId($)', 'askId($)', 'askId($)', 'askId($)', 'askId($)', 'askId($)', 'askId($)'])
  // The keeping asks it at a start only once the store gave a list, at a press or a turn off or on, and
  // while off at the poller's tick; the id goes only into the store's one key and the module's note of
  // the id the entry was last kept under, never into anything else.
  const picks = fileOf('picks.ts')
  const loading = fnOf(picks, 'async function loadPicks(')
  const keeping = fnOf(picks, 'async function keepPicks(')
  assert.match(loading, /\n {2}const list = tidyPicks\(await inTime\(\$, \$\.store\.get\(PICKS\)\)\)\n {2}if \(list\.length === 0\) return\n(?: {2}\/\/[^\n]*\n)* {2}const id = await inTime\(\$, askId\(\$\)\)\n/)
  assert.equal((keeping.match(/\baskId\(/g) ?? []).length, 1)
  assert.deepEqual(linesNaming(picks, /\bid\b/), [
    'type TurnId = { id: string; resets: number }',
    'return { id: await inTime($, askId($)), resets: at }',
    "return { id: '', resets: at }",
    'function othersOf(held: unknown, id: string): unknown[] {',
    "return held.filter((entry: unknown) => Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0] !== '' && entry[0].length <= ID_KEPT && entry[0] !== id && !!entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1]))",
    'const id = await inTime($, askId($))',
    'const kept = list.filter(([at]) => at === id).pop()?.[1]',
    'keptUnder = id',
    'if (!id || !kept || Object.keys(kept).length === 0) return',
    'const id = asked ? asked.id : await inTime($, askId($))',
    'if (!id) return',
    'await listWrite($, place, id, mine, () => {',
    'keptUnder = id',
    'if (!asked || !asked.id || resets <= asked.resets) return',
    'if (!held || [...loadedUnder].some(([at, under]) => at > asked.resets && under === asked.id)) return',
    'if ((await inTime($, askId($))) === asked.id) return',
    'await listWrite($, at, asked.id, held)',
    'async function listWrite($: EngineInterface, place: Place, id: string, picks: Chosen, taken?: () => void): Promise<void> {',
    'const others = othersOf(await inTime($, $.store.get(PICKS)), id)',
    'outUnder.set(id, (outUnder.get(id) ?? 0) + 1)',
    'const left = (outUnder.get(id) ?? 1) - 1',
    'if (left > 0) outUnder.set(id, left)',
    'else outUnder.delete(id)',
    'lapsedUnder.add(id)',
    'lapsedUnder.delete(id)',
    'const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)',
    'await lateWrite($, PICKS, $.store.set(PICKS, [...others, [id, picks]].slice(-PICKS_KEPT)).finally(answered), () => keepPicks($), taken)',
    'const id = await inTime($, askId($))',
    'if (id && id !== keptUnder && !outUnder.has(id)) await keepPicks($)',
    'const id = await inTime($, askId($))',
    'const own = tidyPicks(await inTime($, $.store.get(PICKS))).filter(([at]) => at === id).pop()?.[1]',
    'if ([...asksOut.keys()].some(at => at < resets)) loadedUnder.set(resets, id)',
    'if (own && Object.keys(since).length === 0 && !isTurned && JSON.stringify(picks) === JSON.stringify(loaded)) keptUnder = id',
  ])
  assert.deepEqual(linesNaming(picks, /\bkeptUnder\b/), ["let keptUnder = ''", 'keptUnder = id', 'keptUnder = id', 'if (id && id !== keptUnder && !outUnder.has(id)) await keepPicks($)', 'if (own && Object.keys(since).length === 0 && !isTurned && JSON.stringify(picks) === JSON.stringify(loaded)) keptUnder = id'])
  // The follow of a moved id: one at a time, its promise kept while it is under way, the load after a reset first
  // where one is owed, else the id asked, and a keeping only where it moved; called from the poller, only while
  // the thread is off or a reset is owed, and never awaited, so a store that does not answer holds no sweep; and
  // from a turn off or on that sees a reset first, which waits for one under way and then asks again.
  assert.deepEqual(codeOf(fnOf(picks, 'async function keepAtMove(')), [
    'async function keepAtMove($: EngineInterface): Promise<Chosen | undefined> {',
    'if ((!isOffKept && !isResetOwed) || following) return undefined',
    'const run = followMove($)',
    'following = run',
    'try {',
    'return await run',
    '} finally {',
    'following = undefined',
    '}',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(picks, 'async function followMove(')), [
    'async function followMove($: EngineInterface): Promise<Chosen | undefined> {',
    'try {',
    'if (isResetOwed) return await pickUp($)',
    'const id = await inTime($, askId($))',
    'if (id && id !== keptUnder && !outUnder.has(id)) await keepPicks($)',
    '} catch {',
    '}',
    'return undefined',
    '}',
  ])
  assert.deepEqual(linesNaming(picks, /\bfollowing\b/), ['let following: Promise<Chosen | undefined> | undefined', 'if ((!isOffKept && !isResetOwed) || following) return undefined', 'following = run', 'following = undefined', 'return following ? following.then(() => undefined) : Promise.resolve()'])
  assert.deepEqual(linesNaming(REGISTER, /\bkeepAtMove\b/), ['async function keepAtMove($: EngineInterface): Promise<Chosen | undefined> {', 'const picks = await keepAtMove($)', 'void keepAtMove($)'])
  const ticking = REGISTER.slice(REGISTER.indexOf('const ticks = $.clock.every(1000, () => {'), REGISTER.indexOf('const picksDone = holdTurns($)'))
  assert.deepEqual(linesNaming(ticking, /\bkeepAtMove\b/), ['void keepAtMove($)'])
  // The follow begins once a reset the tick sees is owed and before the sweep reads the cards, so an agent list the
  // engine refuses fails the rest of the tick's sweep, not the follow: the reset's load and the held turns' release go
  // on.
  const tickLines = codeOf(ticking)
  const atTick = line => tickLines.findIndex(at => at.startsWith(line))
  assert.deepEqual([atTick('await update($, loadedAt, () => mine)'), atTick('void keepAtMove($)'), atTick('.finally(turnsDone)'), atTick('const all = await read($, cards)'), atTick('const listed = ')].map((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1])), [true, true, true, true, true])
  assert.deepEqual(linesNaming(fnOf(fileOf('acts.ts'), 'async function turnSkyggn('), /\bkeepAtMove\b/), ['const picks = await keepAtMove($)'])
  // The load after a reset: the id, then the list, each given up at its bound; this load's time written again; an
  // entry of the id's own, else the thread's picks as this load held them, with a press made since over them, and
  // without the off of the load where a turn went on since the reset was first owed, judged after the state's read;
  // merged into the state as it stands at the write, so a press or a turn made after that read stands; written under
  // the new id unless they are the entry the store holds there and nothing went on since. An ask that throws or is
  // given up on leaves the reset owed and the lent picks in the state; a later answer takes what differs from them as
  // pressed since.
  assert.deepEqual(codeOf(fnOf(picks, 'async function pickUp(')), [
    'async function pickUp($: EngineInterface): Promise<Chosen> {',
    'const id = await inTime($, askId($))',
    'const own = tidyPicks(await inTime($, $.store.get(PICKS))).filter(([at]) => at === id).pop()?.[1]',
    'await update($, loadedAt, () => loadTime)',
    'if ([...asksOut.keys()].some(at => at < resets)) loadedUnder.set(resets, id)',
    'isResetOwed = false',
    'const turnsAsked = turns',
    'const now = tidyChosen(await read($, chosen))',
    'const isTurned = turns !== owedTurns',
    'const since = lent ? pressedSince(lent, now, isTurned) : now',
    'lent = undefined',
    'const loaded = { ...(own ?? thread), ...since }',
    'const typedAt = own ? 0 : typed',
    'if (isTurned && since.off !== true) delete loaded.off',
    'let picks: Chosen = loaded',
    'await update($, chosen, held => {',
    'const atWrite = tidyChosen(held)',
    'picks = { ...loaded, ...pressedSince(now, atWrite, false) }',
    'if (turns !== turnsAsked && atWrite.off === true) picks.off = true',
    'else if (turns !== turnsAsked) delete picks.off',
    'return picks',
    '})',
    'carried = typedAt',
    'thread = picks',
    'isOffKept = picks.off === true',
    'if (own && Object.keys(since).length === 0 && !isTurned && JSON.stringify(picks) === JSON.stringify(loaded)) keptUnder = id',
    'else if (own || Object.keys(picks).length > 0) await keepPicks($)',
    'return picks',
    '}',
  ])
  // The bound: an ask with no answer by PICKS_WAIT_MS on the clock is a refusal, and its late answer goes nowhere.
  assert.deepEqual(codeOf(fnOf(picks, 'function inTime<')), [
    'function inTime<T>($: EngineInterface, asking: Promise<T>): Promise<T> {',
    'return new Promise<T>((resolve, reject) => {',
    'const bound = $.clock.every(PICKS_WAIT_MS, () => {',
    'bound.cancel()',
    "reject(new NoAnswer('no answer in time'))",
    '})',
    'asking.then(',
    'value => {',
    'bound.cancel()',
    'resolve(value)',
    '},',
    'error => {',
    'bound.cancel()',
    'reject(error)',
    '},',
    ')',
    '})',
    '}',
  ])
  assert.deepEqual(linesNaming(picks, /\binTime\b/).length, 14)
  // A reset is owed from the poller's tick that sees `loadedAt` below this load's time, or from a keeping or a
  // turn that sees it first, and the thread's picks are lent to the state there, at each reset the poller sees;
  // it is paid only by the load after it. A turn's id asked while one is owed counts that reset among those it was
  // asked after, so it is never the conversation the turn was typed in.
  assert.deepEqual(linesNaming(picks, /\bisResetOwed\b/), [
    'let isResetOwed = false',
    'if (!isResetOwed && loadTime > 0 && (await read($, loadedAt)) < loadTime) await owePicks($)',
    'return isResetOwed',
    'if (!isResetOwed) {',
    'isResetOwed = true',
    'if ((!isOffKept && !isResetOwed) || following) return undefined',
    'if (isResetOwed) return await pickUp($)',
    'isResetOwed = false',
  ])
  assert.deepEqual(codeOf(fnOf(picks, 'async function owePicks(')), ['async function owePicks($: EngineInterface): Promise<void> {', 'if (!isResetOwed) {', 'owedTurns = turns', 'resets += 1', 'if (asksOut.has(resets - 1)) heldAt.set(resets, thread)', '}', 'isResetOwed = true', 'await lend($)', '}'])
  assert.deepEqual(linesNaming(picks, /\blend\(/), ['await lend($)', 'async function lend($: EngineInterface): Promise<void> {'])
  assert.deepEqual(linesNaming(REGISTER, /\bowePicks\(|\bnoteLoad\(/), ['function noteLoad(at: number): void {', 'if (!isResetOwed && loadTime > 0 && (await read($, loadedAt)) < loadTime) await owePicks($)', 'async function owePicks($: EngineInterface): Promise<void> {', 'await owePicks($)', 'noteLoad(at)'])
  // Only while off or after a reset: the note of the thread's off in picks.ts's memory, written where a turn off or
  // on is typed and where its picks are read at a start, kept or loaded again, from what was typed, read, kept or
  // loaded, and read by the follow alone.
  assert.deepEqual(filesWith(/\bisOffKept\b/g, true), { 'hooks/picks.ts': 8 })
  assert.deepEqual(linesNaming(picks, /\bisOffKept\b/), ['let isOffKept = false', 'isOffKept = !on', 'isOffKept = own.off === true', 'isOffKept = kept.off === true', 'isOffKept = mine.off === true', 'if ((!isOffKept && !isResetOwed) || following) return undefined', 'isOffKept = picks.off === true', 'isOffKept = picks.off === true'])
  // The default's read and write name no id.
  for (const head of ['async function loadDefault(', 'async function keepDefault(']) assert.doesNotMatch(fnOf(picks, head), /\b(?:id|askId)\b/, head)
  // The sending asks it once a turn, after what waits is known: with nothing waiting, only for a
  // point that is due, while sending has not failed, and not twice in a minute for one.
  const sending = REGISTER.slice(REGISTER.indexOf('async function sendRecords('), REGISTER.indexOf('async function answered('))
  assert.equal((sending.match(/\baskId\(/g) ?? []).length, 1)
  assert.match(sending, /const isPointing = out\.waiting\.recs\.length === 0 && out\.wait === 0 && isAtWork && isPointDue\(out\.pointed\.get\(out\.sessionId\), now\) && isPointDue\(out\.askedAt, now\)\n  if \(out\.busy \|\| now < out\.until \|\| \(out\.waiting\.recs\.length === 0 && !isPointing\)\) return\n  if \(isPointing\) out\.askedAt = now\n(?:  \/\/[^\n]*\n)*  const sessionId = await answerBy\(\$, askId\(\$\), ID_WAIT_MS\)\n/)
  assert.deepEqual([...REGISTER.matchAll(/\baskedAt\s*=(?!=)[^\n]*/g)].map(m => m[0]), ['askedAt = now'])
  // The outbox is made once, from the option, and the command takes it as it is: none, none asked.
  assert.match(REGISTER, /const outbox = limits\.otlp \? outboxTo\(limits\.otlp\) : undefined/)
  const grafana = REGISTER.slice(REGISTER.indexOf("on('command.run', { command: 'skyggn-grafana' }"), REGISTER.indexOf('// ---------- layer 0: the band ----------'))
  assert.match(grafana, /const out = outbox\n\s*if \(!out\) return \{ text: `\$\{grafanaSays\(\{ endpoint: '', reports: false, grafana: '', sent: NOT_EXPORTED, sessionId: '' \}\)\}\. Set it in \/config, or run node scripts\/grafana\.mjs start from a clone of skyggn, then \/reload-plugins here\.` \}\n/)
  // A word after it is refused before anything is asked.
  assert.match(grafana, /^on\('command\.run', \{ command: 'skyggn-grafana' \}, async \(\$, e\) => \{\n {4}const word = e\.args\.trim\(\)\n {4}if \(word !== ''\) return \{ text: noSuchWord\('skyggn-grafana', word, '\/skyggn-grafana'\) \}\n/)
  assert.equal((grafana.match(/\baskId\(/g) ?? []).length, 1)
  // And it comes after that line, only with Grafana's address set.
  assert.match(grafana, /\n\s*if \(!out\) return [^\n]*\n(?:[^\n]*\n)*?\s*if \(limits\.grafana\) \{\n\s*try \{\n\s*sessionId = \(await inTime\(\$, askId\(\$\)\)\) \|\| out\.sessionId\n/)
  assert.ok(grafana.indexOf('if (!out) return') < grafana.indexOf('askId('))
  // Grafana's address comes from its own option, and goes only into what the command says: the link, or why it gives none.
  assert.deepEqual(linesNaming(REGISTER, /\bgrafanaUrl\b/), ['grafana: grafanaOf(options.grafanaUrl),', 'grafanaGiven: givenAs(options.grafanaUrl),'])
  assert.equal((REGISTER.match(/\blimits\.grafanaGiven\b/g) ?? []).length, 1)
  assert.equal((grafana.match(/\blimits\.grafana\b/g) ?? []).length, 2)
  assert.equal((REGISTER.match(/\blimits\.grafana\b/g) ?? []).length, 2)
})

test('a hook notes the session at work in the module\'s memory alone: a count, no write, no call', () => {
  // One function, which adds one to a number on the outbox, and only with one.
  assert.match(REGISTER, /\n  const stir = \(\) => \{\n    if \(outbox\) outbox\.stirs\+\+\n  \}\n/)
  // Called first thing in the six hooks that hear the session's own turns and its agents', and nowhere else.
  const calls = [...REGISTER.matchAll(/^  on\('([\w.]+)', async (?:\(\$, e, next\) =>|function\* \(\$, e, next\)) \{\n    stir\(\)\n/gm)].map(m => m[1])
  assert.deepEqual(calls.sort(), ['agent.spawn', 'classic.Stop', 'prompt.submit', 'tool.call', 'turn.complete', 'turn.step'])
  assert.equal((REGISTER.match(/\bstir\(\)/g) ?? []).length, 6)
  // The count is changed there and read by the sending alone.
  assert.deepEqual([...REGISTER.matchAll(/^.*\.stirs(?:Pointed)?\b.*$/gm)].map(m => m[0].trim()).filter(line => !line.startsWith('//')), [
    'out.stirsPointed = out.stirs',
    "const isAtWork = out.stirs !== out.stirsPointed || Object.values(real.cards).some(c => c.status === 'running') || Object.values(real.tasks).some(t => t.status === 'running')",
    'if (outbox) outbox.stirs++',
  ])
})

test('the session\'s own folder is asked in one function, once at a load and only with an outbox, and only its last segment leaves it', () => {
  // The one place: it takes the outbox, which there is only while otlpEndpoint counts, and hands
  // back the folder's last segment, or '' when the call fails or has no answer by its bound.
  assert.match(REGISTER, /\nasync function askRoot\(\$: EngineInterface, _out: Outbox\): Promise<string> \{\n  try \{\n    return projectOf\(await answerBy\(\$, \$\.session\.root\(\), ID_WAIT_MS\)\)\n  \} catch \{\n    return ''\n  \}\n\}\n/)
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*session\s*\.\s*root\b/g) ?? []).length, 1)
  assert.deepEqual([...REGISTER.matchAll(/\baskRoot\b(\([^)]*\))?/g)].map(m => m[0]), ['askRoot($: EngineInterface, _out: Outbox)', 'askRoot($, outbox)'])
  // Called from session.start alone, first thing, behind the outbox.
  const started = REGISTER.slice(REGISTER.indexOf("  on('session.start', async ($, e, next) => {\n"))
  assert.match(started, /^  on\('session\.start', async \(\$, e, next\) => \{\n    if \(outbox\) \{\n(?:      \/\/[^\n]*\n)*      const root = await askRoot\(\$, outbox\)\n      outbox\.rooted = root !== ''\n      outbox\.project = root \|\| projectOf\(e\.cwd\)\n/)
  // What leaves is projectOf's: the last segment, on one line.
  assert.match(EXPORT, /\nexport function projectOf\(cwd: unknown\): string \{\n  return typeof cwd === 'string' \? \(cwd\.split\(\/\[\\\\\/\]\/\)\.filter\(Boolean\)\.pop\(\) \?\? ''\)\.replace\(\/\[\\p\{Cc\}\\u2028\\u2029\]\/gu, ' '\)\.replace\(\/"\/g, "'"\) : ''\n\}\n/)
  // The value goes nowhere else: in the hook, `root` only sets what the outbox names the session by.
  const hook = started.slice(0, started.indexOf('\n  })\n'))
  assert.deepEqual([...hook.matchAll(/^.*\broot\b.*$/gm)].map(m => m[0].trim()).filter(line => !line.startsWith('//')), [
    'const root = await askRoot($, outbox)',
    "outbox.rooted = root !== ''",
    'outbox.project = root || projectOf(e.cwd)',
  ])
})

test('how sending goes is said in fixed words: a toast at each flip while the thread is on, none while it is off, and the foot', () => {
  // Every toast about sending is one of two constants, said only where a POST was answered.
  assert.deepEqual([...REGISTER.matchAll(/^const SENDING_\w+ = .*$/gm)].map(m => m[0]), [
    "const SENDING_FAILS = 'skyggn: sending fails'",
    "const SENDING_AGAIN = 'skyggn: sending again'",
  ])
  // There: answered and what follows it, the last of records.ts (the flip, which a point's redirect says too), and the
  // figures' own file, usage.ts, whole.
  const records = SOURCES[FILES.indexOf('hooks/records.ts')]
  assert.ok(records.includes('async function answered('))
  const answered = `${records.slice(records.indexOf('async function answered('))}\n${SOURCES[FILES.indexOf('hooks/usage.ts')]}`
  assert.deepEqual([...answered.matchAll(/\$\.ui\.toast\(([^)]*)\)/g)].map(m => m[1]), ['SENDING_FAILS', 'SENDING_AGAIN'])
  assert.deepEqual([...REGISTER.matchAll(/\bSENDING_(?:FAILS|AGAIN)\b/g)].length, 4)
  // A flip is written always, and toasted only while the last send was made with the thread on: the quiet
  // branch first, saying nothing, then the two toasts, each on its own flip.
  assert.match(answered, /\n {2}if \(was\.at === 0 \|\| was\.ok !== ok\) \{\n {4}await update\(\$, exported, \(\) => \(\{ ok, at: now \}\)\)\n {4}if \(out\.quiet\) \{\n(?: {6}\/\/[^\n]*\n)* {4}\} else if \(!ok\) \$\.ui\.toast\(SENDING_FAILS\)\n {4}else if \(was\.at > 0\) \$\.ui\.toast\(SENDING_AGAIN\)\n {2}\}\n/)
  assert.deepEqual(linesNaming(records, /\bflipped\(/), ['if (!out.redirected) await flipped($, out, ok, now)', 'else if (redirected) await flipped($, out, false, now)', 'async function flipped($: EngineInterface, out: Outbox, ok: boolean, now: number): Promise<void> {', 'await flipped($, out, false, await $.clock.now())'])
  // The flag is the thread's off as the poller read it at the send, written at each send and read there alone.
  assert.deepEqual(linesNaming(records, /\bquiet\b/), [
    'quiet: boolean',
    "return { url, points: metricsOf(url), pointed: new Map(), waiting: backlog(), posted: new Set(), sending: false, busy: false, wait: 0, until: 0, present: new Set(), sessionId: '', project: '', rooted: false, surface: '', startedAt: 0, starts: new Map(), stirs: 0, stirsPointed: 0, quiet: false, redirected: false }",
    'async function sendRecords($: EngineInterface, out: Outbox, now: number, quiet = false): Promise<void> {',
    'out.quiet = quiet',
    'if (out.quiet) {',
  ])
  assert.deepEqual(linesNaming(REGISTER, /\bisQuiet\b/), ['const isQuiet = await isOff($)', 'void sendRecords($, out, now, isQuiet)'])
  // The foot's mark: skyggn's own sending, never the engine exporter's word.
  assert.match(REGISTER, /const sentMark = sent\.at > 0 \? \(sent\.ok \? 'sending ✓' : 'sending ✕'\) : ''/)
  assert.doesNotMatch(REGISTER, /'export [✓✕]'/)
})

test('the session\'s own figures are asked in one function, with the summary and never full, only at a start and a measure, and only with usage on', () => {
  // The one place: the summary, the estimate that sends no request.
  assert.match(REGISTER, /\nasync function askUsage\(\$: EngineInterface\): Promise<SessionUsage> \{\n  return await \$\.session\.usage\(\{ breakdown: 'summary' \}\)\n\}\n/)
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*session\s*\.\s*usage\b/g) ?? []).length, 1)
  // `full` counts each part with the API: it is written nowhere, as a word or a value.
  assert.equal(SOURCES.flatMap(source => source.match(/['"]full['"]/g) ?? []).length, 0)
  assert.deepEqual(SOURCES.flatMap(source => source.match(/breakdown\s*:\s*[^\s,}]+/g) ?? []), ["breakdown: 'summary'"])
  // Asked by one function, which keeps the answer; that is called at a start and at a measure, each behind the option.
  assert.deepEqual([...REGISTER.matchAll(/\baskUsage\b(\([^)]*\))?/g)].map(m => m[0]), ['askUsage($: EngineInterface)', 'askUsage($)'])
  // That one call is the keeping's, in whichever file either lives.
  const keeping = REGISTER.slice(REGISTER.indexOf('\nfunction keepUsage('), REGISTER.indexOf('\n}\n', REGISTER.indexOf('\nfunction keepUsage(')))
  assert.match(keeping, /^\nfunction keepUsage\(\$: EngineInterface, isTurn: boolean\): Promise<void> \{\n  const run = usageQueue\.then\(async \(\) => \{\n    try \{\n      const told = await inTime\(\$, askUsage\(\$\)\)\n/)
  assert.deepEqual([...REGISTER.matchAll(/^.*\bkeepUsage\(\$,.*$/gm)].map(m => m[0].trim()), [
    'if (limits.usage) await keepUsage($, false)',
    "if (limits.usage && (moved.includes('context') || moved.includes('rateLimits'))) await keepUsage($, moved.includes('context'))",
  ])
  const started = REGISTER.slice(REGISTER.indexOf("  on('session.start', async ($, e, next) => {\n"))
  // The start's tail: the look fold's kept presses read, a failure taken, inside the hold every /skyggn off
  // and on waits for, which is let go when that read ends, whatever the registrations threw; then the
  // figures once the hold is let go (the read's end, or the wait's bound), so a thread kept off is off
  // before anything is asked; then, once the read itself is done, the backdrop put back, last of all; for
  // every start, whoever is at the prompt or none.
  const startBody = started.slice(0, started.indexOf('\n  })\n'))
  assert.match(startBody, /\n(?: {6}\/\/[^\n]*\n)* {6}picked = loadPicks\(\$\)\.catch\(\(\) => \{\n(?: {8}\/\/[^\n]*\n)* {6}\}\)\n {4}\} finally \{\n {6}void picked\.finally\(picksDone\)\n {4}\}\n(?: {4}\/\/[^\n]*\n)* {4}await picksRead\(\)\n {4}if \(limits\.usage\) await keepUsage\(\$, false\)\n(?: {4}\/\/[^\n]*\n)* {4}await picked\n {4}await restore\(\$\)\n\n {4}return next\(e\)$/)
  assert.match(startBody, /\n {4}const picksDone = holdTurns\(\$\)\n {4}let picked: Promise<void> = Promise\.resolve\(\)\n {4}try \{\n/)
  assert.deepEqual(linesNaming(startBody, /\bpicked\b/), ['let picked: Promise<void> = Promise.resolve()', 'picked = loadPicks($).catch(() => {', 'void picked.finally(picksDone)', 'await picked'])
  // The hold is taken before the commands are registered, so no /skyggn can come first.
  assert.ok(startBody.indexOf('const picksDone = holdTurns($)') > 0)
  assert.ok(startBody.indexOf('const picksDone = holdTurns($)') < startBody.indexOf("$.command.register({ name: 'skyggn',"))
  // The hold: let go by whichever comes first, the start's call at the read's end or its bound on the clock,
  // a few seconds, so a store that never answers holds no command past it; each cancels the other.
  const acts = fileOf('acts.ts')
  assert.match(fileOf('picks.ts'), /\nconst PICKS_WAIT_MS = 3000\n/)
  assert.deepEqual(filesWith(/\bPICKS_WAIT_MS\s*=(?!=)/g, true), { 'hooks/picks.ts': 1 })
  assert.deepEqual(codeOf(fnOf(acts, 'function holdTurns(')), [
    'function holdTurns($: EngineInterface): () => void {',
    'let done = () => {}',
    'picksAt = new Promise<void>(resolve => {',
    'done = resolve',
    '})',
    'const bound = $.clock.every(PICKS_WAIT_MS, () => {',
    'bound.cancel()',
    'done()',
    '})',
    'return () => {',
    'bound.cancel()',
    'done()',
    '}',
    '}',
  ])
  // /skyggn: the help and a word it does not take answer before the wait; everything else after it.
  const skyggn = REGISTER.slice(REGISTER.indexOf("on('command.run', { command: 'skyggn' }"), REGISTER.indexOf("on('command.run', { command: 'skyggn-clear' }"))
  assert.equal((skyggn.match(/\bpicksRead\(\)/g) ?? []).length, 1)
  const waited = skyggn.indexOf('await picksRead()')
  assert.ok(skyggn.indexOf("if (arg === 'help')") < waited)
  assert.ok(skyggn.indexOf("if (arg !== '' && arg !== 'off' && arg !== 'on')") < waited)
  assert.ok(waited < skyggn.indexOf("if (arg === 'off')"))
  assert.ok(waited < skyggn.indexOf('turnSkyggn('))
  assert.match(fileOf('pane.tsx'), /\bisInteractive\b/)
  assert.doesNotMatch(startBody, /\bisInteractive\b/)
  const measured = REGISTER.slice(REGISTER.indexOf("  on('session.measure', async ($, e, next) => {\n"))
  assert.match(measured.slice(0, measured.indexOf('\n  })\n')), /keepUsage\(\$, moved\.includes\('context'\)\)\n    return measured$/)
  // The option is read once, at load: on unless it is false.
  assert.deepEqual([...REGISTER.matchAll(/^.*\boptions\.usage\b.*$/gm)].map(m => m[0].trim()), ['usage: options.usage !== false,'])
  assert.match(REGISTER, /let limits = \{[^\n]*\busage: true, reports: false \}/)
})

// Each Svg element written in a file, from `<Svg` to its own `/>`.
const svgsOf = text => [...text.matchAll(/<Svg\b[\s\S]*?\/>/g)].map(m => m[0])

test('the band\'s strip is an image: band.tsx draws its one Svg with no isInteractive; the pane\'s floor and hover layer are its two frames on Desktop, the picture between them an image', () => {
  const band = svgsOf(fileOf('band.tsx'))
  assert.equal(band.length, 1)
  assert.match(band[0], /alt=\{STRIP_ALT\}/)
  assert.deepEqual(codeOf(fileOf('band.tsx')).filter(line => /\bisInteractive\b/.test(line)), [])
  // The pane's Svgs in the order written, each by its alt and whether it is a frame: Desktop's
  // floor, picture and hover layer, then the phone's and the editor's one joined picture.
  assert.deepEqual(svgsOf(fileOf('pane.tsx')).map(svg => [svg.match(/alt=\{(\w+)\}/)?.[1], /\bisInteractive\b/.test(svg)]), [
    ['FLOOR_ALT', true],
    ['HOLOGRAM_ALT', false],
    ['HOVER_ALT', true],
    ['HOLOGRAM_ALT', true],
  ])
})

test('the figures stay in the session: none is in a record skyggn sends, and none is logged', () => {
  // The pure part of the sending names nothing of them.
  assert.doesNotMatch(EXPORT, /usage|rateLimit|percentUsed|resetsAt|breakdown|measure|window|history|context|\bctx\b/i)
  // The figures are read where they are cleaned and where they are kept, never by a drawing; what
  // is drawn of them where it is written, by the band and by the pane. Neither by the sending.
  assert.deepEqual([...REGISTER.matchAll(/^.*\bread\(\$, usage\).*$/gm)].map(m => m[0].trim()), [
    'const before = tidyUsage(await read($, usage))',
    'const heldUsage = await read($, usage)',
  ])
  assert.deepEqual([...REGISTER.matchAll(/^.*\bread\(\$, usageShown\).*$/gm)].map(m => m[0].trim()), [
    'const held = await read($, usageShown)',
    'const shown = limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN',
    'const figures = limits.usage && !isDemo ? shownCell(await read($, usageShown), look) : undefined',
    'for (const line of shownLines(await read($, usageShown), shownAt, look)) {',
    "const told = toldOf(limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN, shownAt, isDemo ? 'demo' : limits.usage ? undefined : 'usage')",
  ])
  // What the extra labels write beyond the foot is read where it is written, and by the Backdrop alone, only while a
  // label it draws needs it.
  assert.deepEqual([...REGISTER.matchAll(/^.*\bread\(\$, usageExtra\).*$/gm)].map(m => m[0].trim()), [
    'const heldExtra = await read($, usageExtra)',
    'const extra = limits.usage && !isDemo && needsExtra(scene, picks) ? await read($, usageExtra) : NO_EXTRA',
  ])
  // The cleaning reads them only with `usage` on.
  assert.match(REGISTER, /\n  if \(limits\.usage\) \{\n    const heldUsage = await read\(\$, usage\)\n/)
  // The sending is sendRecords and answered, the last of records.ts, and the outbox's own file,
  // records.ts, whole.
  const records = SOURCES[FILES.indexOf('hooks/records.ts')]
  assert.ok(records.includes('async function sendRecords('))
  const sending = records.slice(records.indexOf('async function sendRecords('))
  assert.ok(sending.indexOf('async function answered(') > 1000)
  for (const part of [sending, records]) assert.doesNotMatch(part, /\busage\b|usageShown|usageFrom|usageCell|usageLines|shownCell|shownLines/)
  // Nor what the backdrop draws or the store keeps: seen in the files read as one, in neither of these.
  const backdropOrKept = /\b(?:dataOfShown|pickIdea|setAgain|turnOff|canBackdrop|ideaShown|loadPicks|keepPicks|tidyPicks|loadDefault|keepDefault|heldDefault|LOOK_DEFAULT|PICKS)\b|\brestore\(|\$\s*\.\s*store\b/
  assert.equal(new Set(REGISTER.match(new RegExp(backdropOrKept.source, 'g'))).size, 16)
  for (const part of [sending, records]) assert.doesNotMatch(part, backdropOrKept)
  // Nothing is logged anywhere: no log call, no console.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*ui\s*\.\s*log\b|\bconsole\s*\./g) ?? []).length, 0)
})

test('the theme is named twice, both in backdrop.tsx: a set of the scene alone, and a clear that takes nothing', () => {
  // Named by a dot alone (`$` by a key is pinned to the one tool above), and never taken out of `$`.
  assert.deepEqual(filesWith(/\$\s*\.\s*theme\b/g), { 'hooks/backdrop.tsx': 2 })
  assert.deepEqual(SOURCES.flatMap(source => source.match(/\{[^{}]*\btheme\b[^{}]*\}\s*=\s*\$(?![\w$])/g) ?? []), [])
  assert.deepEqual(SOURCES.flatMap(source => linesNaming(source, /\$\s*\.\s*theme\b/)), ['await $.theme!.set({ backdrop: { scene: idea } })', 'await inTime($, $.theme!.clear())'])
})

test('the theme is cleared only while a set of skyggn\'s stands, at a press of off, when skyggn is turned off in this thread, when a reset loads picks kept off and when a pick\'s set answers while it is off; and the fold says the engine has none only after a set threw a TypeError', () => {
  const backdrop = fileOf('backdrop.tsx')
  // The three flags live in backdrop.tsx's code alone, and are set on these lines only.
  assert.deepEqual(filesWith(/\b(?:hasNoTheme|isOursDrawn)\b/g, true), { 'hooks/backdrop.tsx': 11 })
  assert.deepEqual(filesWith(/\bpicking\b/g, true), { 'hooks/backdrop.tsx': 4 })
  assert.deepEqual(linesNaming(backdrop, /\b(?:hasNoTheme|isOursDrawn|picking)\s*(?:[-+]=|=(?!=))/), [
    'let hasNoTheme = false',
    'let isOursDrawn = false',
    'let picking = 0',
    'if (!again) picking += 1',
    'isOursDrawn = true',
    'if (error instanceof TypeError) hasNoTheme = true',
    'if (!again) picking -= 1',
    'isOursDrawn = false',
    'isOursDrawn = false',
  ])
  // A set: the flag only once a pick's set resolved, never for a set again, and a pick's set that answers
  // while the thread is off cleared at once; the picks in flight counted; the line in place of the menu only
  // for a missing noun.
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function pickIdea(')), [
    'async function pickIdea($: Themed, idea: Idea, again = false): Promise<boolean> {',
    'if (!again) picking += 1',
    'try {',
    'await $.theme!.set({ backdrop: { scene: idea } })',
    'if (!again) {',
    'isOursDrawn = true',
    'isOwed = false',
    'if (isHidden) await turnOff($)',
    '}',
    'return true',
    '} catch (error) {',
    'if (error instanceof TypeError) hasNoTheme = true',
    'return false',
    '} finally {',
    'if (!again) picking -= 1',
    '}',
    '}',
  ])
  // A clear: nothing unless an idea of skyggn's stands, and none stands from the moment it is sent.
  // One sent while the thread is off is owed back at on.
  // It says whether it sent the clear, which the off reply names.
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function turnOff(')), ['async function turnOff($: Themed): Promise<boolean> {', 'if (!isOursDrawn) return false', 'isOursDrawn = false', 'if (isHidden) isOwed = true', 'try {', 'await inTime($, $.theme!.clear())', '} catch {', '}', 'return true', '}'])
  // Another plugin's Backdrop asked for: its theme stands, so skyggn's does not, and none is owed; the hook's first lines.
  const drawn = hooksIn(backdrop).filter(hook => hook.event === 'ui.render')
  assert.equal(drawn.length, 1)
  assert.deepEqual(codeOf(drawn[0].body).slice(0, 4), ['if (e.props.plugin !== OURS) {', 'isOursDrawn = false', 'isOwed = false', '}'])
  assert.deepEqual(codeOf(fnOf(backdrop, 'function canBackdrop(')), ['function canBackdrop(): boolean {', 'return !hasNoTheme', '}'])
  assert.deepEqual(codeOf(fnOf(backdrop, 'function ideaShown(')), ["function ideaShown(picked: Idea | 'off'): Idea | 'off' {", "return isOursDrawn ? picked : 'off'", '}'])
  // What the off reply reads to name the backdrop: whether that off's own clear was sent (turnSkyggn's word).
  assert.deepEqual(linesNaming(REGISTER, /\boffSaid\b/), [
    'const offSaid = (isBackdrop: boolean, isSending: boolean) =>',
    "return { text: turned ? offSaid(turned === 'cleared', outbox !== undefined && !outbox.redirected) : ALREADY_OFF }",
  ])
  // The put-back: an idea's set, never a clear, then a redraw; a start with no idea to put back asks nothing.
  // The thread's off is in the module's memory too, set by turnSkyggn, whatever turns skyggn off or on
  // (/skyggn off and on and alone, the fold's turn off here, the pane's turn on, a demo and the walkthrough), and
  // by pickedUp from the picks a reset loaded again; read by a pick's set and by a clear, which then owes the idea back.
  assert.deepEqual(linesNaming(backdrop, /\bisHidden\b/), ['let isHidden = false', 'isHidden = hidden', 'if (isHidden) await turnOff($)', 'if (isHidden) isOwed = true'])
  assert.deepEqual(codeOf(fnOf(backdrop, 'function markHidden(')), ['function markHidden(hidden: boolean): void {', 'isHidden = hidden', '}'])
  assert.deepEqual(linesNaming(REGISTER, /\bmarkHidden\(/), ['function markHidden(hidden: boolean): void {', 'markHidden(!on)', 'markHidden(picks.off === true)'])
  // A reset that loads picks kept off clears an idea of skyggn's that stands, as off does, and owes it to on.
  // One whose picks draw no idea clears one of skyggn's that stands, as a press of backdrop off does, with nothing owed.
  assert.deepEqual(codeOf(fnOf(fileOf('acts.ts'), 'async function pickedUp(')), ['async function pickedUp($: EngineInterface, picks: Chosen): Promise<void> {', 'markHidden(picks.off === true)', 'const turns = carriedTurns()', 'if (picks.off === true || !isIdea((await drawnLook($)).backdrop)) {', 'if ((await turnOff($)) && picks.off === true) offCleared = turns', '}', 'await restoreAgain($)', "$.ui.invalidate('ui.render')", '}'])
  assert.deepEqual(linesNaming(fnOf(fileOf('acts.ts'), 'async function turnSkyggn('), /\bmarkHidden\(/), ['markHidden(!on)'])
  // Off in this thread, skyggn's Backdrop passes its scene on before it reads anything else of it.
  assert.deepEqual(codeOf(drawn[0].body).slice(4, 6), ["if (e.surface !== 'desktop' || e.props.plugin !== OURS) return next(e)", 'if (await isOff($)) return next(e)'])
  // The put-back: nothing in a thread kept off, which on then owes; at on, only what is owed: a clear made
  // while off, or a start kept off, and nothing once the idea is set again or another plugin's Backdrop was asked
  // for. Nothing else owes it, so on sets nothing over another plugin's theme.
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function restore(')), ['async function restore($: EngineInterface): Promise<void> {', 'if (await isOff($)) {', 'isOwed = true', 'return', '}', 'const { backdrop } = await drawnLook($)', 'if (!isIdea(backdrop)) return', "const setting = pickIdea($, backdrop).then(() => $.ui.invalidate('ui.render'))", 'try {', 'await inTime($, setting)', '} catch {', '}', '}'])
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function putBack(')), ['async function putBack($: EngineInterface): Promise<void> {', 'if (!isOwed) return', 'await restore($)', '}'])
  // After a reset, the put-back only where an idea of skyggn's stood before it or one is owed: nothing over another
  // plugin's theme.
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function restoreAgain(')), ['async function restoreAgain($: EngineInterface): Promise<void> {', 'if (isOursDrawn || isOwed) await restore($)', '}'])
  assert.deepEqual(linesNaming(REGISTER, /\brestoreAgain\b/), ['async function restoreAgain($: EngineInterface): Promise<void> {', 'await restoreAgain($)'])
  assert.deepEqual(filesWith(/\bisOwed\b/g, true), { 'hooks/backdrop.tsx': 7 })
  // Nothing is owed once a pick's set has answered: a refused set leaves what was owed, at a start, a reset and on.
  assert.deepEqual(linesNaming(backdrop, /\bisOwed\b/), ['let isOwed = false', 'isOwed = false', 'if (isHidden) isOwed = true', 'isOwed = true', 'if (!isOwed) return', 'if (isOursDrawn || isOwed) await restore($)', 'isOwed = false'])
  // Its clear stands in two places alone, in any file: after a pick's set resolved, and where the engine asks for
  // another plugin's Backdrop.
  const owedCleared = FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => /\bisOwed\s*=\s*false\b/.test(bareOf(line)) && !/^let\b/.test(line)).map(line => `${file}: ${line}`))
  assert.deepEqual(owedCleared, ['hooks/backdrop.tsx: isOwed = false', 'hooks/backdrop.tsx: isOwed = false'])
  const picked = codeOf(fnOf(backdrop, 'async function pickIdea('))
  assert.ok(picked.indexOf('isOwed = false') > picked.indexOf('await $.theme!.set({ backdrop: { scene: idea } })'))
  assert.deepEqual(codeOf(drawn[0].body).filter(line => /\bisOwed\b/.test(line)), ['isOwed = false'])
  // The set again: only while an idea of skyggn's stands and no pick's set is in flight, a palette press only with
  // colors at palette, a dot only when it moved a hue the drawing is in, and no flag set.
  assert.deepEqual(codeOf(fnOf(backdrop, 'async function setAgain(')), [
    "async function setAgain($: Themed, press: 'colors' | 'palette' | 'hue', moved: readonly string[] = []): Promise<void> {",
    'const drawn = await drawnLook($)',
    'const { backdrop, colors } = drawn',
    "if (!isOursDrawn || picking > 0 || !isIdea(backdrop) || (press === 'palette' && colors !== 'palette')) return",
    "if (press === 'hue' && !moved.some(key => hueKeysOf(drawn).includes(key))) return",
    'await pickIdea($, backdrop, true)',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(backdrop, 'function hueKeysOf(')), [
    'function hueKeysOf(drawn: InForce): string[] {',
    "if (drawn.colors === 'custom') return ['context', 'week']",
    "return drawn.colors === 'palette' && drawn.palette === 'custom' ? ['paneAccent', 'paneUsage'] : []",
    '}',
  ])
})

test('the theme is set only by a press of an idea in the fold, by a press of colors, of the palette while colors is palette or of a dot that moved a hue the drawing is in, and by the put-back the start calls, a turn on calls where it is owed and a reset\'s load calls, once; cleared only by a press of exactly off, by a turn off (/skyggn off or the fold\'s turn off here), by a reset\'s load of picks kept off and by a pick\'s set that answers while off; and a refused pick writes nothing', () => {
  assert.deepEqual(linesNaming(REGISTER, /\bpickIdea\b/), ['async function pickIdea($: Themed, idea: Idea, again = false): Promise<boolean> {', "const setting = pickIdea($, backdrop).then(() => $.ui.invalidate('ui.render'))", 'await pickIdea($, backdrop, true)', 'else if (!isIdea(scene) || !(await pickIdea($, scene))) {'])
  // The set again is made from the fold's three arms alone, each after its pick is written.
  assert.deepEqual(linesNaming(REGISTER, /\bsetAgain\b/), [
    "async function setAgain($: Themed, press: 'colors' | 'palette' | 'hue', moved: readonly string[] = []): Promise<void> {",
    "await setAgain($, 'palette')",
    "await setAgain($, 'colors')",
    "await setAgain($, 'hue', Object.keys(moved))",
  ])
  assert.deepEqual(linesNaming(REGISTER, /\bturnOff\b/), ['if (isHidden) await turnOff($)', 'async function turnOff($: Themed): Promise<boolean> {', "if (scene === 'off') await turnOff($)", "if ((await turnOff($)) || clearedFor(turn)) turned = 'cleared'", 'if ((await turnOff($)) && picks.off === true) offCleared = turns'])
  // backdrop.tsx's header names those four roads to a clear: a press of off, a turn off, a reset's load and a pick's set in flight.
  const backdropHead = fileOf('backdrop.tsx').slice(0, fileOf('backdrop.tsx').indexOf('\nimport ')).replace(/\n\/\/ /g, ' ')
  assert.match(backdropHead, /; cleared only on a press of off, wherever skyggn is turned off \(\/skyggn off, the look fold's turn off here\), or after a reset whose picks are kept off or draw no idea \(`pickedUp` in acts\.ts\), while an idea of skyggn's stands \(a pick's set in flight then is cleared when it answers\)\. /)
  assert.deepEqual(linesNaming(REGISTER, /\brestore\b/), ['async function restore($: EngineInterface): Promise<void> {', 'await restore($)', 'if (isOursDrawn || isOwed) await restore($)', 'await restore($)'])
  assert.deepEqual(linesNaming(REGISTER, /\bputBack\b/), ['async function putBack($: EngineInterface): Promise<void> {', 'if (on) await putBack($)'])
  // /skyggn off and on, in one function: off clears after its write, on puts back what is owed after its keeping.
  assert.deepEqual(codeOf(fnOf(fileOf('acts.ts'), 'async function turnSkyggn(')), [
    "async function turnSkyggn($: EngineInterface, on: boolean): Promise<'' | 'turned' | 'cleared'> {",
    'const turn = turnTyped(on)',
    'await picksAt',
    'if (await resetSeen($)) {',
    'const loading = (async () => {',
    'await followed()',
    'if (!(await resetSeen($))) return',
    'const picks = await keepAtMove($)',
    'if (picks) await pickedUp($, picks)',
    '})()',
    'await within($, loading.catch(() => {}))',
    '}',
    'noteTurn()',
    'const found = tidyChosen(await read($, chosen)).off === true',
    'const was = isCarried(turn) ? turn.wasOff : found',
    "if (was === !on) return ''",
    'const id = askTurnId($)',
    'markHidden(!on)',
    "let turned: 'turned' | 'cleared' = 'turned'",
    'if (on) {',
    'await update($, chosen, c => {',
    'const { off: _, ...rest } = tidyChosen(c)',
    'return rest',
    '})',
    '} else {',
    'await update($, chosen, c => ({ ...tidyChosen(c), off: true }))',
    "if ((await turnOff($)) || clearedFor(turn)) turned = 'cleared'",
    '}',
    'await keepPicks($, id)',
    'if (on) await putBack($)',
    "$.ui.invalidate('ui.render')",
    'return turned',
    '}',
  ])
  // Called from /skyggn's own words, the look fold's turn off here, the pane's turn on, and the demo and the
  // walkthrough that turn skyggn on: no other hook, and no tool's.
  const turns = MOVED.flatMap(file => linesNaming(SOURCES[FILES.indexOf(file)], /\bturnSkyggn\(/).filter(line => !line.startsWith('async function')).map(line => `${file}: ${line}`))
  assert.deepEqual(turns, [
    'hooks/acts.ts: await turnSkyggn($, false)',
    'hooks/walk.ts: const wasOff = await turnSkyggn($, true)',
    "hooks/walk.ts: const said = (await turnSkyggn($, true)) ? ON_AGAIN : ''",
    'hooks/pane.tsx: <Button key="skyggn-on" label="turn on" onPress={() => turnSkyggn($, true)} />',
    'hooks/register.tsx: const turned = await turnSkyggn($, false)',
    'hooks/register.tsx: if (arg === \'on\') return { text: (await turnSkyggn($, true)) ? ON_AGAIN : ALREADY_ON }',
    'hooks/register.tsx: const wasOff = await turnSkyggn($, true)',
  ])
  assert.deepEqual(armsOf(fnOf(fileOf('acts.ts'), 'async function perform('))['turn-off'], ['await turnSkyggn($, false)', 'return'])
  // The hooks whose own body calls it: the three commands, and the pane's drawing for its turn on; the fold's
  // turn off here reaches it through perform, a press.
  const hooked = MOVED.flatMap(file => [...SOURCES[FILES.indexOf(file)].matchAll(/^( *)on\(('[\w.]+'(?:, \{[^}]*\})?)[^\n]*\n([\s\S]*?)\n\1\}\)/gm)].filter(m => /\bturnSkyggn\(/.test(m[3])).map(m => `${file}: ${m[2]}`))
  assert.deepEqual(hooked, [
    "hooks/walk.ts: 'command.run', { command: 'skyggn-demo' }",
    "hooks/walk.ts: 'command.run', { command: 'skyggn-walkthrough' }",
    "hooks/pane.tsx: 'ui.render', { component: 'Pane', requestId: PANE }",
    "hooks/register.tsx: 'command.run', { command: 'skyggn' }",
  ])
  // The press's two lines are perform's arm for the backdrop: the clear for off alone, a value
  // neither off nor an idea redrawn and dropped, an idea written and kept only once its set resolved.
  const arms = armsOf(fnOf(fileOf('acts.ts'), 'async function perform('))
  assert.ok(Object.keys(arms).length > 10)
  assert.deepEqual(arms.backdrop, [
    'const scene = act.scene',
    "if (scene === 'off') await turnOff($)",
    'else if (!isIdea(scene) || !(await pickIdea($, scene))) {',
    "$.ui.invalidate('ui.render')",
    'return',
    '}',
    'const { id } = await pressed($, c => ({ ...tidyChosen(c), backdrop: scene }))',
    'await keepPicks($, id)',
    'return',
  ])
  assert.deepEqual(arms.palette, ['const { id } = await pressed($, c => ({ ...tidyChosen(c), palette: paneColorsOf(act.value) }))', "await setAgain($, 'palette')", 'await keepPicks($, id)', 'return'])
  assert.deepEqual(arms.colors, ['const { id } = await pressed($, c => ({ ...tidyChosen(c), colors: backdropColorsOf(act.value) }))', "await setAgain($, 'colors')", 'await keepPicks($, id)', 'return'])
  assert.deepEqual(arms['band-colors'], ['const { id } = await pressed($, c => ({ ...tidyChosen(c), bandColors: bandColorsOf(act.value) }))', 'await keepPicks($, id)', 'return'])
  assert.deepEqual(arms.hue, [
    'const moved = huesMoved(await drawnLook($), act.key, act.value)',
    'const { id } = await pressed($, c => ({ ...tidyChosen(c), ...moved }))',
    "await setAgain($, 'hue', Object.keys(moved))",
    'await keepPicks($, id)',
    'return',
  ])
  assert.deepEqual(arms.extra, [
    'const { extras } = await drawnLook($)',
    'const { id } = await pressed($, c => ({ ...tidyChosen(c), extras: extrasTurned(extrasOf(tidyChosen(c).extras) ?? extras, act.word) }))',
    'await keepPicks($, id)',
    'return',
  ])
  // The put-back is the start's.
  const started = hooksIn(fileOf('register.tsx')).filter(hook => hook.event === 'session.start')
  assert.equal(started.length, 1)
  assert.deepEqual(linesNaming(started[0].body, /\brestore\b/), ['await restore($)'])
})

test('no hook body clears the theme or calls it: the put-back at a start sets, through restore', () => {
  const hooks = MOVED.flatMap(file => hooksIn(SOURCES[FILES.indexOf(file)]).map(hook => ({ file, ...hook })))
  // Every hook is read, and a call in a body is seen there.
  assert.equal(hooks.length, (REGISTER.match(/^ *on\('/gm) ?? []).length)
  assert.equal(hooks.length, lines('tests/allowed-hooks.txt').length)
  assert.ok(hooks.some(hook => hook.file === 'hooks/backdrop.tsx' && callsIn(hook.body).includes('ui.resolve')))
  assert.ok(hooks.some(hook => hook.event === 'session.start' && hook.body.includes('await restore($)')))
  assert.deepEqual(hooks.filter(hook => /\bturnOff\b|\$\s*\.\s*theme\b/.test(codeOf(hook.body).join('\n'))).map(hook => `${hook.file}: ${hook.event}`), [])
})

test('a redraw is asked in nine places: after the put-back that tried a set, after a press of the backdrop that wrote nothing, when the default held changes, when skyggn is turned off or on, and once a reset\'s picks are loaded again, beside the four that were there', () => {
  // The four in the backdrop's code, turnSkyggn and pickedUp are on their pinned lines: restore's last, the arm's,
  // turnSkyggn's last before it says it changed something (all above), and pickedUp's last.
  assert.deepEqual(filesWith(/\binvalidate\b/g, true), { 'hooks/acts.ts': 3, 'hooks/backdrop.tsx': 1, 'hooks/band.tsx': 1, 'hooks/pane.tsx': 1, 'hooks/picks.ts': 1, 'hooks/register.tsx': 2 })
  // The default's: only when what is held changed, whether a start read it or a press wrote it.
  assert.deepEqual(codeOf(fnOf(fileOf('picks.ts'), 'function hold(')), [
    'function hold($: EngineInterface, value: DefaultLook): void {',
    'const isChanged = JSON.stringify(value) !== JSON.stringify(held)',
    'held = value',
    "if (isChanged) $.ui.invalidate('ui.render')",
    '}',
  ])
  assert.deepEqual(linesNaming(fileOf('picks.ts'), /\bhold\(/), ['function hold($: EngineInterface, value: DefaultLook): void {', 'hold($, value)', 'hold($, after(written))'])
  assert.deepEqual(linesNaming(fileOf('backdrop.tsx'), /\binvalidate\b/), ["const setting = pickIdea($, backdrop).then(() => $.ui.invalidate('ui.render'))"])
  assert.deepEqual(linesNaming(fileOf('acts.ts'), /\binvalidate\b/), ["$.ui.invalidate('ui.render')", "$.ui.invalidate('ui.render')", "$.ui.invalidate('ui.render')"])
  assert.deepEqual(linesNaming(fnOf(fileOf('acts.ts'), 'async function turnSkyggn('), /\binvalidate\b/), ["$.ui.invalidate('ui.render')"])
  assert.deepEqual(codeOf(fnOf(fileOf('acts.ts'), 'async function pickedUp(')).at(-2), "$.ui.invalidate('ui.render')")
})

test('register calls the areas\' helpers in the order walkHooks, bandHooks, paneHooks, backdropHooks, and registers nothing after the Backdrop hook', () => {
  const body = codeOf(fnOf(fileOf('register.tsx'), 'export const register: Register = ('))
  const HELPERS = ['walkHooks', 'bandHooks', 'paneHooks', 'backdropHooks']
  assert.deepEqual(body.filter(line => /\b\w+Hooks\b/.test(line)), HELPERS.map(name => `${name}(on)`))
  assert.deepEqual(body.slice(-2), ['backdropHooks(on)', '}'])
  // Each is called there alone.
  for (const name of HELPERS) assert.deepEqual(linesNaming(REGISTER, new RegExp(`\\b${name}\\b`)).filter(line => !line.startsWith('export function') && !line.startsWith('function')), [`${name}(on)`], name)
})

test('the backdrop draws only one of the ideas, the one the thread\'s picks name', () => {
  // Outside the look, an idea is drawn in one place.
  assert.deepEqual(Object.keys(filesWith(/\bdrawIdea\(/g, true)).filter(file => !file.startsWith('hooks/look/')), ['hooks/backdrop.tsx'])
  assert.equal(filesWith(/\bdrawIdea\(/g, true)['hooks/backdrop.tsx'], 1)
  // There, after the line that passes on anything else, and with the scene and the picks not set again after it.
  const code = codeOf(hooksIn(fileOf('backdrop.tsx')).find(hook => hook.event === 'ui.render').body)
  const guard = code.indexOf('if (!isIdea(scene) || picks.backdrop !== scene) return next(e)')
  assert.ok(guard > 0)
  assert.ok(code.findIndex(line => line.includes('drawIdea(')) > guard)
  assert.deepEqual(code.flatMap((line, i) => (/\b(?:scene|picks)\s*=(?!=)/.test(line) ? [i < guard] : [])), [true, true])
})

// A fold act written in a file: `do` as a key, bare or quoted, then a fold act's name in any quote, with any spacing.
const FOLD_ACT = /(?<![\w$])(['"]?)do\1\s*:\s*(['"`])(?:switch|palette|backdrop|labels|copies|colors|band-colors|hue|make-default|forget-default|open-button|extra)\2/g

test('no run of the tour, the eye checks or the walkthrough presses in the look fold: a pick there is the person\'s alone, and pane.tsx writes the fold\'s 18 acts, its rows\' own', async () => {
  const { STEPS, TOUR, eyeChecks, uiAct } = await import('../../mod/hooks/scenarios.ts')
  const FOLD = ['switch', 'palette', 'backdrop', 'labels', 'copies', 'colors', 'band-colors', 'hue', 'make-default', 'forget-default', 'open-button', 'extra']
  const runs = [...TOUR, ...eyeChecks('desktop'), ...eyeChecks('terminal'), ...STEPS].flatMap(stop => stop.run ?? [])
  assert.ok(runs.length > 20)
  assert.deepEqual(runs.filter(act => FOLD.includes(act.do)), [])
  assert.deepEqual([{ do: 'backdrop', scene: 'rivers' }, { do: 'labels', place: 'top' }, { do: 'copies', value: '2' }, { do: 'colors', value: 'palette' }, { do: 'band-colors', value: 'ember' }, { do: 'hue', key: 'context', value: 'rose' }, { do: 'make-default', keys: ['palette'] }, { do: 'forget-default' }, { do: 'open-button', on: false }, { do: 'extra', word: 'tokens' }].map(uiAct), [
    { select: 'look-idea', value: 'rivers' },
    { select: 'look-labels', value: 'top' },
    { select: 'look-copies-pick', value: '2' },
    { select: 'look-tint-pick', value: 'palette' },
    { select: 'look-band-palette', value: 'ember' },
    { press: 'look-hue-context-rose' },
    { press: 'look-default-make-press' },
    { press: 'look-default-forget-press' },
    { press: 'look-open-button-off' },
    { press: 'look-extra-tokens' },
  ])
  // In the files read as one, a press in the fold is made only by the fold's own rows.
  assert.deepEqual(Object.fromEntries(Object.entries(filesWith(FOLD_ACT, true)).filter(([file]) => MOVED.includes(file))), { 'hooks/pane.tsx': 18 })
})

test('the count of fold acts reads each way one can be written, and passes over what is no fold act', () => {
  const count = text => (text.match(FOLD_ACT) ?? []).length
  for (const act of ["{ do: 'backdrop', scene: 'rivers' }", '{ do: "backdrop", scene: x }', '{ do:`palette`, value }', "{ 'do' : 'labels' }", '{ "do":"copies", value: v }', "{do:'switch', what}", "{ do :\t'switch' }", '{ do: "colors", value }', "{ do: 'band-colors', value }", '{ do: "hue", key, value: hue }', "{ do: 'make-default', keys }", '{ do: "forget-default" }', "{ do: 'open-button', on: to }", "{ do: 'extra', word }"]) assert.equal(count(act), 1, act)
  for (const plain of ["{ do: 'open', id: LOOK_FOLD }", "{ undo: 'backdrop' }", "{ todo: \"palette\" }", "{ scene: 'backdrop' }", "const word = 'do backdrop'", "{ do: 'backdrops' }", "{ do: 'demo', scenario: 'copies' }", "{ 'do\": 'labels' }", "{ do: 'color' }", "{ id: 'eyes-colors' }", "{ todo: 'hue' }", "{ do: 'hues' }", "{ do: 'band-color' }", "{ id: 'eyes-backdrop-colors' }", "{ do: 'extras' }", "{ id: 'eyes-backdrop-extras' }"]) assert.equal(count(plain), 0, plain)
})

test('the backdrop and the keeping make only their own calls: the theme, a redraw and a drawing, and the store and the clock its bound runs by', () => {
  assert.deepEqual(callsIn(fileOf('backdrop.tsx')), ['theme.set', 'theme.clear', 'ui.invalidate', 'ui.resolve'])
  assert.deepEqual(callsIn(fileOf('picks.ts')), ['clock.every', 'ui.invalidate', 'store.get', 'store.get', 'store.get', 'clock.every', 'store.set', 'store.get', 'store.get', 'store.set'])
  assert.ok(callsIn(fileOf('records.ts')).includes('http.fetch'))
  // Neither gives `$` a second name or takes it apart.
  for (const name of ['backdrop.tsx', 'picks.ts']) assert.deepEqual(codeOf(fileOf(name)).join('\n').match(/=\s*\$(?![\w$.])/g) ?? [], [], name)
})

// Each wait on the engine's store, the session's id, the theme or an http fetch that a text makes and a bound does
// not hold: every `store`, `askId`, `theme` or `fetch` of its code that is not written whole as one of the bounded
// forms below (`inTime` in picks.ts, `answerBy` in records.ts), and is not on a line the exceptions name. An
// import or an export names askId and reaches nothing, and so does askId's own head; a comment is no reach.
const BOUNDED = {
  store: [/(?:inTime\(\$, |lateWrite\(\$, (?:PICKS|LOOK_DEFAULT), )\$\.$/, /^store\.(?:get|set)\(/],
  askId: [/(?:inTime|answerBy)\(\$, $/, /^askId\(\$\)(?:\)|, ID_WAIT_MS\))/],
  theme: [/inTime\(\$, \$\.$/, /^theme!\.clear\(\)\)/],
  fetch: [/answerBy\(\$, \$\.http\.$/, /^fetch\(/],
}
const NAMES_ALONE = [/^import \{[^}]*\baskId\b[^}]*\} from '\.\/records'$/, /^export \{[^}]*\} *$/, /^async function askId\(\$: EngineInterface\): Promise<string> \{$/]
const unboundedWaits = (text, allowed = []) => codeOf(text).map(line => line.replace(/\s\/\/.*$/, '')).filter(line => !NAMES_ALONE.some(name => name.test(line)) && !allowed.includes(line)).flatMap(line => [
  // A word in a string is no reach, and a field of the same name on a type is none; a key in brackets always is.
  ...[...bareOf(line).matchAll(/\b(?:store|askId|theme|fetch)\b/g)].filter(m => {
    if (m[0] === 'theme' && !nounReach('theme')(line)) return false
    const [before, after] = BOUNDED[m[0]]
    return !(before.test(bareOf(line).slice(0, m.index)) && after.test(bareOf(line).slice(m.index)))
  }),
  ...(line.match(/\[\s*['"`](?:store|theme|http|fetch)['"`]\s*\]/g) ?? []),
].map(() => line))
// The waits no bound holds, each by its function and why it holds no command's reply, reset, start, poller or sender.
const UNBOUNDED_BY_NAME = [
  { file: 'backdrop.tsx', fn: 'async function pickIdea(', line: 'await $.theme!.set({ backdrop: { scene: idea } })',
    why: 'a press of an idea or of its colors waits for its set, so the pick is written only once the idea is set, and a press holds none of them; its one other caller, restore, waits for it at most its bound' },
  { file: 'records.ts', fn: 'function sendPoints(', line: "$.http.fetch(out.points, { method: 'POST', headers: { 'content-type': 'application/json' }, body, redirect: 'manual' } as HttpInit)",
    why: 'never awaited: its answer is read for a redirect alone, and nothing waits on it' },
]

test('no wait on the store, the session\'s id, the theme or an http fetch anywhere in hooks/ holds a command\'s reply, a reset, a start, the poller or the sender past its bound: each goes through inTime or answerBy, but the waits named with why', () => {
  for (const { file, fn, line, why } of UNBOUNDED_BY_NAME) {
    assert.ok(codeOf(fnOf(fileOf(file), fn)).includes(line), `${file} ${fn}`)
    assert.ok(why.length > 0)
  }
  const allowed = UNBOUNDED_BY_NAME.map(({ line }) => line)
  assert.deepEqual(FILES.flatMap((file, i) => unboundedWaits(SOURCES[i], allowed).map(line => `${file}: ${line}`)), [])
  // Each exception stands once, in its own function.
  for (const line of allowed) assert.equal(FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(at => at === line)).length, 1, line)
  // Seen there first: the bounded forms, file by file.
  assert.deepEqual(filesWith(/\binTime\(\$, (?:\$\.store\.(?:get|set)\(|askId\(\$\)\)|\$\.theme!\.clear\(\)\))/g), { 'hooks/backdrop.tsx': 1, 'hooks/picks.ts': 11, 'hooks/register.tsx': 1 })
  // The store's two writes, each through lateWrite, which waits for it through inTime.
  assert.deepEqual(filesWith(/\blateWrite\(\$, (?:PICKS|LOOK_DEFAULT), \$\.store\.set\(/g), { 'hooks/picks.ts': 2 })
  assert.deepEqual(filesWith(/\banswerBy\(\$, (?:askId\(\$\), ID_WAIT_MS\)|\$\.http\.fetch\()/g), { 'hooks/records.ts': 2 })
  // The put-back's set is waited for through inTime too, and its answer read when it comes.
  assert.deepEqual(linesNaming(fileOf('backdrop.tsx'), /\binTime\b/), ["import { inTime } from './picks'", 'await inTime($, $.theme!.clear())', 'await inTime($, setting)'])
  // answerBy rejects at its bound, as inTime does.
  assert.deepEqual(codeOf(fnOf(fileOf('records.ts'), 'function answerBy<')).slice(1, 6), ['return new Promise<T>((resolve, reject) => {', 'const bound = $.clock.every(ms, () => {', 'bound.cancel()', "reject(new Error('no answer in time'))", '})'])
  // The same fault spelled other ways is seen; a bounded wait, a comment, a type's field and an import are not.
  for (const fault of ['const list = await $.store.get(PICKS)', 'await $ .store.set(PICKS, x)', 'const id = await askId($)', 'const ask = askId', "const s = $['store']", 'const { store } = $', 'await inTime($, $.store.get(K)); await $.store.set(K, v)',
    'await inTime($, Promise.resolve($.store.get(K)))', 'await inTime($, $.store.keys())', 'await inTime(other, askId($))', 'const id = await askId ($)', 'void $.store.set(PICKS, x)',
    'await $.theme!.clear()', 'await $.theme!.set({ backdrop: { scene: idea } })', "await inTime($, $.theme!.set({ backdrop: { scene: 'x' } }))", "await $['theme'].clear()", 'const answer = await $.http.fetch(url)', "$.http.fetch(out.url, { redirect: 'manual' }).then(f)",
    'await answerBy($, askId($), 99999)', 'const id = await answerBy(other, askId($), ID_WAIT_MS)', 'answerBy($, Promise.resolve($.http.fetch(url)), POST_WAIT_MS)', 'const f = $.http.fetch',
    'sessionId = (await askId($)) || out.sessionId']) assert.equal(unboundedWaits(fault).length, 1, fault)
  for (const plain of ['const id = await inTime($, askId($))', 'value = tidyDefault(await inTime($, $.store.get(LOOK_DEFAULT)))', 'await inTime($, $.store.set(PICKS, list)) // the store takes it', "// the store's read, $.store.get, and askId($)", "import { askId } from './records'", 'const others = othersOf(await inTime($, $.store.get(PICKS)), id)',
    'await inTime($, $.theme!.clear())', 'type Themed = EngineInterface & { theme?: Theme }', 'const sessionId = await answerBy($, askId($), ID_WAIT_MS)', "answerBy($, $.http.fetch(out.url, { method: 'POST', body, redirect: 'manual' }), POST_WAIT_MS)",
    "import { askId, askRoot, outboxTo, sendRecords } from './records'", 'export { askId, askRoot, namedFor }', 'async function askId($: EngineInterface): Promise<string> {', "const word = 'the theme.set call'"]) assert.deepEqual(unboundedWaits(plain), [], plain)
  // A name an exception holds counts only on that very line: the same call elsewhere is a fault.
  assert.equal(unboundedWaits('const set = await $.theme!.set({ backdrop: { scene: idea } }) ', [UNBOUNDED_BY_NAME[0].line]).length, 1)
})

// Every call on the engine a text makes through `$` (`$.noun.verb(`, with a `!` or spaces between or not), with its
// line and what stands before it there, a string's words and a comment cut; and every key of `$` taken in brackets.
const engineCalls = text => codeOf(text).flatMap(line => [
  ...[...bareOf(line).matchAll(/\$\s*\.\s*(\w+)\s*!?\s*\.\s*(\w+)\s*\(/g)].map(m => ({ line, call: `${m[1]}.${m[2]}`, before: bareOf(line).slice(0, m.index) })),
  ...[...bareOf(line).matchAll(/\$\s*\[/g)].map(() => ({ line, call: '[]', before: '' })),
])
// The calls that hand back nothing to wait for: the clock's timer, a redraw, a toast and a drawing's parts. Awaited,
// each is a wait like any other.
const NEVER_WAITED = ['clock.every', 'ui.invalidate', 'ui.toast', 'ui.resolve']
// Each call on the engine that a bound does not hold: not written whole inside `inTime($, `, `answerBy($, `,
// `within($, ` or `lateWrite($, KEY, ` (picks.ts, which waits through inTime), not the clock's own, not one of the calls above left unawaited, and not on a line the exceptions name.
const unboundedCalls = (text, allowed = []) => engineCalls(text).filter(({ line, call, before }) => {
  if (allowed.includes(line) || /(?:\binTime|\banswerBy|\bwithin)\(\$, $|\blateWrite\(\$, (?:PICKS|LOOK_DEFAULT), $/.test(before)) return false
  // The clock every bound runs by: no bound can be put on it.
  if (call === 'clock.now') return false
  return !(NEVER_WAITED.includes(call) && !/\bawait\s*\(?\s*$/.test(before))
}).map(({ line }) => line)
// The calls on the engine awaited with no bound, each by its function and why it holds no command's reply, start,
// reset, poller, sweep or sender past a bound.
const UNBOUND_CALLS = [
  ...UNBOUNDED_BY_NAME,
  { file: 'records.ts', fn: 'async function askId(', line: "return String((await $.session.id()) ?? '')",
    why: 'every caller bounds it: each askId goes through inTime or answerBy (the test above)' },
  { file: 'usage.ts', fn: 'async function askUsage(', line: "return await $.session.usage({ breakdown: 'summary' })",
    why: 'its one caller, keepUsage, waits for it through inTime, at a start and at a measure (the figures\' test)' },
  { file: 'changes.ts', fn: 'async function stopTask(', line: "const answer = (await $.tool.call({ tool: 'TaskStop', task_id: id, consent })) as { deny?: string; isError?: boolean; text?: string }",
    why: 'only a press of yes, stop waits for it, and says what came of it' },
  { file: 'changes.ts', fn: 'async function listedAs(', line: "return (await $.agent.list()).find(a => a.id === agentId)?.status ?? ''",
    why: 'the turn.complete hook waits for it, and so every turn.complete hook after skyggn\'s, for an agent whose answer may be held' },
  { file: 'acts.ts', fn: 'async function perform(', line: "if ((await currentView($)).composing) await $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true, focus: true })",
    why: 'only a press that opens a message box waits for it' },
  { file: 'acts.ts', fn: 'async function perform(', line: 'const sent = await $.session.send({ to: { agentId: act.id }, text: body })',
    why: 'only a press of send waits for it, and says whether it was delivered' },
  { file: 'acts.ts', fn: 'async function perform(', line: 'const shown = await $.ui.view({ agentId: act.id })',
    why: 'only a press of an agent\'s transcript waits for it' },
  { file: 'acts.ts', fn: 'async function perform(', line: 'await $.ui.view({})',
    why: 'only a press of back waits for it' },
]
// The state is read and written through `read` and `update`, which reach the engine's `$.state` by Claude Code's
// types, and every path reads it as it goes, each bound's own caller among them: a path given up on it would go on
// with no state of its own, so it holds no bound, and nothing in hooks/ reaches `$.state` but through those two.
const STATE_WHY = 'the state, read and written through read and update alone: every path reads it as it goes, the bounds\' own callers among them, and one given up on it would go on knowing nothing of its own'

test('no call on the engine anywhere in hooks/ holds a command\'s reply, a start, a reset, the poller, the sweep or the sender past a bound: each awaited one goes through inTime, answerBy or within, but the clock, the state and the calls named with why', () => {
  for (const { file, fn, line, why } of UNBOUND_CALLS) {
    assert.ok(codeOf(fnOf(fileOf(file), fn)).includes(line), `${file} ${fn}: ${line}`)
    assert.ok(why.length > 0)
  }
  assert.ok(STATE_WHY.length > 0)
  assert.deepEqual(filesWith(/\$\s*\??\.\s*state\b/g, true), {})
  const allowed = UNBOUND_CALLS.map(({ line }) => line)
  assert.deepEqual(FILES.flatMap((file, i) => unboundedCalls(SOURCES[i], allowed).map(line => `${file}: ${line}`)), [])
  // Each exception stands once, in its own function.
  for (const line of allowed) assert.equal(FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(at => at === line)).length, 1, line)
  // The asks bounded here, each in its place: the session's folder, the agent list at the sweep, the figures,
  // each command's register at a start, and the pane's open in a command's reply.
  assert.deepEqual(linesNaming(REGISTER, /\$\s*\.\s*session\s*\.\s*root\b/), ['return projectOf(await answerBy($, $.session.root(), ID_WAIT_MS))'])
  assert.deepEqual(linesNaming(REGISTER, /\$\s*\.\s*agent\s*\.\s*list\b/), ["return (await $.agent.list()).find(a => a.id === agentId)?.status ?? ''", "const listed = list.some(c => c.status === 'running' || !c.spawned) || taskList.some(isOwned) ? await inTime($, $.agent.list()).catch(givenUp) : undefined"])
  assert.equal(linesNaming(REGISTER, /\$\s*\.\s*command\s*\.\s*register\b/).filter(line => line.startsWith('await within($, $.command.register({') && line.endsWith('}))')).length, 5)
  assert.deepEqual(linesNaming(REGISTER, /\$\s*\.\s*ui\s*\.\s*open\b/).filter(line => !allowed.includes(line)), [...Array(4).fill("await within($, $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true }))")])
  // within settles at its bound, and a refusal of the call goes through it as it came.
  assert.deepEqual(codeOf(fnOf(fileOf('acts.ts'), 'function within(')).slice(1, 6), ['return new Promise<void>((resolve, reject) => {', 'const bound = $.clock.every(PICKS_WAIT_MS, () => {', 'bound.cancel()', 'resolve()', '})'])
  // The same fault spelled other ways is seen; a bounded call, the clock, an unawaited redraw, a comment and a word in a string are not.
  for (const fault of ['const listed = await $.agent.list()', 'await $ .command.register({ name })', 'const root = await $.session.root()', 'const told = await $.session.usage({})', 'await $.ui.open({ id: PANE })',
    'void $.agent.list()', 'await $.ui.toast(SENDING_FAILS)', "await $['ui'].open({})", 'await inTime(other, $.agent.list())', 'const x = await within($, Promise.resolve($.ui.open({})))',
    'await $.theme!.set({ backdrop: { scene: idea } })', '$.http.fetch(url).then(f)', 'await $.fs.read(path)', 'const s = await $ . session . usage({})']) assert.equal(unboundedCalls(fault).length, 1, fault)
  for (const plain of ['const now = await $.clock.now()', "$.ui.invalidate('ui.render')", '$.ui.toast(SENDING_FAILS)', 'const { Box } = $.ui.resolve(e)', 'const bound = $.clock.every(1000, () => {',
    'await within($, $.ui.open({ id: PANE }))', 'await inTime($, $.agent.list()).catch(() => undefined)', 'return projectOf(await answerBy($, $.session.root(), ID_WAIT_MS))', "// await $.agent.list()", "const word = 'await $.agent.list()'"]) assert.deepEqual(unboundedCalls(plain), [], plain)
  // A line an exception holds counts only as that very line.
  assert.equal(unboundedCalls('await $.ui.view({ agentId })', ['await $.ui.view({})']).length, 1)
})

// A bound changes only what happens when no answer comes: a catch chained right on a bound's own promise takes its
// give-up alone (`givenUp`), so an engine's refusal goes on as it came.
const caughtWhole = text => codeOf(text).map(bareOf).filter(line => /\b(?:inTime|answerBy|within)\(\$, (?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*\.\s*catch\s*\((?!\s*givenUp\s*\))/.test(line))

test('every bound in hooks/ lets an engine refusal through as it came: inTime, answerBy and within reject with it, and a catch on a bound takes its give-up alone', () => {
  // Each bound rejects with what the call rejected with; inTime and answerBy at their bound too, within settles there.
  for (const [file, head] of [['picks.ts', 'function inTime<'], ['records.ts', 'function answerBy<'], ['acts.ts', 'function within(']]) {
    const body = codeOf(fnOf(fileOf(file), head))
    assert.ok(body.join('\n').includes('error => {\nbound.cancel()\nreject(error)\n}'), `${file} ${head}`)
  }
  assert.ok(codeOf(fnOf(fileOf('picks.ts'), 'function inTime<')).includes("reject(new NoAnswer('no answer in time'))"))
  assert.deepEqual(codeOf(fnOf(fileOf('picks.ts'), 'function givenUp(')), ['function givenUp(error: unknown): undefined {', 'if (error instanceof NoAnswer) return undefined', 'throw error', '}'])
  assert.deepEqual(FILES.flatMap((file, i) => caughtWhole(SOURCES[i]).map(line => `${file}: ${line}`)), [])
  assert.deepEqual(linesNaming(REGISTER, /\.catch\(givenUp\)/), ["const listed = list.some(c => c.status === 'running' || !c.spawned) || taskList.some(isOwned) ? await inTime($, $.agent.list()).catch(givenUp) : undefined"])
  for (const fault of ['await inTime($, $.agent.list()).catch(() => undefined)', 'await inTime($, $.agent.list()) .catch(error => [])', "answerBy($, askId($), ID_WAIT_MS).catch(() => '')", 'await within($, $.ui.open({ id: PANE })).catch(() => {})', 'inTime($, f(g(x))).catch(skip)']) assert.equal(caughtWhole(fault).length, 1, fault)
  for (const plain of ['await inTime($, $.agent.list()).catch(givenUp)', 'await within($, loading.catch(() => {}))', "const word = 'inTime($, x).catch(() => 1)'", '// inTime($, x).catch(() => 1)', 'await inTime($, $.theme!.clear())']) assert.deepEqual(caughtWhole(plain), [], plain)
})

// The engine reached under another name, or in a spelling the calls' reading above does not see: a parameter, a cast
// or a type of `$`'s under any name but `$`, `$` or one of its nouns given a second name or taken apart, an optional
// chain on it, a verb in brackets, and a chain on it split over lines. Strings and comments are no reach.
const ENGINE_TYPE = '(?:EngineInterface|Themed|typeof\\s+\\$(?![\\w$]))'
const otherSpellings = text => codeOf(text).map(line => bareOf(line)).filter(line => [
  new RegExp(`(?<![\\w$])(?!\\$\\s*\\??:)[\\w$]+\\s*\\??\\s*:\\s*${ENGINE_TYPE}`),
  new RegExp(`\\bas\\s+${ENGINE_TYPE}`),
  /=\s*\$\s*(?:\??\.\s*\w+\s*!?\s*)?(?:[;,)\]}]|$)/,
  /\$\s*\?\./,
  /\$\s*\.\s*\w+\s*!?\s*\?\./,
  /\$\s*\.\s*\w+\s*!?\s*(?:\?\.)?\s*\[/,
  /(?<![\w$])\$\s*(?:!?\s*\??\.\s*(?:\w+\s*!?\s*(?:\??\.)?\s*)?)?$/,
].some(spelled => spelled.test(line)))

test('the engine is reached in hooks/ through `$` alone, by a dot and a name: never under another name, taken apart, by an optional chain, by a verb in brackets or split over lines', () => {
  assert.deepEqual(FILES.flatMap((file, i) => otherSpellings(SOURCES[i]).map(line => `${file}: ${line.trim()}`)), [])
  for (const fault of ['const { agent } = $', 'const ui = $.ui', 'const engine = $', 'await $.agent?.list()', 'await $?.session.root()', "await $.agent['list']()", 'await $.agent?.[verb]()',
    'async function peek(engine: EngineInterface) {', 'function f(e: Themed): void {', 'const g = (x?: EngineInterface) => x', 'function h(e: typeof $) {', 'const e = $ as EngineInterface', 'await $.agent\n  .list()', 'await $\n.agent.list()', 'await $.agent.\nlist()', 'await $.theme!\n.clear()',
    'void peek($), (other = $)']) assert.equal(otherSpellings(fault).length, 1, fault)
  for (const plain of ['async function pickIdea($: Themed, idea: Idea, again = false): Promise<boolean> {', 'function within($: EngineInterface, loading: Promise<unknown>): Promise<void> {', 'type Themed = EngineInterface & { theme?: Theme }',
    "import type { EngineInterface } from 'claude-code'", 'const { Box } = $.ui.resolve(e)', 'await $.theme!.set({ backdrop: { scene: idea } })', "$.ui.invalidate('ui.render')", 'const bound = $.clock.every(PICKS_WAIT_MS, () => {',
    "const word = 'const ui = $.ui'", '// await $.agent?.list()', 'const total = price$ + 1', 'return `${a}$`', 'const id = list.find(x => x.id)?.id']) assert.deepEqual(otherSpellings(plain), [], plain)
})

// The init of each `$.http.fetch` call in a text, its comments cut, read to the call's own closing parenthesis.
const fetchInits = text => {
  const code = codeOf(text).map(line => line.replace(/\s\/\/.*$/, '')).join('\n')
  return [...code.matchAll(/\$\s*\.\s*http\s*\.\s*fetch\s*\(/g)].map(m => {
    let depth = 1
    let at = m.index + m[0].length
    for (; at < code.length && depth > 0; at++) depth += code[at] === '(' ? 1 : code[at] === ')' ? -1 : 0
    return code.slice(m.index + m[0].length, at - 1)
  })
}
// Whether a fetch's arguments ask not to follow a redirect: `redirect: 'manual'` at the top of its init object, which may
// be written `as HttpInit` alone (2.1.318's types have no `redirect`).
const asksManual = args => /,\s*\{(?:[^{}]|\{[^{}]*\})*?\bredirect\s*:\s*(['"`])manual\1(?:[^{}]|\{[^{}]*\})*\}(?:\s+as\s+HttpInit)?\s*$/.test(args)

test('every http fetch in hooks/ asks not to follow a redirect, and a redirect it is answered with stops the sending for the load: no retry and no point', () => {
  const inits = FILES.flatMap((file, i) => fetchInits(SOURCES[i]).map(args => ({ file, args })))
  assert.equal(inits.length, 2)
  assert.deepEqual(inits.filter(({ args }) => !asksManual(args)).map(({ file, args }) => `${file}: ${args}`), [])
  for (const fault of ['$.http.fetch(url, { method: \'POST\', body })', "$.http.fetch(url, { method: 'POST', redirect: 'follow' })", "$.http.fetch(url, { headers: { redirect: 'manual' }, body })", "$.http.fetch(url, { body }) // redirect: 'manual'",
    "$.http.fetch(url, {\n  body,\n  // redirect: 'manual',\n})", '$.http.fetch(url)', "$.http.fetch(url, { redirect: manual })", "$.http.fetch(url, { body } as HttpInit)", "$.http.fetch(url, { body, redirect: 'manual' } as unknown)"]) assert.ok(fetchInits(fault).some(args => !asksManual(args)), fault)
  for (const plain of ["$.http.fetch(url, { method: 'POST', body, redirect: 'manual' })", "$.http.fetch(url, { method: 'POST', body, redirect: 'manual' } as HttpInit)", "$.http.fetch(url, { redirect: \"manual\", method: 'POST' })", "$.http.fetch(url, {\n  headers: { a: 'b' },\n  redirect: 'manual',\n})"]) assert.ok(fetchInits(plain).every(asksManual), plain)
  const records = fileOf('records.ts')
  // A 3xx is a redirect; a POST of records answered with one fails and marks the outbox, and so does a point's.
  assert.deepEqual(codeOf(fnOf(records, 'function isRedirect(')), ['function isRedirect(answer: { status: number }): boolean {', 'return answer.status >= 300 && answer.status < 400', '}'])
  assert.deepEqual(linesNaming(records, /\bredirected\b/), [
    'redirected: boolean',
    "return { url, points: metricsOf(url), pointed: new Map(), waiting: backlog(), posted: new Set(), sending: false, busy: false, wait: 0, until: 0, present: new Set(), sessionId: '', project: '', rooted: false, surface: '', startedAt: 0, starts: new Map(), stirs: 0, stirsPointed: 0, quiet: false, redirected: false }",
    'if (out.redirected) return',
    'if (out.redirected) return',
    'const settle = (ok: boolean, redirected = false) => answered($, out, batch, ok, redirected)',
    'async function answered($: EngineInterface, out: Outbox, batch: Rec[], ok: boolean, redirected = false): Promise<void> {',
    'if (redirected) out.redirected = true',
    'if (!out.redirected) await flipped($, out, ok, now)',
    'else if (redirected) await flipped($, out, false, now)',
    'if (out.redirected) return',
    'out.redirected = true',
  ])
  // Nothing more is sent once it is marked: the sending and the point return first, before they read or ask anything.
  assert.equal(codeOf(fnOf(records, 'async function sendRecords('))[1], 'if (out.redirected) return')
  assert.equal(codeOf(fnOf(records, 'function sendPoints('))[1], 'if (out.redirected) return')
  // /skyggn-grafana names it.
  assert.match(EXPORT, /\n {4}at\.redirected \? 'not sending: otlpEndpoint answered with a redirect, which skyggn does not follow'\n/)
})

test('the store is named seven times, all in picks.ts, under two fixed keys: the fold\'s tidy presses by thread, 200 threads at most, and the default for new threads', () => {
  assert.deepEqual(filesWith(/\$\s*\.\s*store\b/g), { 'hooks/picks.ts': 7 })
  assert.deepEqual(SOURCES.flatMap(source => source.match(/\{[^{}]*\bstore\b[^{}]*\}\s*=\s*\$(?![\w$])/g) ?? []), [])
  const picks = fileOf('picks.ts')
  // The key, a fixed text, first in every call; the cap, a fixed number.
  assert.deepEqual(filesWith(/\bPICKS\s*=(?!=)/g, true), { 'hooks/picks.ts': 1 })
  assert.match(picks, /\nconst PICKS = 'look-picks-1'\n/)
  assert.deepEqual(filesWith(/\bLOOK_DEFAULT\s*=(?!=)/g, true), { 'hooks/picks.ts': 1 })
  assert.match(picks, /\nconst LOOK_DEFAULT = 'look-default-1'\n/)
  assert.deepEqual([...picks.matchAll(/\$\s*\.\s*store\s*\.\s*(\w+)\s*\(\s*([^,)]*)/g)].map(m => `${m[1]} ${m[2]}`), ['get LOOK_DEFAULT', 'get PICKS', 'get PICKS', 'set PICKS', 'get PICKS', 'get LOOK_DEFAULT', 'set LOOK_DEFAULT'])
  assert.deepEqual(filesWith(/\bPICKS_KEPT\s*=(?!=)/g, true), { 'hooks/picks.ts': 1 })
  assert.match(picks, /\nconst PICKS_KEPT = 200\n/)
  assert.deepEqual(filesWith(/\bID_KEPT\s*=(?!=)/g, true), { 'hooks/picks.ts': 1 })
  assert.match(picks, /\nconst ID_KEPT = 128\n/)
  // At a start: the default's get, then the list's. At a press: the list's get and set. What is set
  // is the thread's presses read tidy, beside the others as stored, the newest 200.
  assert.deepEqual(codeOf(fnOf(picks, 'async function loadDefault(')), [
    'async function loadDefault($: EngineInterface): Promise<void> {',
    'let value: DefaultLook = {}',
    'try {',
    'value = tidyDefault(await inTime($, $.store.get(LOOK_DEFAULT)))',
    '} catch {',
    '}',
    'hold($, value)',
    '}',
  ])
  // A read that answers after a keeping began (an off typed once the start's wait ran out) loads nothing.
  assert.deepEqual(codeOf(fnOf(picks, 'async function loadPicks(')), [
    'async function loadPicks($: EngineInterface): Promise<void> {',
    'await loadDefault($)',
    'const own = tidyChosen(await read($, chosen))',
    'if (Object.keys(own).length > 0) {',
    'isOffKept = own.off === true',
    'thread = own',
    'return',
    '}',
    'const before = keeps',
    'const list = tidyPicks(await inTime($, $.store.get(PICKS)))',
    'if (list.length === 0) return',
    'const id = await inTime($, askId($))',
    'const kept = list.filter(([at]) => at === id).pop()?.[1]',
    'if (keeps !== before) return',
    'keptUnder = id',
    'if (!id || !kept || Object.keys(kept).length === 0) return',
    'isOffKept = kept.off === true',
    'thread = kept',
    'await update($, chosen, () => kept)',
    '}',
  ])
  // A keeping's count is read by the start's read alone: no keeping's write waits on it.
  assert.deepEqual(linesNaming(picks, /\bkeeps\b/), ['let keeps = 0', 'const before = keeps', 'if (keeps !== before) return', 'keeps += 1'])
  // Keepings read and write the list one after another: each takes its place with the picks it read, and reads
  // the list only once every earlier keeping is done with it, its write taken, refused or given up at its bound, so
  // every keeping not refused or given up writes its own id's entry over every earlier one's, and none is skipped.
  // A reset seen as a keeping begins, or one that landed while it asked the id or read the state, takes it the
  // reset's way, where a turn's entry still goes under the id the turn asked before that reset; and a write given up
  // at its bound that the store takes later is followed by a fresh keeping.
  // A place is settled once its own keeping and every earlier one are done, so one that writes nothing frees none early.
  assert.deepEqual(linesNaming(picks, /\blisted\b/), ['let listed: Promise<void> = Promise.resolve()', 'const earlier = listed', 'listed = earlier.then(() => mine)'])
  assert.deepEqual(linesNaming(picks, /\bearlier\b/), ['type Place = { earlier: Promise<void>; done: () => void }', 'const earlier = listed', 'listed = earlier.then(() => mine)', 'return { earlier, done }', 'await place.earlier'])
  assert.deepEqual(linesNaming(picks, /\bdone\b/), ['place.done()', 'at.done()', 'type Place = { earlier: Promise<void>; done: () => void }', 'let done = () => {}', 'done = resolve', 'return { earlier, done }'])
  assert.deepEqual(linesNaming(picks, /\bqueued\(/), ['const place = queued()', 'const at = place ?? queued()', 'function queued(): Place {'])
  assert.deepEqual(codeOf(fnOf(picks, 'async function keepPicks(')), [
    'async function keepPicks($: EngineInterface, turn?: Promise<TurnId>): Promise<void> {',
    'keeps += 1',
    'const resetsAt = resets',
    'try {',
    'if (await resetSeen($)) return await keptAtReset($, turn)',
    'const asked = turn ? await turn : undefined',
    'if (asked && asked.resets < resets) return await keptAtReset($, turn)',
    'const id = asked ? asked.id : await inTime($, askId($))',
    'if (!id) return',
    'const mine = tidyChosen(await read($, chosen))',
    'const place = queued()',
    'try {',
    'if ((await resetSeen($)) || resets !== resetsAt) return await keptAtReset($, turn, place)',
    'isOffKept = mine.off === true',
    'thread = mine',
    'await listWrite($, place, id, mine, () => {',
    'keptUnder = id',
    '})',
    '} finally {',
    'place.done()',
    '}',
    '} catch {',
    '} finally {',
    'if (turn) void turn.then(letGo)',
    '}',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(picks, 'async function keptAtReset(')), [
    'async function keptAtReset($: EngineInterface, turn?: Promise<TurnId>, place?: Place): Promise<void> {',
    'if (lent) thread = tidyChosen(await read($, chosen))',
    'const asked = turn ? await turn : undefined',
    'if (!asked || !asked.id || resets <= asked.resets) return',
    'const held = heldAt.get(asked.resets + 1)',
    'if (!held || [...loadedUnder].some(([at, under]) => at > asked.resets && under === asked.id)) return',
    'if ((await inTime($, askId($))) === asked.id) return',
    'const at = place ?? queued()',
    'try {',
    'await listWrite($, at, asked.id, held)',
    '} finally {',
    'at.done()',
    '}',
    '}',
  ])
  // The picks a keeping at a reset writes are those held at the first reset after its id was asked, and it writes
  // nothing under an id any reset after the ask loaded under: the picks kept by the count of resets, only while an ask
  // asked just before that reset is out (from `askTurnId` until its keeping is done), and dropped once none is; the
  // ids kept for each reset an ask still out was asked before, and dropped once no ask out was asked before them.
  assert.deepEqual(linesNaming(picks, /\basksOut\b/), [
    'const asksOut = new Map<number, number>()',
    'asksOut.set(at, (asksOut.get(at) ?? 0) + 1)',
    'const left = (asksOut.get(asked.resets) ?? 1) - 1',
    'asksOut.set(asked.resets, left)',
    'asksOut.delete(asked.resets)',
    'const oldest = Math.min(...asksOut.keys())',
    'if (asksOut.has(resets - 1)) heldAt.set(resets, thread)',
    'if ([...asksOut.keys()].some(at => at < resets)) loadedUnder.set(resets, id)',
  ])
  assert.deepEqual(linesNaming(picks, /\bheldAt\b/), ['const heldAt = new Map<number, Chosen>()', 'heldAt.delete(asked.resets + 1)', 'const held = heldAt.get(asked.resets + 1)', 'if (asksOut.has(resets - 1)) heldAt.set(resets, thread)'])
  assert.deepEqual(linesNaming(picks, /\bloadedUnder\b/), ['const loadedUnder = new Map<number, string>()', 'for (const at of [...loadedUnder.keys()]) if (at <= oldest) loadedUnder.delete(at)', 'if (!held || [...loadedUnder].some(([at, under]) => at > asked.resets && under === asked.id)) return', 'if ([...asksOut.keys()].some(at => at < resets)) loadedUnder.set(resets, id)'])
  assert.deepEqual(codeOf(fnOf(picks, 'function letGo(')), [
    'function letGo(asked: TurnId): void {',
    'const left = (asksOut.get(asked.resets) ?? 1) - 1',
    'if (left > 0) {',
    'asksOut.set(asked.resets, left)',
    'return',
    '}',
    'asksOut.delete(asked.resets)',
    'heldAt.delete(asked.resets + 1)',
    'const oldest = Math.min(...asksOut.keys())',
    'for (const at of [...loadedUnder.keys()]) if (at <= oldest) loadedUnder.delete(at)',
    '}',
  ])
  assert.deepEqual(linesNaming(picks, /\bletGo\b/), ['function letGo(asked: TurnId): void {', 'if (turn) void turn.then(letGo)'])
  assert.equal((picks.match(/\bheldAtReset\b/g) ?? []).length, 0)
  assert.deepEqual(codeOf(fnOf(picks, 'function queued(')), [
    'function queued(): Place {',
    'const earlier = listed',
    'let done = () => {}',
    'const mine = new Promise<void>(resolve => {',
    'done = resolve',
    '})',
    'listed = earlier.then(() => mine)',
    'return { earlier, done }',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(picks, 'async function listWrite(')), [
    'async function listWrite($: EngineInterface, place: Place, id: string, picks: Chosen, taken?: () => void): Promise<void> {',
    'await place.earlier',
    'const others = othersOf(await inTime($, $.store.get(PICKS)), id)',
    'outUnder.set(id, (outUnder.get(id) ?? 0) + 1)',
    'let isSettled = false',
    'const settled = () => {',
    'if (isSettled) return',
    'isSettled = true',
    'lapse?.cancel()',
    'const left = (outUnder.get(id) ?? 1) - 1',
    'if (left > 0) outUnder.set(id, left)',
    'else outUnder.delete(id)',
    '}',
    'const lapsed = () => {',
    'lapsedUnder.add(id)',
    'settled()',
    '}',
    'const answered = () => {',
    'lapsedUnder.delete(id)',
    'settled()',
    '}',
    'const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)',
    'await lateWrite($, PICKS, $.store.set(PICKS, [...others, [id, picks]].slice(-PICKS_KEPT)).finally(answered), () => keepPicks($), taken)',
    '}',
  ])
  // A write of the list is out under its id until the store answers it or its own bound passes, a multiple of
  // PICKS_WAIT_MS well past a store a few seconds slow: one the store never answers holds the follow under that id
  // no longer, and one taken late within it is not written again by the follow.
  assert.match(picks, /\nconst OUT_LAPSE_MS = 3 \* PICKS_WAIT_MS\n/)
  assert.deepEqual(linesNaming(picks, /\bOUT_LAPSE_MS\b/), ['const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)', 'const OUT_LAPSE_MS = 3 * PICKS_WAIT_MS'])
  assert.deepEqual(linesNaming(picks, /\blapse\b/), ['lapse?.cancel()', 'const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)'])
  // A write that lapsed marks its id: the next write under it has no bound of its own, and any answer of a write
  // under it takes the mark away, so while the store answers none the follow writes once more at most.
  assert.deepEqual(linesNaming(picks, /\blapsedUnder\b/), ['lapsedUnder.add(id)', 'lapsedUnder.delete(id)', 'const lapse = lapsedUnder.has(id) ? undefined : $.clock.every(OUT_LAPSE_MS, lapsed)', 'const lapsedUnder = new Set<string>()'])
  // A write given up at its bound that the store takes later is kept again only where another write of the same
  // key was taken while it was out: a late one with nothing taken meanwhile is final, so a store slow on every write
  // gets no endless chain of keepings. The list's and the default's both go through it.
  assert.deepEqual(codeOf(fnOf(picks, 'async function lateWrite(')), [
    'async function lateWrite($: EngineInterface, key: string, writing: Promise<unknown>, again: () => Promise<void>, taken?: () => void): Promise<void> {',
    'const before = takenOf.get(key) ?? 0',
    'let isGivenUp = false',
    'try {',
    'await inTime($, writing.then(() => {',
    'const now = (takenOf.get(key) ?? 0) + 1',
    'takenOf.set(key, now)',
    'if (isGivenUp && now !== before + 1) return again()',
    'taken?.()',
    'return undefined',
    '}))',
    '} catch (error) {',
    'isGivenUp = true',
    'throw error',
    '}',
    '}',
  ])
  assert.deepEqual(linesNaming(picks, /\blateWrite\(/).map(line => line.split(',').slice(0, 2).join(',')), ['await lateWrite($, PICKS', 'async function lateWrite($: EngineInterface, key: string', 'await lateWrite($, LOOK_DEFAULT'])
  assert.deepEqual(linesNaming(picks, /\btakenOf\b/), ['const takenOf = new Map<string, number>()', 'const before = takenOf.get(key) ?? 0', 'const now = (takenOf.get(key) ?? 0) + 1', 'takenOf.set(key, now)'])
  // The default's write: the record read again just before, and what this load holds only once the
  // store took it.
  assert.deepEqual(codeOf(fnOf(picks, 'async function keepDefault(')), [
    'async function keepDefault($: EngineInterface, change: (asRead: Record<string, unknown>) => Record<string, unknown> | null, after: (written: Record<string, unknown> | null) => DefaultLook): Promise<void> {',
    'let written: Record<string, unknown> | null',
    'try {',
    'const asRead: unknown = await inTime($, $.store.get(LOOK_DEFAULT))',
    "written = change(asRead && typeof asRead === 'object' && !Array.isArray(asRead) ? (asRead as Record<string, unknown>) : {})",
    'defaults += 1',
    'const at = defaults',
    'const record = written',
    'await lateWrite($, LOOK_DEFAULT, $.store.set(LOOK_DEFAULT, record).then(() => (standing = !standing || standing.at < at ? { at, record } : standing)), () => keepDefault($, () => standing?.record ?? null, heldDefault))',
    '} catch {',
    'return',
    '}',
    'hold($, after(written))',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(picks, 'export function tidyPicks(')), [
    'export function tidyPicks(held: unknown): [string, Chosen][] {',
    'if (!Array.isArray(held)) return []',
    "return held.flatMap((entry: unknown): [string, Chosen][] => (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && entry[0] !== '' && entry[0].length <= ID_KEPT ? [[entry[0], tidyChosen(entry[1])]] : [])).slice(-PICKS_KEPT)",
    '}',
  ])
})

test('the store is reached only at a start, at a press in the fold, when skyggn is turned off or on, while it is off where the session\'s id moves, and after a reset of the state', () => {
  assert.deepEqual(linesNaming(REGISTER, /\bloadPicks\b/), ['async function loadPicks($: EngineInterface): Promise<void> {', 'picked = loadPicks($).catch(() => {'])
  assert.deepEqual(linesNaming(hooksIn(fileOf('register.tsx')).find(hook => hook.event === 'session.start').body, /\bloadPicks\b/), ['picked = loadPicks($).catch(() => {'])
  assert.deepEqual(linesNaming(REGISTER, /\bloadDefault\b/), ['async function loadDefault($: EngineInterface): Promise<void> {', 'await loadDefault($)'])
  // The first after the function is the keeping again after a write the store took past its bound, the second the
  // follow of a moved id, the third the keeping after a reset (picks.ts, pinned in the id's test); the eleven in
  // acts.ts follow, each with the id its turn or press asked.
  assert.deepEqual(linesNaming(REGISTER, /\bkeepPicks\b/).filter(line => !/^(?:import|export) \{/.test(line)), ['async function keepPicks($: EngineInterface, turn?: Promise<TurnId>): Promise<void> {', 'await lateWrite($, PICKS, $.store.set(PICKS, [...others, [id, picks]].slice(-PICKS_KEPT)).finally(answered), () => keepPicks($), taken)', 'if (id && id !== keptUnder && !outUnder.has(id)) await keepPicks($)', 'else if (own || Object.keys(picks).length > 0) await keepPicks($)', ...Array(11).fill('await keepPicks($, id)')])
  // The last is turnSkyggn's, with the id it asked before its write, whose callers the theme's test names: three
  // commands, the pane's turn on and the fold's press.
  assert.deepEqual(linesNaming(fnOf(fileOf('acts.ts'), 'async function turnSkyggn('), /\bkeepPicks\b|\baskTurnId\b/), ['const id = askTurnId($)', 'await keepPicks($, id)'])
  // Each of the fold's nine arms keeps, as the line before its return, and forget default keeps the
  // thread's pinned look; no other arm does.
  const arms = armsOf(fnOf(fileOf('acts.ts'), 'async function perform('))
  assert.ok(Object.keys(arms).length > 10)
  assert.deepEqual(Object.keys(arms).filter(act => arms[act].includes('await keepPicks($, id)')), ['switch', 'palette', 'backdrop', 'labels', 'copies', 'extra', 'colors', 'band-colors', 'hue', 'forget-default'])
  for (const act of ['switch', 'palette', 'backdrop', 'labels', 'copies', 'extra', 'colors', 'band-colors', 'hue']) assert.deepEqual(arms[act].slice(-2), ['await keepPicks($, id)', 'return'], act)
  // A press is the thread's from the moment it is made, as a turn is: each arm writes its pick through `pressed`
  // alone, which sees a reset first, puts the press into the module's memory before its keeping awaits anything, and
  // asks the id its entry goes under at once; no arm writes the picks any other way.
  for (const act of ['switch', 'palette', 'backdrop', 'labels', 'copies', 'extra', 'colors', 'band-colors', 'hue', 'forget-default']) {
    assert.equal(arms[act].filter(line => line.startsWith('const { id } = await pressed($, c => ')).length, 1, act)
    assert.equal(arms[act].filter(line => /\bupdate\(/.test(line)).length, 0, act)
  }
  assert.deepEqual(codeOf(fnOf(fileOf('acts.ts'), 'async function pressed(')), [
    'async function pressed($: EngineInterface, change: (c: Chosen) => Chosen): Promise<{ id: Promise<TurnId> }> {',
    'await resetSeen($)',
    'let was: Chosen = {}',
    'let now: Chosen = {}',
    'await update($, chosen, c => {',
    'was = tidyChosen(c)',
    'now = change(c)',
    'return now',
    '})',
    'return { id: pressMade($, was, now) }',
    '}',
  ])
  assert.deepEqual(codeOf(fnOf(fileOf('picks.ts'), 'function pressMade(')), [
    'function pressMade($: EngineInterface, was: Chosen, now: Chosen): Promise<TurnId> {',
    'thread = { ...thread, ...pressedSince(was, now, false) }',
    'return askTurnId($)',
    '}',
  ])
  // An id asked counts every reset this load has seen, one owed then among them: a keeping whose id was asked before
  // a reset never writes the state as it reads it after that reset under that id, but the thread's picks as this load
  // held them at that reset (`keptAtReset`).
  assert.deepEqual(codeOf(fnOf(fileOf('picks.ts'), 'async function askTurnId(')).slice(0, 2), ['async function askTurnId($: EngineInterface): Promise<TurnId> {', 'const at = resets'])
  // The default is written by its three rows alone, each once, as the line before its return, and again after a late
  // write of it (`lateWrite`).
  assert.deepEqual(linesNaming(REGISTER, /\bkeepDefault\(/).length, 5)
  assert.deepEqual(Object.keys(arms).filter(act => arms[act].some(line => /\bkeepDefault\(/.test(line))), ['make-default', 'forget-default', 'open-button'])
  for (const act of ['make-default', 'forget-default', 'open-button']) assert.match(arms[act].at(-2), /^await keepDefault\(\$, /, act)
  assert.deepEqual(arms['forget-default'].slice(0, -2), ['const look = await drawnLook($)', 'const drawn = chosenOf(look, drawnKeys(look))', 'const { id } = await pressed($, c => ({ ...tidyChosen(c), ...drawn }))', 'await keepPicks($, id)'])
})

// One mod's state lines as two engine builds print them. A later build may add notes.
const LISTED = '  ❯ ./register.tsx state writes: skyggn.cards, skyggn.demo, skyggn.walk\n  ❯ ./register.tsx state reads: skyggn.cards, skyggn.demo\n'
const NOTED = '  ❯ ./register.tsx state writes: skyggn.cards (via writeCards), skyggn.demo, skyggn.walk (shaped)\n  ❯ ./register.tsx state reads: skyggn.demo, skyggn.cards\n'

test('the state keys are read off validate\'s two lines, whatever notes a build adds', () => {
  assert.deepEqual(stateOf(LISTED), { reads: ['skyggn.cards', 'skyggn.demo'], writes: ['skyggn.cards', 'skyggn.demo', 'skyggn.walk'] })
  assert.deepEqual(stateOf(NOTED), stateOf(LISTED))
  assert.deepEqual(stateOf('  \u001b[2m❯\u001b[0m ./register.tsx state reads: \u001b[36mskyggn.cards\u001b[0m\n'), { reads: ['skyggn.cards'], writes: [] })
  // Another plugin's key is seen as such, and other lines are not read as state.
  assert.deepEqual(stateOf('  ❯ ./register.tsx state reads: skyggn.cards, other.secrets\n  ❯ ./register.tsx calls: $.state.get, $.state.set\n'), { reads: ['other.secrets', 'skyggn.cards'], writes: [] })
  assert.deepEqual(stateOf(''), { reads: [], writes: [] })
})

// The shipped manifest by its path, as CI's validate stage names it: given the folder, validate reports on the marketplace file.
const validated = spawnSync(CLAUDE, ['plugin', 'validate', join(MOD, '.claude-plugin', 'plugin.json')], { encoding: 'utf8' })
// Without a claude these tests skip, and the commit part's summary names each. The build part's validate
// stage runs validate on every build, and fails without one.
const skip = validated.error || validated.status === null ? `${CLAUDE} did not run` : false

test('every state key the mod reads or writes is one of its own', { skip }, () => {
  const { reads, writes } = stateOf(`${validated.stdout}${validated.stderr}`)
  assert.ok(reads.length > 0, 'validate listed no state reads')
  assert.ok(writes.length > 0, 'validate listed no state writes')
  assert.deepEqual([...reads, ...writes].filter(key => !key.startsWith('skyggn.')), [])
})

// The call types on one register.tsx line as validate prints it, each once, sorted: what
// the head of scripts/ci.sh, scripts/ci/head.sh, holds against tests/allowed-calls.txt (it drops the `(via …)` notes too).
const callsOf = log => [...new Set([...log.replace(/\u001b\[[0-9;]*m/g, '').matchAll(/^.*?register\.tsx calls: (.*)$/gm)]
  .flatMap(([, list]) => list.replace(/ \(via [^)]*\)/g, '').split(','))
  .map(call => call.trim())
  .filter(Boolean))].sort()

test('the calls are read off validate\'s line without the notes of where each is made', () => {
  assert.deepEqual(callsOf('  ❯ ./register.tsx calls: $.ui.toast (via answered, perform), $.clock.now, $.http.fetch (via sendRecords, sendPoints)\n  ❯ ./register.tsx state reads: skyggn.cards\n'), ['$.clock.now', '$.http.fetch', '$.ui.toast'])
  assert.deepEqual(callsOf('  \u001b[2m❯\u001b[0m ./register.tsx calls: \u001b[36m$.state.get\u001b[0m\n'), ['$.state.get'])
  assert.deepEqual(callsOf(''), [])
})

// Each call type on validate's register.tsx line with the functions its note names, sorted (none
// where it carries no note).
const viaOf = log => Object.fromEntries([...log.replace(/\u001b\[[0-9;]*m/g, '').matchAll(/^.*?register\.tsx calls: (.*)$/gm)]
  .flatMap(([, list]) => [...list.matchAll(/(\$\.[\w.]+)(?: \(via ([^)]*)\))?/g)].map(m => [m[1], m[2] ? m[2].split(',').map(name => name.trim()).sort() : []])))

test('the notes of where each call is made are read off validate\'s line', () => {
  assert.deepEqual(viaOf('  ❯ ./register.tsx calls: $.ui.toast (via perform, answered), $.clock.now, $.theme.set (via pickIdea)\n  ❯ ./register.tsx state reads: skyggn.cards\n'), { '$.ui.toast': ['answered', 'perform'], '$.clock.now': [], '$.theme.set': ['pickIdea'] })
  assert.deepEqual(viaOf('  \u001b[2m❯\u001b[0m ./register.tsx calls: \u001b[36m$.store.get\u001b[0m (via loadPicks, keepPicks)\n'), { '$.store.get': ['keepPicks', 'loadPicks'] })
  assert.deepEqual(viaOf(''), {})
})

// Validate follows `$` into every function it is handed to, whatever the parameter is called there,
// and names each function that makes the call: a theme set or a store write from anywhere else is
// seen here even when the text pins above are not.
test('validate notes the theme, the store and the one tool as made from their own functions alone', { skip }, () => {
  const via = viaOf(`${validated.stdout}${validated.stderr}`)
  assert.deepEqual(
    Object.fromEntries(['$.theme.set', '$.theme.clear', '$.store.get', '$.store.set', '$.tool.call'].map(call => [call, via[call]])),
    { '$.theme.set': ['pickIdea'], '$.theme.clear': ['turnOff'], '$.store.get': ['keepDefault', 'listWrite', 'loadDefault', 'loadPicks', 'pickUp'], '$.store.set': ['keepDefault', 'listWrite'], '$.tool.call': ['stopTask'] },
  )
})

const lines = file => readFileSync(join(ROOT, file), 'utf8').trimEnd().split('\n')

// Without the engine this is skipped, and CI's own validate stage fails and says so.
test('the approved call types are exactly the ones the mod makes, one a line, sorted', { skip }, () => {
  const made = callsOf(`${validated.stdout}${validated.stderr}`)
  assert.ok(made.length > 0, 'validate listed no calls')
  const approved = lines('tests/allowed-calls.txt')
  assert.deepEqual(approved, made)
  assert.deepEqual(approved, [...approved].sort())
})

test('the approved hooks are exactly the ones the mod registers, one a line', { skip }, () => {
  const registered = hooksOf(`${validated.stdout}${validated.stderr}`)
  assert.ok(registered.length > 0, 'validate listed no hooks')
  assert.deepEqual(lines('tests/allowed-hooks.txt'), registered)
})

test('session.start starts the poller after only the session folder\'s ask, which waits only where records are sent', () => {
  const register = fileOf('register.tsx')
  const start = register.indexOf("on('session.start'")
  const before = codeOf(register.slice(start, register.indexOf('$.clock.every(', start)))
  assert.deepEqual(before.filter(line => /\bawait\b/.test(line)), ['const root = await askRoot($, outbox)'])
  assert.equal(before[1], 'if (outbox) {')
})
