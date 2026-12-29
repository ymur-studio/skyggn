The Svg pictures (the hologram, the band's picture, the rails), the colors, the backdrop's ideas and kit under `mod/hooks/look/` and its layers under `mod/hooks/shade/`, and the reference pictures: read before you change what Desktop draws or a color.

# The pictures

## Drawing on each surface

- `'Svg' in els` is true on the terminal, where it draws nothing. Check `e.surface !== 'terminal'`.
- Desktop draws an Svg with `isInteractive` in a sandboxed frame with no script: CSS, `:hover`, SMIL and `<title>` work, presses do not. Without it Desktop draws an image: no hover, no tip. The editor draws every Svg as an image, and the phone in a web view (the engine's type `SvgProps`). A source may be 131,072 characters at most (`SVG_LIMIT` in test `hologram`).
- A frame whose source changes blanks for an instant, and the blank is clear, so what lies under it shows; its motion starts over, and a tip or readout the pointer rests on drops. An image whose source changes swaps with no blank, in a pane and above the prompt.
- A source that stays byte-equal keeps its motion running through every redraw and scroll, and a frame never drawn again keeps its tip. So each layer changes only with what it shows, and no picture holds a time that moves.
- Each Svg has no key of its own and is the only child of a keyed Box. The drawn tree drops an Svg's key, so `scripts/specs/layers.spec.mjs` holds that no `<Svg` between the `// LAYERS-BEGIN` and `// LAYERS-END` markers of `mod/hooks/pane.tsx` and `mod/hooks/band.tsx` carries a key or a spread.
- Two Svgs one under the other in the flow leave a gap. Lay one over another by a Box `position="absolute"`, `top={0}`, `left={0}`, `width="100%"` inside a `position="relative"` Box that holds the first in the flow.
- In a pane an interactive Svg with no `height` is drawn at its markup's own size, however wide the pane. Give it `FILL_WIDTH` and a height worked out from `bodyColumns` (`hologramHeight` in `mod/hooks/picture.tsx`), erring short: a frame taller than the drawing leaves empty bands above and below it, a shorter one only margins at the sides. Desktop draws the pane again whenever its width changes, with `bodyColumns` updated.
- The band (`AbovePrompt`) draws its picture, a strip, as an image (no `isInteractive`) in the Box `skyggn-picture-box`, the rail under it (tests `band`, `picture`). The strip, like the hologram, gets `FILL_WIDTH` and a height from `bodyColumns` (`stripHeight`), or it sits in a fixed frame with blank above and below.
- Nothing inside an Svg can be clicked, and a `Client` cannot hold an Svg on Desktop, nor take clicks laid over one: presses go on the rails under the pictures.
- Box `hover` with a `scope` lights every element of the group in any site (pane and band) with no hook and no redraw. In a drawn tree `hover` sits beside the props, not inside them.
- resvg ignores the CSS `font:` shorthand, so text sets each font property (`fontCss`).

## Colors

- Every color the pane and the band draw with is a role of a `Look`: a palette's (`lookOf`, from `PALETTES` in `mod/hooks/look/kit.ts`, and `BESIDE` for the roles the kit has no name for), or grid with picked hues (`customLook`). These and `look` itself are in `mod/hooks/palette.ts`.
- Each picked role of `customLook` stands 6.5:1 or better on grid's ground (test `palette`).
- `muted`, a `BESIDE` role written per palette as a literal, stands 5.5:1 or better on the hologram's lightest ground over the dark page (test `palette`).
- The pane reads the module `look`; the band never does: `bandRow` and the idle row take `bandLook`. Both looks come from `drawnLook` (`pane.md`, "What wins").
- Every helper both draw with takes a required `Look` (`mod/hooks/picture.tsx`, `mod/hooks/usage.ts`, `mod/hooks/view.ts`), so a forgotten one fails the type-check, and test `fold` holds each surface to its own colors.
- A hex literal in a drawing is a fault: test `palette` finds any color drawn that the palette does not hold, and test `fold` any the custom look does not.

## The hologram

### Its three layers

- `hologramLayers` (`mod/hooks/picture.tsx`) draws it as three Svgs of one size and viewBox, `{ floor, picture, hover }`. `joinLayers` makes them one Svg with every id once, and `hologram` is that joined form (test `layers`).
- On Desktop the pane draws them in the Box `holo-layers` (relative, width 100%): `holo-box-floor` in the flow, the floor as a frame; `holo-box-picture`, absolute at its top left, the picture as an image; `holo-box-hover`, the same, the hover layer as a frame (tests `pane`, `layers`).
- On the phone and in the editor the pane draws the joined form, a frame, in `holo-box-joined`, with `motion` off (tests `pane`, `rows-picture`).
- `tests/picture-layers.ts` (`paneLayers`) finds the layers by those Box keys, and `layered: true` fails a pane that draws one Svg (test `layers`).

### What each layer holds

- **The floor:** the ground and its lines, moving only while an agent is running (not quiet) with `motion` on. Its source follows the look, `motion` and whether an agent is running, nothing else (tests `still`, `hologram`).
- While it moves the floor adds `flow` lines and three rings (`ring-0` to `ring-2`). Its animations and the rings' delays are rules of its own style, with `@media (prefers-reduced-motion:reduce)` setting `animation: none` on both, and no style attribute holds an `animation` (test `still`).
- **The picture:** the header (the live and failed counts and the token total, counting all), the dashed lines and their figures, the pillars' bodies, the stub, the arcs, the name plates (an agent's name on a dark plate in its state's color), the brackets and the chips.
- It holds no `<title>`, readout, hit area or `id="pillar-`, and nothing that moves; the band's strip holds no motion either (tests `layers`, `hologram`, `picture`, `still`).
- **The hover layer:** for each pillar a group `id="pillar-<i>"` with its `<title>`, its unseen column and its readout, shown by the `.pillar:hover .readout` rule in its own style; and a titled hit area for each other thing with a tip.
- Every hit area stands where the slots put it, never at a pillar's height, so two floors that differ only in tokens have the same hover layer (test `layers`).
- A tip and a readout give name, model and state. None holds tokens, a tool count or an agent's time; an ended task's chip tells how long it ran (test `hologram`).

### What changes which layer

- Test `still` holds this over `hologramLayers` on made-up streams, and test `pane-layers` on the drawn pane:
  - a step changes the picture alone;
  - a tool call that neither brings a quiet agent back nor starts a background task, a tick, a second draw on the same inputs, a draw at another width and a scroll change none;
  - a spawn, an end, a failure, an agent going quiet or coming back, and a task's or a run's start or end change the picture and the hover layer;
  - the floor changes only as work starts or stops, with the look and with `motion`.
- Over an hour of ticks the clock changes a layer only at the quiet moment (test `still`), and the band's strip with real agents, not the demo's, only then too (test `band`), since `clockSays` (`mod/hooks/clock.ts`) holds no tip's time (test `refresh`).
- While a tool call is open the three layers and the strip are those drawn before and after it (test `pane-layers`).
- The path of Boxes from the pane's root to `holo-layers`, and from the band's to `skyggn-picture-box`, stays the same at every step, tick and draw (tests `pane-layers`, `band`).

### Hollow agents and names

- A finished agent (done or stopped) is drawn hollow, on the hologram and on the band's bars, the outline in its model's color (`HOLLOW`, whose comment says what hollow is), so `pillarColor` and the rails do not move. Running, quiet and failed are not hollow.
- Names on the floor that share a prefix drop it, the workflows' names and the agents' names under their pillars by one function, `dropShared`, whose comment gives the rule; the tip keeps the whole name.

### The scale

- The top dashed line stands at `measureOf` of the tallest standing pillar's tokens, and the lines under it come from `levelsOf`; their comments give the rule (test `picture`).
- A pillar's height goes by the square root of its tokens over that measure, the same for the whole floor (`heightOf` in `hologramLayers`, whose comment says why; tests `picture`, `hologram`).
- `pictureTokens` counts a pillar's tokens by the `count` row, as its comment says (test `picture`).

### The legend

- The legend's lines of the hologram (`hologramLegend`, `mod/hooks/legend.ts`) tell the floor's motion only where the floor moves (Desktop, `floor motion` on), and the dashed lines only while the picture draws one, by what a pillar counts (test `rows-picture`).
- Where the pane draws its line of bars, `LEGEND_TOP` stands beside the key (`leg-key`) in the wrapping Box `leg-bars` while the line ends with `max`, said by what the bars count (tests `pane`, `rows-picture`).

### Sizes

- Test `hologram` draws the heaviest floor at every value of the rows and prints each layer's size on a `SKYGGN-SIZE` line.
- It holds the floor under 6,000 characters, the picture under 45,000, the hover layer under 75,000, the joined form under 115,000 and the three together under 120,000. Each budget stays under Claude Code's limit (`SVG_LIMIT`).

## The backdrop's kit

### Its files

- `mod/hooks/look/` holds the backdrop's ideas and what they share. It is pure: no clock, no engine, nothing imported from outside it. The kit imports nothing, and `place.ts` and each idea only the kit (spec `look`).
- `mod/hooks/look/kit.ts`: the data a scene is handed (`resetsWord` among it), the knobs a person turns (`knobsOf`, `DETAILS`; the rest `FIXED_KNOBS`), the knob `withoutLabels`, which no person picks (a layer that brings the figures writes them then), the palettes in both modes, `both()` and the cases.
- `mod/hooks/look/place.ts`: the labels at the shared places (`foot`, `top`, `split`), with `PLACES`, and the extra labels there (`ROOM`; test `look-scenes`).
  - It also makes the drawing without labels (`bared`), at percents stepped by five (`steppedData`), so the layer over it starts anew less often. That drawing holds two small squares of the figures' colors for the layer to read, and labels of its own that show in a window under `FIGURES_FROM` or where less motion is asked (specs `look`, `shade`).
  - An idea that writes no labels of its own names one of them in `meta.ownPlace`, and has its labels there at its own place (test `look-kit`); frost and blek name the foot.
- `mod/hooks/look/index.ts`: the ideas in the order offered (`IDEAS`), the copies (`COPIES`, `AUTO_COPIES`), and the one drawing the mod hands the app (`drawIdea`), in the pair its picks name (`Picks.pair`).
  - The pair is `own`, `{ stronger: <palette> }` or `{ custom: [<context hue>, <week hue>] }`; a palette the kit lacks, or a hue `HUES` lacks, draws the idea's own (test `look-kit`).
- `mod/hooks/look/hue.ts`: OKLCH read from and written to hex, the hues a person picks from (`HUES`), `hueAt` (a hue at a color's strength, what a dot shows), and the two pairs an idea is handed besides its own, `stronger` and `custom`.
- The ideas: `mod/hooks/look/rivers.ts`, `mod/hooks/look/aurora.ts`, `mod/hooks/look/open.ts` (plumb), `mod/hooks/look/eitr.ts`, `mod/hooks/look/frost.ts`, `mod/hooks/look/fimbul.ts` and `mod/hooks/look/blek.ts`.
  - Each gives `levels(data)`: the shares, 0 to 1, its picture draws the context and the week at, one left out where it is not told. `draw` reads its shares from this function. Spec `look` measures them in the drawing.
- The mod itself imports `PALETTES`, `heat`, `percentWord` and `windowName` from the kit.

### The extra labels

- In its own picture an idea writes what its `meta.details` declares (test `look-scenes`).
- `detailsAt` in `mod/hooks/look/index.ts` gives what a place carries for an idea, and `detailsDrawn` what it then draws with what the session tells (`Told`) and the details ticked: each it carries that `whyNotDrawn` gives no reason.
- The reasons, in the order of `EXTRA_REASONS`: `quiet`, `five`, `buffer`, `parts`, `context`, `reset`, `beside`, `top`, `week`. The comment on `EXTRA_REASONS` says what each means, and `whyNotDrawn` gives the first that holds. The fold names each word not drawn by them (`pane.md`, "The extra labels row").

### Colors of an idea

- Each idea draws from the pair it is handed: every color it draws moves with that pair, but black, white and the two grays of rivers' mask (`look-turned`).
- A color mixed from the pair with a literal of another hue moves too, so it passes that test, and only reading the code finds it.
- A drawing in a palette holds no color of the idea's own `cool`, `warm` or `near`, and one in two picked hues none of its own `cool` or `warm`, at every figure, place and copies (`look-colors`), with every extra label ticked too (`look-scenes`).
- `pairFor` in `mod/hooks/backdrop.tsx` maps the fold's colors to a pair, as its comment says (test `backdrop-set`).
- Each idea's custom hues start at `OWN_HUES` in `mod/hooks/look/index.ts`. A reading at its built-in whose hue the other keeps takes the other's built-in, so the two never share one (`inForce`; tests `palette`, `backdrop-set`).
- `stronger` and `custom` in `mod/hooks/look/hue.ts` say in their comments how each makes its pair, and the thresholds are named there. `stronger` reads of the own pair only the strength of its `cool` and `warm`, never their hue (`look-colors` pins the pair for every idea, mode and palette).
- Readability, held by `look-colors`:
  - every color `stronger` changes reads on the palette's ground at least 0.85 of the idea's own on its own ground, or 4.5:1;
  - two picked hues read at least 0.8 of the idea's own, or 4.5:1;
  - every hue offered stands at least 30 degrees from each idea's `near` and `alarm`, by night and by day.
- `stronger` keeps the idea's own strength where it is the stronger, so by day a week color may read at a lower contrast than the palette's own; only the floors above are held.
- By day plumb draws a thread whose color lies far from the paper fainter (`litOf` in `mod/hooks/look/open.ts`, whose comment says why; `look-colors`, plumb by day).

### Motion and figures

- A figure not told is not drawn, nor drawn as 0.
- aurora, plumb and eitr move, and their moving elements carry `sk-move`, which `prefers-reduced-motion: reduce` holds still. Under a layer a drawing is handed over at rest (`atRest`); with the layer off it moves as its file says.
- rivers, frost, fimbul and blek have no motion of their own.

## The backdrop's layers

A layer is a shader the app plays over an idea's drawing (the engine's `Shader` element, over one `Svg`). Each idea has one of its own, and two kinds of layer play in its place:

- A *guest* is no idea's own and plays over the ideas its entry names: `figures`, which writes the two percents at the pointer while the labels are there, and the *small layers*, each while a person picks it in the look fold: `snowfall`, `ring` and `breath`.
- A *second layer* is one idea's alone, brings the figures to the pointer itself and keeps the idea moving: `thaw` over frost, while the labels are at the pointer and `layer` is not `off`, and `gather` over fimbul, while a person picks it in the look fold, wherever the labels are.

The files:

- `mod/hooks/shade/index.ts`: the one list of the layers (`SHADES`: the ideas each may play over; where a dial starts and how busy `keep moving` makes a layer, where it has either; for a guest and a second layer, when it plays and which numbers it is told), what a person picks of them (`LAYER_PICKS`, `LIVES`, `WAITS`), and what the Backdrop hook hands a drawing through (tests `backdrop`, `backdrop-live`):
  - `layerFor` gives the layer that plays at a pick of `layer`: the one named where it may play over the idea, else the idea's own or none.
  - `pointerLayer` gives the one that plays while the figures come to the pointer (`figuresCome` in `mod/hooks/palette.ts`): `gather` where it is picked over fimbul; at `off` `figures`; else the idea's second layer there, or `figures` where it has none.
  - `bringsFigures` says whether a layer brings the figures: it is told `dwell`. The drawing under it is the one without labels, at the idea's own place (`pictureUnder`). `pickBringsFigures` and `hasPointerLayer` tell the fold which rows then give way (`pane.md`, "The fold's rows").
  - `layerPicksOver`, `layerPickOver` and `layerTakes` tell the look fold which picks an idea is offered, what a pick stands as over it, and which rows the layer that plays has a use for (`pane.md`, "The fold's rows").
  - `valuesOf` gives the numbers a layer is told. Eight is the most, by Claude Code's own description, and an own layer is told all of them: `context` and `week`, the shares the drawing draws, `ctxOn` and `weekOn`, whether each is told, `busy`, `ask`, `labels` (the labels' place and copies; an idea that names a shared place as its own is told that place) and `life` (the dial). A demo on show or `usage` off tells rest and neither share.
  - A guest is told only the numbers its entry names. The figures': `ctxSaid` and `weekSaid`, the percents to write, `ctxOn`, `weekOn`, `ask`, `dwell` (how many seconds the pointer rests first), `gives` (how far up the drawing gives way, a row of `GIVES` for each idea they play over: an idea with no row fails the type check, and one the list does not let them play over throws) and `fills` (what the place they stand in is filled with, by `FILLS`).
  - A second layer is told `busy` first, then what its entry names. It may be told its drawing's shares, which are those of the drawing without labels, at its stepped percents, and the two percents as `ctxTold` and `weekTold`, each -100 where it is not told. `gather` has a dial and an `idle`, and is told `gathered`: 32 times the steps of the hours, and the steps of the turns (`packedOf` in `mod/hooks/gathered.ts`; `engine.md`, "What the engine tells a mod, and what it does not"). A demo on show or `usage` off tells it nothing gathered.
  - A small layer has no dial. Its entry says when it plays (`on: 'pick'`) and what it is told: `snowfall` and `breath` `busy` and `ask`, `ring` nothing at all. Of them `snowfall` alone has an `idle`, so `keep moving` keeps it alone going. A demo on show or `usage` off tells the two rest and no wait, and `ring` answers a press there too.
  - A small layer's `over` is written out, never `IDEAS`: an idea goes in once the layer has been played over it. Test `backdrop` holds each list by name, and the guide names the same ideas (spec `docs`). A new small layer also goes into `LAYER_PICKS`, `LAYER_WORDS` (`mod/hooks/legend.ts`) and the option `backdropLayer` in both manifests.
  - `pictureUnder` gives the picture under a layer: the drawing at rest, and without labels under one that brings the figures.
  - `atRest` takes a drawing's motion out and leaves its rules for light, dark and a window's width.
- The ideas' own layers: `mod/hooks/shade/rivers.ts`, `mod/hooks/shade/aurora.ts`, `mod/hooks/shade/plumb.ts`, `mod/hooks/shade/eitr.ts`, `mod/hooks/shade/frost.ts`, `mod/hooks/shade/fimbul.ts` and `mod/hooks/shade/blek.ts`. The head comment of each layer's file, these and the next, says what it draws.
- `mod/hooks/shade/figures.ts`: the guest that writes the figures at the pointer.
- `mod/hooks/shade/thaw.ts`: frost's second layer.
- `mod/hooks/shade/gather.ts`: fimbul's second layer, in which snow gathers with the hours and the turns.
- `mod/hooks/shade/snowfall.ts`, `mod/hooks/shade/ring.ts` and `mod/hooks/shade/breath.ts`: the small layers.

What holds for all of them:

- `underLayer` in `mod/hooks/backdrop.tsx` holds one written-out `Shader` element a layer, since the engine reads the file's path in the source. A build with no `Shader`, or the layer off, gets the drawing alone, with its own motion.
- The drawing and the numbers come from one data and one set of picks, so the layer is told what the drawing under it shows.
- A change of the numbers alone keeps a layer playing, though the app clears its buffers once many have changed, by Claude Code's own description; a changed Svg starts it anew. So what is at work reaches a layer in its numbers alone, never in the drawing.
- Claude Code 2.1.318 has no types for `claude-code/shader`: each import from it stands on one line under a `// @ts-ignore`, and every parameter in a shader is typed.
- A shader can import nothing of the mod's, so it holds copies of its drawing's numbers, between two marked lines, each named for what it copies. A guest plays over several drawings, so the figures' block holds what the drawing without labels has in all of them, and the shape of eitr's pool. A second layer holds its idea's numbers and the figures', and shares its parts with those two files as marked blocks. A small layer holds no block of copied numbers: it finds the letters in the picture under it, and takes its colors from there. Spec `shade` holds the copies to the drawing and to `place.ts`, the names and ranges a shader declares to what `valuesOf` sends, and each block that shaders share (`// --- shared: <name> ---`) to one text. After a change to a course, a line, a length, a width, a fade or a label of an idea that has a layer, or to a shared place, run it and change the copy.
- Spec `shade` holds which shared blocks each shader has (`BLOCKS` there), so a block whose mark is gone or renamed in one file is seen. The small layers share these:
  - `letters`: where the picture has letters, and the room round them; `free`: how far a place is out of that room;
  - `beside`: how far a place lies outside the words' column; `day`: the page's own color, and whether it is light;
  - `arrive`: a step toward a number that ends on it, so a layer comes to rest; `begin`: where the movement begins, chosen by the picture.
- No check plays a layer: how one looks and moves is for a person's eye in the app, and the mod's tests pass over a shader that does not compile. `claude plugin validate` reads each shader, and names the line it refuses or lists its cost. CI's stage `shaders` holds each one's cost, as validate estimates it, under the limits in `scripts/lib/shaders.mjs`: look at its line in the summary after an edit.

## Checks of the kit

- `scripts/specs/look.spec.mjs` holds:
  - every drawing (each idea, case, place, copies value and mode) clean by the lint of `scripts/lib/look.mjs`: each thing the 2.1.330 engine refuses, in its own words, and stricter rules of its own, no `overflow` among them;
  - every drawing under `SCENE_BUDGET`: room over the largest drawing, and well under Claude Code's limit (`SOURCE_LIMIT`);
  - the reader of the ideas' own size rules (`hiddenIn`);
  - a picture of a whole window (`renderWindow`) for each idea in each mode;
  - the shares each idea gives as the ones its drawing draws, measured in the drawing (`MEASURES`: a new idea needs its own there);
  - the look pure, its files in order.
- `scripts/specs/slow/look-extras.spec.mjs` holds every drawing with every extra label ticked and its figures at their longest under the same budget, before a release.
- `look-palettes` (and `look-palettes-blek`, for blek) checks each palette at every figure, place and copies under the same budget.
- `node scripts/look.mjs` lints and sizes every idea in every case, and writes pictures of each over a sketch of the app, dark and light, to `.ci/look/` (its head comment lists its flags).

## The reference pictures

- `scripts/visual.mjs` renders each `SKYGGN-SVG` line the tests print (the hologram's as its joined form with Desktop's set, test `snapshots`) and compares it with `tests/visual/references`. A hologram or band picture fails when more than 0.1 percent of its pixels differ by more than 8 in a channel (`PIXEL_TOLERANCE`, `CHANNEL_TOLERANCE` in `scripts/lib/visual.mjs`).
- A line named `backdrop-…` is a backdrop picture: a whole window of a sketch of the app over the idea, in the line's own window and mode (`renderBackdrop`, at `BACKDROP_ZOOM`).
  - It fails when more than 4 pixels differ by more than 8 in a channel (`BACKDROP_PIXELS`): one changed letter of a label moves more pixels than that, and two renders of one line differ by none.
  - A drawing that cannot be read or drawn, a window over `BACKDROP_BOUND` and a backdrop name printed twice are named failures.
  - They are `backdrop-<idea>-mid-dark`, `-mid-light` and `-noweek-dark` for each idea in its own colors; `backdrop-aurora-lit-dark` and `backdrop-eitr-warm-light` at `stronger`; `backdrop-aurora-custom-dark` and `backdrop-plumb-custom-light` in picked hues; `backdrop-aurora-extras-dark` and `backdrop-plumb-extras-dark` with every extra label; and `backdrop-rivers-bare-dark` without labels, all printed by `look-scenes`.
  - Test `snapshots` prints two more, of the pane and the band at custom.
- The hologram and band pictures are drawn in DejaVu Sans Mono, and the backdrop pictures in DejaVu Sans and DejaVu Sans Bold beside it. Another font moves their pixels, so install those. The tool's font guard names only the Mono, so a missing Sans is not named.
- After a change to what is drawn, `node scripts/visual.mjs .ci/test.log --update` writes the new renders as references, unapproved. `.ci/test.log` is the log of CI's tests stage (`scripts/ci/tests.sh`). Only an approved image counts: `tests/visual/approved.json` holds what a person approved, and a person looks at each image before `--approve` runs on it.
- Until a person approves it, a moved reference is judged skipped, not failed (`judgeImage`), so CI ends PASS: name each image waiting for a look.
