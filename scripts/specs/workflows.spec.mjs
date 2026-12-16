import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { STEPS } from '../../mod/hooks/scenarios.ts'
import { SESSION_STEPS, WORKER, asked, isRunning, lastCall, sayAndReport, wordsOf } from '../lib/agents.mjs'
import { NAME, OTHER, SESSIONS, STALL_MS, THROTTLED_AFTER_MS, WORKFLOWS, atOnce, inTurns, launchOf, outcome, pickedOn, runRow, scriptOf, worker, workflowsScreen } from '../lib/workflows.mjs'

// A screen as tmux hands it over: Claude Code's own text left of the bar, the pane right of it.
const screen = (pane, left = []) => pane.map((row, i) => `${(left[i] ?? '').padEnd(70)}│${row}`).join('\n')

// Captures in the pane's shape, cut down: a workflow at work, its row opened and its stop asked
// for, the same one stopped with its agents' own shells, and Claude Code's own /workflows screen
// over the pane.
const ASKED = screen([
  '                                     ✕',
  '◈ skyggn  ██',
  'sort: started ▾',
  '● ▾ ⟁ fake-audit 0/2   12  5s',
  '    [ stop all ]',
  '    stop fake-a… and its 2 live agents?',
  '    yes, stop  cancel',
  'background tasks (2)',
  '● own shell two shell  5s stop',
], ['', ' ▐▛███▛█   Claude Code v2.1.318', '', '', '', '', '❯ SKYGGN-MAIN go', '', '● Workflow(Two fake workers)'])
const STOPPED = screen([
  '                                     ✕',
  '◈ skyggn  ██',
  'sort: started ▾',
  '■ ▾ ⟁ fake-audit 2/2   12  6s',
  '    [ clear ]',
  'background tasks (2)  clear',
  '□ own shell two shell  6s',
  '□ own shell one shell  6s',
], ['', '', '', '', '', '', '❯ SKYGGN-MAIN go', '', '● Workflow(Two fake workers)', '  ⎿  ✘ Stopped in 5s · 2 agents · 4 tokens'])
const ITS_OWN_SCREEN = [
  '  fake-audit',
  '  Two fake workers                                                             0/2 agents · 5s · stopped',
  '  ╭ Phases ────────┬ Agents · 2 agents ──────────────────────────────────────────────────────────────╮',
  '  │ ❯ 1 Agents 0/2 │  ◌ one          Opus 5.5 · 2 tok · stopped                                      │',
  '  │                │  ◌ two          Opus 5.5 · 2 tok · stopped                                      │',
  '  ↑↓ select · x stop workflow · esc back',
  '  ◯ fake-audit  ▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱  0/2 · 5s · ↓ 4 tokens',
].join('\n')

// The pane as a real terminal drew the mixed demo, from the approved capture, with the bar
// back before each row: a workflow's row that changes shape fails here, with no engine to start.
const MIXED = screen(readFileSync(new URL('../../tests/terminal/demo-mixed.txt', import.meta.url), 'utf8').split('\n[band]')[0].split('\n').slice(1))

test('a workflow\'s row is read for its mark, its count, and its one control on the line under it once opened', () => {
  assert.deepEqual(runRow(ASKED, NAME), { mark: '●', isOpen: true, ended: 0, agents: 2, control: 'stop all' })
  assert.deepEqual(runRow(STOPPED, NAME), { mark: '■', isOpen: true, ended: 2, agents: 2, control: 'clear' })
  for (const mark of ['✓', '✕']) assert.deepEqual(runRow(screen([`${mark} ▾ ⟁ fake-audit 1/1    6  6s`, '    [ clear ]']), NAME), { mark, isOpen: true, ended: 1, agents: 1, control: 'clear' })
  // Folded, the row names no control; opened with a stop under way, none either; and a control
  // further down, an agent's own, is not the row's.
  assert.deepEqual(runRow(screen(['● ▸ ⟁ fake-audit 0/2   12  5s', '    [ stop all ]']), NAME), { mark: '●', isOpen: false, ended: 0, agents: 2, control: undefined })
  assert.deepEqual(runRow(screen(['■ ▾ ⟁ fake-audit 1/2   12  5s', '  ● ▸ two  2  5s', '    [ stop all ]']), NAME), { mark: '■', isOpen: true, ended: 1, agents: 2, control: undefined })
  // The words beside the name are not a control.
  assert.equal(runRow(screen(['● ▾ ⟁ fake-audit 0/2 stop all   12  5s', '  ● ▸ one  2  5s']), NAME)?.control, undefined)
})

