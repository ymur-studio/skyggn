import assert from 'node:assert/strict'
import { test } from 'node:test'

import { readdirSync, readFileSync } from 'node:fs'

import { STEPS, VERSION } from '../../mod/hooks/scenarios.ts'
import { agentsStage, classifySteps, parseTestLog, summarize } from '../lib/summary.mjs'

const surfaces = s => s.surfaces ?? ['terminal', 'desktop']
const none = { id: 'a', needs: 'none' }
const eyes = { id: 'b', needs: 'human-eyes', why: 'look' }
const real = { id: 'c', needs: 'real-agents', why: 'tokens' }
const passed = new Map([['step a [terminal]', 'pass'], ['step a [desktop]', 'pass']])

test('reads pass and fail lines and the totals', () => {
  const { results, totals } = parseTestLog('(pass) step a [terminal] [12.5ms]\n(fail) step b [desktop] [3ms]\n\n 4 pass\n 1 fail\n')
  assert.equal(results.get('step a [terminal]'), 'pass')
  assert.equal(results.get('step b [desktop]'), 'fail')
  assert.deepEqual(totals, { pass: 4, fail: 1 })
})

test('a step passes only if it passed on every surface', () => {
  const [one] = classifySteps([none], surfaces, new Map([['step a [terminal]', 'pass'], ['step a [desktop]', 'fail']]))
  assert.equal(one.status, 'failed')
})

test('a none step with no result is a failure, never a pass or a skip', () => {
  const [one] = classifySteps([none], surfaces, new Map())
  assert.equal(one.status, 'failed')
  assert.match(one.why, /no test result/)
})

test('human and real steps are skipped with their reason, even if a test by that name passed', () => {
  const steps = classifySteps([eyes, real], surfaces, new Map([['step b [terminal]', 'pass'], ['step b [desktop]', 'pass']]))
  assert.deepEqual(steps.map(s => s.status), ['skipped', 'skipped'])
  assert.deepEqual(steps.map(s => s.why), ['look', 'tokens'])
})

test('the summary counts a skip as neither validated nor failed', () => {
  const steps = classifySteps([none, eyes, real], surfaces, passed)
  const { ok, text } = summarize({ steps, stages: [{ name: 'validate', status: 'passed', why: '' }], images: [] })
  assert.equal(ok, true)
  assert.match(text, /Validated: 1 of 3 steps/)
  assert.match(text, /Skipped: 2 steps\. A skipped step is not a pass\./)
  assert.match(text, /– b \[human-eyes\]: look/)
  assert.match(text, /– c \[real-agents\]: tokens/)
})

test('a failed stage or image fails the run', () => {
  const steps = classifySteps([none], surfaces, passed)
  assert.equal(summarize({ steps, stages: [{ name: 'x', status: 'failed', why: '' }], images: [] }).ok, false)
  assert.equal(summarize({ steps, stages: [], images: [{ name: 'i', status: 'failed', why: 'differs' }] }).ok, false)
})

test('a real-agents step proved with a fake model is reported apart, never as plainly validated', () => {
  const proofs = { c: { status: 'passed', why: 'stopped' } }
  const steps = classifySteps([none, real], surfaces, passed, proofs)
  assert.equal(steps[1].status, 'fake-model')
  const { ok, text } = summarize({ steps, stages: [], images: [] })
  assert.equal(ok, true)
  assert.match(text, /Validated: 1 of 2 steps/)
  assert.match(text, /Validated with a fake model: 1 of 2 steps/)
  assert.match(text, /Not proof of how a real model behaves/)
})

test('a failed fake model check fails the step', () => {
  const [one] = classifySteps([real], surfaces, new Map(), { c: { status: 'failed', why: 'kept working' } })
  assert.equal(one.status, 'failed')
  assert.equal(summarize({ steps: [one], stages: [], images: [] }).ok, false)
})

test('a proof cannot speak for a step that is not a real-agents step', () => {
  const [one] = classifySteps([eyes], surfaces, new Map(), { b: { status: 'passed', why: 'x' } })
  assert.equal(one.status, 'skipped')
})

test('with no proof, a real-agents step stays skipped with its reason', () => {
  const [one] = classifySteps([real], surfaces, new Map(), {})
  assert.deepEqual([one.status, one.why], ['skipped', 'tokens'])
})

