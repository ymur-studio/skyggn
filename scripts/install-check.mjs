#!/usr/bin/env node
// Proves that what an install by name ships is what the tree holds in mod/, on the real engine. A commit of
// the tree as a commit would hold it, made for this run alone, is the head of a local repo that answers for the
// repository's address on GitHub (git's insteadOf, in a throwaway home); `claude plugin install <name> --marketplace
// <owner/name>` then installs it into a throwaway config, with stand-in package managers (npm, npx, bun) first on the
// PATH that note each call and fail, and a local recorder as the API's address. Then:
// - Claude Code's clone of the marketplace, in the folder known_marketplaces.json names, is at that commit;
// - the cache holds one copy, under the tree's version, and it is mod/ as the commit holds it, file for file
//   (Claude Code's own mark at its top aside);
// - no package manager was asked;
// - one session on that config, with no --plugin-dir, opens the pane, and its foot says the tree's version;
// - the recorder saw no model request, and nothing the check started is left running.
// Where `unshare` makes a network namespace with loopback alone (the whole chain tried first, as
// scripts/probes/wire-capture.mjs makes one), the check runs itself again in one, offline. GIT_ALLOW_PROTOCOL=file
// is set for every child in both cases, and where no namespace can be made (GitHub's hosted runner refuses it) it is
// the only guard: a git address the rules do not answer fails before any connection, and Claude Code's own HTTPS
// downloads (its official marketplace) still go out. The passed line says which. Every child gets a TMPDIR in the
// check's scratch folder, which goes at the end; where it cannot go, the run fails and its record names it. A stop
// is recorded as `stopped by <signal>`, a stop that ended a git step too. Skipped, never passed, without tmux, git,
// pgrep or the build.
//
//   node scripts/install-check.mjs     SKYGGN_CLAUDE=<build> for another build; writes .ci/install.json
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { addArgs, breakLater, cloneFolder, commitListing, copyFiles, copyWhole, gitFailed, gitRules, GUARD, insideArgs, insideEnded, installArgs, installEnv, judgeInstall, leftOf, listing, nsArgs, repoOf, runOf, SCRATCH_PREFIX, SHIPPED_ARGS, STAND_INS, standIn, tidyRun, TREE_FILES_ARGS, treeFiles, withLeftover } from './lib/install-check.mjs'
import { CLAUDE, startSession, toolsMissing, wait } from './lib/session.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.ci')
const RECORD = join(OUT, 'install.json')
const MANIFEST = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/plugin.json'), 'utf8'))
const MARKET = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'))
const VERSION = MANIFEST.version
// The whole check's bound, and the install's: what still runs then is stopped, and the check fails.
const LIMIT_MS = 4 * 60_000
const COMMAND_MS = 150_000

mkdirSync(OUT, { recursive: true })
// The record holds this run alone: an earlier run's files go first.
for (const name of readdirSync(OUT)) if (name.startsWith('install.')) rmSync(join(OUT, name), { force: true })

let scratch
let live
// the session's close, which startSession hands over as soon as its tmux has started
let closeSession
let recorderServer
// the signal a stop sent this check, once its handler has run
let stopped
const children = new Set()
// What the check started, stopped, the session's debug log kept beside the record, and its scratch folder removed
// (tidyRun, whose removal never throws): what could not be removed, in words, or null.
const tidyUp = () => tidyRun({ close: closeSession, children, server: recorderServer, scratch, out: OUT })
function record(result) {
  writeFileSync(RECORD, JSON.stringify(result, null, 2))
  console.log(`install check: ${result.status}${result.why ? `: ${result.why}` : ''}`)
}
function finish(result) {
  const done = withLeftover(result, tidyUp())
  for (const claim of done.claims ?? []) console.log(`${claim.ok ? 'passed' : 'FAILED'}  ${claim.words}`)
  record(done)
  process.exit(done.status === 'failed' ? 1 : 0)
}

// A SKYGGN_INSTALL_NS from the caller's environment is taken out: the run in the namespace is marked by an argument
// alone (runOf), which no environment passes on.
delete process.env.SKYGGN_INSTALL_NS
let run
try { run = runOf(process.argv.slice(2)) } catch (err) { finish({ status: 'failed', why: err.message }) }
// The scratch folder: made here by hand, or given to the run in the namespace by the check outside, which made it.
// Given, it holds nothing but its tmp folder yet, or it is not the check's own and is let be.
if (run.inside) {
  if (!existsSync(run.scratch) || readdirSync(run.scratch).some(name => name !== 'tmp')) finish({ status: 'failed', why: `the run in its namespace was given ${run.scratch}, which is not an empty scratch folder of the check's` })
  scratch = run.scratch
} else {
  scratch = mkdtempSync(join(tmpdir(), SCRATCH_PREFIX))
}
// Every child from here, the build's own temp folders among what it writes, has its TMPDIR in the scratch folder.
mkdirSync(join(scratch, 'tmp'), { recursive: true })
process.env.TMPDIR = join(scratch, 'tmp')

