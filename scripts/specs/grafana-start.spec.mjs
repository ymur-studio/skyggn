// start and stop: the first run in one command (Docker or the native stack, the question it asks,
// what it writes) and what stop undoes, against a stub docker and a cache of fake programs
// (grafana-fakes.mjs). Nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'

import { INSIDE_INSTALLED, INSTALLED_ALONE, NOTHING_TO_SEND, NO_REMOTE_ALONE, SERVICES, agreed, exportKeys, settingsOn, dockerVerdict, managedLine, managedOffLine, managedTelemetryOff } from '../lib/grafana.mjs'
import { CLI, callerEnv, freeOffset, endAll as killAll, pause } from './fakes.mjs'
import { scratch, NO_CONFIG, cli, startAs, binOf, running, cliAsync, strangerStack, COMPOSE, startCase, lines, SCRIPT, alloyCase, servedStack, stubDocker, storeData, dataFiles } from './grafana-fakes.mjs'

const ROOT = join(dirname(CLI), '..')

// The command in these specs never reads a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- start: the first run in one command ---

const nativeFailed = /did not become ready; stopped the stack/

test('start uses a stack that already answers as it is, whoever started it, and says how to undo it', async () => {
  for (const [ps, first] of [
    ['', 'stack already up, not started by this command'],
    ['1', 'stack already up (Docker)'],
  ]) {
    const c = await startCase('ok')
    const close = await strangerStack(c.offset)
    try {
      // --native chooses how to start a stack; one already up is used whatever it says
      // a compose project is this stack only when it publishes the ports the command looks at
      const r = await cliAsync(['start', '--yes', '--native', '--settings', c.file], { ...c.env, STUB_PS: ps, ...(ps ? { STUB_OTHER: `skyggn-grafana:${c.ports.grafana}` } : {}) })
      assert.equal(r.code, 0, r.err)
      assert.equal(lines(r.out)[0], first)
      assert.equal(lines(r.out).at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
      assert.ok(!existsSync(join(c.dir, 'data')))
    } finally {
      close()
      c.done()
    }
  }
})

test('start runs the stack with Docker when Docker can be used here, on the ports the command looks for', async () => {
  const c = await startCase('ok')
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, COMPOSE_PROJECT_NAME: 'mine' })
    assert.equal(r.code, 0, r.err + r.out)
    const out = lines(r.out)
    assert.equal(out[0], 'starting the stack with Docker (the first time pulls its images, about 3.0 GB on disk)')
    assert.match(out[1], /^stack ready in \d+ s$/)
    // compose cannot add an offset: each port goes as its own variable
    assert.match(c.docker.log(), new RegExp(`^compose -p mine -f ${COMPOSE} up -d grafana=${c.ports.grafana} days=7 hours=168 role=Editor$`, 'm'))
    assert.equal(out.at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
    assert.ok(out.includes(`Grafana: http://127.0.0.1:${c.ports.grafana}`))
    assert.ok(out.includes('new Claude Code sessions send to it; a running one starts its export only when started again, but may take other changed settings at once'))
    assert.ok(out.includes('a sample session: node scripts/grafana.mjs sample'))
    const options = JSON.parse(readFileSync(c.file, 'utf8')).pluginConfigs.skyggn.options
    assert.equal(options.otlpEndpoint, `http://127.0.0.1:${c.ports.otlpHttp}`)
    assert.equal(options.grafanaUrl, `http://127.0.0.1:${c.ports.grafana}`)
    assert.ok(out.includes(`  + pluginConfigs.skyggn.options.grafanaUrl = "http://127.0.0.1:${c.ports.grafana}"`))
    // the native stack's folder is never made
    assert.ok(!existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('Docker is judged by dockerVerdict alone: each answer gives its line, and --docker stops with that line', async () => {
  const no = { error: Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' }), status: null, stdout: '', stderr: '' }
  const ok = { status: 0, stdout: 'Docker Compose version v5.7.0\n', stderr: '' }
  const failed = { status: 1, stdout: '', stderr: "docker: 'compose' is not a docker command." }
  const denied = { status: 1, stdout: '', stderr: 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock' }
  const Denied = { ...denied, stderr: 'Permission denied while trying to connect to the docker API at unix:///var/run/docker.sock' }
  const down = { status: 1, stdout: '', stderr: 'failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running' }
  const late = { status: null, error: Object.assign(new Error('spawnSync docker ETIMEDOUT'), { code: 'ETIMEDOUT' }), stdout: '', stderr: '' }
  const lines = {
    absent: 'no Docker here (no docker command): install Docker, or leave out --docker',
    nocompose: 'docker compose does not answer here: install Docker\'s compose plugin, or leave out --docker',
    refused: 'Docker refuses this shell (permission denied): after joining the docker group, log in again (or run newgrp docker), then run this again',
    nodaemon: 'Docker\'s daemon does not answer: start Docker, then run this again',
  }
  const said = (compose, info) => { const v = dockerVerdict(compose, info); return v.ok ? ['ok', v.compose] : [v.kind, v.line] }
  assert.deepEqual(said(no), ['absent', lines.absent])
  assert.deepEqual(said(failed), ['nocompose', lines.nocompose])
  assert.deepEqual(said(late), ['nocompose', lines.nocompose])
  assert.deepEqual(said(ok, denied), ['refused', lines.refused])
  assert.deepEqual(said(ok, Denied), ['refused', lines.refused])
  assert.deepEqual(said(ok, { ...denied, stderr: '', stdout: denied.stderr }), ['refused', lines.refused])
  assert.deepEqual(said(ok, down), ['nodaemon', lines.nodaemon])
  assert.deepEqual(said(ok, late), ['nodaemon', lines.nodaemon])
  assert.deepEqual(said(ok, { status: 0, stdout: '29.9.3\n', stderr: '' }), ['ok', 'Docker Compose version v5.7.0'])
  // the answers as child.mjs's run gives them, with `code` for `status`
  assert.deepEqual(said({ code: 0, stdout: 'Docker Compose version v5.7.0\n' }, { code: 0, stdout: '29.9.3' }), ['ok', 'Docker Compose version v5.7.0'])
  assert.deepEqual(said({ code: 0, stdout: 'x' }, { code: null, timedOut: true, stdout: '' }), ['nodaemon', lines.nodaemon])
  // and the command's own lines are dockerVerdict's: --docker stops with each
  for (const [mode, kind] of [['absent', 'absent'], ['nocompose', 'nocompose'], ['refuse', 'refused'], ['nodaemon', 'nodaemon']]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
      assert.deepEqual([r.code, r.err.trim()], [1, lines[kind]], mode)
    } finally {
      c.done()
    }
  }
})

test('with no docker command, start falls to the native stack and says why; with one that does not answer and no way remembered, it stops, naming --native, and writes nothing', async () => {
  for (const [mode, why] of [
    ['absent', 'no Docker here'],
    ['nocompose', 'no docker compose here'],
    ['refuse', 'Docker refuses this shell'],
    ['nodaemon', 'Docker\'s daemon does not answer'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, mode)
      if (mode === 'absent') {
        assert.equal(lines(r.out)[0], `starting the stack natively (${why})`, mode)
        // the fake programs exit at once: the native start was tried, and nothing was written
        assert.match(r.err, nativeFailed, mode)
      } else {
        assert.equal(r.out, '', mode)
        assert.match(r.err.trim(), new RegExp(`^${why}: .+ and run this again, or start --native to run the stack natively \\(which is then remembered\\)$`), mode)
      }
      assert.doesNotMatch(c.docker.log(), /\bup -d\b/, mode)
      assert.ok(!existsSync(c.file), mode)
    } finally {
      c.done()
    }
  }
})

test('--docker stops in one line when Docker cannot work here; --native starts natively beside a usable Docker', async () => {
  for (const [mode, line] of [
    ['absent', 'no Docker here (no docker command): install Docker, or leave out --docker'],
    ['nocompose', 'docker compose does not answer here: install Docker\'s compose plugin, or leave out --docker'],
    ['refuse', 'Docker refuses this shell (permission denied): after joining the docker group, log in again (or run newgrp docker), then run this again'],
    ['nodaemon', 'Docker\'s daemon does not answer: start Docker, then run this again'],
  ]) {
    const c = await startCase(mode)
    try {
      const r = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
      assert.equal(r.code, 1, mode)
      assert.equal(r.err.trim(), line)
      assert.equal(r.out, '', mode)
      assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')), mode)
    } finally {
      c.done()
    }
  }
  const c = await startCase('ok')
  try {
    const n = await cliAsync(['start', '--native', '--yes', '--settings', c.file], c.env)
    assert.equal(lines(n.out)[0], 'starting the stack natively')
    assert.match(n.err, nativeFailed)
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    const d = await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)
    assert.equal(d.code, 0, d.err)
    assert.equal(lines(d.out)[0], 'starting the stack with Docker (the first time pulls its images, about 3.0 GB on disk)')
    const both = await cliAsync(['start', '--docker', '--native'], c.env)
    assert.equal(both.code, 1)
    assert.equal(both.err.trim(), '--docker and --native: choose one')
    const elsewhere = await cliAsync(['up', '--docker'], c.env)
    assert.equal(elsewhere.err.trim(), '--docker and --native are for start')
  } finally {
    c.done()
  }
})

test('off linux x86_64, --native says the native stack cannot run, and with no Docker so does start', async () => {
  const c = await startCase('absent')
  try {
    const arm = join(c.dir, 'arm.mjs')
    // Linux arm64, outside WSL
    writeFileSync(arm, "import os from 'node:os'\nimport { syncBuiltinESMExports } from 'node:module'\nObject.defineProperty(process, 'arch', { value: 'arm64' })\nos.release = () => '6.8.0-made-up-generic'\nsyncBuiltinESMExports()\n")
    const env = callerEnv({ ...c.env })
    delete env.WSL_DISTRO_NAME
    const run = args => spawnSync(process.execPath, ['--import', pathToFileURL(arm).href, CLI, ...args], { encoding: 'utf8', env })
    const n = run(['start', '--native', '--settings', c.file])
    assert.equal(n.status, 1)
    assert.equal(n.stderr.trim(), 'the native stack runs on linux x86_64 only: leave out --native to use Docker')
    const a = run(['start', '--settings', c.file])
    assert.equal(a.status, 1)
    assert.equal(a.stderr.trim(), 'no Docker here, and the native stack runs on linux x86_64 only: install Docker, then run this again')
    assert.ok(!existsSync(join(c.dir, 'data')) && !existsSync(c.file))
  } finally {
    c.done()
  }
})

test('start shows exactly what it then writes, the same lines on prints, and the flags reach the keys', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const before = '{\n    "model": "opus",\n    "env": {\n        "FOO": "1"\n    }\n}\n'
    writeFileSync(c.file, before)
    const twin = join(c.dir, 'twin.json')
    writeFileSync(twin, before)
    const flags = ['--reports', '--no-traces', '--details']
    const r = await cliAsync(['start', '--yes', ...flags, '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err)
    const out = lines(r.out)
    const shown = out.filter(l => l.startsWith('  + '))
    assert.equal(out[out.indexOf(shown[0]) - 1], `to write in ${c.file}:`)
    assert.equal(out[out.indexOf(shown.at(-1)) + 1], `written; as it was before this command first changed it: ${c.file}.before-skyggn-grafana`)
    // what landed in the file is what was shown, key for key
    const flat = (o, at = []) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, [...at, k]) : [[[...at, k].join('.'), v]]))
    const was = new Map(flat(JSON.parse(before)))
    const added = flat(JSON.parse(readFileSync(c.file, 'utf8'))).filter(([k]) => !was.has(k)).map(([k, v]) => `  + ${k} = ${JSON.stringify(v)}`)
    assert.deepEqual(added.sort(), [...shown].sort())
    // the same lines `on` prints for the same flags
    const on = cli(['on', ...flags, '--settings', twin], c.env)
    assert.deepEqual(on.out.split('\n').filter(l => l.startsWith('  + ')), shown)
    assert.equal(readFileSync(twin, 'utf8'), readFileSync(c.file, 'utf8'))
    const names = shown.map(l => l.slice(4, l.indexOf(' = ')))
    assert.ok(names.includes('pluginConfigs.skyggn.options.otlpReports'))
    assert.ok(names.includes('pluginConfigs.skyggn.options.grafanaUrl'))
    assert.ok(names.includes('env.OTEL_LOG_TOOL_DETAILS'))
    assert.ok(!names.includes('env.OTEL_TRACES_EXPORTER') && !names.includes('env.CLAUDE_CODE_ENHANCED_TELEMETRY_BETA'))
  } finally {
    close()
    c.done()
  }
})

