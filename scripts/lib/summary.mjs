// The CI summary. A step is validated only if its own test passed on every surface it runs on.
// A skipped step never counts as a pass, and a step with no test result is a failure.

const RESULT = /^\((pass|fail|skip)\) (.+?) \[[\d.]+m?s\]$/

export function parseTestLog(log) {
  const results = new Map()
  for (const line of log.split('\n')) {
    const m = RESULT.exec(line.trim())
    if (m) results.set(m[2], m[1])
  }
  const count = /^\s*(\d+) (pass|fail)$/gm
  const totals = { pass: 0, fail: 0 }
  for (const m of log.matchAll(count)) totals[m[2]] = Number(m[1])
  return { results, totals }
}

// `proofs` holds what scripts/agent-check.mjs found: real engine, scripted model. A real-agents
// step it proved is reported apart, because no real model took part.
export function classifySteps(steps, surfacesOf, results, proofs = {}) {
  return steps.map(step => {
    const proof = step.needs === 'real-agents' ? proofs[step.id] : undefined
    if (proof?.status === 'passed') return { id: step.id, status: 'fake-model', needs: step.needs, why: proof.why }
    if (proof?.status === 'failed') return { id: step.id, status: 'failed', needs: step.needs, why: `fake model check: ${proof.why}` }
    if (step.needs !== 'none') return { id: step.id, status: 'skipped', needs: step.needs, why: step.why ?? 'no reason given' }
    const outcomes = surfacesOf(step).map(surface => ({ surface, result: results.get(`step ${step.id} [${surface}]`) }))
    const bad = outcomes.filter(o => o.result !== 'pass')
    if (bad.length === 0) return { id: step.id, status: 'validated', needs: 'none', why: `passed on ${outcomes.map(o => o.surface).join(', ')}` }
    return { id: step.id, status: 'failed', needs: 'none', why: bad.map(o => `${o.surface}: ${o.result === 'fail' ? 'failed' : 'no test result'}`).join(', ') }
  })
}

// The agent check's own line, from what it left in agents.json. Nothing at all means it broke
// before it could say so: failed, as for the other real-engine checks, and never skipped.
export function agentsStage(agents) {
  const name = 'agents on the real engine'
  if (!agents) return { name, status: 'failed', why: 'did not run' }
  const all = Object.values(agents.proofs)
  const failed = all.filter(p => p.status === 'failed').length
  return {
    name,
    status: agents.missing ? 'skipped' : failed || all.length === 0 ? 'failed' : 'passed',
    why: agents.missing || `${all.length - failed} of ${all.length} steps, with a fake model`,
  }
}

// `stages` is each named check's outcome: { name, status: 'passed'|'failed'|'skipped', why }.
export function summarize({ steps, stages, images }) {
  const of = status => steps.filter(s => s.status === status)
  const failedStages = stages.filter(s => s.status === 'failed')
  const failedImages = images.filter(i => i.status === 'failed')
  const ok = of('failed').length === 0 && failedStages.length === 0 && failedImages.length === 0
  const lines = ['', '=== skyggn CI summary ===', '', 'Checks:']
  for (const s of stages) lines.push(`  ${s.status.toUpperCase().padEnd(8)} ${s.name}${s.why ? `: ${s.why}` : ''}`)
  lines.push('', `Validated: ${of('validated').length} of ${steps.length} steps`)
  for (const s of of('validated')) lines.push(`  ✓ ${s.id} (${s.why})`)
  if (of('failed').length) {
    lines.push('', `Failed: ${of('failed').length}`)
    for (const s of of('failed')) lines.push(`  ✕ ${s.id}: ${s.why}`)
  }
  if (of('fake-model').length) {
    lines.push('', `Validated with a fake model: ${of('fake-model').length} of ${steps.length} steps. Real engine and real presses, but a scripted model. Not proof of how a real model behaves.`)
    for (const s of of('fake-model')) lines.push(`  ≈ ${s.id}: ${s.why}`)
  }
  lines.push('', `Skipped: ${of('skipped').length} steps. A skipped step is not a pass.`)
  for (const s of of('skipped')) lines.push(`  – ${s.id} [${s.needs}]: ${s.why}`)
  if (images.length) {
    lines.push('', 'Hologram images:')
    for (const i of images) lines.push(`  ${i.status === 'passed' ? '✓' : i.status === 'failed' ? '✕' : '–'} ${i.name}${i.why ? `: ${i.why}` : ''}`)
  }
  lines.push('', ok ? 'RESULT: PASS for what ran. Everything listed as skipped is still unproven.' : 'RESULT: FAIL')
  return { ok, text: lines.join('\n') }
}

