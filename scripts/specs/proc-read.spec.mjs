// What the dev checks read of running processes (scripts/lib/proc-read.mjs): the judges of one text,
// what each system's tools print read from recorded text (a Mac's ps rows, as the try's machine printed
// them), each reader with an injected `io`, then both readers on live processes of this spec's own. On
// Linux the macOS reader runs Linux's /bin/ps, which takes the same columns: no such run is proof of macOS.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { LSOF, begins, cmdlineText, commandArgs, environmentArgs, environmentOf, environText, hasArg, lsofFiles, lsofSocket, procReader, procSockets, psCommands, psTable, readerName, socketArgs, standIns, stateArgs, statOf, TABLE_ARGS } from '../lib/proc-read.mjs'
import { groupsLeft } from '../lib/native-check.mjs'
import { strays } from '../lib/grafana-alloy-check.mjs'

const pause = ms => new Promise(done => setTimeout(done, ms))

test('a command is one text: it begins with a program and a blank or ends, and a flag stands before a blank or the end, never as its first word', () => {
  const text = '/Users/x/a cache/alloy-1.22.0/alloy-darwin-arm64 run /Users/x/data/conf/local.alloy --disable-reporting --server.http.listen-addr=127.0.0.1:12345'
  for (const [words, yes] of [
    ['/Users/x/a cache/alloy-1.22.0/alloy-darwin-arm64', true],
    ['/Users/x/a cache/alloy-1.22.0/alloy-darwin-arm64 run /Users/x/data/conf/local.alloy', true],
    ['/Users/x/a cache/alloy-1.22.0/alloy-darwin', false],
    // a path a blank cuts short reads as a program too: one text cannot tell, so the judge is asked with a whole path
    ['/Users/x/a', true],
    [text, true],
    ['', false],
  ]) assert.equal(begins(text, words), yes, words)
  assert.equal(begins(undefined, '/x'), false)
  for (const [flag, yes] of [
    ['--disable-reporting', true],
    ['--server.http.listen-addr=127.0.0.1:12345', true],
    ['--server.http.listen-addr=127.0.0.1:1234', false],
    ['--disable', false],
    ['run', true],
    ['cache/alloy-1.22.0/alloy-darwin-arm64', true],
    ['/Users/x/a', false],
  ]) assert.equal(hasArg(text, flag), yes, flag)
  // /proc's arguments, joined with blanks, a blank inside one kept
  assert.equal(cmdlineText('/a b/c\0-c\0sleep 30; true\0'), '/a b/c -c sleep 30; true')
  assert.equal(cmdlineText(''), '')
})

test('a Mac\'s ps table is read row by row: flags dropped from the state, the start padded as printed, a row it cannot read named', () => {
  // rows in the form the try's machine printed, its unreaped row among them
  const text = [
    '    1 Ss       1 Wed Dec 16 19:43:44 2026   ',
    ' 1476 S<s   1476 Wed Dec 16 19:44:48 2026',
    ' 1633 Z<    1630 Wed Dec 16 19:45:01 2026',
    '  812 R+     812 Sun Dec  6 09:05:01 2026',
    '',
  ].join('\n')
  assert.deepEqual(psTable(text), {
    rows: [
      { pid: 1, state: 'S', pgrp: 1, start: 'Wed Dec 16 19:43:44 2026' },
      { pid: 1476, state: 'S', pgrp: 1476, start: 'Wed Dec 16 19:44:48 2026' },
      { pid: 1633, state: 'Z', pgrp: 1630, start: 'Wed Dec 16 19:45:01 2026' },
      { pid: 812, state: 'R', pgrp: 812, start: 'Sun Dec  6 09:05:01 2026' },
    ],
    unread: [],
  })
  assert.deepEqual(groupsLeft(psTable(text).rows, [1630]), [])
  assert.deepEqual(psTable('  77 S\t77 Wed Dec 16 19:43:44 2026\nnot a row\n').unread, ['  77 S\t77 Wed Dec 16 19:43:44 2026', 'not a row'])
  assert.deepEqual(psCommands(' 1478 /Users/x/a cache/loki-3.7.10/loki-darwin-arm64 -config.file=/Users/x/loki.yaml\n 1633 <defunct>\n'), {
    rows: [{ pid: 1478, command: '/Users/x/a cache/loki-3.7.10/loki-darwin-arm64 -config.file=/Users/x/loki.yaml' }, { pid: 1633, command: '<defunct>' }],
    unread: [],
  })
  assert.deepEqual(TABLE_ARGS, ['-A', '-ww', '-o', 'pid=', '-o', 'stat=', '-o', 'pgid=', '-o', 'lstart='])
  assert.deepEqual(commandArgs(5), ['-ww', '-o', 'command=', '-p', '5'])
  assert.deepEqual(stateArgs(5), ['-o', 'stat=', '-p', '5'])
  // /proc's stat: the fields after the last ')'
  assert.deepEqual(statOf('4242 (a (b) c) S 1 4240 4240 0 -1 4194560 1 0 0 0 0 0 0 0 20 0 1 0 98765 1 1'), { pid: 4242, state: 'S', pgrp: 4240, start: '98765' })
  assert.equal(statOf('4242 (cut) S 1'), null)
  assert.equal(statOf('no bracket'), null)
})

