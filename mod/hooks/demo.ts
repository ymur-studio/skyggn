// A demo loaded and wiped, what a press on a fake agent would have done, and the walkthrough or
// tour that ends with one.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { Walk } from '../types'
import { DEFAULT_SCENARIO, demoCards, demoReports, demoRuns, demoTasks, scenarioById } from './scenarios'
import type { StepOptions } from './scenarios'
import { DEMO_LINE, DEMO_LOG_LEN, DEMO_SAYS, NAME_MIN } from './constants'
import { EMPTY_VIEW, NO_DEMO } from './defaults'
import { limits, minutes } from './options'
import { cells, fit, oneLine } from './text'
import { clip, KEEP, kept } from './view'
import { demoOn } from './state'
import { dropUndo } from './changes'

// The demo keeps its own copy of everything the pane reads, in this one atom. Real events
// and the poller only ever touch the real atoms, so fake agents can't reach a real count,
// and turning the demo off leaves the real view exactly as it stood.
const demo = atom({ plugin: 'skyggn', key: 'demo' } as const, NO_DEMO, { shape: 'demo-1' })
const walk = atom({ plugin: 'skyggn', key: 'walk' } as const, { active: false, index: 0, stage: 'intro', results: {} } as Walk, { shape: 'walk-1' })

// ---------- a demo loaded and wiped, and what a press on a fake agent would have done ----------

// A demo turned on or off takes the last clear's undo with it: it was of what is no longer on show.
async function wipeDemo($: EngineInterface): Promise<void> {
  // Only a demo going away takes the undo with it: one made on real state outlives a wipe of none.
  if ((await read($, demo)).scenario) await dropUndo($)
  await update($, demo, () => NO_DEMO)
}

async function loadDemo($: EngineInterface, scenario: string, options: StepOptions = {}): Promise<boolean> {
  const s = scenarioById(scenario)
  if (!s) return false
  const frozenAt = await $.clock.now()
  const quietMs = minutes(options.quietMinutes, limits.quietMs)
  const hideMs = minutes(options.hideAfterMinutes, limits.hideMs)
  // Kept only when a step asks for it, so a demo otherwise follows the setting as it changes.
  const picture = typeof options.bandPicture === 'boolean' ? options.bandPicture : undefined
  // A step's demo draws the pane's picture with its built-in rows, as it carries the band's picture.
  const builtInRows = options.builtInRows === true ? true : undefined
  const view = { ...EMPTY_VIEW, cards: demoCards(s, frozenAt, quietMs), runs: demoRuns(s, frozenAt), tasks: demoTasks(s, frozenAt), reports: demoReports(s) }
  await dropUndo($)
  await update($, demo, () => ({ scenario, frozenAt, quietMs, hideMs, picture, builtInRows, view, log: [] }))
  return true
}

// What a press on a fake agent would have done. Nothing leaves the mod. The pane keeps a short
// line of it: what was pressed, as `verb`, and on what. A `name` is cut to what the line has
// left of the dock's width, and an id is said whole. The toast says the call in full.
async function wouldHave($: EngineInterface, pressed: { verb: string; id?: string; name?: string }, call: string): Promise<void> {
  const room = DEMO_LINE - cells(DEMO_SAYS) - cells(pressed.verb) - 1
  const what = pressed.name === undefined ? oneLine(pressed.id ?? '') : fit(oneLine(pressed.name), Math.max(NAME_MIN, room))
  // The line is kept and drawn, and the call can carry what a person typed: both are cleaned and cut.
  const line = kept(`${pressed.verb} ${what}`, KEEP.line)
  await update($, demo, d => ({ ...d, log: [...d.log, line].slice(-DEMO_LOG_LEN) }))
  $.ui.toast(`DEMO: nothing was sent. Would have called ${clip(kept(call, KEEP.line), 100)}`)
}

async function endWalk($: EngineInterface): Promise<void> {
  await update($, walk, w => ({ ...w, active: false }))
  await wipeDemo($)
}

// A person's way out of a demo: the banner's button, and /skyggn-demo off. A tour or an eye
// check stands on its demo and ends with it, so its card is never left over real agents. The
// full walkthrough goes on: its steps turn the demo off themselves.
async function endDemo($: EngineInterface): Promise<void> {
  const w = await read($, walk)
  if (w.active && (w.mode === 'tour' || w.mode === 'eyes') && (await demoOn($))) await endWalk($)
  else await wipeDemo($)
}

// The tour's last card offers the demo it showed in parts, whole. The tour is over either way.
async function endTourOnDemo($: EngineInterface): Promise<void> {
  await update($, walk, w => ({ ...w, active: false }))
  await loadDemo($, DEFAULT_SCENARIO)
}

export { endDemo, endTourOnDemo, endWalk, loadDemo, wipeDemo, wouldHave }