const missing = toolsMissing()
  || (spawnSync('git', ['--version']).status !== 0 ? 'git is not installed' : '')
  || (spawnSync('pgrep', ['-f', '^skyggn no such process$']).error ? 'pgrep is not installed' : '')
if (missing) finish({ status: 'skipped', why: missing })
const repo = repoOf(MANIFEST)
if (!repo) finish({ status: 'failed', why: `plugin.json's repository is not one on GitHub: ${MANIFEST.repository}` })

// Into a network namespace with loopback alone, as this same user, where the whole chain works: the same check again
// in it, given the scratch folder. A check inside that ends with no record leaves this one to write it.
// A break waits a moment before its record (breakLater): a stop sent to the whole group also ends a git step, and
// that stop's handler runs first and records it as the stop.
const broken = err => breakLater(err, { stoppedBy: () => stopped, finish })
if (run.inside) {
  await check(true).catch(broken)
} else {
  const uid = process.getuid()
  const gid = process.getgid()
  if (spawnSync('unshare', nsArgs(uid, gid, ['true'])).status === 0) {
    const child = spawn('unshare', nsArgs(uid, gid, insideArgs(process.execPath, fileURLToPath(import.meta.url), scratch)), { stdio: 'inherit' })
    // a stop reaches the check inside, which tidies up and writes its record
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal))
    // Ended with no record, as by a SIGKILL: every step of the chain execs, so the child's id is the check inside's,
    // and its session's tmux server is named by it. insideEnded hands afterInside the stop of that server, the tidy-up
    // and the record's write: the server stopped, then the scratch folder removed, then the record written, which
    // names the folder if it could not go.
    child.on('close', (code, signal) => process.exit(insideEnded({ code, signal, pid: child.pid, record: RECORD, tidy: tidyUp, write: record })))
  } else {
    await check(false).catch(broken)
  }
}

