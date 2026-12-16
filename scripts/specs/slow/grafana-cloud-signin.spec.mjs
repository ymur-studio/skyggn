// `node scripts/grafana.mjs cloud learn` and `cloud push` in the slower lane: gcx that fails, never
// answers, is interrupted or is gone; push's refusals before the stack is asked and after the yes; the
// guided sign-in's walk; runGcx's time limit and long waits; and the stops that wait for gcx, up to the
// 35 s of a stack signed in through the browser. The command runs with a fake gcx on the PATH and, at a
// terminal, through script(1) (cloud-fakes.mjs). grafana-cloud.spec.mjs holds the pure part and one
// case of each promise on every change. Nothing here reaches a network or a real gcx.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { BROWSER_WAITS, SET_ARGS, STOP_WAITS, TOKEN_CONTEXT, contextsArgs, gcxArgs, loginArgs, pathArgs, plain, runGcx, viewArgs } from '../../lib/grafana-cloud.mjs'
import {
  ADDRESS, alive, atTerminal, callsOf, CLI, contexts, EMPTY, ENV, FRESH, GCX_FIRST_FILE, gone, interrupted, KEEP, learned, MADE_UP_TOKEN, modeOf, noGcxWords, noScript, noSpelling, nothingWritten,
  OFFER, ONE, person, piped, PROBE, pusher, readyFor, SCRIPT, SEVERAL, signalsOf, signer, STACK, SURE, until, verbOf, verbsOf, withFake,
} from '../cloud-fakes.mjs'

// --- cloud learn and cloud files at a terminal ---

// the processes still running the fake gcx of a folder
const fakesRunning = bin => readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => { try { return readFileSync(`/proc/${d}/cmdline`, 'utf8').includes(join(bin, 'gcx')) } catch { return false } })

