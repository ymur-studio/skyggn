// The stack's commands that wait, in the slower lane: stop beside a stack it cannot stop from here, for
// each answer Docker gives, takes the export out, leaves the stack and says what stops it; and down with
// Alloy as the collector stops it first and kills it after 15 s, or says the system refused the kill. The
// command runs against a stub docker, a stack this command did not start and a cache of fake programs
// (grafana-fakes.mjs).
// grafana-start.spec.mjs holds stop's other ways, and grafana-collector.spec.mjs Alloy's other ways, on
// every change. Nothing here reaches the network.
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, test } from 'node:test'

import { CLI, endAll as killAll, fakeCache, pause, quietOffset } from '../fakes.mjs'
import { BEFORE, COMPOSE, NO_CONFIG, SESSIONS, binOf, cli, cliAsync, faults, lines, scratch, startAs, startCase, strangerStack, taken } from '../grafana-fakes.mjs'

// The command in these specs never runs on the default ports, which are a person's own stack's.
const QUIET = quietOffset()
// Nor does it read a person's config file: cli and cliAsync hand it NO_CONFIG,
// which a start that saves its way writes. The file goes when the spec ends.
after(() => rmSync(NO_CONFIG, { force: true }))
// Nor this machine's Claude Code managed settings: a path no file can be at (under a file), which
// every command these specs run inherits, so `on` and doctor read none.
process.env.SKYGGN_GRAFANA_MANAGED_SETTINGS = join(CLI, 'managed-settings.json')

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

test('the collector goes first with Alloy too, and a kill after 15 s is said; a kill the system refuses is said as that, never as a kill', { timeout: 90_000 }, async () => {
  for (const refused of [false, true]) {
    const dir = scratch()
    const pids = []
    try {
      const cache = fakeCache(dir)
      const data = join(dir, 'data')
      const log = join(dir, 'order.log')
      // this Alloy ignores TERM: the command kills it after 15 s, and says so
      const alloy = startAs(data, 'otelcol', binOf(cache, 'otelcol', 'alloy'), `trap 'echo alloy >> ${log}' TERM; while :; do sleep 0.1; done`)
      pids.push(alloy)
      for (const s of ['prometheus', 'loki', 'tempo', 'grafana']) {
        pids.push(startAs(data, s, binOf(cache, s), `trap 'echo ${s} >> ${log}; exit 0' TERM; while :; do sleep 0.1; done`))
      }
      await pause(300)
      const env = { SKYGGN_GRAFANA_DATA: data, SKYGGN_GRAFANA_CACHE: cache, SKYGGN_GRAFANA_OFFSET: QUIET }
      const r = await cliAsync(['down'], refused ? { ...env, SKYGGN_SPEC_NO_SIGNAL: 'SIGKILL', NODE_OPTIONS: [process.env.NODE_OPTIONS, faults(dir)].filter(Boolean).join(' ') } : env)
      const order = readFileSync(log, 'utf8').trim().split('\n')
      assert.equal(order[0], 'alloy', order.join(' '))
      assert.deepEqual(order.slice(1).sort(), ['grafana', 'loki', 'prometheus', 'tempo'])
      if (!refused) {
        assert.equal(r.code, 0, r.err)
        assert.deepEqual(lines(r.out), ['alloy did not stop within 15 s: killed it', `stopped prometheus, loki, tempo, alloy, grafana; data kept in ${data}`])
        continue
      }
      assert.equal(r.code, 1, r.out)
      assert.deepEqual(lines(r.out), [`stopped prometheus, loki, tempo, grafana; data kept in ${data}`])
      assert.equal(r.err.trim(), `cannot stop alloy (pid ${alloy}): the system refused the signal (a sandbox?): run this command outside the sandbox`)
    } finally {
      killAll(pids)
      rmSync(dir, { recursive: true, force: true })
    }
  }
})
