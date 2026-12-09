#!/usr/bin/env node
// The graphics card's poller: every 30 s it asks nvidia-smi for the whole card's use, memory,
// temperature and power, and sends them as OTLP metrics to the stack's own collector on its local
// port. node scripts/grafana.mjs starts it with the stack when the card's figures are asked for
// (start --gpu on), on both paths, and stops it with the stack.
//
//   node scripts/grafana-gpu.mjs --port <collector's OTLP HTTP port> --pid-file <file> [--every <ms>]
//
// It runs only while the pid file names it: at each reading it looks, and leaves when the file is
// gone or names another process, so it never runs twice and is never left behind by a stop that
// removed the file. When nvidia-smi fails or is missing it carries on and tries again at the next
// reading, saying so in its log once each time that changes.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

import { GPU_ARGS, GPU_EVERY_MS, GPU_TIMEOUT_MS, gpuBody, gpuTrouble, parseGpus } from './lib/grafana-gpu.mjs'

const { values } = parseArgs({ options: { port: { type: 'string' }, 'pid-file': { type: 'string' }, every: { type: 'string' } } })
const port = Number(values.port)
const pidFile = values['pid-file']
// SKYGGN_GRAFANA_GPU_EVERY_MS is for the specs, which cannot wait 30 s a reading
const every = Number(values.every ?? process.env.SKYGGN_GRAFANA_GPU_EVERY_MS ?? GPU_EVERY_MS)
if (!(port > 0 && port < 65536) || !pidFile || !(every >= 50)) {
  console.error('usage: node scripts/grafana-gpu.mjs --port <port> --pid-file <file> [--every <ms>]')
  process.exit(2)
}

const mine = () => {
  try { return Number(readFileSync(pidFile, 'utf8').trim()) === process.pid } catch { return false }
}

// a line in the log only when what happens changes
let said = ''
const say = line => {
  if (line === said) return
  said = line
  console.log(`${new Date().toISOString()} ${line}`)
}

const read = () => new Promise(done => {
  execFile('nvidia-smi', GPU_ARGS, { timeout: GPU_TIMEOUT_MS, encoding: 'utf8', maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
    const status = error && typeof error.code === 'number' ? error.code : 0
    const trouble = gpuTrouble({ error: error && typeof error.code !== 'number' ? error : undefined, status, stderr })
    done({ trouble, stdout })
  })
})

async function tick() {
  if (!mine()) {
    say('the pid file no longer names this poller: leaving')
    process.exit(0)
  }
  const { trouble, stdout } = await read()
  if (trouble) return say(`${trouble}: no GPU figures this time, trying again in ${Math.round(every / 1000)} s`)
  const gpus = parseGpus(stdout)
  const body = gpuBody(gpus, Date.now())
  if (!body) return say('nvidia-smi named no card: no GPU figures this time')
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/metrics`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    })
    say(res.ok ? `sending the figures of ${gpus.length} card${gpus.length > 1 ? 's' : ''}` : `the collector answered HTTP ${res.status}`)
  } catch (err) {
    say(`the collector on 127.0.0.1:${port} does not answer (${err?.cause?.code ?? err?.name ?? 'error'})`)
  }
}

for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => process.exit(0))

const loop = async () => {
  await tick()
  setTimeout(loop, every)
}
// the command writes the pid file just after it starts this: wait for it a moment at first
const first = Date.now()
const begin = () => (mine() || Date.now() - first > 3000 ? loop() : setTimeout(begin, 50))
begin()
