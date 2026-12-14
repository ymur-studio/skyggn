// setup: the first steps, asking before each (scripts/lib/setup.mjs). Each step's choice for every
// state, pure; the run with every outside thing made up; the settings write on scratch files; and
// the children for real: the waits on Docker and status with programs that fail or never answer,
// a step's child under Ctrl-C in a process group of its own, the terminal handed to `token` in a
// pseudo-terminal, and `setup --yes` as the command itself on a scratch stack.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { DASHBOARDS_ALONE, DOWNLOAD, INSIDE_INSTALLED, LABEL_RULE, NODE_NEEDS, WINDOWS_SIDE, claudeAbsent, configDirRefusal, desktopFolders, dockerVerdict, gb, labelRefusal, mb, nodeLine as libNodeLine, storesRefusal, toRefusal, userRefusal } from '../lib/grafana.mjs'
import {
  ALONE_LINE, ALONE_NOT_STARTED, ALONE_SENDS, COLLECTOR_TAKEN, CLOUD_HEADING, CLOUD_ONCE, COPY_SUFFIX, INSTEAD_LINE, MENU_LATER, NO_LABEL, NO_TERMINAL, NO_TERMINAL_ALONE, aloneStopped, doneLine, gate, nodeLine, plan, promptWords, remoteHeading, remoteStep, runSetup, settingsFacts, settingsStep, setupIo, stackOf, stackStep, writeKey,
} from '../lib/setup.mjs'
import { NO_DAEMON, cleanEnv, cli, endAll, endHangs, fakeCache, fakeClaude, fakeDocker, freeOffset, hangProgram, resolveIn, servedStack, stackPids, strangerStack, stubDocker } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SETUP = pathToFileURL(join(ROOT, 'scripts', 'lib', 'setup.mjs')).href
const scratch = () => mkdtempSync(join(tmpdir(), 'skyggn-setup-spec-'))
const wait = ms => new Promise(done => setTimeout(done, ms))
// A wait that gives up: `{ hung: true }` when `promise` has not settled within `ms`.
const bounded = (promise, ms) => {
  let timer
  return Promise.race([promise, new Promise(done => { timer = setTimeout(() => done({ hung: true }), ms) })]).finally(() => clearTimeout(timer))
}
const groupGone = pid => { try { process.kill(-pid, 0); return false } catch { return true } }
const pidsOf = dir => { try { return readFileSync(join(dir, 'hang.pids'), 'utf8').split('\n').filter(Boolean).map(Number) } catch { return [] } }

// Docker's answers, as dockerVerdict judges them.
const COMPOSE_OK = { status: 0, stdout: 'Docker Compose version v5.7.0\n' }
const DOCKER_OK = dockerVerdict(COMPOSE_OK, { status: 0, stdout: '29.9.3\n' })
const DOCKER_ABSENT = dockerVerdict({ error: { code: 'ENOENT' } })
const DOCKER_DOWN = dockerVerdict(COMPOSE_OK, { status: 1, stderr: NO_DAEMON })
// a docker command that is a link to a path that is not there, in Windows' Linux side
const DOCKER_STOPPED = dockerVerdict({ error: { code: 'ENOENT' } }, undefined, { link: { path: '/made-up/bin/docker' }, platform: 'linux', wsl: true })
// The stack as status says it: down, up natively with the export on, and so on.
const DOWN = { up: false, way: null, ours: 0, exportOn: false, remote: false }
const UP = { up: true, way: 'native', ours: 5, exportOn: true, remote: false }

// --- before anything ---

test('setup refuses words, the flags it does not take, both ways, a Node before 22 and no terminal without --yes', () => {
  const ok = { words: [], node: 'v22.23.4', tty: true }
  assert.equal(gate(ok, {}), null)
  assert.equal(gate({ ...ok, tty: false }, { yes: true }), null)
  // a word is never printed: it may be a token
  assert.equal(gate({ ...ok, words: ['glc_planted'] }, {}).includes('glc_planted'), false)
  assert.match(gate({ ...ok, words: ['x'] }, {}), /^setup takes no words/)
  for (const flag of ['json', 'to', 'user', 'label', 'settings', 'force', 'keep', 'share', 'token-file', 'stdin', 'reports']) {
    assert.match(gate(ok, { [flag]: flag === 'keep' ? '3' : true }), new RegExp(`not --${flag}$`), flag)
  }
  // a flag the parser leaves undefined is not given
  assert.equal(gate(ok, { json: undefined, yes: true }), null)
  assert.equal(gate(ok, { native: true, docker: true }), '--docker and --native: choose one')
  for (const node of ['v21.7.3', 'v20.11.0', 'v18.19.1', 'v22.17.0', 'v22.9.0']) assert.equal(gate(ok, { yes: true }) === null && gate({ ...ok, node }, { yes: true }), nodeLine(node))
  // the minor version counts: 22.18 is the least
  for (const node of ['v22.18.0', 'v22.23.4', 'v23.0.0', 'v24.1.0']) assert.equal(gate({ ...ok, node }, {}), null, node)
  // one line, the lib's, with the version printed one way
  assert.equal(nodeLine, libNodeLine)
  assert.equal(nodeLine('v22.17.0'), `22.17.0: the stack's command, doctor and setup run on ${NODE_NEEDS}: nodejs.org, or nvm`)
  assert.equal(nodeLine('v22.17.0'), nodeLine('22.17.0'))
  assert.equal(gate({ ...ok, tty: false }, {}), NO_TERMINAL)
  // where the config file has the stores off, --yes starts alloy alone again: one program, no stack
  assert.equal(gate({ ...ok, tty: false, alone: true }, {}), NO_TERMINAL_ALONE)
  assert.equal(gate({ ...ok, tty: false, alone: true }, { yes: true }), null)
  assert.equal(NO_TERMINAL_ALONE, 'no terminal to ask on: run setup in your own terminal to be asked at each step. setup --yes asks nothing: it loads the mod, starts alloy alone again (one program left running, sending to the remote saved) and writes the export keys, so every new Claude Code session sends to it')
  assert.match(NO_TERMINAL, /^no terminal to ask on: run setup in your own terminal/)
  // its figures are the download's own
  assert.ok(NO_TERMINAL.includes(`about ${mb(DOWNLOAD.native)} MB`) && NO_TERMINAL.includes(`under Docker images that take about ${gb(DOWNLOAD.images)} GB on disk`))
  assert.ok(NO_TERMINAL.includes('768 MB') && NO_TERMINAL.includes('3.0 GB'))
})

// --- step 1: the settings ---

// The facts of a settings file holding `text` (undefined: no file), folders on a made-up disk:
// `links` maps a path to its real one, `skyggns` a real path to its manifest.
function settingsOf(text, { env = {}, links = {}, skyggns = {}, refused = null, root = '/home/you/tools/skyggn', wsl = false } = {}) {
  const real = p => links[p] ?? (p.startsWith('/missing') ? undefined : p)
  return settingsFacts({
    file: '/home/you/.claude/settings.json', shown: '~/.claude/settings.json', env, home: '/home/you', root, wsl,
    read: () => (text === undefined ? { exists: false, text: '' } : { exists: true, text }), real, manifest: at => skyggns[at] ?? null, writeRefusal: () => refused,
  })
}
const ROOTED = '/home/you/tools/skyggn'

test('step 1 writes the key as this folder when no folder is named, with no file or a file without it', () => {
  for (const text of [undefined, '', '{}\n', '{"env":{"FOO":"1"}}']) {
    const s = settingsStep(settingsOf(text), {}, ROOTED)
    assert.deepEqual({ value: s.value, force: s.force, ask: s.ask }, { value: ROOTED, force: false, ask: 'write it? [y/N] ' }, String(text))
    assert.deepEqual(s.lines, [`~/.claude/settings.json: CLAUDE_CODE_PLUGIN_DIRS = ${ROOTED}`])
  }
})

test('step 1 is done when the key names this folder: as it is, through ~, through a link, among others', () => {
  const links = { '/home/you/link': ROOTED }
  for (const value of [ROOTED, '~/tools/skyggn', '/home/you/link', `/opt/a${delimiter}${ROOTED}${delimiter}/opt/b`, `${ROOTED}/`]) {
    const s = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: value } }), { links }), {}, ROOTED)
    assert.deepEqual(s, { skip: '~/.claude/settings.json already names this folder' }, value)
  }
})

test('step 1 adds this folder after the others, asked to that exact value, and --yes adds it unasked', () => {
  const text = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `/opt/mod-a${delimiter}/missing/mod-b` } })
  const s = settingsStep(settingsOf(text), {}, ROOTED)
  assert.equal(s.value, `/opt/mod-a${delimiter}/missing/mod-b${delimiter}${ROOTED}`)
  assert.equal(s.force, true)
  assert.ok(s.lines[0].endsWith(`= ${s.value}`))
  assert.deepEqual(settingsStep(settingsOf(text), { yes: true }, ROOTED).value, s.value)
})

test('step 1 offers to replace another skyggn in a terminal, and --yes refuses it before anything else', () => {
  const skyggns = { '/opt/old-skyggn': { name: 'skyggn', version: '0.9.0' } }
  const text = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `/opt/mod-a${delimiter}/opt/old-skyggn` } })
  const s = settingsStep(settingsOf(text, { skyggns }), {}, ROOTED)
  assert.equal(s.ask, 'replace /opt/old-skyggn (0.9.0) with this folder? [y/N] ')
  assert.equal(s.value, `/opt/mod-a${delimiter}${ROOTED}`)
  assert.equal(s.force, true)
  const y = settingsStep(settingsOf(text, { skyggns }), { yes: true }, ROOTED)
  assert.deepEqual(y, { refuse: '~/.claude/settings.json names another skyggn, /opt/old-skyggn: setup in a terminal replaces it, or edit the file', fatal: true })
  // a folder whose manifest is another mod's is no skyggn
  const other = settingsStep(settingsOf(text, { skyggns: { '/opt/old-skyggn': { name: 'another' } } }), { yes: true }, ROOTED)
  assert.equal(other.value, `/opt/mod-a${delimiter}/opt/old-skyggn${delimiter}${ROOTED}`)
})

test('step 1 after a no: the settings still name the other skyggn, named, and no line asks for a second copy by hand', () => {
  const skyggns = { '/opt/old-skyggn': { name: 'skyggn', version: '0.9.0' } }
  const r = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/old-skyggn' } }), { skyggns }), {}, ROOTED)
  assert.equal(r.no, 'nothing written: ~/.claude/settings.json still names /opt/old-skyggn (0.9.0), and Claude Code loads one copy at a time; setup again asks again')
  assert.equal(r.other, '/opt/old-skyggn (0.9.0)')
  assert.doesNotMatch(r.no, /by hand|runbook/)
  // with no other skyggn, adding it by hand is a way
  for (const text of [undefined, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/mod-a' } })]) {
    const w = settingsStep(settingsOf(text), {}, ROOTED)
    assert.equal(w.no, 'nothing written: setup again asks again, or add it by hand (docs/runbook.md, 2)')
    assert.equal(w.other, undefined)
  }
})

test('step 1 replaces this clone\'s own mod/ with this folder, never as another skyggn, under --yes too; the root beside it is done', () => {
  const mod = `${ROOTED}/mod`
  const skyggns = { [mod]: { name: 'skyggn', version: '0.18.0' } }
  const ask = `replace ${mod}, this clone's own plugin folder, with this folder? [y/N] `
  // mod/ alone, as it is and through ~: this folder takes its place
  for (const value of [mod, '~/tools/skyggn/mod']) {
    const s = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: value } }), { skyggns }), {}, ROOTED)
    assert.equal(s.ask, ask.replace(mod, value), value)
    assert.deepEqual({ value: s.value, force: s.force, other: s.other, own: s.own }, { value: ROOTED, force: true, other: undefined, own: true }, value)
    assert.deepEqual(s.lines, [`~/.claude/settings.json: CLAUDE_CODE_PLUGIN_DIRS = ${ROOTED}`], value)
    assert.equal(s.no, `nothing written: ~/.claude/settings.json still names ${value}, this clone's own plugin folder, which loads; setup again asks again`)
    assert.doesNotMatch(`${s.ask} ${s.no}`, /another skyggn|one copy at a time/)
    // under --yes it goes on unasked, to the same value
    const y = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: value } }), { skyggns }), { yes: true }, ROOTED)
    assert.equal(y.refuse, undefined, value)
    assert.equal(y.value, ROOTED, value)
  }
  // among other folders: they stay, in their places
  const among = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `/opt/mod-a${delimiter}${mod}${delimiter}/opt/mod-b` } }), { skyggns }), { yes: true }, ROOTED)
  assert.equal(among.value, `/opt/mod-a${delimiter}${ROOTED}${delimiter}/opt/mod-b`)
  // beside another skyggn: that one is asked about, and mod/ goes with it
  const both = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `${mod}${delimiter}/opt/old-skyggn` } }), { skyggns: { ...skyggns, '/opt/old-skyggn': { name: 'skyggn', version: '0.9.0' } } }), {}, ROOTED)
  assert.equal(both.ask, 'replace /opt/old-skyggn (0.9.0) with this folder? [y/N] ')
  assert.equal(both.value, ROOTED)
  // the root and mod/ both named: done, as with the root alone
  const root = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `${ROOTED}${delimiter}${mod}` } }), { skyggns }), { yes: true }, ROOTED)
  assert.deepEqual(root, { skip: '~/.claude/settings.json already names this folder' })
  // valid: another clone's mod/ is another skyggn, and a mod/ here whose manifest is not skyggn's is a plain folder
  const elsewhere = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/old-skyggn/mod' } }), { skyggns: { '/opt/old-skyggn/mod': { name: 'skyggn', version: '0.9.0' } } }), { yes: true }, ROOTED)
  assert.equal(elsewhere.fatal, true)
  assert.match(elsewhere.refuse, /names another skyggn, \/opt\/old-skyggn\/mod:/)
  const plain = settingsStep(settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: mod } }), { skyggns: { [mod]: { name: 'another' } } }), {}, ROOTED)
  assert.equal(plain.value, `${mod}${delimiter}${ROOTED}`)
  assert.equal(plain.own, undefined)
})

test('step 1 on the Windows side: said, asked in a terminal, refused under --yes; a Linux folder or a Linux machine says nothing', () => {
  const mnt = '/mnt/c/Users/you/skyggn'
  const f = settingsOf(undefined, { root: mnt, wsl: true })
  assert.equal(f.windowsSide, true)
  assert.equal(settingsStep(f, {}, mnt).ask, 'write it? [y/N] ')
  assert.deepEqual(settingsStep(f, { yes: true }, mnt), { refuse: 'setup --yes does not write a folder on the Windows side: setup in a terminal asks first', fatal: true })
  // a link in the Linux home to a Windows drive is on the Windows side
  assert.equal(settingsOf(undefined, { root: '/home/you/skyggn', links: { '/home/you/skyggn': '/mnt/d/src/skyggn' }, wsl: true }).windowsSide, true)
  // the same path off WSL, a Linux folder, a folder named mnt elsewhere: not
  assert.equal(settingsOf(undefined, { root: mnt, wsl: false }).windowsSide, false)
  for (const root of ['/home/you/skyggn', '/mnt/wsl/skyggn', '/home/you/mnt/c/skyggn']) assert.equal(settingsOf(undefined, { root, wsl: true }).windowsSide, false, root)
  // one already loaded from there is done, under --yes too
  const there = settingsOf(JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: mnt } }), { root: mnt, wsl: true })
  assert.match(settingsStep(there, { yes: true }, mnt).skip, /already names this folder$/)
  // the words are doctor's
  assert.equal(WINDOWS_SIDE, 'this folder is on the Windows side: clone it in the Linux home')
})

test('the last line follows what step 1 left and whether a Claude Code runs here', () => {
  const v = '0.0.0-spec'
  const doctor = 'node scripts/grafana.mjs doctor says what is here.'
  assert.equal(doneLine({ mod: 'loads', claudeHere: true, version: v }), `done: open a new Claude Code thread; /skyggn opens the pane, and its foot says ${v}. ${doctor}`)
  assert.equal(doneLine({ mod: 'not written', claudeHere: true, version: v }), `done, but skyggn is not loaded here: node scripts/grafana.mjs setup again asks at step 1, or add it by hand (docs/runbook.md, 2). ${doctor}`)
  assert.equal(doneLine({ mod: 'other', other: '/opt/old-skyggn (0.9.0)', claudeHere: true, version: v }),
    `done, but the settings name /opt/old-skyggn (0.9.0) in this folder's place: node scripts/grafana.mjs setup again replaces it at step 1. ${doctor}`)
  assert.equal(doneLine({ mod: 'loads', claudeHere: false, version: v }),
    `done, but no Claude Code runs here yet, as the claude line above says: once one does, its new threads load skyggn, and /skyggn opens the pane. ${doctor}`)
  // the pane is named only where the mod loads from here and a Claude Code is here
  for (const left of [{ mod: 'not written', claudeHere: true }, { mod: 'other', other: 'x', claudeHere: true }, { mod: 'loads', claudeHere: false }]) {
    assert.doesNotMatch(doneLine({ ...left, version: v }), /^done: open a new/, JSON.stringify(left))
  }
})

