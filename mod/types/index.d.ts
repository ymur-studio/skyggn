export type AgentState = 'running' | 'done' | 'failed' | 'stopped'

export type Card = {
  id: string
  label: string
  type: string
  model: string
  runId: string
  parentId: string
  background: boolean
  spawned: boolean
  status: AgentState
  startedAt: number
  endedAt: number
  lastSeenAt: number
  steps: number
  tools: number
  toolCounts: Record<string, number>
  busy: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  context: number
  lastTool: string
  trace: string[]
  // The stop reason of the last response to arrive; absent while a request is out.
  lastStop?: string
  // The session's agent list calls it waiting: held on work of its own, or on a plan's approval.
  waiting?: boolean
  // How long it stood ended before it ran again, left out of its elapsed time.
  pausedMs?: number
  // What ended a failed run, as the turn's end said it.
  why?: string
  // The stale rule ended it, with no word of an end: it is only presumed gone.
  presumed?: boolean
  // What it was asked, as its spawn said, and the latest words it wrote. Cleaned and cut.
  task?: string
  said?: string
  // What it is at: a request out, a tool call open since `since` (`text` is the call), or held
  // on work of its own.
  now?: { kind: 'asking' | 'tool' | 'waiting'; text?: string; since: number }
  // The tool calls still open, oldest first, each by its call's id: `now` is the oldest.
  calls?: { id: string; text: string; since: number }[]
  // When the engine took a stop of it asked for here. It ends by its own events.
  stopping?: number
}

// `taskId` is what stops it. `callId`: the Workflow call that launched it, which its name was
// remembered by. `live`: the engine has launched it and has not said it is over, so it can be at
// work with none of its known agents running. `haltedAt`: when the last thing at work for it
// was cut short with no such word, as a stop made outside the pane looks: it is then taken as
// stopped. `endedAt` and `ended`: when word of its end came, and how it ended, which for a run
// halted before that word, with no word of how, is stopped.
export type Run = { id: string; name: string; startedAt: number; taskId?: string; callId?: string; live?: boolean; haltedAt?: number; endedAt?: number; ended?: AgentState }

// A background shell or monitor. 'ended' means it is over, with no word of how.
export type TaskState = AgentState | 'ended'
// `ownerId` is the agent that started it: once the session lists that agent as ended, the task
// is over too. `endsWithOwner`: the engine ends it at that agent's final answer, and sends no
// notification. `named`: its label is the call's description, not its command.
export type Task = { id: string; kind: string; label: string; status: TaskState; startedAt: number; endedAt: number; ownerId?: string; endsWithOwner?: boolean; named?: true }

// Everything the pane draws from. The real one sits in atoms of its own; the demo holds a copy.
export type View = {
  cards: Record<string, Card>
  runs: Record<string, Run>
  tasks: Record<string, Task>
  open: string[]
  deep: string[]
  stateFilter: string
  modelFilter: string
  sortBy: string
  confirming: string
  composing: string
  // When the person last asked to be shown what needs them. A failure that ended by then is seen.
  seenAt?: number
  // Each agent's final report, by its id, kept apart so the cards stay small.
  reports?: Record<string, string>
  // Why a press did nothing, by what it was pressed on (`agent:<id>`, `run:<id>`, `task:<id>`).
  notes?: Record<string, string>
  // The text of a message that was not delivered, kept in the box for the agent `composing` names.
  draft?: string
}

// The demo in force: a scenario of '' is off. Its clock stands still at `frozenAt`, so a demo draws the same every time.
// `picture` is whether the band draws its picture while the demo is on: the setting, unless a step asked otherwise.
// `builtInRows` is set while a demo a step loaded is on: the pane's picture is drawn with its built-in
// rows (`token scale` on, `tokens counted` at all, `floor motion` on), and the person's come back with the demo's end.
export type Demo = { scenario: string; frozenAt: number; quietMs: number; hideMs: number; picture?: boolean; builtInRows?: boolean; view: View; log: string[] }