test('start with no terminal to ask on and no --yes writes nothing, and says which command does', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const r = await cliAsync(['start', '--reports', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err)
    const out = lines(r.out)
    assert.ok(out.some(l => l.startsWith('  + ')))
    assert.ok(!out.some(l => l.startsWith('write these?')))
    assert.ok(out.includes(`nothing written: no terminal to ask on. node scripts/grafana.mjs on --reports --settings ${c.file} writes it`))
    assert.equal(out.at(-1), `stop the stack: node scripts/grafana.mjs stop --settings ${c.file}`)
    assert.ok(!existsSync(c.file))
  } finally {
    close()
    c.done()
  }
})

test('start says the managed settings file\'s line where it writes the export keys and where it finds them on, as on does: its OTEL_ keys, or the telemetry it turns off', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    const managed = join(c.dir, 'managed settings.json')
    const env = { ...c.env, SKYGGN_GRAFANA_MANAGED_SETTINGS: managed }
    const otel = `${JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://made-up.example', OTEL_LOGS_EXPORTER: 'otlp' } })}\n`
    writeFileSync(managed, otel, { mode: 0o444 })
    const line = managedLine(managed, ['OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_LOGS_EXPORTER'])
    const first = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err)
    const out = lines(first.out)
    assert.equal(out[out.indexOf(line) - 1], 'written', first.out)
    // found on: said after the line that says so
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.equal(lines(again.out)[lines(again.out).indexOf(line) - 1], `already on in ${c.file}`, again.out)
    // on says the same line
    assert.ok(lines(cli(['on', '--settings', c.file], env).out).includes(line))
    assert.equal(readFileSync(managed, 'utf8'), otel)
    // telemetry turned off there: its own line in place of the keys', the value never printed
    for (const value of ['0', 'false', ' FALSE ', 'no', 'Off', 0, false]) {
      chmodSync(managed, 0o644)
      writeFileSync(managed, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: value, OTEL_LOGS_EXPORTER: 'otlp' } }))
      for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
        assert.equal(r.code, 0, r.err)
        assert.ok(lines(r.out).includes(managedOffLine(managed)), `${JSON.stringify(value)}: ${r.out}`)
        assert.ok(!lines(r.out).some(l => l.includes(' sets ')), r.out)
      }
    }
    assert.equal(managedOffLine(managed), `${managed} turns Claude Code's telemetry off (CLAUDE_CODE_ENABLE_TELEMETRY): Claude Code's managed settings win over yours, as its documentation says, so Claude Code's own export, from the env keys skyggn writes, sends nothing here; skyggn's own records (the mod's otlpEndpoint) still go`)
    // a drop-in of the managed-settings.d folder beside the file wins over it: telemetry on there
    // again, so the keys' line names the drop-in for the key it sets last
    const drop = join(c.dir, 'managed-settings.d', '10-on.json')
    mkdirSync(dirname(drop))
    writeFileSync(drop, JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_LOGS_EXPORTER: 'otlp' } }))
    const r = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err)
    assert.ok(lines(r.out).includes(managedLine(drop, ['OTEL_LOGS_EXPORTER'])), r.out)
    assert.ok(!lines(r.out).includes(managedOffLine(managed)), r.out)
    rmSync(dirname(drop), { recursive: true })
    // text that is not a JSON object: named by start and on, as Claude Code refuses to start with it
    writeFileSync(managed, '{"env": ')
    for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
      assert.equal(r.code, 0, r.err)
      assert.deepEqual(lines(r.out).filter(l => l.includes('managed settings')), [`${managed} is not a JSON object: Claude Code refuses to start while it is there`], r.out)
    }
    // an empty file counts as an object with nothing in it: not named
    writeFileSync(managed, '')
    for (const r of [await cliAsync(['start', '--settings', c.file], env), cli(['on', '--settings', c.file], env)]) {
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings|JSON object|refuses to start/, r.out)
    }
    // telemetry on, or no managed file: no such line
    for (const t of [JSON.stringify({ env: { CLAUDE_CODE_ENABLE_TELEMETRY: '1' } }), null]) {
      rmSync(managed, { force: true })
      if (t !== null) writeFileSync(managed, t)
      const r = await cliAsync(['start', '--settings', c.file], env)
      assert.equal(r.code, 0, r.err)
      assert.doesNotMatch(r.out, /managed settings|CLAUDE_CODE_ENABLE_TELEMETRY/, String(t))
    }
  } finally {
    close()
    c.done()
  }
})

