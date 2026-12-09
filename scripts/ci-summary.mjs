#!/usr/bin/env node
// Reads what scripts/ci.sh left in .ci/ and prints the summary. Exits 1 on any failure.
// Given a folder, it reads that one instead: its spec runs it on folders made up for each case.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { STEPS, surfacesOf } from '../hooks/scenarios.ts'
import { agentsStage, classifySteps, parseTestLog, summarize } from './lib/summary.mjs'

const CI = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '../.ci')
const json = (name, fallback) => (existsSync(join(CI, name)) ? JSON.parse(readFileSync(join(CI, name), 'utf8')) : fallback)
const log = existsSync(join(CI, 'test.log')) ? readFileSync(join(CI, 'test.log'), 'utf8') : ''

const { results, totals } = parseTestLog(log)
const stages = readFileSync(join(CI, 'stages.tsv'), 'utf8').trim().split('\n').map(line => {
  const [name, status, why] = line.split('\t')
  return { name, status, why: why ?? '' }
})
const visual = json('visual.json', { status: 'failed', why: 'did not run', images: [] })
const terminal = json('terminal.json', { status: 'failed', why: 'did not run' })
const unapproved = visual.images.filter(i => i.status === 'skipped').length
const differing = visual.images.filter(i => i.status === 'failed').length
stages.push({ name: 'all tests', status: totals.fail === 0 && totals.pass > 0 ? 'passed' : 'failed', why: `${totals.pass} passed, ${totals.fail} failed` })
stages.push({
  name: 'hologram images',
  status: visual.status === 'skipped' ? 'skipped' : visual.status === 'failed' || visual.images.some(i => i.status === 'failed') ? 'failed' : unapproved ? 'skipped' : 'passed',
  why: visual.why || [
    differing ? `${differing} of ${visual.images.length} differ` : '',
    unapproved ? `${unapproved} of ${visual.images.length} not approved, so not counted` : '',
  ].filter(Boolean).join(', ') || `${visual.images.length} match`,
})
stages.push({ name: 'real terminal', status: terminal.status, why: terminal.why })
const background = json('background.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'background tasks on the real engine', status: background.status, why: background.why })

const agents = json('agents.json', undefined)
stages.push(agentsStage(agents))
const workflows = json('workflows.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'workflows on the real engine', status: workflows.status, why: workflows.why })
const backdrop = json('backdrop.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'backdrop on the real engine', status: backdrop.status, why: backdrop.why })
const grafana = json('grafana.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'grafana on the real engine', status: grafana.status, why: grafana.why })
const alloy = json('grafana-alloy.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'grafana through alloy', status: alloy.status, why: alloy.why })

const { ok, text } = summarize({ steps: classifySteps(STEPS, surfacesOf, results, agents?.proofs), stages, images: visual.images })
console.log(text)
process.exit(ok ? 0 : 1)