test('step 1 with skyggn installed by name on: one line before the question, and before the write under --yes, that this folder takes its place', () => {
  const on = { enabledPlugins: { 'skyggn@skyggn': true } }
  assert.equal(INSTEAD_LINE, 'this folder takes the place of skyggn installed by name (skyggn@skyggn), whose options and saved picks stay with it')
  // a new key
  for (const flags of [{}, { yes: true }]) {
    const s = settingsStep(settingsOf(JSON.stringify(on)), flags, ROOTED)
    assert.deepEqual([s.value, s.lines], [ROOTED, [`~/.claude/settings.json: CLAUDE_CODE_PLUGIN_DIRS = ${ROOTED}`, INSTEAD_LINE]], JSON.stringify(flags))
  }
  // folders already there
  const added = settingsStep(settingsOf(JSON.stringify({ ...on, env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/mod-a' } })), {}, ROOTED)
  assert.deepEqual(added.lines.slice(1), ['the folders already there stay', INSTEAD_LINE])
  // another skyggn replaced: the question carries it too
  const skyggns = { '/opt/old-skyggn': { name: 'skyggn', version: '0.9.0' } }
  const replaced = settingsStep(settingsOf(JSON.stringify({ ...on, env: { CLAUDE_CODE_PLUGIN_DIRS: '/opt/old-skyggn' } }), { skyggns }), {}, ROOTED)
  assert.deepEqual([replaced.ask, replaced.lines.at(-1)], ['replace /opt/old-skyggn (0.9.0) with this folder? [y/N] ', INSTEAD_LINE])
  // this folder already named: done, as without it
  assert.deepEqual(settingsStep(settingsOf(JSON.stringify({ ...on, env: { CLAUDE_CODE_PLUGIN_DIRS: ROOTED } })), {}, ROOTED), { skip: '~/.claude/settings.json already names this folder' })
  // turned off, or another value than true: no line
  for (const value of [false, 'true', null]) {
    assert.deepEqual(settingsStep(settingsOf(JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': value } })), {}, ROOTED).lines, [`~/.claude/settings.json: CLAUDE_CODE_PLUGIN_DIRS = ${ROOTED}`], String(value))
  }
})

test('step 1 with skyggn@inline turned off says so in one line where it is done and where it asks, never that this folder takes the place', () => {
  const off = installed => ({ enabledPlugins: { 'skyggn@inline': false, ...(installed ? { 'skyggn@skyggn': true } : {}) } })
  const instead = "~/.claude/settings.json turns skyggn@inline off, so skyggn installed by name (skyggn@skyggn) loads in this folder's place: take enabledPlugins.\"skyggn@inline\" out"
  const none = '~/.claude/settings.json turns skyggn@inline off, so this folder does not load: take enabledPlugins."skyggn@inline" out'
  for (const [installed, line] of [[true, instead], [false, none]]) {
    // this folder named: done, with the line in place of the usual words
    const named = settingsStep(settingsOf(JSON.stringify({ ...off(installed), env: { CLAUDE_CODE_PLUGIN_DIRS: ROOTED } })), {}, ROOTED)
    assert.deepEqual(named, { skip: line.replace('json turns', 'json names this folder, but turns'), off: line })
    // not named: the line before the question, and under --yes before the write
    for (const flags of [{}, { yes: true }]) {
      const s = settingsStep(settingsOf(JSON.stringify(off(installed))), flags, ROOTED)
      assert.deepEqual([s.lines, s.off], [[`~/.claude/settings.json: CLAUDE_CODE_PLUGIN_DIRS = ${ROOTED}`, line], line], String(installed))
    }
  }
  // skyggn@inline on, or another value than false: no line
  for (const value of [true, 'false', null]) assert.equal(settingsStep(settingsOf(JSON.stringify({ enabledPlugins: { 'skyggn@inline': value } })), {}, ROOTED).off, undefined, String(value))
  assert.equal(doneLine({ mod: 'off', off: none, claudeHere: true, version: '0.0.1' }), `done, but ${none}. node scripts/grafana.mjs doctor says what is here.`)
})

test('step 1 run from skyggn installed by name refuses, in a terminal and under --yes, wherever its plugins folder is, and points at a clone', () => {
  const at = plugins => `${plugins}/cache/skyggn/skyggn/0.0.1-spec`
  assert.equal(INSIDE_INSTALLED, 'this folder is skyggn installed by name, which Claude Code replaces at each update: clone skyggn and run setup there (README.md, Install)')
  const refusal = { refuse: INSIDE_INSTALLED, fatal: true }
  for (const flags of [{}, { yes: true }]) {
    // ~/.claude/plugins, whatever the settings say
    for (const text of [undefined, '{"KEY": sk-planted}', JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': true } })]) {
      assert.deepEqual(settingsStep(settingsOf(text, { root: at('/home/you/.claude/plugins') }), flags, at('/home/you/.claude/plugins')), refusal, String(text))
    }
    // the folder CLAUDE_CODE_PLUGIN_CACHE_DIR names, its leading ~ home as Claude Code reads it, and the one in CLAUDE_CONFIG_DIR
    const moved = { CLAUDE_CODE_PLUGIN_CACHE_DIR: '/var/plugins' }
    assert.deepEqual(settingsStep(settingsOf(undefined, { root: at('/var/plugins'), env: moved }), flags, at('/var/plugins')), refusal)
    for (const tilde of ['~/plug', '~/plug/']) {
      assert.deepEqual(settingsStep(settingsOf(undefined, { root: at('/home/you/plug'), env: { CLAUDE_CODE_PLUGIN_CACHE_DIR: tilde } }), flags, at('/home/you/plug')), refusal, tilde)
    }
    const configDir = { CLAUDE_CONFIG_DIR: '/home/you/claude-alt' }
    assert.deepEqual(settingsStep(settingsOf(undefined, { root: at('/home/you/claude-alt/plugins'), env: configDir }), flags, at('/home/you/claude-alt/plugins')), refusal)
    // reached through a link, by its real path; and a cache folder that is a link itself
    assert.deepEqual(settingsStep(settingsOf(undefined, { root: '/home/you/skyggn', links: { '/home/you/skyggn': at('/home/you/.claude/plugins') } }), flags, '/home/you/skyggn'), refusal)
    assert.deepEqual(settingsStep(settingsOf(undefined, { root: at('/data/plugins'), links: { '/var/plugins/cache': '/data/plugins/cache' }, env: moved }), flags, at('/data/plugins')), refusal)
  }
  // a clone elsewhere, or beside the cache folder: no refusal
  for (const root of ['/home/you/tools/skyggn', '/var/plugins/skyggn', '/home/you/.claude/plugins/cached/skyggn']) {
    assert.equal(settingsStep(settingsOf(undefined, { root, env: { CLAUDE_CODE_PLUGIN_CACHE_DIR: '/var/plugins' } }), {}, root).value, root)
  }
})

test('step 1 refuses under CLAUDE_CONFIG_DIR without SKYGGN_GRAFANA_SETTINGS, and goes on with both', () => {
  const s = settingsStep(settingsOf(undefined, { env: { CLAUDE_CONFIG_DIR: '/home/you/elsewhere' } }), { yes: true }, ROOTED)
  assert.equal(s.fatal, true)
  assert.equal(s.refuse, 'CLAUDE_CONFIG_DIR is set, so Claude Code reads its settings in /home/you/elsewhere: put export SKYGGN_GRAFANA_SETTINGS=/home/you/elsewhere/settings.json in your shell\'s profile, so every command writes the file Claude Code reads')
  // set to the empty string, it is not set
  assert.equal(settingsStep(settingsOf(undefined, { env: { CLAUDE_CONFIG_DIR: '' } }), {}, ROOTED).value, ROOTED)
  const both = settingsStep(settingsOf(undefined, { env: { CLAUDE_CONFIG_DIR: '/x', SKYGGN_GRAFANA_SETTINGS: '/x/settings.json' } }), {}, ROOTED)
  assert.equal(both.value, ROOTED)
})

test('step 1 refuses a file that is not JSON, not an object, an env or a key of the wrong kind, and one it cannot write, never quoting the file', () => {
  const cases = [
    ['{"KEY": sk-planted-value}', '~/.claude/settings.json is not valid JSON: nothing written'],
    ['["sk-planted-value"]', '~/.claude/settings.json does not hold a JSON object: nothing written'],
    ['{"env": "sk-planted-value"}', 'env in ~/.claude/settings.json is not an object: nothing written; edit the file'],
    ['{"env": {"CLAUDE_CODE_PLUGIN_DIRS": ["sk-planted-value"]}}', 'env.CLAUDE_CODE_PLUGIN_DIRS in ~/.claude/settings.json is not a list of folders: nothing written; edit the file'],
  ]
  for (const [text, line] of cases) assert.deepEqual(settingsStep(settingsOf(text), {}, ROOTED), { refuse: line, fatal: true }, text)
  assert.deepEqual(settingsStep(settingsOf('{}', { refused: '/home/you/.claude/settings.json is read-only: nothing written' }), {}, ROOTED),
    { refuse: '/home/you/.claude/settings.json is read-only: nothing written', fatal: true })
})

// --- step 2: the stack ---

const linux = { platform: 'linux', arch: 'x64', wsl: false }
const mac = { platform: 'darwin', arch: 'arm64', wsl: false }
const arm = { platform: 'linux', arch: 'arm64', wsl: false }

test('step 2 is done when the stack is up with the export on, and runs a bare start when it is up with the export off', () => {
  for (const way of ['native', 'docker', 'other']) {
    const done = stackStep({ ...linux, stack: { ...UP, way } }, {})
    assert.match(done.skip, /^the stack is up \((natively|under Docker|not started by this command)\), and the export is on: start again applies a change$/)
    const off = stackStep({ ...linux, stack: { ...UP, way, exportOn: false } }, {})
    assert.deepEqual(off.run, ['start'])
    assert.match(off.ask, /export is off: node scripts\/grafana\.mjs start turns it on, asking before it writes\. run it\? \[y\/N\] $/)
    assert.deepEqual(stackStep({ ...linux, stack: { ...UP, way, exportOn: false } }, { yes: true }).run, ['start', '--yes'])
  }
})

test('step 2 on Linux x86_64: the way start would take is the default, Docker first on a fresh machine, the native stack where its data is', () => {
  const pick = (f, flags = {}) => stackStep({ ...linux, stack: DOWN, docker: DOCKER_OK, ...f }, flags)
  const fresh = pick({})
  assert.deepEqual([fresh.default, fresh.choices], ['docker', ['native', 'docker', 'alone', 'skip']])
  assert.equal(fresh.ask, `natively (no Docker; about ${mb(DOWNLOAD.native)} MB downloaded once), under Docker (images that take about ${gb(DOWNLOAD.images)} GB on disk) or alone? [native/docker/alone/skip] (docker) `)
  // alloy alone is said before the question, never the default
  assert.deepEqual(fresh.lines, [ALONE_LINE])
  assert.deepEqual(fresh.alone, { lines: [] })
  // the native stores' data, alone or with no volumes of Docker's, makes the native stack the default
  assert.equal(pick({ nativeData: true }).default, 'native')
  assert.equal(pick({ nativeData: true, volumes: false }).default, 'native')
  // data in both: no default, a line naming both, and --yes refuses
  const both = pick({ nativeData: true, volumes: true, data: '~/.local/share/skyggn/grafana' })
  assert.deepEqual([both.default, both.choices], ['skip', ['native', 'docker', 'alone', 'skip']])
  assert.deepEqual(both.lines, ['the stack\'s data is both in ~/.local/share/skyggn/grafana (natively) and in Docker\'s volumes: native or docker says which to start', ALONE_LINE])
  assert.deepEqual(pick({ nativeData: true, volumes: true, data: '~/d' }, { yes: true }), { refuse: 'the stack\'s data is both in ~/d (natively) and in Docker\'s volumes: setup --native or setup --docker says which to start', fatal: true })
  // Docker's volumes without native data: Docker, as on a fresh machine
  assert.equal(pick({ volumes: true }).default, 'docker')
  // a saved way first, over the data
  assert.equal(pick({ savedWay: 'docker', nativeData: true }).default, 'docker')
  assert.equal(pick({ savedWay: 'native', volumes: true }).default, 'native')
  // a native stack of this command's partly up: start finishes it natively
  assert.equal(pick({ stack: { ...DOWN, ours: 2 }, savedWay: 'docker' }).default, 'native')
  // unattended, the default with --yes
  assert.deepEqual(pick({}, { yes: true }).run, ['start', '--docker', '--yes'])
  assert.deepEqual(pick({ nativeData: true }, { yes: true }).run, ['start', '--native', '--yes'])
  // the flags win, each asked as a yes or no in a terminal
  assert.deepEqual(pick({ volumes: true }, { native: true }).run, ['start', '--native'])
  assert.deepEqual(pick({ nativeData: true }, { docker: true, yes: true }).run, ['start', '--docker', '--yes'])
  assert.match(pick({}, { docker: true }).ask, /^start it under Docker \(images that take about 3\.0 GB on disk\)\? \[y\/N\] $/)
})

test('step 2 with no way remembered, no native data and a docker command that does not answer: skip by default, naming what gets Docker answering and native; refused under --yes', () => {
  for (const [docker, fix] of [[DOCKER_DOWN, 'start Docker (its service)'], [{ ok: false, kind: 'refused', why: 'Docker refuses this shell' }, 'log in again after joining the docker group'], [{ ok: false, kind: 'nocompose', why: 'no docker compose here' }, 'install Docker\'s compose plugin']]) {
    const s = stackStep({ ...linux, stack: DOWN, docker }, {})
    assert.deepEqual([s.choices, s.default], [['native', 'alone', 'skip'], 'skip'])
    assert.deepEqual(s.lines, [`${docker.why}: ${fix} and run setup again, or native to run the stack natively (which is then remembered)`, ALONE_LINE])
    assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker }, { yes: true }), { refuse: `${docker.why}: ${fix} and run setup again, or setup --native to run the stack natively (which is then remembered)`, fatal: true })
    // its native data there: the native stack, as before
    assert.equal(stackStep({ ...linux, stack: DOWN, docker, nativeData: true }, {}).default, 'native')
    // a way remembered is taken as it is
    assert.equal(stackStep({ ...linux, stack: DOWN, docker, savedWay: 'native' }, {}).default, 'native')
    // the flags still win
    assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker }, { native: true, yes: true }).run, ['start', '--native', '--yes'])
  }
  // on Windows' Linux side, Docker Desktop
  assert.match(stackStep({ ...linux, wsl: true, stack: DOWN, docker: DOCKER_DOWN }, {}).lines[0], /: start Docker Desktop and run setup again, or native /)
  // with no docker command at all: the native stack, said plainly
  const absent = stackStep({ ...linux, stack: DOWN, docker: DOCKER_ABSENT }, {})
  assert.deepEqual([absent.default, absent.lines], ['native', [`Docker is not offered: ${DOCKER_ABSENT.why}`, ALONE_LINE]])
  assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker: DOCKER_ABSENT }, { yes: true }).run, ['start', '--native', '--yes'])
})

test('step 2 with no way remembered, no native data and a docker that is a link to a path that is not there: skip by default, naming Docker Desktop and native; refused under --yes; its native data there, the native stack', () => {
  const wsl = { ...linux, wsl: true }
  assert.equal(DOCKER_STOPPED.kind, 'stopped')
  const s = stackStep({ ...wsl, stack: DOWN, docker: DOCKER_STOPPED }, {})
  assert.deepEqual([s.choices, s.default], [['native', 'alone', 'skip'], 'skip'])
  assert.deepEqual(s.lines, ['Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop and run setup again, or native to run the stack natively (which is then remembered)', ALONE_LINE])
  assert.equal(s.notStarted, 'the stack is not started, and node scripts/grafana.mjs start stops here too: start Docker Desktop and run it again, or node scripts/grafana.mjs start --native to run the stack natively (which is then remembered)')
  assert.deepEqual(stackStep({ ...wsl, stack: DOWN, docker: DOCKER_STOPPED }, { yes: true }), { refuse: 'Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop and run setup again, or setup --native to run the stack natively (which is then remembered)', fatal: true })
  const data = stackStep({ ...wsl, stack: DOWN, docker: DOCKER_STOPPED, nativeData: true }, {})
  assert.deepEqual([data.default, data.lines, data.notStarted], ['native', [`Docker is not offered: ${DOCKER_STOPPED.why}`, ALONE_LINE], undefined])
  // Docker remembered: the stack last ran under it
  assert.match(stackStep({ ...wsl, stack: DOWN, docker: DOCKER_STOPPED, savedWay: 'docker' }, {}).lines[0], /^the stack last ran under Docker, and Docker Desktop is not running \(/)
  // on Linux outside Windows the link itself is said, and the step is to repair or reinstall Docker
  const gone = dockerVerdict({ error: { code: 'ENOENT' } }, undefined, { link: { path: '/made-up/bin/docker' }, ...linux })
  const u = stackStep({ ...linux, stack: DOWN, docker: gone }, {})
  assert.deepEqual(u.lines, ['the docker command is a link to a path that is not there: repair or reinstall Docker and run setup again, or native to run the stack natively (which is then remembered)', ALONE_LINE])
  assert.equal(u.notStarted, 'the stack is not started, and node scripts/grafana.mjs start stops here too: repair or reinstall Docker and run it again, or node scripts/grafana.mjs start --native to run the stack natively (which is then remembered)')
  assert.doesNotMatch(`${u.lines}${u.notStarted}`, /not running|start Docker/)
})

test('after a skip where start would stop too, the next line says what start says there; a skip where start would start says start starts it', () => {
  const docker = stackStep({ ...linux, stack: DOWN, docker: DOCKER_DOWN }, {})
  assert.equal(docker.notStarted, 'the stack is not started, and node scripts/grafana.mjs start stops here too: start Docker (its service) and run it again, or node scripts/grafana.mjs start --native to run the stack natively (which is then remembered)')
  const saved = stackStep({ ...linux, stack: DOWN, docker: DOCKER_DOWN, savedWay: 'docker' }, {})
  assert.equal(saved.notStarted, 'the stack is not started, and node scripts/grafana.mjs start stops here too: once Docker answers, run it again; node scripts/grafana.mjs start --native runs the native stack, with its own data')
  const both = stackStep({ ...linux, stack: DOWN, docker: DOCKER_OK, volumes: true, nativeData: true }, {})
  assert.equal(both.notStarted, 'the stack is not started, and node scripts/grafana.mjs start stops here too: node scripts/grafana.mjs start --native or node scripts/grafana.mjs start --docker says which to start')
  for (const docker of [DOCKER_OK, DOCKER_ABSENT]) assert.equal(stackStep({ ...linux, stack: DOWN, docker }, {}).notStarted, undefined)
})

test('step 2 offers Docker only when it answers, and says why not', () => {
  for (const docker of [DOCKER_ABSENT, DOCKER_DOWN]) {
    // with native data, the native stack is the default either way
    const s = stackStep({ ...linux, stack: DOWN, docker, volumes: true, nativeData: true }, {})
    assert.deepEqual([s.choices, s.default], [['native', 'alone', 'skip'], 'native'])
    assert.deepEqual(s.lines, [`Docker is not offered: ${docker.why}`, ALONE_LINE])
    assert.equal(s.ask.includes('docker'), false)
    assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker, nativeData: true }, { yes: true }).run, ['start', '--native', '--yes'])
    assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker }, { docker: true }), { refuse: docker.line, fatal: false })
    assert.deepEqual(stackStep({ ...linux, stack: DOWN, docker }, { docker: true, yes: true }), { refuse: docker.line, fatal: true })
  }
})

