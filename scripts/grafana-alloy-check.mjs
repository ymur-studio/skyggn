#!/usr/bin/env node
// Proves Alloy in the collector's place, and forwarding a copy to a remote, on the real programs.
// No model: what goes in is the sample session, shaped ticks posted as Claude Code and skyggn post
// their records, and for the groups a real claude behind a fake model. It starts a stack of its own
// (offset 13000 unless SKYGGN_GRAFANA_OFFSET says otherwise) with `up --alloy`, in a throwaway folder
// that holds its data, its config file, its settings file and a made-up token, two stand-ins for a
// remote of its own and a tee in front of the stack's door, each bound from the start on a loopback
// port between 39100 and 39199 and held, the stand-ins taking a copy only with that token. Every
// proof line names the claude build it ran (SKYGGN_CLAUDE, else the PATH's) and ends with the
// seconds since the proof before it. Then:
// - Alloy runs from the cache with its usage report off, its HTTP server on loopback, and no
//   connection that leaves the machine; `status` names it;
// - the sample session fills every panel of every dashboard that must have data, every target
//   answering with no error;
// - `start --to --share <every group>` forwards: the stores and the remote each get every shaped tick
//   once, no request to the remote holds two points alike and its sums are what was sent, and the
//   token is in no printed line, no file the command wrote, and not in Alloy's arguments,
//   environment or log;
// - identity (user.*, organization.*, enduser.*, in any case, and names such as user_email) is held
//   back at the door: no store holds it by name, no span whose link carries it is stored, Prometheus
//   keeps no exemplar, and the remote never gets it, nor an exemplar or a link; two counters that
//   differ only by an identity key are one series in Prometheus, the two added together and rising,
//   and one point a request at the remote, adding up to what was sent; with start --identity keep
//   the stores get it (the pair as two series) and the remote still does not; start --identity drop
//   holds it back again, and says that what the stores took meanwhile stays;
// - this machine's label (label desk): every record of each signal and source the remote gets
//   carries it as service.instance.id, the machine's figures too, and no store holds it once each
//   holds what was sent under it; with none set the remote gets no such key, not even a sender's
//   own; ticks queued under one label go with it once the remote is back, and those after a change
//   with the new;
// - the groups: with every group on and identity kept in the stores, one real claude behind a fake
//   model (its prompts and tool details logged), opened in a folder whose name holds a marked word,
//   with an agent, a workflow, a background shell, an edit and a failing agent named with it, and one
//   more started as the Desktop app starts it, both sending through the tee, which keeps each request
//   whole; planted through the tee beside them (plants: a record of every group, so the plants alone
//   are fed to every list): an MCP tool's decision and result, an AskUserQuestion result, an
//   api_request with the API's ids, a prompt and a reply with their message ids, an agent and a
//   task of skyggn's with the agent ids, token points, a request and a span whose model is named by a
//   cloud resource name, a commit count, a cost point with a skill's, the MCP's and an agent's names,
//   a lines of code point, an MCP connection, the machine's node_load1 and a graphics card's point,
//   records with an exemplar, a link, a trace state, a schema_url, an event name, a resource's
//   entity refs and dropped count, a scope's dropped count, a log's flags, dropped count and observed
//   time apart from its time, a span's flags, parent and dropped counts, points that become alike
//   on the way, the same under two names of Claude Code's family and two outside it (FAMILY), and a request
//   holding a nameless resource beside one of the family. Before any of it is sent, the contract
//   must take each name of the family, or the run ends there on the groups' own line. Presence
//   first: every planted field, id and name is in the capture (captureLacks); every record and key
//   of the capture that every group carries, and each field it lets go as captured, reached the
//   remote, each record the list carries that the capture lacks, each key every group holds back
//   that the capture never held, and each record held only with an exemplar or a link said as
//   unproven on the build that ran; spans, a log's trace id, the AskUserQuestion result and the
//   agent ids reached it; the stores hold the marked word, the prompt text, the tool details and a
//   model's cloud resource name whole. Then, the capture sent again through the door after each
//   share: for none, tools,agents,requests,sessions,usage (typed in that order, label desk) and
//   every group, the remote got every record and key of the capture its list carries and nothing
//   else, field by field; no identity key, id of the API's, message id, marked word, prompt text,
//   tool detail, span or log trace id without prompts, agent id without agents, counter of Claude
//   Code's without sessions, masked name whole without names, model's cloud resource name whole or
//   account's digits of one, or what the rebuilt resource leaves behind (a resource's entity refs
//   and dropped count); the mark skyggn.share on every resource of
//   every signal, the list in the contract's order; the stores none of the mark, each first shown
//   to answer for a key of its shape posted to the door. share usage is refused with the need's line
//   and the collector keeps running. Claude Code's family reached the remote as claude-code, key
//   for key as claude-code's own; the names outside it, held by the local Prometheus first, did not;
//   the guard request was answered 200; the local stores kept the name as sent; and the session
//   started as the Desktop app starts it named itself by the family on a build that does (with
//   SKYGGN_WANT_ENTRY_PROOF=1 a build that does not fails). Without tmux or claude the groups'
//   proof is left out, the lists and the branches are fed the plants alone, and the check ends
//   skipped, naming it;
// - none: after share none a shaped tick reaches the stores, the rendered folder holds
//   grafana/alloy/local.alloy alone, Alloy's /metrics answers and names no exporter to a remote,
//   and the remote is sent no request at all;
// - one group a branch: one Alloy running a branch for each of ten lists side by side, each to its
//   own path of the stand-in, fed the capture once: each branch got what its list carries and
//   nothing else; names: tools,names got the MCP tool's whole name, tools got mcp. Then one made-up
//   request posted 50 times, a fresh time each, whose cost points become one point a session under
//   usage,sessions: that list's branch got each sum as one value every time, the sum of its addends
//   on the counter grid, while the same branch with the grid cut out, beside it, got more than one;
// - the lists the check runs are its own literals, held to the contract and parseGroups before use;
//   a proof that starts after an earlier one failed first puts the label, the list and the remote
//   back as it needs them, or says in one line that it was not judged;
// - a change of list: what was queued under every group while the remote was away stays when the
//   list becomes usage,sessions (share says how much, and that share <every group> sends it), none
//   of it leaves under the new list, and each goes once when every group is sent again;
// - two remotes: what waits for the first while forwarding moves to the second never reaches the
//   second, and reaches the first once forwarding to it is started again;
// - the remote gone while ticks come, Alloy stopped and started again meanwhile, then back: each
//   tick reaches the remote once, and the stores too;
// - the remote holding the connection with no answer: `down` takes under 15 s, kills nothing, and
//   what was held reaches the remote once after `up`;
// - every POST is answered 200 throughout, the tee's included;
// - a token the remote refuses is seen in `status`;
// - `down`, then `reset --yes`: nothing is left listening on the stack's ports;
// - Alloy alone (`start --stores off`, its config and settings files new, as a second machine starts
//   it, sending tools,agents,requests,sessions,usage with label desk): one program runs, the cache's
//   Alloy, from <data>/conf-alloy/alone.alloy, with profiling and the support bundle off; no store
//   port listens, the data folder holds no store's, and neither its file nor its environment names a
//   store, the machine's figures off with machine not shared; every socket is on loopback, every
//   profiling page answers as a path that does not exist, the support bundle is refused; status
//   --json is the alone shape, and the queue the one --to has for the same address, user and list
//   (as Alloy had it with the stores on); the plants, the extras and a tick carrying identity
//   reach the stand-in as the list carries them, with no identity key or value, no marked word and
//   nothing of a group not shared, the mark and the label on every resource; the token is in no
//   printed line, no file of the run but its own, not in Alloy's arguments, environment or any
//   page of its own; and stop leaves nothing running or listening.
// `--alone` runs these last proofs alone, with no stack and no claude: only Alloy need be in the cache.
// What it reads of Alloy's processes it reads through the readers of scripts/lib/proc-read.mjs, Linux's
// or a Mac's, by ps and lsof (SKYGGN_CHECK_READERS=macos picks the Mac's on Linux, with the stand-ins
// SKYGGN_CHECK_PS and SKYGGN_CHECK_LSOF name). What a read does not hold counts only once the same read showed what is
// surely there: Alloy's run argument, a variable the command sets, the door's listening port, this
// process in a scan; and a port is free by the command's own free(), first shown to call a running one
// taken. The whole run is bounded: past 13 minutes it fails (20 on a Mac), never skips, at the proof it
// was at. The stack
// is stopped and the folder deleted whatever happens, and a stack program the command left running
// is killed and named. It never downloads: without the stack's binaries and Alloy in the cache it
// shows as skipped. What it found goes to .ci/grafana-alloy.json, or to the folder given as its
// argument (with --alone, grafana-alloy-alone.json there, so it never stands in for the whole
// check's); on a failure, the stack's logs beside it. Each proof there holds `ms`, the time since
// the proof before it (the first's since the check began), and `afterMs` the time after the last.
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer as createHttp, request } from 'node:http'
import { arch, hostname, platform, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { WORKER, asked } from './lib/agents.mjs'
import { verdict } from './lib/background.mjs'
import { bashInBackground, sse } from './lib/fake-model.mjs'
import { ALONE_FILE, ALONE_FLAGS, ARN, FAMILY, FIVE_LITERAL, FORWARD_COMPONENT, GRID, GRIDLESS, LISTS_LITERAL, MARK_KEYS, STORES_PRESENCE, alikeIn, basic, boundLine, branchesText, branchesWrong, captureLacks, capturedBodies, deliveryWrong, doorWrong, entryNamesIn, extras, familyJudged, familyNamesWrong, gridJudged, gridPoints, gridRequest, gridSums, gridSwing, guardExtras, interrupted, keysByMark, labelPartsWrong, labelsByMark, labelTick, labelWrong, leftOut, listJudged, listenOn, literalsWrong, logSaid, marksOf, noneWrong, notJudgedLine, notLanded, outsideAsked, outsideSockets, pairWrong, partsWrong, PROFILE_PATHS, SUPPORT_PATH, aloneCapture, aloneRunWrong, aloneStopsJudged, heldIn, identityValuesAt, loopbackWrong, plantedArrived, plants, readsWrong, recordsIn, recordsMissing, replayOf, replayWrong, shapedIdentityTick, shapedPairWrong, shapedSignals, shapedTick, skipWhy, stackState, startPlan, storesMarkWrong, storesPresenceTick, strays, sumsOf, sumsWrong, teeRecord, unprovenOf, wordAt, sampleVars } from './lib/grafana-alloy-check.mjs'
import { loadBoards } from './lib/dashboard-files.mjs'
import { ASKS_AT_ONCE, MACHINE_MEMORY, MUST_HAVE_DATA, POLL_MS, forwardBatchMs, identityWrong, inOrder, lokiNames, machineSystem, machineWrong, systemFigures, panelsWrong, proofClock, promNames, rowsOf, settingsFor, sumOf, tempoNames, timed, tookSaid, answersAlone, targetsOf, triedSince, unfilled } from './lib/grafana-check.mjs'
import { demoPayloads } from './lib/grafana-demo.mjs'
import { ALLOY_CONF, ALLOY_TEMPLATES, FORWARD_BASE, IDENTITY_KEYS, NATIVE_ON, SERVICES, alloyOf, build, runsNatively, versionsOf, commands, config, groupsOf, identityIn, labelOf, listRefusal, listText, listWords, parseGroups, queueDir, readContract } from './lib/grafana.mjs'
import { expected } from './lib/grafana-model.mjs'
import { decode, signalOf } from './lib/otlp.mjs'
import { hasArg, procReader } from './lib/proc-read.mjs'
import { freeRead } from './lib/process.mjs'
import { CLAUDE, startSession, toolsMissing } from './lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// --alone: the proofs of Alloy alone and no other; any other argument is the folder for the record
const ALONE_ONLY = process.argv.slice(2).includes('--alone')
const OUT = process.argv.slice(2).find(a => a !== '--alone') || join(ROOT, '.ci')
const RECORD = ALONE_ONLY ? 'grafana-alloy-alone.json' : 'grafana-alloy.json'
const COMMAND = join(ROOT, 'scripts/grafana.mjs')
mkdirSync(OUT, { recursive: true })
const wait = ms => new Promise(done => setTimeout(done, ms))
// the end must not wait on the event loop: a Ctrl-C ends the run inside a command
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// Alloy's build in the cache, as the command unpacks it on this system.
const ALLOY = alloyOf()
const ALLOY_BASE_PORT = 12345
// where the collector's log is kept when the check fails: Alloy's once it is shown to run
const ALLOY_LOG = join(OUT, 'grafana-alloy.otelcol.log')
// The whole run's bound: past it the check fails at the proof it was at, never skips. A Mac's reads run a
// child each, and its disk syncs are slower.
const BOUND_MS = (platform() === 'darwin' ? 20 : 13) * 60_000
const began = Date.now()
// the proof the run is at, for the bound's line
let at = 'the start'

// The stack's own environment: the person's variables would point it at their own stack, their
// own settings and config file, so only the cache is taken from them.
const offset = process.env.SKYGGN_GRAFANA_OFFSET || '13000'
// the run says the build names itself by its entry point (2.1.334 and later): the real session's
// proof must then count, or the groups fail
const WANT_ENTRY_PROOF = process.env.SKYGGN_WANT_ENTRY_PROOF === '1'
const cache = config(process.env).cache
// Alloy as the command hands it to spawn, and as ps on a Mac prints it (none where the stack does not run)
const ALLOY_AT = ALLOY ? join(cache, ALLOY.id, ALLOY.bin) : ''
// What the check reads of processes, this system's way (or a Mac's, with SKYGGN_CHECK_READERS=macos)
const reader = procReader()
// A port is free by the command's own rule, a Mac's where the Mac's readers are used; a bind the system
// refuses ends the run, as a read that failed, never taken or free
const freeHere = port => freeRead(port, { platform: reader.system === 'macos' ? 'darwin' : process.platform }).catch(err => finish({ status: 'failed', why: `${at}: ${err.message}` }))
let work = ''
const env = () => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SKYGGN_GRAFANA_'))),
  SKYGGN_GRAFANA_OFFSET: offset,
  SKYGGN_GRAFANA_CACHE: cache,
  SKYGGN_GRAFANA_DATA: join(work, 'data'),
  SKYGGN_GRAFANA_CONFIG: join(work, 'grafana.json'),
  SKYGGN_GRAFANA_SETTINGS: join(work, 'settings.json'),
})
const cfg = config({ SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_CACHE: cache })
const alloyPort = ALLOY_BASE_PORT + Number(offset)
const GRAFANA = `http://127.0.0.1:${cfg.ports.grafana}`
const OTLP = `http://127.0.0.1:${cfg.ports.otlpHttp}`
// the claude build the proofs ran, as it says of itself
let ENGINE_VERSION = 'not asked'

