// The install check's pure part (scripts/lib/install-check.mjs): the install line, git's rules, the namespace's
// chain and the argument that marks the run in it, the install's environment, the tree as a commit holds it and mod/'s
// listing read from that commit (in scratch git repos), the installed copy held to it file for file, what still runs,
// the scratch folder's removal, the check's tidy-up, what the check outside does when the one inside has ended and
// what it hands that step, the words of a git step a signal ended and of a stop that ended one, and what each run's
// facts come to; and, read from the script, how it ties them up. The check itself starts Claude Code and runs in CI's
// sessions part.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  CLAUDE_MARKS, GUARD, IN_NAMESPACE, LEFT_OUT, MUST_SHIP, REMOVE_MS, REMOVE_STEP_MS, SCRATCH_PREFIX, SESSION_KEY, SHIPPED_ARGS, STAND_INS, STOP_WAIT_MS, TREE_FILES_ARGS,
  addArgs, afterInside, blobId, breakLater, brokeRecord, cloneFolder, commitListing, copyFiles, copyWhole, copyWrong, gitFailed, gitRules, insideArgs, insideEnded, installArgs, installEnv, judgeInstall, leftOf, listing, noRecord, nsArgs, removeFolder, repoOf, runOf, standIn, tidyRun, treeFiles, withLeftover,
} from '../lib/install-check.mjs'
import { sessionCommand } from '../lib/session.mjs'
import { callerEnv } from './fakes.mjs'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const MANIFEST = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/plugin.json'), 'utf8'))
const V = MANIFEST.version
const FRESH = 'a'.repeat(40)
const SHIPPED = { '.claude-plugin/plugin.json': 'blob 01', 'hooks/hooks.json': 'blob 02', 'hooks/register.tsx': 'blob 03', 'types/index.d.ts': 'blob 04', 'README.md': 'blob 05', LICENSE: 'blob 06', NOTICE: 'blob 07' }
const FOLDER = '/c/plugins/marketplaces/skyggn'
// A run in which everything held: the copy is mod/ and Claude Code's mark that a session uses it.
const GREEN = {
  version: V, fresh: FRESH, install: { code: 0, out: 'Successfully installed plugin: skyggn@skyggn (scope: user)' }, versions: [V],
  shipped: SHIPPED, copy: { ...SHIPPED, '.in_use': 'blob ff' }, clone: { folder: FOLDER, head: FRESH }, asked: [], foot: [`skyggn ${V}`], modelRequests: 0, left: [],
  guard: GUARD.namespace,
}
const run = change => { const f = structuredClone(GREEN); change(f); return judgeInstall(f) }
const failedOn = r => r.claims.filter(c => !c.ok).map(c => c.words)

// git in a scratch folder, with no config of the person's and a made-up author.
const GIT_ENV = callerEnv({ GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' })
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: GIT_ENV })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout
}
// The check's steps after the copy: a commit of `work` (a copy from a checkout, or a plain one), and mod/'s listing
// read from it.
const commitOf = (work, checkout = false) => {
  git(work, 'init', '-q', '-b', 'main')
  git(work, ...addArgs(checkout))
  git(work, '-c', 'user.name=spec', '-c', 'user.email=spec@example.invalid', 'commit', '-q', '-m', 'spec')
  return commitListing(git(work, ...SHIPPED_ARGS))
}
const scratchOf = () => mkdtempSync(join(tmpdir(), 'skyggn-install-spec-'))

test('the install line and the git rules come from the manifest\'s repository, by HTTPS and by SSH, to the local repo alone', () => {
  assert.equal(repoOf(MANIFEST), 'ymur-studio/skyggn')
  assert.deepEqual(installArgs(MANIFEST), ['plugin', 'install', 'skyggn', '--marketplace', 'ymur-studio/skyggn'])
  // the line that installs skyggn by name in the README's shell sentence is the same words
  assert.ok(readFileSync(join(ROOT, 'README.md'), 'utf8').includes(`\`claude ${installArgs(MANIFEST).join(' ')}\``))
  const rules = gitRules('ymur-studio/skyggn', '/w/repo.git')
  assert.equal(rules, '[url "/w/repo.git"]\n\tinsteadOf = https://github.com/ymur-studio/skyggn.git\n\tinsteadOf = https://github.com/ymur-studio/skyggn\n\tinsteadOf = git@github.com:ymur-studio/skyggn.git\n\tinsteadOf = ssh://git@github.com/ymur-studio/skyggn.git\n')
  // a repository not on GitHub, or not one, gives none
  for (const repository of ['https://gitlab.com/a/b', 'https://github.com/a', 'https://github.com/a/b/c', undefined]) assert.equal(repoOf({ repository }), undefined, String(repository))
})

