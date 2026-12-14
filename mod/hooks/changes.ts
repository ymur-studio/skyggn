// Changes to the cards, runs and tasks: what a clear forgets and its undo, notes on presses, the
// second tries of workflow agents, stops and the words for how each ended, and the sweep.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { AgentState, Card, Demo, Exported, Run, Task, TaskState, Told, Undo } from '../types'
import { tidyTold } from './export'
import { isDemoId } from './scenarios'
import { ORPHAN_MS, RETRY_MS, THROTTLE_MS } from './constants'
import { NO_DEMO, NO_UNDO, NO_USAGE, NOT_EXPORTED, UNDO_MS } from './defaults'
import { limits } from './options'
import { bare, clip, isGoing, KEEP, kept, own, REPORTS_KEPT, seen, tidied, tidyCard, tidyReports, tidyRun, tidyTask, without } from './view'
import { change, currentView, currentWords, demoOn, writeCards } from './state'
import { showUsage, tidyUsage } from './usage'

const cards = atom({ plugin: 'skyggn', key: 'cards' } as const, {}, { shape: 'cards-3' })
const runs = atom({ plugin: 'skyggn', key: 'runs' } as const, {}, { shape: 'runs-1' })
// No shape tag: an earlier version kept the tasks with none, and a tag would drop what it left.
// A task is learned only from its call's answer, so one still running would be lost for good.
const tasks = atom({ plugin: 'skyggn', key: 'tasks' } as const, {})
const workflowNames = atom({ plugin: 'skyggn', key: 'workflowNames' } as const, {})
const reports = atom({ plugin: 'skyggn', key: 'reports' } as const, {})
// What the last clear made by a press forgot, for UNDO_MS: one at a time, untagged, and in
// session state only, like the rest. A demo's clear is kept here too, and only ever goes back
// into the demo's copy.
const undo = atom({ plugin: 'skyggn', key: 'undo' } as const, NO_UNDO)
const told = atom({ plugin: 'skyggn', key: 'told' } as const, {} as Told)
const exported = atom({ plugin: 'skyggn', key: 'exported' } as const, NOT_EXPORTED)
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
const usage = atom({ plugin: 'skyggn', key: 'usage' } as const, NO_USAGE, { shape: 'usage-1' })
// Whether anything has run in this session, as a clear of real agents or tasks finds it: the empty
// pane then says `No agents.`, not `No agents yet.`, and offers no demo of its own. Untagged, in
// session state only, like the rest.
const ran = atom({ plugin: 'skyggn', key: 'ran' } as const, false)

// The agents a clear forgets: each one that has ended, unless its workflow still runs. A run
// still going keeps all its agents, so its progress count stays true: one with an agent running,
// or one of `held` the engine has not said is over. Pure, so a test can ask it directly.
export function clearable(list: Card[], held: Record<string, Run> = {}): Card[] {
  const going = new Set([...list.filter(c => c.status === 'running').map(c => c.runId).filter(Boolean), ...Object.values(held).filter(isGoing).map(r => r.id)])
  return list.filter(c => c.status !== 'running' && !going.has(c.runId))
}

// A clear of what is on show notes first that something has run, where any real agent or task is
// there to clear.
async function notedRan($: EngineInterface): Promise<void> {
  if (await demoOn($)) return
  const v = await currentView($)
  if ((seen(v.cards).length > 0 || Object.keys(v.tasks).length > 0) && !(await read($, ran))) await update($, ran, () => true)
}

// Forget background tasks that have ended. Agents are another clear's.
async function clearTasks($: EngineInterface): Promise<void> {
  await notedRan($)
  await change($, 'tasks', prev => {
    const running = Object.entries(prev).filter(([, t]) => t.status === 'running')
    return running.length < Object.keys(prev).length ? Object.fromEntries(running) : prev
  })
  const left = (await currentView($)).tasks
  await forgetNotes($, key => key.startsWith('task:') && !Object.hasOwn(left, key.slice('task:'.length)))
}

// What an undo would put back that the person saw: the agents and the tasks.
export function undoCount(u: Undo): number {
  return seen(u.cards).length + Object.keys(u.tasks).length
}