test('a row that cut its workflow\'s name and counts a failure is still that workflow\'s', () => {
  assert.match(MIXED, /│● ▸ ⟁ nightly-audit 2\/4 ✕1 140k {2}7m$/m)
  assert.deepEqual(runRow(MIXED, 'nightly-audit'), { mark: '●', isOpen: false, ended: 2, agents: 4, control: undefined })
  assert.equal(runRow(MIXED, 'weekly-audit'), null)
})

test('only the pane\'s own row is read: not the question under it, the transcript, or Claude Code\'s own screen', () => {
  assert.equal(runRow(ITS_OWN_SCREEN, NAME), null)
  assert.equal(runRow('● Workflow(Two fake workers)\n◯ fake-audit  ▱▱▱  0/2 · 5s', NAME), null)
  // A workflow of another name has a row, and it is not this one's.
  assert.equal(runRow(STOPPED, 'fake'), null)
  assert.equal(runRow(screen(['◈ skyggn  ', 'No agents yet.']), NAME), null)
  // An agent of the workflow, opened, names it on a line of its own.
  assert.equal(runRow(screen(['● ▾ one    2 tok  3s', '    in ⟁ fake-audit', '    [ stop all ]']), NAME), null)
})

// A worker's requests as the engine sends them: its prompt, then every tool it has asked for as
// a block of one message, however many answers they came in.
const request = (who, tools) => [
  { role: 'user', content: [{ type: 'text', text: `<system-reminder>\nnotes\n</system-reminder>` }, { type: 'text', text: `${WORKER} ${who}` }] },
  { role: 'system', content: [{ type: 'text', text: 'tools' }] },
  ...(tools ? [{ role: 'assistant', content: Array.from({ length: tools }, (_, i) => ({ type: 'tool_use', id: `t${i}`, name: 'Bash', input: {} })) }, { role: 'user', content: [] }] : []),
]

test('a request says whose it is, how many answers it has had, and which try of that agent it is', () => {
  const tries = {}
  assert.deepEqual(asked(request('one', 0), tries), { who: 'one', attempt: 1, answers: 0 })
  assert.deepEqual(asked(request('two', 0), tries), { who: 'two', attempt: 1, answers: 0 })
  assert.deepEqual(asked(request('one', 3), tries), { who: 'one', attempt: 1, answers: 3 })
  // Started again by the engine, an agent asks from its prompt alone: a new try of it.
  assert.deepEqual(asked(request('one', 0), tries), { who: 'one', attempt: 2, answers: 0 })
  assert.deepEqual(asked(request('one', 1), tries), { who: 'one', attempt: 2, answers: 1 })
  assert.deepEqual(tries, { one: 2, two: 1 })
})

const toolOf = said => said?.blocks[0]?.input?.command ?? said?.blocks[0]?.text

test('a worker that is to be given up gets no answer on its first try, and works on its second', () => {
  const plan = worker({ isGivenUp: true, naps: 2 })
  assert.equal(plan({ who: 'one', attempt: 1, answers: 0 }), null)
  assert.deepEqual([0, 1].map(answers => plan({ who: 'one', attempt: 2, answers })).map(said => [toolOf(said), said.stop]), [['sleep 2', 'tool_use'], ['sleep 2', 'tool_use']])
  assert.deepEqual(plan({ who: 'one', attempt: 2, answers: 2 }), { blocks: [{ type: 'text', text: 'done' }], stop: 'end_turn' })
  // Left alone, it naps for as long as it is asked.
  assert.equal(toolOf(worker({ isGivenUp: true })({ who: 'two', attempt: 3, answers: 99 })), 'sleep 2')
})