test('the namespace\'s test and the check run in it are one chain, loopback up and the same user, with only the command after it', () => {
  const chain = ['-rn', 'sh', '-c', 'ip link set lo up && exec unshare -U --map-user=1000 --map-group=1001 "$@"', 'sh']
  assert.deepEqual(nsArgs(1000, 1001, ['true']), [...chain, 'true'])
  assert.deepEqual(nsArgs(1000, 1001, insideArgs('/n/node', '/t/install-check.mjs', '/s/skyggn-install-ab12')), [...chain, '/n/node', '/t/install-check.mjs', '--in-namespace', '/s/skyggn-install-ab12'])
  // root's own ids are whole numbers too
  assert.deepEqual(nsArgs(0, 0, ['true']).slice(3, 4), ['ip link set lo up && exec unshare -U --map-user=0 --map-group=0 "$@"'])
  for (const [uid, gid, command] of [[-1, 1000, ['true']], [1000, '1000; true', ['true']], [1000, 1000, []], [1000, 1000, 'true']]) assert.throws(() => nsArgs(uid, gid, command), /whole numbers|give its argv/, `${uid} ${gid} ${command}`)
  // the check outside, when the one inside wrote no record
  assert.deepEqual(noRecord(137, null), { status: 'failed', why: 'the check in its network namespace ended with exit 137 and wrote no record' })
  assert.deepEqual(noRecord(null, 'SIGKILL'), { status: 'failed', why: 'the check in its network namespace ended with signal SIGKILL and wrote no record' })
})

test('the run in the namespace is marked by an argument and its scratch folder, never by the environment; any other argument is refused', () => {
  assert.equal(IN_NAMESPACE, '--in-namespace')
  assert.equal(SCRATCH_PREFIX, 'skyggn-install-')
  assert.deepEqual(runOf([]), { inside: false })
  assert.deepEqual(runOf(insideArgs('/n/node', '/t/install-check.mjs', '/s/skyggn-install-ab12').slice(2)), { inside: true, scratch: '/s/skyggn-install-ab12' })
  // a variable of the caller's marks nothing: the arguments alone say it
  const had = process.env.SKYGGN_INSTALL_NS
  process.env.SKYGGN_INSTALL_NS = '1'
  try { assert.deepEqual(runOf([]), { inside: false }) } finally { if (had === undefined) delete process.env.SKYGGN_INSTALL_NS; else process.env.SKYGGN_INSTALL_NS = had }
  // the mark with no folder, a relative one, one not named as the check names its own, or more, is refused
  for (const args of [['--in-namespace'], ['--in-namespace', 'skyggn-install-ab12'], ['--in-namespace', '/home/you'], ['--in-namespace', '/s/skyggn-install-ab12', 'x'], ['--help'], ['SKYGGN_INSTALL_NS=1']]) {
    assert.throws(() => runOf(args), /takes no argument but its own run in its namespace/, args.join(' '))
  }
})

test('what still runs is each process pgrep found with the scratch folder on its line, but the check\'s own; no answer is none read', () => {
  assert.deepEqual(leftOf({ status: 1, stdout: '' }, 4242), [])
  // the check in its namespace names the scratch folder on its own line
  assert.deepEqual(leftOf({ status: 0, stdout: '4242\n' }, 4242), [])
  assert.deepEqual(leftOf({ status: 0, stdout: '4242\n5151\n6161\n' }, 4242), ['process 5151', 'process 6161'])
  assert.deepEqual(leftOf({ status: 0, stdout: '5151\n' }, 4242), ['process 5151'])
  for (const seen of [{ status: 2, stdout: '' }, { status: null, stdout: '' }, undefined]) assert.equal(leftOf(seen, 4242), null, JSON.stringify(seen))
})

