// What the clock alone changes in what is drawn, so the poller draws again only for that.
import type { View } from '../types'
import { fmtAge } from './text'
import { elapsed, runLive, seen, shown } from './view'
import { bandHidden } from './band'

// What the clock alone changes in what the band and the pane draw, in their own words: each time
// they tell by the shown clock, and each state the true clock decides (quiet, the band
// hidden). The pictures tell no time: a tip or a readout says who, the model and the state.
// Anything else changes only by a write, and a write draws again by itself. So two clocks that
// say the same here draw the same, and a tick between them has nothing to redraw. Pure, so a
// test can ask it directly.
export function clockSays(v: Pick<View, 'cards' | 'runs' | 'tasks' | 'sortBy'>, at: { now: number; shownAt: number; quietMs: number; hideMs: number; isDemo: boolean; isUndo: boolean }): string {
  const all = seen(v.cards)
  const since = (from: number) => fmtAge(at.shownAt - from)
  const says: string[] = [bandHidden(v, at.now, at.hideMs, at.isUndo) ? 'hidden' : 'up']
  for (const c of all) {
    if (c.status !== 'running') continue
    const state = shown(c, at.now, at.quietMs)
    says.push(c.id, state, fmtAge(elapsed(c, at.shownAt)))
    if (state === 'quiet') says.push(since(c.lastSeenAt))
    if (c.waiting) says.push(since(c.now?.kind === 'waiting' ? c.now.since : c.lastSeenAt))
    if (c.busy > 0 && c.now?.kind === 'tool') says.push(since(c.now.since))
  }
  for (const r of Object.values(v.runs)) {
    if (runLive(r, all.filter(c => c.runId === r.id))) says.push(r.id, since(r.startedAt))
  }
  for (const t of Object.values(v.tasks)) {
    if (t.status === 'running') says.push(t.id, since(t.startedAt))
  }
  // An agent that runs on can pass one that has ended.
  if (v.sortBy === 'duration') says.push([...all].sort((a, b) => elapsed(b, at.shownAt) - elapsed(a, at.shownAt)).map(c => c.id).join(' '))
  return says.join('\n')
}
