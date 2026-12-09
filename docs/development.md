# Development

The tests, the checks CI runs, the look kit, and what no check proves.

## What it needs

- Node 22.18 or later (tested with 22.23) and `npm install`. `scripts/ci-summary.mjs` and several specs import `hooks/scenarios.ts` in plain Node, which strips TypeScript's types by default from Node 22.18.0 (Node's release notes for 22.18.0). The look kit's scripts strip them with `module.stripTypeScriptTypes`, and say so and skip where Node has none.
- `claude` on the PATH, and tmux and pgrep for the checks on the real engine.
- `systemd-run`, for the memory cap `scripts/run-tests.sh` puts on each test file.
- DejaVu Sans Mono for the hologram images, and DejaVu Sans with its Bold for the backdrop pictures, read from `/usr/share/fonts/truetype/dejavu/` (`scripts/visual.mjs`, and `FONT_DIR` in `scripts/lib/look.mjs`). On Ubuntu 26.04 the packages `fonts-dejavu-core` and `fonts-dejavu-mono` put them there. macOS has no such folder, so there the `hologram images` check shows as skipped: `scripts/visual.mjs` looks for DejaVu Sans Mono and its Bold first.
- For the Grafana checks, the stack's programs in its cache (`node scripts/grafana.mjs up` fetches them once, and `up --alloy` fetches Alloy, which the Alloy check needs; Alloy then stays the collector until `up --plain`): without them those checks show as skipped.
- For the dashboards' code (`cmd/`, `internal/`), Go 1.26 (tested with 1.26.10 on Ubuntu in the Linux side of Windows), and Grafana's Foundation SDK in Go's module cache: `go mod download`, run once from skyggn's folder, fetches it, which needs the network; after that, generating, vetting and testing the dashboards' code read it from the cache. CI's `go` stage runs with `GOPROXY=off` and `GOSUMDB=off`, so it fetches no module and asks no checksum database (it has passed with no network and no checksum data): `go.sum`, as committed, is what the SDK is checked against, and a `go.sum` short of a hash fails the stage, which leaves `go.sum` as it found it. By Go's install docs, untried: on Windows, the installer from go.dev/dl; on Ubuntu, the archive from go.dev/dl extracted into `/usr/local` (after removing any Go already in `/usr/local/go`), then `/usr/local/go/bin` added to `PATH`; on macOS, the installer from go.dev/dl. Not from Go's page: `brew install go` on macOS, and Ubuntu's own `golang-go`, which can be older than 1.26. A Go from 1.21 on that is older than 1.26.0 fetches Go 1.26.0 by itself when it reads `go.mod`'s `go 1.26.0` line (its default `GOTOOLCHAIN=auto`, by Go's toolchain docs), which needs the network too; CI's `go` stage uses the Go on the PATH alone (`GOTOOLCHAIN=local`), so it is skipped while that Go is older than 1.26.0 (failed with `SKYGGN_WANT_GO=1`). Without Go, the stack and the mod run as they are: the JSON Grafana loads is in the repo, generated from the Go ([Changing a dashboard](grafana.md#changing-a-dashboard)).

The mod itself needs none of this: Claude Code loads its folder as it is. How the code is laid out, and the rules a change keeps, are in `CLAUDE.md` and `docs/agents/`.

## Testing

`hooks/scenarios.ts` is the one list of steps and fake agents. The mod and the tests both import it. Each step's `needs` says what it takes: `none`, `human-eyes` or `real-agents`. A step with `lookFold` has the pane draw the look fold under its eye check on Desktop, for you to pick in.

```bash
npm install
```

```bash
scripts/ci.sh
```

`go test ./...` runs the dashboards' Go tests (`internal/dashboards`): each file under `grafana/dashboards/` and `grafana/folders/` equals what the code builds, the two folders hold the dashboards and the Folder the code lists and no other `.json` file at any depth, no two dashboards share a name or a uid, each uid and the Folder's name is 40 characters or fewer (counted in bytes), no file places a link or an annotation in Grafana's controls menu, the grid is in the one form `place` writes (no key, kind or `repeat` beyond it), each panel is placed once where the tests' table of places says, on the grid with no two overlapping, every query that names a data source picker carries the label an import asks by, every dashboard is filed in the folder `skyggn`, every data source picker opens empty and refreshes on load, the writer keeps its format, and `.gitattributes` has git leave the generated files' line ends as written and give the Go files, `go.mod` and `go.sum` LF line ends. Without Go they do not run, and CI's `go` stage says skipped: the JSON in the repo is still what Grafana loads and what the specs read, so they still hold it; what nothing then holds is that the JSON equals the code. How to change a dashboard: [Changing a dashboard](grafana.md#changing-a-dashboard).

`scripts/run-tests.sh [file…]` runs only the mod's tests, a file at a time, each in a scratch copy under a 1.4 GB memory cap (`SKYGGN_TEST_MEMORY` changes it, `SKYGGN_CLAUDE` picks the build); with no `systemd-run` it says so and runs nothing unless `SKYGGN_TEST_UNCAPPED=1`.

`scripts/ci.sh` costs no model tokens. It runs these and prints a summary of what was validated, what was skipped and why:

| Check | What it proves |
|---|---|
| engine | The `claude` on the PATH, or the one `SKYGGN_CLAUDE` names, gives its version, and CI prints it: the build every later check runs on. One that gives none fails it. |
| validate | The manifest and module load. |
| outside access | The mod's call types match `tests/allowed-calls.txt`. A new one fails CI. |
| inbound hooks | The events the mod listens to match `tests/allowed-hooks.txt`. A new one fails CI. |
| validate warnings | Each warning validate gives, read from its report as data (`claude plugin validate --json`, the same in any terminal), is a line of the known list, `tests/known-warnings.txt`: the whole warning, or its first sentence, so each line stands for one warning alone. A new one fails CI, though validate passes. Each that stands is named below the table. |
| type-check | `tsc` passes. Needs the types the engine writes into `.claude-plugin/types/` when it loads the mod, which the terminal check does. Without them it fails, or shows as skipped under `SKYGGN_SKIP_TERMINAL=1`, as on a fresh clone's quick run. It says whose types it used, and shows as skipped when they are another build's than the engine's. |
| tests | Every `none` step passes on each surface, plus the unit tests. The theme's tests (`backdrop-set`, `backdrop-steps`, `off-theme`) run on Claude Code 2.1.330 and later, the older builds' (`backdrop-older`) on builds before it; the file a build cannot run is left out and shown as skipped. |
| tests on a second engine | The same tests on a second build: the one `SKYGGN_ALT_CLAUDE` names, else the newest under `~/.claude/remote/ccd-cli/`, the Desktop app's own. Shows as skipped when none is found, with `SKYGGN_ALT_CLAUDE=none`, or when the build found is the same version as the first. |
| element snapshots | Each view's exact element tree matches `tests/snapshots/trees.ts`. |
| hologram images | Each hologram SVG, and the band's picture of the mixed demo, rendered to PNG, matches its reference in `tests/visual/references`, and so does each backdrop picture: each idea at mid in dark and light, and with no week in dark, then a palette, two picked hues and the extra labels on a few of them. A reference nothing was drawn for fails. |
| real terminal | Starts `claude` in tmux. Presses the failure the band names, which must open its row. In a second session, with nothing at work and no pane up, it presses the open button alone, which must open the pane with its look fold shut; then, with a failure beside the docked pane, the band's open button, which must open the failed row. On a wide terminal it presses the band's **clear**, which must forget the finished agents and read **undo**, and that **undo**, which must bring them back. Compares `tmux capture-pane` output with the four captures in `tests/terminal`: the mixed demo, a row opened by a click, the look fold opened by a click, and, at 80 columns, the legend opened by a click in the pane above the prompt. |
| agents on the real engine | A scripted fake model starts a real subagent and a real workflow. The script clicks the pane's real buttons, and checks what the engine does next: a sent message must reach the agent's next request, and a stop must end its requests. With a half-typed prompt, the message box must say to click it, and what is typed after the click must reach the agent and not the main session, the draft left unsent. A worker's row must say what it was asked, what it wrote while it ran and the report it ended with. A worker in a long tool call must never show as quiet, and its row must say how long the call has run. One that answers while its own shell still runs must show as running until it has reported. |
| background tasks on the real engine | A scripted fake model asks a real `claude` for two background shells, one failing, and for two monitors. They really run. The pane must show how each shell ended, a monitor still running after it reports a line, and a monitor that reaches its deadline as stopped. |
| workflows on the real engine | A scripted fake model launches real workflows, in nine sessions side by side. Two agents Claude Code gives up and tries again must leave their workflow `●` with **stop all** while the second tries work, and it must end `✓`. Stopped from Claude Code's own `/workflows` screen or from the pane, with its agents at work or both tried again, a workflow must read `■` with **clear**, and each agent's own shell `□`, its process gone. One whose script fails must read `✕`. Of two workflows at once, one stopped from `/workflows` must read `■` with **clear** while the other, starting new agents or with a second try at work, reads `●` with **stop all**. One whose agent's reply comes back throttled, so that Claude Code waits and tries it again, must read `●` with **stop all**, and `■` with **clear** once stopped from `/workflows`. |
| backdrop on the real engine | On Claude Code 2.1.330 and later, a real `claude` with a second small mod, a fixture of this check, loaded beside skyggn: its clear says whether a theme stood. With `backdrop` set to an idea, a clear after the start must find the theme put back; with no option it must find no theme, and no store file. With `backdropColors` at `palette` too, the put-back must stand, a palette picked in the terminal's fold must set the theme again and be kept in the store as the palette alone; at its own the same pick sets nothing. The same in print mode (`-p`). No error line on the screen or in the debug log, and the pane's foot says the version. On an older build it shows as skipped, with the session started clean. |
| grafana on the real engine | Starts a stack of its own (offset 12000 unless `SKYGGN_GRAFANA_OFFSET` is set, a throwaway data folder) and a real `claude` with what `on --reports` writes in its throwaway settings. A scripted fake model runs a shell, a subagent, a workflow of two agents, a background shell and an agent that fails. The workflow's agents are asked a marked word, and one of them has no label. Grafana must then show skyggn's records of each (the subagent by its description, `done`, with its report whole as `found`, the failed one with why, the workflow with both agents, the one with no label by its type and the other by its label, the task by its description, one session, offered first in the session dashboard's menu by its start, project and id), the marked word in none of them, the engine's requests carrying the same session and agent ids, its token counter and traces for the session, and every panel of the three dashboards answering with no error, the ones this session must fill with data; and no label, field or tag that is identity (`user_*`, `organization_*` in Prometheus and Loki, `user.*`, `organization.*` in Tempo) in any store, though Claude Code sends its `user.id` on every record; and the machine's own figures in Prometheus, filling the overview's **Memory** and **Load**, with no label that names the host. `SKYGGN_GRAFANA_CHECK_IDENTITY=keep` runs it with `--identity keep` and asks the opposite. Skipped when the stack's binaries are not in the cache (`SKYGGN_GRAFANA_CACHE` names another): it never downloads. |
| grafana through alloy | Runs Grafana Alloy in the collector's place, on a stack of its own (offset 13000 unless `SKYGGN_GRAFANA_OFFSET` is set), and forwards copies to stand-in remotes, list by list of groups, with a real `claude` behind a fake model (see [Alloy, and a copy to a remote](grafana.md#alloy-and-a-copy-to-a-remote)). Shows as skipped without Alloy and the stack's binaries in the cache. |
| go | The dashboards' Go: `go mod verify`, `gofmt -l cmd internal` (a file it lists fails the stage, by name), `go vet ./...` and `go test ./...`, from the module cache with no module fetched and no checksum database asked. It passes only when `TestFilesEqualTheCode` and `TestTheFolderHoldsTheListedDashboardsAlone` pass. A command that changes `go.mod` or `go.sum` (`go mod download` writes a hash `go.sum` lacks) fails it, and the stage puts their bytes back. Shows as skipped with no Go on the PATH, a Go older than `go.mod`'s 1.26.0, or the SDK not in the module cache; `SKYGGN_WANT_GO=1` fails it instead. What each command said is in `.ci/go.log`. |
| script specs | The specs of the scripts under `scripts/specs/`, every file at once but the look's, which then runs by itself: it holds itself to four minutes. One log, `.ci/specs.log`; a failure in either part fails it. Among them, `scripts/specs/license.spec.mjs` holds the license (LICENSE as the Apache-2.0 text, NOTICE, the manifests' Apache-2.0 and author, no other license named but where its allow list says why). |

CI runs `claude plugin validate .`, not `claude plugin validate --strict .`, though Claude Code's pages say to keep the strict form in CI ([prepare your plugin for release](https://code.claude.com/docs/en/plugins/publish#prepare-your-plugin-for-release)): it passes with warnings that stand by design, and CI holds them to a list in the tree, as it holds the calls and events, so a new warning fails it. On 2.1.335 and 2.1.337 it gives these, and each stands; 2.1.318 gives all but the hosts lines:

- **The root `CLAUDE.md`:** Claude Code does not load it as a plugin's context, and validate says so. It is the guide for a session that works on skyggn.
- **The icon:** the manifest names none. By Claude Code's pages, `icon` is a field for the listing in Anthropic's directory, which Claude Code does not read.
- **A gating hook without `.catch`**, on `tool.call`, `prompt.submit`, `classic.Stop` and `agent.spawn`: by Claude Code's pages, a hook with no `.catch` that throws or overruns is skipped and the call goes ahead ([handle a hook that fails](https://code.claude.com/docs/en/plugins/mods/events#handle-a-hook-that-fails)). These four fail open on purpose, so a fault in skyggn lets the tool call, the prompt or the agent go ahead.
- **Hosts not declared:** `network.hosts` only lists hosts and allows or blocks none, cannot name the host an option holds, and needs 2.1.328, where skyggn's floor is 2.1.318 ([the manifest's fields](https://code.claude.com/docs/en/plugins/manifest-reference#fields)). The one host skyggn sends to is the one `otlpEndpoint` names.

Only an approved image counts. An image nobody approved shows as skipped, not passed, and so does one changed since approval.

The terminal check uses a throwaway config folder, a fake API key and a local recorder as the API address, so your login and trust list aren't touched and no paid call can happen. It fails if the recorder sees a model request. It compares only the pane's and the band's parts of the screen, so a Claude Code update to the rest doesn't fail it. Two marks in those parts are Claude Code's own, the pane's `✕` and the `[-]` that ends the band's row, and a change to either would. `SKYGGN_SKIP_TERMINAL=1` leaves out the real `claude` checks, and they then show as skipped.

The summary lists steps proved with the fake model apart from the rest. They prove the path from the mod through the engine, not how a real model behaves. The workflow check proves no step: its cases need Claude Code's own workflows and a model that answers on cue, so it is no part of the walkthrough and has a line of its own.

`node scripts/probes/workflow-pause.mjs` is a probe to run by hand, outside CI: it pauses a fake model's workflow from `/workflows`, has the model resume it, and prints how the pane reads each.

The images are drawn by resvg, not by Desktop, and show one still frame. They catch changes to the drawing, not how it looks in the app. They need DejaVu Sans Mono, and show as skipped without it. Each hologram image is its three pictures joined into one, with the floor at rest. `mixed-hover` is the `mixed` image with one style rule added, which shows a pillar's hover readout. `band-mixed` is the band's picture of the mixed demo. `releases` is the fixture of that name: workflow names with their shared prefix dropped, and one in the lane below its bracket. `mixed-paper`, `mixed-lit` and `mixed-hologram`, and `band-mixed-` the same, are those two in other palettes. `mixed-custom` is the `mixed` image with the pane at custom (accent sky, usage rose, workflow lime), and `band-mixed-custom` the band's picture with the prompt at custom (accent violet, workflow gold). Whether hovering works in Desktop still takes your eyes. There are eighteen backdrop pictures: `backdrop-<idea>-mid-dark`, `-mid-light` and `-noweek-dark` for each idea in its own colors; `backdrop-aurora-lit-dark` and `backdrop-eitr-warm-light`, in a palette at the stronger of the two; `backdrop-aurora-custom-dark` in sky and rose and `backdrop-plumb-custom-light` in violet and gold; `backdrop-aurora-extras-dark` with every extra label at the top and `backdrop-plumb-extras-dark` with its four in the picture. Each is a whole window of a stand-in app over the idea, drawn at 1396 by 691 pixels, and needs DejaVu Sans and its Bold too, which the tool does not check: without them it fails rather than skips. It fails when more than 4 of its pixels differ.

To accept an intended change, review each of these before keeping it:

```bash
node scripts/update-snapshots.mjs
```

```bash
node scripts/visual.mjs .ci/test.log --update
```

```bash
node scripts/visual.mjs --approve mixed failed
```

```bash
node scripts/terminal-check.mjs --update
```

## With Node alone

The specs under `scripts/specs/` need Node and `npm install`, and `scripts/specs/visual.spec.mjs` needs the DejaVu fonts too, at their path in [What it needs](#what-it-needs): two of its tests draw backdrop pictures with them, and fail without them. `scripts/specs/look.spec.mjs` draws with them too, and passes without them. Where a spec drives a program, it drives a stand-in for it, and a test that needs the real one (`claude`, tmux, `script`, the engine's types) shows as skipped without it, with why. Run each on its own under the guard that refuses the network, as `scripts/ci.sh` loads it:

```bash
NODE_OPTIONS="--import=$PWD/scripts/specs/no-network.mjs" node --test scripts/specs/docs.spec.mjs
```

The mod's tests, the checks on a real engine, the images and the `go` stage need what [What it needs](#what-it-needs) lists.

## The look kit

`hooks/look/` holds the backdrop's four ideas (`rivers`, `aurora`, `plumb`, `eitr`), the shared places of their labels, the colors a palette or picked hues hand an idea, and their kit, pure. The app tells a drawing nothing of where the text is, so each idea shows or hides its copies by width and height rules of its own.

The spec `scripts/specs/look.spec.mjs` lints every drawing of every idea (each case, place, copies value and mode) against what Claude Code refuses, holds each under a size budget, and the same with every extra label ticked and its figures at their longest, reads each idea's width and height rules at their own edges, and draws each idea at mid in a whole window, dark and light. It does not check that an idea is soft behind the text: no check in this repo measures that, and it is for your eyes. By hand:

```bash
node scripts/look.mjs
```

That lints every idea, case, place and copies value, and writes pictures of the stand-in app over each idea, dark and light, to `.ci/look/`, one idea at a time. `node scripts/look.mjs aurora --case mid,noweek` runs a part, and `--no-pictures` only lints.

## What no check proves

The checks above prove what they name, on the surfaces and systems they ran on. These they leave to a person, or have not reached:

- **Desktop.** The pane and the band on Desktop are checked through Claude Code's test kit and the resvg stills above, not in the app: how a picture moves, a hover, a tip and the look of a backdrop behind the text are for your eyes, and the guide's [Known limits](guide.md#known-limits) say which of those have been looked at.
- **A real model.** Every check that starts `claude` puts a scripted fake model behind it. They prove the path from the mod through the engine, not what a real model does or says.
- **The eye steps.** A step whose `needs` is `human-eyes` asks a person to look at Desktop; no check stands in for that look.
- **Softness.** That a backdrop idea stays soft behind the text: no check in this repo measures it.
- **A name and password in `otlpEndpoint`.** The tests read such an address and show it hidden; no check has sent with one through a real Claude Code, so whether its fetch sends them as a login is not proven.
- **The reset's words in other time zones.** The tests read the five-hour and the week's reset times in one time zone.
- **The stack on macOS and on ARM.** The stack has run on Ubuntu alone, in the Linux side of Windows, natively and under Docker Desktop; [the stack's Known limits](grafana.md#known-limits) say what else has not run.
- **The dev checks off Ubuntu.** `scripts/ci.sh`, the specs and the Go have run on Ubuntu alone, in the Linux side of Windows: not on macOS, and not on Windows itself.
- **An older Go fetching 1.26.** That a Go from 1.21 to 1.25 fetches the Go 1.26.0 that `go.mod` names is read in Go's docs and source and has not been run: the `go` stage uses the Go on the PATH alone.
- **A checkout on Windows.** That `.gitattributes` gives every file back byte for byte in a checkout with `core.autocrlf=true` is checked on Linux (`scripts/specs/child.spec.mjs`), not on Windows.
- **The fonts.** The images have been drawn with the DejaVu fonts of one Ubuntu release, in the Linux side of Windows; another release's DejaVu, or another font in that folder, has not been tried.
