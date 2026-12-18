// The workflow files under .github/workflows: ci.yml, the hosted run, held to the parts and settings the
// driver, scripts/ci-builds.sh, hands its runs (the driver run on stubs, scripts/specs/ci-driver.mjs), and
// every workflow file held to three rules: read-only, each action pinned by its commit, no kept credentials.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { TESTED } from '../lib/doctor.mjs'
import { GO_ENV, goLineOf } from '../lib/go-check.mjs'
import { LONG, builds, commits, driverRun, slows } from './ci-driver.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const read = f => readFileSync(join(ROOT, f), 'utf8')

// A reader of the YAML this workflow is written in: block maps and lists, plain and quoted scalars, a
// flow list of scalars, literal blocks (|) and comments. It throws on a line it cannot place.
function yamlOf(text) {
  const lines = text.split('\n').map(raw => ({ indent: raw.search(/\S|$/), body: raw.trim(), raw }))
  let i = 0
  const skip = () => { while (i < lines.length && (lines[i].body === '' || lines[i].body.startsWith('#'))) i++ }
  const scalar = s => {
    if (/^'/.test(s)) return s.slice(1, s.indexOf("'", 1)).replaceAll("''", "'")
    if (/^"/.test(s)) return s.slice(1, s.indexOf('"', 1))
    s = s.replace(/\s+#.*$/, '')
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(',').map(x => scalar(x.trim())).filter(x => x !== '')
    return s
  }
  const block = n => {
    const out = []
    while (i < lines.length && (lines[i].body === '' || lines[i].indent > n)) out.push(lines[i++].raw)
    while (out.length && out.at(-1).trim() === '') out.pop()
    const cut = Math.min(...out.filter(l => l.trim()).map(l => l.search(/\S/)))
    return out.map(l => l.slice(cut)).join('\n')
  }
  const node = n => {
    skip()
    if (i >= lines.length || lines[i].indent < n) return null
    return lines[i].body.startsWith('-') ? list(lines[i].indent) : map(lines[i].indent)
  }
  function map(n) {
    const out = {}
    for (skip(); i < lines.length && lines[i].indent >= n; skip()) {
      const { indent, body } = lines[i]
      const m = /^([^\s:'"][^:]*?):(?:\s+(.*))?$/.exec(body)
      if (indent !== n || !m) throw new Error(`line ${i + 1} is no key of the map at ${n}: ${body}`)
      i++
      if (m[2] === undefined || m[2] === '') out[m[1]] = node(n + 1)
      else if (m[2] === '|') out[m[1]] = block(n)
      else out[m[1]] = scalar(m[2])
    }
    return out
  }
  function list(n) {
    const out = []
    for (skip(); i < lines.length && lines[i].indent >= n; skip()) {
      const { indent, body } = lines[i]
      if (indent !== n || !body.startsWith('-')) throw new Error(`line ${i + 1} is no item of the list at ${n}: ${body}`)
      const rest = body.slice(1).trimStart()
      if (rest === '') { i++; out.push(node(n + 1)); continue }
      if (/^[^\s:'"[][^:]*:(\s|$)/.test(rest)) {
        lines[i] = { ...lines[i], indent: n + body.length - rest.length, body: rest }
        out.push(map(lines[i].indent))
      } else {
        i++
        out.push(scalar(rest))
      }
    }
    return out
  }
  const doc = node(0)
  skip()
  if (i < lines.length) throw new Error(`line ${i + 1} is outside the document: ${lines[i].body}`)
  return doc
}

// The settings the driver hands a run that name places shared by builds on one machine: its lock, its
// offsets and every build's offsets. A runner holds one build, at the defaults, so a job sets none of them.
const PLACES = ['SKYGGN_CI_LOCK', 'SKYGGN_CI_GRAFANA_OFFSET', 'SKYGGN_CI_ALLOY_OFFSET', 'SKYGGN_CI_HELD_OFFSETS']
// The settings a job sets for its runner, beyond what the driver hands a run: the runner has few processors
// and a spec mostly waits, so the commit job runs four spec files side by side. The slow part runs its
// files one at a time by its own setting, so the slow job sets none.
const RUNNER = { commit: { SKYGGN_CI_SPEC_FILES: '4' }, build: {}, slow: {} }
// The stack job runs the stack part, which the driver never runs (it downloads the stack's programs): on
// an arm64 runner, every push and by hand, on the newest tested build, with these settings alone, after a
// step of its own that lets the native check make its user namespaces there.
const STACK = { runsOn: 'ubuntu-24.04-arm', env: { SKYGGN_CI_PART: 'stack', SKYGGN_CLAUDE: 'claude' } }
// The stack-macos job runs the same part with the same settings on a Mac with Apple silicon, within an hour:
// by hand, and on a push only where the repository is public (a Mac's minute costs about ten of Linux's).
// Its whole test is inside ${{ }}: a value that begins with a bare ! is a YAML tag, not a test.
const MAC = { runsOn: 'macos-latest', minutes: '60', if: "${{ github.event_name == 'workflow_dispatch' || !github.event.repository.private }}" }
// tmux as each runner installs it: apt on Ubuntu, Homebrew on the Mac, which is not to update itself first
const TMUX = { apt: 'sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core', brew: 'HOMEBREW_NO_AUTO_UPDATE=1 brew install tmux' }
// The jobs that run the stack part, each on its own system.
const STACK_JOBS = { stack: STACK.runsOn, 'stack-macos': MAC.runsOn }
const USERNS = 'sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0'
// The jobs whose tests make a user namespace, which Ubuntu 24.04 refuses unless told: they would skip.
const MAKES_USERNS = ['commit', 'slow', 'stack']
// The actions a job may use, each pinned by a commit, with the tag that names it in a comment beside it: a
// tag can move, a commit cannot. And the inputs each may be given: any other, such as checkout's ref,
// repository or path, could change what a run runs.
const ACTIONS = {
  'actions/checkout': ['fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09', 'v5.1.0'],
  'actions/setup-node': ['a0853c24544627f65ddf259abe73b1d18a591444', 'v5.0.0'],
  'actions/setup-go': ['924ae3a1cded613372ab5595356fb5720e22ba16', 'v6.5.0'],
  'actions/upload-artifact': ['b7c566a772e6b6bfb58ed0dc250532a479d7789f', 'v6.0.0'],
}
// An action's line as the workflow writes it: by its commit, its tag in a comment.
const pinned = name => `${name}@${ACTIONS[name][0]} # ${ACTIONS[name][1]}`
const INPUTS = {
  'actions/checkout': ['persist-credentials'],
  'actions/setup-node': ['node-version', 'cache'],
  'actions/setup-go': ['go-version', 'cache-dependency-path'],
  'actions/upload-artifact': ['name', 'path', 'include-hidden-files', 'retention-days'],
}
// One run at a time for each workflow, kind of start and branch or tag: a new push stops the run of the
// commit it replaces, and a run started by hand and a push's run never stop each other.
const CONCURRENCY = { group: '${{ github.workflow }} ${{ github.event_name }} ${{ github.ref }}', 'cancel-in-progress': 'true' }
// The commit job's Go step, whole: the one fetch, then the lines that fail the step where the go stage would
// be skipped, the last with the go stage's own settings (GO_ENV).
const GO_STEP = ['go mod download', 'git diff --exit-code -- go.mod go.sum', 'go version', `${Object.entries(GO_ENV).map(([k, v]) => `${k}=${v}`).join(' ')} go mod download`]
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Every command a job's run may hold: installing what a run needs, reporting what failed, and scripts/ci.sh.
const COMMANDS = [
  /^npm ci$/,
  /^sudo apt-get update -q$/,
  new RegExp(`^${escape(TMUX.apt)}$`),
  new RegExp(`^${escape(TMUX.brew)}$`),
  /^if apt-cache show fonts-dejavu-mono > \/dev\/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi$/,
  /^ls -l(?: \/usr\/share\/fonts\/truetype\/dejavu\/DejaVuSans(?:Mono)?(?:-Bold)?\.ttf)+$/,
  ...GO_STEP.map(line => new RegExp(`^${escape(line)}$`)),
  /^npm install -g "@anthropic-ai\/claude-code@\$\{\{ matrix\.claude \}\}"$/,
  /^test "\$\(claude --version \| awk '\{print \$1\}'\)" = '\$\{\{ matrix\.claude \}\}'$/,
  /^grep -n -A25 '\^not ok' \.ci\/(?:slow-)?specs\.log \| head -400 \|\| true$/,
  /^tail -40 \.ci\/go\.log \|\| true$/,
  /^scripts\/ci\.sh$/,
  new RegExp(`^${escape(USERNS)}$`),
]
// The keys the workflow, a job and a step may hold. Any other, such as defaults, container, shell,
// working-directory or continue-on-error, could change what a run runs or hide how it ended.
const KEYS = {
  workflow: ['name', 'on', 'permissions', 'concurrency', 'env', 'jobs'],
  job: ['name', 'if', 'runs-on', 'timeout-minutes', 'strategy', 'env', 'steps'],
  step: ['name', 'uses', 'with', 'run', 'env', 'if'],
}
const others = (obj, keys) => Object.keys(obj ?? {}).filter(k => !keys.includes(k))

// What in the workflow's text differs from the driver's runs (`builds` its build runs, `commit` its commit
// run, `slow` its slow run, as the stub ci.sh noted them) and from the rules above; empty when nothing does. The scripts/ci.sh
// step's settings are the workflow's, the job's and the step's env together, and each SKYGGN_ setting is
// compared both ways with the driver's run, all but the places.
function workflowWrong(text, { builds: driverBuilds, commit: driverCommit, slow: driverSlow }, { tested = TESTED, goLine = goLineOf(read('go.mod')) } = {}) {
  const out = []
  if (text.includes('\r')) out.push('a CR in the file: it is LF')
  const wf = yamlOf(text)
  for (const k of others(wf, KEYS.workflow)) out.push(`the workflow holds ${k}, which no rule here allows`)
  if (JSON.stringify(wf.permissions) !== JSON.stringify({ contents: 'read' })) out.push(`permissions are ${JSON.stringify(wf.permissions)}, not contents: read`)
  if (JSON.stringify(wf.on) !== JSON.stringify({ push: null, workflow_dispatch: null })) out.push(`it runs on ${JSON.stringify(wf.on)}, not every push and workflow_dispatch`)
  if (JSON.stringify(wf.concurrency) !== JSON.stringify(CONCURRENCY)) out.push(`its concurrency is ${JSON.stringify(wf.concurrency)}, not ${JSON.stringify(CONCURRENCY)}: a new push would not stop the run it replaces`)
  // each action's line: the commit, then its tag in a comment, which the reader drops
  for (const line of text.split('\n').filter(l => /^\s*-?\s*uses:/.test(l))) {
    const [, name, at, rest] = /uses:\s*([^@\s]+)@(\S*)(.*)$/.exec(line) ?? [, line.trim(), '', '']
    const [commit, tag] = ACTIONS[name] ?? []
    if (!commit) out.push(`${name} is no action of the list`)
    else if (at !== commit) out.push(`${name}@${at} is not pinned by the commit of ${tag}`)
    else if (rest !== ` # ${tag}`) out.push(`${name}@${at} does not name its tag, ${tag}, beside it`)
  }
  // ci.yml runs on ubuntu-latest but for the two stack jobs; a job for another system goes in a workflow file
  // of its own, which the three rules below read
  if (JSON.stringify(Object.keys(wf.jobs ?? {})) !== JSON.stringify(['commit', 'build', 'slow', 'stack', 'stack-macos'])) out.push(`its jobs are ${Object.keys(wf.jobs ?? {})}, not commit, build, slow, stack and stack-macos`)
  const want = { commit: driverCommit, build: driverBuilds[0], slow: driverSlow }
  const handed = run => Object.fromEntries(Object.entries(run).filter(([k]) => k.startsWith('SKYGGN_') && !PLACES.includes(k)).map(([k, v]) => [k, k === 'SKYGGN_CLAUDE' ? 'set' : v]))
  if (driverBuilds.some(b => JSON.stringify(handed(b)) !== JSON.stringify(handed(driverBuilds[0])))) out.push('the driver hands its builds different settings')
  for (const [name, job] of Object.entries(wf.jobs ?? {})) {
    for (const k of others(job, KEYS.job)) out.push(`${name}: the job holds ${k}, which no rule here allows`)
    const runsOn = STACK_JOBS[name] ?? 'ubuntu-latest'
    if (job['runs-on'] !== runsOn) out.push(`${name}: runs on ${job['runs-on']}, not ${runsOn}`)
    if (!job['timeout-minutes']) out.push(`${name}: no time limit`)
    const steps = job.steps ?? []
    const at = steps.findIndex(s => /scripts\/ci\.sh/.test(s.run ?? ''))
    steps.forEach((s, i) => {
      const what = s.name ?? s.uses ?? s.run
      for (const k of others(s, KEYS.step)) out.push(`${name}: the step "${what}" holds ${k}, which no rule here allows`)
      if (s.if !== undefined && !(i > at && at >= 0 && ['failure()', 'always()'].includes(s.if))) out.push(`${name}: the step "${what}" runs if ${s.if}: only a report after scripts/ci.sh runs on failure() or always()`)
      if (s.env !== undefined && i !== at) out.push(`${name}: the step "${what}" has an env of its own, and only the scripts/ci.sh step takes settings`)
    })
    for (const s of steps.filter(s => s.uses)) {
      for (const k of others(s.with, INPUTS[s.uses.split('@')[0]] ?? [])) out.push(`${name}: ${s.uses} is given ${k}, which no rule here allows`)
      if (s.uses.startsWith('actions/setup-go@') && s.with?.['cache-dependency-path'] !== 'go.sum') out.push(`${name}: setup-go caches by ${s.with?.['cache-dependency-path']}, not go.sum`)
      if (s.uses.startsWith('actions/upload-artifact@')) {
        const named = name === 'build' ? 'ci-${{ matrix.claude }}' : `ci-${name}`
        if (s.with?.name !== named || s.with?.path !== '.ci' || s.with?.['include-hidden-files'] !== 'true') out.push(`${name}: the upload is ${JSON.stringify(s.with)}, not .ci whole as ${named}`)
        const kept = s.with?.['retention-days']
        if (kept !== '14') out.push(`${name}: the upload is kept ${kept ? `${kept} days` : 'for the repo\'s default time'}, not 14 days`)
      }
      if (s.uses.startsWith('actions/checkout@') && s.with?.['persist-credentials'] !== 'false') out.push(`${name}: checkout keeps its credentials`)
      if (s.uses.startsWith('actions/setup-node@') && s.with?.['node-version'] !== '22') out.push(`${name}: Node ${s.with?.['node-version']}, not 22`)
      // npm's packages cached by the commit job alone: the build job's install of Claude Code would be saved
      // under the same key
      const installs = ['build', ...Object.keys(STACK_JOBS)].includes(name)
      if (s.uses.startsWith('actions/setup-node@') && !installs && s.with?.cache !== 'npm') out.push(`${name}: setup-node caches ${s.with?.cache ?? 'nothing'}, not npm's packages`)
      if (s.uses.startsWith('actions/setup-node@') && installs && s.with?.cache !== undefined) out.push(`${name}: setup-node caches ${s.with.cache}, and the build it installs would be saved with the commit job's packages`)
      if (s.uses.startsWith('actions/setup-go@') && s.with?.['go-version'] !== `${goLine.split('.').slice(0, 2).join('.')}.x`) out.push(`${name}: Go ${s.with?.['go-version']}, not go.mod's ${goLine}`)
    }
    const lines = steps.filter(s => s.run).map(s => s.run.split('\n').map(l => l.trim()).filter(Boolean))
    for (const line of lines.flat()) {
      if (!COMMANDS.some(c => c.test(line))) out.push(`${name}: runs ${line}, which installs nothing and is not scripts/ci.sh`)
    }
    const tmux = name === 'stack-macos' ? TMUX.brew : TMUX.apt
    if (!lines.flat().includes(tmux)) out.push(`${name}: installs no tmux, so the tests that need it skip`)
    if (name === 'stack-macos' && lines.flat().some(l => l.startsWith('sudo apt-get'))) out.push('stack-macos: runs apt-get, which a Mac has not')
    if (at < 0 || steps.filter(s => /scripts\/ci\.sh/.test(s.run ?? '')).length !== 1) { out.push(`${name}: ${steps.filter(s => /scripts\/ci\.sh/.test(s.run ?? '')).length} steps run scripts/ci.sh, not one`); continue }
    // the namespaces' switch: in each job that makes one, a step of its own before scripts/ci.sh, never the script
    const userns = steps.findIndex(s => (s.run ?? '').includes(USERNS))
    if (!MAKES_USERNS.includes(name) && userns >= 0) out.push(`${name}: sets ${USERNS}, and no test of it makes a user namespace`)
    if (MAKES_USERNS.includes(name) && (userns < 0 || userns > at || steps[userns].run.trim() !== USERNS)) out.push(`${name}: no step of its own runs ${USERNS} before scripts/ci.sh`)
    if (name in STACK_JOBS) {
      const env = { ...wf.env, ...job.env, ...steps[at].env }
      if (steps[at].run !== 'scripts/ci.sh') out.push(`${name}: runs ${steps[at].run}, not scripts/ci.sh`)
      if (JSON.stringify(env, Object.keys(env).sort()) !== JSON.stringify(STACK.env, Object.keys(STACK.env).sort())) out.push(`${name}: its settings are ${JSON.stringify(env)}, not ${JSON.stringify(STACK.env)}`)
      continue
    }
    if (name === 'commit') {
      const go = steps.findIndex(s => (s.run ?? '').includes('go mod download'))
      if (go < 0 || go > at || JSON.stringify(lines[steps.slice(0, go).filter(s => s.run).length]) !== JSON.stringify(GO_STEP)) out.push(`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`)
    }
    if (!want[name]) { out.push(`${name}: the driver hands no ${name} run`); continue }
    const ci = steps[at]
    if (ci.run !== want[name].entry) out.push(`${name}: runs ${ci.run}, the driver ${want[name].entry}`)
    const env = { ...wf.env, ...job.env, ...ci.env }
    // the build the step before installed and checked, by its name on the PATH
    if (name === 'build' && env.SKYGGN_CLAUDE !== 'claude') out.push(`build: SKYGGN_CLAUDE is ${env.SKYGGN_CLAUDE ?? 'unset'}, not claude, the build installed and checked`)
    for (const k of Object.keys(env).filter(k => !k.startsWith('SKYGGN_'))) out.push(`${name}: sets ${k}, which the driver does not hand a run`)
    for (const k of Object.keys(env).filter(k => PLACES.includes(k))) out.push(`${name}: sets ${k}, a place the driver names for runs that share a machine`)
    const own = RUNNER[name] ?? {}
    for (const [k, v] of Object.entries(own)) if (env[k] !== v) out.push(`${name}: ${k} is ${env[k] ?? 'unset'}, not ${v}, for the runner`)
    const theirs = handed(Object.fromEntries(Object.entries(env).filter(([k]) => !PLACES.includes(k) && !(k in own))))
    const ours = handed(Object.fromEntries(Object.entries(want[name]).filter(([k]) => !(k in own))))
    for (const k of [...new Set([...Object.keys(ours), ...Object.keys(theirs)])].sort()) {
      if (theirs[k] !== ours[k]) out.push(`${name}: ${k} is ${theirs[k] ?? 'unset'}, the driver's ${ours[k] ?? 'unset'}`)
    }
  }
  const strategy = wf.jobs?.build?.strategy ?? {}
  for (const k of others(strategy, ['fail-fast', 'matrix'])) out.push(`build: the strategy holds ${k}, which no rule here allows`)
  if (strategy['fail-fast'] !== 'false') out.push('build: one build that fails stops the others: fail-fast is not false')
  for (const k of others(strategy.matrix, ['claude'])) out.push(`build: the matrix holds ${k}, beside the builds`)
  if (JSON.stringify(strategy.matrix?.claude) !== JSON.stringify(tested)) out.push(`the build job's builds are ${JSON.stringify(strategy.matrix?.claude)}, not TESTED's ${JSON.stringify(tested)}`)
  for (const name of ['build', 'slow']) if (wf.jobs?.[name]?.if !== "github.event_name == 'workflow_dispatch'") out.push(`the ${name} job runs on its own, not by hand alone`)
  for (const name of ['commit', 'stack']) if (wf.jobs?.[name]?.if !== undefined) out.push(`the ${name} job does not run on every push`)
  for (const name of Object.keys(STACK_JOBS)) {
    const stack = wf.jobs?.[name]?.strategy ?? {}
    if (others(stack, ['matrix']).length || others(stack.matrix, ['claude']).length || JSON.stringify(stack.matrix?.claude) !== JSON.stringify(tested.slice(-1))) out.push(`${name}: its strategy is ${JSON.stringify(stack)}, not the newest tested build, ${tested.at(-1)}, alone`)
  }
  const mac = wf.jobs?.['stack-macos'] ?? {}
  if (/^!/.test(mac.if ?? '')) out.push(`stack-macos: its if begins with a bare !, which YAML reads as a tag: the whole test goes inside \${{ }}`)
  else if (mac.if !== MAC.if) out.push(`stack-macos: runs if ${mac.if ?? 'nothing stops it'}, not ${MAC.if}: by hand, and on a push only where the repository is public`)
  if (mac['timeout-minutes'] !== MAC.minutes) out.push(`stack-macos: its time limit is ${mac['timeout-minutes'] ?? 'none'} minutes, not ${MAC.minutes}`)
  return out
}

// The driver's runs, two builds with neither the entry proof nor the caller's settings, the commit part and
// the slow part, as the stub noted them. The spec's own settings file is left out, so every SKYGGN_ setting a
// run holds is one the driver handed it.
function driverRuns(driver) {
  const r = driverRun(['builds/2.1.318', 'builds/2.1.337'], { driver, extra: { SKYGGN_GRAFANA_SETTINGS: undefined } })
  assert.equal(r.code, 0, r.out)
  return { builds: builds(r), commit: commits(r)[0], slow: slows(r)[0] }
}

test('the hosted workflow runs scripts/ci.sh with the parts and settings the driver hands it, on the builds TESTED lists, and runs no test of its own', LONG, () => {
  const text = read('.github/workflows/ci.yml')
  const runs = driverRuns()
  assert.deepEqual(workflowWrong(text, runs), [])
  const wf = yamlOf(text)
  assert.deepEqual(wf.jobs.commit.steps.find(s => s.run === 'scripts/ci.sh').env, { SKYGGN_CI_PART: 'commit', SKYGGN_CI_SPEC_FILES: '4' })
  assert.equal(wf.jobs.build.steps.find(s => s.run === 'scripts/ci.sh').env.SKYGGN_CI_PART, 'build')
  assert.deepEqual(wf.jobs.stack.steps.find(s => s.run === 'scripts/ci.sh').env, STACK.env)
  assert.deepEqual(wf.jobs.slow.steps.find(s => s.run === 'scripts/ci.sh').env, { SKYGGN_CI_PART: 'slow' })
  // the driver's commit and slow runs hold no setting but their part and their places
  assert.deepEqual(Object.keys(runs.commit).filter(k => k.startsWith('SKYGGN_') && !PLACES.includes(k)), ['SKYGGN_CI_PART'])
  assert.deepEqual(Object.keys(runs.slow).filter(k => k.startsWith('SKYGGN_') && !PLACES.includes(k)), ['SKYGGN_CI_PART'])
  const plant = (from, to) => {
    assert.ok(text.includes(from), from)
    return workflowWrong(text.replace(from, to), runs)
  }
  const ciStep = '      - name: scripts/ci.sh, the commit part\n'
  const buildEnv = '          SKYGGN_CI_LANES: \'1\'\n'
  // planted: a test step of its own, in either job: node --test, claude plugin test, a check under scripts/
  assert.deepEqual(plant('        run: npm ci\n', '        run: npm ci\n      - run: node --test scripts/specs/docs.spec.mjs\n'), ['commit: runs node --test scripts/specs/docs.spec.mjs, which installs nothing and is not scripts/ci.sh'])
  assert.deepEqual(plant('          go mod download\n', '          go mod download\n          go test ./...\n'), ['commit: runs go test ./..., which installs nothing and is not scripts/ci.sh', `commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  assert.deepEqual(plant('          npm install -g', '          claude plugin test .\n          npm install -g'), ['build: runs claude plugin test ., which installs nothing and is not scripts/ci.sh'])
  assert.deepEqual(plant(ciStep, `      - run: node scripts/terminal-check.mjs\n${ciStep}`), ['commit: runs node scripts/terminal-check.mjs, which installs nothing and is not scripts/ci.sh'])
  // planted: another part, a setting left out or added, at the step, the job or the workflow, a place
  assert.deepEqual(plant('SKYGGN_CI_PART: commit', 'SKYGGN_CI_PART: all'), ["commit: SKYGGN_CI_PART is all, the driver's commit"])
  assert.deepEqual(plant(buildEnv, ''), ["build: SKYGGN_CI_LANES is unset, the driver's 1"])
  assert.deepEqual(plant('          SKYGGN_ALT_CLAUDE: none\n', "          SKYGGN_ALT_CLAUDE: none\n          SKYGGN_SKIP_TERMINAL: '1'\n"), ["build: SKYGGN_SKIP_TERMINAL is 1, the driver's unset"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', "          SKYGGN_CI_PART: commit\n          SKYGGN_WANT_GO: '1'\n"), ["commit: SKYGGN_WANT_GO is 1, the driver's unset"])
  // planted: the commit job's spec files left out or changed, and set in the build job, where no spec runs
  assert.deepEqual(plant("          SKYGGN_CI_SPEC_FILES: '4'\n", ''), ['commit: SKYGGN_CI_SPEC_FILES is unset, not 4, for the runner'])
  assert.deepEqual(plant("          SKYGGN_CI_SPEC_FILES: '4'\n", "          SKYGGN_CI_SPEC_FILES: '2'\n"), ['commit: SKYGGN_CI_SPEC_FILES is 2, not 4, for the runner'])
  assert.deepEqual(plant(buildEnv, `${buildEnv}          SKYGGN_CI_SPEC_FILES: '4'\n`), ["build: SKYGGN_CI_SPEC_FILES is 4, the driver's unset"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', '          SKYGGN_CI_PART: commit\n          SKYGGN_CI_LOCK: /tmp/lock\n'), ['commit: sets SKYGGN_CI_LOCK, a place the driver names for runs that share a machine'])
  assert.deepEqual(plant('          SKYGGN_CI_PART: commit\n', '          SKYGGN_CI_PART: commit\n          NODE_OPTIONS: --max-old-space-size=64\n'), ['commit: sets NODE_OPTIONS, which the driver does not hand a run'])
  assert.deepEqual(plant('jobs:\n', "env:\n  SKYGGN_SKIP_TERMINAL: '1'\njobs:\n"), ["commit: SKYGGN_SKIP_TERMINAL is 1, the driver's unset", "build: SKYGGN_SKIP_TERMINAL is 1, the driver's unset", "slow: SKYGGN_SKIP_TERMINAL is 1, the driver's unset", ...['stack', 'stack-macos'].map(j => `${j}: its settings are {"SKYGGN_SKIP_TERMINAL":"1","SKYGGN_CLAUDE":"claude","SKYGGN_CI_PART":"stack"}, not {"SKYGGN_CI_PART":"stack","SKYGGN_CLAUDE":"claude"}`)])
  assert.deepEqual(plant('    timeout-minutes: 60\n', "    timeout-minutes: 60\n    env:\n      SKYGGN_GRAFANA_CACHE: /tmp/cache\n"), ["build: SKYGGN_GRAFANA_CACHE is /tmp/cache, the driver's unset"])
  assert.deepEqual(plant(`        run: scripts/ci.sh\n      - uses: ${pinned('actions/upload-artifact')}\n        if: always()\n        with:\n          name: ci-$`, `        run: bash scripts/ci.sh\n      - uses: ${pinned('actions/upload-artifact')}\n        if: always()\n        with:\n          name: ci-$`), ['build: runs bash scripts/ci.sh, which installs nothing and is not scripts/ci.sh', 'build: runs bash scripts/ci.sh, the driver scripts/ci.sh'])
  // planted: what could hide the scripts/ci.sh step's exit, or skip it
  assert.deepEqual(plant('        run: scripts/ci.sh\n      - name: what failed', '        run: scripts/ci.sh || true\n      - name: what failed'), ['commit: runs scripts/ci.sh || true, which installs nothing and is not scripts/ci.sh', 'commit: runs scripts/ci.sh || true, the driver scripts/ci.sh'])
  assert.deepEqual(plant(ciStep, `${ciStep}        continue-on-error: true\n`), ['commit: the step "scripts/ci.sh, the commit part" holds continue-on-error, which no rule here allows'])
  assert.deepEqual(plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    continue-on-error: true\n'), ['commit: the job holds continue-on-error, which no rule here allows'])
  assert.deepEqual(plant(ciStep, `${ciStep}        if: false\n`), ['commit: the step "scripts/ci.sh, the commit part" runs if false: only a report after scripts/ci.sh runs on failure() or always()'])
  assert.deepEqual(plant(ciStep, `${ciStep}        shell: bash -c 'exit 0' {0}\n`), ['commit: the step "scripts/ci.sh, the commit part" holds shell, which no rule here allows'])
  assert.deepEqual(plant(ciStep, `${ciStep}        working-directory: docs\n`), ['commit: the step "scripts/ci.sh, the commit part" holds working-directory, which no rule here allows'])
  assert.deepEqual(plant('permissions:\n', 'defaults:\n  run:\n    shell: sh\npermissions:\n'), ['the workflow holds defaults, which no rule here allows'])
  assert.deepEqual(plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    container: node:18\n'), ['commit: the job holds container, which no rule here allows'])
  // planted: an install left out or skipped, another Node or Go, the Go step short of the lines that fail a skip
  assert.deepEqual(plant('install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go', 'install -y -q --no-install-recommends fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go'), ['commit: runs sudo apt-get install -y -q --no-install-recommends fonts-dejavu-core, which installs nothing and is not scripts/ci.sh', 'commit: installs no tmux, so the tests that need it skip'])
  assert.deepEqual(plant('      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go', '      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        if: false\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go'), ['commit: the step "tmux and the DejaVu fonts" runs if false: only a report after scripts/ci.sh runs on failure() or always()'])
  assert.deepEqual(plant("          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go", "          node-version: '18'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go"), ['commit: Node 18, not 22'])
  assert.deepEqual(plant("go-version: '1.26.x'", "go-version: '1.25.x'"), ["commit: Go 1.25.x, not go.mod's 1.26.0"])
  assert.deepEqual(plant(`          ${GO_STEP[3]}\n`, ''), [`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  assert.deepEqual(plant('          go version\n', ''), [`commit: the Go step before scripts/ci.sh is not ${GO_STEP.join('; ')}`])
  // planted: a tested build left out of the matrix, or by an exclude, the builds stopped by one that fails,
  // the build job on every push, a push held to some branches or paths
  assert.deepEqual(plant("['2.1.318', '2.1.341', '2.1.345', '2.1.346', '2.1.347', '2.1.351']", "['2.1.318', '2.1.341', '2.1.345', '2.1.346', '2.1.347']"), [`the build job's builds are ["2.1.318","2.1.341","2.1.345","2.1.346","2.1.347"], not TESTED's ${JSON.stringify(TESTED)}`])
  assert.deepEqual(plant("        claude: ['2.1.318', '2.1.341', '2.1.345', '2.1.346', '2.1.347', '2.1.351']\n", "        claude: ['2.1.318', '2.1.341', '2.1.345', '2.1.346', '2.1.347', '2.1.351']\n        exclude:\n          - claude: '2.1.341'\n"), ['build: the matrix holds exclude, beside the builds'])
  assert.deepEqual(plant('      fail-fast: false\n', ''), ['build: one build that fails stops the others: fail-fast is not false'])
  assert.deepEqual(plant("    if: github.event_name == 'workflow_dispatch'\n", ''), ['the build job runs on its own, not by hand alone'])
  // planted: the slow job on every push, another part there, spec files set for it, a fourth job
  const slowJob = "    name: the slower specs\n    if: github.event_name == 'workflow_dispatch'\n"
  assert.deepEqual(plant(slowJob, '    name: the slower specs\n'), ['the slow job runs on its own, not by hand alone'])
  assert.deepEqual(plant('          SKYGGN_CI_PART: slow\n', '          SKYGGN_CI_PART: commit\n'), ["slow: SKYGGN_CI_PART is commit, the driver's slow"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: slow\n', "          SKYGGN_CI_PART: slow\n          SKYGGN_CI_SPEC_FILES: '1'\n"), ["slow: SKYGGN_CI_SPEC_FILES is 1, the driver's unset"])
  assert.deepEqual(workflowWrong(`${text}\n  other:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm ci\n`, runs), ['its jobs are commit,build,slow,stack,stack-macos,other, not commit, build, slow, stack and stack-macos', 'other: no time limit', 'other: installs no tmux, so the tests that need it skip', 'other: 0 steps run scripts/ci.sh, not one'])
  // planted: the stack job on another runner, by hand alone, on another build, with another setting, without
  // the namespaces' step or with it in the script's step, caching npm's packages; the switch in another job
  const stackJob = '    name: the stack natively on Linux arm64\n'
  assert.deepEqual(plant('    runs-on: ubuntu-24.04-arm\n', '    runs-on: ubuntu-latest\n'), ['stack: runs on ubuntu-latest, not ubuntu-24.04-arm'])
  assert.deepEqual(plant(stackJob, `${stackJob}    if: github.event_name == 'workflow_dispatch'\n`), ['the stack job does not run on every push'])
  assert.deepEqual(plant("        claude: ['2.1.351']\n", "        claude: ['2.1.318']\n"), [`stack: its strategy is {"matrix":{"claude":["2.1.318"]}}, not the newest tested build, ${TESTED.at(-1)}, alone`])
  assert.deepEqual(plant('          SKYGGN_CI_PART: stack\n', "          SKYGGN_CI_PART: stack\n          SKYGGN_CI_LANES: '1'\n"), ['stack: its settings are {"SKYGGN_CLAUDE":"claude","SKYGGN_CI_PART":"stack","SKYGGN_CI_LANES":"1"}, not {"SKYGGN_CI_PART":"stack","SKYGGN_CLAUDE":"claude"}'])
  assert.deepEqual(plant('          SKYGGN_CI_PART: stack\n', '          SKYGGN_CI_PART: build\n'), ['stack: its settings are {"SKYGGN_CLAUDE":"claude","SKYGGN_CI_PART":"build"}, not {"SKYGGN_CI_PART":"stack","SKYGGN_CLAUDE":"claude"}'])
  const usernsStep = `      - name: unprivileged user namespaces, for the native check\n        run: ${USERNS}\n`
  assert.deepEqual(plant(usernsStep, ''), [`stack: no step of its own runs ${USERNS} before scripts/ci.sh`])
  assert.deepEqual(plant(`${usernsStep}      - name: scripts/ci.sh, the stack part\n        env:\n          SKYGGN_CLAUDE: claude\n          SKYGGN_CI_PART: stack\n        run: scripts/ci.sh\n`, `      - name: scripts/ci.sh, the stack part\n        env:\n          SKYGGN_CLAUDE: claude\n          SKYGGN_CI_PART: stack\n        run: scripts/ci.sh\n${usernsStep}`), [`stack: no step of its own runs ${USERNS} before scripts/ci.sh`])
  assert.deepEqual(plant("          node-version: '22'\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - name: Claude Code ${{ matrix.claude }}\n        run: |\n          npm install -g \"@anthropic-ai/claude-code@${{ matrix.claude }}\"\n          test \"$(claude --version | awk '{print $1}')\" = '${{ matrix.claude }}'\n      - name: unprivileged", "          node-version: '22'\n          cache: npm\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - name: Claude Code ${{ matrix.claude }}\n        run: |\n          npm install -g \"@anthropic-ai/claude-code@${{ matrix.claude }}\"\n          test \"$(claude --version | awk '{print $1}')\" = '${{ matrix.claude }}'\n      - name: unprivileged"), ["stack: setup-node caches npm, and the build it installs would be saved with the commit job's packages"])
  // planted: the Mac's job on a bare !, which YAML reads as a tag, on its own, on every push of a private
  // repository, on another runner or build, with other settings, past an hour, without tmux or with apt,
  // with npm's cache, with the namespaces' step
  const macIf = `    if: ${MAC.if}\n`
  assert.deepEqual(plant(macIf, "    if: !github.event.repository.private || github.event_name == 'workflow_dispatch'\n"), ['stack-macos: its if begins with a bare !, which YAML reads as a tag: the whole test goes inside ${{ }}'])
  assert.deepEqual(plant(macIf, "    if: github.event_name == 'workflow_dispatch' || !github.event.repository.private\n"), [`stack-macos: runs if github.event_name == 'workflow_dispatch' || !github.event.repository.private, not ${MAC.if}: by hand, and on a push only where the repository is public`])
  assert.deepEqual(plant(macIf, ''), [`stack-macos: runs if nothing stops it, not ${MAC.if}: by hand, and on a push only where the repository is public`])
  assert.deepEqual(plant(macIf, "    if: github.event_name == 'workflow_dispatch'\n"), [`stack-macos: runs if github.event_name == 'workflow_dispatch', not ${MAC.if}: by hand, and on a push only where the repository is public`])
  assert.deepEqual(plant('    runs-on: macos-latest\n', '    runs-on: macos-13\n'), ['stack-macos: runs on macos-13, not macos-latest'])
  assert.deepEqual(plant("    timeout-minutes: 60\n    strategy:\n      matrix:\n        claude: ['2.1.351']\n    steps:\n      - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0\n        with:\n          persist-credentials: false\n      # No npm cache, as in the build job: the build installed below would be saved into it.\n      - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5.0.0\n        with:\n          node-version: '22'\n      - name: tmux\n", "    timeout-minutes: 90\n    strategy:\n      matrix:\n        claude: ['2.1.351']\n    steps:\n      - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0\n        with:\n          persist-credentials: false\n      # No npm cache, as in the build job: the build installed below would be saved into it.\n      - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5.0.0\n        with:\n          node-version: '22'\n      - name: tmux\n"), ['stack-macos: its time limit is 90 minutes, not 60'])
  assert.deepEqual(plant(`        run: ${TMUX.brew}\n`, '        run: brew install tmux\n'), ['stack-macos: runs brew install tmux, which installs nothing and is not scripts/ci.sh', 'stack-macos: installs no tmux, so the tests that need it skip'])
  assert.deepEqual(plant(`        run: ${TMUX.brew}\n`, `        run: |\n          ${TMUX.brew}\n          sudo apt-get update -q\n`), ['stack-macos: runs apt-get, which a Mac has not'])
  assert.deepEqual(plant("          node-version: '22'\n      - name: tmux\n", "          node-version: '22'\n          cache: npm\n      - name: tmux\n"), ["stack-macos: setup-node caches npm, and the build it installs would be saved with the commit job's packages"])
  assert.deepEqual(plant('          SKYGGN_CI_PART: stack\n        run: scripts/ci.sh\n      - uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6.0.0\n        if: always()\n        with:\n          name: ci-stack-macos', "          SKYGGN_CI_PART: stack\n          SKYGGN_SKIP_TERMINAL: '1'\n        run: scripts/ci.sh\n      - uses: actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6.0.0\n        if: always()\n        with:\n          name: ci-stack-macos"), ['stack-macos: its settings are {"SKYGGN_CLAUDE":"claude","SKYGGN_CI_PART":"stack","SKYGGN_SKIP_TERMINAL":"1"}, not {"SKYGGN_CI_PART":"stack","SKYGGN_CLAUDE":"claude"}'])
  assert.deepEqual(plant(`      - name: tmux\n        run: ${TMUX.brew}\n`, `      - name: tmux\n        run: ${TMUX.brew}\n      - name: namespaces\n        run: ${USERNS}\n`), [`stack-macos: sets ${USERNS}, and no test of it makes a user namespace`])
  assert.deepEqual(plant('          name: ci-stack-macos\n', '          name: ci-stack\n'), ['stack-macos: the upload is {"name":"ci-stack","path":".ci","include-hidden-files":"true","retention-days":"14"}, not .ci whole as ci-stack-macos'])
  const forSpecs = `      - name: unprivileged user namespaces, for the specs that make one\n        run: ${USERNS}\n`
  for (const [job, next] of [['commit', '      # The runner has few processors'], ['slow', '      - name: scripts/ci.sh, the slow part\n']]) {
    assert.deepEqual(plant(`${forSpecs}${job === 'commit' ? '' : next}`, job === 'commit' ? '' : next), [`${job}: no step of its own runs ${USERNS} before scripts/ci.sh`])
  }
  assert.deepEqual(plant('      - name: scripts/ci.sh, the build part\n', `${forSpecs}      - name: scripts/ci.sh, the build part\n`), [`build: sets ${USERNS}, and no test of it makes a user namespace`])
  assert.deepEqual(plant('  push:\n', "  push:\n    branches-ignore: ['**']\n"), ['it runs on {"push":{"branches-ignore":["**"]},"workflow_dispatch":null}, not every push and workflow_dispatch'])
  assert.deepEqual(plant('  push:\n', "  push:\n    paths: ['hooks/**']\n"), ['it runs on {"push":{"paths":["hooks/**"]},"workflow_dispatch":null}, not every push and workflow_dispatch'])
  // planted: checkout's credentials kept, an unpinned action, another runner, a CR
  assert.deepEqual(plant(`          persist-credentials: false\n      - uses: ${pinned('actions/setup-node')}\n        with:\n          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go`, `          persist-credentials: true\n      - uses: ${pinned('actions/setup-node')}\n        with:\n          node-version: '22'\n          cache: npm\n      - name: the packages in package-lock.json\n        run: npm ci\n      - name: tmux and the DejaVu fonts\n        run: |\n          sudo apt-get update -q\n          sudo apt-get install -y -q --no-install-recommends tmux fonts-dejavu-core\n          if apt-cache show fonts-dejavu-mono > /dev/null 2>&1; then sudo apt-get install -y -q --no-install-recommends fonts-dejavu-mono; fi\n          ls -l /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf /usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf\n      - uses: actions/setup-go`), ['commit: checkout keeps its credentials'])
  assert.deepEqual(plant(pinned('actions/setup-go'), 'actions/setup-go@main'), ['actions/setup-go@main is not pinned by the commit of v6.5.0'])
  // planted: checkout of another commit, or into another folder; Go's own file read in place of its version;
  // another cache key; the upload short of .ci's hidden files; the build run on another binary than the one
  // installed and checked
  assert.deepEqual(plant('        with:\n          persist-credentials: false\n', '        with:\n          persist-credentials: false\n          ref: main\n'), [`commit: actions/checkout@${ACTIONS['actions/checkout'][0]} is given ref, which no rule here allows`])
  assert.deepEqual(plant('        with:\n          persist-credentials: false\n', '        with:\n          persist-credentials: false\n          path: elsewhere\n'), [`commit: actions/checkout@${ACTIONS['actions/checkout'][0]} is given path, which no rule here allows`])
  assert.deepEqual(plant("          go-version: '1.26.x'\n", "          go-version: '1.26.x'\n          go-version-file: go.mod\n"), [`commit: actions/setup-go@${ACTIONS['actions/setup-go'][0]} is given go-version-file, which no rule here allows`])
  assert.deepEqual(plant('          cache-dependency-path: go.sum\n', '          cache-dependency-path: package-lock.json\n'), ['commit: setup-go caches by package-lock.json, not go.sum'])
  assert.deepEqual(plant('          name: ci-commit\n          path: .ci\n          include-hidden-files: true\n', '          name: ci-commit\n          path: .ci\n'), ['commit: the upload is {"name":"ci-commit","path":".ci","retention-days":"14"}, not .ci whole as ci-commit'])
  assert.deepEqual(plant('          SKYGGN_CLAUDE: claude\n', '          SKYGGN_CLAUDE: /usr/bin/true\n'), ['build: SKYGGN_CLAUDE is /usr/bin/true, not claude, the build installed and checked'])
  assert.deepEqual(plant('          SKYGGN_CLAUDE: claude\n', ''), ['build: SKYGGN_CLAUDE is unset, not claude, the build installed and checked', "build: SKYGGN_CLAUDE is unset, the driver's set"])
  assert.deepEqual(plant('    timeout-minutes: 60\n', '    timeout-minutes: 60\n    runs-on: macos-latest\n'), ['build: runs on macos-latest, not ubuntu-latest'])
  assert.deepEqual(plant('name: ci\n', 'name: ci\r\n'), ['a CR in the file: it is LF'])
  // planted: no concurrency, so a replaced push's run goes on; a new run that waits instead of stopping the
  // one before; one group for every ref; a push and a run started by hand stopping each other
  const concurrency = c => [`its concurrency is ${JSON.stringify(c)}, not ${JSON.stringify(CONCURRENCY)}: a new push would not stop the run it replaces`]
  assert.deepEqual(plant(`concurrency:\n  group: ${CONCURRENCY.group}\n  cancel-in-progress: true\n`, ''), concurrency(undefined))
  assert.deepEqual(plant('  cancel-in-progress: true\n', '  cancel-in-progress: false\n'), concurrency({ ...CONCURRENCY, 'cancel-in-progress': 'false' }))
  assert.deepEqual(plant('  cancel-in-progress: true\n', ''), concurrency({ group: CONCURRENCY.group }))
  assert.deepEqual(plant(' ${{ github.event_name }} ${{ github.ref }}\n', ' ${{ github.event_name }}\n'), concurrency({ ...CONCURRENCY, group: '${{ github.workflow }} ${{ github.event_name }}' }))
  assert.deepEqual(plant(' ${{ github.event_name }} ${{ github.ref }}\n', ' ${{ github.ref }}\n'), concurrency({ ...CONCURRENCY, group: '${{ github.workflow }} ${{ github.ref }}' }))
  // planted: an action by its tag, which can move; by another commit than its tag's; with no tag beside it,
  // or another; an action of no list
  const [checkout, checkoutTag] = ACTIONS['actions/checkout']
  assert.deepEqual(plant(pinned('actions/checkout'), 'actions/checkout@v5'), ['actions/checkout@v5 is not pinned by the commit of v5.1.0'])
  assert.deepEqual(plant(pinned('actions/checkout'), `actions/checkout@${ACTIONS['actions/setup-node'][0]} # ${checkoutTag}`), [`actions/checkout@${ACTIONS['actions/setup-node'][0]} is not pinned by the commit of v5.1.0`])
  assert.deepEqual(plant(pinned('actions/upload-artifact'), `actions/upload-artifact@${ACTIONS['actions/upload-artifact'][0]}`), [`actions/upload-artifact@${ACTIONS['actions/upload-artifact'][0]} does not name its tag, v6.0.0, beside it`])
  assert.deepEqual(plant(pinned('actions/setup-go'), `actions/setup-go@${ACTIONS['actions/setup-go'][0]} # v6.4.0`), [`actions/setup-go@${ACTIONS['actions/setup-go'][0]} does not name its tag, v6.5.0, beside it`])
  assert.deepEqual(plant(`      - uses: ${pinned('actions/checkout')}\n`, `      - uses: someone/checkout@${checkout} # ${checkoutTag}\n`), ['someone/checkout is no action of the list', `commit: someone/checkout@${checkout} is given persist-credentials, which no rule here allows`])
  // planted: npm's packages not cached, or cached by the build job too; the upload kept for the repo's default time, or another
  assert.deepEqual(plant('          cache: npm\n', ''), ["commit: setup-node caches nothing, not npm's packages"])
  assert.deepEqual(plant('          cache: npm\n', '          cache: yarn\n'), ["commit: setup-node caches yarn, not npm's packages"])
  assert.deepEqual(plant("          node-version: '22'\n      - name:", "          node-version: '22'\n          cache: npm\n      - name:"), ["build: setup-node caches npm, and the build it installs would be saved with the commit job's packages"])
  assert.deepEqual(plant('          retention-days: 14\n', ''), ["commit: the upload is kept for the repo's default time, not 14 days"])
  assert.deepEqual(plant('          retention-days: 14\n', '          retention-days: 90\n'), ['commit: the upload is kept 90 days, not 14 days'])
  // planted: the driver hands its runs other settings, and the workflow then differs from it
  const driver = read('scripts/ci-builds.sh')
  const handed = 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=build SKYGGN_CI_LANES=1 SKYGGN_CI_LOCK'
  const commit = 'SKYGGN_CI_PART=commit SKYGGN_CI_LOCK'
  assert.ok(driver.includes(handed) && driver.includes(commit))
  const drift = (from, to) => workflowWrong(text, driverRuns(driver.replace(from, to)))
  assert.deepEqual(drift(handed, 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=build SKYGGN_CI_LOCK'), ["build: SKYGGN_CI_LANES is 1, the driver's unset"])
  assert.deepEqual(drift(handed, `SKYGGN_WANT_GO=1 ${handed}`), ["build: SKYGGN_WANT_GO is unset, the driver's 1"])
  assert.deepEqual(drift(handed, `SKYGGN_GRAFANA_CACHE=/tmp/cache ${handed}`), ["build: SKYGGN_GRAFANA_CACHE is unset, the driver's /tmp/cache"])
  assert.deepEqual(drift(commit, `SKYGGN_GRAFANA_OFFSET=4000 ${commit}`), ["commit: SKYGGN_GRAFANA_OFFSET is unset, the driver's 4000"])
  assert.deepEqual(drift(commit, `SKYGGN_WANT_GO=1 ${commit}`), ["commit: SKYGGN_WANT_GO is unset, the driver's 1"])
  // planted: the driver's slow run handed another setting, or another part, and the slow job then differs from it
  const slowCall = '-u SKYGGN_CI_HELD_OFFSETS SKYGGN_CI_PART=slow'
  assert.ok(driver.includes(slowCall))
  assert.deepEqual(drift(slowCall, '-u SKYGGN_CI_HELD_OFFSETS SKYGGN_WANT_GO=1 SKYGGN_CI_PART=slow'), ["slow: SKYGGN_WANT_GO is unset, the driver's 1"])
  // planted: the driver's builds run another part, so it hands no build run to compare the job with
  assert.deepEqual(drift(handed, 'SKYGGN_ALT_CLAUDE=none SKYGGN_CI_PART=all SKYGGN_CI_LANES=1 SKYGGN_CI_LOCK'), ['build: the driver hands no build run'])
})

// What a Mac's bash 3.2 and its BSD tools lack, each with the form that would use it. The stack part runs
// there (the stack-macos job): scripts/ci.sh, its part files and what they source hold none of it.
const NOT_ON_A_MAC = [
  ['mapfile or readarray (bash 4)', /\b(?:mapfile|readarray)\b/],
  ['declare -A (bash 4)', /\bdeclare\s+-[a-zA-Z]*A/],
  ['${x,,} or ${x^^} (bash 4)', /\$\{[A-Za-z_][A-Za-z0-9_]*(?:,,?|\^\^?)\}/],
  [';;& (bash 4)', /;;&/],
  ['|& (bash 4)', /\|&/],
  ['wait -n (bash 4.3)', /\bwait\s+-n\b/],
  ['readlink -f (GNU)', /\breadlink\s+-[a-zA-Z]*f/],
  ['sed -i without a suffix joined to it (GNU and BSD read it apart)', /\bsed\s+-i(?:\s|$)/],
  ['date -d (GNU)', /\bdate\s+-d\b/],
  ['stat -c (GNU)', /\bstat\s+-c\b/],
  ['timeout, flock, setsid or nproc (not on a Mac)', /(?:^|[;&|(`\s])(?:timeout|flock|setsid|nproc)(?=[\s);&|`]|$)/],
  ['grep -P (GNU)', /\bgrep\s+-[a-zA-Z]*P/],
]
// Each form of NOT_ON_A_MAC in shell texts (`texts`: [[name, text]]), as `<name> line <n>: <form>`, comments
// left out; and each "${a[@]}" of an array the texts never fill, which bash 3.2 under set -u calls unbound
// when it is empty.
function macFormsIn(texts) {
  const out = []
  const code = texts.map(([name, text]) => [name, text.split('\n').map(l => (/^\s*#/.test(l) ? '' : l))])
  const filled = new Set(code.flatMap(([, lines]) => lines.flatMap(l => [...l.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)=\(\s*[^)\s]/g)].map(m => m[1]))))
  for (const [name, lines] of code) {
    lines.forEach((l, i) => {
      for (const [what, form] of NOT_ON_A_MAC) if (form.test(l)) out.push(`${name} line ${i + 1}: ${what}`)
      for (const m of l.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\[@\]\}/g)) if (!filled.has(m[1])) out.push(`${name} line ${i + 1}: \${${m[1]}[@]} of an array the files never fill (bash 3.2 under set -u)`)
    })
  }
  return out
}

test('the stack part runs on a Mac\'s bash 3.2 and BSD tools: ci.sh, its part files and what they source use none of what those lack', () => {
  const files = ['scripts/ci.sh', ...readdirSync(join(ROOT, 'scripts/ci')).filter(f => f.endsWith('.sh')).map(f => `scripts/ci/${f}`), 'scripts/lib/builds.sh']
  assert.ok(files.includes('scripts/ci/native.sh') && files.includes('scripts/ci/lib.sh'), files.join(' '))
  assert.deepEqual(macFormsIn(files.map(f => [f, read(f)])), [])
  // each form planted is found on its line
  const planted = form => macFormsIn([['planted', form]])
  for (const [form, what] of [
    ['mapfile -t lines < file', 'mapfile or readarray (bash 4)'],
    ['declare -A seen', 'declare -A (bash 4)'],
    ['x=${PART,,}', '${x,,} or ${x^^} (bash 4)'],
    ['case "$a" in x) : ;;& esac', ';;& (bash 4)'],
    ['node a.mjs |& tee log', '|& (bash 4)'],
    ['wait -n', 'wait -n (bash 4.3)'],
    ['here="$(readlink -f "$0")"', 'readlink -f (GNU)'],
    ["sed -i 's/a/b/' file", 'sed -i without a suffix joined to it (GNU and BSD read it apart)'],
    ["sed -i '' 's/a/b/' file", 'sed -i without a suffix joined to it (GNU and BSD read it apart)'],
    ['date -d yesterday', 'date -d (GNU)'],
    ['stat -c %s file', 'stat -c (GNU)'],
    ['timeout 60 node scripts/native-check.mjs', 'timeout, flock, setsid or nproc (not on a Mac)'],
    ['n=$(nproc)', 'timeout, flock, setsid or nproc (not on a Mac)'],
    ['grep -oP x file', 'grep -P (GNU)'],
  ]) assert.deepEqual(planted(form), [`planted line 1: ${what}`], form)
  assert.deepEqual(planted('printf "%s" "${LEFT[@]}"'), ['planted line 1: ${LEFT[@]} of an array the files never fill (bash 3.2 under set -u)'])
  assert.deepEqual(planted('LEFT=(a b); printf "%s" "${LEFT[@]}"'), [])
  // a comment may name them: it runs nothing; a suffix joined to -i, which both seds take, is no fault
  assert.deepEqual(planted('# never with wait -n, which bash 3.2 lacks'), [])
  assert.deepEqual(planted("sed -i.old 's/a/b/' file"), [])
})

test('the workflow reader reads each form it meets, and throws on a line it cannot place', () => {
  assert.deepEqual(yamlOf("a:\n  b: 'x # y'\n  c: [1, '2']\n  d:\n    - e: f # note\n      g: |\n        one\n          two\n    - h\n# end\n"), { a: { b: 'x # y', c: ['1', '2'], d: [{ e: 'f', g: 'one\n  two' }, 'h'] } })
  assert.deepEqual(yamlOf('on:\n  push:\n  workflow_dispatch:\n'), { on: { push: null, workflow_dispatch: null } })
  assert.throws(() => yamlOf('a: 1\n   b: 2\n'), /line 2/)
})

// --- the three rules of every workflow file ---

// A value as a key line gives it: its comment and its quotes taken off.
const bare = value => value.replace(/\s+#.*$/, '').replace(/^(['"])(.*)\1$/, '$2')
// A flow map on one line, such as `{ contents: read }`, as its pairs; undefined when the value is none.
const flowMap = value => (/^\{.*\}$/.test(value) ? Object.fromEntries(value.slice(1, -1).split(',').map(p => p.trim()).filter(Boolean).map(p => [p.slice(0, p.indexOf(':')).trim(), bare(p.slice(p.indexOf(':') + 1).trim())])) : undefined)
// The commit of an action, 40 hex digits, with its tag in a comment beside it.
const PINNED = /^(['"]?)[\w.-]+\/[\w.-]+(?:\/[^@\s'"]+)?@[0-9a-f]{40}\1 # \S+$/

// What in a workflow file breaks the three rules, each with the file and the line; empty when nothing does.
// It reads lines and their indents alone, not the reader above, so a file in forms that reader does not know
// is read (a matrix of maps, runs-on from the matrix, shell, inputs). The text of a block scalar (`run: |`)
// is no key and is passed over.
function rulesWrong(file, text) {
  const out = []
  const at = (line, what) => out.push(`${file} line ${line.n + 1}: ${what}`)
  // each line that holds something: its number, the indent of its key (after any list dashes), whether it
  // starts a list item, and its key and value
  const lines = []
  const raw = text.split('\n')
  for (let i = 0; i < raw.length; i++) {
    if (raw[i].trim() === '' || raw[i].trim().startsWith('#')) continue
    const [, lead, dashes, rest] = /^(\s*)((?:-\s+)*)(.*)$/.exec(raw[i])
    const kv = /^([\w.-]+):(?:\s+(.*))?$/.exec(rest)
    const line = { n: i, indent: lead.length + dashes.length, item: dashes !== '', key: kv?.[1], value: (kv?.[2] ?? '').trim() }
    lines.push(line)
    if (kv && /^[|>][-+0-9]*(?:\s+#.*)?$/.test(line.value)) while (i + 1 < raw.length && (raw[i + 1].trim() === '' || raw[i + 1].search(/\S/) > line.indent)) i++
  }
  // the lines under line k: those after it with a deeper indent, up to the first that is not
  const under = k => {
    const end = lines.findIndex((l, j) => j > k && l.indent <= lines[k].indent)
    return lines.slice(k + 1, end < 0 ? lines.length : end)
  }
  // 1. read-only
  if (!lines.some(l => l.indent === 0 && l.key === 'permissions')) out.push(`${file}: no top-level permissions, so each job may get the repository's default, which can write`)
  lines.forEach((l, k) => {
    if (l.key !== 'permissions') return
    const value = bare(l.value)
    const grants = value === '' ? Object.fromEntries(under(k).filter(c => c.key).map(c => [c.key, bare(c.value)])) : flowMap(value)
    if (!grants) { if (!['read-all', '{}'].includes(value)) at(l, `permissions are ${value}, not read-only`); return }
    for (const [scope, level] of Object.entries(grants)) if (!['read', 'none'].includes(level)) at(l, `permissions grant ${scope}: ${level}, not read-only`)
  })
  // 2. pinned by commit
  for (const l of lines.filter(x => x.key === 'uses')) if (!PINNED.test(l.value)) at(l, `uses ${l.value}: not pinned by a commit with its tag beside it`)
  // 3. no kept credentials: every step that uses checkout has persist-credentials: false in its with
  lines.forEach((l, k) => {
    if (l.key !== 'uses' || !bare(l.value).startsWith('actions/checkout@')) return
    // the step: from its item's first line, every line at its keys' indent or deeper, up to the next item
    let start = k
    while (!lines[start].item && start > 0 && lines[start - 1].indent >= l.indent) start--
    const end = lines.findIndex((x, j) => j > start && (x.indent < l.indent || (x.indent === l.indent && x.item)))
    const step = lines.slice(start, end < 0 ? lines.length : end)
    const w = step.find(x => x.indent === l.indent && x.key === 'with')
    const inputs = !w ? {} : bare(w.value) === '' ? Object.fromEntries(under(lines.indexOf(w)).filter(c => c.key).map(c => [c.key, bare(c.value)])) : flowMap(bare(w.value)) ?? {}
    if (inputs['persist-credentials'] !== 'false') at(l, 'checkout keeps its credentials: no persist-credentials: false in its with')
  })
  return out
}

// A made-up workflow, never a real file's text: Ubuntu, Windows and macOS from a matrix of maps, inputs, a
// shell, and a run block that holds words the rules look for. It keeps the three rules.
const CHECKOUT = 'actions/checkout@0123456789abcdef0123456789abcdef01234567 # v9.9.9'
const OTHER = 'someone/tool/sub@89abcdef0123456789abcdef0123456789abcdef # v1.2.3'
const SYSTEMS = `name: systems
on:
  workflow_dispatch:
    inputs:
      note:
        description: a note
        required: false
permissions:
  contents: read
jobs:
  each:
    name: on \${{ matrix.os }}
    runs-on: \${{ matrix.os }}
    permissions: read-all
    strategy:
      matrix:
        include:
          - os: ubuntu-latest
            shell: bash
          - os: windows-latest
            shell: pwsh
          - os: macos-latest
            shell: bash
    defaults:
      run:
        shell: \${{ matrix.shell }}
    steps:
      - name: the tree
        uses: ${CHECKOUT}
        with:
          fetch-depth: 1
          persist-credentials: false
      - uses: ${OTHER}
        with: { level: 2 }
      - name: words in a run block are no keys
        run: |
          cat > made-up.yml <<'TEXT'
          permissions: write-all
          contents: write
          - uses: someone/thing@v1
          TEXT
          node -e "const uses = 'someone/thing@main'; console.log(uses)"
      - run: >-
          echo permissions: write
  again:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: none
    steps:
      - uses: ${CHECKOUT}
        with: { persist-credentials: false }
`

test('every workflow file is read-only, pins each action by its commit, and keeps no credentials', () => {
  const files = readdirSync(join(ROOT, '.github/workflows')).filter(f => /\.ya?ml$/.test(f))
  assert.ok(files.includes('ci.yml'), files.join(' '))
  for (const f of files) assert.deepEqual(rulesWrong(f, read(`.github/workflows/${f}`)), [], f)
  // a made-up workflow for three systems keeps them, so a later system workflow in a file of its own passes
  assert.deepEqual(rulesWrong('systems.yml', SYSTEMS), [])
  const planted = (from, to) => {
    assert.ok(SYSTEMS.includes(from), from)
    return rulesWrong('systems.yml', SYSTEMS.replace(from, to))
  }
  const lineOf = text => SYSTEMS.slice(0, SYSTEMS.indexOf(text)).split('\n').length
  // 1. read-only: no top-level permissions, write at the top or in a job, in each form
  assert.deepEqual(planted('permissions:\n  contents: read\njobs:', 'jobs:'), ["systems.yml: no top-level permissions, so each job may get the repository's default, which can write"])
  assert.deepEqual(planted('permissions:\n  contents: read\njobs:', 'permissions: write-all\njobs:'), [`systems.yml line ${lineOf('permissions:\n  contents: read\njobs:')}: permissions are write-all, not read-only`])
  assert.deepEqual(planted('  contents: read\njobs:', '  contents: write\njobs:'), [`systems.yml line ${lineOf('permissions:\n  contents: read\njobs:')}: permissions grant contents: write, not read-only`])
  assert.deepEqual(planted('    permissions: read-all\n', '    permissions: { contents: read, packages: write }\n'), [`systems.yml line ${lineOf('    permissions: read-all\n')}: permissions grant packages: write, not read-only`])
  assert.deepEqual(planted('      pull-requests: none\n', '      pull-requests: write\n'), [`systems.yml line ${lineOf('    permissions:\n      contents: read\n      pull-requests')}: permissions grant pull-requests: write, not read-only`])
  // 2. pinned by commit: a tag, a branch, a short commit, no tag beside it, a local action, a container
  for (const ref of ['actions/checkout@v9 # v9', 'actions/checkout@main', 'actions/checkout@0123456 # v9.9.9', CHECKOUT.split(' ')[0], './.github/actions/tree', 'docker://alpine:3']) {
    assert.deepEqual(planted(`        uses: ${CHECKOUT}\n`, `        uses: ${ref}\n`), [`systems.yml line ${lineOf(`        uses: ${CHECKOUT}\n`)}: uses ${ref}: not pinned by a commit with its tag beside it`], ref)
  }
  // 3. no kept credentials: true, left out, no with at all, in the block form and the flow form
  const atCheckout = `systems.yml line ${lineOf(`        uses: ${CHECKOUT}\n`)}: checkout keeps its credentials: no persist-credentials: false in its with`
  assert.deepEqual(planted('          persist-credentials: false\n', '          persist-credentials: true\n'), [atCheckout])
  assert.deepEqual(planted('          persist-credentials: false\n', ''), [atCheckout])
  assert.deepEqual(planted('        with:\n          fetch-depth: 1\n          persist-credentials: false\n', ''), [atCheckout])
  assert.deepEqual(planted('        with: { persist-credentials: false }\n', '        with: { persist-credentials: true }\n'), [`systems.yml line ${lineOf('      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v9.9.9\n        with: { persist')}: checkout keeps its credentials: no persist-credentials: false in its with`])
})