test('a worker that is to answer throttled answers its first try late with a word and no stop reason, and naps on its second', () => {
  const plan = worker({ isThrottled: true })
  assert.deepEqual(plan({ who: 'one', attempt: 1, answers: 0 }), { blocks: [{ type: 'text', text: 'x' }], stop: null, afterMs: THROTTLED_AFTER_MS })
  // Late enough for the engine to take it for a throttled answer, and too soon to be a stall.
  assert.ok(THROTTLED_AFTER_MS > STALL_MS / 2 && THROTTLED_AFTER_MS < STALL_MS)
  assert.deepEqual([0, 1].map(answers => toolOf(plan({ who: 'one', attempt: 2, answers }))), ['sleep 2', 'sleep 2'])
  assert.equal(plan({ who: 'one', attempt: 2, answers: 0 }).afterMs, undefined)
})

test('a worker with a shell of its own starts it first, in the background and under its own name, then naps', () => {
  const plan = worker({ shell: 'sleep 311.5', naps: 1 })
  const first = plan({ who: 'two', attempt: 1, answers: 0 })
  assert.deepEqual(first.blocks[0].input, { command: 'sleep 311.5', description: 'own shell two', run_in_background: true })
  assert.equal(toolOf(plan({ who: 'two', attempt: 1, answers: 1 })), 'sleep 2')
  assert.equal(toolOf(plan({ who: 'two', attempt: 1, answers: 2 })), 'done')
})

test('no two tools a session\'s workers ask for share an id', () => {
  const plan = worker({ shell: 'sleep 9' })
  const ids = ['one', 'two'].flatMap(who => [1, 2].flatMap(attempt => [0, 1, 2].map(answers => plan({ who, attempt, answers }).blocks[0].id)))
  assert.equal(new Set(ids).size, ids.length)
})

test('the script gives its agents up after a stall only when told to, and fails only when told to', () => {
  const plain = scriptOf()
  assert.match(plain, new RegExp(`name: '${NAME}'`))
  assert.match(plain, new RegExp(`parallel\\(\\[\\(\\) => agent\\('${WORKER} one', \\{ label: 'one' \\}\\), \\(\\) => agent\\('${WORKER} two', \\{ label: 'two' \\}\\)\\]\\)`))
  assert.doesNotMatch(plain, /stallMs|throw/)
  assert.equal(scriptOf({ stallMs: 15000 }).match(/stallMs: 15000/g).length, 2)
  const failing = scriptOf({ fails: true })
  assert.match(failing, new RegExp(`await agent\\('${WORKER} one', \\{ label: 'one' \\}\\)\\nthrow new Error`))
  assert.doesNotMatch(failing, /two/)
  assert.deepEqual(launchOf(plain), { type: 'tool_use', id: 'toolu_workflow', name: 'Workflow', input: { script: plain } })
})

test('a script can name its workflow and its agents, or start agents one after another', () => {
  const other = scriptOf({ name: OTHER, agents: ['other'], stallMs: 15000 })
  assert.match(other, new RegExp(`name: '${OTHER}', description: 'One fake worker'`))
  assert.match(other, new RegExp(`parallel\\(\\[\\(\\) => agent\\('${WORKER} other', \\{ label: 'other', stallMs: 15000 \\}\\)\\]\\)$`))
  const oneByOne = scriptOf({ name: OTHER, oneByOne: 60 })
  assert.match(oneByOne, new RegExp(`for \\(let i = 0; i < 60; i\\+\\+\\) await agent\\('${WORKER} next' \\+ i, \\{ label: 'next' \\+ i \\}\\)$`))
  assert.doesNotMatch(oneByOne, /parallel/)
  // Two launches in one answer need ids of their own.
  assert.equal(launchOf(other, 'toolu_workflow_other').id, 'toolu_workflow_other')
  // The two names share no first letter, so a cut name still says whose row it is.
  assert.notEqual(NAME[0], OTHER[0])
  assert.equal(runRow(screen([`● ▸ ⟁ ${NAME.slice(0, 1)}… 0/2  8  5s`]), OTHER), null)
})

