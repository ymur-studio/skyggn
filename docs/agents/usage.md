The session's context and usage figures, asked, kept and drawn: read before you change `mod/hooks/usage.ts`, the usage atoms, or the foot's and the band's usage lines.

# Usage

## Asked

- The session's own figures are asked in one function, `askUsage` in `mod/hooks/usage.ts`, with `breakdown: 'summary'`: the local estimate that sends no request. Never `full`, which counts each part with the API.
- They are asked at `session.start`, and at `session.measure` when the context or a usage window (`rateLimits`) moved. The cost alone asks nothing; a moved context is a turn, which adds to that list (`history`, below).
- One ask and its writes go at a time (`keepUsage`'s queue), so a late answer never overwrites a newer one.
- A failed call, or one with no answer in 3 s (`inTime`), keeps what was kept and says nothing, and lets the next ask go.
- With `usage` off neither `usage` nor `usageShown` is read and nothing is asked: the tidy at `session.start` (in `mod/hooks/changes.ts`) is behind the option too.
- The sending reads neither.

## Kept and drawn

- The figures go into the tagged `usage` atom (`usage-1`), written only when a figure moved. `usageFrom` works them out, and keeps the context of each of the last `HISTORY_KEPT` turns in its `history`; its comment says what else is kept and how the context's percent is summed.
- No drawing reads `usage`: the pane, the band and the backdrop read `usageShown` (`usage-shown-1`), what they draw of it and no more, worked out by `usageShownOf` and written by `showUsage` only when that changed.
- So a turn that only adds to that `history`, or a context that moves within its whole percent, draws nothing again. A write at every ask would draw the pane again at every turn.
- The foot draws `shownLines` and the band `shownCell`; `resetsWord` writes a reset (its comment gives the rule).
- The backdrop (`mod/hooks/backdrop.tsx`) draws only from `usageShown` and, for a ticked extra label, from `usageExtra` (`dataOfShown`): it asks nothing new. An idea's own layer is told the same figures, and `pulse`: how much is at work and whether a question is open. A small layer is told no figure: `snowfall` and `breath` are told `pulse`, `ring` nothing. `gather` alone is also told the thread's minutes and turns, from the atom `gathered` (`engine.md`, "What the engine tells a mod, and what it does not"). Which numbers each layer is told is in `pictures.md`, "The backdrop's layers".

## The extra labels

- `showUsage` works out what the extra labels need beyond the foot from the same `usage` value (`usageExtraOf`, whose comment says what), and writes it into a tagged atom of its own, `usageExtra` (`usage-extra-1`), only when it changed, at a start's tidy too, so a reload draws it at its first draw (test `backdrop`).
- Only `mod/hooks/usage.ts` writes it and only `mod/hooks/backdrop.tsx` reads it (spec `atoms`). The Backdrop hook reads it only with `usage` on, no demo on show, and a ticked `tokens`, `breakdown` or `compact` carried where the labels stand (`needsExtra`).
- The pane and the band never read it, so a move of the parts alone draws neither again (test `backdrop`).
- The look fold reads what it offers from `usageShown` alone: its context carries `isBufferTold` while the room kept free is told, and `isPartsTold` while a named part has a share above 0 (`usageShownOf`, test `usage`).
- `toldOf(shown, at, quiet)` gives what the figures drawn tell at the shown clock `at`, as its comment says; while a demo is on show or `usage` is off (`quiet`), the pane hands it no figure (tests `backdrop-offers`, `backdrop-set`). What the fold offers from it is in `pane.md`, "The extra labels row".

## In the tests

- In the test kit an unfaked `session.usage` rejects (`no implementation`), so every test that fakes nothing draws what it would with no usage known. A test fakes both events, `on('session.usage')` and `on('session.measure')` (tests `usage`, `backdrop`, `backdrop-set`).
