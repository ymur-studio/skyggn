// The walkthrough, the tour and the eye checks: started, moved on and judged; and the
// /skyggn-demo and /skyggn-walkthrough commands.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Outcome, Walk } from '../types'
import { CASES, DEFAULT_SCENARIO, eyeChecks, SCENARIOS, scenarioById, STEPS, surfacesOf, TOUR } from './scenarios'
import type { Step, StepOptions, Surface, Verdict } from './scenarios'
import { PANE } from './constants'
import { endDemo, endWalk, loadDemo, wipeDemo } from './demo'
import { perform, picksRead, setPaneDrawnAt, turnSkyggn, within } from './acts'
import { demoOn } from './state'
import { noSuchWord } from './legend'

const walk = atom({ plugin: 'skyggn', key: 'walk' } as const, { active: false, index: 0, stage: 'intro', results: {} } as Walk, { shape: 'walk-1' })

// What every step's acts run with: a demo a step loads draws the pane's picture with its built-in rows.
const AS_STEP: StepOptions = { builtInRows: true }

// ---------- the walkthrough, and the demo's and the walkthrough's commands ----------

function stepAt(index: number): Step | undefined {
  return STEPS[index]
}

async function startWalk($: EngineInterface): Promise<void> {
  await update($, walk, () => ({ active: true, mode: 'all' as const, index: 0, stage: 'intro' as const, results: {} }))
}

// The tour sets each stop up on arrival, so there is nothing to Run. Past the last stop no
// demo is left: the pane under the last card is the person's own.
async function enterTour($: EngineInterface, index: number): Promise<void> {
  await wipeDemo($)
  for (const act of TOUR[index]?.run ?? []) await perform($, act, AS_STEP)
  await update($, walk, w => ({ ...w, index }))
}

async function startTour($: EngineInterface): Promise<void> {
  await update($, walk, () => ({ active: true, mode: 'tour' as const, index: 0, stage: 'intro' as const, results: {} }))
  await enterTour($, 0)
}

// The checks for a person's eyes are set up the same way, one at a time, for the surface they
// are judged on.
async function enterEyes($: EngineInterface, index: number, surface: string): Promise<void> {
  await wipeDemo($)
  const check = eyeChecks(surface)[index]
  for (const act of check?.run ?? []) await perform($, act, { ...check?.options, ...AS_STEP })
  await update($, walk, w => ({ ...w, index }))
}

// A command does not say which surface it was run on. It needs no telling: the first check is
// one every surface makes.
async function startEyes($: EngineInterface): Promise<void> {
  await update($, walk, () => ({ active: true, mode: 'eyes' as const, index: 0, stage: 'intro' as const, results: {} }))
  await enterEyes($, 0, 'terminal')
}

async function judgeByEye($: EngineInterface, step: Step, outcome: Outcome, index: number, surface: string): Promise<void> {
  await update($, walk, w => ({ ...w, results: { ...w.results, [step.id]: outcome } }))
  await enterEyes($, index + 1, surface)
}

async function runStep($: EngineInterface, step: Step): Promise<void> {
  await wipeDemo($)
  for (const act of step.run) await perform($, act, { ...step.options, ...AS_STEP })
  await update($, walk, w => ({ ...w, stage: 'ran' as const }))
}

async function settleStep($: EngineInterface, step: Step, outcome: Outcome): Promise<void> {
  await update($, walk, w => ({ ...w, results: { ...w.results, [step.id]: outcome }, index: w.index + 1, stage: 'intro' as const }))
}

// What a run came to on this surface, before a person has any say.
function autoOutcome(step: Step, surface: Surface, verdicts: Verdict[]): Outcome {
  if (!surfacesOf(step).includes(surface)) return { result: 'skip', note: `needs ${surfacesOf(step).join(' or ')}` }
  const failed = verdicts.filter(v => !v.ok)
  return failed.length ? { result: 'fail', note: failed.map(v => v.label).join('; ') } : { result: 'pass', note: `${verdicts.length} checks` }
}

// What /skyggn-demo help says: the menu's cases, then the fixtures a step loads, on one line.
const DEMO_HELP = `Demos: ${CASES.map(s => s.id).join(', ')}. Fixtures: ${SCENARIOS.filter(s => !CASES.includes(s)).map(s => s.id).join(', ')}. /skyggn-demo off ends a demo.`

