# skyggn

A Claude Code mod that shows what a session's agents, workflows and background tasks are doing: a band above the prompt, and a pane with a hologram of them.

This file holds the rules every change keeps, how to run things, and a map of the code; the map names the topic file under `docs/agents/` to read before changing each area.

The README says what it is and how to install it; `docs/runbook.md` takes a person through it, `docs/guide.md` and `docs/grafana.md` are the references, and `docs/development.md` covers the tests.

Known limits: `docs/guide.md` for the mod and `docs/grafana.md` for the stack, each in its section of that name; and [what is still to do](docs/still-to-do.md).

## Getting started

- Load the mod from this folder: `CLAUDE_CODE_PLUGIN_DIRS` naming it in the `env` block of Claude Code's settings file (`node scripts/grafana.mjs setup` writes it), or `claude --plugin-dir <folder>` for one terminal session. A session then loads the mod from here, whatever is in the working tree.
- `mod/` is the plugin folder an install by name copies: `mod/.claude-plugin/plugin.json`, `mod/hooks/`, `mod/types/index.d.ts`, `mod/README.md`, `mod/LICENSE` and `mod/NOTICE` (spec `plugin-folder`; the install check installs it). The root's manifest is `mod/`'s but that it names `mod/hooks/hooks.json` and `mod/types/index.d.ts`, so a clone loads the same files; an option goes in both.
- An install by name (`/plugin install skyggn --marketplace ymur-studio/skyggn`) is `skyggn@skyggn`, with its options under `pluginConfigs."skyggn@skyggn"`. This folder is the `skyggn@inline` copy, and takes its place when both are on. The stack's commands need a clone.
- Desktop threads do not watch plugin folders. `/reload-plugins` there loads the new files, runs `register` and `session.start` again, and keeps the session's state. A terminal session started with `--plugin-dir` reloads by itself shortly after files land.
- Bump the version in both manifests (the root's and `mod/`'s), `package.json`, `package-lock.json` (its `version` and `packages[""].version`) and `VERSION` in `mod/hooks/scenarios.ts`; specs check they match. A public version is tagged with `claude plugin tag mod` (`skyggn--v<version>`, from a clean tree, `--dry-run` first). The tag, like a commit, waits for the maintainer's word.
- The foot shows the version, so a bump makes the snapshots and the terminal captures again (the tools after an intended change, under Commands), and the version the person's pages name changes with it (spec `docs` holds it to the code).
- Two engine builds matter: the `claude` on the PATH, and the Desktop app's own, the newest build by version under `~/.claude/remote/ccd-cli/`. They may differ, and the mod must work on both; the tested builds are `TESTED` in `scripts/lib/doctor.mjs`. The pane's bottom line shows the running version: never say the latest is running until that line confirms it.
- Words these pages use: *the engine* is the Claude Code build that runs the mod; an *atom* is one named value of a session's state that the engine keeps (`atom`, `read`, `update` from `claude-code`); a *thread* is a conversation carried on across `/clear` and `/branch`, under a session id that moves at each.

## Rules for a change

- Keep the mod's outside access as narrow as it is. `tests/allowed-calls.txt` lists the 22 call types and `tests/allowed-hooks.txt` the 16 hooks it registers (`command.run{command=skyggn-grafana}` answers `/skyggn-grafana`). A spec holds both files to validate's own lists. A new call type or hook widens what the mod reaches: list it in `tests/allowed-*.txt` and name it in the change.
- Stop and ask before committing. Approval for one commit does not cover the next. A push is the maintainer's act.
- Update the README or the doc it links and add tests for each piece. A person approves each new or changed reference image before `--approve` runs on it.
- Say plainly which steps still need real agents or human eyes. A skip is never a pass. Keep the UI short and obvious, with little text.

## Privacy, identity and a person's own stack

