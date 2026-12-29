// setup: the first steps, asking before each. `setupCmd(words, flags)` is what
// `node scripts/grafana.mjs setup` runs: `words` are the words after the command, `flags` the
// parser's values.
//
// Four steps, each asked first, each skipped when what it does is done already:
//   1. the mod: CLAUDE_CODE_PLUGIN_DIRS in Claude Code's settings names this folder (with doctor's
//      claude line first where no claude is on the PATH, and its line for a clone on a Windows drive);
//   2. the stack: `start --native` or `start --docker`, which asks its own question about the keys;
//      where the native stack runs also alloy alone (`alone`): `token`, three answers, then `start --stores off
//      --to … --native`, which asks what to send; on a machine that runs alloy alone, that again;
//   3. a remote (in a terminal, on a stack that is up): `token`, three answers, then `start --to`;
//      with alloy alone, nothing: it sends to the remote already;
//   4. the dashboards in Grafana Cloud: the stack's own page, and `cloud push` for the person to run
//      in their own terminal, once for each Cloud stack (where alloy alone just started, start's own
//      last lines have named it); setup never runs it.
// `--yes` does 1 and 2 asking nothing, never picks alloy alone, and never does 3. Without a terminal
// and without `--yes` it refuses and writes nothing. A Ctrl-C stops it; what is done stays, and every
// child it waits on is ended first. Once the input has ended (Ctrl-D), each later question is
// answered as at its end.
//
// The parts:
//   gate(facts, flags)              the line setup refuses with before anything, or null
//   settingsStep, stackStep, remoteStep (facts, flags)  each step's choice, pure: skip, refuse or ask
//   plan(facts, flags)              all four, for a whole state
//   promptWords(refusal)            a refusal worded for a flag, worded for an answer to a prompt
//   doneLine(left)                  the last line, from what step 1 left and whether a Claude Code is here
//   runSetup(io)                    the run, every outside thing through `io` (setupIo makes the real one)
//   stepRunner(...)                 a step's child: the terminal handed over, a Ctrl-C passed on
//
// Only node: modules and this folder's own, and nothing newer than Node 18, so its line about an
// older Node can be printed on one.
import { spawn } from 'node:child_process'
import { accessSync, chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir, release } from 'node:os'
import { delimiter, dirname, join, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { endChildren, holdGroup, run, signalGroup, stopOnSignals } from './child.mjs'
import {
  HERE, INSIDE_INSTALLED, INSTALLED_ID, INTEL_NODE, IN_WSL, NATIVE_ON, TRANSLATED, intelNeeds, intelNoDocker, asksTranslated, intelRefusal, macNative, translatedSays, volumesUnseen, alloyOf, downloadOf, runsNatively, systemOf, cloneOffLine, LABEL_RULE, TOKEN_COMMAND, WINDOWS_SIDE, claudeAbsent, copiesOf, insideInstalled, composeProjectOf, config, configDirRefusal, desktopFolders, dockerFix, dockerLink, dockerVerdict, gb, holdsVolumes, labelRefusal, mb,
  nativeDataIn, nodeLine, nodeOld, normalUrl, onWindowsSide, parseSettings, readSaved, readsItsOwn, settingsOn, shellArg, startWay, storesRefusal, toRefusal, tokenFileOf, userRefusal, wayNeedsVolumes,
} from './grafana.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLI = join(ROOT, 'scripts', 'grafana.mjs')
const COMMAND = 'node scripts/grafana.mjs'
const DOCTOR = `${COMMAND} doctor says where things are`
const KEY = ['env', 'CLAUDE_CODE_PLUGIN_DIRS']
const KEY_NAME = 'CLAUDE_CODE_PLUGIN_DIRS'
// the copy of the settings file as it was before setup first changed it, beside the grafana command's
export const COPY_SUFFIX = '.before-skyggn-setup'
// The heading step 4 points at, on the stack's own page.
export const CLOUD_HEADING = 'The dashboards in Grafana Cloud'
// How long setup waits on each answer it asks for itself (status --json, Docker), in ms; a step's
// child (start, token) is waited on as long as it runs.
export const WAITS = { status: 200000, compose: 15000, info: 20000, volumes: 20000 }
// A wait not answered in this many ms gets a line saying what setup waits on, and for how long.
export const SLOW_AFTER_MS = 2000
// After a second Ctrl-C a step's child gets SIGTERM, then SIGKILL this much later.
export const KILL_AFTER_MS = 5000
// How many answers a prompt takes before the step gives up.
export const TRIES = 3

// --- what setup says ---

export { nodeLine }
// `system` as SYSTEMS keys it: the native stack's download is that system's, and named only where it runs.
export const noTerminal = (system = HERE) => {
  const d = downloadOf(system)
  const way = `${d.native ? `natively about ${mb(d.native)} MB downloaded once, or ` : ''}under Docker images that take about ${gb(d.images)} GB on disk`
  return `no terminal to ask on: run setup in your own terminal to be asked at each step. setup --yes asks nothing: it loads the mod, starts the stack (${way}; five programs left running) and writes the export keys, so every new Claude Code session sends to it; a remote is set up in a terminal`
}
// The same, where the config file has the stores off: --yes starts alloy alone again.
export const NO_TERMINAL_ALONE = 'no terminal to ask on: run setup in your own terminal to be asked at each step. setup --yes asks nothing: it loads the mod, starts alloy alone again (one program left running, sending to the remote saved) and writes the export keys, so every new Claude Code session sends to it'
export const stopLine = at => `setup stopped${at ? ` at ${at}` : ''}: what is done stays; ${DOCTOR}`
const STEP = { settings: 'step 1 (the mod)', stack: 'step 2 (the stack)', remote: 'step 3 (the remote)' }
const nativeWords = system => `natively (no Docker; about ${mb(downloadOf(system).native)} MB downloaded once)`
const DOCKER_WORDS = `under Docker (images that take about ${gb(downloadOf().images)} GB on disk)`
const REMOTE_LATER = `${COMMAND} token, then ${COMMAND} start --to <address> --user <id> --label <name> (docs/runbook.md, 6)`
// Alloy alone, as step 2 offers it where the native stack runs: the line said before the question.
export const aloneLine = system => `alone: only Grafana Alloy runs here, sending to a remote such as Grafana Cloud, which keeps the history (about ${mb(downloadOf(system).alloy)} MB downloaded once)`
// The heading of step 2 where alloy alone is offered, and of step 3 once it is the way.
const STACK_HEADING = 'the local Grafana stack, which keeps the history'
const STACK_OR_ALONE = 'the history: the local Grafana stack keeps it, or alloy alone sends it to a remote'
// The heading of step 2 on a machine whose config file has the stores off.
const ALONE_HEADING = 'alloy alone, which sends the history to a remote'
const ALONE_REMOTE = 'the remote, such as Grafana Cloud, which keeps the history'
export const ALONE_SENDS = 'alloy alone sends to it: share and label change it'
// `extra`: the words start needs before --stores off where the config file makes a refusal of it.
const aloneLater = (extra = '') => `alloy alone is not started: ${COMMAND} token, then ${COMMAND} start ${extra}--stores off --to <address> --user <id> --label <name> starts it`
const ALONE_LATER = aloneLater()
// Step 3 once alloy alone was picked at step 2 and not started there.
export const ALONE_NOT_STARTED = 'alloy alone is not started: the line at step 2 says what starts it'
// What a label is for, said before its question where a blank means none.
export const NO_LABEL = 'with no label, the Machine menu leaves this machine out, and its memory and load land on one line with any other machine\'s that has none'
export const MENU_LATER = 'the Machine menu lists this machine once one of its new sessions has sent usage'
// Setup's stop where start refused alloy alone before it saved anything, `token` the token file
// setup wrote on the way, which stays: the line to type is setup again.
export const aloneStopped = (at, token) => `setup stopped at ${at}: alloy alone is not started, and start saved nothing (its line above says why); what is done stays${token ? `, the token in ${token} too` : ''}; ${COMMAND} setup asks again`
// Setup's stop where token wrote no token (a blank, Ctrl-D, a file it may not write): its line says why.
export const tokenStopped = at => `setup stopped at ${at}: no token written (token's line above says why); what is done stays; ${COMMAND} setup asks again`
// Said once alloy alone is picked, before start asks what to send.
const ASKS_NEXT = `start asks next what to send: where another machine sends to the same stack, ${COMMAND} share there says its list`
// The dashboards in Grafana Cloud are the stack's, not the machine's: the command that puts them
// there, for the person to run, never run by setup.
export const CLOUD_ONCE = `they go to each Cloud stack once, from any one machine, and again after an update of skyggn: ${COMMAND} cloud push in your own terminal; a stack that has them needs nothing from this one`

// This machine as a person names it; in WSL the Linux and its CPU in brackets.
export function systemName({ platform, arch, wsl }) {
  const cpu = arch === 'x64' ? 'x86_64' : arch
  if (platform === 'darwin') return `macOS ${cpu}`
  if (platform === 'linux') return wsl ? `${IN_WSL} (Linux ${cpu})` : `Linux ${cpu}`
  return `${platform} ${cpu}`
}
const tilde = (path, home) => (home && (path === home || path.startsWith(home + sep)) ? `~${path.slice(home.length)}` : path)
// A command line setup prints, each word as a shell takes it.
export const commandLine = args => [COMMAND, ...args.map(shellArg)].join(' ')

// --- before anything ---

// The flags setup takes; any other the parser knows is refused by name (its value is never printed).
const OWN = ['yes', 'native', 'docker']

// The line setup refuses with before it asks, reads or writes anything; null when it may go on.
// `facts`: `{ words, node, tty, alone }`, `alone` true where the config file has the stores off.
export function gate(facts, flags) {
  if (facts.words?.length) return `setup takes no words (not shown): ${COMMAND} setup [--yes] [--native | --docker]`
  const other = Object.keys(flags ?? {}).filter(k => flags[k] !== undefined && !OWN.includes(k))
  if (other.length) return `setup takes --yes, --native and --docker alone, not ${other.map(k => `--${k}`).join(', ')}`
  if (flags?.native && flags?.docker) return '--docker and --native: choose one'
  if (nodeOld(facts.node)) return nodeLine(facts.node)
  if (!facts.tty && !flags?.yes) return facts.alone ? NO_TERMINAL_ALONE : noTerminal(facts.system)
  return null
}

// --- step 1: the mod in Claude Code's settings ---

// What the settings say of this folder, read by `read` (`{ exists, text }`), each folder named by
// CLAUDE_CODE_PLUGIN_DIRS judged by `real` (a real path, or undefined) and `manifest` (a folder's
// `.claude-plugin/plugin.json`, or null). Never JSON.parse's own words, which quote the file.
export function settingsFacts({ file, shown, env, home, root, read, real, manifest, writeRefusal, wsl = false }) {
  // `windowsSide`: this folder on a Windows drive, seen from WSL, said, and written only
  // when asked; `inside`: this folder is a copy installed by name, which Claude Code replaces at an update
  const here = real(root) ?? root
  const facts = { file, shown, home, windowsSide: Boolean(wsl) && onWindowsSide(here), inside: insideInstalled(here, env, home, real) }
  if (facts.inside) return facts
  const configDir = configDirRefusal(env)
  if (configDir) return { ...facts, configDir }
  const { exists, text } = read(file)
  facts.exists = exists
  facts.text = text
  let data
  try {
    data = parseSettings(text ?? '', shown)
  } catch (err) {
    return { ...facts, error: err.message }
  }
  if (data.env !== undefined && (data.env === null || typeof data.env !== 'object' || Array.isArray(data.env))) {
    return { ...facts, error: `env in ${shown} is not an object: nothing written; edit the file` }
  }
  const value = data.env?.[KEY_NAME]
  if (value !== undefined && typeof value !== 'string') return { ...facts, error: `env.${KEY_NAME} in ${shown} is not a list of folders: nothing written; edit the file` }
  const refused = writeRefusal(file)
  if (refused) return { ...facts, error: refused }
  // the copy installed by name, on in these settings: this folder, once named, loads in its place,
  // unless the settings turn a clone off (enabledPlugins), which setup leaves as it is
  const { installed, cloneOff } = copiesOf(data)
  Object.assign(facts, { installed, cloneOff })
  // `own`: this clone's own plugin folder, mod/, which setup replaces with this folder, the clone's root
  const modAt = real(join(here, 'mod'))
  const entries = String(value ?? '').split(delimiter).filter(Boolean).map(raw => {
    const path = raw === '~' ? home : raw.startsWith('~/') ? join(home, raw.slice(2)) : resolve(raw)
    const at = real(path)
    const m = at && at !== here ? manifest(at) : null
    const skyggn = m?.name === 'skyggn' ? { version: typeof m.version === 'string' ? m.version : 'version unknown' } : null
    const own = Boolean(at && modAt && at === modAt && skyggn)
    return { raw, path, here: at === here, own, skyggn: own ? null : skyggn }
  })
  return { ...facts, value, entries }
}

// What step 1 says where skyggn installed by name is on: this folder takes its place.
export const INSTEAD_LINE = `this folder takes the place of skyggn installed by name (${INSTALLED_ID}), whose options and saved picks stay with it`

// Step 1's choice: `{ skip }`, `{ refuse, fatal }` or `{ ask, value, force, lines, no, other, own }`
// (`no` the line after a no, `other` the other skyggn a no leaves named, `own` true where a no leaves
// this clone's own mod/ named, which loads); a skip or an ask has `off`
// too where the settings turn a clone off, the line that says this folder does not load. Every
// refusal of this step stops setup: a mod that does not load, or a file setup must not write, is the
// first thing to fix. A folder on a Windows drive is written only when asked: --yes refuses it.
export function settingsStep(s, flags, root) {
  if (s.inside) return { refuse: INSIDE_INSTALLED, fatal: true }
  if (s.configDir) return { refuse: s.configDir, fatal: true }
  if (s.error) return { refuse: s.error, fatal: true }
  const cloneOff = s.cloneOff ? cloneOffLine(s.shown, s.installed) : undefined
  const off = cloneOff ? { off: cloneOff } : {}
  if (s.entries.some(e => e.here)) return { skip: cloneOff ? cloneOffLine(s.shown, s.installed, true) : `${s.shown} already names this folder`, ...off }
  if (s.windowsSide && flags.yes) return { refuse: 'setup --yes does not write a folder on a Windows drive: setup in a terminal asks first', fatal: true }
  // said before the question, and under --yes before the write
  const instead = cloneOff ? [cloneOff] : s.installed ? [INSTEAD_LINE] : []
  const others = s.entries.filter(e => e.skyggn)
  if (others.length) {
    const first = others[0]
    if (flags.yes) return { refuse: `${s.shown} names another skyggn, ${first.raw}: setup in a terminal replaces it, or edit the file`, fatal: true }
    // the other skyggns and this clone's own mod/ go, every other folder stays, and this one takes the first one's place
    const kept = s.entries.flatMap(e => (e === first ? [root] : e.skyggn || e.own ? [] : [e.raw]))
    const value = kept.join(delimiter)
    const other = `${first.raw} (${first.skyggn.version})`
    return {
      ask: `replace ${other} with this folder? [y/N] `, value, force: true, lines: [`${s.shown}: ${KEY_NAME} = ${value}`, ...instead],
      no: `nothing written: ${s.shown} still names ${other}, and Claude Code loads one copy at a time; setup again asks again`, other, ...off,
    }
  }
  // this clone's own mod/ loads the same mod: this folder, the clone's root, takes its place, under --yes too
  const own = s.entries.find(e => e.own)
  if (own) {
    const value = s.entries.flatMap(e => (e === own ? [root] : e.own ? [] : [e.raw])).join(delimiter)
    return {
      ask: `replace ${own.raw}, this clone's own plugin folder, with this folder? [y/N] `, value, force: true,
      lines: [`${s.shown}: ${KEY_NAME} = ${value}`, ...instead],
      no: `nothing written: ${s.shown} still names ${own.raw}, this clone's own plugin folder, which loads; setup again asks again`, own: true, ...off,
    }
  }
  const no = 'nothing written: setup again asks again, or add it by hand (docs/runbook.md, 2)'
  if (s.entries.length) {
    const value = [s.value, root].join(delimiter)
    return { ask: 'write it? [y/N] ', value, force: true, lines: [`${s.shown}: ${KEY_NAME} = ${value}`, 'the folders already there stay', ...instead], no, ...off }
  }
  return { ask: 'write it? [y/N] ', value: root, force: false, lines: [`${s.shown}: ${KEY_NAME} = ${root}`, ...instead], no, ...off }
}

// The last line, from what step 1 left and whether a Claude Code runs here: `/skyggn` and the pane
// only where the mod loads from this folder and a Claude Code is here; else what is missing.
// `mod`: `loads` (written, or there already), `not written`, `installed` (not written, and skyggn
// installed by name is on, which loads instead), `other` (another skyggn kept, named), or `off`
// (written, or there already, but the settings turn a clone off: `off` the line that says so).
// `port`: the collector's, for the address the installed copy's own option takes.
export function doneLine({ mod, other, off, claudeHere, version, port }) {
  const doctor = `${COMMAND} doctor says what is here.`
  if (mod === 'off') return `done, but ${off}. ${doctor}`
  if (mod === 'other') return `done, but the settings name ${other} in this folder's place: ${COMMAND} setup again replaces it at step 1. ${doctor}`
  if (mod === 'installed') return `done: skyggn installed by name (${INSTALLED_ID}) loads in new threads and ${readsItsOwn(port)}; to load this folder in its place, ${COMMAND} setup again asks at step 1. ${doctor}`
  if (mod !== 'loads') return `done, but skyggn is not loaded here: ${COMMAND} setup again asks at step 1, or add it by hand (docs/runbook.md, 2). ${doctor}`
  if (!claudeHere) return `done, but no Claude Code runs here yet, as the claude line above says: once one does, its new threads load skyggn, and /skyggn opens the pane. ${doctor}`
  return `done: open a new Claude Code thread; /skyggn opens the pane, and its foot says ${version}. ${doctor}`
}

// --- step 2: the stack ---

// The facts of `status --json` setup reads: all five services up (alloy alone's one, with the stores
// off: `alone`), whose they are, and whether the export and skyggn's sending are on to this stack.
export function stackOf(facts) {
  const services = Array.isArray(facts?.services) ? facts.services : []
  const up = services.length > 0 && services.every(s => s.up === true)
  const whose = services.map(s => s.whose)
  const way = !up ? null : whose.every(w => w === 'this') ? 'native' : whose.every(w => w === 'docker') ? 'docker' : 'other'
  const toHere = text => typeof text === 'string' && text.startsWith('on, to ') && !text.includes('(not this stack)')
  // a native stack of this command's partly up is start's to finish
  const ours = services.filter(s => s.up === true && s.whose === 'this').length
  const [claude, skyggn] = [toHere(facts?.settings?.claude), toHere(facts?.settings?.skyggn)]
  // another's program on the collector's port, which alloy alone cannot start beside
  const collectorTaken = services.some(s => s.service === 'otelcol' && s.up === true && s.whose === 'other')
  return { up, way, ours, exportOn: claude && skyggn, remote: facts?.forward != null, ...(collectorTaken ? { collectorTaken } : {}), ...(facts?.stores === 'off' ? { alone: true } : {}) }
}
const wayWords = way => ({ native: 'natively', docker: 'under Docker', other: 'not started by this command' }[way])

// Step 2's choice. `facts`: `{ platform, arch, wsl, stack, savedWay, docker, volumes, nativeData,
// data, translated }`, `docker` being dockerVerdict's answer, `volumes` true when this command's Docker
// volumes are there, `nativeData` when the native stores hold data, `data` the native stack's
// folder as shown, `translated` an Intel Node on Apple silicon. The default is the way start would take (startWay). `{ skip }`, `{ refuse, fatal }` (fatal under --yes alone:
// a stack that cannot start), `{ run }` with `ask` (a yes or no), or `{ choices, default }` (a way
// to pick), with `notStarted`, the line a skip there ends with, where start would stop too: what
// start says then. Where the native stack runs the choices hold `alone` too, never the default, with `alone` the
// lines its pick says first: `{ refuse }` when start would refuse alloy alone here before anything
// (start's own line), else `{ lines }`. `f.saved` is what the config file remembers. A machine whose
// config file has the stores off (`st.alone`) is asked only about alloy alone.
export function stackStep(f, flags) {
  const st = f.stack
  const native = runsNatively(f)
  // an Intel Node on Apple silicon: beside the native stack, start's own line, and nothing is run;
  // else said once, then on as on an Intel Mac, with a bare start where the person picked no way
  const intel = !native && f.platform === 'darwin' && Boolean(f.translated)
  const beside = intelRefusal({ translated: intel, onFile: (st.ours ?? 0) > 0, docker: flags.docker, saved: f.savedWay, nativeData: f.nativeData })
  if (beside) return { refuse: beside, fatal: Boolean(flags.yes) }
  if (st.alone) return aloneStep(f, flags)
  if (st.up && st.exportOn) return { skip: `the stack is up (${wayWords(st.way)}), and the export is on: start again applies a change` }
  if (st.up) {
    return {
      run: ['start', ...(flags.yes ? ['--yes'] : [])],
      ask: `the stack is up (${wayWords(st.way)}), and the export is off: ${COMMAND} start turns it on, asking before it writes. run it? [y/N] `,
      no: `the export stays off: ${COMMAND} on turns it on`,
    }
  }
  const docker = f.docker ?? {}
  const system = systemName(f)
  const yes = flags.yes ? ['--yes'] : []
  // the WSL name holds a comma, so a comma closes it
  const noDocker = `on ${system}${f.platform === 'linux' && f.wsl ? ',' : ''} the stack runs under Docker: ${docker.why}; ${dockerFix(docker.kind, f)}, then run setup again`
  if (flags.native) {
    if (intel) return { refuse: intelNeeds('--native'), fatal: Boolean(flags.yes) }
    if (!native) return { refuse: `the native stack runs on ${NATIVE_ON} only: leave out --native to use Docker`, fatal: Boolean(flags.yes) }
    return { run: ['start', '--native', ...yes], ask: `start it ${nativeWords(systemOf(f))}? [y/N] ` }
  }
  if (flags.docker) {
    if (!docker.ok) return { refuse: docker.line, fatal: Boolean(flags.yes) }
    return { run: ['start', '--docker', ...yes], ask: `start it ${DOCKER_WORDS}? [y/N] ` }
  }
  const j = startWay({ ours: st.ours ?? 0, saved: f.savedWay, nativeHere: native, verdict: docker, nativeData: f.nativeData, volumes: f.volumes, platform: f.platform })
  const lines = intel ? [INTEL_NODE] : []
  let def = j.way
  let notStarted
  // a Mac's native stack while a docker command does not answer: start runs it as a bare start, which
  // remembers no way, so a later start with Docker answering still finds a stack kept there
  const bare = macNative({ platform: f.platform, nativeHere: native }) && j.by === 'docker down'
  if (j.stop === 'docker' && j.by === 'docker down') {
    // no way remembered, no native data, and a docker command that does not answer: start
    // Docker, or the native stack, which start then remembers
    const fix = `${docker.why}: ${dockerFix(docker.kind, f)} and run setup again`
    if (flags.yes) return { refuse: `${fix}, or setup --native to run the stack natively (which is then remembered)`, fatal: true }
    lines.push(`${fix}, or native to run the stack natively (which is then remembered)`)
    notStarted = `${STOPS_TOO}: ${dockerFix(docker.kind, f)} and run it again, or ${COMMAND} start --native to run the stack natively (which is then remembered)`
    def = 'skip'
  } else if (j.stop === 'docker') {
    // the data is in Docker's volumes: the native stack is another one, with its own
    const then = `the stack last ran under Docker, and ${docker.why}`
    if (flags.yes) return { refuse: `${then}: once Docker answers, run setup again${native ? '; setup --native runs the native stack, with its own data' : ''}`, fatal: true }
    if (!native) return { refuse: `${then}: once Docker answers, run setup again` }
    lines.push(`${then}: once Docker answers, setup starts it again; native starts the native stack, with its own data`)
    notStarted = `${STOPS_TOO}: once Docker answers, run it again; ${COMMAND} start --native runs the native stack, with its own data`
    def = 'skip'
  } else if (j.stop === 'both') {
    const both = `the stack's data is both in ${f.data ?? 'the native stack\'s folder'} (natively) and in Docker's volumes`
    if (flags.yes) return { refuse: `${both}: setup --native or setup --docker says which to start`, fatal: true }
    lines.push(`${both}: native or docker says which to start`)
    notStarted = `${STOPS_TOO}: ${COMMAND} start --native or ${COMMAND} start --docker says which to start`
    def = 'skip'
  } else if (j.stop) return { refuse: intel ? intelNoDocker(docker.why, dockerFix(docker.kind, f), 'setup') : noDocker, fatal: Boolean(flags.yes) }
  if (bare && !f.nativeData) lines.push(volumesUnseen(docker.why, docker.kind))
  // an Intel Node's bare start says the line itself
  if (flags.yes && intel) return { run: ['start', '--yes'] }
  if (flags.yes) return { run: bare ? ['start', '--yes'] : ['start', `--${def}`, '--yes'], ...(lines.length ? { lines } : {}) }
  // alloy alone runs where the native stack does, and needs no Docker
  const choices = [...(native ? ['native'] : []), ...(docker.ok ? ['docker'] : []), ...(native ? ['alone'] : []), 'skip']
  if (native && !docker.ok && def !== 'skip' && !(bare && !f.nativeData)) lines.push(`Docker is not offered: ${docker.why}`)
  if (native) lines.push(aloneLine(systemOf(f)))
  const words = [native ? nativeWords(systemOf(f)) : '', docker.ok ? DOCKER_WORDS : '', native ? 'alone' : ''].filter(Boolean)
  const said = words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0]
  return {
    choices, default: def, lines, ask: `${said}? [${choices.join('/')}] (${def}) `, ...(notStarted ? { notStarted } : {}), ...(bare || intel ? { bare: true } : {}),
    ...(native ? { alone: alonePick(f) } : {}),
  }
}
// What a pick of alloy alone says while another's program answers on the collector's port.
export const COLLECTOR_TAKEN = `the collector's port already answers, not started by this command: stop it first; ${COMMAND} status says which`
// A skip where start would stop too begins so.
const STOPS_TOO = `the stack is not started, and ${COMMAND} start stops here too`