test('the reader is macOS\'s on a Mac, and on Linux only where SKYGGN_CHECK_READERS is macos', () => {
  assert.equal(readerName('darwin', {}), 'macos')
  assert.equal(readerName('linux', {}), 'linux')
  assert.equal(readerName('linux', { SKYGGN_CHECK_READERS: 'macos' }), 'macos')
  assert.equal(readerName('linux', { SKYGGN_CHECK_READERS: 'linux' }), 'linux')
  assert.equal(procReader({ platform: 'darwin', env: {} }).system, 'macos')
  assert.equal(procReader({ platform: 'linux', env: {} }).system, 'linux')
  // stand-ins for a Mac's ps and lsof, by the variables that name them: on Linux with the Mac's readers alone
  const named = { SKYGGN_CHECK_READERS: 'macos', SKYGGN_CHECK_PS: '/x/ps', SKYGGN_CHECK_LSOF: '/x/lsof' }
  assert.deepEqual(Object.keys(standIns('linux', named)), ['ps', 'lsof'])
  assert.deepEqual(standIns('darwin', named), {})
  assert.deepEqual(standIns('linux', { ...named, SKYGGN_CHECK_READERS: 'linux' }), {})
  assert.deepEqual(Object.keys(standIns('linux', { SKYGGN_CHECK_READERS: 'macos', SKYGGN_CHECK_LSOF: '/x/lsof' })), ['lsof'])
  assert.equal(standIns('linux', named).ps(['-p', '1']).error?.code, 'ENOENT')
  assert.equal(LSOF, '/usr/sbin/lsof')
  assert.deepEqual(socketArgs(5), ['-nP', '-a', '-p', '5', '-i', '-Ts', '-F', 'pftPnT'])
  assert.deepEqual(environmentArgs(5), ['-Eww', '-o', 'command=', '-p', '5'])
})

test('an environment is read by the names asked: ps -E\'s blanks before each NAME=, /proc\'s NULs', () => {
  assert.deepEqual(environmentOf('PATH=/usr/bin:/bin SKYGGN_GRAFANA_BIND=127.0.0.1 Q=/T/a b/queue-1 EMPTY= _X=y=z'), { PATH: '/usr/bin:/bin', SKYGGN_GRAFANA_BIND: '127.0.0.1', Q: '/T/a b/queue-1', EMPTY: '', _X: 'y=z' })
  assert.deepEqual(environmentOf(''), {})
  assert.deepEqual(environText('A=1\0B=x=y\0junk\0\0'), { A: '1', B: 'x=y' })
})