test('step 2 with Docker remembered and not answering: skip by default in a terminal, refused under --yes', () => {
  const s = stackStep({ ...linux, stack: DOWN, docker: DOCKER_DOWN, savedWay: 'docker' }, {})
  assert.deepEqual([s.choices, s.default], [['native', 'alone', 'skip'], 'skip'])
  assert.match(s.lines[0], /^the stack last ran under Docker, and Docker's daemon does not answer: once Docker answers, setup starts it again; native starts the native stack, with its own data$/)
  const y = stackStep({ ...linux, stack: DOWN, docker: DOCKER_DOWN, savedWay: 'docker' }, { yes: true })
  assert.equal(y.fatal, true)
  assert.match(y.refuse, /setup --native runs the native stack, with its own data$/)
})

test('step 2 elsewhere than Linux x86_64: Docker alone, never native, and no Docker skips the step', () => {
  for (const sys of [mac, arm]) {
    const s = stackStep({ ...sys, stack: DOWN, docker: DOCKER_OK, savedWay: 'native', volumes: false }, {})
    assert.deepEqual([s.choices, s.default], [['docker', 'skip'], 'docker'])
    assert.equal(s.ask, `under Docker (images that take about ${gb(DOWNLOAD.images)} GB on disk)? [docker/skip] (docker) `)
    assert.deepEqual(stackStep({ ...sys, stack: DOWN, docker: DOCKER_OK }, { yes: true }).run, ['start', '--docker', '--yes'])
    const none = stackStep({ ...sys, stack: DOWN, docker: DOCKER_ABSENT }, {})
    const name = sys === mac ? 'macOS arm64' : 'Linux arm64'
    // Docker Desktop on macOS, Docker itself on Linux
    assert.deepEqual(none, { refuse: `on ${name} the stack runs under Docker: no Docker here; ${sys === mac ? 'install Docker Desktop' : 'install Docker'}, then run setup again`, fatal: false })
    const down = stackStep({ ...sys, stack: DOWN, docker: DOCKER_DOWN }, {})
    assert.equal(down.refuse, `on ${name} the stack runs under Docker: ${DOCKER_DOWN.why}; ${sys === mac ? 'start Docker Desktop' : 'start Docker (its service)'}, then run setup again`)
    // a docker command that is a link to a path that is not there: repair or reinstall Docker Desktop
    // on macOS, Docker on Linux
    const gone = dockerVerdict({ error: { code: 'ENOENT' } }, undefined, { link: { path: '/made-up/bin/docker' }, ...sys })
    assert.equal(stackStep({ ...sys, stack: DOWN, docker: gone }, {}).refuse, `on ${name} the stack runs under Docker: the docker command is a link to a path that is not there; ${sys === mac ? 'repair or reinstall Docker Desktop' : 'repair or reinstall Docker'}, then run setup again`)
    assert.equal(stackStep({ ...sys, stack: DOWN, docker: DOCKER_ABSENT }, { yes: true }).fatal, true)
    assert.deepEqual(stackStep({ ...sys, stack: DOWN, docker: DOCKER_OK }, { native: true }), { refuse: 'the native stack runs on Linux x86_64 only: leave out --native to use Docker', fatal: false })
  }
})

// --- step 2: alloy alone ---

// Made-up values, and a config file that remembers alloy alone as start saves it.
const ADDR = 'https://otlp.example.test/otlp'
const ID = '424242'
const SAVED_ALONE = { collector: 'alloy', forward: { url: ADDR, user: ID, tokenFile: '/made-up/remote.token', share: ['usage', 'sessions'] }, stores: 'off', way: 'native' }
const ALONE_UP = { up: true, way: 'native', ours: 1, exportOn: true, remote: true, alone: true }
const ALONE_DOWN = { up: false, way: null, ours: 0, exportOn: false, remote: true, alone: true }

test('step 2 offers alloy alone on Linux x86_64 alone, in every choice it asks there, never as the default, and --yes never picks it', () => {
  const states = [
    { docker: DOCKER_OK }, { docker: DOCKER_OK, nativeData: true }, { docker: DOCKER_OK, nativeData: true, volumes: true }, { docker: DOCKER_OK, savedWay: 'docker' },
    { docker: DOCKER_DOWN }, { docker: DOCKER_DOWN, savedWay: 'docker' }, { docker: DOCKER_ABSENT }, { docker: DOCKER_STOPPED },
  ]
  for (const sys of [linux, { ...linux, wsl: true }]) {
    for (const f of states) {
      const s = stackStep({ ...sys, stack: DOWN, ...f }, {})
      const at = JSON.stringify(f)
      assert.ok(s.choices.includes('alone'), at)
      assert.notEqual(s.default, 'alone', at)
      assert.equal(s.lines.at(-1), ALONE_LINE, at)
      assert.match(s.ask, / or alone\? \[[a-z/]*alone\/skip\] \([a-z]+\) $/, at)
      // unattended: never alone, never --stores
      const y = stackStep({ ...sys, stack: DOWN, ...f }, { yes: true })
      assert.equal(JSON.stringify(y).includes('stores'), false, at)
      assert.equal(JSON.stringify(y).includes('alone'), false, at)
    }
  }
  // elsewhere: not a word of it
  for (const sys of [mac, arm]) {
    const s = stackStep({ ...sys, stack: DOWN, docker: DOCKER_OK }, {})
    assert.equal(JSON.stringify(s).includes('alone'), false)
  }
  // a way given as a flag is a yes or no: no choice, no alone
  for (const flags of [{ native: true }, { docker: true }]) assert.equal(JSON.stringify(stackStep({ ...linux, stack: DOWN, docker: DOCKER_OK }, flags)).includes('alone'), false)
  // the line: what it is, what it keeps here, what it downloads
  assert.equal(ALONE_LINE, `alone: only Grafana Alloy runs here, sending to a remote such as Grafana Cloud, which keeps the history (about ${mb(DOWNLOAD.alloy)} MB downloaded once)`)
  assert.ok(ALONE_LINE.includes('181 MB'))
})

test('a pick of alloy alone says start\'s own refusal where the config file makes one, and where the stack\'s data stays after Docker', () => {
  const pick = saved => stackStep({ ...linux, stack: DOWN, docker: DOCKER_OK, savedWay: saved.way, saved }, {}).alone
  assert.deepEqual(pick({}), { lines: [] })
  // identity kept in the stores: refused as start refuses setup's words
  const keep = pick({ identity: 'keep' })
  assert.equal(keep.refuse, storesRefusal({ stores: 'off', native: true }, { identity: 'keep' }, { platform: 'linux', arch: 'x64', what: 'start' }))
  assert.equal(keep.refuse, 'identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off')
  // Docker remembered: --native goes past start's refusal, so the line says where the data stays
  assert.deepEqual(pick({ way: 'docker' }), { lines: ['the stack last ran under Docker, and its data stays in Docker\'s volumes: start --stores on --docker goes back to it'] })
  assert.deepEqual(pick({ way: 'native' }), { lines: [] })
})

test('step 2 on a machine that runs alloy alone: what is, and only what the mode takes', () => {
  const step = (stack, flags = {}, saved = SAVED_ALONE) => stackStep({ ...linux, stack, docker: DOCKER_OK, savedWay: saved.way, saved }, flags)
  for (const flags of [{}, { yes: true }]) {
    assert.deepEqual(step(ALONE_UP, flags), { skip: 'alloy alone is up, and the export is on: nothing is kept here; start again applies a change' })
    assert.deepEqual(step({ ...ALONE_UP, way: 'other' }, flags), { skip: 'alloy alone\'s port answers, not started by this command: node scripts/grafana.mjs status says which' })
  }
  const off = step({ ...ALONE_UP, exportOn: false })
  assert.deepEqual(off, {
    run: ['start'], ask: 'alloy alone is up, and the export is off: node scripts/grafana.mjs start turns it on, asking before it writes. run it? [y/N] ', no: 'the export stays off: node scripts/grafana.mjs on turns it on',
  })
  assert.deepEqual(step({ ...ALONE_UP, exportOn: false }, { yes: true }).run, ['start', '--yes'])
  const down = step(ALONE_DOWN)
  assert.deepEqual(down, { run: ['start', '--native'], ask: 'alloy alone is down: what Claude Code sends now is lost. start it again? [y/N] ', no: 'alloy alone stays down: node scripts/grafana.mjs start starts it' })
  assert.deepEqual(step(ALONE_DOWN, { yes: true }).run, ['start', '--native', '--yes'])
  assert.deepEqual(step(ALONE_DOWN, { native: true }).run, ['start', '--native'])
  // no way to pick: no Docker, no native stack, no second alloy alone
  for (const s of [ALONE_UP, ALONE_DOWN, { ...ALONE_UP, exportOn: false }]) assert.equal(step(s).choices, undefined)
  // what the mode refuses is refused in start's words: --docker, identity kept in the stores
  const docker = '--stores off runs natively, on Linux x86_64 (and Windows in the Linux side): start --stores on --docker'
  assert.deepEqual(step(ALONE_DOWN, { docker: true }), { refuse: docker, fatal: false })
  assert.deepEqual(step(ALONE_DOWN, { docker: true, yes: true }), { refuse: docker, fatal: true })
  assert.deepEqual(step(ALONE_DOWN, {}, { ...SAVED_ALONE, identity: 'keep' }), { refuse: 'identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off', fatal: false })
})

test('step 3 with alloy alone: nothing to ask, under --yes too, and a heading that calls the remote what it is', () => {
  for (const flags of [{}, { yes: true }]) {
    assert.deepEqual(remoteStep({ stack: ALONE_UP }, flags), { skip: ALONE_SENDS })
    assert.deepEqual(remoteStep({ stack: ALONE_DOWN }, flags), { skip: 'alloy alone sends to it once it runs (node scripts/grafana.mjs start): share and label change it' })
    assert.equal(remoteStep({ stack: { ...ALONE_UP, way: 'other' } }, flags).skip, 'alloy alone sends to it once it runs (node scripts/grafana.mjs start): share and label change it')
  }
  assert.equal(ALONE_SENDS, 'alloy alone sends to it: share and label change it')
  assert.equal(remoteHeading(false, true), 'the remote, such as Grafana Cloud, which keeps the history')
  assert.equal(remoteHeading(true, true), remoteHeading(false, true))
})

test('stackOf reads alloy alone from status --json: its one service, and stores off', () => {
  const on = 'on, to http://127.0.0.1:4318'
  const one = up => ({ shape: 1, stores: 'off', services: [{ service: 'otelcol', shown: 'alloy alone', up, whose: up ? 'this' : null }], settings: { claude: on, skyggn: on }, forward: { url: ADDR } })
  assert.deepEqual(stackOf(one(true)), { ...ALONE_UP, exportOn: true })
  assert.deepEqual(stackOf(one(false)), { ...ALONE_DOWN, exportOn: true })
  // with the stores on there is no such key
  assert.equal('alone' in stackOf(statusFacts({ up: true })), false)
})

// --- step 3: a remote ---

test('step 3 is asked only in a terminal, on a stack this command started that is up, with no remote set', () => {
  assert.match(remoteStep({ stack: UP }, { yes: true }).skip, /^a remote is set up in a terminal: node scripts\/grafana\.mjs setup, or node scripts\/grafana\.mjs token, then /)
  assert.equal(remoteStep({ stack: { ...UP, remote: true } }, {}).skip, 'a remote is set: share and label change it')
  assert.equal(remoteStep({ stack: DOWN }, {}).skip, 'a remote needs the stack: node scripts/grafana.mjs setup again once it runs')
  assert.match(remoteStep({ stack: { ...UP, way: 'other' } }, {}).skip, /not started by this command/)
  assert.deepEqual(remoteStep({ stack: UP }, {}), { ask: 'forward a copy? [y/N] ', way: 'native' })
  assert.deepEqual(remoteStep({ stack: { ...UP, way: 'docker', exportOn: false } }, {}), { ask: 'forward a copy? [y/N] ', way: 'docker' })
})

test('promptWords takes the flags out of the refusals of an address and an id, and keeps a token\'s words', () => {
  const file = '/home/you/.config/skyggn/remote.token'
  const answers = ['', 'not an address', 'http://example.com/otlp', 'ftp://example.com', 'otlp-gateway.example', 'https://u:p@example.com', 'https://example.com/otlp?k=v',
    'https://example.com/otlp#x', 'glc_planted', 'a b', 'id=1', 'x/y', '   ']
  const refusals = [...answers.map(a => toRefusal(a, file)), ...answers.map(a => userRefusal(a, file))].filter(Boolean)
  assert.ok(refusals.length >= 15)
  for (const r of refusals) assert.doesNotMatch(promptWords(r), /--(to|user)\b/, r)
  assert.equal(promptWords(toRefusal('', file)), 'an address such as https://otlp-gateway-<region>.grafana.net/otlp')
  assert.equal(promptWords(toRefusal('http://example.com', file)), 'an https address (an http one only on 127.0.0.1 or localhost)')
  assert.equal(promptWords(userRefusal('', file)), 'the instance id the remote gives')
  assert.equal(promptWords(userRefusal('glc_planted', file)), `the id alone: the token goes in ${file}`)
  // a token in the address's or the label's place: the token goes in its file, never at this prompt
  assert.match(toRefusal('https://u:p@example.com', file), /^a token is never given on the command line: /)
  assert.equal(promptWords(toRefusal('https://u:p@example.com', file)), `a token goes in ${file}, never at this prompt`)
  assert.match(labelRefusal('glc_madeUpTokenValue0123456789', file), /^a label is not a token: .*command line/)
  assert.equal(promptWords(labelRefusal('glc_madeUpTokenValue0123456789', file)), `a label is not a token: the token goes in ${file}, never at this prompt`)
  for (const r of [toRefusal('https://u:p@example.com', file), labelRefusal('glc_madeUpTokenValue0123456789', file)]) assert.doesNotMatch(promptWords(r), /command line|run this again|history/)
  // a label refused for its form is kept as it is
  assert.equal(promptWords(labelRefusal('bad label!', file)), labelRefusal('bad label!', file))
  assert.equal(promptWords(null), null)
})

test('plan gives every step for a whole state, and Node 21 stops it before any step', () => {
  const facts = {
    words: [], node: 'v22.23.4', tty: true, ...linux, root: ROOTED, settings: settingsOf(undefined), stack: DOWN, docker: DOCKER_OK, volumes: false,
  }
  const p = plan(facts, {})
  assert.equal(p.settings.value, ROOTED)
  assert.equal(p.stack.default, 'docker')
  assert.match(p.remote.skip, /needs the stack/)
  assert.equal(p.cloud.line, `the dashboards in Grafana Cloud: docs/grafana.md, ${CLOUD_HEADING}`)
  assert.deepEqual(plan({ ...facts, node: 'v21.7.3' }, { yes: true }), { stop: nodeLine('v21.7.3') })
  const y = plan({ ...facts, stack: UP }, { yes: true })
  assert.match(y.remote.skip, /set up in a terminal/)
})

test('stackOf reads status --json: all five up, whose, the export on to this stack, a remote', () => {
  const svc = whose => ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'].map(service => ({ service, up: whose !== null, whose }))
  const on = { claude: 'on, to http://127.0.0.1:4318', skyggn: 'on, to http://127.0.0.1:4318' }
  assert.deepEqual(stackOf({ services: svc('this'), settings: on, forward: null }), UP)
  assert.deepEqual(stackOf({ services: svc('docker'), settings: on, forward: {} }), { ...UP, way: 'docker', ours: 0, remote: true })
  assert.equal(stackOf({ services: svc('other'), settings: on }).way, 'other')
  assert.deepEqual(stackOf({ services: svc(null), settings: { claude: 'off', skyggn: 'off' }, forward: null }), DOWN)
  const partly = svc('this')
  partly[4] = { service: 'grafana', up: false, whose: null }
  assert.equal(stackOf({ services: partly, settings: on }).up, false)
  // four of this command's native services up: a stack partly up, start's to finish
  assert.equal(stackOf({ services: partly, settings: on }).ours, 4)
  assert.equal(stackOf({ services: svc('this'), settings: { claude: 'on, to http://example.com (not this stack)', skyggn: on.skyggn } }).exportOn, false)
  assert.equal(stackOf({ services: svc('this'), settings: { claude: on.claude, skyggn: 'off' } }).exportOn, false)
})

test('the pointer of step 4 names a heading docs/grafana.md has', () => {
  assert.match(readFileSync(join(ROOT, 'docs', 'grafana.md'), 'utf8'), new RegExp(`^#+ ${CLOUD_HEADING}$`, 'm'))
})

// --- the write ---

const KEY_OF = file => JSON.parse(readFileSync(file, 'utf8')).env.CLAUDE_CODE_PLUGIN_DIRS
const LAYOUTS = {
  'two spaces': '{\n  "theme": "dark",\n  "env": {\n    "FOO": "1"\n  }\n}\n',
  'four spaces': '{\n    "theme": "dark",\n    "permissions": {\n        "allow": [\n            "Bash"\n        ]\n    }\n}\n',
  tabs: '{\n\t"model": "opus",\n\t"pluginConfigs": {\n\t\t"other": {\n\t\t\t"options": {}\n\t\t}\n\t}\n}\n',
  'one line': '{"theme":"dark","env":{"FOO":"1"}}',
  'no newline at the end': '{\n  "theme": "dark"\n}',
}

test('the key is written with the file\'s layout and mode kept, and the copy made', () => {
  const dir = scratch()
  try {
    for (const [name, text] of Object.entries(LAYOUTS)) {
      const file = join(dir, `${name.replace(/ /g, '-')}.json`)
      writeFileSync(file, text)
      chmodSync(file, 0o640)
      const done = writeKey(file, ROOT, false)
      const after = readFileSync(file, 'utf8')
      assert.equal(KEY_OF(file), ROOT, name)
      assert.equal(statSync(file).mode & 0o777, 0o640, name)
      assert.equal(readFileSync(done.copy, 'utf8'), text, name)
      assert.equal(done.copy, `${file}${COPY_SUFFIX}`)
      // the layout: the same indent, line ends and last newline as before
      const indent = /\n([ \t]+)\S/.exec(text)?.[1]
      if (indent) assert.ok(after.includes(`\n${indent}"`), name)
      else assert.equal(after.includes('\n'), false, name)
      assert.equal(after.endsWith('\n'), text.endsWith('\n'), name)
      // what was there stays
      for (const [k, v] of Object.entries(JSON.parse(text))) if (k !== 'env') assert.deepEqual(JSON.parse(after)[k], v, name)
    }
    assert.equal(existsSync(join(dir, 'two-spaces.json.made-by-skyggn-grafana')), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a new settings file is made at 600 with no copy, and a link stays a link', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'claude', 'settings.json')
    const done = writeKey(file, ROOT, false)
    assert.deepEqual(done, { made: true, copy: null })
    assert.equal(statSync(file).mode & 0o777, 0o600)
    assert.equal(KEY_OF(file), ROOT)
    assert.equal(existsSync(`${file}${COPY_SUFFIX}`), false)
    // through a link, as setupIo hands the real file on
    const real = join(dir, 'real.json')
    writeFileSync(real, '{}\n')
    const link = join(dir, 'link.json')
    symlinkSync(real, link)
    const io = setupIo({ env: { HOME: dir, SKYGGN_GRAFANA_SETTINGS: link, SKYGGN_GRAFANA_CONFIG: join(dir, 'g.json') }, root: ROOT })
    io.writeSettings(ROOT, false)
    assert.ok(lstatSync(link).isSymbolicLink())
    assert.equal(readlinkSync(link), real)
    assert.equal(KEY_OF(real), ROOT)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the copy is made once and never replaced, and the joined value is written with force', () => {
  const dir = scratch()
  try {
    const file = join(dir, 'settings.json')
    const first = '{"env":{"CLAUDE_CODE_PLUGIN_DIRS":"/opt/mod-a"}}\n'
    writeFileSync(file, first)
    writeKey(file, `/opt/mod-a${delimiter}${ROOT}`, true)
    assert.equal(KEY_OF(file), `/opt/mod-a${delimiter}${ROOT}`)
    writeFileSync(file, '{"env":{"CLAUDE_CODE_PLUGIN_DIRS":"/opt/mod-b"}}\n')
    const done = writeKey(file, `/opt/mod-b${delimiter}${ROOT}`, true)
    assert.equal(readFileSync(done.copy, 'utf8'), first)
    // without force a different value is a clash, and nothing is written
    writeFileSync(file, '{"env":{"CLAUDE_CODE_PLUGIN_DIRS":"/opt/mod-c"}}\n')
    assert.throws(() => writeKey(file, ROOT, false), /holds something else: nothing written/)
    assert.equal(KEY_OF(file), '/opt/mod-c')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a read-only file or folder is refused in start\'s words, and nothing is written', { skip: process.getuid?.() === 0 ? 'as root a mode keeps nothing out' : false }, async () => {
  const dir = scratch()
  try {
    const file = join(dir, 'settings.json')
    writeFileSync(file, '{}\n')
    chmodSync(file, 0o400)
    assert.throws(() => writeKey(file, ROOT, false), { message: `${file} is read-only: nothing written` })
    assert.equal(readFileSync(file, 'utf8'), '{}\n')
    assert.equal(existsSync(`${file}${COPY_SUFFIX}`), false)
    const shut = join(dir, 'shut')
    mkdirSync(shut)
    chmodSync(shut, 0o500)
    assert.throws(() => writeKey(join(shut, 'settings.json'), ROOT, false), { message: `${shut} cannot be written: nothing written` })
    assert.equal(existsSync(join(shut, 'settings.json')), false)
    chmodSync(shut, 0o700)
    // and the run says so at step 1, and stops
    const r = runCase({ answers: [], status: [], settingsFile: file })
    await r.done
    assert.equal(r.code(), 1)
    assert.ok(r.printed().includes(`        ${file} is read-only: nothing written`), r.printed().join('\n'))
    assert.equal(r.reads(), 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the run, with every outside thing made up ---

const PAD = '        '
const CTRL_C = Symbol('Ctrl-C')
const EOF = Symbol('end of input')
// status --json's answer for a stack `UP`-like state.
function statusFacts({ up, way = 'native', exportOn = up, remote = false, alone = false }) {
  const whose = up ? { native: 'this', docker: 'docker', other: 'other' }[way] : null
  const on = 'on, to http://127.0.0.1:4318'
  // with the stores off, as status --json says alloy alone: its one service, and the remote it needs
  const services = alone ? ['otelcol'] : ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana']
  return {
    shape: 1,
    ...(alone ? { stores: 'off' } : {}),
    services: services.map(service => ({ service, up, whose })),
    settings: exportOn ? { claude: on, skyggn: on } : { claude: 'off', skyggn: 'off' },
    forward: remote || alone ? { url: 'https://otlp-gateway-made-up.example/otlp' } : null,
  }
}

// A run of setup on scratch files, everything else made up: `answers` to its questions in order
// (CTRL_C, EOF), `status` the answers of each status read in order (the last one stays), `children`
// what a step's child gives (`{ code }`, `{ interrupted }`...) by its words, `docker` the verdict.
function runCase({ answers = [], status = [statusFacts({ up: false })], children = () => ({ code: 0, signal: null, error: null }), flags = {}, docker = DOCKER_ABSENT, volumes = { found: false },
  system = linux, settingsFile, settingsText, env = {}, tokenThere = false, nodeVersion = 'v22.23.4', here = {}, claude = { path: '/usr/local/bin/claude', desktop: false },
  alloyCached = false, windowsSide = false, root = ROOT, saved } = {}) {
  const dir = scratch()
  const file = settingsFile ?? join(dir, 'settings.json')
  if (settingsText !== undefined) writeFileSync(file, settingsText)
  // what the config file remembers, as start would have saved it
  if (saved !== undefined) writeFileSync(join(dir, 'grafana.json'), `${JSON.stringify(saved, null, 2)}\n`)
  const printed = []
  const asked = []
  const seen = []
  const spawned = []
  let reads = 0
  let dockerAsked = 0
  let volumesAsked = 0
  let code
  const signals = new EventEmitter()
  const vars = { HOME: join(dir, 'home'), SKYGGN_GRAFANA_SETTINGS: file, SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json'), ...env }
  for (const k of Object.keys(vars)) if (vars[k] === undefined) delete vars[k]
  const io = setupIo({
    env: vars,
    flags, root, ...system, isTTY: !flags.yes, nodeVersion, version: '0.0.0-spec',
    print: line => { printed.push(line); seen.push(line) },
    signals,
    exit: c => { throw new Error(`exit ${c}`) },
    ask: async q => {
      asked.push(q)
      seen.push(`? ${q}`)
      if (!answers.length) throw new Error(`asked more than the test answers: ${q}`)
      const a = answers.shift()
      return a === CTRL_C ? null : a === EOF ? undefined : a
    },
    spawnStep: async args => {
      spawned.push(args)
      return { code: 0, signal: null, error: null, interrupted: false, ...children(args, { config: join(dir, 'grafana.json') }) }
    },
    readStatus: async () => {
      reads++
      const s = status[Math.min(reads - 1, status.length - 1)]
      return s && s.why ? s : s ? { facts: s } : { why: 'status gave no answer in 200 s' }
    },
    dockerVerdict: async () => { dockerAsked++; return docker },
    volumes: async () => { volumesAsked++; return volumes },
    startFacts: () => here,
    tokenFile: () => join(dir, 'remote.token'),
    exists: f => (f === join(dir, 'remote.token') ? tokenThere : existsSync(f)),
    claude: () => claude,
    alloyCached: () => alloyCached,
  })
  // this folder as if on a Windows drive, seen from the Linux side
  if (windowsSide) {
    const facts = io.settings
    io.settings = () => ({ ...facts(), windowsSide: true })
  }
  const done = runSetup(io).then(c => { code = c }).finally(() => rmSync(dir, { recursive: true, force: true }))
  return {
    done,
    code: () => code, printed: () => printed, asked: () => asked, seen: () => seen, spawned: () => spawned, reads: () => reads, dockerAsked: () => dockerAsked, volumesAsked: () => volumesAsked,
    file,
  }
}
// A case whose settings file is kept: in a folder of the test's own.
async function kept(opts = {}) {
  const dir = scratch()
  const file = join(dir, 'settings.json')
  if (opts.settingsText !== undefined) writeFileSync(file, opts.settingsText)
  try {
    const c = runCase({ ...opts, settingsFile: file, settingsText: undefined })
    await c.done
    const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined
    return { ...c, text }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
const out = c => c.printed().join('\n')
const keyIn = text => (text === undefined ? undefined : JSON.parse(text).env?.CLAUDE_CODE_PLUGIN_DIRS)

test('setup --yes loads the mod, starts the stack natively and never asks a remote', async () => {
  const c = await kept({ flags: { yes: true }, status: [statusFacts({ up: false }), statusFacts({ up: true })] })
  assert.equal(c.code(), 0, out(c))
  assert.equal(keyIn(c.text), ROOT)
  assert.deepEqual(c.asked(), [])
  assert.deepEqual(c.spawned(), [['start', '--native', '--yes']])
  assert.match(out(c), /^3 of 4 {2}a copy to a remote.*\n {8}a remote is set up in a terminal: /m)
  assert.match(out(c), /^4 of 4 {2}the dashboards in Grafana Cloud: docs\/grafana\.md, The dashboards in Grafana Cloud$/m)
  assert.match(c.printed().at(-1), /^done: open a new Claude Code thread; \/skyggn opens the pane, and its foot says 0\.0\.0-spec\. /)
  // the token is never run, nor a start with --to
  assert.equal(c.spawned().some(a => a[0] === 'token' || a.includes('--to')), false)
  // one read of status, before step 2: --yes does not read it again for a remote it never sets
  assert.equal(c.reads(), 1)
})

test('setup --yes --docker starts under Docker; Docker that answers is the default, and its volumes are asked only beside native data', async () => {
  const d = await kept({ flags: { yes: true, docker: true }, docker: DOCKER_OK })
  assert.deepEqual(d.spawned(), [['start', '--docker', '--yes']])
  assert.equal(d.volumesAsked(), 0)
  const fresh = await kept({ flags: { yes: true }, docker: DOCKER_OK, volumes: { found: true } })
  assert.deepEqual([fresh.spawned(), fresh.volumesAsked()], [[['start', '--docker', '--yes']], 0])
  // the native stores hold data: the native stack, unless this command's volumes are there too
  const n = await kept({ flags: { yes: true }, docker: DOCKER_OK, volumes: { found: false }, here: { nativeData: true } })
  assert.deepEqual([n.spawned(), n.volumesAsked()], [[['start', '--native', '--yes']], 1])
  const both = await kept({ flags: { yes: true }, docker: DOCKER_OK, volumes: { found: true }, here: { nativeData: true, data: '~/d' } })
  assert.deepEqual([both.code(), both.spawned()], [1, []])
  assert.ok(both.printed().includes('        the stack\'s data is both in ~/d (natively) and in Docker\'s volumes: setup --native or setup --docker says which to start'), out(both))
  // a volume call that gives nothing is no volumes, said in one line
  const f = await kept({ flags: { yes: true }, docker: DOCKER_OK, volumes: { found: false, why: 'docker volume ls failed' }, here: { nativeData: true } })
  assert.deepEqual(f.spawned(), [['start', '--native', '--yes']])
  assert.ok(f.printed().includes('        docker volume ls failed: taken as no volumes'))
  // no way remembered, no native data, and Docker not answering: --yes refuses, naming --native
  const down = await kept({ flags: { yes: true }, docker: DOCKER_DOWN })
  assert.deepEqual([down.code(), down.spawned()], [1, []])
  assert.ok(down.printed().includes('        Docker\'s daemon does not answer: start Docker (its service) and run setup again, or setup --native to run the stack natively (which is then remembered)'), out(down))
  // with no docker command at all, the native stack
  const absent = await kept({ flags: { yes: true }, docker: DOCKER_ABSENT })
  assert.deepEqual([absent.code(), absent.spawned()], [0, [['start', '--native', '--yes']]])
})

test('setup --yes in Windows\' Linux side with a docker that is a link to a path that is not there and nothing kept: no start is run, and it exits 1 on start\'s stop', async () => {
  const c = await kept({ flags: { yes: true }, system: { ...linux, wsl: true }, docker: DOCKER_STOPPED })
  assert.equal(c.code(), 1, out(c))
  assert.deepEqual(c.spawned(), [])
  assert.equal(c.printed().at(-1), 'setup stopped: no stack: Docker Desktop is not running (the docker command is a link to a path that is not there): start Docker Desktop and run setup again, or setup --native to run the stack natively (which is then remembered)')
})

test('setup --yes on macOS with no Docker writes step 1, then exits 1 after step 4\'s line', async () => {
  const c = await kept({ flags: { yes: true }, system: mac, docker: DOCKER_ABSENT })
  assert.equal(c.code(), 1)
  assert.equal(keyIn(c.text), ROOT)
  assert.deepEqual(c.spawned(), [])
  const lines = c.printed()
  // with the stores on, --yes says no more of Cloud than the heading
  assert.match(lines.at(-2), /^4 of 4 /)
  assert.equal(lines.at(-1), 'setup stopped: no stack: on macOS arm64 the stack runs under Docker: no Docker here; install Docker Desktop, then run setup again')
  // in a terminal the step is skipped, and setup ends well
  const t = await kept({ answers: ['y'], system: mac, docker: DOCKER_ABSENT })
  assert.equal(t.code(), 0, out(t))
})

test('end of input is a no at a yes or no question, skip at the way, and stops setup at the address, the id and the label', async () => {
  // the way: skip, nothing started
  const way = await kept({ answers: ['n', EOF], docker: DOCKER_OK })
  assert.deepEqual([way.code(), way.spawned()], [0, []])
  assert.ok(way.printed().includes('        the stack is not started: node scripts/grafana.mjs start starts it'), way.printed().join('\n'))
  // where start would stop too, the line says what start says there
  for (const [docker, words] of [[DOCKER_DOWN, 'start Docker (its service) and run it again'], [DOCKER_STOPPED, 'start Docker Desktop and run it again']]) {
    const down = await kept({ answers: ['n', EOF], docker, system: docker === DOCKER_STOPPED ? { ...linux, wsl: true } : linux })
    assert.deepEqual([down.code(), down.spawned()], [0, []])
    assert.ok(down.printed().includes(`        the stack is not started, and node scripts/grafana.mjs start stops here too: ${words}, or node scripts/grafana.mjs start --native to run the stack natively (which is then remembered)`), down.printed().join('\n'))
    assert.equal(out(down).includes('start starts it'), false)
  }
  // the remote's question: a no, and setup goes on to its last line
  const up = { status: [statusFacts({ up: true })], tokenThere: true, settingsText: JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }) }
  const forward = await kept({ ...up, answers: [EOF] })
  assert.equal(forward.code(), 0)
  assert.ok(forward.printed().some(l => l.trim().startsWith('nothing forwarded:')), forward.printed().join('\n'))
  // the address, the id, the label: setup stops at step 3, and start --to never runs
  for (const answers of [['y', EOF], ['y', 'https://otlp-gateway-made-up.example/otlp', EOF], ['y', 'https://otlp-gateway-made-up.example/otlp', '135791', EOF]]) {
    const c = await kept({ ...up, answers })
    assert.equal(c.code(), 1, answers.length)
    assert.equal(c.printed().at(-1), 'setup stopped at step 3 (the remote): what is done stays; node scripts/grafana.mjs doctor says where things are')
    assert.deepEqual(c.spawned(), [])
  }
})

test('a no at step 1 writes nothing and goes on; a yes writes', async () => {
  const no = await kept({ answers: ['n', 'skip'], docker: DOCKER_OK })
  assert.equal(no.text, undefined)
  assert.ok(no.printed().includes('        nothing written: setup again asks again, or add it by hand (docs/runbook.md, 2)'))
  assert.equal(no.code(), 0)
  for (const a of ['', 'N', 'nope', EOF]) assert.equal((await kept({ answers: [a, 'skip'] })).text, undefined, String(a))
  const yes = await kept({ answers: ['y', 'skip'] })
  assert.equal(keyIn(yes.text), ROOT)
  assert.ok(yes.printed().includes('        written: a new file, readable by you alone'))
  const there = await kept({ answers: ['yes', 'skip'], settingsText: '{"theme":"dark"}\n' })
  assert.equal(keyIn(there.text), ROOT)
  assert.match(out(there), /written; the file as it was before setup first changed it: .*settings\.json\.before-skyggn-setup/)
})

test('step 1 says doctor\'s claude line before its question where no claude is on the PATH, and the last line follows it', async () => {
  const wsl = { ...linux, wsl: true }
  const cases = [
    [wsl, { path: undefined, desktop: false }, false],
    [linux, { path: undefined, desktop: false }, false],
    [wsl, { path: undefined, desktop: true }, true],
    [mac, { path: undefined, desktop: true }, true],
    [mac, { path: undefined, desktop: false }, false],
  ]
  for (const [system, claude, here] of cases) {
    const c = await kept({ answers: ['y', 'skip'], system, claude, docker: DOCKER_OK })
    const line = `        claude: ${claudeAbsent({ ...system, desktop: claude.desktop }).text}`
    const at = c.seen().indexOf(line)
    assert.ok(at > 0, out(c))
    assert.ok(at < c.seen().findIndex(l => l.startsWith('? ')), c.seen().join('\n'))
    assert.equal(keyIn(c.text), ROOT)
    assert.equal(c.code(), 0)
    if (here) assert.match(c.printed().at(-1), /^done: open a new Claude Code thread; /, out(c))
    else assert.match(c.printed().at(-1), /^done, but no Claude Code runs here yet, as the claude line above says: /, out(c))
  }
  // a claude on the PATH: no claude line, and the pane is named
  const there = await kept({ answers: ['y', 'skip'] })
  assert.equal(there.printed().some(l => l.trim().startsWith('claude:')), false)
  assert.match(there.printed().at(-1), /^done: open a new Claude Code thread; /)
  // under --yes the same
  const y = await kept({ flags: { yes: true }, claude: { path: undefined, desktop: false } })
  assert.ok(y.printed().includes('        claude: none on the PATH: install Claude Code'), out(y))
  assert.match(y.printed().at(-1), /^done, but no Claude Code runs here yet/)
})

test('step 1 on the Windows side says doctor\'s line and asks before writing; --yes writes nothing and stops', async () => {
  const wsl = { ...linux, wsl: true }
  const t = await kept({ answers: ['y', 'skip'], system: wsl, windowsSide: true })
  const at = t.seen().indexOf(`        ${WINDOWS_SIDE}`)
  assert.ok(at > 0 && at < t.seen().findIndex(l => l.startsWith('? ')), t.seen().join('\n'))
  assert.equal(keyIn(t.text), ROOT)
  const n = await kept({ answers: ['n', 'skip'], system: wsl, windowsSide: true })
  assert.equal(n.text, undefined)
  const y = await kept({ flags: { yes: true }, system: wsl, windowsSide: true })
  assert.deepEqual([y.code(), y.text, y.spawned()], [1, undefined, []])
  assert.ok(y.printed().includes('        setup --yes does not write a folder on the Windows side: setup in a terminal asks first'), out(y))
  // in the Linux home: no such line
  const home = await kept({ answers: ['y', 'skip'], system: wsl })
  assert.equal(out(home).includes(WINDOWS_SIDE), false)
})

test('the last line after a no at step 1: not loaded, or the other skyggn named; already loaded is done', async () => {
  const no = await kept({ answers: ['n', 'skip'] })
  assert.match(no.printed().at(-1), /^done, but skyggn is not loaded here: node scripts\/grafana\.mjs setup again asks at step 1, or add it by hand \(docs\/runbook\.md, 2\)\. /)
  const loaded = await kept({ answers: ['skip'], settingsText: JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }) })
  assert.match(loaded.printed().at(-1), /^done: open a new Claude Code thread; /)
  const dir = scratch()
  try {
    const other = join(dir, 'old-skyggn')
    mkdirSync(join(other, '.claude-plugin'), { recursive: true })
    writeFileSync(join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.9.0' }))
    const kept1 = await kept({ answers: ['n', 'skip'], settingsText: JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: other } }) })
    assert.equal(keyIn(kept1.text), other)
    assert.ok(kept1.printed().some(l => /^ {8}nothing written: \S+ still names /.test(l) && l.endsWith(` still names ${other} (0.9.0), and Claude Code loads one copy at a time; setup again asks again`)), out(kept1))
    assert.equal(kept1.printed().at(-1), `done, but the settings name ${other} (0.9.0) in this folder's place: node scripts/grafana.mjs setup again replaces it at step 1. node scripts/grafana.mjs doctor says what is here.`)
    // no line after the no suggests a second copy by hand, nor the pane
    const after = kept1.printed().slice(kept1.printed().findIndex(l => l.includes('nothing written')))
    for (const l of after) assert.doesNotMatch(l, /by hand|runbook\.md, 2|\/skyggn opens/, l)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('setup with this clone\'s own mod/ named: --yes and a yes write this folder in its place, a no keeps it and says it loads', async () => {
  const mod = join(ROOT, 'mod')
  const settingsText = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: mod } })
  const y = await kept({ flags: { yes: true }, settingsText })
  assert.equal(y.code(), 0, out(y))
  assert.equal(keyIn(y.text), ROOT)
  assert.doesNotMatch(out(y), /another skyggn|one copy at a time/)
  const yes = await kept({ answers: ['y', 'skip'], settingsText })
  assert.equal(keyIn(yes.text), ROOT)
  assert.ok(yes.asked().some(q => q.endsWith(`replace ${mod}, this clone's own plugin folder, with this folder? [y/N] `)), yes.asked().join('\n'))
  const no = await kept({ answers: ['n', 'skip'], settingsText })
  assert.equal(keyIn(no.text), mod)
  assert.ok(no.printed().some(l => l.endsWith(`still names ${mod}, this clone's own plugin folder, which loads; setup again asks again`)), out(no))
  assert.match(no.printed().at(-1), /^done: open a new Claude Code thread; /)
  // the root and mod/ both named: step 1 is done, and the file stays as it was
  const both = await kept({ flags: { yes: true }, settingsText: JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: `${ROOT}${delimiter}${mod}` } }) })
  assert.equal(keyIn(both.text), `${ROOT}${delimiter}${mod}`)
  assert.ok(both.printed().some(l => l.endsWith('already names this folder')), out(both))
})

test('a no at step 2 with the stack up and the export off says the export stays off and how to turn it on', async () => {
  const c = await kept({ answers: ['y', 'n', 'n'], status: [statusFacts({ up: true, exportOn: false })] })
  assert.equal(c.code(), 0, out(c))
  assert.deepEqual(c.spawned(), [])
  assert.ok(c.printed().includes('        the export stays off: node scripts/grafana.mjs on turns it on'), out(c))
  assert.equal(out(c).includes('the stack is not started'), false)
  // a stack that is down, and a no: not started, as before
  const down = await kept({ answers: ['y', 'skip'], docker: DOCKER_OK })
  assert.ok(down.printed().includes('        the stack is not started: node scripts/grafana.mjs start starts it'))
})

test('step 3\'s heading names Alloy\'s download only where it asks on this command\'s native stack and Alloy is not in the cache', async () => {
  const heading = c => c.printed().find(l => l.startsWith('3 of 4'))
  const alloy = `natively it adds Alloy, about ${mb(DOWNLOAD.alloy)} MB to download`
  const asked = await kept({ answers: ['y', 'n'], status: [statusFacts({ up: true })] })
  assert.ok(heading(asked).includes(alloy), heading(asked))
  assert.equal(heading(asked), `3 of 4  a copy to a remote, such as Grafana Cloud (optional; ${alloy})`)
  const cached = await kept({ answers: ['y', 'n'], status: [statusFacts({ up: true })], alloyCached: true })
  const docker = await kept({ answers: ['y', 'n'], status: [statusFacts({ up: true, way: 'docker' })] })
  const down = await kept({ answers: ['y', 'skip'], status: [statusFacts({ up: false })] })
  const set = await kept({ answers: ['y'], status: [statusFacts({ up: true, remote: true })] })
  const yes = await kept({ flags: { yes: true }, status: [statusFacts({ up: false }), statusFacts({ up: true })] })
  const other = await kept({ answers: ['y', 'n'], status: [statusFacts({ up: true, way: 'other' })] })
  // under --yes with a stack already up before step 2, this command's native one or a stranger's
  const yesUp = await kept({ flags: { yes: true }, status: [statusFacts({ up: true })] })
  const yesOther = await kept({ flags: { yes: true }, status: [statusFacts({ up: true, way: 'other' })] })
  for (const c of [cached, docker, down, set, yes, other, yesUp, yesOther]) assert.equal(heading(c), '3 of 4  a copy to a remote, such as Grafana Cloud (optional)', out(c))
  for (const c of [yesUp, yesOther]) assert.doesNotMatch(out(c), /Alloy/, out(c))
  assert.equal(remoteHeading(false), 'a copy to a remote, such as Grafana Cloud (optional)')
})

test('token ended by a Ctrl-C it read itself (exit 130) is the person\'s stop: setup stops at step 3, start --to never runs', async () => {
  const answers = ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', '']
  const c = await kept({ answers: [...answers], status: [statusFacts({ up: true })], children: a => (a[0] === 'token' ? { code: 130 } : {}) })
  assert.equal(c.code(), 1)
  assert.deepEqual(c.spawned(), [['token']])
  assert.equal(c.printed().at(-1), 'setup stopped at step 3 (the remote): what is done stays; node scripts/grafana.mjs doctor says where things are')
  assert.equal(out(c).includes('ended with 130'), false)
  // another code is no token written, as token's own line says: setup asks again
  const f = await kept({ answers: [...answers], status: [statusFacts({ up: true })], children: a => (a[0] === 'token' ? { code: 1 } : {}) })
  assert.equal(f.printed().at(-1), 'setup stopped at step 3 (the remote): no token written (token\'s line above says why); what is done stays; node scripts/grafana.mjs setup asks again')
})

test('a Ctrl-C at each of setup\'s own questions writes nothing of that step and stops setup', async () => {
  const stopped = at => `setup stopped${at ? ` at ${at}` : ''}: what is done stays; node scripts/grafana.mjs doctor says where things are`
  const one = await kept({ answers: [CTRL_C] })
  assert.equal(one.code(), 1)
  assert.equal(one.text, undefined)
  assert.equal(one.printed().at(-1), stopped('step 1 (the mod)'))
  assert.equal(one.reads(), 0)
  // the way's question
  const two = await kept({ answers: ['y', CTRL_C], docker: DOCKER_OK })
  assert.equal(two.code(), 1)
  assert.equal(keyIn(two.text), ROOT)
  assert.deepEqual(two.spawned(), [])
  assert.equal(two.printed().at(-1), stopped('step 2 (the stack)'))
  // the yes or no of a stack up with the export off
  const off = await kept({ answers: ['y', CTRL_C], status: [statusFacts({ up: true, exportOn: false })] })
  assert.deepEqual([off.code(), off.spawned()], [1, []])
  // forward a copy?
  const three = await kept({ answers: ['y', CTRL_C], status: [statusFacts({ up: true })] })
  assert.deepEqual([three.code(), three.spawned()], [1, []])
  assert.equal(three.printed().at(-1), stopped('step 3 (the remote)'))
  // the address, the id and the label
  for (let i = 0; i < 3; i++) {
    const answers = ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', 'planted-label'].slice(0, 2 + i)
    const c = await kept({ answers: [...answers, CTRL_C], status: [statusFacts({ up: true })], tokenThere: true })
    assert.equal(c.code(), 1, String(i))
    assert.deepEqual(c.spawned(), [], String(i))
    assert.equal(c.printed().at(-1), stopped('step 3 (the remote)'))
  }
})

test('another skyggn is replaced in a terminal on a yes, and refused under --yes before any read or child', async () => {
  const dir = scratch()
  try {
    const other = join(dir, 'old-skyggn')
    mkdirSync(join(other, '.claude-plugin'), { recursive: true })
    writeFileSync(join(other, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'skyggn', version: '0.9.0' }))
    const settingsText = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: other } })
    const t = await kept({ answers: ['y', 'skip'], settingsText })
    assert.ok(t.asked()[0].endsWith(`replace ${other} (0.9.0) with this folder? [y/N] `), t.asked()[0])
    assert.equal(keyIn(t.text), ROOT)
    const y = await kept({ flags: { yes: true }, settingsText })
    assert.equal(y.code(), 1)
    assert.equal(keyIn(y.text), other)
    assert.deepEqual([y.spawned(), y.reads(), y.dockerAsked()], [[], 0, 0])
    assert.match(out(y), /names another skyggn, .*old-skyggn: setup in a terminal replaces it, or edit the file/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with skyggn installed by name on, step 1 says this folder takes its place before it asks, and under --yes before it writes', async () => {
  const settingsText = JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': true } })
  const t = await kept({ answers: ['y', 'skip'], settingsText })
  const at = t.seen().indexOf(`        ${INSTEAD_LINE}`)
  assert.ok(at > 0 && t.seen()[at + 1].startsWith('? ') && t.seen()[at + 1].endsWith('write it? [y/N] '), t.seen().join('\n'))
  assert.equal(keyIn(t.text), ROOT)
  assert.equal(JSON.parse(t.text).enabledPlugins['skyggn@skyggn'], true)
  const y = await kept({ flags: { yes: true }, settingsText, status: [statusFacts({ up: true })] })
  assert.equal(y.code(), 0, out(y))
  assert.ok(y.printed().includes(`        ${INSTEAD_LINE}`), out(y))
  assert.equal(keyIn(y.text), ROOT)
  // a no writes nothing, the line said all the same; the last line says the installed copy loads
  const no = await kept({ answers: ['n', 'skip'], settingsText })
  assert.ok(no.printed().includes(`        ${INSTEAD_LINE}`))
  assert.equal(keyIn(no.text), undefined)
  assert.equal(no.printed().at(-1), 'done: skyggn installed by name (skyggn@skyggn) loads in new threads and reads its own options, so skyggn\'s own records reach Grafana only from a clone that loads: node scripts/grafana.mjs setup again asks at step 1. node scripts/grafana.mjs doctor says what is here.')
})

test('with skyggn@inline turned off, setup says so at step 1 and in its last line, written or named already, and leaves the key', async () => {
  const line = "turns skyggn@inline off, so skyggn installed by name (skyggn@skyggn) loads in this folder's place: take enabledPlugins.\"skyggn@inline\" out"
  const plugins = { enabledPlugins: { 'skyggn@skyggn': true, 'skyggn@inline': false } }
  for (const named of [false, true]) {
    const settingsText = JSON.stringify(named ? { ...plugins, env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } } : plugins)
    const y = await kept({ flags: { yes: true }, settingsText, status: [statusFacts({ up: true })] })
    assert.equal(y.code(), 0, out(y))
    assert.ok(y.printed().some(l => l.startsWith('        ') && l.endsWith(line)), out(y))
    assert.ok(!y.printed().includes(`        ${INSTEAD_LINE}`), out(y))
    const last = y.printed().at(-1)
    assert.ok(last.startsWith('done, but ') && last.endsWith(`${line}. node scripts/grafana.mjs doctor says what is here.`), last)
    assert.equal(keyIn(y.text), ROOT)
    assert.equal(JSON.parse(y.text).enabledPlugins['skyggn@inline'], false)
  }
})

