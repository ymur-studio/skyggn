// The one list of test steps and fake agents, shared by the mod (/skyggn-demo,
// /skyggn-walkthrough) and by CI (tests/steps.test.tsx, scripts/ci.sh).
//
// Pure data and pure functions: no engine calls, and only syntax Node can strip, so
// scripts/ can import this file directly. Every fake id starts with `demo-`, which is
// what stops one ever reaching TaskStop or session.send.

import type { Card, Run, Task, TaskState } from '../types'

const SECOND = 1000
const MINUTE = 60 * SECOND

// Shown in the pane, so anyone can tell which build is running. Keep in step with plugin.json.
export const VERSION = '0.24.0'

export const DEMO_PREFIX = 'demo-'

// The legend folds like a row, under this id, and so does the group of finished agents.
export const LEGEND = '__legend'
export const DONE_GROUP = '__done'
// Ended background tasks fold the same way, under one line of their own.
export const TASKS_DONE = '__tasks-done'
// The look fold at the pane's foot folds the same way.
export const LOOK_FOLD = '__look'

export function isDemoId(id: string): boolean {
  return id.startsWith(DEMO_PREFIX)
}

// ---------- fake agents ----------

export type FakeAgent = {
  id: string
  label: string
  type: string
  model: string
  status: Card['status']
  startedAgo: number
  endedAgo?: number
  // How long it stood ended before it ran again, which its elapsed time leaves out.
  pausedFor?: number
  // How long a running agent has been silent. `quiet` means past the quiet limit, whatever it is set to.
  silentFor?: number
  quiet?: boolean
  parent?: string
  run?: string
  background?: boolean
  steps: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  toolCounts: Record<string, number>
  trace: string[]
  // What ended a failed agent's run.
  why?: string
  // Its words: what it was asked, the latest it wrote, and the report it handed back. Fake.
  task?: string
  said?: string
  report?: string
  // A tool call still open, its last call, for this long.
  callingFor?: number
}

export type FakeRun = { id: string; name: string; taskId: string; startedAgo: number }

export type FakeTask = { id: string; kind: string; label: string; status: TaskState; startedAgo: number; endedAgo?: number }

// `menu` is what the demo's menu calls a case. A scenario without one is a fixture for the steps:
// it loads by its id, and the menu and `next demo` leave it out.
export type Scenario = { id: string; title: string; menu?: string; agents: FakeAgent[]; runs: FakeRun[]; tasks?: FakeTask[] }

const OPUS = 'claude-opus-5-5'
const SONNET = 'claude-sonnet-5-5'
const HAIKU = 'claude-haiku-5-5'
const FABLE = 'claude-fable-5-2'

const PLAN: FakeAgent = {
  id: 'demo-plan', label: 'Plan the migration', type: 'Plan', model: OPUS, status: 'running', startedAgo: 6 * MINUTE, background: true,
  steps: 14, input: 3200, output: 9100, cacheRead: 410000, cacheWrite: 21000,
  toolCounts: { Read: 9, Grep: 5, Agent: 1 },
  trace: ['Read  db/schema.sql', 'Grep  ALTER TABLE', 'Agent  Check schema drift'],
  task: 'Plan the move to Postgres 16: each schema change, the order to run them in, and what each one locks.',
  said: 'Two ALTER TABLE steps lock orders. Waiting on the drift check before I set the order.',
}
const SCHEMA: FakeAgent = {
  id: 'demo-schema', label: 'Check schema drift', type: 'general-purpose', model: SONNET, status: 'running', startedAgo: 4 * MINUTE, parent: 'demo-plan', background: true,
  steps: 8, input: 1800, output: 2600, cacheRead: 120000, cacheWrite: 9000,
  toolCounts: { Bash: 4, Read: 3, Agent: 1 },
  trace: ['Read  db/expected.sql', 'Agent  Scan indexes', 'Bash  pg_dump --schema-only'],
  task: 'Compare db/expected.sql with the live schema and list every difference.',
  callingFor: 2 * MINUTE,
}
const INDEX: FakeAgent = {
  id: 'demo-index', label: 'Scan indexes', type: 'Explore', model: HAIKU, status: 'done', startedAgo: 3 * MINUTE, endedAgo: 2 * MINUTE, parent: 'demo-schema', background: true,
  steps: 3, input: 700, output: 400, cacheRead: 18000, cacheWrite: 2000,
  toolCounts: { Grep: 2 },
  trace: ['Grep  CREATE INDEX', 'Grep  USING gin'],
  task: 'Find every index on the tables the migration changes.',
  report: [
    'Three indexes sit on tables the migration changes:',
    '- orders_created_at (btree): rebuilt by step 2',
    '- users_email (unique): unchanged',
    '- docs_body (gin): rebuilt by step 4, slow on a big table',
    'Nothing else needs a rebuild.',
  ].join('\n'),
}
const TESTS: FakeAgent = {
  id: 'demo-tests', label: 'Run test suite', type: 'general-purpose', model: SONNET, status: 'failed', startedAgo: 5 * MINUTE, endedAgo: 1 * MINUTE, background: true,
  steps: 6, input: 1400, output: 1100, cacheRead: 64000, cacheWrite: 5000,
  toolCounts: { Bash: 5 },
  trace: ['Bash  go test ./...', 'Bash  go test ./db -run Migrate'],
  why: 'API error',
  task: 'Run the test suite against the migrated schema.',
  said: 'TestMigrate expects 14 columns on orders and finds 15.',
}
const DOCS: FakeAgent = {
  id: 'demo-docs', label: 'Draft release notes', type: 'general-purpose', model: HAIKU, status: 'running', startedAgo: 9 * MINUTE, quiet: true, background: true,
  steps: 2, input: 500, output: 300, cacheRead: 9000, cacheWrite: 1000,
  toolCounts: { Read: 1 },
  trace: ['Read  CHANGELOG.md'],
  task: 'Draft the release notes from CHANGELOG.md.',
  said: 'Reading the changelog.',
}
const LINT: FakeAgent = {
  id: 'demo-lint', label: 'Lint the repo', type: 'general-purpose', model: HAIKU, status: 'done', startedAgo: 8 * MINUTE, endedAgo: 7 * MINUTE,
  steps: 2, input: 600, output: 200, cacheRead: 7000, cacheWrite: 800,
  toolCounts: { Bash: 1 },
  trace: ['Bash  golangci-lint run'],
  task: 'Run the linter on the whole repo.',
  report: 'golangci-lint found no issues.',
}

const AUDIT: FakeRun = { id: 'demo-run-audit', name: 'nightly-audit', taskId: 'demo-task-audit', startedAgo: 7 * MINUTE }

const wf = (n: number, label: string, status: Card['status'], model: string, tokens: number, ended?: number): FakeAgent => ({
  id: `demo-wf-${n}`, label, type: 'workflow-agent', model, status, startedAgo: 7 * MINUTE - n * 20 * SECOND, endedAgo: ended, run: AUDIT.id, background: true,
  steps: 3 + n, input: 400 * n, output: 300 * n, cacheRead: tokens, cacheWrite: 1000 * n,
  toolCounts: { Read: n, Grep: 1 },
  trace: [`Read  services/${label.toLowerCase().replace(/\s+/g, '-')}.go`, 'Grep  TODO'],
})

const WF = [
  { ...wf(1, 'Audit auth', 'done', SONNET, 52000, 5 * MINUTE), task: 'List unchecked errors in services/auth.go.', report: 'No unchecked errors in services/auth.go.' },
  { ...wf(2, 'Audit billing', 'failed', SONNET, 31000, 3 * MINUTE), why: 'context full', task: 'List unchecked errors in services/billing.go.', said: 'billing.go runs to 4,200 lines. Reading it in parts.' },
  { ...wf(3, 'Audit search', 'running', HAIKU, 26000), task: 'List unchecked errors in services/search.go.', said: 'Two so far, both in search/query.go.' },
  wf(4, 'Audit uploads', 'running', HAIKU, 14000),
]

const finishedLongAgo = (a: FakeAgent): FakeAgent => ({ ...a, status: 'done', startedAgo: 40 * MINUTE, endedAgo: 20 * MINUTE })

const ranked = (id: string, label: string, startedAgo: number, cacheRead: number, model: string): FakeAgent =>
  ({ ...LINT, id, label, model, status: 'running', startedAgo, endedAgo: undefined, cacheRead })

// More agents than the hologram's floor holds: a long-running parent with agents of its own, an
// early failure, and a big workflow beside a small one. A fixture for crowded drawings.
const REVIEW: FakeRun = { id: 'demo-run-review', name: 'review-services', taskId: 'demo-task-review', startedAgo: 12 * MINUTE }
const SHIP: FakeRun = { id: 'demo-run-ship', name: 'ship-notes', taskId: 'demo-task-ship', startedAgo: 3 * MINUTE }

const crowded = (id: string, label: string, model: string, status: Card['status'], startedAgo: number, cacheRead: number, more: Partial<FakeAgent> = {}): FakeAgent => ({
  id, label, type: 'general-purpose', model, status, startedAgo, background: true,
  steps: 9, input: 2400, output: 3100, cacheRead, cacheWrite: 12000,
  toolCounts: { Read: 6, Grep: 2 },
  trace: ['Read  RELEASE.md', 'Grep  BREAKING'],
  ...more,
})

const review = (n: number): FakeAgent => {
  const status = n === 22 ? 'failed' : n <= 18 ? 'done' : 'running'
  return {
    id: `demo-review-${n}`, label: `Review service ${n}`, type: 'workflow-agent', model: n % 4 ? HAIKU : SONNET, status, run: REVIEW.id, background: true,
    startedAgo: 12 * MINUTE - n * 10 * SECOND, endedAgo: status === 'running' ? undefined : 8 * MINUTE - n * 10 * SECOND,
    steps: 3 + (n % 5), input: 400 * n, output: 100 * n, cacheRead: 21000 + 9000 * ((n * 5) % 7), cacheWrite: 1500,
    toolCounts: { Read: 2 + (n % 4), Grep: 1 },
    trace: [`Read  services/service-${n}.go`, 'Grep  TODO'],
  }
}

const CROWD: FakeAgent[] = [
  crowded('demo-crowd-lead', 'Ship the release', OPUS, 'running', 40 * MINUTE, 690000, { type: 'Plan', steps: 31, toolCounts: { Read: 14, Agent: 3, Workflow: 2 }, trace: ['Read  RELEASE.md', 'Workflow  review-services', 'Workflow  ship-notes'] }),
  crowded('demo-crowd-smoke', 'Smoke test', SONNET, 'failed', 38 * MINUTE, 48000, { endedAgo: 36 * MINUTE, toolCounts: { Bash: 3 }, trace: ['Bash  make smoke'] }),
  crowded('demo-crowd-api', 'Check the API docs', FABLE, 'running', 30 * MINUTE, 310000, { parent: 'demo-crowd-lead' }),
  crowded('demo-crowd-changes', 'Check the changelog', FABLE, 'running', 29 * MINUTE, 190000, { parent: 'demo-crowd-lead' }),
  crowded('demo-crowd-licenses', 'Check the licenses', FABLE, 'done', 28 * MINUTE, 120000, { parent: 'demo-crowd-lead', endedAgo: 20 * MINUTE }),
  ...Array.from({ length: 30 }, (_, i) => review(i + 1)),
  crowded('demo-ship-1', 'Draft the notes', HAIKU, 'done', 3 * MINUTE, 41000, { type: 'workflow-agent', run: SHIP.id, endedAgo: 1 * MINUTE }),
  crowded('demo-ship-2', 'Check the links', HAIKU, 'running', 2 * MINUTE, 27000, { type: 'workflow-agent', run: SHIP.id }),
]

// Three workflows whose names share a prefix, two of them wide and one a single agent: the floor
// drops the prefix they share, and the one whose bracket has no room says its name in the lane
// below. A fixture for the hologram's workflow names.
const DRAFT: FakeRun = { id: 'demo-run-draft', name: 'release-notes-draft', taskId: 'demo-task-draft', startedAgo: 9 * MINUTE }
const CHECK: FakeRun = { id: 'demo-run-check', name: 'release-notes-check', taskId: 'demo-task-check', startedAgo: 6 * MINUTE }
const PUBLISH: FakeRun = { id: 'demo-run-publish', name: 'release-notes-publish', taskId: 'demo-task-publish', startedAgo: 2 * MINUTE }
const noted = (n: number, label: string, run: FakeRun, status: Card['status'], startedAgo: number, cacheRead: number, endedAgo?: number): FakeAgent =>
  crowded(`demo-notes-${n}`, label, n % 3 ? HAIKU : SONNET, status, startedAgo, cacheRead, { type: 'workflow-agent', run: run.id, endedAgo, input: 1600, output: 700, cacheWrite: 3000 })
const RELEASES: FakeAgent[] = [
  ...['features', 'fixes', 'docs', 'security', 'breaking', 'thanks'].map((part, i) => noted(i + 1, `Draft ${part}`, DRAFT, 'done', 9 * MINUTE - i * 10 * SECOND, 30000 + 7000 * i, 6 * MINUTE)),
  ...['links', 'spelling', 'versions', 'dates', 'names', 'tone'].map((part, i) => noted(i + 7, `Check ${part}`, CHECK, i === 1 ? 'failed' : i < 3 ? 'done' : 'running', 6 * MINUTE - i * 10 * SECOND, 22000 + 5000 * i, i < 3 ? 3 * MINUTE : undefined)),
  noted(13, 'Publish notes', PUBLISH, 'running', 2 * MINUTE, 15000),
]

const CROWD_TASKS: FakeTask[] = [
  { id: 'demo-task-crowd-dev', kind: 'shell', label: 'npm run dev', status: 'running', startedAgo: 39 * MINUTE },
  { id: 'demo-task-crowd-log', kind: 'monitor', label: 'Watch the review log', status: 'running', startedAgo: 12 * MINUTE },
  { id: 'demo-task-crowd-build', kind: 'shell', label: 'go build ./...', status: 'done', startedAgo: 11 * MINUTE, endedAgo: 10 * MINUTE },
  { id: 'demo-task-crowd-lint', kind: 'shell', label: 'npm run lint', status: 'done', startedAgo: 9 * MINUTE, endedAgo: 8 * MINUTE },
  { id: 'demo-task-crowd-e2e', kind: 'shell', label: 'npm run test:e2e', status: 'failed', startedAgo: 7 * MINUTE, endedAgo: 4 * MINUTE },
  { id: 'demo-task-crowd-up', kind: 'shell', label: 'docker compose up', status: 'running', startedAgo: 3 * MINUTE },
]