// Everything the command printed, so the token can be looked for in it.
let printed = ''
let finishing = false
// The tear-down's reset runs in a process group of its own (apart), so a stop sent to this check's group
// never cuts it short.
let apart = false
function command(...args) {
  const r = spawnSync('node', [COMMAND, ...args], { env: env(), encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'], detached: apart })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  printed += `$ grafana.mjs ${args.join(' ')}\n${out}`
  // a Ctrl-C reaches the command first: its end is the check's
  if (interrupted(r) && !finishing) finish({ status: 'failed', why: `interrupted during ${args.join(' ')}` })
  return { code: r.status, out, stdout: r.stdout ?? '', last: (out.trim() || r.error?.message || `exited ${r.status}`).split('\n').at(-1) }
}
// share, as the person types it
const shareTo = (...args) => command('share', ...args)

// --- the remotes, and the tee in front of the door ---

// The token every stand-in wants, as its Authorization header.
let want = ''
// A stand-in for a remote. Its port is bound once, at the start, and held to the end, so nothing
// can take it meanwhile. `mode`: 'ok' takes what comes; 'gone' drops every connection at once, as
// a remote that is away; 'hold' takes the request and never answers, as a remote that hangs.
// What it took (answered 200) is in `got`, by signal, as marks (MARK_KEYS); in `bodies` each request
// decoded, with its protobuf bytes (`raw`) for the field walk and the branch it came for (`branch`:
// the list of the single-group run's path /g/<list>, nogrid <list> for the grid's guard branch at
// /nogrid/<list>, '' for the remote's own path); in `requests` how many it answered, whatever the
// answer; in `tried` when each connection it dropped while away came.
function standIn() {
  const st = { server: undefined, port: 0, mode: 'ok', got: { logs: [], metrics: [], traces: [] }, keys: [], bodies: [], answers: {}, held: [], requests: 0, tried: [] }
  st.server = createHttp((req, res) => {
    if (st.mode === 'gone') return req.socket.destroy()
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      if (st.mode === 'gone') return req.socket.destroy()
      if (st.mode === 'hold') return st.held.push(res)
      // every request it answered, whatever the answer: none's proof counts them all
      st.requests++
      const answer = code => { st.answers[code] = (st.answers[code] ?? 0) + 1; res.writeHead(code, { 'content-type': 'text/plain' }).end(code === 200 ? '' : `HTTP ${code}`) }
      if (req.headers.authorization !== want) return answer(401)
      const m = /^\/otlp(?:\/(g|nogrid)\/([a-z,]+))?\/v1\/(logs|metrics|traces)$/.exec(req.url ?? '')
      if (req.method !== 'POST' || !m) return answer(404)
      try {
        let body = Buffer.concat(chunks)
        if (req.headers['content-encoding'] === 'gzip') body = gunzipSync(body)
        const json = String(req.headers['content-type']).includes('json')
        const signal = m[3]
        // the single-group run's branches are judged apart: their marks are not the remote's
        if (!m[1]) {
          st.got[signal].push(...marksOf(signal, body, json, MARK_KEYS[signal]))
          st.keys.push(...keysByMark(signal, body, json, MARK_KEYS[signal]))
        }
        // a branch by its list; the grid's guard branch as nogrid <list>
        const branch = !m[1] ? '' : m[1] === 'g' ? m[2] : `${GRIDLESS.path} ${m[2]}`
        st.bodies.push({ signal, branch, at: Date.now(), decoded: decode(signal, body, json), raw: json ? undefined : body })
      } catch {
        return answer(400)
      }
      answer(200)
    })
  })
  st.server.on('connection', socket => {
    if (st.mode !== 'gone') return
    st.tried.push(Date.now())
    socket.destroy()
  })
  return st
}
// A command holds this process still, and the stand-ins with it: what Alloy sent to one meanwhile
// is seen only once the command is back. So the loop turns before a stand-in's mode changes after
// a command, and such a request meets the mode it was sent under, not the next one
// (modeAfterCommand, in the lib, names any place that forgets).
const turn = () => wait(200)
function setMode(st, mode) {
  st.mode = mode
  if (mode === 'gone') st.server.closeAllConnections()
  if (mode !== 'hold') {
    for (const res of st.held) res.socket?.destroy()
    st.held = []
  }
}
const remote = standIn()
const second = standIn()
const marksAt = (st, run) => Object.fromEntries(Object.entries(st.got).map(([k, v]) => [k, v.filter(m => m.startsWith(`${run}-`))]))
const remoteMarks = run => marksAt(remote, run)
const address = st => `http://127.0.0.1:${st.port}/otlp`
// what the remote got on its own path since `from` (an index into its bodies)
const sinceAt = from => remote.bodies.slice(from).filter(b => !b.branch)

// The tee: the sessions and the planted records are sent to it, and it hands each request to the
// door as it came, answering with the door's answer. While `on`, it keeps each request whole
// (teeRecord): what the lists are fed again after each share.
const tee = { server: undefined, port: 0, on: false, captured: [], answers: {} }
tee.server = createHttp((req, res) => {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', () => {
    const kept = teeRecord(req, Buffer.concat(chunks))
    if (tee.on && signalOf(kept.path)) tee.captured.push(kept)
    const out = request(`${OTLP}${kept.path}`, { method: req.method, agent: false, headers: kept.headers, timeout: 15000 }, back => {
      const parts = []
      back.on('data', c => parts.push(c))
      back.on('end', () => {
        tee.answers[back.statusCode] = (tee.answers[back.statusCode] ?? 0) + 1
        res.writeHead(back.statusCode, { 'content-type': back.headers['content-type'] ?? 'application/x-protobuf' }).end(Buffer.concat(parts))
      })
    })
    out.on('timeout', () => out.destroy(new Error('no answer')))
    out.on('error', err => {
      tee.answers[err.code ?? err.message] = (tee.answers[err.code ?? err.message] ?? 0) + 1
      if (!res.headersSent) res.writeHead(502).end()
    })
    out.end(kept.body)
  })
})

// --- the end, whatever happens ---

// Every collector pid the check saw, so one the command left running can be found at the end.
const seenPids = new Map()
// The stack's pid files as they are now, beside every collector pid seen.
function pidsNow() {
  const run = join(work, 'data', 'run')
  const out = [...seenPids.entries()].map(([pid, name]) => ({ pid, name }))
  if (existsSync(run)) {
    for (const f of readdirSync(run).filter(x => x.endsWith('.pid'))) {
      const pid = Number(readFileSync(join(run, f), 'utf8').trim())
      if (pid) out.push({ pid, name: f.slice(0, -4) })
    }
  }
  return out
}
// The stack's logs beside the result, so a failure can be read. Hands back where Alloy's is, or ''.
function keepLogs() {
  const run = join(work, 'data', 'run')
  if (!work || !existsSync(run)) return existsSync(ALLOY_LOG) ? ALLOY_LOG : ''
  for (const log of readdirSync(run).filter(f => f.endsWith('.log'))) copyFileSync(join(run, log), join(OUT, `grafana-alloy.${log}`))
  return existsSync(ALLOY_LOG) ? ALLOY_LOG : ''
}
// Stops what the check started; hands back each program the command left running, killed here.
function cleanUp(failed) {
  for (const st of [remote, second]) {
    setMode(st, 'gone')
    if (st.port) st.server.close()
  }
  if (tee.port) { tee.server.closeAllConnections(); tee.server.close() }
  if (!work) return []
  if (failed) keepLogs()
  const before = pidsNow()
  apart = true
  if (existsSync(join(work, 'data'))) command('reset', '--yes')
  apart = false
  const left = strays(before.filter(p => reader.alive(p.pid)).map(p => ({ ...p, program: reader.program(p.pid), alloy: reader.runs(p.pid, ALLOY_AT) })), reader.within(cache))
  for (const p of left) {
    try { process.kill(p.pid, 'SIGKILL') } catch {}
    const deadline = Date.now() + 5000
    while (Date.now() < deadline && reader.alive(p.pid)) sleep(100)
  }
  rmSync(work, { recursive: true, force: true })
  work = ''
  return left.map(p => `${p.alloy ? 'alloy' : p.name} (pid ${p.pid})`)
}
// what each proof found, by its name, with the ms it took since the proof before it
const proofs = {}
const clock = proofClock(proofs, began)
// what the lists carry that the capture did not hold: said, never passed
const unproven = []
// whether the collector was shown to be Alloy, so its log can be called Alloy's
const isAlloy = () => proofs['alloy runs']?.status === 'passed'
function finish(r) {
  if (finishing) return
  finishing = true
  result = r
  const killed = cleanUp(r.status === 'failed')
  if (killed.length) {
    const said = `killed ${killed.join(', ')}, which the command left running`
    r = { ...r, status: 'failed', why: r.status === 'failed' ? `${r.why}; ${said}` : said }
  }
  if (r.status === 'failed' && existsSync(ALLOY_LOG)) r = { ...r, why: `${r.why}${logSaid(ALLOY_LOG, isAlloy())}` }
  // the proofs' ms and afterMs, the time since the last proof, add up to the run that seconds rounds
  r = { ...timed({ ...r, claude: ENGINE_VERSION }, { began, done: Date.now(), clock }), ...(unproven.length ? { unproven } : {}) }
  writeFileSync(join(OUT, RECORD), JSON.stringify(r, null, 2))
  console.log(`grafana alloy check${ALONE_ONLY ? ' --alone' : ''}: ${r.status}${r.why ? `: ${r.why}` : ''} (claude ${ENGINE_VERSION}, ${r.seconds} s)`)
  process.exit(r.status === 'failed' ? 1 : 0)
}
let result
process.on('uncaughtException', err => finish({ status: 'failed', why: `the check itself broke: ${String(err?.message ?? err)}` }))
process.on('unhandledRejection', err => finish({ status: 'failed', why: `the check itself broke: ${String(err?.message ?? err)}` }))
// a stop of every kind tears the stack down: a Ctrl-C, and the TERM or HUP a run in lanes or a closed
// terminal sends
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => finish({ status: 'failed', why: 'interrupted' }))
// finish ends the process
const end = finish
// The bound: past it the run fails at the proof it was at, whatever it waits on.
setTimeout(() => finish({ status: 'failed', why: boundLine(BOUND_MS / 60_000, at), proofs }), BOUND_MS)

if (!runsNatively(process)) end({ status: 'skipped', why: `the stack runs on ${NATIVE_ON} only, not ${platform()} ${arch()}` })
// alone needs Alloy and nothing else of the cache
const absent = [...(ALONE_ONLY ? [] : versionsOf()), ALLOY].filter(v => !existsSync(join(cache, v.id, v.bin)))
if (absent.length) end({ status: 'skipped', why: skipWhy(absent.map(v => v.id), cache, offset) })
// the groups' session runs a real claude in tmux: without either that proof alone is left out (the
// lists are then fed the planted records alone), and the check ends skipped, never passed, naming it
// --alone runs no session, and asks no claude
const noClaude = ALONE_ONLY ? '' : toolsMissing()
if (!ALONE_ONLY) ENGINE_VERSION = noClaude ? 'none: no claude to ask' : String(spawnSync(CLAUDE, ['--version'], { encoding: 'utf8', timeout: 30000 }).stdout ?? '').trim().split(/\s+/)[0] || 'of unknown version'

// --- asking the stores and Grafana ---