test('at a terminal, gcx that fails, never answers, is interrupted, answers no list or is missing: one line each, none of gcx\'s words, nothing written, and gcx is not left running', { skip: noScript }, async () => {
  for (const listing of [ONE, SEVERAL, EMPTY]) {
    const fails = person('fail', listing)
    try {
      const r = await atTerminal(fails, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      // gcx's words, which may hold its config's lines, never reach the terminal: the line names the check that shows them
      assert.ok(!r.out.includes('Authentication failed') && !r.out.includes(MADE_UP_TOKEN) && !r.out.includes('a hint line'), r.out)
      assert.ok(r.out.includes('probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), r.out)
      nothingWritten(fails, 'fails')
      // any other exit
      writeFileSync(join(fails.bin, 'answers.json'), JSON.stringify({ list: { code: 1 } }))
      const other = await atTerminal(fails, ['cloud', 'learn', 'probe'])
      assert.equal(other.code, 1, other.out)
      assert.ok(other.out.includes('gcx did not list the data sources of context probe (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), other.out)
      assert.ok(!other.out.includes(MADE_UP_TOKEN), other.out)
      nothingWritten(fails, 'fails with exit 1')
    } finally {
      rmSync(fails.dir, { recursive: true, force: true })
    }
    const hangs = person('hang', listing)
    try {
      const r = await atTerminal(hangs, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes('gcx did not answer in 3 s: nothing written (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)\n'), r.out)
      assert.ok(r.ms < 13000, `${r.ms} ms`)
      nothingWritten(hangs, 'hangs')
      assert.deepEqual(verbsOf(hangs.bin), ['view', 'list'])
      assert.equal(alive(callsOf(hangs.bin)[1].pid), false, 'the gcx that never answered is killed')
      assert.deepEqual(fakesRunning(hangs.bin), [])
    } finally {
      rmSync(hangs.dir, { recursive: true, force: true })
    }
  }
  // Ctrl-C while gcx has not answered, with a time limit far off
  const ctrlC = person('hang')
  ctrlC.env.SKYGGN_GRAFANA_GCX_SECONDS = '60'
  try {
    // typed once gcx runs: once it has written down its call
    const r = await atTerminal(ctrlC, ['cloud', 'learn', 'probe'], [[/asking gcx for the data sources of context probe \(it has 60 s to answer\)\n/, '\u0003', () => callsOf(ctrlC.bin).length === 2]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('nothing written\n'), r.out)
    assert.ok(r.ms < 10000, `${r.ms} ms`)
    nothingWritten(ctrlC, 'Ctrl-C')
    assert.deepEqual(verbsOf(ctrlC.bin), ['view', 'list'])
    assert.equal(alive(callsOf(ctrlC.bin)[1].pid), false, 'the interrupted gcx is killed')
    assert.deepEqual(fakesRunning(ctrlC.bin), [])
  } finally {
    rmSync(ctrlC.dir, { recursive: true, force: true })
  }
  // an answer past 16 MB, cut off and the group killed
  const big = person('big')
  try {
    const r = await atTerminal(big, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx answered more than a list of data sources: nothing written\n'), r.out)
    nothingWritten(big, 'big')
    assert.deepEqual(fakesRunning(big.bin), [])
  } finally {
    rmSync(big.dir, { recursive: true, force: true })
  }
  // an answer that is no list, and no gcx on the PATH
  const junk = person('ok')
  writeFileSync(join(junk.bin, 'listing.json'), 'Error: not JSON\n')
  try {
    const r = await atTerminal(junk, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx did not answer with a list of data sources: nothing written\n'), r.out)
    nothingWritten(junk, 'junk')
  } finally {
    rmSync(junk.dir, { recursive: true, force: true })
  }
  const none = person('ok')
  none.env.PATH = join(none.dir, 'empty')
  try {
    const r = await atTerminal(none, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx is not on the PATH: install it as Grafana\'s docs say; nothing written\n'), r.out)
    nothingWritten(none, 'no gcx')
  } finally {
    rmSync(none.dir, { recursive: true, force: true })
  }
})

test('at a terminal, a gcx that never answers and has started a child of its own: the time limit kills gcx\'s whole process group, the child too', { skip: noScript }, async () => {
  const p = person('hang-child')
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.includes('gcx did not answer in 3 s: nothing written (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)\n'), r.out)
    const children = readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number)
    assert.equal(children.length, 1)
    assert.ok(await gone(callsOf(p.bin)[0].pid), 'gcx is killed')
    assert.ok(await gone(children[0]), 'the child gcx started is killed with it')
    nothingWritten(p, 'hang-child')
  } finally {
    for (const pid of existsSync(join(p.bin, 'children')) ? readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, SKYGGN_GRAFANA_GCX_SECONDS out of bounds or not a whole number is refused before gcx runs; unset, gcx has 60 s', { skip: noScript }, async () => {
  for (const text of ['0', '3601', '1.5', '60s']) {
    const p = person('ok', ONE)
    p.env.SKYGGN_GRAFANA_GCX_SECONDS = text
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.includes(`SKYGGN_GRAFANA_GCX_SECONDS must be a whole number from 1 to 3600, not "${text}": nothing written\n`), `${text}: ${r.out}`)
      assert.deepEqual(callsOf(p.bin), [], text)
      nothingWritten(p, text)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // unset, and empty, gcx has 60 seconds; 3600 is taken
  for (const [text, said] of [[undefined, 60], ['', 60], ['3600', 3600]]) {
    const p = person('ok', ONE)
    if (text === undefined) delete p.env.SKYGGN_GRAFANA_GCX_SECONDS
    else p.env.SKYGGN_GRAFANA_GCX_SECONDS = text
    try {
      const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/\[y\/N\] $/, 'n\n']])
      assert.equal(r.code, 0, r.out)
      assert.ok(r.out.includes(`asking gcx for the data sources of context probe (it has ${said} s to answer)\n`), `${text}: ${r.out}`)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('at a terminal, a target file that cannot be written leaves nothing: the folders its write made are taken away', { skip: noScript }, async () => {
  // a context name so long that the target file's temporary name is past the 255 bytes a file name may hold
  const long = `p${'x'.repeat(249)}`
  const p = person('ok', ONE)
  try {
    const r = await atTerminal(p, ['cloud', 'learn', long], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(r.code, 1, r.out)
    assert.match(r.out, /could not write .*\.json \(ENAMETOOLONG\): nothing written\n/)
    nothingWritten(p, 'too long')
    // valid: the config's folder there before the write is kept, and only targets/ goes
    mkdirSync(join(p.dir, 'cfg'))
    const again = await atTerminal(p, ['cloud', 'learn', long], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(again.code, 1, again.out)
    assert.deepEqual(readdirSync(join(p.dir, 'cfg')), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('at a terminal, a TMPDIR that names a file: cloud learn says it could not make gcx\'s folder, exits 1, never runs gcx, and writes nothing', { skip: noScript }, async () => {
  const p = person('ok', ONE)
  try {
    const file = join(p.dir, 'not-a-folder')
    writeFileSync(file, 'a file\n')
    p.env.TMPDIR = file
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`could not make a folder for gcx to run in under ${file} (ENOTDIR): nothing written\n`), r.out)
    assert.deepEqual(callsOf(p.bin), [])
    nothingWritten(p, 'TMPDIR a file')
    assert.equal(readFileSync(file, 'utf8'), 'a file\n')
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a context name with a space: every command learn and files print back quotes it, as the push line does', { skip: noScript }, async () => {
  const p = person('ok', ONE)
  const target = join(p.dir, 'cfg', 'targets', 'my stack.json')
  const push = join(p.dir, 'cache', 'push', 'my stack')
  try {
    let r = await piped(p, ['cloud', 'learn', 'my stack'])
    assert.equal(r.err.trim(), "no terminal to ask on: run node scripts/grafana.mjs cloud learn 'my stack' in your own terminal; nothing written")
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.err.trim(), `no target file for context my stack at ${target}: node scripts/grafana.mjs cloud learn 'my stack' writes it`)
    const t = await atTerminal(p, ['cloud', 'learn', 'my stack'], [[/\[y\/N\] $/, 'y\n']])
    assert.equal(t.code, 0, t.out)
    assert.ok(t.out.includes(`kept in ${target}, readable by you alone (mode 600): node scripts/grafana.mjs cloud files 'my stack' writes the dashboards for it\n`), t.out)
    assert.deepEqual(callsOf(p.bin).map(c => c.argv), [viewArgs(), ['--context=my stack', 'datasources', 'list', '-o', 'json']])
    mkdirSync(push, { recursive: true })
    writeFileSync(join(push, 'notes.txt'), 'theirs\n')
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.err.trim(), `${push} holds notes.txt, which cloud files does not write, and the gcx line pushes the whole folder: remove it, then run node scripts/grafana.mjs cloud files 'my stack' again; nothing written`)
    rmSync(join(push, 'notes.txt'))
    r = await piped(p, ['cloud', 'files', 'my stack'])
    assert.equal(r.code, 0, r.err)
    assert.ok(r.out.endsWith(`  GCX_NO_UPDATE_NOTIFIER=1 gcx '--context=my stack' resources push -p '${push}' --omit-manager-fields\n`), r.out)
    // each printed command, run as printed by a shell, gives the command the one name
    for (const line of [`node scripts/grafana.mjs cloud learn 'my stack'`, `node scripts/grafana.mjs cloud files 'my stack'`]) {
      const words = spawnSync('/bin/sh', ['-c', `printf '%s\\n' ${line.replace('node scripts/grafana.mjs ', '')}`], { encoding: 'utf8' }).stdout.trim().split('\n')
      assert.deepEqual(words.slice(2), ['my stack'], line)
    }
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

// --- cloud push ---

// The three lines of the sign-in by hand, as push prints them where it starts no sign-in.
const BY_HAND = [
  'sign gcx in by hand, in your own terminal:',
  '  GCX_TELEMETRY=disabled GCX_NO_UPDATE_NOTIFIER=1 gcx config set diagnostics.telemetry disabled',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx config set credentials.keychain off',
  '  GCX_NO_UPDATE_NOTIFIER=1 gcx login <context> --server https://<stack>.grafana.net',
].join('\n')

test('cloud push takes gcx\'s only stack or the one named, and otherwise refuses in one line before asking the stack anything, writing nothing', { skip: noScript }, async () => {
  const sign = 'as docs/grafana.md says (The dashboards in Grafana Cloud)'
  for (const [list, args, line] of [
    [[['probe', STACK], ['other', 'https://other.example.net']], [], 'gcx has 2 stacks, probe and other: name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written'],
    [[['default'], ['other', STACK]], ['probe'], 'gcx has no context probe: its stack is other; nothing written'],
    // a name given with no stack: the three lines by hand, and no sign-in offered
    [[['default']], ['probe'], `${BY_HAND}\ngcx has no context probe, and no context with a stack: sign gcx in to yours ${sign}; nothing written`],
    [[['probe'], ['other', STACK]], ['probe'], `gcx's context probe has no stack: sign gcx in to yours under that name ${sign}, or name another; nothing written`],
    [[['a/b', STACK]], [], 'a context name with /, \\ or .. is refused: it names a file (node scripts/grafana.mjs cloud push <context>, with the name of a context in gcx\'s config)'],
    // a stack whose name looks like a token: never taken without its name, never named
    [[[MADE_UP_TOKEN, STACK]], [], TOKEN_CONTEXT],
    [[['probe', STACK], [MADE_UP_TOKEN, STACK]], [], 'gcx has 2 stacks, probe and one whose name looks like a token (not shown): name the one to push to, node scripts/grafana.mjs cloud push <context>; nothing written'],
    [[[MADE_UP_TOKEN.toUpperCase(), STACK], [MADE_UP_TOKEN, STACK]], ['probe'], 'gcx has no context probe: its stacks are 2 whose names look like tokens (not shown); nothing written'],
  ]) {
    const p = pusher({ contexts: { out: contexts(list) } })
    try {
      const r = await atTerminal(p, ['cloud', 'push', ...args])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `${line}\n`)
      assert.deepEqual(verbsOf(p.bin), ['contexts'])
      noSpelling(r.out, MADE_UP_TOKEN)
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  for (const [answer, line] of [
    [{ mode: 'fail', code: 1 }, 'gcx did not list its contexts (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing written'],
    [{ out: 'Error: not JSON\n' }, 'gcx did not answer with a list of contexts: nothing written'],
    [{ out: '{"contexts":{}}' }, 'gcx did not answer with a list of contexts: nothing written'],
    [{ mode: 'big' }, 'gcx answered more than a list of contexts: nothing written'],
  ]) {
    const p = pusher({ contexts: answer })
    try {
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `${line}\n`)
      assert.ok(noGcxWords(r.out), r.out)
      nothingWritten(p, line)
      assert.deepEqual(fakesRunning(p.bin), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push refuses a Grafana older than 13, and a context gcx cannot sign in to, before any question or file; a version it cannot read is said, and the stack\'s check decides', { skip: noScript }, async () => {
  const older = 'these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older); nothing written'
  for (const [answer, line] of [
    [{ out: JSON.stringify({ version: '12.4.0' }) }, `probe runs Grafana 12.4.0: ${older}`],
    [{ mode: 'fail', code: 6 }, `probe runs a Grafana older than 12 (gcx exit 6): ${older}`],
    [{ mode: 'fail', code: 3 }, 'probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written'],
    [{ mode: 'fail', code: 1 }, 'gcx could not ask probe (gcx exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written'],
    [{ mode: 'big' }, 'gcx answered more than its Grafana\'s health: nothing written'],
  ]) {
    const p = pusher({ health: answer })
    try {
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `gcx's only stack is probe, at ${STACK}: asking it for its Grafana's version (gcx has 30 s for each answer)\n${line}\n`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health'])
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  const p = pusher({ health: { out: '{"database":"ok"}' } })
  try {
    learned(p)
    const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes('\nprobe did not say its Grafana\'s version: these dashboards need 13 or newer\nwrote the 5 files to '), r.out)
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push stops when the stack\'s check fails, never asks, never pushes, and names the gcx command that says why', { skip: noScript }, async () => {
  for (const [answer, line] of [
    [{ mode: 'fail', code: 4 }, push => `probe found errors in the files (gcx exit 4): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources validate -p ${push} names them; a 403 on the Folder most likely means the folder skyggn there was made before, by an earlier push with gcx or by hand, with no rights for gcx's service account, so give that account Edit on it (Dashboards, the folder skyggn, Folder actions, Manage permissions); nothing pushed`],
    [{ mode: 'fail', code: 3 }, () => 'probe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed'],
    [{ mode: 'fail', code: 1 }, () => 'gcx could not have probe check the files (gcx exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed'],
    [{ mode: 'hang' }, () => 'gcx did not answer in 3 s: nothing pushed (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)'],
  ]) {
    // a gcx meant to answer has 30 s; the hang 3 s, which the calls before it share, since one
    // variable bounds every call of the run
    const p = pusher({ validate: answer }, ONE, answer.mode === 'hang' ? '3' : '30')
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`asking probe to check the 5 files (gcx's validate)\n${line(p.push)}\n`), r.out)
      assert.ok(!r.out.includes('[y/N]') && noGcxWords(r.out), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'])
      assert.deepEqual(readdirSync(p.tmp), [])
      assert.deepEqual(fakesRunning(p.bin), [])
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push after the yes: a push gcx did not finish ends 1 in one line saying what is true now, from gcx\'s count when it gave one, and the command that finishes it', { skip: noScript }, async () => {
  const again = 'node scripts/grafana.mjs cloud push probe again'
  const check = 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check'
  // a part refused: the folder made before with no rights for the service account first, then an Admin's copy
  const partial = `most likely the folder skyggn there was made before, by an earlier push with gcx or by hand, with no rights for gcx's service account, so give that account Edit on it (Dashboards, the folder skyggn, Folder actions, Manage permissions); a copy of one of the dashboards that an Admin made at the top of Dashboards also refuses it, so delete that copy (docs/grafana.md, Pushed with gcx, says how to find either); then run ${again}`
  for (const [answer, code, line] of [
    [{ code: 4, out: '4 resources pushed, 1 errors\n', err: 'warn: 1 resource(s) failed to push\n' }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    // the count read on either stream
    [{ code: 4, out: '', err: '4 resources pushed, 1 errors\n' }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    [{ code: 4, out: '' }, 1, `gcx pushed some of the 5 to probe, not all (gcx exit 4): run ${again} to push all 5`],
    // every file refused, the Folder too: the role, not a copy at the top of Dashboards
    [{ code: 4, out: '0 resources pushed, 5 errors\n' }, 1, `probe refused all 5 (gcx exit 4), so nothing is pushed: pushing needs gcx signed in with the Editor role there (docs/grafana.md, Pushed with gcx, step 1); with that role, run ${again}`],
    [{ code: 0, out: '4 resources pushed, 0 errors\n' }, 1, 'gcx pushed 4 of the 5 to probe and named no error (gcx exit 0): the other is as it was there (docs/grafana.md, Pushed with gcx)'],
    [{ mode: 'fail', code: 3 }, 1, `probe refused the push (gcx exit 3): pushing needs gcx signed in with the Editor role there; some of the 5 may be in probe; ${check} says why`],
    [{ code: 3, out: '0 resources pushed, 5 errors\n' }, 1, `probe refused the push (gcx exit 3): pushing needs gcx signed in with the Editor role there; gcx pushed 0 of the 5; ${check} says why`],
    [{ mode: 'fail', code: 1 }, 1, `gcx's push to probe ended with exit 1: some of the 5 may be in probe; ${check} says why, then run ${again}`],
    [{ mode: 'hang' }, 1, `gcx did not finish pushing in 3 s and was stopped: some of the 5 may be in probe; run ${again} to push all 5 (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`],
    [{ mode: 'big' }, 1, `gcx answered more than a push's count and was stopped: some of the 5 may be in probe; run ${again} to push all 5`],
    // the count kept from the end of a long stderr
    [{ code: 4, out: '', err: `${'made-up gcx words\n'.repeat(12000)}4 resources pushed, 1 errors\n` }, 1, `gcx pushed 4 of the 5 to probe, 1 refused (gcx exit 4): ${partial}`],
    // a count of more than the five sent is no count of them
    [{ code: 0, out: '7 resources pushed, 0 errors\n' }, 1, `gcx counted 7 pushed and 0 refused, more than the 5 it was given (gcx exit 0): some of the 5 may be in probe; run ${again} to push all 5`],
    [{ code: 0, out: '5 resources pushed, 1 errors\n' }, 1, `gcx counted 5 pushed and 1 refused, more than the 5 it was given (gcx exit 0): some of the 5 may be in probe; run ${again} to push all 5`],
    [{ code: 4, out: '5 resources pushed, 1 errors\n' }, 1, `gcx pushed some of the 5 to probe, not all (gcx exit 4): run ${again} to push all 5`],
    // a gcx that started a child outside its group, which holds its streams: the time limit still ends the call
    [{ mode: 'escape' }, 1, `gcx did not finish pushing in 3 s and was stopped: some of the 5 may be in probe; run ${again} to push all 5 (SKYGGN_GRAFANA_GCX_SECONDS gives it longer)`],
    // valid: exit 0 with no count read is said as gcx's, with no count
    [{ code: 0, out: '' }, 0, `gcx pushed the 5 to probe and named no error (gcx exit 0): one push serves every machine that sends to it\nopen ${STACK}/d/skyggn-overview`],
    [{ code: 0, out: '5 resources pushed, 0 errors\n' }, 0, `pushed 5 of 5 to probe: one push serves every machine that sends to it\nopen ${STACK}/d/skyggn-overview`],
  ]) {
    // a gcx meant to answer has 30 s; the hang and the escape 3 s, which the calls before them
    // share, since one variable bounds every call of the run
    const p = pusher({ push: answer }, ONE, answer.mode === 'hang' || answer.mode === 'escape' ? '3' : '30')
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n']])
      assert.equal(r.code, code, r.out)
      assert.ok(r.out.endsWith(`pushing the 5 to probe\n${line}\n`), r.out)
      assert.ok(noGcxWords(r.out), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate', 'push'])
      assert.deepEqual(readdirSync(p.tmp), [])
      assert.deepEqual(fakesRunning(p.bin), [])
      // the escaped child holds gcx's streams for 8 s from the push's start: the run ends before
      if (answer.mode === 'escape') assert.ok(r.ms < 7500, `${r.ms} ms`)
    } finally {
      for (const pid of existsSync(join(p.bin, 'children')) ? readFileSync(join(p.bin, 'children'), 'utf8').trim().split('\n').map(Number) : []) try { process.kill(pid, 'SIGKILL') } catch {}
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // Ctrl-C while gcx pushes, with a time limit far off: gcx's group killed, and the line
  const p = pusher({ push: { mode: 'hang' } }, ONE, '60')
  try {
    learned(p)
    const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n'], [/pushing the 5 to probe\n/, '\u0003', () => verbsOf(p.bin).includes('push')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`stopped while gcx pushed: some of the 5 may be in probe; run ${again} to push all 5\n`), r.out)
    assert.ok(r.ms < 10000, `${r.ms} ms`)
    assert.ok(await gone(callsOf(p.bin).at(-1).pid), 'the interrupted gcx is killed')
    assert.deepEqual(readdirSync(p.tmp), [])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud push refuses a kept data source the stack no longer lists, a push folder holding a file it does not write, a push folder with a comma in its path, and no gcx on the PATH, each before the stack\'s check', { skip: noScript }, async () => {
  // a kept uid gone, or listed with another type: nothing written
  for (const listing of [SEVERAL, { datasources: ONE.datasources.map(s => (s.type === 'prometheus' ? { ...s, type: 'loki' } : s)) }]) {
    const p = pusher({}, listing)
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith('probe runs Grafana 13.3.1\nprobe lists no prometheus data source with the uid kept for the Metrics menu: node scripts/grafana.mjs cloud learn probe picks again; nothing written\n'), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list'])
      assert.ok(!existsSync(join(p.dir, 'cache')))
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // a file of the person's in the push folder
  const stray = pusher()
  try {
    learned(stray)
    mkdirSync(stray.push, { recursive: true })
    writeFileSync(join(stray.push, 'old.json'), 'theirs\n')
    writeFileSync(join(stray.push, 'notes.txt'), 'theirs\n')
    const r = await atTerminal(stray, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`${stray.push} holds notes.txt, old.json, which cloud push does not write and would push: remove them, then run node scripts/grafana.mjs cloud push probe again; nothing pushed\n`), r.out)
    assert.deepEqual(verbsOf(stray.bin), ['contexts', 'view', 'health', 'list'])
    assert.deepEqual(readdirSync(stray.push).sort(), ['notes.txt', 'old.json'])
  } finally {
    rmSync(stray.dir, { recursive: true, force: true })
  }
  // a comma, a quote or a line break in the push folder's path, which gcx's -p reads as comma-separated values
  for (const odd of ['ca,che', 'ca"che', 'ca\nche', 'ca\rche']) {
    const comma = pusher()
    comma.env.SKYGGN_GRAFANA_CACHE = join(comma.dir, odd, 'grafana')
    try {
      const r = await atTerminal(comma, ['cloud', 'push'])
      assert.equal(r.code, 1, r.out)
      assert.equal(r.out, `the push folder ${plain(join(comma.dir, odd, 'push', 'probe'))} has a comma, a quote or a line break in its path, which gcx does not read as one path: name a context without one, or set SKYGGN_GRAFANA_CACHE to a folder without one; nothing written\n`, JSON.stringify(odd))
      assert.deepEqual(verbsOf(comma.bin), ['contexts'])
      assert.ok(!existsSync(join(comma.dir, odd)))
    } finally {
      rmSync(comma.dir, { recursive: true, force: true })
    }
  }
  const none = pusher()
  none.env.PATH = join(none.dir, 'empty')
  try {
    const r = await atTerminal(none, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, 'gcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing written\n')
    nothingWritten(none, 'no gcx')
  } finally {
    rmSync(none.dir, { recursive: true, force: true })
  }
})

test('cloud push gives gcx the folder as it was written, checked and shown: a file added, rewritten or removed while the question waits stops it, nothing pushed', { skip: noScript }, async () => {
  for (const [what, change] of [
    ['a file added', p => writeFileSync(join(p.push, 'zz-added.json'), '{}\n')],
    ['a file rewritten', p => writeFileSync(join(p.push, 'overview.json'), '{}\n')],
    ['a file removed', p => rmSync(join(p.push, 'start.json'))],
  ]) {
    const p = pusher()
    try {
      learned(p)
      const r = await atTerminal(p, ['cloud', 'push'], [[SURE, 'y\n', () => { change(p); return true }]])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`[y/N] y\n${p.push} changed after the check: run node scripts/grafana.mjs cloud push probe again; nothing pushed\n`), `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health', 'list', 'validate'], what)
      assert.deepEqual(readdirSync(p.tmp), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push refuses a push folder that is a link, a target file it cannot read naming the command that writes it again, a sign-in refused at the data sources, and a gcx gone before the check', { skip: noScript }, async () => {
  // a link where the push folder goes: nothing written where it points
  const link = pusher()
  const elsewhere = join(link.dir, 'elsewhere')
  try {
    learned(link)
    mkdirSync(elsewhere)
    mkdirSync(dirname(link.push), { recursive: true })
    symlinkSync(elsewhere, link.push)
    const r = await atTerminal(link, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`probe runs Grafana 13.3.1\n${link.push} is a link, not a folder: nothing pushed\n`), r.out)
    assert.deepEqual(readdirSync(elsewhere), [])
    assert.deepEqual(verbsOf(link.bin), ['contexts', 'view', 'health', 'list'])
  } finally {
    rmSync(link.dir, { recursive: true, force: true })
  }
  // valid: an older push folder of mode 755 is made 700
  const loose = pusher()
  try {
    learned(loose)
    mkdirSync(loose.push, { recursive: true, mode: 0o755 })
    chmodSync(loose.push, 0o755)
    const r = await atTerminal(loose, ['cloud', 'push'], [[SURE, 'n\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(modeOf(loose.push), '700')
  } finally {
    rmSync(loose.dir, { recursive: true, force: true })
  }
  const notJson = pusher()
  try {
    learned(notJson)
    writeFileSync(notJson.target, '{')
    const r = await atTerminal(notJson, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, `${notJson.target} is not JSON: node scripts/grafana.mjs cloud learn probe writes it again\n`)
    assert.deepEqual(verbsOf(notJson.bin), ['contexts'])
  } finally {
    rmSync(notJson.dir, { recursive: true, force: true })
  }
  const refused = pusher()
  try {
    writeFileSync(join(refused.bin, 'mode'), 'fail')
    const r = await atTerminal(refused, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('no target file for probe: asking it for its data sources, for the Metrics, Logs and Traces menus\nprobe refused gcx\'s sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing written\n'), r.out)
    assert.ok(noGcxWords(r.out), r.out)
    nothingWritten(refused, 'refused at the data sources')
  } finally {
    rmSync(refused.dir, { recursive: true, force: true })
  }
  const vanished = pusher({ list: { vanish: true } })
  try {
    learned(vanished)
    const r = await atTerminal(vanished, ['cloud', 'push'])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('asking probe to check the 5 files (gcx\'s validate)\ngcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing pushed\n'), r.out)
    assert.deepEqual(readdirSync(vanished.tmp), [])
  } finally {
    rmSync(vanished.dir, { recursive: true, force: true })
  }
})

// --- the stop that waits, runGcx run directly ---

test('runGcx\'s time limit stops gcx the same way', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'stubborn' } }, async ({ dir, bin }) => {
    const started = Date.now()
    const got = await runGcx(contextsArgs(), { cwd: dir, seconds: 1, interrupted: false })
    assert.equal(got.how, 'late')
    assert.equal(signalsOf(bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(bin)[0].pid), 'gcx is gone')
    assert.ok(Date.now() - started >= 1000 + STOP_WAITS.term + STOP_WAITS.kill - 200)
  })
})

test('runGcx waits long for a gcx signed in through the browser, with no SIGTERM, and says so', { timeout: 60000 }, async () => {
  await withFake({ contexts: { mode: 'refresh' } }, async ({ dir, bin }) => {
    const { got, ms } = await interrupted(bin, { cwd: dir, seconds: 30, interrupted: false, waits: BROWSER_WAITS })
    assert.equal(got.how, 'interrupted')
    // the fake writes its file 3 s after SIGINT, past the 2 s a stop gives a gcx signed in with a token
    assert.ok(existsSync(join(bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(bin), 'SIGINT\n')
    assert.ok(ms >= 2800 && ms < 10000, `${ms} ms`)
  })
})

test('a stop ends the rest of gcx\'s group once gcx has ended', { timeout: 30000 }, async () => {
  await withFake({ contexts: { mode: 'leader-child' } }, async ({ dir, bin }) => {
    const { got } = await interrupted(bin, { cwd: dir, seconds: 30, interrupted: false })
    assert.equal(got.how, 'interrupted')
    const children = readFileSync(join(bin, 'children'), 'utf8').trim().split('\n').map(Number)
    assert.equal(children.length, 1)
    assert.ok(await gone(children[0]), 'the child gcx left in its group is gone')
  })
})

// --- the guided sign-in, at a terminal ---

const stateOf = p => JSON.parse(readFileSync(join(p.bin, 'state.json'), 'utf8'))
const START = /start gcx's sign-in\? \[y\/N\] $/
// the steps of a sign-in with a token: the address, the yes, then gcx's own questions, the token
// typed at its unseen prompt; `cloud` is the pick at grafana.com's question (3 skips it)
const GUIDED = (typed = MADE_UP_TOKEN, cloud = '3') => [
  [ADDRESS, 'https://probe.grafana.net\n'],
  [START, 'y\n'],
  [/ {2}3\. Service account token\n/, '3\n'],
  [/Service account token: $/, `${typed}\r`],
  [/ {2}3\. Skip\n/, `${cloud}\n`],
]

// gcx's own words at its sign-in with a token, as the fake asks, with what the terminal echoes
const GCX_ASKS = [
  'Creating new context "probe"',
  'Authentication method',
  '  1. OAuth (browser)',
  '  2. OAuth (browser on another computer)',
  '  3. Service account token',
  '3',
  'Service account token: ',
  'Also log in to Grafana Cloud (grafana.com)?',
  '  1. OAuth (browser)',
  '  2. Paste a Cloud Access Policy token',
  '  3. Skip',
]

const SIGNED_VERBS = ['contexts', 'view', 'path', 'set', 'set', 'login', 'contexts', 'view']
const NO_STACK = 'gcx has no context with a stack: sign gcx in to yours as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing written'
// what the gate prints where it offers no sign-in
const noOffer = why => `cloud push starts gcx's sign-in only where gcx has nothing yet: ${why}\n${BY_HAND}\n${NO_STACK}\n`
const sends = (p, verb, sig) => () => {
  if (!readyFor(p.bin, verb)) return false
  process.kill(callsOf(p.bin).find(c => verbOf(c.argv) === verb).ppid, sig)
  return true
}

test('cloud push with gcx\'s empty default: the address unseen, the three lines and the yes, gcx\'s own sign-in with the terminal, then today\'s push', { skip: noScript, timeout: 60000 }, async () => {
  const p = signer()
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [...GUIDED(), [KEEP, 'y\n'], [SURE, 'yes\n']])
    assert.equal(r.code, 0, r.out)
    assert.equal(r.out, [
      ...OFFER,
      "start gcx's sign-in? [y/N] y",
      ...GCX_ASKS,
      '3',
      `Logged in to ${PROBE}`,
      'gcx is signed in to probe with a service account token',
      `gcx's only stack is probe, at ${PROBE}: asking it for its Grafana's version (gcx has 30 s for each answer)`,
      'probe runs Grafana 13.3.1',
      'no target file for probe: asking it for its data sources, for the Metrics, Logs and Traces menus',
      'Metrics (prometheus): Target Prometheus A (uid target-prom-a), the stack\'s default, the only one',
      'Logs (loki): Target Loki A (uid target-logs-a), the only one',
      'Traces (tempo): Target Tempo A (uid target-traces-a), the only one',
      `keep these for context probe in ${p.target}? [y/N] y`,
      `kept in ${p.target}, readable by you alone (mode 600)`,
      'by hand, cloud learn does this step: node scripts/grafana.mjs cloud learn probe',
      `wrote the 5 files to ${p.push}`,
      'asking probe to check the 5 files (gcx\'s validate)',
      `no errors; what goes to probe, at ${PROBE}:`,
      '  the folder skyggn, and in it skyggn-overview, skyggn-session, skyggn-start and skyggn-usage',
      '  each made, or put over the one with the same uid, an edit made there included; nothing is deleted',
      '  each Metrics, Logs and Traces menu on the source picked above',
      'by hand, the push is:',
      `  GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe resources push -p ${p.push} --omit-manager-fields`,
      'replace the folder skyggn and its 4 dashboards in probe, edits made there included? [y/N] yes',
      'pushing the 5 to probe',
      'pushed 5 of 5 to probe: one push serves every machine that sends to it',
      `open ${PROBE}/d/skyggn-overview`,
      '',
    ].join('\n'))
    const calls = callsOf(p.bin)
    assert.deepEqual(calls.map(c => verbOf(c.argv)), [...SIGNED_VERBS, 'health', 'list', 'validate', 'push'])
    assert.deepEqual(calls.slice(0, 8).map(c => c.argv), [contextsArgs(), viewArgs(), pathArgs(), ...SET_ARGS, loginArgs('probe', PROBE), contextsArgs(), viewArgs()])
    // the sign-in alone has the terminal, and TERM beside the allow-list
    for (const c of calls) {
      const login = verbOf(c.argv) === 'login'
      assert.deepEqual(c.tty, login ? [true, true, true] : [false, false, false], c.argv.join(' '))
      assert.deepEqual(c.env, login ? { ...ENV(p), TERM: 'xterm-256color' } : ENV(p), c.argv.join(' '))
    }
    // nothing echoed where the address was typed
    assert.ok(r.out.includes("(not shown as you type): \nhttps://probe.grafana.net, as gcx's context probe\n"), r.out)
    // the token reached gcx alone: in its file, never on the screen
    noSpelling(r.out, MADE_UP_TOKEN)
    const state = stateOf(p)
    assert.equal(state.stacks.probe.grafana.token, MADE_UP_TOKEN)
    assert.deepEqual([state.diagnostics, state.credentials, state.contexts.probe], [{ telemetry: 'disabled' }, { keychain: 'off' }, { stack: 'probe' }])
    assert.deepEqual(readdirSync(p.gcxDir), ['config.yaml'])
    assert.deepEqual(readdirSync(p.tmp), [])
    assert.ok(!r.out.includes('a hint line'), r.out)
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('the sign-in is not started without a typed yes: n, Enter, Ctrl-D and any other word write nothing and end 0; Ctrl-C ends 1, and so does a token pasted there', { skip: noScript, timeout: 120000 }, async () => {
  const PASTED = 'that looked like a token, and your terminal showed it as you pasted it: clear the screen; gcx asks for the token itself, after the yes; nothing written'
  for (const [typed, code] of [['n\n', 0], ['\n', 0], ['\u0004', 0], ['sure\n', 0], ['no\n', 0], ['\u0003', 1], [`${MADE_UP_TOKEN}\n`, 1], [`  paste ${MADE_UP_TOKEN.toUpperCase()}\n`, 1]]) {
    const p = signer()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, typed]])
      assert.equal(r.code, code, `${JSON.stringify(typed)}: ${r.out}`)
      assert.ok(r.out.endsWith('nothing written\n') && r.out.includes("start gcx's sign-in? [y/N] "), `${JSON.stringify(typed)}: ${r.out}`)
      assert.ok(!r.out.includes('Creating new context'), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'], JSON.stringify(typed))
      assert.deepEqual(stateOf(p), FRESH)
      nothingWritten(p, JSON.stringify(typed))
      // a token at the question: the terminal's echo showed it, and the line after says so without it
      if (/glsa_/i.test(typed)) assert.ok(r.out.endsWith(`[y/N] ${typed}${PASTED}\n`), r.out)
      else assert.ok(!r.out.includes(PASTED), r.out)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('Ctrl-C at the address, or more than one line pasted there, asks nothing more and writes nothing', { skip: noScript, timeout: 60000 }, async () => {
  for (const [typed, line] of [['\u0003', 'nothing written'], [`${PROBE}\nextra\n`, 'more than one line came: nothing written, and nothing of it was shown'], [`${PROBE}\n${MADE_UP_TOKEN}\n`, 'more than one line came: nothing written, and nothing of it was shown']]) {
    const p = signer()
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, typed]])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`(not shown as you type): \n${line}\n`), r.out)
      assert.ok(!r.out.includes('probe.grafana.net') && !r.out.includes('extra'), r.out)
      noSpelling(r.out, MADE_UP_TOKEN)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'])
      nothingWritten(p, line)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('each refused address is never shown, and nothing runs after it', { skip: noScript, timeout: 90000 }, async () => {
  const R2 = "that looks like a token, not your stack's address (not shown): gcx asks for the token itself, after the yes; nothing written"
  const R3 = "that is no Grafana Cloud stack's address, https://<stack>.grafana.net (not shown): for another address, sign gcx in by hand as docs/grafana.md says (Pushed with gcx); nothing written"
  for (const [typed, line, state] of [
    ['', 'no address given: nothing written'],
    [MADE_UP_TOKEN, R2],
    ['GLSA_MADEUP_upper_SPELLING', R2],
    ['http://probe.grafana.net', R3],
    ['https://probe.grafana.net:443', R3],
    [PROBE, 'gcx has a context probe already: sign gcx in by hand under another name as docs/grafana.md says (Pushed with gcx); nothing written', { ...FRESH, contexts: { default: {}, probe: {} } }],
  ]) {
    const p = signer({}, state)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${typed}\n`]])
      assert.equal(r.code, 1, r.out)
      assert.ok(r.out.endsWith(`(not shown as you type): \n${line}\n`), r.out)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'path'], typed)
      if (typed.startsWith('http')) for (const s of [typed, typed.toLowerCase(), typed.toUpperCase()]) assert.ok(!r.out.includes(s), r.out)
      else if (typed) noSpelling(r.out, typed)
      nothingWritten(p, typed)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('cloud push offers no sign-in on a gcx that holds something, or whose file it cannot check: today\'s line and the three lines by hand', { skip: noScript, timeout: 120000 }, async () => {
  const HELD = "gcx's config holds a stack, a Grafana Cloud entry, a context in use or a keychain choice other than off"
  const VIEW = 'gcx config view gave no answer cloud push could read'
  const MANY = 'gcx has more than one config file, or one outside your home folder'
  const LINK = "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder"
  const twoRows = p => JSON.stringify([{ path: join(p.gcxDir, 'config.yaml'), type: 'user' }, { path: '/etc/xdg/gcx/config.yaml', type: 'system' }])
  const file = (path, text = GCX_FIRST_FILE) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text, { mode: 0o600 }) }
  for (const [what, why, verbs, state, answers = {}, setup = () => {}] of [
    ['a stack entry with a token and no server', HELD, ['contexts', 'view'], { ...FRESH, contexts: { default: {}, probe: { stack: 'probe' } }, stacks: { probe: { grafana: { token: MADE_UP_TOKEN } } } }],
    ['a grafana.com entry', HELD, ['contexts', 'view'], { ...FRESH, cloud: { probe: { token: MADE_UP_TOKEN } } }],
    ['a context naming no stack there', HELD, ['contexts', 'view'], { ...FRESH, contexts: { default: { stack: 'gone' } } }],
    ['the keychain turned on', HELD, ['contexts', 'view'], { ...FRESH, credentials: { keychain: 'on' } }],
    ['gcx config view fails', VIEW, ['contexts', 'view'], FRESH, { view: { mode: 'fail', code: 1 } }],
    ['gcx config view is no JSON', VIEW, ['contexts', 'view'], FRESH, { view: { out: 'Error: not JSON\n' } }],
    ['gcx config path lists two rows', MANY, ['contexts', 'view', 'path'], FRESH, {}, p => writeFileSync(join(p.bin, 'answers.json'), JSON.stringify({ login: {}, path: { out: twoRows(p) } }))],
    ['gcx config path lists a system file', MANY, ['contexts', 'view', 'path'], FRESH, { path: { out: JSON.stringify([{ path: '/etc/xdg/gcx/config.yaml', type: 'system' }]) } }],
    ['gcx config path fails', MANY, ['contexts', 'view', 'path'], FRESH, { path: { mode: 'fail', code: 1 } }],
    ['gcx config path is no JSON', MANY, ['contexts', 'view', 'path'], FRESH, { path: { out: 'Error: not JSON\n' } }],
    ['a file in both of gcx\'s places', MANY, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.gcxDir, 'config.yaml')); file(join(p.env.XDG_CONFIG_HOME, 'gcx', 'config.yaml')) }],
    ['the user file a link', LINK, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.gcxDir, 'real.yaml')); symlinkSync(join(p.gcxDir, 'real.yaml'), join(p.gcxDir, 'config.yaml')) }],
    ['$HOME/.config a link', LINK, ['contexts', 'view', 'path'], FRESH, {}, p => { file(join(p.dir, 'elsewhere', 'gcx', 'config.yaml')); mkdirSync(p.env.HOME); symlinkSync(join(p.dir, 'elsewhere'), join(p.env.HOME, '.config')) }],
  ]) {
    const p = signer({}, state, answers)
    try {
      setup(p)
      const r = await atTerminal(p, ['cloud', 'push'])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.equal(r.out, noOffer(why), what)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      noSpelling(r.out, MADE_UP_TOKEN)
      nothingWritten(p, what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // this command's error output elsewhere: gcx's sign-in would write there, so none is offered
  const p = signer()
  const err = join(p.dir, 'err.txt')
  try {
    const r = await atTerminal(p, ['cloud', 'push'], [], c => `exec ${c} 2>${err}`)
    assert.equal(r.code, 1, r.out)
    assert.equal(r.out, `cloud push starts gcx's sign-in only where gcx has nothing yet: this command's error output is not the terminal, where gcx's sign-in writes\n${BY_HAND}\n`)
    assert.equal(readFileSync(err, 'utf8'), `${NO_STACK}\n`)
    assert.deepEqual(verbsOf(p.bin), ['contexts'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
  // valid: the same gcx with nothing in it is offered the sign-in
  const fresh = signer()
  try {
    const r = await atTerminal(fresh, ['cloud', 'push'], [[ADDRESS, '\u0003']])
    assert.ok(r.out.startsWith(`${OFFER[0]}\n${OFFER[1]}`), r.out)
  } finally {
    rmSync(fresh.dir, { recursive: true, force: true })
  }
})

test('cloud push stops when gcx cannot set a key, when its file becomes a link after the sets, and at a Ctrl-C during a set', { skip: noScript, timeout: 60000 }, async () => {
  const before = [[ADDRESS, `${PROBE}\n`], [START, 'y\n']]
  for (const [what, answers, more, line] of [
    ['a set that fails', { set: { mode: 'fail', code: 2 } }, [], 'gcx could not set diagnostics.telemetry (gcx exit 2): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed'],
    ['the file a link after the sets', { set: { link: true } }, [], "gcx's config file, or a folder above it in your home folder, is a link or no plain file or folder, after gcx config set: nothing pushed"],
    ['a Ctrl-C during a set', { set: { mode: 'slow-stop' } }, p => [[/y\n/, '\u0003', () => readyFor(p.bin, 'set')]], 'nothing pushed'],
  ]) {
    const p = signer({}, FRESH, answers)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [...before, ...(typeof more === 'function' ? more(p) : more)])
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${what}: ${r.out}`)
      assert.ok(!verbsOf(p.bin).includes('login'), what)
      assert.ok(noGcxWords(r.out), r.out)
      assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')), what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('exit 0 from gcx\'s sign-in is no proof: an abort, another address, or no sign-in in its file stops before the stack is asked', { skip: noScript, timeout: 60000 }, async () => {
  const check = 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check'
  for (const [mode, steps, line, verbs] of [
    ['abort', GUIDED().slice(0, 3), 'gcx saved no sign-in for probe (gcx exit 0): nothing pushed; run node scripts/grafana.mjs cloud push again to sign in', SIGNED_VERBS.slice(0, 7)],
    ['wrong-server', GUIDED(), `gcx's context probe is not at ${PROBE}: nothing pushed; ${check} says where it is`, SIGNED_VERBS.slice(0, 7)],
    ['none', GUIDED(), `gcx's context probe holds no token and no browser sign-in: nothing pushed; ${check} says why`, SIGNED_VERBS],
  ]) {
    const p = signer({ mode })
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, 1, `${mode}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${mode}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, mode)
      noSpelling(r.out, MADE_UP_TOKEN)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a failed sign-in shows gcx\'s own words, and only that call\'s', { skip: noScript, timeout: 30000 }, async () => {
  const p = signer({ mode: 'fail' })
  try {
    const r = await atTerminal(p, ['cloud', 'push'], GUIDED().slice(0, 2))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('[y/N] y\nError: authentication failed (made up)\ngcx did not sign in to probe (gcx exit 3): nothing pushed; what gcx printed above says why\n'), r.out)
    assert.equal(r.out.split('a hint line').length, 1, r.out)
    noSpelling(r.out, MADE_UP_TOKEN)
    assert.deepEqual(verbsOf(p.bin), SIGNED_VERBS.slice(0, 6))
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a browser sign-in is said plainly and asked about, and so is a grafana.com sign-in kept beside a token', { skip: noScript, timeout: 120000 }, async () => {
  const BROWSER_SAID = 'gcx is signed in to probe through your browser: gcx now acts as you there, with your own role, and keeps that sign-in in its file'
  const GO = /go on with the browser sign-in\? \[y\/N\] $/
  const browserSteps = [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/Verification code: MADE-UP-CODE\n/, '\n']]
  // a yes goes on to today's push, to its end
  const yes = signer({ mode: 'browser' })
  try {
    const r = await atTerminal(yes, ['cloud', 'push'], [...browserSteps, [GO, 'y\n'], [KEEP, 'y\n'], [SURE, 'y\n']])
    assert.equal(r.code, 0, r.out)
    assert.ok(r.out.includes(`\nLogged in to ${PROBE}\n${BROWSER_SAID}\ngo on with the browser sign-in? [y/N] y\ngcx's only stack is probe, at ${PROBE}: asking`), r.out)
    assert.ok(r.out.endsWith(`open ${PROBE}/d/skyggn-overview\n`), r.out)
    assert.deepEqual(verbsOf(yes.bin), [...SIGNED_VERBS, 'health', 'list', 'validate', 'push'])
  } finally {
    rmSync(yes.dir, { recursive: true, force: true })
  }
  for (const [what, login, steps, code, end, verbs] of [
    ['a no', { mode: 'browser' }, [...browserSteps, [GO, 'n\n']], 0, `${BROWSER_SAID}\ngo on with the browser sign-in? [y/N] n\nnothing pushed: gcx keeps the browser sign-in for probe, and a later cloud push takes it as gcx's only stack; docs/grafana.md says how to sign in with a service account's token instead (Pushed with gcx)\n`, SIGNED_VERBS],
    ['Ctrl-C at the question', { mode: 'browser' }, [...browserSteps, [GO, '\u0003']], 1, '\nnothing pushed\n', SIGNED_VERBS],
    ['a sign-in through an address not Grafana Cloud\'s', { mode: 'browser', proxy: 'http://127.0.0.1:1' }, browserSteps, 1, `\ngcx's browser sign-in for probe goes through an address that is not Grafana Cloud's: nothing pushed; GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says which\n`, SIGNED_VERBS],
    ['grafana.com through the browser, and a no', {}, [...GUIDED(MADE_UP_TOKEN, '1'), [/kept\? \[y\/N\] $/, 'n\n']], 0, "gcx is signed in to probe with a service account token\ngcx is also signed in to grafana.com for probe through your browser: gcx acts as you there, with your own role, and keeps that sign-in in its file\ngo on with that grafana.com sign-in kept? [y/N] n\nnothing pushed: gcx keeps the grafana.com sign-in for probe, and a later cloud push takes probe as gcx's only stack; docs/grafana.md says how to sign in with Skip at grafana.com instead (Pushed with gcx)\n", SIGNED_VERBS],
    ['a Cloud access policy token, and a yes', {}, [...GUIDED(MADE_UP_TOKEN, '2'), [/Grafana Cloud API token: $/, 'glc_spec_MADEUP_cap\r'], [/kept\? \[y\/N\] $/, 'y\n'], [KEEP, 'n\n']], 0, 'gcx is signed in to probe with a service account token\ngcx also keeps a Cloud access policy token for probe in its file\ngo on with that grafana.com sign-in kept? [y/N] y\n', [...SIGNED_VERBS, 'health', 'list']],
  ]) {
    const p = signer(login)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, code, `${what}: ${r.out}`)
      if (what.endsWith('a yes')) {
        assert.ok(r.out.includes(end), `${what}: ${r.out}`)
        assert.ok(r.out.endsWith('nothing kept: nothing pushed\n'), `${what}: ${r.out}`)
        noSpelling(r.out, 'glc_spec_MADEUP_cap')
      } else assert.ok(r.out.endsWith(end), `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      noSpelling(r.out, MADE_UP_TOKEN)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('after a guided sign-in, a later stop says nothing pushed, since gcx\'s file was written', { skip: noScript, timeout: 30000 }, async () => {
  const p = signer({}, FRESH, { health: { mode: 'fail', code: 3 } })
  try {
    const r = await atTerminal(p, ['cloud', 'push'], GUIDED())
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`asking it for its Grafana's version (gcx has 30 s for each answer)\nprobe refused gcx's sign-in (gcx exit 3): GCX_NO_UPDATE_NOTIFIER=1 gcx --context=probe config check says why; nothing pushed\n`), r.out)
    assert.deepEqual(verbsOf(p.bin), [...SIGNED_VERBS, 'health'])
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('a gcx gone before its sign-in, or one that cannot list its contexts or show its view after it, stops before the stack is asked: nothing pushed', { skip: noScript, timeout: 60000 }, async () => {
  for (const [what, answers, steps, line, verbs] of [
    ['gcx gone after its second key', { set: { vanish: true, from: 2 } }, GUIDED().slice(0, 2), 'gcx is not on the PATH: install it as docs/grafana.md says (The dashboards in Grafana Cloud), then run this again; nothing pushed', SIGNED_VERBS.slice(0, 5)],
    ['its contexts failing after the sign-in', { contexts: { from: 2, mode: 'fail', code: 1 } }, GUIDED(), 'gcx did not list its contexts (exit 1): GCX_NO_UPDATE_NOTIFIER=1 gcx config check says why; nothing pushed', SIGNED_VERBS.slice(0, 7)],
    ['its view failing after the sign-in', { view: { from: 2, mode: 'fail', code: 1 } }, GUIDED(), 'gcx config view gave no answer cloud push could read: nothing pushed', SIGNED_VERBS],
  ]) {
    const p = signer({}, FRESH, answers)
    try {
      const r = await atTerminal(p, ['cloud', 'push'], steps)
      assert.equal(r.code, 1, `${what}: ${r.out}`)
      assert.ok(r.out.endsWith(`\n${line}\n`), `${what}: ${r.out}`)
      assert.equal(r.out.split(line).length, 2, `${what}: ${r.out}`)
      assert.deepEqual(verbsOf(p.bin), verbs, what)
      assert.ok(noGcxWords(r.out), `${what}: ${r.out}`)
      assert.ok(!existsSync(join(p.dir, 'cfg')) && !existsSync(join(p.dir, 'cache')), what)
      assert.deepEqual(readdirSync(p.tmp), [], what)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a SIGTERM while the gate reads gcx\'s view: gcx asked to end and waited for, then exit 143 with the run\'s line alone, once', { skip: noScript, timeout: 60000 }, async () => {
  for (let i = 0; i < 3; i++) {
    const p = signer({}, FRESH, { view: { mode: 'slow-stop' } })
    try {
      // the shell says start, then runs the command in its place
      const r = await atTerminal(p, ['cloud', 'push'], [[/^start\n/, '', sends(p, 'view', 'SIGTERM')]], c => `echo start; exec ${c}`)
      assert.equal(r.code, 143, `${i}: ${r.out}`)
      // neither the gate's reason nor the lines by hand: the flow's own end prints nothing once the run is ending
      assert.equal(r.out, 'start\nnothing written\n', `${i}: ${r.out}`)
      assert.equal(signalsOf(p.bin), 'SIGINT\n', i)
      assert.ok(existsSync(join(p.bin, 'stopped')), `${i}: gcx ended by itself`)
      assert.deepEqual(verbsOf(p.bin), ['contexts', 'view'], i)
      assert.deepEqual(readdirSync(p.tmp), [], i)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
})

test('a stop during gcx\'s sign-in waits for gcx, and names a temporary file it left', { skip: noScript, timeout: 180000 }, async () => {
  const SIGNIN_STOPPED = 'stopped while gcx signed in: nothing pushed; run node scripts/grafana.mjs cloud push again'
  const typedAt = p => [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '\u0003', () => readyFor(p.bin, 'login')]]
  // a Ctrl-C while gcx waits: gcx asked to end, and its end waited for
  const slow = signer({ mode: 'slow-stop' })
  try {
    const r = await atTerminal(slow, ['cloud', 'push'], typedAt(slow))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`\n${SIGNIN_STOPPED}\n`), r.out)
    assert.ok(existsSync(join(slow.bin, 'stopped')), 'gcx ended by itself')
    assert.equal(signalsOf(slow.bin), 'SIGINT\n')
    assert.deepEqual(verbsOf(slow.bin), SIGNED_VERBS.slice(0, 6))
  } finally {
    rmSync(slow.dir, { recursive: true, force: true })
  }
  // a gcx that does not end: SIGTERM, then SIGKILL, and the temporary copy it left named, never deleted
  const stubborn = signer({ mode: 'stubborn-tmp' })
  try {
    const r = await atTerminal(stubborn, ['cloud', 'push'], typedAt(stubborn))
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith(`\ngcx left config.yaml-123456.tmp in ${stubborn.gcxDir}, which may hold a token: delete it\n${SIGNIN_STOPPED}\n`), r.out)
    assert.equal(signalsOf(stubborn.bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(stubborn.bin).at(-1).pid), 'gcx is gone')
    assert.deepEqual(readdirSync(stubborn.gcxDir).sort(), ['config.yaml', 'config.yaml-123456.tmp'])
  } finally {
    rmSync(stubborn.dir, { recursive: true, force: true })
  }
  // a sign-in past its limit: ten times gcx's seconds
  const late = signer({ mode: 'hang' }, FRESH, {}, '1')
  try {
    const r = await atTerminal(late, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n']], undefined, 40000)
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith("\ngcx's sign-in did not end in 10 s and was stopped: nothing pushed; run node scripts/grafana.mjs cloud push again (SKYGGN_GRAFANA_GCX_SECONDS gives it ten times its value)\n"), r.out)
    assert.ok(r.ms < 15000, `${r.ms} ms`)
    assert.deepEqual(fakesRunning(late.bin), [])
  } finally {
    rmSync(late.dir, { recursive: true, force: true })
  }
  // SIGTERM to the command while gcx signs in, five times: gcx asked to end first, then exit 143
  // with the line printed once
  for (let i = 0; i < 5; i++) {
    const p = signer({ mode: 'slow-stop' })
    try {
      const r = await atTerminal(p, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '', sends(p, 'login', 'SIGTERM')]])
      assert.equal(r.code, 143, `${i}: ${r.out}`)
      assert.ok(r.out.endsWith(`[y/N] y\n${SIGNIN_STOPPED}\n`), `${i}: ${r.out}`)
      assert.equal(r.out.split(SIGNIN_STOPPED).length, 2, `${i}: ${r.out}`)
      assert.ok(signalsOf(p.bin).startsWith('SIGINT\n'), i)
      assert.ok(existsSync(join(p.bin, 'stopped')), `${i}: gcx ended by itself`)
      assert.ok(await gone(callsOf(p.bin).at(-1).pid), `${i}: gcx is gone`)
      assert.deepEqual(readdirSync(p.tmp), [], i)
    } finally {
      rmSync(p.dir, { recursive: true, force: true })
    }
  }
  // SIGTERM to a gcx that leaves its temporary copy: the run's end names it, once, and the flow
  // prints nothing of its own once the run is ending
  const left = signer({ mode: 'stubborn-tmp' })
  try {
    const r = await atTerminal(left, ['cloud', 'push'], [[ADDRESS, `${PROBE}\n`], [START, 'y\n'], [/y\n/, '', sends(left, 'login', 'SIGTERM')]])
    assert.equal(r.code, 143, r.out)
    assert.ok(r.out.endsWith(`[y/N] y\ngcx left config.yaml-123456.tmp in ${left.gcxDir}, which may hold a token: delete it\n${SIGNIN_STOPPED}\n`), r.out)
    assert.equal(r.out.split('gcx left ').length, 2, r.out)
    assert.equal(signalsOf(left.bin), 'SIGINT\nSIGTERM\n')
  } finally {
    rmSync(left.dir, { recursive: true, force: true })
  }
})

test('a stop during any gcx call of cloud push waits for gcx, a while longer for a stack signed in through the browser', { skip: noScript, timeout: 90000 }, async () => {
  // a Ctrl-C while the stack is asked for its health
  const health = pusher({ health: { mode: 'slow-stop' } })
  try {
    const r = await atTerminal(health, ['cloud', 'push'], [[/for each answer\)\n/, '\u0003', () => readyFor(health.bin, 'health')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('nothing written\n'), r.out)
    assert.ok(existsSync(join(health.bin, 'stopped')), 'gcx ended by itself')
    assert.equal(signalsOf(health.bin), 'SIGINT\n')
    nothingWritten(health, 'health')
  } finally {
    rmSync(health.dir, { recursive: true, force: true })
  }
  // SIGTERM while gcx pushes, and a gcx that does not end
  const push = pusher({ push: { mode: 'stubborn' } }, ONE, '60')
  try {
    learned(push)
    const r = await atTerminal(push, ['cloud', 'push'], [[SURE, 'y\n'], [/pushing the 5 to probe\n/, '', sends(push, 'push', 'SIGTERM')]])
    assert.equal(r.code, 143, r.out)
    assert.ok(r.out.endsWith('pushing the 5 to probe\nstopped while gcx pushed: some of the 5 may be in probe; run node scripts/grafana.mjs cloud push probe again to push all 5\n'), r.out)
    assert.equal(signalsOf(push.bin), 'SIGINT\nSIGTERM\n')
    assert.ok(await gone(callsOf(push.bin).at(-1).pid), 'gcx is gone')
    assert.deepEqual(readdirSync(push.tmp), [])
  } finally {
    rmSync(push.dir, { recursive: true, force: true })
  }
  // a stack signed in through the browser by hand: the stop says it waits, and gcx keeps its write
  const view = { contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' } } } }
  const browser = pusher({ view: { out: JSON.stringify(view) }, health: { mode: 'refresh' } })
  try {
    const r = await atTerminal(browser, ['cloud', 'push'], [[/for each answer\)\n/, '\u0003', () => readyFor(browser.bin, 'health')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('\nwaiting up to 35 s for gcx to end, so it keeps its sign-in\nnothing written\n'), r.out)
    assert.ok(existsSync(join(browser.bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(browser.bin), 'SIGINT\n')
  } finally {
    rmSync(browser.dir, { recursive: true, force: true })
  }
})

// gcx's view of a stack signed in through the browser, by hand
const BROWSER_VIEW = { contexts: { probe: { stack: 'probe' } }, stacks: { probe: { grafana: { server: STACK, 'auth-method': 'oauth', 'oauth-token': '**REDACTED**', 'proxy-endpoint': 'https://made-up-assistant.grafana.net' } } } }

test('the terminal closed while gcx asks a stack signed in through the browser: the long stop still ends gcx, and the run\'s folder is removed', { skip: noScript, timeout: 90000 }, async () => {
  const p = pusher({ view: { out: JSON.stringify(BROWSER_VIEW) }, health: { mode: 'stubborn' } })
  let health
  try {
    const command = `exec ${[process.execPath, CLI, 'cloud', 'push'].map(a => `'${a}'`).join(' ')}`
    const term = spawn(SCRIPT, ['-qec', command, '/dev/null'], { cwd: p.repo, env: p.env })
    term.stdout.resume()
    await until(() => readyFor(p.bin, 'health'), 20000)
    health = callsOf(p.bin).find(c => verbOf(c.argv) === 'health')
    assert.ok(health, 'gcx was asked for the stack\'s health')
    // the terminal gone: the command gets SIGHUP, and every write to the terminal fails
    term.kill('SIGKILL')
    await until(() => !alive(health.ppid), BROWSER_WAITS.kill + 8000)
    assert.ok(await gone(health.ppid), 'the command ended')
    assert.ok(await gone(health.pid), 'gcx was made to end')
    // the browser's stop: SIGINT, then SIGKILL alone
    assert.equal(signalsOf(p.bin), 'SIGINT\n')
    assert.deepEqual(readdirSync(p.tmp), [], "the run's folder removed")
    assert.deepEqual(verbsOf(p.bin), ['contexts', 'view', 'health'])
  } finally {
    for (const pid of health ? [health.pid, health.ppid] : []) try { process.kill(pid, 'SIGKILL') } catch {}
    rmSync(p.dir, { recursive: true, force: true })
  }
})

test('cloud learn reads gcx\'s view first, and waits long for a stack signed in through the browser, with no SIGTERM, and says so', { skip: noScript, timeout: 60000 }, async () => {
  const p = person('refresh')
  writeFileSync(join(p.bin, 'answers.json'), JSON.stringify({ view: { out: JSON.stringify(BROWSER_VIEW) } }))
  try {
    const r = await atTerminal(p, ['cloud', 'learn', 'probe'], [[/to answer\)\n/, '\u0003', () => readyFor(p.bin, 'list')]])
    assert.equal(r.code, 1, r.out)
    assert.ok(r.out.endsWith('\nwaiting up to 35 s for gcx to end, so it keeps its sign-in\nnothing written\n'), r.out)
    // the fake writes its file 3 s after SIGINT, past the 2 s a stop gives a gcx signed in with a token
    assert.ok(existsSync(join(p.bin, 'stopped')), 'gcx kept its sign-in')
    assert.equal(signalsOf(p.bin), 'SIGINT\n')
    assert.deepEqual(callsOf(p.bin).map(c => c.argv), [viewArgs(), gcxArgs('probe')])
    nothingWritten(p, 'learn')
  } finally {
    rmSync(p.dir, { recursive: true, force: true })
  }
})
