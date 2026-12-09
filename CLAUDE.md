# skyggn

A Claude Code mod that shows what a session's agents, workflows and background tasks are doing: a band above the prompt, and a pane with a hologram of them.
The README says what it is and how to install it; `docs/runbook.md` takes a person through it, `docs/guide.md` and `docs/grafana.md` are the references, and `docs/development.md` covers the tests. This file is what a new session needs to carry on.
Known limits: `docs/guide.md` for the mod and `docs/grafana.md` for the stack, each in its section of that name; what no check proves: `docs/development.md`.
This file is the core: the rules that bind every change, the map, and how to run things. The rest is in topic files under `docs/agents/`, read on demand: the map says which one to read first for each area.

## Getting started

- Load the mod from this folder: `CLAUDE_CODE_PLUGIN_DIRS` naming it in the `env` block of Claude Code's settings file (`node scripts/grafana.mjs setup` writes it), or `claude --plugin-dir <folder>` for one terminal session. A session then loads the mod from here, whatever is in the working tree.
- Desktop threads do not watch plugin folders. Copying files changes nothing in a running Desktop thread. `/reload-plugins` there loads the new files, runs `register` and `session.start` again, and keeps the session's state. A terminal session started with `--plugin-dir` reloads by itself about a second after files land.
- The pane's bottom line shows the running version. Never say the latest is running until that line confirms it.
- Bump the version in `.claude-plugin/plugin.json`, `package.json`, `package-lock.json` (its `version` and `packages[""].version`) and `VERSION` in `hooks/scenarios.ts`. Specs check they match. A public version is tagged with `claude plugin tag` (`skyggn--v<version>`, from a clean tree, `--dry-run` first), which checks the manifest's version before it tags.
- Two engine builds matter: the `claude` on the PATH, and the Desktop app's own, the newest file under `~/.claude/remote/ccd-cli/`. They differ (2.1.318 and 2.1.337 for 0.16.0, which is tested with 2.1.335 too), and the mod must work on both.

## Rules for a change

- Keep the mod's outside access as narrow as it is. `tests/allowed-calls.txt` lists the 21 call types and `tests/allowed-hooks.txt` the 16 events it listens to (`command.run{command=skyggn-grafana}` answers `/skyggn-grafana`).
  A spec holds both files to validate's own lists. A new call type or hook widens what the mod reaches: list it in `tests/allowed-*.txt` and name it in the change.
- Stop and ask before committing. Approval for one commit does not cover the next. A push is the maintainer's act.
- Update the README or the doc it links and add tests for each piece.
- A person approves each new or changed reference image before `--approve` runs on it.
- Say plainly which steps still need real agents or human eyes. A skip is never a pass.
- Keep the UI short and obvious, with little text.

## Privacy, identity and a person's own stack

- Never send `task`, `said`, tool lines or command lines, whatever the options. An ended agent's report goes only with `otlpReports` exactly `true` beside an `otlpEndpoint`, and of the session's folder only its last segment leaves (`askRoot`): the rules are in `docs/agents/telemetry.md`, and the access spec pins each call site.
- Identity (the email, account, organization and install id keys Claude Code sends) is held back at the stack's door unless the person starts it with `--identity keep` (on `start` or `up`), and goes to a remote in no list of groups (`scripts/specs/grafana-groups.spec.mjs` renders each one): `docs/agents/collector.md`.
- A remote's token is only ever in its file: never in a variable, an argument, a config, a rendered config or a printed line (`docs/agents/collector.md`); `token` puts it there, asked for unseen.
- A machine's label (`label <name>`) is the person's own choice: never guessed, sent as `service.instance.id` to a remote alone, never to the stores.
- Never sign in a made-up account where the network can leave the machine (`docs/agents/telemetry.md`).
- No check or agent uses the default ports, compose project (`skyggn-grafana`), settings file or config file: a person's own stack and settings may be there. Every run names its own.

## Memory