test('an agent check that left no file at all failed, and fails the run', () => {
  const stage = agentsStage(undefined)
  assert.deepEqual(stage, { name: 'agents on the real engine', status: 'failed', why: 'did not run' })
  assert.equal(summarize({ steps: classifySteps([real], surfaces, new Map()), stages: [stage], images: [] }).ok, false)
})

test('an agent check that was left out is skipped with its reason, and one that ran counts its proofs', () => {
  const left = agentsStage({ missing: 'left out with SKYGGN_SKIP_TERMINAL=1', proofs: {} })
  assert.deepEqual([left.status, left.why], ['skipped', 'left out with SKYGGN_SKIP_TERMINAL=1'])
  const proved = { status: 'passed', why: 'stopped' }
  const unreached = { status: 'failed', why: 'its session broke before it ran: no prompt' }
  assert.deepEqual(agentsStage({ missing: '', proofs: { c: proved, d: proved } }).status, 'passed')
  const broken = agentsStage({ missing: '', proofs: { c: proved, d: unreached } })
  assert.deepEqual([broken.status, broken.why], ['failed', '1 of 2 steps, with a fake model'])
  assert.equal(agentsStage({ missing: '', proofs: {} }).status, 'failed')
})

test('the version the pane shows matches the manifest', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  assert.equal(VERSION, manifest.version)
})

test('package.json and its lock give the manifest\'s version', () => {
  const read = file => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'))
  const { version } = read('.claude-plugin/plugin.json')
  const lock = read('package-lock.json')
  assert.deepEqual([read('package.json').version, lock.version, lock.packages[''].version], [version, version, version])
})

test('the manifest says which hosts an http otlpEndpoint may name, the ones the mod takes, as a URL parser reads the host', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  assert.match(manifest.userConfig.otlpEndpoint.description, / An https address may name any host; an http one only a host that a URL parser reads as 127\.0\.0\.1, localhost or \[::1\]\. /)
  const code = readFileSync(new URL('../../mod/hooks/export.ts', import.meta.url), 'utf8')
  assert.match(code, /^const LOOPBACK = \['127\.0\.0\.1', 'localhost', '\[::1\]'\]$/m)
  assert.match(code, /^ {2}if \(url\.protocol === 'http:' && !LOOPBACK\.includes\(url\.hostname\)\) return ''$/m)
})

test('each address option\'s manifest line names the forms the mod refuses, a backslash and an @ in the path, and how a name or password writes them', async () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  const { endpointOf, grafanaOf } = await import('../../mod/hooks/export.ts')
  for (const [name, judge] of [['otlpEndpoint', endpointOf], ['grafanaUrl', grafanaOf]]) {
    assert.match(manifest.userConfig[name].description, / an address holding a \\, or an @ in its path[,:] .*write \/ \\ @ in a name or password as %2F %5C %40\.$/i, name)
    for (const refused of ['https://u:a/b@h.example', 'https://u:a\\b@h.example', 'https://h.example/a@b', 'https://h.example/a\\b']) assert.equal(judge(refused), '', `${name} ${refused}`)
    assert.notEqual(judge('https://u:a%2Fb%5Cc%40d@h.example'), '', name)
  }
})

test('the backdrop\'s options in the manifest: backdrop, backdropLabels, backdropCopies, backdropColors in that order, backdropColors a string defaulting to own and offering own and palette', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  const keys = Object.keys(manifest.userConfig)
  assert.deepEqual(keys.filter(key => /^backdrop/i.test(key)), ['backdrop', 'backdropLabels', 'backdropCopies', 'backdropColors'])
  const colors = manifest.userConfig.backdropColors
  assert.equal(colors.type, 'string')
  assert.equal(colors.default, 'own')
  assert.deepEqual(colors.options, ['own', 'palette'])
  assert.equal(colors.required, false)
})