test('the install talks to the recorder with the session\'s fake key, in the throwaway config; the stand-ins note each call and fail', () => {
  const env = installEnv({ PATH: '/b:/usr/bin', HOME: '/h' }, { config: '/c', port: 4321 })
  assert.deepEqual(env, { PATH: '/b:/usr/bin', HOME: '/h', CLAUDE_CONFIG_DIR: '/c', ANTHROPIC_API_KEY: SESSION_KEY, ANTHROPIC_BASE_URL: 'http://127.0.0.1:4321', DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' })
  // the same key, address, config and switches a session's command line gives
  const line = sessionCommand({ config: '/c', port: 4321, root: null })
  for (const name of ['CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'DISABLE_TELEMETRY', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC']) assert.ok(line.includes(` ${name}=${env[name]} `), name)
  assert.match(SESSION_KEY, /^sk-ant-skyggn-ci-fake-key-/)
  assert.deepEqual(STAND_INS, ['npm', 'npx', 'bun'])
  const dir = scratchOf()
  try {
    const log = join(dir, 'calls.log')
    for (const name of STAND_INS) {
      writeFileSync(join(dir, name), standIn(name, log), { mode: 0o755 })
      assert.equal(spawnSync(join(dir, name), ['install', '--omit=dev']).status, 1, name)
    }
    assert.deepEqual(readFileSync(log, 'utf8').split('\n').filter(Boolean), ['npm install --omit=dev', 'npx install --omit=dev', 'bun install --omit=dev'])
    assert.throws(() => standIn('npm', "/t/it's.log"), /holds no '/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the marketplace\'s clone is the folder known_marketplaces.json names, else plugins/marketplaces/<name>', () => {
  assert.equal(cloneFolder('/c', 'skyggn', { skyggn: { source: { source: 'github', repo: 'ymur-studio/skyggn' }, installLocation: '/c/plugins/marketplaces/skyggn-2' } }), '/c/plugins/marketplaces/skyggn-2')
  // a place given from the plugins folder is read from there
  assert.equal(cloneFolder('/c', 'skyggn', { skyggn: { installLocation: 'marketplaces/skyggn-3' } }), '/c/plugins/marketplaces/skyggn-3')
  for (const known of [undefined, {}, { other: { installLocation: '/c/x' } }, { skyggn: { installLocation: 7 } }, { skyggn: { installLocation: '' } }]) assert.equal(cloneFolder('/c', 'skyggn', known), '/c/plugins/marketplaces/skyggn', JSON.stringify(known))
})

test('mod/\'s listing is read from the commit made of the tree: what the tree ignores is not in it, a tracked or new file is, in a checkout or a plain folder', () => {
  const dir = scratchOf()
  try {
    // a checkout of a tree with the tree's own .gitignore, one tracked file in mod/, one tracked though .gitignore names
    // it (added by force), one new, and two it ignores
    const tree = join(dir, 'tree')
    mkdirSync(join(tree, 'mod/hooks'), { recursive: true })
    mkdirSync(join(tree, 'mod/.claude-plugin'), { recursive: true })
    writeFileSync(join(tree, '.gitignore'), readFileSync(join(ROOT, '.gitignore')))
    writeFileSync(join(tree, 'mod/hooks/hooks.json'), '{"modules":["./register.tsx"]}\n')
    writeFileSync(join(tree, 'README.md'), 'top\n')
    writeFileSync(join(tree, 'mod/hooks/kept.actual.txt'), 'kept\n')
    git(tree, 'init', '-q', '-b', 'main')
    git(tree, 'add', '-A')
    assert.equal(git(tree, 'ls-files', 'mod/hooks/kept.actual.txt'), '')
    git(tree, 'add', '-f', 'mod/hooks/kept.actual.txt')
    git(tree, '-c', 'user.name=spec', '-c', 'user.email=spec@example.invalid', 'commit', '-q', '-m', 'tree')
    writeFileSync(join(tree, 'mod/.claude-plugin/plugin.json'), '{"name":"skyggn"}\n')
    writeFileSync(join(tree, 'mod/tsconfig.json'), '{}\n')
    writeFileSync(join(tree, 'mod/hooks/.DS_Store'), 'x')
    mkdirSync(join(tree, 'mod/.claude-plugin/types'), { recursive: true })
    writeFileSync(join(tree, 'mod/.claude-plugin/types/engine.d.ts'), 'x')
    const want = ['.claude-plugin/plugin.json', 'hooks/hooks.json']

    // in a checkout: the files git lists, copied, and every one of them in the commit, the one added by force too
    const listed = treeFiles(git(tree, ...TREE_FILES_ARGS))
    assert.deepEqual(listed.sort(), ['.gitignore', 'README.md', 'mod/.claude-plugin/plugin.json', 'mod/hooks/hooks.json', 'mod/hooks/kept.actual.txt'])
    const fromCheckout = join(dir, 'work-checkout')
    copyFiles(tree, fromCheckout, [...listed, 'mod/gone.ts'])
    const one = commitOf(fromCheckout, true)
    assert.deepEqual(Object.keys(one).sort(), [...want, 'hooks/kept.actual.txt'])
    assert.deepEqual(addArgs(true), ['add', '-A', '-f'])
    assert.deepEqual(addArgs(false), ['add', '-A'])
    // outside a checkout: the whole folder, .git left out, and the commit leaves out what .gitignore names, there being
    // no list of what the tree tracks
    const fromFolder = join(dir, 'work-folder')
    copyWhole(tree, fromFolder)
    assert.ok(readFileSync(join(fromFolder, 'mod/tsconfig.json'), 'utf8'))
    assert.throws(() => readFileSync(join(fromFolder, '.git/HEAD')))
    assert.throws(() => readFileSync(join(fromFolder, 'mod/.claude-plugin/types/engine.d.ts')))
    const two = commitOf(fromFolder)
    assert.deepEqual(Object.keys(two).sort(), want)
    const { 'hooks/kept.actual.txt': kept, ...oneTracked } = one
    assert.ok(kept)
    assert.deepEqual(two, oneTracked)
    // each entry is git's own id of the file's bytes, as a copy's listing gives it
    assert.equal(one['hooks/hooks.json'], `blob ${git(tree, 'hash-object', 'mod/hooks/hooks.json').trim()}`)
    assert.deepEqual(listing(join(fromCheckout, 'mod')), one)
    assert.deepEqual(MUST_SHIP, want)
    assert.deepEqual(LEFT_OUT, ['.git', '.ci', 'node_modules', '.claude-plugin/types', 'mod/.claude-plugin/types'])
    assert.deepEqual(treeFiles('.ci/x.json\0node_modules/a/b.js\0.claude-plugin/types/t.d.ts\0mod/.claude-plugin/types/t.d.ts\0.cix\0mod/a.ts\0'), ['.cix', 'mod/a.ts'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a folder\'s listing holds each file by git\'s id of its bytes, and a link by its target\'s, as the commit does', () => {
  const dir = scratchOf()
  try {
    mkdirSync(join(dir, 'mod/hooks/look'), { recursive: true })
    writeFileSync(join(dir, 'mod/README.md'), 'a')
    writeFileSync(join(dir, 'mod/hooks/look/kit.ts'), 'b')
    symlinkSync('../README.md', join(dir, 'mod/hooks/readme-link'))
    const l = listing(join(dir, 'mod'))
    assert.deepEqual(Object.keys(l).sort(), ['README.md', 'hooks/look/kit.ts', 'hooks/readme-link'])
    assert.equal(l['README.md'], 'blob 2e65efe2a145dda7ee51d1741299f848e5bf752e')
    assert.equal(blobId(Buffer.from('a')), '2e65efe2a145dda7ee51d1741299f848e5bf752e')
    assert.equal(l['hooks/readme-link'], `link ${blobId(Buffer.from('../README.md'))}`)
    // the commit says the same of each, the link as a link
    assert.deepEqual(commitOf(dir), l)
    // one byte apart, a listing differs
    writeFileSync(join(dir, 'mod/README.md'), 'A')
    assert.notEqual(listing(join(dir, 'mod'))['README.md'], l['README.md'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the copy is held to mod/ file for file: one missing, one more, one changed or a link is said; Claude Code\'s mark at its top is not', () => {
  assert.deepEqual(copyWrong(SHIPPED, GREEN.copy), [])
  assert.deepEqual(CLAUDE_MARKS, ['.in_use'])
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, '.orphaned_at': 'blob fe' }), ['.orphaned_at is in the copy and not in mod/'])
  const { NOTICE, ...noNotice } = SHIPPED
  assert.deepEqual(copyWrong(SHIPPED, noNotice), ['NOTICE is missing from the copy'])
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, 'package.json': 'blob 08' }), ['package.json is in the copy and not in mod/'])
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, 'tests/off.test.tsx': 'blob 09' }), ['tests/off.test.tsx is in the copy and not in mod/'])
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, 'hooks/register.tsx': 'blob 0a' }), ['hooks/register.tsx differs in the copy'])
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, LICENSE: 'link 06' }), ['LICENSE differs in the copy', 'LICENSE is a link in the copy'])
  // the mark is Claude Code's at the copy's top alone: the same name deeper is a file more
  assert.deepEqual(copyWrong(SHIPPED, { ...SHIPPED, 'hooks/.in_use': 'blob ff' }), ['hooks/.in_use is in the copy and not in mod/'])
  // the whole repo copied, as an install of the root would copy it: every path of mod/ is missing
  const whole = Object.fromEntries(Object.entries(SHIPPED).map(([p, h]) => [`mod/${p}`, h]))
  assert.equal(copyWrong(SHIPPED, whole).filter(l => l.endsWith('is missing from the copy')).length, Object.keys(SHIPPED).length)
})

