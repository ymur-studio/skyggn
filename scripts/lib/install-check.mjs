// The install check's pure part (scripts/install-check.mjs): the line that installs skyggn by name, the git rules
// that answer for GitHub's address, the tree's files as a commit holds them, the listings of mod/ in that commit and
// of the installed copy, the namespace's argument list and the argument that marks the run in it, the guard's words,
// the install's environment, the scratch folder's removal, the check's tidy-up, what the check outside does when the
// one inside has ended and what it hands that step, the words of a git step or a break, and what one run's facts come
// to, claim by claim. Held by scripts/specs/install-check.spec.mjs.
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

import { sessionCommand, stopServer } from './session.mjs'

// What Claude Code itself writes at the top of a copy it installed: the mark that a session uses it. It does not ship.
export const CLAUDE_MARKS = ['.in_use']

// What an install must find in mod/ as the commit holds it: the hooks file and the manifest.
export const MUST_SHIP = ['.claude-plugin/plugin.json', 'hooks/hooks.json']

// The stand-ins first on the PATH: each package manager Claude Code may ask.
export const STAND_INS = ['npm', 'npx', 'bun']

// What never goes into the commit made for a run: git's own folder, the run's records, the packages and the
// engine's types. The tree's .gitignore leaves out the rest when the commit is made.
export const LEFT_OUT = ['.git', '.ci', 'node_modules', '.claude-plugin/types', 'mod/.claude-plugin/types']

// git's arguments: the tree's files in a checkout (tracked, and untracked but not ignored), as scripts/ci-builds.sh
// copies them; and mod/'s files in the commit, one entry each, its mode, object id and path.
export const TREE_FILES_ARGS = ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
export const SHIPPED_ARGS = ['ls-tree', '-r', '-z', 'HEAD', '--', 'mod']

// git's arguments that stage the copy for the run's commit. A copy from a checkout holds exactly the files git
// listed, a tracked file that .gitignore names among them, so all of it goes in (-f). A plain copy leaves out what
// .gitignore names.
export const addArgs = checkout => (checkout ? ['add', '-A', '-f'] : ['add', '-A'])