test('a Mac\'s environment is what ps -E prints after what ps prints; two equal texts are no environment, never an empty one', () => {
  const command = '/T/a cache/alloy-1.22.0/alloy-darwin-arm64 run /T/data/conf-alloy/local.alloy'
  const mac = (plain, whole, error) => procReader({ platform: 'darwin', env: {}, self: 1, io: {
    kill: () => 'ok',
    ps: args => (error ? { error: Object.assign(new Error(error), { code: error }) } : { status: 0, stdout: args[0] === '-Eww' ? whole : plain }),
  } }).environment(5)
  assert.deepEqual(mac(`${command}\n`, `${command} SKYGGN_GRAFANA_BIND=127.0.0.1 TOKEN_FILE=/T/remote token\n`), { text: 'SKYGGN_GRAFANA_BIND=127.0.0.1 TOKEN_FILE=/T/remote token', vars: { SKYGGN_GRAFANA_BIND: '127.0.0.1', TOKEN_FILE: '/T/remote token' }, why: '' })
  assert.deepEqual(mac(`${command}\n`, `${command}\n`), { text: '', vars: {}, why: 'macOS shows no environment for this program' })
  assert.equal(mac('', '').why, 'ps printed no command of pid 5')
  assert.equal(mac(`${command}\n`, '/other run x A=1\n').why, 'ps -E printed another command of pid 5 than ps did')
  assert.equal(mac('', '', 'EPERM').why, 'ps cannot run (EPERM)')
})

test('a Mac\'s sockets are lsof\'s field form of the pid: p f t P n and the ST= line, `*` every interface, IPv6 in brackets; nothing printed proves nothing', () => {
  const text = ['p42', 'calloy', 'f9', 'tIPv4', 'PTCP', 'n127.0.0.1:13318', 'TST=LISTEN', 'TQR=0', 'TQS=0',
    'f10', 'tIPv6', 'PTCP', 'n[::1]:40000->[::1]:13318', 'TST=ESTABLISHED', 'TQR=0',
    'f11', 'tIPv4', 'PUDP', 'n*:5353',
    'f12', 'tIPv6', 'PTCP', 'n*:13319', 'TST=LISTEN',
    'f13', 'tIPv6', 'PTCP', 'n[::ffff:127.0.0.1]:13320->[::ffff:10.1.2.3]:443', 'TST=ESTABLISHED', ''].join('\n')
  const files = lsofFiles(text)
  assert.deepEqual(files[0], { pid: 42, f: '9', t: 'IPv4', P: 'TCP', n: '127.0.0.1:13318', state: 'LISTEN' })
  assert.deepEqual(files.map(lsofSocket), [
    { proto: 'tcp', near: { host: '127.0.0.1', port: 13318 }, listening: true },
    { proto: 'tcp', near: { host: '::1', port: 40000 }, far: { host: '::1', port: 13318 }, listening: false },
    { proto: 'udp', near: { host: '*', port: 5353 }, listening: false },
    { proto: 'tcp', near: { host: '*', port: 13319 }, listening: true },
    { proto: 'tcp', near: { host: '127.0.0.1', port: 13320 }, far: { host: '10.1.2.3', port: 443 }, listening: false },
  ])
  const mac = r => procReader({ platform: 'darwin', env: {}, self: 1, io: { lsof: args => (assert.deepEqual(args, socketArgs(42)), r) } }).sockets(42)
  assert.deepEqual(mac({ status: 0, stdout: text }).sockets.length, 5)
  // judged by its rows, never its status: lsof ends 1 where it found nothing
  assert.deepEqual(mac({ status: 1, stdout: '' }), { sockets: [], why: 'lsof printed no socket of pid 42' })
  assert.deepEqual(mac({ status: 0, stdout: 'p43\nf3\nPTCP\nn*:1\n' }), { sockets: [], why: 'lsof printed no socket of pid 42' })
  assert.deepEqual(mac({ error: Object.assign(new Error('ENOENT'), { code: 'ENOENT' }) }), { sockets: [], why: 'lsof cannot run (ENOENT)' })
  assert.deepEqual(mac({ signal: 'SIGTERM', stdout: '' }), { sockets: [], why: 'lsof was stopped by SIGTERM' })
})

// An io where ps answers by its arguments' first word, kill as `kills` says, and nothing is resolved.
const macIo = ({ table = '', commands = '', command = '', state = '', kills = 'ok', error } = {}) => ({
  kill: () => kills,
  realpath: () => { throw new Error('no path is resolved on a Mac') },
  read: () => { throw new Error('a Mac has no /proc') },
  readdir: () => { throw new Error('a Mac has no /proc') },
  ps: args => (error ? { error: Object.assign(new Error(error), { code: error }) }
    : { status: 0, stdout: args[0] === '-A' ? (args.includes('lstart=') ? table : commands) : args.includes('command=') ? command : state }),
})

