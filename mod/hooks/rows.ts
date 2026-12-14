// The pane's rows as data: facts packed into lines, and the columns a table of rows takes.
import { GUTTER, NAME_CAP, NAME_MIN, NAME_ROOM, NAME_SPARE, TIME_MIN, TOK_MIN, UNIT, WHY_FROM, WHY_ROOM } from './constants'
import { cells, fit } from './text'

// ---------- layer 1: the rows, as data ----------

// Facts joined into lines of at most `room` cells, broken only between two facts, so a narrow
// pane cuts none of them. A fact wider than the room stands alone, for the surface to cut.
export function packed(facts: string[], room: number, joiner = ' · '): string[] {
  const lines: string[] = []
  for (const fact of facts) {
    const last = lines[lines.length - 1]
    if (last !== undefined && cells(last) + cells(joiner) + cells(fact) <= room) lines[lines.length - 1] = `${last}${joiner}${fact}`
    else lines.push(fact)
  }
  return lines
}

// What a row says, before it is fitted. `lead` stands before the name in its button: the tree
// and the caret. `after` is what the name's column must also hold on this row, in cells: a
// workflow's count and its stop.
export type RowSpec = { lead: string; name: string; after?: number; why?: string; family?: string; tok?: string; time: string }

// One row fitted: its button's label, the why that fits beside it (or, in fixed columns, on a
// line of its own under the name), and whether the table has room for its figures at all.
export type RowFit = { label: string; why: string; hasFigures: boolean }

// The columns every row shares, in cells, and each row fitted to them. `trail` is the room kept
// after the last column, its gap included.
export type Table = { name: number; spare?: number; family: number; tok: number; time: number; trail: number; hasUnit: boolean; rows: RowFit[] }

// Columns of fixed width, as Desktop's are: the family, the tokens bare and with their unit, the time.
export type Fixed = { family: number; tok: number; tokUnit: number; time: number }

// The table a list of rows shares, in `cols` cells: the mark, the name's column, then the
// family word, the tokens and the time, each as wide as its widest. The name's column is no
// wider than its rows need, so the figures stand close to the names. Too narrow, a name is cut
// before a figure goes, and a row whose name would fall under NAME_MIN keeps its name and gives
// up its figures: its name is then cut only to what the pane has left. Tokens carry their unit
// while every name still gets NAME_ROOM cells. `trail` is room kept clear after the last
// column. With `fixed` the figures' columns take those widths, the name's column is as wide as
// its widest row with the name held to NAME_CAP cells, its box `spare` cells wider where there
// is room, and a failed row's why is fitted to the line under it. Pure, so a test can ask it
// directly.
export function tableFor(rows: RowSpec[], cols: number, at: { hasFamily: boolean; time?: number; trail?: number; fixed?: Fixed }): Table {
  const fixed = at.fixed
  const widest = (texts: (string | undefined)[], least: number) => Math.max(least, ...texts.map(t => cells(t ?? '')))
  const column = (width: number) => (width ? width + 1 : 0)
  const trail = at.trail ?? 0
  const time = fixed ? fixed.time : widest(rows.map(r => r.time), at.time ?? TIME_MIN)
  const hasTok = rows.some(r => r.tok !== undefined)
  const bare = !hasTok ? 0 : fixed ? fixed.tok : widest(rows.map(r => r.tok), TOK_MIN)
  const family = !at.hasFamily ? 0 : fixed ? (rows.some(r => r.family !== undefined) ? fixed.family : 0) : widest(rows.map(r => r.family), 0)
  const unit = fixed ? fixed.tokUnit - fixed.tok : cells(UNIT)
  const roomWith = (more: number) => cols - GUTTER - column(family) - column(bare ? bare + more : 0) - column(time) - trail
  const held = (r: RowSpec) => cells(r.lead) + (r.after ?? 0)
  const isSeated = rows.map(r => roomWith(0) - held(r) >= Math.min(NAME_MIN, cells(r.name)))
  const seated = rows.filter((_, i) => isSeated[i])
  const hasUnit = bare > 0 && seated.length > 0 && seated.every(r => roomWith(unit) - held(r) >= NAME_ROOM)
  const room = roomWith(hasUnit ? unit : 0)
  const isSaid = !fixed && cols >= WHY_FROM
  const natural = (r: RowSpec) => held(r) + cells(r.name) + (isSaid && r.why ? 1 + cells(r.why) : 0)
  const name = Math.min(room, Math.max(0, ...seated.map(fixed ? r => held(r) + Math.min(cells(r.name), NAME_CAP) : natural)))
  return {
    name, ...(fixed ? { spare: Math.max(0, Math.min(NAME_SPARE, room - name)) } : {}), family, tok: bare ? bare + (hasUnit ? unit : 0) : 0, time, trail, hasUnit,
    rows: rows.map((r, i) => {
      const hasFigures = isSeated[i] === true
      // A row without its figures still keeps the control's place on Desktop, so its name has
      // the row less that place.
      const label = `${r.lead}${fit(r.name, (hasFigures ? name : cols - GUTTER - (fixed ? trail : 0)) - held(r))}`
      if (fixed) return { label, why: r.why ? fit(r.why, Math.max(NAME_MIN, cols - GUTTER - cells(r.lead))) : '', hasFigures }
      const whyRoom = hasFigures ? name - cells(label) - (r.after ?? 0) - 1 : 0
      return { label, why: isSaid && r.why && whyRoom >= WHY_ROOM ? fit(r.why, whyRoom) : '', hasFigures }
    }),
  }
}

// Whether every workflow's count may be said in words: each run's row, given the longer count,
// still seats its figures and keeps NAME_ROOM cells of its name, or all of a shorter one. One
// answer for the whole table, so every workflow row reads the same way.
export function roomForWords(rows: RowSpec[], table: Table): boolean {
  return rows.every((r, i) => r.after === undefined || (table.rows[i]?.hasFigures === true && table.name - cells(r.lead) - r.after >= Math.min(NAME_ROOM, cells(r.name))))
}
