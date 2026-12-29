// Forwarding a copy to a remote: what Docker's override is handed, a change of list, Alloy's own
// port, the questions start --to asks, a queue for each remote and list, share, reset, stop and
// --local with Alloy, the token file under status, and a stack at a high offset. Alloy as the
// collector is in grafana-collector.spec.mjs. The fakes are in grafana-fakes.mjs; nothing here
// reaches the network.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { alloyOf, PORTS, SERVICES, ports, size, queueName, forwardQuestion, readContract, shareList, carried, alloyText, aloneLines } from '../lib/grafana.mjs'
import { CLI, callerEnv } from './fakes.mjs'
import {
  NO_CONFIG, cliAsync, COMPOSE, startCase, lines, SCRIPT, servedStack, COMPOSE_ALLOY, alloyCase, procText, pidOf, exeOf, stopServed, REFUSED_METRICS,
  waitingMetrics, envOf,
} from './grafana-fakes.mjs'

// this machine's builds and downloads, as SYSTEMS has them
const ALLOY = alloyOf()

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// The command in these specs never reads a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

// --- forwarding a copy to a remote: the lists of groups, their queues, and share ---

test('under Docker, forwarding is handed to the override as the address, the user and the token file\'s path, never the token', async () => {
  const c = await alloyCase('ok')
  // what the stub's Alloy port answers on /metrics: nothing until the file is written
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', SKYGGN_SPEC_METRICS: metrics }
  const remote = 'https://otlp.example.test/otlp'
  const queue = queueName({ url: remote, user: '42', share: ['usage', 'sessions'] })
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    const up = c.docker.log().split('\n').find(l => l.includes(' up -d '))
    assert.ok(up.startsWith(`compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} up -d `), up)
    assert.ok(up.endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue}`), up)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`forward      ${remote} as 42, sends usage, sessions; token in ${c.tokenFile}`), st.out)
    assert.ok(lines(st.out).includes(`  state      unknown: alloy on 127.0.0.1:${c.alloyPort} has no forwarding running`), st.out)
    writeFileSync(metrics, REFUSED_METRICS)
    const told = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(told.out).includes(`  waiting    474 B in Docker's volume mine_alloy (${queue})`), told.out)
    assert.ok(lines(told.out).includes(`  refused    the token, 6 records dropped (HTTP 401): put a valid one in ${c.tokenFile}`), told.out)
    // --local under Docker: the label changes, compose runs again, the volume keeps what waits
    const l = await cliAsync(['start', '--local', '--settings', c.file], env)
    assert.equal(lines(l.out)[1], 'forwarding stops: restarting alloy, the stores stay up')
    // reset acts on the native data alone: under Docker the line names what deletes the volume
    assert.equal(lines(l.out)[2], `474 B for ${remote} as 42 (usage, sessions) stays in Docker's volume mine_alloy (${queue}): start --to ${remote} --user 42 --share usage,sessions sends it, docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it with all the stack's data, every queue too`)
    assert.doesNotMatch(l.out, /reset --yes/)
    assert.ok(c.docker.log().split('\n').filter(x => x.includes(' up -d ')).at(-1).endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=local.alloy`))
    // the token, as itself or as the remote's header would carry it, in nothing docker was handed
    const b64 = [Buffer.from(`42:${c.token}`).toString('base64'), Buffer.from(c.token).toString('base64')]
    assert.match(c.docker.envLog(), /SKYGGN_GRAFANA_FORWARD_TOKEN_FILE=/)
    for (const text of [c.docker.log(), c.docker.envLog(), r.out, st.out, told.out, l.out]) {
      for (const t of [c.token, ...b64]) assert.ok(!text.includes(t))
    }
  } finally {
    c.done()
  }
})

test('under Docker, a change of list renders the one file in the data folder, hands the override its folder and the list\'s queue, changes the collector\'s label alone, and tells what waits in the old one', async () => {
  const c = await alloyCase('ok')
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine', SKYGGN_SPEC_METRICS: metrics }
  const data = c.env.SKYGGN_GRAFANA_DATA
  const conf = join(data, 'conf-alloy')
  const remote = 'https://otlp.example.test/otlp'
  const queue = share => queueName({ url: remote, user: '42', share })
  const lastUp = () => c.docker.log().split('\n').filter(x => x.includes(' up -d ')).at(-1)
  // the label of each service, as the last up handed it to compose
  const sums = () => Object.fromEntries(c.docker.envLog().split(/\n(?=\S)/).filter(b => /^compose .* up -d/.test(b)).at(-1).split('\n')
    .filter(l => l.startsWith('  SKYGGN_GRAFANA_CONF_')).map(l => [l.slice(22, l.indexOf('=')).toLowerCase(), l.slice(l.indexOf('=') + 1)]))
  const handed = name => c.docker.envLog().split(/\n(?=\S)/).filter(b => /^compose .* up -d/.test(b)).at(-1).split('\n').find(l => l.startsWith(`  ${name}=`))?.slice(name.length + 3)
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lastUp().endsWith(`ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue(['usage', 'sessions'])}`), lastUp())
    // the folder, never one file: it holds the rendered file alone, 750 and 640, in the data folder with its mark
    assert.equal(handed('SKYGGN_GRAFANA_ALLOY_CONF_DIR'), conf)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    assert.equal(statSync(conf).mode & 0o777, 0o750)
    assert.equal(statSync(join(conf, 'forward.alloy')).mode & 0o777, 0o640)
    assert.ok(existsSync(join(data, '.skyggn-grafana')))
    assert.match(readFileSync(join(conf, 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: usage, sessions\./m)
    const before = sums()
    writeFileSync(metrics, REFUSED_METRICS)
    // a loss: told, not asked; compose recreates the collector alone, its label the new list's
    const n = await cliAsync(['start', '--share', 'sessions', '--settings', c.file], env)
    assert.equal(n.code, 0, n.err + n.out)
    assert.equal(lines(n.out)[1], 'usage stops: restarting alloy, the stores stay up')
    assert.ok(lines(n.out).includes(`474 B for ${remote} as 42 (usage, sessions) stays in Docker's volume mine_alloy (${queue(['usage', 'sessions'])}): share usage,sessions sends it, docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down -v deletes it with all the stack's data, every queue too`), n.out)
    assert.ok(lastUp().endsWith(`ALLOY_CONFIG=forward.alloy FORWARD_URL=${remote} FORWARD_USER=42 FORWARD_TOKEN_FILE=${c.tokenFile} FORWARD_QUEUE=${queue(['sessions'])}`), lastUp())
    assert.notEqual(queue(['sessions']), queue(['usage', 'sessions']))
    const after = sums()
    assert.deepEqual(SERVICES.filter(svc => after[svc] !== before[svc]), ['otelcol'])
    assert.match(readFileSync(join(conf, 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: sessions\./m)
    // the same list again, in another order: nothing runs compose
    const ups = c.docker.log().split('\n').filter(x => x.includes(' up -d ')).length
    const same = await cliAsync(['start', '--share', 'sessions', '--settings', c.file], env)
    assert.equal(same.code, 0, same.err + same.out)
    assert.equal(c.docker.log().split('\n').filter(x => x.includes(' up -d ')).length, ups)
    // share none: the remote is kept, local.alloy alone in the folder, nothing of the remote handed
    const none = await cliAsync(['start', '--share', 'none', '--settings', c.file], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.deepEqual(readdirSync(conf), ['local.alloy'])
    assert.equal(readFileSync(join(conf, 'local.alloy'), 'utf8'), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
    assert.ok(lastUp().endsWith(` ALLOY_PORT=${c.alloyPort} ALLOY_CONFIG=local.alloy`), lastUp())
    assert.equal(handed('SKYGGN_GRAFANA_FORWARD_LABEL'), '')
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    assert.ok(lines(none.out).includes(`a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`), none.out)
    // compose failing: the folder still holds the file the running container names, as it was, and
    // the config file says what runs; through share and through start, to another file name and to the same
    const config = c.env.SKYGGN_GRAFANA_CONFIG
    const local = readFileSync(join(conf, 'local.alloy'), 'utf8')
    const failing = { ...env, STUB_UP_FAIL: '1' }
    const failed = `docker compose up failed: Error response from daemon: Bind for 127.0.0.1:1 failed: port is already allocated; ${config} and ${conf} put back as they were`
    for (const args of [['share', 'usage,sessions', '--yes'], ['start', '--share', 'usage,sessions', '--yes', '--settings', c.file]]) {
      const text = readFileSync(config, 'utf8')
      const r = await cliAsync(args, failing)
      assert.equal(r.code, 1, r.out)
      assert.equal(r.err.trim(), failed, args.join(' '))
      assert.deepEqual(readdirSync(conf), ['local.alloy'], args.join(' '))
      assert.equal(readFileSync(join(conf, 'local.alloy'), 'utf8'), local)
      assert.equal(readFileSync(config, 'utf8'), text, args.join(' '))
    }
    // once compose goes through, the other file goes
    assert.equal((await cliAsync(['share', 'usage,sessions', '--yes'], env)).code, 0)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    const wide = readFileSync(join(conf, 'forward.alloy'), 'utf8')
    const held = readFileSync(config, 'utf8')
    const narrower = await cliAsync(['share', 'sessions'], failing)
    assert.equal(narrower.err.trim(), failed)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    assert.equal(readFileSync(join(conf, 'forward.alloy'), 'utf8'), wide)
    assert.equal(readFileSync(config, 'utf8'), held)
    // reset beside this project's Docker stack deletes nothing: its collector mounts the folder
    const down = `docker compose -p mine -f ${COMPOSE} -f ${COMPOSE_ALLOY} down`
    const dry = await cliAsync(['reset'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.ok(dry.out.trim().startsWith(`the Docker stack runs (compose project mine), its collector reading ${conf}: reset deletes nothing while it runs; `), dry.out)
    assert.ok(dry.out.trim().endsWith(`; ${down} stops it, then reset --yes deletes in ${data}: .skyggn-grafana, conf-alloy`), dry.out)
    const yes = await cliAsync(['reset', '--yes'], env)
    assert.equal(yes.code, 1, yes.out)
    assert.equal(yes.err.trim(), `the Docker stack runs (compose project mine), its collector reading ${conf}: nothing deleted; ${down} stops it, then reset --yes deletes ${data}`)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    // once it is down, reset deletes the folder
    c.docker.stop()
    const gone = await cliAsync(['reset', '--yes'], env)
    assert.equal(gone.code, 0, gone.err)
    assert.ok(!existsSync(data))
  } finally {
    c.done()
  }
})

test('under Docker, share and label beside a compose project another folder\'s stack runs remember what they set and restart nothing, and the next start refuses the project', async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const remote = 'https://otlp.example.test/otlp'
  const ups = () => c.docker.log().split('\n').filter(l => / up -d /.test(l)).length
  try {
    const r = await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    // the same stack, its containers made from another clone's folder
    const other = join(c.dir, 'other-clone', 'grafana')
    mkdirSync(other, { recursive: true })
    c.docker.madeIn(other, 'mine')
    const before = ups()
    const s = await cliAsync(['share', 'sessions', '--yes'], env)
    assert.equal(s.code, 0, s.err + s.out)
    const away = `; a start from here first needs the stack of ${other} taken down, as start says`
    assert.deepEqual(lines(s.out), [`remembered: the next start sends sessions; until then the running collector sends what it did${away}`])
    assert.deepEqual(c.saved().forward.share, ['sessions'])
    const l = await cliAsync(['label', 'desk'], env)
    assert.equal(l.code, 0, l.err + l.out)
    assert.deepEqual(lines(l.out), [`label desk remembered, as service.instance.id: the next start sends it${away}`])
    assert.equal(c.saved().forward.label, 'desk')
    assert.equal(ups(), before)
    const line = `compose project mine runs the stack of another folder, ${other}: node scripts/grafana.mjs stop --settings ${c.file} takes it down from here and keeps its data, then start runs it from this folder`
    const saved = readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
    const other7 = ['start', '--to', 'https://otlp.other.example.test/otlp', '--user', '7']
    // with no terminal, after what needs no Docker: a new remote's no-terminal line comes first
    for (const [args, out] of [
      [['start', '--yes'], ''],
      // a new remote with --yes and no list: nothing chosen is said only once start goes on
      [[...other7, '--yes'], ''],
      [[...other7, '--share', 'sessions'], `nothing changed: no terminal to ask on. node scripts/grafana.mjs ${other7.join(' ')} --share sessions --label desk --yes changes it\n`],
    ]) {
      const again = await cliAsync([...args, '--settings', c.file], env)
      assert.deepEqual([again.code, again.out, again.err.trim()], [1, out, line], args.join(' '))
      assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), saved, args.join(' '))
      assert.equal(ups(), before)
    }
    // on a terminal, before the question a new remote would be asked
    if (SCRIPT) {
      const command = `exec ${[process.execPath, CLI, ...other7, '--settings', c.file].map(a => `'${a}'`).join(' ')}`
      const said = (await new Promise(done => {
        const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv(env) })
        let text = ''
        child.stdout.on('data', d => { text += d })
        const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
        child.on('close', () => { clearTimeout(limit); done(text) })
      })).replace(/\r/g, '')
      assert.deepEqual(lines(said), [line], said)
      assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), saved)
      assert.equal(ups(), before)
    }
  } finally {
    c.done()
  }
})

test('Alloy\'s own port taken is refused in one line, naming the variable that moves it', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const blocker = createServer().listen(c.alloyPort, '127.0.0.1')
  try {
    await new Promise(done => blocker.once('listening', done))
    const r = await s.run(['up', '--alloy'], c.env)
    assert.equal(r.code, 1)
    assert.equal(r.err.trim(), `port ${c.alloyPort} for alloy is in use (SKYGGN_GRAFANA_ALLOY_PORT moves it, SKYGGN_GRAFANA_OFFSET moves all)`)
    assert.equal(c.saved(), undefined)
    const moved = await s.run(['up', '--alloy'], { ...c.env, SKYGGN_GRAFANA_ALLOY_PORT: String(c.alloyPort + 1) })
    assert.equal(moved.code, 0, moved.err)
    assert.ok(procText(pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol'), 'cmdline').includes(`--server.http.listen-addr=127.0.0.1:${c.alloyPort + 1}`))
  } finally {
    blocker.close()
    await stopServed(c)
  }
})

// The command on a terminal (script(1)), handed `answer` once it asks: what it printed, \r taken out.
// A line said right after a question on the same line, or on one of its own.
const saidAfter = (out, question, line) => out.split('\n').some(l => l === line || l === `${question}${line}`)
// What start says of a remote kept with the empty list picked at send which?, the stores on.
const NOTHING_GOES = (url, user) => `nothing goes to ${url} as ${user}: the remote is kept with no groups; node scripts/grafana.mjs share <groups> picks what goes`
const onTerminal = (c, args, answer) => new Promise(done => {
  const command = [process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')
  const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
  let text = ''
  child.stdout.on('data', d => { text += d })
  const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
  child.on('close', () => { clearTimeout(limit); done(text.replace(/\r/g, '')) })
  child.stdin.write(`${answer}\n`)
})

test('a first start --to asks which groups: the remote\'s lines, the drawn groups, the others under one heading, the question; a typed list is saved, blank saves the remote with none and says nothing goes to it, an unknown name is refused with the ten names', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39994/otlp'
  const contract = readContract(ROOT)
  const row = g => `  ${g.name.padEnd(14)}${g.line}`
  const drawn = contract.groups.filter(g => g.drawn)
  const rest = contract.groups.filter(g => !g.drawn)
  // the question as a person reads it, the remote's lines first (the lib's own spec pins them)
  const asked = [
    ...forwardQuestion({ url: remote, user: '42', tokenFile: c.tokenFile, share: [] }),
    ...drawn.map(row), 'no dashboard reads these:', ...rest.map(row),
  ]
  const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
  const GROUPS = 'the groups are usage, sessions, requests, agents, tools, prompts, productivity, detail, machine, names'
  try {
    // eight first, each read by a shipped panel (to draw, or for more as names is); productivity and
    // detail, which none reads, under the heading
    assert.deepEqual(drawn.map(g => g.name), ['usage', 'sessions', 'requests', 'agents', 'tools', 'prompts', 'machine', 'names'])
    assert.deepEqual(rest.map(g => g.name), ['productivity', 'detail'])
    assert.equal(asked.length, 6 + contract.groups.length + 1)
    assert.equal((await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)).code, 0)
    const args = ['start', '--to', remote, '--user', '42', '--settings', c.file]
    // Ctrl-C at the question is no answer: nothing saved, the plain collector goes on as it was
    const plain = pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol')
    const command = `exec ${[process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')}`
    const cut = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let sent = false
      child.stdout.on('data', d => {
        text += d
        if (!sent && text.includes(QUESTION)) { sent = true; child.stdin.write('\x03') }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
      child.on('close', () => { clearTimeout(limit); done(text) })
    })).replace(/\r/g, '')
    assert.ok(lines(cut).includes(`nothing forwarded: node scripts/grafana.mjs start --to ${remote} --user 42 --share <groups> --yes forwards later`), cut)
    assert.doesNotMatch(cut, /nothing chosen|becomes alloy|a remote is kept/)
    assert.equal(c.saved()?.forward, undefined, cut)
    assert.equal(pidOf(c.env.SKYGGN_GRAFANA_DATA, 'otelcol'), plain)
    assert.ok(exeOf(plain).endsWith('/otelcol'))
    // an unknown name, a need left out, alone, a token: refused with its line, nothing saved
    for (const [answer, line] of [
      ['glc_madeup_answer_value', `a group is not a token: the token goes in ${c.tokenFile} (node scripts/grafana.mjs token puts it there)`],
      ['nope', `no group "nope": ${GROUPS}`],
      ['usage', 'usage needs sessions: its totals add up per session'],
      ['names', 'names alone sends nothing: it adds the real names to what other groups send'],
      ['usage,usage,sessions', 'usage is named twice'],
    ]) {
      const out = await onTerminal(c, args, answer)
      // the terminal echoes what was typed before the command reads it
      const shown = out.slice(0, out.indexOf(QUESTION)).trim().split('\n').filter((l, i) => !(i === 0 && l === answer))
      assert.deepEqual(shown, asked, `${answer}: ${out}`)
      assert.equal(out.split(QUESTION).length, 2, out)
      assert.ok(saidAfter(out, QUESTION, line), `${answer}: ${out}`)
      assert.equal(c.saved()?.forward, undefined, `${answer}: ${out}`)
    }
    // blank: the remote is saved with nothing sent, and the next line says so by its address
    const blank = await onTerminal(c, args, '')
    assert.ok(saidAfter(blank, QUESTION, NOTHING_GOES(remote, 42)), blank)
    // the first thing said after the question (the terminal echoed the blank line before it was asked)
    assert.equal(blank.slice(blank.indexOf(QUESTION) + QUESTION.length).split('\n')[0], NOTHING_GOES(remote, 42), blank)
    assert.ok(!blank.includes('nothing chosen'), blank)
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    assert.match(blank, new RegExp(`^a remote is kept, ${remote.replace(/[./]/g, '\\$&')} as 42, and sent nothing: share <groups> picks what goes$`, 'm'))
    // the same remote again is no first start: not asked
    const same = await onTerminal(c, args, 'usage,sessions')
    assert.ok(!same.includes(QUESTION), same)
    assert.deepEqual(c.saved().forward.share, [])
    // another user is a new remote: asked again; a typed list, spaces and capitals tidied, is the yes
    const typed = await onTerminal(c, ['start', '--user', '43', '--settings', c.file], ' Sessions , usage ')
    assert.equal(typed.split(QUESTION).length, 2, typed)
    assert.deepEqual(c.saved().forward, { url: remote, user: '43', tokenFile: c.tokenFile, share: ['usage', 'sessions'] })
    assert.match(typed, new RegExp(`^forwarding a copy to ${remote.replace(/[./]/g, '\\$&')} as 43: usage, sessions; start --local stops it$`, 'm'))
    assert.ok(!typed.includes('nothing chosen'), typed)
    assert.ok(!typed.includes('nothing goes'), typed)
    // --yes on a new remote with no list: the empty list, said as it always was, the address not
    const yes = await s.run(['start', '--user', '44', '--yes', '--settings', c.file], c.env)
    assert.equal(yes.code, 0, yes.err + yes.out)
    assert.equal(lines(yes.out)[0], 'nothing chosen: share <groups> picks what goes', yes.out)
    assert.ok(!yes.out.includes('nothing goes'), yes.out)
    assert.deepEqual(c.saved().forward, { url: remote, user: '44', tokenFile: c.tokenFile, share: [] })
  } finally {
    await stopServed(c)
  }
})

