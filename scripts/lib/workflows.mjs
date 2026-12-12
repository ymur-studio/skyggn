// What the workflow check asks of the fake model, how it reads a workflow's row off the
// screen, and what its sessions come to.
import { WORKER } from './agents.mjs'
import { bashInBackground } from './fake-model.mjs'

export const NAME = 'fake-audit'
// A second workflow, for the sessions that run two at once. Its name and the first share no
// first letter, so a row that cuts either name still says whose it is.
export const OTHER = 'sweep'

// How long the engine waits on a silent agent before it gives it up and tries it again, in the
// workflows whose agents are to be tried again. Left alone, the engine waits for minutes.
export const STALL_MS = 15000

// A workflow's script: its agents side by side, `one` and `two` unless named, each given up after
// `stallMs` with no answer when that is set. With `fails`, one agent and then an error of the
// script's own. With `oneByOne`, that many agents one after another, each named `next` and its
// place, as a long pipeline starts them.
export function scriptOf({ name = NAME, agents = ['one', 'two'], stallMs = 0, fails = false, oneByOne = 0 } = {}) {
  const description = oneByOne ? 'Fake workers one by one' : fails || agents.length === 1 ? 'One fake worker' : 'Two fake workers'
  const meta = `export const meta = { name: '${name}', description: '${description}' }`
  const agent = label => `agent('${WORKER} ${label}', { label: '${label}'${stallMs ? `, stallMs: ${stallMs}` : ''} })`
  if (fails) return `${meta}\nawait ${agent(agents[0])}\nthrow new Error('boom')`
  if (oneByOne) return `${meta}\nfor (let i = 0; i < ${oneByOne}; i++) await agent('${WORKER} next' + i, { label: 'next' + i })`
  return `${meta}\nawait parallel([${agents.map(label => `() => ${agent(label)}`).join(', ')}])`
}

export const launchOf = (script, id = 'toolu_workflow') => ({ type: 'tool_use', id, name: 'Workflow', input: { script } })

// How late a throttled answer comes: past half of STALL_MS, as the engine needs it to be to take
// the answer for a throttled one, and well short of the whole.
export const THROTTLED_AFTER_MS = 9000

// A worker's answers, as `fakeModel` asks for them: one for each request, or none to leave the
// request hanging. `isGivenUp`: an agent's first attempt gets no answer at all, so the engine
// gives it up and tries it again. `isThrottled`: its first attempt is answered late, with a word
// and no stop reason, so the engine waits and then tries it again. `shell`: an attempt's first
// answer starts that command as a background shell of its own. After that it naps `naps` times,
// `seconds` each, and answers.
export function worker({ isGivenUp = false, isThrottled = false, shell = '', naps = Infinity, seconds = 2 } = {}) {
  return ({ who, attempt, answers }) => {
    if (isGivenUp && attempt === 1) return null
    if (isThrottled && attempt === 1) return { blocks: [{ type: 'text', text: 'x' }], stop: null, afterMs: THROTTLED_AFTER_MS }
    const id = `${who}_${attempt}_${answers}`
    if (shell && answers === 0) return { blocks: [bashInBackground(`toolu_shell_${id}`, shell, `own shell ${who}`)], stop: 'tool_use' }
    if (answers - (shell ? 1 : 0) >= naps) return { blocks: [{ type: 'text', text: 'done' }], stop: 'end_turn' }
    return { blocks: [{ type: 'tool_use', id: `toolu_nap_${id}`, name: 'Bash', input: { command: `sleep ${seconds}`, description: 'worker nap' } }], stop: 'tool_use' }
  }
}

// A workflow's row as the pane draws it in a terminal: its state mark, whether it is opened, how
// many of its known agents have ended, how many there are, and its one control, which stands in
// its brackets on the line under the opened row (none while the row is folded, or while a stop
// is under way). Null when no row of the pane is that workflow's. Only the pane, right of the
// bar, is read: Claude Code's own screens name the workflow too. A name the row had to cut still
// names it.
export function runRow(screen, name) {
  const lines = screen.split('\n').filter(line => line.includes('│')).map(line => line.slice(line.indexOf('│') + 1))
  for (const [i, line] of lines.entries()) {
    const row = /^([●■□✓✕]) ([▸▾]) ⟁ (.+?) (\d+)\/(\d+)(?: ✕\d+)?(?= |$)/.exec(line)
    const said = row?.[3] ?? ''
    if (row && (said === name || (said.endsWith('…') && name.startsWith(said.slice(0, -1))))) {
      const isOpen = row[2] === '▾'
      const control = isOpen ? /^ +\[ (stop all|clear) \]$/.exec((lines[i + 1] ?? '').trimEnd())?.[1] : undefined
      return { mark: row[1], isOpen, ended: Number(row[4]), agents: Number(row[5]), control }
    }
  }
  return null
}

