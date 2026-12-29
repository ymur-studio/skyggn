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
const PLACED = ['constants.ts', 'defaults.ts', 'gathered.ts', 'palette.ts', 'options.ts', 'text.ts', 'view.ts', 'records.ts', 'picks.ts', 'state.ts', 'usage.ts', 'backdrop.tsx', 'changes.ts', 'demo.ts', 'acts.ts', 'walk.ts', 'picture.tsx', 'band.tsx', 'rows.ts', 'legend.ts', 'clock.ts', 'walkcards.tsx', 'fold.tsx', 'pane.tsx']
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

// Every file under mod/ (what an install by name copies), each as text, by its path from the root.
const modTexts = (dir = 'mod') => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? modTexts(`${dir}/${entry.name}`) : entry.isFile() ? [[`${dir}/${entry.name}`, readFileSync(join(ROOT, dir, entry.name), 'utf8')]] : []))
// Whether each act of a kind a scenarios line builds is on a demo's id, written as a quoted 'demo-…' (an act of that
// kind written any other way fails).
const onDemo = (line, kind) => (line.match(new RegExp(`\\bdo['"]?\\s*:\\s*['"\`]${kind}`, 'g')) ?? []).length === [...line.matchAll(new RegExp(`do: '${kind}[\\w-]*', id: 'demo-`, 'g'))].length
// The code lines of perform's arms whose case starts with a word, as `case: line`.
const armLines = (arms, start) => Object.entries(arms).filter(([c]) => c.startsWith(start)).flatMap(([c, lines]) => lines.map(line => `${c}: ${line}`))

test('the mod calls one tool, TaskStop, in stopTask alone, which acts.ts calls only in its confirm-stop cases; a confirm-stop act is built only by a confirm row, inside a confirm-stop case or on a demo\'s id', () => {
  // The call carries the person's consent: it is only ever a press of theirs on yes, stop
  // (tests/controls.test.tsx holds what the press does).
  const stop = fnOf(fileOf('changes.ts'), 'async function stopTask(')
  const calls = FILES.flatMap((file, i) => [...SOURCES[i].matchAll(/\$\.tool\.call\(([^)]*)\)/g)].map(m => [file, m[1]]))
  assert.deepEqual(calls.map(([file]) => file), ['hooks/changes.ts'])
  assert.ok(stop.includes(`$.tool.call(${calls[0][1]})`), 'the tool call is outside stopTask')
  assert.match(calls[0][1], /\btool: 'TaskStop'/)
  // No other way to it: `$.tool` is named nowhere else, by a dot or by a key, nor on another receiver, nor taken out.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*(?:\.\s*tool\b|\[)/g) ?? []).length, 1)
  const reached = reaching(toolReach)
  assert.deepEqual(reached.filter(entry => !entry.startsWith('hooks/changes.ts: ') || !codeOf(stop).map(bareOf).map(line => line.trim()).includes(entry.slice('hooks/changes.ts: '.length))), [])
  assert.deepEqual(takenOut('tool'), [])
  // stopTask is called only in perform's confirm-stop cases.
  const arms = armsOf(fnOf(fileOf('acts.ts'), 'async function perform('))
  const callers = FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => /\bstopTask\s*\(/.test(line) && !line.startsWith('async function stopTask(')).map(line => `${file}: ${line}`))
  const inConfirm = armLines(arms, 'confirm-stop').filter(line => /\bstopTask\s*\(/.test(line))
  assert.ok(inConfirm.length > 0)
  assert.equal(callers.length, inConfirm.length, callers.join('\n'))
  assert.ok(callers.every(entry => entry.startsWith('hooks/acts.ts: ')), callers.join('\n'))
  // A confirm-stop act is built by a confirm row (the pane's yes), inside a confirm-stop case, or in the scenarios on
  // a demo's id, and nowhere else; the act's type names it with an id alone.
  const confirmLines = armLines(arms, 'confirm-stop').map(entry => entry.slice(entry.indexOf(': ') + 2))
  const built = FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => /\bdo['"]?\s*:\s*['"`]confirm-stop/.test(line)).map(line => [file, line]))
  assert.ok(built.some(([file]) => file === 'hooks/pane.tsx'))
  const wrong = built.filter(([file, line]) => !(file === 'hooks/pane.tsx' ? line.includes('confirmRow(')
    : file === 'hooks/acts.ts' ? confirmLines.includes(line)
      : file === 'hooks/scenarios.ts' ? /^\| \{ do: 'confirm-stop[\w-]*'; id: string \}$/.test(line) || onDemo(line, 'confirm-stop')
        : false))
  assert.deepEqual(wrong.map(([file, line]) => `${file}: ${line}`), [])
})

