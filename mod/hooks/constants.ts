// The fixed numbers and words the rest reads: times and lengths, the room of the rows and
// the band, and the labels of the pane's buttons.

const MINUTE = 60 * 1000
const ORPHAN_MS = 60 * 1000
// How soon after a workflow's agents were cut short a loop no spawn named must ask for a
// response to count as one of them started again.
const RETRY_MS = 10 * 1000
// How long the engine waits before it starts again a workflow agent whose answer came
// throttled, with no stop reason. That second try too has a new id and no spawn.
const THROTTLE_MS = 45 * 1000
const TIP_STEP_MS = 30 * 1000
const TRACE_LEN = 8
const DEMO_LOG_LEN = 4
// The demo's own lines say that nothing was sent, then what was pressed. They are fitted to the
// dock, the narrowest pane a terminal docks, so the name of what was pressed is what gives way.
const DEMO_SAYS = 'DEMO · nothing sent · '
const DEMO_LINE = 39
const MAX_DEPTH = 3
const ROW_STEP = 11
// A folded workflow shows this many of its failed agents, then a count of the rest.
const FAILED_SHOWN = 3
// A failed row says why beside its name from this width, given this much room.
const WHY_FROM = 56
const WHY_ROOM = 8
// What needs the person, named in the band before its open button: a failed agent in this many
// cells, and a quiet one, which also says for how long, in fewer.
const NEED_NAME = 18
const NEED_QUIET_NAME = 14
// A name cut shorter than this says too little: the band gives a count instead, and a row
// gives up its figures.
const NAME_MIN = 6
// What the terminal spends on a real button beyond its label, and the room kept clear between the
// band's cells and what ends it: the need, or the open button.
const BUTTON_CHROME = 4
const BAND_GAP = 2
// Every row starts with its state mark and the gap after it.
const GUTTER = 2
// The token and time columns are never narrower than this, so the figures rarely move.
const TOK_MIN = 4
const TIME_MIN = 3
// A row names its model's family from this width.
const FAMILY_FROM = 56
// Tokens carry their unit while every name still gets this many cells.
const NAME_ROOM = 18
// Desktop's name column holds a name of up to this many cells, and no wider, so in a wide pane
// the figures stay by the names and the room to spare ends the row.
const NAME_CAP = 40
// Desktop's name column is this many cells wider than its names, room to spare where it has it,
// as the figures' columns have: a name heavy in wide letters runs past its count of cells there.
const NAME_SPARE = 2
const UNIT = ' tok'
// Desktop lays a Box's width out in cells of its code font, about 7.55 CSS px each, and draws a
// row's words in a proportional face, where no count of characters lines anything up. So there
// each column is a Box of fixed width, wide enough for the longest value it takes in that face
// (`monitor`, `1.00B` or `1.00B tok`, `3h01m`, `stop all`) with a little to spare, and the name
// takes what it needs of the room that is left.
export const DESK_COLUMNS = { family: 8, tok: 6, tokUnit: 9, time: 7, control: 8 }
const STOP = 'stop'
const STOP_ALL = 'stop all'
const CLEAR = 'clear'
const UNDO = 'undo'
// The band's last button, and the idle row's one: it opens the pane.
const OPEN = 'open'
// The cells between the band's open button and its clear, as between the finished group and its own.
const CLEAR_GAP = 2
// The cells between the need and the open button. The need, the open button and the clear share
// one Box, so the two gaps are one.
const NEED_GAP = CLEAR_GAP
const DEMO_MENU = 'demo'
const NEXT_CASE = 'next demo'
// How a workflow's agent names its run.
const IN_RUN = 'in ⟁ '
// The fold of an agent's report is kept with the others, under its id after this.
const FOUND = 'found:'
// The pane's id, for a press or a command that opens the pane. `hooks/pane.tsx` makes its own, for
// its hook's filter, which the state scan reads only from a const of that file.
const PANE = 'skyggn'

export { BAND_GAP, BUTTON_CHROME, CLEAR, CLEAR_GAP, DEMO_LINE, DEMO_LOG_LEN, DEMO_MENU, DEMO_SAYS, FAILED_SHOWN, FAMILY_FROM, FOUND, GUTTER, IN_RUN, MAX_DEPTH, MINUTE, NAME_CAP, NAME_MIN, NAME_ROOM, NAME_SPARE, NEED_GAP, NEED_NAME, NEED_QUIET_NAME, NEXT_CASE, OPEN, ORPHAN_MS, PANE, RETRY_MS, ROW_STEP, STOP, STOP_ALL, THROTTLE_MS, TIME_MIN, TIP_STEP_MS, TOK_MIN, TRACE_LEN, UNDO, UNIT, WHY_FROM, WHY_ROOM }