- Never send `task`, `said`, tool lines or command lines, whatever the options. An ended agent's report goes only with `otlpReports` exactly `true` beside an `otlpEndpoint`, and of the session's folder only its last segment leaves (`askRoot`): the rules are in `docs/agents/telemetry.md`, and the access spec pins each call site.
- The mod sends to an address on this machine alone, http or https: an `otlpEndpoint` counts only where a URL parser reads its host as `127.0.0.1`, `localhost` or `[::1]` (`endpointOf` in `mod/hooks/export.ts`, copied as `skyggnSends` in `scripts/lib/grafana.mjs`). Nothing goes while a web proxy could carry it (`isProxied`, in both). What goes further is forwarded, in the groups a person picks.
- Identity (the email, account, organization and install id keys Claude Code sends) is held back at the stack's door unless the person starts it with `--identity keep` (on `start` or `up`), and goes to a remote in no list of groups (`scripts/specs/grafana-groups.spec.mjs` renders each one): `docs/agents/collector.md`.
- A remote's token is only ever in its file: never in a variable, an argument, a config, a rendered config or a printed line (`docs/agents/collector.md`); `token` puts it there, asked for unseen.
- A machine's label (`label <name>`) is the person's own choice: never guessed, sent as `service.instance.id` to a remote alone, never to the stores. Never sign in a made-up account where the network can leave the machine (`docs/agents/telemetry.md`).
- No check or agent uses the default ports, compose project (`skyggn-grafana`), settings file or config file: a person's own stack and settings may be there. Every run names its own.

## Memory

- Keep each process under 1.5 GB, and run one heavy job at a time (the full `scripts/ci.sh` is one; so is any stack, one you start by hand too), so a run fits a machine with little memory. `scripts/ci-builds.sh` runs builds side by side, each under a cap, and its lock keeps one heavy step at a time across them; neither it nor `SKYGGN_CI_LANES=1` is for a machine with little memory.
- Run the mod's tests one file at a time, each in a scratch copy under a 1.4 GB cap: `scripts/run-tests.sh [file…]` does that (`SKYGGN_CLAUDE=<build>` for the other build; `WORK`, `OUT` and `SKYGGN_TEST_MEMORY` are in its head), and on both builds. It leaves out the test file a build cannot run, and says so.
- Run the script specs one file at a time too: `systemd-run --user --scope -q -p MemoryMax=1400M -p MemorySwapMax=0 node --test scripts/specs/<name>.spec.mjs`, with a throwaway `CLAUDE_CONFIG_DIR` and `SKYGGN_GRAFANA_SETTINGS`, and `NODE_OPTIONS="--import=$PWD/scripts/specs/no-network.mjs"`, the guard `scripts/ci.sh` loads, so no node program a spec runs reaches the network.
- The Grafana specs also take `SKYGGN_GRAFANA_OFFSET`, `SKYGGN_GRAFANA_DATA`, `SKYGGN_GRAFANA_CONFIG` and `SKYGGN_GRAFANA_SETTINGS` of your own, never those of a person's own stack. Run Go commands under the same cap, with `GOPROXY=off` and `GOSUMDB=off` so no module is fetched and no checksum database is asked: the SDK must be in the module cache (`go mod download`, once, fetches it).

## Commands