async function getJson(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) })
  return res.json()
}
const since = () => Math.floor((Date.now() - 7200000) / 1000)
const lokiRange = (query, limit = '5000') => getJson(`http://127.0.0.1:${cfg.ports.loki}/loki/api/v1/query_range?${new URLSearchParams({ query, start: `${since()}000000000`, end: `${Math.floor(Date.now() / 1000) + 60}000000000`, limit })}`)
const promQuery = query => getJson(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/query?${new URLSearchParams({ query })}`)
const tempoSearch = (q, limit = '1000') => getJson(`http://127.0.0.1:${cfg.ports.tempo}/api/search?${new URLSearchParams({ q, start: String(since()), end: String(Math.floor(Date.now() / 1000) + 60), limit, spss: '10' })}`)
// the marks of a run's shaped ticks in Loki, one per task record
async function lokiMarks(run) {
  const body = await lokiRange(`{service_name="skyggn"} | task_id=~"${run}-.*"`)
  return (body.data?.result ?? []).flatMap(s => s.values.map(() => s.stream.task_id))
}
// the marks of a run's shaped ticks in Prometheus, one per series (model tick)
async function promMarks(run) {
  const body = await promQuery(`last_over_time({__name__=~"claude_code_token_usage.*", session_id=~"${run}-.*", model="tick"}[2h])`)
  return (body.data?.result ?? []).map(r => r.metric.session_id)
}
// the marks of a run's shaped ticks in Tempo, one per interaction span found
async function tempoMarks(run) {
  const body = await tempoSearch(`{ span.session.id =~ "${run}-.*" && name = "claude_code.interaction" }`)
  return (body.traces ?? []).flatMap(t => (t.spanSet?.spans ?? t.spanSets?.[0]?.spans ?? []).map(s => s.attributes?.find(a => a.key === 'session.id')?.value?.stringValue ?? ''))
}
// Every name each store holds that is identity: Prometheus's label names, the keys of Loki's
// streams over every service, Tempo's tag names, over the last two hours.
async function identityNow() {
  const end = Math.floor(Date.now() / 1000) + 60
  const [prom, loki, tempo] = await Promise.all([
    getJson(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/labels?${new URLSearchParams({ start: String(since()), end: String(end) })}`).then(promNames),
    lokiRange('{service_name=~".+"}').then(lokiNames),
    getJson(`http://127.0.0.1:${cfg.ports.tempo}/api/v2/search/tags?${new URLSearchParams({ start: String(since()), end: String(end) })}`).then(tempoNames),
  ].map(p => p.catch(() => [])))
  return identityIn({ prometheus: prom, loki, tempo })
}
// the identity keys the remote got with a run's marks
const remoteIdentity = run => [...new Set(remote.keys.filter(k => k.mark.startsWith(`${run}-`)).flatMap(k => k.keys).filter(k => IDENTITY_KEYS.test(k)))]
// Shaped ticks carrying identity, 300 ms apart; the first and the last carry the run's pair too, its
// round 0 and 1.
async function identityTicks(run, count) {
  const marks = []
  const t0 = Date.now()
  for (let i = 0; i < count; i++) {
    if (i) await wait(300)
    const mark = `${run}-${i}`
    marks.push(mark)
    const pair = i === 0 ? { run, round: 0, since: t0 } : i === count - 1 ? { run, round: 1, since: t0 } : undefined
    await Promise.all(Object.entries(shapedIdentityTick(mark, Date.now(), pair)).map(([path, body]) => post(path, body)))
  }
  return marks
}
// What Prometheus holds of a run's pair: every sample of each series over the last two hours.
async function pairSeries(run) {
  return (await promQuery(`{__name__=~"claude_code_token_usage.*", session_id="${run}-pair"}[2h]`)).data?.result ?? []
}
// The pair as `identity` wants it in Prometheus, asked until it is or the time is up: '' or why not.
const pairHeld = (run, identity) => until(async () => pairWrong(await pairSeries(run).catch(() => []), identity), 60000)
// What the remote got since `from`: no request with two points alike, and the run's pair added up
// to what was sent.
function remotePairWrong(from, run) {
  const bodies = sinceAt(from)
  const alike = alikeIn(bodies)
  if (alike.length) return `a request to the remote held two points alike: ${alike.slice(0, 4).join('; ')}`
  return shapedPairWrong('at the remote', bodies, run)
}

async function localMarks(run) {
  const [logs, metrics, traces] = await Promise.all([lokiMarks(run), promMarks(run), tempoMarks(run)].map(p => p.catch(() => [])))
  return { logs, metrics, traces }
}

// Asks until `wrong()` says nothing or the time is up, `every` ms apart; hands back the last answer.
// A proof of each mark once is judged at the first answer with none missing: a copy that comes
// after that answer is not seen.
async function until(wrong, ms, every = POLL_MS) {
  const deadline = Date.now() + ms
  for (;;) {
    const w = await wrong()
    if (!w || Date.now() > deadline) return w
    await wait(every)
  }
}

// Every POST of the check, by its answer. Each on a connection of its own: one kept from before
// Alloy was started again would fail for the client's sake, not the collector's. Hands back the
// answer: the status as text, or the error's code. `base` is the door, or the tee in front of it;
// `raw` sends bytes as they were kept ({ headers, body }) instead of JSON.
const posts = {}
function post(path, body, { base = OTLP, raw } = {}) {
  return new Promise(done => {
    const count = status => { posts[status] = (posts[status] ?? 0) + 1; done(status) }
    const headers = raw ? raw.headers : { 'content-type': 'application/json' }
    const req = request(`${base}${path}`, { method: 'POST', agent: false, headers, timeout: 10000 }, res => {
      res.resume()
      res.on('end', () => count(String(res.statusCode)))
    })
    req.on('timeout', () => req.destroy(new Error('no answer')))
    req.on('error', err => count(err.code ?? err.message))
    req.end(raw ? raw.body : JSON.stringify(body))
  })
}
// Shaped ticks, records the contract lists: each a token point, a task and an interaction span,
// `every` ms apart; the last is answered when this hands back its marks. `lastTick` is when the last
// one was sent.
let lastTick = 0
async function ticks(run, from, count, every = 500) {
  const marks = []
  for (let i = from; i < from + count; i++) {
    if (i > from) await wait(every)
    const mark = `${run}-${i}`
    marks.push(mark)
    lastTick = Date.now()
    await Promise.all(Object.entries(shapedTick(mark, lastTick)).map(([path, body]) => post(path, body)))
  }
  return marks
}
// A remote that is away, tried by Alloy with every tick sent until now: a connection dropped since the
// last tick, and the forward batch's timeout (grafana/alloy/forward.base.alloy) and one poll's time
// passed since it, so what came last has been handed to the queue. Asked until 5.5 s after the last
// tick at most; its answer is not judged, the proof judges what reached the remote.
const FORWARD_BATCH_MS = forwardBatchMs(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8'))
const triedAway = st => until(async () => triedSince(st.tried, lastTick, Date.now(), FORWARD_BATCH_MS + POLL_MS), lastTick + 5500 - Date.now())
// The capture fed to the door again as it was kept, one request at a time: [what was posted, the
// answers].
async function replay(captured) {
  const sent = replayOf(captured)
  const answers = []
  for (const r of sent) answers.push(await post(r.path, undefined, { raw: r }))
  return { sent, answers }
}

// The collector's process, as the command recorded it.
function collectorPid() {
  const pid = Number(readFileSync(join(work, 'data', 'run', 'otelcol.pid'), 'utf8').trim())
  if (pid) seenPids.set(pid, 'otelcol')
  return pid
}
// The queue Alloy had with the stores on, sending tools,agents,requests,sessions,usage to the stand-in
// as the user: Alloy alone, sending the same to the same, must name it too.
let fiveQueue = ''
// Alloy's own /metrics as text, '' when it does not answer.
const alloyMetrics = () => fetch(`http://127.0.0.1:${alloyPort}/metrics`, { signal: AbortSignal.timeout(5000) }).then(r => r.text(), () => '')

// --- the run ---

// a proof left out: said, kept in the result, and the check then ends skipped, never passed
const skip = (name, why) => {
  const ms = clock.record(name, { status: 'skipped', why: `${name} left out: ${why}` })
  console.log(`skipped ${name}: ${why} (claude ${ENGINE_VERSION})${tookSaid(ms)}`)
}
// a proof that could not start from the state it needs after an earlier one failed: one line, never
// passed, never a second fault
const notJudged = (name, why) => {
  const ms = clock.record(name, { status: 'skipped', why: `${name} ${why}` })
  console.log(`not judged ${name}: ${why} (claude ${ENGINE_VERSION})${tookSaid(ms)}`)
}
// every line names the claude build the run saw, and ends with the time since the proof before it
const prove = (name, status, why) => {
  const ms = clock.record(name, { status, why })
  // a failure says where the collector's log is, as it was then
  const log = status === 'failed' ? keepLogs() : ''
  console.log(`${status.padEnd(7)} ${name}: ${why.split('\n')[0]} (claude ${ENGINE_VERSION})${logSaid(log, isAlloy())}${tookSaid(ms)}`)
}

// Both stand-ins' ports and the tee's are bound now and held to the end.
for (let p = 39100; p < 39200 && !tee.port; p++) {
  const server = !remote.port ? remote.server : !second.port ? second.server : tee.server
  if (!(await listenOn(server, p))) continue
  if (!remote.port) remote.port = p
  else if (!second.port) second.port = p
  else tee.port = p
}
if (!tee.port) end({ status: 'failed', why: 'no three free loopback ports between 39100 and 39199 for the stand-in remotes and the tee' })
const TEE = `http://127.0.0.1:${tee.port}`
setMode(remote, 'gone')
setMode(second, 'gone')
work = mkdtempSync(join(tmpdir(), 'skyggn-grafana-alloy-check-'))
const contract = readContract(ROOT)
const EVERY = groupsOf(contract).map(g => g.name)
// a made-up token in a file of mode 600 that ends with a line break, the user beside it
const token = `alloy-check-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`
const user = '424242'
const tokenFile = join(work, 'remote.token')
writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 })
chmodSync(tokenFile, 0o600)
const to = address(remote)
// The word planted in a person's and an agent's words: the folder the session is opened in, a
// prompt, a task's description, an agent's label, a workflow's name, a report, the API's error text,
// a tool's parameters. No group sends it.
const WORD = 'ZQMARKWORD'
// --alone: the lists held to the contract, then Alloy alone's proofs, and the end
if (ALONE_ONLY) {
  const off = literalsWrong(contract, EVERY, [FIVE_LITERAL])
  if (off) end({ status: 'failed', why: `the check's lists are not the contract's: ${off}`, proofs })
  await aloneProofs()
  finish(leftOut(verdict(proofs)))
}

at = 'up --alloy'
const up = command('up', '--alloy')
if (up.code !== 0) end({ status: 'failed', why: `up --alloy did not bring the stack up: ${up.last}` })
console.log(`stack up at offset ${offset}: Grafana ${GRAFANA}; claude ${ENGINE_VERSION}`)

// Alloy, from the cache, as told.
at = 'alloy runs'
{
  const pid = collectorPid()
  const args = reader.command(pid)
  const want = ['--disable-reporting', `--server.http.listen-addr=127.0.0.1:${alloyPort}`, '--stability.level=public-preview', '--feature.component-shutdown-deadline=5s']
  const status = command('status')
  const row = status.out.split('\n').find(l => /^alloy\s/.test(l)) ?? ''
  const ready = await fetch(`http://127.0.0.1:${alloyPort}/-/ready`, { signal: AbortSignal.timeout(3000) }).then(r => r.ok, () => false)
  const held = reader.sockets(pid)
  const unread = held.why || doorWrong(held.sockets, cfg.ports.otlpHttp)
  const outside = outsideSockets(held.sockets)
  if (!reader.runs(pid, ALLOY_AT)) prove('alloy runs', 'failed', `the collector runs ${reader.program(pid) || 'nothing'}, not ${ALLOY_AT}`)
  else if (want.some(w => !hasArg(args, w))) prove('alloy runs', 'failed', `Alloy was started without ${want.filter(w => !hasArg(args, w)).join(', ')}: ${args}`)
  else if (!/^alloy\s+up\b/.test(row)) prove('alloy runs', 'failed', `status does not read alloy up: ${row || status.last}`)
  else if (!ready) prove('alloy runs', 'failed', `Alloy's own server does not answer on 127.0.0.1:${alloyPort}`)
  else if (unread) prove('alloy runs', 'failed', `Alloy's sockets could not be read: ${unread}`)
  else if (outside.length) prove('alloy runs', 'failed', `Alloy holds connections that leave the machine: ${outside.join(', ')}`)
  else prove('alloy runs', 'passed', `the collector is ${ALLOY.id} from the cache, started with ${want.join(' ')}; status reads "${row.replace(/\s+/g, ' ').trim()}", its own server answers on 127.0.0.1:${alloyPort}, and it holds no connection that leaves the machine`)
}

// The sample session, through the collector, on every dashboard: through Alloy only when the
// proof above showed the collector is Alloy.
at = 'dashboards'
{
  const through = proofs['alloy runs'].status === 'passed' ? 'Alloy' : 'the collector (not shown to be Alloy)'
  const payloads = demoPayloads({ now: Date.now() })
  const session = JSON.stringify(payloads).match(/"session\.id","value":\{"stringValue":"([^"]+)"/)?.[1] ?? ''
  for (const [kind, path] of [['metrics', '/v1/metrics'], ['traces', '/v1/traces'], ['logs', '/v1/logs']]) for (const body of payloads[kind] ?? []) await post(path, body)
  // one target of a dashboard, as Grafana is asked for it over the dashboard's own range
  const askTarget = async (dashboard, { id, panel, target }) => {
    // a variable still left is named, and the target is not sent
    const left = unfilled(target)
    if (left.length) return { id, panel, refId: target.refId, error: '', unfilled: left, rows: 0, sum: 0 }
    const res = await fetch(`${GRAFANA}/api/ds/query`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ from: dashboard.spec.timeSettings?.from ?? 'now-6h', to: dashboard.spec.timeSettings?.to ?? 'now', queries: [{ intervalMs: 60000, maxDataPoints: 500, ...target }] }),
    }).catch(err => ({ ok: false, status: String(err.message), json: async () => ({}) }))
    const body = await res.json().catch(() => ({}))
    const r = body.results?.[target.refId]
    return { id, panel, refId: target.refId, error: !res.ok ? r?.error || body.message || `HTTP ${res.status}` : r?.error || '', rows: rowsOf(r), sum: sumOf(r), alone: answersAlone(target.expr ?? target.query) }
  }
  const pass = async () => {
    const wrong = []
    let count = 0
    for (const dashboard of loadBoards(ROOT)) {
      // every query of every panel the layout places, the sample shown and each store resolved,
      // ASKS_AT_ONCE at a time, the answers in the targets' order
      const answers = await inOrder(targetsOf(dashboard, session, sampleVars(session)), ASKS_AT_ONCE, t => askTarget(dashboard, t))
      count += answers.length
      wrong.push(...panelsWrong(dashboard.name, answers))
    }
    return { wrong, count }
  }
  let last = { wrong: ['not asked'], count: 0 }
  await until(async () => { last = await pass(); return last.wrong.join('; ') }, 120000)
  const filled = Object.values(MUST_HAVE_DATA).reduce((n, l) => n + l.length, 0)
  const named = Object.values(MUST_HAVE_DATA).flat().reduce((n, [, , refs = []]) => n + refs.length, 0)
  if (!session) prove('dashboards', 'failed', 'the sample session names no session.id')
  else if (last.wrong.length) prove('dashboards', 'failed', last.wrong.join('; '))
  else prove('dashboards', 'passed', `the sample session went through ${through}: all ${last.count} targets of the dashboards answered with no error, and the ${named} targets of the ${filled} panels that must show a session have rows (those with a zero branch a figure above 0)`)
}