test('setup run from skyggn installed by name writes nothing, terminal or --yes, and runs no child', async () => {
  const dir = scratch()
  try {
    const plugins = join(dir, 'plugins')
    const root = join(plugins, 'cache', 'skyggn', 'skyggn', '0.0.1-spec')
    mkdirSync(root, { recursive: true })
    for (const flags of [{}, { yes: true }]) {
      for (const env of [{ CLAUDE_CODE_PLUGIN_CACHE_DIR: plugins }, { CLAUDE_CONFIG_DIR: dir }]) {
        const c = await kept({ flags, answers: ['y'], root, env, settingsText: JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': true } }) })
        assert.equal(c.code(), 1, out(c))
        assert.ok(c.printed().includes(`        ${INSIDE_INSTALLED}`), out(c))
        assert.equal(c.printed().at(-1), 'setup stopped at step 1 (the mod): what is done stays; node scripts/grafana.mjs doctor says where things are')
        assert.equal(keyIn(c.text), undefined)
        assert.deepEqual([c.spawned(), c.reads(), c.asked()], [[], 0, []])
      }
    }
    // the same folder, once no plugins folder this shell names holds it, is a clone like any
    const c = await kept({ flags: { yes: true }, root, status: [statusFacts({ up: true })] })
    assert.equal(keyIn(c.text), root)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('under CLAUDE_CONFIG_DIR without SKYGGN_GRAFANA_SETTINGS nothing is written, terminal or --yes', async () => {
  const home = scratch()
  try {
    for (const flags of [{}, { yes: true }]) {
      const c = await kept({ flags, answers: ['y'], env: { HOME: home, CLAUDE_CONFIG_DIR: join(home, 'claude'), SKYGGN_GRAFANA_SETTINGS: undefined } })
      assert.equal(c.code(), 1)
      assert.equal(existsSync(join(home, '.claude')), false)
      assert.equal(existsSync(join(home, 'claude')), false)
      assert.deepEqual([c.spawned(), c.reads(), c.asked()], [[], 0, []])
      assert.ok(c.printed().includes(`        ${configDirRefusal({ CLAUDE_CONFIG_DIR: join(home, 'claude') })}`), out(c))
    }
    // with both, setup writes the file SKYGGN_GRAFANA_SETTINGS names
    const both = await kept({ flags: { yes: true }, env: { HOME: home, CLAUDE_CONFIG_DIR: join(home, 'claude') } })
    assert.equal(keyIn(both.text), ROOT)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('a Node before 22 stops setup before any question, read, write or child', async () => {
  for (const flags of [{}, { yes: true }]) {
    const c = await kept({ flags, nodeVersion: 'v21.7.3', answers: ['y'] })
    assert.equal(c.code(), 1)
    assert.deepEqual(c.printed(), [nodeLine('v21.7.3')])
    assert.deepEqual([c.text, c.spawned(), c.reads(), c.asked()], [undefined, [], 0, []])
  }
})

test('a step\'s child that fails stops setup at that step, and nothing after it runs', async () => {
  for (const end of [{ code: 1 }, { code: null, signal: 'SIGTERM' }, { error: Object.assign(new Error('spawn'), { code: 'ENOENT' }) }]) {
    // step 2's start
    const two = await kept({ answers: ['y', ''], children: () => end, status: [statusFacts({ up: false }), statusFacts({ up: true })] })
    assert.equal(two.code(), 1)
    assert.deepEqual(two.spawned(), [['start', '--native']])
    assert.equal(two.reads(), 1, 'status is not read again for step 3')
    assert.match(two.printed().at(-1), /^setup stopped at step 2 \(the stack\): node scripts\/grafana\.mjs start --native (ended with (1|SIGTERM)|could not start \(ENOENT\)); what is done stays; /)
    // step 3's token
    const tok = await kept({ answers: ['y', 'y'], children: a => (a[0] === 'token' ? end : {}), status: [statusFacts({ up: true })] })
    assert.equal(tok.code(), 1)
    assert.deepEqual(tok.spawned(), [['token']])
    assert.equal(tok.asked().length, 2, 'no address asked')
    // step 3's start --to
    const to = await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', ''], children: a => (a.includes('--to') ? end : {}), status: [statusFacts({ up: true })], tokenThere: true })
    assert.equal(to.code(), 1)
    assert.match(to.printed().at(-1), /^setup stopped at step 3 \(the remote\)/)
    assert.equal(to.printed().some(l => l.startsWith('done:')), false)
  }
})

test('a Ctrl-C while a step\'s child runs stops setup when the child ends, whatever its code', async () => {
  for (const end of [{ interrupted: true, code: 0 }, { interrupted: true, code: 1 }, { interrupted: true, code: null, signal: 'SIGINT' }]) {
    const c = await kept({ answers: ['y', ''], children: () => end, status: [statusFacts({ up: false }), statusFacts({ up: true })] })
    assert.equal(c.code(), 1)
    assert.equal(c.printed().at(-1), 'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are')
    // step 3 is never asked, and status never read for it
    assert.equal(c.asked().length, 2)
    assert.equal(c.reads(), 1)
  }
})

test('status that gives no answer stops setup before step 2, and before step 3', async () => {
  const before = await kept({ answers: ['y'], status: [{ why: 'status gave no answer in 200 s' }] })
  assert.equal(before.code(), 1)
  assert.equal(before.dockerAsked(), 0)
  assert.deepEqual(before.printed().slice(-2), [
    'status gave no answer in 200 s; setup cannot tell whether the stack is up; node scripts/grafana.mjs status',
    'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are',
  ])
  const after = await kept({ answers: ['y', ''], status: [statusFacts({ up: false }), { why: 'status failed (x)' }] })
  assert.equal(after.code(), 1)
  assert.equal(after.printed().at(-1), 'setup stopped at step 3 (the remote): what is done stays; node scripts/grafana.mjs doctor says where things are')
})

test('the remote is offered only once status says the stack is up, read again after step 2', async () => {
  // step 2 ran, and the stack is still down: no question
  const c = await kept({ answers: ['y', ''], status: [statusFacts({ up: false })] })
  assert.equal(c.code(), 0)
  assert.equal(c.reads(), 2)
  assert.ok(c.printed().includes('        a remote needs the stack: node scripts/grafana.mjs setup again once it runs'))
  assert.equal(c.asked().length, 2)
  // step 2 skipped, and a remote set: no question
  const set = await kept({ answers: ['y'], status: [statusFacts({ up: true, remote: true })] })
  assert.ok(set.printed().includes('        a remote is set: share and label change it'))
  assert.equal(set.asked().length, 1)
})

test('the remote in a terminal: where things come from, token, three answers checked, then start --to; no token anywhere', async () => {
  const PLANTED = 'glc_madeUpTokenValue0123456789'
  const c = await kept({
    answers: ['y', 'y', 'not an address', PLANTED, 'https://otlp-gateway-made-up.example/otlp', PLANTED, 'a b', '135791', 'bad label!', 'planted-label'],
    status: [statusFacts({ up: true })],
  })
  assert.equal(c.code(), 0, out(c))
  const text = out(c)
  assert.match(text, /In the Cloud portal, your stack's OpenTelemetry tile gives the OTLP address and the instance id;\n {8}the token is an access policy token with metrics:write, logs:write and traces:write/)
  assert.deepEqual(c.spawned(), [['token'], ['start', '--to', 'https://otlp-gateway-made-up.example/otlp', '--user', '135791', '--label', 'planted-label', '--native']])
  // the refusals in a prompt's words: no flag named
  assert.ok(c.printed().includes('        an address such as https://otlp-gateway-<region>.grafana.net/otlp'), text)
  assert.ok(c.printed().some(l => /^ {8}the id alone: the token goes in /.test(l)), text)
  assert.doesNotMatch(text, /--to needs|--user takes/)
  // the label's question quotes its whole rule
  assert.ok(c.asked().some(q => q.includes(`(${LABEL_RULE};`)), c.asked().join('\n'))
  assert.ok(c.printed().includes(`        ${labelRefusal('bad label!')}`))
  // setup never asks for the token, never prints it, never hands it to a child
  assert.equal(c.asked().some(q => /token/i.test(q)), false)
  assert.equal(text.includes(PLANTED), false)
  assert.equal(JSON.stringify(c.spawned()).includes(PLANTED), false)
  // under Docker, the same with --docker
  const d = await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', ''], status: [statusFacts({ up: true, way: 'docker' })] })
  assert.deepEqual(d.spawned().at(-1), ['start', '--to', 'https://otlp-gateway-made-up.example/otlp', '--user', '135791', '--docker'])
  // a token file there already is kept, and token is not run
  const t = await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', ''], status: [statusFacts({ up: true })], tokenThere: true })
  assert.equal(t.spawned()[0][0], 'start')
  assert.match(out(t), /is there already, and setup keeps it: node scripts\/grafana\.mjs token --yes replaces it/)
})

test('a label shaped like a token is refused at its prompt in the prompt\'s words: the token goes in its file, never at this prompt', async () => {
  const PLANTED = 'glc_madeUpLabelToken0123456789'
  const c = await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', PLANTED, 'planted-label'], status: [statusFacts({ up: true })], tokenThere: true })
  assert.equal(c.code(), 0, out(c))
  assert.ok(c.printed().some(l => /^ {8}a label is not a token: the token goes in \S+remote\.token, never at this prompt$/.test(l)), out(c))
  // the refusal of --label's own words is not said, and the label typed is never printed nor handed on
  assert.equal(c.printed().some(l => /^ {8}a label is not a token: .*\(/.test(l)), false, out(c))
  assert.equal(out(c).includes(PLANTED), false)
  assert.deepEqual(c.spawned().at(-1), ['start', '--to', 'https://otlp-gateway-made-up.example/otlp', '--user', '135791', '--label', 'planted-label', '--native'])
})

test('three answers refused end the remote\'s step with nothing forwarded, and setup goes on', async () => {
  const c = await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', 'glc_a', 'glc_b', 'glc_c'], status: [statusFacts({ up: true })], tokenThere: true })
  assert.equal(c.code(), 0)
  assert.deepEqual(c.spawned(), [])
  assert.match(out(c), /nothing forwarded: node scripts\/grafana\.mjs token, then node scripts\/grafana\.mjs start --to <address> --user <id> --label <name> \(docs\/runbook\.md, 6\) forwards later/)
  assert.match(c.printed().at(-1), /^done: /)
})

test('step 2\'s choice: a blank line is the default, another word is asked again, skip starts nothing', async () => {
  const blank = await kept({ answers: ['y', ''], docker: DOCKER_OK, volumes: { found: true } })
  assert.deepEqual(blank.spawned(), [['start', '--docker']])
  const again = await kept({ answers: ['y', 'podman', 'NATIVE'], docker: DOCKER_OK })
  assert.deepEqual(again.spawned(), [['start', '--native']])
  assert.ok(again.printed().includes('        native, docker, alone, skip or a blank line (docker)'))
  const skip = await kept({ answers: ['y', 'skip'], docker: DOCKER_OK })
  assert.deepEqual(skip.spawned(), [])
  // docker is not taken where it is not offered
  const no = await kept({ answers: ['y', 'docker', 'docker', 'docker'], docker: DOCKER_DOWN })
  assert.deepEqual(no.spawned(), [])
  // the stack up with the export off: start alone, asked first
  const off = await kept({ answers: ['y', 'y', 'n'], status: [statusFacts({ up: true, exportOn: false }), statusFacts({ up: true })], docker: DOCKER_OK })
  assert.deepEqual(off.spawned()[0], ['start'])
  assert.equal(off.dockerAsked(), 0)
})

// --- alloy alone in the run ---

// The answers to reach alloy alone at step 2 from a fresh machine: step 1's yes, then `alone`.
const TO_ALONE = Object.freeze(['y', 'alone'])
const PORTAL = ['        In the Cloud portal, your stack\'s OpenTelemetry tile gives the OTLP address and the instance id;', '        the token is an access policy token with metrics:write, logs:write and traces:write (docs/runbook.md, 6).']
const ALONE_STOPPED = 'setup stopped at step 2 (the stack): alloy alone is not started, and start saved nothing (its line above says why); what is done stays; node scripts/grafana.mjs setup asks again'
const ASKS_NEXT = '        start asks next what to send: where another machine sends to the same stack, node scripts/grafana.mjs share there says its list'

test('alloy alone picked: token, the address, the id and the label, then start --stores off --native, which asks what to send; step 3 asks nothing', async () => {
  const c = await kept({ answers: [...TO_ALONE, ADDR, ID, 'desk'], docker: DOCKER_OK })
  assert.equal(c.code(), 0, out(c))
  assert.deepEqual(c.spawned(), [['token'], ['start', '--stores', 'off', '--to', ADDR, '--user', ID, '--label', 'desk', '--native']])
  // what start is never handed
  for (const flag of ['--docker', '--plain', '--local', '--keep', '--share', '--identity', '--yes']) assert.equal(c.spawned().flat().includes(flag), false, flag)
  const seen = c.seen()
  const from = seen.indexOf('2 of 4  the history: the local Grafana stack keeps it, or alloy alone sends it to a remote')
  assert.ok(from > 0, seen.join('\n'))
  assert.deepEqual(seen.slice(from + 1), [
    `        ${ALONE_LINE}`,
    `? ${PAD}natively (no Docker; about ${mb(DOWNLOAD.native)} MB downloaded once), under Docker (images that take about ${gb(DOWNLOAD.images)} GB on disk) or alone? [native/docker/alone/skip] (docker) `,
    ...PORTAL,
    '        node scripts/grafana.mjs token',
    `? ${PAD}the remote's OTLP address: `,
    `? ${PAD}your instance id: `,
    `        ${NO_LABEL}`,
    `? ${PAD}a label for this machine (${LABEL_RULE}; its own, not another machine's; everyone who reads the remote sees it; blank: none): `,
    ASKS_NEXT,
    `        node scripts/grafana.mjs start --stores off --to ${ADDR} --user ${ID} --label desk --native`,
    `        ${MENU_LATER}`,
    '3 of 4  the remote, such as Grafana Cloud, which keeps the history',
    `        ${ALONE_SENDS}`,
    // start's own last lines (DASHBOARDS_ALONE) have just named cloud push: step 4 is its heading alone
    `4 of 4  the dashboards in Grafana Cloud: docs/grafana.md, ${CLOUD_HEADING}`,
    'done: open a new Claude Code thread; /skyggn opens the pane, and its foot says 0.0.0-spec. node scripts/grafana.mjs doctor says what is here.',
  ])
  // status is read for step 2 alone: step 3 has nothing to read it for
  assert.equal(c.reads(), 1)
  assert.equal(c.asked().some(q => q.includes('forward a copy')), false)
  // a blank label: none given, and the menu's line not said; a token file there: kept, token not run
  const blank = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true })
  assert.deepEqual(blank.spawned(), [['start', '--stores', 'off', '--to', ADDR, '--user', ID, '--native']])
  assert.equal(out(blank).includes(MENU_LATER), false)
  assert.match(out(blank), /is there already, and setup keeps it: node scripts\/grafana\.mjs token --yes replaces it/)
  // also where Docker does not answer, and where it is not there at all
  for (const docker of [DOCKER_DOWN, DOCKER_ABSENT]) {
    const d = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker, tokenThere: true })
    assert.deepEqual(d.spawned().at(-1).slice(0, 3), ['start', '--stores', 'off'], out(d))
  }
})

test('the label\'s question says what a blank does: none, the Machine menu leaving this machine out; or, for alloy alone, the label saved', async () => {
  assert.equal(NO_LABEL, 'with no label, the Machine menu leaves this machine out, and its memory and load land on one line with any other machine\'s that has none')
  assert.equal(MENU_LATER, 'the Machine menu lists this machine once one of its new sessions has sent usage')
  // step 3's remote, with the stores on: the same line before the question, and after a label the menu's
  const three = await kept({ answers: ['y', 'y', ADDR, ID, 'desk'], status: [statusFacts({ up: true })], tokenThere: true })
  const at = three.seen().findIndex(l => l.includes('a label for this machine'))
  assert.equal(three.seen()[at - 1], `        ${NO_LABEL}`)
  assert.ok(three.seen()[at].endsWith('blank: none): '))
  assert.equal(three.printed().at(-4), `        ${MENU_LATER}`, out(three))
  const none = await kept({ answers: ['y', 'y', ADDR, ID, ''], status: [statusFacts({ up: true })], tokenThere: true })
  assert.equal(out(none).includes(MENU_LATER), false)
  // alloy alone on a machine whose config file holds a label: a blank keeps it, as start does
  const saved = { collector: 'alloy', forward: { ...SAVED_ALONE.forward, label: 'desk' } }
  const kept1 = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true, saved })
  assert.ok(kept1.asked().some(q => q.endsWith('blank: the one saved): ')), kept1.asked().join('\n'))
  assert.equal(out(kept1).includes(NO_LABEL), false)
  assert.ok(kept1.printed().includes(`        ${MENU_LATER}`))
  assert.deepEqual(kept1.spawned().at(-1), ['start', '--stores', 'off', '--to', ADDR, '--user', ID, '--native'])
  // the same address and id as saved: start asks nothing of the list, so setup does not say it will
  assert.equal(out(kept1).includes(ASKS_NEXT.trim()), false)
  const other = await kept({ answers: [...TO_ALONE, 'https://otlp-gateway-made-up.example/otlp', ID, ''], docker: DOCKER_OK, tokenThere: true, saved })
  assert.ok(other.printed().includes(ASKS_NEXT))
})

test('alloy alone refused by start before it saves anything (a blank list, another program on its port): setup says so and stops; after a save it says start\'s end', async () => {
  const refused = await kept({ answers: [...TO_ALONE, ADDR, ID, 'desk'], docker: DOCKER_OK, tokenThere: true, children: a => (a.includes('--stores') ? { code: 1 } : {}) })
  assert.equal(refused.code(), 1)
  assert.equal(refused.printed().at(-1), ALONE_STOPPED)
  assert.doesNotMatch(out(refused), /^(3|4) of 4/m)
  // a config file there before, left as it was: the same
  const before = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true, saved: { keepDays: 3 }, children: a => (a.includes('--stores') ? { code: 1 } : {}) })
  assert.equal(before.printed().at(-1), ALONE_STOPPED)
  // the token file setup wrote on the way stays, and the line says so
  const made = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, children: a => (a.includes('--stores') ? { code: 1 } : {}) })
  assert.deepEqual(made.spawned().map(a => a[0]), ['token', 'start'])
  const token = made.printed().at(-1).match(/, the token in (\/\S+remote\.token) too; /)?.[1]
  assert.ok(token, out(made))
  assert.equal(made.printed().at(-1), aloneStopped('step 2 (the stack)', token))
  assert.equal(made.printed().at(-1), `setup stopped at step 2 (the stack): alloy alone is not started, and start saved nothing (its line above says why); what is done stays, the token in ${token} too; node scripts/grafana.mjs setup asks again`)
  // start saved, then failed (a download, a program that did not answer): its end as for any step
  const saving = (a, { config }) => {
    if (!a.includes('--stores')) return {}
    writeFileSync(config, `${JSON.stringify(SAVED_ALONE)}\n`)
    return { code: 1 }
  }
  const late = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true, children: saving })
  assert.equal(late.code(), 1)
  assert.equal(late.printed().at(-1), `setup stopped at step 2 (the stack): node scripts/grafana.mjs start --stores off --to ${ADDR} --user ${ID} --native ended with 1; what is done stays; node scripts/grafana.mjs doctor says where things are`)
  // a Ctrl-C while start asks what to send: setup's stop at step 2
  const ctrlC = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true, children: a => (a.includes('--stores') ? { interrupted: true, code: 1 } : {}) })
  assert.equal(ctrlC.printed().at(-1), 'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are')
})

