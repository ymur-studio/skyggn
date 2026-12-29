#!/usr/bin/env node
// Runs the optional Grafana stack on this machine without Docker, and turns Claude Code's export
// and skyggn's records to it on and off in the person's settings file. `start` does the first run
// in one go, with Docker when it works here, and `stop` undoes it. `status`, `sample`, `on` and
// `off` work as well beside the same stack run by grafana/docker-compose.yml. `cloud push` puts the
// dashboards into a Grafana Cloud stack with gcx after a typed yes, each picker set to one of that
// stack's data sources; `cloud learn` and `cloud files` are its steps, for a push with gcx by hand.
// See `help`.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  accessSync, chmodSync, closeSync, constants, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync,
  readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync, writeSync,
} from 'node:fs'
import { constants as osConstants, homedir, release } from 'node:os'
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import {
  ALLOY_CONF, ALLOY_DATA, FORMER, NATIVE_ON, PORTS, READY_PORT, SERVICES, accountKey, address, agreed, ago, alloyPort, alloyTemplate, alloyText, archiveName,
  asksFirst, build, bytes, changeLines, checkArchive, collectorExtra, commands, confFiles, confSums, config, daysText, exportKeys, exportState, flagRefusal, handedFiles, handedOf, nativeSumsOf,
  forwardLines, forwardQuestion, forwardState, groupLines, hideSecrets, holdsOurs, holdsSecret, identityFlag, identityOf, keepDays, keepFlag, keptBy, listChange, listText, listWords,
  parseGroups, portClash, queueDir, queueFileHolds, queueName, QUEUE_RECORD, readContract, readiness, readSaved, renderAll, savedWith, sends, settingsOff, settingsOn, shareList,
  shownName, size, switchLine, templateVars, unreadShare, emptyAlone,
  tokenFileId, tokenFileOf, tokenFileRefusal, unzip, valueAt, wanted, ownAccount, withoutAccount, accountOutOfStep, ACCOUNT_KEY,
  gpuOf, joinExtra, machineExtra, machineOf, switchFlag, NOTHING_TO_SEND, storesOff,
  aloneLines, aloneSending, gpuRuns, restartLine, servicesOf, storesOffLine, storesOnLine, ALONE_KEPT, ALONE_LOST, ALONE_SHOWN, GPU_UNSHARED,
  labelChangeLine, labelRefusal, ownFlagRefusal, removeRefusal, staleTemps, tokenCommand, tokenFrom, windowsRefusal, writeRefusal, writeSecret,
  HELP_WORDS, helpCommands, alloyOf, downloadOf, dockerVerdict, gb, runsNatively,
  DATA_MARK, CLONE_ID, INTEL_NODE, TRANSLATED, intelNeeds, intelNoDocker, asksTranslated, intelRefusal, isAlloy, translatedSays, volumesUnseen, keyName, INSIDE_INSTALLED, installedReads, bothLine, cloneOffLine, configDirRefusal, copiesOf, holdsInline, insideInstalled, installedAlone, parseSettings, dockerFix, dockerLink, holdsVolumes, managedRead, managedSaid, managedSettingsFile, nativeDataIn, proxySaid, signalsElsewhere, startWay, wayNeedsVolumes,
} from './lib/grafana.mjs'
import { Stop, download, ending, stop, uncaught } from './lib/download.mjs'
import { answering, driftAsks, driftDetails, driftLines, gather, heldNames, lastClaudeSelector } from './lib/grafana-drift.mjs'
import { GPU_ARGS, GPU_TIMEOUT_MS, gpuTrouble } from './lib/grafana-gpu.mjs'
import { awayWords, cannotTellLine, elsewhereLine, free, judge, judgeBare, MACOS, noSuchPid, parseRecord, printable, recordFrom, resetGuard, seenOf, zombie } from './lib/process.mjs'

// A throw outside every promise ends with one line too (the comment at the end says how)
process.on('uncaughtException', uncaught)

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MARK = DATA_MARK
// What `up` makes in the data folder, and so all that `reset` deletes there.
const OWN = [MARK, 'conf', 'run', 'prometheus', 'loki', 'tempo', 'grafana', ALLOY_CONF, ALLOY_DATA]
const COMPOSE = join(ROOT, 'grafana', 'docker-compose.yml')
// handed to compose as a second file only when Alloy is the collector
const COMPOSE_ALLOY = join(ROOT, 'grafana', 'docker-compose.alloy.yml')
const dockerDown = `docker compose -f ${COMPOSE} down`
// Whether a line may name compose for what answers on the stack's ports: not on a Mac with no docker
// command on the PATH, where Docker runs nothing.
const composeSaid = () => process.platform !== 'darwin' || String(process.env.PATH ?? '').split(delimiter).some(d => {
  try { return statSync(join(d, 'docker')).isFile() } catch { return false }
})
// With the stores off: another's program on the collector's port, which alloy alone would need.
const strangerAlone = cfg => `the collector's port ${cfg.ports.otlpHttp} already answers, not started by this command: stop it first${composeSaid() ? ` (if Docker runs it: ${dockerDown})` : ''}`
const wait = ms => new Promise(done => setTimeout(done, ms))

const HELP = `node scripts/grafana.mjs <what>, or skyggn <what> after npm link in this folder, which needs npm's global folder writable by you (never sudo)
  setup         the first steps, asking before each: load skyggn in Claude Code, start the stack, forward a copy to a remote, or on ${NATIVE_ON} alloy alone
                  --yes  loads the mod, starts the stack and turns the export on, asking nothing; never a new remote or alloy alone; starts a saved alloy alone again
                  --native  --docker  how the stack runs, as for start
  start         the first run: start the stack, then turn the export and sending on, asking first
                  --keep <days>  --docker  --native  --yes  and on's flags
                  --alloy  --plain  --to <address> --user <id>  --token-file <file>  --local
                  --share <groups>  what a remote is sent: group names joined by commas, or none (nothing unless set, then remembered)
                  --label <name>  this machine's name at the remote, as service.instance.id (none unless set, then remembered)
                  --identity keep|drop  the stores get Claude Code's account and email, or not (drop unless set)
                  --machine on|off  the machine's memory, swap, load and CPU use (on unless set)
                  --gpu on|off  the graphics card's use, memory, temperature and power (off unless set)
                  --stores on|off  off runs alloy alone on ${NATIVE_ON}, sending to the remote: no Prometheus, Loki, Tempo or Grafana here (on unless set, then remembered)
  stop          undo start: turn the export and sending off, then stop the stack; the data stays
                  --settings <file>
  up            fetch what is missing, start the stack or apply changed configs, wait until ready
                  --keep <days>  how long the stores keep data: 7 days unless set, then remembered
                  --alloy  Grafana Alloy as the collector, remembered; --plain goes back
                  --identity keep|drop  --machine on|off  --gpu on|off  --stores on|off  as for start, remembered
  down          stop it; the data stays
  status        what runs, the data, the settings, the last records, names the contract does not list (asked of the last
                  day; Loki may answer for about two)
                  --json  the same facts as one JSON document, reading no token file
  doctor        a line on each thing skyggn needs here and whether it works, then what to fix; exit 1 when a line is to fix
  on | off      Claude Code's export and skyggn's sending to the stack, on or off, in ~/.claude/settings.json
                  --reports  --no-traces  --details  --claude-only  --skyggn-only  --force  --settings <file>
  sample        send a made-up session (the dashboards show it with Sample: shown)
  reset --yes   stop it and delete its data
  share         what a remote is sent: share alone shows it, share <groups> [--yes] sets it, share none sends nothing
  label         this machine's name at a remote: label <name> sets it, label --none takes it off; the collector alone restarts
                  1 to 32 letters, digits, dashes or underscores, seen by everyone who reads the remote: pick one that says nothing about you
                  at a remote such as Grafana Cloud: instance="<name>" (metrics), service_instance_id="<name>" (Loki), resource.service.instance.id (Tempo)
  token         put the remote's token in its file, asked for and never shown, readable by you alone
                  --stdin  read it from a pipe  --remove  delete the file  --yes  replace one  --token-file <file>  another file
  usage         tokens, spend, cache writes, workflows and agents, read from the stack, changing nothing
                  [hours] [session]  hours back (24 unless set), one session (its id or its first eight)
  note          a mark on the usage dashboard: a Grafana annotation tagged skyggn
                  "<words>" [--at <time>]  now unless --at gives "YYYY-MM-DD hh:mm", local, or ending Z or +hh:mm / -hh:mm
  cloud         the dashboards for a Grafana Cloud stack, pushed with gcx, each picker set to a data source of that stack
                  push [<context>]  in your own terminal: shows what goes where, asks, then pushes with gcx, to gcx's only stack or the one named
                  learn <context>  in your own terminal: lists the stack's data sources through gcx's context, keeps your picks
                  files <context>  writes the dashboards with those picks into a folder of its own, prints the gcx line that pushes it
  help          this list; --help and -h print it too, first or after a command but note and label
start and stop handle a stack run by Docker too; status, sample, on and off work beside one
--to forwards a copy of what the stack receives to a remote, through Alloy, asking first: nothing until share or
--share picks groups, never identity or words`

// The commands, read off the help's rows. `--help` or `-h` right after one of them prints the help,
// but after `note`, whose words may begin with a dash, and `label`, whose rule says what a label is.
const COMMANDS = helpCommands(HELP)
const helpAsked = argv => HELP_WORDS.includes(argv[0]) || (COMMANDS.includes(argv[0]) && argv[0] !== 'note' && argv[0] !== 'label' && HELP_WORDS.includes(argv[1]))

// --- processes ---

const runDir = cfg => join(cfg.data, 'run')
const pidFile = (cfg, s) => join(runDir(cfg), `${s}.pid`)
const logFile = (cfg, s) => join(runDir(cfg), `${s}.log`)
const portsFile = cfg => join(runDir(cfg), 'ports.json')
// the program a service was started from, written beside its pid
const programFile = (cfg, s) => join(runDir(cfg), `${s}.program`)
// the sum of the configs a service was started with, written beside its pid
const sumFile = (cfg, s) => join(runDir(cfg), `${s}.conf`)
// what the running collector was started as, written beside its pid when it is Alloy
const kindFile = cfg => join(runDir(cfg), 'otelcol.kind')
// what the stores were last given of identity, written each time the collector starts and kept
// across stops: a stack with no such file is read as one that held nothing back
const identityFile = cfg => join(runDir(cfg), 'identity')
const binDir = (cfg, v) => join(cfg.cache, v.id)
// The build a service of the native stack runs here; where this Node has none (another system, or an
// Intel Node on Apple silicon), up's line, never a TypeError.
function buildHere(s, collector) {
  const v = build(s, collector)
  if (!v) stop(notNativeLine('this command'))
  return v
}
const bins = cfg => Object.fromEntries(SERVICES.map(s => [s, binDir(cfg, buildHere(s, cfg.collector))]))

const readText = file => { try { return readFileSync(file, 'utf8').trim() } catch { return '' } }

// What `up` writes down of each process it starts, in one write right after the spawn: the pid, the
// program, its start, the boot and the pid namespace (scripts/lib/process.mjs). `.pid` and `.program`
// are still written beside it, for an older clone on the same data folder.
const processFile = (cfg, s) => join(runDir(cfg), `${s}.process`)

// The service's build in a cache, for a pid with no `.program` beside it: true for this environment's
// cache, `{ elsewhere }` for another, false for any other program.
function fromCache(cfg, s, exe) {
  for (const v of [build(s), ...(s === 'otelcol' ? [alloyOf(), ...FORMER.otelcol] : FORMER[s] ?? [])].filter(Boolean)) {
    const own = join(binDir(cfg, v), v.bin)
    let real = own
    try { real = realpathSync(own) } catch {}
    if (exe === own || exe === real) return true
    const tail = `/${v.id}/${v.bin}`
    if (exe.endsWith(tail)) return { elsewhere: exe.slice(0, -tail.length) }
  }
  return false
}

// Whose the process of a service is, read fresh: `{ answer, why, pid, exe }`, the answer 'ours',
// 'gone', 'unknown' (it cannot be told: never signaled, its files never cleared) or 'elsewhere' (a
// stack with no record runs the service's build from another cache), and `away` beside a gone whose
// record was written in another pid namespace (its files are not cleared from here). The record
// decides when its pid is the one in `.pid`, or when there is no `.pid`; else `.pid` and `.program`
// answer, as before there was a record. A pid taken over after a reboot (an editor on tempo.yaml, say)
// is never ours, and is never signaled. `filed` is what this look read of the .pid and the .process
// (readFiled), which reset's guard is handed, so the guard judges the very reads the answer came from.
function look(cfg, s) {
  const filed = readFiled(cfg, s)
  const { pid, text } = filed
  const answer = said => ({ ...said, filed })
  if (text !== undefined) {
    const rec = parseRecord(text)
    if (!rec) {
      // a record cut short: only a pid that is no more, or has ended, says anything
      const seen = pid ? seenOf(pid) : {}
      if (seen.signal === 'ESRCH') return answer({ ...noSuchPid(seen), pid })
      if (zombie(seen.state)) return answer({ answer: 'gone', why: 'it has ended', pid })
      return answer({ answer: 'unknown', why: `${s}.process is not a whole record`, pid })
    }
    if (!pid || rec.pid === pid) {
      const seen = seenOf(rec.pid)
      const said = judge(rec, seen)
      // ps names no program apart from its arguments: one that is ours runs the program on record
      return answer({ ...said, pid: rec.pid, exe: seen.program ?? (said.answer === 'ours' ? rec.program : undefined) })
    }
  }
  if (!pid) return answer({ answer: 'gone', why: 'nothing on file' })
  const seen = seenOf(pid)
  const recorded = readText(programFile(cfg, s))
  return answer({ ...judgeBare(seen, exe => (recorded ? exe === recorded : fromCache(cfg, s, exe))), pid, exe: seen.program })
}

// A service's .pid and .process, each read once: whether each is there (any error but its absence
// counts as there), the pid (0 where the .pid holds none or cannot be read), the .process's text
// (undefined where it is not there or cannot be read) and, where either cannot be read, the error's code.
function readFiled(cfg, s) {
  const read = file => { try { return { there: true, text: readFileSync(file, 'utf8') } } catch (err) { return { there: !['ENOENT', 'ENOTDIR'].includes(err.code), error: err.code ?? 'an error' } } }
  const p = read(pidFile(cfg, s))
  const n = p.text === undefined ? 0 : Number(p.text.trim())
  const r = read(processFile(cfg, s))
  return {
    pidThere: p.there, pid: n > 0 ? n : 0, ...(p.there && p.text === undefined ? { pidError: p.error } : {}),
    processThere: r.there, text: r.text, ...(r.there && r.text === undefined ? { processError: r.error } : {}),
  }
}

// Whether something of this command's may hold the service: ours, or one it cannot tell, or its build
// from another cache. Such a service is never started a second time.
const held = (cfg, s) => look(cfg, s).answer !== 'gone'

// The line for a service that cannot be told, naming the files that point at it.
const unknownLine = (cfg, s, p) => cannotTellLine(nameOf(cfg, s), p.pid, p.why, runDir(cfg), [`${s}.pid`, `${s}.process`].filter(f => existsSync(join(runDir(cfg), f))), { sandbox: p.sandbox })

// One line for each service of these that cannot be told.
const unknownLines = (cfg, services = SERVICES) => services.map(s => [s, look(cfg, s)]).filter(([, p]) => p.answer === 'unknown').map(([s, p]) => unknownLine(cfg, s, p))

// Refuses in those lines, before anything is fetched, stopped or started: a second program on the
// same data, or one stopped under a store that still writes, is what it keeps from happening. So does
// a service started on the other system (a data folder macOS and Linux share), which no read here can
// tell still runs there; another pid namespace of this boot does not refuse (stack.md says why).
// `native()`, asked only beside such a service: whether this run may use the native data folder (a
// stack under Docker keeps its data in its volumes, and goes on).
function refuseUnknown(cfg, native = () => true) {
  const sys = SERVICES.filter(s => look(cfg, s).away === 'system')
  const lines = [...unknownLines(cfg), ...(sys.length && native() ? [awayNsLine(cfg, sys)] : [])]
  if (lines.length) stop(`${lines.join('; ')}; nothing started`)
}

// What the collector of this command's stack runs as: `{ collector, forward }`, with `stores: 'off'`
// beside them when Alloy runs alone, and `untold` where its kind file does not say what it sends (a full disk
// can leave it empty), or null when it is not running.
function runningCollector(cfg) {
  const p = look(cfg, 'otelcol')
  if (p.answer !== 'ours') return null
  if (!isAlloy(p.exe)) return { collector: undefined }
  let kind = {}
  try { kind = JSON.parse(readFileSync(kindFile(cfg), 'utf8')) ?? {} } catch {}
  const untold = kind.collector !== 'alloy' || (Boolean(kind.forward) && !Array.isArray(kind.forward.share))
  let forward = kind.forward ?? undefined
  // a list that is not one sends nothing that this command can name
  if (forward && !Array.isArray(forward.share)) forward = { ...forward, share: [] }
  return { collector: 'alloy', forward, ...(kind.stores === 'off' ? { stores: 'off' } : {}), ...(untold ? { untold } : {}) }
}

// The collector's name as printed: what runs (the plain one too), else alloy where Alloy is to run.
const nameOf = (cfg, s) => (s === 'otelcol' ? shownName(s, (r => (r ? r.collector : cfg.collector))(runningCollector(cfg))) : s)

// The pid of a running service of this stack, or 0.
// one look, not two: a service that ends between two looks would leave the second with nothing to read
const alive = (cfg, s) => { const p = look(cfg, s); return p.answer === 'ours' ? p.pid : 0 }

// A service that runs from a cache this environment does not name: no command here may signal
// it, nor start it a second time.
function elsewhere(cfg, services = SERVICES) {
  const by = new Map()
  for (const s of services) {
    const dir = look(cfg, s).elsewhere
    if (dir) by.set(dir, [...(by.get(dir) ?? []), s])
  }
  return [...by].map(([dir, ss]) => elsewhereLine(ss, dir, cfg.cache))
}

// A non-empty folder without the marker is someone else's: the stack neither moves in nor
// deletes anything there.
function foreign(cfg) {
  return existsSync(cfg.data) && readdirSync(cfg.data).length > 0 && !existsSync(join(cfg.data, MARK))
}
const notOurs = (cfg, what) => `${cfg.data} does not look like this stack's data: nothing ${what}`

// While any service runs, its ports are the ones `up` wrote down: a command whose environment
// gives others would print, or write into the settings, an address nothing listens on.
function samePorts(cfg) {
  if (!SERVICES.some(s => alive(cfg, s))) return
  let running
  try {
    running = JSON.parse(readFileSync(portsFile(cfg), 'utf8'))
  } catch {
    return
  }
  const line = portClash(running, cfg.ports)
  if (line) stop(line)
}

// Each of these ports, `{ service, port, env }`, that is taken, with the line that says so. A bind the
// system refuses is neither free nor taken: the command stops in one line in place of every port's. A
// port below 1024 refuses so on Linux too, so its line names it and asks about the sandbox.
async function busyOf(ports) {
  const busy = []
  for (const p of ports) {
    const answer = await free(p.port)
    if (answer === 'refused') {
      stop(p.port < 1024
        ? `this command may not listen on 127.0.0.1:${p.port} for ${p.service} here (a port below 1024, or a sandbox?): ${p.env} moves it, or run it outside a sandbox`
        : 'this command may not listen on 127.0.0.1 here (a sandbox?): run it outside the sandbox')
    }
    if (!answer) busy.push({ ...p, line: `port ${p.port} for ${p.service} is in use (${p.env} moves it, SKYGGN_GRAFANA_OFFSET moves all)` })
  }
  return busy
}

// Each port of these services that is taken.
const busyPorts = (cfg, services) => busyOf(PORTS.filter(q => services.includes(q.service)).map(p => ({ service: p.service, port: cfg.ports[p.key], env: p.env })))

// busyPorts, and Alloy's own port when Alloy is to start
async function busyAll(cfg, services) {
  const alloy = cfg.collector === 'alloy' && services.includes('otelcol') ? [{ service: 'alloy', port: cfg.ports.alloyHttp, env: 'SKYGGN_GRAFANA_ALLOY_PORT' }] : []
  return [...await busyPorts(cfg, services), ...await busyOf(alloy)]
}

const statOr = file => { try { return statSync(file) } catch { return undefined } }

// One line when Alloy must not read this token file: missing, empty, not a plain file, not yours,
// or readable by anyone else; null when it may. Its text is read here only to see that it is not
// blank; with `read` false (status --json) it is never opened, and only a file of size 0 is empty.
function tokenFileProblem(file, { read = true } = {}) {
  const st = statOr(file)
  let blank = false
  if (st?.isFile() && !((st.mode & 0o077))) {
    if (!read) blank = st.size === 0
    else try { blank = readFileSync(file, 'utf8').trim() === '' } catch (err) { return `${file} cannot be read: ${err.code ?? err.message}` }
  }
  return tokenFileRefusal(file, st, process.getuid?.(), blank, howToken(file))
}
// The command that puts the token in this file.
const howToken = file => { try { return tokenCommand(config(), file) } catch { return 'node scripts/grafana.mjs token' } }

// Refuses such a token file in one line. While an Alloy of this stack forwards (`forwarding`, from
// forwardsNow), it goes on with the token it read last, and the line says so.
function tokenFileOk(file, forwarding = false) {
  const no = tokenFileProblem(file)
  if (no) stop(forwarding ? `${no}; alloy goes on forwarding with the token it read last until this is fixed, or start --local` : no)
}

// Whether an Alloy of this stack forwards to that remote now: natively, its kind file names the
// remote and a list; else Alloy's own port answers with its forward exporter (Docker's). Only then
// does it go on with the token it read last.
async function forwardsNow(cfg, fwd) {
  if (!fwd) return false
  const r = runningCollector(cfg)
  if (r) return oneRemote(r.forward, fwd) && r.forward.share.length > 0
  const port = cfg.ports.alloyHttp ?? alloyPortOr(cfg)
  if (!port || (await free(port)) === true) return false
  try {
    const res = await fetch(`http://127.0.0.1:${port}/metrics`, { signal: AbortSignal.timeout(2000) })
    return res.ok && forwardState(await res.text()) !== null
  } catch {
    return false
  }
}

async function ready(cfg, s, deadline) {
  const r = readiness(s, cfg.ports)
  while (Date.now() < deadline) {
    try {
      const res = await fetch(r.url, { method: r.method ?? 'GET', body: r.body, headers: r.headers, signal: AbortSignal.timeout(2000) })
      if (res.ok) return true
    } catch {}
    // gone is the end; one that cannot be told for a moment (a ps that did not answer) is waited on
    if (look(cfg, s).answer === 'gone') return false
    await wait(250)
  }
  return false
}