// Claude Code's own /workflows screen over the pane, with two workflows listed, as a real
// terminal drew it: the first is picked.
const LISTED = [
  ...screen(['● ▸ ⟁ alpha 0/2   28 12s', '● ▸ ⟁ beta 8/9    34  9s'], ['❯ SKYGGN-MAIN go', '● Workflow(Alpha workers)']).split('\n'),
  '   Dynamic workflows',
  '   2 running',
  '',
  '   ❯ ● beta    9s · 9 agents · 18 tok',
  '     ● alpha   12s · 2 agents · 4 tok',
  '',
  '   ↑/↓ to select · Enter to view · x to stop · s to save · Esc to close',
].join('\n')

test('the workflow Claude Code\'s own list has picked is read off its own lines, with its mark', () => {
  assert.deepEqual(pickedOn(LISTED), { mark: '●', name: 'beta' })
  // One line down, and once stopped.
  const down = LISTED.replace('   ❯ ● beta ', '     ● beta ').replace('     ● alpha ', '   ❯ ● alpha ')
  assert.deepEqual(pickedOn(down), { mark: '●', name: 'alpha' })
  assert.deepEqual(pickedOn(down.replace('❯ ● alpha', '❯ ✘ alpha')), { mark: '✘', name: 'alpha' })
  // The prompt, the pane and a screen with no list pick nothing.
  assert.equal(pickedOn(screen(['❯ ● beta    9s'], ['❯ SKYGGN-MAIN go'])), null)
  assert.equal(pickedOn('❯ SKYGGN-MAIN go\n● ok'), null)
})

// Two workflows at work and the prompt under them, as a terminal draws it: Claude Code's own text
// left of the bar, the pane right of it, then the prompt between two rules, holding `held`.
const PROMPTED = held => [
  ...screen(['● ▸ ⟁ fake-audit 1/1    0 39s', '● ▸ ⟁ sweep 1/1         0 38s', '', '◈ fake-audit 1/1 · sweep 1/1  [ open ]  [-]'], ['❯ SKYGGN-MAIN go', '', '● Workflow(One fake worker)', '  ⎿  Running in background · /workflows to monitor and save']).split('\n'),
  '─'.repeat(110),
  `❯ ${held}`,
  '─'.repeat(110),
  '  ⏸ manual mode on · ? for shortcuts',
  '  ◯ fake-audit  ▱▱▱▱▱▱▱▱▱▱  0/1 · 41s · ↓ 2 tokens',
].join('\n')

test('what the screen shows once /workflows was typed: the workflows screen open, the line still in the prompt, or an empty prompt and no such screen', () => {
  assert.equal(WORKFLOWS, '/workflows')
  // open: the list, a workflow's own screen, and its hint on newer builds
  assert.equal(workflowsScreen(LISTED), 'open')
  assert.equal(workflowsScreen(ITS_OWN_SCREEN), 'open')
  assert.equal(workflowsScreen(ITS_OWN_SCREEN.replace('x stop workflow', 'x to stop workflow')), 'open')
  // the line still in the prompt, its Enter not taken; with a space after the mark, or none at all
  assert.equal(workflowsScreen(PROMPTED('/workflows')), 'typed')
  assert.equal(workflowsScreen(PROMPTED('/workflows').replace('❯ /', '❯ /')), 'typed')
  // an empty prompt and no workflows screen: the transcript's `/workflows to monitor` is no prompt
  assert.equal(workflowsScreen(PROMPTED('')), 'gone')
  assert.equal(workflowsScreen(PROMPTED('').replace('❯ ', '❯')), 'gone')
  // neither: the prompt holds other words or a part of the line, or no prompt stands under a rule
  for (const held of ['/workflow', '/workflowss', 'SKYGGN-MAIN go']) assert.equal(workflowsScreen(PROMPTED(held)), null, held)
  assert.equal(workflowsScreen(PROMPTED('').replace(`${'─'.repeat(110)}\n❯`, '\n❯')), null)
  assert.equal(workflowsScreen('❯ /workflows\n● ok'), null)
  // the transcript left of the pane, under a rule of its own, holds the pane's words too: no prompt of the line
  assert.equal(workflowsScreen(screen(['● ▸ ⟁ sweep 1/1', ''], ['─────', '❯ /workflows'])), null)
})

