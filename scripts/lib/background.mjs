// Reading the background check's screens, and what its proofs come to.

// The state mark on the pane's row for the task of that name, or '' when no row names it. Only
// the pane, right of the bar, is read: the transcript on the left names the same task after a
// bullet that looks like the running mark.
export function markOf(screen, name) {
  const rows = screen.split('\n').filter(line => line.includes('│')).map(line => line.slice(line.indexOf('│') + 1))
  return /^\s*([●■□✓✕])/.exec(rows.find(row => row.includes(name)) ?? '')?.[1] ?? ''
}

// The tasks' fold as the pane says it: the `finished (n)` line under `background tasks`, how many
// ended tasks stand behind it and whether it is open. Nothing when the pane has no such line. The
// agents' own finished line reads the same and stands above the tasks' heading: it is never taken.
export function tasksFold(screen) {
  const rows = screen.split('\n').filter(line => line.includes('│')).map(line => line.slice(line.indexOf('│') + 1))
  const head = rows.findIndex(row => /^\s*background tasks \(\d+\)/.test(row))
  if (head < 0) return undefined
  for (const row of rows.slice(head + 1)) {
    const m = /^\s*([▸▾]) finished \((\d+)\)/.exec(row)
    if (m) return { isOpen: m[1] === '▾', count: Number(m[2]), words: `finished (${m[2]})` }
  }
  return undefined
}

// Opens the tasks' fold with a real press on its line, once it holds `count` ended tasks, and waits
// until it reads open: a task that ended well stands behind it, so its row is read only after this.
// The press lands on the tasks' line, not on the agents' one of the same words above it. The pane
// has just been laid out anew when a task ends, and a press in that moment can fall on nothing (seen
// on the real engine): so the screen is read again after a pause, and a press that opened nothing
// is made again, three times at most.
export async function openTasksFold(session, count, ms = 15000) {
  const held = () => session.until(s => tasksFold(s)?.count === count, ms, `the tasks' fold to hold ${count}`)
  let screen = await held()
  for (let tries = 0; tries < 3 && !tasksFold(screen).isOpen; tries++) {
    await new Promise(done => setTimeout(done, 600))
    screen = await held()
    if (tasksFold(screen).isOpen) break
    const lines = screen.split('\n')
    const head = lines.findIndex(line => /│\s*background tasks \(\d+\)/.test(line))
    const words = tasksFold(screen).words
    const row = lines.findIndex((line, i) => i > head && line.includes('│') && line.indexOf(words, line.indexOf('│') + 1) >= 0)
    const column = lines[row].indexOf(words, lines[row].indexOf('│') + 1)
    await session.click([...lines[row].slice(0, column)].length + 2, row + 1)
    try {
      screen = await session.until(s => tasksFold(s)?.isOpen === true, tries < 2 ? 4000 : ms, "the tasks' fold to open at a press")
    } catch (err) {
      if (tries === 2) throw err
    }
  }
  return screen
}

// What a check's proofs come to: one that failed fails the check, and is the one to read about.
export function verdict(proofs) {
  const all = Object.values(proofs)
  const failed = all.filter(proof => proof.status === 'failed')
  return { status: failed.length ? 'failed' : 'passed', why: (failed.length ? failed : all).map(proof => proof.why).join('; '), proofs }
}