test('on a Mac each read is ps\'s: a scan trusted only when it lists this process, a zombie no longer runs, and no path is resolved', () => {
  const self = 900
  const mac = io => procReader({ platform: 'darwin', env: {}, io, self })
  const table = ' 900 S+   900 Wed Dec 16 19:44:48 2026\n 1633 Z<  1630 Wed Dec 16 19:45:01 2026\n'
  assert.deepEqual(mac(macIo({ table })).table(), { rows: [{ pid: 900, state: 'S', pgrp: 900, start: 'Wed Dec 16 19:44:48 2026' }, { pid: 1633, state: 'Z', pgrp: 1630, start: 'Wed Dec 16 19:45:01 2026' }], why: '' })
  assert.match(mac(macIo({ table: ' 1633 Z<  1630 Wed Dec 16 19:45:01 2026\n' })).table().why, /^the read did not list this process \(pid 900\)/)
  assert.match(mac(macIo({ table: '' })).table().why, /did not list this process/)
  assert.match(mac(macIo({ table: `${table}garbage\n` })).table().why, /^ps printed a row that cannot be read: garbage$/)
  assert.deepEqual(mac(macIo({ error: 'EPERM' })).table(), { rows: [], why: 'ps cannot run (EPERM)' })
  // whether it runs and is no zombie
  for (const [io, yes, why] of [
    [macIo({ state: 'S<s\n' }), true, 'alive, with flags'],
    [macIo({ state: 'Z<\n' }), false, 'a zombie, with a flag'],
    [macIo({ state: '' }), false, 'gone between kill and ps'],
    [macIo({ kills: 'ESRCH', state: 'S\n' }), false, 'no such process'],
    [macIo({ kills: 'EPERM', state: 'S\n' }), true, 'another user\'s'],
    [macIo({ error: 'EPERM' }), true, 'ps cannot run: it may still run'],
  ]) assert.equal(mac(io).alive(1476), yes, why)
  // its program and arguments: one text, judged as it begins, the path as handed
  const command = '/var/folders/x/T/a cache/alloy-1.22.0/alloy-darwin-arm64 run /var/folders/x/T/data/conf/local.alloy --disable-reporting\n'
  const r = mac(macIo({ command }))
  assert.equal(r.command(5), command.trim())
  assert.equal(r.program(5), command.trim())
  assert.equal(r.runs(5, '/var/folders/x/T/a cache/alloy-1.22.0/alloy-darwin-arm64'), true)
  assert.equal(r.runs(5, '/private/var/folders/x/T/a cache/alloy-1.22.0/alloy-darwin-arm64'), false)
  assert.equal(mac(macIo({ error: 'EPERM' })).command(5), '')
  // the programs of a cache whose command line names a folder
  const commands = ` 900 node check.mjs\n 1476 /T/a cache/prometheus-3.16.0/prometheus --storage.tsdb.path=/T/work/data/prometheus\n 1480 /T/a cache/tempo-3.1.1/tempo -config.file=/T/other/tempo.yaml\n 1490 /T/a cachet/x /T/work\n`
  assert.deepEqual(mac(macIo({ commands })).programsIn('/T/a cache/', '/T/work'), { found: [{ pid: 1476, program: '/T/a cache/prometheus-3.16.0/prometheus --storage.tsdb.path=/T/work/data/prometheus' }], why: '' })
  assert.match(mac(macIo({ commands: commands.split('\n').slice(1).join('\n') })).programsIn('/T/a cache', '/T/work').why, /did not list this process/)
  assert.deepEqual(mac(macIo({ error: 'EPERM' })).programsIn('/T/a cache', '/T/work'), { found: [], why: 'ps cannot run (EPERM)' })
  // a cache named with `//` or `/./` (a Mac's TMPDIR ends with a slash, and its mktemp keeps the template):
  // read in the form join() hands its programs to spawn, which ps prints, by the scan and the clean-up alike
  for (const cache of ['/T//c', '/T/./c/', 'rel//c']) {
    const alloy = join(cache, 'alloy-1.22.0', 'alloy-darwin-arm64')
    const r = mac(macIo({ commands: ` 900 node check.mjs\n 1501 ${alloy} run /T/work/data/conf/alone.alloy\n` }))
    assert.equal(r.within(cache), `${join(cache, '.')}/`, cache)
    assert.deepEqual(r.programsIn(cache, '/T/work').found.map(p => p.pid), [1501], cache)
    assert.deepEqual(strays([{ name: 'otelcol', pid: 1501, program: `${alloy} run /T/work/data/conf/alone.alloy` }], r.within(cache)).map(p => p.pid), [1501], cache)
  }
})

