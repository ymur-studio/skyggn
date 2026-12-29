// The backdrop check's pure part (scripts/backdrop-check.mjs): what the probe's clear answered, read off a
// screen or a print run; the error lines of a screen or a debug log; the store's entries; and what the
// runs seen come to, claim by claim. Held by scripts/specs/backdrop-check.spec.mjs.

// The engine's reasons for a clear, as 2.1.330 and later give them, and the probe's own line where the
// build has no theme (its clear throws a TypeError there).
export const CLEARED = 'the theme is cleared'
export const NONE_STOOD = 'no theme stood, so nothing was cleared'
export const NO_THEME = 'this build has no theme'
// The first build with the engine's theme (THEME_FROM in scripts/lib/builds.sh).
export const THEME_FROM = '2.1.330'

// Whether a version (three numbers, more after them ignored) is THEME_FROM or later. No version is older.
export function hasTheme(version) {
  const have = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version ?? ''))
  if (!have) return false
  const from = THEME_FROM.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (Number(have[i + 1]) !== from[i]) return Number(have[i + 1]) > from[i]
  return true
}

// The probe's answers on a screen or in a print run's output, oldest first: each the lines between
// `backdrop-probe says <n>` and `backdrop-probe done`, as `{ n, id, clears }`, n counting the probe's answers. On a screen with the pane docked,
// only the text left of its bar is read; the transcript's `⎿` and the `backdrop-probe: ` the engine puts
// before a command's text are taken off.
export function probeAnswers(text) {
  const lines = String(text ?? '').split('\n').map(line => {
    const bar = line.indexOf('│')
    return (bar >= 0 ? line.slice(0, bar) : line).replace(/^\s*⎿?\s*/, '').replace(/^backdrop-probe: /, '').trimEnd()
  })
  const answers = []
  let open
  for (const line of lines) {
    const says = /^backdrop-probe says (\d+)$/.exec(line)
    if (says) open = { n: Number(says[1]), id: '', clears: [] }
    else if (line === 'backdrop-probe done' && open) {
      answers.push(open)
      open = undefined
    } else if (open) {
      const id = /^id: (.+)$/.exec(line)
      const clear = /^clear: (.*)$/.exec(line)
      if (id) open.id = id[1]
      if (clear) open.clears.push(clear[1])
    }
  }
  return answers
}

// The lines of a screen that say something failed: a module that did not load, an error, a throw.
export function screenErrors(screen) {
  return String(screen ?? '').split('\n').map(line => line.trim()).filter(line => /\berror\b|\bthrew\b|\bfailed\b|did not load|not loaded:/i.test(line))
}

// A line the engine writes of a mod: `skyggn@…`, `[skyggn]`, and the probe's the same. A path that
// holds a mod's name is not a mod's line.
const OF_A_MOD = /\b(?:skyggn|backdrop-probe)@|\[(?:skyggn|backdrop-probe)\]/
// The engine's own `[ERROR]` lines, which say nothing of a mod: a native build's check of its own
// install, which looks for the `claude` command in the home's `.local/bin` whatever build runs. Each
// pattern takes a whole line: its stamp, the one message, and at most one reason in parentheses.
export const ENGINE_LINES = [/^(?:\S+ )?\[ERROR\] install check: claude command at (?:\S.*)?\/claude missing or broken(?: \([^()]*\))?$/]

// The lines of a debug log, read before the session is told to go, that say something failed: each
// `[ERROR]` line but the engine's own of ENGINE_LINES, and each `[WARN]` line the engine writes of a
// mod. An `[ERROR]` or `[WARN]` line that names a mod is kept whatever else it says; the engine's own
// notes of a folder it did not find stay out.
export function debugErrors(log) {
  const engines = line => !OF_A_MOD.test(line) && ENGINE_LINES.some(pattern => pattern.test(line.trimEnd()))
  return String(log ?? '').split('\n').filter(line => (/\[ERROR\]/.test(line) && !engines(line)) || (/\[WARN\]/.test(line) && OF_A_MOD.test(line)))
}