// What a pick of alloy alone says before anything: start's own refusal of the words setup gives it,
// where the config file makes one (identity kept in the stores), with `later`, the start that goes
// past it; or the line that says where the stack's data stays when it last ran under Docker.
function alonePick(f) {
  const saved = f.saved ?? {}
  // start refuses it too, but only once the token and the answers are in
  if (f.stack?.collectorTaken) return { refuse: COLLECTOR_TAKEN, later: aloneLater() }
  const refuse = storesRefusal({ stores: 'off', native: true }, saved, { platform: f.platform, arch: f.arch, what: 'start' })
  // the line after it names a start that goes past it: identity kept is dropped by --identity drop
  if (refuse) return { refuse, later: aloneLater(saved.identity === 'keep' ? '--identity drop ' : '') }
  return { lines: saved.way === 'docker' ? ['the stack last ran under Docker, and its data stays in Docker\'s volumes: start --stores on --docker goes back to it'] : [] }
}

// Step 2 on a machine whose config file has the stores off: alloy alone, up or started again,
// never a way it refuses. `{ skip }`, `{ refuse, fatal }` (start's own line, fatal under --yes), or
// `{ run, ask, no }`.
function aloneStep(f, flags) {
  const st = f.stack
  if (st.up && st.way === 'other') return { skip: `alloy alone's port answers, not started by this command: ${COMMAND} status says which` }
  if (st.up && st.exportOn) return { skip: 'alloy alone is up, and the export is on: nothing is kept here; start again applies a change' }
  const yes = flags.yes ? ['--yes'] : []
  if (st.up) {
    return {
      run: ['start', ...yes],
      ask: `alloy alone is up, and the export is off: ${COMMAND} start turns it on, asking before it writes. run it? [y/N] `,
      no: `the export stays off: ${COMMAND} on turns it on`,
    }
  }
  const refuse = storesRefusal({ native: true, docker: flags.docker }, f.saved ?? {}, { platform: f.platform, arch: f.arch, what: 'start' })
  if (refuse) return { refuse, fatal: Boolean(flags.yes) }
  return {
    run: ['start', '--native', ...yes],
    ask: 'alloy alone is down: what Claude Code sends now is lost. start it again? [y/N] ',
    no: `alloy alone stays down: ${COMMAND} start starts it`,
  }
}