- `npm install`, then `scripts/ci.sh`, which costs no model tokens and takes several minutes. `SKYGGN_CI_PART=commit` runs only `go` and the script specs, with no Claude Code session: the run for a change to the scripts, the docs, the stack or the dashboards' Go. `build` runs the checks on a Claude Code build, and `slow` the slower specs under `scripts/specs/slow/`, before a release.
- `SKYGGN_SKIP_TERMINAL=1` skips the real `claude` checks, which then show as skipped. The mod's own words are checked by the build part's tests. One spec runs `claude plugin validate` only with a `claude` on the PATH, and some tests need tmux or the engine's types; each skip shows in the summary. More in `docs/agents/testing.md`.
- The Grafana check needs the stack's programs in its cache: `~/.cache/skyggn/grafana` once `node scripts/grafana.mjs up` has run, or another that `SKYGGN_GRAFANA_CACHE` names. Without them it shows as skipped. It never downloads, and never touches the default data folder, which is a person's own stack's.
- It uses offset 12000 unless `SKYGGN_GRAFANA_OFFSET` is set. `SKYGGN_CI_LANES=1`, which runs lanes side by side (`docs/agents/testing.md`), uses `SKYGGN_CI_GRAFANA_OFFSET` (12000) and `SKYGGN_CI_ALLOY_OFFSET` (13000) instead. Never set one to the offset of a person's own stack (0 by default).
- After an intended change to what the mod draws: `node scripts/update-snapshots.mjs`, `node scripts/visual.mjs .ci/test.log --update`, `node scripts/visual.mjs --approve <names>` and `node scripts/terminal-check.mjs --update`. Read every regenerated file. Run `--approve` only after a person has looked at each image.
- `scripts/update-snapshots.mjs` runs `tests/snapshots.test.tsx`, the one test file that prints `SKYGGN-SNAPSHOT` lines, through `scripts/run-tests.sh`, with that script's memory cap and throwaway `CLAUDE_CONFIG_DIR`. When the run does not start or does not end whole, it writes nothing, says so and exits with an error (spec `update-snapshots`).
- A dashboard is changed in its Go file under `internal/dashboards`, then `go generate ./...` and `go test ./...`: `grafana/dashboards/*.json` and `grafana/folders/skyggn.json` are generated, never edited by hand. Commit the Go and the JSON together.
- A panel with a target is also keyed by its title in `PANEL_NEEDS` (`scripts/lib/what-leaves.mjs`), and a panel the Grafana check needs filled is named by its id, title and targets' letters in `MUST_HAVE_DATA` (`scripts/lib/grafana-check.mjs`): a change to one of those changes its entry there too, and `grafana-dashboards` or `grafana-check` fails, naming the panel, while they differ.
- Then the quick set of the specs that read the files, one at a time: `grafana-dashboards`, `grafana-groups`, `grafana-usage`, `grafana-check`, `grafana-identity`, `grafana-alloy-check`, `what-leaves`, `docs`, `dashboard-files`, `doc-tables`, `grafana-cloud`; `scripts/ci.sh` runs the whole.
- The real-engine checks start a real `claude` in tmux against a scripted fake model or a local recorder, never a real model: what they need is in `docs/agents/testing.md`.

## The map

The tests named are where to start, not every test that asserts the area's behavior. A spec named may be in `scripts/specs/slow/`, with the slower ones.

The files under `mod/hooks/` share state by these rules; the whole set is in `docs/agents/engine.md`, "How the files under mod/hooks/ share state".

- Declare each atom a file reads or updates in a plain one-line `const` of that file, alike in every file, never exported or passed to another file's function: validate refuses one imported or passed, and `scripts/specs/atoms.spec.mjs` holds the rest.
- A new atom needs its key in `mod/types/index.d.ts`.
- What is on show is read through `currentView` or `currentWords` and written through `change` (`mod/hooks/state.ts`).
- No file imports `mod/hooks/register.tsx`, the imports under `mod/hooks/` have no cycle (`scripts/specs/imports.spec.mjs`), and `mod/hooks/export.ts` makes no `$` call.

The areas:

- **State and the hooks**, read first `docs/agents/engine.md`:
  - `mod/hooks/register.tsx`: the file the manifest names. `register` sets the options and the look, registers the event hooks, and handles `/skyggn`, `/skyggn-clear` and `/skyggn-grafana`; its `session.start` hook starts the poller and registers every command.
  - `mod/hooks/hooks.json`: the hooks module's manifest, which names `register.tsx` as its one module.
  - `mod/hooks/changes.ts`: what a clear forgets and its undo, notes on presses, the second tries of workflow agents, stops and how each ended, and the sweep.
  - `mod/hooks/constants.ts`: the fixed numbers and words the rest reads.
  - `mod/hooks/state.ts`: what is on show and its writes, the cards' one queue (`writeCards`), and the look a thread draws (`drawnLook`).
  - `mod/hooks/defaults.ts`: the atoms' defaults with a name, and `UNDO_MS`, written once; `mod/hooks/gathered.ts`: how long a thread has been open and its turns, counted for the backdrop, which the poller keeps.
  - `mod/hooks/options.ts`: the options the module runs by (`limits`), and how each is read.
  - `mod/hooks/acts.ts`: what a press does in the pane, the band and the walkthrough (`perform`), skyggn turned off or on in a thread (`turnSkyggn`), and the bounded waits (`holdTurns`, `picksRead`, `within`).
  - Tests: `state`, `liveness`, `runs`, `failures`, `undo`, `controls`, `skyggn`, `regressions`, `off`, `commands`.
