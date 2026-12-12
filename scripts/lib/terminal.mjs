// What a terminal capture must hold, how it is cut down to the mod's own regions, and where on
// it the band's buttons stand. The regions are the pane, docked right of the bar or seated
// inline between two, and the band above the prompt. Claude Code's welcome text, version and
// hints are left out, so an update of theirs does not read as a change of ours.

// Where the legend's capture is taken: a width under the 110 columns a dock needs, at the
// height the other captures are taken at. The pane is then seated in a box above the prompt.
export const INLINE = { width: 80, height: 44 }

// The rows boxRows takes Claude Code to give that box at INLINE's 80 columns: a third of the
// terminal's, less its frame (6 at 24 rows, 10 at 36, 12 at 44, 14 at 50; the terminal spec holds them).
export function boxRows(height) {
  return Math.floor(height / 3) - 2
}

// The captures one check takes, by name, and what each must show before it is compared with its
// reference or kept as one: the shape of the pane and of the band, not their every cell.
export const requiredLines = {
  // /skyggn-demo mixed as it opens: the banner and its way out, the bars, a workflow's row with
  // its count, a failed agent as a row of its own, the fold, the look fold shut, the foot with its
  // presses in their brackets, and the band's one row naming the failures in theirs before its open button.
  'demo-mixed': [
    /DEMO · fake agents +\[ end demo \]/, /◈ skyggn DEMO +\S/, /^● ▸ ⟁ nightly\S* 2\/4 ✕1 /m, /^✕ +▸ Audit b/m, /▸ finished \(\d+\) +clear/,
    /^▸ look$/m, /skyggn \d+\.\d+\.\d+/, /\[ tour \]/, /demo: everything ▾ +\[ next demo \]$/m, /^◈ DEMO 5 agents live .*\[ ✕ 2 failed \] {2}\[ open \]/m,
  ],
  // /skyggn-demo nested with its first row opened by a click: the summary, the buttons, the
  // last call and the counters, under a band with nothing to name.
  'demo-row-open': [
    /DEMO · fake agents +\[ end demo \]/, /^● ▾ Plan the migration/m, /Plan · background · 14 steps/, /\[ transcript \] \[ message \] \[ stop \]/,
    /▸ last +Agent +Check schema/, /context 53k · out 9\.1k/, /^● └ ▸ Check schema drift/m, /^◈ DEMO 2 agents live .*\[ open \]/m,
  ],
  // /skyggn-demo mixed with the look fold opened by a click: in the terminal one dim line in place
  // of the backdrop and the picture switches, the open button's row and the prompt's colors above
  // the prompt, the pane's colors, and where more settings are, then the foot.
  'look-open': [
    /DEMO · fake agents +\[ end demo \]/, /◈ skyggn DEMO +\S/, /^▾ look$/m, /^ {2}pictures are drawn outside a terminal$/m, /^ {2}above the prompt$/m,
    /^ {4}open button {5}on · off/m, /^ {4}prompt colors: as pane ▾$/m, /^ {2}the pane$/m, /^ {4}pane colors: grid \(its own\) ▾$/m, /^ {2}more settings are in \/config$/m,
    /skyggn \d+\.\d+\.\d+/, /^◈ DEMO 5 agents live .*\[ ✕ 2 failed \] {2}\[ open \]/m,
  ],
  // /skyggn-demo mixed at 80 columns, seated inline, with the legend opened by a click on the
  // foot: every row of it, the bars' key among them, and the toggle that hides it, inside the box, above the band.
  'legend-inline': [
    /DEMO · fake agents +\[ end demo \]/, /◈ skyggn DEMO +\S/, /^● running$/m, /^◌ quiet: /m, /^✓ done {2}✕ failed {2}■ stopped$/m, /^□ ended, /m,
    /^⟁ a workflow$/m, /^└ started by the agent it sits under$/m, /^2\/4 ✕1 {2}2 of 4 ended, 1 failed$/m, /^140k 7m {2}tokens, time$/m,
    /^▁▄█ tokens ▄▄ model ▄ quiet ▄ failed ▄ ended( {2}max \S+ {2}tallest bar(?:'s tokens|, no cache reads))?$/m, /^\[ hide legend \] +skyggn \d+\.\d+\.\d+/m, /^◈ DEMO 5 agents live /m,
  ],
}

// Where the band's row, or its open button alone, says these words, as the screen cell a click
// must land on to press them: column and row, both counted from 1 as a terminal reports them. Null when no band on
// the screen says them.
export function bandCell(text, words) {
  const rows = text.split('\n')
  const row = rows.findIndex(line => line.startsWith('◈') && line.split('│')[0].includes(words))
  if (row < 0) return null
  // One cell into the words, so the click can't fall on what stands before them.
  return { column: [...rows[row].slice(0, rows[row].indexOf(words))].length + 2, row: row + 1 }
}

export function modRegions(text) {
  const rows = text.split('\n').map(line => line.trimEnd())
  const left = rows.map(line => line.split('│')[0].trimEnd())
  // The dock has a bar on its left alone. A pane seated inline is framed on both sides, a cell in.
  const framed = body => (body.endsWith('│') ? body.slice(1, -1) : body)
  const pane = rows.filter(line => line.includes('│')).map(line => framed(line.slice(line.indexOf('│') + 1)).trimEnd())
  const start = left.findIndex(line => line.startsWith('◈'))
  const band = []
  if (start >= 0) {
    for (const line of left.slice(start)) {
      if (/^─+$/.test(line) || line.includes('/effort')) break
      band.push(line)
    }
  }
  return `${['[pane]', ...pane, '[band]', ...band].join('\n').replace(/\n+(?=\[band\])/, '\n').trim()}\n`
}