// --- step 3: a remote ---

// Step 3's choice: `{ skip }` or `{ ask, way }`, from the stack as status says it now. With alloy
// alone there is nothing to do: it sends to the remote already, or will once it runs.
export function remoteStep(f, flags) {
  if (f.stack.alone) return { skip: f.stack.up && f.stack.way !== 'other' ? ALONE_SENDS : `alloy alone sends to it once it runs (${COMMAND} start): share and label change it` }
  if (flags.yes) return { skip: `a remote is set up in a terminal: ${COMMAND} setup, or ${REMOTE_LATER}` }
  const st = f.stack
  if (st.remote) return { skip: 'a remote is set: share and label change it' }
  if (!st.up) return { skip: `a remote needs the stack: ${COMMAND} setup again once it runs` }
  if (st.way === 'other') return { skip: 'the stack that runs was not started by this command, and a remote goes through one this command started' }
  return { ask: 'forward a copy? [y/N] ', way: st.way }
}

// The words of step 3's heading: Alloy's download is named where step 3 is asked on this command's
// native stack and Alloy's program is not in the cache yet (`alloy` true).
// With alloy alone (`alone` true) the remote is where the history is, not a copy.
export const remoteHeading = (alloy, alone = false, system = HERE) => (alone ? ALONE_REMOTE : `a copy to a remote, such as Grafana Cloud (optional${alloy ? `; natively it adds Alloy, about ${mb(downloadOf(system).alloy)} MB to download` : ''})`)

