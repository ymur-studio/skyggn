// The options the module runs by, set from the manifest's userConfig as the hooks register, and
// how each is read.
import { MINUTE } from './constants'
import type { Colors, PaletteName } from './palette'
import type { Idea } from './look'
import type { Copies, Place } from './look/kit'

// The manifest's userConfig, read at load. A change there reloads the module. `otlp` is where
// skyggn's own records go, '' when nowhere; `grafana` Grafana's address, for /skyggn-grafana's
// link, '' when none; `reports` whether an ended agent's record carries its report; `otlpGiven` and
// `grafanaGiven` whether otlpEndpoint and grafanaUrl hold anything, counted or not (`givenAs` in export.ts); `usage` whether the session's own figures
// are asked and drawn. `picture`, `panePicture`, `palette`, `backdrop` (the idea drawn behind the
// conversation, or off), `labels` (where its figures stand), `copies` and `colors` (the backdrop
// in its own colors or the palette's) are the defaults a thread starts with: a press in the look
// fold wins over each for that thread. `openButton` whether the band's open button stays above
// the prompt while the band has nothing to show.
let limits = { quietMs: 3 * MINUTE, staleMs: 15 * MINUTE, hideMs: 10 * MINUTE, openButton: true, picture: false, panePicture: true, palette: 'grid' as PaletteName, refreshMs: 5000, otlp: '', otlpGiven: false as boolean | 'apart', grafana: '', grafanaGiven: false as boolean | 'apart', backdrop: 'off' as Idea | 'off', labels: 'own' as Place, copies: 'auto' as Copies, colors: 'own' as Colors, usage: true, reports: false }
function setLimits(value: typeof limits): void {
  limits = value
}

function minutes(value: unknown, fallback: number): number {
  return typeof value === 'number' && value >= 0 ? value * MINUTE : fallback
}

// How often the clock alone redraws, from `refreshSeconds`: held to 1 to 60 seconds, 5 when it
// is not a number. Pure, so a test can ask it directly.
export function refreshEvery(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(60, Math.max(1, value)) * 1000 : 5000
}

// The time a drawing tells: the true clock rounded down to the refresh. Every draw between two
// refreshes tells the same times and draws the same pictures, so a redraw an event asks for
// moves nothing the event did not change, and a picture's frame is not loaded again for nothing.
export function shownTime(now: number, every = limits.refreshMs): number {
  return Math.floor(now / every) * every
}

export { limits, minutes, setLimits }