// The commit part's own stages: go and the script specs (SKYGGN_CI_PART=commit). The part starts no
// Claude Code session; one spec runs `claude plugin validate` when a claude is on the PATH.
export const COMMIT_STAGES = ['go', 'script specs']
// The slow part's own stage: the specs under scripts/specs/slow/ (SKYGGN_CI_PART=slow). The build and
// commit parts write it as skipped.
export const SLOW_STAGES = ['slow specs']
// The stage lines every run of the build part or of the whole writes in .ci/stages.tsv, besides the
// checks the summary reads from files of their own. The build part writes go, the script specs and the
// slow specs as skipped.
export const RUN_STAGES = ['engine', 'validate', 'outside access', 'inbound hooks', 'validate warnings', 'shaders', 'type-check', 'tests on a second engine', ...COMMIT_STAGES, ...SLOW_STAGES]

// The stages with a line for each name in `required` that has none: failed, as it did not run. A run
// whose lane or step ended before it wrote its line fails, in every part.
export function withRequired(stages, required) {
  return [...stages, ...required.filter(name => !stages.some(s => s.name === name)).map(name => ({ name, status: 'failed', why: 'did not run' }))]
}

// A part's summary: the stages it wrote, each of `required` with no line failed as it did not run, and
// nothing of the parts that did not run here, so none of their checks reads as failed or passed.
function partSummary(stages, { part, required, elsewhere }) {
  const all = withRequired(stages, required)
  const ok = !all.some(s => s.status === 'failed')
  const lines = ['', `=== skyggn CI summary: the ${part} part ===`, '', 'Checks:']
  for (const s of all) lines.push(`  ${s.status.toUpperCase().padEnd(8)} ${s.name}${s.why ? `: ${s.why}` : ''}`)
  lines.push('', elsewhere)
  lines.push('', ok ? 'RESULT: PASS for what ran. Everything listed as skipped is still unproven.' : 'RESULT: FAIL')
  return { ok, text: lines.join('\n') }
}
const BUILD_ELSEWHERE = 'the engine, validate, the tests, the type-check, the images and the real-engine checks are in SKYGGN_CI_PART=build or all.'

// The commit part's summary: its own stages and the slow specs, which it writes as skipped. A commit
// stage with no line did not run: failed.
export function commitSummary(stages) {
  return partSummary(stages, { part: 'commit', required: [...COMMIT_STAGES, ...SLOW_STAGES], elsewhere: `The build part did not run here: ${BUILD_ELSEWHERE}` })
}

// The slow part's summary: the slow specs alone. With no line for them they did not run: failed.
export function slowSummary(stages) {
  return partSummary(stages, { part: 'slow', required: SLOW_STAGES, elsewhere: `The build and commit parts did not run here: ${BUILD_ELSEWHERE} Go and the script specs are in SKYGGN_CI_PART=commit or all.` })
}

// The stack part's own stages (SKYGGN_CI_PART=stack), each read from its check's record: the native check
// and the two stack checks on the cache it filled.
export const STACK_STAGES = ['the stack natively', 'grafana on the real engine', 'grafana through alloy']

