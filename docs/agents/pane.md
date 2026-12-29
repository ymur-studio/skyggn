The pane and the band in the terminal and on Desktop: read before you change a row, a fold, the foot, a press, focus, or when a redraw happens.

# The pane and the band

## The look fold's state

### What a thread keeps

- The look fold's presses are kept in the untagged `chosen` atom, a field for each key of `LOOK_KEYS` (`mod/hooks/palette.ts`), each unset until pressed.
- `off` is no key of `LOOK_KEYS`: `tidyChosen` keeps it only as exactly `true`, `tidyDefault` drops it, and make default never saves it (test `off`).
- A hue is kept by its name, never as a color, and `extras` as a list of the words of `EXTRAS`. A value not of its key's shape drops alone, so a record another version stored never breaks a read (test `palette`).
- The values each key takes are in the comment of `tidyChosen`, and the built-in of each key with no option in the comment of `inForce` (tests `palette`, `fold`).

### What wins

- The pane, the band and the Backdrop hook call `drawnLook` (`mod/hooks/state.ts`) before they draw. It reads the picks with the held default and the options through `inForce`: for each key alone the thread's press, else the default made in the fold, else the option (`limits`).
- It gives the pane's look and the band's (`paneLook`, `bandLook`), sets `look` to the pane's, and gives the pane's `PictureSet` (tests `palette`, `backdrop`). `openButton` is never a thread's pick: it is the default's, else the option.
- A press is the thread's until the person changes it: `mod/hooks/picks.ts` keeps it in the store under the thread's id (`look-picks-1`), so it outlasts a reload and a resume. How the store is read and capped is in `engine.md`, "The store".
- A press rewrites only this thread's entry and keeps every other as stored, only its shape checked, a key this version does not know too (test `backdrop`).
- A demo step that sets `bandPicture` wins over every pick of the band's picture.
- While a demo a step loaded is on (a walkthrough step, a tour stop or an eye check), the pane draws its picture with `PICTURE_BUILT_IN` until `wipeDemo`. The fold still shows the thread's own, and a press then is the thread's own and is kept. A demo from the menu or `/skyggn-demo` draws the rows in force (test `walkthrough`).
- Two threads pressing in the same instant can lose one of the two presses from the store; each keeps its press for its session.

### A start's put-back

- The start's put-back (`restore` in `mod/hooks/backdrop.tsx`) writes no atom, so once its set has answered it asks for a redraw (`$.ui.invalidate`), and a fold drawn before it shows what stands.
- A press of an idea whose set throws writes nothing, so it asks for a redraw too, and the menu shows what stands (the act `backdrop` in `perform`).
- How long a start waits for its reads and that set is in `engine.md`, "The bounds".

### Presses that set the theme again

- These set the standing idea's theme again (`setAgain` in `mod/hooks/backdrop.tsx`), after the pick is written:
  - a press of `backdrop colors` (the act `colors`);
  - a press of `pane colors` (the act `palette`) while `backdrop colors` is `as pane` (the value `palette`);
  - a dot (the act `hue`) that moved a hue the backdrop's pair is drawn in (`hueKeysOf`): `context` or `week` at `custom`, or `paneAccent` or `paneUsage` while `backdrop colors` is `as pane` and the pane is custom.
- `setAgain` sets nothing unless an idea of skyggn's stands and no pick's set is in flight; its comment says why.
- Every other press sets nothing (test `backdrop-set`; spec `presses`, one press at a time): among them a `pane colors` press with `backdrop colors` not `as pane`, a dot not in the backdrop's pair or already in force, `prompt colors`, `layer`, `movement`, `keep moving`, `extra labels`, `labels`, `figures come` and `text copies`.
- A dot's press writes its row, and a row of the same surface that held the hue takes the pressed row's old one, both as the thread's own (`huesMoved`; tests `palette`, `fold`). A press of the hue the row already has moves nothing (tests `palette`, `backdrop-set`; spec `presses`).
- An `extra labels` press writes the whole list the thread draws with that word turned, so the list is then the thread's own whole (test `backdrop-set`).

### The fold's rows