test('the mod sends an agent a message in one place, perform\'s send case, and a send act is built only by the message box and by the scenarios on a demo\'s id', () => {
  // What is sent is the words typed (tests/controls.test.tsx holds it); here, where the one send is.
  const send = /\bsession\s*!?\s*(?:\?\.|\.)\s*send\b|\[\s*['"`]send['"`]\s*\]/
  const sends = FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => send.test(bareOf(line))).map(line => `${file}: ${line}`))
  const arm = armsOf(fnOf(fileOf('acts.ts'), 'async function perform('))['send'] ?? []
  assert.deepEqual(sends.filter(entry => !entry.startsWith('hooks/acts.ts: ') || !arm.includes(entry.slice('hooks/acts.ts: '.length))), [])
  assert.equal(FILES.flatMap((file, i) => SOURCES[i].match(/\$\.session\.send\(/g) ?? []).length, 1)
  assert.equal(arm.filter(line => line.includes('$.session.send(')).length, 1)
  // A send act comes from the message box's submit in the pane, or from a scenario on a demo's id, whose send case
  // tells what it would have sent and sends nothing.
  const built = FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => /\bdo['"]?\s*:\s*['"`]send['"`]/.test(line)).map(line => [file, line]))
  const box = built.filter(([file, line]) => file === 'hooks/pane.tsx' && line.includes('onSubmit='))
  assert.equal(box.length, 1, 'the message box does not build the one send act of the pane')
  const wrong = built.filter(([file, line]) => !(file === 'hooks/pane.tsx' ? box.some(([, l]) => l === line)
    : file === 'hooks/scenarios.ts' ? /^\| \{ do: 'send'; id: string; text: string \}$/.test(line) || onDemo(line, 'send')
      : false))
  assert.deepEqual(wrong.map(([file, line]) => `${file}: ${line}`), [])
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

test('the mod fetches only in records.ts, in two places, the records and the session\'s point, and both addresses come from the otlpEndpoint option alone', () => {
  // Every line of every file under mod/ that names an http fetch is in records.ts (README: the fetch lines).
  assert.deepEqual(modTexts().flatMap(([file, text]) => text.split('\n').filter(line => line.includes('$.http.fetch')).map(() => file)).filter(file => file !== 'mod/hooks/records.ts'), [])
  // It posts to the outbox's two addresses, and nothing else ever.
  const fetches = SOURCES.flatMap(source => [...source.matchAll(/\$\.http\.fetch\(([^,)]*)/g)].map(m => m[1]))
  assert.deepEqual(fetches.sort(), ['out.points', 'out.url'])
  // No other way to it, whatever the receiver: `http` reached and `fetch` called only at those calls, and `$` never cast.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*http\b/g) ?? []).length, fetches.length)
  assert.equal(SOURCES.flatMap(httpReached).length, fetches.length)
  assert.equal(SOURCES.flatMap(fetchCalled).length, fetches.length)
  assert.deepEqual(SOURCES.flatMap(castsOf$), [])
  // Those addresses are set once, when the outbox is made from the option read at load: the point's comes from the
  // records' own (metricsOf, which tests/export.test.tsx holds).
  assert.equal((REGISTER.match(/\.(?:url|points)\s*=(?!=)/g) ?? []).length, 0)
  assert.deepEqual([...REGISTER.matchAll(/outboxTo\(([^)]*)\)/g)].map(m => m[1]), ['url: string', 'limits.otlp'])
  const outbox = fnOf(fileOf('records.ts'), 'function outboxTo(')
  assert.match(outbox, /\{ url, points: metricsOf\(url\),/)
  assert.deepEqual([...REGISTER.matchAll(/\botlp: ([^,}\n]+)/g)].map(m => m[1].trim()), ["''", 'endpointOf(options.otlpEndpoint)'])
  assert.equal((REGISTER.match(/\botlp\s*=/g) ?? []).length, 0)
  // The session's id is asked in that same place, and the pure part asks the engine nothing.
  assert.equal(SOURCES.flatMap(source => source.match(/\$\s*\.\s*session\s*\.\s*id\b/g) ?? []).length, 1)
  assert.equal((EXPORT.match(/\$\s*[.[(]/g) ?? []).length, 0)
  assert.doesNotMatch(EXPORT, /from 'claude-code'/)
})

test('otlpEndpoint, the one address, is empty by default in both manifests, so the mod sends nothing until a person gives one', () => {
  for (const file of ['.claude-plugin/plugin.json', 'mod/.claude-plugin/plugin.json']) {
    const config = JSON.parse(readFileSync(join(ROOT, file), 'utf8')).userConfig
    assert.equal(config?.otlpEndpoint?.default, '', `${file}: otlpEndpoint is not empty by default`)
  }
})

test('no call type the mod makes could open a port: none in tests/allowed-calls.txt names a listen, a serve, a socket, a port, a bind or the net', () => {
  // docs.spec holds that each call type is placed by what it reaches, in the README's What it can reach.
  const calls = readFileSync(join(ROOT, 'tests/allowed-calls.txt'), 'utf8').split('\n').filter(Boolean)
  assert.ok(calls.length > 0)
  assert.deepEqual(calls.filter(call => /listen|serve|socket|port\b|bind|\.net\b/i.test(call)), [])
})

test('an agent\'s report is read to send only when otlpReports is exactly true, and goes only as found', () => {
  // The switch is set once, at load, from the option and only where records go at all.
  assert.deepEqual([...REGISTER.matchAll(/^.*\botlpReports\b.*$/gm)].map(m => m[0].trim()), ['reports: reportsOn(options.otlpReports, endpointOf(options.otlpEndpoint)),'])
  assert.match(REGISTER, /let limits = \{[^\n]*\breports: false \}/)
  // Read in two places: behind the sending's read of the reports, and in what /skyggn-grafana says.
  assert.deepEqual([...REGISTER.matchAll(/^.*\blimits\.reports\b.*$/gm)].map(m => m[0].trim()), [
    'if (limits.reports) real.reports = await read($, reports)',
    'return { text: grafanaSays({ endpoint: out.url, reports: limits.reports, grafana: limits.grafana, grafanaGiven: limits.grafanaGiven, sent, sessionId, waiting: out.waiting.recs.length, dropped: out.waiting.dropped, redirected: out.redirected, proxied: limits.proxied }) }',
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
  assert.match(sending, /const isPointing = out\.waiting\.recs\.length === 0 && out\.wait === 0 && isAtWork && isPointDue\(out\.pointed\.get\(out\.sessionId\), now\) && isPointDue\(out\.askedAt, now\)\n  if \(out\.busy \|\| now < out\.until \|\| \(out\.waiting\.recs\.length === 0 && !isPointing\)\) return\n  if \(isPointing\) out\.askedAt = now\n(?:  \/\/[^\n]*\n)*  let proxied: boolean\n  try \{\n    proxied = await answerBy\(\$, askProxied\(\$, out\.url\), ID_WAIT_MS\)\n  \} catch \{\n    if \(isPointing\) return\n    out\.wait = backoff\(out\.wait\)\n    out\.until = now \+ out\.wait\n    await flipped\(\$, out, false, now\)\n    return\n  \}\n  if \(proxied !== limits\.proxied\) \{\n    limits\.proxied = proxied\n    \$\.ui\.invalidate\('ui\.render'\)\n  \}\n  if \(proxied\) \{\n    out\.until = now \+ RETRY_MAX_MS\n    return\n  \}\n(?:  \/\/[^\n]*\n)*  const sessionId = await answerBy\(\$, askId\(\$\), ID_WAIT_MS\)\n/)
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
    "const told = toldOf(limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN, shownAt, isDemo ? 'demo' : limits.usage ? undefined : 'usage')",
    'for (const line of shownLines(await read($, usageShown), shownAt, look)) {',
  ])
  // What the extra labels write beyond the foot is read where it is written, and by the Backdrop alone, only while a
  // label it draws needs it.
  assert.deepEqual([...REGISTER.matchAll(/^.*\bread\(\$, usageExtra\).*$/gm)].map(m => m[0].trim()), [
    'const heldExtra = await read($, usageExtra)',
    'const extra = limits.usage && !isDemo && needsExtra(scene, asked) ? await read($, usageExtra) : NO_EXTRA',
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
// The one line that reads the environment: each value goes from the engine straight into isProxied, whose answer is
// yes or no.
const ASKS_PROXY = `return isProxied(url, [${['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'].map(name => `await $.env.get('${name}')`).join(', ')}], [await $.env.get('NO_PROXY'), await $.env.get('no_proxy')])`

test('the environment is read on one line, the eight proxy variables alone, and each value goes only into a judgment that hands back yes or no; it is asked right before each send', () => {
  assert.deepEqual(FILES.flatMap((file, i) => codeOf(SOURCES[i]).filter(line => nounReach('env')(line) || /\bprocess\b|\bBun\b/.test(bareOf(line))).map(line => `${file}: ${line}`)), [`hooks/records.ts: ${ASKS_PROXY}`])
  assert.deepEqual(takenOut('env'), [])
  assert.match(EXPORT, /\nexport function isProxied\(endpoint: string, proxies: \(string \| undefined\)\[\], spared: \(string \| undefined\)\[\]\): boolean \{\n  const \{ hostname \} = new URL\(endpoint\)\n  const names = [^\n]*\n  const isNamed = [^\n]*\n  const isSpared = [^\n]*\n  return proxies\.some\(Boolean\) && !isSpared\n\}\n/)
  // Asked in the sending alone, and nothing goes past it while a proxy could carry it: both sends stand after its return.
  assert.deepEqual(linesNaming(REGISTER, /\baskProxied\b/), ['async function askProxied($: EngineInterface, url: string): Promise<boolean> {', 'proxied = await answerBy($, askProxied($, out.url), ID_WAIT_MS)'])
  const sending = fnOf(fileOf('records.ts'), 'async function sendRecords(')
  const held = sending.indexOf('\n  if (proxied) {\n    out.until = now + RETRY_MAX_MS\n    return\n  }\n')
  assert.ok(held > sending.indexOf('askProxied('), 'no return where a proxy could carry it')
  for (const send of ['sendPoints($, out, [sessionId], now)', '$.http.fetch(out.url,']) assert.ok(sending.indexOf(send) > held, send)
  // What waits meanwhile is held to the most that waits while sending fails.
  assert.ok(sending.includes('\n  const limit = out.wait > 0 || limits.proxied ? WAITING_KEPT : Infinity\n'))
})

// The calls on the engine awaited with no bound, each by its function and why it holds no command's reply, start,
// reset, poller, sweep or sender past a bound.
const UNBOUND_CALLS = [
  ...UNBOUNDED_BY_NAME,
  { file: 'records.ts', fn: 'async function askId(', line: "return String((await $.session.id()) ?? '')",
    why: 'every caller bounds it: each askId goes through inTime or answerBy (the test above)' },
  { file: 'records.ts', fn: 'async function askProxied(', line: ASKS_PROXY,
    why: 'its one caller, sendRecords, waits for it through answerBy' },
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

test('every http fetch in hooks/ asks not to follow a redirect: redirect: \'manual\' at the top of its init object', () => {
  // What a redirect then does (the sending stops for the load: no retry, no point) is tests/export.test.tsx's.
  const inits = FILES.flatMap((file, i) => fetchInits(SOURCES[i]).map(args => ({ file, args })))
  // Every fetch the counts above see is read here.
  assert.ok(inits.length > 0)
  assert.equal(inits.length, SOURCES.flatMap(fetchCalled).length)
  assert.deepEqual(inits.filter(({ args }) => !asksManual(args)).map(({ file, args }) => `${file}: ${args}`), [])
  for (const fault of ['$.http.fetch(url, { method: \'POST\', body })', "$.http.fetch(url, { method: 'POST', redirect: 'follow' })", "$.http.fetch(url, { headers: { redirect: 'manual' }, body })", "$.http.fetch(url, { body }) // redirect: 'manual'",
    "$.http.fetch(url, {\n  body,\n  // redirect: 'manual',\n})", '$.http.fetch(url)', "$.http.fetch(url, { redirect: manual })", "$.http.fetch(url, { body } as HttpInit)", "$.http.fetch(url, { body, redirect: 'manual' } as unknown)"]) assert.ok(fetchInits(fault).some(args => !asksManual(args)), fault)
  for (const plain of ["$.http.fetch(url, { method: 'POST', body, redirect: 'manual' })", "$.http.fetch(url, { method: 'POST', body, redirect: 'manual' } as HttpInit)", "$.http.fetch(url, { redirect: \"manual\", method: 'POST' })", "$.http.fetch(url, {\n  headers: { a: 'b' },\n  redirect: 'manual',\n})"]) assert.ok(fetchInits(plain).every(asksManual), plain)
})

test('the store is reached only in picks.ts, on any receiver, and each reach is a get or a set under one of two fixed keys: the fold\'s tidy presses by thread, and the default for new threads', () => {
  // What is kept under each key, and when, is the mod's tests' (tests/fold.test.tsx and the backdrop tests).
  const store = nounReach('store')
  assert.deepEqual(reaching(store).filter(line => !line.startsWith('hooks/picks.ts: ')), [])
  assert.deepEqual(takenOut('store'), [])
  // In picks.ts, every word store in the code is the engine's store, called with a key by its name.
  const code = codeOf(fileOf('picks.ts')).map(bareOf).join('\n')
  const calls = [...code.matchAll(/\$\s*\.\s*store\s*\.\s*(get|set)\s*\(\s*(\w+)/g)].map(m => m[2])
  assert.equal(calls.length, (code.match(/\bstore\b/g) ?? []).length)
  assert.deepEqual([...new Set(calls)].sort(), ['LOOK_DEFAULT', 'PICKS'])
  // Each key is a fixed text, set once, in picks.ts alone.
  for (const key of ['PICKS', 'LOOK_DEFAULT']) {
    assert.deepEqual(filesWith(new RegExp(`\\b${key}\\s*=(?!=)`, 'g'), true), { 'hooks/picks.ts': 1 }, key)
    assert.match(fileOf('picks.ts'), new RegExp(`\\nconst ${key} = '[\\w-]+'\\n`), key)
  }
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