// The repository a manifest names, as owner/name, or undefined when it is not one on GitHub.
export const repoOf = manifest => String(manifest?.repository ?? '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/)?.[1]

// The line that installs skyggn by name, `claude plugin install <name> --marketplace <owner/name>`, as argv.
export const installArgs = (manifest, repo = repoOf(manifest)) => ['plugin', 'install', manifest.name, '--marketplace', repo]

// A git config that answers each address of the repository on GitHub, by HTTPS and by SSH, with the local repo at
// `bare`. The check also holds git's protocol to local paths (GIT_ALLOW_PROTOCOL=file).
export function gitRules(repo, bare) {
  const from = [`https://github.com/${repo}.git`, `https://github.com/${repo}`, `git@github.com:${repo}.git`, `ssh://git@github.com/${repo}.git`]
  return `[url "${bare}"]\n${from.map(a => `\tinsteadOf = ${a}\n`).join('')}`
}

// unshare's arguments for a network namespace with loopback alone, as this same user, that then runs `command`
// (an argv). The check's test of the namespace (`true`) and its run of itself again use the same chain.
export function nsArgs(uid, gid, command) {
  if (!Number.isInteger(uid) || uid < 0 || !Number.isInteger(gid) || gid < 0) throw new Error(`a user and a group are whole numbers: not ${uid} and ${gid}`)
  if (!Array.isArray(command) || command.length === 0) throw new Error('the namespace runs a command: give its argv')
  return ['-rn', 'sh', '-c', `ip link set lo up && exec unshare -U --map-user=${uid} --map-group=${gid} "$@"`, 'sh', ...command]
}

// The check's run of itself in its namespace is marked by this argument after the script's path, then the scratch
// folder the check outside made. An argument, which no environment passes on: a variable the caller set marks nothing.
export const IN_NAMESPACE = '--in-namespace'
// The scratch folder's name begins so, and the run in the namespace takes no other: it removes that folder at its end.
export const SCRATCH_PREFIX = 'skyggn-install-'

// The argv of the check's run of itself in its namespace: node, the script, the mark and the scratch folder.
export const insideArgs = (node, script, scratch) => [node, script, IN_NAMESPACE, scratch]

// What the check's arguments after the script's path say: none, a run by hand ({ inside: false }); the mark and an
// absolute path whose name begins with SCRATCH_PREFIX, the run in its namespace ({ inside: true, scratch }). Anything
// else throws.
export function runOf(args) {
  if (args.length === 0) return { inside: false }
  if (args.length === 2 && args[0] === IN_NAMESPACE && isAbsolute(args[1]) && basename(args[1]).startsWith(SCRATCH_PREFIX)) return { inside: true, scratch: args[1] }
  throw new Error(`the check takes no argument but its own run in its namespace (${IN_NAMESPACE} <its scratch folder>): not ${args.join(' ')}`)
}

// How the network was kept out, as the passed line says it. In a namespace with loopback alone the run is offline.
// Elsewhere GIT_ALLOW_PROTOCOL=file, set for every child in both cases, is the only guard: a git address the rules do
// not answer fails before any connection, and Claude Code's own HTTPS downloads still go out.
export const GUARD = {
  namespace: 'in a network namespace with loopback alone',
  git: "git held to local paths (Claude Code's own downloads still go out): no network namespace can be made here",
}

// What still runs of what the check started, from the result of `pgrep -f <scratch folder>`: each process it found
// but the check's own (`self`), whose run in its namespace names the scratch folder on its line; null when pgrep gave
// no answer. pgrep says 1 when it finds none, and anything else but 0 is no answer.
export function leftOf(seen, self) {
  if (seen?.status !== 0 && seen?.status !== 1) return null
  return String(seen.stdout ?? '').trim().split('\n').filter(Boolean).filter(pid => Number(pid) !== self).map(pid => `process ${pid}`)
}

// The record the check outside the namespace writes when the check inside ended with none.
export const noRecord = (code, signal) => ({ status: 'failed', why: `the check in its network namespace ended with ${signal ? `signal ${signal}` : `exit ${code}`} and wrote no record` })

// How long the removal of the scratch folder tries, and the pause between its tries. A git step of a check that was
// killed can live on for a moment and still write in the folder; it ends by itself.
export const REMOVE_MS = 10_000
export const REMOVE_STEP_MS = 100

// A pause that holds this process for `ms`, so a removal can wait inside a signal's handler too.
const pauseFor = ms => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) }

// The scratch folder removed. It never throws: it tries again, each REMOVE_STEP_MS, for up to REMOVE_MS, and gives
// null once the folder is gone, else the words that name what is left. `remove`, `exists` and `pause` are the
// filesystem's own but where a spec gives its own.
export function removeFolder(folder, { remove = f => rmSync(f, { recursive: true, force: true }), exists = existsSync, pause = pauseFor, bound = REMOVE_MS, step = REMOVE_STEP_MS } = {}) {
  let last
  for (let waited = 0; ; waited += step) {
    try {
      remove(folder)
      if (!exists(folder)) return null
    } catch (err) {
      last = err
    }
    if (waited >= bound) return `the scratch folder ${folder} could not be removed${last ? ` (${last.code ?? last.message})` : ''}`
    pause(step)
  }
}

// A run's record with what could not be removed, `left` (removeFolder's words, or null): such a run fails, and its
// reason names the folder.
export function withLeftover(result, left) {
  if (!left) return result
  return { ...result, status: 'failed', why: result.why ? `${result.why}; ${left}` : left }
}