async function check(inside) {
  if (inside && Object.keys(networkInterfaces()).some(n => n !== 'lo')) finish({ status: 'failed', why: 'in its namespace, a network other than loopback is there' })
  const guard = inside ? GUARD.namespace : GUARD.git
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stopped = signal; finish({ status: 'failed', why: `stopped by ${signal}` }) })
  process.on('uncaughtException', broken)
  setTimeout(() => finish({ status: 'failed', why: `the check ran past its bound of ${LIMIT_MS / 60_000} minutes and was stopped` }), LIMIT_MS).unref()

  const home = join(scratch, 'home')
  const config = join(scratch, 'config')
  const stubs = join(scratch, 'bin')
  const work = join(scratch, 'work')
  const bare = join(scratch, 'repo.git')
  for (const d of [home, config, stubs, work]) mkdirSync(d)
  const askedLog = join(scratch, 'package-manager-calls.log')
  for (const name of STAND_INS) writeFileSync(join(stubs, name), standIn(name, askedLog), { mode: 0o755 })
  writeFileSync(join(home, '.gitconfig'), gitRules(repo, bare))
  // every child from here: the throwaway home, git's config that file alone and its protocol local paths alone, the
  // stand-ins first, TMPDIR in the scratch folder; the person's own CLAUDE, ANTHROPIC, GIT and XDG settings out
  for (const k of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC|GIT_|XDG_)/.test(k)) delete process.env[k]
  Object.assign(process.env, {
    HOME: home, TMPDIR: join(scratch, 'tmp'), XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), XDG_DATA_HOME: join(home, '.local/share'),
    GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0',
    PATH: `${stubs}:${process.env.PATH}`,
  })
  const gitRun = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' })
  const git = (cwd, ...args) => {
    const r = gitRun(cwd, args)
    // a step a signal ended says the signal (gitFailed)
    if (r.status !== 0) throw new Error(gitFailed(args, r))
    return r.stdout
  }

  // The tree as a commit would hold it, as scripts/ci-builds.sh copies it: in a git checkout, the files git lists,
  // all of them committed (addArgs); outside one, the whole folder, less what .gitignore names. Then a commit of it
  // made for this run alone, and the local repo whose head it is. mod/'s listing is read from that commit, never
  // from the folder.
  const top = gitRun(ROOT, ['rev-parse', '--show-toplevel'])
  const checkout = top.status === 0 && realpathSync(top.stdout.trim()) === realpathSync(ROOT)
  if (checkout) copyFiles(ROOT, work, treeFiles(git(ROOT, ...TREE_FILES_ARGS)))
  else copyWhole(ROOT, work)
  git(work, 'init', '-q', '-b', 'main')
  git(work, ...addArgs(checkout))
  git(work, '-c', 'user.name=skyggn install check', '-c', 'user.email=install-check@example.invalid', 'commit', '-q', '-m', `install check ${process.pid} ${Date.now()}`)
  const fresh = git(work, 'rev-parse', 'HEAD').trim()
  git(scratch, 'clone', '-q', '--bare', '--no-local', work, bare)
  const shipped = commitListing(git(work, ...SHIPPED_ARGS))

  // The recorder: one answer for the install's server, made before it, and the session's own. It counts each
  // request and answers it with an error.
  const requests = []
  const recorder = (req, _body, res) => {
    requests.push(`${req.method} ${req.url}`)
    res.writeHead(503, { 'content-type': 'application/json' })
    res.end('{"type":"error","error":{"type":"api_error","message":"recorder"}}')
  }
  recorderServer = createServer((req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => recorder(req, body, res))
  })
  await new Promise(done => recorderServer.listen(0, '127.0.0.1', done))
  const { port } = recorderServer.address()

  // The install by name, in a child this process waits for without blocking, so the recorder can answer.
  const install = await new Promise(done => {
    let out = ''
    let ended = false
    const end = code => { if (!ended) { ended = true; clearTimeout(timer); done({ code, out }) } }
    const child = spawn(CLAUDE, installArgs(MANIFEST, repo), { cwd: home, env: installEnv(process.env, { config, port }), stdio: ['ignore', 'pipe', 'pipe'] })
    children.add(child)
    const timer = setTimeout(() => child.kill('SIGKILL'), COMMAND_MS)
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { out += chunk })
    child.on('error', err => { out += `${err.message}\n`; end(err.code ?? 'an error') })
    child.on('close', (code, signal) => { children.delete(child); end(code ?? signal) })
  })
  writeFileSync(join(OUT, 'install.install.txt'), install.out)
  const cache = join(config, 'plugins/cache', MARKET.name, MANIFEST.name)
  const versions = existsSync(cache) ? readdirSync(cache) : []
  const copy = versions.length === 1 ? listing(join(cache, versions[0])) : null
  let known
  try { known = JSON.parse(readFileSync(join(config, 'plugins/known_marketplaces.json'), 'utf8')) } catch {}
  const folder = cloneFolder(config, MARKET.name, known)
  // the folder's own repo alone: one with no .git of its own is no clone
  const head = existsSync(join(folder, '.git')) ? gitRun(folder, ['rev-parse', 'HEAD']) : undefined
  const clone = { folder, head: head?.status === 0 ? head.stdout.trim() || null : null }

  // One session on that config, no --plugin-dir: the copy installed is the one that loads.
  let foot = []
  let broke
  try {
    live = await startSession(null, recorder, ['--debug-file', join(scratch, 'debug.log')], {}, { cwd: home, config, onStart: close => { closeSession = close } })
    const screen = await live.openPane()
    writeFileSync(join(OUT, 'install.session.txt'), screen)
    foot = [...new Set(screen.match(/skyggn \d+\.\d+\.\d+/g) ?? [])]
  } catch (err) {
    broke = String(err?.message ?? err).split('\n')[0]
    try { writeFileSync(join(OUT, 'install.session.txt'), live?.capture() ?? String(err?.message ?? err)) } catch {}
  } finally {
    try { closeSession?.() } catch {}
    closeSession = undefined
    live = undefined
  }
  recorderServer.close()
  recorderServer = undefined

  // What still runs of what the check started: a process with the scratch folder on its line, but this one (leftOf).
  await wait(1000)
  const left = leftOf(spawnSync('pgrep', ['-f', scratch], { encoding: 'utf8' }), process.pid)
  const asked = existsSync(askedLog) ? readFileSync(askedLog, 'utf8').trim().split('\n').filter(Boolean) : []
  const modelRequests = requests.filter(r => /\/v1\/messages/.test(r) && !/count_tokens/.test(r)).length
  finish({ ...judgeInstall({ version: VERSION, fresh, install, versions, shipped, copy, clone, asked, foot, modelRequests, left, guard, broke }), engine: CLAUDE })
}