- Keep each process under 1.5 GB, and run one heavy job at a time (the full `scripts/ci.sh` is one, a stack is another), so a run fits a machine with little memory.
- Run the mod's tests one file at a time, each in a scratch copy under a 1.4 GB cap: `scripts/run-tests.sh [file…]` does that (`SKYGGN_CLAUDE=<build>` for the other build; `WORK`, `OUT` and `SKYGGN_TEST_MEMORY` are in its head), and on both builds. It leaves out the test file a build cannot run, and says so.
- Run the script specs one file at a time too: `systemd-run --user --scope -q -p MemoryMax=1400M -p MemorySwapMax=0 node --test scripts/specs/<name>.spec.mjs`, with a throwaway `CLAUDE_CONFIG_DIR` and `SKYGGN_GRAFANA_SETTINGS`, and `NODE_OPTIONS="--import=$PWD/scripts/specs/no-network.mjs"`, the guard `scripts/ci.sh` loads, so no node program a spec runs reaches the network.
- The Grafana specs also take `SKYGGN_GRAFANA_OFFSET`, `SKYGGN_GRAFANA_DATA`, `SKYGGN_GRAFANA_CONFIG` and `SKYGGN_GRAFANA_SETTINGS` of your own, never those of a person's own stack.
- Run Go commands under the same cap, with `GOPROXY=off` and `GOSUMDB=off` so no module is fetched and no checksum database is asked: the SDK must be in the module cache (`go mod download`, once, fetches it).

## Commands

```bash
npm install
scripts/ci.sh
```

`scripts/ci.sh` costs no model tokens and takes several minutes. `SKYGGN_SKIP_TERMINAL=1` skips the real `claude` checks, which then show as skipped, and takes about a minute.
The Grafana check needs the stack's binaries in its cache: `~/.cache/skyggn/grafana` once `node scripts/grafana.mjs up` has run, or another that `SKYGGN_GRAFANA_CACHE` names. Without them it shows as skipped.
It never downloads, and never touches the default data folder, which is a person's own stack's. It uses offset 12000 unless `SKYGGN_GRAFANA_OFFSET` is set: never set that to the offset of a person's own stack (0 by default).
The Alloy check and what it skips are in `docs/agents/collector.md`, the Grafana check's proofs in `docs/agents/stack.md`.
CI's `go` stage checks the dashboards' Go (gofmt, vet, tests) offline, and fails when a command changes `go.mod` or `go.sum`, or when the two tests that hold the files and their two folders to the code (`TestFilesEqualTheCode`, `TestTheFolderHoldsTheListedDashboardsAlone`) do not pass; it shows as skipped without Go 1.26 or the SDK in the module cache, and `SKYGGN_WANT_GO=1` fails it instead.

It runs on the `claude` on the PATH, and runs the tests a second time on the newest build under `~/.claude/remote/ccd-cli/`. To turn that round, and then leave the folder with the PATH build's types:

```bash
SKYGGN_CLAUDE="$(ls -t ~/.claude/remote/ccd-cli/* | head -1)" SKYGGN_ALT_CLAUDE="$(command -v claude)" scripts/ci.sh
scripts/ci.sh
```

After an intended change to what the mod draws:

```bash
node scripts/update-snapshots.mjs
node scripts/visual.mjs .ci/test.log --update
node scripts/visual.mjs --approve <names>
node scripts/terminal-check.mjs --update
```

Read every regenerated file. Run `--approve` only after a person has looked at each image.

After a change to a dashboard, made in its Go file under `internal/dashboards` (`grafana/dashboards/*.json` and `grafana/folders/skyggn.json` are generated: never edit them by hand):

```bash
go generate ./...
go test ./...
```

A panel with a target is also keyed by its title in `PANEL_NEEDS` (`scripts/lib/what-leaves.mjs`), and a panel the Grafana check needs filled is named by its id, title and targets' letters in `MUST_HAVE_DATA` (`scripts/lib/grafana-check.mjs`): a change to one of those changes its entry there too, and `grafana-dashboards` or `grafana-check` fails, naming the panel, while they differ.
Then the quick set of the specs that read the files, one at a time: `grafana-dashboards`, `grafana-groups`, `grafana-usage`, `grafana-check`, `grafana-identity`, `grafana-alloy-check`, `what-leaves`, `docs`, `dashboard-files`, `grafana-cloud`; `scripts/ci.sh` runs the whole. Commit the Go and the JSON together.