// Said first by a demo or the tour that turned skyggn on again in this thread.
const ON_AGAIN = 'skyggn on again. '

// The demo's and the walkthrough's commands, which `register` registers in their place. Each reads its
// word trimmed, its case not minded, and answers a word it does not take with `noSuchWord` alone. Their
// own off word ends what it names (`/skyggn-demo off` a demo, with the tour or the eye checks standing on
// it; `/skyggn-walkthrough off` the tour, the eye checks or the walkthrough) and never turns skyggn on;
// /skyggn off hides them instead, and they show again at on. A demo or the tour started turns skyggn on
// again, and says so. The demo's help and a word either does not take read nothing kept and
// answer at once; nothing else is read before the start's read of the thread's picks. That a read made
// before it would miss what it loaded was seen in the test kit: /skyggn-demo at a resume kept off, sent
// before that read answered, kept the thread off.
export function walkHooks(on: Parameters<Register>[0]): void {
  on('command.run', { command: 'skyggn-demo' }, async ($, e) => {
    const word = e.args.trim()
    const arg = word.toLowerCase() || DEFAULT_SCENARIO
    if (arg === 'help') return { text: DEMO_HELP }
    if (arg !== 'off' && !scenarioById(arg)) return { text: noSuchWord('skyggn-demo', word, `/skyggn-demo, ${CASES.map(s => s.id).join(', ')}, help or off`) }
    await picksRead()
    if (arg === 'off') {
      const wasOn = await demoOn($)
      if (!wasOn) return { text: 'No demo was on.' }
      // A tour or the eye checks stand on their demo, and end with it.
      const w = await read($, walk)
      await endDemo($)
      const ended = (await read($, walk)).active ? '' : w.active && w.mode === 'tour' ? ', and the tour with it' : w.active && w.mode === 'eyes' ? ', and the eye checks with it' : ''
      return { text: ended ? `DEMO off${ended}.` : 'DEMO off. Fake agents are gone, and real counts are as they were.' }
    }
    await loadDemo($, arg)
    const wasOff = await turnSkyggn($, true)
    setPaneDrawnAt(0)
    await within($, $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true }))
    return { text: `${wasOff ? ON_AGAIN : ''}DEMO on: ${arg}. These agents are fake and no model is called. /skyggn-demo off ends it.` }
  })

  // No argument is the tour. `eyes` and `all` are the build's own checks, and `off` ends whichever is on.
  on('command.run', { command: 'skyggn-walkthrough' }, async ($, e) => {
    const word = e.args.trim()
    const arg = word.toLowerCase()
    if (arg !== '' && arg !== 'eyes' && arg !== 'all' && arg !== 'off') return { text: noSuchWord('skyggn-walkthrough', word, '/skyggn-walkthrough, eyes, all or off') }
    // A belt: turning skyggn off or on waits for the start's read as well, and nothing here reads a pick
    // before that; kept so a read added above it later still waits.
    await picksRead()
    if (arg === 'off') {
      const w = await read($, walk)
      // With nothing on there is nothing to end: a demo the person started stays up.
      if (!w.active) return { text: 'No tour or walkthrough was on.' }
      await endWalk($)
      return { text: w.mode === 'tour' ? 'Tour ended.' : w.mode === 'eyes' ? 'Eye checks ended.' : 'Walkthrough ended.' }
    }
    const said = (await turnSkyggn($, true)) ? ON_AGAIN : ''
    setPaneDrawnAt(0)
    await within($, $.ui.open({ id: PANE, title: 'skyggn', closeOnEscape: true }))
    if (arg === 'all') {
      await startWalk($)
      return { text: `${said}Walkthrough started: all ${STEPS.length} steps, in the skyggn pane.` }
    }
    if (arg === 'eyes') {
      await startEyes($)
      return { text: `${said}Eye checks started in the skyggn pane.` }
    }
    await startTour($)
    return { text: `${said}Tour started in the skyggn pane. Press Next to move on.` }
  })
}

export { autoOutcome, enterEyes, enterTour, judgeByEye, runStep, settleStep, startEyes, startTour, startWalk, stepAt }