test('a run in which everything held passes, and says the files, the package managers, the foot and the guard', () => {
  const r = judgeInstall(GREEN)
  assert.equal(r.status, 'passed')
  assert.equal(r.why, `7 files, equal to mod/; no package manager asked; the foot says skyggn ${V}; in a network namespace with loopback alone`)
  assert.deepEqual(failedOn(r), [])
  assert.equal(r.claims.length, 8)
  // a commit of a repo with sha256 ids is a full id too
  assert.equal(run(f => { f.fresh = 'c'.repeat(64); f.clone.head = 'c'.repeat(64) }).status, 'passed')
  // the guard's words: offline in a namespace; elsewhere git held to local paths, and Claude Code's own downloads
  // still go out, which the line says and never calls offline
  assert.deepEqual(GUARD, {
    namespace: 'in a network namespace with loopback alone',
    git: "git held to local paths (Claude Code's own downloads still go out): no network namespace can be made here",
  })
  assert.equal(run(f => { f.guard = GUARD.git }).why, `7 files, equal to mod/; no package manager asked; the foot says skyggn ${V}; git held to local paths (Claude Code's own downloads still go out): no network namespace can be made here`)
  assert.doesNotMatch(GUARD.git, /offline/)
})

test('each claim fails the run for its own reason, the rest still holding', () => {
  const lacking = path => f => { delete f.shipped[path]; delete f.copy[path] }
  const cases = [
    [f => { f.install = { code: 1, out: 'Failed to clone' } }, ['claude plugin install ended with exit 1']],
    // the marketplace from anywhere but the local repo: GitHub's commit is never the one made for this run
    [f => { f.clone.head = 'b'.repeat(40) }, [`the marketplace's clone in ${FOLDER} is at ${'b'.repeat(40)}, not at the commit made for this run`]],
    [f => { f.clone.head = null }, [`the marketplace's clone in ${FOLDER} is at nothing, not at the commit made for this run`]],
    // a commit not read is no commit, even where the clone's head says the same
    [f => { f.fresh = null; f.clone.head = null }, ['the commit made for this run is not a full object id: none']],
    [f => { f.fresh = 'abc1234'; f.clone.head = 'abc1234' }, ['the commit made for this run is not a full object id: abc1234']],
    [f => { f.versions = ['0.17.0'] }, [`the cache holds one copy, 0.17.0, and the tree is ${V}`]],
    [f => { f.versions = [V, '0.17.0'] }, [`the cache holds 2 copies (${V}, 0.17.0), and the tree is ${V}`]],
    [f => { f.versions = []; f.copy = null }, [`the cache holds 0 copies (none), and the tree is ${V}`, 'no installed copy to compare']],
    [f => { f.copy['package.json'] = 'blob 08' }, ['the copy is not mod/: package.json is in the copy and not in mod/']],
    [f => { f.copy['.orphaned_at'] = 'blob fe' }, ['the copy is not mod/: .orphaned_at is in the copy and not in mod/']],
    // what ships must hold the hooks file and the manifest, even where the copy lacks them alike
    [lacking('hooks/hooks.json'), ['mod/ in the commit lacks hooks/hooks.json']],
    [lacking('.claude-plugin/plugin.json'), ['mod/ in the commit lacks .claude-plugin/plugin.json']],
    [f => { f.shipped = {}; f.copy = { '.in_use': 'blob ff' } }, ['mod/ in the commit lacks .claude-plugin/plugin.json and hooks/hooks.json']],
    [f => { f.asked = ['npm ci --omit=dev'] }, ['a package manager was asked: npm ci --omit=dev']],
    [f => { f.asked = ['bun install'] }, ['a package manager was asked: bun install']],
    [f => { f.asked = ['npx some-tool'] }, ['a package manager was asked: npx some-tool']],
    [f => { f.foot = ['skyggn 0.17.0'] }, [`the pane's foot says skyggn 0.17.0, not skyggn ${V}`]],
    [f => { f.foot = [] }, [`the pane's foot says no version, not skyggn ${V}`]],
    [f => { f.foot = [`skyggn ${V}`, 'skyggn 0.17.0'] }, [`the pane's foot says skyggn ${V}, skyggn 0.17.0, not skyggn ${V}`]],
    [f => { f.broke = 'timed out waiting for the pane\'s foot' }, ['the session: timed out waiting for the pane\'s foot']],
    [f => { f.modelRequests = 1 }, ['model requests: 1']],
    [f => { f.left = ['process 4242'] }, ['still running: process 4242']],
    [f => { f.left = null }, ['what still runs was not read']],
  ]
  for (const [change, words] of cases) {
    const r = run(change)
    assert.equal(r.status, 'failed', words.join())
    assert.deepEqual(failedOn(r), words)
    assert.equal(r.why, words.join('; '))
  }
  // a copy far from mod/ names five differences and counts the rest
  const many = run(f => { for (let i = 0; i < 8; i++) f.copy[`extra-${i}.ts`] = 'blob 00' })
  assert.match(many.why, /^the copy is not mod\/: (extra-\d\.ts is in the copy and not in mod\/; ){4}extra-4\.ts is in the copy and not in mod\/; and 3 more$/)
})