The real-engine checks start a real `claude` in tmux against a scripted fake model, never a real one: what they need is in `docs/agents/testing.md`.
The backdrop check loads a second small mod beside this one, `scripts/fixtures/backdrop-probe`: a fixture of that check alone, not part of the mod. It is outside `hooks/`, so validate's lists and the access spec's counts do not take it in.

## The map

Each area: its files, what they hold, the tests to start with, and the topic file to read first. The tests named are where to start, not every test that asserts the area's behavior.

- **State and the hooks**, read first `docs/agents/engine.md`:
  - `hooks/register.tsx`: the file the manifest names: `register`, which sets `limits` from the options and the `look` from the palette, registers the event hooks and the `/skyggn`, `/skyggn-clear` and `/skyggn-grafana` commands, and calls each area's helper where its hooks stand in the order (`walkHooks`, `bandHooks`, `paneHooks`, `backdropHooks`). It re-exports the names the tests import.
  - `hooks/hooks.json`: the manifest of the hooks module, which names `register.tsx` as its one module.
  - `hooks/changes.ts`: what a clear forgets and its undo (`undoKeptAt`), notes on presses, the second tries of workflow agents, stops and how each ended, and the sweep.
  - `hooks/constants.ts`: the fixed numbers and words the rest reads, `PANE` (the pane's id) among them.
  - `hooks/state.ts`: what is on show (a demo's copy or the real atoms, `currentView`, `currentWords`) and the writes to it (`change`), the cards' one queue (`writeCards`), the clock a drawing runs by (`viewClock`),
    and the look and backdrop a thread draws with by `inForce` (`drawnLook`, which also gives the pane's look and the band's, and the pane's picture rows as a `PictureSet`), what a new thread starts with (`freshLook`), whether a default stands (`defaultStands`), and the open button's state (`openButtonInForce`).
  - `hooks/defaults.ts`: the atoms' defaults with a name, and `UNDO_MS`, written once.
  - `hooks/options.ts`: the options the module runs by (`limits`), and how each is read; `register` sets them from the options.
  - `hooks/acts.ts`: what a press does (`perform`) in the pane, the band and the walkthrough, the width the pane was last drawn at (`paneDrawnAt`), skyggn turned off or on in this thread (`turnSkyggn`), the wait every turn off or on keeps for the picks, read at a start or after a reset (`holdTurns`, `picksRead`, `within`), and the backdrop cleared or put back after a reset (`pickedUp`).
    The put-back after a reset is only where an idea of skyggn's stood or one is owed (`restoreAgain` in `hooks/backdrop.tsx`); a turn after a reset first waits for a keeping at a move under way (`followed` in `hooks/picks.ts`). A look fold press is written into the state by `pressed`. `within` also bounds each command's register at a start and the pane's open, and lets a refusal through.
  - Tests: `state`, `liveness`, `runs`, `failures`, `undo`, `controls`, `skyggn`, `regressions`, `off`, `commands`.
- **The view as data**, read first `docs/agents/engine.md`, and `docs/agents/pane.md` for when the clock draws again:
  - `hooks/view.ts`: cards, runs and tasks read, tidied, sorted and filtered, their figures and states in words and colors, and what needs the person.
  - `hooks/clock.ts`: what the clock alone changes in what is drawn (`clockSays`).
  - `hooks/text.ts`: the terminal's text measured in cells, fitted, wrapped, and an age said short; the band's `Cell`.
  - Tests: `runs`, `tasks`, `words`, `refresh`; an age said short is asserted also in `band`, `liveness`, `failures`, `hologram` and `rows`.
- **The pane**, read first `docs/agents/pane.md`, and `docs/agents/pictures.md` for its colors (each a role of `look`): drawn in `hooks/pane.tsx`'s `paneHooks`; what a press does is `perform` in `hooks/acts.ts`.
  - `hooks/rows.ts`: only the tables' math (facts packed into lines, the columns a table takes).
  - `hooks/pane.tsx`: the pane, layers 1 to 3: its `Pane` hook (`paneHooks`: rows, folds and foot, the look fold by group with make default and forget default), its demo menu and banner.
  - `hooks/legend.ts`: the legend's rows, the menus' options, every word of the look fold (`LOOK_WORDS`, the extra labels as their row draws them, `extraDrawn`, and their note, `extrasNote`), and the one reply of every command to a word it does not take (`noSuchWord`).
  - `hooks/palette.ts`: the palettes' names, `lookOf` (which makes a `look` from the dark half of a palette whose colors are `PALETTES` in `hooks/look/kit.ts`, shared with the backdrop's ideas), `BESIDE` (the roles the kit has no name for),
    a look in picked hues (`customLook`) and the pane's and the band's (`paneLookOf`, `bandLookOf`), the rows of hue dots (`HUE_ROWS`, `huesMoved`) and the extra labels (`EXTRAS`, and what the fold offers of them and why it does not offer the rest, `extrasOffered`),
    the look fold's choices read tidy (`tidyChosen`, `tidyDefault`), what wins key by key (`inForce`), the rows the fold shows (`shownKeys`), the keys a thread draws (`drawnKeys`, what forget default takes), each surface's colors read tidy (`colorsOf` for the option, `backdropColorsOf`, `paneColorsOf`, `bandColorsOf`), and `look`, the pane's colors.
  - Tests: `pane`, `rows`, `tasks`, `fold`, `rows-picture`, `pane-layers`, `palette`, `picture`, `tour`, `snapshots`; for a color, also `look-kit`, `look-scenes` and spec `look`.
- **The band**, read first `docs/agents/pane.md`, `docs/agents/pictures.md` for its Svg, its colors and its hollow bars, and `docs/agents/engine.md` for the clear and the `undo` atom:
  - `hooks/band.tsx`: the band as data (its cells, the need before the open button, the clear or its undo, when it hides), its row in the band's own look (`bandLook`), the open button alone while the band is down (`idleRow`), and its `AbovePrompt` hook (`bandHooks`); what a press does is `perform` in `hooks/acts.ts`.
  - Tests: `band`, `undo`, `usage`, `snapshots`.
- **The pictures**, read first `docs/agents/pictures.md`:
  - `hooks/picture.tsx`: pure SVG, drawn on every surface but the terminal: the hologram as its three layers (`hologramLayers`) and joined (`hologram`), the band's picture, and the rails of presses under both.
  - Tests: `hologram`, `picture`, `layers`, `still`, `pane-layers`, `words-picture`, `palette`, `snapshots` (its SVG lines), and the helper `tests/picture-layers.ts`; spec `layers`; for a color, also `look-kit`, `look-scenes` and spec `look`.
- **The backdrop and its kit**, read first `docs/agents/pictures.md`, and `docs/agents/pane.md` for the look fold's rows and what is kept:
  - `hooks/backdrop.tsx`: the backdrop: its `Backdrop` render hook (`backdropHooks`), the theme set on a press of an idea, set again by `setAgain` (a `colors` press, a palette press at `palette`, or a dot that moves a hue its pair is drawn in), the pair an idea is handed (`pairFor`),
    put back once at a start (`restore`) and at a turn on where off took it (`putBack`), cleared on a press of off, or at skyggn turned off in the thread, while an idea of skyggn's stands, and when a pick's set answers while the thread is off (`markHidden`), the foot's figures and the extra labels' it draws (`dataOfShown`), and whether the engine has a theme (`canBackdrop`).
    It is cleared after a reset into a conversation kept off, as off clears it, or into one whose picks draw no idea, with nothing owed (`pickedUp` in `hooks/acts.ts`), and put back after a reset too, only where an idea of skyggn's stood or one is owed (`restoreAgain`); none is owed once a set of it has answered (`pickIdea`), or once the engine asks for another plugin's Backdrop.
  - `hooks/picks.ts`: the look fold's presses kept for each thread in the store, read at a start (`loadPicks`) and written at a press and when skyggn is turned off or on (`keepPicks`), and while off under the id a `/clear` moved to, and after a reset (`keepAtMove`, `pickUp`), and the default for new threads (`loadDefault`, `keepDefault`, `heldDefault`); the one file that names `$.store`.
    A turn off or on, as `turnSkyggn` begins, and a look fold press, as it is written into the state, go into the thread's picks in the module's memory before their keeping awaits anything (`turnTyped`, `pressMade`), and each asks the id its entry goes under, the turn before its write and the press at once (`askTurnId`).
    A turn made while a reset's read waits is noted (`noteTurn`), so a late answer keeps that turn's off or on. A turn after a reset first waits for a keeping at a move under way (`followed`).
    Where a reset is first seen, the thread's picks are put into the state at once (`owePicks`, `lend`), the reset owed until a read answers. Every ask of the store or of the session's id in this file is given up at `PICKS_WAIT_MS`, set here, and counts as refused (`inTime`); the give-up is a `NoAnswer`, which a caller outside this file can tell from a refusal (`givenUp`).
    Keepings read and write the list one after another (`listed`), each once every earlier one's write is taken, refused or given up, so each keeping not refused or given up writes its own id's entry, unless it meets a reset, or one landed since its turn's or press's id was asked: then it writes only that turn's or press's entry, under the id asked before the reset (`keptAtReset`).
    That entry holds the thread's picks as at the first reset after the ask, and is not written where that id is one that reset or a later one loaded under, or the session's id asked again. A write given up but taken late, once another write of its key was taken while it was out, is followed by a fresh keeping, or for the default by the default as it stands (`lateWrite`).
  - `hooks/look/`: the kit, the shared places of the labels and the four ideas (rivers, aurora, plumb, eitr) the backdrop draws, pure; every file of it is named in `docs/agents/pictures.md`.
    `hooks/look/hue.ts`: OKLCH and the eight hues; `stronger` and `custom`, the pair a palette or picked hues hand an idea.
  - Tests: `backdrop`, `backdrop-set`, `backdrop-steps`, `off-theme` (2.1.330 and later), `backdrop-older` (builds before it), `fold`, `look-kit`, `look-scenes`, and `scripts/specs/look.spec.mjs` (by itself); specs `access` for the theme and the store, `presses` for two presses at once, and `backdrop-check` for the pure part of `scripts/backdrop-check.mjs` (the put-back on a real engine).
- **Usage**, read first `docs/agents/usage.md`:
  - `hooks/usage.ts`: the context and the usage windows asked, kept when one moved, what the foot and the band draw of them, and what the extra labels need beyond them (`usageExtra`), read by the backdrop alone; what the figures drawn tell the look fold (`toldOf`).
  - Tests: `usage`.
- **skyggn's records**, read first `docs/agents/telemetry.md`, and `docs/agents/collector.md` for a new record or attribute (the contract lists each with its class and its place: its group, two groups joined by `+`, with its record, `always`, `words`, `never` or `label`):
  - `hooks/export.ts`: what is sent, pure (no call to the engine).
  - `hooks/records.ts`: the outbox, the session's id (`askId`, asked for the outbox and for the look fold's keeping, `loadPicks`, `askTurnId`, `keepPicks`, `keptAtReset` and, at each tick while the thread is off or a reset's picks are owed, `keepAtMove`) and folder (asked for the outbox), the sending the poller calls (`sendRecords`), and the session's point sent.
    The sending's id ask and POST are each given up at a bound (`answerBy`), and a redirect answered to a POST or a point stops it for the load (`out.redirected`).
  - Tests: `export`; specs `access`, `grafana-contract`.
- **Demo, tour and walkthrough**, read first `docs/agents/testing.md`:
  - `hooks/scenarios.ts`: demo data and fixtures, the `STEPS` list shared by the walkthrough and CI, the tour, and `VERSION`.
  - `hooks/walkcards.tsx`: the walkthrough's cards in the pane: the tour's, an eye check's and a step's.
  - `hooks/demo.ts`: a demo loaded and wiped, what a press on a fake agent would have done (`wouldHave`), and the walkthrough or tour ended with it; `hooks/walk.ts`: the walkthrough, the tour and the eye checks started, moved on and judged, and the `/skyggn-demo` and `/skyggn-walkthrough` commands (`walkHooks`, which `register` calls in their place).
  - Tests: `demo`, `tour`, `walkthrough`, `steps`; specs `summary`, `ci-summary`, `agents`.
- **The state contract**, read first `docs/agents/engine.md`:
  - `types/index.d.ts`: the state contract.
  - Spec: `types`.
- **The stack**, read first `docs/agents/stack.md`: `scripts/grafana.mjs` (the command; `package.json`'s `bin`), `scripts/lib/grafana.mjs` (its pure part), `grafana/` (configs, the dashboards' and the Folder's generated files, compose), `scripts/grafana-gpu.mjs`, `scripts/grafana-check.mjs` (its `provisioned` step: `provisionedWrong` in `scripts/lib/grafana-check.mjs`).
  - `scripts/lib/grafana-cloud.mjs`: the pure part of `cloud learn` and `cloud files`, the push to a Grafana Cloud stack with gcx; `scripts/lib/dashboard-files.mjs`: the reader of the dashboard files' panels, queries and variables, by v2's keys.
  - `scripts/lib/doctor.mjs` and `scripts/lib/setup.mjs` (`doctor` and `setup`), `scripts/lib/child.mjs` (doctor's children, setup's waits, and both commands' stop at a signal).
  - Specs: `grafana`, `grafana-dashboards`, `grafana-demo`, `grafana-machine`, `grafana-check`, `grafana-cloud`, `dashboard-files`, `doctor`, `setup`, `status-json`, `start-way`, `child` (with `scripts/specs/fakes.mjs`).
- **The dashboards as code**, read first `docs/agents/stack.md`: the four dashboards in Go with Grafana's Foundation SDK, as Grafana's v2 dashboard resources; `grafana/dashboards/*.json` and `grafana/folders/skyggn.json` (the Folder they are filed in) are their output.
  - `go.mod` (module `github.com/ymur-studio/skyggn`, `go 1.26.0`, the SDK v0.0.22, `node_modules` ignored), `go.sum`, `.gitattributes` (LF for every text file, with `core.autocrlf=true` too; `binary` on the PNGs; `-text` and `linguist-generated` on the generated files; `text eol=lf` on the Go files, `go.mod`, `go.sum`, `.mjs` and `.sh`).
  - `cmd/skyggn-dashboards/main.go`: builds every dashboard and the Folder, then writes `<dir>/<name>.json` for each dashboard and `<folders>/skyggn.json` (one that fails to build leaves both folders as they were; it takes no arguments but -dir and -folders); `go generate ./...` runs it into `grafana/dashboards` and `grafana/folders`.
  - `internal/dashboards/`: `doc.go` (what it makes, in the SDK's `dashboardv2` form), `dashboards.go` (the list, `boards`, each name and uid; `skyggnDashboard`; `Render`), `folder.go` (the Folder and the annotation that files a dashboard in it), `layout.go` (`at` and `place`: each panel's id and place on the grid),
    `write.go` (the writer), `links.go` (the links between the dashboards, and a field's),
    `datasources.go` (the pickers' variables, the export labels, the query helpers), `variables.go` and `panels.go` (what the three dashboards that ask stores share), and `start.go`, `overview.go`, `session.go`, `usage.go`, one a dashboard.
  - `internal/queries/queries.go`: the panels' query texts more than one dashboard asks (the pickers' are in `variables.go`), and the usage command's panel ids and texts, which `scripts/lib/grafana-usage.mjs` reads from `usage.json` (its `FROM_DASHBOARD` holds the ids again); no SDK import.
  - Tests: `internal/dashboards/files_test.go` (with the table of every panel's id and place), `internal/dashboards/write_test.go`, `internal/dashboards/links_test.go`; specs `go-check`, `grafana-dashboards`, `dashboard-files`, `grafana-usage`, `docs`.
  - A person's runbook for this code, `docs/dashboards.md`: its shape, one panel read through, and recipes (a change, a panel, a shared query, a picker or a link, a fifth dashboard, a newer SDK), each but the newer SDK's worked through an example change, with what each check says.
- **The collector, identity, Alloy and forwarding**, read first `docs/agents/collector.md`: `grafana/conf/otelcol.yaml`, `grafana/alloy/`, `grafana/contract/records.v1.json` (the groups, each key's place), `scripts/lib/grafana-model.mjs` (a list read apart), `scripts/what-leaves.mjs` and `scripts/lib/what-leaves.mjs` (`docs/what-leaves.md`, panel needs), `scripts/grafana-alloy-check.mjs`.
  - Specs: `grafana-identity`, `grafana-alloy`, `grafana-alloy-check`, `grafana-contract`, `grafana-groups`, `what-leaves`.
- **Tests, specs and checks**, read first `docs/agents/testing.md`: `tests/` (the mod's tests by area), `scripts/` (CI, the image and snapshot tools, the real-engine checks, `scripts/lib/`, `scripts/specs/`, `scripts/probes/`, `scripts/fixtures/`), and the go stage, `scripts/go-check.mjs` with its pure part `scripts/lib/go-check.mjs`.
  - `scripts/specs/no-network.mjs`: the guard every spec run loads through `NODE_OPTIONS` (`scripts/ci.sh`, and `cleanEnv` in `scripts/specs/fakes.mjs` for a spec's node children), which refuses a connection to any host but this computer's own.
  - Specs: `go-check`, `ci-summary`, `no-network`; `license` holds what every file says of the license.

How the files under `hooks/` share state and reach each other:

- The engine's state scan takes a direct `read` or `update` of an atom only from a `const` of the same file: one imported, or handed to another file's function, fails validate (seen on 2.1.318 and 2.1.330), and validate does not notice two files declaring one atom differently.
  So a file declares, in a plain `const` of one line named as its key (plugin `skyggn`), each atom it reads or updates directly and no other; every declaration of one atom has the same text; a default with a name comes from `hooks/defaults.ts`; an atom is never exported or passed to another file's function.
  `atom`, `read` and `update` are taken from `claude-code` under their own names and only called. `scripts/specs/atoms.spec.mjs` holds this. A new atom also needs its key in `types/index.d.ts` and the count in that spec.
- What is on show (the `View` keys) is read through `currentView` or `currentWords` and written through `change` (`hooks/state.ts`), so a demo's copy takes it; a direct read or update of one of those atoms is of real state alone.
- An atom's comment stands at one of its declarations, where its meaning lives; the others carry none (no spec holds this). Search for `key: '<name>'` to find it.
- No file under `hooks/` imports `hooks/register.tsx`, and the imports under `hooks/` have no cycle (`scripts/specs/imports.spec.mjs`): each file loads after every file it imports, so it may use at load what it imports.
- A module `let` lives with what assigns it, and another file sets it through a function and reads it as a live import: `limits` (`setLimits`), `look` (`setLook`), `undoKeptAt` (`setUndoKeptAt`), `paneDrawnAt` (`setPaneDrawnAt`).
- `const PANE = 'skyggn'` is written in `hooks/constants.ts` and again in `hooks/pane.tsx`: the state scan reads the `Pane` hook's filter only from a const of its own file. The atoms spec holds the two equal.
- `hooks/register.tsx` re-exports every name the tests import from it, so a move between these files changes no test.
- `hooks/export.ts` makes no `$` call: every call is in `hooks/register.tsx` or a file beside it, and validate lists every file's calls on its one `./register.tsx calls:` line, which CI and the access spec read.

## Over the line limit

No file under `hooks/` is over 1,200 lines unless it is listed here with its reason; `scripts/specs/agent-docs.spec.mjs` holds that, and that the map names every file under `hooks/`.

- `hooks/scenarios.ts`: plain node loads it (`scripts/ci-summary.mjs`, and the summary, ci-summary and agents specs), and a re-export path that node accepts (with `.ts`) the engine's type config refuses, and the other way round, so it is not split.

## Topic files

- `docs/agents/engine.md`: the engine's rules for loading and state, and what it tells a mod.
- `docs/agents/pane.md`: the pane and the band in the terminal and on Desktop, and the look fold's state.
- `docs/agents/pictures.md`: the Svg pictures, the colors, the backdrop's ideas and kit, and the reference pictures.
- `docs/agents/usage.md`: the session's context and usage figures.
- `docs/agents/telemetry.md`: what Claude Code exports and what skyggn sends.
- `docs/agents/stack.md`: the local stack, its command, its stores and dashboards (and the Go that writes them), and the Grafana check.
- `docs/agents/collector.md`: the collector, identity at the door, Alloy, forwarding, and the Alloy check.
- `docs/agents/testing.md`: the test sandbox, the specs and the real-engine checks.