- **The view as data**, read first `docs/agents/engine.md`, and `docs/agents/pane.md` for when the clock draws again:
  - `mod/hooks/view.ts`: cards, runs and tasks read, tidied, sorted and filtered, their figures and states in words and colors, and what needs the person.
  - `mod/hooks/clock.ts`: what the clock alone changes in what is drawn.
  - `mod/hooks/text.ts`: the terminal's text measured in cells, fitted and wrapped, and an age said short.
  - Tests: `runs`, `tasks`, `words`, `refresh`.
- **The pane**, read first `docs/agents/pane.md`, and `docs/agents/pictures.md` for its colors (each a role of `look`):
  - `mod/hooks/rows.ts`: only the tables' math (facts packed into lines, the columns a table takes).
  - `mod/hooks/pane.tsx`: the pane's rows and what an opened row unfolds, its `Pane` hook (`paneHooks`: rows, folds and foot), its demo menu and banner; `mod/hooks/fold.tsx`: the look fold's rows by group (`foldRows`).
  - `mod/hooks/legend.ts`: the legend's rows, the menus' options, every word of the look fold (`LOOK_WORDS`), and the one reply of every command to a word it does not take (`noSuchWord`).
  - `mod/hooks/palette.ts`: the palettes and `look`, the hue dots, the extra labels, the fold's choices (`tidyChosen`, `inForce`) and each surface's colors.
  - Tests: `pane`, `rows`, `tasks`, `fold`, `rows-picture`, `pane-layers`, `palette`, `picture`, `tour`, `snapshots`; for a color, also `look-kit`, `look-palettes`, `look-palettes-blek`, `look-colors`, `look-turned` and spec `look`.
- **The band**, read first `docs/agents/pane.md`, `docs/agents/pictures.md` for its Svg, its colors and its hollow bars, and `docs/agents/engine.md` for the clear and the `undo` atom:
  - `mod/hooks/band.tsx`: the band as data, its row in its own look, the open button alone while the band is hidden, and its `AbovePrompt` hook (`bandHooks`).
  - Tests: `band`, `undo`, `usage`, `snapshots`.
- **The pictures**, read first `docs/agents/pictures.md`:
  - `mod/hooks/picture.tsx`: pure SVG, drawn on every surface but the terminal: the hologram as its three layers and joined (`hologram`), the band's picture, and the rails of presses under both.
  - Tests: `hologram`, `picture`, `layers`, `still`, `pane-layers`, `words-picture`, `palette`, `snapshots` (its SVG lines), and the helper `tests/picture-layers.ts`; spec `layers`.
- **The backdrop and its kit**, read first `docs/agents/pictures.md`, `docs/agents/pane.md` for the look fold's rows and what is kept, and `docs/agents/engine.md` for when the theme is set, cleared and kept:
  - `mod/hooks/backdrop.tsx`: its `Backdrop` render hook (`backdropHooks`), the theme set at a pick, set again, put back and cleared, the pair an idea is handed, and the figures it draws.
  - `mod/hooks/picks.ts`: the one file that names `$.store`: the look fold's presses and off kept for each thread, the default for new threads, and every ask of it bounded at `PICKS_WAIT_MS` (`inTime`).
  - `mod/hooks/look/`: the kit, the shared places of the labels and the ideas (rivers, aurora, plumb, eitr, frost, fimbul, blek) the backdrop draws, pure; every file of it is named in `docs/agents/pictures.md`.
  - `mod/hooks/shade/`: the backdrop's layers, each a shader the app plays over a drawing: the one list of them, the values each is told, and a drawing at rest; every file of it is named in `docs/agents/pictures.md`.
  - Tests: `backdrop`, `backdrop-offers`, `backdrop-older` (builds before 2.1.330), `backdrop-live`, `backdrop-set`, `backdrop-steps`, `backdrop-walk`, `off-theme` (2.1.330 and later), `fold`, the six named for the look in `docs/agents/testing.md`; specs `look`, `shade`, `access`, `presses`, and `backdrop-check` for the pure part of `scripts/backdrop-check.mjs`.