// What the last clear made by a press forgot, kept so it can be put back: the cards with their
// reports and notes, the runs and the names their launches were remembered by, and the tasks.
// `at` is when it was made, on the session's clock even under a demo, and 0 when none is kept.
// `demo` names the demo it was made in, by its scenario and the time it was loaded; left out,
// the clear was of real state.
export type Undo = {
  at: number
  demo?: { scenario: string; frozenAt: number }
  cards: Record<string, Card>
  runs: Record<string, Run>
  tasks: Record<string, Task>
  reports: Record<string, string>
  notes: Record<string, string>
  workflowNames: Record<string, string>
}

// What skyggn's own records last delivered of each subject (`agent:<id>`, `workflow:<id>`,
// `task:<id>`, `session:<session id>`): its signature, its figures, and when the record was noticed.
// `found`: a digest of the report an ended agent's record carried, only with `otlpReports` on.
// `project` and `startedAt`: a session's only, together or not at all, the project (the last
// segment of its folder) and the start (ms) its record went out with, so a later load names it
// the same.
export type Told = Record<string, { sig: string; figs: string; at: number; found?: string; project?: string; startedAt?: number }>

// How the last answer to a POST of those records went, and when. `at` 0: none has answered yet. A load whose
// `otlpEndpoint` holds an address that does not count, or whose records a web proxy could carry, writes it as not ok,
// for the next load of the thread, and a good answer to a session's point, with no record to go, writes it as ok again.
export type Exported = { ok: boolean; at: number }

// One usage window of the account as the engine last told it: its kind (`five_hour`,
// `seven_day`, a gateway's `spend_limit`), the percent used, and when it resets (ISO 8601).
export type UsageWindow = { kind: string; used: number; resetsAt?: string }

// The session's own figures, as `$.session.usage` last told them, kept in the session alone and
// sent nowhere. `context`: percent of the window in use, absent before the first figure; with a
// breakdown it is the tokens of `parts` summed, over the window the breakdown measures against
// (each listed part is rounded on its own, so they may add up to a tenth or two less). `window`: that window in tokens. `parts`: what fills it, by short name, in
// percent. `buffer`: the percent kept free before it compacts. `windows`: every usage window told,
// in the engine's order. `history`: the context after each of the last 40 turns, oldest first,
// kept across a compaction. `startedAt`: the session's start as the engine tells it, which a
// `/clear` moves, and with it the history is emptied.
export type Usage = { startedAt?: number; context?: number; window?: number; parts: [string, number][]; buffer?: number; windows: UsageWindow[]; history: number[] }

// What the pane and the band draw of those figures, and nothing more: each figure's bar, its
// percent as written, and how near its limit is (0 well, 1 near, 2 alarm); the context's window
// as written, and each usage window's kind and reset. Written only when what is drawn changes, so
// a turn that only adds to the history, or a figure that moves within its whole percent, draws
// nothing again. The reset is kept as told, since its word follows the clock of the draw. The
// context's `isBufferTold` says the room kept free before it compacts is told, and `isPartsTold` that
// its parts are.
export type ShownFigure = { bar: string; percent: string; level: 0 | 1 | 2 }
export type UsageShown = { context?: ShownFigure & { after: string; isBufferTold?: true; isPartsTold?: true }; windows: (ShownFigure & { kind: string; resetsAt?: string })[] }

// What the backdrop's extra labels write of the figures beyond what the pane and the band draw, and
// nothing more: the context window's size in tokens (`window`), its largest three parts by name, each
// a whole percent (a share under 1% kept as 0.5, which is written `<1%`), and the percent kept free
// before it compacts (`buffer`). Written only when one of them changed, and read only by the backdrop,
// only while a label it draws needs one, so a change of them draws neither the pane nor the band.
export type UsageExtra = { window?: number; parts: [string, number][]; buffer?: number }