// Whether an undo can still be pressed: made under UNDO_MS ago, on the session's clock, and of
// what is on show now: the real state, or the very demo it was made in. Pure, so a drawing and
// a test can ask it directly.
export function undoOpen(u: Undo, now: number, d: Pick<Demo, 'scenario' | 'frozenAt'>): boolean {
  if (u.at <= 0 || now - u.at >= UNDO_MS) return false
  if (!u.demo) return d.scenario === ''
  return u.demo.scenario === d.scenario && u.demo.frozenAt === d.frozenAt
}

const lost = <T,>(before: Record<string, T>, after: Record<string, T>, keep: (key: string) => boolean = () => true): Record<string, T> =>
  Object.fromEntries(Object.entries(before).filter(([key]) => !Object.hasOwn(after, key) && keep(key)))

// What a press came to, said under the row it was pressed on, until that row is pressed again
// or goes. `about` is `agent:<id>`, `run:<id>` or `task:<id>`; a note of '' is forgotten.
async function note($: EngineInterface, about: string, text: string): Promise<void> {
  const said = kept(text, KEEP.line)
  if ((own((await currentWords($)).notes, about) ?? '') === said) return
  await change($, 'notes', prev => {
    const out = { ...(prev ?? {}) }
    if (said) out[about] = said
    else delete out[about]
    return out
  })
}

async function forgetNotes($: EngineInterface, isGone: (key: string) => boolean): Promise<void> {
  const held = (await currentWords($)).notes
  if (!Object.keys(held).some(isGone)) return
  await change($, 'notes', prev => Object.fromEntries(Object.entries(prev ?? {}).filter(([key]) => !isGone(key))))
}

// A first request a loop no spawn named makes at the moment an agent is cut short, or just after,
// is the engine trying that agent again.
function isRetry(cutAt: number, askedAt: number): boolean {
  return askedAt >= cutAt && askedAt - cutAt <= RETRY_MS
}

// A workflow agent whose last response came with no stop reason, and that ended as an answer
// all the same. Where that response was also short and slow, the engine takes it for a
// throttled one, and starts the agent again once THROTTLE_MS have passed, under an id no spawn
// names.
function isThrottled(c: Card): boolean {
  return c.spawned && c.runId !== '' && c.status === 'done' && c.steps > 0 && c.lastStop === undefined
}

// The engine gives a silent workflow agent up and starts it again under a new id, with no spawn
// for the new one: its requests are all there is to hear of it. It does the same, after a wait,
// for one whose answer came throttled. A new agent's first request is heard before its spawn
// lands, too. So a loop no spawn named is told apart at its first request, once the spawns under
// way then have landed: a loop still unnamed is a second try. It takes over from the agent cut
// short just before it, or whose wait has just run out, and works for that agent's run. Its
// later requests say no more. This is the module's own knowledge: a reload starts it afresh.
//
// A cut: a loop cut short, kept a while for a second try to take over from. `at`: when it was
// cut short, or for a throttled agent, when its wait ran out. `runId` is the run it worked for:
// '' outside every workflow, none where that is unknown. `halted`: the runs its cut halted.
// `takenBy`: the second try that took over from it.
type Cut = { id: string; at: number; runId?: string; halted: string[]; takenBy?: string }
type Loops = {
  // Spawns under way, each from its hook's start until its card is written.
  spawning: Set<number>
  spawns: number
  // First requests not yet told apart: when each was made, the spawns it waits on, and whether
  // its loop has ended since, cut short or not.
  waiting: Map<string, { at: number; on: number[]; cutAt?: number; isOver?: boolean }>
  // Second tries at work: when each first asked, the run it works for, and the loop it took over.
  tries: Map<string, { at: number; runId?: string; of?: string }>
  cuts: Cut[]
  // Agents a second try took over from. Each ended without an answer, or a throttled one, and is
  // answered for.
  replaced: Set<string>
}

function noLoops(): Loops {
  return { spawning: new Set(), spawns: 0, waiting: new Map(), tries: new Map(), cuts: [], replaced: new Set() }
}