// What the check outside its namespace does once the check inside has ended, each step an action it is given, and
// the exit code it ends with. With no record: the inside run's tmux server stopped (`stopServer`), then the scratch
// folder removed (`remove`, which never throws and gives what is left or null), then the record written (`write`).
// With a record: the folder removed, and the record read and written again only where the folder could not go.
export function afterInside({ code, signal, recorded, stopServer, remove, read, write }) {
  if (recorded) {
    const left = remove()
    if (!left) return code ?? 1
    let result
    try { result = read() } catch { result = { status: 'failed', why: 'the record of the check in its network namespace could not be read' } }
    write(withLeftover(result, left))
    return 1
  }
  try { stopServer() } catch {}
  const left = remove()
  write(withLeftover(noRecord(code, signal), left))
  return 1
}

// The check's tidy-up: the session's close (`close`, the one startSession handed over), each child it started
// killed, the recorder (`server`) closed, the session's debug log kept in `out` as install.debug.log, then the scratch
// folder removed. It gives what the removal gives: null once the folder is gone, else the words that name what is
// left. With no scratch folder yet it removes nothing and gives null. `remove` is removeFolder but where a spec gives
// its own.
export function tidyRun({ close, children = [], server, scratch, out, remove = removeFolder }) {
  try { close?.() } catch {}
  for (const child of children) child.kill('SIGKILL')
  try { server?.close() } catch {}
  if (!scratch) return null
  try { if (existsSync(join(scratch, 'debug.log'))) copyFileSync(join(scratch, 'debug.log'), join(out, 'install.debug.log')) } catch {}
  return remove(scratch)
}

// What the check outside its namespace hands afterInside once the check inside, process `pid`, has ended with `code`
// or `signal`: whether its record at `record` is there, a stop of its tmux server by that server's name
// (skyggn-ci-<pid>), the tidy-up (`tidy`, which gives what tidyRun gives), the record read from `record`, and
// `write`. It gives afterInside's exit code. `stop` is scripts/lib/session.mjs's stopServer but where a spec gives its
// own.
export function insideEnded({ code, signal, pid, record, tidy, write, stop = stopServer }) {
  return afterInside({
    code, signal, recorded: existsSync(record),
    stopServer: () => stop(`skyggn-ci-${pid}`),
    remove: tidy,
    read: () => JSON.parse(readFileSync(record, 'utf8')),
    write,
  })
}

// A git step's name in its arguments: the first that is no option and no value of -c.
const gitStep = args => args.find((a, i) => !a.startsWith('-') && args[i - 1] !== '-c') ?? 'step'

// The words of a git step that did not end well, from spawnSync's result `r`: ended by a signal, or failed with the
// first line it printed, else its exit.
export function gitFailed(args, r) {
  if (r?.signal) return `git ${gitStep(args)} ended by ${r.signal}`
  const said = String(r?.stderr || r?.stdout || r?.error?.message || '').trim().split('\n')[0]
  return `git ${gitStep(args)} failed: ${said || `exit ${r?.status}`}`
}

// The record of a check that threw: stopped by the signal it was sent (`stopped`), where it was sent one, else broke.
export const brokeRecord = (err, stopped) => ({ status: 'failed', why: stopped ? `stopped by ${stopped}` : `the check itself broke: ${String(err?.message ?? err)}` })

// How long a break waits before its record is written. A stop sent to the whole group (as `timeout` sends it) also
// ends the child that broke; its handler in this process runs within that wait, and the record says the stop.
export const STOP_WAIT_MS = 300

// A break, recorded after STOP_WAIT_MS: `finish` is given brokeRecord's record, with the stop `stoppedBy()` names then.
export function breakLater(err, { stoppedBy, finish, wait = STOP_WAIT_MS, timer = setTimeout }) {
  timer(() => finish(brokeRecord(err, stoppedBy())), wait)
}

// The fake key a session gets (scripts/lib/session.mjs), read from its command line.
export const SESSION_KEY = /ANTHROPIC_API_KEY=(\S+)/.exec(sessionCommand({ config: '-', port: 0, root: null }))[1]

