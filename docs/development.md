# Development

For someone changing skyggn: what to install, how to run the tests and the checks CI runs, and the look kit.

## What it needs

The mod itself needs none of this: Claude Code loads its folder as it is. To run the checks:

- Node 22.18 or later, then `npm install`.
- `claude` on the PATH, and tmux and pgrep, for the checks that start Claude Code, and git for the install check.
- `systemd-run`, for the memory caps of `scripts/run-tests.sh`, which `scripts/update-snapshots.mjs` runs too, and `scripts/ci-builds.sh`; `scripts/ci.sh` run by itself sets none.
- The DejaVu fonts in `/usr/share/fonts/truetype/dejavu/`, for the images: on Ubuntu, `sudo apt install fonts-dejavu-core fonts-dejavu-mono`, leaving out the second where your release has no such package. Without them, as on macOS, the `hologram images` check shows as skipped.
- The stack's programs, for the two stack checks: `node scripts/grafana.mjs up` fetches what is missing and starts your own stack (`down` stops it), and `up --alloy` adds Alloy, which then stays your collector until `up --plain`.
- Go 1.26 or later, for the dashboards' code: from [go.dev/doc/install](https://go.dev/doc/install), or `brew install go` on macOS (Ubuntu's own `golang-go` can be older). Then run `go mod download` once from skyggn's folder: it fetches Grafana's Foundation SDK over the network.
- CI's `go` stage fetches nothing: it checks the SDK against the committed `go.sum`. An older Go makes it skip, and `SKYGGN_WANT_GO=1` makes it fail instead; run by hand, an older Go may download Go 1.26 itself, over the network.