// A second try takes over, of the loops no other has taken over from, from the one it asked
// soonest after: cut short, or throttled and its wait run out. Hands back that cut, if there is one.
function takeOver(loops: Loops, all: Record<string, Card>, id: string, at: number): Cut | undefined {
  const waited = Object.values(all)
    .filter(c => c.id !== id && isThrottled(c) && !loops.replaced.has(c.id) && isRetry(c.endedAt + THROTTLE_MS, at))
    .map((c): Cut => ({ id: c.id, at: c.endedAt + THROTTLE_MS, runId: c.runId, halted: [] }))
  const cuts = [...loops.cuts.filter(k => k.takenBy === undefined && k.id !== id && isRetry(k.at, at)), ...waited]
  const cut = cuts.reduce<Cut | undefined>((soonest, k) => (soonest && soonest.at > k.at ? soonest : k), undefined)
  loops.tries.set(id, cut ? { at, runId: cut.runId, of: cut.id } : { at })
  if (!cut) return undefined
  cut.takenBy = id
  loops.replaced.add(cut.id)
  return cut
}

// A loop cut short, as the cards stand. Its run is its card's, or the one it took over as a
// second try. A second try that asked at that very moment, heard first, takes over from it now.
function cutShort(loops: Loops, all: Record<string, Card>, id: string, at: number): Cut {
  const c = own(all, id)
  const cut: Cut = { id, at, runId: c?.spawned ? c.runId : loops.tries.get(id)?.runId, halted: [] }
  loops.tries.delete(id)
  loops.cuts = [...loops.cuts.filter(k => at - k.at <= RETRY_MS), cut]
  const early = [...loops.tries].filter(([tid, t]) => t.of === undefined && tid !== id && isRetry(at, t.at)).pop()
  if (early) {
    const [tid, t] = early
    loops.tries.set(tid, { ...t, runId: cut.runId, of: id })
    cut.takenBy = tid
    loops.replaced.add(id)
  }
  return cut
}

// Halts and lifts land one at a time, so a lift asked for while a halt is written finds it.
let haltsQueue: Promise<unknown> = Promise.resolve()
function inTurn(work: () => Promise<void>): Promise<void> {
  const run = haltsQueue.then(work)
  haltsQueue = run.catch(() => {})
  return run
}

// How a task had already ended, from the engine's answer to a stop: `Task … is not running
// (status: killed)`, or, once the engine has let go of it, `No task found with ID: …`, which says
// only that it is over. None where the answer says otherwise.
const ENDED_AS: Record<string, AgentState> = { killed: 'stopped', completed: 'done', failed: 'failed' }
const ENDED_WORD: Record<string, string> = { stopped: 'stopped', done: 'finished', failed: 'failed', ended: 'ended' }
function endedAs(why: string): TaskState | undefined {
  if (/\bNo task found with ID\b/.test(why)) return 'ended'
  const status = /\bis not running \(status: (\w+)\)/.exec(why)?.[1] ?? ''
  return Object.hasOwn(ENDED_AS, status) ? ENDED_AS[status] : undefined
}

// What a toast says of a stop: taken, refused, or not needed.
function stopSaid(label: string, why: string): string {
  const ended = endedAs(why)
  if (ended) return `${clip(label, 30)} had already ${ENDED_WORD[ended]}`
  return why ? `Could not stop ${clip(label, 30)}: ${clip(why, 120)}` : `Stopping ${clip(label, 30)}`
}

// The engine stops a background task by its id: a subagent's agent id, a workflow's task id.
// Hands back why not, or ''. A refusal's text comes wrapped in a tag of the engine's own, which
// is no part of what it says. Only a person's `yes, stop` calls it, and the call says so in the
// words the engine reads as that person's: fixed words and the engine's own id, never a name a
// model wrote.
async function stopTask($: EngineInterface, id: string): Promise<string> {
  if (isDemoId(id)) return 'a demo agent has no task'
  try {
    const consent = `The user pressed "yes, stop" in the skyggn pane to stop task ${kept(id, KEEP.line)}`
    const answer = (await $.tool.call({ tool: 'TaskStop', task_id: id, consent })) as { deny?: string; isError?: boolean; text?: string }
    if (answer.deny) return answer.deny
    const said = typeof answer.text === 'string' ? answer.text.replace(/<\/?tool_use_error>/g, '').trim() : ''
    return answer.isError ? said || 'the engine refused' : ''
  } catch (err) {
    return String(err)
  }
}