// The environment of `claude plugin install`: `env`, then the throwaway config, the session's fake key and the
// recorder at `port` as the API's address, and telemetry and other outside traffic off.
export const installEnv = (env, { config, port }) => ({
  ...env,
  CLAUDE_CONFIG_DIR: config,
  ANTHROPIC_API_KEY: SESSION_KEY,
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
  DISABLE_TELEMETRY: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
})

// A stand-in package manager: it appends `<name> <args>` to `log` and exits 1.
export function standIn(name, log) {
  if (log.includes("'")) throw new Error(`the stand-in's log path holds no ': ${log}`)
  return `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> '${log}'\nexit 1\n`
}

// Whether a path is one LEFT_OUT names, or under one.
const leftOut = rel => LEFT_OUT.some(p => rel === p || rel.startsWith(`${p}/`))

// The tree's files from git's TREE_FILES_ARGS output in a checkout, those LEFT_OUT names gone.
export const treeFiles = out => out.split('\0').filter(Boolean).filter(rel => !leftOut(rel))

// The files `rels` copied from `from` to `to`, a link as a link. One listed but gone from the folder (deleted, still
// in the index) is left out, as scripts/ci-builds.sh leaves it.
export function copyFiles(from, to, rels) {
  for (const rel of rels) {
    const src = join(from, rel)
    let st
    try { st = lstatSync(src) } catch { continue }
    if (st.isDirectory()) continue
    mkdirSync(dirname(join(to, rel)), { recursive: true })
    if (st.isSymbolicLink()) symlinkSync(readlinkSync(src), join(to, rel))
    else copyFileSync(src, join(to, rel))
  }
}

// The whole folder copied, links as links, but what LEFT_OUT names: the copy outside a git checkout.
export function copyWhole(from, to) {
  cpSync(from, to, { recursive: true, verbatimSymlinks: true, filter: src => !leftOut(relative(from, src)) })
}

// git's object id of a blob with these bytes.
export const blobId = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')

// mod/'s files in the commit, from git's SHIPPED_ARGS output: { path under mod/: 'blob <id>' }, 'link <id>' for a link
// (the id of its target's text), and '<type> <id>' for anything else.
export function commitListing(out) {
  const files = {}
  for (const entry of out.split('\0').filter(Boolean)) {
    const [head, path] = entry.split('\t')
    const [mode, type, id] = head.split(' ')
    if (!path?.startsWith('mod/')) continue
    files[path.slice(4)] = mode === '120000' ? `link ${id}` : `${type} ${id}`
  }
  return files
}

// A folder's files, each by its path from the folder, in commitListing's words: 'blob <id>' for a file, and
// 'link <id>' for a link, the id of its target's text.
export function listing(dir) {
  const out = {}
  const walk = rel => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const at = rel ? `${rel}/${e.name}` : e.name
      const st = lstatSync(join(dir, at))
      if (st.isSymbolicLink()) out[at] = `link ${blobId(Buffer.from(readlinkSync(join(dir, at))))}`
      else if (st.isDirectory()) walk(at)
      else out[at] = `blob ${blobId(readFileSync(join(dir, at)))}`
    }
  }
  walk('')
  return out
}

// Where Claude Code keeps its clone of the marketplace `name`: the installLocation known_marketplaces.json gives
// it (`known`, that file's value, or undefined), else plugins/marketplaces/<name> under the config.
export function cloneFolder(config, name, known) {
  const at = known?.[name]?.installLocation
  return typeof at === 'string' && at ? resolve(config, 'plugins', at) : join(config, 'plugins/marketplaces', name)
}