// The workflow Claude Code's own /workflows screen has picked, when it lists more than one: its
// mark and its name. Null where no such list is drawn. Only the screen's own lines are read: the
// pane right of the bar names each workflow too, and the transcript holds prompts.
export function pickedOn(screen) {
  for (const line of screen.split('\n')) {
    const picked = line.includes('│') ? null : /^\s*❯ (\S) (\S+) {2,}\d+[sm]/.exec(line)
    if (picked) return { mark: picked[1], name: picked[2] }
  }
  return null
}

// The line typed for Claude Code's own workflows screen.
export const WORKFLOWS = '/workflows'

// What the screen shows once WORKFLOWS was typed: `open`, Claude Code's own workflows screen, its
// list (`x to stop`) or a workflow's own (`x stop workflow`, on newer builds `x to stop workflow`);
// `typed`, the prompt still holding the line; `gone`, an empty prompt and no such screen; null for
// any other screen, such as a prompt holding other words or none drawn. The prompt is the last line
// that starts with ❯ right under a rule. Pure.
export function workflowsScreen(screen, line = WORKFLOWS) {
  if (/x stop workflow|x to stop/.test(screen)) return 'open'
  const lines = screen.split('\n')
  const at = lines.findLastIndex((row, i) => i > 0 && row.startsWith('❯') && lines[i - 1].startsWith('─'))
  if (at < 0) return null
  const held = lines[at].slice(1).trim()
  return held === '' ? 'gone' : held === line ? 'typed' : null
}

// The check's sessions, each in a real claude of its own. In the first the two agents are tried
// again and work to their end. The next four end in a stop, from Claude Code's own /workflows
// screen or from the pane: of a workflow whose agents were both tried again, or of one whose
// agents each started a shell of their own. In the next the script fails. The next two run two
// workflows at once and stop one from /workflows: while the other starts agent after agent, and
// while the other's agent works on as a second try. In the last the one agent's answer comes
// throttled, and its workflow is stopped from /workflows while the engine tries it again.
export const SESSIONS = ['retried', 'screen-retried', 'pane-retried', 'screen-shells', 'pane-shells', 'failed', 'beside-new-agents', 'beside-second-try', 'screen-throttled']

// How many sessions run at a time on a machine with that many processors (os.availableParallelism):
// one fewer, at least one, and never more than there are sessions; one for a count that is no number. Pure.
export const atOnce = (processors, sessions = SESSIONS.length) => Math.max(1, Math.min(sessions, Math.floor(processors) - 1 || 1))

// Runs `run(name)` for each name in turn, `most` at a time: the next starts as soon as one ends.
// Hands back each proof by its name, in the names' order, with the whole seconds it took
// (`seconds`). One that fails, or throws, stops none of the rest.
export async function inTurns(names, most, run, now = Date.now) {
  const proofs = new Map()
  let next = 0
  const lane = async () => {
    while (next < names.length) {
      const name = names[next++]
      const began = now()
      let proof
      try {
        proof = await run(name)
      } catch (err) {
        proof = { status: 'failed', why: String(err?.message ?? err) }
      }
      proofs.set(name, { ...proof, seconds: Math.round((now() - began) / 1000) })
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(most, names.length) || 1) }, lane))
  return Object.fromEntries(names.map(name => [name, proofs.get(name)]))
}

// What the sessions show together, in the summary's words. Each holds once every session it
// rests on has passed.
const SHOWN = [
  { needs: ['retried'], says: 'two agents the engine gave up and tried again left their workflow ● with stop all, and it ended ✓' },
  { needs: ['screen-retried', 'pane-retried', 'screen-shells', 'pane-shells'], says: 'stopped from /workflows or from the pane, at work or tried again, a workflow read ■ with clear' },
  { needs: ['screen-shells', 'pane-shells'], says: 'each agent\'s own shell then read □, with its process gone' },
  { needs: ['failed'], says: 'one whose script failed read ✕' },
  { needs: ['beside-new-agents', 'beside-second-try'], says: 'of two at once, one stopped from /workflows read ■ with clear while the other, starting agents or with a second try at work, read ● with stop all' },
  { needs: ['screen-throttled'], says: 'one whose agent the engine tried again after a throttled answer read ● with stop all, and stopped from /workflows, ■ with clear' },
]

// What the sessions' proofs come to. One that failed fails the check, and is the one to read
// about. With none failed, the check says how many ran, that the model was fake, and what they
// showed: a session speaks for itself where the others it shows something with did not run.
export function outcome(proofs) {
  const all = Object.entries(proofs)
  const failed = all.filter(([, proof]) => proof.status !== 'passed')
  if (failed.length || all.length === 0) {
    return { status: 'failed', why: failed.map(([name, proof]) => `${name}: ${proof.why}`).join('; ') || 'no session ran', proofs }
  }
  const whole = SHOWN.filter(shown => shown.needs.every(name => Object.hasOwn(proofs, name)))
  const told = new Set(whole.flatMap(shown => shown.needs))
  const said = [...whole.map(shown => shown.says), ...all.filter(([name]) => !told.has(name)).map(([, proof]) => proof.why)]
  return { status: 'passed', why: `${all.length} of ${all.length} sessions, with a fake model: ${said.join('; ')}`, proofs }
}