test('alloy alone picked where start would refuse it: start\'s line, nothing asked, run or started, and setup goes on', async () => {
  const c = await kept({ answers: [...TO_ALONE], docker: DOCKER_OK, saved: { identity: 'keep' } })
  assert.equal(c.code(), 0, out(c))
  assert.deepEqual(c.spawned(), [])
  assert.equal(c.asked().length, 2)
  const at = c.printed().indexOf('        identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off')
  assert.ok(at > 0, out(c))
  // the start it names goes past that refusal
  assert.equal(c.printed()[at + 1], '        alloy alone is not started: node scripts/grafana.mjs token, then node scripts/grafana.mjs start --identity drop --stores off --to <address> --user <id> --label <name> starts it')
  // step 3 is alloy alone's remote, which needs no stack
  const three = c.printed().indexOf('3 of 4  the remote, such as Grafana Cloud, which keeps the history')
  assert.ok(three > at, out(c))
  assert.equal(c.printed()[three + 1], `        ${ALONE_NOT_STARTED}`)
  assert.doesNotMatch(out(c), /a remote needs the stack|a copy to a remote/)
  assert.match(c.printed().at(-1), /^done: /)
})

test('alloy alone picked while another program answers on the collector\'s port: said before the token or a question, nothing run, and setup goes on', async () => {
  const taken = { ...statusFacts({ up: false }), services: statusFacts({ up: false }).services.map(s => (s.service === 'otelcol' ? { ...s, up: true, whose: 'other' } : s)) }
  assert.equal(stackOf(taken).collectorTaken, true)
  const c = await kept({ answers: [...TO_ALONE], docker: DOCKER_OK, status: [taken] })
  assert.equal(c.code(), 0, out(c))
  assert.deepEqual(c.spawned(), [])
  assert.equal(c.asked().length, 2)
  const at = c.printed().indexOf(`        ${COLLECTOR_TAKEN}`)
  assert.ok(at > 0, out(c))
  assert.equal(c.printed()[at + 1], '        alloy alone is not started: node scripts/grafana.mjs token, then node scripts/grafana.mjs start --stores off --to <address> --user <id> --label <name> starts it')
  assert.match(c.printed().at(-1), /^done: /)
})