export const SCENARIOS: Scenario[] = [
  { id: 'mixed', menu: 'everything', title: 'Everything at once: live, failed, quiet, nested and a workflow', agents: [PLAN, SCHEMA, INDEX, TESTS, DOCS, LINT, ...WF], runs: [AUDIT] },
  { id: 'failed', menu: 'a failure', title: 'One failed agent beside a finished one', agents: [TESTS, LINT, { ...SCHEMA, parent: undefined }], runs: [] },
  { id: 'quiet', menu: 'a quiet agent', title: 'A running agent that has gone quiet', agents: [DOCS, { ...SCHEMA, parent: undefined }], runs: [] },
  { id: 'nested', menu: 'nested agents', title: 'Agents that spawned agents, three deep', agents: [PLAN, SCHEMA, INDEX], runs: [] },
  { id: 'workflow', menu: 'a workflow', title: 'A workflow part way through, with one failure', agents: WF, runs: [AUDIT] },
  {
    id: 'sorting', title: 'Three live agents that sort differently by each key', runs: [], agents: [
      ranked('demo-sort-a', 'Zeta', 1 * MINUTE, 500000, OPUS),
      ranked('demo-sort-b', 'Alpha', 3 * MINUTE, 90000, SONNET),
      // The first to start stood ended for most of the time since, so by duration it comes last.
      { ...ranked('demo-sort-c', 'Mid', 9 * MINUTE, 200000, HAIKU), pausedFor: 8.5 * MINUTE },
    ],
  },
  { id: 'finished', title: 'Everything ended twenty minutes ago', agents: [finishedLongAgo(LINT), finishedLongAgo(INDEX)].map(a => ({ ...a, parent: undefined })), runs: [] },
  { id: 'silent', title: 'One agent silent for two minutes: quiet only under a short limit', agents: [{ ...LINT, id: 'demo-silent', label: 'Slow thinker', status: 'running', startedAgo: 5 * MINUTE, endedAgo: undefined, silentFor: 2 * MINUTE }], runs: [] },
  {
    id: 'background', menu: 'background tasks', title: 'Background shells and a monitor, beside one agent', runs: [], agents: [{ ...SCHEMA, parent: undefined }], tasks: [
      { id: 'demo-task-dev', kind: 'shell', label: 'npm run dev', status: 'running', startedAgo: 12 * MINUTE },
      { id: 'demo-task-logs', kind: 'monitor', label: 'Watch the deploy log', status: 'running', startedAgo: 5 * MINUTE },
      { id: 'demo-task-build', kind: 'shell', label: 'go build ./...', status: 'done', startedAgo: 9 * MINUTE, endedAgo: 8 * MINUTE },
      { id: 'demo-task-e2e', kind: 'shell', label: 'npm run test:e2e', status: 'failed', startedAgo: 7 * MINUTE, endedAgo: 2 * MINUTE },
    ],
  },
  { id: 'crowd', title: 'A crowd: 37 agents, two workflows and six tasks', agents: CROWD, runs: [REVIEW, SHIP], tasks: CROWD_TASKS },
  { id: 'releases', title: 'Three workflows whose names share a prefix, one too narrow for its name', agents: RELEASES, runs: [DRAFT, CHECK, PUBLISH] },
]

export const DEFAULT_SCENARIO = 'mixed'

// The cases the demo's menu offers, in its order.
export const CASES: Scenario[] = SCENARIOS.filter(s => s.menu !== undefined)

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find(s => s.id === id)
}

// A scenario's agents as cards, timed from `now`. Spawned, so the pane shows them, but they
// live only in the demo atoms.
export function demoCards(s: Scenario, now: number, quietMs: number): Record<string, Card> {
  const out: Record<string, Card> = {}
  for (const a of s.agents) {
    const endedAt = a.endedAgo === undefined ? 0 : now - a.endedAgo
    const silent = a.quiet ? quietMs + MINUTE : (a.silentFor ?? 0)
    const last = a.trace[a.trace.length - 1] ?? ''
    out[a.id] = {
      id: a.id, label: a.label, type: a.type, model: a.model, runId: a.run ?? '', parentId: a.parent ?? '',
      background: a.background ?? false, spawned: true, status: a.status,
      startedAt: now - a.startedAgo, endedAt, lastSeenAt: endedAt || now - silent,
      steps: a.steps, tools: Object.values(a.toolCounts).reduce((n, c) => n + c, 0), toolCounts: a.toolCounts, busy: 0,
      input: a.input, output: a.output, cacheRead: a.cacheRead, cacheWrite: a.cacheWrite,
      context: Math.round(a.input + a.cacheRead / Math.max(1, a.steps) + a.cacheWrite), lastTool: last, trace: a.trace,
      ...(a.pausedFor ? { pausedMs: a.pausedFor } : {}),
      ...(a.why ? { why: a.why } : {}),
      ...(a.task ? { task: a.task } : {}),
      ...(a.said ? { said: a.said } : {}),
      ...(a.callingFor ? { busy: 1, now: { kind: 'tool' as const, text: last, since: now - a.callingFor } } : {}),
    }
  }
  return out
}

// A scenario's reports, by agent id.
export function demoReports(s: Scenario): Record<string, string> {
  return Object.fromEntries(s.agents.flatMap(a => (a.report ? [[a.id, a.report]] : [])))
}

export function demoRuns(s: Scenario, now: number): Record<string, Run> {
  return Object.fromEntries(s.runs.map(r => [r.id, { id: r.id, name: r.name, startedAt: now - r.startedAgo, taskId: r.taskId }]))
}

export function demoTasks(s: Scenario, now: number): Record<string, Task> {
  return Object.fromEntries((s.tasks ?? []).map(t => [t.id, {
    id: t.id, kind: t.kind, label: t.label, status: t.status, startedAt: now - t.startedAgo, endedAt: t.endedAgo === undefined ? 0 : now - t.endedAgo,
  }]))
}

// ---------- background tasks ----------

const ENDINGS: Record<string, TaskState> = { completed: 'done', failed: 'failed', killed: 'stopped', stopped: 'stopped' }