test('the managed read takes CLAUDE_CODE_ENABLE_TELEMETRY as off at 0, false, no or off, in any casing', () => {
  const off = value => managedTelemetryOff({ CLAUDE_CODE_ENABLE_TELEMETRY: { value, file: '/m.json' } })
  for (const v of ['0', 'false', 'FALSE', ' 0 ', 'no', 'No', 'NO', 'off', 'Off', ' OFF ', 0, false]) assert.equal(off(v), true, JSON.stringify(v))
  for (const v of ['1', 'true', 'yes', 'on', '', 'nope', 'offline', 1, true, null]) assert.equal(off(v), false, JSON.stringify(v))
  assert.equal(managedTelemetryOff({}), false)
})

test('only y or yes writes', () => {
  for (const a of ['y', 'Y', 'yes', 'YES', ' yes ', 'Yes\r']) assert.ok(agreed(a), JSON.stringify(a))
  for (const a of ['', 'n', 'no', 'N', 'ye', 'yess', 'y y', 'sure', undefined, null]) assert.ok(!agreed(a), JSON.stringify(a))
})

test('on a terminal, start asks once: y or yes writes, n or nothing writes nothing and says how to stop the stack', { skip: !SCRIPT && 'no script(1) here to give the command a terminal' }, async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    for (const [answer, writes] of [['n', false], ['', false], ['no', false], ['y', true], ['yes', true]]) {
      rmSync(c.file, { force: true })
      const command = [process.execPath, CLI, 'start', '--settings', c.file].map(a => `'${a}'`).join(' ')
      // not spawnSync: the stack that answers lives in this process
      const out = (await new Promise(done => {
        const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
        let text = ''
        child.stdout.on('data', d => { text += d })
        // the end of its input would end script's session: it stays open until the command is done
        const limit = setTimeout(() => child.kill('SIGKILL'), 30000)
        child.on('close', () => { clearTimeout(limit); done(text) })
        child.stdin.write(`${answer}\n`)
      })).replace(/\r/g, '')
      assert.equal(out.match(/write these\? \[y\/N\] /g)?.length, 1, `${answer}: ${out}`)
      assert.equal(existsSync(c.file), writes, `${answer}: ${out}`)
      if (writes) assert.match(out, /^undo: node scripts\/grafana\.mjs stop --settings \S+$/m)
      else {
        assert.match(out, /nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
        assert.match(out, /^stop the stack: node scripts\/grafana\.mjs stop --settings \S+$/m)
      }
    }
  } finally {
    close()
    c.done()
  }
})

test('a clash, a file that is not JSON and a read-only file stop start before it asks, or starts anything', async () => {
  const c = await startCase('ok')
  try {
    const cases = [
      ['{"env":{"OTEL_EXPORTER_OTLP_ENDPOINT":"http://elsewhere:4318"}}', 0o644, 'env.OTEL_EXPORTER_OTLP_ENDPOINT already holds "http://elsewhere:4318": nothing changed (--force overwrites)'],
      ['{bad', 0o644, `${c.file} is not valid JSON: nothing written`],
      ['{\n  "model": "opus"\n}\n', 0o444, `${c.file} is read-only: nothing written`],
    ]
    for (const [text, mode, line] of cases) {
      rmSync(c.file, { force: true })
      writeFileSync(c.file, text, { mode })
      const r = await cliAsync(['start', '--settings', c.file], c.env)
      assert.equal(r.code, 1, line)
      assert.equal(r.err.trim(), line)
      assert.equal(r.out, '')
      assert.equal(readFileSync(c.file, 'utf8'), text)
      assert.ok(!existsSync(`${c.file}.before-skyggn-grafana`))
      chmodSync(c.file, 0o644)
    }
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    assert.ok(!existsSync(join(c.dir, 'data')))
    // --force means what it means for on
    writeFileSync(c.file, cases[0][0])
    const close = await strangerStack(c.offset)
    try {
      const f = await cliAsync(['start', '--force', '--yes', '--settings', c.file], c.env)
      assert.equal(f.code, 0, f.err)
      assert.match(f.out, /^ {2}~ env\.OTEL_EXPORTER_OTLP_ENDPOINT: "http:\/\/elsewhere:4318" -> /m)
      // off would remove that key, not put back what it held: the copy has it
      assert.equal(lines(f.out).at(-1), `the values --force replaced are in ${c.file}.before-skyggn-grafana`)
      assert.match(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), /elsewhere:4318/)
    } finally {
      close()
    }
  } finally {
    c.done()
  }
})

test('start with skyggn installed by name the copy that loads says in one line that its records need a clone, and writes all the same', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    writeFileSync(c.file, JSON.stringify({ enabledPlugins: { 'skyggn@skyggn': true } }))
    const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err)
    const out = lines(r.out)
    // said once, after what it writes and before it writes it
    assert.equal(out.filter(l => l === INSTALLED_ALONE).length, 1, r.out)
    assert.ok(out.indexOf(INSTALLED_ALONE) > out.indexOf(`to write in ${c.file}:`) && out.indexOf(INSTALLED_ALONE) < out.findIndex(l => l.startsWith('written')), r.out)
    assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).pluginConfigs.skyggn.options.otlpEndpoint, `http://127.0.0.1:${c.ports.otlpHttp}`)
    // again, already on: said again
    const again = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(lines(again.out).filter(l => l === INSTALLED_ALONE).length, 1, again.out)
    // a clone named in its place: nothing said
    const data = JSON.parse(readFileSync(c.file, 'utf8'))
    writeFileSync(c.file, JSON.stringify({ ...data, env: { ...data.env, CLAUDE_CODE_PLUGIN_DIRS: ROOT } }))
    const clone = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(clone.code, 0, clone.err)
    assert.ok(!clone.out.includes(INSTALLED_ALONE), clone.out)
  } finally {
    close()
    c.done()
  }
})

test('start run from skyggn installed by name refuses before anything, with --yes too, wherever its plugins folder is', async () => {
  const c = await startCase('ok')
  try {
    // the command's own files in a folder of a plugins folder's cache, as an install by name lays them out
    const plugins = join(c.dir, 'plugins')
    const copy = join(plugins, 'cache', 'skyggn', 'skyggn', '0.0.1-spec')
    mkdirSync(join(copy, 'scripts', 'lib'), { recursive: true })
    copyFileSync(CLI, join(copy, 'scripts', 'grafana.mjs'))
    for (const f of ['grafana.mjs', 'grafana-drift.mjs', 'grafana-gpu.mjs', 'grafana-cloud.mjs']) copyFileSync(join(ROOT, 'scripts', 'lib', f), join(copy, 'scripts', 'lib', f))
    mkdirSync(join(copy, 'grafana', 'contract'), { recursive: true })
    copyFileSync(join(ROOT, 'grafana', 'contract', 'records.v1.json'), join(copy, 'grafana', 'contract', 'records.v1.json'))
    const there = join(copy, 'scripts', 'grafana.mjs')
    for (const args of [['start'], ['start', '--yes'], ['start', '--yes', '--native', '--settings', c.file]]) {
      for (const env of [{ CLAUDE_CODE_PLUGIN_CACHE_DIR: plugins }, { HOME: c.dir, CLAUDE_CODE_PLUGIN_CACHE_DIR: undefined }]) {
        if (env.HOME) { mkdirSync(join(c.dir, '.claude'), { recursive: true }); if (!existsSync(join(c.dir, '.claude', 'plugins'))) symlinkSync(plugins, join(c.dir, '.claude', 'plugins')) }
        const r = await cliAsync(args, { ...c.env, ...env }, there)
        assert.equal(r.code, 1, r.out + r.err)
        assert.equal(r.err.trim(), INSIDE_INSTALLED)
        assert.equal(r.out, '')
        assert.equal(c.docker.log(), '')
        assert.ok(!existsSync(c.file) && !existsSync(c.env.SKYGGN_GRAFANA_DATA) && !existsSync(c.env.SKYGGN_GRAFANA_CONFIG))
      }
    }
    assert.equal(INSIDE_INSTALLED, 'this folder is skyggn installed by name, which Claude Code replaces at each update: clone skyggn and run setup there (README.md, Install)')
    // the same files where no plugins folder this shell names holds them are a clone's: start goes on
    // to its own first refusal
    const r = await cliAsync(['start', '--docker', '--native'], { ...c.env, HOME: join(c.dir, 'elsewhere'), CLAUDE_CODE_PLUGIN_CACHE_DIR: undefined }, there)
    assert.deepEqual([r.code, r.err.trim()], [1, '--docker and --native: choose one'])
  } finally {
    c.done()
  }
})