// A refusal of `--to`, `--user` or `--label`, worded for a flag, in the words of an answer to a
// prompt: one shaped by a token says the token goes in its file, never at the prompt. Every other
// is kept as it is.
export function promptWords(refusal) {
  if (refusal === null || refusal === undefined) return refusal
  return refusal
    .replace(/^a token is never given on the command line: put it in (.+) with .+, then run this again without it$/, 'a token goes in $1, never at this prompt')
    .replace(/^a label is not a token: the token goes in (.+?) \(.+$/, 'a label is not a token: the token goes in $1, never at this prompt')
    .replace(/^--to needs --user <id> the first time: /, '')
    .replace(/^--to needs an https address/, 'an https address')
    .replace(/^--to needs an address such as /, 'an address such as ')
    .replace(/^--user takes the id alone: /, 'the id alone: ')
}

// --- all four ---

// Every step's choice for a whole state, as the run would make them with nothing changing between
// steps: `{ stop }` when setup refuses before anything, else `{ settings, stack, remote, cloud }`.
export function plan(facts, flags = {}) {
  const stop = gate(facts, flags)
  if (stop) return { stop }
  return {
    settings: settingsStep(facts.settings, flags, facts.root ?? ROOT),
    stack: stackStep(facts, flags),
    remote: remoteStep(facts, flags),
    cloud: { line: cloudLine, once: CLOUD_ONCE },
  }
}
const cloudLine = `the dashboards in Grafana Cloud: docs/grafana.md, ${CLOUD_HEADING}`

// --- the run ---

const PAD = '        '
const heading = (n, words) => `${`${n} of 4`.padEnd(8)}${words}`

// The whole run: returns the exit code. Every outside thing goes through `io` (setupIo).
export async function runSetup(io) {
  const { flags } = io
  // once setup stops at a signal, nothing it was doing prints after its stop line
  let stopped = false
  const print = line => { if (!stopped) io.print(line) }
  const say = line => print(`${PAD}${line}`)
  const yes = Boolean(flags.yes)
  // a Ctrl-C goes to what waits on it: a question, a step's child; anything else (a wait on status
  // or Docker) stops setup now, the children it waits on ended first. SIGTERM and SIGHUP stop it
  // at once, every child it runs or waits on ended.
  const intr = { handler: null }
  const end = io.endChildren ?? endChildren
  const waits = io.waits ?? WAITS
  const secs = ms => `${Math.round(ms / 1000)} s`
  const onInt = async () => {
    if (intr.handler) return intr.handler()
    const ending = end()
    print('')
    print(stopLine())
    stopped = true
    await ending
    io.exit(1)
  }
  io.signals.on('SIGINT', onInt)
  const off = stopOnSignals(() => stopLine(), { on: io.signals, print: line => { print(line); stopped = true }, exit: io.exit, end, names: ['SIGTERM', 'SIGHUP'] })
  try {
    return await steps()
  } finally {
    io.signals.off('SIGINT', onInt)
    off()
  }

  // a wait that gives no answer in SLOW_AFTER_MS says what setup waits on
  async function noted(promise, line) {
    const timer = setTimeout(() => say(line), io.slowAfter ?? SLOW_AFTER_MS)
    try {
      return await promise
    } finally {
      clearTimeout(timer)
    }
  }

  async function ask(question) {
    return io.ask(`${PAD}${question}`, intr)
  }
  async function yesNo(question) {
    const got = await ask(question)
    if (got === null) return null
    return /^\s*y(es)?\s*$/i.test(got ?? '')
  }
  // A step's child: its command printed, then run with the terminal; `ok` true when it ended well,
  // else the stop line said. `failed`, given, words an end other than 0 when it gives a line.
  async function child(args, at, failed) {
    say(commandLine(args))
    const r = await io.spawnStep(args, intr)
    // 130: a Ctrl-C the child read itself, at a prompt read key by key (token's): the person's stop
    if (r.interrupted || r.code === 130) return stopWith(stopLine(at))
    if (r.error) return stopWith(`setup stopped at ${at}: ${commandLine(args)} could not start (${r.error.code ?? r.error.message}); what is done stays; ${DOCTOR}`)
    if (r.code !== 0) return stopWith(failed?.() ?? `setup stopped at ${at}: ${commandLine(args)} ended with ${r.code ?? r.signal}; what is done stays; ${DOCTOR}`)
    return true
  }
  function stopWith(line) {
    print(line)
    return false
  }
  // setup stops at `at`: the line, and the exit code
  function halt(at) {
    print(stopLine(at))
    return 1
  }
  // status --json, read for steps 2 and 3; a line and no stack when it gives none. `read`, given,
  // is handed what was read (null for nothing) before any line about it.
  async function stackNow(read = () => {}) {
    const r = await noted(io.readStatus(), `waiting on status, which asks Docker and the stack: up to ${secs(waits.status)}`)
    const stack = r.facts ? stackOf(r.facts) : null
    read(stack)
    if (!stack) print(`${r.why}; setup cannot tell whether the stack is up; ${COMMAND} status`)
    return stack
  }

  async function steps() {
    const refusal = gate({ words: [], node: io.nodeVersion, tty: io.isTTY, alone: !io.isTTY && !yes && io.saved().stores === 'off', system: systemOf(io) }, flags)
    if (refusal) {
      print(refusal)
      return 1
    }
    print(yes
      ? `setup --yes: the mod and the stack, asking nothing${io.saved().stores === 'off' ? '' : '; a remote is set up in a terminal'}`
      : 'setup: up to four steps, each asked first; Ctrl-C stops it, and what is done stays')

    // 1. the mod
    print(heading(1, `load skyggn in every Claude Code session${io.wsl ? ' run in WSL' : ''}`))
    // what runs Claude Code here, as doctor's claude line says it where none is on the PATH
    const cc = io.claude()
    const absent = cc.path ? null : claudeAbsent({ platform: io.platform, wsl: io.wsl, desktop: cc.desktop })
    if (absent) say(`claude: ${absent.text}`)
    const left = { mod: 'loads', other: null, claudeHere: !absent || absent.here, version: io.version }
    let s
    let facts1 = null
    try {
      facts1 = io.settings()
      s = settingsStep(facts1, flags, io.root)
    } catch (err) {
      s = { refuse: err.message }
    }
    if (facts1?.windowsSide) say(WINDOWS_SIDE)
    // a clone turned off: written or there already, this folder does not load
    if (s.off) Object.assign(left, { mod: 'off', off: s.off })
    if (s.skip) say(s.skip)
    else if (s.refuse) {
      say(s.refuse)
      return halt(STEP.settings)
    } else {
      for (const line of s.lines) say(line)
      const go = yes || (await yesNo(s.ask))
      if (go === null) return halt(STEP.settings)
      if (!go) {
        say(s.no)
        Object.assign(left, s.other ? { mod: 'other', other: s.other } : s.own ? {} : facts1?.installed ? { mod: 'installed' } : { mod: 'not written' })
      } else {
        let done
        try {
          done = io.writeSettings(s.value, s.force)
        } catch (err) {
          say(err.message)
          return halt(STEP.settings)
        }
        say(done.made ? 'written: a new file, readable by you alone' : `written; the file as it was before setup first changed it: ${done.copy}`)
      }
    }

    // 2. the stack
    // alloy alone where the config file has the stores off; named beside the stack where step 2 may
    // offer it: in a terminal, where the native stack runs, with no way given
    const saved = io.saved()
    const offers = runsNatively(io) && !yes && !flags.native && !flags.docker && saved.stores !== 'off'
    // where alloy alone may be offered, the heading waits for status: it is offered only while the stack is down
    if (!offers) print(heading(2, saved.stores === 'off' ? ALONE_HEADING : STACK_HEADING))
    let stack = await stackNow(st => { if (offers) print(heading(2, st && !st.up && !st.alone ? STACK_OR_ALONE : STACK_HEADING)) })
    if (!stack) return halt(STEP.stack)
    const facts = { platform: io.platform, arch: io.arch, wsl: io.wsl, stack, savedWay: saved.way, saved }
    let failed = null
    // alloy alone: 'done' once its start ended well, picked here or started again
    let alone = null
    // where the data is, and an Intel Node on Apple silicon, which step 2 asks first whatever runs
    const here = io.startFacts?.() ?? {}
    Object.assign(facts, { nativeData: here.nativeData, data: here.data, translated: await io.translated() })
    if (!stack.up && !stack.alone) {
      facts.docker = await noted(io.dockerVerdict(), `asking Docker whether it answers: up to ${secs(waits.compose + waits.info)}`)
      // only where the answer turns on them, this command's Docker volumes
      const asks = { native: flags.native, docker: flags.docker, ours: stack.ours, saved: facts.savedWay, nativeHere: runsNatively(io), verdict: facts.docker, nativeData: facts.nativeData, platform: io.platform }
      if (wayNeedsVolumes(asks)) {
        const v = await noted(io.volumes(), `asking Docker for this command's volumes: up to ${secs(waits.volumes)}`)
        facts.volumes = v.found
        if (v.why) say(`${v.why}: taken as no volumes`)
      }
    }
    const t = stackStep(facts, flags)
    if (t.skip) say(t.skip)
    else if (t.refuse) {
      say(t.refuse)
      if (t.fatal) failed = t.refuse
    } else {
      for (const line of t.lines ?? []) say(line)
      let args = t.run
      if (!yes && t.choices) {
        let picked
        for (let i = 0; i < TRIES && picked === undefined; i++) {
          const got = await ask(t.ask)
          if (got === null) return halt(STEP.stack)
          const word = got === undefined ? 'skip' : got.trim().toLowerCase() || t.default
          if (t.choices.includes(word)) picked = word
          else say(`${t.choices.join(', ')} or a blank line (${t.default})`)
        }
        if (picked === 'alone') {
          alone = await aloneRun(t.alone)
          if (alone === 'stopped') return 1
          args = null
        } else {
          // the default a bare start takes (`bare`) is run as a bare start, which then judges the way itself
          args = picked && picked !== 'skip' ? (picked === t.default && t.bare ? ['start'] : ['start', `--${picked}`]) : null
          if (!args) say(t.notStarted ?? `the stack is not started: ${COMMAND} start starts it`)
        }
      } else if (!yes) {
        const go = await yesNo(t.ask)
        if (go === null) return halt(STEP.stack)
        if (!go) {
          say(t.no ?? `the stack is not started: ${COMMAND} start starts it`)
          args = null
        }
      }
      if (args) {
        if (!(await child(args, STEP.stack))) return 1
        // alloy alone started again, or its export turned on: it sends to the remote now
        if (stack.alone) alone = 'done'
      }
    }

    // 3. a remote: with alloy alone just started, it sends there already, and nothing is asked
    const r0 = remoteStep({ stack }, flags)
    if (alone === 'done') {
      print(heading(3, remoteHeading(false, true)))
      say(ALONE_SENDS)
    } else if (alone === 'refused' || alone === 'skipped') {
      // alloy alone picked and not started: the remote is its, and needs no stack
      print(heading(3, remoteHeading(false, true)))
      say(ALONE_NOT_STARTED)
    } else if (r0.skip && yes) {
      print(heading(3, remoteHeading(false, stack.alone)))
      say(r0.skip)
    } else {
      // read again: step 2 may have started it, or not
      stack = await stackNow()
      if (!stack) return halt(STEP.remote)
      const r = remoteStep({ stack }, flags)
      print(heading(3, remoteHeading(Boolean(r.ask) && r.way === 'native' && !io.alloyCached(), stack.alone, systemOf(io))))
      if (r.skip) say(r.skip)
      else {
        const go = await yesNo(r.ask)
        if (go === null) return halt(STEP.remote)
        if (!go) say(`nothing forwarded: ${REMOTE_LATER} forwards later`)
        else {
          const remote = await remoteRun(r.way)
          if (remote === 'stopped') return 1
        }
      }
    }

    // 4. the dashboards in Grafana Cloud: said, never asked, and cloud push never run
    print(heading(4, cloudLine))
    // with the stores on, --yes sets up no remote, and says nothing more of Cloud; once alloy alone
    // has just started, start's own last lines (DASHBOARDS_ALONE) have named cloud push
    if (alone !== 'done' && (!yes || stack.alone)) say(CLOUD_ONCE)
    if (failed) {
      print(`setup stopped: no stack: ${failed}`)
      return 1
    }
    print(doneLine({ ...left, port: io.port() }))
    return 0
  }

  // Step 2's alloy alone once picked: start's own refusal of it said, where the config file makes
  // one, and nothing started; else the remote's steps, ending in `start --stores off --to … --native`.
  async function aloneRun(pick) {
    if (pick.refuse) {
      say(pick.refuse)
      say(pick.later)
      return 'refused'
    }
    for (const line of pick.lines) say(line)
    return remoteRun('alone')
  }

  // The remote's steps, at step 3 once the person said yes (`way` the stack's, native or docker), or
  // at step 2 for alloy alone (`way` alone): where each answer comes from, `token` with the terminal,
  // the three answers, then `start --to`. The token goes from the person to `token` alone.
  async function remoteRun(way) {
    const isAlone = way === 'alone'
    const at = isAlone ? STEP.stack : STEP.remote
    say('In the Cloud portal, your stack\'s OpenTelemetry tile gives the OTLP address and the instance id;')
    say('the token is an access policy token with metrics:write, logs:write and traces:write (docs/runbook.md, 6).')
    const tokenFile = io.tokenFile()
    // the token file as setup made it here, which a later stop leaves where it is
    let made = false
    if (io.exists(tokenFile)) say(`${tilde(tokenFile, io.home)} is there already, and setup keeps it: ${TOKEN_COMMAND} --yes replaces it`)
    else if (!(await child(['token'], at, () => tokenStopped(at)))) return 'stopped'
    else made = true
    // start keeps a label the config file holds where none is given
    const labelKept = isAlone && Boolean(io.saved().forward?.label)
    const answers = {}
    const prompts = [
      ['to', 'the remote\'s OTLP address: ', a => promptWords(toRefusal(a, tokenFile, TOKEN_COMMAND))],
      ['user', 'your instance id: ', a => promptWords(userRefusal(a, tokenFile))],
      ['label', `a label for this machine (${LABEL_RULE}; its own, not another machine's; everyone who reads the remote sees it; blank: ${labelKept ? 'the one saved' : 'none'}): `, a => (a === '' ? null : promptWords(labelRefusal(a, tokenFile, TOKEN_COMMAND)))],
    ]
    for (const [key, question, refusal] of prompts) {
      if (key === 'label' && !labelKept) say(NO_LABEL)
      let ok
      for (let i = 0; i < TRIES && ok === undefined; i++) {
        const got = await ask(question)
        if (got === null || got === undefined) {
          halt(at)
          return 'stopped'
        }
        const no = refusal(got.trim())
        if (no) say(no)
        else ok = got.trim()
      }
      if (ok === undefined) {
        say(isAlone ? ALONE_LATER : `nothing forwarded: ${REMOTE_LATER} forwards later`)
        return 'skipped'
      }
      answers[key] = ok
    }
    const label = answers.label ? ['--label', answers.label] : []
    if (!isAlone) {
      const args = ['start', '--to', answers.to, '--user', answers.user, ...label, `--${way}`]
      if (!(await child(args, at))) return 'stopped'
    } else {
      // start asks only for a new remote: another address or id than the one saved
      const had = io.saved().forward
      if (!had || had.url !== normalUrl(answers.to) || had.user !== answers.user) say(ASKS_NEXT)
      // start's refusals come before it saves anything: the config file as it was says so
      const before = io.configText()
      const args = ['start', '--stores', 'off', '--to', answers.to, '--user', answers.user, ...label, '--native']
      const failed = () => (io.configText() === before ? aloneStopped(at, made && tilde(tokenFile, io.home)) : undefined)
      if (!(await child(args, at, failed))) return 'stopped'
    }
    if (answers.label || labelKept) say(MENU_LATER)
    return 'done'
  }
}

// --- the real outside ---

// A step's child: `node scripts/grafana.mjs <args>` with the terminal (stdin, stdout and stderr
// as setup's), in a process group of its own. A Ctrl-C reaches setup alone, which passes the first
// on to the child's group: the child decides, as it would in a terminal of its own, and setup stops
// once it ends, whatever its code. A second sends the group SIGTERM, then SIGKILL `killAfter` ms
// later, so a child that never answers can always be left. Resolves `{ code, signal, error,
// interrupted }`; after a Ctrl-C, what is left of the child's group is ended.
export function stepRunner({ command, env, cwd, killAfter = KILL_AFTER_MS }) {
  return (args, intr) => new Promise(done => {
    const [file, argv] = command(args)
    let interrupted = 0
    let timer
    let settled = false
    let child
    let release = () => {}
    const finish = r => {
      if (settled) return
      settled = true
      release()
      intr.handler = null
      clearTimeout(timer)
      if (interrupted && child?.pid) signalGroup(child.pid, 'SIGKILL')
      done({ ...r, interrupted: interrupted > 0 })
    }
    try {
      child = spawn(file, argv, { env, cwd, stdio: 'inherit', detached: true })
    } catch (error) {
      return finish({ code: null, signal: null, error })
    }
    // held while it runs: a SIGTERM or SIGHUP to setup ends its group too
    release = holdGroup(child.pid)
    intr.handler = () => {
      interrupted++
      if (interrupted === 1) signalGroup(child.pid, 'SIGINT')
      else if (interrupted === 2) {
        signalGroup(child.pid, 'SIGTERM')
        timer = setTimeout(() => signalGroup(child.pid, 'SIGKILL'), killAfter)
      }
    }
    child.on('error', error => finish({ code: null, signal: null, error }))
    child.on('exit', (code, signal) => finish({ code, signal, error: null }))
  })
}

// One line from the terminal: the line, null at a Ctrl-C, undefined when the input ended. The
// question is written only once what takes the answer is in place; the input is let go after it,
// so a step's child gets the terminal whole. Once the input has ended, every later question is
// answered at once as undefined, its question shown: no line can come any more. Were the process
// ever to run out of things to wait on with a question pending, setup stops (the stop line, exit 1).
let inputEnded = false
function askLine(question, intr) {
  if (inputEnded || process.stdin.readableEnded) {
    process.stdout.write(`${question}\n`)
    return Promise.resolve(undefined)
  }
  return new Promise(done => {
    const rl = createInterface({ input: process.stdin, terminal: false })
    let got
    let answered = false
    const pending = () => {
      process.stdout.write('\n')
      console.log(stopLine())
      process.exit(1)
    }
    process.once('beforeExit', pending)
    intr.handler = () => {
      process.stdout.write('\n')
      got = null
      answered = true
      rl.close()
    }
    rl.once('line', line => {
      got = line
      answered = true
      rl.close()
    })
    rl.once('close', () => {
      process.off('beforeExit', pending)
      intr.handler = null
      if (!answered) {
        inputEnded = true
        process.stdout.write('\n')
      }
      process.stdin.pause()
      done(got)
    })
    process.stdout.write(question)
  })
}

// Whether a file can be replaced through a new file beside it: start's rule and words.
function writeRefusal(file) {
  try {
    if (existsSync(file) && !(statSync(file).mode & 0o200)) return `${file} is read-only: nothing written`
  } catch {}
  let dir = dirname(file)
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir)
  try {
    accessSync(dir, constants.W_OK)
  } catch {
    return `${dir} cannot be written: nothing written`
  }
  return null
}