// The engine's own word that a monitor is over, at its deadline or stopped. It comes as one
// more event of that monitor, with no status, and nothing follows it. Nothing marks it as the
// engine's either: a watched command that prints a line opening the same way reads as over
// while it still runs.
const MONITOR_OVER = /<event>\[Monitor (?:stopped|timed out|expired)\b/

// Each task a notification's text says has ended, and how. A block with no status reports on a
// task that is still running (a monitor's event, a shell that waits for input, a check-in), so
// it is not an ending. A status nobody knows is one, with no word of how.
export function taskEndings(text: string): { id: string; status: TaskState }[] {
  const out: { id: string; status: TaskState }[] = []
  for (const block of text.matchAll(/<task-notification>([^]*?)<\/task-notification>/g)) {
    const body = block[1] ?? ''
    const id = /<task-id>\s*([^<\s]+)\s*<\/task-id>/.exec(body)?.[1]
    const status = /<status>\s*([^<\s]+)\s*<\/status>/.exec(body)?.[1]
    if (!id) continue
    // The word is its producer's own, so it is looked up among the known ones only.
    if (status) out.push({ id, status: (Object.hasOwn(ENDINGS, status) ? ENDINGS[status] : undefined) ?? 'ended' })
    else if (MONITOR_OVER.test(body)) out.push({ id, status: 'stopped' })
  }
  return out
}

// ---------- steps ----------

export type Need = 'none' | 'real-agents' | 'human-eyes'
export type Surface = 'terminal' | 'desktop'
export type FilterField = 'state' | 'model' | 'sort'

// What a step does. The pane's own buttons go through the same `perform` in the mod, so a
// walkthrough Run and a CI press reach the same code.
export type Act =
  | { do: 'demo'; scenario: string }
  | { do: 'demo-off' }
  // The empty pane's door into the demo: the default case, with no command typed.
  | { do: 'see-demo' }
  | { do: 'pick-demo'; scenario: string }
  | { do: 'next-demo' }
  // `via: 'picture'` is a press under an agent's pillar: it opens or folds that agent's row,
  // and opening it opens whatever holds the row folded too.
  | { do: 'open'; id: string; via?: 'picture' }
  // With an `id`, a press under that agent's bar above the prompt: the pane opens on its row.
  // With `look`, the open button alone above the prompt on Desktop: the pane opens on its look
  // fold, unless something needs the person.
  | { do: 'reveal'; id?: string; look?: true }
  | { do: 'trace'; id: string }
  // The fold of an agent's report, past its first lines.
  | { do: 'found'; id: string }
  | { do: 'filter'; field: FilterField; value: string }
  | { do: 'show-all' }
  | { do: 'ask-stop'; id: string }
  | { do: 'cancel-stop'; id: string }
  | { do: 'confirm-stop'; id: string }
  | { do: 'ask-stop-all'; id: string }
  // The same question, asked from the row of one of the workflow's agents, and its yes there:
  // `id` is the agent's.
  | { do: 'ask-stop-all-from'; id: string }
  | { do: 'confirm-stop-all-from'; id: string }
  | { do: 'confirm-stop-all'; id: string }
  | { do: 'ask-stop-task'; id: string }
  | { do: 'confirm-stop-task'; id: string }
  | { do: 'compose'; id: string }
  | { do: 'send'; id: string; text: string }
  | { do: 'transcript'; id: string }
  // Back to the main conversation's transcript, from an agent's.
  | { do: 'back' }
  // Three clears, split by kind: finished agents and finished workflows; one finished
  // workflow, by its run's id; and background tasks that have ended.
  | { do: 'clear' }
  | { do: 'clear-run'; id: string }
  | { do: 'clear-tasks' }
  // The band's clear: all three at once, as /skyggn-clear, but undoable.
  | { do: 'clear-all' }
  // The undo of the last clear a press made: in the pane, or `via: 'band'` where the band's
  // clear stood.
  | { do: 'undo-clear'; via?: 'band' }
  // A switch in the look fold, on or off for this thread: a picture above the prompt (`band`) or
  // in the pane (`pane`); the pane picture's token scale (`scale`), its pillars counted without
  // cache reads (`fresh`), and its floor's motion (`motion`); whether the backdrop's layer keeps
  // moving between turns (`idle`). A press is the thread's, kept for it in the store; a default made
  // in the look fold, else the option, is what a thread with no press starts with.
  | { do: 'switch'; what: 'band' | 'pane' | 'scale' | 'fresh' | 'motion' | 'idle'; on: boolean }
  // The look fold's pane colors, a palette's name or `custom`, for this thread.
  | { do: 'palette'; value: string }
  // The backdrop's menu in the look fold: an idea, or off.
  | { do: 'backdrop'; scene: string }
  // Where the backdrop's labels stand: a place's key, or `pointer`, for the figures that come to a resting
  // pointer.
  | { do: 'labels'; place: string }
  // How long the pointer rests before they come, as the menu says it: `quick`, `normal` or `slow`.
  | { do: 'dwell'; value: string }
  // How many copies the backdrop draws: auto or a count, as the menu says it.
  | { do: 'copies'; value: string }
  // The layer over the backdrop's picture, as it is kept: `own`, the idea's own; `snowfall`, `ring`,
  // `breath` or `gather`; or `off`.
  | { do: 'layer'; value: string }
  // How much the layer moves by itself: auto or a number, as the menu says it.
  | { do: 'life'; value: string }
  // One of the backdrop's extra labels turned on or off: `reset`, `five` (said 5h), `tokens`,
  // `breakdown` or `compact`.
  | { do: 'extra'; word: string }
  // The backdrop's colors, as the menu says it: `own`, `palette` (as the pane), a palette's name, or
  // `custom`.
  | { do: 'colors'; value: string }
  // The prompt's colors, as the menu says it: `pane` (as the pane), a palette's name, or `custom`.
  | { do: 'band-colors'; value: string }
  // A dot in one of the look fold's hue rows: the row (`key`: `context`, `week`, `bandAccent`,
  // `bandWorkflow`, `paneAccent`, `paneUsage` or `paneWorkflow`) and the hue's name.
  | { do: 'hue'; key: string; value: string }
  // The look fold's make default: the rows it shows (`keys`, each a key of what a thread picks), as
  // this thread draws them, become what new threads start with.
  | { do: 'make-default'; keys: string[] }
  // The look fold's forget default: this thread keeps its look as its own picks, and new threads start
  // from the options again.
  | { do: 'forget-default' }
  // The look fold's open button row: whether the open button stands above the prompt while nothing is
  // at work, here at once and in every thread from its next start.
  | { do: 'open-button'; on: boolean }
  // The look fold's turn off here: skyggn off in this thread, as /skyggn off.
  | { do: 'turn-off' }

// What the drawing must show. `in` picks the band, the pane's text, the hologram's SVG, or the
// picture above the band's row.
// `on` names the one surface a text check holds on, where the surfaces draw the same thing in
// different words: elsewhere it is not judged at all.
export type Where = 'pane' | 'band' | 'svg' | 'strip'
export type Check =
  | { see: string; in?: Where; on?: Surface }
  | { hide: string; in?: Where; on?: Surface }
  | { key: string }
  | { noKey: string }
  | { order: string[] }
  | { noKeyTwice: true }
  | { noBand: true }

// `builtInRows` is set by no step: the walkthrough, the tour and the eye checks hand it to the acts of
// every step they run, so the demo a step loads draws the pane's picture with its built-in rows,
// whatever the person pressed in the look fold.
export type StepOptions = { quietMinutes?: number; hideAfterMinutes?: number; bandPicture?: boolean; builtInRows?: boolean }

export type Step = {
  id: string
  title: string
  // What this is, in plain English.
  explain: string
  // What pressing Run will do.
  willDo: string
  // How to run it: the acts a machine runs, and for a person, the words.
  run: Act[]
  byHand?: string
  // How to check it: the checks a machine runs, and for a person, what to look for.
  check: Check[]
  lookFor: string
  needs: Need
  // Why a machine can't do this one. Required unless `needs` is 'none'.
  why?: string
  // Surfaces the step means something on. Left out: both.
  surfaces?: Surface[]
  // Settings the step runs under: real options in CI, a demo-only override in the walkthrough.
  options?: StepOptions
  // Under the eye checks on Desktop, the pane draws the look fold for this step, for the person to
  // see open or to pick in. Left out, the fold is hidden there, as under the tour.
  lookFold?: true
}

const demo = (scenario: string): Act => ({ do: 'demo', scenario })

export const STEPS: Step[] = [
  // ----- the band -----
  {
    id: 'band-counts', title: 'Band: counts', needs: 'none',
    explain: 'The band above the prompt is one row: how many agents are live, how many are done, and their tokens. A zero is left out.',
    willDo: 'Loads the mixed demo and reads the band.',
    run: [demo('mixed')],
    check: [{ see: 'DEMO', in: 'band' }, { see: '^5 agents live$', in: 'band' }, { see: '^3 done$', in: 'band' }, { see: '^829k tok$', in: 'band' }, { hide: '×|▲', in: 'band' }],
    lookFor: 'Above the prompt: DEMO, 5 agents live and 3 done. Where the row has room, a token total too.',
  },
  {
    id: 'band-failed', title: 'Band: a failure', needs: 'none',
    explain: 'When an agent fails, the band names it in red, before its open button.',
    willDo: 'Loads the failed demo and reads the band.',
    run: [demo('failed')],
    check: [{ see: '^✕ Run test suite failed$', in: 'band' }, { see: '^open$', in: 'band' }],
    lookFor: 'The band reads ✕ Run test suite failed in red, then its open button.',
  },
  {
    id: 'band-quiet', title: 'Band: a quiet agent', needs: 'none',
    explain: 'A running agent that has gone silent is flagged, so a stall does not hide among live agents.',
    willDo: 'Loads the quiet demo and reads the band.',
    run: [demo('quiet')],
    check: [{ see: '^◌ Draft release… quiet 4m$', in: 'band' }],
    lookFor: 'The band names "◌ Draft release… quiet 4m" in yellow, with the name cut to fit, and its open button takes you there.',
  },
  {
    id: 'band-workflow', title: 'Band: workflow progress', needs: 'none',
    explain: 'While a workflow runs, the band carries its name and how far along it is. Its failed agent is named on its own, before the open button.',
    willDo: 'Loads the workflow demo and reads the band.',
    run: [demo('workflow')],
    check: [{ see: '^⟁ nightly-audit 2/4$', in: 'band' }, { see: '^✕ Audit billing failed$', in: 'band' }],
    lookFor: '⟁ 2/4 in the band, with the workflow\'s name where the row has room, and the band naming the agent that failed, and its open button takes you there.',
  },
  {
    id: 'band-open', title: 'Band: nothing needs you', needs: 'none',
    explain: 'With no failure to look at and no quiet agent, the band names nothing before its open button.',
    willDo: 'Loads the nested demo and reads the band.',
    run: [demo('nested')],
    check: [{ see: '^2 agents live$', in: 'band' }, { see: '^1 done$', in: 'band' }, { see: '^open$', in: 'band' }, { hide: 'failed|quiet|task|✕|◌', in: 'band' }],
    lookFor: 'The band reads 2 agents live, 1 done and a token total, then its open button.',
  },
  {
    id: 'band-picture-on', title: 'Band: the picture', needs: 'none', surfaces: ['desktop'], options: { bandPicture: true },
    explain: 'With the bandPicture setting on, a short strip above the band\'s row shows one bar per agent, as the hologram\'s floor does. The row stays under it.',
    willDo: 'Turns the picture on, loads the mixed demo and reads the band.',
    run: [demo('mixed')],
    check: [{ see: '(class="bar"[^]*){10}', in: 'strip' }, { hide: '(class="bar"[^]*){11}', in: 'strip' }, { hide: '<animate|animation|@keyframes', in: 'strip' }, { see: '^5 agents live$', in: 'band' }, { see: '^✕ 2 failed$', in: 'band' }],
    lookFor: 'A strip of ten bars above the band, none of them moving, with the usual row and its open button under it.',
  },
  {
    id: 'band-picture-off', title: 'Band: no picture by default', needs: 'none', surfaces: ['desktop'], options: { bandPicture: false },
    explain: 'With the setting off, which is the default, the band is its row alone.',
    willDo: 'Turns the picture off, loads the mixed demo and reads the band.',
    run: [demo('mixed')],
    check: [{ hide: '<svg', in: 'strip' }, { see: '^5 agents live$', in: 'band' }],
    lookFor: 'The band\'s one row, with no picture above it.',
  },
  {
    id: 'band-picture-demo', title: 'Band: the picture in a demo', needs: 'none', surfaces: ['desktop'], options: { bandPicture: true },
    explain: 'While a demo is on, its picture says DEMO, as the band and the hologram do.',
    willDo: 'Turns the picture on, loads the nested demo and reads the band\'s picture.',
    run: [demo('nested')],
    check: [{ see: 'class="demo">DEMO<', in: 'strip' }, { see: '(class="bar"[^]*){3}', in: 'strip' }, { hide: '(class="bar"[^]*){4}', in: 'strip' }],
    lookFor: 'DEMO at the left of the strip, before its bars.',
  },
  {
    id: 'band-picture-failed', title: 'Band: a failure in the picture', needs: 'none', surfaces: ['desktop'], options: { bandPicture: true },
    explain: 'A failed agent\'s bar is red and carries the hologram\'s red mark.',
    willDo: 'Turns the picture on, loads the failed demo and reads the band\'s picture.',
    run: [demo('failed')],
    check: [{ see: 'fill="#ff6b81"', in: 'strip' }, { see: 'class="fail-mark"', in: 'strip' }, { hide: '<title>', in: 'strip' }],
    lookFor: 'A red bar with a red ✕ ring above it.',
  },

  // ----- the hologram -----
  {
    id: 'hologram-pillars', title: 'Hologram: pillars', needs: 'none', surfaces: ['desktop'],
    explain: 'On Desktop the pane opens with a hologram: one pillar per agent, height by tokens, color by model, hollow once finished.',
    willDo: 'Loads the nested demo and inspects the hologram.',
    run: [demo('nested')],
    check: [{ see: 'SKYGGN DEMO', in: 'svg' }, { see: '2 LIVE', in: 'svg' }, { see: '#c792ff', in: 'svg' }, { see: '#7dffb2', in: 'svg' }, { see: 'DEMO · Plan the migration', in: 'svg' }],
    lookFor: 'Three pillars in three colors, Scan indexes hollow, and DEMO in the hologram title.',
  },
  {
    id: 'hologram-failed', title: 'Hologram: failed', needs: 'none', surfaces: ['desktop'],
    explain: 'A failed agent turns its pillar red, whatever its model. It stays at full strength, carries a red mark, and the header counts it.',
    willDo: 'Loads the failed demo and inspects the hologram.',
    run: [demo('failed')],
    check: [
      { see: '#ff6b81', in: 'svg' }, { see: 'class="fail-mark"', in: 'svg' }, { see: '1 FAILED', in: 'svg' },
      { see: '<title>DEMO · Run test suite · sonnet 5\\.5 · failed</title>', in: 'svg' }, { see: '<g opacity="1\\.00">\\s*<ellipse[^>]*>\\s*<polygon[^>]*fill="#ff6b81"', in: 'svg' },
    ],
    lookFor: 'One bright red pillar with a ✕ mark above it, and 1 FAILED in the header.',
  },
  {
    id: 'hologram-nested', title: 'Hologram: nesting', needs: 'none', surfaces: ['desktop'],
    explain: 'Arcs join each agent to the ones it spawned, and a family stands side by side. A spawned agent\'s tip names the one that spawned it.',
    willDo: 'Loads the nested demo and inspects the hologram.',
    run: [demo('nested')],
    check: [
      { see: 'class="link"[^]*class="link"', in: 'svg' }, { see: '<title>DEMO · Check schema drift · [^<]* · spawned by Plan the migration</title>', in: 'svg' },
      { hide: 'class="link"><title>', in: 'svg' },
    ],
    lookFor: 'Two arcs: Plan the migration to Check schema drift, and on to Scan indexes.',
  },
  {
    id: 'hologram-depth', title: 'Hologram: depth', needs: 'none', surfaces: ['desktop'],
    explain: 'Each spawned agent stands a row further back than its parent, narrower and dimmer, so nesting reads as depth.',
    willDo: 'Loads the nested demo and inspects the hologram.',
    run: [demo('nested')],
    check: [{ see: 'class="pillar depth-0"', in: 'svg' }, { see: 'class="pillar depth-1"', in: 'svg' }, { see: 'class="pillar depth-2"', in: 'svg' }, { see: '<polygon', in: 'svg' }],
    lookFor: 'Solid-looking pillars, stepping back into the floor from parent to child.',
  },
  {
    id: 'hologram-motion-live', title: 'Hologram: live motion', needs: 'none', surfaces: ['desktop'],
    explain: 'While an agent is at work, the floor\'s lines flow toward you and rings spread from its middle.',
    willDo: 'Loads the mixed demo and inspects the hologram.',
    run: [demo('mixed')],
    check: [{ see: 'class="grid flow"', in: 'svg' }, { see: 'class="ring ', in: 'svg' }, { hide: 'class="spark"', in: 'svg' }, { hide: '<animate', in: 'svg' }],
    lookFor: 'The floor\'s lines flowing toward you and rings spreading from its middle, while the pillars stand still.',
  },
  {
    id: 'hologram-motion-idle', title: 'Hologram: stillness', needs: 'none', surfaces: ['desktop'],
    explain: 'With nothing live, the hologram goes still, so motion always means work.',
    willDo: 'Loads a demo where everything has ended.',
    run: [demo('finished')],
    check: [{ see: 'SKYGGN DEMO', in: 'svg' }, { see: 'class="pillar ', in: 'svg' }, { hide: 'class="grid flow"', in: 'svg' }, { hide: 'class="ring ', in: 'svg' }],
    lookFor: 'A still floor: no line flows and no ring spreads.',
  },
  {
    id: 'hologram-motion-quiet', title: 'Hologram: quiet is still', needs: 'none', surfaces: ['desktop'], options: { quietMinutes: 1 },
    explain: 'A quiet agent shows no work, so nothing moves for it: the floor stays still.',
    willDo: 'Loads the silent demo with the quiet limit at one minute. In the walkthrough this applies to the demo only.',
    run: [demo('silent')],
    check: [{ see: 'stroke-dasharray', in: 'svg' }, { hide: 'class="grid flow"', in: 'svg' }, { hide: 'class="ring ', in: 'svg' }, { hide: '<animate', in: 'svg' }],
    lookFor: 'One dashed pillar, standing still on a still floor.',
  },
  {
    id: 'hologram-workflow', title: 'Hologram: workflow', needs: 'none', surfaces: ['desktop'],
    explain: 'A workflow\'s agents stand together over a bracket on the floor, with its name and progress.',
    willDo: 'Loads the workflow demo and inspects the hologram.',
    run: [demo('workflow')],
    check: [{ see: 'class="run-bracket"', in: 'svg' }, { see: 'class="wf"><tspan[^>]*>nightly-audit </tspan><tspan[^>]*>2/4 ✕1<', in: 'svg' }, { see: '<title>nightly-audit 2/4 ✕1</title>', in: 'svg' }],
    lookFor: 'A bracket under four neighboring pillars, labeled nightly-audit 2/4 ✕1.',
  },
  {
    id: 'hologram-quiet', title: 'Hologram: quiet', needs: 'none', surfaces: ['desktop'],
    explain: 'A quiet agent keeps its color but its pillar outline turns dashed.',
    willDo: 'Loads the quiet demo and inspects the hologram.',
    run: [demo('quiet')],
    check: [{ see: 'stroke-dasharray', in: 'svg' }],
    lookFor: 'One pillar with a dashed outline.',
  },
  {
    id: 'hologram-crowd', title: 'Hologram: a crowd', needs: 'none', surfaces: ['desktop'],
    explain: 'The floor holds 24 pillars. Past that, failed, quiet and running agents come first, then the newest of the rest, and a stub counts the ones left out.',
    willDo: 'Loads the crowd demo, 37 agents, and inspects the hologram.',
    run: [demo('crowd')],
    check: [{ see: 'class="more"', in: 'svg' }, { see: '>\\+14<', in: 'svg' }, { see: '>DEMO · 14 finished agents not drawn<', in: 'svg' }, { see: '15 LIVE', in: 'svg' }, { see: '3\\.28M TOK', in: 'svg' }, { see: 'DEMO · Ship the release', in: 'svg' }, { see: '#7b93ff', in: 'svg' }],
    lookFor: 'A gray stub at the far left reading +14, and 15 LIVE in the header.',
  },
  {
    id: 'hologram-crowd-failed', title: 'Hologram: failures in a crowd', needs: 'none', surfaces: ['desktop'],
    explain: 'A failure keeps its pillar however old it is: finished agents are the first left out.',
    willDo: 'Loads the crowd demo and inspects the hologram.',
    run: [demo('crowd')],
    check: [{ see: '2 FAILED', in: 'svg' }, { see: '(class="fail-mark"[^]*){2}', in: 'svg' }, { hide: '(class="fail-mark"[^]*){3}', in: 'svg' }, { see: '>DEMO · Smoke test · [^<]* · failed<', in: 'svg' }, { see: '>DEMO · Review service 22 · [^<]* · failed<', in: 'svg' }],
    lookFor: 'Two red pillars with a ✕ mark: one near the left, one over the long bracket.',
  },
  {
    id: 'hologram-brackets', title: 'Hologram: workflows side by side', needs: 'none', surfaces: ['desktop'],
    explain: 'Each workflow\'s caption sits on its own bracket, without the prefix the names share. A bracket too short for its name says it in the lane below; hovering gives the whole.',
    willDo: 'Loads three release-notes workflows and inspects the hologram.',
    run: [demo('releases')],
    check: [
      { see: '(class="run-bracket"[^]*){3}', in: 'svg' }, { hide: '(class="run-bracket"[^]*){4}', in: 'svg' },
      { see: 'class="wf"><tspan[^>]*>…check </tspan><tspan[^>]*>3/6 ✕1<', in: 'svg' }, { see: 'class="wf"><tspan[^>]*>…draft </tspan><tspan[^>]*>6/6<', in: 'svg' },
      { hide: 'class="wf"><tspan[^>]*>release-notes-', in: 'svg' }, { see: '<title>release-notes-publish 0/1</title>', in: 'svg' },
      { see: 'text-anchor="end" class="wf"><tspan[^>]*>…publish</tspan><tspan[^>]*> 0/1<', in: 'svg' },
    ],
    lookFor: 'Three brackets on the floor: …check 3/6 ✕1, …draft 6/6, and a short one with …publish 0/1 under its end. Hovering a bracket gives its whole name.',
  },
  {
    id: 'hologram-names', title: 'Hologram: names', needs: 'none', surfaces: ['desktop'],
    explain: 'A failed or quiet agent is named where there is room, on a plate in its state\'s color, led by its mark. Past eight pillars the others are not.',
    willDo: 'Loads the mixed demo, ten agents, and inspects the hologram.',
    run: [demo('mixed')],
    check: [
      { see: '(class="name"[^]*){3}', in: 'svg' }, { hide: '(class="name"[^]*){4}', in: 'svg' },
      { see: 'class="nm" fill="#ff6b81"[^>]*>✕ Run test suite<', in: 'svg' }, { see: 'class="nm" fill="#ff6b81"[^>]*>✕ Audit billing<', in: 'svg' },
      { see: 'class="nm" fill="#ffd36e"[^>]*>◌ Draft release notes<', in: 'svg' }, { hide: '>(✓ )?Lint the repo<', in: 'svg' },
    ],
    lookFor: 'Three names under the pillars: Run test suite and Audit billing in red, Draft release notes in amber.',
  },
  {
    id: 'hologram-crowd-names', title: 'Hologram: names in a crowd', needs: 'none', surfaces: ['desktop'],
    explain: 'In a crowd, a failure is still named.',
    willDo: 'Loads the crowd demo and inspects the hologram.',
    run: [demo('crowd')],
    check: [
      { see: '(class="name"[^]*){2}', in: 'svg' }, { hide: '(class="name"[^]*){3}', in: 'svg' },
      { see: 'class="nm" fill="#ff6b81"[^>]*>✕ Smoke test<', in: 'svg' }, { see: 'class="nm" fill="#ff6b81"[^>]*>✕ Review service 22<', in: 'svg' },
    ],
    lookFor: 'Smoke test and Review service 22 in red, each under its red pillar.',
  },
  {
    id: 'hologram-readout', title: 'Hologram: readout', needs: 'none', surfaces: ['desktop'],
    explain: 'Hovering a pillar puts its agent\'s name in the header\'s place, with its model and state as the line has room. Each readout is hidden until the pointer is over its column.',
    willDo: 'Loads the mixed demo and inspects the hologram.',
    run: [demo('mixed')],
    check: [
      { see: 'class="readout" display="none"', in: 'svg' }, { hide: 'class="readout"(?! display="none")', in: 'svg' },
      { see: '\\.pillar:hover \\.readout\\{display:inline\\}', in: 'svg' },
      { see: 'class="nm"[^>]*>DEMO · Run test suite</text><text[^>]*class="ro">sonnet 5\\.5 · failed<', in: 'svg' }, { hide: 'class="ro">[^<]* tok', in: 'svg' },
      { hide: 'pointer-events', in: 'svg' },
    ],
    lookFor: 'Nothing new at rest. Hover a pillar: the header gives way to its name, model and state.',
  },
  {
    id: 'skyline-terminal', title: 'Terminal skyline', needs: 'none', surfaces: ['terminal'],
    explain: 'The terminal has no hologram, so the pane opens with a one-line token skyline instead.',
    willDo: 'Loads the mixed demo and reads the first line of the pane.',
    run: [demo('mixed')],
    check: [{ see: '◈ skyggn DEMO' }, { order: ['demo-banner', 'skyline', 'tools', 'ro-demo-run-audit'] }],
    lookFor: 'Right under the DEMO banner, a row of bars after "◈ skyggn DEMO", one per agent, in the order of the rows below. The finished ones are dim.',
  },

  // ----- row details -----
  {
    id: 'row-details', title: 'Row details', needs: 'none',
    explain: 'Opening a row shows the agent\'s type, steps and state, then its buttons, its last call and its counters.',
    willDo: 'Opens the "Plan the migration" row.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }],
    check: [
      { see: '^ +Plan · background' }, { see: '14 steps' }, { see: '(^ +|· )running$' },
      { order: ['ao-demo-plan', 'l2e-demo-plan', 'av-demo-plan', 'am-demo-plan', 'as-demo-plan', 'ad-demo-plan', 'ao-demo-schema'] },
      { see: '^▸ last {2}Agent {2}Check sche' }, { see: 'context 53k · out 9.1k' }, { see: 'cache hit 94%' },
      { hide: 'trace|tools Read|claude-opus' },
    ],
    lookFor: 'Under the row: a summary, three buttons, the last call, then the counters.',
  },
  {
    id: 'row-trace', title: 'Row: earlier calls', needs: 'none',
    explain: 'The last call folds the calls before it, the token breakdown and the tool mix.',
    willDo: 'Opens the row, then presses last.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'trace', id: 'demo-plan' }],
    check: [
      { see: '^▾ last {2}Agent {2}Check sche' }, { see: '· Read {2}db/schema.sql' }, { see: '· Grep {2}ALTER TABLE' },
      { see: 'in 3.2k · read 410k' }, { see: 'claude-opus-5-5' }, { see: 'tools Read×9 Grep×5' }, { hide: '→|trace' }, { key: 'ad-demo-plan' },
    ],
    lookFor: 'Under "last": the two calls before it, the token breakdown with the model, and the tool mix.',
  },
  {
    id: 'row-words', title: 'Row: what it was asked and said', needs: 'none',
    explain: 'An opened row starts with what the agent was asked, dim, then while it runs the latest words it wrote.',
    willDo: 'Opens the "Plan the migration" row.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }],
    check: [{ see: '^ +asked {2}Plan the' }, { see: '^ +said {2}Two ALTER' }, { hide: '^ +found' }, { see: 'DEMO' }],
    lookFor: 'Under the row: "asked" and the task, dim, then "said" and its latest words.',
  },
  {
    id: 'row-report', title: 'Row: what it found', needs: 'none',
    explain: 'A finished agent\'s row says what it found: the first lines of its report, and a fold for the rest.',
    willDo: 'Opens the "Scan indexes" row.',
    run: [demo('nested'), { do: 'open', id: 'demo-index' }],
    check: [
      { see: '^ +found {2}Three ind' },
      { hide: 'Nothing else needs a rebuild' }, { hide: '^ +said ' }, { key: 'ar-demo-index' }, { see: '^▸ \\d+ more$' },
    ],
    lookFor: 'Under the row: "found" and the first lines of its report, then a fold such as "▸ 2 more".',
  },
  {
    id: 'row-report-more', title: 'Row: the whole report', needs: 'none',
    explain: 'The fold under a report shows the rest of it, and folds it again.',
    willDo: 'Opens the "Scan indexes" row and presses its fold.',
    run: [demo('nested'), { do: 'open', id: 'demo-index' }, { do: 'found', id: 'demo-index' }],
    check: [{ see: '^Nothing else needs a rebuild\\.$' }, { see: '^- docs_body \\(gin\\): rebuilt by step 4, slow on a big table$' }, { see: '^▾ less$' }],
    lookFor: 'All five lines of the report, then "▾ less".',
  },
  {
    id: 'row-long-call', title: 'Row: a call still open', needs: 'none',
    explain: 'While a tool call is open, its line says now and how long it has run, so a stuck call does not pass for work.',
    willDo: 'Opens the "Check schema drift" row.',
    run: [demo('nested'), { do: 'open', id: 'demo-schema' }],
    check: [{ see: '^▸ now {2}Bash {2}pg.* · 2m$' }, { hide: '^▸ last ' }],
    lookFor: '"▸ now  Bash  pg_dump --schema-only · 2m" under the row.',
  },
  {
    id: 'row-failed-words', title: 'Row: a failure\'s last words', needs: 'none',
    explain: 'A failed agent hands back no report, so its row says why, then the last words it wrote.',
    willDo: 'Opens the "Run test suite" row.',
    run: [demo('failed'), { do: 'open', id: 'demo-tests' }],
    check: [{ see: '^ +API error$' }, { see: '^ +said {2}TestMigrate' }, { hide: '^ +found' }],
    lookFor: 'Under the row: "API error" in red, what it was asked, then what it last said.',
  },
  {
    id: 'row-transcript', title: 'Row transcript', needs: 'none',
    explain: 'Transcript jumps into an agent\'s transcript. A demo agent has none, so the pane says nothing was sent.',
    willDo: 'Opens the row and presses transcript.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'transcript', id: 'demo-plan' }],
    check: [{ see: '^DEMO · nothing sent · transcript demo-plan$' }],
    lookFor: 'A "DEMO · nothing sent · transcript demo-plan" line under the DEMO banner.',
  },

  // ----- presses and hover under the pictures, on Desktop -----
  {
    id: 'picture-rail', title: 'Hologram: a rail under the pillars', needs: 'none', surfaces: ['desktop'],
    explain: 'Under the hologram runs a row with a thin line under each pillar, in its color. Hovering a row lights its line and puts a mark under its pillar.',
    willDo: 'Loads the mixed demo and reads the pane.',
    run: [demo('mixed')],
    check: [{ order: ['holo-rail', 'hp-demo-plan', 'hp-demo-wf-4', 'ro-demo-run-audit'] }, { see: '^─+$' }],
    lookFor: 'A dim line under each pillar, in its color.',
  },
  {
    id: 'picture-press', title: 'Hologram: a press under a pillar', needs: 'none', surfaces: ['desktop'],
    explain: 'A press on the line under a pillar opens that agent\'s row, as a press on its name does.',
    willDo: 'Loads the nested demo and presses under Check schema drift\'s pillar.',
    run: [demo('nested'), { do: 'open', id: 'demo-schema', via: 'picture' }],
    check: [{ key: 'l2d-demo-schema' }, { noKey: 'l2d-demo-plan' }],
    lookFor: 'Check schema drift\'s row open, the others closed.',
  },
  {
    id: 'picture-press-fold', title: 'Hologram: a second press folds', needs: 'none', surfaces: ['desktop'],
    explain: 'Pressed again, the line under a pillar folds the row it opened.',
    willDo: 'Loads the nested demo and presses under Plan the migration\'s pillar twice.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan', via: 'picture' }, { do: 'open', id: 'demo-plan', via: 'picture' }],
    check: [{ key: 'hp-demo-plan' }, { noKey: 'l2d-demo-plan' }],
    lookFor: 'Every row closed.',
  },
  {
    id: 'picture-press-workflow', title: 'Hologram: a press opens the workflow too', needs: 'none', surfaces: ['desktop'],
    explain: 'An agent folded inside its workflow is opened where it can be seen: its workflow opens with it.',
    willDo: 'Loads the mixed demo and presses under Audit search\'s pillar.',
    run: [demo('mixed'), { do: 'open', id: 'demo-wf-3', via: 'picture' }],
    check: [{ order: ['ro-demo-run-audit', 'ao-demo-wf-3', 'l2d-demo-wf-3'] }, { noKey: 'l2d-demo-wf-4' }],
    lookFor: 'nightly-audit open, and Audit search open inside it.',
  },
  {
    id: 'band-picture-press', title: 'Band: a press under a bar', needs: 'none', surfaces: ['desktop'], options: { bandPicture: true },
    explain: 'A press on the line under a bar above the prompt opens the pane on that agent, its row open. What needs you is still named in the band.',
    willDo: 'Turns the picture on, loads the mixed demo and presses under Audit search\'s bar.',
    run: [demo('mixed'), { do: 'reveal', id: 'demo-wf-3' }],
    check: [{ key: 'l2d-demo-wf-3' }, { order: ['ro-demo-run-audit', 'ao-demo-wf-3'] }, { see: '^✕ 2 failed$', in: 'band' }],
    lookFor: 'The pane open on Audit search\'s row, inside nightly-audit. The band still names 2 failed, and its open button takes you there.',
  },

  // ----- rows on Desktop -----
  {
    id: 'rows-sections', title: 'Rows: sections', needs: 'none', surfaces: ['desktop'],
    explain: 'Where the pane lists more than one kind of row, each kind has a small heading: workflows, agents, then the finished group and background tasks.',
    willDo: 'Loads the mixed demo and reads the pane.',
    run: [demo('mixed')],
    check: [{ see: '^workflows$' }, { see: '^agents$' }, { order: ['h-workflows', 'ro-demo-run-audit', 'h-agents', 'ao-demo-tests', 'done-toggle'] }],
    lookFor: 'A dim "workflows" over the workflow\'s row, a dim "agents" over the agents, with a little space above each group.',
  },
  {
    id: 'rows-one-section', title: 'Rows: one kind, no heading', needs: 'none', surfaces: ['desktop'],
    explain: 'With only one kind of row, a heading would say nothing.',
    willDo: 'Loads the nested demo and reads the pane.',
    run: [demo('nested')],
    check: [{ key: 'ao-demo-plan' }, { noKey: 'h-agents' }, { noKey: 'h-workflows' }],
    lookFor: 'The three agents\' rows straight under the menus, with no heading.',
  },
  {
    id: 'rows-why-line', title: 'Rows: why, under the name', needs: 'none', surfaces: ['desktop'],
    explain: 'A failed agent says what ended it on a line of its own under its name, so its row lines up with the others.',
    willDo: 'Loads the failed demo and reads the pane.',
    run: [demo('failed')],
    check: [{ see: '^API error$' }, { order: ['ao-demo-tests', 'aw-demo-tests', 'ao-demo-schema'] }],
    lookFor: 'A dim red "API error" under "Run test suite", and the row\'s figures in line with the row below.',
  },
  {
    id: 'rows-plain-count', title: 'Rows: a workflow\'s count in words', needs: 'none', surfaces: ['desktop'],
    explain: 'Where the pane has room, a workflow\'s count is said in words.',
    willDo: 'Loads the workflow demo and reads the pane.',
    run: [demo('workflow')],
    check: [{ see: '^2 of 4 · 1 failed$' }, { hide: '^2/4' }],
    lookFor: '"2 of 4 · 1 failed" after nightly-audit. A narrow pane says "2/4 ✕1".',
  },

  // ----- the tree -----
  {
    id: 'tree-nesting', title: 'Tree: nesting', needs: 'none',
    explain: 'Agents sit under the agent that spawned them, each level a step further in.',
    willDo: 'Loads the nested demo.',
    run: [demo('nested')],
    check: [{ order: ['ao-demo-plan', 'ao-demo-schema', 'ao-demo-index'] }, { see: '^└ ▸ Check schema d' }, { see: '^  └ ▸ Scan indexes' }],
    lookFor: 'Three rows, stepping in with └ at each level.',
  },
  {
    id: 'tree-lineage', title: 'Tree: lineage', needs: 'none',
    explain: 'An open row says who started it and what it spawned, with their tokens included.',
    willDo: 'Opens the middle row of the nested demo.',
    run: [demo('nested'), { do: 'open', id: 'demo-schema' }],
    check: [{ see: 'from Plan the migration' }, { see: 'spawned 1' }, { see: 'with them 155k tok' }],
    lookFor: 'Under the row: from Plan the migration, spawned 1, and their tokens together.',
  },
  {
    id: 'tree-workflow', title: 'Tree: workflow group', needs: 'none',
    explain: 'A workflow folds its agents under one row. They can\'t be stopped or messaged singly, so an open one names its workflow and offers stop all.',
    willDo: 'Opens the workflow row, then one running agent in it.',
    run: [demo('workflow'), { do: 'open', id: 'demo-run-audit' }, { do: 'open', id: 'demo-wf-3' }],
    check: [
      { see: '⟁ nightly' }, { key: 'ao-demo-wf-1' }, { key: 'rs-demo-run-audit' }, { key: 'ad-demo-wf-3' },
      { see: '^in ⟁ nightly-audit$' }, { order: ['ao-demo-wf-3', 'aa-demo-wf-3', 'ad-demo-wf-3'] },
      { noKey: 'as-demo-wf-3' }, { noKey: 'am-demo-wf-3' }, { noKey: 'av-demo-wf-3' },
    ],
    lookFor: 'Four agents under nightly-audit. The open one says "in ⟁ nightly-audit" and offers stop all, with no stop, message or transcript of its own.',
  },

  // ----- failures -----
  {
    id: 'fail-row', title: 'Failure: stays a row', needs: 'none',
    explain: 'A failed agent never folds into "finished". Only agents that are done or stopped fold.',
    willDo: 'Loads the failed demo.',
    run: [demo('failed')],
    check: [{ order: ['ao-demo-tests', 'ao-demo-schema', 'done-toggle'] }, { see: '^▸ finished \\(1\\)$' }, { noKey: 'ao-demo-lint' }],
    lookFor: '"Run test suite" with its ✕ as the first row, and finished (1) at the end.',
  },
  {
    id: 'fail-first', title: 'Failure: comes first', needs: 'none',
    explain: 'Whatever holds a failed agent comes first, ahead of the chosen sort.',
    willDo: 'Loads the mixed demo.',
    run: [demo('mixed')],
    check: [{ order: ['ro-demo-run-audit', 'ao-demo-tests', 'ao-demo-docs', 'ao-demo-plan'] }],
    lookFor: 'The workflow with a failure, then "Run test suite", then the running agents.',
  },
  {
    id: 'fail-workflow', title: 'Failure: under its workflow', needs: 'none',
    explain: 'A folded workflow still shows its failed agents, as rows beneath it.',
    willDo: 'Loads the mixed demo and leaves the workflow folded.',
    run: [demo('mixed')],
    check: [{ order: ['ro-demo-run-audit', 'ao-demo-wf-2', 'ao-demo-tests'] }, { see: '^  ▸ Audit b' }, { noKey: 'ao-demo-wf-1' }],
    lookFor: '"Audit billing" with its ✕, set in under nightly-audit. Its other agents stay folded.',
  },
  {
    id: 'fail-workflow-open', title: 'Failure: once in an open workflow', needs: 'none',
    explain: 'When the workflow is opened, its failed agent is drawn in its tree and nowhere else. It stays first, so it does not move.',
    willDo: 'Opens the workflow row of the mixed demo.',
    run: [demo('mixed'), { do: 'open', id: 'demo-run-audit' }],
    check: [{ noKeyTwice: true }, { order: ['ro-demo-run-audit', 'ao-demo-wf-2', 'ao-demo-wf-1', 'ao-demo-wf-3', 'ao-demo-wf-4', 'ao-demo-tests'] }],
    lookFor: 'Four agents under nightly-audit, with "Audit billing" first and drawn once.',
  },
  {
    id: 'fail-why', title: 'Failure: says why', needs: 'none',
    explain: 'A failed agent says what ended its run, as the first line of its opened row. Opened, the row itself no longer says it.',
    willDo: 'Opens the failed row of the failed demo.',
    run: [demo('failed'), { do: 'open', id: 'demo-tests' }],
    check: [{ see: '^ +API error$' }, { hide: '^API error$' }, { key: 'ad-demo-tests' }],
    lookFor: 'A red "API error" as the first line under "Run test suite", and none beside its name.',
  },
  {
    id: 'reveal-failure', title: 'Open: one failure', needs: 'none',
    explain: 'With one failure not yet seen, /skyggn and the band\'s open button go straight to it.',
    willDo: 'Loads the failed demo and runs /skyggn.',
    run: [demo('failed'), { do: 'reveal' }],
    check: [{ key: 'ad-demo-tests' }, { see: '6 steps' }, { see: '(^ +|· )failed$' }, { noKey: 'ad-demo-schema' }],
    lookFor: '"Run test suite" opened to its details.',
  },
  {
    id: 'reveal-seen', title: 'Open: failures seen', needs: 'none',
    explain: 'Several failures open nothing: they are already the first rows. Once seen they stay in the band as a count, and the band names the quiet agent next.',
    willDo: 'Loads the mixed demo and runs /skyggn.',
    run: [demo('mixed'), { do: 'reveal' }],
    check: [{ see: '^◌ Draft release… quiet 4m$', in: 'band' }, { see: '^2 failed$', in: 'band' }, { hide: '✕', in: 'band' }, { key: 'ao-demo-tests' }, { noKey: 'ad-demo-tests' }, { noKey: 'ad-demo-wf-2' }],
    lookFor: 'Both failed rows still first and still closed. The band counts 2 failed, and names the quiet agent, and its open button takes you there.',
  },
  {
    id: 'reveal-quiet', title: 'Open: a quiet agent', needs: 'none',
    explain: 'With no failure to show, /skyggn opens the agent that has gone quiet.',
    willDo: 'Loads the quiet demo and runs /skyggn.',
    run: [demo('quiet'), { do: 'reveal' }],
    check: [{ key: 'ad-demo-docs' }, { see: '2 steps' }, { see: '(^ +|· )quiet$' }, { noKey: 'ad-demo-schema' }],
    lookFor: '"Draft release notes" opened to its details.',
  },

  // ----- filters -----
  {
    id: 'filter-state', title: 'Filter: state', needs: 'none',
    explain: 'The "show" menu narrows the pane to live, failed or finished agents.',
    willDo: 'Sets show to failed, then opens the workflow row.',
    run: [demo('mixed'), { do: 'filter', field: 'state', value: 'failed' }, { do: 'open', id: 'demo-run-audit' }],
    check: [
      { see: '^2 of 10$' }, { see: '^clear finished$' }, { key: 'ao-demo-tests' }, { key: 'ao-demo-wf-2' }, { noKey: 'ao-demo-plan' }, { see: '^2/4 ✕1$', on: 'terminal' }, { see: '^2 of 4 · 1 failed$', on: 'desktop' },
      { order: ['f-state', 'f-reset', 'done-clear', 'ro-demo-run-audit'] }, { noKey: 'done-toggle' },
    ],
    lookFor: 'Only the two failed agents, under a line with "2 of 10", "show all" and "clear finished". The workflow row still counts 2/4, whole.',
  },
  {
    id: 'filter-model', title: 'Filter: model', needs: 'none',
    explain: 'The "model" menu narrows the pane to one model family. It is drawn from 56 columns, where a row names its family.',
    willDo: 'Sets model to opus.',
    run: [demo('mixed'), { do: 'filter', field: 'model', value: 'opus' }],
    check: [{ see: '^1 of 10$' }, { key: 'ao-demo-plan' }, { noKey: 'ao-demo-tests' }],
    lookFor: 'Only "Plan the migration".',
  },
  {
    id: 'filter-reset', title: 'Filter: show all', needs: 'none',
    explain: 'A filter offers "show all", which puts everything back.',
    willDo: 'Sets a filter, then presses show all.',
    run: [demo('mixed'), { do: 'filter', field: 'state', value: 'failed' }, { do: 'show-all' }],
    check: [{ hide: '^\\d+ of \\d+$' }, { noKey: 'f-reset' }, { key: 'ao-demo-plan' }],
    lookFor: 'The full list again, with no "2 of 10" line.',
  },
  {
    id: 'filter-absent', title: 'Filter: nothing to choose', needs: 'none',
    explain: 'A menu that could change nothing is not drawn. One agent leaves nothing to filter or sort, so there is no row of menus.',
    willDo: 'Loads the silent demo, which has one agent.',
    run: [demo('silent')],
    check: [{ key: 'ao-demo-silent' }, { noKey: 'tools' }, { noKey: 'f-state' }, { noKey: 'f-model' }, { noKey: 'f-sort' }, { noKey: 'f-reset' }],
    lookFor: 'The agent\'s row right under the picture, with no menus between them.',
  },
  {
    id: 'filter-one-family', title: 'Filter: one state, one family', needs: 'none',
    explain: 'The show menu needs two states to tell apart, and the model menu two families. Two finished haiku agents leave only sort.',
    willDo: 'Loads the finished demo: two agents, both done, both haiku.',
    run: [demo('finished')],
    check: [{ key: 'f-sort' }, { noKey: 'f-state' }, { noKey: 'f-model' }],
    lookFor: 'One menu, sort, above the finished group.',
  },

  // ----- sorting -----
  {
    id: 'sort-tokens', title: 'Sort: tokens', needs: 'none',
    explain: 'Sorting by tokens puts the heaviest agent first.',
    willDo: 'Sets sort to tokens on the sorting demo.',
    run: [demo('sorting'), { do: 'filter', field: 'sort', value: 'tokens' }],
    check: [{ order: ['ao-demo-sort-a', 'ao-demo-sort-c', 'ao-demo-sort-b'] }],
    lookFor: 'Zeta, Mid, Alpha.',
  },
  {
    id: 'sort-duration', title: 'Sort: duration', needs: 'none',
    explain: 'Sorting by duration puts the longest-running agent first.',
    willDo: 'Sets sort to duration on the sorting demo.',
    run: [demo('sorting'), { do: 'filter', field: 'sort', value: 'duration' }],
    check: [{ order: ['ao-demo-sort-b', 'ao-demo-sort-a', 'ao-demo-sort-c'] }],
    lookFor: 'Alpha, Zeta, Mid.',
  },
  {
    id: 'sort-name', title: 'Sort: name', needs: 'none',
    explain: 'Sorting by name is alphabetical.',
    willDo: 'Sets sort to name on the sorting demo.',
    run: [demo('sorting'), { do: 'filter', field: 'sort', value: 'name' }],
    check: [{ order: ['ao-demo-sort-b', 'ao-demo-sort-c', 'ao-demo-sort-a'] }],
    lookFor: 'Alpha, Mid, Zeta.',
  },

  // ----- message, stop, stop all, clear (demo side) -----
  {
    id: 'message-demo', title: 'Message (demo)', needs: 'none',
    explain: 'Message writes to a running agent. On a demo agent nothing is sent, and the pane says so.',
    willDo: 'Opens a row, opens the message box, and sends "wrap up".',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'compose', id: 'demo-plan' }, { do: 'send', id: 'demo-plan', text: 'wrap up' }],
    check: [{ see: '^DEMO · nothing sent · message demo-plan$' }, { noKey: 'ai-demo-plan' }],
    lookFor: 'A "DEMO · nothing sent · message demo-plan" line, and nothing delivered.',
  },
  {
    id: 'stop-ask', title: 'Stop asks first', needs: 'none',
    explain: 'A stop takes two presses: the first only asks.',
    willDo: 'Opens a row, presses stop, and leaves the question up.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'ask-stop', id: 'demo-plan' }],
    check: [{ see: 'stop Plan the migration\\?' }, { key: 'ay-demo-plan' }, { key: 'an-demo-plan' }, { hide: 'nothing sent' }],
    lookFor: 'A red question with "yes, stop" and "cancel". The agent still runs.',
  },
  {
    id: 'stop-cancel', title: 'Stop: cancel', needs: 'none',
    explain: 'Cancel takes the question away and changes nothing.',
    willDo: 'Asks to stop, then cancels.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'ask-stop', id: 'demo-plan' }, { do: 'cancel-stop', id: 'demo-plan' }],
    check: [{ noKey: 'ay-demo-plan' }, { hide: 'nothing sent' }, { see: '(^ +|· )running$' }],
    lookFor: 'The question is gone and the agent is still running.',
  },
  {
    id: 'stop-demo', title: 'Stop (demo)', needs: 'none',
    explain: 'On a demo agent, stop never calls TaskStop. The pane says nothing was sent, and marks the card stopped.',
    willDo: 'Asks to stop, then presses yes.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'ask-stop', id: 'demo-plan' }, { do: 'confirm-stop', id: 'demo-plan' }],
    check: [{ see: '^DEMO · nothing sent · stop demo-plan$' }, { see: '(^ +|· )stopped$' }, { see: '^■$' }],
    lookFor: 'A "DEMO · nothing sent · stop demo-plan" line, and the row marked ■.',
  },
  {
    id: 'stop-all-demo', title: 'Stop all (demo)', needs: 'none',
    explain: 'Stop all ends a whole workflow by its task id. On a demo workflow nothing is sent: the pane says so, and marks its live agents stopped.',
    willDo: 'Opens nightly-audit, presses its stop all, then yes.',
    run: [demo('workflow'), { do: 'open', id: 'demo-run-audit' }, { do: 'ask-stop-all', id: 'demo-run-audit' }, { do: 'confirm-stop-all', id: 'demo-run-audit' }],
    check: [{ see: '^DEMO · nothing sent · stop all nightly…$' }, { see: '^4/4 ✕1$', on: 'terminal' }, { see: '^4 of 4 · 1 failed$', on: 'desktop' }, { noKey: 'rs-demo-run-audit' }],
    lookFor: 'A "DEMO · nothing sent · stop all nightly…" line, the run at 4/4, and no stop all button.',
  },
  {
    id: 'stop-all-agent', title: 'Stop all, from an agent', needs: 'none',
    explain: 'Stop all on a workflow agent\'s open row asks the workflow\'s own question, once, under that agent\'s row.',
    willDo: 'Opens the workflow and one running agent in it, then presses stop all on the agent.',
    run: [demo('workflow'), { do: 'open', id: 'demo-run-audit' }, { do: 'open', id: 'demo-wf-3' }, { do: 'ask-stop-all-from', id: 'demo-wf-3' }],
    check: [
      { see: '^stop night' }, { order: ['ro-demo-run-audit', 'ao-demo-wf-3', 'aa-demo-wf-3', 'ac-demo-wf-3', 'ay-demo-wf-3', 'an-demo-wf-3', 'ad-demo-wf-3', 'ao-demo-wf-4'] },
      { noKeyTwice: true }, { noKey: 'rc-demo-run-audit' }, { noKey: 'ry-demo-run-audit' }, { hide: 'nothing sent' }, { see: '^2/4 ✕1$', on: 'terminal' }, { see: '^2 of 4 · 1 failed$', on: 'desktop' },
    ],
    lookFor: 'One red question under "Audit search", right below its stop all, with "yes, stop" and "cancel". Nothing has stopped.',
  },
  {
    id: 'clear-demo', title: 'Clear', needs: 'none',
    explain: 'Clear beside "finished" forgets every agent that has ended, failed ones too, and keeps anything still running.',
    willDo: 'Loads the failed demo and presses clear.',
    run: [demo('failed'), { do: 'clear' }],
    check: [{ noKey: 'done-toggle' }, { noKey: 'done-clear' }, { noKey: 'ao-demo-tests' }, { key: 'ao-demo-schema' }],
    lookFor: 'The finished group and the failed agent are gone. The running agent stays.',
  },
  {
    id: 'clear-filtered', title: 'Clear: under a filter', needs: 'none',
    explain: 'A filter folds nothing, so its line carries the clear, which says what it clears. A workflow still running keeps its agents.',
    willDo: 'Sets show to failed on the mixed demo, then presses clear finished.',
    run: [demo('mixed'), { do: 'filter', field: 'state', value: 'failed' }, { do: 'clear' }],
    check: [{ noKey: 'ao-demo-tests' }, { key: 'ao-demo-wf-2' }, { see: '^1 of 7$' }, { key: 'f-reset' }, { noKey: 'done-clear' }],
    lookFor: '"Run test suite" is gone. "Audit billing" stays, because its workflow still runs, and the line reads "1 of 7" with no clear left.',
  },
  {
    id: 'clear-standing', title: 'Clear: nothing folded', needs: 'none',
    explain: 'An agent that ended under one still at work can\'t fold. With no finished group to sit beside, its clear stands alone and says what it clears.',
    willDo: 'Loads the nested demo, where one finished agent stands under two running ones, and presses clear finished.',
    run: [demo('nested'), { do: 'clear' }],
    check: [{ noKey: 'ao-demo-index' }, { key: 'ao-demo-plan' }, { key: 'ao-demo-schema' }, { noKey: 'done-clear' }, { noKey: 'done-toggle' }],
    lookFor: '"Scan indexes" is gone and the two running agents stay. With nothing left to clear, the clear has gone too.',
  },
  {
    id: 'clear-workflow', title: 'Clear: a finished workflow', needs: 'none',
    explain: 'A workflow that has ended carries a clear of its own, which forgets it and its agents and nothing else.',
    willDo: 'Opens the workflow in the mixed demo, stops it, then presses its clear.',
    run: [demo('mixed'), { do: 'open', id: 'demo-run-audit' }, { do: 'ask-stop-all', id: 'demo-run-audit' }, { do: 'confirm-stop-all', id: 'demo-run-audit' }, { do: 'clear-run', id: 'demo-run-audit' }],
    check: [{ noKey: 'ro-demo-run-audit' }, { noKey: 'ao-demo-wf-2' }, { key: 'ao-demo-tests' }, { key: 'done-toggle' }, { see: '^▸ finished \\(1\\)$' }],
    lookFor: 'nightly-audit and its agents are gone. "Run test suite" and finished (1) stay.',
  },
  {
    id: 'clear-keeps-tasks', title: 'Clear: leaves tasks', needs: 'none',
    explain: 'Clear beside "finished" forgets agents only. Tasks that have ended stay until their own clear.',
    willDo: 'Stops the agent in the background demo, then presses clear beside finished.',
    run: [demo('background'), { do: 'open', id: 'demo-schema' }, { do: 'ask-stop', id: 'demo-schema' }, { do: 'confirm-stop', id: 'demo-schema' }, { do: 'clear' }],
    check: [{ noKey: 'done-toggle' }, { noKey: 'done-clear' }, { see: '^background tasks \\(4\\)$' }, { key: 't-demo-task-e2e' }, { key: 'tasks-done-toggle' }, { key: 'tasks-clear' }],
    lookFor: 'The stopped agent is gone, and all four tasks are still counted, the one that finished under its own finished (1).',
  },
  {
    id: 'band-clear', title: 'Band: clear', needs: 'none',
    explain: 'Once something has finished, the band offers clear beside its open button. It forgets every finished agent and ended task, as /skyggn-clear does, and keeps what still runs.',
    willDo: 'Loads the failed demo and presses clear in the band.',
    run: [demo('failed'), { do: 'clear-all' }],
    check: [{ noKey: 'ao-demo-tests' }, { noKey: 'done-toggle' }, { key: 'ao-demo-schema' }, { see: '^undo$', in: 'band' }, { hide: '^clear$', in: 'band' }],
    lookFor: 'The failed and the finished agent are gone, "Check schema drift" stays, and the band\'s clear now reads undo.',
  },
  {
    id: 'band-undo', title: 'Band: undo a clear', needs: 'none',
    explain: 'For 30 seconds after a clear, the band\'s clear reads undo, and a press puts back what it forgot.',
    willDo: 'Loads the failed demo, presses clear in the band, then undo there.',
    run: [demo('failed'), { do: 'clear-all' }, { do: 'undo-clear', via: 'band' }],
    check: [{ key: 'ao-demo-tests' }, { see: '^▸ finished \\(1\\)$' }, { see: '^clear$', in: 'band' }, { hide: '^undo$', in: 'band' }, { noKey: 'undo-clear' }],
    lookFor: '"Run test suite" and finished (1) are back, and the band reads clear again.',
  },
  {
    id: 'clear-undo-line', title: 'Clear: the undo line', needs: 'none',
    explain: 'After a clear, one line where the finished group stood says how much it forgot, with undo, for 30 seconds.',
    willDo: 'Loads the failed demo and presses clear beside finished.',
    run: [demo('failed'), { do: 'clear' }],
    check: [{ see: '^cleared 2$' }, { key: 'undo-clear' }, { order: ['ao-demo-schema', 'undo-line'] }, { see: '^undo$', in: 'band' }],
    lookFor: '"cleared 2 · undo" under "Check schema drift", its undo in brackets in the terminal, and the band\'s clear reads undo too.',
  },
  {
    id: 'clear-undo', title: 'Clear: undo', needs: 'none',
    explain: 'Undo puts back what the last clear forgot, rows and all, and the line goes.',
    willDo: 'Loads the failed demo, presses clear beside finished, then undo.',
    run: [demo('failed'), { do: 'clear' }, { do: 'undo-clear' }],
    check: [{ key: 'ao-demo-tests' }, { key: 'done-toggle' }, { see: '^▸ finished \\(1\\)$' }, { noKey: 'undo-clear' }, { hide: '^cleared' }],
    lookFor: '"Run test suite" and finished (1) are back, and the undo line is gone.',
  },

  // ----- background tasks -----
  {
    id: 'tasks-band', title: 'Background tasks: band', needs: 'none',
    explain: 'Background shells and monitors count in the band, and a failed one is called out.',
    willDo: 'Loads the background demo and reads the band.',
    run: [demo('background')],
    check: [{ see: '^2 tasks$', in: 'band' }, { see: '^✕ 1 task failed$', in: 'band' }],
    lookFor: '2 tasks in the band, and "✕ 1 task failed" in red before its open button.',
  },
  {
    id: 'tasks-pane', title: 'Background tasks: pane', needs: 'none',
    explain: 'The pane lists each background task with its state, kind and running time.',
    willDo: 'Loads the background demo and reads the pane.',
    run: [demo('background')],
    check: [{ see: '^background tasks' }, { see: '^npm run dev$' }, { see: '^monitor$' }, { key: 'ts-demo-task-dev' }, { noKey: 'ts-demo-task-e2e' }],
    lookFor: 'Three rows and a finished (1) line. Only the two running ones offer stop.',
  },
  {
    id: 'tasks-fold', title: 'Background tasks: finished fold', needs: 'none',
    explain: 'Ended tasks fold under one line, as finished agents do. Running and failed tasks stay rows; a press opens the line.',
    willDo: 'Loads the background demo, then opens the tasks\' finished line.',
    run: [demo('background'), { do: 'open', id: TASKS_DONE }],
    check: [{ see: '^background tasks \\(4\\)$' }, { see: '^▾ finished \\(1\\)$' }, { order: ['t-demo-task-dev', 't-demo-task-e2e', 't-demo-task-logs', 'tasks-done-toggle', 't-demo-task-build'] }, { key: 'tasks-clear' }],
    lookFor: 'Under "background tasks (4)": the running tasks and the failed one, then "▾ finished (1)" with clear, and under it "go build ./...".',
  },
  {
    id: 'tasks-hologram', title: 'Background tasks: hologram', needs: 'none', surfaces: ['desktop'],
    explain: 'Tasks are not agents, so they sit as small chips along the bottom edge, not as pillars.',
    willDo: 'Loads the background demo and inspects the hologram.',
    run: [demo('background')],
    check: [{ see: 'class="task"', in: 'svg' }, { see: '2 tasks running', in: 'svg' }, { see: 'DEMO · npm run test:e2e · shell · .* · failed', in: 'svg' }],
    lookFor: 'Four small chips at the bottom left, one of them red.',
  },
  {
    id: 'tasks-filter', title: 'Background tasks: filter', needs: 'none',
    explain: 'The show menu narrows background tasks along with agents.',
    willDo: 'Sets show to failed.',
    run: [demo('background'), { do: 'filter', field: 'state', value: 'failed' }],
    check: [{ see: '^npm run test:e2e$' }, { hide: '^npm run dev$' }],
    lookFor: 'Only the failed task is left.',
  },
  {
    id: 'tasks-stop-demo', title: 'Background tasks: stop (demo)', needs: 'none',
    explain: 'On a demo task, stop never calls TaskStop. The pane says nothing was sent, and marks the task stopped.',
    willDo: 'Presses stop on npm run dev, then yes, then opens the tasks\' finished line.',
    run: [demo('background'), { do: 'ask-stop-task', id: 'demo-task-dev' }, { do: 'confirm-stop-task', id: 'demo-task-dev' }, { do: 'open', id: TASKS_DONE }],
    check: [{ see: '^DEMO · nothing sent · stop npm run dev$' }, { see: '^■$' }, { noKey: 'ts-demo-task-dev' }],
    lookFor: 'A "DEMO · nothing sent · stop npm run dev" line, and under the tasks\' finished line, opened, the row marked ■.',
  },
  {
    id: 'tasks-clear', title: 'Background tasks: clear', needs: 'none',
    explain: 'Clear beside the tasks\' "finished" forgets the tasks that have ended, and leaves agents alone.',
    willDo: 'Stops the agent in the background demo, then presses clear beside the tasks\' finished line.',
    run: [demo('background'), { do: 'open', id: 'demo-schema' }, { do: 'ask-stop', id: 'demo-schema' }, { do: 'confirm-stop', id: 'demo-schema' }, { do: 'clear-tasks' }],
    check: [{ see: '^background tasks \\(2\\)$' }, { hide: '^go build|^npm run test' }, { see: '^npm run dev$' }, { noKey: 'tasks-clear' }, { key: 'done-toggle' }, { see: '^▸ finished \\(1\\)$' }],
    lookFor: 'The two running tasks are left, and the stopped agent is still under finished (1).',
  },

  // ----- settings -----
  {
    id: 'settings-quiet-default', title: 'Settings: quiet limit, default', needs: 'none',
    explain: 'An agent silent for two minutes is not quiet under the default limit of three.',
    willDo: 'Loads the silent demo under the default limit.',
    run: [demo('silent')],
    check: [{ hide: 'quiet', in: 'band' }, { see: '^1 agent live$', in: 'band' }, { see: '^open$', in: 'band' }],
    lookFor: 'The band names nothing before its open button: the agent is not flagged quiet.',
  },
  {
    id: 'settings-quiet-short', title: 'Settings: quiet limit, one minute', needs: 'none', options: { quietMinutes: 1 },
    explain: 'With quietMinutes at 1, the same agent is flagged quiet.',
    willDo: 'Loads the silent demo with the quiet limit at one minute. In the walkthrough this applies to the demo only.',
    run: [demo('silent')],
    check: [{ see: '^◌ Slow thinker quiet 2m$', in: 'band' }],
    lookFor: 'The band names the agent quiet for 2m, and its open button takes you there.',
  },
  {
    id: 'settings-hide-default', title: 'Settings: band hides', needs: 'none',
    explain: 'The band\'s figures leave once everything has been over for hideAfterMinutes, ten by default.',
    willDo: 'Loads a demo where everything ended twenty minutes ago.',
    run: [demo('finished')],
    check: [{ noBand: true }, { see: '^DEMO · fake agents$' }],
    lookFor: 'Above the prompt only ◈ skyggn and its open button (nothing, with the open button off). The pane still says DEMO.',
  },
  {
    id: 'settings-hide-long', title: 'Settings: band stays', needs: 'none', options: { hideAfterMinutes: 30 },
    explain: 'With hideAfterMinutes at 30, the band is still up twenty minutes on.',
    willDo: 'Loads the same demo with the hide time at thirty minutes. In the walkthrough this applies to the demo only.',
    run: [demo('finished')],
    check: [{ see: '^2 done$', in: 'band' }, { hide: 'live', in: 'band' }],
    lookFor: 'The band shows 2 done, and says nothing of live agents.',
  },

  // ----- demo safety -----
  {
    id: 'demo-labeled', title: 'Demo: labeled', needs: 'none',
    explain: 'Fake agents must never pass for real ones, so the band, the pane and the hologram all say DEMO.',
    willDo: 'Loads the mixed demo and reads the labels.',
    run: [demo('mixed')],
    check: [{ see: 'DEMO' }, { see: 'DEMO', in: 'band' }, { see: '^DEMO · fake agents$' }, { order: ['demo-banner', 'demo-off', 'ro-demo-run-audit'] }, { hide: '^Shows:' }],
    lookFor: 'DEMO in the band, and "DEMO · fake agents" with an end demo button as the top row of the pane.',
  },
  {
    id: 'demo-off', title: 'Demo: off', needs: 'none',
    explain: 'Turning the demo off leaves nothing behind: real counts are as they were.',
    willDo: 'Loads the mixed demo, then turns it off.',
    run: [demo('mixed'), { do: 'demo-off' }],
    check: [{ hide: 'DEMO' }, { key: 'empty-demo' }, { noBand: true }],
    lookFor: 'The pane back to its empty state, with no DEMO anywhere. Above the prompt only ◈ skyggn and its open button (nothing, with the open button off).',
  },

  {
    id: 'demo-pick', title: 'Demo: pick one', needs: 'none',
    explain: 'The foot of the pane always has a demo menu, so a demo is one click away and no command is needed.',
    willDo: 'Picks "a failure" from the menu.',
    run: [{ do: 'pick-demo', scenario: 'failed' }],
    check: [{ see: '^DEMO · fake agents$' }, { key: 'ao-demo-tests' }, { noKey: 'ao-demo-plan' }, { order: ['ao-demo-schema', 'foot', 'demo-pick', 'demo-next'] }],
    lookFor: 'The failed demo, with DEMO on top. The demo menu is in the foot, under the rows, and reads "a failure".',
  },
  {
    id: 'demo-pick-off', title: 'Demo: pick off', needs: 'none',
    explain: 'Picking off in the same menu ends the demo.',
    willDo: 'Picks a demo, then picks off.',
    run: [{ do: 'pick-demo', scenario: 'mixed' }, { do: 'pick-demo', scenario: 'off' }],
    check: [{ hide: 'DEMO' }, { key: 'empty-demo' }, { order: ['foot', 'demo-pick'] }, { noKey: 'demo-next' }],
    lookFor: 'The empty pane, with the demo menu in its foot back on off.',
  },
  {
    id: 'demo-next', title: 'Demo: next demo', needs: 'none',
    explain: 'Next demo steps through the menu\'s demos in turn, and comes back round to the first.',
    willDo: 'Starts at the mixed demo and presses next demo once.',
    run: [demo('mixed'), { do: 'next-demo' }],
    check: [{ key: 'ao-demo-tests' }, { noKey: 'ao-demo-plan' }, { noKey: 'ro-demo-run-audit' }, { key: 'demo-next' }],
    lookFor: 'The pane moves on to the failed demo: the workflow is gone, and the menu reads "a failure".',
  },
  {
    id: 'demo-next-fixture', title: 'Demo: next demo, from a fixture', needs: 'none',
    explain: 'A demo the menu does not list is a fixture for these steps. Next demo leaves it for the first demo, and never lands on one.',
    willDo: 'Loads the sorting fixture by command and presses next demo.',
    run: [demo('sorting'), { do: 'next-demo' }],
    check: [{ key: 'ro-demo-run-audit' }, { noKey: 'ao-demo-sort-a' }, { key: 'demo-next' }],
    lookFor: 'The pane moves on to the first demo, "everything": the workflow row is there.',
  },

  // ----- the way in -----
  {
    id: 'empty-doors', title: 'Empty pane: two ways in', needs: 'none',
    explain: 'With no agent, no task and no demo, the pane offers a demo and the tour. The demo is the main one.',
    willDo: 'Turns any demo off and reads the pane.',
    run: [{ do: 'demo-off' }],
    check: [{ order: ['empty', 'empty-demo', 'empty-tour', 'foot'] }, { noKey: 'foot-tour' }, { noKey: 'legend-toggle' }, { hide: 'appear here' }],
    lookFor: 'One row: a "see a demo" button, then "take the tour". No tour in the foot, and no legend.',
  },
  {
    id: 'empty-terminal', title: 'Empty pane: says so', needs: 'none', surfaces: ['terminal'],
    explain: 'The terminal has no hologram to say there are no agents, so the pane says it, in three words.',
    willDo: 'Turns any demo off and reads the pane.',
    run: [{ do: 'demo-off' }],
    check: [{ see: '^No agents yet\\.$' }, { order: ['skyline', 'empty'] }],
    lookFor: '"No agents yet." under the bars, above the two buttons.',
  },
  {
    id: 'empty-desktop', title: 'Empty pane: said once', needs: 'none', surfaces: ['desktop'],
    explain: 'On Desktop the hologram already says there are no agents, so the pane does not say it again.',
    willDo: 'Turns any demo off and reads the pane.',
    run: [{ do: 'demo-off' }],
    check: [{ hide: 'No agents yet' }, { key: 'empty-demo' }],
    lookFor: 'The two buttons right under the hologram, with no sentence between.',
  },
  {
    id: 'empty-demo', title: 'Empty pane: see a demo', needs: 'none',
    explain: 'See a demo fills the pane with the "everything" demo. No command is typed and no model is called.',
    willDo: 'Presses see a demo on the empty pane.',
    run: [{ do: 'see-demo' }],
    check: [{ see: '^DEMO · fake agents$' }, { key: 'ro-demo-run-audit' }, { key: 'demo-next' }, { noKey: 'empty' }, { noKey: 'empty-demo' }, { noKey: 'empty-tour' }],
    lookFor: 'The mixed demo under its DEMO banner. The two buttons are gone.',
  },
  {
    id: 'foot-tour', title: 'Foot: tour', needs: 'none',
    explain: 'Once there is anything to list, the tour stays one press away, as a button in the foot: in brackets in the terminal, dim elsewhere.',
    willDo: 'Loads the mixed demo and reads the foot.',
    run: [demo('mixed')],
    check: [{ order: ['foot', 'legend-toggle', 'foot-tour', 'demo-pick'] }, { see: '^tour$' }, { noKey: 'empty' }],
    lookFor: 'A "tour" in the foot, before the demo menu: "[ tour ]" in the terminal, dim elsewhere.',
  },

  {
    id: 'legend', title: 'Legend', needs: 'none',
    explain: 'The pane can explain its own marks, so nobody has to remember them.',
    willDo: 'Opens the legend.',
    run: [demo('mixed'), { do: 'open', id: LEGEND }],
    check: [
      { see: '^● running$' }, { see: '^◌ quiet' }, { see: '^✓ done$' }, { see: '^✕ failed$' }, { see: '^■ stopped$' }, { see: '^□ ended, outcome unknown$' },
      { see: '^⟁ a workflow$' }, { see: '^└ started by the agent it sits under$' },
      { see: '^2/4 ✕1  2 of 4 ended, 1 failed$' }, { see: '^140k 7m  tokens, time$' }, { see: '^▁▄█ tokens$|^Height is tokens' }, { order: ['foot', 'legend-toggle'] },
      { key: 'leg-done-failed-stopped' },
    ],
    lookFor: 'A short list of what each mark means, the workflow\'s ⟁ and the tree\'s └ among them, with done, failed and stopped on one row. Then what a row\'s bare figures are.',
  },
  {
    id: 'legend-terminal', title: 'Legend: no hologram here', needs: 'none', surfaces: ['terminal'],
    explain: 'The terminal draws bars, not a hologram, so its legend explains the bars and says nothing of a hologram.',
    willDo: 'Opens the legend.',
    run: [demo('mixed'), { do: 'open', id: LEGEND }],
    check: [{ hide: '[Hh]ologram|bracket|[Rr]ings|sparks|[Cc]hips|pillar|[Ff]loor flows|[Dd]ashed lines' }, { see: '^▁▄█ tokens$' }, { key: 'leg-key' }],
    lookFor: 'No line about a hologram, a bracket, the floor, its rings, dashed lines or chips. The last lines explain the bars: model, quiet, failed and ended, each after a sample in its color.',
  },
  {
    id: 'legend-desktop', title: 'Legend: the hologram', needs: 'none', surfaces: ['desktop'],
    explain: 'On Desktop the legend ends with what the hologram shows: what moves, what a dashed line is, who is named, and what +N stands for.',
    willDo: 'Opens the legend.',
    run: [demo('mixed'), { do: 'open', id: LEGEND }],
    check: [
      { see: '^The floor flows and rings spread while an agent is at work\\. Still means none is\\.$' },
      { see: '^Dashed lines: a front-row pillar that reaches one has used that many tokens\\.$' },
      { see: '^Height is tokens, color is model, red is a failure, and hollow is finished\\.$' },
      { see: '^Failed and quiet agents are named where there is room\\. \\+N stands for what is left out\\.$' },
      { hide: '^▁▄█|[Ss]parks|[Pp]ulse' },
    ],
    lookFor: 'Six lines about the hologram end the legend: what a pillar\'s height and color say, what stands further back, the brackets and chips, the floor that flows while an agent works, the dashed lines, and who is named. None is about bars.',
  },

  // ----- human eyes -----
  {
    id: 'eyes-hologram-motion', title: 'Hologram: motion', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'Whether animation runs smoothly can only be seen on a real Desktop surface. The tests see the markup that asks for it, not the motion.',
    explain: 'While an agent works, the floor\'s lines flow toward you and rings spread from its middle. A demo stands still, so no pillar grows here.',
    willDo: 'Loads the mixed demo in the pane.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'The floor flows and the rings spread without jumping. Nothing blinks for 30 seconds: not at rest, not on a scroll, not as the clock ticks.',
  },
  {
    id: 'eyes-hologram-hover', title: 'Hologram: hover', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'Hover is drawn by the Desktop app, which the test kit does not paint.',
    explain: 'Hovering a pillar shows that agent\'s details. A hollow one has finished.',
    willDo: 'Loads the mixed demo in the pane.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'Hover the first red pillar: its column lights up, and the header reads "DEMO · Run test suite" and "sonnet 5.5 · failed". The bracket has a tip too.',
  },
  {
    id: 'eyes-band-picture', title: 'Band: the picture\'s size', needs: 'human-eyes', surfaces: ['desktop'], options: { bandPicture: true },
    why: 'How big the band draws the picture is up to the Desktop app, which the test kit does not paint.',
    explain: 'The strip above the band\'s row fits the band\'s width, keeps its shape, and sits tight on the line under it.',
    willDo: 'Turns the picture on for the demo and loads the mixed demo.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'Ten bars in a strip about as wide as the band, about eleven times as wide as it is tall, with no blank space above it or between it, the line of presses and the row. A red bar\'s mark sits on its top. Widen the window: it stops growing taller.',
  },
  {
    id: 'eyes-rows-columns', title: 'Rows: columns line up', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'The tests see each column\'s width in cells, not how Desktop draws its words in them.',
    explain: 'The rows stand in columns: mark, name, model, tokens, time, then stop all or clear. A failed agent\'s reason sits under its name.',
    willDo: 'Loads the mixed demo.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'Names start at one edge, none is cut short with room after it, and the models, tokens and times each read straight down. "context full" and "API error" sit in dim red under their names. Done rows are dimmer.',
  },
  {
    id: 'eyes-hover-press', title: 'Hover and press under the pictures', needs: 'human-eyes', surfaces: ['desktop'], options: { bandPicture: true },
    why: 'Hover and presses are drawn by the Desktop app, which the test kit does not paint. The tests see the groups and where the marks are placed, not where they land on screen.',
    explain: 'Hovering a row shades it and puts a mark under its pillar and under its bar above the prompt. A press under a pillar opens its row.',
    willDo: 'Turns the picture on for the demo and loads the mixed demo.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'Hover Plan the migration\'s row: it shades, its words still read clearly, and a ▲ shows under its pillar and under its bar. Hover nightly-audit\'s row: a ▲ under each of its four. Press the line under a pillar: its row opens; again: it folds.',
  },
  {
    id: 'eyes-hover-holds', title: 'Hover holds while an agent runs', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'Only Desktop paints a tip and a hover, and only a real agent moves the clock: a demo\'s stands still, so nothing in it is drawn again.',
    explain: 'While an agent runs, the pane and the band are drawn again at once on an event, and otherwise every few seconds. A redraw must not take away a tip or a lit row.',
    willDo: 'Turns any demo off, so the pane shows your own agents.',
    run: [{ do: 'demo-off' }],
    byHand: 'Ask for one Haiku background agent that runs "sleep 60", and keep the pane open.',
    check: [],
    lookFor: 'With an agent of yours running, rest the pointer on its pillar until its tip shows, and hold it there 10 seconds: the tip stays. Then rest it on the agent\'s row for 10 seconds: the row stays shaded.',
  },
  {
    id: 'eyes-scroll-after-press', title: 'Pane: scroll after a press', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'Scrolling and the focus a press leaves behind are the Desktop app\'s own. The tests see that a pressed button keeps its place and key, not how the app scrolls around it.',
    explain: 'A press leaves the focus on the button pressed. The pane must still scroll both ways with the wheel.',
    willDo: 'Loads the mixed demo and opens the workflow, so the pane has more than fits.',
    run: [demo('mixed'), { do: 'open', id: 'demo-run-audit' }],
    check: [],
    lookFor: 'Make the pane short enough to scroll. Scroll down, press a row near the bottom to open it and again to fold it, then, without clicking anywhere else, scroll up to the top and down again with the wheel. It should move all the way both ways.',
  },
  {
    id: 'eyes-band-clear', title: 'Band: clear and undo', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'Only Desktop paints the band\'s buttons and a toast, and decides where its keyboard goes after a press.',
    explain: 'The band ends with a dim clear beside its open button. A press forgets what has finished, and for 30 seconds the clear reads undo.',
    willDo: 'Loads the failed demo. Then press clear in the band, and then undo.',
    run: [demo('failed')],
    check: [],
    lookFor: 'A dim clear after the band\'s open button. Pressed, the failed and finished agents go and it reads undo, not dim. Undo brings them back, with a "restored 2" toast.',
  },
  {
    id: 'eyes-open-button-idle', title: 'Band: the open button with nothing at work', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app draws the row above the prompt and opens its pane where the person sees it.',
    explain: 'With nothing at work the band is down to ◈ skyggn and its open button, unless the open button is off in the look fold or in /config.',
    willDo: 'Turns any demo off.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'With no agent at work, the row above the prompt reads ◈ skyggn and an open button. Press open: the pane opens with its look fold open.',
  },

  // ----- the backdrop, by eye: each asks the person to pick in the look fold (its idea, places, copies and colors), and no run presses there -----
  {
    id: 'eyes-backdrop-soft', title: 'Backdrop: soft behind the text', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app paints the backdrop under the words. The tests read the drawing, not how the words read over it.',
    explain: 'Each idea draws behind the conversation, soft wherever it lands, and off gives the app its own look back. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Open ▸ look and pick each idea in backdrop, in dark mode, then in light: the words read clearly, and nothing behind them has a hard edge. Then pick off: the app looks as it did before.',
  },
  {
    id: 'eyes-backdrop-colors', title: 'Backdrop: colors', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app paints the backdrop in a palette or in hues you pick. The tests read which colors the drawing is handed, not how they look behind the words.',
    explain: 'backdrop colors draws an idea in its own colors, as pane (the pane\'s colors), in a palette by name, or custom: a context color and a week color, each picked from a row of dots. A palette is taken at the stronger of its colors and the idea\'s own. Each draws its dark half in dark mode and its light half in light mode. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Open ▸ look and pick aurora in backdrop, then press backdrop colors to lit, in dark mode, then in light: aurora is drawn in lit\'s hues and the words still read. Then press backdrop colors to custom and press a dot in context color and one in week color: the two readings take those hues; a dot the other row holds swaps them. Then press backdrop colors to as pane and pick another of pane colors: it follows. Press backdrop colors back to its own: the idea\'s own colors come back. Then set pane colors back to the one you had.',
  },
  {
    id: 'eyes-backdrop-places', title: 'Backdrop: where the labels stand', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Where a label lands beside the words depends on the window, the sidebar and the app\'s own layout, which the test kit does not paint.',
    explain: 'The labels stand in the picture, by the prompt, at the top, or top and prompt. At the pointer they come to a pointer that rests beside the words, which a later check looks at. With the pane open, the shared places can come near the words. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'With an idea picked and the pane open, pick each place in labels. With an agent of yours running so the band shows, pick by the prompt and turn prompt picture on and off: either way no label lands on skyggn\'s panel or the prompt box, and the words still read. Then open the sidebar too, in a mid-width window: the words still read.',
  },
  {
    id: 'eyes-backdrop-extras', title: 'Backdrop: extra labels', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app paints the backdrop, and where its labels land beside the words depends on the window. The tests read the words a drawing writes, not how they read behind the conversation.',
    explain: 'extra labels writes more beside the figures where the labels stand: when your usage resets, the 5h window, the context in tokens, its largest parts and where it compacts. The row lists all five words, reset among them, each with its box: a word drawn where the labels stand can be pressed; a word in italics is not drawn there, and the dim line under the row says why. Each idea writes some of them in its own picture, and at the top every one the session tells. With usage off no word can be pressed, and the line says so. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Open ▸ look and pick aurora in backdrop, then labels at the top, and press tokens and breakdown in extra labels: their boxes tick, they stand under the context\'s figure at the top, and the words still read. Then pick in the picture in labels: all five words stay in the row with their boxes; tokens and breakdown stay ticked and turn dim and italic like 5h and compact, since a word in italics is not drawn where the labels stand; reset alone can be pressed while the session reports your week\'s next reset time; and the dim line under the row names each word in italics, with labels at the top or what it needs. Pick at the top again and press tokens and breakdown to turn them off.',
  },
  {
    id: 'eyes-backdrop-wide', title: 'Backdrop: aurora in a wide window', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Which copies fit is decided by the window\'s width in the app, and only a person drags the window.',
    explain: 'aurora draws its middle copies only in a window about 2200 CSS px wide or more. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Pick aurora with text copies 3, then drag the window from narrow to its widest and back: the middle copies show only once it is about 2200 CSS px wide, and nothing else jumps as they come and go. On a screen narrower than about 2200 CSS px, press Skip.',
  },
  {
    id: 'eyes-backdrop-motion', title: 'Backdrop: motion', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Motion, a stutter and the system\'s reduce motion are the app\'s to paint. The tests see the rule that asks for stillness, not the motion.',
    explain: 'The backdrop rests while nothing is at work. Its own layer moves while Claude or an agent works and near the pointer, and shows a steady light, or in blek a still band of its ink, while Claude waits for your answer to a question. movement sets how much it moves by itself, and keep moving lets a little go on between turns. With the layer off, the picture stands alone. Where the system asks for less motion, nothing moves. Needs Claude Code 2.1.330 or later, and usage on.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'With labels anywhere but at the pointer, pick aurora, then off in the layer menu: it moves gently by itself and does not answer the pointer. Type a line and scroll the conversation: nothing stutters. Pick its own again. Then pick rivers and turn keep moving on: with the pointer away, a little movement goes on in its water. Pick 0 in movement: within about ten seconds it is still. Set movement back to auto and keep moving to off. Turn on reduce motion in the system\'s settings: each idea in the backdrop menu stands still. Turn it off again. How the backdrop moves while Claude works, and what stands while Claude waits for your answer, are for the next turn you send.',
  },
  {
    id: 'eyes-backdrop-pointer', title: 'Backdrop: under the pointer', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app plays a layer and tells it where the pointer is. The tests read what a layer is told, not how it answers.',
    explain: 'With its own in the layer menu, each idea answers the pointer in its own way and then comes to rest. Nothing answers where the system asks for less motion. Needs Claude Code 2.1.330 or later, and usage on.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'With labels anywhere but at the pointer and its own in the layer menu, pick rivers and move the pointer through its water: the water answers, and about ten seconds after the pointer has left it is still. Pick aurora and move the pointer along its upper edge, beside the words: the folds open and close again. Pick plumb and move the pointer past a bob that has no figure: it swings, and within about ten seconds of the pointer leaving it hangs still. Pick eitr and move the pointer along its drips and through its pool: the drips lean away, and the pointer draws a wake in the pool. Pick frost and move the pointer along the edge of the ice at the left: the rime melts where it went, and grows back. Pick fimbul and move the pointer through the snow at the window\'s foot, beside the words: it leaves a furrow, which closes again. Pick blek, in a window at least 1,600 pixels wide, and move the pointer through the ink at the left, beside the words: its lines fold and come back, and in the clear water under it nothing moves.',
  },
  {
    id: 'eyes-backdrop-figures', title: 'Backdrop: the figures at the pointer', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app plays the layer that brings the figures, and where there is room for them beside the words depends on the window.',
    explain: 'With labels at the pointer the picture carries no figure. Both percents come up beside a pointer that rests on bare ground beside the words, and go when it moves on. Over fimbul, snow that gathers in the layer menu brings them too, wherever the labels stand. Needs Claude Code 2.1.330 or later, and usage on.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Pick rivers and at the pointer in labels, and rest the pointer on bare ground, in a window wide enough that bare ground shows beside the words: both percents come up next to it. If none comes, make the window wider. Pick slow in figures come, wait half a minute and rest the pointer there again: they take longer. Set figures come back to normal. Pick frost, and rest the pointer on the ice at the left, beside the words: the rime melts and both percents come up. Pick in the picture again in labels. Then pick fimbul, and snow that gathers in the layer menu, and rest the pointer on bare ground beside the words: both percents come up there too. Pick its own again in the layer menu.',
  },
  {
    id: 'eyes-backdrop-small', title: 'Backdrop: snowfall, a ring and a breath', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app plays a layer and hands it a press. The tests read which layer is drawn and what it is told, not how it looks.',
    explain: 'Over some ideas the layer menu offers more layers, each in place of the idea\'s own movement: snowfall, a ring at a press and a breath while Claude works. A ring answers a press on the backdrop, and the other two show that Claude works. Needs Claude Code 2.1.330 or later, and usage on.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'With labels anywhere but at the pointer, pick rivers and a ring at a press in the layer menu, and press on bare ground, in a window wide enough that bare ground shows beside the words: a ring runs out from the press and is gone within a second. Pick snowfall there and turn keep moving on: watch for a few seconds, and flakes fall. Turn it off: within about ten seconds none is left. Pick its own again. How a breath while Claude works in the layer menu looks, over aurora or eitr, is for the next turn you send.',
  },
  {
    id: 'eyes-backdrop-kept', title: 'Backdrop: a pick is kept', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app reloads the mod and restarts. The tests fake the store, not the app.',
    explain: 'A pick in the look fold is the thread\'s: it stays through /reload-plugins and through the app\'s restart. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Pick an idea and run /reload-plugins: it is still drawn. The app\'s restart is checked after the walkthrough, since a restart ends it: pick an idea, quit the app, open the thread again, and it is still drawn.',
  },
  {
    id: 'eyes-backdrop-default', title: 'Backdrop: the default in /config', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app starts a new thread with your options and draws it. The tests set the option and fake the theme.',
    explain: 'The backdrop option in /config is what a thread with no press of its own starts with, unless a default was made in the look fold. A press in the fold wins there, off too. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Set backdrop to an idea in /config and start a new thread: the idea is drawn. Press off in its fold and run /reload-plugins: it stays off. Set the option back to off after. When done, pick off in this thread too.',
  },
  {
    id: 'eyes-backdrop-make-default', title: 'Backdrop: make default', needs: 'human-eyes', surfaces: ['desktop'], lookFold: true,
    why: 'Only the app starts a new thread and draws it. The tests fake the store and the theme.',
    explain: 'make default in the look fold makes the fold\'s rows, as this thread shows them, what new threads start with. forget default takes that off. Needs Claude Code 2.1.330 or later.',
    willDo: 'Turns any demo off, so the backdrop draws your own figures.',
    run: [{ do: 'demo-off' }],
    check: [],
    lookFor: 'Pick an idea and press make default: it goes, and forget default stands in its place. Start a new thread: the idea and the fold\'s other rows are as you left them. Back here, press forget default, then pick off.',
  },

  // ----- human eyes, the rest: the last check on Desktop sets up a demo, which the tour's test of the last card reads -----
  {
    id: 'eyes-colors', title: 'Colors read well', needs: 'human-eyes',
    why: 'The tests see color values, not whether they read well on your theme.',
    explain: 'State and model colors must stay readable on your theme.',
    willDo: 'Loads the mixed demo and opens the workflow row.',
    run: [demo('mixed'), { do: 'open', id: 'demo-run-audit' }],
    check: [],
    lookFor: 'Every row is readable, and failed, quiet and done are easy to tell apart.',
  },
  {
    id: 'eyes-off', title: 'Off in this thread, and on again', needs: 'human-eyes', lookFold: true,
    why: 'Only the app draws the row above the prompt and the backdrop, and only a person types the command.',
    explain: '/skyggn off hides skyggn in this thread: its row above the prompt and its backdrop go, and an open pane shows only the way back. /skyggn on brings it back. The backdrop needs Claude Code 2.1.330 or later.',
    willDo: 'Loads the mixed demo.',
    run: [demo('mixed')],
    check: [],
    lookFor: 'Type /skyggn off: the row above the prompt goes, and the pane shows only skyggn is off in this thread and turn on. Press turn on: the demo and this check come back. On Desktop, open ▸ look and pick aurora in backdrop, then type /skyggn off: aurora goes with the row, and comes back at turn on. With ▸ look open, press turn off here at its foot: both go again, and turn on brings them back. Then pick off in backdrop: the app looks as it did before.',
  },
  {
    id: 'eyes-row-words', title: 'Rows: an agent\'s words', needs: 'human-eyes', surfaces: ['desktop'],
    why: 'The tests see each line and its order, not how the words sit in Desktop\'s face beside the buttons.',
    explain: 'An opened row starts with what its agent was asked, what it said, or what it found.',
    willDo: 'Loads the nested demo and opens "Plan the migration" and "Scan indexes".',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'open', id: 'demo-index' }],
    check: [],
    lookFor: 'Each opened row reads clearly: "asked" dim on one line, then "said" or "found", set in under the name. The report shows three lines and "▸ 2 more".',
  },
  {
    id: 'eyes-toast', title: 'Toast shows', needs: 'human-eyes',
    why: 'A toast is painted by the surface, and only the call is visible to a test.',
    explain: 'After a stop, a toast confirms what happened.',
    willDo: 'Stops a demo agent, which raises a DEMO toast.',
    run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'ask-stop', id: 'demo-plan' }, { do: 'confirm-stop', id: 'demo-plan' }],
    check: [],
    lookFor: 'A toast starting with DEMO, saying nothing was sent.',
  },

  // ----- real agents -----
  {
    id: 'real-band-live', title: 'Real: counts', needs: 'real-agents',
    why: 'Costs model tokens. Only a real agent proves the engine\'s events still arrive as this mod expects.',
    explain: 'A real agent should appear in the band and pane with no DEMO label.',
    willDo: 'Turns any demo off, then waits for you. The walkthrough never starts an agent.',
    run: [{ do: 'demo-off' }],
    byHand: 'From a fresh session, ask for one Haiku background agent that runs "sleep 60".',
    check: [],
    lookFor: 'The band shows 1 agent live with no DEMO, and the agent appears in the pane.',
  },
  {
    id: 'real-message', title: 'Real: message delivered', needs: 'real-agents',
    why: 'Costs model tokens. Delivery happens in the engine, which tests mock. Not confirmed with a live model.',
    explain: 'A message from the pane must reach a running agent.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Start one Haiku background agent with one long wait. Open its row, press message and send "reply with the word pong".',
    check: [],
    lookFor: 'A "Sent to" toast, and the agent\'s transcript shows the message.',
  },
  {
    id: 'real-message-draft', title: 'Real: message with a draft in the prompt', needs: 'real-agents',
    why: 'Costs model tokens. Only the real engine decides where keys go while the prompt holds a draft.',
    explain: 'With a half-typed prompt the pane cannot take the keys by itself. The box says to click it, and a click on it does.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Start one Haiku background agent with one long wait. Type a few words in the prompt without sending them, then open the agent\'s row and press message.',
    check: [],
    lookFor: 'The box reads "click here to type". Click it, type and press Enter: the agent gets it, and your draft stays in the prompt.',
  },
  {
    id: 'real-words', title: 'Real: what an agent was asked, said and found', needs: 'real-agents',
    why: 'Costs model tokens. Only a real agent run says what an agent was asked, what it wrote and what it handed back.',
    explain: 'An agent\'s opened row says what it was asked, its latest words while it runs, and its report once it has ended.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Ask for one Haiku background agent that reads a file and reports one sentence. Open its row while it runs, and again once it has finished.',
    check: [],
    lookFor: '"asked" with its task, then "said" while it runs, then "found" with its report.',
  },
  {
    id: 'real-stop', title: 'Real: stop', needs: 'real-agents',
    why: 'Costs model tokens. Only a real TaskStop proves the agent ends. Not confirmed with a live model.',
    explain: 'Stop pressed in the pane must end a real agent.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Start one Haiku background agent with one long wait. Open its row, press stop, then yes.',
    check: [],
    lookFor: 'A "Stopping" toast, and the row shows ■ at once, with no stop or message left.',
  },
  {
    id: 'real-stop-all', title: 'Real: stop all', needs: 'real-agents',
    why: 'Costs model tokens. Only a real workflow proves its task id stops it. Not confirmed with a live model.',
    explain: 'Stop all pressed on a workflow row must end the workflow.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Start a two-agent Haiku workflow with one long wait each. Open its row, press stop all, then yes.',
    check: [],
    lookFor: 'A "Stopping" toast, and the workflow stops making progress.',
  },
  {
    id: 'real-workflow-ended', title: 'Real: workflow agents end', needs: 'real-agents',
    why: 'Costs model tokens. Workflow agents are never in the session list, so only a live run shows whether they end after a stop. Not confirmed with a live model.',
    explain: 'After stop all, the workflow\'s agents should show as ended, not running.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Continue from the stop all step and open the workflow row.',
    check: [],
    lookFor: 'Each agent shows ■ or ✓ soon after the stop, or within staleMinutes at worst.',
  },
  {
    id: 'real-stale', title: 'Real: stale setting', needs: 'real-agents',
    why: 'The demo is frozen and the poller leaves it alone, so the stale limit acts on real cards only. A mocked test covers the logic, and the real-engine check proves it with a scripted model.',
    explain: 'An unlisted agent that stays silent past staleMinutes shows as stopped.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Set staleMinutes to 1 in /config, start a workflow agent that stalls, and wait a minute.',
    check: [],
    lookFor: 'The stalled agent shows ■ once the limit passes.',
  },
  {
    id: 'real-long-tool', title: 'Real: a long tool call', needs: 'real-agents',
    why: 'Costs model tokens. Only the real engine starts a tool while the response that asked for it still streams.',
    explain: 'An agent in the middle of a long tool call is working, so it is never flagged quiet.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Set quietMinutes to 0.1 in /config, then ask for one Haiku background agent that runs one command of 20 seconds.',
    check: [],
    lookFor: 'The agent\'s row stays ● while the command runs, and the band never calls it quiet.',
  },
  {
    id: 'real-waiting', title: 'Real: waiting on its own work', needs: 'real-agents',
    why: 'Costs model tokens. Only the real engine holds an agent that answered while a shell of its own still runs, and says so in the session\'s agent list. The mocked test supplies that list by hand.',
    explain: 'An agent that answers while its own background shell still runs is held until the shell ends. It is not finished, and shows as running until it has reported.',
    willDo: 'Turns any demo off, then waits for you.',
    run: [{ do: 'demo-off' }],
    byHand: 'Ask for one Haiku background agent that starts "sleep 60" in the background and then answers at once.',
    check: [],
    lookFor: 'The agent\'s row stays ● for the minute, then moves to finished.',
  },
]