test('a second start finds the stack up and the settings on, changes nothing, and says so', async () => {
  const c = await startCase('absent')
  const pids = []
  try {
    // a native stack of this command's, every service running from the cache
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    writeFileSync(join(data, '.skyggn-grafana'), '')
    await pause(200)
    const first = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(first.code, 0, first.err)
    assert.equal(lines(first.out)[0], 'stack already up (native)')
    assert.equal(lines(first.out).at(-1), `undo: node scripts/grafana.mjs stop --settings ${c.file}`)
    const text = readFileSync(c.file, 'utf8')
    writeFileSync(`${c.file}.before-skyggn-grafana`, 'marked')
    const again = await cliAsync(['start', '--settings', c.file], c.env)
    assert.equal(again.code, 0, again.err)
    assert.deepEqual(lines(again.out).slice(0, 2), ['stack already up (native)', `already on in ${c.file}`])
    assert.ok(!lines(again.out).some(l => l.startsWith('  + ') || l.startsWith('write these?') || l.startsWith('nothing written')))
    assert.equal(readFileSync(c.file, 'utf8'), text)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), 'marked')
    for (const p of pids) assert.ok(running(p), 'nothing was restarted')
  } finally {
    killAll(pids)
    c.done()
  }
})

test('a settings folder that cannot take a new file stops on and start before anything starts', { skip: process.getuid?.() === 0 ? 'as root a mode keeps nothing out' : false }, async () => {
  const c = await startCase('ok')
  const locked = join(c.dir, 'locked')
  try {
    mkdirSync(locked)
    chmodSync(locked, 0o555)
    const file = join(locked, 's.json')
    const line = `${locked} cannot be written: nothing written`
    const on = cli(['on', '--settings', file], c.env)
    assert.equal(on.code, 1)
    assert.equal(on.err.trim(), line)
    const r = await cliAsync(['start', '--yes', '--settings', file], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), line)
    assert.equal(r.out, '')
    assert.doesNotMatch(c.docker.log(), /\bup -d\b/)
    assert.ok(!existsSync(join(c.dir, 'data')))
    // a folder not made yet is no reason to refuse: the nearest one there is can take it
    const deep = join(c.dir, 'new', 'folder', 's.json')
    assert.equal(cli(['on', '--settings', deep], c.env).code, 0)
    assert.ok(existsSync(deep))
  } finally {
    chmodSync(locked, 0o755)
    c.done()
  }
})

test('Ctrl-C at the question writes nothing and still says how to stop the stack', { skip: !SCRIPT && 'no script(1) here to give the command a terminal' }, async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset)
  try {
    // exec: the command itself is what the terminal signals, not a shell that would die and take the terminal with it
    const command = `exec ${[process.execPath, CLI, 'start', '--settings', c.file].map(a => `'${a}'`).join(' ')}`
    const out = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let isSent = false
      child.stdout.on('data', d => {
        text += d
        // only once the question is out: the terminal turns the key into the signal
        if (!isSent && text.includes('write these? [y/N] ')) {
          isSent = true
          child.stdin.write('\x03')
        }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 30000)
      child.on('close', () => { clearTimeout(limit); done(text) })
    })).replace(/\r/g, '')
    assert.ok(!existsSync(c.file), out)
    assert.match(out, /nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
    assert.match(out, /^stop the stack: /m)
  } finally {
    close()
    c.done()
  }
})

test('start says a first Docker run pulls only while an image is missing', async () => {
  const c = await startCase('ok')
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, STUB_IMAGES: '1' })
    assert.equal(r.code, 0, r.err + r.out)
    assert.equal(lines(r.out)[0], 'starting the stack with Docker')
  } finally {
    c.done()
  }
})

test('beside a stack partly up that it did not start, start begins no native one and says what to do', async () => {
  const c = await startCase('absent')
  const close = await strangerStack(c.offset, ['grafana'])
  try {
    const r = await cliAsync(['start', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.out, '')
    assert.equal(r.err.trim(), `prometheus, loki, tempo and otelcol already answer, not started by this command, and grafana does not: start the rest where they run (if Docker runs them: docker compose -f ${COMPOSE} up -d), or stop them first (docker compose -f ${COMPOSE} down)`)
    assert.ok(!existsSync(c.file) && !existsSync(join(c.dir, 'data')))
  } finally {
    close()
    c.done()
  }
})

// --- stop: what start did, undone ---

// The command line start printed after `undo: `, run as a person would paste it.
function undoArgs(out) {
  const line = lines(out).find(l => l.startsWith('undo: '))
  assert.ok(line, out)
  const words = line.slice('undo: '.length).split(' ')
  assert.deepEqual(words.slice(0, 2), ['node', 'scripts/grafana.mjs'], line)
  return words.slice(2)
}

// Whether something still listens on the port: a port that cannot be bound is taken.
const taken = port => new Promise(done => {
  const s = createServer().once('error', () => done(true)).listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(false)))
})

const SESSIONS = 'sessions already running keep their export until they end, and skyggn\'s sending until /reload-plugins'
const BEFORE = '{\n    "model": "opus",\n    "env": {\n        "FOO": "1"\n    }\n}\n'

for (const named of [true, false]) {
  test(`start, then the undo line it prints (${named ? 'with --settings' : 'the file from the environment'}), takes the export out and stops the native stack, the collector first, and every file of the data stays`, async () => {
    const c = await startCase('absent')
    const pids = []
    try {
      const data = c.env.SKYGGN_GRAFANA_DATA
      const log = join(c.dir, 'order.log')
      // a native stack of this command's; each service writes down when TERM reached it
      for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), `trap 'echo ${s} >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
      writeFileSync(join(data, '.skyggn-grafana'), '')
      writeFileSync(c.file, BEFORE)
      await pause(200)
      const env = named ? c.env : { ...c.env, SKYGGN_GRAFANA_SETTINGS: c.file }
      const r = await cliAsync(['start', '--yes', ...(named ? ['--settings', c.file] : [])], env)
      assert.equal(r.code, 0, r.err)
      const args = undoArgs(r.out)
      assert.deepEqual(args, named ? ['stop', '--settings', c.file] : ['stop'])
      const added = lines(r.out).filter(l => l.startsWith('  + ')).map(l => l.slice(4, l.indexOf(' = ')))
      assert.ok(added.includes('pluginConfigs.skyggn.options.grafanaUrl'))
      // the stores' data, which stop leaves until a person deletes it (the README's levels: "the data stays")
      storeData(data)
      const kept = dataFiles(data)
      const s = await cliAsync(args, env)
      assert.equal(s.code, 0, s.err)
      assert.equal(s.err, '')
      assert.deepEqual(lines(s.out), [
        `off: ${c.file}`,
        ...added.map(k => `  - ${k}`),
        'stopped prometheus, loki, tempo, otelcol, grafana',
        `data kept in ${data}; node scripts/grafana.mjs reset --yes deletes it`,
        SESSIONS,
      ])
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
      await pause(200)
      for (const p of pids) assert.ok(!running(p), `pid ${p} stopped`)
      assert.equal(readFileSync(log, 'utf8').trim().split('\n')[0], 'otelcol')
      assert.ok(existsSync(join(data, '.skyggn-grafana')), 'the data stays')
      assert.deepEqual(dataFiles(data), kept, 'every file of the data folder stays as it was, but the pids under run/')
      // a second stop finds nothing to do
      const again = await cliAsync(args, env)
      assert.equal(again.code, 0, again.err)
      assert.deepEqual(lines(again.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    } finally {
      killAll(pids)
      c.done()
    }
  })
}

test('stop takes down a stack Docker runs for this compose project, the volumes kept, and the export goes all the same', async () => {
  const c = await startCase('ok')
  try {
    writeFileSync(c.file, BEFORE)
    const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
    const r = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err)
    assert.ok(await taken(c.ports.grafana))
    const s = await cliAsync(undoArgs(r.out), env)
    assert.equal(s.code, 0, s.err)
    const out = lines(s.out)
    assert.equal(out[0], `off: ${c.file}`)
    assert.deepEqual(out.slice(-3), [
      'stopped the Docker stack (compose project mine)',
      `data kept in Docker's volumes; docker compose -p mine -f ${COMPOSE} down -v deletes it`,
      SESSIONS,
    ])
    assert.match(c.docker.log(), new RegExp(`^compose -p mine -f ${COMPOSE} down$`, 'm'))
    assert.doesNotMatch(c.docker.log(), /down -v/)
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    assert.ok(!(await taken(c.ports.grafana)), 'nothing answers')
    const again = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err)
    assert.deepEqual(lines(again.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
    assert.equal(c.docker.log().match(/ down$/gm).length, 1, 'the second stop took nothing down')
    // a down that fails leaves the stack running, and says so with what compose said
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    const failed = await cliAsync(['stop', '--settings', c.file], { ...env, STUB_DOWN_FAIL: '1' })
    assert.equal(failed.code, 1)
    const out2 = lines(failed.out)
    assert.equal(out2[0], `off: ${c.file}`)
    assert.deepEqual(out2.slice(-2), [`still running: docker compose -p mine -f ${COMPOSE} down failed: Error response from daemon: cannot stop container: permission denied`, SESSIONS], failed.out)
    assert.ok(!out2.some(l => l.startsWith('stopped') || l.startsWith('data kept')), failed.out)
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
  } finally {
    c.done()
  }
})