const ENDED: Record<string, AgentState> = { completed: 'done', failed: 'failed', killed: 'stopped' }

// An agent as the session's own list gives it. `name` is a model's word, where there is one.
type Listed = { id: string; status: string; description: string; type: string; parentId?: string; name?: string }

// What the session's list says of one agent right now, or '' when it does not list it. A list
// that cannot be read says nothing.
async function listedAs($: EngineInterface, agentId: string): Promise<string> {
  try {
    return (await $.agent.list()).find(a => a.id === agentId)?.status ?? ''
  } catch {
    return ''
  }
}

// Square the cards with the session's own agent list. Hands back `all` itself when nothing changed.
function swept(all: Record<string, Card>, listed: Listed[], now: number): Record<string, Card> {
  const byId = new Map(listed.map(a => [a.id, a]))
  const out: Record<string, Card> = { ...all }
  let changed = false
  for (const original of Object.values(all)) {
    let c = original
    const a = byId.get(c.id)
    const idle = now - c.lastSeenAt
    if (!c.spawned) {
      if (!a) {
        if (idle > ORPHAN_MS) {
          delete out[c.id]
          changed = true
        }
        continue
      }
      // An agent started with no spawn event: the list vouches for it, and says who started it.
      c = {
        ...c, spawned: true,
        label: kept(a.description, KEEP.label) || kept(a.name, KEEP.label) || c.label,
        type: kept(a.type, KEEP.type) || c.type,
        parentId: c.parentId || (typeof a.parentId === 'string' ? a.parentId : ''),
      }
      out[c.id] = c
      changed = true
    }
    if (c.status !== 'running') continue
    const status = a ? ENDED[a.status] : undefined
    // Workflow agents are never listed, so an unlisted card that went silent is presumed gone.
    // A later step brings it back to running.
    const gone = limits.staleMs > 0 && !a && c.busy === 0 && idle > limits.staleMs
    // A held agent the list now calls idle is between turns with no run since: the answer it
    // gave before it was held stands as its end.
    const rested = c.waiting === true && a?.status === 'idle'
    if (status || gone || rested) {
      const ended: Card = { ...without(c, 'waiting', 'now', 'stopping', 'calls'), status: status ?? (rested ? 'done' : 'stopped'), endedAt: c.endedAt || now }
      // With no word of an end, it is only presumed gone: should it run again, it never stood ended.
      out[c.id] = status || rested ? ended : { ...ended, presumed: true }
      changed = true
      continue
    }
    // What the list says of a running agent is kept: one it calls waiting is held, not silent.
    const isWaiting = a?.status === 'waiting'
    if (isWaiting !== (c.waiting === true)) {
      out[c.id] = isWaiting ? { ...c, waiting: true, now: { kind: 'waiting', since: now } } : without(c, 'waiting')
      changed = true
    }
  }
  return changed ? out : all
}

// When this module last kept an undo, or 0 once it has gone. The atom is the undo; this only
// spares the poller and every drawing a read while there is none, which is nearly always. A
// newer load drops the undo as its session starts, so an older module's figure can't outlive it.
let undoKeptAt = 0
function setUndoKeptAt(at: number): void {
  undoKeptAt = at
}