// The machine's own figures, read by Alloy's unix exporter: in Prometheus under job="machine", and no
// label of theirs names the host, by its key or by this machine's own name as a value.
at = 'machine'
{
  let series = []
  const wrong = await until(async () => {
    try {
      series = (await getJson(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/series?${new URLSearchParams({ 'match[]': '{job="machine"}', start: String(since()) })}`))?.data ?? []
    } catch (err) {
      return `Prometheus did not answer: ${err.message}`
    }
    return machineWrong(series, hostname(), { system: machineSystem(platform()), collector: 'alloy', marked: systemFigures(contract) })
  }, 60000)
  if (wrong) prove('machine', 'failed', wrong)
  else prove('machine', 'passed', `Prometheus holds ${series.length} series of the machine's own figures through Alloy (${[...new Set(series.map(x => x.__name__))].sort().join(', ')}), none naming the host by a label or by its name`)
}

// Forwarding to the stand-in, with a token in a file of mode 600 that ends with a line break, every
// group sent.
// the lists the check runs, as its own literals: the contract and parseGroups must hand back the same,
// or the model and the rendering would meet on a wrong list and agree
{
  const off = literalsWrong(contract, EVERY, [...LISTS_LITERAL, FIVE_LITERAL])
  if (off) end({ status: 'failed', why: `the check's lists are not the contract's: ${off}`, proofs })
}
// Claude Code's family, before any record is sent: a name of it the contract does not take is the
// groups' own fault, said first, and the run ends there (every later proof would only miss its records)
{
  const off = familyNamesWrong(contract)
  if (off) {
    prove('groups', 'failed', off)
    end({ status: 'failed', why: off, proofs })
  }
}
want = basic(user, token)
setMode(remote, 'ok')
const forwardTo = st => command('start', '--to', address(st), '--user', user, '--token-file', tokenFile, '--share', listText(EVERY), '--yes')
// The state a proof starts from, as the saved config file says it (stackState).
const stateNow = () => stackState((() => { try { return JSON.parse(readFileSync(join(work, 'grafana.json'), 'utf8')) } catch { return {} } })())
// Puts the stack into the state the proof `name` needs (`need`: startPlan's) once an earlier proof
// failed and may have left it otherwise, the stand-in taking again. '' when it may judge; else the
// line it ends on: its own failure when no proof failed before it, or not judged.
async function readyFor(name, need) {
  const earlier = Object.entries(proofs).filter(([, p]) => p.status === 'failed').map(([n]) => n)
  if (remote.mode !== 'ok') { await turn(); setMode(remote, 'ok') }
  const plan = startPlan(need, stateNow(), { earlier })
  if (plan.wrong) { prove(name, 'failed', plan.wrong); return 'failed' }
  for (const c of plan.commands) {
    const r = c[0] === 'to' ? forwardTo(remote) : command(...c)
    if (r.code !== 0) break
  }
  if (plan.commands.length) await turn()
  if (startPlan(need, stateNow()).wrong) { notJudged(name, notJudgedLine(earlier, stateNow(), need)); return 'not judged' }
  return ''
}
at = 'forwarding'
const start = forwardTo(remote)
if (start.code !== 0) end({ status: 'failed', why: `start --to did not forward: ${start.last}` })
{
  const from = remote.bodies.length
  const marks = await ticks('both', 0, 10)
  const wrong = await until(async () => [deliveryWrong('the remote', marks, remoteMarks('both')), deliveryWrong('the stores', marks, await localMarks('both'))].filter(Boolean).join('; '), 90000)
  const status = command('status')
  // no request with two points alike, and the ticks' points (value 1 each) add up to what was sent
  const alike = alikeIn(sinceAt(from))
  const sums = sumsWrong('at the remote', { 'claude_code.token.usage': marks.length }, sumsOf(sinceAt(from), r => r.name === 'claude_code.token.usage' && r.attributes.model === 'tick' && String(r.attributes['session.id']).startsWith('both-')))
  if (wrong) prove('forwarding', 'failed', wrong)
  else if (alike.length) prove('forwarding', 'failed', `a request to the remote held two points alike: ${alike.slice(0, 4).join('; ')}`)
  else if (sums) prove('forwarding', 'failed', sums)
  else if (!status.out.includes(to) || !status.out.includes(user)) prove('forwarding', 'failed', `status does not name the address ${to} and the user ${user}: ${status.out.trim().split('\n').join(' / ')}`)
  else prove('forwarding', 'passed', `start --to --share ${listText(EVERY)} forwards a copy: 10 shaped ticks reached the stores and the remote, each task, point and span once, no request holding two points alike and their sum what was sent, with the token from a file ending in a line break; status names ${to} as ${user}`)
}

// Identity at the door: held back from the stores and from the remote; with --identity keep the
// stores get it and the remote still does not; --identity drop holds it back again.
at = 'identity'
{
  const fromWho = remote.bodies.length
  const marks = await identityTicks('who', 4)
  const arrived = await until(async () => [deliveryWrong('the remote', marks, remoteMarks('who')), deliveryWrong('the stores', marks, await localMarks('who'))].filter(Boolean).join('; '), 90000)
  const heldBack = identityWrong(await identityNow(), 'none')
  const sentOn = remoteIdentity('who')
  // the pair, made one counter by the door: one series in Prometheus, the two added together, rising;
  // and at the remote one point a request, adding up to what was sent
  const pairOne = await pairHeld('who', 'drop')
  const pairOn = remotePairWrong(fromWho, 'who')
  const keep = command('start', '--identity', 'keep', '--yes')
  const fromKept = remote.bodies.length
  const kept = keep.code === 0 ? await identityTicks('kept', 4) : []
  const keptArrived = keep.code === 0 ? await until(async () => [deliveryWrong('the remote', kept, remoteMarks('kept')), deliveryWrong('the stores', kept, await localMarks('kept'))].filter(Boolean).join('; '), 90000) : ''
  const keptIn = keep.code === 0 ? await until(async () => identityWrong(await identityNow(), 'some'), 60000) : ''
  const keptOn = remoteIdentity('kept')
  // with identity kept the stores get the pair's two series; the remote's path still makes them one
  const pairTwo = keep.code === 0 ? await pairHeld('kept', 'keep') : ''
  const pairKeptOn = keep.code === 0 ? remotePairWrong(fromKept, 'kept') : ''
  const drop = keep.code === 0 ? command('start', '--identity', 'drop', '--yes') : keep
  const said = drop.out.split('\n').find(l => l.startsWith('identity is held back from now on')) ?? ''
  // Prometheus, as the stack runs it, keeps no exemplar: the ticks' exemplars, kept or not, are nowhere
  const exemplarQuery = '{__name__=~"claude_code_token_usage.*", session_id=~"(who|kept)-.*-x"}'
  const exemplars = await getJson(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/query_exemplars?${new URLSearchParams({ query: exemplarQuery, start: String(since()), end: String(Math.floor(Date.now() / 1000) + 60) })}`).catch(err => ({ error: String(err.message) }))
  const exemplarsKept = exemplars.status !== 'success' ? `Prometheus did not answer for exemplars: ${JSON.stringify(exemplars).slice(0, 200)}` : (exemplars.data ?? []).length ? `Prometheus keeps exemplars: ${JSON.stringify(exemplars.data).slice(0, 200)}` : ''
  const exemplarSeries = await promQuery(`count(last_over_time(${exemplarQuery}[2h]))`).then(b => Number(b.data?.result?.[0]?.value?.[1] ?? 0)).catch(() => 0)
  if (arrived) prove('identity', 'failed', arrived)
  else if (heldBack) prove('identity', 'failed', `with identity held back, ${heldBack}`)
  else if (sentOn.length) prove('identity', 'failed', `the remote got ${sentOn.join(', ')}`)
  else if (pairOne) prove('identity', 'failed', `with identity held back, ${pairOne}`)
  else if (pairOn) prove('identity', 'failed', `with identity held back, ${pairOn}`)
  else if (keep.code !== 0) prove('identity', 'failed', `start --identity keep failed: ${keep.last}`)
  else if (keptArrived) prove('identity', 'failed', keptArrived)
  else if (keptIn) prove('identity', 'failed', keptIn)
  else if (keptOn.length) prove('identity', 'failed', `with identity kept in the stores, the remote got ${keptOn.join(', ')}`)
  else if (pairTwo) prove('identity', 'failed', pairTwo)
  else if (pairKeptOn) prove('identity', 'failed', `with identity kept in the stores, ${pairKeptOn}`)
  else if (drop.code !== 0) prove('identity', 'failed', `start --identity drop failed: ${drop.last}`)
  else if (!said) prove('identity', 'failed', `start --identity drop did not say that what the stores took stays: ${drop.out.trim().split('\n').join(' / ')}`)
  else if (exemplarsKept) prove('identity', 'failed', exemplarsKept)
  else if (!exemplarSeries) prove('identity', 'failed', 'the points that carried an exemplar never reached Prometheus: whether it keeps exemplars was not asked')
  else prove('identity', 'passed', `4 shaped ticks carrying identity on every part (user.*, organization.*, another case, an underscore name, enduser.*), each with a point whose exemplar and a span whose link carried it too, reached the stores and the remote with none of it, and no store holds any by name (the sample's user.id included); a pair of token points that differ only by an identity key, sent twice, is one series in Prometheus, the two added together and rising, and the remote got one point of it a request adding up to what was sent; Prometheus kept no exemplar; with --identity keep the stores held it, the pair as two series, and the remote still got none, the pair made one; --identity drop said "${said}"`)
}

// The token only in its file.
at = 'the token'
{
  const pid = collectorPid()
  const args = reader.command(pid)
  const environment = reader.environment(pid)
  const unread = readsWrong(args, environment)
  const places = {
    'a printed line': printed,
    'the config file': existsSync(join(work, 'grafana.json')) ? readFileSync(join(work, 'grafana.json'), 'utf8') : '',
    "Alloy's arguments": args,
    "Alloy's environment": environment.text,
  }
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []))
  // the stores' data and the queue's files hold what was sent, not settings
  const kept = f => !/^\/data\/(prometheus|loki|tempo|grafana)\//.test(f.slice(work.length)) && !/\/exporter_[^/]*$/.test(f) && statSync(f).size < 4e6
  for (const file of walk(join(work, 'data')).filter(kept)) places[file.slice(work.length + 1)] = readFileSync(file, 'latin1')
  const b64 = Buffer.from(`${user}:${token}`).toString('base64')
  const found = Object.entries(places).filter(([, text]) => text.includes(token) || text.includes(b64)).map(([where]) => where)
  if (unread) prove('the token', 'failed', unread)
  else if (found.length) prove('the token', 'failed', `the token is in ${found.join(', ')}`)
  else prove('the token', 'passed', `the token is in none of ${Object.keys(places).length} places: every printed line, the config file, Alloy's arguments and environment, and every file under the data folder but the stores' and the queue's`)
}

// --- this machine's label at the remote ---

// The label: on every record the remote gets, every signal and source; never in the stores; none
// when none is set, even a sender's own; and a change keeps what waits.
at = 'the label'
{
  const KEY = labelOf(contract).key
  const storePids = () => ['prometheus', 'loki', 'tempo', 'grafana'].map(s => { try { return Number(readFileSync(join(work, 'data', 'run', `${s}.pid`), 'utf8').trim()) } catch { return 0 } })
  const sendLabeled = async (run, count, instance) => {
    const marks = []
    for (let i = 0; i < count; i++) {
      if (i) await wait(300)
      const mark = `${run}-${i}`
      marks.push(mark)
      await Promise.all(Object.entries(labelTick(mark, Date.now(), instance)).map(([path, body]) => post(path, body)))
    }
    return marks
  }
  // what reached the remote since `from` once every mark of `marks` has, in each signal `signals` names
  const arrivedSince = (from, marks, signals) => until(async () => {
    const got = labelsByMark(sinceAt(from), KEY)
    const records = recordsIn(sinceAt(from))
    const missing = marks.filter(m => !(m in got))
    const quiet = signals.filter(sig => !records.some(r => r.signal === sig && (marks.includes(r.attributes['session.id']) || marks.includes(r.attributes.task_id))))
    return missing.length || quiet.length ? `the remote did not get ${[...missing, ...quiet].join(', ')}` : ''
  }, 60000)
  const stores = async () => {
    const prom = q => promQuery(q).then(b => (b.data?.result ?? []).length, () => -1)
    const [series, info, loki, tempo] = await Promise.all([
      prom('count(last_over_time({instance=~"desk.*"}[2h]))'),
      prom('count(last_over_time(target_info{instance=~"desk.*"}[2h]))'),
      lokiRange('{service_name=~".+"} | service_instance_id=~"desk.*"', '10').then(b => (b.data?.result ?? []).length, () => -1),
      tempoSearch('{ resource.service.instance.id =~ "desk.*" }', '10').then(b => (b.traces ?? []).length, () => -1),
    ])
    const held = [['Prometheus series', series], ['Prometheus target_info', info], ['Loki', loki], ['Tempo', tempo]].filter(([, n]) => n !== 0)
    return held.length ? `the stores answer for the label: ${held.map(([w, n]) => `${w} ${n < 0 ? 'did not answer' : n}`).join(', ')}` : ''
  }
  // the records sent under the label, in each store by their marks (session.id, task_id): the stores
  // are asked about the label once they hold these, never while they hold nothing yet
  const landed = async labt => {
    const n = p => p.catch(() => -1)
    const loki = query => n(lokiRange(query, '100').then(b => (b.data?.result ?? []).reduce((k, s) => k + (s.values?.length ?? 0), 0)))
    const [prom, events, tasks, spans] = await Promise.all([
      n(promQuery('last_over_time({__name__=~"claude_code_token_usage.*", session_id=~"lab-.*"}[2h])').then(b => (b.data?.result ?? []).length)),
      loki('{service_name="claude-code"} | session_id=~"lab-.*"'),
      loki('{service_name="skyggn"} | task_id=~"lab-.*"'),
      n(tempoSearch('{ span.session.id =~ "lab-.*" }', '10').then(b => (b.traces ?? []).length)),
    ])
    return [notLanded({ 'Prometheus lab-* tokens': prom, 'Loki lab-* events': events, 'Loki lab-* tasks': tasks, 'Tempo lab-* spans': spans }), deliveryWrong('the stores', labt, await localMarks('labt'))].filter(Boolean).join('; ')
  }
  let wrong = ''
  let sent = []
  const before = storePids()
  // every group, label desk: the collector alone restarts
  const set = command('label', 'desk')
  if (set.code !== 0) wrong = `label desk failed: ${set.last}`
  if (!wrong && JSON.stringify(storePids()) !== JSON.stringify(before)) wrong = 'label desk restarted a store'
  if (!wrong) {
    const from = remote.bodies.length
    sent = [...await sendLabeled('lab', 3), ...await ticks('labt', 0, 3)]
    // the machine's figures, scraped every 30 s: wait for its memory figure after the label, this system's
    // name of it under Alloy (node_memory_total_bytes on a Mac)
    const memory = MACHINE_MEMORY[machineSystem(platform())].alloy
    const came = await until(async () => [await arrivedSince(from, sent.filter(m => m.startsWith('lab-')), ['metrics', 'logs', 'traces']), deliveryWrong('the remote', sent.filter(m => m.startsWith('labt-')), marksAt(remote, 'labt')),
      recordsIn(sinceAt(from)).some(r => r.service === 'machine' && r.name === memory) ? '' : `no ${memory} of the machine's yet`].filter(Boolean).join('; '), 90000)
    await wait(3000)
    wrong = came || labelWrong(sinceAt(from), KEY, 'desk', { signals: ['metrics', 'logs', 'traces'], services: ['claude-code', 'skyggn', 'machine'] })
    if (wrong) wrong = `at every group with label desk: ${wrong}`
  }
  // none set: a sender's own service.instance.id is not kept, and nothing is added
  if (!wrong) {
    const off = command('label', '--none')
    if (off.code !== 0) wrong = `label --none failed: ${off.last}`
    else {
      await wait(1500)
      const from = remote.bodies.length
      const marks = await sendLabeled('labnone', 3, 'example-host')
      wrong = await arrivedSince(from, marks, ['metrics', 'logs', 'traces'])
      await wait(3000)
      wrong = wrong || labelWrong(sinceAt(from), KEY, undefined, { signals: ['metrics', 'logs', 'traces'], services: ['claude-code', 'skyggn'] })
      if (wrong) wrong = `with no label and a sender's own ${KEY}: ${wrong}`
    }
  }
  // a change of label while ticks wait for a remote that is away: each goes once, with the label it was sent under
  let partsSaid = ''
  if (!wrong) {
    const desk = command('label', 'desk')
    if (desk.code !== 0) wrong = `label desk failed: ${desk.last}`
    else {
      await turn()
      setMode(remote, 'gone')
      const first = await ticks('labq', 0, 4)
      // Alloy has tried the remote and holds what came
      await triedAway(remote)
      const pids = storePids()
      const change = command('label', 'desk-2')
      const then = change.code === 0 ? await ticks('labq', 4, 4) : []
      await turn()
      setMode(remote, 'ok')
      if (change.code !== 0) wrong = `label desk-2 failed: ${change.last}`
      else if (/stays in|nothing waits/.test(change.out)) wrong = `label desk-2 spoke of a queue left behind: ${change.out.trim().split('\n').join(' / ')}`
      else if (JSON.stringify(storePids()) !== JSON.stringify(pids)) wrong = 'label desk-2 restarted a store'
      else {
        wrong = await until(async () => deliveryWrong('the remote', [...first, ...then], remoteMarks('labq')), 120000)
        const byMark = labelsByMark(remote.bodies.filter(b => !b.branch), KEY)
        wrong = wrong || labelPartsWrong([['desk', first], ['desk-2', then]], byMark)
        partsSaid = wrong ? '' : '4 ticks queued under desk while the remote was away went with desk, the 4 after label desk-2 with desk-2, each once'
      }
    }
  }
  // and off again, for the proofs after this one
  const last = command('label', '--none')
  if (!wrong && last.code !== 0) wrong = `label --none failed: ${last.last}`
  if (!wrong) {
    await wait(1500)
    const from = remote.bodies.length
    const marks = await ticks('labx', 0, 2)
    wrong = await until(async () => deliveryWrong('the remote', marks, marksAt(remote, 'labx')), 60000)
    const ofRun = b => recordsIn([b]).some(r => [r.attributes['session.id'], r.attributes.task_id].some(v => String(v ?? '').startsWith('labx-')))
    wrong = wrong || labelWrong(sinceAt(from).filter(ofRun), KEY, undefined)
    if (wrong) wrong = `after label --none: ${wrong}`
  }
  // the stores asked about the label last, once each holds what was sent under desk: the steps above
  // do not wait on the stores meanwhile
  if (!wrong) wrong = await until(() => landed(sent.filter(m => m.startsWith('labt-'))), 90000)
  if (!wrong) wrong = await stores()
  if (wrong) prove('the label', 'failed', wrong)
  else prove('the label', 'passed', `label desk restarted alloy alone: with every group sent every record the remote got carried ${KEY} = desk (Claude Code's metrics, events and spans, skyggn's task, the shaped ticks and the machine's figures), and once the stores held what was sent under it, none answered for it (Prometheus's series and target_info, Loki's service_instance_id, Tempo's resource attribute); with none set, records carrying a sender's own ${KEY} reached the remote without it; ${partsSaid}, and label desk-2 said nothing of a queue left behind; after label --none the remote got no ${KEY}`)
}

// --- the groups, on a real claude, through the tee ---

const wantEvery = expected(contract, EVERY)
// what the check posted through the tee beside the sessions, each [what, answer]
let plantAnswers = []
// the capture: each request the tee kept, and the same read as the stand-in reads one
let captured = []
let capturedB = []
// whether Alloy's /metrics named the remote's exporter while it forwarded: presence for none
let forwardSeen = false
// the session's settings: the stack's export through the tee, prompts and tool details logged
const teeSettings = () => {
  const s = settingsFor(tee.port)
  Object.assign(s.env, { OTEL_LOG_USER_PROMPTS: '1', OTEL_LOG_TOOL_DETAILS: '1' })
  return s
}

// One session of a real claude, a fake model behind it, opened in a folder named with the word, its
// export and skyggn's records (reports on) sent through the tee: an agent, a workflow, a background
// shell, an edit of a file it read, and a failing agent. Hands back its session id, or throws why not.
async function groupsSession() {
  const folder = join(work, `${WORD}-groups`)
  mkdirSync(folder, { recursive: true })
  const notes = join(folder, 'notes.txt')
  writeFileSync(notes, 'one line\n')
  const steps = {
    agent: { type: 'tool_use', id: 'toolu_g_agent', name: 'Agent', input: { description: `${WORD} worker`, prompt: `${WORKER} work`, subagent_type: 'general-purpose', run_in_background: true } },
    workflow: { type: 'tool_use', id: 'toolu_g_wf', name: 'Workflow', input: { script: `export const meta = { name: '${WORD}-flow', description: 'one worker' }\nawait agent('${WORKER} one read the notes', { label: '${WORD} labeled' })` } },
    shell: bashInBackground('toolu_g_shell', 'sleep 1; echo groups-shell', `${WORD} shell`),
    edit: { type: 'tool_use', id: 'toolu_g_read', name: 'Read', input: { file_path: notes } },
    fail: { type: 'tool_use', id: 'toolu_g_fail', name: 'Agent', input: { description: `${WORD} failing`, prompt: `${WORKER} fail`, subagent_type: 'general-purpose', run_in_background: true } },
  }
  const state = { current: '', launched: {}, reported: {}, failed: 0, shellEnded: false, editing: false, edited: false, tries: {} }
  const answer = (req, body, res) => {
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) return res.writeHead(503).end('{}')
    const parsed = JSON.parse(body)
    const text = JSON.stringify(parsed.messages ?? [])
    if (JSON.stringify(parsed.system ?? '').includes('cc_is_subagent=true')) {
      if (JSON.stringify(parsed.messages?.at(-1) ?? '').includes('Describe your most recent action')) return sse(res, [{ type: 'text', text: 'working' }], 'end_turn')
      const { who, answers } = asked(parsed.messages, state.tries)
      if (who === 'fail') {
        state.failed++
        return res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `refused for ${WORD}` } }))
      }
      if (answers === 0) return sse(res, [{ type: 'tool_use', id: `toolu_g_${who}_bash`, name: 'Bash', input: { command: `echo ${who}`, description: `${who} bash` } }], 'tool_use')
      state.reported[who] = true
      return sse(res, [{ type: 'text', text: `report from ${who}: ${WORD} in the notes` }], 'end_turn')
    }
    if (!(parsed.tools ?? []).some(x => x.name === 'Bash')) return sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
    if (new RegExp(`<task-notification>(?:(?!</task-notification>).)*${WORD} shell`).test(text)) state.shellEnded = true
    // the edit: Read first, then Edit once the read's result is in, then done once the edit's is
    if (state.launched.edit && !state.editing && text.includes('"tool_use_id":"toolu_g_read"')) {
      state.editing = true
      return sse(res, [{ type: 'tool_use', id: 'toolu_g_edit', name: 'Edit', input: { file_path: notes, old_string: 'one line', new_string: `one line, ${WORD}` } }], 'tool_use')
    }
    if (state.editing && text.includes('"tool_use_id":"toolu_g_edit"')) state.edited = true
    const step = state.current
    if (step && !state.launched[step] && text.includes(`${WORD} ${step} go`)) {
      state.launched[step] = true
      return sse(res, [steps[step]], 'tool_use')
    }
    sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  }
  const s = await startSession(ROOT, answer, ['--permission-mode', 'default', '--allowedTools', 'Bash,Agent,Workflow,Read,Edit'], teeSettings(), { cwd: folder })
  try {
    const run = async (step, done, ms) => {
      state.current = step
      await s.type(`${WORD} ${step} go`)
      const deadline = Date.now() + ms
      while (!done()) {
        if (Date.now() > deadline) throw new Error(`the ${step} step did not end in ${ms / 1000} s: ${JSON.stringify(state)}`)
        await wait(300)
      }
    }
    await run('agent', () => state.reported.work, 60000)
    await run('workflow', () => state.reported.one, 60000)
    await run('shell', () => state.shellEnded, 30000)
    await run('edit', () => state.edited, 30000)
    await run('fail', () => state.failed >= 1, 60000)
    // skyggn's poller sends within a few seconds, the engine every one or two; then /exit flushes
    await wait(8000)
    await s.type('/exit')
    await s.until(screen => /Pane is dead/.test(screen), 20000, 'claude to exit').catch(() => {})
  } finally {
    s.close()
  }
  const body = await lokiRange(`{service_name="skyggn", event_name="session"} | project="${WORD}-groups"`, '10')
  const session = body.data?.result?.[0]?.stream?.session_id
  if (!session) throw new Error(`Loki holds no session record of the project ${WORD}-groups`)
  return session
}