// The line of a blank answer waits for what start refuses after the question: it never says a remote
// is kept that a later refusal stopped. Here Alloy's port, read only once Alloy is the collector.
test('on a terminal, a blank answer that a later refusal stops: the refusal alone follows the question, and nothing goes is not said', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39994/otlp'
  const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
  try {
    const bad = { ...c, env: { ...c.env, SKYGGN_GRAFANA_ALLOY_PORT: 'twelve' } }
    const blank = await onTerminal(bad, ['start', '--native', '--to', remote, '--user', '42', '--settings', c.file], '')
    assert.ok(blank.includes(QUESTION), blank)
    assert.equal(blank.slice(blank.indexOf(QUESTION) + QUESTION.length).trim(), 'SKYGGN_GRAFANA_ALLOY_PORT must be a whole number, not "twelve"', blank)
    assert.doesNotMatch(blank, /nothing goes|nothing chosen|a remote is kept/)
    assert.equal(c.saved(), undefined)
    assert.deepEqual(s.starts(), [])
  } finally {
    await stopServed(c)
  }
})

test('on a terminal, a Ctrl-D at start --to\'s first question ends the input: the next question is answered at once as at its end, a no, and start goes on to its last lines', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39994/otlp'
  const QUESTION = 'send which? (blank: nothing; for example usage,sessions,requests) '
  try {
    assert.equal((await s.run(['start', '--native', '--yes', '--settings', c.file], c.env)).code, 0)
    // another settings file, without the keys: start asks to write them after the groups
    const other = join(c.dir, 'other-settings.json')
    const command = `exec ${[process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, 'start', '--to', remote, '--user', '42', '--settings', other].map(a => `'${a}'`).join(' ')}`
    let code
    const out = (await new Promise(done => {
      const child = spawn(SCRIPT, ['-qec', command, '/dev/null'], { env: callerEnv({ ...c.env }) })
      let text = ''
      let sent = false
      child.stdout.on('data', d => {
        text += d
        if (!sent && text.includes(QUESTION)) { sent = true; setTimeout(() => child.stdin.write('\x04'), 200) }
      })
      const limit = setTimeout(() => child.kill('SIGKILL'), 60000)
      child.on('close', exit => { clearTimeout(limit); code = exit; done(text) })
    })).replace(/\r/g, '')
    // end of input at which: blank, and nothing goes to the remote, said by its address
    assert.ok(saidAfter(out, QUESTION, NOTHING_GOES(remote, 42)), out)
    // the next question shown and answered at once, as a no
    assert.match(out, /^write these\? \[y\/N\] $/m)
    assert.match(out, /^nothing written: node scripts\/grafana\.mjs on --settings .* writes it later$/m)
    assert.equal(existsSync(other), false)
    assert.match(out, /^stop the stack: node scripts\/grafana\.mjs stop --settings \S+$/m)
    assert.equal(code, 0)
  } finally {
    await stopServed(c)
  }
})