// Forget finished agents: all of them, or one workflow's. A workflow's row goes with its last
// agent. Its record stays while it is only taken to be over, on no more than its agents' word:
// one that starts another must still know its name, its start and the task that stops it. Once
// word of its end has come no agent of it starts again, and the clear that leaves it with none
// forgets its record too, and the name its launch was remembered by.
async function clearAgents($: EngineInterface, runId?: string): Promise<void> {
  const isDemo = await demoOn($)
  await notedRan($)
  const held = (await currentView($)).runs
  await change($, 'cards', prev => {
    const gone = new Set(clearable(Object.values(prev), held).filter(c => runId === undefined || c.runId === runId).map(c => c.id))
    return gone.size ? Object.fromEntries(Object.entries(prev).filter(([id]) => !gone.has(id))) : prev
  })
  // What an agent said goes with it, and so does what a press on it came to.
  const left = (await currentView($)).cards
  const isGone = (id: string) => !Object.hasOwn(left, id)
  if (Object.keys((await currentWords($)).reports).some(isGone)) {
    await change($, 'reports', prev => Object.fromEntries(Object.entries(prev ?? {}).filter(([id]) => !isGone(id))))
  }
  await forgetNotes($, key => key.startsWith('agent:') && !Object.hasOwn(left, key.slice('agent:'.length)))
  // So does a message being written to it, and the words kept in the box.
  const writingTo = (await currentView($)).composing
  if (writingTo && isGone(writingTo)) {
    await change($, 'composing', () => '')
    await change($, 'draft', () => '')
  }
  const manned = new Set(Object.values((await currentView($)).cards).map(c => c.runId))
  const over = Object.values(held).filter(r => r.endedAt !== undefined && !manned.has(r.id) && (runId === undefined || r.id === runId))
  if (over.length === 0) return
  const records = new Set(over.map(r => r.id))
  await change($, 'runs', prev => Object.fromEntries(Object.entries(prev).filter(([id]) => !records.has(id))))
  await forgetNotes($, key => records.has(key.slice('run:'.length)) && key.startsWith('run:'))
  // A demo's runs were launched by no call, and its clears never touch what real calls left.
  const calls = new Set(over.flatMap(r => (r.callId ? [r.callId] : [])))
  if (isDemo || !Object.keys(await read($, workflowNames)).some(id => calls.has(id))) return
  await update($, workflowNames, prev => Object.fromEntries(Object.entries(prev).filter(([id]) => !calls.has(id))))
}

// ---------- undoing a clear ----------

// The undo kept, read with a default for every part, so a value of any shape loads.
async function heldUndo($: EngineInterface): Promise<Undo> {
  const u = (await read($, undo)) as Partial<Undo> | undefined
  if (!u || typeof u.at !== 'number' || u.at <= 0) return NO_UNDO
  const d = u.demo
  return {
    at: u.at, ...(d && typeof d.scenario === 'string' && typeof d.frozenAt === 'number' ? { demo: { scenario: d.scenario, frozenAt: d.frozenAt } } : {}),
    cards: u.cards ?? {}, runs: u.runs ?? {}, tasks: u.tasks ?? {}, reports: u.reports ?? {}, notes: u.notes ?? {}, workflowNames: u.workflowNames ?? {},
  }
}

async function dropUndo($: EngineInterface): Promise<void> {
  undoKeptAt = 0
  if ((await heldUndo($)).at > 0) await update($, undo, () => NO_UNDO)
}

// Whether the last clear can be undone now, of what is on show.
async function undoShown($: EngineInterface): Promise<{ isUndo: boolean; kept: Undo }> {
  if (undoKeptAt === 0) return { isUndo: false, kept: NO_UNDO }
  const kept = await heldUndo($)
  return { isUndo: undoOpen(kept, await $.clock.now(), await read($, demo)), kept }
}

// What a clear can forget, as it stands on show. A demo's runs were launched by no call, so
// under a demo no real name is read.
async function clearsWhat($: EngineInterface): Promise<Omit<Undo, 'at' | 'demo'>> {
  const v = await currentView($)
  const w = await currentWords($)
  const names = (await demoOn($)) ? {} : await read($, workflowNames)
  return { cards: v.cards, runs: v.runs, tasks: v.tasks, reports: w.reports, notes: w.notes, workflowNames: names }
}

// A clear made by a press: what it forgot is kept, in place of the last one kept, so it can be
// put back. A clear that forgot nothing leaves the last one as it was.
async function undoable($: EngineInterface, clear: () => Promise<void>): Promise<void> {
  const d = await read($, demo)
  const before = await clearsWhat($)
  await clear()
  const after = await clearsWhat($)
  const cardsGone = lost(before.cards, after.cards)
  const runsGone = lost(before.runs, after.runs)
  const tasksGone = lost(before.tasks, after.tasks)
  // A note goes with what it was said under.
  const isOf = (key: string) => {
    const [kind, ...rest] = key.split(':')
    const id = rest.join(':')
    return kind === 'agent' ? Object.hasOwn(cardsGone, id) : kind === 'run' ? Object.hasOwn(runsGone, id) : kind === 'task' ? Object.hasOwn(tasksGone, id) : false
  }
  const gone: Undo = {
    at: await $.clock.now(),
    ...(d.scenario ? { demo: { scenario: d.scenario, frozenAt: d.frozenAt } } : {}),
    cards: cardsGone, runs: runsGone, tasks: tasksGone,
    reports: lost(before.reports, after.reports, id => Object.hasOwn(cardsGone, id)),
    notes: lost(before.notes, after.notes, isOf),
    workflowNames: lost(before.workflowNames, after.workflowNames),
  }
  if (undoCount(gone) === 0) return
  await update($, undo, () => gone)
  undoKeptAt = gone.at
}