test('beside a stack it cannot stop from here, stop takes the export out, leaves the stack, says what stops it and exits 1', async () => {
  const cases = [
    // once Docker lets the shell in, stop finds the project itself: no project is guessed here
    ['refuse', {}, (g, f) => `still running: the stack at http://127.0.0.1:${g}, not started by this command, and Docker refuses this shell. If Docker runs it: log in again (or run newgrp docker), then node scripts/grafana.mjs stop --settings ${f} again`],
    ['absent', {}, g => `still running: the stack at http://127.0.0.1:${g}, not started by this command: stop it where it was started`],
    ['ok', {}, g => `still running: the stack at http://127.0.0.1:${g}, started neither by this command nor by Docker here: stop it where it was started`],
    ['ok', { other: 'other' }, g => `still running: the stack at http://127.0.0.1:${g}, Docker compose project other, not skyggn-grafana: docker compose -p other -f ${COMPOSE} down stops it`],
    // its own project, answering, with no container `compose ps` lists: named all the same, never called someone else's
    ['ok', { other: 'skyggn-grafana' }, g => `still running: the stack at http://127.0.0.1:${g}, Docker compose project skyggn-grafana: docker compose -p skyggn-grafana -f ${COMPOSE} down stops it`],
  ]
  for (const [mode, { other }, line] of cases) {
    const c = await startCase(mode)
    const close = await strangerStack(c.offset)
    try {
      writeFileSync(c.file, BEFORE)
      assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
      const env = other ? { ...c.env, STUB_OTHER: `${other}:${c.ports.grafana}` } : c.env
      const s = await cliAsync(['stop', '--settings', c.file], env)
      assert.equal(s.code, 1, mode)
      const out = lines(s.out)
      assert.equal(out[0], `off: ${c.file}`, mode)
      assert.deepEqual(out.slice(-2), [line(c.ports.grafana, c.file), SESSIONS], mode)
      assert.ok(!out.includes('nothing was running'), mode)
      assert.equal(readFileSync(c.file, 'utf8'), BEFORE, mode)
      assert.doesNotMatch(c.docker.log(), / down$/m, mode)
      assert.ok(await taken(c.ports.grafana), `${mode}: the stack still runs`)
    } finally {
      close()
      c.done()
    }
  }
})

test('stop with nothing running and nothing on says so in two lines, changes nothing, and again', async () => {
  const c = await startCase('ok')
  try {
    writeFileSync(c.file, BEFORE, { mode: 0o640 })
    const missing = join(c.dir, 'none.json')
    for (const file of [c.file, c.file, missing]) {
      const s = await cliAsync(['stop', '--settings', file], c.env)
      assert.equal(s.code, 0, s.err)
      assert.equal(s.out, `export and sending already off in ${file}\nnothing was running\n`)
    }
    assert.equal(readFileSync(c.file, 'utf8'), BEFORE)
    assert.equal(statSync(c.file).mode & 0o777, 0o640)
    assert.ok(!existsSync(missing) && !existsSync(`${c.file}.before-skyggn-grafana`))
    assert.doesNotMatch(c.docker.log(), / down$/m)
    assert.ok(!existsSync(join(c.dir, 'data')))
  } finally {
    c.done()
  }
})

test('a file that is not JSON, a read-only file and a folder that cannot be written stop it before anything is stopped', { skip: process.getuid?.() === 0 ? 'as root a mode keeps nothing out' : false }, async () => {
  const c = await startCase('ok')
  const pids = []
  const locked = join(c.dir, 'locked')
  try {
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    const on = settingsOn(BEFORE, exportKeys(c.ports.otlpHttp)).text
    mkdirSync(locked)
    const inLocked = join(locked, 's.json')
    writeFileSync(inLocked, on)
    chmodSync(locked, 0o555)
    await pause(200)
    const cases = [
      [c.file, '{bad', 0o644, `${c.file} is not valid JSON: nothing written`],
      [c.file, on, 0o444, `${c.file} is read-only: nothing written`],
      [inLocked, on, null, `${locked} cannot be written: nothing written`],
    ]
    for (const [file, text, mode, line] of cases) {
      if (mode !== null) {
        rmSync(file, { force: true })
        writeFileSync(file, text, { mode })
      }
      // a Docker stack of this project as well: had stop gone on, it would have taken it down
      const s = await cliAsync(['stop', '--settings', file], { ...c.env, STUB_PS: '1' })
      assert.equal(s.code, 1, line)
      assert.equal(s.err.trim(), line)
      assert.equal(s.out, '', line)
      assert.equal(readFileSync(file, 'utf8'), text, line)
      for (const p of pids) assert.ok(running(p), `${line}: pid ${p} still runs`)
    }
    assert.doesNotMatch(c.docker.log(), / down$/m)
    const part = await cliAsync(['stop', '--reports', '--settings', c.file], c.env)
    assert.equal(part.code, 1)
    assert.equal(part.err.trim(), 'stop takes all of on\'s keys out: --reports is not for it (off --reports, --claude-only and --skyggn-only take out a part)')
  } finally {
    chmodSync(locked, 0o755)
    killAll(pids)
    c.done()
  }
})

test('stop names and keeps a value someone changed, takes out the rest, and still stops the stack', async () => {
  const c = await startCase('absent')
  const pids = []
  try {
    const data = c.env.SKYGGN_GRAFANA_DATA
    for (const s of SERVICES) pids.push(startAs(data, s, binOf(c.env.SKYGGN_GRAFANA_CACHE, s), 'while :; do sleep 1; done'))
    const on = JSON.parse(settingsOn('{}\n', exportKeys(c.ports.otlpHttp)).text)
    on.env.OTEL_METRIC_EXPORT_INTERVAL = '60000'
    writeFileSync(c.file, JSON.stringify(on, null, 2) + '\n')
    await pause(200)
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 0, s.err)
    const out = s.out.split('\n')
    assert.equal(out[0], `off: ${c.file}`)
    assert.equal(out.find(l => l.includes('kept')), '  kept env.OTEL_METRIC_EXPORT_INTERVAL = "60000" (not the value on writes)')
    assert.ok(!out.includes('  - env.OTEL_METRIC_EXPORT_INTERVAL'))
    assert.ok(out.includes('stopped prometheus, loki, tempo, otelcol, grafana'))
    assert.deepEqual(JSON.parse(readFileSync(c.file, 'utf8')), { env: { OTEL_METRIC_EXPORT_INTERVAL: '60000' } })
    await pause(200)
    for (const p of pids) assert.ok(!running(p), `pid ${p} stopped`)
    // and the next stop says the kept value is all there is
    const again = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(again.out, `nothing to remove in ${c.file}\n  kept env.OTEL_METRIC_EXPORT_INTERVAL = "60000" (not the value on writes)\nnothing was running\n`)
  } finally {
    killAll(pids)
    c.done()
  }
})

test('stop leaves this compose project alone when it runs on other ports than the command\'s', async () => {
  const c = await startCase('ok')
  try {
    // compose lists a container of the project, and what it publishes is not one of these ports
    const elsewhere = Number(c.ports.grafana) + 7
    const s = await cliAsync(['stop', '--settings', c.file], { ...c.env, STUB_PS: '1', STUB_OTHER: `skyggn-grafana:${elsewhere}` })
    assert.equal(s.code, 0, s.err)
    assert.deepEqual(lines(s.out), [`export and sending already off in ${c.file}`, 'nothing was running'])
    assert.doesNotMatch(c.docker.log(), / down$/m)
  } finally {
    c.done()
  }
})

test('a settings file on made from nothing is removed again by off and by stop; one that was there stays', async () => {
  const c = await startCase('absent')
  try {
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    assert.ok(existsSync(c.file) && !existsSync(`${c.file}.before-skyggn-grafana`))
    assert.equal(cli(['off', '--settings', c.file], c.env).code, 0)
    assert.ok(!existsSync(c.file))
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    const s = await cliAsync(['stop', '--settings', c.file], c.env)
    assert.equal(s.code, 0, s.err)
    assert.ok(!existsSync(c.file))
    // a file that was there, an empty object too, stays a file
    writeFileSync(c.file, '{}\n')
    assert.equal(cli(['on', '--settings', c.file], c.env).code, 0)
    assert.equal(cli(['off', '--settings', c.file], c.env).code, 0)
    assert.equal(readFileSync(c.file, 'utf8'), '{}\n')
  } finally {
    c.done()
  }
})