test('the scratch folder\'s removal never throws: it tries again while something still writes there, and names the folder it could not remove', () => {
  assert.equal(REMOVE_MS, 10_000)
  assert.equal(REMOVE_STEP_MS, 100)
  const notEmpty = () => Object.assign(new Error('ENOTEMPTY: directory not empty'), { code: 'ENOTEMPTY' })
  // a git step still writes for two tries, then has ended: gone at the third try, after two pauses
  const steps = []
  let tries = 0
  let gone = false
  const left = removeFolder('/s/skyggn-install-ab12', {
    remove: () => { tries++; steps.push('remove'); if (tries < 3) throw notEmpty(); gone = true },
    exists: () => !gone, pause: ms => steps.push(`pause ${ms}`),
  })
  assert.equal(left, null)
  assert.deepEqual(steps, ['remove', 'pause 100', 'remove', 'pause 100', 'remove'])
  // a folder that never goes: tried until the bound, then its words, never a throw
  const pauses = []
  const stuck = removeFolder('/s/skyggn-install-ab12', { remove: () => { throw notEmpty() }, exists: () => true, pause: ms => pauses.push(ms) })
  assert.equal(stuck, 'the scratch folder /s/skyggn-install-ab12 could not be removed (ENOTEMPTY)')
  assert.equal(pauses.length, REMOVE_MS / REMOVE_STEP_MS)
  // one the removal leaves with no error is said too
  assert.equal(removeFolder('/s/skyggn-install-cd34', { remove: () => {}, exists: () => true, pause: () => {}, bound: 200 }), 'the scratch folder /s/skyggn-install-cd34 could not be removed')
  // a run with what is left fails and names it; a run with nothing left is as it was
  const passed = { status: 'passed', why: 'all held', claims: [] }
  assert.equal(withLeftover(passed, null), passed)
  assert.deepEqual(withLeftover(passed, stuck), { status: 'failed', why: `all held; ${stuck}`, claims: [] })
  assert.deepEqual(withLeftover({ status: 'skipped', why: 'tmux is not installed' }, stuck), { status: 'failed', why: `tmux is not installed; ${stuck}` })
})