// The settings file to write: the real one behind a link, so the link stays a link.
function target(path) {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

// The write: the key set by settingsOn (the file's layout kept), the copy made at setup's first
// write when the file was there and no copy is, then a new file beside it renamed over it, its mode
// kept, or 600 for a new file. No mark: the key is setup's, and stop and off never take it out.
export function writeKey(file, value, force) {
  const exists = existsSync(file)
  const text = exists ? readFileSync(file, 'utf8') : ''
  const out = settingsOn(text, [{ path: KEY, value }], { force, file })
  if (out.clashes.length && !force) throw new Error(`${KEY.join('.')} in ${file} holds something else: nothing written`)
  const refused = writeRefusal(file)
  if (refused) throw new Error(refused)
  mkdirSync(dirname(file), { recursive: true })
  const copy = `${file}${COPY_SUFFIX}`
  if (exists && !existsSync(copy)) copyFileSync(file, copy)
  const mode = exists ? statSync(file).mode & 0o777 : 0o600
  const tmp = `${file}.skyggn-setup-${process.pid}.tmp`
  writeFileSync(tmp, out.text, { mode })
  chmodSync(tmp, mode)
  renameSync(tmp, file)
  return { made: !exists, copy: existsSync(copy) ? copy : null }
}

const manifestOf = dir => {
  try {
    return JSON.parse(readFileSync(join(dir, '.claude-plugin', 'plugin.json'), 'utf8'))
  } catch {
    return null
  }
}
const realOr = path => {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

// The run's outside, real unless `over` gives a part: the environment, the terminal, the files and
// the children. `command(args)` gives the program and its words for `node scripts/grafana.mjs
// <args>`; `waits` the time limits of WAITS.
export function setupIo(over = {}) {
  const env = over.env ?? process.env
  const home = env.HOME || homedir()
  const waits = { ...WAITS, ...over.waits }
  const command = over.command ?? (args => [process.execPath, [CLI, ...args]])
  const root = over.root ?? ROOT
  // config() throws one line for a variable it cannot take
  const cfg = () => config(env, home)
  const settingsFile = () => target(cfg().settings)
  const wsl = over.wsl ?? (/microsoft/i.test(over.release ?? release()) || Boolean(env.WSL_DISTRO_NAME))
  const io = {
    env, home, root, waits, command,
    flags: over.flags ?? {},
    platform: over.platform ?? process.platform,
    arch: over.arch ?? process.arch,
    wsl,
    isTTY: over.isTTY ?? Boolean(process.stdin.isTTY),
    nodeVersion: over.nodeVersion ?? process.version,
    version: over.version ?? manifestOf(root)?.version ?? 'its version',
    print: over.print ?? (line => console.log(line)),
    signals: over.signals ?? process,
    exit: over.exit ?? (code => process.exit(code)),
    ask: over.ask ?? askLine,
    spawnStep: over.spawnStep ?? stepRunner({ command, env, cwd: root, killAfter: over.killAfter }),
    settings: over.settings ?? (() => {
      const file = settingsFile()
      return settingsFacts({
        file, shown: tilde(file, home), env, home, root, wsl,
        read: f => (existsSync(f) ? { exists: true, text: readFileSync(f, 'utf8') } : { exists: false, text: '' }),
        real: realOr, manifest: manifestOf, writeRefusal,
      })
    }),
    // a claude on the PATH, as doctor finds it, and the Desktop app's folder
    claude: over.claude ?? (() => ({ path: onPath(env, 'claude'), desktop: desktopFolders(over.platform ?? process.platform, home).some(isDir) })),
    // Alloy's program in the cache, so forwarding downloads nothing
    alloyCached: over.alloyCached ?? (() => { const a = alloyOf(systemOf(io)); try { return statSync(join(cfg().cache, a.id, a.bin)).isFile() } catch { return false } }),
    writeSettings: over.writeSettings ?? ((value, force) => {
      const done = writeKey(settingsFile(), value, force)
      return { ...done, copy: done.copy && tilde(done.copy, home) }
    }),
    // what the config file remembers ({} for none, or one start would refuse itself), and its text
    // (null for none), which a start that refuses before it saves leaves as it was
    saved: over.saved ?? (() => {
      try {
        const file = cfg().configFile
        return existsSync(file) ? readSaved(readFileSync(file, 'utf8'), file) : {}
      } catch {
        return {}
      }
    }),
    configText: over.configText ?? (() => {
      try {
        return readFileSync(cfg().configFile, 'utf8')
      } catch {
        return null
      }
    }),
    readStatus: over.readStatus ?? (async () => {
      const [file, argv] = command(['status', '--json'])
      const r = await run(file, argv, { env, cwd: root, ms: waits.status })
      if (r.timedOut) return { why: `status gave no answer in ${Math.round(waits.status / 1000)} s: Docker answers slowly or not at all (docker compose and docker info)` }
      if (r.error || r.code !== 0) return { why: `status failed (${String(r.stderr || r.error?.code || r.signal || r.code).trim().split('\n')[0]})` }
      try {
        const facts = JSON.parse(r.stdout)
        if (facts?.shape !== 1) return { why: 'status gave an answer setup does not read' }
        return { facts }
      } catch {
        return { why: 'status gave an answer setup does not read' }
      }
    }),
    dockerVerdict: over.dockerVerdict ?? (async () => {
      const compose = await run('docker', ['compose', 'version'], { env, ms: waits.compose })
      const ended = !compose.error && !compose.timedOut && compose.code === 0
      const info = ended ? await run('docker', ['info', '--format', '{{.ServerVersion}}'], { env, ms: waits.info }) : undefined
      return dockerVerdict(compose, info, { link: dockerLink(env.PATH), platform: io.platform, wsl })
    }),
    volumes: over.volumes ?? (async () => {
      const project = composeProjectOf(env, readOr(join(root, 'grafana', 'docker-compose.yml')))
      const r = await run('docker', ['volume', 'ls', '--filter', `name=${project}_`, '--format', '{{.Name}}'], { env, ms: waits.volumes })
      if (r.timedOut) return { found: false, why: `docker volume ls gave no answer in ${Math.round(waits.volumes / 1000)} s` }
      if (r.error || r.code !== 0) return { found: false, why: 'docker volume ls failed' }
      return { found: holdsVolumes(r.stdout, project) }
    }),
    // an Intel Node on a Mac with Apple silicon: sysctl asked on darwin-x64 alone
    translated: over.translated ?? (async () => (asksTranslated(io) ? translatedSays((await run(TRANSLATED[0], TRANSLATED[1], { env, ms: waits.compose })).stdout) : false)),
    // where the stack's data is, for the way start would take: whether the native stores hold data
    startFacts: over.startFacts ?? (() => {
      try {
        const c = cfg()
        return { nativeData: nativeDataIn(c.data), data: tilde(c.data, home) }
      } catch {
        return {}
      }
    }),
    port: () => cfg().ports.otlpHttp,
    tokenFile: over.tokenFile ?? (() => tokenFileOf(cfg())),
    exists: over.exists ?? (file => existsSync(file)),
  }
  return io
}
// The first `name` on the PATH that is a file any may run, or undefined (doctor's rule).
function onPath(env, name) {
  for (const d of String(env.PATH ?? '').split(delimiter).filter(Boolean)) {
    try {
      const st = statSync(join(d, name))
      if (st.isFile() && st.mode & 0o111) return join(d, name)
    } catch {}
  }
  return undefined
}
const isDir = path => { try { return statSync(path).isDirectory() } catch { return false } }
const readOr = file => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

// The stores as the config file remembers them; undefined for none, or a file start would refuse.
function savedStores() {
  try {
    const file = config().configFile
    return readSaved(readFileSync(file, 'utf8'), file).stores
  } catch {
    return undefined
  }
}

// `node scripts/grafana.mjs setup`: refuses before anything when it must, then runs.
export async function setupCmd(words, flags) {
  const tty = Boolean(process.stdin.isTTY)
  // where the config file has the stores off, the line with no terminal says what --yes starts there
  const alone = !tty && !flags.yes && savedStores() === 'off'
  const refusal = gate({ words, node: process.version, tty, alone }, flags)
  if (refusal) throw new Error(refusal)
  // a variable config() cannot take is one line, before anything is asked
  config()
  process.exitCode = await runSetup(setupIo({ flags }))
}