test('a file made from nothing leaves nothing beside it, and its mark counts only for the file this command wrote', async () => {
  const c = await startCase('absent')
  const beside = () => readdirSync(dirname(c.file)).filter(name => name.startsWith('s.json')).sort()
  const on = () => cli(['on', '--settings', c.file], c.env)
  const off = () => cli(['off', '--settings', c.file], c.env)
  try {
    // an older copy beside a missing file would say there was one: it goes with the first write
    writeFileSync(`${c.file}.before-skyggn-grafana`, 'stale')
    assert.equal(on().code, 0)
    assert.deepEqual(beside(), ['s.json', 's.json.made-by-skyggn-grafana'])
    assert.equal(off().code, 0)
    assert.deepEqual(beside(), [])
    // made by on, removed by hand, and a file of the person's own put there: theirs, copied and kept
    assert.equal(on().code, 0)
    rmSync(c.file)
    const theirs = '{"env":{"CLAUDE_CODE_ENABLE_TELEMETRY":"1"}}\n'
    writeFileSync(c.file, theirs)
    const again = on()
    assert.equal(again.code, 0, again.err)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), theirs)
    assert.ok(!existsSync(`${c.file}.made-by-skyggn-grafana`))
    assert.equal(off().code, 0)
    assert.ok(existsSync(c.file), 'a file the person wrote is never removed')
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), theirs)
    // made by on, then written over by the person with none of on's keys: off has nothing to
    // remove and the mark goes; the next on copies their file
    rmSync(c.file)
    rmSync(`${c.file}.before-skyggn-grafana`)
    assert.equal(on().code, 0)
    writeFileSync(c.file, '{"model":"opus"}\n')
    assert.match(off().out, /^nothing to remove in /m)
    assert.ok(!existsSync(`${c.file}.made-by-skyggn-grafana`))
    assert.equal(on().code, 0)
    assert.equal(readFileSync(`${c.file}.before-skyggn-grafana`, 'utf8'), '{"model":"opus"}\n')
    assert.equal(off().code, 0)
    assert.deepEqual(JSON.parse(readFileSync(c.file, 'utf8')), { model: 'opus' })
    // made by on and added to by on again: still this command's, and off removes it
    rmSync(c.file)
    rmSync(`${c.file}.before-skyggn-grafana`)
    assert.equal(on().code, 0)
    assert.equal(cli(['on', '--reports', '--settings', c.file], c.env).code, 0)
    assert.deepEqual(beside(), ['s.json', 's.json.made-by-skyggn-grafana'])
    assert.equal(off().code, 0)
    assert.deepEqual(beside(), [])
  } finally {
    c.done()
  }
})