test('the check makes the move again only by what the screen plainly shows: Enter for the line in the prompt, the line at an empty prompt', () => {
  const source = readFileSync(new URL('../workflow-check.mjs', import.meta.url), 'utf8')
  const opens = /^async function openWorkflows\(s\) \{\n([^]*?)\n\}$/m.exec(source)?.[1] ?? ''
  for (const line of ["  if (shows === 'typed') s.keys('Enter')", "  else if (shows === 'gone') await s.type(WORKFLOWS)", '  const shows = await plainly(s)']) assert.ok(opens.includes(line), line)
  // the line is typed at the start and at most once more
  assert.equal(opens.split('s.type(WORKFLOWS)').length - 1, 2)
  // two looks agree only on a screen that changed between them: a still screen may be an engine that has not read its keys
  const looks = /^async function plainly\(s\) \{\n([^]*?)\n\}$/m.exec(source)?.[1] ?? ''
  assert.ok(looks.includes("    if (now === 'open' || (now === before && next !== shot)) return now"), looks)
  assert.match(source, /^const SCREEN_MS = 30000$/m)
  assert.ok(/^async function stopFrom\(s, where, name = NAME\) \{\n[^]*?\n {2}await openWorkflows\(s\)\n/m.test(source))
})

// A session on the list that the check could not run would end with no result, and one the
// check runs off the list would never be counted.
test('the sessions on the list are the ones the check runs', () => {
  const source = readFileSync(new URL('../workflow-check.mjs', import.meta.url), 'utf8')
  const table = /^const SESSION = \{\n([^]*?)\n\}$/m.exec(source)?.[1] ?? ''
  const run = [...table.matchAll(/^ {2}'?([\w-]+)'?[,:]/gm)].map(m => m[1])
  assert.deepEqual(run, SESSIONS)
})

const passed = names => Object.fromEntries(names.map(name => [name, { status: 'passed', why: `${name} held` }]))

test('with every session passed, the check says how many, that the model was fake, and all they showed', () => {
  const { status, why } = outcome(passed(SESSIONS))
  assert.equal(status, 'passed')
  assert.match(why, /^9 of 9 sessions, with a fake model: /)
  for (const shown of [/gave up and tried again .* ● with stop all, and it ended ✓/, /stopped from \/workflows or from the pane, at work or tried again, .* ■ with clear/, /own shell then read □, with its process gone/, /script failed read ✕/, /of two at once, one stopped from \/workflows read ■ with clear while the other, starting agents or with a second try at work, read ● with stop all/, /tried again after a throttled answer read ● with stop all, and stopped from \/workflows, ■ with clear/]) assert.match(why, shown)
})

test('one failed session fails the check, and is the one named', () => {
  const proofs = { ...passed(SESSIONS), 'pane-retried': { status: 'failed', why: 'the row did not stay ■ with clear' } }
  assert.deepEqual(outcome(proofs), { status: 'failed', why: 'pane-retried: the row did not stay ■ with clear', proofs })
  // One that ended with no result, or was left out as skipped, has not passed either.
  assert.equal(outcome({ ...passed(SESSIONS), failed: { status: 'skipped', why: 'tmux is not installed' } }).status, 'failed')
  assert.deepEqual(outcome({}), { status: 'failed', why: 'no session ran', proofs: {} })
})

test('what several sessions show together is said only when all of them ran', () => {
  // One stop of the four: nothing of the list is shown whole, so the session speaks for itself.
  assert.equal(outcome(passed(['pane-shells'])).why, '1 of 1 sessions, with a fake model: pane-shells held')
  const some = outcome(passed(['retried', 'screen-shells', 'pane-shells', 'pane-retried'])).why
  assert.match(some, /^4 of 4 sessions, with a fake model: two agents .* ended ✓; each agent's own shell then read □, with its process gone; pane-retried held$/)
  assert.doesNotMatch(some, /■ with clear|script failed/)
})

test('the check runs as many sessions at a time as the processors less one, at least one and never more than there are', () => {
  const said = [1, 2, 3, 4, 9, 10, 16, 64].map(processors => [processors, atOnce(processors)])
  assert.deepEqual(said, [[1, 1], [2, 1], [3, 2], [4, 3], [9, 8], [10, 9], [16, 9], [64, 9]])
  assert.equal(SESSIONS.length, 9)
  assert.equal(atOnce(4, 2), 2)
  // a count that is no whole number: at least one all the same
  assert.deepEqual([NaN, undefined, 0, 2.5].map(processors => atOnce(processors)), [1, 1, 1, 1])
  // The check asks node how many processors it may use, which follows a processor mask, and each
  // session's time limit is set as it starts.
  const source = readFileSync(new URL('../workflow-check.mjs', import.meta.url), 'utf8')
  assert.match(source, /^const result = missing \? \{ status: 'skipped', why: missing \} : outcome\(await inTurns\(SESSIONS, atOnce\(availableParallelism\(\)\), apart\)\)$/m)
  const apart = /^function apart\(name\) \{\n([^]*?)\n\}$/m.exec(source)?.[1] ?? ''
  assert.ok(apart.includes('}, LIMIT_MS)') && apart.includes('      done(proof)'), apart)
})

// Lets every promise that can settle settle.
const settled = () => new Promise(resolve => setImmediate(resolve))

test('sessions in turns: never more than the count at once, the next as soon as one ends, in order, each kept by its name with its seconds', async () => {
  const names = ['a', 'b', 'c', 'd', 'e']
  const started = []
  const end = {}
  let running = 0
  let most = 0
  let clock = 0
  const run = name => new Promise((resolve, reject) => {
    started.push(name)
    most = Math.max(most, ++running)
    end[name] = (why, thrown = false) => {
      running--
      if (thrown) reject(new Error(why))
      else resolve({ status: why === 'held' ? 'passed' : 'failed', why })
    }
  })
  const all = inTurns(names, 2, run, () => clock)
  await settled()
  assert.deepEqual(started, ['a', 'b'])
  // b fails, and c starts at once while a works on.
  clock = 3000
  end.b('b broke')
  await settled()
  assert.deepEqual(started, ['a', 'b', 'c'])
  // c throws, and d starts all the same.
  clock = 5400
  end.c('c threw', true)
  await settled()
  assert.deepEqual(started, ['a', 'b', 'c', 'd'])
  clock = 7600
  end.a('held')
  await settled()
  assert.deepEqual(started, names)
  end.d('held')
  await settled()
  clock = 9000
  end.e('held')
  const proofs = await all
  assert.equal(most, 2)
  assert.deepEqual(Object.keys(proofs), names)
  assert.deepEqual(proofs, {
    a: { status: 'passed', why: 'held', seconds: 8 },
    b: { status: 'failed', why: 'b broke', seconds: 3 },
    c: { status: 'failed', why: 'c threw', seconds: 2 },
    d: { status: 'passed', why: 'held', seconds: 2 },
    e: { status: 'passed', why: 'held', seconds: 1 },
  })
  // The check's own outcome takes the seconds beside each proof and names the failed ones.
  assert.equal(outcome(proofs).why, 'b: b broke; c: c threw')
})

test('sessions in turns: with room for all, all start at once; with a count below one, or no number, one at a time', async () => {
  for (const [count, atFirst] of [[9, 3], [64, 3], [0, 1], [NaN, 1]]) {
    const started = []
    const end = []
    const all = inTurns(['x', 'y', 'z'], count, name => new Promise(resolve => {
      started.push(name)
      end.push(() => resolve({ status: 'passed', why: name }))
    }), () => 0)
    await settled()
    assert.equal(started.length, atFirst, `count ${count}`)
    while (end.length) {
      end.shift()()
      await settled()
    }
    assert.deepEqual(await all, { x: { status: 'passed', why: 'x', seconds: 0 }, y: { status: 'passed', why: 'y', seconds: 0 }, z: { status: 'passed', why: 'z', seconds: 0 } })
  }
})

// The agents' readers, and the agents' steps. The pane as a real terminal drew it, from the two approved
// captures, with no bar. The agent checks read their own panes with the same two readers, so rows that
// change shape fail here, with no engine to start.
const paneOf = name => readFileSync(new URL(`../../tests/terminal/${name}.txt`, import.meta.url), 'utf8').split('\n[band]')[0]
const PANE_MIXED = paneOf('demo-mixed')
const OPEN = paneOf('demo-row-open')

test('a row is read as running by the mark it starts with', () => {
  assert.equal(isRunning(OPEN, 'Plan the migration'), true)
  // Set in under the agent that spawned it, a row starts with its mark all the same.
  assert.equal(isRunning(OPEN, 'Check schema drift'), true)
  assert.equal(isRunning(PANE_MIXED, 'nightly'), true)
})

test('a quiet, failed or finished row is not running, and neither is a name no row holds', () => {
  assert.equal(isRunning(PANE_MIXED, 'Draft release notes'), false)
  assert.equal(isRunning(PANE_MIXED, 'Run test suite'), false)
  assert.equal(isRunning(OPEN, 'Scan indexes'), false)
  assert.equal(isRunning(OPEN, 'fake worker'), false)
  // A line an opened row unfolds holds words too, and is no row.
  assert.match(OPEN, /^ +Plan · background/m)
  assert.equal(isRunning(OPEN, 'background'), false)
})

test('an opened row names its last call, and a pane with no row open names none', () => {
  assert.equal(lastCall(OPEN), 'Agent  Check schema drift')
  assert.equal(lastCall(PANE_MIXED), '')
  // A worker as the checks see it: before its first call, and in it.
  assert.equal(lastCall('● ▾ fake worker    2 tok  3s\n    ▸ last  -\n'), '')
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ last  Bash  sleep 24\n    context 2 · out 1\n'), 'Bash  sleep 24')
  // A call still open says how long it has run, which is no part of the call.
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ now  Bash  sleep 24 · 3s\n'), 'Bash  sleep 24')
  assert.equal(lastCall('● ▾ fake worker    2 tok 25s\n    ▸ now  Bash  sleep 24 · 1h02m\n'), 'Bash  sleep 24')
})

test('an opened row\'s words are read by the word before them', () => {
  const pane = '● ▾ fake worker    2 tok  3s\n    asked  SKYGGN-WORKER work\n    said  SKYGGN-SAID reading\n    general-purpose · background\n'
  assert.equal(wordsOf(pane, 'asked'), 'SKYGGN-WORKER work')
  assert.equal(wordsOf(pane, 'said'), 'SKYGGN-SAID reading')
  assert.equal(wordsOf(pane, 'found'), '')
  // The demo's opened row, as a real terminal drew it.
  assert.match(wordsOf(OPEN, 'asked'), /^Plan the move to Postgres/)
})

test('the worker that speaks writes a line with its call, then reports', () => {
  const first = sayAndReport({ answers: 0 })
  assert.equal(first.stop, 'tool_use')
  assert.match(first.blocks[0].text, /^SKYGGN-SAID /)
  assert.equal(first.blocks[1].type, 'tool_use')
  const last = sayAndReport({ answers: 1 })
  assert.equal(last.stop, 'end_turn')
  assert.match(last.blocks[0].text, /^SKYGGN-REPORT .*\n/)
})

// A real-agents step on no session's list would be left with no proof when its session broke
// before reaching it, and so read as skipped.
test('every real-agents step is on the list of one session, and no list holds anything else', () => {
  const real = STEPS.filter(step => step.needs === 'real-agents').map(step => step.id)
  assert.deepEqual(Object.values(SESSION_STEPS).flat().sort(), real.sort())
})