// What the look fold's presses chose for this thread, kept in the store under its id: the picture
// above the prompt (`band`) and the one in the pane (`pane`) on or off, the pane's colors (a
// palette's name or `custom`), the backdrop's idea or `off`, where its labels stand, how many copies
// it draws, and its colors (`own`, `palette` for as the pane, a palette's name, or `custom`), the
// prompt's colors (`bandColors`: `pane`, a palette's name, or `custom`), and each hue picked by a
// dot, by its name: the backdrop's `context` and `week`, the prompt's `bandAccent` and
// `bandWorkflow`, the pane's `paneAccent`, `paneUsage` and `paneWorkflow`; and the backdrop's extra
// labels ticked (`extras`: a list of `reset`, `five`, `tokens`, `breakdown` and `compact`, each once,
// an empty list ticking none); and the pane's picture rows, each on or off: the token scale
// (`scale`), a pillar's height counting its tokens without cache reads (`fresh`, the `tokens counted`
// row) and the floor's motion (`motion`); and of the backdrop's layer, what plays over the idea
// (`layer`: `own`, `snowfall`, `ring`, `breath`, `gather` or `off`), how much it moves (`life`: `auto` or a number from 0 to 2) and whether it
// keeps moving between turns (`idle`). `labels` is a place's key, or `pointer` for the figures that come
// to a resting pointer; `dwell` is how long it rests for them (`quick`, `normal` or `slow`). Unset, a default made in the look fold decides, else the option, else the
// built-in. `off` is `/skyggn off` in this thread, kept with its picks and never in a default.
export type Chosen = {
  off?: boolean
  band?: boolean
  pane?: boolean
  palette?: string
  backdrop?: string
  labels?: string
  dwell?: string
  copies?: string | number
  extras?: string[]
  colors?: string
  context?: string
  week?: string
  bandColors?: string
  bandAccent?: string
  bandWorkflow?: string
  paneAccent?: string
  paneUsage?: string
  paneWorkflow?: string
  scale?: boolean
  fresh?: boolean
  motion?: boolean
  layer?: string
  life?: string | number
  idle?: boolean
}

// What the backdrop's layer is told of the session: how much is at work (`busy`, 0 at rest, a quarter
// for the main turn and a quarter for each agent, 1 at most), and whether Claude waits for the person's
// answer to a question (`isAsking`). Written once a second at most, only while a layer is drawn and
// only when one of them changed, and read only by the backdrop, so a change draws neither the pane nor
// the band.
export type Pulse = { busy: number; isAsking: boolean }

// What has gathered in the thread, for a layer of the backdrop that shows it: for how many minutes it has been open,
// the time the machine slept left out, and how many turns of the main loop have ended. Written whether or not such a
// layer is drawn, at a turn's end and each quarter of an hour, never less than what stands there, and read by the
// backdrop alone, so a change draws neither the pane nor the band.
export type Gathered = { minutes: number; turns: number }

export type Outcome = { result: 'pass' | 'fail' | 'skip'; note: string }

// Where the walkthrough stands. `stage` is 'intro' before Run, 'ran' after.
export type Walk = { active: boolean; mode?: 'tour' | 'eyes' | 'all'; index: number; stage: 'intro' | 'ran'; results: Record<string, Outcome> }

declare module 'claude-code' {
  interface PluginState {
    skyggn: {
      cards: Shaped<Record<string, Card>>
      runs: Shaped<Record<string, Run>>
      tasks: Record<string, Task>
      workflowNames: Record<string, string>
      open: string[]
      deep: string[]
      stateFilter: string
      modelFilter: string
      sortBy: string
      confirming: string
      composing: string
      seenAt: number
      ran: boolean
      reports: Record<string, string>
      notes: Record<string, string>
      draft: string
      loadedAt: number
      undo: Undo
      told: Told
      exported: Exported
      demo: Shaped<Demo>
      walk: Shaped<Walk>
      usage: Shaped<Usage>
      usageShown: Shaped<UsageShown>
      usageExtra: Shaped<UsageExtra>
      pulse: Pulse
      gathered: Gathered
      chosen: Chosen
    }
  }
}