test('status names its own stack under Docker, and a stranger\'s as not started by this command', async () => {
  for (const [ps, word] of [['1', '(Docker)'], ['', '(not started by this command)']]) {
    const c = await startCase('ok')
    const close = await strangerStack(c.offset)
    try {
      const r = await cliAsync(['status', '--settings', c.file], { ...c.env, STUB_PS: ps, ...(ps ? { STUB_OTHER: `skyggn-grafana:${c.ports.grafana}` } : {}) })
      assert.equal(r.code, 0, r.err)
      for (const service of SERVICES) assert.ok(lines(r.out).some(l => l.startsWith(service) && l.includes(' up ') && l.endsWith(word)), `${service}: ${r.out}`)
      // and where its data is: Docker's volumes, not the native stack's folder
      const data = lines(r.out).find(l => l.startsWith('data'))
      if (ps) assert.match(data, /^data +Docker's volumes \(compose project skyggn-grafana\)$/)
      else assert.ok(data.endsWith(`${join(c.dir, 'data')} (none yet)`), data)
    } finally {
      close()
      c.done()
    }
  }
})

// With a stack that answers, status asks it between its lines, so the later lines are written
// after `head` has left.
test('a reader that leaves early (| head) ends the command quietly', async () => {
  const dir = scratch()
  const offset = await freeOffset()
  const close = await strangerStack(offset)
  // status asks Docker whose the stack is: a fake one, ahead of bash's own head
  const docker = stubDocker(dir, 'ok')
  try {
    const env = callerEnv({ PATH: `${docker.PATH}:${process.env.PATH}`, COMPOSE_PROJECT_NAME: '', SKYGGN_GRAFANA_CONFIG: NO_CONFIG, SKYGGN_GRAFANA_DATA: join(dir, 'data'), SKYGGN_GRAFANA_OFFSET: offset, SKYGGN_GRAFANA_SETTINGS: join(dir, 's.json') })
    const r = await new Promise(done => {
      const child = spawn('bash', ['-c', `set -o pipefail; "${process.execPath}" "${CLI}" status | head -1`], { env })
      let out = ''
      let err = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { err += d })
      child.on('close', code => done({ code, out, err }))
    })
    assert.equal(r.err, '')
    assert.equal(r.code, 0)
    assert.match(r.out, /^prometheus +up/)
    assert.match(docker.log(), /^compose version$/m)
  } finally {
    close()
    docker.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('help lines its commands up', () => {
  const rows = cli([]).out.split('\n').filter(l => /^ {2}\S/.test(l))
  assert.ok(rows.length >= 8, rows.join('\n'))
  // each command, then its words from the same column
  assert.deepEqual([...new Set(rows.map(l => l.match(/^ {2}\S+(?: \S+)*? {2,}/)?.[0].length))], [16], rows.join('\n'))
})

// --- the stores off: what start and up refuse ---

test('--stores is for start and up and takes on or off; what cannot go with the stores off is refused in one line before anything is read from Docker, written, saved or started', { timeout: 120_000 }, async () => {
  // Docker answers, so a start let through would ask it; the cache's programs are fakes that write down each start
  const c = await alloyCase('ok')
  const s = servedStack(c.dir)
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const url = 'https://otlp.example.test/otlp'
  const remote = { collector: 'alloy', forward: { url, user: '42', tokenFile: c.tokenFile, share: ['usage', 'sessions'] } }
  const off = { ...remote, stores: 'off', way: 'native' }
  const kept = { collector: 'alloy', forward: { ...remote.forward, share: [] } }
  const set = ['--settings', c.file]
  // a preload that has the command run as on another system, nothing else changed
  const as = (platform, arch) => {
    const file = join(c.dir, `as-${platform}-${arch}.mjs`)
    writeFileSync(file, `Object.defineProperty(process, 'platform', { value: '${platform}' })\nObject.defineProperty(process, 'arch', { value: '${arch}' })\n`)
    return file
  }
  const ran = (args, preload) => new Promise(done => {
    const child = spawn(process.execPath, ['--import', pathToFileURL(join(c.dir, 'served.mjs')).href, '--import', pathToFileURL(preload).href, CLI, ...args], { env: callerEnv({ ...c.env }) })
    child.stdin.end()
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
  try {
    for (const [args, saved, line, preload] of [
      [['start', '--stores', 'maybe', ...set], undefined, '--stores takes on or off, not "maybe"'],
      [['up', '--stores', ''], off, '--stores takes on or off, not ""'],
      ...['status', 'down', 'sample', 'reset'].map(w => [[w, '--stores', 'off'], off, '--stores is for start and up']),
      ...['on', 'off', 'stop'].map(w => [[w, '--stores', 'on', ...set], off, '--stores is for start and up']),
      // no remote, or nothing to send it
      [['start', '--stores', 'off', '--yes', ...set], undefined, NO_REMOTE_ALONE],
      [['start', '--stores', 'off', '--yes', ...set], { collector: 'alloy' }, NO_REMOTE_ALONE],
      [['up', '--stores', 'off'], undefined, '--stores off sends to a remote alone: start --stores off --to <address> --user <id>'],
      [['start', '--stores', 'off', '--to', url, '--user', '42', '--share', 'none', ...set], undefined, NOTHING_TO_SEND],
      [['start', '--stores', 'off', '--to', url, '--user', '42', '--yes', ...set], undefined, NOTHING_TO_SEND],
      [['start', '--stores', 'off', '--yes', ...set], kept, NOTHING_TO_SEND],
      [['start', '--stores', 'off', '--share', 'none', '--yes', ...set], remote, NOTHING_TO_SEND],
      [['up', '--stores', 'off'], kept, '--stores off needs something to send: share <groups> picks it'],
      // a new remote with no terminal to ask on: nothing saved to go on with, so the line that names the command is the refusal
      [['start', '--stores', 'off', '--to', url, '--user', '42', ...set], undefined, `nothing forwarded: no terminal to ask on. node scripts/grafana.mjs start --to ${url} --user 42 --share <groups> --stores off --yes forwards`],
      [['start', '--stores', 'off', '--to', url, '--user', '42', '--share', 'usage,sessions', ...set], undefined, `nothing forwarded: no terminal to ask on. node scripts/grafana.mjs start --to ${url} --user 42 --share usage,sessions --stores off --yes forwards`],
      [['start', '--stores', 'off', '--to', 'https://b.example.test/otlp', ...set], kept, 'nothing changed: no terminal to ask on. node scripts/grafana.mjs start --to https://b.example.test/otlp --user 42 --share <groups> --stores off --yes changes it'],
      // what the stores off cannot go with, given or saved
      [['start', '--stores', 'off', '--plain', '--yes', ...set], remote, '--stores off runs alloy alone: not with --plain'],
      [['start', '--plain', '--yes', ...set], off, '--plain runs the stores\' own collector, and they are off: start --stores on --plain'],
      [['up', '--plain'], off, '--plain runs the stores\' own collector, and they are off: up --stores on --plain'],
      [['start', '--local', '--yes', ...set], off, '--local stops forwarding, which leaves alloy alone nothing: stop, or start --stores on --local'],
      [['up', '--local'], off, '--local stops forwarding, which leaves alloy alone nothing: down, or up --stores on --local'],
      [['start', '--keep', '14', '--yes', ...set], off, '--keep is how long the stores keep data, and they are off: start --stores on --keep <days>'],
      [['up', '--stores', 'off', '--keep', '14'], remote, '--keep is how long the stores keep data, and they are off'],
      [['start', '--identity', 'keep', '--yes', ...set], off, '--identity keep gives the stores identity, and they are off; a remote never gets it: start --stores on --identity keep'],
      [['up', '--identity', 'keep'], off, '--identity keep gives the stores identity, and they are off; a remote never gets it: up --stores on --identity keep'],
      [['start', '--stores', 'off', '--identity', 'keep', '--yes', ...set], remote, '--identity keep gives the stores identity, and they are off; a remote never gets it'],
      // identity kept, as the file remembers it, goes to the stores alone
      [['start', '--stores', 'off', '--yes', ...set], { ...remote, identity: 'keep' }, 'identity is kept in the stores (start --identity keep), and they are off: start --identity drop --stores off'],
      [['start', '--stores', 'off', '--docker', '--yes', ...set], remote, '--stores off runs natively, on Linux x86_64 (and Windows in the Linux side): leave out --docker'],
      [['start', '--docker', '--yes', ...set], off, '--stores off runs natively, on Linux x86_64 (and Windows in the Linux side): start --stores on --docker'],
      [['start', '--stores', 'off', '--yes', ...set], { ...remote, way: 'docker' }, '--stores off runs natively, and the stack here runs under Docker: stop, then start --stores off --native; start --stores on --docker goes back to it'],
      [['start', '--yes', ...set], { ...off, way: 'docker' }, '--stores off runs natively, and the stack here runs under Docker: stop, then start --stores off --native; start --stores on --docker goes back to it'],
      // another system: natively on Linux x86_64 alone, and the stack under Docker there
      [['start', '--stores', 'off', '--yes', ...set], remote, '--stores off runs natively on Linux x86_64 alone; start --stores on runs the stack under Docker', as('linux', 'arm64')],
      [['up'], off, '--stores off runs natively on Linux x86_64 alone; on macOS, start --stores on runs the stack under Docker', as('darwin', 'arm64')],
      // a file written by hand that cannot be: named, as every bad file is
      [['start', '--yes', ...set], { stores: 'off' }, `${config}: "stores": "off" sends to a remote alone, and no forward is saved: take "stores" out, or fix it`],
      [['status', ...set], { ...kept, stores: 'off' }, `${config}: "stores": "off" needs something to send, and forward.share is empty: share <groups> picks it, or take "stores" out`],
      [['up'], { ...remote, stores: 'on' }, `${config}: stores must be "off" or left out, not "on"`],
    ]) {
      const said = `${args.join(' ')} on ${JSON.stringify(saved)}${preload ? ` as ${preload}` : ''}`
      rmSync(config, { force: true })
      const text = saved === undefined ? undefined : `${JSON.stringify(saved, null, 2)}\n`
      if (text) writeFileSync(config, text)
      const r = await (preload ? ran(args, preload) : s.run(args, c.env))
      assert.deepEqual([r.code, r.err.trim()], [1, line], `${said}: ${r.out}`)
      assert.equal(r.out, args[0] === 'status' ? r.out : '', said)
      // nothing read from Docker, written, saved or started
      assert.equal(c.docker.log(), '', said)
      assert.equal(text === undefined ? existsSync(config) : readFileSync(config, 'utf8'), text ?? false, said)
      assert.ok(!existsSync(c.file), said)
      assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_DATA), said)
      assert.deepEqual(s.starts(), [], said)
    }
    // another's program on the collector's port, which alloy alone needs: refused before anything is
    // saved, by start (a Docker way remembered too, with the --native its refusal names) and by up
    const close = await strangerStack(c.offset, ['prometheus', 'loki', 'tempo', 'grafana'])
    try {
      const line = `the collector's port ${c.ports.otlpHttp} already answers, not started by this command: stop it first (if Docker runs it: docker compose -f ${COMPOSE} down)`
      const fresh = ['start', '--stores', 'off', '--to', url, '--user', '42', '--share', 'usage,sessions', '--yes', ...set]
      for (const [args, saved] of [[fresh, undefined], [[...fresh, '--native'], { way: 'docker' }], [['start', '--yes', ...set], off], [['up'], off]]) {
        const said = `${args.join(' ')} on ${JSON.stringify(saved)} beside another's collector`
        rmSync(config, { force: true })
        const text = saved === undefined ? undefined : `${JSON.stringify(saved, null, 2)}\n`
        if (text) writeFileSync(config, text)
        const ino = text && statSync(config).ino
        const r = await s.run(args, c.env)
        assert.deepEqual([r.code, r.err.trim(), r.out], [1, line, ''], said)
        assert.equal(text === undefined ? existsSync(config) : readFileSync(config, 'utf8'), text ?? false, said)
        // never written, not even written and put back
        if (text) assert.equal(statSync(config).ino, ino, said)
        assert.ok(!existsSync(c.file), said)
        assert.ok(!existsSync(c.env.SKYGGN_GRAFANA_DATA), said)
        assert.deepEqual(s.starts(), [], said)
        assert.equal(c.docker.log(), '', said)
      }
    } finally {
      close()
    }
  } finally {
    c.done()
  }
})

test('the help names --stores on|off under start, and under up beside the switches it remembers', () => {
  const help = cli([]).out
  assert.ok(help.includes('\n                  --stores on|off  off runs alloy alone on Linux x86_64, sending to the remote: no Prometheus, Loki, Tempo or Grafana here (on unless set, then remembered)\n'), help)
  assert.ok(help.includes('\n                  --identity keep|drop  --machine on|off  --gpu on|off  --stores on|off  as for start, remembered\n'), help)
  // under start, after the switches it follows; under up, before down
  const at = l => help.indexOf(l)
  assert.ok(at('  start ') < at('--stores on|off  off runs') && at('--stores on|off  off runs') < at('\n  stop '))
  assert.ok(at('\n  up ') < at('--stores on|off  as for start') && at('--stores on|off  as for start') < at('\n  down '))
})

// --- a compose project another folder's stack runs under ---

// Compose runs a project by its name whichever folder hands it the files: start under Docker asks
// which folder the project's containers were made from, and refuses another's.
const runsElsewhere = (folder, file) => `compose project mine runs the stack of another folder, ${folder}: node scripts/grafana.mjs stop --settings ${file} takes it down from here and keeps its data, then start runs it from this folder`
const madeElsewhere = folder => `compose project mine holds the containers of another folder, ${folder}: docker compose -p mine -f ${COMPOSE} down takes them down and keeps their data, then start runs the stack from this folder`
const upsIn = c => c.docker.log().split('\n').filter(l => / up -d /.test(l)).length
const volumesOf = c => spawnSync(join(c.dir, 'bin', 'docker'), ['volume', 'ls', '--filter', 'name=mine_', '--format', '{{.Name}}'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort()

test('under Docker, start refuses a compose project another folder\'s stack runs on these ports before anything is written, saved or started; stop from here takes it down, its data kept, and start then runs it from this folder', async () => {
  const c = await startCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  try {
    // another clone's stack: up under this project on these ports, its containers made from its folder
    assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).code, 0)
    const other = join(c.dir, 'other-clone', 'grafana')
    mkdirSync(other, { recursive: true })
    c.docker.madeIn(other, 'mine')
    rmSync(c.file)
    rmSync(config)
    const ups = upsIn(c)
    const volumes = volumesOf(c)
    assert.deepEqual(volumes, ['mine_grafana', 'mine_loki', 'mine_prometheus', 'mine_tempo'])
    for (const args of [['start', '--yes'], ['start'], ['start', '--docker', '--yes'], ['start', '--keep', '30', '--yes']]) {
      const r = await cliAsync([...args, '--settings', c.file], env)
      assert.deepEqual([r.code, r.err.trim(), r.out], [1, runsElsewhere(other, c.file), ''], args.join(' '))
      assert.ok(!existsSync(c.file) && !existsSync(config) && !existsSync(join(c.dir, 'data')), args.join(' '))
      assert.equal(upsIn(c), ups, args.join(' '))
    }
    assert.match(c.docker.log(), /^ps -a --filter label=com\.docker\.compose\.project=mine --format \{\{\.Label "com\.docker\.compose\.project\.working_dir"\}\}$/m)
    // the way on: stop from here takes the project down by its name and keeps its volumes
    const s = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(s.code, 0, s.err + s.out)
    assert.ok(lines(s.out).includes('stopped the Docker stack (compose project mine)'), s.out)
    assert.ok(lines(s.out).includes(`data kept in Docker's volumes; docker compose -p mine -f ${COMPOSE} down -v deletes it`), s.out)
    assert.match(c.docker.log(), new RegExp(`^compose -p mine -f ${COMPOSE} down$`, 'm'))
    assert.doesNotMatch(c.docker.log(), /down -v/)
    assert.deepEqual(volumesOf(c), volumes)
    // then start runs it from this folder, on the same volumes
    const again = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.match(lines(again.out)[0], /^starting the stack with Docker/)
    assert.equal(upsIn(c), ups + 1)
    assert.deepEqual(volumesOf(c), volumes)
    // made from here now: a start beside it says the stack is up under Docker
    const asked = c.docker.log().split('\n').length
    const third = await cliAsync(['start', '--yes', '--settings', c.file], env)
    assert.equal(third.code, 0, third.err + third.out)
    assert.equal(lines(third.out)[0], 'stack already up (Docker)')
    // whose the stack on these ports is, asked of Docker once in the run, though start asks before it saves and again as it starts
    const calls = c.docker.log().split('\n').slice(asked - 1)
    for (const q of ['compose version', 'info --format {{.ServerVersion}}', 'compose -p mine -f ' + COMPOSE + ' ps -q']) assert.equal(calls.filter(l => l === q).length, 1, `${q}: ${calls.join(' | ')}`)
    assert.equal(calls.filter(l => l.startsWith('ps --format')).length, 1, calls.join(' | '))
  } finally {
    c.done()
  }
})

test('under Docker, start refuses a compose project whose containers another folder made, none running here, that folder gone too; compose\'s down takes them away, its data kept, where stop from here takes nothing down', async () => {
  for (const gone of [false, true]) {
    const c = await startCase('ok')
    const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
    const config = c.env.SKYGGN_GRAFANA_CONFIG
    const said = gone ? 'a folder that is gone' : 'another folder'
    try {
      // a clone moved away, or another clone's containers stopped: made there, running nowhere
      const other = join(c.dir, gone ? 'moved-away' : 'other-clone', 'grafana')
      if (!gone) mkdirSync(other, { recursive: true })
      c.docker.madeIn(other, 'mine')
      for (const args of [['start', '--yes'], ['start']]) {
        const r = await cliAsync([...args, '--settings', c.file], env)
        assert.deepEqual([r.code, r.err.trim(), r.out], [1, madeElsewhere(other), ''], `${said}: ${args.join(' ')}`)
        assert.ok(!existsSync(c.file) && !existsSync(config) && !existsSync(join(c.dir, 'data')), said)
        // nothing pulled, nothing started
        assert.doesNotMatch(c.docker.log(), / up -d| config --images|^image /m, said)
      }
      // stop from here takes nothing down: none of the project runs on these ports
      const s = await cliAsync(['stop', '--settings', c.file], env)
      assert.equal(s.code, 0, s.err + s.out)
      assert.doesNotMatch(c.docker.log(), / down$/m, said)
      assert.equal((await cliAsync(['start', '--yes', '--settings', c.file], env)).err.trim(), madeElsewhere(other), said)
      // the line's own command does, and start then runs the stack from this folder
      const d = spawnSync(join(c.dir, 'bin', 'docker'), ['compose', '-p', 'mine', '-f', COMPOSE, 'down'], { encoding: 'utf8' })
      assert.equal(d.status, 0, d.stderr)
      const again = await cliAsync(['start', '--yes', '--settings', c.file], env)
      assert.equal(again.code, 0, again.err + again.out)
      assert.match(lines(again.out)[0], /^starting the stack with Docker/, said)
      assert.equal(upsIn(c), 1, said)
    } finally {
      c.done()
    }
  }
})

test('under Docker, start refuses a compose project another folder\'s stack runs on other ports: compose\'s down takes it away, its data kept, and the line says what a stack of this folder\'s beside it needs', async () => {
  const c = await startCase('ok')
  // the project's containers run (compose ps lists one), made from another clone, published on none of these ports
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', STUB_PS: '1' }
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  try {
    const other = join(c.dir, 'other-clone', 'grafana')
    mkdirSync(other, { recursive: true })
    c.docker.madeIn(other, 'mine')
    const line = `compose project mine runs the stack of another folder, ${other}, not on this command's ports: docker compose -p mine -f ${COMPOSE} down takes it down and keeps its data, then start runs the stack from this folder; beside it, this folder's needs a compose project of its own (COMPOSE_PROJECT_NAME)`
    for (const args of [['start', '--yes'], ['start']]) {
      const r = await cliAsync([...args, '--settings', c.file], env)
      assert.deepEqual([r.code, r.err.trim(), r.out], [1, line, ''], args.join(' '))
      assert.ok(!existsSync(c.file) && !existsSync(config) && !existsSync(join(c.dir, 'data')), args.join(' '))
      assert.doesNotMatch(c.docker.log(), / up -d| config --images|^image /m)
    }
    // stop from here takes nothing down: none of the project runs on these ports
    const s = await cliAsync(['stop', '--settings', c.file], env)
    assert.equal(s.code, 0, s.err + s.out)
    assert.doesNotMatch(c.docker.log(), / down$/m)
  } finally {
    c.done()
  }
})

test('under Docker, start goes on as with no containers beside containers made from this folder, or from a link to it, with none, and when Docker cannot say', async () => {
  const runs = {}
  for (const kind of ['none', 'here', 'link', 'cannot say']) {
    const c = await startCase('ok')
    try {
      const folder = join(ROOT, 'grafana')
      if (kind === 'here') c.docker.madeIn(folder, 'mine')
      if (kind === 'link') {
        symlinkSync(folder, join(c.dir, 'linked'))
        c.docker.madeIn(join(c.dir, 'linked'), 'mine')
      }
      // a question that fails reads as no containers at all, whatever they were made from
      if (kind === 'cannot say') c.docker.madeIn(join(c.dir, 'other-clone', 'grafana'), 'mine')
      const r = await cliAsync(['start', '--yes', '--settings', c.file], { ...c.env, COMPOSE_PROJECT_NAME: 'mine', ...(kind === 'cannot say' ? { STUB_PS_A_FAIL: '1' } : {}) })
      assert.equal(r.code, 0, `${kind}: ${r.err}${r.out}`)
      // the same lines, the same files and the same questions of Docker, whatever the scratch folder and ports
      const plain = text => Object.entries(c.ports).reduce((t, [k, v]) => t.replaceAll(`:${v}`, `:<${k}>`).replaceAll(`=${v} `, `=<${k}> `), text.replaceAll(c.dir, '<dir>').replace(/ready in \d+ s/g, 'ready in N s'))
      runs[kind] = { code: r.code, err: r.err, out: plain(r.out), log: plain(c.docker.log()), settings: plain(readFileSync(c.file, 'utf8')), config: readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8') }
      assert.match(runs[kind].log, /^ps -a --filter label=com\.docker\.compose\.project=mine /m, kind)
      assert.match(runs[kind].log, / up -d /, kind)
    } finally {
      c.done()
    }
  }
  for (const kind of ['here', 'link', 'cannot say']) assert.deepEqual(runs[kind], runs.none, kind)
})