// ---------- the tour ----------

// What a person sees first: a stop per idea, set up on arrival, and nothing else. Everything in
// STEPS is CI's job, and stays one command away.
export type TourStop = { id: string; title: string; titleTerminal?: string; say: string; sayTerminal?: string; run: Act[] }

export const TOUR: TourStop[] = [
  { id: 'tour-band', title: 'The band', say: 'Above the prompt: what is live and done, and a button for what needs you.', run: [demo('mixed')] },
  {
    id: 'tour-hologram', title: 'The hologram', titleTerminal: 'The bars', run: [demo('mixed')],
    say: 'A pillar per agent, hollow once finished, red if failed. Height is tokens, hover for details.',
    sayTerminal: 'One bar per agent, in row order. Height is tokens; color is model, quiet or failed; dim is finished.',
  },
  { id: 'tour-row', title: 'Opening a row', say: 'Press a name to open its row: what it was asked, said and found. Press last for earlier calls.', run: [demo('nested'), { do: 'open', id: 'demo-plan' }, { do: 'trace', id: 'demo-plan' }, { do: 'open', id: 'demo-index' }] },
  { id: 'tour-tree', title: 'Agents and workflows', say: 'A failure comes first. Spawned agents nest under their parent, a workflow\'s agents under its ⟁ row.', run: [demo('mixed'), { do: 'open', id: 'demo-run-audit' }] },
  { id: 'tour-act', title: 'Message and stop', say: 'An open row offers transcript, message and stop. Try them: on a demo, nothing is sent.', run: [demo('nested'), { do: 'open', id: 'demo-plan' }] },
  { id: 'tour-tasks', title: 'Background tasks', say: 'Background shells and monitors get a list of their own, with stop on the running ones.', run: [demo('background')] },
]