test('alloy alone where the stack last ran under Docker: where its data stays, before anything is asked, and start still runs natively', async () => {
  const c = await kept({ answers: [...TO_ALONE, ADDR, ID, ''], docker: DOCKER_OK, tokenThere: true, saved: { way: 'docker' } })
  assert.equal(c.code(), 0, out(c))
  const at = c.printed().indexOf('        the stack last ran under Docker, and its data stays in Docker\'s volumes: start --stores on --docker goes back to it')
  assert.ok(at > 0 && c.printed()[at + 1] === PORTAL[0], out(c))
  assert.equal(c.spawned().at(-1).at(-1), '--native')
})

test('alloy alone: a Ctrl-C or the input\'s end at the address, the id or the label stops setup at step 2; three answers refused start nothing, and setup goes on', async () => {
  for (const stop of [CTRL_C, EOF]) {
    for (let i = 0; i < 3; i++) {
      const c = await kept({ answers: [...TO_ALONE, ...[ADDR, ID].slice(0, i), stop], docker: DOCKER_OK, tokenThere: true })
      assert.equal(c.code(), 1, String(i))
      assert.deepEqual(c.spawned(), [])
      assert.equal(c.printed().at(-1), 'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are')
    }
  }
  // token ended by a Ctrl-C it read itself
  const tok = await kept({ answers: [...TO_ALONE], docker: DOCKER_OK, children: a => (a[0] === 'token' ? { code: 130 } : {}) })
  assert.deepEqual([tok.code(), tok.spawned()], [1, [['token']]])
  assert.equal(tok.printed().at(-1), 'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are')
  // token ended with 1, no token written (a blank, Ctrl-D): what to run next, not a failure
  const none = await kept({ answers: [...TO_ALONE], docker: DOCKER_OK, children: a => (a[0] === 'token' ? { code: 1 } : {}) })
  assert.deepEqual([none.code(), none.spawned()], [1, [['token']]])
  assert.equal(none.printed().at(-1), 'setup stopped at step 2 (the stack): no token written (token\'s line above says why); what is done stays; node scripts/grafana.mjs setup asks again')
  const three = await kept({ answers: [...TO_ALONE, 'glc_a', 'glc_b', 'glc_c'], docker: DOCKER_OK, tokenThere: true })
  assert.equal(three.code(), 0)
  assert.deepEqual(three.spawned(), [])
  assert.ok(three.printed().includes('        alloy alone is not started: node scripts/grafana.mjs token, then node scripts/grafana.mjs start --stores off --to <address> --user <id> --label <name> starts it'), out(three))
  assert.ok(three.printed().includes(`        ${ALONE_NOT_STARTED}`), out(three))
  assert.match(three.printed().at(-1), /^done: /)
})

test('setup again on a machine that runs alloy alone: what is, nothing the mode refuses offered, and no remote asked', async () => {
  const loaded = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } })
  const up = await kept({ settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: true, alone: true })], docker: DOCKER_OK })
  assert.equal(up.code(), 0, out(up))
  assert.deepEqual([up.asked(), up.spawned(), up.dockerAsked()], [[], [], 0])
  assert.ok(up.printed().includes('        alloy alone is up, and the export is on: nothing is kept here; start again applies a change'), out(up))
  assert.ok(up.printed().includes('3 of 4  the remote, such as Grafana Cloud, which keeps the history'))
  assert.ok(up.printed().includes(`        ${ALONE_SENDS}`))
  assert.doesNotMatch(out(up), /native\/|docker\/|forward a copy|the stack is up/)
  // under --yes the same, and nothing started
  const yes = await kept({ flags: { yes: true }, settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: true, alone: true })] })
  assert.deepEqual([yes.code(), yes.spawned()], [0, []])
  assert.ok(yes.printed().includes(`        ${ALONE_SENDS}`), out(yes))
  assert.doesNotMatch(out(yes), /a remote is set up in a terminal/)
  assert.equal(yes.printed()[0], 'setup --yes: the mod and the stack, asking nothing')
  // down: asked to start it again, natively, and under --yes started so
  const down = await kept({ answers: ['y'], settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true }), statusFacts({ up: true, alone: true })], docker: DOCKER_OK })
  assert.deepEqual(down.spawned(), [['start', '--native']])
  assert.equal(down.dockerAsked(), 0)
  assert.ok(down.asked()[0].endsWith('alloy alone is down: what Claude Code sends now is lost. start it again? [y/N] '))
  assert.ok(down.printed().includes(`        ${ALONE_SENDS}`), out(down))
  const no = await kept({ answers: ['n'], settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true })] })
  assert.deepEqual(no.spawned(), [])
  assert.ok(no.printed().includes('        alloy alone stays down: node scripts/grafana.mjs start starts it'))
  assert.ok(no.printed().includes('        alloy alone sends to it once it runs (node scripts/grafana.mjs start): share and label change it'), out(no))
  const yesDown = await kept({ flags: { yes: true }, settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true })] })
  assert.deepEqual(yesDown.spawned(), [['start', '--native', '--yes']])
  // once start ended well, step 3 says it sends, not that it will once it runs
  const three = yesDown.printed().indexOf('3 of 4  the remote, such as Grafana Cloud, which keeps the history')
  assert.equal(yesDown.printed()[three + 1], `        ${ALONE_SENDS}`, out(yesDown))
  assert.doesNotMatch(out(yesDown), /once it runs/)
  // step 2's heading is alloy alone's, under --yes and in a terminal alike, and so is step 4's line,
  // but where alloy alone was just started again: start's own last lines have named cloud push
  for (const c of [yesDown, up, yes, down, no]) {
    assert.ok(c.printed().includes('2 of 4  alloy alone, which sends the history to a remote'), out(c))
    assert.doesNotMatch(out(c), /the local Grafana stack/)
    assert.equal(c.printed().includes(`        ${CLOUD_ONCE}`), ![yesDown, down].includes(c), out(c))
  }
  // setup --docker: refused in start's words, and under --yes setup stops on it
  const docker = await kept({ flags: { docker: true }, settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true })] })
  assert.deepEqual(docker.spawned(), [])
  assert.ok(docker.printed().includes('        --stores off runs natively, on Linux x86_64 (and Windows in the Linux side): start --stores on --docker'), out(docker))
  const dockerYes = await kept({ flags: { yes: true, docker: true }, settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true })] })
  assert.equal(dockerYes.code(), 1)
  assert.equal(dockerYes.printed().at(-1), 'setup stopped: no stack: --stores off runs natively, on Linux x86_64 (and Windows in the Linux side): start --stores on --docker')
})

test('setup --yes never picks alloy alone, wherever the stack would start', async () => {
  for (const [docker, here] of [[DOCKER_OK, {}], [DOCKER_ABSENT, {}], [DOCKER_OK, { nativeData: true }]]) {
    const c = await kept({ flags: { yes: true }, docker, here, volumes: { found: false } })
    assert.equal(c.spawned().flat().some(w => w === '--stores' || w === '--to'), false, out(c))
    assert.doesNotMatch(out(c), /alloy alone|alone:/)
    // with the stores on, step 4 under --yes is its heading alone
    assert.match(c.printed().at(-2), /^4 of 4 /, out(c))
    assert.equal(out(c).includes(CLOUD_ONCE), false)
  }
})

test('step 2\'s heading names alloy alone only where it may be offered: no way given, in a terminal, on Linux x86_64', async () => {
  const head = c => c.printed().find(l => l.startsWith('2 of 4'))
  const offered = await kept({ answers: ['y', 'skip'], docker: DOCKER_OK })
  assert.equal(head(offered), '2 of 4  the history: the local Grafana stack keeps it, or alloy alone sends it to a remote')
  for (const flags of [{ native: true }, { docker: true }]) {
    const c = await kept({ answers: ['y', 'n'], flags, docker: DOCKER_OK })
    assert.equal(head(c), '2 of 4  the local Grafana stack, which keeps the history', out(c))
  }
  const mine = await kept({ answers: ['y', 'skip'], system: mac, docker: DOCKER_OK })
  assert.equal(head(mine), '2 of 4  the local Grafana stack, which keeps the history', out(mine))
  // a stack that is up: nothing of alloy alone is offered, so the heading names none
  for (const exportOn of [true, false]) {
    const up = await kept({ answers: ['y', 'n', 'n'], docker: DOCKER_OK, status: [statusFacts({ up: true, exportOn })] })
    assert.equal(head(up), '2 of 4  the local Grafana stack, which keeps the history', out(up))
    assert.doesNotMatch(out(up), /alloy alone|alone:/)
  }
})