// The why native.sh writes for the two checks that start a real claude when SKYGGN_SKIP_TERMINAL=1 leaves
// them out: the one skip the stack part takes.
export const LEFT_OUT = 'left out with SKYGGN_SKIP_TERMINAL=1'

// The stack part's summary, from the records each check wrote (`native`, `grafana`, `alloy`; undefined for
// none, which did not run: failed), each case of the native check that did not pass named on a line of
// its own, and the stages the part wrote. The part is there to make these proofs, so a skip fails it: a
// skipped record or native case is failed, its why kept. Only the two checks' records left out with
// SKYGGN_SKIP_TERMINAL=1 stay skipped.
export function stackSummary(stages, { native, grafana, alloy }) {
  const records = [[STACK_STAGES[0], native], [STACK_STAGES[1], grafana], [STACK_STAGES[2], alloy]]
  const all = [...stages]
  const judged = (status, why, kept = false) => (status === 'skipped' && !kept ? { status: 'failed', why: `skipped in the stack part: ${why}` } : { status, why })
  for (const [name, r] of records) {
    if (!r) continue
    all.push({ name, ...judged(r.status, r.why ?? '', name !== STACK_STAGES[0] && r.why === LEFT_OUT) })
    if (name === STACK_STAGES[0]) for (const c of (r.cases ?? []).filter(c => c.status !== 'passed')) all.push({ name: 'native case', ...judged(c.status, `${c.name}: ${c.why}`) })
  }
  return partSummary(all, { part: 'stack', required: STACK_STAGES, elsewhere: `The build, commit and slow parts did not run here: ${BUILD_ELSEWHERE} Go and the script specs are in SKYGGN_CI_PART=commit or all, the slower specs in slow.` })
}

// The spec tests node skipped, read from the TAP a run of `node --test` writes (.ci/specs.log): each by
// its title, with the reason it gave, and node's count of the tests that passed. A title or reason node
// escaped (\# and \\) is read back unescaped.
const SPEC_SKIP = /^\s*ok \d+ - (.*?) # SKIP(?: (.*))?$/
export function specSkips(log) {
  const unescape = text => text.replace(/\\(.)/g, '$1')
  const tests = []
  for (const line of String(log ?? '').split('\n')) {
    const m = SPEC_SKIP.exec(line)
    if (m) tests.push({ title: unescape(m[1]), why: m[2] ? unescape(m[2]) : 'no reason given' })
  }
  const passed = [...String(log ?? '').matchAll(/^# pass (\d+)$/gm)].map(m => Number(m[1])).at(-1)
  return { passed, tests }
}

// The stages with every spec test a spec stage skipped named after that stage, one `spec test` line each,
// skipped, with its title and reason, and the stage's own line counting them. `logs` holds each spec
// stage's log by the stage's name: the script specs' .ci/specs.log, the slow specs' .ci/slow-specs.log. A
// spec test that skipped is no pass: the summary, and the driver's line for the run, say so. A stage that
// did not run, or a run with no skip, stays as it is.
export function withSpecSkips(stages, logs) {
  return Object.entries(logs).reduce((all, [name, log]) => skipsAfter(all, name, log), stages)
}
function skipsAfter(stages, name, log) {
  const at = stages.findIndex(s => s.name === name && s.status !== 'skipped')
  if (at < 0 || log === undefined) return stages
  const { passed, tests } = specSkips(log)
  if (!tests.length) return stages
  const count = `${passed === undefined ? '' : `${passed} passed, `}${tests.length} skipped, each named below`
  const stage = { ...stages[at], why: stages[at].status === 'passed' ? `passed for what ran: ${count}` : [stages[at].why, count].filter(Boolean).join('; ') }
  const skips = tests.map(t => ({ name: 'spec test', status: 'skipped', why: `${t.title}: ${t.why}` }))
  return [...stages.slice(0, at), stage, ...skips, ...stages.slice(at + 1)]
}