// The checks only a person's eyes can make, for one surface: /skyggn-walkthrough eyes. A command
// does not say which surface it was run on, so the checks every surface can make come first:
// the first one is then the same wherever they start.
export function eyeChecks(surface: string): Step[] {
  const mine = STEPS.filter(s => s.needs === 'human-eyes' && (surfacesOf(s) as string[]).includes(surface))
  return [...mine.filter(s => !s.surfaces), ...mine.filter(s => s.surfaces)]
}

export function stepById(id: string): Step | undefined {
  return STEPS.find(s => s.id === id)
}

export function surfacesOf(step: Step): Surface[] {
  return step.surfaces ?? ['terminal', 'desktop']
}

// How a press in the pane spells an act. CI drives these; the walkthrough calls `perform` itself.
export type UiAct =
  | { press: string; in?: 'band' }
  | { select: string; value: string }
  | { input: string; text: string }
  | { command: string; args: string }

// What a fake id names, as the letter its keys in the pane start with: a run, a task, or an agent.
function kindOf(id: string): 'r' | 't' | 'a' {
  return id.startsWith(`${DEMO_PREFIX}run-`) ? 'r' : id.startsWith(`${DEMO_PREFIX}task-`) ? 't' : 'a'
}

export function uiAct(act: Act): UiAct {
  switch (act.do) {
    case 'demo': return { command: 'skyggn-demo', args: act.scenario }
    case 'demo-off': return { command: 'skyggn-demo', args: 'off' }
    case 'see-demo': return { press: 'empty-demo' }
    case 'pick-demo': return { select: 'demo-pick', value: act.scenario }
    case 'next-demo': return { press: 'demo-next' }
    case 'open':
      if (act.via === 'picture') return { press: `hp-${act.id}` }
      if (act.id === LEGEND) return { press: 'legend-toggle' }
      if (act.id === DONE_GROUP) return { press: 'done-toggle' }
      if (act.id === TASKS_DONE) return { press: 'tasks-done-toggle' }
      if (act.id === LOOK_FOLD) return { press: 'look-fold' }
      return { press: `${kindOf(act.id) === 'r' ? 'r' : 'a'}o-${act.id}` }
    // The band's open button runs it too, and CI types the command in its place. One agent's is
    // pressed under that agent's bar, above the prompt, and the look fold's by the open button alone.
    case 'reveal':
      if (act.look) return { press: 'skyggn-open', in: 'band' }
      return act.id === undefined ? { command: 'skyggn', args: '' } : { press: `bp-${act.id}`, in: 'band' }
    case 'trace': return { press: `ad-${act.id}` }
    case 'found': return { press: `ar-${act.id}` }
    case 'filter': return { select: `f-${act.field}`, value: act.value }
    case 'show-all': return { press: 'f-reset' }
    case 'ask-stop': return { press: `as-${act.id}` }
    // A question's cancel is keyed by what it asks about: an agent, a run or a task.
    case 'cancel-stop': return { press: `${kindOf(act.id)}n-${act.id}` }
    case 'confirm-stop': return { press: `ay-${act.id}` }
    case 'ask-stop-all': return { press: `rs-${act.id}` }
    // Asked on an agent's row, the run's question and its answers carry that agent's keys.
    case 'ask-stop-all-from': return { press: `aa-${act.id}` }
    case 'confirm-stop-all-from': return { press: `ay-${act.id}` }
    case 'confirm-stop-all': return { press: `ry-${act.id}` }
    case 'ask-stop-task': return { press: `ts-${act.id}` }
    case 'confirm-stop-task': return { press: `ty-${act.id}` }
    case 'compose': return { press: `am-${act.id}` }
    case 'send': return { input: `ai-${act.id}`, text: act.text }
    case 'transcript': return { press: `av-${act.id}` }
    case 'back': return { press: 'view-back' }
    // One key wherever it is drawn: beside the finished group, alone, or on a filter's line.
    case 'clear': return { press: 'done-clear' }
    case 'clear-run': return { press: `rx-${act.id}` }
    case 'clear-tasks': return { press: 'tasks-clear' }
    // The band's clear and its undo are one button, which says what it does.
    case 'clear-all': return { press: 'skyggn-clear', in: 'band' }
    case 'undo-clear': return act.via === 'band' ? { press: 'skyggn-clear', in: 'band' } : { press: 'undo-clear' }
    case 'switch': return { press: `look-${act.what}-${act.on ? 'on' : 'off'}` }
    case 'palette': return { select: 'look-palette', value: act.value }
    case 'backdrop': return { select: 'look-idea', value: act.scene }
    case 'labels': return { select: 'look-labels', value: act.place }
    case 'dwell': return { select: 'look-dwell-pick', value: act.value }
    case 'copies': return { select: 'look-copies-pick', value: act.value }
    case 'layer': return { select: 'look-layer-pick', value: act.value }
    case 'life': return { select: 'look-life-pick', value: act.value }
    case 'extra': return { press: `look-extra-${act.word}` }
    case 'colors': return { select: 'look-tint-pick', value: act.value }
    case 'band-colors': return { select: 'look-band-palette', value: act.value }
    case 'hue': return { press: `look-hue-${act.key}-${act.value}` }
    // The rows make default saves are the ones the fold shows where it is pressed.
    case 'make-default': return { press: 'look-default-make-press' }
    case 'forget-default': return { press: 'look-default-forget-press' }
    case 'open-button': return { press: `look-open-button-${act.on ? 'on' : 'off'}` }
    case 'turn-off': return { press: 'look-turn-off-press' }
  }
}