test('removing a folder that is not there gives null at once, with no wait and nothing left', () => {
  const dir = scratchOf()
  try {
    // the normal way in the namespace: the run inside has removed the folder, and the run outside removes it again
    const gone = join(dir, 'skyggn-install-gone')
    const from = Date.now()
    assert.equal(removeFolder(gone), null)
    const took = Date.now() - from
    assert.ok(took < REMOVE_MS / 10, `gave null after ${took} ms`)
    assert.equal(existsSync(gone), false)
    // a real folder removed, then removed once more
    mkdirSync(join(gone, 'tmp'), { recursive: true })
    assert.equal(removeFolder(gone), null)
    assert.equal(removeFolder(gone), null)
    assert.equal(existsSync(gone), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a folder something still writes in is removed once the writer has ended, with no throw', async t => {
  const dir = scratchOf()
  const folder = join(dir, 'skyggn-install-writer')
  mkdirSync(join(folder, 'work/.git/objects'), { recursive: true })
  // a writer like a git step of a killed check: it writes files until it can no longer, bounded
  const writer = spawn('sh', ['-c', 'i=0; while [ $i -lt 20000 ] && : > "$1/work/.git/objects/f$i" 2>/dev/null; do i=$((i+1)); done', 'sh', folder], { stdio: 'ignore' })
  const ended = new Promise(done => writer.on('close', done))
  t.after(() => { writer.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }) })
  await new Promise(done => setTimeout(done, 50))
  assert.equal(removeFolder(folder), null)
  await ended
  assert.equal(existsSync(folder), false)
})

test('when the check inside ends with no record, the check outside stops its tmux server, then removes the folder, then writes the record', () => {
  const runAfter = ({ recorded = false, left = null, stopThrows = false, readThrows = false, code = null, signal = 'SIGKILL' } = {}) => {
    const steps = []
    const written = []
    const exit = afterInside({
      code, signal, recorded,
      stopServer: () => { steps.push('stop'); if (stopThrows) throw new Error('no server') },
      remove: () => { steps.push('remove'); return left },
      read: () => { steps.push('read'); if (readThrows) throw new Error('bad json'); return { status: 'passed', why: 'all held' } },
      write: result => { steps.push('write'); written.push(result) },
    })
    return { steps, written, exit }
  }
  const stuck = 'the scratch folder /s/skyggn-install-ab12 could not be removed (ENOTEMPTY)'
  assert.deepEqual(runAfter(), { steps: ['stop', 'remove', 'write'], written: [noRecord(null, 'SIGKILL')], exit: 1 })
  assert.deepEqual(runAfter({ code: 137, signal: null }).written, [noRecord(137, null)])
  // a server that cannot be stopped still leaves the folder removed and the record written
  assert.deepEqual(runAfter({ stopThrows: true }).steps, ['stop', 'remove', 'write'])
  // a folder that could not go is named in the record
  assert.deepEqual(runAfter({ left: stuck }).written, [{ status: 'failed', why: `${noRecord(null, 'SIGKILL').why}; ${stuck}` }])
  // with a record: the folder removed and the inside run's exit kept, no server stopped
  assert.deepEqual(runAfter({ recorded: true, code: 0, signal: null }), { steps: ['remove'], written: [], exit: 0 })
  assert.equal(runAfter({ recorded: true, code: null, signal: 'SIGTERM' }).exit, 1)
  // a record and a folder left: the record written again, failed, naming the folder
  assert.deepEqual(runAfter({ recorded: true, code: 0, signal: null, left: stuck }), { steps: ['remove', 'read', 'write'], written: [{ status: 'failed', why: `all held; ${stuck}` }], exit: 1 })
  assert.deepEqual(runAfter({ recorded: true, code: 0, signal: null, left: stuck, readThrows: true }).written, [{ status: 'failed', why: `the record of the check in its network namespace could not be read; ${stuck}` }])
})