test('on Linux each read is /proc\'s: the arguments joined with blanks, a program by its real path, a scan trusted only when it lists this process', () => {
  const files = {
    '/proc/900/stat': '900 (node) S 1 900 900 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 500 1 1',
    '/proc/41/stat': '41 (sleep) Z 900 40 40 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 600 1 1',
    '/proc/41/cmdline': '',
    '/proc/42/stat': '42 (a b) S 1 42 42 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 700 1 1',
    '/proc/42/cmdline': '/c/prog-1/prog\0run\0/w/conf with blank\0',
  }
  const io = (pids = ['900', '41', '42', 'self']) => ({
    kill: pid => (files[`/proc/${pid}/stat`] ? 'ok' : 'ESRCH'),
    read: path => { if (files[path] === undefined) throw new Error('ENOENT'); return files[path] },
    readdir: () => pids,
    realpath: path => ({ '/proc/42/exe': '/real/c/prog-1/prog', '/c': '/real/c', '/c/prog-1/prog': '/real/c/prog-1/prog' })[path] ?? (() => { throw new Error('ENOENT') })(),
    ps: () => { throw new Error('Linux reads no ps') },
  })
  const r = procReader({ platform: 'linux', env: {}, io: io(), self: 900 })
  assert.equal(r.command(42), '/c/prog-1/prog run /w/conf with blank')
  assert.equal(r.program(42), '/real/c/prog-1/prog')
  assert.equal(r.runs(42, '/c/prog-1/prog'), true)
  assert.equal(r.runs(41, '/c/prog-1/prog'), false)
  assert.deepEqual([r.alive(42), r.alive(41), r.alive(7)], [true, false, false])
  assert.deepEqual(r.table(), { rows: [{ pid: 900, state: 'S', pgrp: 900, start: '500' }, { pid: 41, state: 'Z', pgrp: 40, start: '600' }, { pid: 42, state: 'S', pgrp: 42, start: '700' }], why: '' })
  assert.deepEqual(r.programsIn('/c/', '/w'), { found: [{ pid: 42, program: '/real/c/prog-1/prog' }], why: '' })
  assert.deepEqual(r.programsIn('/c', '/elsewhere').found, [])
  const blind = procReader({ platform: 'linux', env: {}, io: io(['41', '42']), self: 900 })
  assert.match(blind.table().why, /did not list this process \(pid 900\)/)
  assert.match(blind.programsIn('/c', '/w').why, /did not list this process/)
  assert.equal(r.within('/c/'), '/real/c/')
  // the environment, NUL-parted; one that cannot be read says so
  files['/proc/42/environ'] = 'A=1\0SKYGGN_GRAFANA_BIND=127.0.0.1\0'
  assert.deepEqual(r.environment(42), { text: 'A=1\0SKYGGN_GRAFANA_BIND=127.0.0.1\0', vars: { A: '1', SKYGGN_GRAFANA_BIND: '127.0.0.1' }, why: '' })
  assert.deepEqual(r.environment(41), { text: '', vars: {}, why: 'the environment of pid 41 cannot be read' })
})