- The fold's own open state is `LOOK_FOLD` in the open list. Its rows, in order and by surface, are in the comment above `foldRows` (`mod/hooks/fold.tsx`), which `paneHooks` places above the foot; test `fold` and the snapshots hold them.
- That comment stops at the pane's colors. Under them come the pane's picture rows, `look-scale` and `look-fresh` on every surface and `look-motion` on Desktop while the pane's picture is drawn (test `rows-picture`); then `look-default-make` and `look-default-forget` when they stand, `look-turn-off`, and `look-config` last.
- The rows `layer`, `movement` and `keep moving` stand only for an idea with a layer (`hasLayer` in `mod/hooks/shade/index.ts`; tests `fold`, `palette`, `backdrop-set`):
  - `layer` offers a layer by its name only over an idea of its `over` (`layerPicksOver`), and shows what plays: a kept pick that does not go with the idea shows as `its own` (`layerPickOver`). It stays kept as it was picked, and make default saves it so.
  - `movement` stands while the layer that plays has a dial, which an idea's own and `gather` have, and `keep moving` while its entry has an `idle`, which those and `snowfall` have (`layerTakes`). A pick under a row that does not stand is kept, and make default does not save it.
- While the figures come to the pointer (`figuresCome` in `mod/hooks/palette.ts`: `labels` at `pointer`, over an idea the list lets them play over), `look-dwell` stands under `labels` with a dim note of what brings the figures (`dwellNote`). `layer`, `movement`, `keep moving`, `extra labels` and `text copies` give way to the dim `look-pointer-note`.
  - Over an idea with a second layer there (`hasPointerLayer`: frost) `layer` stays above that line. The line is then `pointerMovesNote`, or `pointerNote` with the layer at `off`, as over every other idea.
- While the layer picked brings the figures itself (`pickBringsFigures`: `gather` over fimbul), at every pick of `labels`, its rows stay as any layer's do, and `labels`, `extra labels` and `text copies` give way to `look-pointer-note` with `figuresNote`, `look-dwell` under it.
- The picks under the rows that give way are kept, and make default does not save them, since it saves the rows shown (`shownKeys`; tests `fold`, `backdrop-set`).
- Every row is a Box of its own stable key, so a press never leaves the focus on nothing (Focus and presses, below).
- Every word of the fold is in `mod/hooks/legend.ts`: `LOOK_WORDS`, `LAYER_WORDS` (the name and the dim note of each pick of the layer), `HUE_WORDS`, `EXTRA_WORDS`, `EXTRA_REASON_WORDS` and `EXTRA_QUIET_WORDS`, and the extra labels' boxes come from `extraDrawn`.
- A dot row's Buttons are `look-hue-<key>-<hue>`, each one `●` in the color that hue gives the row, the hue in force `variant="primary"` (tests `fold`, `backdrop-set`).
- In the terminal a dot row, and `look-fresh` where its values do not fit beside the name, is a column Box with its Buttons or values set in under the name (test `fold`).

### The extra labels row

- The row offers the words the drawing writes for the idea drawn, in the order of `EXTRAS` (`extrasOffered` in `mod/hooks/palette.ts`, from `detailsDrawn`), so a press reaches exactly the words the drawing then writes.
- What the session tells is `toldOf` at the pane's shown clock, over `usageShown`, which the fold reads only with `usage` on and no demo on show (`usage.md`, "The extra labels").
- A word offered is a Button `look-extra-<word>`; every other word is dim italic Text under the same key, which no press reaches.
- The dim `look-extras-note` (`extrasNote`) names each word not offered under the first reason `whyNotDrawn` finds. The reasons and their order are in `pictures.md`, "The backdrop's kit" (tests `backdrop-offers`, `backdrop-set`).
- The row is never drawn in the terminal, on the phone or in the editor, nor while the backdrop is off (test `backdrop-set`).

### The menu, and presses that overlap

- The menu shows the idea only while an idea of skyggn's stands (`ideaShown`: a pick's set resolved in this load, with no clear sent since and no other mod's Backdrop asked for since), else off. What another mod's Backdrop does to the presses is in `engine.md`, "The theme".
- Presses whose answers overlap, which the test kit cannot make, are held for these pairs, each ending with what stands matching the menu (script spec `presses`, whose titles name each pair it holds; a pair not named there is not held):
  - a `colors` press or a palette press at `palette` while off's clear is in flight;
  - a palette press at `palette` while a pick is in flight;
  - an off while a set again is in flight;
  - two palette presses at `palette`;
  - a `colors` press before the start's put-back is answered;
  - a `colors` press, a dot at `custom` or an `extra labels` press while a pick is in flight.