// ---------- reading a drawing ----------

// An element as both the mod's own JSX and ui.drawn() hold it.
export type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

export type Reading = { texts: string[]; keys: string[]; svg: string }

// Everything a drawing shows, in order: each element's text as one line, its keys, its SVG.
export function readTree(root: unknown): Reading {
  const out: Reading = { texts: [], keys: [], svg: '' }
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (!node || typeof node !== 'object') return
    const el = node as Drawn
    const props = el.props ?? {}
    if (typeof props.key === 'string') out.keys.push(props.key)
    if (typeof props.label === 'string') out.texts.push(props.label)
    if (typeof props.source === 'string') out.svg += props.source
    const kids = el.children ?? []
    const line = kids.filter(k => typeof k === 'string' || typeof k === 'number').join('')
    if (line) out.texts.push(line)
    kids.filter(k => typeof k === 'object').forEach(walk)
  }
  walk(root)
  return out
}

export type Verdict = { label: string; ok: boolean }

function grep(pattern: string, lines: string[]): boolean {
  const re = new RegExp(pattern)
  return lines.some(line => re.test(line))
}

function lines(where: Where | undefined, pane: Reading, band: Reading | null): string[] {
  if (where === 'band') return band?.texts ?? []
  if (where === 'svg') return [pane.svg]
  if (where === 'strip') return [band?.svg ?? '']
  return pane.texts
}