test('the step of the dashboards in Grafana Cloud names cloud push for the person to run, once for each Cloud stack, unless the start of alloy alone just named it, and never asks or runs it', async () => {
  assert.equal(CLOUD_ONCE, 'they go to each Cloud stack once, from any one machine, and again after an update of skyggn: node scripts/grafana.mjs cloud push in your own terminal; a stack that has them needs nothing from this one')
  const heading = `4 of 4  the dashboards in Grafana Cloud: docs/grafana.md, ${CLOUD_HEADING}`
  const loaded = JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } })
  const cases = {
    // in a terminal, with the stores on: no stack started, and a remote set up at step 3
    skipped: await kept({ answers: ['y', 'skip'], docker: DOCKER_OK }),
    forwarded: await kept({ answers: ['y', 'y', 'https://otlp-gateway-made-up.example/otlp', '135791', 'desk'], status: [statusFacts({ up: true })], tokenThere: true }),
    // alloy alone picked at step 2, and on a machine that runs it, in a terminal and under --yes
    alone: await kept({ answers: [...TO_ALONE, ADDR, ID, 'desk'], docker: DOCKER_OK }),
    aloneUp: await kept({ settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: true, alone: true })] }),
    aloneYes: await kept({ flags: { yes: true }, settingsText: loaded, saved: SAVED_ALONE, status: [statusFacts({ up: false, alone: true })] }),
  }
  // alloy alone just started: start's own last lines name cloud push (DASHBOARDS_ALONE), so step 4
  // does not name it again
  const started = ['alone', 'aloneYes']
  assert.match(DASHBOARDS_ALONE, /: node scripts\/grafana\.mjs cloud push in your own terminal/)
  for (const [name, c] of Object.entries(cases)) {
    assert.equal(c.code(), 0, `${name}: ${out(c)}`)
    const at = c.seen().indexOf(heading)
    assert.ok(at > 0, `${name}: ${c.seen().join('\n')}`)
    if (started.includes(name)) {
      assert.ok(c.seen()[at + 1].startsWith('done: '), `${name}: ${c.seen().join('\n')}`)
      assert.equal(out(c).includes(CLOUD_ONCE), false, name)
    } else assert.equal(c.seen()[at + 1], `        ${CLOUD_ONCE}`, name)
    // said, never asked: no question from the step's heading on
    assert.equal(c.seen().slice(at).some(l => l.startsWith('? ')), false, name)
  }
  // under --yes with the stores on, the step is its heading alone
  const yes = await kept({ flags: { yes: true }, status: [statusFacts({ up: false }), statusFacts({ up: true })] })
  assert.equal(yes.printed().at(-2), heading)
  // never run, in any of them: no child of setup's is a cloud command, and no other runs gcx
  for (const c of [...Object.values(cases), yes]) {
    assert.equal(c.spawned().some(a => a.includes('cloud') || a.includes('push') || a.includes('gcx')), false, JSON.stringify(c.spawned()))
  }
})

// --- the children for real ---

// A run of setup in a process of its own (a group of its own, as a terminal's job is), every
// outside thing real but for what each of status, start, token and start --to runs: `programs`
// maps those to files. `answers` answer setup's own questions; with none, it asks the terminal.
function harness(dir, { programs, answers, flags = {}, docker }) {
  const config = join(dir, 'harness.json')
  writeFileSync(config, JSON.stringify({ programs, answers, flags, docker, tokenFile: join(dir, 'remote.token') }))
  const file = join(dir, 'harness.mjs')
  writeFileSync(file, `import { readFileSync, existsSync } from 'node:fs'
import { runSetup, setupIo } from ${JSON.stringify(SETUP)}
const c = JSON.parse(readFileSync(${JSON.stringify(config)}, 'utf8'))
const which = args => (args[0] === 'status' ? 'status' : args[0] === 'token' ? 'token' : args.includes('--to') ? 'startTo' : 'start')
const io = setupIo({
  flags: c.flags, isTTY: true, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec',
  command: args => [c.programs[which(args)], args],
  ask: c.answers ? async q => { process.stdout.write(q + '\\n'); return c.answers.length ? c.answers.shift() : null } : undefined,
  dockerVerdict: c.docker ? async () => c.docker : undefined,
  volumes: async () => ({ found: false }),
  tokenFile: () => c.tokenFile,
})
process.exitCode = await runSetup(io)
`)
  return file
}

// A program that prints status --json's answer: up natively with the export on once `<dir>/up`
// is there, else down.
function statusProgram(dir) {
  const file = join(dir, 'status-program')
  writeFileSync(file, `#!${process.execPath}
const fs = require('fs')
const up = fs.existsSync(${JSON.stringify(join(dir, 'up'))})
const on = 'on, to http://127.0.0.1:4318'
console.log(JSON.stringify({ shape: 1, services: ['prometheus', 'loki', 'tempo', 'otelcol', 'grafana'].map(service => ({ service, up, whose: up ? 'this' : null })),
  settings: up ? { claude: on, skyggn: on } : { claude: 'off', skyggn: 'off' }, forward: null }))
`, { mode: 0o755 })
  return file
}
// A child that ignores SIGINT and SIGTERM, with a sleep of its own in its group; its pid is written
// once its handlers are in place.
function deafProgram(bin, name) {
  const file = join(bin, name)
  writeFileSync(file, `#!${process.execPath}
const fs = require('fs')
const pids = ${JSON.stringify(join(dirname(bin), 'hang.pids'))}
process.on('SIGINT', () => fs.appendFileSync(${JSON.stringify(join(dirname(bin), 'deaf.sigint'))}, 'x'))
process.on('SIGTERM', () => {})
require('child_process').spawn(${JSON.stringify(resolveIn(process.env, 'sleep') ?? '/bin/sleep')}, ['600'], { stdio: 'ignore' })
fs.appendFileSync(pids, process.pid + '\\n')
setInterval(() => {}, 1000)
`, { mode: 0o755 })
  return file
}
// A start that answers a Ctrl-C as a no, as start's own question does, and exits 0; its pid is
// written once its handler is in place.
function politeProgram(bin, name) {
  const file = join(bin, name)
  writeFileSync(file, `#!${process.execPath}
const fs = require('fs')
process.stdout.write('write these? [y/N] ')
process.on('SIGINT', () => { console.log('\\nnothing written: node scripts/grafana.mjs on writes it later'); process.exit(0) })
fs.appendFileSync(${JSON.stringify(join(dirname(bin), 'hang.pids'))}, process.pid + '\\n')
setInterval(() => {}, 1000)
`, { mode: 0o755 })
  return file
}