test('the check\'s tidy-up closes the session, kills each child, closes the recorder, keeps the debug log, and gives what the removal left', () => {
  const dir = scratchOf()
  try {
    const out = join(dir, 'out')
    const scratch = join(dir, 'skyggn-install-tidy')
    mkdirSync(out)
    mkdirSync(join(scratch, 'work/.git'), { recursive: true })
    writeFileSync(join(scratch, 'debug.log'), 'debug lines\n')
    const steps = []
    const children = new Set([{ kill: s => steps.push(`kill one ${s}`) }, { kill: s => steps.push(`kill two ${s}`) }])
    // a close that throws, as a second close may, stops nothing that follows it
    const close = () => { steps.push('close'); throw new Error('closed already') }
    assert.equal(tidyRun({ close, children, server: { close: () => steps.push('recorder') }, scratch, out }), null)
    assert.deepEqual(steps, ['close', 'kill one SIGKILL', 'kill two SIGKILL', 'recorder'])
    assert.equal(readFileSync(join(out, 'install.debug.log'), 'utf8'), 'debug lines\n')
    assert.equal(existsSync(scratch), false)
    // what the removal could not remove is what the tidy-up gives, the debug log kept before it
    const stuck = 'the scratch folder /s/skyggn-install-ab12 could not be removed (ENOTEMPTY)'
    const other = join(dir, 'skyggn-install-other')
    mkdirSync(other)
    writeFileSync(join(other, 'debug.log'), 'other lines\n')
    const removed = []
    assert.equal(tidyRun({ scratch: other, out, remove: f => { removed.push(readFileSync(join(out, 'install.debug.log'), 'utf8')); removed.push(f); return stuck } }), stuck)
    assert.deepEqual(removed, ['other lines\n', other])
    // with no scratch folder yet: nothing removed, nothing left
    assert.equal(tidyRun({ scratch: undefined, out, remove: () => 'never asked' }), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the check outside hands afterInside whether the record is there, a stop of the inside run\'s tmux server by its id, its tidy-up, the record read from its file and its write', () => {
  const dir = scratchOf()
  try {
    const record = join(dir, 'install.json')
    const stuck = 'the scratch folder /s/skyggn-install-ab12 could not be removed (ENOTEMPTY)'
    const ended = ({ left = null, code = null, signal = 'SIGKILL' } = {}) => {
      const steps = []
      const written = []
      const exit = insideEnded({
        code, signal, pid: 4242, record,
        tidy: () => { steps.push('tidy'); return left },
        write: result => { steps.push('write'); written.push(result) },
        stop: name => steps.push(`stop ${name}`),
      })
      return { steps, written, exit }
    }
    // no record: the inside run's server stopped by its name, then the tidy-up, then the record of a run that wrote none
    assert.deepEqual(ended(), { steps: ['stop skyggn-ci-4242', 'tidy', 'write'], written: [noRecord(null, 'SIGKILL')], exit: 1 })
    assert.deepEqual(ended({ code: 137, signal: null }).written, [noRecord(137, null)])
    // what the tidy-up could not remove is named in that record
    assert.deepEqual(ended({ left: stuck }).written, [{ status: 'failed', why: `${noRecord(null, 'SIGKILL').why}; ${stuck}` }])
    // a record: no server stopped, the inside run's exit kept
    writeFileSync(record, JSON.stringify({ status: 'passed', why: 'all held' }))
    assert.deepEqual(ended({ code: 0, signal: null }), { steps: ['tidy'], written: [], exit: 0 })
    // a record and a folder left: the record read from its file and written again, failed, naming the folder
    assert.deepEqual(ended({ code: 0, signal: null, left: stuck }), { steps: ['tidy', 'write'], written: [{ status: 'failed', why: `all held; ${stuck}` }], exit: 1 })
    // the stop by default is the session's own stopServer
    assert.ok(readFileSync(join(ROOT, 'scripts/lib/install-check.mjs'), 'utf8').includes('export function insideEnded({ code, signal, pid, record, tidy, write, stop = stopServer })'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('by default the check outside stops the inside run\'s tmux server through the session\'s own stop', { skip: spawnSync('tmux', ['-V']).status !== 0 && 'tmux is not installed' }, () => {
  const dir = scratchOf()
  // a made-up id far above this machine's pids, so the name is this test's alone
  const pid = 4000000 + process.pid
  const name = `skyggn-ci-${pid}`
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TMUX/.test(k)))
  const alive = () => spawnSync('tmux', ['-L', name, 'has-session', '-t', 'ci'], { env }).status === 0
  try {
    assert.equal(spawnSync('tmux', ['-L', name, 'new-session', '-d', '-s', 'ci', 'cat'], { env }).status, 0)
    assert.ok(alive())
    const exit = insideEnded({ code: null, signal: 'SIGKILL', pid, record: join(dir, 'install.json'), tidy: () => null, write: () => {} })
    assert.equal(exit, 1)
    assert.equal(alive(), false)
  } finally {
    spawnSync('tmux', ['-L', name, 'kill-server'], { env })
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a git step a signal ended says the signal, and a check that was sent a stop records the stop, not a break', () => {
  assert.equal(gitFailed(['add', '-A', '-f'], { status: null, signal: 'SIGTERM', stdout: '', stderr: '' }), 'git add ended by SIGTERM')
  assert.equal(gitFailed(['-c', 'user.name=a', '-c', 'user.email=b', 'commit', '-q'], { status: null, signal: 'SIGKILL', stdout: '', stderr: '' }), 'git commit ended by SIGKILL')
  assert.equal(gitFailed(['clone', '-q'], { status: 128, signal: null, stdout: '', stderr: "fatal: repository 'x' does not exist\nmore\n" }), "git clone failed: fatal: repository 'x' does not exist")
  assert.equal(gitFailed(['add', '-A'], { status: 1, signal: null, stdout: '', stderr: '' }), 'git add failed: exit 1')
  assert.equal(gitFailed(['init'], { status: null, signal: null, error: new Error('spawnSync git ENOENT') }), 'git init failed: spawnSync git ENOENT')
  assert.equal(brokeRecord(new Error('git add ended by SIGTERM'), undefined).why, 'the check itself broke: git add ended by SIGTERM')
  assert.deepEqual(brokeRecord(new Error('git add ended by SIGTERM'), 'SIGTERM'), { status: 'failed', why: 'stopped by SIGTERM' })
  // the break waits STOP_WAIT_MS and reads the stop then: one whose handler ran in the wait is what it records
  assert.equal(STOP_WAIT_MS, 300)
  let stopped
  let fire
  let waited
  const written = []
  breakLater(new Error('git add ended by SIGTERM'), { stoppedBy: () => stopped, finish: r => written.push(r), timer: (f, ms) => { fire = f; waited = ms } })
  assert.equal(waited, STOP_WAIT_MS)
  assert.deepEqual(written, [])
  stopped = 'SIGTERM'
  fire()
  assert.deepEqual(written, [{ status: 'failed', why: 'stopped by SIGTERM' }])
})

test('a stop sent to a process and to the git step it waits on is recorded as the stop, in a real node process', async () => {
  const dir = scratchOf()
  try {
    const program = join(dir, 'stopped.mjs')
    // as the check: a stop's handler that records it, and a break recorded with breakLater; the step, as `timeout`
    // sends a stop to the group, sends SIGTERM to this process and to itself. In `late`, the stop reaches this process
    // 50 ms after the step has ended, so only a break that waits (STOP_WAIT_MS) records it as the stop.
    writeFileSync(program, [
      "import { spawnSync } from 'node:child_process'",
      `import { breakLater, gitFailed } from '${pathToFileURL(join(ROOT, 'scripts/lib/install-check.mjs')).href}'`,
      'let stopped',
      'const finish = r => { process.stdout.write(JSON.stringify(r)); process.exit(0) }',
      "process.on('SIGTERM', () => { stopped = 'SIGTERM'; finish({ status: 'failed', why: 'stopped by SIGTERM' }) })",
      'const how = process.argv[2]',
      "const step = { stop: 'kill -TERM $PPID; kill -TERM $$', late: `(sleep 0.05; kill -TERM ${process.pid}) < /dev/null > /dev/null 2>&1 & kill -TERM $$`, fail: 'exit 1' }[how]",
      "const r = spawnSync('sh', ['-c', step], { encoding: 'utf8' })",
      "try { throw new Error(gitFailed(['add', '-A'], r)) } catch (err) { breakLater(err, { stoppedBy: () => stopped, finish }) }",
      '',
    ].join('\n'))
    const runIt = how => new Promise(done => {
      const child = spawn(process.execPath, [program, how], { stdio: ['ignore', 'pipe', 'inherit'] })
      let out = ''
      child.stdout.on('data', chunk => { out += chunk })
      child.on('close', () => done(JSON.parse(out)))
    })
    assert.deepEqual(await runIt('stop'), { status: 'failed', why: 'stopped by SIGTERM' })
    assert.deepEqual(await runIt('late'), { status: 'failed', why: 'stopped by SIGTERM' })
    // with no stop, the same step is a break that says how it ended
    assert.deepEqual(await runIt('fail'), { status: 'failed', why: 'the check itself broke: git add failed: exit 1' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The script itself starts Claude Code, so CI's sessions part runs it. What ties its pure part together is read here;
// the order of the steps after the check inside ended is afterInside's, held above.
test('the script marks its run in the namespace by the argument, hands the session\'s close to its tidy-up, hands a dead run\'s steps to insideEnded, tidies up through tidyRun, records a stop as a stop and gives every child a TMPDIR in its scratch folder', () => {
  const script = readFileSync(join(ROOT, 'scripts/install-check.mjs'), 'utf8')
  const code = script.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n')
  for (const piece of [
    'delete process.env.SKYGGN_INSTALL_NS',
    'run = runOf(process.argv.slice(2))',
    "spawn('unshare', nsArgs(uid, gid, insideArgs(process.execPath, fileURLToPath(import.meta.url), scratch))",
    'const done = withLeftover(result, tidyUp())',
    'throw new Error(gitFailed(args, r))',
    'const broken = err => breakLater(err, { stoppedBy: () => stopped, finish })',
    "stopped = signal; finish({ status: 'failed', why: `stopped by ${signal}` })",
    'onStart: close => { closeSession = close }',
    'try { closeSession?.() } catch {}',
    "process.env.TMPDIR = join(scratch, 'tmp')",
    "TMPDIR: join(scratch, 'tmp')",
    'git(work, ...addArgs(checkout))',
    'leftOf(spawnSync(\'pgrep\', [\'-f\', scratch]',
    'const guard = inside ? GUARD.namespace : GUARD.git',
  ]) assert.ok(code.includes(piece), piece)
  // the tidy-up and the dead run's steps, each a whole line, so nothing is added after either
  const lines = code.split('\n').map(line => line.trim())
  for (const line of [
    "child.on('close', (code, signal) => process.exit(insideEnded({ code, signal, pid: child.pid, record: RECORD, tidy: tidyUp, write: record })))",
    'const tidyUp = () => tidyRun({ close: closeSession, children, server: recorderServer, scratch, out: OUT })',
  ]) assert.ok(lines.includes(line), line)
  // the variable is read nowhere but where it is taken out, and the scratch folder is made before any child runs
  assert.equal(code.split('SKYGGN_INSTALL_NS').length - 1, 1)
  assert.ok(code.indexOf("process.env.TMPDIR = join(scratch, 'tmp')") < code.indexOf('toolsMissing()'))
  // the tidy-up's close is the one handed over, never the session handed back alone
  assert.doesNotMatch(code, /live\?\.close\(\)/)
  // the scratch folder goes through tidyRun alone, never a removal that can throw, and a dead run's tmux server is
  // stopped only through insideEnded: the script itself calls none of removeFolder, afterInside and stopServer
  assert.doesNotMatch(code, /rmSync\(scratch/)
  for (const step of ['removeFolder(', 'afterInside(', 'stopServer(']) assert.equal(code.split(step).length - 1, 0, step)
  assert.equal(code.split('tidyRun(').length - 1, 1)
  assert.equal(code.split('insideEnded(').length - 1, 1)
})