test('Linux\'s sockets are the pid\'s own in /proc/<pid>/net\'s tables, by its open files\' inodes, the addresses made plain', () => {
  const head = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode'
  const row = (local, remote, st, inode) => `   0: ${local} ${remote} ${st} 00000000:00000000 00:00000000 00000000  1000        0 ${inode} 1 0 0 10 0`
  const tables = {
    tcp: [head, row('0100007F:33FE', '00000000:0000', '0A', 11), row('0100007F:9C40', '0100007F:33FE', '01', 12), row('00000000:9C41', '00000000:0000', '0A', 99)].join('\n'),
    tcp6: [head, row('00000000000000000000000001000000:1F90', '0000000000000000FFFF000022D8B85D:01BB', '01', 13), row('B80D0120000000000000000001000000:1F91', '00000000000000000000000000000000:0000', '0A', 14)].join('\n'),
    udp: [head, row('00000000:14E9', '00000000:0000', '07', 15)].join('\n'),
    udp6: '',
  }
  assert.deepEqual(procSockets(tables, [11, 12, 13, 14, 15]), [
    { proto: 'tcp', near: { host: '127.0.0.1', port: 13310 }, listening: true },
    { proto: 'tcp', near: { host: '127.0.0.1', port: 40000 }, far: { host: '127.0.0.1', port: 13310 }, listening: false },
    { proto: 'tcp', near: { host: '::1', port: 8080 }, far: { host: '93.184.216.34', port: 443 }, listening: false },
    { proto: 'tcp', near: { host: '2001:0db8:0000:0000:0000:0000:0000:0001', port: 8081 }, listening: true },
    { proto: 'udp', near: { host: '*', port: 5353 }, listening: false },
  ])
  const fds = { 3: 'socket:[11]', 4: '/dev/null', 5: 'socket:[15]' }
  const r = procReader({ platform: 'linux', env: {}, self: 1, io: {
    readdir: path => { assert.equal(path, '/proc/7/fd'); return Object.keys(fds) },
    readlink: path => fds[path.split('/').at(-1)],
    read: path => tables[path.split('/').at(-1)],
  } })
  assert.deepEqual(r.sockets(7), { sockets: [{ proto: 'tcp', near: { host: '127.0.0.1', port: 13310 }, listening: true }, { proto: 'udp', near: { host: '*', port: 5353 }, listening: false }], why: '' })
  const shut = procReader({ platform: 'linux', env: {}, self: 1, io: { readdir: () => { throw new Error('EACCES') } } })
  assert.deepEqual(shut.sockets(7), { sockets: [], why: 'the open files of pid 7 cannot be read' })
})

// A copy of bash in a cache whose path holds a blank, started through a link to that cache, with an
// argument that holds blanks and one that names `dir`; and a zombie of a shell that never reaps it: its child
// ends after the exec, since a shell may reap one that ended before.
async function liveOnes(dir) {
  const cache = join(dir, 'a cache')
  mkdirSync(join(cache, 'prog-1'), { recursive: true })
  copyFileSync('/bin/bash', join(cache, 'prog-1', 'prog'))
  chmodSync(join(cache, 'prog-1', 'prog'), 0o755)
  symlinkSync(cache, join(dir, 'linked'))
  const handed = join(dir, 'linked', 'prog-1', 'prog')
  const prog = spawn(handed, ['-c', 'sleep 30; true', join(dir, 'named')], { stdio: 'ignore' })
  const holder = spawn('/bin/sh', ['-c', 'sleep 0.2 & echo $!; exec sleep 30'], { stdio: ['ignore', 'pipe', 'ignore'] })
  const zombie = await new Promise(done => holder.stdout.once('data', d => done(Number(String(d).trim()))))
  await pause(500)
  return { cache, handed, prog, holder, zombie }
}