test('on a terminal, a list that gains a group asks, naming what starts and what stops: n changes nothing, y saves it', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39990/otlp'
  const line = name => readContract(ROOT).groups.find(g => g.name === name).line
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], c.env)).code, 0)
    for (const [answer, changes] of [['n', false], ['', false], ['y', true]]) {
      const out = await onTerminal(c, ['start', '--share', 'usage,sessions,requests', '--settings', c.file], answer)
      const at = out.indexOf('send these? [y/N] ')
      assert.ok(at > 0, out)
      assert.deepEqual(out.slice(0, at).split('\n').slice(-3, -1), [`  starts   requests: ${line('requests')}`, '  stops    tools'], out)
      assert.equal(out.match(/\[y\/N\]/g).length, 1, out)
      assert.deepEqual(c.saved().forward.share, changes ? ['usage', 'sessions', 'requests'] : ['usage', 'sessions', 'tools'], `${answer}: ${out}`)
      if (changes) assert.match(out, /^requests starts and tools stops: restarting alloy, the stores stay up$/m)
      else assert.ok(saidAfter(out, 'send these? [y/N] ', 'nothing changed: node scripts/grafana.mjs start --share usage,sessions,requests --yes changes it'), out)
    }
    // up never asks, and takes no list
    const u = await onTerminal(c, ['up'], 'y')
    assert.ok(!u.includes('[y/N]'), u)
    const refused = await s.run(['up', '--share', 'usage,sessions'], c.env)
    assert.equal(refused.err.trim(), '--share is for start: up takes what start remembered')
  } finally {
    await stopServed(c)
  }
})

test('what waits for one remote stays in its own queue when forwarding moves to another, named truly, and goes only to it', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(2000))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39993/otlp'
  const b = 'http://127.0.0.1:39992/otlp'
  const qa = join(data, 'alloy', queueName({ url: a, user: '42', share: ['usage', 'sessions'] }))
  const qb = join(data, 'alloy', queueName({ url: b, user: '42', share: ['usage', 'sessions'] }))
  try {
    const first = await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0)
    // with the stores on, a remote saved says nothing of the dashboards: it may be no Grafana Cloud
    // stack, and the local Grafana has them; setup's step 4 and doctor's cloud line name cloud push
    assert.doesNotMatch(first.out + first.err, /cloud push|cloud learn|cloud files/)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qa)
    // a copy of what is forwarded: no one else's to read
    assert.equal(statSync(qa).mode & 0o777, 0o750)
    // what waits for A, as Alloy's queue holds it on disk
    writeFileSync(join(qa, 'exporter_logs'), 'for A alone')
    const moved = await s.run(['start', '--to', b, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(moved.code, 0, moved.err + moved.out)
    assert.ok(lines(moved.out).includes('forwarding changes: restarting alloy, the stores stay up'), moved.out)
    assert.ok(lines(moved.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${qa}: start --to ${a} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), moved.out)
    // Alloy now forwards to B from B's own queue; A's is on disk, untouched
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qb)
    assert.equal(readFileSync(join(qa, 'exporter_logs'), 'utf8'), 'for A alone')
    assert.deepEqual(readdirSync(qb), [])
    // status names the remembered one alone
    writeFileSync(join(qb, 'exporter_logs'), 'for B alone')
    const st = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`  waiting    2 KB in ${qb}`), st.out)
    assert.ok(!st.out.includes(qa))
    // reset says how much waits for which, and deletes nothing without --yes
    const dry = await s.run(['reset'], env)
    assert.deepEqual(lines(dry.out).slice(0, -1).sort(), [
      `2 KB waits for ${b} as 42 (usage, sessions): reset --yes deletes it`,
      `the queue for ${a} as 42 (usage, sessions) is in ${qa} (0 KB on disk): reset --yes deletes it`,
    ].sort())
    // forwarding to A again takes A's queue up where it was
    const back = await s.run(['start', '--to', a, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(back.code, 0, back.err + back.out)
    assert.ok(lines(back.out).includes(`2 KB for ${b} as 42 (usage, sessions) stays in ${qb}: start --to ${b} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), back.out)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, qa)
    assert.equal(readFileSync(join(qa, 'exporter_logs'), 'utf8'), 'for A alone')
    // a new user is another queue too
    const other = await s.run(['start', '--user', '7', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(other.code, 0, other.err + other.out)
    assert.ok(lines(other.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${qa}: start --to ${a} --user 42 --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), other.out)
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, join(data, 'alloy', queueName({ url: a, user: '7', share: ['usage', 'sessions'] })))
    writeFileSync(metrics, waitingMetrics(0))
    const r = await s.run(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out).slice(1, -1).sort(), [
      `the queue for ${a} as 42 (usage, sessions) goes too: ${qa} (0 KB on disk)`,
      `the queue for ${b} as 42 (usage, sessions) goes too: ${qb} (0 KB on disk)`,
    ].sort())
    assert.ok(!existsSync(data))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('each remote and list waits in a queue of its own: a change of list names what waits in the old one, how share sends it and what deletes it', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(2000))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39991/otlp'
  const q = (...share) => join(data, 'alloy', queueName({ url: a, user: '42', share }))
  const cmdline = () => procText(pidOf(data, 'otelcol'), 'cmdline')
  try {
    const wide = await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], env)
    assert.equal(wide.code, 0, wide.err + wide.out)
    assert.ok(lines(wide.out).includes(`forwarding a copy to ${a} as 42: usage, sessions, tools; start --local stops it`), wide.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions', 'tools'])
    assert.ok(cmdline().includes(join(data, 'conf-alloy', 'forward.alloy')), cmdline())
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, q('usage', 'sessions', 'tools'))
    // the list in another order names the same queue
    assert.equal(q('tools', 'usage', 'sessions'), q('usage', 'sessions', 'tools'))
    writeFileSync(join(q('usage', 'sessions', 'tools'), 'exporter_logs'), 'queued with tools')
    // a loss: not asked, told, and what waited stays in its own queue
    const narrower = await s.run(['start', '--share', 'usage,sessions', '--settings', c.file], env)
    assert.equal(narrower.code, 0, narrower.err + narrower.out)
    assert.doesNotMatch(narrower.out, /no terminal to ask on|\[y\/N\]/)
    assert.ok(lines(narrower.out).includes('tools stops: restarting alloy, the stores stay up'), narrower.out)
    assert.ok(lines(narrower.out).includes(`2 KB for ${a} as 42 (usage, sessions, tools) stays in ${q('usage', 'sessions', 'tools')}: share usage,sessions,tools sends it, reset --yes deletes it with all the stack's data`), narrower.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, q('usage', 'sessions'))
    assert.equal(readFileSync(join(q('usage', 'sessions', 'tools'), 'exporter_logs'), 'utf8'), 'queued with tools')
    assert.deepEqual(readdirSync(q('usage', 'sessions')), [])
    // the queues' record names each list
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'alloy', 'queues.json'), 'utf8'))[queueName({ url: a, user: '42', share: ['usage', 'sessions'] })], { url: a, user: '42', share: ['usage', 'sessions'] })
    // status says the list from the config file
    const st = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`forward      ${a} as 42, sends usage, sessions; token in ${c.tokenFile}`), st.out)
    // share alone lists the saved one
    const listed = await s.run(['share'], env)
    assert.equal(lines(listed.out)[0], 'sends usage, sessions')
    // reset names each queue with its list
    writeFileSync(join(q('usage', 'sessions'), 'exporter_logs'), 'x')
    const dry = await s.run(['reset'], env)
    assert.deepEqual(lines(dry.out).slice(0, -1).sort(), [
      `2 KB waits for ${a} as 42 (usage, sessions): reset --yes deletes it`,
      `the queue for ${a} as 42 (usage, sessions, tools) is in ${q('usage', 'sessions', 'tools')} (0 KB on disk): reset --yes deletes it`,
    ].sort())
    // share none: the remote is kept and sends nothing; what waited stays, named with its list
    const none = await s.run(['start', '--share', 'none', '--settings', c.file], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.ok(lines(none.out).includes(`2 KB for ${a} as 42 (usage, sessions) stays in ${q('usage', 'sessions')}: share usage,sessions sends it, reset --yes deletes it with all the stack's data`), none.out)
    assert.ok(cmdline().includes(join(data, 'conf-alloy', 'local.alloy')), cmdline())
    writeFileSync(metrics, waitingMetrics(0))
    assert.equal((await s.run(['reset', '--yes'], env)).code, 0)
    assert.ok(!existsSync(data))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('a remote with no list runs the local template: the rendered file is local.alloy byte for byte, no forward variable, no queue, no token file needed, the remote kept', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39989/otlp'
  // no token file at all: a remote sent nothing needs none
  rmSync(c.tokenFile)
  try {
    const r = await s.run(['start', '--native', '--to', remote, '--user', '42', '--yes', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.deepEqual(c.saved().forward, { url: remote, user: '42', tokenFile: c.tokenFile, share: [] })
    const pid = pidOf(data, 'otelcol')
    assert.ok(exeOf(pid).endsWith(`/${ALLOY.id}/${ALLOY.bin}`))
    assert.ok(procText(pid, 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
    assert.deepEqual(readdirSync(join(data, 'conf-alloy')), ['local.alloy'])
    assert.equal(readFileSync(join(data, 'conf-alloy', 'local.alloy'), 'utf8'), readFileSync(join(ROOT, 'grafana', 'alloy', 'local.alloy'), 'utf8'))
    assert.deepEqual(Object.keys(envOf(pid)).filter(k => k.startsWith('SKYGGN_GRAFANA_FORWARD')), [])
    assert.deepEqual(readdirSync(join(data, 'alloy')).filter(x => x.startsWith('queue')), [])
    assert.ok(!existsSync(join(data, 'alloy', 'queues.json')))
    // the kind file says the remote and its empty list; status says it sends nothing and asks Alloy nothing
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')), { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: [] } })
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.equal(st.code, 0, st.err)
    const at = lines(st.out).findIndex(l => l.startsWith('forward '))
    assert.deepEqual(lines(st.out).slice(at, at + 2), [`forward      ${remote} as 42, sends nothing: share <groups> picks what goes`, `settings     ${c.file}`])
    // up keeps it so
    const u = await s.run(['up'], c.env)
    assert.equal(u.code, 0, u.err)
    assert.equal(pidOf(data, 'otelcol'), pid)
  } finally {
    await stopServed(c)
  }
})

test('a saved share that is not a list of groups stops start, up, share and status with one line naming the key, and nothing is touched; share <groups> and share none write over it; down still runs', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const remote = 'http://127.0.0.1:39988/otlp'
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const line = `${config}: forward.share is not a list of groups: share <groups> picks what goes`
  const saved = share => JSON.stringify({ collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, ...(share === undefined ? {} : { share }) } })
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], c.env)).code, 0)
    const pid = pidOf(data, 'otelcol')
    const n = s.starts().length
    // a string, a number, an unknown name, a name in capitals, a need left out, names alone, a name twice: one line each, the value never printed
    for (const bad of ['most', 3, ['usage', 'sessions', 'bogus'], ['Usage', 'sessions'], ['usage'], ['names'], ['usage', 'usage', 'sessions'], { usage: true }, null]) {
      const text = saved(bad)
      writeFileSync(config, text)
      for (const args of [['start', '--settings', c.file], ['up'], ['share'], ['status', '--settings', c.file]]) {
        const r = await s.run(args, c.env)
        assert.equal(r.code, 1, `${JSON.stringify(bad)} ${args[0]}: ${r.out}`)
        assert.equal(r.err.trim(), line, `${JSON.stringify(bad)} ${args[0]}`)
        if (args[0] !== 'status') assert.equal(r.out, '', `${JSON.stringify(bad)} ${args[0]}`)
        for (const word of ['most', 'bogus', 'Usage']) assert.ok(!r.err.includes(word))
      }
      assert.equal(readFileSync(config, 'utf8'), text)
      assert.equal(pidOf(data, 'otelcol'), pid)
      assert.equal(s.starts().length, n)
    }
    // the valid forms of the same shape: none saved, the empty list, one group, two in another order
    for (const [good, list] of [[undefined, []], [[], []], [['sessions'], ['sessions']], [['sessions', 'usage'], ['usage', 'sessions']]]) {
      writeFileSync(config, saved(good))
      const r = await s.run(['share'], c.env)
      assert.equal(r.code, 0, `${JSON.stringify(good)}: ${r.err}`)
      assert.equal(lines(r.out)[0], list.length ? `sends ${list.join(', ')}` : 'sends nothing: share <groups> picks what goes')
      const st = await s.run(['status', '--settings', c.file], c.env)
      assert.equal(st.code, 0, `${JSON.stringify(good)}: ${st.err}`)
    }
    // share <groups> writes over a value it cannot read, as the line says
    writeFileSync(config, saved('most'))
    const over = await s.run(['share', 'usage,sessions', '--yes'], c.env)
    assert.equal(over.code, 0, over.err + over.out)
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    // and so does share none, whatever the value's shape: the file holds the empty list, status reads it
    for (const bad of ['most', 3, null, ['usage'], ['names'], ['usage', 'usage', 'sessions'], { a: 1 }]) {
      writeFileSync(config, saved(bad))
      const none = await s.run(['share', 'none'], c.env)
      assert.equal(none.code, 0, `${JSON.stringify(bad)}: ${none.err}${none.out}`)
      assert.doesNotMatch(none.out, /share already/)
      assert.equal(lines(none.out).at(-1), `a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`, JSON.stringify(bad))
      assert.deepEqual(c.saved(), { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: [] } }, JSON.stringify(bad))
      assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
      const st = await s.run(['status', '--settings', c.file], c.env)
      assert.equal(st.code, 0, `${JSON.stringify(bad)}: ${st.err}`)
    }
    // with the stack down too: remembered, and written
    assert.equal((await s.run(['down'], c.env)).code, 0)
    writeFileSync(config, saved(['names']))
    const later = await s.run(['share', 'none'], c.env)
    assert.equal(later.out.trim(), 'remembered: the next start sends nothing')
    assert.deepEqual(c.saved().forward.share, [])
    assert.equal((await s.run(['status', '--settings', c.file], c.env)).code, 0)
    assert.equal((await s.run(['up'], c.env)).code, 0)
    // down still runs under a bad value
    writeFileSync(config, saved(['bogus']))
    const d = await s.run(['down'], c.env)
    assert.equal(d.code, 0, d.err)
    assert.match(d.out, /^stopped /)
  } finally {
    await stopServed(c)
  }
})