// The look fold's kept presses in a store file's text: the entries under the one key, or none when the
// file is not there (`text` undefined) or holds no list under it.
export function storeEntries(text) {
  if (text === undefined) return undefined
  try {
    const held = JSON.parse(text)['look-picks-1']
    return Array.isArray(held) ? held : []
  } catch {
    return []
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const said = clear => (clear === undefined ? 'nothing' : `"${clear}"`)
const plain = errors => (errors.length ? `an error line: ${errors[0].trim().slice(0, 160)}` : '')

// One interactive session's own faults beside its claim: an error line, a foot without the version.
function sessionFaults(run, version) {
  if (!run) return ['it did not run']
  if (run.broke) return [run.broke]
  const faults = []
  if (!run.foot) faults.push(`the pane's foot did not say skyggn ${version}`)
  const errors = [...run.screenErrors, ...run.debugErrors]
  if (errors.length) faults.push(plain(errors))
  return faults
}

// What the runs seen on a build with a theme come to, each claim in words. `seen` holds the version of
// the mod and of the engine, the model requests, the processes left, and the runs: `aurora` (backdrop at
// aurora, colors its own), `palette` (the same with backdropColors at palette), `none` (no option), each
// interactive with `clears` (before the press, then after it), `id`, `picked`, `storeAtStart` and `store`
// (entries, or undefined when there is no file), `foot`, `screenErrors`, `debugErrors`; and `printWith`,
// `printNone`, print runs with `clears`, `code` and their errors.
function themedClaims(seen) {
  const { aurora, palette, none, printWith, printNone } = seen.runs
  const claims = []
  const claim = (name, faults, words) => claims.push({ name, ok: faults.length === 0, words: faults.length ? `${name}: ${faults.join('; ')}` : words })

  // 1. The put-back, then its absence, read only once the presence was shown.
  const back = aurora?.clears?.[0]
  const putBack = [...sessionFaults(aurora, seen.version), ...(back === CLEARED ? [] : [`a clear after a start with backdrop at aurora answered ${said(back)}, not "${CLEARED}": the start put no theme back`])]
  claim('the put-back at a start', putBack, `with backdrop at aurora, a clear after the start answered "${CLEARED}"`)
  const gone = none?.clears?.[0]
  const absence = putBack.length ? ['not read, since the put-back was not shown first'] : [
    ...sessionFaults(none, seen.version),
    ...(gone === NONE_STOOD ? [] : [`with no option a clear after the start answered ${said(gone)}, not "${NONE_STOOD}": a theme stood that nothing asked for`]),
    ...(none?.storeAtStart === undefined ? [] : ['with no option a store file stood after the start']),
  ]
  claim('no theme without the option', absence, `with no option, the same clear answered "${NONE_STOOD}" and no store file stood`)

  // 2. backdropColors at palette: the put-back stands, a palette press sets the theme again and is kept
  // as the palette alone; at its own the same press sets nothing (read once the set again was shown).
  const kept = (run, what) => {
    if (!run || run.broke) return []
    if (!run.picked) return [`${what}: no palette was picked`]
    if (run.store === undefined) return [`${what}: no store file after the palette press`]
    const mine = run.store.filter(([at]) => at === run.id)
    if (run.store.length !== 1 || mine.length !== 1) return [`${what}: the store held ${run.store.length} entries, ${mine.length} of them this thread's (${run.id || 'no id'})`]
    return same(mine[0][1], { palette: run.picked }) ? [] : [`${what}: the store's entry held ${JSON.stringify(mine[0][1])}, not the palette alone (${JSON.stringify({ palette: run.picked })}): an option was kept as a press`]
  }
  const put = palette?.clears?.[0]
  const again = palette?.clears?.[1]
  const colors = [
    ...sessionFaults(palette, seen.version),
    ...(put === CLEARED ? [] : [`with backdropColors at palette a clear after the start answered ${said(put)}, not "${CLEARED}"`]),
    ...(again === CLEARED ? [] : [`a palette press at palette set no theme again: the clear after it answered ${said(again)}`]),
    ...kept(palette, 'at palette'),
  ]
  claim('the put-back with colors at palette', colors, `with backdropColors at palette the put-back stood, a palette press (${palette?.picked}) set the theme again, and the store kept {"palette":"${palette?.picked}"} alone for this thread`)
  const ownAgain = aurora?.clears?.[1]
  const own = colors.length ? ['not read, since the put-back with colors at palette was not shown first'] : [
    ...(ownAgain === NONE_STOOD ? [] : [`a palette press with colors at its own set a theme: the clear after it answered ${said(ownAgain)}`]),
    ...kept(aurora, 'at its own'),
  ]
  claim('a palette press at its own sets nothing', own, `at its own the same press set nothing (the clear after it answered "${NONE_STOOD}") and the store kept the palette alone`)

  // 3. Print mode: the start puts the theme back there too, and none with no option.
  const printFaults = (run, want, what) => {
    if (!run) return [`${what}: it did not run`]
    if (run.broke) return [`${what}: ${run.broke}`]
    return [
      ...(run.code === 0 ? [] : [`${what}: exit ${run.code}`]),
      ...(run.clears[0] === want ? [] : [`${what}: the clear answered ${said(run.clears[0])}, not "${want}"`]),
      ...(run.errors.length ? [`${what}: ${plain(run.errors)}`] : []),
    ]
  }
  const printBack = printFaults(printWith, CLEARED, 'with backdrop at aurora')
  claim('print mode', [...printBack, ...(printBack.length ? ['with no option: not read, since the put-back was not shown first'] : printFaults(printNone, NONE_STOOD, 'with no option'))],
    `in print mode (-p) the same: "${CLEARED}" with the option, "${NONE_STOOD}" without, exit 0 both`)
  return claims
}

// What the runs seen on a build with no theme come to: one interactive run and one print run, both with
// backdrop at aurora and backdropColors at palette. It proves no put-back, and says so.
function olderClaims(seen) {
  const { older, printOlder } = seen.runs
  const claims = []
  const claim = (name, faults, words) => claims.push({ name, ok: faults.length === 0, words: faults.length ? `${name}: ${faults.join('; ')}` : words })
  claim('a start with the option on a build with no theme', [
    ...sessionFaults(older, seen.version),
    ...(older?.clears?.[0] === NO_THEME ? [] : [`the probe's clear answered ${said(older?.clears?.[0])}, not "${NO_THEME}"`]),
    ...(older?.storeAtStart === undefined ? [] : ['a store file stood after the start']),
  ], `with backdrop at aurora and backdropColors at palette the session started, the foot said skyggn ${seen.version}, no error line, no store file, and the probe found no theme`)
  claim('print mode on a build with no theme', !printOlder ? ['it did not run'] : printOlder.broke ? [printOlder.broke] : [
    ...(printOlder.code === 0 ? [] : [`exit ${printOlder.code}`]),
    ...(printOlder.clears[0] === NO_THEME ? [] : [`the probe's clear answered ${said(printOlder.clears[0])}, not "${NO_THEME}"`]),
    ...(printOlder.errors.length ? [plain(printOlder.errors)] : []),
  ], 'in print mode (-p) it ended exit 0 with no error line')
  return claims
}

// The check's result: failed when a claim failed (the failed ones are the why), else passed on a build
// with a theme, and skipped on one without, since a run there proves no put-back. Model requests, a
// process left running and a build whose theme the probe contradicts each fail it.
export function judge(seen) {
  const themed = hasTheme(seen.engine)
  const claims = themed ? themedClaims(seen) : olderClaims(seen)
  const probeSays = Object.values(seen.runs).flatMap(run => run?.clears ?? [])
  if (themed && probeSays.includes(NO_THEME)) claims.push({ name: 'the build', ok: false, words: `the build: Claude Code ${seen.engine} is ${THEME_FROM} or later, yet the probe found no theme` })
  if (!themed && probeSays.some(clear => clear === CLEARED || clear === NONE_STOOD)) claims.push({ name: 'the build', ok: false, words: `the build: Claude Code ${seen.engine} is before ${THEME_FROM}, yet the probe's clear was answered` })
  if (seen.modelRequests > 0) claims.push({ name: 'the model', ok: false, words: `the model: ${seen.modelRequests} model requests reached the stand-in` })
  // null where pgrep gave no answer (leftOf in install-check.mjs)
  if (!Array.isArray(seen.left)) claims.push({ name: 'the tidy-up', ok: false, words: 'the tidy-up: what still runs was not read' })
  else if (seen.left.length) claims.push({ name: 'the tidy-up', ok: false, words: `the tidy-up: still running at the end: ${seen.left.join(', ')}` })
  const failed = claims.filter(c => !c.ok)
  const tail = `${themed ? `the foot said skyggn ${seen.version} in each session, and no error line stood on a screen, in a print run or in a debug log; ` : ''}${seen.requests} API requests, 0 to the model; no claude it started was left running`
  if (failed.length) return { status: 'failed', why: failed.map(c => c.words).join('; '), claims }
  if (!themed) return { status: 'skipped', why: `Claude Code ${seen.engine} has no theme, so the put-back is not proved on it: ${claims.map(c => c.words).join('; ')}; ${tail}`, claims }
  return { status: 'passed', why: `Claude Code ${seen.engine}: ${claims.map(c => c.words).join('; ')}; ${tail}`, claims }
}
