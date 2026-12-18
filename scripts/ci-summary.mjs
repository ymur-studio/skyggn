#!/usr/bin/env node
// Reads what scripts/ci.sh left in .ci/ and prints the summary. Exits 1 on any failure.
// Given a folder, it reads that one instead: its spec runs it on folders made up for each case.
// With --part commit or --part slow it reads that part's stages alone, since the other parts did not run;
// with --part stack, the records of its three checks.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { STEPS, surfacesOf } from '../mod/hooks/scenarios.ts'
import { agentsStage, classifySteps, commitSummary, parseTestLog, RUN_STAGES, slowSummary, stackSummary, summarize, withRequired, withSpecSkips } from './lib/summary.mjs'

const args = process.argv.slice(2)
const at = args.indexOf('--part')
const part = at < 0 ? 'all' : args[at + 1]
if (at >= 0) args.splice(at, 2)
if (!['all', 'build', 'commit', 'slow', 'stack'].includes(part)) {
  console.error(`--part is all, build, commit, slow or stack, not ${part ?? 'nothing'}`)
  process.exit(2)
}
const CI = args[0] || join(dirname(fileURLToPath(import.meta.url)), '../.ci')
const json = (name, fallback) => (existsSync(join(CI, name)) ? JSON.parse(readFileSync(join(CI, name), 'utf8')) : fallback)
const log = existsSync(join(CI, 'test.log')) ? readFileSync(join(CI, 'test.log'), 'utf8') : ''

// each spec test a spec stage skipped, named with its reason (specs.log and slow-specs.log, as node wrote them)
const logOf = name => (existsSync(join(CI, name)) ? readFileSync(join(CI, name), 'utf8') : undefined)
const written = withSpecSkips(readFileSync(join(CI, 'stages.tsv'), 'utf8').split('\n').filter(Boolean).map(line => {
  const [name, status, why] = line.split('\t')
  return { name, status, why: why ?? '' }
}), { 'script specs': logOf('specs.log'), 'slow specs': logOf('slow-specs.log') })
if (part === 'stack') {
  const { ok, text } = stackSummary(written, { native: json('native.json', undefined), grafana: json('grafana.json', undefined), alloy: json('grafana-alloy.json', undefined) })
  console.log(text)
  process.exit(ok ? 0 : 1)
}
if (part === 'commit' || part === 'slow') {
  const { ok, text } = (part === 'commit' ? commitSummary : slowSummary)(written)
  console.log(text)
  process.exit(ok ? 0 : 1)
}
// every line a run writes, a missing one as failed: did not run
const stages = withRequired(written, RUN_STAGES)
const { results, totals } = parseTestLog(log)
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
const install = json('install.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'install by name on the real engine', status: install.status, why: install.why })
const grafana = json('grafana.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'grafana on the real engine', status: grafana.status, why: grafana.why })
const alloy = json('grafana-alloy.json', { status: 'failed', why: 'did not run' })
stages.push({ name: 'grafana through alloy', status: alloy.status, why: alloy.why })

const { ok, text } = summarize({ steps: classifySteps(STEPS, surfacesOf, results, agents?.proofs), stages, images: visual.images })
console.log(text)
process.exit(ok ? 0 : 1)
