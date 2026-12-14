The Svg pictures (the hologram, the band's picture, the rails), the colors, the backdrop's ideas and kit under `mod/hooks/look/`, and the reference pictures: read before you change what Desktop draws or a color.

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

- A finished agent (done, stopped, ended) is drawn hollow, on the hologram and on the band's bars, the outline in its model's color (`HOLLOW`, whose comment says what hollow is), so `pillarColor` and the rails do not move. Running, quiet and failed are not hollow.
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

- `mod/hooks/look/` holds the backdrop's four ideas and what they share. It is pure: no clock, no engine, nothing imported from outside it. The kit imports nothing, and `place.ts` and each idea only the kit (spec `look`).
- `mod/hooks/look/kit.ts`: the data a scene is handed (`resetsWord` among it), the knobs a person turns (`knobsOf`, `DETAILS`; the rest `FIXED_KNOBS`), the seven palettes in both modes, `both()` and the cases.
- `mod/hooks/look/place.ts`: the labels at the shared places (`foot`, `top`, `split`), with `PLACES`, and the extra labels there (`ROOM`; test `look-scenes`).
- `mod/hooks/look/index.ts`: the ideas in the order offered (`IDEAS`), the copies (`COPIES`, `AUTO_COPIES`), and the one drawing the mod hands the app (`drawIdea`), in the pair its picks name (`Picks.pair`).
  - The pair is `own`, `{ stronger: <palette> }` or `{ custom: [<context hue>, <week hue>] }`; a palette the kit lacks, or a hue not of the eight, draws the idea's own (test `look-kit`).
- `mod/hooks/look/hue.ts`: OKLCH read from and written to hex, the eight hues a person picks from (`HUES`), `hueAt` (a hue at a color's strength, what a dot shows), and the two pairs an idea is handed besides its own, `stronger` and `custom`.
- The four ideas: `mod/hooks/look/rivers.ts`, `mod/hooks/look/aurora.ts`, `mod/hooks/look/open.ts` (plumb) and `mod/hooks/look/eitr.ts`.
- The mod itself imports `PALETTES`, `heat`, `percentWord` and `windowName` from the kit.

### The extra labels

- In its own picture an idea writes what its `meta.details` declares (test `look-scenes`).
- `detailsAt` in `mod/hooks/look/index.ts` gives what a place carries for an idea, and `detailsDrawn` what it then draws with what the session tells (`Told`) and the details ticked: each it carries that `whyNotDrawn` gives no reason.
- The reasons, in the order of `EXTRA_REASONS`: `quiet`, `five`, `buffer`, `parts`, `context`, `reset`, `beside`, `top`, `week`. The comment on `EXTRA_REASONS` says what each means, and `whyNotDrawn` gives the first that holds. The fold names each word not drawn by them (`pane.md`, "The extra labels row").

### Colors of an idea

- Each idea draws from the pair it is handed: every color it draws moves with that pair, but black, white and the two grays of rivers' mask (`look-scenes`: the pair turned).
- A color mixed from the pair with a literal of another hue moves too, so it passes that test, and only reading the code finds it.
- A drawing in a palette holds no color of the idea's own `cool`, `warm` or `near`, and one in two picked hues none of its own `cool` or `warm`, at every figure, place and copies, with every extra label ticked too (`look-scenes`).
- `pairFor` in `mod/hooks/backdrop.tsx` maps the fold's colors to a pair, as its comment says (test `backdrop-set`).
- Each idea's custom hues start at `OWN_HUES` in `mod/hooks/look/index.ts`. A reading at its built-in whose hue the other keeps takes the other's built-in, so the two never share one (`inForce`; tests `palette`, `backdrop-set`).
- `stronger` and `custom` in `mod/hooks/look/hue.ts` say in their comments how each makes its pair, and the thresholds are named there. `stronger` reads of the own pair only the strength of its `cool` and `warm`, never their hue (`look-scenes` pins the pair for every idea, mode and palette).
- Readability, held by `look-scenes`:
  - every color `stronger` changes reads on the palette's ground at least 0.85 of the idea's own on its own ground, or 4.5:1;
  - two picked hues read at least 0.8 of the idea's own, or 4.5:1;
  - every hue offered stands at least 30 degrees from each idea's `near` and `alarm`, by night and by day.
- `stronger` keeps the idea's own strength where it is the stronger, so by day a week color may read at a lower contrast than the palette's own; only the floors above are held.
- By day plumb draws a thread whose color lies far from the paper fainter (`litOf` in `mod/hooks/look/open.ts`, whose comment says why; `look-scenes`, plumb by day).

### Motion and figures

- A figure not told is not drawn, nor drawn as 0.
- aurora, plumb and eitr move, and their moving elements carry `sk-move`, which `prefers-reduced-motion: reduce` holds still.

## Checks of the kit

- `scripts/specs/look.spec.mjs` holds:
  - every drawing (each idea, case, place, copies value and mode) clean by the lint of `scripts/lib/look.mjs`: each thing the 2.1.330 engine refuses, in its own words, and stricter rules of its own, no `overflow` among them;
  - every drawing under `SCENE_BUDGET`, also with every extra label ticked and its figures at their longest: room over the largest drawing, and well under Claude Code's limit (`SOURCE_LIMIT`);
  - the reader of the ideas' own size rules (`hiddenIn`);
  - a picture of a whole window (`renderWindow`) for each idea in each mode;
  - that each backdrop picture the tests print names a window of `WINDOWS` in `scripts/lib/look.mjs`, the one it is rendered in;
  - the look pure, its files in order.
- `look-scenes` checks each palette and picked hues at every figure, place and copies under the same budget.
- `node scripts/look.mjs` lints and sizes every idea in every case, and writes pictures of each over a sketch of the app, dark and light, to `.ci/look/` (its head comment lists its flags).

## The reference pictures

- `scripts/visual.mjs` renders each `SKYGGN-SVG` line the tests print (the hologram's as its joined form with Desktop's set, test `snapshots`) and compares it with `tests/visual/references`. A hologram or band picture fails when more than 0.1 percent of its pixels differ by more than 8 in a channel (`PIXEL_TOLERANCE`, `CHANNEL_TOLERANCE` in `scripts/lib/visual.mjs`).
- A line named `backdrop-…` is a backdrop picture: a whole window of a sketch of the app over the idea, in the line's own window and mode (`renderBackdrop`, at `BACKDROP_ZOOM`).
  - It fails when more than 4 pixels differ by more than 8 in a channel (`BACKDROP_PIXELS`): one changed letter of a label moves more pixels than that, and two renders of one line differ by none.
  - A drawing that cannot be read or drawn, a window over `BACKDROP_BOUND` and a backdrop name printed twice are named failures.
  - The eighteen are `backdrop-<idea>-mid-dark`, `-mid-light` and `-noweek-dark` for each idea in its own colors; `backdrop-aurora-lit-dark` and `backdrop-eitr-warm-light` at `stronger`; `backdrop-aurora-custom-dark` and `backdrop-plumb-custom-light` in picked hues; and `backdrop-aurora-extras-dark` and `backdrop-plumb-extras-dark` with every extra label, all printed by `look-scenes`.
  - Test `snapshots` prints two more, of the pane and the band at custom.
- The hologram and band pictures are drawn in DejaVu Sans Mono, and the backdrop pictures in DejaVu Sans and DejaVu Sans Bold beside it. Another font moves their pixels, so install those. The tool's font guard names only the Mono, so a missing Sans is not named.
- After a change to what is drawn, `node scripts/visual.mjs .ci/test.log --update` writes the new renders as references, unapproved. `.ci/test.log` is the log of CI's tests stage (`scripts/ci/tests.sh`). Only an approved image counts: `tests/visual/approved.json` holds what a person approved, and a person looks at each image before `--approve` runs on it.
- Until a person approves it, a moved reference is judged skipped, not failed (`judgeImage`), so CI ends PASS: name each image waiting for a look.
