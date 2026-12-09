// The atoms' defaults, and how long an undo stays open: written once, here, for every file that
// declares an atom.
import type { Demo, Exported, Undo, Usage, UsageExtra, UsageShown, View } from '../types'

const NO_UNDO: Undo = { at: 0, cards: {}, runs: {}, tasks: {}, reports: {}, notes: {}, workflowNames: {} }
const UNDO_MS = 30 * 1000
const NOT_EXPORTED: Exported = { ok: true, at: 0 }
const EMPTY_VIEW: View = { cards: {}, runs: {}, tasks: {}, open: [], deep: [], stateFilter: 'all', modelFilter: 'all', sortBy: 'started', confirming: '', composing: '', seenAt: 0, reports: {}, notes: {}, draft: '' }
const NO_DEMO: Demo = { scenario: '', frozenAt: 0, quietMs: 0, hideMs: 0, view: EMPTY_VIEW, log: [] }
const NO_USAGE: Usage = { parts: [], windows: [], history: [] }
const NO_SHOWN: UsageShown = { windows: [] }
const NO_EXTRA: UsageExtra = { parts: [] }

export { EMPTY_VIEW, NO_DEMO, NO_EXTRA, NO_SHOWN, NO_UNDO, NO_USAGE, NOT_EXPORTED, UNDO_MS }