- **Usage**, read first `docs/agents/usage.md`:
  - `mod/hooks/usage.ts`: the context and the usage windows asked (`askUsage`), kept when one moved, what the foot and the band draw of them, what the extra labels need beyond them (`usageExtra`), and what the figures drawn tell the look fold (`toldOf`).
  - Tests: `usage`.
- **skyggn's records**, read first `docs/agents/telemetry.md`, and `docs/agents/collector.md` for a new record or attribute:
  - `mod/hooks/export.ts`: what is sent, pure (no call to the engine).
  - `mod/hooks/records.ts`: the outbox, the session's id (`askId`) and folder, the sending the poller calls (`sendRecords`), and the session's point.
  - Tests: `export`; specs `access`, `grafana-contract`.
- **Demo, tour and walkthrough**, read first `docs/agents/testing.md`:
  - `mod/hooks/scenarios.ts`: demo data and fixtures, the `STEPS` list shared by the walkthrough and CI, the tour, and `VERSION`.
  - `mod/hooks/walkcards.tsx`: the walkthrough's cards in the pane.
  - `mod/hooks/demo.ts`: a demo loaded and wiped, what a press on a fake agent would have done, and the walkthrough or tour ended with it; `mod/hooks/walk.ts`: the walkthrough, the tour and the eye checks started, moved on and judged, and the `/skyggn-demo` and `/skyggn-walkthrough` commands (`walkHooks`).
  - Tests: `demo`, `tour`, `walkthrough`, `steps`; specs `ci-summary`, `plugin-folder`, `workflows`.