- They hold since `turnOff` drops the flag before it sends the clear, and `setAgain` sends nothing while a pick's set is in flight.
- Two picks, or a pick and an off, whose answers come back out of order can still end with the menu and what stands apart: not held.
- The fold is hidden under the tour and the eye checks, but for an eye check on Desktop whose step carries `lookFold`: a press there is the person's own, and writes the pick, the store and the theme as a press anywhere does.
- With the pane's picture off, `hasHologram` is false and the pane is drawn as on a surface with no Svg.

### The default for new threads

- The default is one record under its own store key, `look-default-1`: the fold's keys and `openButton`, read by `tidyDefault`, where a bad key drops alone.
- `loadDefault` reads it at every `session.start` (which reloads run one: `engine.md`, "Loads and reloads"). `loadPicks` calls it first, before its early return for a thread that holds picks of its own, and before the backdrop is put back.
- It is held in a module `let` read through `heldDefault()`, and `hold` asks for a redraw only when what is held changed, since it is no atom (tests `backdrop`, `backdrop-set`).
- It is written only by `keepDefault`: one get of the record as it stands, the change, one set. The held copy follows only once the set answered; a get or a set that throws or is given up leaves the held copy as it was, though a set given up may still be taken later (`lateWrite`) (tests `backdrop`, `fold`; spec `presses`).
- A write that does not read the record again first loses keys another thread or a later version wrote.
- A thread already open draws as it started until its next start, whatever another thread writes, but at its own forget default, which holds the record's open button state at once (test `backdrop`).
- `make default` stands while a key the fold shows (`shownKeys`, whose comment lists them by surface) differs between what this thread draws and `freshLook()`, what a new thread starts with.
- Make default's act carries those keys, and writes the record as read with them set to their values in force; it pins nothing and sets no theme, and this thread keeps its own open button state (test `fold`).
- `forget default` stands while `defaultStands()`: a default holding a key other than `openButton`. Its act first writes what this thread draws as its picks, over the thread's own, so a hue the thread picked itself stays its own (`drawnKeys`: every key but the picked hues of a surface not drawn in them).
- It then writes `{ openButton }` when the record held one, else `null` (tests `fold`, `backdrop`, `backdrop-set`, `backdrop-older`, `palette`).
- The open button row is no thread's pick: its press writes `openButton` into the record as read and changes only the held `openButton`, so this thread takes nothing else of another thread's later record. `openButtonInForce()` is the default's `openButton`, else the option (test `fold`).

### Off in a thread