// One session of a real claude started as the Desktop app starts it (CLAUDE_CODE_ENTRYPOINT=
// claude-desktop; 2.1.334 then names its export claude-code-desktop, 2.1.318 still claude-code),
// through the tee: one prompt, the fake model's ok, then /exit. Hands back its session id, the names
// its records were stored under (entryNamesIn) and the build's version, or throws why not.
async function entrySession() {
  const folder = join(work, `${WORD}-entry`)
  mkdirSync(folder, { recursive: true })
  let answered = false
  const answer = (req, body, res) => {
    if (!req.url.startsWith('/v1/messages') || req.url.includes('count_tokens')) return res.writeHead(503).end('{}')
    if ((JSON.parse(body).tools ?? []).some(x => x.name === 'Bash')) answered = true
    sse(res, [{ type: 'text', text: 'ok' }], 'end_turn')
  }
  const s = await startSession(ROOT, answer, ['--permission-mode', 'default'], teeSettings(), { cwd: folder, env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  try {
    await s.type(`${WORD} entry go`)
    const deadline = Date.now() + 30000
    while (!answered) {
      if (Date.now() > deadline) throw new Error('the fake model was not asked in 30 s')
      await wait(300)
    }
    // the engine sends every one or two seconds; then /exit flushes
    await wait(8000)
    await s.type('/exit')
    await s.until(screen => /Pane is dead/.test(screen), 20000, 'claude to exit').catch(() => {})
  } finally {
    s.close()
  }
  const id = (await lokiRange(`{service_name="skyggn", event_name="session"} | project="${WORD}-entry"`, '1000')).data?.result?.[0]?.stream?.session_id
  if (!id) throw new Error(`Loki holds no session record of the project ${WORD}-entry`)
  // Loki refuses a selector of negative matchers alone: every name, skyggn's left out after
  const names = await until(async () => (entryNamesIn(await lokiRange(`{service_name=~".+"} | session_id="${id}"`, '1000')).length ? '' : 'not yet'), 30000)
    .then(async () => entryNamesIn(await lokiRange(`{service_name=~".+"} | session_id="${id}"`, '1000')))
  return { id, names, version: ENGINE_VERSION }
}

// Whether a store holds anything for a query, asked until it does or the time is up: '' or why not.
const promHolds = (query, ms = 30000) => until(async () => {
  const b = await promQuery(`count(last_over_time(${query}[2h]))`).catch(() => ({}))
  return Number(b.data?.result?.[0]?.value?.[1] ?? 0) > 0 ? '' : 'none'
}, ms)
const lokiHolds = (query, ms = 30000) => until(async () => {
  const b = await lokiRange(query, '10').catch(() => ({}))
  return (b.data?.result ?? []).length ? '' : 'none'
}, ms)
const tempoHolds = (q, ms = 30000) => until(async () => {
  const b = await tempoSearch(q, '10').catch(() => ({}))
  return (b.traces ?? []).length ? '' : 'none'
}, ms)

// What the stores hold of a session's words: each place the word should be, and whether it is.
async function wordsKept(session) {
  const ask = async query => ((await lokiRange(query, '2000')).data?.result ?? []).map(r => r.stream)
  const sky = await ask(`{service_name="skyggn"} | session_id="${session}"`)
  const engine = await ask(`{service_name="claude-code"} | session_id="${session}"`)
  const has = (rows, key, name) => rows.some(r => (!name || r.event_name === name) && String(r[key] ?? '').includes(WORD))
  return {
    project: has(sky, 'project'), 'task.name': has(sky, 'task_name'), 'agent.name': has(sky, 'agent_name'), 'workflow.name': has(sky, 'workflow_name'), found: has(sky, 'found'),
    error: has(engine, 'error', 'api_error'), prompt: has(engine, 'prompt', 'user_prompt'), tool_parameters: has(engine, 'tool_parameters'),
  }
}

// What the stores answer for a resource key (the mark's, or the check's own STORES_PRESENCE): how
// many target_info series, streams or traces hold it (-1: no answer). Prometheus keeps a resource
// key on target_info alone (grafana/conf/prometheus.yml promotes none of these), so no other series
// is asked.
async function storesAnswer(key) {
  const n = p => p.catch(() => -1)
  const label = key.replaceAll('.', '_')
  const [info, loki, tempo] = await Promise.all([
    n(promQuery(`count(last_over_time(target_info{${label}=~".+"}[2h]))`).then(b => Number(b.data?.result?.[0]?.value?.[1] ?? 0))),
    n(lokiRange(`{service_name=~".+"} | ${label}=~".+"`, '10').then(b => (b.data?.result ?? []).length)),
    n(tempoSearch(`{ resource.${key} =~ ".+" }`, '10').then(b => (b.traces ?? []).length)),
  ])
  return { 'Prometheus target_info': info, Loki: loki, Tempo: tempo }
}
// The stores' answer for the mark, after their answer for STORES_PRESENCE (posted to the door at the
// groups' start), asked until each holds it: '' or the line.
async function storesMarkJudged() {
  let presence = {}
  await until(async () => { presence = await storesAnswer(STORES_PRESENCE.key); return Object.values(presence).every(v => v > 0) ? '' : 'not yet' }, 20000)
  return storesMarkWrong(contract.mark.key, await storesAnswer(contract.mark.key), presence)
}

// The groups: every group on, identity kept in the stores; the sessions and the plants through the
// tee, which keeps each request whole; presence at the remote first, then what it must not get.
// a resource key of the mark's shape, to the door, whatever the groups' proof finds: the stores
// answer for it before the lists judge their silence on the mark
await Promise.all(Object.entries(storesPresenceTick(Date.now())).map(([path, body]) => post(path, body)))
at = 'groups'
if (!(await readyFor('groups', { label: undefined, url: to, list: EVERY }))) {
  let failed = ''
  let session
  let entry
  const keep = command('start', '--identity', 'keep', '--yes')
  if (keep.code !== 0) failed = `start --identity keep failed: ${keep.last}`
  await wait(1500)
  const from = remote.bodies.length
  tee.captured = []
  tee.on = true
  if (!failed && !noClaude) {
    try {
      session = await groupsSession()
      entry = await entrySession()
    } catch (err) {
      failed = `${session ? 'the session started as the Desktop app starts it' : 'the session'} did not run: ${String(err.message).split('\n')[0]}`
    }
  }
  // beside the sessions, through the tee: the extras (an exemplar, a link, a trace state, points that
  // become alike), the same under each planted name (FAMILY), the guard request and the plants; each
  // post must be answered 200
  const t0 = Date.now()
  const planted = { ...FAMILY.inside, ...FAMILY.outside }
  const sends = [
    ['the extras', extras(WORD, t0)],
    ...Object.entries(planted).map(([name, s]) => [`the post of ${name}'s records`, extras(WORD, t0, { service: name, session: s, resourceIdentity: name === 'claude-code-zeta' })]),
    ['the request with a nameless record beside Claude Code\'s', guardExtras(t0)],
    ['the plants', plants(WORD, t0)],
  ]
  plantAnswers = await Promise.all(sends.flatMap(([what, x]) => Object.entries(x).map(async ([path, body]) => [what, await post(path, body, { base: TEE })])))
  await wait(1000)
  tee.on = false
  captured = tee.captured.slice()
  capturedB = capturedBodies(captured)
  const refused = plantAnswers.find(([, status]) => status !== '200')
  if (!failed && refused) failed = `${refused[0]} was answered ${refused[1]}`
  // while every group is sent, Alloy's /metrics names the remote's exporter: none's presence
  forwardSeen = (await alloyMetrics()).includes(FORWARD_COMPONENT)
  const un = unprovenOf(capturedB, wantEvery, contract)
  const unSaid = `${un.records.length} records and ${un.keys.length} keys every group carries are not in the capture, ${un.heldBack.length} keys every group holds back never were, and ${un.droppedWhole.length} records were only with an exemplar or a link`
  const unLines = [...un.records, ...un.keys, ...un.heldBack.map(k => `held back, never in the capture: ${k}`), ...un.droppedWhole.map(r => `dropped whole, the capture holding it only with an exemplar or a link: ${r}`)]
  unproven.push(...unLines.map(x => `${x} (claude ${ENGINE_VERSION})`))
  // each said on its own line, never passed: a record or key the capture does not hold
  console.log(`unproven on claude ${ENGINE_VERSION}: ${unSaid}, so neither passed nor failed:`)
  for (const item of unLines) console.log(`unproven on claude ${ENGINE_VERSION}: ${item}`)
  console.log(`unproven on claude ${ENGINE_VERSION}: the contract's system.* figures never exist under Alloy, whose unix exporter sends node_*`)
  if (noClaude) skip('groups', `${noClaude}: the session with every group on runs a real claude in tmux; the lists are fed the plants alone`)
  else if (failed) prove('groups', 'failed', failed)
  else {
    const mine = () => sinceAt(from)
    const ctx = { contract, planted, entry }
    // presence first: every record of the capture every group carries; each planted name the
    // contract takes; the guard's family record; the real sessions' points and events
    const ready = () => {
      const recs = recordsIn(mine())
      const missing = recordsMissing(mine(), capturedB, wantEvery, contract)
      const point = recs.some(r => r.name === 'claude_code.token.usage' && r.attributes['session.id'] === session)
      return !missing.length && point && plantedArrived(recs, ctx)
    }
    await until(async () => (ready() ? '' : 'not yet'), 90000)
    // before absence is judged: whether the local Prometheus holds each outside name's point
    const outsideHeld = {}
    for (const [name, s] of outsideAsked(contract, planted)) outsideHeld[name] = !(await promHolds(`{__name__=~"claude_code_token_usage.*", session_id="${s}"}`))
    await wait(5000)
    // the local copy keeps the name as sent: Prometheus, Loki and Tempo
    const zeta = planted['claude-code-zeta']
    const local = {
      zeta: !(await promHolds(`{__name__=~"claude_code_token_usage.*", service_name="claude-code-zeta", session_id="${zeta}"}`)),
      key: !(await promHolds(`{__name__=~"claude_code_token_usage.*", service_name="claude-code", session_id="${zeta}"}`, 1)),
      loki: !(await lokiHolds(`{service_name="claude-code-zeta"} | session_id="${zeta}"`)),
      tempo: !(await tempoHolds(`{ resource.service.name = "claude-code-zeta" && span.session.id = "${zeta}" }`)),
    }
    const judged = familyJudged(mine(), { ...ctx, answered: plantAnswers, outsideHeld, local, wantEntry: WANT_ENTRY_PROOF })
    // the extras' token point lands in Prometheus (a point Prometheus refuses takes its whole batch
    // with it), and its exemplar is kept nowhere
    const extraQuery = '{__name__=~"claude_code_token_usage.*", session_id="groups-extra", model="extra"}'
    const extraLanded = await promHolds(extraQuery)
    const extraEx = await getJson(`http://127.0.0.1:${cfg.ports.prometheus}/api/v1/query_exemplars?${new URLSearchParams({ query: extraQuery, start: String(since()), end: String(Math.floor(Date.now() / 1000) + 60) })}`).catch(err => ({ error: String(err.message) }))
    const extraExKept = extraEx.status !== 'success' ? `Prometheus did not answer for exemplars: ${JSON.stringify(extraEx).slice(0, 200)}` : (extraEx.data ?? []).length ? `Prometheus kept the extras' exemplar: ${JSON.stringify(extraEx.data).slice(0, 200)}` : ''
    const bodies = mine()
    const recs = recordsIn(bodies)
    // presence of what only some lists carry: spans, a log's trace id, the AskUserQuestion result,
    // the agent ids
    // and in the capture: the marked word, the prompt text and the tool details, before their absence is judged
    const inCapture = wordAt(capturedB, WORD)
    const present = [
      inCapture.some(w => w.endsWith(' user_prompt prompt')) ? '' : 'a capture with no prompt that holds the word',
      inCapture.some(w => w.endsWith(' tool_parameters')) ? '' : 'a capture with no tool detail that holds the word',
      recs.some(r => r.signal === 'traces') ? '' : 'the remote got no span',
      recs.some(r => r.signal === 'logs' && typeof r.traceId === 'string' && r.traceId.length && !/^0+$/.test(r.traceId)) ? '' : 'the remote got no log with a trace id',
      recs.some(r => r.name === 'tool_result' && r.attributes.tool_name === 'AskUserQuestion') ? '' : 'the remote got no AskUserQuestion result',
      recs.some(r => r.keys.includes('agent_id')) ? '' : 'the remote got no agent id',
      // the planted fields, ids and names, at the tee, before their absence at the remote counts
      ...captureLacks(capturedB).map(x => `no ${x} in the capture`),
    ].filter(Boolean)
    const list = listJudged(bodies, { contract, list: EVERY, want: wantEvery, captured: capturedB, label: undefined, word: WORD, where: 'every group, the sessions' })
    const kept = await wordsKept(session)
    const notKept = Object.entries(kept).filter(([, v]) => !v).map(([k]) => k)
    const storesKeep = identityWrong(await identityNow(), 'some')
    // the stores keep a model's cloud resource name as sent: only the remote's copy takes its tail
    const arnKept = await promHolds(`{__name__=~"claude_code_token_usage.*", session_id="groups-plant", model="${ARN.slashed}"}`)
    if (!ready()) failed = `the remote did not get, in 90 s, ${recordsMissing(mine(), capturedB, wantEvery, contract).slice(0, 6).join('; ') || 'the session\'s token point or the planted names'}`
    else if (present.length) failed = `with every group on, ${present.join(', ')}: what the lists hold back is not judged`
    else if (list) failed = list
    else if (notKept.length) failed = `the stores do not hold the marked word in ${notKept.join(', ')}`
    else if (storesKeep) failed = `with identity kept, ${storesKeep}`
    else if (arnKept) failed = `the local Prometheus does not hold the planted token point with its model ${ARN.slashed} whole: the stores do not keep a model's name as sent`
    else if (extraLanded) failed = 'Prometheus does not hold the extras\' token point in 30 s'
    else if (extraExKept) failed = extraExKept
    else if (judged.wrong) failed = judged.wrong
    else if (!forwardSeen) failed = `Alloy's /metrics did not name ${FORWARD_COMPONENT} while every group was sent`
    const bySignal = s => recs.filter(r => r.signal === s).length
    if (failed) prove('groups', 'failed', failed)
    else prove('groups', 'passed', `with every group on and identity kept in the stores, a real claude opened in a folder named with ${WORD} (an agent, a workflow, a background shell, an edit and a failing agent named with it) and one started as the Desktop app starts it sent through the tee, beside the plants: the remote got every record and key of the capture every group carries (${bySignal('metrics')}/${bySignal('logs')}/${bySignal('traces')} metrics/logs/traces), and each field it lets go as the capture held it (a log's flags, severity, times and dropped count, a scope's dropped count, a span's flags, status, parent and dropped counts, a unit), spans, logs with trace ids, the AskUserQuestion result and agent ids, a model named by a cloud resource name as what follows its last slash, and no identity key, no id of the API's or message id, no marked word, no account's digits, nothing outside the list, no entity refs or dropped count of a resource, which the rebuilt resource leaves behind, no field the list holds back, the mark on every resource, no two points alike and the extras' sums what was sent, each planted field held at the tee first; the stores held the word in the project, task, agent, workflow, report, error, prompt and tool details, identity, and the model's cloud resource name whole; the extras' point landed in Prometheus with no exemplar. Claude Code's family: ${Object.keys(FAMILY.inside).join(' and ')} reached the remote as claude-code, key for key as claude-code's own, their sums what was sent; ${Object.keys(FAMILY.outside).join(' and ')}, held by the local Prometheus first, did not; the guard request was answered 200 and its family record went on as claude-code; ${judged.localName}; ${judged.said}. ${unSaid}, said as unproven`)
  }
  // identity held back again for what follows
  const drop = command('start', '--identity', 'drop', '--yes')
  if (drop.code !== 0) end({ status: 'failed', why: `start --identity drop failed: ${drop.last}`, proofs })
}

// --- each list fed the capture ---

// One list's run: share it (as typed), a shaped tick to see it in force, the capture fed to the door
// again, presence, then the judgment. Hands back '' or why not.
let listRuns = 0
async function listRun(typed, { label } = {}) {
  const list = parseGroups(typed, contract).list
  const want = expected(contract, list)
  const r = shareTo(typed, '--yes')
  if (r.code !== 0) return `share ${typed} --yes failed: ${r.last}`
  await turn()
  // the queue Alloy is handed with the stores on, for Alloy alone's to be held to
  if (typed === FIVE_LITERAL[0]) fiveQueue = reader.environment(collectorPid()).vars.SKYGGN_GRAFANA_FORWARD_QUEUE_DIR ?? ''
  // the new list in force: a shaped tick reaches the stores, and the remote on each signal the list
  // carries. The capture is fed again only once the stores hold the tick: fed sooner, it can share
  // the tick's batch to a store, and a batch the store refuses (Prometheus can answer 400 to one that
  // holds replayed points) is dropped whole, the tick with it.
  const mark = `glist${++listRuns}`
  const marks = await ticks(mark, 0, 1)
  const signals = shapedSignals(want)
  const inForce = await until(async () => [
    deliveryWrong('the stores', marks, await localMarks(mark)),
    deliveryWrong('the remote', marks, Object.fromEntries(signals.map(s => [s, remoteMarks(mark)[s]]))),
  ].filter(Boolean).join('; '), 60000)
  if (inForce) return `after share ${typed}: ${inForce}`
  await wait(2000)
  const from = remote.bodies.length
  const { sent, answers } = await replay(captured)
  const off = replayWrong(captured, sent)
  if (off) return off
  const refused = answers.filter(a => a !== '200')
  if (refused.length) return `the capture fed again after share ${typed} was answered ${[...new Set(refused)].join(', ')}`
  // presence first, then a little more for what should not come
  await until(async () => (recordsMissing(sinceAt(from), capturedB, want, contract).length ? 'not yet' : ''), 60000)
  await wait(5000)
  const judged = listJudged(sinceAt(from), { contract, list, want, captured: capturedB, label, word: WORD, where: `share ${typed}` })
  if (judged) return judged
  return storesMarkJudged()
}

// None: what the stand-in gets after share none, the capture fed again, and the folder as rendered.
at = 'none'
if (!(await readyFor('none', { url: to }))) {
  let wrong = ''
  const r = shareTo('none')
  await turn()
  await wait(1000)
  const from = remote.requests
  if (r.code !== 0) wrong = `share none failed: ${r.last}`
  else {
    const marks = await ticks('gnone', 0, 1)
    // the tick in the stores before the capture is fed again: fed sooner, the capture can share the
    // tick's batch to a store, and a batch the store refuses is dropped whole, the tick with it
    const ticked = !(await until(async () => deliveryWrong('the stores', marks, await localMarks('gnone')), 60000))
    const { answers } = await replay(captured)
    const refused = answers.filter(a => a !== '200')
    await wait(8000)
    const dir = join(work, 'data', ALLOY_CONF)
    const files = existsSync(dir) ? readdirSync(dir).sort() : []
    const text = existsSync(join(dir, 'local.alloy')) ? readFileSync(join(dir, 'local.alloy'), 'utf8') : ''
    const template = readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8')
    wrong = refused.length ? `the capture fed again after share none was answered ${[...new Set(refused)].join(', ')}`
      : noneWrong({ ticked, forwardSeen, files, text, template, metrics: await alloyMetrics(), after: remote.requests - from })
  }
  if (wrong) prove('none', 'failed', wrong)
  else prove('none', 'passed', `after share none a shaped tick reached the stores, the capture fed again was answered 200, the rendered folder holds local.alloy alone as grafana/alloy/local.alloy is, Alloy's /metrics answered and names no ${FORWARD_COMPONENT}, and the remote was sent no request at all`)
}

// The lists: the refused one first, then tools,agents,requests,sessions,usage as typed with label
// desk, then every group, each fed the capture.
at = 'lists'
if (!(await readyFor('lists', { url: to }))) {
  let wrong = ''
  let notHere = ''
  const FIVE = FIVE_LITERAL[0]
  const refusedPlant = plantAnswers.find(([, status]) => status !== '200')
  const groupsFailed = proofs.groups?.status === 'failed'
  // what the groups' proof already failed on is its line: here it is not judged again
  if (refusedPlant) {
    if (groupsFailed) notHere = `groups failed before it, and ${refusedPlant[0]} was answered ${refusedPlant[1]}, so the capture is not whole`
    else wrong = `${refusedPlant[0]} was answered ${refusedPlant[1]}`
  }
  if (!wrong && !notHere && !captured.length) {
    if (groupsFailed) notHere = 'groups failed before it, and the tee kept nothing to feed again'
    else wrong = 'the tee kept nothing'
  }
  // the planted fields, ids and names at the tee, before their absence counts (the planted capture
  // alone, without a real claude, too)
  if (!wrong && !notHere) {
    const lacks = captureLacks(capturedB)
    if (lacks.length) wrong = `the capture lacks what the lists' absences are judged by: ${lacks.join(', ')}`
  }
  // a list that breaks a need: refused with the need's line, and the collector keeps running
  if (!wrong && !notHere) {
    const pid = collectorPid()
    const r = shareTo('usage', '--yes')
    const line = listRefusal(contract, ['usage'])
    if (r.code === 0) wrong = `share usage --yes was taken: ${r.out.trim().split('\n').join(' / ')}`
    else if (!line || !r.out.includes(line)) wrong = `share usage --yes did not say the need's line "${line}": ${r.out.trim().split('\n').join(' / ')}`
    else if (collectorPid() !== pid || !reader.alive(pid)) wrong = 'share usage --yes, refused, restarted or stopped the collector'
  }
  // the label first, then the five as typed
  if (!wrong && !notHere) {
    const l = command('label', 'desk')
    if (l.code !== 0) wrong = `label desk failed: ${l.last}`
  }
  if (!wrong && !notHere) wrong = await listRun(FIVE, { label: 'desk' })
  if (!wrong && !notHere) {
    const l = command('label', '--none')
    if (l.code !== 0) wrong = `label --none failed: ${l.last}`
  }
  if (!wrong && !notHere) wrong = await listRun(listText(EVERY))
  if (notHere) notJudged('lists', notHere)
  else if (wrong) prove('lists', 'failed', wrong)
  else prove('lists', 'passed', `share usage was refused with the need's line and the collector kept running; the capture${noClaude ? ' (the plants alone: no real claude)' : ''}, ${captured.length} requests kept whole by the tee, fed again after share ${FIVE} (label desk) and after share ${listText(EVERY)}: each time the remote got every record and key of it the list carries and nothing else, field by field (a resource's entity refs and dropped count left behind), no identity key or marked word, the mark skyggn.share on every resource as the list in the contract's order, the label as set, and the stores none of the mark, each first shown to answer for ${STORES_PRESENCE.key} posted to the door`)
}

// --- one group a branch: one Alloy, a branch for each list side by side ---

at = 'one group a branch'
if (!(await readyFor('one group a branch', { label: undefined, url: to }))) {
  // the ten lists as the check writes them (literalsWrong held parseGroups to these at the start)
  const LISTS = LISTS_LITERAL.map(([, list]) => list)
  let wrong = ''
  let gridSaid = ''
  let child
  const standIn = `http://127.0.0.1:${remote.port}/otlp`
  const saved = (() => { try { return JSON.parse(readFileSync(join(work, 'grafana.json'), 'utf8')) } catch { return {} } })()
  const cfg2 = { ...config(env()), collector: 'alloy', identity: 'drop', machine: 'on', forward: saved.forward ?? { url: to, user, tokenFile, share: EVERY } }
  cfg2.ports.alloyHttp = alloyPort
  let text = ''
  try {
    text = branchesText(readFileSync(join(ROOT, 'grafana', 'alloy', FORWARD_BASE), 'utf8'), contract, LISTS, standIn, { gridless: GRID.list })
  } catch (err) {
    wrong = `the branches could not be rendered: ${err.message}`
  }
  const shape = wrong ? [] : branchesWrong(text, LISTS, standIn, { gridless: GRID.list })
  if (shape.length) wrong = `the branches' text is not as the run needs: ${shape.slice(0, 4).join('; ')}`
  if (!wrong) {
    // the stack's own Alloy stopped, its file written over with the branches, and one started as up starts it
    const pid = collectorPid()
    process.kill(pid, 'SIGTERM')
    const t0 = Date.now()
    while (Date.now() - t0 < 20000 && reader.alive(pid)) await wait(100)
    const file = join(work, 'data', ALLOY_CONF, ALLOY_TEMPLATES[1])
    writeFileSync(file, text)
    const bins = Object.fromEntries(SERVICES.map(s => [s, join(cache, build(s, 'alloy').id)]))
    const o = commands(cfg2, bins, join(work, 'data', 'conf')).otelcol
    const log = openSync(join(work, 'data', 'run', 'otelcol-branches.log'), 'a')
    child = spawn(o.bin, o.args, { env: { ...process.env, ...o.env }, cwd: cfg2.data, stdio: ['ignore', log, log], detached: true })
    closeSync(log)
    if (child.pid) seenPids.set(child.pid, 'otelcol')
    const ready = await until(async () => {
      const ok = await fetch(`http://127.0.0.1:${alloyPort}/-/ready`, { signal: AbortSignal.timeout(3000) }).then(r => r.ok, () => false)
      if (!ok) return 'not ready'
      return await new Promise(done => {
        const req = request(`${OTLP}/v1/logs`, { method: 'POST', agent: false, headers: { 'content-type': 'application/json' }, timeout: 3000 }, res => { res.resume(); done(res.statusCode === 200 ? '' : `door answered ${res.statusCode}`) })
        req.on('error', err => done(err.message))
        req.end('{"resourceLogs":[]}')
      })
    }, 60000)
    if (ready) wrong = `the Alloy with a branch for each list did not start: ${ready}`
  }
  if (!wrong) {
    const from = remote.bodies.length
    const { answers } = await replay(captured)
    const refused = answers.filter(a => a !== '200')
    if (refused.length) wrong = `the capture fed to the branches was answered ${[...new Set(refused)].join(', ')}`
    const ofBranch = list => remote.bodies.slice(from).filter(b => b.branch === listText(list))
    if (!wrong) {
      await until(async () => (LISTS.some(list => recordsMissing(ofBranch(list), capturedB, expected(contract, list), contract).length) ? 'not yet' : ''), 90000)
      await wait(5000)
      for (const list of LISTS) {
        wrong = listJudged(ofBranch(list), { contract, list, want: expected(contract, list), captured: capturedB, label: undefined, word: WORD, where: `the branch of ${listText(list)}` })
        if (wrong) break
      }
    }
    // The counter grid: one made-up request posted GRID.posts times, a fresh time each, whose double
    // groups become one point each under usage,sessions; the list's own branch and the guard branch
    // without the grid side by side. Presence first: how many posts arrived at each.
    if (!wrong) {
      const at0 = remote.bodies.length
      const t0 = Date.now()
      for (let i = 0; i < GRID.posts; i++) {
        // each post a second apart in the past, in order, so the stores take every one
        const answer = await post('/v1/metrics', gridRequest(t0 - (GRID.posts - i) * 1000))
        if (answer !== '200') { wrong = `the counter grid's post ${i + 1} was answered ${answer}`; break }
      }
      const sums = gridSums()
      const sessions = Object.keys(sums.sent)
      const points = branch => {
        const bodies = remote.bodies.slice(at0).filter(b => b.branch === branch)
        return { doubles: gridPoints(bodies, GRID.metric, sessions), ints: gridPoints(bodies, GRID.ints.metric, [GRID.ints.session]) }
      }
      const both = () => ({ real: points(listText(GRID.list)), guard: points(`${GRIDLESS.path} ${listText(GRID.list)}`) })
      const arrived = p => Math.min(...[...Object.values(p.doubles), ...Object.values(p.ints)].map(t => Object.keys(t).length))
      if (!wrong) await until(async () => (Math.min(arrived(both().real), arrived(both().guard)) >= GRID.posts ? '' : 'not yet'), 30000)
      const got = both()
      if (!wrong) wrong = gridJudged(got, sums)
      // the one value against the sum sent, to n points' 2^-31 each
      if (!wrong) {
        const one = Object.fromEntries(sessions.map(s => [s, Object.values(got.real.doubles[s])[0][0]]))
        wrong = sessions.map(s => sumsWrong(`the counter grid's ${s}`, { [GRID.metric]: sums.sent[s] }, { [GRID.metric]: one[s] }, { doubles: { [GRID.metric]: GRID.doubles[s].length } })).filter(Boolean).join('; ')
      }
      if (!wrong) gridSaid = `; ${GRID.posts} posts of one made-up request each arrived at ${listText(GRID.list)}'s branch with each of ${sessions.length} cost sums as one value, the sum of its addends on the grid, and its whole token sum as sent, while the same branch without the counter grid got them as ${gridSwing(got.guard)} values`
    }
  }
  // the branches' Alloy stopped, and the stack's own started again by up
  if (child?.pid && reader.alive(child.pid)) {
    process.kill(child.pid, 'SIGTERM')
    const t0 = Date.now()
    while (Date.now() - t0 < 20000 && reader.alive(child.pid)) await wait(100)
  }
  const again = command('up')
  if (again.code === 0) collectorPid()
  if (!wrong && again.code !== 0) wrong = `up after the branches did not start the stack's Alloy again: ${again.last}`
  if (wrong) prove('one group a branch', 'failed', wrong)
  else prove('one group a branch', 'passed', `one Alloy ran a branch for each of ${LISTS.length} lists side by side (${LISTS.map(listText).join('; ')}), each to its own path of the stand-in, fed the capture once: each branch got every record and key of it its list carries and nothing else, field by field, its mark its own list; tools,names got the MCP tool's whole name, tools got mcp${gridSaid}`)
}

// A queue filled under every group, then the list narrowed: nothing of it leaves under the new list;
// with every group again, it goes once.
at = 'a change of list'
if (!(await readyFor('a change of list', { list: EVERY, label: undefined, url: to }))) {
  await turn()
  setMode(remote, 'gone')
  const queued = await ticks('lvq', 0, 6)
  // Alloy has tried the remote and holds what came
  await triedAway(remote)
  const narrow = shareTo('usage,sessions', '--yes')
  const said = narrow.out.split('\n').find(l => l.includes(`for ${to} as ${user} (${listWords(EVERY)}) stays in `) && l.includes(`share ${listText(EVERY)} sends it`)) ?? ''
  // what the Alloy of before sent in its last moment met a remote that was away: it is dropped here,
  // not taken as if the remote were back
  await turn()
  setMode(remote, 'ok')
  // what usage,sessions carries goes on: the shaped ticks' token points alone
  const fresh = narrow.code === 0 ? await ticks('lvn', 0, 4) : []
  const freshAt = narrow.code === 0 ? await until(async () => deliveryWrong('the remote', fresh, { metrics: remoteMarks('lvn').metrics }), 60000) : ''
  await wait(5000)
  const other = ['logs', 'traces'].filter(s => remoteMarks('lvn')[s].length).map(s => `${remoteMarks('lvn')[s].length} ${s}`)
  const leaked = Object.entries(remoteMarks('lvq')).filter(([, v]) => v.length).map(([k, v]) => `${v.length} ${k}`)
  const wide = narrow.code === 0 ? shareTo(listText(EVERY), '--yes') : narrow
  await turn()
  const drained = wide.code === 0 ? await until(async () => deliveryWrong('the remote', queued, remoteMarks('lvq')), 120000) : ''
  if (narrow.code !== 0) prove('a change of list', 'failed', `share usage,sessions --yes failed: ${narrow.last}`)
  else if (!said) prove('a change of list', 'failed', `share usage,sessions did not say that what waits for every group stays, and that share ${listText(EVERY)} sends it: ${narrow.out.trim().split('\n').join(' / ')}`)
  else if (freshAt) prove('a change of list', 'failed', freshAt)
  else if (other.length) prove('a change of list', 'failed', `under usage,sessions the remote got ${other.join(' and ')} of the shaped ticks`)
  else if (leaked.length) prove('a change of list', 'failed', `what was queued under every group left under usage,sessions: ${leaked.join(', ')} of the 6 ticks`)
  else if (wide.code !== 0) prove('a change of list', 'failed', `share ${listText(EVERY)} --yes failed: ${wide.last}`)
  else if (drained) prove('a change of list', 'failed', drained)
  else prove('a change of list', 'passed', `6 ticks queued under every group while the remote was away: none left while usage,sessions was sent (its 4 ticks did, as token points alone), share said "${said.trim()}", and with every group again each tick reached the remote once`)
}

// Two remotes: what waits for the first stays its own when forwarding moves to the second.
at = 'two remotes'
if (!(await readyFor('two remotes', { url: to }))) {
  const first = address(remote)
  const other = address(second)
  setMode(remote, 'gone')
  const forFirst = await ticks('two', 0, 6)
  // Alloy has tried the first and holds what came for it
  await triedAway(remote)
  setMode(second, 'ok')
  const move = forwardTo(second)
  const said = move.out.split('\n').find(l => l.includes(`for ${first}`) && l.includes(`start --to ${first}`)) ?? ''
  const forOther = move.code === 0 ? await ticks('twoB', 0, 4) : []
  // what came for the second reaches it; had the first's waited in the same queue, it would be there before
  const atOther = move.code === 0 ? await until(async () => deliveryWrong(other, forOther, marksAt(second, 'twoB')), 90000) : ''
  await wait(5000)
  const strayed = Object.entries(marksAt(second, 'two')).filter(([, v]) => v.length).map(([k, v]) => `${v.length} ${k}`)
  setMode(remote, 'ok')
  const back = move.code === 0 ? forwardTo(remote) : move
  const atFirst = back.code === 0 ? await until(async () => [deliveryWrong(first, forFirst, marksAt(remote, 'two')), deliveryWrong('the stores', forFirst, await localMarks('two')), deliveryWrong('the stores', forOther, await localMarks('twoB'))].filter(Boolean).join('; '), 120000) : ''
  const toFirst = Object.entries(marksAt(remote, 'twoB')).filter(([, v]) => v.length).map(([k, v]) => `${v.length} ${k}`)
  setMode(second, 'gone')
  if (move.code !== 0) prove('two remotes', 'failed', `start --to ${other} did not forward: ${move.last}`)
  else if (strayed.length) prove('two remotes', 'failed', `what waited for ${first} reached ${other}: ${strayed.join(', ')} of the 6 ticks sent while ${first} was away`)
  else if (!said) prove('two remotes', 'failed', `start --to ${other} did not say that what waits for ${first} stays, and that start --to ${first} sends it: ${move.out.trim().split('\n').join(' / ')}`)
  else if (atOther) prove('two remotes', 'failed', atOther)
  else if (back.code !== 0) prove('two remotes', 'failed', `start --to ${first} again did not forward: ${back.last}`)
  else if (atFirst) prove('two remotes', 'failed', atFirst)
  else if (toFirst.length) prove('two remotes', 'failed', `what came for ${other} reached ${first} too: ${toFirst.join(', ')}`)
  else prove('two remotes', 'passed', `6 ticks waited for ${first} while forwarding moved to ${other}: none reached ${other}, which got its own 4, start --to said "${said.trim()}", and start --to ${first} again forwarded each of the 6 to it once`)
}

// The remote gone while ticks come, Alloy stopped and started meanwhile, then back.
at = 'an outage'
{
  setMode(remote, 'gone')
  const before = await ticks('outage', 0, 8)
  const pid = collectorPid()
  const t0 = Date.now()
  process.kill(pid, 'SIGTERM')
  while (Date.now() - t0 < 20000 && reader.alive(pid)) await wait(100)
  const stopped = Date.now() - t0
  const again = command('up')
  if (again.code === 0) collectorPid()
  const after = again.code === 0 ? await ticks('outage', 8, 8) : []
  await turn()
  setMode(remote, 'ok')
  const parts = [['sent before Alloy restarted', before], ['after', after]]
  const wrong = again.code !== 0 ? `up did not start Alloy again: ${again.last}` : stopped >= 15000 ? `Alloy took ${(stopped / 1000).toFixed(1)} s to stop with the remote gone` : await until(async () => [partsWrong('the remote', parts, remoteMarks('outage')), partsWrong('the stores', parts, await localMarks('outage'))].filter(Boolean).join('; '), 180000)
  if (wrong) prove('an outage', 'failed', wrong)
  else prove('an outage', 'passed', `the remote gone for 16 ticks, Alloy stopped in ${(stopped / 1000).toFixed(1)} s and started again by up meanwhile, then the remote back: each of the 16 reached it once, and the stores`)
}

// The remote takes the connection and never answers: down must not wait on it.
at = 'a held stop'
{
  setMode(remote, 'hold')
  const marks = await ticks('held', 0, 4)
  const deadline = Date.now() + 30000
  while (Date.now() < deadline && !remote.held.length) await wait(200)
  const holding = remote.held.length
  const t0 = Date.now()
  const down = command('down')
  const took = Date.now() - t0
  // what came while down ran is held too, and let go with the rest
  await turn()
  setMode(remote, 'ok')
  const again = command('up')
  if (again.code === 0) collectorPid()
  const wrong = again.code === 0 ? await until(async () => [deliveryWrong('the remote', marks, remoteMarks('held')), deliveryWrong('the stores', marks, await localMarks('held'))].filter(Boolean).join('; '), 120000) : ''
  if (!holding) prove('a held stop', 'failed', 'the stand-in never held a request from Alloy in 30 s')
  else if (down.code !== 0) prove('a held stop', 'failed', `down failed with the remote holding the connection: ${down.last}`)
  else if (took >= 15000) prove('a held stop', 'failed', `down took ${(took / 1000).toFixed(1)} s with the remote holding the connection`)
  else if (/killed/.test(down.out)) prove('a held stop', 'failed', `down had to kill: ${down.out.trim().split('\n').join(' / ')}`)
  else if (again.code !== 0) prove('a held stop', 'failed', `up after the held stop failed: ${again.last}`)
  else if (wrong) prove('a held stop', 'failed', wrong)
  else prove('a held stop', 'passed', `with the remote holding ${holding} request${holding > 1 ? 's' : ''} unanswered, down took ${(took / 1000).toFixed(1)} s and killed nothing; after up each of the 4 held ticks reached the remote once, and the stores`)
}

// A token the remote refuses.
at = 'a refused token'
{
  want = basic(user, 'not-the-token')
  await ticks('refused', 0, 3)
  // every 2 s: status runs through spawnSync, which holds the stand-in that must refuse the token
  const shown = await until(async () => {
    const status = command('status')
    return /^ +refused +the token\b/m.test(status.out) ? '' : status.out.trim().split('\n').join(' / ')
  }, 60000, 2000)
  if (shown) prove('a refused token', 'failed', `status does not show the remote refusing the token after ${remote.answers[401] ?? 0} refusals: ${shown}`)
  else prove('a refused token', 'passed', `the remote refused the token ${remote.answers[401]} times, and status says so`)
}

at = 'every POST 200'
{
  const other = Object.entries(posts).filter(([s]) => s !== '200')
  const teeOther = Object.entries(tee.answers).filter(([s]) => s !== '200')
  if (other.length) prove('every POST 200', 'failed', `not every POST was answered 200: ${other.map(([s, n]) => `${n} ${s}`).join(', ')} of ${Object.values(posts).reduce((a, b) => a + b, 0)}`)
  else if (teeOther.length) prove('every POST 200', 'failed', `not every request through the tee was answered 200 by the door: ${teeOther.map(([s, n]) => `${n} ${s}`).join(', ')}`)
  else prove('every POST 200', 'passed', `all ${posts[200]} POSTs were answered 200, and all ${tee.answers[200] ?? 0} requests through the tee, through the capture fed again, the change of remote, the outage, the held stop and the refused token`)
}

// down, then reset: nothing left listening.
at = 'down and reset'
{
  const pid = collectorPid()
  // the test that judges the ports after, first shown to call the running door's port taken
  const seen = !(await freeHere(cfg.ports.otlpHttp))
  const down = command('down')
  const reset = command('reset', '--yes')
  const all = [...Object.values(cfg.ports), alloyPort]
  const busy = []
  for (const p of all) if (!(await freeHere(p))) busy.push(p)
  if (!seen) prove('down and reset', 'failed', `free() called the door's port ${cfg.ports.otlpHttp} free while Alloy ran, so what it says after down proves nothing`)
  else if (down.code !== 0) prove('down and reset', 'failed', `down failed: ${down.last}`)
  else if (reset.code !== 0) prove('down and reset', 'failed', `reset --yes failed: ${reset.last}`)
  else if (busy.length) prove('down and reset', 'failed', `still listening after down and reset: ${busy.join(', ')}`)
  else if (reader.alive(pid)) prove('down and reset', 'failed', `Alloy (pid ${pid}) still runs after down`)
  else if (existsSync(join(work, 'data', 'run'))) prove('down and reset', 'failed', 'reset --yes left the data folder\'s run folder')
  else prove('down and reset', 'passed', `down stopped the stack and reset --yes deleted its data: none of its ${all.length} ports is listening`)
}

// Alloy alone, as a second machine starts it: the stack down and its data gone, the check's config and
// settings files new. Judged only once down and reset passed: before it, the stack may still run here.
if (proofs['down and reset']?.status === 'passed') {
  for (const f of ['grafana.json', 'settings.json', 'data']) rmSync(join(work, f), { recursive: true, force: true })
  await aloneProofs()
} else notJudged('alone runs', 'down and reset failed before it, so the stack may still run on these ports')

finish(leftOut(verdict(proofs)))

// --- Alloy alone: the stores off ---

// `start --stores off` to the stand-in with tools,agents,requests,sessions,usage and label desk, then
// four proofs: alone runs (the program, its file, flags, environment, ports, sockets and pages,
// status --json and the queue), alone sends (what reaches the stand-in), the token alone (the token
// only in its file) and alone stops. The stack's other programs are never started.
async function aloneProofs() {
  const [typed, list] = FIVE_LITERAL
  const label = 'desk'
  const data = join(work, 'data')
  const file = join(data, ALLOY_CONF, ALONE_FILE)
  const wantAlone = expected(contract, list)
  // the stand-in takes the token again, whatever an earlier proof left it wanting
  want = basic(user, token)
  if (remote.mode !== 'ok') { await turn(); setMode(remote, 'ok') }
  at = 'alone runs'
  const start = command('start', '--stores', 'off', '--to', to, '--user', user, '--token-file', tokenFile, '--share', typed, '--label', label, '--yes')
  const pid = (() => { try { return collectorPid() } catch { return 0 } })()
  const scan = reader.programsIn(cache, work)
  const programs = scan.found
  for (const p of programs) seenPids.set(p.pid, 'otelcol')
  if (start.code !== 0 || !pid) {
    prove('alone runs', 'failed', `start --stores off did not start alloy alone: ${start.last}`)
    for (const name of ['alone sends', 'the token alone', 'alone stops']) notJudged(name, 'alone runs failed before it: alloy alone did not start')
    return
  }
  const args = reader.command(pid)
  const environment = reader.environment(pid)
  const vars = environment.vars
  const busy = []
  for (const [key, port] of Object.entries(cfg.ports)) if (key !== 'otlpHttp' && key !== 'otlpGrpc' && !(await freeHere(port))) busy.push(`${key} ${port}`)
  // the store ports called free count only once the same test called the door's taken
  const doorTaken = !(await freeHere(cfg.ports.otlpHttp))
  const held = reader.sockets(pid)
  const sockets = { ...loopbackWrong(held.sockets), why: held.why || doorWrong(held.sockets, cfg.ports.otlpHttp) }
  const page = async path => {
    try {
      const r = await fetch(`http://127.0.0.1:${alloyPort}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
      return { path, status: r.status, body: Buffer.from(await r.arrayBuffer()) }
    } catch (err) {
      return { path, error: err.name }
    }
  }
  const none = await page('/no-such-page-of-the-alloy-check')
  const profiles = []
  for (const p of PROFILE_PATHS) profiles.push(await page(p))
  const support = await page(SUPPORT_PATH)
  const st = command('status', '--json')
  const doc = (() => { try { return JSON.parse(st.stdout) } catch { return null } })()
  const queue = vars.SKYGGN_GRAFANA_FORWARD_QUEUE_DIR ?? ''
  // with the stores on, Alloy had this queue for the same address, user and list (the lists' proof);
  // --alone runs no such proof, and holds it to the folder --to names
  const toQueue = fiveQueue || queueDir({ data }, { url: to, user, share: list })
  const wrong = scan.why ? `the processes could not be read: ${scan.why}` : readsWrong(args, environment) || aloneRunWrong({
    programs, pid, alloy: ALLOY_AT, runsAlloy: reader.runs(pid, ALLOY_AT), command: args, file, env: vars, doorTaken, door: cfg.ports.otlpHttp, machine: list.includes('machine'), busy, sockets, profiles, none, support, doc, list, label, queue, toQueue, queueHere: existsSync(queue),
    conf: existsSync(join(data, ALLOY_CONF)) ? readdirSync(join(data, ALLOY_CONF)).sort() : [],
    entries: existsSync(data) ? readdirSync(data).sort() : [],
    text: existsSync(file) ? readFileSync(file, 'utf8') : '',
  })
  const shown = p => `${p.status}${p.status >= 200 && p.status <= 299 ? ', the page of a path that does not exist' : ''}`
  if (wrong) prove('alone runs', 'failed', wrong)
  else prove('alone runs', 'passed', `start --stores off runs one program, ${ALLOY.id} from the cache, from ${file} (the rendered folder's one file, naming no store) with ${ALONE_FLAGS.join(' ')}; no store port listens and the data folder holds no store's (${readdirSync(data).sort().join(', ')}); its environment names no store and says SKYGGN_GRAFANA_MACHINE=off, machine not shared; its ${sockets.count} sockets are on loopback; ${profiles.map(p => p.path).join(', ')} answer ${[...new Set(profiles.map(shown))].join(' and ')}, ${SUPPORT_PATH} answers ${support.status}; status --json reads stores off, one service, alloy alone, up, no store data kept, keeps and last null, nothing unlisted; the queue ${queue} is the one --to has for this address, user and list${fiveQueue ? ', as Alloy had it with the stores on' : ''}`)

  // what the stand-in gets: the plants, the extras and a tick carrying identity, posted to the door
  at = 'alone sends'
  {
    const from = remote.bodies.length
    const kept = aloneCapture(WORD, Date.now())
    const keptB = capturedBodies(kept)
    const { answers } = await replay(kept)
    const refused = answers.filter(a => a !== '200')
    // presence first, then a little more for what should not come
    if (!refused.length) await until(async () => (recordsMissing(sinceAt(from), keptB, wantAlone, contract).length ? 'not yet' : ''), 60000)
    await wait(5000)
    const got = sinceAt(from)
    const lacks = captureLacks(keptB)
    const values = identityValuesAt(got)
    const why = refused.length ? `the records posted to alloy alone's door were answered ${[...new Set(refused)].join(', ')}`
      : lacks.length ? `what was posted lacks what the absences are judged by: ${lacks.join(', ')}`
        : listJudged(got, { contract, list, want: wantAlone, captured: keptB, label, word: WORD, where: 'alloy alone' }) || (values.length ? `an identity value reached the remote: ${values.slice(0, 4).join('; ')}` : '')
    const off = EVERY.filter(g => !list.includes(g))
    if (why) prove('alone sends', 'failed', why)
    else prove('alone sends', 'passed', `the plants, the extras and a tick carrying identity on every part, ${kept.length} requests posted to alloy alone's door, reached the stand-in as share ${typed} with label desk carries them, field by field: every record and key of them the list carries, and no identity key or value, no marked word, nothing of ${listWords(off)}, which are not shared, nor what the list holds back; ${contract.mark.key} ${wantAlone.mark.value} and ${contract.label.key} desk on every resource`)
  }

  // the token only in its file: every printed line, every file of the run but its own, Alloy's
  // arguments and environment, and every page of Alloy's own (its components, each one's, /metrics,
  // /-/ready and /)
  at = 'the token alone'
  {
    const args = reader.command(pid)
    const environment = reader.environment(pid)
    const unreadArgs = readsWrong(args, environment)
    const places = { 'a printed line': printed, "Alloy's arguments": args, "Alloy's environment": environment.text }
    const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []))
    for (const f of walk(work).filter(f => f !== tokenFile && statSync(f).size < 4e6)) places[f.slice(work.length + 1)] = readFileSync(f, 'latin1')
    let pages = 0
    let unread = ''
    try {
      // each page as alone runs asked it, a page that did not answer the end of the reading
      const get = async path => { const p = await page(path); if (p.error) throw new Error(`${path} did not answer (${p.error})`); return p.body.toString('utf8') }
      const listed = await get('/api/v0/web/components')
      places["Alloy's page /api/v0/web/components"] = listed
      for (const path of [...JSON.parse(listed).map(c => `/api/v0/web/components/${c.localID}`), '/metrics', '/-/ready', '/']) places[`Alloy's page ${path}`] = await get(path)
      pages = Object.keys(places).filter(k => k.startsWith("Alloy's page ")).length
    } catch (err) {
      unread = err.message
    }
    const found = heldIn(places, [token, Buffer.from(`${user}:${token}`).toString('base64')])
    if (unreadArgs) prove('the token alone', 'failed', unreadArgs)
    else if (unread || pages < 5) prove('the token alone', 'failed', `Alloy's own pages could not be read: ${unread || `${pages} pages`}`)
    else if (found.length) prove('the token alone', 'failed', `the token, plain or as the Basic header carries it, is in ${found.join(', ')}`)
    else prove('the token alone', 'passed', `the token, plain or as the Basic header carries it, is in none of ${Object.keys(places).length} places: every printed line, every file of the run but its own, Alloy's arguments and environment, and ${pages} pages of Alloy's own (its components, each one's, /metrics, /-/ready and /)`)
  }

  // stop: nothing of the run left running or listening
  at = 'alone stops'
  {
    const t0 = Date.now()
    const stop = command('stop')
    const took = Date.now() - t0
    const left = reader.programsIn(cache, work)
    const open = []
    for (const p of [cfg.ports.otlpHttp, cfg.ports.otlpGrpc, alloyPort]) if (!(await freeHere(p))) open.push(p)
    const j = aloneStopsJudged({ seen: programs.some(p => p.pid === pid), stop, left, open, took, ports: [cfg.ports.otlpHttp, cfg.ports.otlpGrpc, alloyPort] })
    if (j.status === 'not judged') notJudged('alone stops', j.why)
    else prove('alone stops', j.status, j.why)
  }
}
