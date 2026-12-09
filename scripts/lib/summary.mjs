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