// Puts back what the last clear forgot, under what is there now: an id that is back already
// stays as it is. It is one undo per clear, and only of what is on show: a real clear's undo
// under a demo, or a demo's after the demo was turned off or on, does nothing.
async function undoClear($: EngineInterface): Promise<void> {
  const u = await heldUndo($)
  if (u.at <= 0) return
  const now = await $.clock.now()
  const d = await read($, demo)
  undoKeptAt = 0
  await update($, undo, () => NO_UNDO)
  if (!undoOpen(u, now, d)) return
  const v = await currentView($)
  const back = <T,>(kept: Record<string, T>, held: Record<string, T>) => Object.fromEntries(Object.entries(kept).filter(([id]) => !Object.hasOwn(held, id)))
  const cardsBack = back(u.cards, v.cards)
  const runsBack = back(u.runs, v.runs)
  const tasksBack = back(u.tasks, v.tasks)
  const isBack = (key: string) => {
    const [kind, ...rest] = key.split(':')
    const id = rest.join(':')
    return kind === 'agent' ? Object.hasOwn(cardsBack, id) : kind === 'run' ? Object.hasOwn(runsBack, id) : Object.hasOwn(tasksBack, id)
  }
  const merged = <T,>(kept: Record<string, T>) => (prev: Record<string, T> | undefined) => ({ ...back(kept, prev ?? {}), ...(prev ?? {}) })
  if (Object.keys(cardsBack).length) {
    if (d.scenario) await change($, 'cards', merged(cardsBack))
    else await writeCards($, merged(cardsBack))
  }
  if (Object.keys(runsBack).length) await change($, 'runs', merged(runsBack))
  if (Object.keys(tasksBack).length) await change($, 'tasks', merged(tasksBack))
  const reportsBack = Object.fromEntries(Object.entries(u.reports).filter(([id]) => Object.hasOwn(cardsBack, id)))
  // Back in before the reports kept since, so the newest REPORTS_KEPT still stay.
  if (Object.keys(reportsBack).length) await change($, 'reports', prev => Object.fromEntries(Object.entries(merged(reportsBack)(prev)).slice(-REPORTS_KEPT)))
  const notesBack = Object.fromEntries(Object.entries(u.notes).filter(([key]) => isBack(key)))
  if (Object.keys(notesBack).length) await change($, 'notes', merged(notesBack))
  // A demo's clear kept no real name.
  if (!d.scenario && Object.keys(u.workflowNames).length) await update($, workflowNames, merged(u.workflowNames))
  // Nothing came back when every id it kept is in use again: then there is nothing to say.
  const restored = seen(cardsBack).length + Object.keys(tasksBack).length
  if (restored > 0) $.ui.toast(`restored ${restored}`)
}

// ---------- a version's leftovers cleaned, and runs and tasks noted and ended ----------