- While the thread is off (`isOff` in `mod/hooks/state.ts`), the Pane hook draws only one row, `skyggn-off`: a dim line and the Button `skyggn-on` (`turn on`), in a Box that wraps. The AbovePrompt hook draws nothing of its own and hands on the engine's row (test `off`).
- The fold's last press, `look-turn-off` (the act `turn-off`), stands under the default's rows, so make default's note still says only the rows above it (tests `fold`, `off`).
- Every way off or on (`/skyggn`, the fold's press, `turn on`, a demo, the tour and the walkthrough) goes through `turnSkyggn` in `mod/hooks/acts.ts`.

## Drawing the pane and the band

### Focus and presses

- After a press in a pane, the pressed Button keeps Desktop's keyboard focus, and the wheel can stop scrolling the pane until the person clicks in the conversation. The engine offers no blur, so the mod keeps every Button's key stable, and focus never lands on nothing.
- A Button's children may be strings and Text only.
- `autoFocus` acts only when the pane has the keyboard. `$.ui.open({ focus: true })` hands it over (the act `compose`), but not while the prompt holds a draft.
- With a draft in the prompt, neither that call nor a click on a pane Button gives the pane the keys (`isFocused` stays false, and typing joins the draft); a click on an Input does, and keeps them through a redraw that changes its placeholder. A redraw with an unchanged `value` leaves what the person typed alone.
- So in the terminal the message box stays drawn and says `click here to type` until `isFocused`. Desktop's field takes its keys where it is clicked.
- `e.props.view.agentId` is the agent whose transcript is in view, and the prompt's next Enter goes to it. When `$.ui.view` will not switch, its answer holds a `deny`.
- TaskStop carries `consent`: the person's press in fixed words and the engine's id (`stopTask` in `mod/hooks/changes.ts`). Make the call from the pressed element's own closure, before it returns: the engine may count consent only there.
- In the test kit `ui.find({ key })` finds no Text: a line that needs a key is a Box holding a Text.

### The terminal

- Under 110 columns the terminal seats the pane in a box of 6 to 12 rows above the prompt. It draws no mark that there is more, and does not follow a press.
- A terminal band drawn before a pane has docked beside it can show a button no press reaches until it is drawn again. So the band asks for one more draw at its first draw, at each new width, and when the band and the open button alone trade places (`drawnAs` in `bandHooks`; test `band`).
- The pane asks for one more draw at each new width (`paneDrawnAt`) and after each open, which sets it to 0, since a pane slower to draw can dock after the band's second draw.
- The terminal's line of bars (`skyline`) counts its bars as if it ended with no figure, and with `token scale` on ends with `max` and the tallest bar's figure only where all of it fits in `bodyColumns` (tests `pane`, `rows`).
- The legend's key, `leg-key` (`LEGEND_BARS` and `LEGEND_KEY`), shows a sample of each but the accent in two pieces kept whole. While it ends with `max`, the key and `LEGEND_TOP` share the wrapping Box `leg-bars` (test `pane`).
- The terminal band's clear is the first cell to give way. A press on it moves its label between `clear` and `undo` under the same key.

### The band's row

- The band's row (`bandRow` in `mod/hooks/band.tsx`) ends in one Box: what needs the person (`skyggn-need`), the Button `skyggn-open`, then the clear or its undo.
- Too narrow, the need's name is cut, then counted, and last only its mark and count stay. Down to its floor `skyggn-open`, the need's mark, the live count and DEMO never go; narrower still the row is drawn as short as it gets, and the terminal cuts its right end (test `band`).
- While the band is hidden, Claude Code's own survey is not in the row (`hasSurvey`), and `openButtonInForce()` is true, the hook draws `skyggn-idle` (`idleRow`): the band's lead with nothing of its own (`bandCells`), then `skyggn-open`, the same key as the band's. Nothing else joins it (test `band`).
- Its press is `reveal` with `look: true` on Desktop, which opens the look fold only while nothing needs the person, and plain `reveal` elsewhere, the phone too, where the pane opens with the fold shut (tests `band`, `fold`).
- 2.1.318's band props lack `isCollapsed`, and newer builds wrap the band in one more Box. The tests pass both and snapshot the band by key.
- Newer builds add `isPromptCovered` to a Pane's props, and a widget placement (a minimized pane) on Desktop; 2.1.318 has neither, and the mod reads neither.

### Redraws

- A `ui.render` hook is drawn again on each write of an atom it read and on each `$.ui.invalidate`, and on Desktop on a scroll of the pane.
- A redraw that changes a frame's `source` loads it again (`pictures.md`, "Drawing on each surface"), and a redraw may reset Box `hover` lighting. So the pictures hold no time that moves and change only with what they show (tests `still`, `pane-layers`).
- The poller ticks every second. For the clock's sake it asks for a redraw only where `clockSays` (`mod/hooks/clock.ts`) differs from the last tick: each time it tells goes by the shown clock, and each state (quiet, hidden) by the true clock (test `refresh`). With nothing running it asks for a redraw only to hide the band on time, to drop an undo, and once a reset's picks are loaded again.
- Its write of `pulse`, for the backdrop's layer, draws the Backdrop alone: neither the pane nor the band reads it (test `backdrop-live`).
- Every draw tells time by `shownTime(now)` in `mod/hooks/options.ts` (its comment says why): the true clock rounded down to `refreshSeconds`, so the Svg sources of draws between two refreshes are byte-identical.
- What each thing is (quiet, stale, hidden, the undo's `UNDO_MS`) and every time written goes by the true clock. A demo's clock stands still, so nothing redraws it by the clock.
- No `ui.render` gets a prop about the pointer, hover or the window's focus, on Pane or AbovePrompt, and a Pane's `isFocused` is the keyboard only. So a redraw cannot wait for the pointer to leave, and a `Client` cannot help, since it cannot hold the Svg.

The pictures inside them (the hologram, the band's picture, the colors) are in `pictures.md`.