test('what a person reads spells color with no u: every option\'s title and description, the README and the docs beside it, and every walkthrough step\'s words; the pane\'s colors option names the backdrop\'s colors option by its title', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
  const options = Object.entries(manifest.userConfig)
  assert.ok(options.length > 10)
  const said = [
    ...options.flatMap(([key, o]) => [[`${key} title`, o.title], [`${key} description`, o.description]]),
    // the README and every page under docs/ but the agents' folder
    ...['README.md', ...readdirSync(new URL('../../docs/', import.meta.url)).filter(f => f.endsWith('.md')).map(f => `docs/${f}`)].map(f => [f, readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')]),
    ...STEPS.flatMap(step => ['title', 'why', 'explain', 'willDo', 'lookFor'].map(field => [`${step.id} ${field}`, step[field]])),
  ]
  assert.ok(STEPS.length > 100)
  for (const f of ['docs/runbook.md', 'docs/guide.md', 'docs/grafana.md', 'docs/development.md']) assert.ok(said.some(([where]) => where === f), f)
  assert.deepEqual(said.filter(([, text]) => /colour/i.test(String(text ?? ''))).map(([where]) => where), [])
  // Presence: the words read hold color, so the check reads them.
  assert.ok(said.filter(([, text]) => /color/i.test(String(text ?? ''))).length >= 4)
  assert.equal(manifest.userConfig.palette.title, 'Pane colors')
  assert.match(manifest.userConfig.palette.description, new RegExp(`${manifest.userConfig.backdropColors.title}`), 'the palette option does not say it colors the backdrop too')
})

test('the backdrop colors eye step asks only for what a person can see: the palette\'s hues and the words reading, the dots taking and swapping hues, and no comparison with colors nothing on screen shows', () => {
  const step = STEPS.find(s => s.id === 'eyes-backdrop-colors')
  assert.ok(step, 'no eyes-backdrop-colors step')
  for (const asked of ['aurora is drawn in lit\'s hues and the words still read', 'press a dot in context color and one in week color: the two readings take those hues; a dot the other row holds swaps them']) assert.ok(step.lookFor.includes(asked), asked)
  assert.doesNotMatch(step.lookFor, /fainter|strongest|stronger than/i)
})

const MANIFEST = () => JSON.parse(readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'))
// The options a default made in the look fold covers.
const COVERED = ['openButton', 'bandPicture', 'panePicture', 'palette', 'backdrop', 'backdropLabels', 'backdropCopies', 'backdropColors']
const WINS = 'A default made in skyggn\'s look fold wins over this.'

test('openButton stands right after hideAfterMinutes: a boolean, on by default, titled for what it keeps', () => {
  const options = MANIFEST().userConfig
  const keys = Object.keys(options)
  assert.equal(keys[keys.indexOf('hideAfterMinutes') + 1], 'openButton')
  const open = options.openButton
  assert.deepEqual([open.type, open.default, open.required, open.title], ['boolean', true, false, 'Open button while nothing is at work'])
  assert.equal(open.description, `While the band has nothing to show, keep ◈ skyggn and its open button above the prompt. Off, nothing is drawn above the prompt once the band has hidden; with a hide time of 0 the band never hides, so this changes nothing. /skyggn opens the pane, where the look fold turns it on again. ${WINS}`)
  const hide = options.hideAfterMinutes
  assert.equal(hide.title, 'Hide the band\'s figures after (minutes)')
  assert.equal(hide.description, 'How long the band\'s figures stay up once every agent and task has ended; then only its open button stays, unless the open button is off. 0 keeps them up always, even before the first agent.')
})

test('/config titles the look fold\'s options by the fold\'s own words, and each says a default made in the fold wins over it', () => {
  const options = MANIFEST().userConfig
  assert.deepEqual(
    Object.fromEntries(['palette', 'bandPicture', 'panePicture', 'backdrop', 'backdropLabels', 'backdropCopies', 'backdropColors'].map(key => [key, options[key].title])),
    { palette: 'Pane colors', bandPicture: 'Prompt picture', panePicture: 'Pane picture', backdrop: 'Backdrop', backdropLabels: 'Backdrop labels', backdropCopies: 'Backdrop text copies', backdropColors: 'Backdrop colors' },
  )
  assert.deepEqual(COVERED.filter(key => !options[key].description.endsWith(` ${WINS}`)), [])
  // Presence: the sentence is read where it stands, and no option it does not cover says it.
  assert.equal(Object.values(options).filter(o => o.description.includes(WINS)).length, COVERED.length)
  // backdropColors keeps its two values, and says what each draws in the fold's words.
  assert.deepEqual(options.backdropColors.options, ['own', 'palette'])
  assert.equal(options.backdropColors.description, `own: the idea's own colors; palette: in the pane's palette's hues, at the stronger of its colors and the idea's own (the look fold says as pane). The look fold also picks a palette by name, or custom hues. ${WINS}`)
  // The pane's colors reach the band only while the prompt's colors are as pane, and the backdrop only as hues.
  assert.equal(options.palette.description, `The colors of the pane's pictures and text, and of the band's while the look fold's prompt colors is as pane, and the hues of the backdrop with Backdrop colors at palette. grid is skyggn's own. ${WINS}`)
})