// Whether a service answers its readiness address within 2 s, whoever started it. A port that
// can still be bound has nothing on it, and is not asked: asking would hang until the limit. One this
// command may not bind is asked.
async function answers(cfg, s) {
  if ((await free(cfg.ports[READY_PORT[s]])) === true) return false
  const r = readiness(s, cfg.ports)
  try {
    const res = await fetch(r.url, { method: r.method ?? 'GET', body: r.body, headers: r.headers, signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

// The services that answer on their ports with no process of this command's behind them: a
// stack run by Docker, most likely. One that cannot be told is none of them: it has its own line.
async function strangers(cfg, services = SERVICES) {
  const asked = await Promise.all(services.map(async s => [s, !held(cfg, s) && (await answers(cfg, s))]))
  return asked.filter(([, yes]) => yes).map(([s]) => s)
}
const listed = ss => (ss.length > 1 ? `${ss.slice(0, -1).join(', ')} and ${ss[ss.length - 1]}` : ss[0])

// The one door to a signal for a service: a fresh read, and nothing sent unless it is ours. It goes
// to the service's process group, which its start made (never to -1, every process of this user's).
// Returns whether it was sent: true, false, or 'refused' where the system refused it to the group and
// to the pid alike (EPERM: a sandbox that lets kill 0 and ps through, most likely).
function signalService(cfg, s, sig) {
  const p = look(cfg, s)
  if (p.answer !== 'ours' || !(p.pid > 1)) return false
  try {
    process.kill(-p.pid, sig)
  } catch (group) {
    try { process.kill(p.pid, sig) } catch (one) { if (group.code === 'EPERM' && one.code === 'EPERM') return 'refused' }
  }
  return true
}
const stillOurs = (cfg, services) => services.filter(s => look(cfg, s).answer === 'ours')

// TERM to each service, then read again until each is gone (a zombie is; one on its way out, its
// program no longer readable, cannot be told for a moment), KILL after 15 s to what is still ours
// then. One the system refuses a signal is not waited for. Returns the services it killed, and those
// refused.
async function stopServices(cfg, services) {
  const refused = services.filter(s => signalService(cfg, s, 'SIGTERM') === 'refused')
  const rest = services.filter(s => !refused.includes(s))
  const deadline = Date.now() + 15000
  while (Date.now() < deadline && rest.some(s => look(cfg, s).answer !== 'gone')) await wait(200)
  const kill = stillOurs(cfg, rest).map(s => [s, signalService(cfg, s, 'SIGKILL')])
  const as = sent => kill.filter(([, was]) => was === sent).map(([s]) => s)
  return { killed: as(true), refused: [...refused, ...as('refused')] }
}

// The collector goes first, and alone: on TERM it hands what it still holds to the stores,
// which must still be up to take it. `services` stops only those. Returns the services it stopped, a
// line for each one that still runs, that the system refused a signal, or that cannot be told, and
// `away`, those whose record was written in another pid namespace. The files of a service that still
// runs, that cannot be told, or that was started in another pid namespace are kept, so a later command
// can still find it.
async function stopAll(cfg, services = SERVICES) {
  const running = stillOurs(cfg, services)
  const wasAlloy = runningCollector(cfg)?.collector === 'alloy'
  // Alloy's own HTTP port, as up wrote it down
  let alloyHttp
  try { alloyHttp = JSON.parse(readFileSync(portsFile(cfg), 'utf8')).alloyHttp } catch {}
  // Alloy stops in about 5 s whatever its remote does; a kill delivered is said
  const first = await stopServices(cfg, running.filter(s => s === 'otelcol'))
  if (first.killed.length && wasAlloy) console.log('alloy did not stop within 15 s: killed it')
  const refused = [...first.refused, ...(await stopServices(cfg, running.filter(s => s !== 'otelcol'))).refused]
  const left = services === SERVICES ? elsewhere(cfg) : []
  const seen = Object.fromEntries(services.map(s => [s, look(cfg, s)]))
  const still = services.filter(s => seen[s].answer !== 'gone')
  const away = services.filter(s => seen[s].away)
  for (const s of services.filter(x => !still.includes(x) && !away.includes(x))) {
    rmSync(pidFile(cfg, s), { force: true })
    rmSync(processFile(cfg, s), { force: true })
    rmSync(programFile(cfg, s), { force: true })
    rmSync(sumFile(cfg, s), { force: true })
    if (s === 'otelcol') rmSync(kindFile(cfg), { force: true })
  }
  for (const s of still.filter(x => seen[x].answer === 'ours')) {
    left.push(refused.includes(s)
      ? `cannot stop ${nameOf(cfg, s)} (pid ${seen[s].pid}): the system refused the signal (a sandbox?): run this command outside the sandbox`
      : `${nameOf(cfg, s)} (pid ${seen[s].pid}) did not stop`)
  }
  for (const s of still.filter(x => seen[x].answer === 'unknown')) left.push(unknownLine(cfg, s, seen[s]))
  // a process of the group can let go of its port a moment after the leader is gone: an `up`
  // right after would take it for someone else's
  const deadline = Date.now() + 5000
  for (const p of PORTS.filter(q => running.includes(q.service) && !still.includes(q.service))) {
    while (Date.now() < deadline && !(await free(cfg.ports[p.key]))) await wait(100)
  }
  if (wasAlloy && alloyHttp && running.includes('otelcol') && !still.includes('otelcol')) {
    while (Date.now() < deadline && !(await free(alloyHttp))) await wait(100)
  }
  if (!SERVICES.some(s => { const p = look(cfg, s); return p.answer !== 'gone' || p.away })) rmSync(portsFile(cfg), { force: true })
  const stopped = running.filter(s => !still.includes(s))
  return { stopped, left, away, names: stopped.map(s => (s === 'otelcol' && wasAlloy ? 'alloy' : s)) }
}

// The line for services whose record was written in another pid namespace, or on the other system
// (awayWords in scripts/lib/process.mjs words it). Read again for the words alone.
function awayNsLine(cfg, away) {
  const kinds = Object.fromEntries(away.map(s => [s, look(cfg, s).away]))
  const onFile = away.flatMap(s => [`${s}.pid`, `${s}.process`]).filter(f => existsSync(join(runDir(cfg), f)))
  return awayWords(away, kinds, runDir(cfg), onFile)
}

// What reset's guard (resetGuard in scripts/lib/process.mjs) is handed of one service, from look's
// answer `p` and the reads it came from (`p.filed`; the files are not read again, so a file changed
// since cannot pair one read's pid with another's answer): whether its .pid and .process are there, the
// pid and the whole record they hold, the error of either that cannot be read, and, for a whole record
// naming another pid than the .pid's, judge's answer of that record.
function guardFiles(cfg, s, p) {
  const { pidThere, pid, pidError, processThere, text, processError } = p.filed
  const record = text === undefined ? null : parseRecord(text)
  const other = record && pid && record.pid !== pid ? judge(record, seenOf(record.pid)) : undefined
  return { service: s, name: nameOf(cfg, s), pidThere, pid, ...(pidError ? { pidError } : {}), processThere, record, ...(processError ? { processError } : {}), look: p, other }
}
const guardOf = (cfg, looks) => resetGuard(looks.map(([s, p]) => guardFiles(cfg, s, p)), { dir: runDir(cfg), cache: cfg.cache })

// --- the graphics card's poller ---
//
// A small Node process of skyggn's own (scripts/grafana-gpu.mjs), started with the stack while the
// card's figures are asked for (start --gpu on) and stopped with it, natively and under Docker
// alike: it reads nvidia-smi on this machine and sends to the collector's port here. Its pid is in
// <data>/run/gpu.pid; it leaves by itself once that file no longer names it.

const POLLER = join(ROOT, 'scripts', 'grafana-gpu.mjs')
const gpuPidFile = cfg => join(runDir(cfg), 'gpu.pid')
const gpuLog = cfg => join(runDir(cfg), 'gpu.log')

// Whether the pid runs this poller for this data folder, by its command line. The poller keeps this
// check, not the services' record: its pid file is its leash, and it leaves once the file no longer
// names it, so a check that cannot read it costs at most one more reading.
function isPoller(cfg, pid) {
  let args
  try { args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0') } catch { return false }
  return args.includes(POLLER) && args.includes(gpuPidFile(cfg))
}

// The poller's pid while the pid file names a process running this poller for this data folder, else 0.
// It reads /proc: on macOS it answers 0, and no poller runs there, as no nvidia-smi does.
function gpuAlive(cfg) {
  if (process.platform === 'darwin') return 0
  const pid = Number(readText(gpuPidFile(cfg)))
  return pid > 0 && isPoller(cfg, pid) ? pid : 0
}

// What nvidia-smi says when asked once: null when it answers, else one plain line.
function nvidiaTrouble() {
  const r = spawnSync('nvidia-smi', GPU_ARGS, { encoding: 'utf8', timeout: GPU_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] })
  return gpuTrouble({ error: r.error, status: r.status, stderr: r.stderr })
}

// Starts the poller unless it runs already: never two. With no nvidia-smi here, one plain line and
// nothing started; one that fails now is tried again by the poller at each reading.
function startGpu(cfg) {
  if (gpuAlive(cfg)) return
  const trouble = nvidiaTrouble()
  if (trouble === 'no nvidia-smi here') {
    console.log('no nvidia-smi here: no GPU figures (the rest of the stack runs)')
    return
  }
  if (foreign(cfg)) {
    console.log(`${notOurs(cfg, 'written')}: no GPU figures`)
    return
  }
  mkdirSync(runDir(cfg), { recursive: true })
  writeFileSync(join(cfg.data, MARK), 'skyggn grafana stack data\n')
  const log = openSync(gpuLog(cfg), 'a')
  writeSync(log, `\n--- started ${new Date().toISOString()} ---\n`)
  const child = spawn(process.execPath, [POLLER, '--port', String(cfg.ports.otlpHttp), '--pid-file', gpuPidFile(cfg)], {
    cwd: cfg.data, detached: true, stdio: ['ignore', log, log], env: process.env,
  })
  closeSync(log)
  writeFileSync(gpuPidFile(cfg), `${child.pid}\n`)
  child.unref()
  console.log(trouble ? `GPU figures every 30 s, once nvidia-smi answers (${trouble})` : 'GPU figures every 30 s (nvidia-smi)')
}

// Stops the poller if it runs, and takes its pid file away. Returns whether one ran.
async function stopGpu(cfg) {
  const pid = gpuAlive(cfg)
  rmSync(gpuPidFile(cfg), { force: true })
  if (!pid) return false
  try { process.kill(pid, 'SIGTERM') } catch {}
  const deadline = Date.now() + 5000
  while (Date.now() < deadline && isPoller(cfg, pid)) await wait(100)
  // read fresh: the pid may be another program's by now
  if (isPoller(cfg, pid)) try { process.kill(pid, 'SIGKILL') } catch {}
  return true
}

// The poller as the choice says: started while the card's figures are asked for, stopped otherwise.
// With the stores off they go to the remote alone, and only with the group machine: unshared, the
// poller does not run, and one line says why.
async function applyGpu(cfg) {
  if (gpuRuns(cfg)) return startGpu(cfg)
  const stopped = await stopGpu(cfg)
  if (gpuOf(cfg) === 'on') console.log(`no GPU figures: with the stores off they go with the group machine, which is not shared (share <groups> with machine sends them)${stopped ? '; stopped the poller' : ''}`)
  else if (stopped) console.log('GPU figures off: stopped the poller')
}

// --- how long the stores keep data ---

const STORES = ['prometheus', 'loki', 'tempo']

// What each store of the stack on these ports keeps, in days, read off the store itself, so it is
// true whoever started it: `{ prometheus, loki, tempo }`, null for one that is down or will not say.
async function keptNow(cfg) {
  const ask = async (s, path, json) => {
    if ((await free(cfg.ports[READY_PORT[s]])) === true) return undefined
    try {
      const res = await fetch(`http://127.0.0.1:${cfg.ports[READY_PORT[s]]}${path}`, { signal: AbortSignal.timeout(2000) })
      if (!res.ok) return undefined
      return json ? (await res.json())?.data : await res.text()
    } catch {
      return undefined
    }
  }
  const [flags, loki, tempo] = await Promise.all([ask('prometheus', '/api/v1/status/flags', true), ask('loki', '/config'), ask('tempo', '/status/config')])
  return keptBy({ flags, loki, tempo })
}

// "7", or "prometheus 30, loki 30, tempo 7" when the stores differ; '' when none would say.
function keptText(kept) {
  const known = STORES.filter(s => kept[s] !== null)
  if (!known.length) return ''
  if (known.every(s => kept[s] === kept[known[0]])) return String(kept[known[0]])
  return known.map(s => `${s} ${kept[s]}`).join(', ')
}

const differs = (kept, days) => STORES.some(s => kept[s] !== null && kept[s] !== days)

// The stores of this command's own stack that keep other than `cfg.retentionDays` are stopped, the
// collector first so what it holds reaches them, for `up` to start again with the new configs. The
// data stays. Says so in one line; returns whether it did.
async function applyKeep(cfg) {
  const running = STORES.filter(s => alive(cfg, s))
  if (!running.length) return false
  const kept = await keptNow(cfg)
  if (!differs(kept, cfg.retentionDays)) return false
  await fetchBefore(cfg, ['otelcol', ...running])
  console.log(`keeping ${daysText(cfg.retentionDays)} (was ${keptText(kept)}): restarting the stores`)
  const { left } = await stopAll(cfg, ['otelcol', ...running])
  if (left.length) stop(left.join('; '))
  return true
}

// The config file's contents, checked: a bad one stops the command before it starts or writes anything.
function savedKeep(cfg) {
  let text = ''
  try {
    if (existsSync(cfg.configFile)) text = readFileSync(cfg.configFile, 'utf8')
  } catch (err) {
    stop(`${cfg.configFile} cannot be read: ${err.code ?? err.message}`)
  }
  try {
    return { text, saved: readSaved(text, cfg.configFile) }
  } catch (err) {
    stop(err.message)
  }
}

const keepLine = cfg => `keeps ${daysText(cfg.retentionDays)}: --keep <days> changes it`

// Said once, when the collector first holds identity back in a stack whose stores already took
// records: those keep it, since nothing in a store is rewritten.
const heldLine = (cfg, docker) => `identity is held back from now on; what the stores took before keeps it until it ages out (${daysText(cfg.retentionDays)}) or ${docker ? `${composeDownData()} deletes all the stack's data` : 'reset --yes deletes all the stack\'s data'}`

// --- configs changed since the stack started ---

// What each service of the native stack would be started with now: its configs and its arguments.
const nativeSums = cfg => nativeSumsOf(renderAll(ROOT, templateVars(cfg, ROOT)), commands(cfg, bins(cfg), join(cfg.data, 'conf')), { otelcol: joinExtra(collectorExtra(cfg, ROOT), machineExtra(cfg)) })

// The sum of the configs and arguments a running service was started with: written beside its pid, or,
// for one started before that was written, the configs `up` filled in for it, as they are in the data
// folder, with the arguments it would be started with now (which no file of it holds). '' when neither says.
function startedSum(cfg, s) {
  const written = readText(sumFile(cfg, s))
  if (written) return written
  const conf = join(cfg.data, 'conf')
  if (!existsSync(conf)) return ''
  try {
    return nativeSumsOf(confFiles(conf), commands(cfg, bins(cfg), conf))[s]
  } catch {
    return ''
  }
}

// Whether a running service's program is another build than this command would start: its folder in the
// cache names its version. One whose program cannot be read is left to its sum.
function otherBuild(cfg, s) {
  const v = buildHere(s, cfg.collector)
  const { exe } = look(cfg, s)
  if (!exe || exe.endsWith(`/${v.id}/${v.bin}`)) return false
  // the build's folder can be a link to one of another name, and a program runs under its real path
  try { return exe !== realpathSync(join(binDir(cfg, v), v.bin)) } catch { return true }
}

// Fetches, before `restarts` stop, all that `up` then starts or restarts in the same run: them, what is not
// up, and what runs another version's program. So a failed download leaves the stack as it was.
const fetchBefore = (cfg, restarts) => ensureBinaries(cfg, servicesOf(cfg).filter(s => restarts.includes(s) || !alive(cfg, s) || otherBuild(cfg, s)))

// The services of this command's own stack started with another version's program or other configs than it
// would start them with now (after an update of skyggn, say) are stopped, for `up` to start again with the new
// ones: the collector with any store, first, so what it holds reaches them. The data stays.
// Says so in one line, naming each, and returns whether it did. Dashboards are read live and never count.
async function applyConfigs(cfg) {
  const running = SERVICES.filter(s => alive(cfg, s))
  if (!running.length) return false
  const want = nativeSums(cfg)
  // another version's program: Loki's and Tempo's arguments name no version, so their sums do not say
  const other = running.filter(s => otherBuild(cfg, s))
  const changed = running.filter(s => {
    const had = startedSum(cfg, s)
    return other.includes(s) || (had !== '' && had !== want[s])
  })
  if (!changed.length) return false
  const flush = changed.some(s => STORES.includes(s)) && running.includes('otelcol') && !changed.includes('otelcol')
  // the line names every service that restarts, the collector too when a store takes it along
  const restarts = flush ? ['otelcol', ...changed] : changed
  await fetchBefore(cfg, restarts)
  const names = listed(SERVICES.filter(s => restarts.includes(s)).map(s => nameOf(cfg, s)))
  if (other.length) console.log(`its program, its configs or its arguments changed since it started: restarting ${names}`)
  else console.log(`its configs or its arguments changed since it started: restarting ${names}`)
  const { left } = await stopAll(cfg, restarts)
  if (left.length) stop(left.join('; '))
  return true
}

// --- the collector: plain or Alloy, and forwarding ---

// What waits for the remote, in bytes, as Alloy on this port says; null when it cannot be asked.
async function waitingNow(port) {
  if (!port || (await free(port)) === true) return null
  try {
    const res = await fetch(`http://127.0.0.1:${port}/metrics`, { signal: AbortSignal.timeout(2000) })
    if (!res.ok) return null
    return forwardState(await res.text())?.waiting ?? null
  } catch {
    return null
  }
}

// Where a remote's queue waits: its folder natively, that folder in the override's volume under Docker.
const queueWhere = (cfg, docker, fwd = cfg.forward) => (docker ? `Docker's volume ${composeProject()}_alloy (${queueName(fwd)})` : queueDir(cfg, fwd))
// Whether two forwardings share a queue: the same address, user and list. The empty list has none.
const sameQueue = (a, b) => Boolean(a && b) && queueName(a) !== null && queueName(a) === queueName(b)
// Whether a forwarding has a queue at all: one that sends something.
const queued = f => Boolean(f) && queueName(f) !== null
// What deletes a queue in Docker's volume: compose's down -v, with the override that names the volume.
const composeDownAll = () => `docker compose -p ${composeProject()} -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v`

// Once a remote's list changes, or forwarding to it stops, what still waits under the old list stays
// in that list's own queue, untouched, and goes only when that remote is sent that list again: one
// line saying how much, where, what sends it and what deletes it. `waiting` is what Alloy said before
// it stopped, null when it could not be asked. `way`, given, is the start that runs the way which
// reads that queue, the remote and list added where they are not the ones saved now.
let queueSaid = false
function keptQueueLine(cfg, fwd, waiting, docker = false, way) {
  queueSaid = true
  const url = hideSecrets(fwd.url)
  const who = `${url} as ${fwd.user} (${listWords(fwd.share)})`
  if (waiting === 0) return `nothing waits for ${who}`
  const where = queueWhere(cfg, docker, fwd)
  // the remote saved now takes share alone; another one is named again, a token file of its own too
  const here = cfg.forward && cfg.forward.url === fwd.url && cfg.forward.user === fwd.user
  const file = fwd.tokenFile && fwd.tokenFile !== tokenFileOf(cfg) ? ` --token-file ${shellArg(fwd.tokenFile)}` : ''
  const remote = `--to ${url} --user ${fwd.user}${file} --share ${listText(fwd.share)}`
  const again = way
    ? `${way}${sameQueue(cfg.forward, fwd) ? '' : here ? ` --share ${listText(fwd.share)}` : ` ${remote}`}`
    : here ? `share ${listText(fwd.share)}` : `start ${remote}`
  // compose's down -v deletes the whole volume: every remote's queue, the one in use too
  const gone = docker ? `${composeDownAll()} deletes it with all the stack's data, every queue too` : 'reset --yes deletes it with all the stack\'s data'
  // with no Alloy to ask, only the folder is known: empty, it still takes 96 KB
  if (waiting === null) return `the queue for ${who} stays in ${where}${docker ? '' : ` (${size(folderSize(where))} on disk)`}: ${again} sends what it holds, ${gone}`
  return `${bytes(waiting)} for ${who} stays in ${where}: ${again} sends it, ${gone}`
}

// The collector of this command's own native stack runs as other than this run asks (the plain
// one for Alloy, or Alloy forwarding elsewhere): it is stopped alone, for up to start the one
// asked for, the stores staying up. Says so in one line; returns whether it did.
async function applyCollector(cfg) {
  const had = runningCollector(cfg)
  if (!had) return false
  const line = switchLine(had, cfg)
  if (!line) return false
  await fetchBefore(cfg, ['otelcol'])
  console.log(line)
  const dropped = queued(had.forward) && !sameQueue(cfg.forward, had.forward) ? had.forward : null
  const waiting = dropped ? await waitingNow(savedPort(cfg) ?? cfg.ports.alloyHttp) : null
  const { left } = await stopAll(cfg, ['otelcol'])
  if (left.length) stop(left.join('; '))
  if (dropped) console.log(keptQueueLine(cfg, dropped, waiting))
  return true
}

// The stores switched off or back on, on this command's own native stack: off, the stores and
// Grafana stop, the collector first so what it holds reaches them, and their data stays; on, Alloy
// alone stops, for up to start the whole stack. Either way Alloy restarts on the other config, and
// what waits for the remote stays in its queue, whose name the switch does not change. Whatever a
// switch needs is fetched, and the ports it needs are looked at, before anything stops. Says so in
// a line or two; returns whether it did.
async function applyStores(cfg) {
  const four = SERVICES.filter(s => s !== 'otelcol')
  const had = runningCollector(cfg)
  const off = storesOff(cfg)
  const running = off ? four.filter(s => alive(cfg, s)) : []
  if (off ? !running.length : had?.stores !== 'off') return false
  if (!off) await storesPortsFree(cfg)
  await portsAhead(cfg)
  await ensureBinaries(cfg, off ? ['otelcol'] : SERVICES)
  console.log(off ? storesOffLine(running, cfg.data) : storesOnLine)
  const dropped = queued(had?.forward) && !sameQueue(cfg.forward, had.forward) ? had.forward : null
  const waiting = dropped ? await waitingNow(savedPort(cfg) ?? cfg.ports.alloyHttp) : null
  const { left } = await stopAll(cfg, had ? ['otelcol', ...running] : running)
  if (left.length) stop(left.join('; '))
  // what else changes for the collector, said as a switch says it, without the stores that stay up
  // (they do not: they stop, or start); else that its config did
  if (had) console.log(switchLine(had, { collector: cfg.collector, forward: cfg.forward, stores: 'off' }) ?? restartLine(queued(had.forward) && !dropped))
  if (dropped) console.log(keptQueueLine(cfg, dropped, waiting))
  return true
}
// Stops, naming each, where a port the stores need back from alloy alone is taken.
async function storesPortsFree(cfg) {
  const busy = await busyPorts(cfg, SERVICES.filter(s => s !== 'otelcol' && !alive(cfg, s)))
  if (busy.length) stop(busy.map(b => b.line).join('; '))
}
// Whether this start switches the stores of this command's native stack off or back on.
const turning = cfg => (storesOff(cfg) ? SERVICES.some(s => s !== 'otelcol' && alive(cfg, s)) : runningCollector(cfg)?.stores === 'off')

// Alloy's port as up wrote it down, for one asked of after the switch away from it.
function savedPort(cfg) {
  try { return JSON.parse(readFileSync(portsFile(cfg), 'utf8')).alloyHttp } catch { return undefined }
}

// Forwarding remembered before and stopped now, with no Alloy running to say so as it stopped:
// what waited stays, said once, with what can be known of it. The queue is where the way that last
// ran keeps it: alloy alone ran natively, whichever way the stack runs now. Once the way moves, the same remote and list are a queue in the other place, which
// the new collector does not read: named too, with the way that reads it. `docker` is null for a
// stack that is not this command's, whose way says nothing of the queue.
function queueLeft(cfg, saved, docker) {
  const had = saved.forward
  const wasDocker = !storesOff(saved) && saved.way === 'docker'
  const moved = docker !== null && wasDocker !== docker
  if (!queued(had) || queueSaid || (sameQueue(cfg.forward, had) && !moved)) return
  if (!wasDocker && !existsSync(queueDir(cfg, had))) return
  const way = !moved ? undefined : storesOff(saved) ? 'stop, then start --stores off --native' : wasDocker ? 'stop, then start --stores on --docker' : 'stop, then start --native'
  console.log(keptQueueLine(cfg, had, null, wasDocker, way))
}

// The line that says what a saved remote is sent, and how it stops. With the stores off (`alone`) it
// is no copy, and nothing is kept here.
const forwardingLine = (fwd, alone = false) => (alone && fwd.share.length ? aloneSending(fwd) : fwd.share.length
  ? `forwarding a copy to ${hideSecrets(fwd.url)} as ${fwd.user}: ${listWords(fwd.share)}; start --local stops it`
  : `a remote is kept, ${hideSecrets(fwd.url)} as ${fwd.user}, and sent nothing: share <groups> picks what goes`)

// --- binaries ---

// The command as it was run, its words as a shell takes them and an address's secrets hidden: a
// failed download names it, since start, up and share can each reach one.
let ranAs = 'node scripts/grafana.mjs'

// Fetches and unpacks what is missing. Each archive's sum is checked before it is unpacked, and
// an unpack lands in a side folder first, so a half-done one never counts.
async function ensureBinaries(cfg, services) {
  const dl = join(cfg.cache, 'dl')
  mkdirSync(dl, { recursive: true })
  for (const v of SERVICES.filter(s => services.includes(s)).map(s => buildHere(s, cfg.collector))) {
    if (existsSync(join(binDir(cfg, v), v.bin))) continue
    const file = join(dl, archiveName(v))
    if (existsSync(file)) {
      try {
        await checkArchive(file, v.sha256)
      } catch (err) {
        stop(`${err.message}: delete it and run ${ranAs} again`)
      }
    } else await download(v, file, { again: `check the network and run ${ranAs} again`, alone: storesOff(cfg) })
    console.log(`unpacking ${v.id}`)
    const side = join(cfg.cache, `.${v.id}.unpacking`)
    rmSync(side, { recursive: true, force: true })
    mkdirSync(side, { recursive: true })
    if (file.endsWith('.zip')) unzip(file, side)
    else {
      const code = await new Promise(done => spawn('tar', ['-xzf', file, '-C', side, `--strip-components=${v.strip}`], { stdio: 'inherit' })
        .on('error', () => done(-1)).on('close', done))
      if (code !== 0) stop(`could not unpack ${file} (tar exited ${code})`)
    }
    chmodSync(join(side, v.bin), 0o755)
    rmSync(binDir(cfg, v), { recursive: true, force: true })
    renameSync(side, binDir(cfg, v))
  }
}

// --- commands ---

const nativeHere = () => runsNatively(process)
// Where this Node cannot run the native stack: what `what` (up, or this) cannot do, said for an Intel
// Node on Apple silicon in its own words.
const notNativeLine = what => (translatedHere()
  ? intelNeeds(what)
  : `the stack runs on ${NATIVE_ON} only; grafana/docker-compose.yml is the other way`)

// An Intel Node on Apple silicon beside the native stack (intelRefusal): asked once near the top of
// each command that would start or restart a service. `starts`: the command may start the stack from
// nothing (start, up); share and label only restart what runs.
function intelBeside(cfg, { starts = true, docker = false, saved = cfg.savedWay } = {}) {
  if (!translatedHere()) return
  const line = intelRefusal({
    translated: true, starts, docker, saved,
    onFile: SERVICES.some(s => look(cfg, s).answer !== 'gone'),
    nativeData: nativeDataIn(cfg.data),
  })
  if (line) stop(line)
}

// Stops, before anything is fetched or started, where a port these services (`missing`) need is taken: by
// another's service that answers there, or by anything else.
async function portsFree(cfg, missing) {
  const alone = storesOff(cfg)
  const busy = await busyAll(cfg, missing)
  if (!busy.length) return
  const others = await strangers(cfg, missing)
  // alone, sample and the stores' commands do not work beside it: only what stops it is said
  if (alone && others.includes('otelcol')) stop(strangerAlone(cfg))
  if (others.length) {
    // a service that answers explains every port of its own that is taken
    const rest = busy.filter(b => !others.includes(b.service)).map(b => b.line)
    stop([
      `${listed(others)} already ${others.length > 1 ? 'answer on their ports' : 'answers on its port'}, not started by this command: ` +
      `use ${others.length > 1 ? 'them' : 'it'} as ${others.length > 1 ? 'they are' : 'it is'} (status, sample, on and off work beside ${others.length > 1 ? 'them' : 'it'}), ` +
      `or stop ${others.length > 1 ? 'them' : 'it'} first${composeSaid() ? ` (if Docker runs ${others.length > 1 ? 'them' : 'it'}: ${dockerDown})` : ''}`,
      ...rest,
    ].join('; '))
  }
  stop(busy.map(b => b.line).join('; '))
}
// The same looked at beside services of this command's own that run, before one of them is stopped for
// another: what is down, and Alloy's own where it is new: Alloy takes over from the plain collector, or its
// port was moved since it started.
async function portsAhead(cfg) {
  await portsFree(cfg, servicesOf(cfg).filter(s => !alive(cfg, s)))
  const runs = runningCollector(cfg)
  if (cfg.collector !== 'alloy' || !runs) return
  if (runs.collector === 'alloy' && (savedPort(cfg) ?? cfg.ports.alloyHttp) === cfg.ports.alloyHttp) return
  const busy = await busyOf([{ service: 'alloy', port: cfg.ports.alloyHttp, env: 'SKYGGN_GRAFANA_ALLOY_PORT' }])
  if (busy.length) stop(busy[0].line)
}

// `brief` leaves the per-service lines and the next step to `start`, which says its own.
async function up(cfg, { brief = false } = {}) {
  if (!nativeHere()) stop(notNativeLine('up'))
  // ps prints a program's path in a form of its own past printable ASCII: it would never be known again
  if (process.platform === 'darwin' && !printable(cfg.cache)) stop(`the cache folder ${JSON.stringify(cfg.cache)} holds a backslash or a character beyond plain ASCII, which ps does not print as it is: set SKYGGN_GRAFANA_CACHE to a folder whose path holds neither`)
  if (foreign(cfg)) stop(notOurs(cfg, 'written'))
  const away = elsewhere(cfg)
  if (away.length) stop(away.join('; '))
  refuseUnknown(cfg)
  samePorts(cfg)
  if (sends(cfg)) tokenFileOk(cfg.forward.tokenFile, await forwardsNow(cfg, cfg.had?.forward))
  // the ports of what is down, and Alloy's own where the plain collector runs, before anything stops;
  // a switch of the stores looks at its own
  if (!turning(cfg) && SERVICES.some(s => alive(cfg, s))) await portsAhead(cfg)
  // the stores switched off or back on first: with them off, applyKeep finds none to restart
  await applyStores(cfg)
  await applyKeep(cfg)
  await applyCollector(cfg)
  await applyConfigs(cfg)
  // with the stores off, Alloy alone: it is all that is started, waited for and stopped
  const alone = storesOff(cfg)
  const missing = servicesOf(cfg).filter(s => !alive(cfg, s))
  if (!missing.length) {
    console.log(alone ? `already up: alloy alone at http://127.0.0.1:${cfg.ports.otlpHttp}; nothing is kept here` : `already up: Grafana at http://127.0.0.1:${cfg.ports.grafana}`)
    return
  }
  await portsFree(cfg, missing)
  await ensureBinaries(cfg, missing)
  // the download can take minutes: look again just before starting
  const busy = await busyAll(cfg, missing)
  const heldBefore = readText(identityFile(cfg))
  const hadData = STORES.some(st => { try { return readdirSync(join(cfg.data, st)).length > 0 } catch { return false } })
  if (busy.length) stop(busy.map(b => b.line).join('; '))

  // the download can take minutes: look again before moving in
  if (foreign(cfg)) stop(notOurs(cfg, 'written'))
  mkdirSync(cfg.data, { recursive: true })
  writeFileSync(join(cfg.data, MARK), 'skyggn grafana stack data\n')
  // alone, no store folder and no rendered config of the stack's: Alloy's one file is all it reads
  for (const d of alone ? ['run'] : ['run', 'prometheus', 'loki', 'tempo', 'grafana/data', 'grafana/logs', 'grafana/plugins']) {
    mkdirSync(join(cfg.data, d), { recursive: true })
  }
  const conf = join(cfg.data, 'conf')
  // a config only one system is handed is written only where it is
  for (const [rel, text] of alone ? [] : handedFiles(renderAll(ROOT, templateVars(cfg, ROOT)), handedOf(commands(cfg, bins(cfg), conf)))) {
    mkdirSync(dirname(join(conf, rel)), { recursive: true })
    writeFileSync(join(conf, rel), text)
  }
  // Alloy's one file reads every address from its environment: rendered as the collector is about
  // to start, so an edit in the checkout or a change of list reaches it only through a restart its
  // sum asks for
  if (cfg.collector === 'alloy' && missing.includes('otelcol')) {
    writeAlloyConf(cfg)
    mkdirSync(join(cfg.data, ALLOY_DATA), { recursive: true, mode: 0o750 })
    if (sends(cfg)) {
      // a copy of the records forwarded: no one else's to read
      mkdirSync(queueDir(cfg), { recursive: true, mode: 0o750 })
      chmodSync(queueDir(cfg), 0o750)
      rememberQueue(cfg)
    }
  }

  const cmds = commands(cfg, bins(cfg), conf)
  const sums = nativeSums(cfg)
  const t0 = Date.now()
  // A Ctrl-C, a TERM or a HUP between a spawn and its record would leave a service running with
  // nothing on file, which no command could stop. Around the spawns it is only noted: the run stops
  // once what started is on file, as a stop at a signal ends elsewhere.
  let caught
  const note = sig => { caught ??= sig }
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  for (const sig of signals) process.on(sig, note)
  const heard = async () => {
    // a signal's handler runs in the loop's poll for events: two turns hold one whole poll, whatever
    // phase this runs in
    for (const turn of [1, 2]) await new Promise(done => setImmediate(done, turn))
    if (caught) stop(`stopped by ${caught}: what started is on file; down stops it`, 128 + osConstants.signals[caught])
  }
  for (const s of servicesOf(cfg)) {
    if (!missing.includes(s)) {
      if (!brief) console.log(`${nameOf(cfg, s).padEnd(10)} already running`)
      continue
    }
    // kept across starts, so the log of a crash is still there after the next up
    const log = openSync(logFile(cfg, s), 'a')
    writeSync(log, `\n--- started ${new Date().toISOString()} ---\n`)
    // detached: its own session and process group, so it outlives this command and `down`
    // stops it with its children (Grafana's plugin processes).
    // as /proc/<pid>/exe will name it, so a later command knows the process whatever cache it
    // is told of; on macOS as handed to spawn, which is what ps prints
    let program = cmds[s].bin
    if (process.platform !== 'darwin') try { program = realpathSync(program) } catch {}
    const child = spawn(cmds[s].bin, cmds[s].args, {
      cwd: cfg.data, detached: true, stdio: ['ignore', log, log], env: { ...process.env, ...cmds[s].env },
    })
    // no process was made: its error comes on the next tick, and there is nothing to write down
    if (child.pid === undefined) {
      const err = await new Promise(done => child.once('error', done))
      closeSync(log)
      stop(`${nameOf(cfg, s)} could not be started: ${err.code ?? err.message} (${cmds[s].bin})`)
    }
    // its record, with nothing awaited since the spawn: no pid is ever on file without its start
    const seen = seenOf(child.pid)
    const rec = recordFrom(child.pid, program, seen)
    if (!rec) {
      // its group, which its start made: our own child, and unreaped, so the pid is still its
      try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
      closeSync(log)
      await heard()
      stop(`the start of ${nameOf(cfg, s)} cannot be read ${seen.ns === MACOS ? `(${seen.unread ?? 'ps says nothing of it'})` : 'in /proc'}: stopped it, nothing written of it`)
    }
    try {
      writeFileSync(processFile(cfg, s), `${JSON.stringify(rec)}\n`)
      writeFileSync(pidFile(cfg, s), `${child.pid}\n`)
    } catch (err) {
      // not on file, no later command could find it: stopped through its own handle, as above
      try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
      closeSync(log)
      for (const f of [processFile(cfg, s), pidFile(cfg, s)]) try { rmSync(f, { force: true }) } catch {}
      await heard()
      stop(`${nameOf(cfg, s)} could not be written down in ${runDir(cfg)} (${err.code ?? err.message}): stopped it`)
    }
    closeSync(log)
    writeFileSync(programFile(cfg, s), `${program}\n`)
    writeFileSync(sumFile(cfg, s), `${sums[s]}\n`)
    // alone it says so too, for the switch back and for status; with the stores on it has no stores key
    if (s === 'otelcol' && cfg.collector === 'alloy') writeFileSync(kindFile(cfg), `${JSON.stringify({ collector: 'alloy', forward: cfg.forward ?? null, ...(alone ? { stores: 'off' } : {}) })}\n`)
    // what the stores were last given of identity: alone they are given nothing, and the file is left as it is
    if (s === 'otelcol' && !alone) writeFileSync(identityFile(cfg), `${identityOf(cfg)}\n`)
    child.unref()
    await heard()
  }
  // a stop at a signal while the services come up ends at once, as before: what started is on file
  for (const sig of signals) process.off(sig, note)
  writeFileSync(portsFile(cfg), `${JSON.stringify(cfg.ports)}\n`)
  const deadline = Date.now() + 120000
  const results = await Promise.all(missing.map(async s => [s, await ready(cfg, s, deadline), Date.now() - t0]))
  if (!brief) for (const [s, ok, ms] of results) if (ok) console.log(`${shownName(s, cfg.collector).padEnd(10)} ready     ${(ms / 1000).toFixed(1)} s`)
  const failed = results.filter(([, ok]) => !ok).map(([s]) => s)
  if (failed.length) {
    const { left } = await stopAll(cfg)
    // the card's poller stops with the stack, and is not left posting to a dead port
    const gpu = await stopGpu(cfg)
    stop(`${failed.map(s => shownName(s, cfg.collector)).join(', ')} did not become ready; stopped the stack${gpu ? ' and the GPU poller' : ''}${left.length ? ` but ${left.join('; ')}` : ''}. Log: ${logFile(cfg, failed[0])}`)
  }
  // the first start that holds identity back, of a stack whose stores took records before
  if (missing.includes('otelcol') && !alone && hadData && identityOf(cfg) === 'drop' && heldBefore !== 'drop') console.log(heldLine(cfg, false))
  if (brief) return
  queueLeft(cfg, cfg.had ?? {}, false)
  if (alone) {
    // up writes no settings: an address of the Grafana that stopped is named, and goes at the next on
    const stale = staleGrafana(cfg)
    for (const line of aloneLines(cfg.forward, settingsGrafana(cfg) ?? stale)) console.log(line)
    if (stale) console.log(`grafanaUrl in ${stale} names the local Grafana, which is off: ${onCommand({ settings: cfg.settingsPath === cfg.settings ? undefined : cfg.settingsPath })} takes it out`)
    return
  }
  if (cfg.forward) console.log(forwardingLine(cfg.forward))
  console.log(`Grafana: http://127.0.0.1:${cfg.ports.grafana}`)
  console.log('next: node scripts/grafana.mjs sample   (a made-up session), or ... on   (your own sessions)')
}

// A Grafana address the person set for skyggn's link in the settings file up and start act beside:
// one of their own, not this stack's; undefined for none, or a file that cannot be read.
function settingsGrafana(cfg, settingsPath = cfg.settingsPath ?? cfg.settings) {
  let text = ''
  try { text = readFileSync(settingsTarget(settingsPath), 'utf8') } catch { return undefined }
  const own = cloneOption(text, 'grafanaUrl')
  return typeof own === 'string' && own !== '' && own !== `http://127.0.0.1:${cfg.ports.grafana}` ? own : undefined
}

// The settings file up acts beside, when it holds this stack's own Grafana address for skyggn's
// link (under skyggn or skyggn@inline): what on wrote while the stores ran; undefined otherwise.
function staleGrafana(cfg, settingsPath = cfg.settingsPath ?? cfg.settings) {
  const file = settingsTarget(settingsPath)
  let text = ''
  try { text = readFileSync(file, 'utf8') } catch { return undefined }
  const ours = `http://127.0.0.1:${cfg.ports.grafana}`
  return ['skyggn', CLONE_ID].some(id => cloneOption(text, 'grafanaUrl', id) === ours) ? file : undefined
}

// The one file Alloy runs, written into <data>/conf-alloy (750) as a file of 640, by a temporary file
// and a rename: local.alloy as it is when nothing is sent, else forward.alloy rendered from the
// contract for the saved list, or alone.alloy with the stores off. Written first; every other file there is removed then (`later`
// leaves that to the `tidy` it returns), so the folder holds that one. Natively up calls it as the
// collector is about to start; under Docker start calls it right before compose runs, and the
// override mounts the folder: there the other file goes only once compose has gone through, and
// `undo` puts the file of this name back as it was when compose fails, so the folder still holds
// what the running container names. The data folder is made with its mark, and one that is not
// this stack's is refused.
function writeAlloyConf(cfg, { later = false } = {}, contract = readContract(ROOT)) {
  const name = alloyTemplate(cfg)
  const text = alloyText(cfg, ROOT, contract)
  if (foreign(cfg)) stop(notOurs(cfg, 'written'))
  mkdirSync(cfg.data, { recursive: true })
  if (!existsSync(join(cfg.data, MARK))) writeFileSync(join(cfg.data, MARK), 'skyggn grafana stack data\n')
  const dir = join(cfg.data, ALLOY_CONF)
  mkdirSync(dir, { recursive: true, mode: 0o750 })
  chmodSync(dir, 0o750)
  const file = join(dir, name)
  let was = null
  try { was = readFileSync(file) } catch {}
  const put = body => {
    const tmp = join(dir, `.${name}.skyggn-${process.pid}.tmp`)
    writeFileSync(tmp, body, { mode: 0o640 })
    chmodSync(tmp, 0o640)
    renameSync(tmp, file)
  }
  put(text)
  const tidy = () => { for (const e of readdirSync(dir)) if (e !== name) rmSync(join(dir, e), { recursive: true, force: true }) }
  const undo = () => { if (was === null) rmSync(file, { force: true }); else put(was) }
  if (!later) tidy()
  return { file, tidy, undo }
}

// The config file as it is now, '' for none.
const configText = cfg => { try { return readFileSync(cfg.configFile, 'utf8') } catch { return '' } }

// A fetch can take minutes: a config file another run has changed since this one read it (`text`) is not
// written over with what this one knew. Said while nothing is saved or stopped.
function sameStill(cfg, text) {
  if (configText(cfg) !== text) stop(`${cfg.configFile} was changed meanwhile: nothing changed here, run this again`)
}

// The config file put back as this run read it (`text`, '' for none), when a change could not be
// applied: what it says is then what runs.
function putBack(cfg, text) {
  if (!text) return rmSync(cfg.configFile, { force: true })
  const tmp = `${cfg.configFile}.skyggn-${process.pid}.tmp`
  writeFileSync(tmp, text)
  renameSync(tmp, cfg.configFile)
}

// Which address, user and list each queue folder is for, as up wrote it down beside them: `{ name: { url, user, share } }`.
const queueRecord = cfg => join(cfg.data, ALLOY_DATA, QUEUE_RECORD)
function queuesKnown(cfg) {
  try {
    const data = JSON.parse(readFileSync(queueRecord(cfg), 'utf8'))
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}
function rememberQueue(cfg) {
  const known = queuesKnown(cfg)
  const name = queueName(cfg.forward)
  const share = cfg.forward.share
  const had = known[name]
  if (had?.url === cfg.forward.url && had?.user === cfg.forward.user && Array.isArray(had.share) && listText(had.share) === listText(share)) return
  writeFileSync(queueRecord(cfg), `${JSON.stringify({ ...known, [name]: { url: cfg.forward.url, user: cfg.forward.user, share } }, null, 2)}\n`, { mode: 0o640 })
}

// Every remote's queue folder in the native stack's data that holds a file: `{ dir, who, current,
// held }`, `who` its address and user as printed, `current` for the one the running Alloy forwards
// to, `held` the bytes its files hold as read off them (null when one cannot be read).
function queuesHere(cfg, running) {
  const base = join(cfg.data, ALLOY_DATA)
  let names = []
  try { names = readdirSync(base).filter(n => /^queue(-[0-9a-f]{12})?$/.test(n)) } catch {}
  const known = queuesKnown(cfg)
  return names.map(n => join(base, n)).filter(dir => { try { return readdirSync(dir).length > 0 } catch { return false } }).map(dir => {
    const n = dir.slice(base.length + 1)
    const fwd = known[n]
    const list = Array.isArray(fwd?.share) && fwd.share.every(g => typeof g === 'string') ? ` (${listWords(fwd.share)})` : ''
    const who = fwd?.url ? `${hideSecrets(fwd.url)}${fwd.user ? ` as ${fwd.user}` : ''}${list}` : 'a remote'
    return { dir, who, current: Boolean(running) && n === queueName(running), held: folderHolds(dir) }
  })
}

// What a queue folder's files hold, in bytes, read off them; null when one cannot be read.
function folderHolds(dir) {
  let total = 0
  try {
    for (const f of readdirSync(dir)) {
      const held = queueFileHolds(readFileSync(join(dir, f)))
      if (held === null) return null
      total += held
    }
  } catch {
    return null
  }
  return total
}

async function down(cfg) {
  const { stopped, left, away, names } = await stopAll(cfg)
  // the card's poller stops with the stack
  if (await stopGpu(cfg)) names.push('the GPU poller')
  if (stopped.length) console.log(`stopped ${names.join(', ')}; data kept in ${cfg.data}`)
  if (away.length) console.log(awayNsLine(cfg, away))
  if (left.length) stop(left.join('; '))
  if (stopped.length) return
  if (names.length) return console.log('stopped the GPU poller')
  const others = await strangers(cfg)
  if (!others.length) return away.length ? undefined : console.log('nothing was running')
  const many = others.length > 1
  console.log(`nothing of this command's was running; ${listed(others)} ${many ? 'answer on their ports' : 'answers on its port'}, not started by it` +
    (composeSaid() ? `: if Docker runs ${many ? 'them' : 'it'}, ${dockerDown} stops ${many ? 'them' : 'it'}` : ''))
}

function folderSize(path) {
  let total = 0
  const walk = p => {
    let st
    try { st = lstatSync(p) } catch { return }
    if (st.isDirectory()) for (const e of readdirSync(p)) walk(join(p, e))
    else total += st.size
  }
  walk(path)
  return total
}

// When the newest record of that service arrived, asked of Loki over growing windows so an
// active stack answers from its last hour.
async function lastRecord(cfg, selector) {
  const now = Date.now()
  for (const hours of [1, 24, cfg.retentionDays * 24]) {
    const q = new URLSearchParams({
      query: selector, limit: '1', direction: 'backward',
      start: String((now - hours * 3600e3) * 1e6), end: String((now + 60e3) * 1e6),
    })
    const res = await fetch(`http://127.0.0.1:${cfg.ports.loki}/loki/api/v1/query_range?${q}`, { signal: AbortSignal.timeout(2000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const stamps = (await res.json()).data.result.flatMap(r => r.values.map(v => Number(BigInt(v[0]) / 1000000n)))
    if (stamps.length) return Math.max(...stamps)
  }
  return 0
}

// Whether what answers on this command's ports is its own compose project. A Docker that cannot
// be asked cannot say, and counts as no.
function ownCompose(cfg) {
  return dockerHere().ok === true && composeRunning() && projectOn(SERVICES.map(s => cfg.ports[READY_PORT[s]])) === composeProject()
}

// The list the running collector of this command's native stack was started with, as its kind file
// says: [] when it sends nothing, undefined when no Alloy of this command's runs.
function runningList(cfg) {
  const r = runningCollector(cfg)
  if (r?.collector !== 'alloy') return undefined
  return r.forward?.share ?? []
}

// What `status` says. With `json`, no line is printed: the same values, filled beside each line
// below from the same reads, go to stdout once as one JSON document, and the token file is judged
// by its size alone, never opened. scripts/specs/status-json.spec.mjs holds the document's shape.
async function status(cfg, settingsPath, { json = false } = {}) {
  samePorts(cfg)
  const pad = s => s.padEnd(13)
  const say = line => { if (!json) console.log(line) }
  // with the stores off, Alloy alone: its one row, and no question asked of a store, of Grafana or
  // of Docker; the document says so beside its shape
  const alone = storesOff(cfg)
  const facts = { shape: 1, skyggn: ownVersion(), ...(alone ? { stores: 'off' } : {}), services: [] }
  const others = await strangers(cfg, servicesOf(cfg))
  // what answers that is not this command's own: another's, and one that cannot be told
  const seen = [...others]
  // its own stack under Docker is not a stranger's; a Docker that cannot be asked cannot say
  const isDockers = !alone && others.length > 0 && ownCompose(cfg)
  // nor is one of this compose project that another folder made, which start refuses to make again
  const dockers = isDockers && !otherFolder()
  for (const s of servicesOf(cfg)) {
    const p = look(cfg, s)
    // one that cannot be told is up as its port says
    const unknown = p.answer === 'unknown'
    const away = p.elsewhere ? `  (from ${p.elsewhere}, not ${cfg.cache})` : unknown ? `  (cannot tell whose: ${p.why})` : others.includes(s) ? (dockers ? '  (Docker)' : '  (not started by this command)') : ''
    // the collector that runs natively, else the one remembered
    const shown = alone ? ALONE_SHOWN : isDockers ? shownName(s, cfg.collector) : nameOf(cfg, s)
    const up = unknown ? await answers(cfg, s) : p.answer !== 'gone' || others.includes(s)
    if (unknown && up) seen.push(s)
    const whose = unknown ? 'unknown' : !up ? null : p.elsewhere ? 'elsewhere' : p.answer === 'ours' ? 'this' : dockers ? 'docker' : 'other'
    facts.services.push({ service: s, shown, up, address: address(s, cfg.ports), whose, from: p?.elsewhere ?? null })
    // alone, what its being up or down means: one of another's on its port says only whose it is
    const means = !alone ? '' : !up ? `: ${ALONE_LOST}` : whose === 'other' ? '' : `; ${ALONE_KEPT}`
    say(`${pad(shown)}${up ? 'up  ' : 'down'}  ${address(s, cfg.ports)}${means}${away}`)
  }
  // a service on file that the other system started, which start and up refuse beside: why, once
  const sys = servicesOf(cfg).filter(s => look(cfg, s).away === 'system')
  if (sys.length) say(awayNsLine(cfg, sys))
  // under Docker the stores write to its volumes, not to the native stack's folder; alone, the
  // folder holds what waits for the remote, and the stores' data while it is kept for their return
  facts.data = isDockers ? { docker: true, project: composeProject() } : { docker: false, folder: cfg.data, bytes: existsSync(cfg.data) ? folderSize(cfg.data) : null }
  if (alone) facts.data.storesKept = nativeDataIn(cfg.data)
  const held = !alone || facts.data.bytes === null ? '' : `: alloy's queue, logs and state${facts.data.storesKept ? ', and the stores\' data kept for start --stores on' : ''}`
  say(`${pad('data')}${facts.data.docker ? `Docker's volumes (compose project ${facts.data.project})` : `${cfg.data} (${facts.data.bytes === null ? 'none yet' : size(facts.data.bytes)}${held})`}`)
  facts.keeps = alone ? null : { text: await keepsLine(cfg, seen) }
  if (!alone) say(`${pad('keeps')}${facts.keeps.text}`)
  // said only when the stores get it: holding it back is the rule
  facts.identity = identityOf(cfg)
  if (facts.identity === 'keep' && !alone) say(`${pad('identity')}kept in the stores (start --identity keep): start --identity drop holds it back; a remote never gets it`)
  // the machine's figures are said only when off, the card's only when on: each one's default is not said
  facts.machine = machineOf(cfg)
  // alone they go with the group machine too: --machine on alone collects nothing
  const unshared = alone && !cfg.forward?.share?.includes('machine')
  if (facts.machine === 'off') say(`${pad('machine')}off: the machine's memory and load are not collected (start --machine on ${unshared ? 'and share <groups> with machine collect' : 'collects'} them)`)
  facts.gpu = { on: gpuOf(cfg) === 'on', poller: null }
  if (facts.gpu.on) {
    const pid = gpuAlive(cfg)
    facts.gpu.poller = pid || null
    // alone, the card's figures go with the group machine: with it not shared, start starts no poller
    if (alone && !gpuRuns(cfg) && !pid) say(`${pad('gpu')}${GPU_UNSHARED}`)
    else say(`${pad('gpu')}on, every 30 s: ${pid ? `the poller runs (pid ${pid})` : 'the poller does not run: start starts it'}; start --gpu off stops it`)
  }
  // only while a remote is saved: where, its list from the config file and the one the running
  // collector was started with, and, while something is sent, what Alloy says of it on its own port
  facts.forward = null
  // and with none saved, a line where the collector that runs still sends to one
  facts.stray = cfg.forward ? null : await strayRemote(cfg) || null
  if (facts.stray) say(`${pad('forward')}${facts.stray}`)
  if (cfg.forward) {
    const fwd = cfg.forward
    const running = runningList(cfg)
    facts.forward = {
      url: hideSecrets(fwd.url), user: fwd.user, share: fwd.share ?? [], running: running ?? null, differs: null, label: fwd.label ?? null, tokenFile: fwd.tokenFile,
      token: null, tokenRead: false, replaced: false, answers: null, state: null, where: null, port: null,
    }
    if (!sends(cfg)) {
      for (const line of forwardLines(fwd, null, { running })) say(line)
    } else {
      const port = cfg.ports.alloyHttp
      let state = null
      let answered = false
      if ((await free(port)) !== true) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/metrics`, { signal: AbortSignal.timeout(2000) })
          if (res.ok) {
            answered = true
            state = forwardState(await res.text())
          }
        } catch {}
      }
      // the token file's own check, and under Docker whether the container still holds that file
      const token = tokenFileProblem(fwd.tokenFile, { read: !json })
      const held = isDockers && !token ? dockerLabels().get('otelcol') ?? '' : ''
      const replaced = held.includes('-') && held.slice(held.lastIndexOf('-') + 1) !== tokenFileId(statOr(fwd.tokenFile))
      const where = queueWhere(cfg, isDockers)
      Object.assign(facts.forward, { token, tokenRead: !json, replaced, answers: answered, state, where, port })
      for (const line of forwardLines(fwd, state, { where, port, answers: answered, trouble: token, replaced, running })) say(line)
    }
    // natively the line above names the list that runs, and here is the rest: another remote or label, or a
    // record that does not say; a container's cannot be read
    const now = runningCollector(cfg)
    if (now?.forward?.share.length && (!oneRemote(now.forward, fwd) || now.forward.label !== fwd.label)) {
      facts.forward.differs = `${listWords(now.forward.share)} to ${hideSecrets(now.forward.url)} as ${now.forward.user}, ${now.forward.label ? `label ${now.forward.label}` : 'no label'}: start sends as saved`
    } else if (now?.untold || (!now && !alone && others.includes('otelcol'))) {
      const waits = await waitsForStart(cfg, cfg)
      if (waits) facts.forward.differs = mayLine(waits)
    }
    if (facts.forward.differs) say(`${pad('  running')}${facts.forward.differs}`)
  }
  let state
  try {
    const text = existsSync(settingsPath) ? readFileSync(settingsPath, 'utf8') : undefined
    // skyggn's half by the options of the copy that loads
    state = text !== undefined ? exportState(text, cfg.ports.otlpHttp, { installed: installedAlone(text, isSkyggn, homedir(), insideHere()), grpc: cfg.ports.otlpGrpc }) : { claude: 'off', skyggn: 'off' }
  } catch (err) {
    state = { claude: err.message, skyggn: err.message, reports: err.message }
  }
  facts.settings = { file: settingsPath, claude: state.claude, skyggn: state.skyggn, reports: state.reports ?? 'off' }
  say(`${pad('settings')}${settingsPath}`)
  say(`${pad('  claude')}${facts.settings.claude}`)
  say(`${pad('  skyggn')}${facts.settings.skyggn}`)
  say(`${pad('  reports')}${facts.settings.reports}`)
  // alone, nothing here holds the records, and no store is asked what it holds
  if (alone) {
    facts.last = null
    facts.unlisted = []
    if (json) process.stdout.write(`${JSON.stringify(facts, null, 2)}\n`)
    return
  }
  // the sample's records are no sign that a session of yours sent anything
  const real = '| session_id!~"sample-.*"'
  // Claude Code's records under any name of its family, as the contract says it
  const claude = () => `${lastClaudeSelector(readContract(ROOT))} ${real}`
  facts.last = {}
  for (const [name, selector] of [['claude', claude], ['skyggn', () => `{service_name="skyggn"} ${real}`]]) {
    let last
    if (!alive(cfg, 'loki') && !seen.includes('loki')) last = { unknown: 'Loki is down' }
    else {
      try {
        const at = await lastRecord(cfg, selector())
        last = at ? { at: new Date(at).toISOString() } : { none: true }
      } catch (err) {
        last = { unknown: err.message }
      }
    }
    facts.last[name] = last
    say(`${pad('last ' + name)}${last.at ? ago(Date.now() - Date.parse(last.at)) : last.none ? 'none yet' : `unknown (${last.unknown})`}`)
  }
  // what the stores hold over the last day that the contract does not list; whatever happens,
  // it costs a line and never the exit code
  facts.unlisted = []
  try {
    facts.unlisted = await driftOf(cfg, seen, readContract(ROOT))
  } catch (err) {
    facts.unlisted = [`${pad('unlisted')}unknown: ${err.message}`]
  }
  for (const line of facts.unlisted) say(line)
  if (json) process.stdout.write(`${JSON.stringify(facts, null, 2)}\n`)
}

// This folder's version, as its manifest says it; null when the manifest cannot be read.
function ownVersion() {
  try { return JSON.parse(readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version ?? null } catch { return null }
}

// The stores that are up asked, read-only and on loopback, for the names they hold over the last
// day (scripts/lib/grafana-drift.mjs): the service names first, then the family's events, metrics
// and spans of the stores that answered. Each answer within 2 s; anything else is `{ failed }`.
async function driftOf(cfg, others, contract) {
  const up = STORES.filter(s => alive(cfg, s) || others.includes(s))
  const ask = async ({ store, path }) => {
    try {
      const res = await fetch(`http://127.0.0.1:${cfg.ports[READY_PORT[store]]}${path}`, { signal: AbortSignal.timeout(2000) })
      if (!res.ok) return { failed: `HTTP ${res.status}` }
      return await res.json()
    } catch (err) {
      return { failed: err.message }
    }
  }
  const round = async asks => gather(asks, await Promise.all(asks.map(ask)))
  const now = Date.now()
  const names = await round(driftAsks(now).filter(a => up.includes(a.store)))
  const details = await round(driftDetails(contract, heldNames(names), now, answering(names)))
  return driftLines(contract, { names, details })
}

// What the stack keeps, as it says itself, and what the next start would keep when that differs.
async function keepsLine(cfg, others) {
  const days = cfg.retentionDays
  if (!STORES.some(s => alive(cfg, s) || others.includes(s))) return `${daysText(days)} once started`
  const kept = await keptNow(cfg)
  const now = keptText(kept)
  if (!now) return `unknown; the next start keeps ${daysText(days)}`
  if (!differs(kept, days)) return daysText(days)
  const next = `${now} days; the next start keeps ${daysText(days)}`
  // start changes its own stack only: its native one, or its compose project on these ports
  if (!others.length) return `${next}: node scripts/grafana.mjs start applies it`
  const docker = dockerHere()
  const here = SERVICES.map(s => cfg.ports[READY_PORT[s]])
  if (docker.ok && composeRunning() && projectOn(here) === composeProject()) return `${next}: node scripts/grafana.mjs start applies it`
  if (docker.why === 'Docker refuses this shell') return `${next}: start applies it if Docker runs this stack, from a shell Docker lets in`
  return `${next}: this stack is not this command's, so restart it where it was started`
}

// The settings file to edit: the real one behind a link, so the link stays a link.
function settingsTarget(path) {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

// A file its owner made read-only is theirs to keep as it is: it is not replaced behind them.
function writable(file) {
  if (existsSync(file) && !(statSync(file).mode & 0o200)) stop(`${file} is read-only: nothing written`)
  // the write goes through a new file beside it, so the folder (or the nearest one there is) must take one
  let dir = dirname(file)
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir)
  try {
    accessSync(dir, constants.W_OK)
  } catch {
    stop(`${dir} cannot be written: nothing written`)
  }
}

const copyOf = file => `${file}.before-skyggn-grafana`

// Every key this command can write, whatever the flags: what marks a file it has changed.
const allKeys = cfg => exportKeys(cfg.ports.otlpHttp, { grafana: cfg.ports.grafana, traces: true, details: true, reports: true, inline: true })

// Beside a settings file this command made from nothing: the one kind of file `off` and `stop`
// may remove, once nothing is left in it. The mark holds a sum of the file as this command last
// wrote it, and counts only while the file is still that: a file anyone else has written since,
// or one put there after this one was removed, is theirs.
const madeMark = file => `${file}.made-by-skyggn-grafana`
const sumOf = text => createHash('sha256').update(text).digest('hex').slice(0, 16)
const markText = (file, text) => `${sumOf(text)}\n${file} was made by node scripts/grafana.mjs on: off removes it once nothing is left in it\n`

function madeHere(file, text) {
  try {
    return existsSync(file) && readFileSync(madeMark(file), 'utf8').split('\n')[0] === sumOf(text)
  } catch {
    return false
  }
}

// A mark that no longer counts goes, so it cannot be taken for a later file's.
function tidyMark(file) {
  if (!existsSync(madeMark(file))) return
  const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined
  if (text === undefined || !madeHere(file, text)) rmSync(madeMark(file), { force: true })
}

// Whether this command's next write copies the file as it stands (`text`). A file that was there
// before this command first wrote to it is copied at that write, whatever it holds. Later, the copy
// is made anew only while the file holds none of this command's keys (after `off`, say), so it
// stays the file as it was before this command first changed it, however many keys it adds later.
// A file this command made has nothing to keep.
function copiesNow(cfg, file, text) {
  if (!existsSync(file) || madeHere(file, text)) return false
  return !existsSync(copyOf(file)) || !holdsOurs(text, allKeys(cfg))
}

// Whether the settings send Claude Code's export to this stack, as on writes it.
function sendsHere(cfg, text) {
  try { return JSON.parse(text)?.env?.OTEL_EXPORTER_OTLP_ENDPOINT === `http://127.0.0.1:${cfg.ports.otlpHttp}` } catch { return false }
}

// Every write of `on`, `start`, `off` and `stop` goes through here, and copies the file aside
// first when `copiesNow` says so. A file made from nothing is marked as this command's, and an
// older copy beside it, which would say there was a file, goes. Says whether it made the copy.
function writeSettings(cfg, file, text) {
  mkdirSync(dirname(file), { recursive: true })
  const was = existsSync(file) ? readFileSync(file, 'utf8') : undefined
  const isOurs = was === undefined || madeHere(file, was)
  const copies = copiesNow(cfg, file, was ?? '')
  // a file this command made, changed since by someone else (its mark no longer counts) and still
  // sending to this stack, is copied with this command's keys taken out: what others wrote, never this command's values
  if (copies && existsSync(madeMark(file)) && sendsHere(cfg, was)) writeFileSync(copyOf(file), settingsOff(was, allKeys(cfg)).text, { mode: statSync(file).mode & 0o777 })
  else if (copies) copyFileSync(file, copyOf(file))
  else if (was === undefined) rmSync(copyOf(file), { force: true })
  const mode = was === undefined ? 0o600 : statSync(file).mode & 0o777
  const tmp = `${file}.skyggn-${process.pid}.tmp`
  writeFileSync(tmp, text, { mode })
  renameSync(tmp, file)
  if (isOurs) writeFileSync(madeMark(file), markText(file, text))
  else rmSync(madeMark(file), { force: true })
  return copies
}

// A value as printed: a name and password, or a query string, in an address are never shown.
const quote = raw => {
  const v = hideSecrets(raw)
  return typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v)
}

// Whether the copy beside the file, as it will be once `on` has written, holds what a key held.
function copyHolds(cfg, file, text, c) {
  if (copiesNow(cfg, file, text)) return true
  try {
    return JSON.stringify(valueAt(JSON.parse(readFileSync(copyOf(file), 'utf8')), c.path)) === JSON.stringify(c.old)
  } catch {
    return false
  }
}

// Where the values --force replaced can be had again: the copy, when it holds every one, else
// the ~ lines, which print each whole but a name and password or a query string in an address, and those the copy
// holds. '' when nothing was replaced.
function forcedLine(cfg, file, text, changed) {
  const replaced = changed.filter(c => 'old' in c)
  if (!replaced.length) return ''
  if (replaced.every(c => copyHolds(cfg, file, text, c))) return `the values --force replaced are in ${copyOf(file)}`
  const hidden = replaced.some(c => holdsSecret(c.old))
  return `the values --force replaced are on the ~ lines above${hidden ? `, but what is hidden there as ***, which is in ${copyOf(file)}` : ''}`
}

function halvesOf(flags) {
  if (flags['claude-only'] && flags['skyggn-only']) stop('--claude-only and --skyggn-only together write nothing')
  if (flags.reports && flags['claude-only']) stop('--reports is skyggn\'s option: not with --claude-only')
  return { claude: !flags['skyggn-only'], skyggn: !flags['claude-only'] }
}

// What `on` would write, refusing as `on` does: a clash, a file that is not JSON (thrown by
// settingsOn), a read-only file. Writes nothing.
function planOn(cfg, flags, settingsPath) {
  const halves = halvesOf(flags)
  samePorts(cfg)
  const file = settingsTarget(settingsPath)
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  // skyggn's keys go under skyggn@inline too where the file holds it, which a clone reads over skyggn
  const inline = holdsInline(text)
  // with the stores off there is no Grafana here: no address of one is written
  const alone = storesOff(cfg)
  const all = exportKeys(cfg.ports.otlpHttp, { grafana: alone ? undefined : cfg.ports.grafana, traces: !flags['no-traces'], details: flags.details, reports: flags.reports, identity: identityOf(cfg), inline, ...halves })
  // Grafana's address is only for the link the mod gives: one a person set themselves is theirs,
  // kept as it is and no clash, unless --force asks for this stack's (with the stores off there is
  // none to ask for). It is read as a clone reads it: one under skyggn that an empty one under
  // skyggn@inline stands over is not what the clone reads, and is a clash like any other value
  const own = cloneOption(text, 'grafanaUrl')
  const isTheirs = (alone || !flags.force) && typeof own === 'string' && own.trim() !== ''
  // the account switch a person set themselves is theirs, whatever it says, even under --force
  const account = halves.claude ? ownAccount(text, beforeText(cfg, file, text)) : undefined
  const mine = account === undefined ? all : withoutAccount(all)
  const keys = isTheirs ? mine.filter(k => k.path[k.path.length - 1] !== 'grafanaUrl') : mine
  // an otlpReports of false and an empty address are the defaults, which Claude Code's options dialog saves for a
  // clone with the rest: --reports puts true, and on this stack's address, in their place, no clash, and nothing is lost
  const defaults = { otlpReports: false, otlpEndpoint: '', grafanaUrl: '' }
  // an address of blanks alone is empty too, as the mod reads it
  const emptyAt = ({ path: [, id, , name] }) => {
    const held = cloneOption(text, name, id)
    return defaults[name] === '' && typeof held === 'string' && held.trim() === '' ? held : defaults[name]
  }
  const unset = keys.filter(k => k.path[0] === 'pluginConfigs' && k.path[k.path.length - 1] in defaults).map(k => ({ ...k, value: emptyAt(k) }))
  // with the stores off, the address of this stack's Grafana that on wrote goes, under skyggn and
  // skyggn@inline alike; one the person set is kept (`theirs` below)
  const local = alone && halves.skyggn ? exportKeys(cfg.ports.otlpHttp, { grafana: cfg.ports.grafana, claude: false, inline: true }).filter(k => k.path[k.path.length - 1] === 'grafanaUrl') : []
  const cut = local.length ? settingsOff(text, local, { file }) : { text, changed: [] }
  const out = settingsOn(unset.length ? settingsOff(cut.text, unset, { file }).text : cut.text, keys, { force: flags.force, file })
  if (out.clashes.length && !flags.force) {
    // a value of skyggn's options alone is passed by --claude-only, which leaves them as they are;
    // not said with --skyggn-only or --reports, which --claude-only would undo or refuse
    const options = !flags['skyggn-only'] && !flags.reports && out.clashes.every(c => c.name.startsWith('pluginConfigs.')) ? ', --claude-only leaves skyggn\'s options as they are' : ''
    stop(`${out.clashes.map(c => `${c.name} already holds ${quote(c.value)}`).join('; ')}: nothing changed (--force overwrites${options})`)
  }
  // out.text is built on cut.text, so it holds the removal whether or not settingsOn added anything
  out.changed.push(...cut.changed.map(c => ({ ...c, removed: true })))
  // identity kept: the source's switch for the account keys goes, while it holds what on wrote
  if (identityOf(cfg) === 'keep' && halves.claude && account === undefined) {
    const off = settingsOff(out.text, accountKey(), { file })
    if (off.changed.length) {
      out.text = off.text
      out.changed.push(...off.changed.map(c => ({ ...c, removed: true })))
    }
  }
  // what the ~ line hides must be in the copy, or it would be lost
  const lost = out.changed.find(c => 'old' in c && holdsSecret(c.old) && !copyHolds(cfg, file, text, c))
  if (lost) stop(`${lost.name} holds a name and password or a query string in an address, which are never printed, and the copy beside ${file} does not keep it: nothing changed; set that value aside, then run this again`)
  if (out.changed.length) writable(file)
  const theirs = isTheirs && own !== `http://127.0.0.1:${cfg.ports.grafana}` ? own : undefined
  const theirsAt = cloneOption(text, 'grafanaUrl', CLONE_ID) !== undefined ? CLONE_ID : 'skyggn'
  return { file, text, out, halves, theirs, theirsAt, account, identity: identityOf(cfg) }
}

// An option as a clone reads it: skyggn@inline's over skyggn's, key by key (copiesOf); with `id`, that
// key's own alone. Undefined for a file that cannot be read.
function cloneOption(text, name, id) {
  try {
    const data = parseSettings(text || '')
    return id ? valueAt(data, ['pluginConfigs', id, 'options', name]) : copiesOf(data).cloneOptions?.[name]
  } catch {
    return undefined
  }
}

// A Grafana address the person set themselves, left as it is.
const theirsLine = plan => `  kept ${keyName(['pluginConfigs', plan.theirsAt, 'options', 'grafanaUrl'])} = ${quote(plan.theirs)} (yours)`
// The account switch the person set themselves, left as it is: on and start say so in one line.
const accountName = `env.${ACCOUNT_KEY[0]}`
const accountLine = plan => `  kept ${accountName} = ${quote(plan.account)} (yours): ${plan.identity === 'keep'
  ? 'it says whether Claude Code sends the two account ids'
  : 'identity is held back at the collector whatever Claude Code sends'}`
// The file as it was before this command first changed it: the copy beside it; else the file as it
// stands while it holds none of the other keys this command writes (it has not written there); else
// '' (it has, and kept nothing from before).
function beforeText(cfg, file, text) {
  if (existsSync(copyOf(file))) {
    try { return readFileSync(copyOf(file), 'utf8') } catch { return '' }
  }
  return holdsOurs(text, withoutAccount(allKeys(cfg))) ? '' : text
}

// what the copy beside the settings file is
const beforeLine = 'as it was before this command first changed it'

const changeLine = c => (c.removed ? `  - ${c.name}` : 'old' in c ? `  ~ ${c.name}: ${quote(c.old)} -> ${quote(c.value)}` : `  + ${c.name} = ${quote(c.value)}`)

// skyggn installed by name, the copy that loads, reads its own options, not the clone's that on
// writes: on and start say so in one line, where they write skyggn's half.
// Run from that copy, the line points to a clone; with a clone turned off, to the key that does it.
function installedSays(cfg, plan, settings) {
  if (!plan.halves.skyggn) return
  const inside = insideHere()
  if (inside) {
    if (installedAlone(settings, isSkyggn, homedir(), true)) console.log(installedReads(cfg.ports.otlpHttp, true))
    return
  }
  let off
  try { off = copiesOf(parseSettings(settings || '')) } catch { return }
  if (off.cloneOff) console.log(cloneOffLine(plan.file, off.installed))
  else if (installedAlone(settings, isSkyggn, homedir())) console.log(installedReads(cfg.ports.otlpHttp))
}

// A signal of Claude Code's export that a key of its own in the file sends elsewhere, once on's keys are in:
// on and start name it where they write that half, in one line, and leave the key as it is. In that line too, where
// they write skyggn's half: that a web proxy in the file stops skyggn's records.
function signalsSay(cfg, plan) {
  const data = parseSettings(plan.out.text)
  const said = [...(plan.halves.claude ? signalsElsewhere(data, cfg.ports.otlpHttp, cfg.ports.otlpGrpc) : []), ...(plan.halves.skyggn ? proxySaid(data) : [])]
  if (said.length) console.log(said.join('; '))
}

// Whether a folder is a skyggn, by its manifest.
const isSkyggn = dir => {
  try { return JSON.parse(readFileSync(join(dir, '.claude-plugin', 'plugin.json'), 'utf8'))?.name === 'skyggn' } catch { return false }
}

// Whether this folder is a copy installed by name, which Claude Code replaces at an update.
const insideHere = () => insideInstalled(realpathSync(ROOT), process.env, homedir(), p => { try { return realpathSync(p) } catch { return undefined } })

// Reports turned on earlier stay on, and a plain `on` reads as sending no words: say so.
function reportsStay(flags, plan, settings) {
  if (flags.reports || !plan.halves.skyggn) return
  if (cloneOption(settings, 'otlpReports') === true) console.log('reports stay on (otlpReports is true): node scripts/grafana.mjs off --reports turns them off')
}

// Managed settings (the file and the managed-settings.d folder beside it) that turn Claude Code's
// telemetry off, or set any OTEL_ key: on and start say their line where they write the export keys
// or find them on, as doctor's export line does, and name a file of them that is not a JSON object.
// They are read, never written; a file that is not there or cannot be read says nothing.
function managedSays() {
  const file = managedSettingsFile()
  if (!file) return
  const { env, unread } = managedRead(file)
  const line = managedSaid(env, unread)
  if (line) console.log(line)
}

async function toggle(cfg, which, flags, settingsPath) {
  let changed
  if (which === 'on') {
    const plan = planOn(cfg, flags, settingsPath)
    const { file, text, out } = plan
    if (!out.changed.length) {
      console.log(`already on in ${file}`)
      if (plan.account !== undefined) console.log(accountLine(plan))
      reportsStay(flags, plan, text)
      installedSays(cfg, plan, text)
      managedSays()
      return
    }
    const forced = forcedLine(cfg, file, text, out.changed)
    writeSettings(cfg, file, out.text)
    changed = out.changed
    console.log(`on: ${file}`)
    for (const c of out.changed) console.log(changeLine(c))
    if (plan.theirs) console.log(theirsLine(plan))
    if (plan.account !== undefined) console.log(accountLine(plan))
    if (existsSync(copyOf(file))) console.log(`${beforeLine}: ${copyOf(file)}`)
    if (forced) console.log(forced)
    signalsSay(cfg, plan)
    reportsStay(flags, plan, out.text)
    installedSays(cfg, plan, out.text)
    managedSays()
    // a collector run by Docker counts as up
    if (!alive(cfg, 'otelcol') && !(await answers(cfg, 'otelcol'))) console.log(`${storesOff(cfg) ? 'alloy alone is' : 'the stack is'} down: node scripts/grafana.mjs start`)
  } else {
    const { file, text, out } = planOff(cfg, flags, settingsPath)
    tidyMark(file)
    if (!text) {
      console.log(`nothing to remove: ${file} does not exist`)
      return
    }
    for (const k of out.kept) console.log(keptLine(k))
    if (!out.changed.length) {
      if (out.account !== undefined) console.log(ownLine(out.account))
      console.log(`nothing to remove in ${file}`)
      return
    }
    writeOff(cfg, file, out)
    if (out.account !== undefined) console.log(ownLine(out.account))
    // Alloy alone has nothing else to take once both halves are off: it goes on, idle, until stop
    const whole = !flags['claude-only'] && !flags['skyggn-only'] && !flags.reports
    if (whole && storesOff(cfg) && alive(cfg, 'otelcol')) console.log('alloy still runs, taking nothing: stop stops it')
    changed = out.changed
  }
  console.log(readLine(changed))
}

// When what `on` and `off` wrote is read: Claude Code's export at a session's start, skyggn's
// options when the mod is next loaded. A running session may take some at once, such as a changed
// OTEL_METRICS_INCLUDE_ACCOUNT_UUID: not every setting waits.
const readLine = changed => changed.every(c => c.name.startsWith('pluginConfigs.'))
  ? 'skyggn reads these when it is next loaded: /reload-plugins in a running thread.'
  : 'Claude Code reads these settings when a session starts; a running session may take some of them at once.'

// What `off` would remove, refusing as `off` does: a file that is not JSON (thrown by
// settingsOff), a read-only file, a folder that cannot take the new file. Writes nothing.
function planOff(cfg, flags, settingsPath) {
  const halves = halvesOf(flags)
  samePorts(cfg)
  const file = settingsTarget(settingsPath)
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  if (!text) return { file, text, out: { changed: [], kept: [] } }
  // `off --reports` turns the reports off alone; plain `off` removes them with the rest
  // skyggn's keys under skyggn@inline too, where on writes them
  const all = exportKeys(cfg.ports.otlpHttp, { grafana: cfg.ports.grafana, traces: true, details: true, reports: true, inline: true, ...halves })
  // the account switch a person set themselves stays, whatever it says
  const account = halves.claude && !flags.reports ? ownAccount(text, beforeText(cfg, file, text)) : undefined
  const mine = account === undefined ? all : withoutAccount(all)
  const keys = flags.reports ? mine.filter(k => k.path[k.path.length - 1] === 'otlpReports') : mine
  const out = settingsOff(text, keys, { file })
  // an otlpReports of false is the default, which the options dialog saves for a clone with the rest
  out.kept = out.kept.filter(k => !(k.name.endsWith('.otlpReports') && k.value === false))
  out.account = account
  if (out.changed.length) writable(file)
  return { file, text, out }
}

const keptLine = k => `  kept ${k.name} = ${quote(k.value)} (not the value on writes)`
const ownLine = value => `  kept ${accountName} = ${quote(value)} (yours)`

function writeOff(cfg, file, out) {
  // a file `on` made from nothing goes again once nothing is left in it; any other is written
  let isEmpty = false
  try {
    const data = JSON.parse(out.text)
    isEmpty = data !== null && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).length === 0
  } catch {}
  let copied = false
  if (isEmpty && madeHere(file, readFileSync(file, 'utf8'))) rmSync(file, { force: true })
  else copied = writeSettings(cfg, file, out.text)
  // once it holds none of this command's keys, what is left is the person's: a later write copies it
  if (!holdsOurs(out.text, allKeys(cfg))) rmSync(madeMark(file), { force: true })
  console.log(`off: ${file}`)
  for (const c of out.changed) console.log(`  - ${c.name}`)
  if (copied) console.log(`${beforeLine}: ${copyOf(file)}`)
}

// --- start: the first run in one command ---

// Whether Docker can run the stack from this shell: `{ ok }`, or `{ why, line }`, a few words for
// start's own line and the whole line `--docker` stops with. Asked with time limits: a daemon
// that hangs must not hang the command.
// The judgment and its words are dockerVerdict's (scripts/lib/grafana.mjs), which doctor and setup share.
function dockerHere() {
  const run = (args, timeout) => spawnSync('docker', args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] })
  const compose = run(['compose', 'version'], 15000)
  const asked = compose.error || compose.status !== 0 ? undefined : run(['info', '--format', '{{.ServerVersion}}'], 20000)
  return dockerVerdict(compose, asked, { link: dockerLink(process.env.PATH), ...systemHere() })
}

// Alloy's override is handed to compose only when Alloy is the collector this command acts on
let collectorNow
const composeArgs = () => [...(process.env.COMPOSE_PROJECT_NAME ? ['-p', process.env.COMPOSE_PROJECT_NAME] : []), '-f', COMPOSE,
  ...(collectorNow === 'alloy' ? ['-f', COMPOSE_ALLOY] : [])]
const composeDown = () => `docker compose ${composeArgs().join(' ')} down`

// What deletes the Docker stack's data: compose's down -v, handed the override too whenever its
// volume may be there (Alloy is the collector, or was: Docker lists the volume). Given the base
// file alone, down -v leaves that volume and what waits in it.
function composeDownData() {
  if (collectorNow === 'alloy') return `${composeDown()} -v`
  const r = spawnSync('docker', ['volume', 'ls', '-q', '--filter', `name=${composeProject()}_alloy`], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  const there = r.status === 0 && r.stdout.split('\n').some(l => l.trim() === `${composeProject()}_alloy`)
  return `docker compose ${[...composeArgs(), ...(there ? ['-f', COMPOSE_ALLOY] : [])].join(' ')} down -v`
}

// Whether this compose project has containers running: the stack that answers is then Docker's.
function composeRunning() {
  const r = spawnSync('docker', ['compose', ...composeArgs(), 'ps', '-q'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  return r.status === 0 && r.stdout.trim() !== ''
}

// The folder a container of this compose project, running or stopped, was made from when it is not
// this folder's grafana folder, as Docker labels it (com.docker.compose.project.working_dir), else
// ''. Compose runs a project by its name whichever folder hands it the files, so it would make
// that folder's stack again from these. Real paths are compared: a link to this folder is it, and a
// folder that is gone is another. A call that fails or does not answer in time, and a label that
// is no folder, read as none, so a Docker that cannot say never stops a start that works.
function otherFolder() {
  const r = spawnSync('docker', ['ps', '-a', '--filter', `label=com.docker.compose.project=${composeProject()}`, '--format', '{{.Label "com.docker.compose.project.working_dir"}}'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  if (r.status !== 0) return ''
  const real = p => { try { return realpathSync(p) } catch { return resolve(p) } }
  const here = real(dirname(COMPOSE))
  const folder = r.stdout.split('\n').map(l => l.trim()).find(d => isAbsolute(d) && real(d) !== here) ?? ''
  // printed as it reads: a control character in the label never reaches the terminal as itself
  return folder.replace(/[\x00-\x1f\x7f]/g, c => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
}

// Stops when this compose project is another folder's, with what takes it down and keeps its data:
// stop from here while it runs on this command's ports; compose's down while it runs on others, with
// what a stack of this folder's beside it needs; else compose's down of the containers it left.
function notOtherFolder(cfg, flags) {
  const folder = otherFolder()
  if (!folder) return
  const project = composeProject()
  if (mineNow(cfg)) {
    stop(`compose project ${project} runs the stack of another folder, ${folder}: ${onCommand({ settings: flags.settings }).replace(' on', ' stop')} takes it down from here and keeps its data, then start runs it from this folder`)
  }
  if (dockerOnce().ok === true && composeRunning()) {
    stop(`compose project ${project} runs the stack of another folder, ${folder}, not on this command's ports: ${composeDown()} takes it down and keeps its data, then start runs the stack from this folder; beside it, this folder's needs a compose project of its own (COMPOSE_PROJECT_NAME)`)
  }
  stop(`compose project ${project} holds the containers of another folder, ${folder}: ${composeDown()} takes them down and keeps their data, then start runs the stack from this folder`)
}

// Whether the stack that answers on this command's ports is this compose project's, under Docker:
// asked once a run, since start asks before it saves and again as it starts the stack.
let mineSeen
const mineNow = cfg => (mineSeen ??= dockerOnce().ok === true && composeRunning() && projectOn(SERVICES.map(s => cfg.ports[READY_PORT[s]])) === composeProject())

// Whether start goes on under Docker, judged before anything is saved as startStack judges it:
// never with the stores off, nor while they come back on natively; a stack that answers on every
// port when it is this compose project's; else the way startWay finds.
async function dockerAhead(cfg, flags, want) {
  if (storesOff(want) || runningCollector(cfg)?.stores === 'off') return false
  const ours = SERVICES.filter(s => alive(cfg, s))
  const others = await strangers(cfg)
  if (SERVICES.every(s => ours.includes(s) || others.includes(s))) return others.length > 0 && mineNow(cfg)
  const j = wayHere(cfg, flags, ours.length)
  return j.way === 'docker' && !j.stop
}

// Whether every image the compose file names is here already: only a first run pulls.
function imagesHere() {
  const run = args => spawnSync('docker', args, { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  const named = run(['compose', ...composeArgs(), 'config', '--images'])
  const images = named.status === 0 ? named.stdout.split('\n').map(s => s.trim()).filter(Boolean) : []
  return images.length > 0 && run(['image', 'inspect', '--format', '{{.Id}}', ...images]).status === 0
}

// Each port as its own variable, so compose, which cannot add an offset, publishes the ports this
// command then looks for.
// With them, how long the stores keep data: in days for Prometheus and Loki, in hours for Tempo,
// which reads no days.
// With them too, Grafana's role for a visitor with no login, and each service's sum of the configs
// it reads, which compose puts on the service as its label skyggn.conf: the configs are mounted,
// so a changed one changes nothing compose looks at, but a changed label recreates the service.
const portEnv = cfg => ({
  ...Object.fromEntries(PORTS.map(p => [p.env, String(cfg.ports[p.key])])),
  SKYGGN_GRAFANA_RETENTION_DAYS: String(cfg.retentionDays),
  SKYGGN_GRAFANA_RETENTION_HOURS: String(cfg.retentionDays * 24),
  SKYGGN_GRAFANA_ANONYMOUS_ROLE: cfg.anonymousRole,
  SKYGGN_GRAFANA_IDENTITY: identityOf(cfg),
  // the machine's figures: Alloy reads the first, the plain collector's second config is the other
  SKYGGN_GRAFANA_MACHINE: machineOf(cfg),
  SKYGGN_GRAFANA_MACHINE_CONFIG: `file:/etc/otelcol/${machineOf(cfg) === 'on' ? 'otelcol-machine.yaml' : 'otelcol.yaml'}`,
  ...Object.fromEntries(Object.entries(dockerSums(cfg)).map(([s, sum]) => [`SKYGGN_GRAFANA_CONF_${s.toUpperCase()}`, sum])),
  ...alloyEnvDocker(cfg),
})

// What the override reads under Alloy: its port, the folder its one rendered file is in and that
// file's name, and, while a remote is sent anything, where it goes. The token file's path, for the
// override to mount; never the token. The label always, empty when none is set or nothing is sent,
// so one in the person's shell never reaches the container.
const alloyEnvDocker = cfg => (cfg.collector !== 'alloy' ? {} : {
  SKYGGN_GRAFANA_ALLOY_PORT: String(cfg.ports.alloyHttp),
  SKYGGN_GRAFANA_ALLOY_CONF_DIR: join(cfg.data, ALLOY_CONF),
  SKYGGN_GRAFANA_ALLOY_CONFIG: alloyTemplate(cfg),
  SKYGGN_GRAFANA_FORWARD_LABEL: sends(cfg) ? cfg.forward.label ?? '' : '',
  ...(sends(cfg) ? {
    SKYGGN_GRAFANA_FORWARD_URL: cfg.forward.url,
    SKYGGN_GRAFANA_FORWARD_USER: cfg.forward.user,
    SKYGGN_GRAFANA_FORWARD_TOKEN_FILE: cfg.forward.tokenFile,
    // the remote's own queue folder in the volume: what waits for another remote stays in its own
    SKYGGN_GRAFANA_FORWARD_QUEUE: queueName(cfg.forward),
  } : {}),
})

// What each service under Docker reads: the configs as they are (Docker mounts them, and the
// servers fill them in from their environment), the compose file, and Grafana's role.
// While a remote is sent anything, the collector's ends in which file the token file is (`-<sum>`): a single-file
// mount keeps the file it was given, so a token file replaced by rename needs the container made again.
function dockerSums(cfg) {
  const sums = confSums(confFiles(join(ROOT, 'grafana', 'conf')), {
    '*': readText(COMPOSE), grafana: cfg.anonymousRole,
    // Alloy's override and what it is handed count for the collector alone, and so does what it holds back
    otelcol: `${cfg.collector === 'alloy' ? `${readText(COMPOSE_ALLOY)}\0${collectorExtra(cfg, ROOT, 'docker')}\0` : ''}identity=${identityOf(cfg)}${machineOf(cfg) === 'off' ? '\0machine=off' : ''}`,
  })
  if (cfg.collector === 'alloy' && sends(cfg)) sums.otelcol += `-${tokenFileId(statOr(cfg.forward.tokenFile))}`
  return sums
}

// Each running service of this compose project with its label skyggn.conf, as `docker ps` reads
// it; empty when Docker will not say, `unsaid` then set.
function dockerLabels(label = 'skyggn.conf') {
  const r = spawnSync('docker', ['ps', '--filter', `label=com.docker.compose.project=${composeProject()}`, '--format', `{{.Label "com.docker.compose.service"}}\t{{.Label "${label}"}}`], {
    encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (r.status !== 0) return Object.assign(new Map(), { unsaid: true })
  return new Map(r.stdout.split('\n').map(row => row.split('\t')).filter(([s]) => SERVICES.includes(s)).map(([s, sum = '']) => [s, sum.trim()]))
}

// The services of this compose project whose label says they were started from other configs than
// these: their label differs from the sum. A service with no label was started before there was
// one, and counts. Nothing when Docker will not say. `tokenOnly` is set when the collector's
// differs in the token file alone.
function dockerChanged(cfg) {
  const label = dockerLabels()
  const want = dockerSums(cfg)
  const changed = SERVICES.filter(s => label.has(s) && label.get(s) !== want[s])
  const had = label.get('otelcol') ?? ''
  const base = sum => sum.replace(/-[^-]*$/, '')
  changed.tokenOnly = changed.includes('otelcol') && had.includes('-') && want.otelcol.includes('-') && base(had) === base(want.otelcol)
  return changed
}

// `done` runs once compose has gone through, `failed` when it has not, before the line that stops. A
// Ctrl-C, a TERM or a HUP while it runs (a pull can take minutes) is handed on to compose, and the run
// stops once compose has ended, as when compose fails: otherwise the config file would say what no
// container runs. The docker command ends compose by force at the third one; this run ends the docker
// command, and its own wait, at the fourth.
async function dockerUp(cfg, { done = () => {}, failed } = {}) {
  const t0 = Date.now()
  let caught
  let heard = () => {}
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP']
  const note = sig => { caught ??= sig; heard(sig) }
  // heard until the files are settled too: a second Ctrl-C between the two would leave them as they are
  for (const sig of signals) process.on(sig, note)
  try {
    const r = await new Promise(done => {
      const child = spawn('docker', ['compose', ...composeArgs(), 'up', '-d'], { env: { ...process.env, ...portEnv(cfg) }, stdio: ['ignore', 'pipe', 'pipe'] })
      let out = ''
      let times = 0
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { out += d })
      heard = sig => {
        times++
        child.kill(times < 4 ? sig : 'SIGKILL')
        // compose, the docker command's own child, can hold the pipe open past it
        if (times > 3) done({ code: null, out })
      }
      child.on('error', err => done({ code: -1, out: err.message }))
      child.on('close', code => done({ code, out }))
    })
    const exit = caught && 128 + osConstants.signals[caught]
    if (caught && r.code !== 0) stop(`stopped by ${caught} while Docker brought the stack up${failed ? `; ${failed()}` : ''}; status says what runs`, exit)
    if (r.code !== 0) {
      const last = r.out.trim().split('\n').filter(Boolean).pop() ?? `exited ${r.code}`
      stop(`docker compose up failed: ${last.trim()}${failed ? `; ${failed()}` : ''}`)
    }
    done()
    if (caught) stop(`stopped by ${caught}: Docker has brought the stack up, not waited for: status says what runs`, exit)
  } finally {
    for (const sig of signals) process.off(sig, note)
  }
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    const asked = await Promise.all(SERVICES.map(s => answers(cfg, s)))
    if (asked.every(Boolean)) return Date.now() - t0
    await wait(1000)
  }
  stop(`the Docker stack did not become ready in 3 min: docker compose ${composeArgs().join(' ')} logs says why`)
}

// The stack, one way or another: one already answering is used as it is, with what it keeps
// changed when it is this command's own or this compose project's. Returns `{ way, kept }`: how it
// runs, and false when it was left keeping other than it should. `before` is the config file as
// this run read it, put back when compose cannot apply a change to the Docker stack that runs.
async function startStack(cfg, flags, before) {
  // put back only while it is as this run saved it: another run's change since then stays
  const asked = configText(cfg)
  const undo = () => {
    if (before === undefined) return true
    if (configText(cfg) !== asked) return false
    putBack(cfg, before)
    return true
  }
  // with the stores off the stack is Alloy alone, natively: no Docker way, nor one of someone else's
  const alone = storesOff(cfg)
  const services = servicesOf(cfg)
  const ours = services.filter(s => alive(cfg, s))
  const others = await strangers(cfg, services)
  const readyLine = t0 => `${alone ? 'alloy' : 'stack'} ready in ${Math.round((Date.now() - t0) / 1000)} s`
  // the stores switched off or back on, on this command's own native stack: up says how
  if (turning(cfg)) {
    const t0 = Date.now()
    await up(cfg, { brief: true })
    console.log(readyLine(t0))
    return { way: 'native' }
  }
  // start looked before it saved anything; should one have come since, the config file is put back
  if (alone && others.length) {
    undo()
    stop(strangerAlone(cfg))
  }
  if (services.every(s => ours.includes(s) || others.includes(s))) {
    if (!others.length) {
      console.log(`${alone ? 'alloy alone' : 'stack'} already up (native)`)
      const t0 = Date.now()
      // a restart that stops on what it could not stop goes no further: the config file says what runs
      const back = async apply => {
        try {
          return await apply(cfg)
        } catch (err) {
          undo()
          throw err
        }
      }
      const kept = await back(applyKeep)
      const turned = await back(applyCollector)
      if (await back(applyConfigs) || kept || turned) {
        await up(cfg, { brief: true })
        console.log(readyLine(t0))
        // `changed`: what the stores keep changed, which start then says
        return { way: 'native', changed: kept }
      }
      return { way: 'native' }
    }
    const docker = dockerOnce()
    // the project can run elsewhere too, on other ports: only the one on these ports is this stack
    const mine = mineNow(cfg)
    console.log(mine ? 'stack already up (Docker)' : 'stack already up, not started by this command')
    // a stack this command did not start keeps the collector it runs
    if (!mine && switchLine(cfg.had ?? {}, cfg)) console.log('its collector is not this command\'s to change: left as it is')
    const kept = await keptNow(cfg)
    const changed = mine ? dockerChanged(cfg) : []
    if (!differs(kept, cfg.retentionDays) && !changed.length) return { way: mine ? 'docker' : 'other' }
    const was = keptText(kept)
    if (mine) {
      // compose takes the old collector away before it finds Alloy's own port taken; one this project
      // publishes is the old collector's own
      if (cfg.collector === 'alloy' && changed.includes('otelcol') && projectOn([cfg.ports.alloyHttp]) !== composeProject()) {
        const busy = await busyOf([{ service: 'alloy', port: cfg.ports.alloyHttp, env: 'SKYGGN_GRAFANA_ALLOY_PORT' }])
        if (busy.length) {
          undo()
          stop(busy[0].line)
        }
      }
      // one compose run applies both: it recreates each service whose settings or label changed
      if (differs(kept, cfg.retentionDays)) console.log(`keeping ${daysText(cfg.retentionDays)} (was ${was}): restarting the stores`)
      // a switch of the collector, said as one; what start remembered last is what runs
      let turn = changed.includes('otelcol') ? switchLine(cfg.had ?? {}, cfg) : null
      // the token file replaced by rename: the container still holds the old one
      if (!turn && changed.tokenOnly) turn = 'the token file is another file now: restarting alloy to read it, the stores stay up'
      const rest = turn ? changed.filter(s => s !== 'otelcol') : changed
      if (turn) console.log(turn)
      if (rest.length) console.log(`its configs or its arguments changed since it started: restarting ${listed(rest.map(s => shownName(s, cfg.collector)))}`)
      const dropped = turn && queued(cfg.had?.forward) && !sameQueue(cfg.forward, cfg.had.forward) ? cfg.had.forward : null
      const waiting = dropped ? await waitingNow(cfg.ports.alloyHttp ?? alloyPortOr(cfg)) : null
      // a collector from before identity was held back carries no such label
      const heldBefore = changed.includes('otelcol') ? dockerLabels('skyggn.identity').get('otelcol') ?? '' : 'drop'
      const conf = cfg.collector === 'alloy' ? writeAlloyConf(cfg, { later: true }) : null
      const ms = await dockerUp(cfg, {
        done: () => conf?.tidy(),
        failed: () => {
          // compose can have come as far as the collector: the files then stay, since they say what it runs.
          // A Ctrl-C in a terminal reaches the docker asked here too, so it is asked again
          let now = dockerLabels()
          for (let i = 0; now.unsaid && i < 2; i++) now = dockerLabels()
          if (changed.includes('otelcol') && now.get('otelcol') === dockerSums(cfg).otelcol) {
            conf?.tidy()
            return 'the collector runs as asked already: start brings up the rest'
          }
          if (!undo()) return `${cfg.configFile} was changed meanwhile, and stays as it is`
          conf?.undo()
          return `${cfg.configFile}${conf ? ` and ${dirname(conf.file)}` : ''} put back as they were`
        },
      })
      if (dropped) console.log(keptQueueLine(cfg, dropped, waiting, true))
      if (identityOf(cfg) === 'drop' && heldBefore !== 'drop') console.log(heldLine(cfg, true))
      console.log(`stack ready in ${Math.round(ms / 1000)} s`)
      return { way: 'docker', changed: differs(kept, cfg.retentionDays) }
    }
    const n = cfg.retentionDays
    console.log(docker.why === 'Docker refuses this shell'
      ? `it keeps ${was} days, not ${n}: left as it is. If Docker runs it, log in again (or run newgrp docker), then run start again`
      : `it keeps ${was} days, not ${n}: left as it is; restart it where it was started, with SKYGGN_GRAFANA_RETENTION_DAYS=${n} and SKYGGN_GRAFANA_RETENTION_HOURS=${n * 24}`)
    return { way: 'other', left: true }
  }
  // the way: startWay's judgment (a flag, a native stack partly up, the way remembered, where the
  // data is, a docker command that does not answer, then Docker when it answers), each stop in
  // start's words
  const j = wayHere(cfg, alone ? { ...flags, native: true } : flags, ours.length)
  const d = j.stop || j.by === 'no docker' || j.by === 'docker down' ? j.verdict() : {}
  // an Intel Node on Apple silicon: said once, then on as on an Intel Mac
  if (j.stop === 'native-only' && translatedHere()) stop(intelNeeds('--native'))
  if (j.stop === 'native-only') stop(`the native stack runs on ${NATIVE_ON} only: leave out --native to use Docker`)
  // and with no Docker to run it either: the arm64 Node first, then Docker, in one line
  if (j.stop === 'none' && translatedHere()) stop(intelNoDocker(d.why, dockerFix(d.kind, systemHere())))
  if (j.by !== 'flag' && translatedHere()) console.log(INTEL_NODE)
  if (j.stop === 'docker' && j.by === 'flag') stop(d.line)
  if (j.stop === 'docker' && j.by === 'docker down') stop(`${d.why}: ${dockerFix(d.kind, systemHere())} and run this again, or start --native to run the stack natively (which is then remembered)`)
  if (j.stop === 'docker') stop(ranUnderDocker(d.why))
  if (j.stop === 'both') stop(bothLine(cfg.data, composeProject()))
  if (j.stop === 'none') stop(`${d.why}, and the native stack runs on ${NATIVE_ON} only: ${dockerFix(d.kind, systemHere())}, then run this again`)
  const way = j.way
  // a Mac's way by `docker down`: native, not remembered, and with no native data yet, where a stack
  // kept in Docker still is
  const unseen = j.by === 'docker down'
  const nativeData = unseen && nativeDataIn(cfg.data)
  const why = j.by === 'no docker' ? d.why : j.by === 'data' || nativeData ? `its data is in ${cfg.data}` : ''
  if (way === 'docker') {
    console.log(`starting the stack with Docker${imagesHere() ? '' : ` (the first time pulls its images, about ${gb(downloadOf().images + (cfg.collector === 'alloy' ? downloadOf().alloyImage : 0))} GB on disk)`}`)
    // a collector that runs beside a service that is down reads the file it was started with, also at its next
    // restart: that one goes only once compose has gone through
    const conf = cfg.collector === 'alloy' ? writeAlloyConf(cfg, { later: true }) : null
    const ms = await dockerUp(cfg, { done: () => conf?.tidy() })
    console.log(`stack ready in ${Math.round(ms / 1000)} s`)
    return { way: 'docker' }
  }
  if (others.length) {
    const rest = SERVICES.filter(s => !ours.includes(s) && !others.includes(s))
    const them = others.length > 1 ? 'them' : 'it'
    // with no compose to name, no rest runs anywhere: what helps is to stop them, or to move the
    // stack's ports off theirs, each taken port by its variable
    const moves = composeSaid() ? [] : (await busyPorts(cfg, others)).map(b => b.env)
    stop(`${listed(others)} already answer${others.length > 1 ? '' : 's'}, not started by this command, and ${listed(rest)} do${rest.length > 1 ? '' : 'es'} not: ${composeSaid()
      ? `start the rest where they run (if Docker runs them: docker compose ${composeArgs().join(' ')} up -d), or stop them first (${composeDown()})`
      : `stop ${them} first, or move the stack's ports (${moves.length ? `${listed(moves)} ${moves.length > 1 ? 'move them' : 'moves it'}, ` : ''}SKYGGN_GRAFANA_OFFSET moves all)`}`)
  }
  if (unseen && !nativeData) console.log(volumesUnseen(d.why, d.kind))
  console.log(alone ? 'starting alloy alone natively' : `starting the stack natively${why ? ` (${why})` : ''}`)
  const t0 = Date.now()
  await up(cfg, { brief: true })
  console.log(readyLine(t0))
  return { way: 'native', ...(unseen ? { unsaved: true } : {}) }
}

// What startWay judges, read on this machine: the flags, the native services of this command's
// that run, the way remembered, where the data is, and Docker, asked only where the answer turns
// on it and once a run. `verdict()` gives Docker's answer, asked then if it was not.
let dockerSeen
const dockerOnce = () => (dockerSeen ??= dockerHere())
function wayHere(cfg, flags, ours = SERVICES.filter(s => alive(cfg, s)).length) {
  const f = {
    native: Boolean(flags.native), docker: Boolean(flags.docker), ours, saved: cfg.savedWay, nativeHere: nativeHere(), platform: process.platform,
    nativeData: nativeDataIn(cfg.data),
    get verdict() { return dockerOnce() },
  }
  if (wayNeedsVolumes(f)) f.volumes = volumesHere()
  return { ...startWay(f), verdict: dockerOnce }
}

// Whether this Node is an Intel build on a Mac with Apple silicon: sysctl asked once, on darwin-x64 alone.
let translatedSeen
const translatedHere = () => (translatedSeen ??= asksTranslated(process) &&
  translatedSays(spawnSync(TRANSLATED[0], TRANSLATED[1], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).stdout))

// Whether this command's Docker volumes are there: false when Docker cannot say.
function volumesHere() {
  const r = spawnSync('docker', ['volume', 'ls', '--filter', `name=${composeProject()}_`, '--format', '{{.Name}}'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  return r.status === 0 && holdsVolumes(r.stdout, composeProject())
}

// The system dockerFix and dockerVerdict word Docker's fix for, in start's stops where Docker does
// not answer and in the --docker line: Docker Desktop on macOS, Docker or its service on Linux; in
// WSL, "start Docker Desktop" for a docker link to a path that is not there, and Docker's own words
// where there is no docker command or its daemon does not answer.
const systemHere = () => ({ platform: process.platform, wsl: /microsoft/i.test(release()) || Boolean(process.env.WSL_DISTRO_NAME) })
// The line start stops with where the stack ran under Docker, by the way remembered, and Docker does
// not answer.
const ranUnderDocker = why => `${why}, and the stack last ran under Docker: once Docker answers, run this again${nativeHere() ? '; start --native runs the native stack, with its own data' : ''}`

// One line from the terminal; nothing (Ctrl-D) reads as no, and so does Ctrl-C: the stack may
// have just been started, and the lines that say how to stop it still have to come. Ctrl-C
// answers null, so a question that takes a blank line as an answer can tell it apart. Once the
// input has ended, every later question is answered at once as at its end, its question shown,
// since no line can come any more.
let inputEnded = false
function ask(question) {
  if (inputEnded || process.stdin.readableEnded) {
    process.stdout.write(`${question}\n`)
    return Promise.resolve('')
  }
  return new Promise(done => {
    const rl = createInterface({ input: process.stdin, terminal: false })
    let got = ''
    let answered = false
    const onInt = () => {
      process.stdout.write('\n')
      got = null
      answered = true
      rl.close()
    }
    process.once('SIGINT', onInt)
    rl.once('line', line => { got = line; answered = true; rl.close() })
    rl.once('close', () => {
      process.off('SIGINT', onInt)
      if (!answered) inputEnded = true
      done(got)
    })
    // asked only once what takes the answer, a Ctrl-C too, is in place
    process.stdout.write(question)
  })
}

// A value as a shell takes it: quoted when it holds anything a shell would read.
const shellArg = v => (/^[\w./:@%+=-]+$/.test(v) ? v : `'${v.replace(/'/g, `'\\''`)}'`)

// The same command again, for a person to paste: the flags that mean the same for `on`.
function onCommand(flags) {
  const arg = shellArg
  const parts = ['node scripts/grafana.mjs on']
  for (const f of ['reports', 'no-traces', 'details', 'claude-only', 'skyggn-only', 'force']) if (flags[f]) parts.push(`--${f}`)
  if (flags.settings) parts.push('--settings', arg(flags.settings))
  return parts.join(' ')
}

// The same start again with --yes, for a person to paste: the flags that forward, the list as typed
// groups or as <groups> when none was picked.
function forwardCommand(fwd, flags, cfg, picked = true) {
  const arg = shellArg
  const parts = ['node scripts/grafana.mjs start --to', arg(fwd.url), '--user', arg(fwd.user)]
  if (fwd.tokenFile !== tokenFileOf(cfg)) parts.push('--token-file', arg(fwd.tokenFile))
  parts.push('--share', picked ? listText(fwd.share) : '<groups>')
  if (fwd.label) parts.push('--label', fwd.label)
  // --stores off as given: the start it names runs alloy alone too
  if (flags.stores !== undefined && switchFlag('stores', flags.stores) === 'off') parts.push('--stores', 'off')
  return [...parts, '--yes'].join(' ')
}

const NOTHING_CHOSEN = 'nothing chosen: share <groups> picks what goes'
let nothingChosen = false
// The remote kept with the empty list picked at send which?, the stores on: start says what it is
// sent, by its address, once it has refused what it refuses, before it saves, so a blank answer is
// not missed.
let pickedNothing
const nothingGoes = fwd => `nothing goes to ${hideSecrets(fwd.url)} as ${fwd.user}: the remote is kept with no groups; node scripts/grafana.mjs share <groups> picks what goes`
const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
const QUESTION_ALONE = 'send which? (blank: nothing, so nothing starts; for example usage,sessions,requests) '

// What a start sends a remote is chosen by the person, never by an unattended run. A new remote (none
// saved, or another address or user) without --share: on a terminal one question, the remote's lines
// and the groups, the drawn ones first, a blank answer the empty list; with --yes the empty list. A
// new remote with --share, or a list that gains a group: on a terminal what starts and what stops,
// and [y/N]; --yes takes it as typed. Without a terminal and --yes nothing changes, and one line
// names the command: for a new remote also when the list typed is none. A list that only loses is
// not asked about: the restart's line says what stops. Ctrl-C at a question is a no. Returns the
// forwarding to use.
async function askForward(cfg, flags, saved, want, contract = readContract(ROOT)) {
  if (!asksFirst(want, saved)) return want
  const fresh = !saved.forward || saved.forward.url !== want.forward.url || saved.forward.user !== want.forward.user
  const had = fresh ? [] : saved.forward.share
  // as if forwarding had not been asked for: what was saved goes on, after `line`. With the stores off
  // and no remote saved to send to, nothing starts: `line`, which names the command that does, is the
  // refusal
  const unchanged = line => {
    const was = () => wanted({ ...flags, to: undefined, user: undefined, 'token-file': undefined, share: undefined }, saved, cfg)
    if (!storesOff(want)) {
      console.log(line)
      return was()
    }
    try {
      const w = was()
      console.log(line)
      return w
    } catch {
      return stop(line)
    }
  }
  // declined, what was saved goes on: a remote saved is not nothing
  const no = saved.forward ? 'nothing changed' : 'nothing forwarded'
  const later = saved.forward ? 'changes it' : 'forwards'
  // a list typed that starts nothing sends nothing new: no question; a new remote is still saved
  // only with a terminal or --yes
  if (flags.share !== undefined && !listChange(contract, had, want.forward.share).starts.length) {
    if (!fresh || flags.yes || process.stdin.isTTY) return want
    return unchanged(`${no}: no terminal to ask on. ${forwardCommand(want.forward, flags, cfg)} ${later}`)
  }
  if (fresh && flags.share === undefined) {
    // an unattended start sends nothing it was not told to: said once start has refused what it
    // refuses, before it saves
    if (flags.yes) {
      nothingChosen = true
      return want
    }
    if (!process.stdin.isTTY) {
      return unchanged(`${no}: no terminal to ask on. ${forwardCommand(want.forward, flags, cfg, false)} ${later}`)
    }
    for (const line of [...forwardQuestion(want.forward, { alone: storesOff(want) }), ...groupLines(contract)]) console.log(line)
    // with the stores off a blank answer starts nothing: the question says so
    const got = await ask(storesOff(want) ? QUESTION_ALONE : QUESTION)
    // Ctrl-C: nothing saved, the stack goes on as it was; a blank line is the empty list
    if (got === null) {
      return unchanged(`${no}: ${forwardCommand(want.forward, flags, cfg, false)} ${saved.forward ? 'changes it' : 'forwards later'}`)
    }
    const answer = got.trim()
    const file = want.forward.tokenFile
    const { list, refusal } = parseGroups(answer === '' ? 'none' : answer, contract, { tokenFile: file, how: tokenCommand(cfg, file), typed: false })
    if (refusal) stop(refusal)
    // with the stores off, start stops at the empty list with its own line; with them on, nothingGoes
    // says it later
    if (!list.length) { if (!storesOff(want)) pickedNothing = want.forward }
    else tokenFileOk(want.forward.tokenFile, await forwardsNow(cfg, saved.forward))
    return { ...want, forward: { ...want.forward, share: list } }
  }
  tokenFileOk(want.forward.tokenFile, await forwardsNow(cfg, saved.forward))
  if (flags.yes) return want
  const again = fresh ? forwardCommand(want.forward, flags, cfg) : `node scripts/grafana.mjs start --share ${listText(want.forward.share)} --yes`
  if (!process.stdin.isTTY) {
    return unchanged(`${no}: no terminal to ask on. ${again} ${later}`)
  }
  if (fresh) for (const line of forwardQuestion(want.forward, { alone: storesOff(want) })) console.log(line)
  for (const line of changeLines(contract, had, want.forward.share)) console.log(line)
  if (agreed(await ask('send these? [y/N] '))) return want
  return unchanged(`${no}: ${again} ${saved.forward ? 'changes it' : 'forwards later'}`)
}

// Writes what this run asks for into the config file, the rest of it kept, when it is not there
// already; with `always`, also when it is (the text read is not the file's: a value it could not
// read was taken out of it).
function saveConfig(cfg, text, patch, { always = false } = {}) {
  const was = readSaved(text, cfg.configFile)
  const same = Object.entries(patch).every(([k, v]) => JSON.stringify(was[k]) === JSON.stringify(v))
  if (same && !always) return text
  const next = savedWith(text, patch, cfg.configFile)
  writable(cfg.configFile)
  mkdirSync(dirname(cfg.configFile), { recursive: true })
  const tmp = `${cfg.configFile}.skyggn-${process.pid}.tmp`
  writeFileSync(tmp, next)
  renameSync(tmp, cfg.configFile)
  return next
}

// The way the stack runs, remembered once it is up by start and up, so a bare start brings back the
// same stack and its data: the file as it is now, since a start may have changed it.
function saveWay(cfg, way) {
  saveConfig(cfg, existsSync(cfg.configFile) ? readFileSync(cfg.configFile, 'utf8') : '', { way })
}

// What the config file remembers of the collector, as a patch for saveConfig: and "stores": "off"
// only while they are off, the key left out otherwise.
const collectorPatch = want => ({ collector: want.collector, forward: want.forward, stores: storesOff(want) ? 'off' : undefined })
// and of identity: "keep" only when the stores get it, the key left out otherwise
const identityPatch = cfg => ({ identity: identityOf(cfg) === 'keep' ? 'keep' : undefined })
// and of the machine's figures and the card's: each saved only when it is not the default
const figuresPatch = cfg => ({ machine: machineOf(cfg) === 'off' ? 'off' : undefined, gpu: gpuOf(cfg) === 'on' ? 'on' : undefined })

// Sets what this run acts on: the collector, the forwarding, whether the stores are off, and Alloy's
// own port when it is Alloy.
function useCollector(cfg, want) {
  cfg.collector = want.collector
  cfg.forward = want.forward
  cfg.stores = storesOff(want) ? 'off' : undefined
  collectorNow = want.collector
  delete cfg.ports.alloyHttp
  if (want.collector === 'alloy') cfg.ports.alloyHttp = alloyPort(process.env, cfg.ports)
}

// --local on a plain collector changes nothing: one line says so.
const localLine = (flags, want) => { if (flags.local && want.collector !== 'alloy') console.log('nothing forwards: --local leaves the plain collector as it is') }

// Whether start runs the stack under Docker: not beside a native stack that runs; else as startWay
// judges, a way it stops at counting as none (asked only for an http address, which needs to know).
function willBeDocker(cfg, flags) {
  if (SERVICES.some(s => held(cfg, s))) return false
  const j = wayHere(cfg, flags, 0)
  return j.way === 'docker' && !j.stop
}

// What alloy alone cannot start beside, refused before start saves anything: with the stores off,
// another's program on the collector's port (unless the stores of this command's own native stack
// stop for it); with them back on from alloy alone, which runs natively, the Docker way asked for.
async function aloneClash(cfg, flags) {
  if (storesOff(cfg)) {
    if (!turning(cfg) && (await strangers(cfg, ['otelcol'])).length) stop(strangerAlone(cfg))
  } else if (flags.docker && runningCollector(cfg)?.stores === 'off') {
    stop('alloy alone runs natively here: stop, then start --stores on --docker')
  }
}

// Alloy's port from the environment, or undefined where the offset leaves it none.
function alloyPortOr(cfg) {
  try { return alloyPort(process.env, cfg.ports) } catch { return undefined }
}

async function start(cfg, flags, settingsPath, keep) {
  if (flags.docker && flags.native) stop('--docker and --native: choose one')
  // the other system's records stop a native start alone: not --docker, nor the Docker way remembered
  refuseUnknown(cfg, () => storesOff(keep.want) || SERVICES.some(s => held(cfg, s)) || (j => j.way !== 'docker' && j.stop !== 'docker')(wayHere(cfg, flags, 0)))
  // refused before anything starts: a clash or a bad file is no reason to fetch about 777 MB
  planOn({ ...cfg, stores: keep.want.stores }, flags, settingsPath)
  // an http loopback remote is this machine natively, and Alloy's own container under Docker:
  // asked of what would be forwarded to, given now or remembered
  // (asked again once the list is chosen, before anything is saved)
  const httpUnderDocker = w => {
    // alloy alone runs natively whatever Docker does
    if (!sends(w) || storesOff(w) || !/^http:/i.test(w.forward.url) || !willBeDocker(cfg, flags)) return
    stop(flags.to !== undefined
      ? '--to with an http loopback address reaches nothing under Docker, where it is alloy\'s own container: give an https address'
      : `forwarding to ${hideSecrets(w.forward.url)} reaches nothing under Docker, where it is alloy's own container: start --to an https address, --local, or --native`)
  }
  httpUnderDocker(keep.want)
  // under Docker, a compose project another folder's stack runs under is not this command's to make
  // again: refused before anything is saved or started, and before a question on a terminal; with
  // none to ask, after the refusals that need no Docker (a token file's among them)
  const asks = process.stdin.isTTY && !flags.yes
  // the compose files the refusal's own command names: Alloy's override with Alloy
  collectorNow = keep.want.collector
  if (asks && await dockerAhead(cfg, flags, keep.want)) notOtherFolder(cfg, flags)
  localLine(flags, keep.want)
  const want = await askForward(cfg, flags, keep.saved, keep.want)
  // with the stores off a blank answer leaves alloy alone nothing to send: nothing is saved
  if (storesOff(keep.want) && !sends(want)) stop(NOTHING_TO_SEND)
  httpUnderDocker(want)
  try {
    useCollector(cfg, want)
  } catch (err) {
    stop(err.message)
  }
  if (sends(want)) tokenFileOk(want.forward.tokenFile, await forwardsNow(cfg, keep.saved.forward))
  if (!asks && await dockerAhead(cfg, flags, want)) notOtherFolder(cfg, flags)
  await aloneClash(cfg, flags)
  if (nothingChosen) console.log(NOTHING_CHOSEN)
  if (pickedNothing) console.log(nothingGoes(pickedNothing))
  // what this command's native stack is to run is fetched while nothing is saved, so a fetch that fails
  // or is stopped leaves the config file saying what still runs; the ports are looked at first
  const had = runningCollector(cfg)
  const ours = servicesOf(cfg).filter(s => alive(cfg, s))
  if (turning(cfg)) {
    if (!storesOff(cfg)) await storesPortsFree(cfg)
    await portsAhead(cfg)
    await ensureBinaries(cfg, storesOff(cfg) ? ['otelcol'] : SERVICES)
  } else if (ours.length) {
    // compose would find the ports of those that run taken, once the change is saved
    if (flags.docker && ours.length < servicesOf(cfg).length) stop(`${listed(ours.map(s => nameOf(cfg, s)))} of the native stack run${ours.length > 1 ? '' : 's'} here: stop first, then start --docker; nothing changed`)
    // what the collector does changes: its way, what it sends, or what it collects and holds back (its sum)
    const sum = had ? startedSum(cfg, 'otelcol') : ''
    const turns = had && (switchLine(had, cfg) !== null || (sum !== '' && sum !== nativeSums(cfg).otelcol))
    // then another's service beside this stack is no reason to leave it as it is, and say it is done
    if (turns) await portsAhead(cfg)
    if (turns || !(await strangers(cfg, servicesOf(cfg))).length) await fetchBefore(cfg, turns ? ['otelcol'] : [])
  }
  sameStill(cfg, keep.text)
  let text = keep.text
  if (keep.from === 'flag') text = saveConfig(cfg, text, { keepDays: keep.days })
  text = saveConfig(cfg, text, collectorPatch(want))
  text = saveConfig(cfg, text, figuresPatch(cfg))
  saveConfig(cfg, text, identityPatch(cfg))
  const stack = await startStack(cfg, flags, keep.text)
  // a Mac's native start while Docker does not answer remembers nothing: Docker may keep a stack.
  // A native stack found up (or partly up, or its stores switched back on) with no way remembered is
  // remembered only where a start from nothing would remember it: the one rule asked again, on a Mac
  // with nothing saved alone, so not while Docker does not answer, nor while it holds the volumes
  const blind = () => stack.way === 'native' && cfg.savedWay === undefined && !flags.native && !storesOff(cfg) &&
    process.platform === 'darwin' && nativeHere() && (j => !(j.way === 'native' && j.by !== 'docker down'))(wayHere(cfg, flags, 0))
  if (stack.way !== 'other' && !stack.unsaved && !blind()) saveWay(cfg, stack.way)
  // the card's poller starts and stops with a stack that is this command's, natively or under Docker
  if (stack.way !== 'other') await applyGpu(cfg)
  queueLeft(cfg, keep.saved, stack.way === 'other' ? null : stack.way === 'docker')
  // only when what is kept was just set or changed, and is so
  const keeps = (keep.from === 'flag' || stack.changed) && !stack.left ? keepLine(cfg) : ''
  // stop takes out all that on writes, whichever flags wrote it, and stops the stack whichever way it runs
  const stopLine = onCommand({ settings: flags.settings }).replace(' on', ' stop')
  const grafana = `Grafana: http://127.0.0.1:${cfg.ports.grafana}`
  const sample = 'a sample session: node scripts/grafana.mjs sample'
  // with the stores off there is no Grafana here and no sample to send: what goes, and where the
  // dashboards and a session's link come from, in their place (`theirs`: a grafanaUrl of the person's)
  const alone = storesOff(cfg)
  const last = theirs => {
    if (alone) return aloneLines(cfg.forward, theirs)
    return [...(cfg.forward && stack.way !== 'other' ? [forwardingLine(cfg.forward)] : []), grafana, ...(keeps ? [keeps] : [])]
  }

  // read again: the file may have changed while the stack started
  const plan = planOn(cfg, flags, settingsPath)
  const { file, out } = plan
  let forced = ''
  if (!out.changed.length) {
    console.log(`already on in ${file}`)
    if (plan.account !== undefined) console.log(accountLine(plan))
    reportsStay(flags, plan, plan.text)
    installedSays(cfg, plan, plan.text)
    managedSays()
  } else {
    console.log(`to write in ${file}:`)
    for (const c of out.changed) console.log(changeLine(c))
    if (plan.theirs) console.log(theirsLine(plan))
    if (plan.account !== undefined) console.log(accountLine(plan))
    signalsSay(cfg, plan)
    installedSays(cfg, plan, plan.text)
    let yes = Boolean(flags.yes)
    if (!yes && !process.stdin.isTTY) {
      console.log(`nothing written: no terminal to ask on. ${onCommand(flags)} writes it`)
    } else if (!yes) {
      yes = agreed(await ask('write these? [y/N] '))
      if (!yes) console.log(`nothing written: ${onCommand(flags)} writes it later`)
    }
    if (!yes) {
      for (const line of last(plan.theirs)) console.log(line)
      if (!alone) console.log(sample)
      console.log(`stop the stack: ${stopLine}`)
      return
    }
    forced = forcedLine(cfg, file, plan.text, out.changed)
    writeSettings(cfg, file, out.text)
    console.log(existsSync(copyOf(file)) ? `written; ${beforeLine}: ${copyOf(file)}` : 'written')
    reportsStay(flags, plan, out.text)
    managedSays()
  }
  for (const line of last(plan.theirs)) console.log(line)
  console.log('new Claude Code sessions send to it; a running one starts its export only when started again, but may take other changed settings at once')
  if (!alone) console.log(sample)
  console.log(`undo: ${stopLine}`)
  // stop removes a key --force wrote over, and puts back nothing: say where what it held is
  if (forced) console.log(forced)
}

// --- stop: what start did, undone ---

// The compose project's name: the one the environment gives, else the file's own.
const composeProject = () => process.env.COMPOSE_PROJECT_NAME || (/^name: *(\S+)/m.exec(readText(COMPOSE))?.[1] ?? 'grafana')

// The compose project whose container publishes one of these ports on this machine, or ''.
function projectOn(ports) {
  const r = spawnSync('docker', ['ps', '--format', '{{.Label "com.docker.compose.project"}}\t{{.Ports}}'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  if (r.status !== 0) return ''
  for (const row of r.stdout.split('\n')) {
    const [project, published = ''] = row.split('\t')
    if (project && ports.some(p => published.includes(`:${p}->`))) return project
  }
  return ''
}

// The line for a stack this command cannot stop from here: what runs, and what stops it.
function stillLine(cfg, others, docker, again) {
  const who = others.length === SERVICES.length ? `the stack at http://127.0.0.1:${cfg.ports.grafana}` : listed(others)
  const it = others.length === SERVICES.length || others.length === 1 ? 'it' : 'them'
  if (docker.why === 'Docker refuses this shell') {
    return `still running: ${who}, not started by this command, and Docker refuses this shell. If Docker runs ${it}: log in again (or run newgrp docker), then ${again} again`
  }
  if (docker.ok) {
    const project = projectOn(others.map(s => cfg.ports[READY_PORT[s]]))
    if (project) {
      const not = project === composeProject() ? '' : `, not ${composeProject()}`
      return `still running: ${who}, Docker compose project ${project}${not}: docker compose -p ${project} -f ${COMPOSE} down stops ${it}`
    }
    return `still running: ${who}, started neither by this command nor by Docker here: stop ${it} where ${it === 'it' ? 'it was' : 'they were'} started`
  }
  return `still running: ${who}, not started by this command: stop ${it} where ${it === 'it' ? 'it was' : 'they were'} started`
}

async function stopCmd(cfg, flags, settingsPath) {
  const part = ['reports', 'claude-only', 'skyggn-only', 'no-traces', 'details', 'force'].find(f => flags[f])
  if (part) stop(`stop takes all of on's keys out: --${part} is not for it (off --reports, --claude-only and --skyggn-only take out a part)`)
  // refused as off refuses, before anything is stopped
  const { file, out } = planOff(cfg, {}, settingsPath)
  tidyMark(file)
  if (out.changed.length) writeOff(cfg, file, out)
  else console.log(out.kept.length || out.account !== undefined ? `nothing to remove in ${file}` : `export and sending already off in ${file}`)
  for (const k of out.kept) console.log(keptLine(k))
  if (out.account !== undefined) console.log(ownLine(out.account))

  let left = false
  const ran = []
  if (SERVICES.some(s => { const p = look(cfg, s); return p.answer !== 'gone' || p.away })) {
    // alone, what waits for the remote is all the data there is: asked of Alloy before it stops
    const running = storesOff(cfg) ? runningCollector(cfg)?.forward : undefined
    const waiting = queued(running) ? await waitingNow(savedPort(cfg)) : null
    const native = await stopAll(cfg)
    if (native.stopped.length) {
      console.log(`stopped ${native.names.join(', ')}`)
      ran.push('native')
    }
    if (waiting && !native.left.length) console.log(`${bytes(waiting)} for ${hideSecrets(running.url)} as ${running.user} (${listWords(running.share)}) stays in ${queueDir(cfg, running)}: start --stores off sends it, reset --yes deletes it with all the stack's data`)
    if (native.away.length) {
      console.log(awayNsLine(cfg, native.away))
      ran.push('away')
    }
    for (const line of native.left) console.log(line.startsWith('cannot ') ? line : `still running: ${line}`)
    left = native.left.length > 0
  }
  const docker = dockerHere()
  let downFailed = false
  // the project can run elsewhere too, on other ports: only the one on these ports is meant
  const here = SERVICES.map(s => cfg.ports[READY_PORT[s]])
  if (docker.ok && composeRunning() && projectOn(here) === composeProject()) {
    const r = spawnSync('docker', ['compose', ...composeArgs(), 'down'], {
      encoding: 'utf8', timeout: 180000, env: { ...process.env, ...portEnv(cfg) }, stdio: ['ignore', 'pipe', 'pipe'],
    })
    if (r.status === 0) {
      console.log(`stopped the Docker stack (compose project ${composeProject()})`)
      ran.push('docker')
    } else {
      const last = `${r.stdout}${r.stderr}`.trim().split('\n').filter(Boolean).pop() ?? (r.error ? r.error.message : `exited ${r.status}`)
      // the line names the command to try again: what still answers is this project's
      console.log(`still running: ${composeDown()} failed: ${last.trim()}`)
      left = downFailed = true
    }
  }
  // the card's poller stops with the stack, whichever way it ran
  if (await stopGpu(cfg)) {
    console.log('stopped the GPU poller')
    if (!ran.length) ran.push('gpu')
  }
  const others = await strangers(cfg)
  if (others.length && !downFailed) {
    console.log(stillLine(cfg, others, docker, onCommand({ settings: flags.settings }).replace(' on', ' stop')))
    left = true
  }
  if (!ran.length && !left) console.log('nothing was running')
  if (ran.includes('native')) console.log(`data kept in ${cfg.data}; node scripts/grafana.mjs reset --yes deletes it`)
  if (ran.includes('docker')) console.log(`data kept in Docker's volumes; ${composeDownData()} deletes it`)
  if (out.changed.length) console.log('sessions already running keep their export until they end, and skyggn\'s sending until /reload-plugins')
  if (left) process.exitCode = 1
}

// A made-up session, sent as Claude Code and skyggn would send one; its ids start `sample-`, and
// the dashboards show it only with Sample: shown.
async function sample(cfg) {
  if (storesOffSaved(cfg)) stop('sample sends a made-up session to the stores, and they are off: start --stores on first (a remote forwarded to gets it too)')
  const lib = join(ROOT, 'scripts', 'lib', 'grafana-demo.mjs')
  if (!existsSync(lib)) stop('scripts/lib/grafana-demo.mjs is missing: there is no sample session')
  samePorts(cfg)
  // asked of the port itself, not the pid files, so a stack run by Docker counts too
  const otlp = `http://127.0.0.1:${cfg.ports.otlpHttp}`
  try {
    const res = await fetch(`${otlp}/v1/logs`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(2000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
  } catch {
    stop(`nothing takes OTLP at ${otlp}: node scripts/grafana.mjs start`)
  }
  const { demoPayloads } = await import(pathToFileURL(lib).href)
  const payloads = demoPayloads({ now: Date.now() })
  const sent = {}
  for (const [kind, path] of [['metrics', '/v1/metrics'], ['traces', '/v1/traces'], ['logs', '/v1/logs']]) {
    for (const body of payloads[kind] ?? []) {
      const res = await fetch(`${otlp}${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
      })
      if (!res.ok) stop(`the stack refused the sample's ${kind}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
      sent[kind] = (sent[kind] ?? 0) + 1
    }
  }
  console.log(`sent ${sent.logs ?? 0} logs, ${sent.metrics ?? 0} metrics and ${sent.traces ?? 0} traces bodies`)
  console.log(`open http://127.0.0.1:${cfg.ports.grafana}/d/skyggn-overview?var-sample=shown`)
}

// Deletes only what `up` makes there, then the folder if that leaves it empty: anything else
// someone keeps in it stays.
async function reset(cfg, yes) {
  if (!existsSync(cfg.data)) {
    console.log(`nothing to delete: ${cfg.data} does not exist`)
    return
  }
  if (foreign(cfg)) stop(notOurs(cfg, 'deleted'))
  const others = readdirSync(cfg.data).filter(e => !OWN.includes(e))
  // while something of the person's own stays in it, the folder keeps the stack's mark: the next up still knows it
  const ours = OWN.filter(e => existsSync(join(cfg.data, e)) && !(e === MARK && others.length > 0))
  // an empty folder the stack never marked was made by someone else, and stays
  if (!ours.length) {
    console.log(`nothing to delete in ${cfg.data}`)
    return
  }
  const kept = others.length ? `; kept: ${others.join(', ')}` : ''
  // beside this project's Docker stack nothing is deleted: its collector mounts conf-alloy from
  // here, and reset stops the native stack alone
  if (!SERVICES.some(s => alive(cfg, s)) && (await strangers(cfg)).length && ownCompose(cfg)) {
    const what = `the Docker stack runs (compose project ${composeProject()})${collectorNow === 'alloy' ? `, its collector reading ${join(cfg.data, ALLOY_CONF)}` : ''}`
    if (yes) stop(`${what}: nothing deleted; ${composeDown()} stops it, then reset --yes deletes ${cfg.data}`)
    console.log(`${what}: reset deletes nothing while it runs; ${composeDown()} stops it, then reset --yes deletes in ${cfg.data}: ${ours.join(', ')}${kept}`)
    return
  }
  // what waits for each remote goes too: asked of Alloy, before it stops, for the one it forwards
  // to; the others' queues are known by their size on disk alone
  const queues = queuesHere(cfg, runningCollector(cfg)?.forward)
  const current = queues.find(q => q.current)
  const waiting = current ? await waitingNow(savedPort(cfg)) : null
  // a queue that holds nothing is not named: its files are Alloy's bookkeeping, not records
  const queueLines = verb => queues.flatMap(q => {
    const held = q.current && waiting !== null ? waiting : q.held
    if (held === 0) return []
    if (held !== null) return [verb ? `deleting what waited for ${q.who}: ${bytes(held)}` : `${bytes(held)} waits for ${q.who}: reset --yes deletes it`]
    return [verb ? `the queue for ${q.who} goes too: ${q.dir} (${size(folderSize(q.dir))} on disk)` : `the queue for ${q.who} is in ${q.dir} (${size(folderSize(q.dir))} on disk): reset --yes deletes it`]
  })
  // a pid file reset cannot vouch for refuses before anything is stopped: stopAll would clear one that
  // reads gone, and the folder would go beside a stack that may still run elsewhere on it
  const guard = guardOf(cfg, SERVICES.map(s => [s, look(cfg, s)]))
  // what reset --yes would stop at, all of it reads: the guard's lines, then the services it does not
  // hold that cannot be told, were started in another place or run from another cache; each service once
  const blockers = () => {
    const away = SERVICES.filter(s => look(cfg, s).away)
    const rest = SERVICES.filter(s => !guard.held.includes(s))
    return [...guard.lines, ...unknownLines(cfg, rest), ...(away.length ? [awayNsLine(cfg, away)] : []), ...elsewhere(cfg, rest)]
  }
  if (!yes) {
    // said first, in place of a promise it would not keep
    const blocked = blockers()
    if (blocked.length) {
      for (const line of blocked) console.log(line)
      console.log(`reset --yes deletes nothing while ${blocked.length > 1 ? 'these stand' : 'this stands'}`)
      process.exitCode = 1
      return
    }
    const bytes = ours.reduce((n, e) => n + folderSize(join(cfg.data, e)), 0)
    for (const line of queueLines(false)) console.log(line)
    console.log(`would stop ${storesOff(cfg) ? 'alloy' : 'the stack'} and delete in ${cfg.data}: ${ours.join(', ')} (${size(bytes)})${kept}; add --yes`)
    return
  }
  // beside a file the guard holds, nothing is stopped: the dry run's blockers, all of them, in one line
  if (guard.lines.length) stop(`${blockers().join('; ')}: nothing deleted`)
  const { left, away, names } = await stopAll(cfg)
  if (await stopGpu(cfg)) names.push('the GPU poller')
  if (names.length) console.log(`stopped ${names.join(', ')}`)
  // a store still running, or one that cannot be told, would go on writing into what is deleted
  // under it; so may one of another pid namespace, where it may still run
  if (away.length) left.push(awayNsLine(cfg, away))
  if (left.length) stop(`${left.join('; ')}: nothing deleted`)
  // read again, with nothing awaited between it and the deletion: those reads came before the waits;
  // said by the answer, and by the guard for a pid file that reads gone, written after stopAll's last read
  const looks = SERVICES.map(s => [s, look(cfg, s)])
  const again = looks.filter(([, p]) => p.answer !== 'gone' || p.away)
  const late = guardOf(cfg, looks.filter(([, p]) => p.answer === 'gone' && !p.away)).lines
  if (again.length || late.length) {
    const ran = again.filter(([, p]) => p.answer === 'ours' || p.answer === 'elsewhere').map(([s]) => nameOf(cfg, s))
    const away = again.filter(([, p]) => p.away).map(([s]) => s)
    stop(`${[
      ...(ran.length ? [`${listed(ran)} started again while this ran`] : []),
      ...again.filter(([, p]) => p.answer === 'unknown').map(([s, p]) => `cannot tell whether ${nameOf(cfg, s)} still runs (${p.why})`),
      ...(away.length ? [awayNsLine(cfg, away)] : []),
      ...late,
    ].join('; ')}: nothing deleted`)
  }
  for (const line of queueLines(true)) console.log(line)
  for (const e of ours) rmSync(join(cfg.data, e), { recursive: true, force: true })
  let removed = false
  try {
    rmdirSync(cfg.data)
    removed = true
  } catch {}
  console.log(removed ? `deleted ${cfg.data}` : `deleted ${ours.join(', ')} in ${cfg.data}${kept}`)
}

// The config file with a forward.share it cannot read taken out, the rest as it is: share <groups>
// writes over such a value, as the line that stops the other commands says. Any other fault throws.
// `took` says a value was taken out, so what is saved next must be written whatever it equals. With
// the stores off, the list is what share is setting: the file is read without them, and they come
// back in `saved` alone, for share to save beside the list.
function withoutShare(text, file) {
  try {
    return { text, saved: readSaved(text, file), took: false }
  } catch (err) {
    // with the stores off, an empty list is written over as one it cannot read is
    if (err.message !== unreadShare(file) && err.message !== emptyAlone(file)) throw err
    const data = JSON.parse(text)
    delete data.forward.share
    const off = data.stores === 'off'
    if (off) delete data.stores
    const plain = `${JSON.stringify(data, null, 2)}\n`
    const saved = readSaved(plain, file)
    return { text: plain, saved: off ? { ...saved, stores: 'off' } : saved, took: true }
  }
}

// `share` alone shows what a saved remote is sent and what not, read from the contract; `share
// <groups>` sets it and `share none` sends nothing, the remote kept. A list that gains a group asks
// first on a terminal, naming what starts and what stops, and needs --yes without one. Saved in the
// config file, then handed to the collector alone, which restarts when this command's stack runs
// sending to that remote; a stack that is down, or not this command's, is not started.
async function shareCmd(words, flags) {
  const extra = Object.keys(flags).filter(f => flags[f] !== undefined && f !== 'yes')
  if (extra.length) stop(`--${extra[0]} is not for share: share [<groups>] [--yes]`)
  if (words.length > 1) stop('share takes one list, such as share usage,sessions,requests')
  const contract = readContract(ROOT)
  let cfg
  try { cfg = config() } catch (err) { stop(err.message) }
  let want
  if (words.length) {
    const file = tokenFileOf(cfg)
    const { list, refusal } = parseGroups(words[0], contract, { tokenFile: file, how: howToken(file) })
    if (refusal) stop(refusal)
    want = list
  }
  // share alone stops on a saved list it cannot read, as status does; share <groups> and share none
  // write over it
  let text = ''
  try {
    if (existsSync(cfg.configFile)) text = readFileSync(cfg.configFile, 'utf8')
  } catch (err) {
    stop(`${cfg.configFile} cannot be read: ${err.code ?? err.message}`)
  }
  const before = text
  let saved
  let took = false
  try {
    ({ text, saved, took = false } = want ? withoutShare(text, cfg.configFile) : { text, saved: readSaved(text, cfg.configFile) })
  } catch (err) {
    stop(err.message)
  }
  const had = saved.forward
  if (!want) {
    // with no remote the list is shown all the same: the groups a first start could pick
    const shown = shareList(contract, had?.share ?? [], had?.label)
    if (!had) shown[0] = 'no remote: start --to <address> --user <id> first'
    for (const line of shown) console.log(line)
    if (!had) { const stray = await strayRemote(cfg); if (stray) console.log(stray) }
    else {
      const waits = await waitsForStart(cfg, saved)
      if (waits) console.log(`the running collector ${mayLine(waits)}`)
    }
    return
  }
  if (!had) stop(await strayRemote(cfg) || 'share sets what goes to a remote: start --to <address> --user <id> first')
  if (!want.length && storesOff(saved)) stop('share none leaves alloy alone nothing to send: stop stops it')
  if (listText(had.share) === listText(want) && JSON.parse(text).forward?.share !== undefined) {
    const until = await untilStart(cfg, saved)
    return console.log(until ? `remembered: the next start sends ${listWords(want)}${until}` : `share already ${listText(want)}${collectorDown(cfg) || ': nothing changed'}`)
  }
  const { starts } = listChange(contract, had.share, want)
  if (starts.length && !flags.yes) {
    if (!process.stdin.isTTY) stop(`nothing changed: no terminal to ask on. share ${listText(want)} --yes changes it`)
    for (const line of changeLines(contract, had.share, want)) console.log(line)
    if (!agreed(await ask('send these? [y/N] '))) return console.log(`nothing changed: share ${listText(want)} --yes changes it`)
  }
  const forward = { ...had, share: want }
  // what the collector runs by, as start would set it
  cfg.retentionDays = keepDays({ saved }).days
  cfg.identity = saved.identity
  cfg.machine = saved.machine
  cfg.gpu = saved.gpu
  cfg.had = { collector: saved.collector, forward: had, ...(storesOff(saved) ? { stores: 'off' } : {}) }
  try { useCollector(cfg, { ...cfg.had, forward }) } catch (err) { stop(err.message) }
  samePorts(cfg)
  intelBeside(cfg, { starts: false })
  // the stack this command runs: Alloy alone with the stores off, which never runs under Docker
  const native = servicesOf(cfg).every(s => alive(cfg, s)) && oneRemote(runningCollector(cfg)?.forward, had)
  const others = native ? [] : await strangers(cfg)
  // another folder's stack under this compose project is not restarted from here: the next start says so
  const compose = !native && !storesOff(cfg) && !SERVICES.some(s => alive(cfg, s)) && others.length === SERVICES.length && ownCompose(cfg)
  const away = compose ? otherFolder() : ''
  const docker = compose && !away
  // what a restart needs is checked before anything is saved: a refusal leaves the list and the stack as they were
  if ((native || docker) && sends(cfg)) tokenFileOk(had.tokenFile, await forwardsNow(cfg, had))
  // natively the ports are looked at and what the restart runs is fetched first, so a refusal or a cut leaves the file saying
  // what still goes, and one cut later leaves it saying what was asked; under Docker a failure puts it back
  if (native) {
    await portsAhead(cfg)
    await fetchBefore(cfg, ['otelcol'])
    sameStill(cfg, before)
  }
  const now = { ...saved, forward }
  saveConfig(cfg, text, { forward, ...(storesOff(saved) ? { stores: 'off' } : {}) }, { always: took })
  if (native) {
    await applyCollector(cfg)
    await up(cfg, { brief: true })
  } else if (docker) await startStack(cfg, {}, before)
  // nothing changes at the remote until that start
  else return console.log(`remembered: the next start sends ${listWords(want)}${await untilStart(cfg, now) || awayLine(away)}`)
  console.log(forwardingLine(forward, storesOff(cfg)))
}

// Beside another folder's stack under this compose project, a start from here is refused until it is
// taken down: said after what share and label remember.
const awayLine = folder => (folder ? `; a start from here first needs the stack of ${folder} taken down, as start says` : '')

// Whether what goes to the saved remote differs from what the config file says: a change `share` or `label` kept for
// the next start, or one cut short. Natively the collector's record tells; one that cannot be told may send on.
// Under Docker its container's label does (dockerSums): with nothing sent it has no `-`, whatever else changed
// since. Where Docker names no such container (it refuses this shell, or another project runs it), Alloy's own
// port says whether anything goes, never what: for a list that is not empty the answer is then 'unnamed'.
async function waitsForStart(cfg, saved) {
  const next = { collector: saved.collector, forward: saved.forward, ...(storesOff(saved) ? { stores: 'off' } : {}) }
  const as = () => {
    const c = { ...cfg, ports: { ...cfg.ports }, identity: saved.identity, machine: saved.machine, gpu: saved.gpu }
    try { useCollector(c, next) } catch (err) { stop(err.message) }
    return c
  }
  const { answer } = look(cfg, 'otelcol')
  if (answer === 'ours') {
    const runs = runningCollector(cfg)
    // its sum says whether it was started with this list where its kind file does not
    if (runs?.untold) return startedSum(cfg, 'otelcol') !== nativeSums(as()).otelcol
    return sends(next) ? switchLine(runs, next) !== null : sends(runs)
  }
  if (answer !== 'gone') return true
  if (storesOff(saved) || SERVICES.some(s => alive(cfg, s))) return false
  const label = dockerLabels().get('otelcol')
  if (!sends(next)) return Boolean(label?.includes('-')) || forwardsNow(cfg, next.forward)
  if (label === undefined) return await answers(cfg, 'otelcol') && 'unnamed'
  // the token file's own part (`-<sum>`) says nothing of what goes: another file in its place is status's line
  const base = sum => sum.replace(/-[^-]*$/, '')
  return !label.includes('-') || base(label) !== base(dockerSums(as()).otelcol)
}

// The end of an `already` line beside a native stack whose collector is down, as a run cut while it restarted
// leaves it.
const collectorDown = cfg => (!held(cfg, 'otelcol') && SERVICES.some(s => alive(cfg, s)) ? '; the collector is down: start starts it' : '')

// What waitsForStart's answer says of the collector that runs, for `status` and `share` alone.
const mayLine = waits => (waits === 'unnamed' ? 'may send another list: Docker does not name its container to this shell' : 'may still send what it did: start sends the saved list')

// The end of a `remembered` line: what goes until that start, '' where nothing does or it is so already.
// Containers start again with Docker, so one that Docker cannot name now may yet.
async function untilStart(cfg, saved) {
  if (await waitsForStart(cfg, saved)) return `; until then the running collector sends what it did${awayLine(SERVICES.some(s => held(cfg, s)) ? '' : otherFolder())}`
  const back = saved.way === 'docker' && !storesOff(saved) && !SERVICES.some(s => held(cfg, s)) && dockerLabels().unsaid && !(await answers(cfg, 'otelcol'))
  return back ? '; a container that Docker brings back before that may send what it did' : ''
}

// With no remote saved, one line where a collector of this command's still sends to one: a start that takes
// the remote away was cut short, or the config file is gone. '' where none does.
async function strayRemote(cfg) {
  const runs = runningCollector(cfg)?.forward
  if (runs?.share.length) return `no remote is saved, and the running alloy still sends ${listWords(runs.share)} to ${hideSecrets(runs.url)} as ${runs.user}: start stops it`
  if (SERVICES.some(s => held(cfg, s))) return ''
  const label = dockerLabels().get('otelcol')
  if (label?.includes('-')) return 'no remote is saved, and alloy\'s container still sends to one: start stops it'
  // a container Docker does not name to this shell: alloy's own port says that something goes
  if (label !== undefined || !(await forwardsNow(cfg, {}))) return ''
  return 'no remote is saved, and the alloy that runs still sends to one: start stops it, from a shell that Docker answers'
}

// Whether two forwardings go to one remote: the same address, user and token file.
const oneRemote = (a, b) => Boolean(a && b) && a.url === b.url && a.user === b.user && a.tokenFile === b.tokenFile

// --- the token: put in its file, asked for unseen ---

const lstatOr = file => { try { return lstatSync(file) } catch { return undefined } }

// One line read from the terminal with nothing shown: raw mode is on before the prompt is printed,
// so the terminal echoes nothing of it. Enter ends it; Ctrl-C, or Ctrl-D on an empty line, cancels
// (`canceled` says which).
// After the end, what the terminal still holds is read for a moment more and dropped, so the rest
// of a paste that comes with it never reaches the shell; `more` says whether anything but a line end
// came after. A line that comes later is the shell's.
function askUnseen(prompt) {
  return new Promise(done => {
    const input = process.stdin
    let text = ''
    let ended = false
    let more = false
    let canceled = false
    const cooked = () => { try { input.setRawMode(false) } catch {} }
    process.once('exit', cooked)
    const onData = chunk => {
      for (const ch of chunk) {
        if (ended) { if (ch !== '\r' && ch !== '\n') more = true; continue }
        if (ch === '\r' || ch === '\n') end()
        else if (ch === '\u0003' || (ch === '\u0004' && !text)) { canceled = ch === '\u0003' ? 'ctrl-c' : 'ctrl-d'; end() }
        else if (ch === '\u0004') continue
        else if (ch === '\u007f' || ch === '\b') text = text.slice(0, -1)
        else text += ch
      }
    }
    const end = () => {
      ended = true
      setTimeout(() => {
        input.off('data', onData)
        cooked()
        input.pause()
        process.stdout.write('\n')
        done({ text: canceled ? '' : text, more, canceled })
        text = ''
      }, 200)
    }
    input.setRawMode(true)
    input.setEncoding('utf8')
    input.on('data', onData)
    input.resume()
    process.stdout.write(prompt)
  })
}

// All a pipe holds, up to 64 KB: more is no token. Null when it held more.
function readPipe() {
  return new Promise(done => {
    const chunks = []
    let size = 0
    process.stdin.on('data', c => { size += c.length; if (size <= 65536) chunks.push(c) })
    process.stdin.on('end', () => done(size > 65536 ? null : Buffer.concat(chunks).toString('utf8')))
    process.stdin.on('error', () => done(''))
  })
}

// The temporary files of a write a kill ended, beside the token file: the person's own, by a
// process that no longer runs (or this one's pid, which has written nothing yet), taken away.
function clearStale(file, uid) {
  let names = []
  try { names = readdirSync(dirname(file)) } catch { return }
  for (const { name, pid } of staleTemps(names, file)) {
    let running = pid !== process.pid
    if (running) try { process.kill(pid, 0) } catch (err) { running = err.code === 'EPERM' }
    const st = lstatOr(join(dirname(file), name))
    if (!running && st?.isFile() && (uid === undefined || st.uid === uid)) rmSync(join(dirname(file), name), { force: true })
  }
}

const SECRET_FS = { existsSync, mkdirSync, openSync, writeSync, fsyncSync, closeSync, renameSync, rmSync }

// `token`: the remote's token, asked for with nothing shown (or read from a pipe with --stdin), put
// in its file readable by the person alone, the folder too; never in an argument, a variable or a
// printed line. `--remove` deletes the file, `--yes` replaces one.
async function tokenCmd(words, flags) {
  if (words.length) stop('token takes no word (not shown): a token typed on the command line is in your shell\'s history, so take it out of there, and replace the token if others can read that history')
  const own = ownFlagRefusal('token', flags)
  if (own) stop(own)
  if (flags.remove && flags.stdin) stop('--remove and --stdin: choose one')
  let cfg
  try { cfg = config() } catch (err) { stop(err.message) }
  const { saved } = savedKeep(cfg)
  // the file forwarding reads: --token-file, else the one remembered, else the default beside the config file
  const file = tokenFileOf(cfg, flags['token-file'] ?? saved.forward?.tokenFile)
  const uid = process.getuid?.()
  const remembered = saved.forward?.tokenFile === file
  if (flags.remove) {
    const st = lstatOr(file)
    if (!st) return console.log(`no token file at ${file}: nothing to delete`)
    let text = ''
    // read only to see that it holds one token: a file of another shape is not deleted
    if (st.isFile() && (uid === undefined || st.uid === uid)) {
      if (st.size > 65536) text = 'more\nthan a token'
      else try { text = readFileSync(file, 'utf8') } catch (err) { stop(`${file} cannot be read: ${err.code ?? err.message}: nothing deleted`) }
    }
    const no = removeRefusal(file, st, uid, text)
    text = ''
    if (no) stop(no)
    rmSync(file)
    console.log(`deleted ${file}`)
    // the Alloy line only while Alloy forwards: with none running the next start refuses for the file
    if (remembered) console.log(`forwarding to ${hideSecrets(saved.forward.url)} is still remembered: ${(await forwardsNow(cfg, saved.forward)) ? 'alloy goes on with the token it read last' : 'start needs a token file again'}; start --local stops it`)
    return
  }
  // where it goes is checked before it is asked for, and again before it is written
  // a folder that is missing: the nearest one there is held to the folder's rule
  const near = () => {
    let path = dirname(file)
    while (!statOr(path) && dirname(path) !== path) path = dirname(path)
    return { path, st: statOr(path) }
  }
  const where = () => writeRefusal(file, lstatOr(file), statOr(dirname(file)), uid, Boolean(flags.yes), near())
  if (where()) stop(where())
  let raw
  if (flags.stdin) {
    if (process.stdin.isTTY) stop('--stdin reads a pipe: run token alone to type it unseen')
    raw = await readPipe()
    if (raw === null) stop('that is longer than a token: nothing written')
  } else {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') stop('no terminal to ask on: pipe the token in with token --stdin')
    const typed = await askUnseen(`token for ${file} (not shown): `)
    if (typed.canceled) stop('nothing written', typed.canceled === 'ctrl-c' ? 130 : 1)
    if (typed.more) stop('more than one line came: nothing written, and nothing of it was shown')
    raw = typed.text
  }
  const got = tokenFrom(raw)
  raw = ''
  if (got.refused) stop(got.refused)
  if (where()) stop(where())
  clearStale(file, uid)
  let made
  try {
    made = writeSecret(file, got.token, SECRET_FS)
  } catch (err) {
    stop(`could not write ${file} (${err.code ?? err.message}): nothing written`)
  }
  const mode = path => (statSync(path).mode & 0o777).toString(8)
  if (made) console.log(`made ${made}, yours alone (mode ${mode(made)})`)
  console.log(`token written to ${file}, readable by you alone (mode ${mode(file)})`)
  if (remembered) {
    // Alloy natively reads the file again within a minute; a container holds the file it was given
    const running = runningCollector(cfg)?.forward
    console.log(running?.tokenFile === file ? 'alloy reads the new token within a minute' : 'start takes the new token')
  }
}

// --- this machine's label at the remote ---

// `label <name>` sets this machine's label, `label --none` takes it off: remembered in the forward
// block of the config file, and handed to the collector alone, which restarts when this command's
// stack runs forwarding to that remote; a stack that is down, or not this command's, is not started.
async function labelCmd(words, flags) {
  const own = ownFlagRefusal('label', flags)
  if (own) stop(own)
  if (flags.none && words.length) stop('label <name> and --none: choose one')
  if (!flags.none && words.length !== 1) stop('label takes one name, such as label desk; label --none takes it off')
  let cfg
  try { cfg = config() } catch (err) { stop(err.message) }
  const { text, saved } = savedKeep(cfg)
  const had = saved.forward
  const name = flags.none ? undefined : words[0]
  const file = had?.tokenFile ?? tokenFileOf(cfg)
  if (name !== undefined) {
    const no = labelRefusal(name, file, tokenCommand(cfg, file))
    if (no) stop(no)
  }
  if (!had) {
    if (name === undefined) return console.log('no label set: nothing changed')
    stop('a label rides on forwarding: start --to <address> --user <id> --label <name> first')
  }
  if (had.label === name) {
    // with nothing sent no label goes, so none waits
    if (sends(saved) && await waitsForStart(cfg, saved)) return console.log(name ? `label ${name} remembered, as service.instance.id: the next start sends it` : 'no label set: the next start sends none')
    return console.log(`${name ? `label already ${name}` : 'no label set'}${collectorDown(cfg) || ': nothing changed'}`)
  }
  const { label: _, ...rest } = had
  const forward = { ...rest, ...(name ? { label: name } : {}) }
  const patch = { forward }
  // what the collector runs by, as start would set it
  cfg.retentionDays = keepDays({ saved }).days
  cfg.identity = saved.identity
  cfg.machine = saved.machine
  cfg.gpu = saved.gpu
  cfg.had = { collector: saved.collector, forward: had, ...(storesOff(saved) ? { stores: 'off' } : {}) }
  try { useCollector(cfg, { ...cfg.had, forward }) } catch (err) { stop(err.message) }
  samePorts(cfg)
  intelBeside(cfg, { starts: false })
  // the label goes only with something sent: with nothing sent the collector has nothing to restart for
  // the stack this command runs: Alloy alone with the stores off, which never runs under Docker
  const native = sends(cfg) && servicesOf(cfg).every(s => alive(cfg, s)) && oneRemote(runningCollector(cfg)?.forward, had)
  // another folder's stack under this compose project is not restarted from here: the next start says so
  const compose = sends(cfg) && !native && !storesOff(cfg) && !SERVICES.some(s => alive(cfg, s)) && (await strangers(cfg)).length === SERVICES.length && ownCompose(cfg)
  const away = compose ? otherFolder() : ''
  const docker = compose && !away
  if (native || docker) {
    // what a restart needs is checked before anything stops: a refusal leaves the label and the stack as they were
    tokenFileOk(had.tokenFile, await forwardsNow(cfg, had))
    // as share: natively the ports and the programs first, then saved, then restarted
    if (native) {
      await portsAhead(cfg)
      await fetchBefore(cfg, ['otelcol'])
      sameStill(cfg, text)
    }
    saveConfig(cfg, text, patch)
    if (native) {
      await applyCollector(cfg)
      await up(cfg, { brief: true })
    } else await startStack(cfg, {}, text)
  } else {
    saveConfig(cfg, text, patch)
    // nothing changes at the remote until that start: no line about new series
    // the label goes only with something sent: with nothing sent it waits for the groups share picks
    if (!had.share.length) return console.log(name ? `label ${name} remembered: it goes with the groups share picks` : `label taken off (was ${had.label})`)
    return console.log(`${name ? `label ${name} remembered, as service.instance.id: the next start sends it` : `label taken off (was ${had.label}): the next start sends none`}${awayLine(away)}`)
  }
  console.log(labelChangeLine(name))
}

// Whether the config file says the stores are off, for sample, usage and note, which ask nothing of a
// store then: a file that cannot be read says nothing, and they go on as they would.
function storesOffSaved(cfg) {
  try {
    return storesOff(readSaved(existsSync(cfg.configFile) ? readFileSync(cfg.configFile, 'utf8') : '', cfg.configFile))
  } catch {
    return false
  }
}

// The usage report and note's pure part, loaded only by those two, as the sample's is.
const usageLib = () => import('./lib/grafana-usage.mjs')

// The usage report: read-only questions to the stack's Prometheus and Loki on this command's
// ports; what is asked and printed is in scripts/lib/grafana-usage.mjs.
async function usageCmd(words, flags) {
  const { askUrl, gather, usageArgs, usageQueries, usageReport } = await usageLib()
  if (Object.keys(flags).some(k => flags[k] !== undefined)) stop('usage takes no flags: node scripts/grafana.mjs usage [hours] [session]')
  let args
  let cfg
  try {
    args = usageArgs(words)
    cfg = config()
  } catch (err) {
    stop(err.message)
  }
  if (storesOffSaved(cfg)) stop('usage reads the stores, and they are off: your Grafana Cloud\'s usage dashboard shows it')
  samePorts(cfg)
  for (const s of ['prometheus', 'loki']) {
    if (!(await answers(cfg, s))) stop(`the stack is not running here: ${s} does not answer at 127.0.0.1:${cfg.ports[s]} (node scripts/grafana.mjs start)`)
  }
  const now = Date.now()
  const ask = async q => {
    const store = q.store === 'prometheus' ? 'prometheus' : 'loki'
    let res
    let text
    try {
      // the store on this command's port answers, never one it would send the question on to
      res = await fetch(askUrl(cfg.ports, q, now), { redirect: 'error', signal: AbortSignal.timeout(q.store === 'prometheus' ? 30000 : 60000) })
      text = await res.text()
    } catch (err) {
      stop(`${store} did not answer a question at 127.0.0.1:${cfg.ports[store]}: ${err.cause?.message ?? err.message}`)
    }
    if (!res.ok) stop(`${store} refused a question: HTTP ${res.status} ${text.slice(0, 200).replace(/\s+/g, ' ').trim()}`)
    try {
      return JSON.parse(text).data?.result ?? []
    } catch {
      stop(`${store} at 127.0.0.1:${cfg.ports[store]} did not answer with JSON: is it the stack's ${store}?`)
    }
  }
  const queries = usageQueries(args)
  const answered = await gather(ask, queries, { hours: args.hours, end: BigInt(now) * 1000000n })
  for (const line of usageReport(args, queries, answered)) console.log(line)
}

// A note: one annotation in the stack's Grafana, tagged skyggn, through its visitor with no login
// (an Editor unless SKYGGN_GRAFANA_ANONYMOUS_ROLE says otherwise): no new credential.
async function noteCmd(words, flags) {
  const { noteAnswer, noteBody } = await usageLib()
  const other = Object.keys(flags).filter(k => k !== 'at' && flags[k] !== undefined)
  if (other.length) stop(`--${other[0]} is not for note: node scripts/grafana.mjs note "<words>" [--at <time>]`)
  let body
  let cfg
  try {
    body = noteBody(words, flags.at)
    cfg = config()
  } catch (err) {
    stop(err.message)
  }
  if (storesOffSaved(cfg)) stop('note writes to the local Grafana, and it is off: mark the usage dashboard in your Grafana Cloud instead')
  samePorts(cfg)
  if (!(await answers(cfg, 'grafana'))) stop(`the stack is not running here: grafana does not answer at 127.0.0.1:${cfg.ports.grafana} (node scripts/grafana.mjs start)`)
  let res
  try {
    // posted to this command's Grafana alone, never again to an address it is sent on to
    res = await fetch(`http://127.0.0.1:${cfg.ports.grafana}/api/annotations`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10000),
    })
  } catch (err) {
    stop(`grafana did not take the note: ${err.cause?.message ?? err.message}`)
  }
  const told = noteAnswer(res.status, await res.text(), body.time)
  if (!told.ok) stop(told.line)
  console.log(told.line)
}

// --- the dashboards for a Grafana Cloud stack, pushed with gcx ---

// The cloud commands, loaded only by them: scripts/lib/grafana-cloud.mjs.
const cloudLib = () => import('./lib/grafana-cloud.mjs')

// The committed resources of one folder of the repository, each with its file's name.
const committed = dir => readdirSync(join(ROOT, dir)).filter(f => f.endsWith('.json')).sort()
  .map(f => ({ file: f, resource: JSON.parse(readFileSync(join(ROOT, dir, f), 'utf8')) }))

// `cloud push [<context>]`, `cloud learn <context>` and `cloud files <context>`: each refusal of
// the words and the environment before anything is run or read, then the run, handed what this
// file owns.
async function cloudCmd(words, flags) {
  const given = Object.keys(flags).filter(k => flags[k] !== undefined)
  if (given.length) stop(`--${given[0]} is not for cloud: node scripts/grafana.mjs cloud push [<context>], cloud learn <context> or cloud files <context>, with no flag`)
  const [verb, name, ...more] = words
  if (!['push', 'learn', 'files'].includes(verb)) stop('cloud takes push [<context>], learn <context> or files <context>: node scripts/grafana.mjs help')
  const lib = await cloudLib()
  if (more.length) stop(`unexpected ${more.map(hideSecrets).map(lib.plain).join(' ')} after cloud ${verb} <context>`)
  // push with no word takes gcx's only stack, whose name is checked once gcx has given it
  const refused = (verb === 'push' && name === undefined ? null : lib.contextRefusal(name, verb)) ?? lib.gcxVariableRefusal(process.env, verb)
  if (refused) stop(refused)
  let cfg
  try { cfg = config() } catch (err) { stop(err.message) }
  const io = { ask, askUnseen, stop, Stop, clearStale, SECRET_FS, committed }
  if (verb === 'push') return lib.cloudPush(io, cfg, name)
  return verb === 'learn' ? lib.cloudLearn(io, cfg, name) : lib.cloudFiles(io, cfg, name)
}

// The flags the command's parser takes.
const OPTIONS = {
  settings: { type: 'string' }, yes: { type: 'boolean' }, force: { type: 'boolean' },
  'no-traces': { type: 'boolean' }, details: { type: 'boolean' }, reports: { type: 'boolean' },
  'claude-only': { type: 'boolean' }, 'skyggn-only': { type: 'boolean' },
  docker: { type: 'boolean' }, native: { type: 'boolean' }, keep: { type: 'string' },
  alloy: { type: 'boolean' }, plain: { type: 'boolean' }, local: { type: 'boolean' },
  to: { type: 'string' }, user: { type: 'string' }, 'token-file': { type: 'string' },
  identity: { type: 'string' }, share: { type: 'string' }, machine: { type: 'string' }, gpu: { type: 'string' }, stores: { type: 'string' },
  at: { type: 'string' }, label: { type: 'string' },
  none: { type: 'boolean' }, stdin: { type: 'boolean' }, remove: { type: 'boolean' },
  json: { type: 'boolean' },
}

// The first word the parser takes as a positional: the word after --, else the first that is no
// flag and no value of a flag of OPTIONS that takes one, given without =.
function firstWord(argv) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') return argv[i + 1]
    if (!a.startsWith('-') || a === '-') return a
    if (a.startsWith('--') && !a.includes('=') && OPTIONS[a.slice(2)]?.type === 'string') i += 1
  }
  return undefined
}

// The parser's own words, which repeat a flag it does not know up to its first = (the whole flag where its only = stands
// straight after the two dashes), as it is and as a JSON text: what is never printed is hidden in both, and a password
// that = cuts, its @ gone with the rest, goes with the whole flag. A function puts the hidden text in, since in a plain
// replacement text $& stands for what was found.
function parserSaid(message, argv) {
  let said = message
  for (const a of argv.filter(a => a.startsWith('-') && holdsSecret(a))) {
    const flag = a.includes('=', 3) ? a.slice(0, a.indexOf('=')) : a
    const shown = flag.includes(':') && !holdsSecret(flag) ? '***' : hideSecrets(flag)
    for (const form of [flag, JSON.stringify(flag).slice(1, -1)]) said = said.replaceAll(form, () => shown)
  }
  return said
}

async function main() {
  // parseArgs takes a negative number for another flag, and of two --keep keeps the last in silence
  const argv = process.argv.slice(2)
  // a word shaped like a token after cloud is refused before the parser or any other line can
  // print it: cloud is the first word the parser takes as no flag's (firstWord)
  if (firstWord(argv) === 'cloud') {
    const token = (await cloudLib()).cloudTokenRefusal(argv)
    if (token) stop(token)
  }
  ranAs = ['node scripts/grafana.mjs', ...argv.map(a => shellArg(hideSecrets(a)))].join(' ')
  // a token on the command line is refused before the parser can print any of it
  let tokenAt = '~/.config/skyggn/remote.token'
  try { tokenAt = tokenFileOf(config()) } catch {}
  const early = flagRefusal('', {}, argv, tokenAt, howToken(tokenAt))
  if (early) stop(early)
  // the help, before the parser (which takes --help and -h for options it does not know) and
  // before the config file or anything else is read
  if (helpAsked(argv)) return console.log(HELP)
  // on Windows itself every command but the help refuses: it runs in WSL
  if (windowsRefusal() && argv.length && argv[0] !== 'help') stop(windowsRefusal())
  // a label beginning with one dash would reach the parser as short flags: the label's rule instead
  const dashed = argv[0] === 'label' ? argv.slice(1).find(a => /^-[^-]/.test(a)) : undefined
  if (dashed !== undefined) stop(labelRefusal(dashed, tokenAt, howToken(tokenAt)))
  const keepAt = argv.flatMap((a, i) => (a === '--keep' || a.startsWith('--keep=') ? [i] : []))
  if (keepAt.length > 1) stop('--keep given twice: say it once')
  const after = keepAt.length === 1 && argv[keepAt[0]] === '--keep' ? argv[keepAt[0] + 1] ?? '' : ''
  if (/^-\d/.test(after)) stop(`--keep takes a whole number of days from 1 to 3650, not "${hideSecrets(after)}"`)
  let parsed
  try {
    parsed = parseArgs({ allowPositionals: true, options: OPTIONS })
  } catch (err) {
    // parseArgs's own words for a missing value are long and odd
    if (err.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' && /'--keep\b/.test(err.message)) keepFlag('')
    stop(parserSaid(err.message, argv))
  }
  const [what = 'help', ...rest] = parsed.positionals
  // share takes a list as its word
  if (what === 'share') return shareCmd(rest, parsed.values)
  // usage takes hours and a session, note its words
  if (what === 'usage') return usageCmd(rest, parsed.values)
  if (what === 'note') return noteCmd(rest, parsed.values)
  // doctor and setup check their own flags and words, and read the config file themselves: a config
  // file or a variable that cannot be read is one of doctor's lines, not a stop
  if (what === 'doctor') return (await import('./lib/doctor.mjs')).doctorCmd(rest, parsed.values)
  if (what === 'setup') return (await import('./lib/setup.mjs')).setupCmd(rest, parsed.values)
  // the token and the label check their own flags and words: a word after token is never printed
  if (what === 'token') return tokenCmd(rest, parsed.values)
  if (what === 'label') return labelCmd(rest, parsed.values)
  // cloud takes push, learn or files and a context's name
  if (what === 'cloud') return cloudCmd(rest, parsed.values)
  if (parsed.values.at !== undefined) stop('--at is for note')
  // beside --to or --user a stray word may be the token: it is not printed
  if (rest.length) stop(argv.some(a => /^--(to|user|token-file)(=|$)/.test(a)) ? `unexpected ${rest.length > 1 ? `${rest.length} words` : 'word'} after the command, not shown: a token is never given on the command line` : `unexpected ${rest.map(hideSecrets).join(' ')}`)
  const flags = parsed.values
  if (what === 'help') return console.log(HELP)
  // start runs the stack from this folder's files: never from a copy installed by name, which
  // Claude Code replaces at an update
  if (what === 'start' && insideHere()) stop(INSIDE_INSTALLED)
  if ((flags.docker || flags.native) && what !== 'start') stop('--docker and --native are for start')
  if (flags.keep !== undefined && what !== 'start' && what !== 'up') stop('--keep is for start and up')
  if (flags.json && what !== 'status') stop('--json is for status')
  // an empty --settings names no file: refused, never read as one left out
  if (flags.settings === '') stop('--settings needs a path')
  // the commands that write Claude Code's settings never write a file it does not read: one named
  // by --settings is the person's own choice
  if (['on', 'off', 'start', 'stop'].includes(what) && flags.settings === undefined && configDirRefusal(process.env)) stop(configDirRefusal(process.env))
  if (flags.identity !== undefined && what !== 'start' && what !== 'up') stop('--identity is for start and up: on and off follow what start remembered')
  if (flags.share !== undefined && what === 'start') {
    const { refusal } = parseGroups(flags.share, readContract(ROOT), { tokenFile: tokenAt, how: howToken(tokenAt) })
    if (refusal) stop(refusal)
  }
  const identity = flags.identity === undefined ? undefined : identityFlag(flags.identity)
  if (identity !== undefined && identity !== 'keep' && identity !== 'drop') stop(identity)
  // the machine's figures, the card's and the stores: on or off, for start and up, then remembered
  const turned = {}
  for (const name of ['machine', 'gpu', 'stores']) {
    if (flags[name] === undefined) continue
    if (what !== 'start' && what !== 'up') stop(`--${name} is for start and up`)
    turned[name] = switchFlag(name, flags[name])
    if (turned[name] !== 'on' && turned[name] !== 'off') stop(turned[name])
  }
  let cfg
  let keep
  try {
    const flag = flags.keep === undefined ? undefined : keepFlag(flags.keep)
    cfg = config()
    const refused = flagRefusal(what, flags, argv, tokenFileOf(cfg, flags['token-file']), howToken(tokenFileOf(cfg, flags['token-file'])))
    if (refused) stop(refused)
    if (['start', 'up', 'status'].includes(what)) {
      const { text, saved } = savedKeep(cfg)
      keep = { ...keepDays({ flag, saved }), text, saved }
      cfg.retentionDays = keep.days
    } else if (['stop', 'down', 'reset'].includes(what)) {
      // what is remembered says which collector to stop; a file that cannot be read says nothing
      let saved = {}
      try { saved = readSaved(existsSync(cfg.configFile) ? readFileSync(cfg.configFile, 'utf8') : '', cfg.configFile) } catch {}
      keep = { saved }
    }
    // what the stores get of identity: the flag, then what start remembered; on and off read the
    // file too, and a file that cannot be read holds identity back
    if (!keep && (what === 'on' || what === 'off')) {
      try { keep = { saved: readSaved(existsSync(cfg.configFile) ? readFileSync(cfg.configFile, 'utf8') : '', cfg.configFile) } } catch { keep = { saved: {} } }
      cfg.identity = keep.saved.identity
      // with the stores off, on writes no Grafana address and takes out the one it wrote
      cfg.stores = storesOff(keep.saved) ? 'off' : undefined
      keep = undefined
    }
    if (keep) cfg.identity = identity ?? keep.saved.identity
    if (keep) {
      cfg.machine = turned.machine ?? keep.saved.machine
      cfg.gpu = turned.gpu ?? keep.saved.gpu
    }
    if (keep) {
      cfg.had = { collector: keep.saved.collector, forward: keep.saved.forward, ...(storesOff(keep.saved) ? { stores: 'off' } : {}) }
      cfg.savedWay = keep.saved.way
      // before what is wanted is judged: a service on file gives its line whatever the flags
      if (what === 'start' || what === 'up') intelBeside(cfg, { docker: flags.docker })
      keep.want = what === 'start' || what === 'up' ? wanted(flags, keep.saved, cfg, { platform: process.platform, arch: process.arch, what, translated: translatedHere() }) : cfg.had
      if (what !== 'start') {
        useCollector(cfg, keep.want)
      }
    }
  } catch (err) {
    stop(err.message)
  }
  const settingsPath = flags.settings || cfg.settings
  // the settings file up's last lines look in, for a Grafana address of the person's
  cfg.settingsPath = settingsPath
  switch (what) {
    case 'start': return start(cfg, flags, settingsPath, keep)
    case 'stop': return stopCmd(cfg, flags, settingsPath)
    case 'up': {
      localLine(flags, keep.want)
      await up(cfg)
      await applyGpu(cfg)
      // remembered once the stack is up with it: an up that refuses changes nothing
      let text = keep.text
      if (keep.from === 'flag') {
        text = saveConfig(cfg, text, { keepDays: keep.days })
        console.log(keepLine(cfg))
      }
      text = saveConfig(cfg, text, collectorPatch(keep.want))
      text = saveConfig(cfg, text, { way: 'native' })
      text = saveConfig(cfg, text, figuresPatch(cfg))
      saveConfig(cfg, text, identityPatch(cfg))
      queueLeft(cfg, keep.saved, false)
      // up changes no settings: the source's account switch follows at the next on or start
      if (identity !== undefined) {
        const file = settingsTarget(settingsPath)
        const settings = existsSync(file) ? readFileSync(file, 'utf8') : ''
        if (accountOutOfStep(settings, beforeText(cfg, file, settings), cfg.ports.otlpHttp, identityOf(cfg))) {
          console.log(`${accountName} in ${file} follows the choice at the next on or start: ${onCommand(flags)}`)
        }
      }
      return
    }
    case 'down': return down(cfg)
    case 'status': return status(cfg, settingsPath, { json: Boolean(flags.json) })
    case 'on':
    case 'off': return toggle(cfg, what, flags, settingsPath)
    case 'sample': return sample(cfg)
    case 'reset': return reset(cfg, flags.yes)
    default: stop(`no command "${hideSecrets(what)}": node scripts/grafana.mjs help`)
  }
}

// One line for an error that ends main, and for a throw outside every promise or a rejection nobody
// handles once the handler is installed (the top of this file): `ending` and `uncaught` in
// lib/download.mjs, whose head says what the handler does not cover. During a download, the
// download's own could-not-fetch line, and its .part removed.
// A reader that has left (| head) is no error: printing stops, and what is under way is finished
// (a collector switched and its choice not saved would leave the config file wrong). Any other error
// of stdout is thrown outside every promise, so it ends as above.
let readerGone = false
process.stdout.on('error', err => {
  if (err.code !== 'EPIPE' && !readerGone) throw err
  readerGone = true
  console.log = () => {}
})

main().catch(ending)