// The same judgment for CI and for the walkthrough's result line, on the surface it was drawn on.
export function judge(checks: Check[], pane: Reading, band: Reading | null, surface?: string): Verdict[] {
  const here = checks.filter(c => surface === undefined || !('on' in c) || c.on === undefined || c.on === surface)
  return here.map(c => {
    if ('see' in c) return { label: `shows /${c.see}/ in ${c.in ?? 'pane'}`, ok: grep(c.see, lines(c.in, pane, band)) }
    if ('hide' in c) return { label: `does not show /${c.hide}/ in ${c.in ?? 'pane'}`, ok: !grep(c.hide, lines(c.in, pane, band)) }
    if ('key' in c) return { label: `has ${c.key}`, ok: pane.keys.includes(c.key) }
    if ('noKey' in c) return { label: `has no ${c.noKey}`, ok: !pane.keys.includes(c.noKey) }
    if ('order' in c) {
      const at = c.order.map(k => pane.keys.indexOf(k))
      return { label: `order ${c.order.join(' > ')}`, ok: at.every((v, i) => v >= 0 && (i === 0 || v > (at[i - 1] ?? -1))) }
    }
    if ('noKeyTwice' in c) {
      const twice = [...new Set(pane.keys.filter((k, i) => pane.keys.indexOf(k) !== i))]
      return { label: `no key drawn twice${twice.length ? `: ${twice.join(', ')}` : ''}`, ok: twice.length === 0 }
    }
    return { label: 'the band\'s figures down', ok: band === null }
  })
}