- **The state contract**, read first `docs/agents/engine.md`: `mod/types/index.d.ts`; spec `typecheck`.
- **The stack**, read first `docs/agents/stack.md`: `scripts/grafana.mjs` (the command; `package.json`'s `bin`), `scripts/lib/grafana.mjs` (its pure part), `grafana/` (configs, the dashboards' and the Folder's generated files, compose), `scripts/grafana-gpu.mjs`, `scripts/grafana-check.mjs`. The pages quote lines the command prints: after a change to a printed line, run spec `docs` too.
  - `scripts/lib/grafana-cloud.mjs`: the cloud commands, `cloud push`, `cloud learn` and `cloud files`, with their pure part: the dashboards pushed to a Grafana Cloud stack with gcx, and gcx's guided sign-in; `scripts/lib/dashboard-files.mjs`: the reader of the dashboard files' panels, queries and variables, by v2's keys.
  - `scripts/lib/doctor.mjs` and `scripts/lib/setup.mjs` (`doctor` and `setup`), `scripts/lib/child.mjs` (the children of doctor, setup and the snapshot script, and their stop at a signal).
  - `scripts/lib/download.mjs`: the command's download, its stop (`Stop`), and the one way it ends with an error, main's catch and the uncaughtException handler alike, which during a download removes the .part (spec `download`).
  - `scripts/lib/process.mjs`: whose process a pid is, the stack's own, gone or cannot be told, from the record `up` writes at each start, by `/proc` on Linux and `ps` on macOS; reset's guard against a pid file it cannot vouch for (`resetGuard`); and whether a port is free (`free`), for the command and the checks (spec `grafana-process`).
  - Specs: `grafana-stack`, `grafana-start`, `grafana-keep`, `grafana-collector`, `grafana`, `download`, `grafana-token` (with `scripts/specs/grafana-fakes.mjs`), `grafana-dashboards`, `grafana-demo`, `grafana-machine`, `grafana-check`, `grafana-cloud`, `dashboard-files`, `doctor`, `setup` (with `scripts/specs/setup-fakes.mjs`), `status-json`, `start-way`, `child` (with `scripts/specs/fakes.mjs`).
- **The dashboards as code**, read first `docs/agents/stack.md`: the four dashboards in Go with Grafana's Foundation SDK, as Grafana's v2 dashboard resources; `grafana/dashboards/*.json` and `grafana/folders/skyggn.json` (the Folder they are filed in) are their output.
  - `go.mod`, `go.sum` and `.gitattributes`; `cmd/skyggn-dashboards/main.go`, which `go generate ./...` runs to write the JSON; `internal/dashboards/` (one file a dashboard, and what they share); `internal/queries/queries.go` (the query texts more than one dashboard asks, and the usage command's).
  - Tests: `internal/dashboards/files_test.go`, `internal/dashboards/write_test.go`, `internal/dashboards/links_test.go`; specs `go-check`, `grafana-dashboards`, `dashboard-files`, `grafana-usage`, `docs`.
  - A person's runbook for this code, `docs/dashboards.md`: its shape, one panel read through, and a recipe for each kind of change, with the checks that fail until it is whole and the messages that do not name their fix.
- **The collector, identity, Alloy and forwarding**, read first `docs/agents/collector.md`: `grafana/conf/otelcol.yaml`, `grafana/alloy/`, `grafana/contract/records.v1.json` (the groups, each key's place), `scripts/lib/grafana-model.mjs` (a list read apart), `scripts/what-leaves.mjs` and `scripts/lib/what-leaves.mjs` (`docs/what-leaves.md`, panel needs), `scripts/grafana-alloy-check.mjs`.
  - Specs: `grafana-identity`, `grafana-alloy`, `grafana-alloy-check`, `grafana-contract`, `grafana-groups`, `what-leaves`.
- **Tests, specs and checks**, read first `docs/agents/testing.md`: `tests/` (the mod's tests by area), `scripts/` (CI, the image and snapshot tools, the real-engine checks, `scripts/lib/`, `scripts/specs/`, `scripts/probes/`, `scripts/fixtures/`), and the go stage, `scripts/go-check.mjs` with its pure part `scripts/lib/go-check.mjs`.
  - `scripts/specs/no-network.mjs`: the guard every spec run loads through `NODE_OPTIONS`, and a spec's children through `cleanEnv` in `scripts/specs/fakes.mjs`.
  - `scripts/lib/proc-read.mjs`: what the dev checks read of running processes, `/proc` on Linux and `ps` and `lsof` on macOS (spec `proc-read`).
  - `scripts/doc-tables.mjs`: writes each block of the pages that is made from the code, and the files a block gives (the levels' two pictures, from `scripts/lib/doc-tables/reach-levels.mjs`); run it after a change to what one is made from (`docs/agents/testing.md` names each).
  - Specs: `go-check`, `ci-summary` and `ci-lock` (with `scripts/specs/ci-stubs.mjs`), `ci-workflow` (the workflow files), `no-network`, `doc-tables`, `docs` (its data in `scripts/specs/docs-pins/`); `license` holds LICENSE, NOTICE and the manifests' license; `plugin-folder` holds what `mod/` ships, and `install-check` the pure part of `scripts/install-check.mjs` (the install by name).

## Over the line limit

No file under `mod/hooks/` is over 1,200 lines unless it is listed here with its reason; `scripts/specs/agent-docs.spec.mjs` holds that, and that the map names every file under `mod/hooks/`.

- `mod/hooks/scenarios.ts`: plain node loads it (`scripts/ci-summary.mjs`, and the ci-summary, plugin-folder and workflows specs). Node needs a re-export path written with `.ts`, which the engine's type config refuses, and node refuses the form the type config takes; so the file cannot be split into parts that re-export each other.

## Topic files

- `docs/agents/engine.md`: the engine's rules for loading and state, what it tells a mod, how the mod keeps a thread's picks and its theme through a reset, and how the files under mod/hooks/ share state.
- `docs/agents/pane.md`: the pane and the band in the terminal and on Desktop, and the look fold's state.
- `docs/agents/pictures.md`: the Svg pictures, the colors, the backdrop's ideas, kit and layers, and the reference pictures.
- `docs/agents/usage.md`: the session's context and usage figures.
- `docs/agents/telemetry.md`: what Claude Code exports and what skyggn sends.
- `docs/agents/stack.md`: the local stack, its command, its stores and dashboards (and the Go that writes them), and the Grafana check.
- `docs/agents/collector.md`: the collector, identity at the door, Alloy and Alloy alone, forwarding, and the Alloy check.
- `docs/agents/testing.md`: the test sandbox, the specs, how to write one, and the real-engine checks.