// What an earlier version kept is cleaned once, as a session starts: its agents, its workflows
// and its tasks. Nothing is written where nothing changed.
async function tidyKept($: EngineInterface): Promise<void> {
  const heldCards = await read($, cards)
  if (tidied(heldCards, tidyCard) !== heldCards) await writeCards($, prev => tidied(prev, tidyCard))
  const heldRuns = await read($, runs)
  if (tidied(heldRuns, tidyRun) !== heldRuns) await update($, runs, prev => tidied(prev, tidyRun))
  const heldTasks = await read($, tasks)
  if (tidied(heldTasks, tidyTask) !== heldTasks) await update($, tasks, prev => tidied(prev, tidyTask))
  // A report is kept while its agent has a card. One whose card went with an earlier version's
  // clear is forgotten here.
  const heldReports = await read($, reports)
  const known = await read($, cards)
  if (tidyReports(heldReports, known) !== heldReports) await update($, reports, prev => tidyReports(prev, known))
  // What the records delivered, and how the last answer went, as this version reads them.
  const heldTold = await read($, told)
  if (tidyTold(heldTold) !== heldTold) await update($, told, prev => tidyTold(prev))
  const heldExported = (await read($, exported)) as Partial<Exported> | undefined
  if (typeof heldExported?.ok !== 'boolean' || typeof heldExported.at !== 'number') await update($, exported, () => NOT_EXPORTED)
  // The session's own figures, when what is kept is not of their shape, and what is drawn of
  // them made to agree with them. Only with `usage` on: off, neither is read.
  if (limits.usage) {
    const heldUsage = await read($, usage)
    const tidy = tidyUsage(heldUsage)
    if (tidy !== heldUsage) await update($, usage, () => NO_USAGE)
    await showUsage($, tidy)
  }
}

// A launched workflow answers with its task id, which is what stops it: a run id is not. From
// that answer the run is live. Word of its end reaches the main session alone, so only a run
// launched there is: any other goes by its agents.
async function noteRun($: EngineInterface, e: { tool: string; agentId?: string; tool_use_id?: string }, answer: { result?: unknown }): Promise<void> {
  if (e.tool !== 'Workflow') return
  const { runId, taskId, workflowName } = (answer.result ?? {}) as { runId?: string; taskId?: string; workflowName?: string }
  if (!runId || !taskId) return
  const now = await $.clock.now()
  await update($, runs, prev => {
    const run = own(prev, runId)
    const callId = e.tool_use_id || run?.callId
    const launched: Run = { id: runId, name: kept(workflowName, KEEP.run) || kept(run?.name, KEEP.run) || 'workflow', startedAt: run?.startedAt ?? now, taskId, ...(callId ? { callId } : {}) }
    return { ...prev, [runId]: e.agentId === undefined ? { ...launched, live: true } : launched }
  })
}

// Word that live runs are over: a notification, which says how; a turn-end list that no longer
// holds them; the engine taking a stop asked for here. A run halted before that word came ended
// when it was halted, and, unless the word says how, as it was taken: stopped.
async function endRuns($: EngineInterface, isOver: (r: Run) => boolean, how: (r: Run) => string | undefined = () => undefined): Promise<void> {
  const ends = (r: Run) => r.live === true && isOver(r)
  if (!Object.values(await read($, runs)).some(ends)) return
  const now = await $.clock.now()
  await update($, runs, prev => Object.fromEntries(Object.entries(prev).map(([id, r]) => {
    if (!ends(r)) return [id, r]
    const said = how(r)
    const word = said === 'done' || said === 'failed' || said === 'stopped' ? said : r.haltedAt !== undefined ? 'stopped' : undefined
    const ended: Run = { ...bare(r), endedAt: r.haltedAt ?? now }
    return [id, word ? { ...ended, ended: word } : ended]
  })))
}

// A workflow stopped from Claude Code's own screens sends no word of its end: its agents are
// cut short, and that is all there is to hear. So a run still going is taken as stopped when
// the last thing at work for it is cut short: one of its own agents, or a second try of one. A
// loop whose run is unknown halts only a run with an agent that no second try took over from,
// and that ended without an answer, or throttled with the time for its second try to show up
// gone by: only such a run can have a second try at work unseen. A second try that takes over
// from the cut before the halt lands holds it off.
async function haltRuns($: EngineInterface, loops: Loops, cut: Cut): Promise<void> {
  // A loop outside every workflow says nothing of one.
  if (cut.runId === '') return
  const known = seen(await read($, cards))
  const atWork = new Set([...known.filter(k => k.status === 'running').map(k => k.runId), ...[...loops.tries.values()].map(t => t.runId)])
  const isUnanswered = (k: Card) => !loops.replaced.has(k.id) && (k.status === 'stopped' || k.status === 'failed' || (isThrottled(k) && cut.at - k.endedAt > THROTTLE_MS + RETRY_MS))
  const unanswered = new Set(known.filter(isUnanswered).map(k => k.runId))
  const halts = (r: Run) => isGoing(r) && !atWork.has(r.id) && (cut.runId === undefined ? unanswered.has(r.id) : r.id === cut.runId)
  if (cut.takenBy !== undefined || !Object.values(await read($, runs)).some(halts)) return
  await update($, runs, prev => {
    if (cut.takenBy !== undefined) return prev
    cut.halted = Object.values(prev).filter(halts).map(r => r.id)
    return Object.fromEntries(Object.entries(prev).map(([id, r]) => [id, halts(r) ? { ...r, haltedAt: cut.at } : r]))
  })
}