// Starts the harness detached (its own group), waits until the step's child has written its pid,
// sends `sigints` Ctrl-Cs to setup's group, `gap` ms apart, and waits for setup's end.
async function underCtrlC(dir, env, file, { sigints = 1, gap = 1000, within = 10000, signal = 'SIGINT' } = {}) {
  const child = spawn(process.execPath, [file], { env, cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', d => { text += d })
  child.stderr.on('data', d => { text += d })
  const ended = new Promise(done => child.on('exit', (code, signal) => done({ code, signal })))
  const t0 = Date.now()
  while (!pidsOf(dir).length && Date.now() - t0 < 10000) await wait(50)
  await wait(300)
  const seen = []
  for (let i = 0; i < sigints; i++) {
    if (i) {
      await wait(gap)
      seen.push(await bounded(ended, 0))
    }
    try { process.kill(-child.pid, signal) } catch {}
  }
  const sent = Date.now()
  const end = await bounded(ended, within)
  return { end, text: () => text, took: Date.now() - sent, seen, pid: child.pid }
}

// The three steps whose child gets the terminal, each set up to reach its child.
const CHILD_STEPS = {
  'step 2\'s start': { answers: ['y', 'y'], flags: { native: true }, key: 'start', at: 'step 2 (the stack)', up: false },
  'step 3\'s token': { answers: ['y', 'y'], key: 'token', at: 'step 3 (the remote)', up: true },
  'step 3\'s start --to': { answers: ['y', 'https://otlp-gateway-made-up.example/otlp', '135791', ''], key: 'startTo', at: 'step 3 (the remote)', up: true, token: true },
}

function childCase(name, program) {
  const step = CHILD_STEPS[name]
  const dir = scratch()
  const env = cleanEnv(dir)
  const bin = env.PATH
  const programs = { status: statusProgram(dir), start: join(bin, 'start-ok'), token: join(bin, 'token-ok'), startTo: join(bin, 'start-to-ok') }
  for (const k of ['start-ok', 'token-ok', 'start-to-ok']) writeFileSync(join(bin, k), `#!${process.execPath}\nprocess.exit(0)\n`, { mode: 0o755 })
  programs[step.key] = program(bin, `${step.key}-under-test`)
  if (step.up) writeFileSync(join(dir, 'up'), '')
  if (step.token) writeFileSync(join(dir, 'remote.token'), 'made-up\n', { mode: 0o600 })
  writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
  const file = harness(dir, { programs, answers: step.answers, flags: step.flags, docker: DOCKER_ABSENT })
  return { dir, env, file, step }
}

for (const name of Object.keys(CHILD_STEPS)) {
  for (const kind of ['node', 'sh', 'trap']) {
    test(`${name} that never answers (${kind}) ends at the Ctrl-C passed on to its group, and setup stops there`, { timeout: 30_000 }, async () => {
      const c = childCase(name, (bin, n) => hangProgram(bin, n, kind))
      try {
        const r = await underCtrlC(c.dir, c.env, c.file)
        assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
        assert.equal(r.end.code, 1, r.text())
        assert.match(r.text(), new RegExp(`setup stopped at ${c.step.at.replace(/[()]/g, '\\$&')}: what is done stays`))
        // no later step
        assert.doesNotMatch(r.text(), /^done: /m)
        for (const pid of pidsOf(c.dir)) {
          const t0 = Date.now()
          while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
          assert.ok(groupGone(pid), `group ${pid} left`)
        }
      } finally {
        endHangs(c.dir)
        rmSync(c.dir, { recursive: true, force: true })
      }
    })
  }
  test(`${name} that ignores Ctrl-C and SIGTERM: one Ctrl-C does not end setup, a second ends the child's group within 7 s`, { timeout: 30_000 }, async () => {
    const c = childCase(name, deafProgram)
    try {
      const r = await underCtrlC(c.dir, c.env, c.file, { sigints: 2, gap: 1000 })
      // after the first, setup and its child still ran, and the child was told
      assert.equal(r.seen[0].hung, true, 'setup ended at the first Ctrl-C')
      assert.equal(readFileSync(join(c.dir, 'deaf.sigint'), 'utf8'), 'x')
      assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
      assert.ok(r.took < 7000, `${r.took} ms`)
      assert.equal(r.end.code, 1)
      assert.match(r.text(), new RegExp(`setup stopped at ${c.step.at.replace(/[()]/g, '\\$&')}: what is done stays`))
      // the child and its sleep: none of the group is left
      const [pid] = pidsOf(c.dir)
      const t0 = Date.now()
      while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
      assert.ok(groupGone(pid), `group ${pid} left`)
    } finally {
      endHangs(c.dir)
      rmSync(c.dir, { recursive: true, force: true })
    }
  })
}

// A SIGTERM or a SIGHUP while a step's child runs: setup ends the child's whole group, a child that
// ignores SIGTERM included, says its stop line and nothing after it, and exits with the signal's code.
for (const [signal, code] of [['SIGTERM', 143], ['SIGHUP', 129]]) {
  test(`${signal} while step 2's start runs and ignores it: setup ends its whole group, says its stop line last and exits ${code}`, { timeout: 30_000 }, async () => {
    const c = childCase('step 2\'s start', deafProgram)
    try {
      const r = await underCtrlC(c.dir, c.env, c.file, { signal })
      assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
      assert.equal(r.end.code, code, r.text())
      assert.equal(r.text().trim().split('\n').at(-1).trim(), 'setup stopped: what is done stays; node scripts/grafana.mjs doctor says where things are')
      const [pid] = pidsOf(c.dir)
      const t0 = Date.now()
      while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
      assert.ok(groupGone(pid), `group ${pid} left`)
    } finally {
      endHangs(c.dir)
      rmSync(c.dir, { recursive: true, force: true })
    }
  })
}

// A Ctrl-C (and a SIGTERM) while setup waits on status, which never answers: the wait's whole
// group is ended, the stop line is the last line, and nothing of step 2 runs.
for (const kind of ['sh', 'trap']) {
  for (const [signal, code] of [['SIGINT', 1], ['SIGTERM', 143]]) {
    test(`${signal} while status never answers (${kind}): setup ends its group at once, says its stop line last and exits ${code}`, { timeout: 30_000 }, async () => {
      const dir = scratch()
      try {
        const env = cleanEnv(dir)
        writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
        const file = harness(dir, { programs: { status: hangProgram(env.PATH, 'status-hangs', kind) }, docker: DOCKER_ABSENT })
        const r = await underCtrlC(dir, env, file, { signal, within: 5000 })
        assert.notEqual(r.end.hung, true, `setup still runs: ${r.text()}`)
        assert.equal(r.end.code, code, r.text())
        assert.equal(r.text().trim().split('\n').at(-1).trim(), 'setup stopped: what is done stays; node scripts/grafana.mjs doctor says where things are')
        assert.doesNotMatch(r.text(), /start it|done: /)
        for (const pid of pidsOf(dir)) {
          const t0 = Date.now()
          while (!groupGone(pid) && Date.now() - t0 < 2000) await wait(50)
          assert.ok(groupGone(pid), `group ${pid} left`)
        }
      } finally {
        endHangs(dir)
        rmSync(dir, { recursive: true, force: true })
      }
    })
  }
}

test('a Ctrl-C that start answers as a no, exiting 0, still stops setup: step 3 is never asked', { timeout: 30_000 }, async () => {
  const c = childCase('step 2\'s start', politeProgram)
  try {
    const r = await underCtrlC(c.dir, c.env, c.file)
    assert.notEqual(r.end.hung, true)
    assert.equal(r.end.code, 1, r.text())
    assert.match(r.text(), /nothing written: node scripts\/grafana\.mjs on writes it later/)
    assert.match(r.text(), /setup stopped at step 2 \(the stack\): what is done stays/)
    assert.doesNotMatch(r.text(), /forward a copy/)
  } finally {
    endHangs(c.dir)
    rmSync(c.dir, { recursive: true, force: true })
  }
})

// The waits setup makes itself, on Docker and on status: through child.mjs's run, each ending at
// its own time limit with the program's whole group, and falling to its stated default.
test('Docker\'s verdict, the volume call and status that fail or never answer fall to their defaults within their limits', { timeout: 120_000 }, async () => {
  const SHORT = 400
  const ANSWER = 10000
  const cases = []
  for (const kind of ['node', 'sh', 'trap', 'fail']) {
    cases.push(['compose', kind, { compose: kind }, io => io.dockerVerdict(), v => assert.equal(v.kind, 'nocompose')])
    cases.push(['info', kind, { info: kind }, io => io.dockerVerdict(), v => assert.equal(v.kind, 'nodaemon')])
    cases.push(['volumes', kind, { volumes: kind }, io => io.volumes(), v => {
      assert.equal(v.found, false)
      assert.equal(v.why, kind === 'fail' ? 'docker volume ls failed' : 'docker volume ls gave no answer in 0 s')
    }])
    cases.push(['status', kind, null, io => io.readStatus(), v => assert.match(v.why, kind === 'fail' ? /^status failed/ : /^status gave no answer in 0 s: Docker answers slowly or not at all \(docker compose and docker info\)$/)])
  }
  for (const [what, kind, docker, ask, judge] of cases) {
    // the short wait for the child meant to hang; a child meant to answer, with its answer or its failure, gets several seconds
    const W = { status: ANSWER, compose: ANSWER, info: ANSWER, volumes: ANSWER, ...(kind === 'fail' ? {} : { [what]: SHORT }) }
    const within = (what === 'info' ? W.compose : 0) + W[what] + 1500 + 2000
    const dir = scratch()
    try {
      const env = cleanEnv(dir)
      fakeDocker(env.PATH, docker ?? {})
      const status = kind === 'fail' ? join(env.PATH, 'status-fails') : hangProgram(env.PATH, 'status-hangs', kind)
      if (kind === 'fail') writeFileSync(status, `#!${process.execPath}\nconsole.error('made-up failure'); process.exit(1)\n`, { mode: 0o755 })
      const io = setupIo({ env, waits: W, command: () => [status, []], root: ROOT })
      const t0 = Date.now()
      // a docker info that never answers is timed from its own start, its pid there, as compose answers first
      let over = false
      const infoHangs = what === 'info' && kind !== 'fail'
      const hungAt = infoHangs ? (async () => {
        for (; !over && Date.now() - t0 < within; await wait(20)) if (pidsOf(dir).length) return Date.now()
        return null
      })() : t0
      const v = await bounded(ask(io), within)
      const endAt = Date.now()
      over = true
      assert.notEqual(v.hung, true, `${what} ${kind} never ended`)
      // a child ended at its short wait before it wrote its pid (a slow start) leaves no start to time
      // from: that ask is held to the whole bound from its own start. One that waited long on docker
      // info has let the child write its pid, so the bound from the child's start still catches it.
      const hung = await hungAt
      const from = hung ?? t0
      const limit = infoHangs && hung !== null ? W[what] + 1500 + 2000 : within
      assert.ok(endAt - from < limit, `${what} ${kind}: ${endAt - from} ms`)
      judge(v)
      for (const pid of pidsOf(dir)) {
        const t1 = Date.now()
        while (!groupGone(pid) && Date.now() - t1 < 1000) await wait(50)
        assert.ok(groupGone(pid), `${what} ${kind}: group ${pid} left`)
      }
    } finally {
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('the Desktop app is looked for where it lives: ~/Applications or /Applications on macOS, its engine\'s folder in Windows\' Linux side', () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const on = platform => setupIo({ env, root: ROOT, platform }).claude().desktop
    assert.deepEqual([on('darwin'), on('linux')], [false, false])
    mkdirSync(join(env.HOME, '.claude', 'remote'), { recursive: true })
    assert.deepEqual([on('darwin'), on('linux')], [false, true])
    mkdirSync(join(env.HOME, 'Applications', 'Claude.app'), { recursive: true })
    assert.equal(on('darwin'), true)
    assert.deepEqual(desktopFolders('darwin', '/home/you'), ['/Applications/Claude.app', '/home/you/Applications/Claude.app'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Docker\'s verdict and the volume call, answered, and docker info asked only once compose answers', async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const io = setupIo({ env, root: ROOT })
    const none = await io.dockerVerdict()
    assert.equal(none.kind, 'absent')
    const d = fakeDocker(env.PATH, { volumes: ['skyggn-grafana_prometheus', 'other_thing'] })
    assert.equal((await io.dockerVerdict()).kind, 'ok')
    assert.deepEqual(await io.volumes(), { found: true })
    assert.deepEqual(d.calls().at(-1).args, ['volume', 'ls', '--filter', 'name=skyggn-grafana_', '--format', '{{.Name}}'])
    fakeDocker(env.PATH, { volumes: ['other_thing'], compose: 'fail' })
    assert.deepEqual(await io.volumes(), { found: false })
    const before = d.calls().length
    assert.equal((await io.dockerVerdict()).kind, 'nocompose')
    assert.deepEqual(d.calls().slice(before).map(c => c.args.slice(0, 2)), [['compose', 'version']])
    fakeDocker(env.PATH, { info: 'Refuse' })
    assert.equal((await io.dockerVerdict()).kind, 'refused')
    // a docker that is a link to a path that is not there is Docker Desktop not running in Windows'
    // Linux side and the link alone elsewhere, and one that resolves is asked as before
    rmSync(join(env.PATH, 'docker'))
    fakeDocker(env.PATH, { dangling: true })
    const gone = await setupIo({ env, root: ROOT, platform: 'linux', wsl: true }).dockerVerdict()
    assert.deepEqual([gone.kind, gone.why], ['stopped', 'Docker Desktop is not running (the docker command is a link to a path that is not there)'])
    assert.equal((await setupIo({ env, root: ROOT, platform: 'linux', wsl: false }).dockerVerdict()).why, 'the docker command is a link to a path that is not there')
    rmSync(join(env.PATH, 'docker'))
    fakeDocker(env.PATH, { linked: true, info: 'nodaemon' })
    assert.equal((await io.dockerVerdict()).kind, 'nodaemon')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A status read that gives no answer in 2 s says what it waits on, once, with its limit; one that
// answers sooner says nothing of it. With a docker whose compose never answers and a stack on the
// ports, the real status waits on Docker, and the stop line names Docker.
test('a slow status read says it waits on Docker and the stack, with its limit; a quick one says nothing of it', { timeout: 60_000 }, async () => {
  const quick = await kept({ answers: ['n', 'skip'], docker: DOCKER_OK })
  assert.equal(quick.printed().filter(l => /waiting on status|asking Docker/.test(l)).length, 0)
  const dir = scratch()
  const offset = await freeOffset()
  const stranger = await strangerStack(offset)
  try {
    const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: offset })
    fakeDocker(env.PATH, { compose: 'trap' })
    writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
    const printed = []
    const io = setupIo({
      env, root: ROOT, flags: { yes: true }, isTTY: false, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec', waits: { status: 4000 },
      print: l => printed.push(l), signals: new EventEmitter(), exit: c => { throw new Error(`exit ${c}`) },
    })
    const t0 = Date.now()
    const code = await runSetup(io)
    assert.equal(code, 1)
    assert.ok(Date.now() - t0 < 4000 + 3000, `${Date.now() - t0} ms`)
    assert.deepEqual(printed.filter(l => /waiting on status/.test(l)).map(l => l.trim()), ['waiting on status, which asks Docker and the stack: up to 4 s'])
    assert.deepEqual(printed.slice(-2), [
      'status gave no answer in 4 s: Docker answers slowly or not at all (docker compose and docker info); setup cannot tell whether the stack is up; node scripts/grafana.mjs status',
      'setup stopped at step 2 (the stack): what is done stays; node scripts/grafana.mjs doctor says where things are',
    ])
    // the line comes after 2 s, not before
    const at = printed.findIndex(l => /waiting on status/.test(l))
    const heading = printed.findIndex(l => /^2 of 4 /.test(l))
    assert.ok(heading >= 0 && at > heading, printed.join('\n'))
  } finally {
    stranger()
    endHangs(dir)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the slow line waits its 2 s, and the volumes and Docker waits say theirs the same way', async () => {
  const late = ms => new Promise(done => setTimeout(done, ms))
  const printed = []
  const signals = new EventEmitter()
  const dir = scratch()
  try {
    const io = setupIo({
      env: { HOME: join(dir, 'home'), SKYGGN_GRAFANA_SETTINGS: join(dir, 'settings.json'), SKYGGN_GRAFANA_CONFIG: join(dir, 'grafana.json') },
      flags: { yes: true }, root: ROOT, isTTY: false, platform: 'linux', arch: 'x64', wsl: false, version: '0.0.0-spec', print: l => printed.push(l), signals,
      exit: c => { throw new Error(`exit ${c}`) },
      readStatus: async () => { await late(300); return { facts: statusFacts({ up: false }) } },
      dockerVerdict: async () => { await late(300); return DOCKER_OK },
      volumes: async () => { await late(300); return { found: false } },
      startFacts: () => ({ nativeData: true, data: '~/made-up-data' }),
      spawnStep: async () => ({ code: 0, signal: null, error: null, interrupted: false }),
    })
    io.slowAfter = 100
    await runSetup(io)
    const notes = printed.filter(l => /^\s*(waiting on|asking Docker)/.test(l)).map(l => l.trim())
    assert.deepEqual(notes, [
      'waiting on status, which asks Docker and the stack: up to 200 s',
      'asking Docker whether it answers: up to 35 s',
      'asking Docker for this command\'s volumes: up to 20 s',
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- in a terminal ---

// setup in a pseudo-terminal (`script`): each answer typed once its prompt shows, as a person would.
function inTerminal(dir, env, file, steps) {
  return new Promise(done => {
    const script = resolveIn(process.env, 'script')
    const child = spawn(script, ['-qec', `${process.execPath} ${file}`, '/dev/null'], { env, cwd: ROOT, detached: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let text = ''
    let from = 0
    const todo = [...steps]
    const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL') } catch {} }, 30000)
    child.stdout.on('data', d => {
      text += d
      while (todo.length && text.indexOf(todo[0][0], from) >= 0) {
        from = text.indexOf(todo[0][0], from) + todo[0][0].length
        const [, typed] = todo.shift()
        setTimeout(() => child.stdin.write(typed), 200)
      }
    })
    child.on('exit', code => {
      clearTimeout(timer)
      done({ code, text, left: todo.map(t => t[0]) })
    })
  })
}

test('in a terminal, token gets the terminal whole: the token typed reaches it byte for byte, and setup never sees it', { timeout: 60_000, skip: resolveIn(process.env, 'script') ? false : 'no script here to make a terminal' }, async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const bin = env.PATH
    fakeClaude(bin)
    writeFileSync(join(dir, 'up'), '')
    const PLANTED = 'glc_madeUpTokenValue0123456789+/=='
    const got = join(dir, 'token.got')
    const log = join(dir, 'start-to.log')
    writeFileSync(join(bin, 'token-raw'), `#!${process.execPath}
const fs = require('fs')
fs.writeFileSync(${JSON.stringify(log)} + '.token-args', JSON.stringify(process.argv.slice(2)))
process.stdin.setRawMode(true)
process.stdout.write('token for the file (not shown): ')
process.stdin.on('data', d => {
  fs.appendFileSync(${JSON.stringify(got)}, d)
  if (d.includes(13) || d.includes(10)) { process.stdin.setRawMode(false); process.stdout.write('\\ntoken written\\n'); process.exit(0) }
})
`, { mode: 0o755 })
    writeFileSync(join(bin, 'start-to'), `#!${process.execPath}
require('fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), env: process.env }))
console.log('send which? usage'); process.exit(0)
`, { mode: 0o755 })
    const file = harness(dir, { programs: { status: statusProgram(dir), token: join(bin, 'token-raw'), startTo: join(bin, 'start-to'), start: join(bin, 'start-to') } })
    const r = await inTerminal(dir, env, file, [
      ['write it? [y/N] ', 'y\r'],
      ['forward a copy? [y/N] ', 'y\r'],
      ['(not shown): ', `${PLANTED}\r`],
      ['OTLP address: ', 'not an address\r'],
      ['OTLP address: ', 'https://otlp-gateway-made-up.example/otlp\r'],
      ['instance id: ', '135791\r'],
      ['blank: none): ', 'planted-label\r'],
    ])
    assert.deepEqual(r.left, [], r.text)
    assert.equal(r.code, 0, r.text)
    // byte for byte, the Enter included
    assert.equal(readFileSync(got, 'utf8'), `${PLANTED}\r`)
    assert.deepEqual(JSON.parse(readFileSync(`${log}.token-args`, 'utf8')), ['token'])
    // setup's whole output: no token
    assert.equal(r.text.includes(PLANTED), false)
    // start --to: the answers as words, never in its environment, and no token in either
    const started = JSON.parse(readFileSync(log, 'utf8'))
    assert.deepEqual(started.args, ['start', '--to', 'https://otlp-gateway-made-up.example/otlp', '--user', '135791', '--label', 'planted-label', '--native'])
    const vars = JSON.stringify(started.env)
    for (const s of [PLANTED, 'otlp-gateway-made-up', '135791', 'planted-label']) assert.equal(vars.includes(s), false, s)
    assert.match(r.text, /an address such as https:\/\/otlp-gateway-<region>\.grafana\.net\/otlp/)
    assert.match(r.text, /done: open a new Claude Code thread/)
    assert.equal(KEY_OF(env.SKYGGN_GRAFANA_SETTINGS), ROOT)
  } finally {
    endHangs(dir)
    rmSync(dir, { recursive: true, force: true })
  }
})

// A Ctrl-D (end of input) in a real terminal: at step 1 it is a no, and every later question is
// answered as at its end, at once: the way is skip. Setup ends with its own last line, never at a
// question still open.
for (const [name, docker, steps, says] of [
  ['at step 1', DOCKER_ABSENT, [['write it? [y/N] ', '\x04']], [/nothing written: setup again asks again/, /\? \[native\/alone\/skip\] \(native\) \n/, /the stack is not started/]],
  ['at the way', DOCKER_OK, [['write it? [y/N] ', 'n\r'], ['[native/docker/alone/skip] (docker) ', '\x04']], [/nothing written: setup again asks again/, /the stack is not started/]],
]) {
  test(`in a terminal, a Ctrl-D ${name}: that question and every later one end as at end of input, and setup reaches its last line`, { timeout: 60_000, skip: resolveIn(process.env, 'script') ? false : 'no script here to make a terminal' }, async () => {
    const dir = scratch()
    try {
      const env = cleanEnv(dir)
      const bin = env.PATH
      writeFileSync(join(bin, 'start-never'), `#!${process.execPath}\nrequire('fs').writeFileSync(${JSON.stringify(join(dir, 'started'))}, '')\n`, { mode: 0o755 })
      const file = harness(dir, { programs: { status: statusProgram(dir), start: join(bin, 'start-never') }, docker })
      const r = await inTerminal(dir, env, file, steps)
      assert.deepEqual(r.left, [], r.text)
      const text = r.text.replace(/\r/g, '')
      for (const re of says) assert.match(text, re)
      assert.match(text, /\n4 of 4  the dashboards in Grafana Cloud/)
      // step 1 said no: the last line says skyggn is not loaded
      assert.match(text.trim().split('\n').at(-1), /^done, but skyggn is not loaded here: /)
      assert.equal(r.code, 0)
      assert.equal(existsSync(join(dir, 'started')), false)
      assert.equal(existsSync(env.SKYGGN_GRAFANA_SETTINGS), false)
    } finally {
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

// alloy alone in a real terminal with the command's own start: setup hands it the terminal, start
// asks what to send, and a blank answer, or another's program on the collector's port, stops it
// before it saves or starts anything. Its line reaches the person as it prints it, then setup's.
for (const [name, answer, stranger, says] of [
  ['a blank answer to what to send', '\r', false, '--stores off needs something to send: --share <groups>'],
  ['another\'s program on the collector\'s port', 'usage,sessions\r', true, 'already answers, not started by this command: stop it first'],
]) {
  test(`in a terminal, alloy alone and ${name}: start's line, then setup's, and nothing saved or started`, { timeout: 60_000, skip: resolveIn(process.env, 'script') ? false : 'no script here to make a terminal' }, async () => {
    const dir = scratch()
    const offset = await freeOffset()
    const stop = stranger ? await strangerStack(offset, { skip: ['prometheus', 'loki', 'tempo', 'grafana'] }) : () => {}
    try {
      const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: offset })
      const bin = env.PATH
      const d = fakeDocker(bin)
      writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
      writeFileSync(join(dir, 'remote.token'), 'made-up\n', { mode: 0o600 })
      const real = join(bin, 'start-real')
      writeFileSync(real, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(ROOT, 'scripts', 'grafana.mjs'))} "$@"\n`, { mode: 0o755 })
      const file = harness(dir, { programs: { status: statusProgram(dir), startTo: real }, docker: DOCKER_ABSENT })
      const r = await inTerminal(dir, env, file, [
        ['[native/alone/skip] (native) ', 'alone\r'],
        ['OTLP address: ', `${ADDR}\r`],
        ['instance id: ', `${ID}\r`],
        ['blank: none): ', 'desk\r'],
        ['send which? (blank: nothing, so nothing starts; ', answer],
      ])
      assert.deepEqual(r.left, [], r.text)
      const text = r.text.replace(/\r/g, '')
      assert.equal(r.code, 1, text)
      assert.ok(text.includes('sending what you pick to a remote with Alloy alone; nothing is kept here:'), text)
      assert.ok(text.includes(says), text)
      assert.ok(text.indexOf(says) < text.indexOf(ALONE_STOPPED), text)
      assert.equal(text.trim().split('\n').at(-1), ALONE_STOPPED)
      // nothing saved, written or started: no config file, no data folder, no Docker asked
      assert.equal(existsSync(env.SKYGGN_GRAFANA_CONFIG), false)
      assert.equal(existsSync(env.SKYGGN_GRAFANA_DATA), false)
      assert.equal(JSON.parse(readFileSync(env.SKYGGN_GRAFANA_SETTINGS, 'utf8')).env.CLAUDE_CODE_ENABLE_TELEMETRY, undefined)
      assert.deepEqual(d.calls(), [])
    } finally {
      stop()
      endHangs(dir)
      rmSync(dir, { recursive: true, force: true })
    }
  })
}

// --- the command itself ---

test('setup with no terminal and no --yes: exit 1, the line on stderr alone, nothing written and no child', { timeout: 30_000 }, async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const d = fakeDocker(env.PATH)
    const r = await cli(['setup'], env)
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.equal(r.err.trim(), NO_TERMINAL)
    assert.equal(existsSync(env.SKYGGN_GRAFANA_SETTINGS), false)
    assert.equal(existsSync(env.SKYGGN_GRAFANA_CONFIG), false)
    assert.deepEqual(d.calls(), [])
    // a config file with the stores off: the line says --yes starts alloy alone, and the file stays as it was
    const text = `${JSON.stringify(SAVED_ALONE, null, 2)}\n`
    writeFileSync(env.SKYGGN_GRAFANA_CONFIG, text)
    const alone = await cli(['setup'], env)
    assert.deepEqual([alone.code, alone.out, alone.err.trim()], [1, '', NO_TERMINAL_ALONE])
    assert.equal(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8'), text)
    assert.equal(existsSync(env.SKYGGN_GRAFANA_SETTINGS), false)
    assert.deepEqual(d.calls(), [])
    // the help says what setup may start, and what --yes starts again
    const help = (await cli(['help'], env)).out
    assert.ok(help.includes('start the stack, forward a copy to a remote, or on Linux x86_64 alloy alone\n'), help)
    assert.ok(help.includes('asking nothing; never a new remote or alloy alone; starts a saved alloy alone again\n'), help)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// The words setup hands start for alloy alone, given to the command itself: start's parser takes
// them, and where the config file keeps identity in the stores, start refuses with the very line
// setup says at the pick, before it reads or saves anything.
test('start takes setup\'s words for alloy alone, and refuses identity kept in the stores with setup\'s line, saving nothing', { timeout: 30_000 }, async () => {
  const dir = scratch()
  try {
    const env = cleanEnv(dir)
    const d = fakeDocker(env.PATH)
    const text = `${JSON.stringify({ identity: 'keep' })}\n`
    writeFileSync(env.SKYGGN_GRAFANA_CONFIG, text)
    const words = ['start', '--stores', 'off', '--to', ADDR, '--user', ID, '--label', 'desk', '--native']
    const r = await cli(words, env)
    const pick = stackStep({ ...linux, stack: DOWN, docker: DOCKER_OK, saved: { identity: 'keep' } }, {}).alone
    assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', pick.refuse])
    assert.equal(readFileSync(env.SKYGGN_GRAFANA_CONFIG, 'utf8'), text)
    assert.equal(existsSync(env.SKYGGN_GRAFANA_SETTINGS), false)
    assert.deepEqual(d.calls(), [])
    // with nothing remembered, the same words go past every refusal of the flags to the question of
    // what to send, which a terminal would ask: here there is none, and nothing starts
    rmSync(env.SKYGGN_GRAFANA_CONFIG)
    const next = await cli(words, env)
    assert.deepEqual([next.code, next.out, next.err.trim()], [1, '', `nothing forwarded: no terminal to ask on. node scripts/grafana.mjs start --to ${ADDR} --user ${ID} --share <groups> --label desk --stores off --yes forwards`])
    assert.equal(existsSync(env.SKYGGN_GRAFANA_CONFIG), false)
    assert.deepEqual(d.calls(), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// setup --yes as the command runs it, on a scratch stack: the real status --json and the real start,
// with a made-up docker and the native stack's programs serving in their place.
async function commandCase(docker) {
  const dir = scratch()
  const served = servedStack(dir)
  const env = cleanEnv(dir, { SKYGGN_GRAFANA_OFFSET: await freeOffset(), NODE_OPTIONS: `--import=${pathToFileURL(served.loader).href}` })
  const stub = stubDocker(dir, docker, env.PATH)
  fakeCache(dir)
  // a Claude Code on the PATH, so the last line names the pane
  fakeClaude(env.PATH)
  return {
    dir, env, stub,
    done: async () => {
      stub.stop()
      endAll(stackPids(env.SKYGGN_GRAFANA_DATA))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('setup --yes as the command: the key and start\'s keys written, the stack up natively, its way remembered', { timeout: 120_000 }, async () => {
  const c = await commandCase('absent')
  try {
    const r = await cli(['setup', '--yes'], c.env)
    assert.equal(r.code, 0, r.out + r.err)
    const settings = JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_SETTINGS, 'utf8'))
    assert.equal(settings.env.CLAUDE_CODE_PLUGIN_DIRS, ROOT)
    assert.equal(settings.env.CLAUDE_CODE_ENABLE_TELEMETRY, '1')
    assert.match(settings.pluginConfigs.skyggn.options.otlpEndpoint, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).way, 'native')
    assert.match(r.out, /^ {8}node scripts\/grafana\.mjs start --native --yes$/m)
    assert.match(r.out, /^starting the stack natively/m)
    assert.match(r.out, /^done: open a new Claude Code thread; /m)
    assert.doesNotMatch(r.out, /^ {8}claude: /m)
    // again: every step is done, nothing is started
    const again = await cli(['setup', '--yes'], c.env)
    assert.equal(again.code, 0, again.out + again.err)
    assert.match(again.out, /already names this folder/)
    assert.match(again.out, /the stack is up \(natively\), and the export is on/)
    assert.doesNotMatch(again.out, /^ {8}node scripts\/grafana\.mjs start/m)
  } finally {
    await c.done()
  }
})

test('setup --yes as the command, Docker answering: the stack under Docker, no volume asked; native data and this command\'s volumes: it stops, naming both', { timeout: 120_000 }, async () => {
  const c = await commandCase('ok')
  try {
    writeFileSync(join(c.dir, 'docker.pids.volumes'), 'skyggn-grafana_prometheus\n')
    const r = await cli(['setup', '--yes'], c.env)
    assert.equal(r.code, 0, r.out + r.err)
    assert.match(r.out, /^ {8}node scripts\/grafana\.mjs start --docker --yes$/m)
    assert.equal(JSON.parse(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')).way, 'docker')
    assert.doesNotMatch(c.stub.log(), /^volume ls/m)
  } finally {
    await c.done()
  }
  const d = await commandCase('ok')
  try {
    writeFileSync(join(d.dir, 'docker.pids.volumes'), 'skyggn-grafana_prometheus\n')
    mkdirSync(join(d.env.SKYGGN_GRAFANA_DATA, 'prometheus'), { recursive: true })
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, 'prometheus', 'made-up-block'), 'x')
    writeFileSync(join(d.env.SKYGGN_GRAFANA_DATA, '.skyggn-grafana'), 'skyggn grafana stack data\n')
    const r = await cli(['setup', '--yes'], d.env)
    assert.equal(r.code, 1, r.out + r.err)
    assert.match(r.out, /the stack's data is both in .* \(natively\) and in Docker's volumes: setup --native or setup --docker says which to start/)
    assert.match(d.stub.log(), /^volume ls --filter name=skyggn-grafana_ --format \{\{\.Name\}\}$/m)
    assert.doesNotMatch(d.stub.log(), /\bup -d\b/)
  } finally {
    await d.done()
  }
})