// How the installed copy differs from what ships, one line each: a file missing, one more (but Claude Code's own
// marks at the copy's top), one whose bytes differ, or a link. Both are listings.
export function copyWrong(shipped, copy) {
  const out = []
  for (const path of Object.keys(shipped).sort()) {
    if (!(path in copy)) out.push(`${path} is missing from the copy`)
    else if (copy[path] !== shipped[path]) out.push(`${path} differs in the copy`)
  }
  for (const path of Object.keys(copy).sort()) {
    if (!(path in shipped) && !CLAUDE_MARKS.includes(path)) out.push(`${path} is in the copy and not in mod/`)
    if (copy[path].startsWith('link ')) out.push(`${path} is a link in the copy`)
  }
  return out
}

const FULL_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

// What one run's facts come to: { status, why, claims }. `facts`:
//   version     the tree's manifest version; `fresh` the id of the commit made for this run
//   install     { code } of `claude plugin install`; `versions` the folders under the cache's plugin folder
//   shipped     mod/'s listing in that commit; `copy` the installed copy's listing, or null when there is none
//   clone       { folder, head }: where Claude Code's clone of the marketplace is, and its head, or null
//   asked       each line a stand-in package manager wrote: one a call
//   foot        each `skyggn <version>` the session's screen showed; `modelRequests` the requests for a model
//   left        what still runs of what the check started, or null when it was not read; `guard` how the
//               network was kept out
//   broke       why the session could not be read, if it could not
export function judgeInstall(facts) {
  const { version, fresh, install, versions, shipped, copy, clone, asked, foot, modelRequests, left, guard, broke } = facts
  const lacks = MUST_SHIP.filter(p => !(p in shipped))
  const differs = copy ? copyWrong(shipped, copy) : []
  const full = typeof fresh === 'string' && FULL_ID.test(fresh)
  const footOk = !broke && foot.length === 1 && foot[0] === `skyggn ${version}`
  const claims = [
    { ok: install.code === 0, words: `claude plugin install ended with exit ${install.code}` },
    {
      ok: full && clone.head === fresh,
      words: !full ? `the commit made for this run is not a full object id: ${fresh ?? 'none'}`
        : clone.head === fresh ? `the marketplace's clone in ${clone.folder} is at the commit made for this run`
        : `the marketplace's clone in ${clone.folder} is at ${clone.head ?? 'nothing'}, not at the commit made for this run`,
    },
    { ok: versions.length === 1 && versions[0] === version, words: `the cache holds ${versions.length === 1 ? `one copy, ${versions[0]}` : `${versions.length} copies (${versions.join(', ') || 'none'})`}, and the tree is ${version}` },
    {
      ok: lacks.length === 0 && Boolean(copy) && differs.length === 0,
      words: lacks.length ? `mod/ in the commit lacks ${lacks.join(' and ')}`
        : !copy ? 'no installed copy to compare'
        : differs.length ? `the copy is not mod/: ${differs.slice(0, 5).join('; ')}${differs.length > 5 ? `; and ${differs.length - 5} more` : ''}`
        : `the copy is mod/ file for file, ${Object.keys(shipped).length} files`,
    },
    { ok: asked.length === 0, words: asked.length ? `a package manager was asked: ${asked.slice(0, 3).join('; ')}` : 'no package manager asked' },
    { ok: footOk, words: broke ? `the session: ${broke}` : `the pane's foot says ${foot.length ? foot.join(', ') : 'no version'}${footOk ? '' : `, not skyggn ${version}`}` },
    { ok: modelRequests === 0, words: modelRequests === 0 ? 'no model request' : `model requests: ${modelRequests}` },
    { ok: Array.isArray(left) && left.length === 0, words: !Array.isArray(left) ? 'what still runs was not read' : left.length ? `still running: ${left.join(', ')}` : 'nothing left running' },
  ]
  const failed = claims.filter(c => !c.ok)
  if (failed.length) return { status: 'failed', why: failed.map(c => c.words).join('; '), claims }
  return { status: 'passed', why: `${Object.keys(shipped).length} files, equal to mod/; no package manager asked; the foot says skyggn ${version}; ${guard}`, claims }
}