// A second try's run was not stopped, and goes on: what the cut it took over from halted is
// lifted, and so is any halt of the run it works for.
async function liftFor($: EngineInterface, cut: Cut): Promise<void> {
  const ids = new Set([...cut.halted, ...(cut.runId ? [cut.runId] : [])])
  const lifts = (r: Run) => ids.has(r.id) && r.live === true && r.haltedAt !== undefined
  if (!Object.values(await read($, runs)).some(lifts)) return
  await update($, runs, prev => Object.fromEntries(Object.entries(prev).map(([id, r]) => [id, lifts(r) ? { ...bare(r), live: true } : r])))
}

// The first requests whose spawns have all landed are told apart: a loop its spawn named is a
// new agent, and one still unnamed a second try. Either can have been cut short meanwhile.
async function toldApart($: EngineInterface, loops: Loops): Promise<void> {
  const ready = [...loops.waiting].filter(([, w]) => w.on.every(n => !loops.spawning.has(n)))
  if (ready.length === 0) return
  const all = await read($, cards)
  for (const [id, w] of ready) {
    loops.waiting.delete(id)
    const taken = own(all, id)?.spawned ? undefined : takeOver(loops, all, id, w.at)
    if (w.isOver) loops.tries.delete(id)
    if (taken) await inTurn(() => liftFor($, taken))
    if (w.cutAt !== undefined) {
      const cut = cutShort(loops, all, id, w.cutAt)
      await inTurn(() => haltRuns($, loops, cut))
    }
  }
}

// A shell or monitor that went to the background answers with its task id. Ctrl+B and a
// timeout send a shell there too, so the answer decides, not the call's flag.
async function noteTask($: EngineInterface, e: { tool: string; agentId?: string }, answer: { result?: unknown }): Promise<void> {
  if (e.tool !== 'Bash' && e.tool !== 'Monitor') return
  const { backgroundTaskId, taskId, backgroundEndsWithFinalResponse } = (answer.result ?? {}) as { backgroundTaskId?: string; taskId?: string; backgroundEndsWithFinalResponse?: boolean }
  const id = backgroundTaskId ?? taskId
  if (!id) return
  const input = e as unknown as { description?: string; command?: string }
  const now = await $.clock.now()
  const described = kept(input.description, KEEP.task)
  const label = described || kept(input.command, KEEP.task) || e.tool
  const task: Task = { id, kind: e.tool === 'Monitor' ? 'monitor' : 'shell', label, status: 'running', startedAt: now, endedAt: 0 }
  // Only a description may leave the machine as its name: a command never does.
  if (described) task.named = true
  // The engine ends some shells at their caller's final answer, with no notification, and the
  // call's answer says which. Only an agent's end can be seen, so that is kept for a task an
  // agent started and for no other.
  if (e.agentId !== undefined) {
    task.ownerId = e.agentId
    if (backgroundEndsWithFinalResponse === true) task.endsWithOwner = true
  }
  await update($, tasks, prev => ({ ...prev, [id]: task }))
}

export { clearAgents, clearTasks, cutShort, dropUndo, ENDED, endedAs, endRuns, forgetNotes, haltRuns, inTurn, isThrottled, liftFor, listedAs, lost, noLoops, note, noteRun, noteTask, setUndoKeptAt, stopSaid, stopTask, swept, takeOver, tidyKept, toldApart, undoable, undoClear, undoKeptAt, undoShown }
export type { Cut, Loops }
