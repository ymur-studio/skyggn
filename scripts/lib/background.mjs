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
// The press lands on the tasks' line, not on the agents' one of the same words above it, and is the
// session's own (`session.press`): made once the pane stands still, since the pane has just been laid
// out anew when a task ends, and made again only while the fold still reads shut.
export async function openTasksFold(session, count, ms = 15000) {
  const screen = await session.until(s => tasksFold(s)?.count === count, ms, `the tasks' fold to hold ${count}`)
  if (tasksFold(screen).isOpen) return screen
  const at = async () => {
    const lines = session.capture().split('\n')
    const head = lines.findIndex(line => /│\s*background tasks \(\d+\)/.test(line))
    const words = head < 0 ? undefined : tasksFold(lines.join('\n'))?.words
    const row = words === undefined ? -1 : lines.findIndex((line, i) => i > head && line.includes('│') && line.indexOf(words, line.indexOf('│') + 1) >= 0)
    if (row < 0) throw new Error(`the pane has no tasks' fold to press. Screen:\n${lines.join('\n')}`)
    const column = lines[row].indexOf(words, lines[row].indexOf('│') + 1)
    await session.click([...lines[row].slice(0, column)].length + 2, row + 1)
  }
  return session.press(tasksFold(screen).words, s => tasksFold(s)?.isOpen === true, "the tasks' fold to open at a press", { lost: s => tasksFold(s)?.isOpen === false, at })
}

// What a check's proofs come to: one that failed fails the check, and is the one to read about.
export function verdict(proofs) {
  const all = Object.values(proofs)
  const failed = all.filter(proof => proof.status === 'failed')
  return { status: failed.length ? 'failed' : 'passed', why: (failed.length ? failed : all).map(proof => proof.why).join('; '), proofs }
}