test('both readers on live processes: one text of arguments, the program as each system names it, a zombie that no longer runs, and every scan lists this process', { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-proc-read-'))
  let live
  try {
    live = await liveOnes(dir)
    const { cache, handed, prog, zombie } = live
    const text = `${handed} -c sleep 30; true ${join(dir, 'named')}`
    const gone = spawnSync(process.execPath, ['-e', '']).pid
    for (const r of [procReader({ platform: 'linux', env: {} }), procReader({ platform: 'darwin', env: {} })]) {
      const at = r.system
      assert.equal(r.command(prog.pid), text, at)
      assert.equal(r.runs(prog.pid, handed), true, at)
      assert.equal(r.alive(prog.pid), true, at)
      assert.equal(r.alive(zombie), false, `${at}: the zombie`)
      assert.equal(r.alive(gone), false, `${at}: an ended pid`)
      const table = r.table()
      assert.equal(table.why, '', at)
      assert.equal(table.rows.find(x => x.pid === zombie)?.state, 'Z', at)
      assert.ok(table.rows.some(x => x.pid === prog.pid), at)
      const named = r.programsIn(join(dir, 'linked'), join(dir, 'named'))
      assert.equal(named.why, '', at)
      assert.deepEqual(named.found.map(x => x.pid), [prog.pid], at)
      assert.deepEqual(r.programsIn(join(dir, 'linked'), join(dir, 'no such')).found, [], at)
      if (at === 'linux') {
        // Linux names the real path, through the link
        assert.equal(r.program(prog.pid), realpathSync(join(cache, 'prog-1', 'prog')))
        assert.equal(r.runs(prog.pid, join(cache, 'prog-1', 'prog')), true)
      } else {
        // ps names the path as handed: the cache's real path is another program, and is no cache of it
        assert.equal(r.program(prog.pid), text)
        assert.equal(r.runs(prog.pid, join(cache, 'prog-1', 'prog')), false)
        assert.deepEqual(r.programsIn(cache, join(dir, 'named')).found, [])
      }
    }
  } finally {
    for (const c of [live?.prog, live?.holder]) { try { c.kill('SIGKILL') } catch {} }
    await pause(200)
    rmSync(dir, { recursive: true, force: true })
  }
})

test('live: a child\'s environment by either reader (the Mac\'s through a ps that answers -E as Linux\'s ps answers e), and its listener and connection by Linux\'s', { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-proc-read-'))
  const server = createServer(socket => socket.on('error', () => {}))
  let child
  try {
    // a stand-in for a Mac's ps: -Eww becomes Linux's BSD-style ewww, everything else is Linux's ps
    const ps = join(dir, 'ps')
    writeFileSync(ps, '#!/bin/sh\nif [ "$1" = -Eww ]; then shift; exec /bin/ps ewww "$@"; fi\nexec /bin/ps "$@"\n', { mode: 0o755 })
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    const port = server.address().port
    const script = `const s = require('net').createServer().listen(0, '127.0.0.1', () => { const c = require('net').connect(${port}, '127.0.0.1', () => console.log(s.address().port + ' ' + c.localPort)) }); setTimeout(() => {}, 30000)`
    child = spawn(process.execPath, ['-e', script], { env: { PATH: '/usr/bin:/bin', SKYGGN_GRAFANA_BIND: '127.0.0.1', SPOKEN: 'a b=c' }, stdio: ['ignore', 'pipe', 'ignore'] })
    const [own, out] = (await new Promise(done => child.stdout.once('data', d => done(String(d))))).trim().split(' ').map(Number)
    const linux = procReader({ platform: 'linux', env: {} })
    const mac = procReader({ platform: 'linux', env: { SKYGGN_CHECK_READERS: 'macos', SKYGGN_CHECK_PS: ps } })
    assert.equal(mac.system, 'macos')
    for (const r of [linux, mac]) {
      const e = r.environment(child.pid)
      assert.equal(e.why, '', r.system)
      assert.equal(e.vars.SKYGGN_GRAFANA_BIND, '127.0.0.1', r.system)
      assert.equal(e.vars.PATH, '/usr/bin:/bin', r.system)
      assert.ok(e.text.includes('SPOKEN=a b=c'), r.system)
    }
    // pid 1, where it is another user's: Linux's ps then prints the command alone, as a Mac's does for a
    // program whose environment it leaves out
    if (linux.environment(1).why) assert.equal(mac.environment(1).why, 'macOS shows no environment for this program')
    const { sockets, why } = linux.sockets(child.pid)
    assert.equal(why, '')
    assert.deepEqual(sockets.filter(x => x.proto === 'tcp').sort((a, b) => a.near.port - b.near.port), [
      { proto: 'tcp', near: { host: '127.0.0.1', port: Math.min(own, out) }, ...(own < out ? {} : { far: { host: '127.0.0.1', port } }), listening: own < out },
      { proto: 'tcp', near: { host: '127.0.0.1', port: Math.max(own, out) }, ...(own > out ? {} : { far: { host: '127.0.0.1', port } }), listening: own > out },
    ])
  } finally {
    try { child?.kill('SIGKILL') } catch {}
    server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