Without Go, the mod and the stack run as they are: the JSON Grafana loads is in the repo ([Changing a dashboard](grafana.md#changing-a-dashboard)). The mod is the `mod` folder, the one an install by name copies; the tests, the checks, the stack and the pages are outside it. The code's layout and the rules a change keeps are in `CLAUDE.md`.

## Testing

```bash
npm install
scripts/ci.sh
```

`scripts/ci.sh` costs no model tokens and takes several minutes. It ends with a line for each check: passed, failed, or skipped with why. A skip is never a pass.

- `SKYGGN_CI_PART=commit scripts/ci.sh` runs only `go` and the script specs, with no Claude Code session: enough for a change to the scripts, the docs, the stack or the dashboards' Go. A change to the mod's own words needs the build part, `SKYGGN_CI_PART=build`.
- `SKYGGN_CI_PART=slow scripts/ci.sh` runs only the slower specs, those under `scripts/specs/slow/`, one file at a time: the signal, timing and tmux cases, and the matrices of many variants. Run it before a release, and after a change to a script one of them drives. A whole run ends with them; the commit and build parts show them as skipped.
- `SKYGGN_CI_PART=stack scripts/ci.sh` runs the native check, `scripts/native-check.mjs`, then the two stack checks on the cache it filled. It is the one part that downloads the stack's programs: the native check starts the stack natively at offset 14000 with `start --native --yes`, which fetches them, into a cache of its own unless `SKYGGN_GRAFANA_CACHE` names one, then drives the command against it, one line a case: each system's cases are listed at the head of `scripts/native-check.mjs`. On Linux two of them need `unshare` and user namespaces, and are skipped where the machine refuses them. In this part a skip fails: a skipped case, or a check skipped whole, fails the part with its reason; only the two stack checks left out with `SKYGGN_SKIP_TERMINAL=1` stay skipped.
- `SKYGGN_SKIP_TERMINAL=1` leaves out the checks that start a real `claude`, which then show as skipped.
- `scripts/run-tests.sh [file…]` runs only the mod's tests, a file at a time, each under a 1.4 GB memory cap. Without `systemd-run` it stops, and `SKYGGN_TEST_UNCAPPED=1` runs the tests without a cap.
- `go test ./...` runs the dashboards' Go tests; [What the checks cover](dashboards.md#what-the-checks-cover) says what they hold.
- `SKYGGN_CI_LANES=1` runs the stages side by side, and `scripts/ci-builds.sh <claude>…` runs the build part on several Claude Code builds at once, with the commit part once beside them, then the slower specs alone: both are for a machine with memory to spare.
- `.github/workflows/ci.yml` runs on GitHub's hosted runners: its `commit` job runs the commit part on each push, four spec files side by side; started by hand (Run workflow, on the Actions tab), which starts every job, its `build` job installs each tested Claude Code build from npm and runs the build part in lanes, and its `slow` job runs the slower specs, one file at a time. Its `stack` job runs the stack part on GitHub's Ubuntu 24.04 arm64 runner on each push, on the newest tested Claude Code build, and its `stack-macos` job runs the same part on a Mac with Apple silicon (`macos-latest`), started by hand, and on each push where the repository is public. The `commit`, `slow` and `stack` jobs first allow unprivileged user namespaces, which some specs and the native check make and that Ubuntu refuses by default. Each job calls `scripts/ci.sh` as a run on your machine does, and keeps `.ci` as an artifact for 14 days.
- In the `build` job the stack checks show as skipped, as the stack's programs are not in the runner's cache, and so do the spec tests that need `claude` or the engine's types; the `stack` job fills its cache first.

`mod/hooks/scenarios.ts` holds the steps the mod and the tests share, each marked `none`, `human-eyes` or `real-agents`. How a run is put together is in [the agents' page on testing](agents/testing.md).

### What the checks touch

Every check that starts a Claude Code session puts a scripted fake model or a local recorder in the API's place, never a real model. The terminal check gives `claude` a throwaway config folder, a fake API key and a local recorder as the API address, so your login and trust list are not touched and no paid call can happen; it fails if the recorder sees a model request. Each build's tests run with a throwaway config folder too, so your own Claude Code config is neither read nor written.

The install check installs a commit of the tree from a local repo into a throwaway config. It runs offline in a network namespace with loopback alone where one can be made. Where none can, as on GitHub's hosted runner, git is held to local paths, and Claude Code's own HTTPS downloads still go out.

By default the Grafana check starts a stack of its own at offset 12000, and the Alloy check one at offset 13000. Without `SKYGGN_CI_LANES=1`, both take the offset your shell's `SKYGGN_GRAFANA_OFFSET` sets, where it sets one: never run them with it set to your own stack's. Neither downloads: without the stack's programs in the cache they show as skipped. The native check takes offset 14000 unless `SKYGGN_GRAFANA_OFFSET` sets another, refuses one that puts a port on a default one, keeps its config, data and settings in a new folder under `TMPDIR`, and stops what it started and deletes its data whatever happens. The specs run under a guard that refuses the network.

### The stages

| Check | What it checks |
|---|---|
| engine | The `claude` on the PATH, or the one `SKYGGN_CLAUDE` names, gives its version; later checks run on that build. |
| validate | `claude plugin validate` passes on both manifests, `mod/`'s and the root's, and on the marketplace file with no warning. |
| outside access | The mod's call types are those of `tests/allowed-calls.txt`: a new one fails. |
| inbound hooks | The events the mod listens to are those of `tests/allowed-hooks.txt`: a new one fails. |
| validate warnings | Validate's warnings are those of `tests/known-warnings.txt` ([Validate's warnings](#validates-warnings)), and the mod provides only `mod/hooks/register.tsx`. |
| shaders | What `claude plugin validate` reports of each shader in `mod/hooks/shade/`: that it runs on any graphics card, at full sharpness on a weak one, and its estimated time a frame and memory, within the limits in `scripts/lib/shaders.mjs`. The report names those files and no other. A line for each shader gives its figures. Skipped on a build whose report says nothing of shaders. |
| type-check | `tsc` passes on the types the terminal check laid in `.claude-plugin/types/`; skipped under `SKYGGN_SKIP_TERMINAL=1`. |
| all tests | Every `none` step on each surface, and the unit tests; the theme's tests run on Claude Code 2.1.330 and later, and show as skipped on an older build. |
| tests on a second engine | The same tests on the build `SKYGGN_ALT_CLAUDE` names, else the Desktop app's newest; skipped when there is none or it is the same version. |
| hologram images | The hologram images, the band's pictures and the backdrop pictures match their approved references ([Images](#images)). |
| real terminal | In tmux, the band's and the pane's buttons, **clear** and **undo** do what they name, and the screen matches the captures in `tests/terminal`. |
| agents on the real engine | A real subagent and workflow: a message from the pane reaches the agent, a stop ends it, and a worker's row shows its task, words and report. |
| background tasks on the real engine | Two real background shells, one failing, and two monitors, each shown as it ended or as still running. |
| workflows on the real engine | Nine sessions, as many at a time as the processors less one, at least one: real workflows whose agents are tried again (after a stall or a throttled reply), stopped from `/workflows` or the pane, failed, or two at once, each with its mark and button. |
| backdrop on the real engine | On Claude Code 2.1.330 and later: the backdrop put back at a start, set again by a palette pick, absent with no option. Skipped on an older build. |
| install by name on the real engine | A commit of the tree, installed by name from a local repo, offline in a network namespace where one can be made, else with git held to local paths while Claude Code's own downloads still go out: the copy is `mod/` file for file, no package manager is asked, and a session on it shows the tree's version at the pane's foot. |
| grafana on the real engine | A stack of its own holds a session's records, with no prompt's words, no identity and no label naming the host, and every panel answers. |
| grafana through alloy | Alloy in the collector's place forwards each list of groups; Alloy alone (`start --stores off`) sends with no store, the token in its file alone. |
| the stack natively | The stack part alone: the stack started natively through the shipped command, as a person does, its programs fetched where missing, each case of `scripts/native-check.mjs` on its line in `.ci/native.json`, what each command printed in `.ci/native.commands.log`, and each service's own log beside it. |
| go | The dashboards' Go: `go mod verify`, `gofmt`, `go vet` and `go test`, offline; `.ci/go.log` holds what each said. |
| script specs | Every spec directly under `scripts/specs/`, each in a process of its own; one log, `.ci/specs.log`. |
| slow specs | Every spec under `scripts/specs/slow/`, one file at a time, each in a process of its own: the signal, timing and tmux cases, and the matrices of many variants; one log, `.ci/slow-specs.log`. Skipped in the build and commit parts. |

`scripts/specs/license.spec.mjs` holds the license: LICENSE, NOTICE and the manifests' Apache-2.0.

### Validate's warnings

CI runs `claude plugin validate mod/.claude-plugin/plugin.json`, the manifest that ships, not `claude plugin validate --strict mod/.claude-plugin/plugin.json`: three kinds of warning stand by design, listed in `tests/known-warnings.txt`, and a new one fails. The root's manifest must pass validate too.

- **The icon:** the manifest names none; `icon` is [a field for Anthropic's directory](https://code.claude.com/docs/en/plugins/manifest-reference#fields), which Claude Code does not read.
- **A gating hook without `.catch`**, on `tool.call`, `prompt.submit`, `classic.Stop` and `agent.spawn`: [such a hook that throws or overruns is skipped and the call goes ahead](https://code.claude.com/docs/en/plugins/mods/events#handle-a-hook-that-fails). These four fail open on purpose, so a fault in skyggn lets the tool call, the prompt or the agent go ahead.
- **Hosts not declared:** `network.hosts` allows or blocks no host, cannot name the host an option holds, and [needs a newer Claude Code](https://code.claude.com/docs/en/plugins/manifest-reference#fields) than the oldest build skyggn runs on. The one host skyggn sends to is the one `otlpEndpoint` names, and only on this machine.

### Images

The images are drawn by resvg, one still frame each: they catch a change to the drawing, not how it looks or moves in the app. `tests/visual/references` holds the hologram images, the band's pictures and the twenty-eight backdrop pictures, each said in [The reference pictures](agents/pictures.md#the-reference-pictures). Only an approved image counts: one nobody approved, or changed since approval, shows as skipped. A hologram image shows as skipped without DejaVu Sans Mono, and a backdrop picture fails without DejaVu Sans and its Bold.

To accept an intended change, run these, and review each file they write before keeping it. Approve only the images a person has looked at, by name:

```bash
node scripts/update-snapshots.mjs
node scripts/visual.mjs .ci/test.log --update
node scripts/visual.mjs --approve mixed failed
node scripts/terminal-check.mjs --update
```

## With Node alone

The specs under `scripts/specs/` need Node and `npm install`, and `scripts/specs/visual.spec.mjs` needs the DejaVu fonts too, at their path in [What it needs](#what-it-needs): two of its tests draw backdrop pictures with them, and skip without them, saying why. `scripts/specs/look.spec.mjs` draws with them too, and passes without them. A spec drives fakes of the programs it runs, and a test that needs the real one (`claude`, tmux, `script`, the engine's types) shows as skipped without it, with why.

Run them as a user who is not root (as root, the tests of a file's mode or owner skip), one at a time, under the guard that refuses the network:

```bash
NODE_OPTIONS="--import=$PWD/scripts/specs/no-network.mjs" node --test scripts/specs/docs.spec.mjs
```

`SKYGGN_CI_PART=commit scripts/ci.sh` runs every spec file directly under `scripts/specs/` under that guard and names each skip, and `SKYGGN_CI_PART=slow scripts/ci.sh` those under `scripts/specs/slow/`.

In a container, give the specs a first process that takes stopped processes away, as `docker run --init` does: where nothing does, a stopped process stays as a zombie, and the tests that check nothing is left running fail.

After a change to a page, or to what one is made from, run `node scripts/doc-tables.mjs` and `node scripts/what-leaves.mjs`, which write the blocks made from the code and [What leaves this machine](what-leaves.md), then the `docs`, `doc-tables`, `agent-docs` and `what-leaves` specs. What a page takes from the code (figures, the commands' words it quotes) and the wider claims it must not make are held in `scripts/specs/docs-pins/`, one module a page. The `docs` spec also fails on a reworded sentence that a module names word for word, or that one of its checks plants into: change the module or the plant with the page. The rest of a page is a person's read.

## The look kit

`mod/hooks/look/` holds the backdrop's ideas (`rivers`, `aurora`, `plumb`, `eitr`, `frost`, `fimbul`, `blek`) and their kit, pure. `scripts/specs/look.spec.mjs` lints every drawing of each idea against what Claude Code refuses, and holds each under a size budget. `mod/hooks/shade/` holds the layers the app plays over them, and `scripts/specs/shade.spec.mjs` holds the numbers that a layer copies from the drawings to those drawings, and the text the layers share to one form. By hand:

```bash
node scripts/look.mjs
```

That lints every idea and writes a picture of each over a sketch of the app, dark and light, to `.ci/look/`. `node scripts/look.mjs aurora --case mid,noweek` runs a part, and `--no-pictures` only lints.

## What the checks leave to you

The checks draw still pictures, play no layer of the backdrop, and drive a scripted model, so how skyggn looks and moves in the app, and what a real model's agents do with it, are yours to judge: `/skyggn-walkthrough` takes you through the steps a person checks. What is still to try is in [Still to do](still-to-do.md).