test('with a service down, share and label are kept for the next start, and asked again they say so still: the collector that runs sends what it did', { timeout: 120_000 }, async () => {
  const waits = list => `remembered: the next start sends ${list}; until then the running collector sends what it did`
  // natively, Grafana gone
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    assert.equal((await s.run(['start', '--native', '--to', 'http://127.0.0.1:39988/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], c.env)).code, 0)
    const pid = pidOf(data, 'otelcol')
    process.kill(-pidOf(data, 'grafana'), 'SIGKILL')
    await new Promise(done => setTimeout(done, 300))
    for (const [args, line] of [[['share', 'usage,sessions'], waits('usage, sessions')], [['label', 'desk'], 'label desk remembered, as service.instance.id: the next start sends it'], [['share', 'none'], waits('nothing')]]) {
      for (const time of [1, 2]) assert.equal((await s.run(args, c.env)).out.trim(), line, `${args.join(' ')}, time ${time}`)
    }
    assert.equal(pidOf(data, 'otelcol'), pid)
    // that start sends it, and then it is so
    assert.equal((await s.run(['start', '--yes', '--settings', c.file], c.env)).code, 0)
    assert.notEqual(pidOf(data, 'otelcol'), pid)
    assert.equal((await s.run(['share', 'none'], c.env)).out.trim(), 'share already none: nothing changed')
  } finally {
    await stopServed(c)
  }
  // under Docker, as the collector's own label says it
  const d = await alloyCase('ok')
  try {
    assert.equal((await cliAsync(['start', '--to', 'https://otlp.example.test/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', d.file], d.env)).code, 0)
    const text = list => JSON.stringify({ ...d.saved(), forward: { ...d.saved().forward, share: list } })
    for (const [list, words] of [[['usage', 'sessions'], 'usage, sessions'], [[], 'nothing']]) {
      writeFileSync(d.env.SKYGGN_GRAFANA_CONFIG, text(list))
      assert.equal((await cliAsync(['share', list.join(',') || 'none'], d.env)).out.trim(), waits(words))
    }
    // as it runs: already
    writeFileSync(d.env.SKYGGN_GRAFANA_CONFIG, text(['usage', 'sessions', 'tools']))
    assert.equal((await cliAsync(['share', 'usage,sessions,tools'], d.env)).out.trim(), 'share already usage,sessions,tools: nothing changed')
    assert.equal((await cliAsync(['share', 'none'], d.env)).code, 0)
    assert.equal((await cliAsync(['share', 'none'], d.env)).out.trim(), 'share already none: nothing changed')
  } finally {
    d.done()
  }
})

// `args` run until the stand-in compose has written `file` (STUB_UP_WAIT or STUB_UP_LATE), `during` then awaited, and
// `sig` sent to the command alone, once more each time compose has heard the last, `times` in all.
const cutUp = (c, file, args, sig, { times = 1, during, extra = {} } = {}) => new Promise((done, fail) => {
  rmSync(file, { force: true })
  const child = spawn(process.execPath, [CLI, ...args], { env: callerEnv({ ...c.env, STUB_UP_WAIT: file, ...extra }) })
  child.stdin.end()
  let err = ''
  child.stderr.on('data', d => { err += d })
  let sent = 0
  let last = 0
  let busy = false
  const at = setInterval(async () => {
    if (busy || !existsSync(file)) return
    const heard = readFileSync(file, 'utf8').split('\n').length - 2
    if (heard < sent || sent >= times) return
    if (during) { busy = true; const now = during; during = undefined; try { await now() } catch (e) { fail(e) } busy = false }
    sent++
    last = Date.now()
    child.kill(sig)
  }, 50)
  // `exit`, not `close`: what the stand-in left holds the pipe
  child.on('exit', code => { clearInterval(at); const ms = Date.now() - last; setTimeout(() => done({ code, ms, err: err.trim() }), 50) })
})

test('under Docker, a Ctrl-C, a TERM or a HUP while compose pulls is handed on to it, and leaves the config file and the rendered one saying what still runs', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const conf = join(c.env.SKYGGN_GRAFANA_DATA, 'conf-alloy')
  const wait = join(c.dir, 'pulling')
  const files = () => readdirSync(conf).map(f => [f, readFileSync(join(conf, f), 'utf8')])
  try {
    assert.equal((await cliAsync(['start', '--to', 'https://otlp.example.test/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], c.env)).code, 0)
    const text = readFileSync(config, 'utf8')
    const rendered = files()
    const back = `; ${config} and ${conf} put back as they were; status says what runs`
    for (const [args, sig, code] of [
      [['share', 'none'], 'SIGINT', 130], [['share', 'usage,sessions'], 'SIGTERM', 143], [['label', 'desk'], 'SIGHUP', 129], [['start', '--keep', '14', '--settings', c.file], 'SIGINT', 130],
    ]) {
      const r = await cutUp(c, wait, args, sig)
      assert.equal(r.err, `stopped by ${sig} while Docker brought the stack up${back}`, args.join(' '))
      assert.equal(r.code, code, args.join(' '))
      assert.equal(readFileSync(wait, 'utf8'), `pulling\n${sig}\n`)
      assert.equal(readFileSync(config, 'utf8'), text, args.join(' '))
      assert.deepEqual(files().filter(([f]) => rendered.some(([g]) => g === f)), rendered, args.join(' '))
    }
    // each of three is handed on, as the docker command ends compose by force at the third; a compose that holds
    // on past that ends this run at the fourth
    const deaf = await cutUp(c, wait, ['share', 'none'], 'SIGINT', { times: 4, extra: { STUB_UP_DEAF: '1' } })
    assert.equal(deaf.code, 130, deaf.err)
    // not once what holds the pipe (15 s) has let go of it
    assert.ok(deaf.ms < 10000, `${deaf.ms} ms`)
    assert.equal(readFileSync(wait, 'utf8'), 'pulling\nSIGINT\nSIGINT\nSIGINT\n')
    assert.equal(readFileSync(config, 'utf8'), text)
    // let through, it is done, and only then is it already so
    const none = await cliAsync(['share', 'none'], c.env)
    assert.equal(none.code, 0, none.err)
    assert.match(none.out, /^usage, sessions, tools stop: restarting alloy/m)
    assert.equal((await cliAsync(['share', 'none'], c.env)).out.trim(), 'share already none: nothing changed')
  } finally {
    c.done()
  }
})

test('under Docker, a run cut once the new collector is there leaves the files saying what it sends, and one cut after another run saved its own choice leaves that', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const conf = join(c.env.SKYGGN_GRAFANA_DATA, 'conf-alloy')
  const file = join(c.dir, 'compose')
  try {
    assert.equal((await cliAsync(['start', '--to', 'https://otlp.example.test/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file], c.env)).code, 0)
    assert.equal((await cliAsync(['share', 'none'], c.env)).code, 0)
    // all made, and compose ended with 130 all the same
    const late = await cutUp(c, file, ['share', 'usage,sessions', '--yes'], 'SIGINT', { extra: { STUB_UP_WAIT: '', STUB_UP_LATE: file } })
    assert.equal(late.code, 130)
    assert.equal(late.err, 'stopped by SIGINT while Docker brought the stack up; the collector runs as asked already: start brings up the rest; status says what runs')
    assert.deepEqual(c.saved().forward.share, ['usage', 'sessions'])
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    const st = await cliAsync(['status', '--settings', c.file], c.env)
    assert.match(st.out, /^forward .* sends usage, sessions; /m)
    // while label pulls, share none is asked in another terminal and goes through: it stays
    const beside = await cutUp(c, file, ['label', 'desk'], 'SIGINT', { during: async () => { assert.equal((await cliAsync(['share', 'none'], c.env)).code, 0) } })
    assert.equal(beside.code, 130)
    assert.equal(beside.err, `stopped by SIGINT while Docker brought the stack up; ${config} was changed meanwhile, and stays as it is; status says what runs`)
    assert.deepEqual(c.saved().forward.share, [])
  } finally {
    c.done()
  }
})

test('under Docker, alloy\'s own port is looked at before compose is asked, and a file the running collector reads stays until compose has gone through', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const conf = join(c.env.SKYGGN_GRAFANA_DATA, 'conf-alloy')
  const to = ['--to', 'https://otlp.example.test/otlp', '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file]
  const ups = () => c.docker.log().split('\n').filter(l => l.includes(' up -d ')).length
  const other = createServer()
  try {
    assert.equal((await cliAsync(['start', '--docker', '--yes', '--settings', c.file], c.env)).code, 0)
    const text = readFileSync(config, 'utf8')
    const n = ups()
    await new Promise(done => other.listen(c.alloyPort, '127.0.0.1', done))
    const taken = await cliAsync(['start', ...to], c.env)
    assert.equal(taken.code, 1)
    assert.match(taken.err, new RegExp(`^port ${c.alloyPort} for alloy is in use`))
    assert.doesNotMatch(taken.out, /restarting/)
    assert.equal(ups(), n)
    assert.equal(readFileSync(config, 'utf8'), text)
    await new Promise(done => other.close(done))
    assert.equal((await cliAsync(['start', ...to], c.env)).code, 0)
    assert.deepEqual(readdirSync(conf), ['forward.alloy'])
    // the stack down but for what Docker still names: compose fails, and the file it was started with is there
    c.docker.stop()
    assert.equal((await cliAsync(['start', '--local', '--settings', c.file], { ...c.env, STUB_UP_FAIL: '1' })).code, 1)
    assert.ok(readdirSync(conf).includes('forward.alloy'))
    assert.equal((await cliAsync(['start', '--local', '--settings', c.file], c.env)).code, 0)
    assert.deepEqual(readdirSync(conf), ['local.alloy'])
  } finally {
    other.close()
    c.done()
  }
})

test('under Docker, share and status say that something may still go where the container that runs is not as saved: Docker refusing this shell, another project\'s name, Docker away', { timeout: 120_000 }, async () => {
  const c = await alloyCase('ok')
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const run = (args, extra = {}) => cliAsync(args, { ...env, ...extra })
  const running = async extra => lines((await run(['status', '--settings', c.file], extra)).out).filter(l => l.startsWith('  running'))
  const waits = 'remembered: the next start sends nothing; until then the running collector sends what it did'
  try {
    assert.equal((await run(['start', '--to', 'https://otlp.example.test/otlp', '--user', '42', '--share', 'usage,sessions,tools', '--yes', '--settings', c.file])).code, 0)
    // what alloy's own port says while it forwards
    writeFileSync(metrics, REFUSED_METRICS)
    assert.deepEqual(await running(), [])
    const text = readFileSync(config, 'utf8')
    for (const extra of [{ STUB_REFUSE: '1' }, { COMPOSE_PROJECT_NAME: 'another' }]) {
      const what = Object.keys(extra)[0]
      for (const time of [1, 2]) assert.equal((await run(['share', 'none'], extra)).out.trim(), waits, `${what}, time ${time}`)
      assert.match((await run(['share'], extra)).out, /\nthe running collector may still send what it did: start sends the saved list\n$/, what)
      assert.deepEqual(await running(extra), ['  running    may still send what it did: start sends the saved list'], what)
      // as Docker itself says it, by the container's label, whether or not alloy's port says it too
      for (const said of [REFUSED_METRICS, '']) {
        writeFileSync(metrics, said)
        assert.equal((await run(['share', 'none'])).out.trim(), waits, what)
        assert.deepEqual(await running(), ['  running    may still send what it did: start sends the saved list'], what)
      }
      writeFileSync(metrics, REFUSED_METRICS)
      writeFileSync(config, text)
    }
    // as it is saved and runs, in a shell Docker does not name the container to: what goes cannot be told, and no start is owed
    assert.match((await run(['share'], { STUB_REFUSE: '1' })).out, /\nthe running collector may send another list: Docker does not name its container to this shell\n$/)
    assert.deepEqual(await running({ STUB_REFUSE: '1' }), ['  running    may send another list: Docker does not name its container to this shell'])
    // start --local from such a shell leaves the container as it is
    assert.equal((await run(['start', '--local', '--settings', c.file], { STUB_REFUSE: '1' })).code, 0)
    assert.equal(c.saved().forward, undefined)
    const unseen = 'no remote is saved, and the alloy that runs still sends to one: start stops it, from a shell that Docker answers'
    assert.ok(lines((await run(['status', '--settings', c.file], { STUB_REFUSE: '1' })).out).includes(`forward      ${unseen}`))
    assert.ok(lines((await run(['share'], { STUB_REFUSE: '1' })).out).includes(unseen))
    assert.equal((await run(['share', 'none'], { STUB_REFUSE: '1' })).err.trim(), unseen)
    // the remote gone from the file altogether
    rmSync(config)
    const stray = 'no remote is saved, and alloy\'s container still sends to one: start stops it'
    assert.ok(lines((await run(['status', '--settings', c.file])).out).includes(`forward      ${stray}`))
    assert.equal((await run(['share', 'none'])).err.trim(), stray)
    writeFileSync(config, text)
    // that start: then it is so, and said to be
    assert.equal((await run(['start', '--share', 'none', '--settings', c.file])).code, 0)
    rmSync(metrics)
    assert.equal((await run(['share', 'none'])).out.trim(), 'share already none: nothing changed')
    assert.deepEqual(await running(), [])
    // nothing goes, and alloy's own port says so where Docker does not
    writeFileSync(metrics, '')
    assert.equal((await run(['share', 'none'], { STUB_REFUSE: '1' })).out.trim(), 'share already none: nothing changed')
    // Docker away, with its containers: they come back with it
    writeFileSync(config, text)
    c.docker.stop()
    for (const time of [1, 2]) assert.equal((await run(['share', 'none'], { STUB_REFUSE: '1' })).out.trim(), 'remembered: the next start sends nothing; a container that Docker brings back before that may send what it did', `away, time ${time}`)
  } finally {
    c.done()
  }
})

test('--share and share take a list of groups: a name that is no group is refused with the ten names, a need left out or a name twice with its line; one line otherwise, never a token or a key repeated', async () => {
  const c = await alloyCase('absent')
  const GROUPS = 'the groups are usage, sessions, requests, agents, tools, prompts, productivity, detail, machine, names'
  const NOT_SHOWN = `no group (not shown: it is long, or holds what no name does): ${GROUPS}`
  const TOKEN = `a group is not a token: the token goes in ${c.tokenFile} (node scripts/grafana.mjs token puts it there); one typed on the command line is in your shell's history, so take it out of there, and replace the token if others can read that history`
  const madeUp = 'glc_eyJmadeupNotReal0token0value'
  try {
    for (const [args, line] of [
      [['up', '--share', 'usage,sessions'], '--share is for start: up takes what start remembered'],
      [['start', '--share', 'every'], `no group "every": ${GROUPS}`],
      [['start', '--share', 'usage,sessions'], '--share goes with --to <address>'],
      [['start', '--plain', '--share', 'usage,sessions'], '--share is for forwarding, which needs Alloy: not with --plain'],
      [['start', '--local', '--share', 'usage,sessions'], '--share and --local: choose one'],
      // one refusal for every value that is no group, whatever it looks like
      [['share', 'every'], `no group "every": ${GROUPS}`],
      [['share', 'Most,usage'], `no group "most": ${GROUPS}`],
      [['share', ''], `no group "": ${GROUPS}`],
      [['share', 'usage,,sessions'], `no group "": ${GROUPS}`],
      [['share', 'none,usage'], `no group "none": ${GROUPS}`],
      [['share', 'usage'], 'usage needs sessions: its totals add up per session'],
      [['share', 'productivity'], 'productivity needs sessions: its totals add up per session'],
      [['share', 'names'], 'names alone sends nothing: it adds the real names to what other groups send'],
      [['share', 'usage,usage,sessions'], 'usage is named twice'],
      [['share', 'usage,sessions', 'tools'], 'share takes one list, such as share usage,sessions,requests'],
      [['share', '--to', 'https://otlp.example.net/otlp'], '--to is not for share: share [<groups>] [--yes]'],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'usage'], 'usage needs sessions: its totals add up per session'],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'Tools,tools'], 'tools is named twice'],
      // a token, in any case, beside a group or alone: refused as the label refuses one, never repeated
      [['share', madeUp], TOKEN],
      [['share', `usage,${madeUp.toUpperCase()}`], TOKEN],
      [['share', 'GLSA_madeup_value'], TOKEN],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', `sessions,${madeUp}`], TOKEN],
      // a line break, a terminal escape, 3,000 characters, a look-alike letter: not shown, one line
      [['share', 'us\nage'], NOT_SHOWN],
      [['share', 'u\x1b[31mred'], NOT_SHOWN],
      [['share', 'x'.repeat(3000)], NOT_SHOWN],
      [['share', 'us\u0430ge,sessions'], NOT_SHOWN],
      [['start', '--to', 'https://otlp.example.net/otlp', '--user', '1', '--share', 'sessions,\x1b]0;x\x07'], NOT_SHOWN],
      // capitals are tidied and shown, as are 32 plain characters
      [['share', 'Bogus'], `no group "bogus": ${GROUPS}`],
      [['share', 'a'.repeat(32)], `no group "${'a'.repeat(32)}": ${GROUPS}`],
      [['share', 'a'.repeat(33)], NOT_SHOWN],
    ]) {
      const r = await cliAsync([...args, '--settings', c.file].filter((x, i, l) => !(args[0] === 'share' && (x === '--settings' || l[i - 1] === '--settings'))), c.env)
      assert.equal(r.code, 1, `${args.join(' ')}: ${r.out}`)
      assert.equal(r.err.trim(), line, args.join(' '))
      assert.equal(r.out, '', args.join(' '))
      assert.equal(r.err.trim().split('\n').length, 1, args.join(' '))
      assert.ok(!/[\x00-\x1f\x7f]/.test(r.err.trim()), args.join(' '))
      assert.ok(!r.err.toLowerCase().includes(madeUp.toLowerCase().slice(4)), args.join(' '))
    }
    assert.equal(c.saved(), undefined)
    // share alone with no remote: what to start first, then the groups a first start could pick
    const alone = await cliAsync(['share'], c.env)
    assert.equal(alone.code, 0, alone.err)
    assert.equal(lines(alone.out)[0], 'no remote: start --to <address> --user <id> first')
    assert.deepEqual(lines(alone.out).slice(1), shareList(readContract(ROOT), [], undefined).slice(1))
    // the valid forms of the same shapes: capitals and spaces tidied, none alone
    for (const ok of ['USAGE,sessions', ' sessions , usage ', 'none', 'tools,names']) {
      const r = await cliAsync(['share', ok], c.env)
      assert.equal(r.err.trim(), 'share sets what goes to a remote: start --to <address> --user <id> first', ok)
    }
  } finally {
    await stopServed(c)
  }
})

test('share names the model rule beside the tool rule: a model\'s name beginning arn: goes as what follows its last slash', () => {
  const contract = readContract(ROOT)
  const ARN = ": a model's name beginning arn: goes as what follows its last slash, or as other with none"
  const arnLines = (c, list) => shareList(c, list, undefined).filter(l => l.endsWith(ARN))
  // one line under goes:, naming every kept key the contract masks so, in its own order
  for (const list of [['usage', 'sessions'], ['requests'], ['agents'], ['prompts']]) {
    const keys = [...new Set(carried(contract, list).records.flatMap(r => r.arns))]
    assert.ok(keys.length > 0, list.join())
    assert.deepEqual(arnLines(contract, list), [`  ${keys.join(', ')}${ARN}`], list.join())
  }
  // a list that keeps no model says none, and nothing says it with the mask taken out of the contract
  assert.deepEqual(arnLines(contract, ['tools']), [])
  const plain = JSON.parse(JSON.stringify(contract))
  const unmask = attrs => { for (const a of attrs ?? []) if (a.mask === 'model-arn') delete a.mask }
  for (const r of plain.records) unmask(r.attributes)
  for (const svc of Object.values(plain.services)) for (const attrs of Object.values(svc.shared ?? {})) unmask(attrs)
  assert.deepEqual(arnLines(plain, ['usage', 'sessions']), [])
  // the tool rule stands beside it on its records
  assert.ok(shareList(contract, ['tools'], undefined).some(l => l.endsWith('(tool_name: built-in tools by name, others as mcp or other)')))
})

test('share shows the list and what goes; share <groups> saves it and restarts the collector alone; share none keeps the remote', { timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39987/otlp'
  const kept = { url: remote, user: '42', tokenFile: c.tokenFile }
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const stores = SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x))
    // share alone: the list, then what goes and what does not, as the lib says it
    const shown = await s.run(['share'], env)
    assert.equal(shown.code, 0, shown.err)
    assert.deepEqual(lines(shown.out), shareList(readContract(ROOT), ['usage', 'sessions'], undefined).join('\n').trim().split('\n'))
    // a gain needs --yes without a terminal, and changes nothing without it
    const asked = await s.run(['share', 'usage,sessions,tools'], env)
    assert.equal(asked.code, 1)
    assert.equal(asked.err.trim(), 'nothing changed: no terminal to ask on. share usage,sessions,tools --yes changes it')
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions'] })
    // with --yes: saved in the contract's order; the collector alone restarts, the stores stay
    const pid = pidOf(data, 'otelcol')
    const more = await s.run(['share', 'tools,sessions,usage', '--yes'], env)
    assert.equal(more.code, 0, more.err + more.out)
    assert.equal(lines(more.out)[0], 'tools starts: restarting alloy, the stores stay up')
    assert.equal(lines(more.out).at(-1), `forwarding a copy to ${remote} as 42: usage, sessions, tools; start --local stops it`)
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    assert.notEqual(pidOf(data, 'otelcol'), pid)
    assert.deepEqual(SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x)), stores)
    assert.match(readFileSync(join(data, 'conf-alloy', 'forward.alloy'), 'utf8'), /^\/\/ Groups sent: usage, sessions, tools\./m)
    // a swap gains a group too, though the list keeps its length: no terminal, no --yes, nothing changes
    const swap = await s.run(['share', 'usage,sessions,requests'], env)
    assert.equal(swap.code, 1)
    assert.equal(swap.err.trim(), 'nothing changed: no terminal to ask on. share usage,sessions,requests --yes changes it')
    assert.equal(swap.out, '')
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    // the token file is checked before anything is saved: gone, the list and the collector stay as they were
    const wide = pidOf(data, 'otelcol')
    const token = readFileSync(c.tokenFile, 'utf8')
    rmSync(c.tokenFile)
    const noToken = await s.run(['share', 'usage,sessions,tools,requests', '--yes'], env)
    assert.equal(noToken.code, 1)
    assert.equal(noToken.err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again; alloy goes on forwarding with the token it read last until this is fixed, or start --local`)
    assert.deepEqual(c.saved().forward, { ...kept, share: ['usage', 'sessions', 'tools'] })
    assert.equal(pidOf(data, 'otelcol'), wide)
    writeFileSync(c.tokenFile, token, { mode: 0o600 })
    // the same list again: nothing changes
    const same = await s.run(['share', 'usage,tools,sessions'], env)
    assert.equal(same.out.trim(), 'share already usage,sessions,tools: nothing changed')
    // a loss needs no --yes and says what stops
    const less = await s.run(['share', 'sessions'], env)
    assert.equal(less.code, 0, less.err + less.out)
    assert.equal(lines(less.out)[0], 'usage, tools stop: restarting alloy, the stores stay up')
    // share none: the remote kept, sent nothing, the local template running
    const none = await s.run(['share', 'none'], env)
    assert.equal(none.code, 0, none.err + none.out)
    assert.deepEqual(c.saved().forward, { ...kept, share: [] })
    assert.equal(lines(none.out).at(-1), `a remote is kept, ${remote} as 42, and sent nothing: share <groups> picks what goes`)
    assert.ok(procText(pidOf(data, 'otelcol'), 'cmdline').includes(join(data, 'conf-alloy', 'local.alloy')))
    assert.deepEqual(SERVICES.filter(x => x !== 'otelcol').map(x => pidOf(data, x)), stores)
    assert.deepEqual(lines((await s.run(['share'], env)).out)[0], 'sends nothing: share <groups> picks what goes')
    // the stack down: remembered for the next start, nothing started
    assert.equal((await s.run(['down'], env)).code, 0)
    const later = await s.run(['share', 'tools', '--yes'], env)
    assert.equal(later.out.trim(), 'remembered: the next start sends tools')
    assert.deepEqual(c.saved().forward.share, ['tools'])
    assert.ok(!SERVICES.some(x => { try { process.kill(pidOf(data, x), 0); return true } catch { return false } }))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('status says the saved list, the running one when it is another, and that two machines are one at the remote with machine on and no label', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39986/otlp'
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const status = async () => lines((await s.run(['status', '--settings', c.file], env)).out)
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions,machine', '--yes', '--settings', c.file], env)).code, 0)
    let st = await status()
    let at = st.findIndex(l => l.startsWith('forward '))
    assert.deepEqual(st.slice(at, at + 2), [`forward      ${remote} as 42, sends usage, sessions, machine; token in ${c.tokenFile}`, '  label      none: with machine on, two such machines are one at the remote'])
    assert.ok(!st.some(l => l.startsWith('  running')))
    // the config file changed by hand under a running collector: status says what runs, read from the kind file
    const saved = JSON.parse(readFileSync(config, 'utf8'))
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, share: ['sessions', 'usage'] } }))
    st = await status()
    at = st.findIndex(l => l.startsWith('forward '))
    assert.deepEqual(st.slice(at, at + 2), [`forward      ${remote} as 42, sends usage, sessions; token in ${c.tokenFile}`, '  running    usage, sessions, machine: start sends the saved list'])
    // the same list in another order adds no line
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, share: ['machine', 'sessions', 'usage'] } }))
    assert.ok(!(await status()).some(l => l.startsWith('  running')))
    // with a label, machine on says the label, never the line for none
    writeFileSync(config, JSON.stringify({ ...saved, forward: { ...saved.forward, label: 'desk' } }))
    st = await status()
    assert.ok(st.includes('  label      desk, as service.instance.id: label --none takes it off'), st.join('\n'))
    assert.ok(!st.some(l => l.includes('two such machines')))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('one remote is one queue however its address is spelled: another spelling asks nothing and changes nothing', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  // a token file of its own, not the one beside the config file
  const own = join(c.dir, 'keys', 'cloud token')
  mkdirSync(dirname(own))
  writeFileSync(own, `${c.token}\n`, { mode: 0o600 })
  const remote = 'http://localhost/otlp'
  try {
    const first = await s.run(['start', '--native', '--to', 'http://LocalHost:80/otlp/', '--user', '42', '--token-file', own, '--share', 'usage,sessions', '--yes', '--settings', c.file], env)
    assert.equal(first.code, 0, first.err + first.out)
    // saved in its one form
    const saved = c.saved()
    assert.deepEqual(saved, { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: own, share: ['usage', 'sessions'] }, way: 'native' })
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_URL, remote)
    const pid = pidOf(data, 'otelcol')
    const n = s.starts().length
    for (const spelled of [remote, 'http://localhost/otlp/', 'http://LOCALHOST/otlp', 'http://localhost:80/otlp', 'HTTP://LocalHost:80/otlp/']) {
      // no --yes and no terminal: a change would be asked about, and declined
      const r = await s.run(['start', '--to', spelled, '--settings', c.file], env)
      assert.equal(r.code, 0, r.err + r.out)
      assert.doesNotMatch(r.out, /forwarding a copy of what|nothing forwarded|forwarding not changed|restarting|stays in|nothing waits/, spelled)
      assert.ok(lines(r.out).includes(`forwarding a copy to ${remote} as 42: usage, sessions; start --local stops it`), r.out)
      assert.deepEqual(c.saved(), saved)
      assert.equal(pidOf(data, 'otelcol'), pid)
      assert.equal(s.starts().length, n)
    }
    assert.deepEqual(readdirSync(join(data, 'alloy')).filter(x => x.startsWith('queue-')), [queueName({ url: remote, user: '42', share: ['usage', 'sessions'] })])
    // what waits names its user, and the command that forwards it names the token file it needs
    writeFileSync(metrics, waitingMetrics(2000))
    const local = await s.run(['start', '--local', '--settings', c.file], env)
    assert.equal(local.code, 0, local.err + local.out)
    const q = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
    assert.ok(lines(local.out).includes(`2 KB for ${remote} as 42 (usage, sessions) stays in ${q}: start --to ${remote} --user 42 --token-file '${own}' --share usage,sessions sends it, reset --yes deletes it with all the stack's data`), local.out)
    assert.ok(!local.out.includes(c.token))
  } finally {
    await stopServed({ ...c, env })
  }
})

// A queue file as Alloy's otelcol.storage.file writes it (bbolt, its bucket inline): the
// queue's bookkeeping, and each waiting batch under its index. 32 KB, as Alloy makes them.
function queueFile(batches = []) {
  const PAGE = 4096
  const leaf = entries => {
    const head = Buffer.alloc(16 + entries.length * 16)
    head.writeUInt16LE(0x02, 8)
    head.writeUInt16LE(entries.length, 10)
    const body = []
    let at = head.length
    entries.forEach(([k, v, flags = 0], i) => {
      const e = 16 + i * 16
      head.writeUInt32LE(flags, e)
      head.writeUInt32LE(at - e, e + 4)
      head.writeUInt32LE(Buffer.byteLength(k), e + 8)
      head.writeUInt32LE(v.length, e + 12)
      body.push(Buffer.from(k), v)
      at += Buffer.byteLength(k) + v.length
    })
    return Buffer.concat([head, ...body])
  }
  const file = Buffer.alloc(8 * PAGE)
  for (const i of [0, 1]) {
    const o = i * PAGE
    file.writeUInt16LE(0x04, o + 8)
    file.writeUInt32LE(0xed0cdaed, o + 16)
    file.writeUInt32LE(2, o + 20)
    file.writeUInt32LE(PAGE, o + 24)
    file.writeBigUInt64LE(3n, o + 32)
    file.writeBigUInt64LE(BigInt(i + 1), o + 64)
  }
  file.writeUInt16LE(0x10, 2 * PAGE + 8)
  const own = leaf([['qmv0', Buffer.from('190100000000000000210100000000000000', 'hex')], ...batches.map((n, i) => [String(i + 1), Buffer.alloc(n)])])
  leaf([['default', Buffer.concat([Buffer.alloc(16), own]), 0x01]]).copy(file, 3 * PAGE)
  return file
}

test('reset names only the queues that hold something: a folder of empty files is not records waiting', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const a = 'http://127.0.0.1:39991/otlp'
  const b = 'http://127.0.0.1:39990/otlp'
  const qa = join(data, 'alloy', queueName({ url: a, user: '42', share: ['usage', 'sessions'] }))
  const qa7 = join(data, 'alloy', queueName({ url: a, user: '7', share: ['usage', 'sessions'] }))
  const qb = join(data, 'alloy', queueName({ url: b, user: '42', share: ['usage', 'sessions'] }))
  const signals = ['logs', 'metrics', 'traces'].map(x => `exporter_otlp_http_otelcol.exporter.otlphttp.forward_${x}`)
  try {
    assert.equal((await s.run(['start', '--native', '--to', a, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal((await s.run(['start', '--user', '7', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    assert.equal((await s.run(['start', '--to', b, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    // three queues, each three files of 32 KB holding nothing but their bookkeeping
    for (const q of [qa, qa7, qb]) for (const f of signals) writeFileSync(join(q, f), queueFile())
    const dry = await s.run(['reset'], env)
    assert.equal(dry.code, 0, dry.err)
    assert.equal(lines(dry.out).length, 1, dry.out)
    assert.match(dry.out, /^would stop the stack and delete in /)
    // one of them with batches waiting: it alone is named, with its user, and how much
    writeFileSync(join(qa, signals[0]), queueFile([500, 200]))
    writeFileSync(join(qa, signals[2]), queueFile([300]))
    const one = await s.run(['reset'], env)
    assert.deepEqual(lines(one.out).slice(0, -1), [`1 KB waits for ${a} as 42 (usage, sessions): reset --yes deletes it`])
    const r = await s.run(['reset', '--yes'], env)
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(lines(r.out), ['stopped prometheus, loki, tempo, alloy, grafana', `deleting what waited for ${a} as 42 (usage, sessions): 1 KB`, `deleted ${data}`])
  } finally {
    await stopServed({ ...c, env })
  }
})

test('stop names the collector that ran: alloy', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  try {
    assert.equal((await s.run(['start', '--native', '--alloy', '--yes', '--settings', c.file], c.env)).code, 0)
    const r = await s.run(['stop', '--settings', c.file], c.env)
    assert.equal(r.code, 0, r.err + r.out)
    assert.ok(lines(r.out).includes('stopped prometheus, loki, tempo, alloy, grafana'), r.out)
  } finally {
    await stopServed(c)
  }
})

test('--local on a plain collector changes nothing and says nothing forwards', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  try {
    assert.equal((await s.run(['up'], c.env)).code, 0)
    const pid = pidOf(data, 'otelcol')
    const u = await s.run(['up', '--local'], c.env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.deepEqual(lines(u.out), ['nothing forwards: --local leaves the plain collector as it is', `already up: Grafana at http://127.0.0.1:${c.ports.grafana}`])
    const st = await s.run(['start', '--local', '--yes', '--settings', c.file], c.env)
    assert.equal(lines(st.out)[0], 'nothing forwards: --local leaves the plain collector as it is')
    assert.doesNotMatch(st.out, /restarting|alloy/)
    assert.equal(pidOf(data, 'otelcol'), pid)
    assert.ok(exeOf(pid).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    assert.equal(s.starts().length, 5)
  } finally {
    await stopServed(c)
  }
})

test('a reader that leaves early does not end a switch half done: the choice is saved, and the command exits as it would have', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const piped = (args, n) => new Promise(done => {
    const command = [process.execPath, '--import', pathToFileURL(join(c.dir, 'served.mjs')).href, CLI, ...args].map(a => `'${a}'`).join(' ')
    // the stub's PATH holds no docker, and must not gain the real one: bash and head by their paths
    const child = spawn('/bin/bash', ['-c', `set -o pipefail; ${command} | /usr/bin/head -${n}`], { env: callerEnv({ ...env }) })
    let out = ''
    let err = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('close', code => done({ code, out, err }))
  })
  try {
    assert.equal((await s.run(['start', '--native', '--to', 'http://127.0.0.1:39991/otlp', '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const p = await piped(['up', '--plain'], 1)
    assert.equal(p.err, '')
    assert.equal(p.code, 0)
    assert.deepEqual(lines(p.out), ['the collector becomes the plain one again: restarting it, the stores stay up'])
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith('/otelcol'))
    assert.deepEqual(c.saved(), { way: 'native' })
    const l = await piped(['up', '--alloy'], 1)
    assert.equal(l.code, 0, l.err)
    assert.deepEqual(c.saved(), { collector: 'alloy', way: 'native' })
    assert.ok(exeOf(pidOf(data, 'otelcol')).endsWith(`/${ALLOY.bin}`))
  } finally {
    await stopServed({ ...c, env })
  }
})

test('while forwarding is remembered, status says when the token file is gone or open to others; up and start say Alloy goes on with the token it has', { timeout: 90_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const metrics = join(c.dir, 'metrics.txt')
  writeFileSync(metrics, waitingMetrics(0))
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39990/otlp'
  const goesOn = '; alloy goes on forwarding with the token it read last until this is fixed, or start --local'
  try {
    assert.equal((await s.run(['start', '--native', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const ok = await s.run(['status', '--settings', c.file], env)
    assert.doesNotMatch(ok.out, /^ {2}token /m)
    chmodSync(c.tokenFile, 0o644)
    const open = await s.run(['status', '--settings', c.file], env)
    const at = lines(open.out).findIndex(l => l.startsWith('forward '))
    assert.equal(lines(open.out)[at + 1], `  token      ${c.tokenFile} can be read by others (mode 644): alloy goes on with the token it read last; fix it, or start --local`)
    for (const args of [['up'], ['start', '--yes', '--settings', c.file]]) {
      const r = await s.run(args, env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), `${c.tokenFile} can be read by others (mode 644): chmod 600 ${c.tokenFile}, or node scripts/grafana.mjs token --yes, then run this again${goesOn}`)
    }
    rmSync(c.tokenFile)
    const gone = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(gone.out).includes(`  token      no token file at ${c.tokenFile}: alloy goes on with the token it read last; fix it, or start --local`), gone.out)
    assert.equal((await s.run(['up'], env)).err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again${goesOn}`)
    // with nothing running, no line says alloy goes on
    assert.equal((await s.run(['down'], env)).code, 0)
    const down = await s.run(['status', '--settings', c.file], env)
    assert.ok(lines(down.out).includes(`  token      no token file at ${c.tokenFile}: start needs it; fix it, or start --local`), down.out)
    for (const args of [['up'], ['start', '--yes', '--settings', c.file]]) {
      const r = await s.run(args, env)
      assert.equal(r.code, 1, args.join(' '))
      assert.equal(r.err.trim(), `no token file at ${c.tokenFile}: put the token in it with node scripts/grafana.mjs token (or by hand, then chmod 600), then run this again`, args.join(' '))
    }
    // --local needs no token file, and stops it
    assert.equal((await s.run(['start', '--local', '--yes', '--settings', c.file], env)).code, 0)
    assert.doesNotMatch((await s.run(['status', '--settings', c.file], env)).out, /token/)
  } finally {
    await stopServed({ ...c, env })
  }
})

test('under Docker, a token file replaced by rename: status says the container holds the old one, and start makes the collector again, alone', async () => {
  const c = await alloyCase('ok')
  const env = { ...c.env, COMPOSE_PROJECT_NAME: 'mine' }
  const remote = 'https://otlp.example.test/otlp'
  const labels = () => Object.fromEntries(readFileSync(join(c.dir, 'docker.pids.labels'), 'utf8').trim().split('\n').map(l => l.split('\t')))
  const ups = () => c.docker.log().split('\n').filter(l => l.includes(' up -d ')).length
  try {
    assert.equal((await cliAsync(['start', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], env)).code, 0)
    const first = labels()
    // written in place: the same file, nothing to do
    writeFileSync(c.tokenFile, `${c.token}_2\n`)
    assert.doesNotMatch((await cliAsync(['status', '--settings', c.file], env)).out, /^ {2}token /m)
    const n = ups()
    assert.doesNotMatch((await cliAsync(['start', '--settings', c.file], env)).out, /restarting/)
    assert.equal(ups(), n)
    // a new file renamed over it, as editors and mv do: the container still holds the old one
    const fresh = join(c.dir, 'new.token')
    writeFileSync(fresh, `${c.token}_3\n`, { mode: 0o600 })
    renameSync(fresh, c.tokenFile)
    const st = await cliAsync(['status', '--settings', c.file], env)
    assert.ok(lines(st.out).includes(`  token      ${c.tokenFile} is not the file alloy's container holds: start takes the new token`), st.out)
    const again = await cliAsync(['start', '--settings', c.file], env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.equal(lines(again.out)[1], 'the token file is another file now: restarting alloy to read it, the stores stay up')
    assert.equal(ups(), n + 1)
    assert.deepEqual(SERVICES.filter(svc => labels()[svc] !== first[svc]), ['otelcol'])
    assert.doesNotMatch((await cliAsync(['status', '--settings', c.file], env)).out, /^ {2}token /m)
    for (const text of [c.docker.log(), c.docker.envLog()]) assert.ok(!text.includes(c.token))
  } finally {
    c.done()
  }
})

test('a plain stack at offset 54000 works: status and up, and run/ports.json holds no port of Alloy\'s', { timeout: 60_000 }, async t => {
  const c = await startCase('absent')
  const s = servedStack(c.dir)
  const env = { ...c.env, SKYGGN_GRAFANA_OFFSET: '54000' }
  const p = ports({ SKYGGN_GRAFANA_OFFSET: '54000' })
  const free = port => new Promise(done => { const x = createServer().once('error', () => done(false)).listen({ port, host: '127.0.0.1', exclusive: true }, () => x.close(() => done(true))) })
  const all = await Promise.all(Object.values(p).map(free))
  if (!all.every(Boolean)) {
    c.done()
    return t.skip('a port of offset 54000 is taken here')
  }
  try {
    const st = await s.run(['status', '--settings', c.file], env)
    assert.equal(st.code, 0, st.err)
    assert.match(st.out, /^otelcol {6}down/m)
    const u = await s.run(['up'], env)
    assert.equal(u.code, 0, u.err + u.out)
    assert.match(u.out, /^otelcol {4}ready/m)
    const written = JSON.parse(readFileSync(join(env.SKYGGN_GRAFANA_DATA, 'run', 'ports.json'), 'utf8'))
    assert.deepEqual(Object.keys(written).sort(), PORTS.map(q => q.key).sort())
    assert.equal((await s.run(['status', '--settings', c.file], env)).code, 0)
  } finally {
    await stopServed({ ...c, env })
  }
})

// --- the stores off: Alloy alone, natively ---
// The switch on a running stack, and the way changed under Alloy alone, are in slow/grafana-stores-off.spec.mjs.

// A settings file that holds the Grafana address on wrote for this stack's port, under skyggn and
// skyggn@inline both, beside the person's own `rest`.
const loopbackGrafana = (port, rest = {}) => JSON.stringify({ ...rest, pluginConfigs: Object.fromEntries(['skyggn', 'skyggn@inline'].map(id => [id, { options: { grafanaUrl: `http://127.0.0.1:${port}` } }])) }, null, 2)
const STOP_UNDO = file => `undo: node scripts/grafana.mjs stop --settings ${file}`
const LATER = 'new Claude Code sessions send to it; a running one starts its export only when started again, but may take other changed settings at once'

test('start --stores off runs alloy alone: one program fetched for, started and waited for, no store folder or stack config, the file it runs alone, no Grafana address in the settings, and its own last lines', { timeout: 180_000 }, async () => {
  // Docker answers here, and no way is remembered: alloy alone runs natively all the same
  const c = await alloyCase('ok')
  const s = servedStack(c.dir)
  const data = c.env.SKYGGN_GRAFANA_DATA
  const metrics = join(c.dir, 'metrics.txt')
  const env = { ...c.env, SKYGGN_SPEC_METRICS: metrics }
  const remote = 'http://127.0.0.1:39987/otlp'
  const queue = join(data, 'alloy', queueName({ url: remote, user: '42', share: ['usage', 'sessions'] }))
  writeFileSync(c.file, loopbackGrafana(c.ports.grafana, { theme: 'dark' }))
  try {
    const r = await s.run(['start', '--stores', 'off', '--to', remote, '--user', '42', '--share', 'usage,sessions', '--gpu', 'on', '--yes', '--settings', c.file], env)
    assert.equal(r.code, 0, r.err + r.out)
    const out = lines(r.out)
    assert.equal(out[0], 'starting alloy alone natively')
    assert.match(out[1], /^alloy ready in \d+ s$/)
    assert.deepEqual(s.starts(), ['alloy'])
    assert.doesNotMatch(c.docker.log(), / up -d/)
    // alloy alone never runs under Docker: whose compose project it is is not asked
    assert.doesNotMatch(c.docker.log(), /^ps -a /m)
    // the card's figures go with the group machine alone, which is not shared: no poller
    assert.ok(out.includes('no GPU figures: with the stores off they go with the group machine, which is not shared (share <groups> with machine sends them)'), r.out)
    assert.ok(!existsSync(join(data, 'run', 'gpu.pid')))
    // the Grafana address on wrote for this stack goes, under both keys; none is written
    assert.ok(out.includes('  - pluginConfigs.skyggn.options.grafanaUrl'), r.out)
    assert.ok(out.includes('  - pluginConfigs."skyggn@inline".options.grafanaUrl'), r.out)
    assert.doesNotMatch(r.out, /\+ .*grafanaUrl|Grafana: http|sample|keeps \d/)
    const settings = JSON.parse(readFileSync(c.file, 'utf8'))
    for (const id of ['skyggn', 'skyggn@inline']) assert.deepEqual(settings.pluginConfigs[id].options, { otlpEndpoint: `http://127.0.0.1:${c.ports.otlpHttp}` }, id)
    // Claude Code's export goes to the same door as with the stores on
    assert.equal(settings.env.OTEL_EXPORTER_OTLP_ENDPOINT, `http://127.0.0.1:${c.ports.otlpHttp}`)
    assert.equal(settings.theme, 'dark')
    // the last lines: what goes, where the dashboards and a link come from, then as with the stores on
    const tail = [...aloneLines({ url: remote, user: '42', share: ['usage', 'sessions'] }), LATER, STOP_UNDO(c.file)]
    assert.deepEqual(out.slice(-tail.length), tail)
    // the one command a machine of alloy alone may need, named for the person to run
    assert.match(out.at(1 - tail.length), /: node scripts\/grafana\.mjs cloud push in your own terminal, unless another machine pushed them \(docs\/grafana\.md, The dashboards in Grafana Cloud\)$/)
    // the data folder: Alloy's alone, no store's folder, no rendered config of the stack's
    assert.deepEqual(readdirSync(data).sort(), ['.skyggn-grafana', 'alloy', 'conf-alloy', 'run'])
    assert.deepEqual(readdirSync(join(data, 'conf-alloy')), ['alone.alloy'])
    const cfg = { collector: 'alloy', forward: { url: remote, user: '42', tokenFile: c.tokenFile, share: ['usage', 'sessions'] }, stores: 'off' }
    assert.equal(readFileSync(join(data, 'conf-alloy', 'alone.alloy'), 'utf8'), alloyText(cfg, ROOT))
    const pid = pidOf(data, 'otelcol')
    assert.ok(exeOf(pid).endsWith(`/${ALLOY.id}/${ALLOY.bin}`))
    assert.ok(procText(pid, 'cmdline').includes('--server.http.enable-pprof=false --server.http.disable-support-bundle'), procText(pid, 'cmdline'))
    assert.deepEqual(Object.keys(envOf(pid)).filter(k => /^SKYGGN_GRAFANA_(PROMETHEUS|LOKI|TEMPO)_/.test(k)), [])
    assert.equal(envOf(pid).SKYGGN_GRAFANA_MACHINE, 'off')
    assert.equal(envOf(pid).SKYGGN_GRAFANA_FORWARD_QUEUE_DIR, queue)
    assert.deepEqual(JSON.parse(readFileSync(join(data, 'run', 'otelcol.kind'), 'utf8')), { ...cfg, collector: 'alloy' })
    // the stores are given nothing: what they were last given of identity is not written
    assert.ok(!existsSync(join(data, 'run', 'identity')))
    assert.equal(c.saved().stores, 'off')
    assert.equal(c.saved().way, 'native')
    // up again: up already, the one program
    const u = await s.run(['up'], env)
    assert.equal(u.code, 0, u.err)
    assert.ok(lines(u.out).includes(`already up: alloy alone at http://127.0.0.1:${c.ports.otlpHttp}; nothing is kept here`), u.out)
    assert.equal(pidOf(data, 'otelcol'), pid)
    // the stores back on under Docker while alloy alone runs natively: refused before anything is saved
    const config = readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8')
    const docker = await s.run(['start', '--stores', 'on', '--docker', '--yes', '--settings', c.file], env)
    assert.deepEqual([docker.code, docker.err.trim()], [1, 'alloy alone runs natively here: stop, then start --stores on --docker'], docker.out)
    assert.equal(readFileSync(c.env.SKYGGN_GRAFANA_CONFIG, 'utf8'), config)
    assert.equal(pidOf(data, 'otelcol'), pid)
    assert.doesNotMatch(c.docker.log(), / up -d/)
    // a Grafana address of the person's own is kept, and said; then no word on setting one
    const theirs = join(c.dir, 'theirs.json')
    writeFileSync(theirs, JSON.stringify({ pluginConfigs: { skyggn: { options: { grafanaUrl: 'https://made-up.example.test' } } } }))
    // --force too: with no Grafana address to write, there is none to write over
    const again = await s.run(['start', '--force', '--yes', '--settings', theirs], env)
    assert.equal(again.code, 0, again.err + again.out)
    assert.ok(lines(again.out).includes('alloy alone already up (native)'), again.out)
    assert.ok(lines(again.out).includes('  kept pluginConfigs.skyggn.options.grafanaUrl = "https://made-up.example.test" (yours)'), again.out)
    assert.deepEqual(lines(again.out).slice(-4), [...aloneLines(cfg.forward, 'https://made-up.example.test'), LATER, STOP_UNDO(theirs)])
    assert.equal(JSON.parse(readFileSync(theirs, 'utf8')).pluginConfigs.skyggn.options.grafanaUrl, 'https://made-up.example.test')
    // on, from what start remembered: no Grafana address written, the person's kept
    const other = join(c.dir, 'other.json')
    const on = await s.run(['on', '--settings', other], env)
    assert.equal(on.code, 0, on.err)
    assert.doesNotMatch(on.out, /grafanaUrl/)
    assert.equal(JSON.parse(readFileSync(other, 'utf8')).pluginConfigs.skyggn.options.grafanaUrl, undefined)
    // off says what still runs
    const off = await s.run(['off', '--settings', other], env)
    assert.equal(off.code, 0, off.err)
    assert.ok(lines(off.out).includes('alloy still runs, taking nothing: stop stops it'), off.out)
    // a part taken out leaves the export half on: nothing said of what still runs
    assert.equal((await s.run(['on', '--settings', other], env)).code, 0)
    const part = await s.run(['off', '--claude-only', '--settings', other], env)
    assert.equal(part.code, 0, part.err)
    assert.doesNotMatch(part.out, /alloy still runs/)
    // reset names what it would stop and delete
    const dry = await s.run(['reset'], env)
    assert.match(lines(dry.out).at(-1), new RegExp(`^would stop alloy and delete in ${data.replace(/[./]/g, '\\$&')}: \\.skyggn-grafana, run, conf-alloy, alloy \\(`), dry.out)
    // stop: alloy stops, and what waits for the remote is said
    writeFileSync(metrics, waitingMetrics(2000))
    const st = await s.run(['stop', '--settings', c.file], env)
    assert.equal(st.code, 0, st.err + st.out)
    assert.ok(lines(st.out).includes('stopped alloy'), st.out)
    assert.ok(lines(st.out).includes(`2 KB for ${remote} as 42 (usage, sessions) stays in ${queue}: start --stores off sends it, reset --yes deletes it with all the stack's data`), st.out)
    assert.ok(lines(st.out).includes(`data kept in ${data}; node scripts/grafana.mjs reset --yes deletes it`), st.out)
    // on, while alloy alone is down, says so
    const down = await s.run(['on', '--settings', join(c.dir, 'down.json')], env)
    assert.equal(down.code, 0, down.err)
    assert.ok(lines(down.out).includes('alloy alone is down: node scripts/grafana.mjs start'), down.out)
    // up starts it again, alloy alone, and says what start says last; up writes no settings, so the
    // address of the local Grafana that on wrote while the stores ran is named, with what takes it out
    writeFileSync(metrics, '')
    writeFileSync(env.SKYGGN_GRAFANA_SETTINGS, loopbackGrafana(c.ports.grafana))
    const back = await s.run(['up'], env)
    assert.equal(back.code, 0, back.err + back.out)
    assert.match(lines(back.out)[0], /^alloy {6}ready {5}\d+\.\d s$/)
    const said = lines(back.out)
    const at = said.indexOf(aloneLines(cfg.forward)[0])
    assert.deepEqual(said.slice(at, at + 3), [...aloneLines(cfg.forward, 'stale'), `grafanaUrl in ${env.SKYGGN_GRAFANA_SETTINGS} names the local Grafana, which is off: node scripts/grafana.mjs on takes it out`], back.out)
    rmSync(env.SKYGGN_GRAFANA_SETTINGS)
    assert.doesNotMatch(back.out, /Grafana: http|sample/)
    assert.deepEqual(readdirSync(data).sort(), ['.skyggn-grafana', 'alloy', 'conf-alloy', 'run'])
    // share, on alloy alone as it runs: it restarts, and no store is named
    const m = await s.run(['share', 'usage,sessions,machine', '--yes'], env)
    assert.equal(m.code, 0, m.err + m.out)
    assert.equal(lines(m.out)[0], 'machine starts: restarting alloy')
    assert.equal(lines(m.out).at(-1), aloneLines({ ...cfg.forward, share: ['usage', 'sessions', 'machine'] })[0])
    // label, on alloy alone as it runs: it restarts, and no store is named
    const l = await s.run(['label', 'desk'], env)
    assert.equal(l.code, 0, l.err + l.out)
    assert.equal(lines(l.out)[0], 'the label becomes desk (was none), as service.instance.id: restarting alloy')
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_FORWARD_LABEL, 'desk')
    // the group machine shared: the machine's figures are read, and the card's poller is asked for
    assert.equal(envOf(pidOf(data, 'otelcol')).SKYGGN_GRAFANA_MACHINE, 'on')
    const g = await s.run(['start', '--yes', '--settings', c.file], env)
    assert.equal(g.code, 0, g.err + g.out)
    assert.ok(lines(g.out).includes('no nvidia-smi here: no GPU figures (the rest of the stack runs)'), g.out)
    assert.ok(!g.out.includes('with the stores off they go with the group machine'), g.out)
  } finally {
    await stopServed({ ...c, env })
  }
})

test('on a terminal, start --stores off asks for the groups under its own head line, and a blank answer starts nothing and saves nothing', { skip: !SCRIPT && 'no script(1) here to give the command a terminal', timeout: 120_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const remote = 'http://127.0.0.1:39985/otlp'
  const question = 'send which? (blank: nothing, so nothing starts; for example usage,sessions,requests) '
  try {
    const blank = await onTerminal(c, ['start', '--stores', 'off', '--to', remote, '--user', '42', '--settings', c.file], '')
    assert.ok(lines(blank).includes('sending what you pick to a remote with Alloy alone; nothing is kept here:'), blank)
    assert.ok(blank.includes(question), blank)
    assert.ok(saidAfter(blank, question, '--stores off needs something to send: --share <groups>'), blank)
    assert.doesNotMatch(blank, /nothing chosen|nothing goes|forwarding a copy|starting/)
    // the refusal is all that follows the question (the terminal echoed the blank line before it was asked)
    assert.equal(blank.slice(blank.indexOf(question)), `${question}--stores off needs something to send: --share <groups>\n`, blank)
    assert.equal(c.saved(), undefined)
    assert.deepEqual(s.starts(), [])
  } finally {
    await stopServed(c)
  }
})

test('alloy alone is all start --stores off fetches, and it says its size alone', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  // an empty cache: with the stores on, start would fetch prometheus first
  const cache = join(c.dir, 'empty-cache')
  mkdirSync(cache)
  const fetched = join(c.dir, 'fetched.log')
  // fetch answers every https address with what is not the pinned build, and writes each down
  const stub = join(c.dir, 'fetch.mjs')
  writeFileSync(stub, `import { appendFileSync } from 'node:fs'
const real = globalThis.fetch
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://')) return real(url, opts)
  appendFileSync(${JSON.stringify(fetched)}, url + '\\n')
  return new Response('not the pinned build')
}
`)
  const env = { ...c.env, SKYGGN_GRAFANA_CACHE: cache }
  try {
    const r = await new Promise(done => {
      const child = spawn(process.execPath, ['--import', pathToFileURL(stub).href, CLI, 'start', '--stores', 'off', '--to', 'http://127.0.0.1:39984/otlp', '--user', '42', '--share', 'usage,sessions', '--yes', '--settings', c.file], { env: callerEnv(env) })
      child.stdin.end()
      let out = ''
      let err = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { err += d })
      child.on('close', code => done({ code, out, err }))
    })
    assert.equal(r.code, 1, r.out)
    assert.deepEqual(lines(r.out), ['starting alloy alone natively', `fetching ${ALLOY.id} (${size(ALLOY.size)})`])
    assert.equal(r.err.trim(), `${ALLOY.url} does not match its pinned sha256: nothing unpacked`)
    assert.deepEqual(readFileSync(fetched, 'utf8').trim().split('\n'), [ALLOY.url])
  } finally {
    c.done()
  }
})

test('with the stores off, share none is refused and share <groups> keeps them off; a list it cannot read is written over by share <groups>, as the line that names it says', { timeout: 60_000 }, async () => {
  const c = await alloyCase('absent')
  const s = servedStack(c.dir)
  const config = c.env.SKYGGN_GRAFANA_CONFIG
  const forward = share => ({ url: 'https://otlp.example.test/otlp', user: '42', tokenFile: c.tokenFile, ...(share === undefined ? {} : { share }) })
  const off = share => `${JSON.stringify({ collector: 'alloy', forward: forward(share), stores: 'off', way: 'native' }, null, 2)}\n`
  const none = 'share none leaves alloy alone nothing to send: stop stops it'
  try {
    for (const share of [['usage', 'sessions'], 'most', ['names'], 3]) {
      const text = off(share)
      writeFileSync(config, text)
      const r = await s.run(['share', 'none'], c.env)
      assert.deepEqual([r.code, r.out, r.err.trim()], [1, '', none], JSON.stringify(share))
      assert.equal(readFileSync(config, 'utf8'), text, JSON.stringify(share))
    }
    // a list it cannot read: the other commands name it and point at share <groups>, which writes over it
    writeFileSync(config, off('most'))
    const st = await s.run(['status', '--settings', c.file], c.env)
    assert.deepEqual([st.code, st.err.trim()], [1, `${config}: forward.share is not a list of groups: share <groups> picks what goes`])
    // the empty list, which the line that names it says share <groups> picks, too
    for (const [text, list] of [[off('most'), ['usage', 'sessions', 'tools']], [off([]), ['usage', 'sessions']], [off(['usage', 'sessions']), ['usage', 'sessions', 'requests']]]) {
      writeFileSync(config, text)
      const r = await s.run(['share', list.join(','), '--yes'], c.env)
      assert.equal(r.code, 0, r.err + r.out)
      assert.equal(lines(r.out).at(-1), `remembered: the next start sends ${list.join(', ')}`)
      assert.deepEqual(c.saved(), { collector: 'alloy', forward: forward(list), stores: 'off', way: 'native' })
    }
    assert.deepEqual(s.starts(), [])
  } finally {
    await stopServed(c)
  }
})
