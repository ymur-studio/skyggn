The test sandbox, the specs, CI and the real-engine checks: read before you add a test or a spec, change a check or CI, or regenerate a snapshot or an image.

# Tests and checks

[Development](../development.md) says what a person needs to run them; this page adds what an agent needs to change them.

## Where things are

### The mod's tests

`tests/` holds the mod's tests, which `claude plugin test` runs, one file an area. `harness.tsx` is the shared kit; its store fake notes each call in order with its key. `snapshots/trees.ts`, the `terminal/` captures and the `visual/` references are generated, then reviewed. Each test's titles say what it holds.

| Test | What it holds |
|---|---|
| `band` | its row, what gives way and in what order, the open button alone, the strip over an hour |
| `pane` | where the line of bars ends in `max` and where it gives way, by width |
| `hologram` | names cut alike, the floor's motion and its stop, tips, readouts, each Svg's size (`SKYGGN-SIZE`) |
| `layers` | the helper `tests/picture-layers.ts`, and what each layer and the joined form hold |
| `still` | which layer a step, a tool call, a tick, a coming or going changes |
| `pane-layers` | the same on the drawn pane, through a scroll, a new width and an open tool call |
| `rows-picture` | the look fold's picture rows against what each surface draws, and the legend's lines |
| `words-picture` (the words `docs/guide.md` says of the picture) | checked against what is drawn |
| `off` and `off-theme` | skyggn off in one thread: what goes, what stays, where it is kept, the theme |
| `commands` | every command's replies, word by word |
| `tasks` | the tasks and their finished fold |
| `walkthrough` and `steps` | the walkthrough, and each step's eye check asking only what its run draws |
| `picture` | the band's picture, the rails, the hologram's size on each surface, the token scale, each layer's alt |
| `palette` | every color from the chosen palette, what wins key by key, each surface's colors, a dot's swap |
| `words` | what an agent was asked, said and found |
| `usage` | the context and usage figures: asked, kept, drawn, and in no record sent |
| `fold` | the look fold on each surface: each switch, make and forget default, the dot rows |
| `backdrop` | the picks and the default in the store, the Backdrop drawn, the extra labels' words and ticks |
| `backdrop-set` | 2.1.330 and later: the theme set, set again and cleared; `backdrop colors`; the extra labels' row |
| `backdrop-steps` | 2.1.330 and later: no backdrop step's run sets a theme or reaches the store |
| `backdrop-older` | builds before 2.1.330: the line in place of the menu, and the default rows |
| `look-kit` and `look-scenes` | the backdrop's ideas drawn pure: palettes, hues, readability floors, motion, the eighteen pictures |
| `undo` and `refresh` | the band's clear and its undo; when the clock alone draws again |
| `export` | the records, reports, waiting and flips, the session's pick, folder and point, `/skyggn-grafana` |
| `snapshots` | the snapshots, the pane and the band at custom among them |
| `rows`, `failures`, `liveness`, `runs`, `state`, `demo`, `tour`, `controls`, `regressions`, `skyggn` | each its own area, as its file's titles say |

### Scripts and specs

- `scripts/`: CI (`ci.sh` and the part files it sources under `ci/`, `ci-builds.sh` and `ci-summary.mjs`), the look's full run (`look.mjs`, by hand; its library `lib/look.mjs`, and `lib/look-scene.mjs`, one idea in one process), the image tool and the snapshot tool.
- The image tool, `visual.mjs`, draws the holograms' pictures and the backdrop's eighteen, each kind by its own rule (`pictures.md`, "The reference pictures").
- The real-engine checks: `terminal-check.mjs`, `background-check.mjs`, `agent-check.mjs`, `workflow-check.mjs`, `backdrop-check.mjs`, `install-check.mjs` and `grafana-check.mjs`. `scripts/lib/` holds what they share, and `scripts/specs/` the specs.
- `scripts/probes/` holds hand-run probes outside CI.
- `scripts/fixtures/backdrop-probe` is a second small mod the backdrop check loads beside this one: a fixture of that check, not part of the mod. It is outside `mod/hooks/`, so validate's lists and the access spec's counts do not take it in.
- `layers.spec.mjs` holds that every Svg of `mod/hooks/pane.tsx` and `mod/hooks/band.tsx` stands between that file's `// LAYERS-BEGIN` and `// LAYERS-END` markers with no key and no spread, since the drawn tree a test reads drops an Svg's key.
- `presses.spec.mjs` drives the mod's own `perform` and `restore` in plain node with a fake engine, so that two presses of the look fold overlap, which the kit cannot make: what stands must be what the menu shows, with the theme's answers in the order sent and reversed.
- `scripts/doc-tables.mjs` writes each block a page holds, between a line `<!-- doc-tables:NAME -->` and `<!-- /doc-tables:NAME -->`, from the code, and nothing else of the page, and the whole files a block gives (`--to <dir>` writes them there instead). Each block is a module under `scripts/lib/doc-tables/`, joined in `scripts/lib/doc-tables.mjs`:
  - `commands` in [the README](../../README.md#commands), from `HELP` in `mod/hooks/register.tsx`, read as text;
  - `settings` in [the guide](../guide.md#settings), from `userConfig` in `.claude-plugin/plugin.json`;
  - `gcx-variables` in [grafana.md](../grafana.md), from `GCX_VARIABLES` and `GRAFANA_OVERRIDES` in `scripts/lib/grafana-cloud.mjs`;
  - `reach-levels` in [the README](../../README.md#what-it-can-reach-and-how-to-check), from the levels in `scripts/lib/doc-tables/reach-levels.mjs`, with the stack's listen address, the groups and the dashboards read from their files; it also gives the two pictures of the levels, `docs/images/skyggn-levels-light.svg` and `-dark.svg`.
- Run it after a change to any of those; `scripts/specs/doc-tables.spec.mjs` holds each block and picture equal to what it makes, and the docs spec holds every word of the levels to a pin in `scripts/specs/docs-pins/readme.mjs` (`RESTS`): each cell of the table is exactly the pins placed in it (`at`), in order.
- The levels' address is read from every argument and environment key of the native plan (`PLAN` in reach-levels.mjs says what each names), each listen key of every config file a service is handed (natively, or a compose collector by its mounts), every port the compose files publish (both read with `scripts/lib/compose-yaml.mjs`, the YAML reader the Alloy check's spec also uses) and each endpoint of the Alloy configs, rendered too.
- A key left out, an argument, environment key or config it does not read, an `extends`, an `include`, a `network_mode`, the collector's own metrics left on, and a receiver, extension, exporter or Alloy component it does not read each throw.
- Each paragraph or item of the line at the top, of the section down to Check it yourself and of Check it yourself begins as an entry of `RESTED` says. Beside each row's pins is the short form of each step of the pictures (`step`), which keeps the no of the cell it shortens on the same noun. Doc-tables holds each step to it word for word, reads it by place under `LABELS`, standing on the step below, and holds the alt's and the title's words.
- `internal/dashboards/*_test.go`: the dashboards' Go tests, run by `go test ./...` and by CI's go stage; [What the checks cover](../dashboards.md#what-the-checks-cover) says what each holds.

### The docs spec and its pins

`scripts/specs/docs.spec.mjs` holds a person's docs (the README, `SECURITY.md`, `mod/README.md` and `docs/*.md`) to the code, and reads `CLAUDE.md` and the pages under `docs/agents/` too. Every pointer in words to the README or a docs page, on any shipped page, is listed, with the text it points at, in the pins module of the page it points at.

- It holds every figure in MB or GB that stands in a download's clause to `DOWNLOAD` and the programs' sizes. A clause ends at `;`, a bracket, or a `:` or `,` that no figure follows, at once or after `about` or `a`, so a clause runs on past `, about <figure>`.
- It holds every Node version named to `NODE_LEAST`, every `SKYGGN_` variable named to a file that reads it, and every path, spec, constant and command `docs/dashboards.md` names to the tree, and its quick set to `CLAUDE.md`'s.
- Its test titles say the rest: the Cloud step's groups, each call in `scripts/` that reaches out, the data sources an import asks.

Its data is one module a page under `scripts/specs/docs-pins/` (`agents.mjs` for every page under `docs/agents/`, `claude.mjs` for `CLAUDE.md`): the sentences held in their bounded words (`says`), the wider claims refused (`notSaid`), the pointers to the page, its `facts` rows, its `flags`, and the lines of another program the page quotes (`quotedFrom`).

- FACTS (`factsOf` in the spec) reads each value from the code: a version, a count, a bound, an offset. A module's `facts` row finds the page's mentions of one by a pattern: it must find at least one, and each must equal the code's value, so a change to `WAITING_KEPT`, `TESTED`, an offset or `go.mod` fails `docs` until every page says the new value.
- `oneList` refuses, outside code, the words that say how far a check got (`NOT_CHECKED` in `scripts/specs/docs-pins/still-to-do.mjs`), and more than one link to the Still to do page, or one with an anchor.
- `quoted` holds each line the page quotes as printed output to one the code can print, and `blockCap` refuses a paragraph, list item or table cell over 90 words outside the blocks and code. `blocks` names the blocks the page holds.
- Each person's page and `CLAUDE.md` set all three, and the pages under `docs/agents/` set oneList, quoted and blockCap too.
- Before you change a sentence that holds a code name, a figure or a quote, search `scripts/specs/` for its words: a pinned sentence changes with its pin in the same commit, and a moved pointer with its entry.
- Spec `agent-docs` holds the agents' pages' shape: every name in backticks is in the tree, or on that spec's list of outside names with why, and a pointer from one agents' page to another, the file in a code span and its heading in double quotes, names a heading that page holds.

## Running tests and CI

### Running tests and specs

- `scripts/run-tests.sh [file…]` runs the mod's tests a file at a time, each in a scratch copy of the mod under a memory cap (`systemd-run`, 1400M unless `SKYGGN_TEST_MEMORY`), with a throwaway config so no login is touched, on the `claude` that `SKYGGN_CLAUDE` names (the PATH's unless set). Its head names the rest.
- It counts a run killed with no fail count, or one that printed no counts, as a failure, and stops with 2, naming the folder, at a copy it cannot remove. It refuses a folder with no test file and a name that starts with a dot, and without `systemd-run` it runs only with `SKYGGN_TEST_UNCAPPED=1`. `scripts/specs/run-tests.spec.mjs` holds it with a stand-in claude and systemd-run.
- `scripts/specs/no-network.mjs` keeps the script specs on this computer. `scripts/ci/commit.sh` loads it through `NODE_OPTIONS`, which every node child inherits, and `cleanEnv` in `scripts/specs/fakes.mjs` puts it in a spec's children's `NODE_OPTIONS` too.
- It refuses, in one line, a fetch, an http or https request, a socket or TLS connection, a UDP send and a dns lookup or question to any host but 127.0.0.0/8, `::1`, `localhost` or a Unix socket, so a spec that reaches `start`'s download stops there.
- A program that is not node, such as curl or docker, is outside the guard: spec `no-network` runs its cases that could reach the network in a namespace with none (`unshare -rn`).
- A spec that starts a child bounds its wait and ends the child's process group whatever happens (`bounded`, `hangProgram` and `endHangs` in `scripts/specs/fakes.mjs`): a child left running may hold the commit part open, and fails a run of `scripts/ci-builds.sh`.
- Its child gets `cleanEnv`, or `callerEnv` where it needs the caller's own, and its files go in a temporary folder of its own, since spec files run side by side.

### The build gate

- The build gate is `scripts/lib/builds.sh`, which `run-tests.sh`, `scripts/ci/lib.sh` and `scripts/ci-builds.sh` source. A build is the first three numbers of the first word `claude --version` prints (`version_of`); one that prints no such word is read as a build before 2.1.330 (`THEME_FROM`).
- A build of 2.1.330 or later leaves out `OLDER_TESTS` (`backdrop-older`), an older one `THEME_TESTS` (`backdrop-set`, `backdrop-steps`, `off-theme`), each with a line `<file> left out: <why>`, which says when no version was read.
- A file named that this build cannot run is refused with exit 2 before anything runs, and so is a folder whose every file was left out. A left-out file is not counted in the TOTAL line, so it never reads as passed.
- `scripts/ci.sh` runs each build's tests (`tests_on` in `scripts/ci/lib.sh`) from a copy of the mod outside the repo without that build's left-out file, since `plugin test` runs every file under its folder, and adds a skipped stage `tests left out on Claude Code <version>` naming it.
- The copy has a throwaway `CLAUDE_CONFIG_DIR` beside it; both go after the run, after failing tests, and on a stop by an interrupt, a TERM or a closed terminal; a KILL leaves them. `scripts/specs/ci-summary.spec.mjs` runs `tests_on` against a stub claude and pins it.
- With one build, one list never runs: `THEME_TESTS` before 2.1.330, `OLDER_TESTS` from it; CI still ends PASS with that stage skipped, and the summary says so. `THEME_TESTS` must also type-check on the oldest tested build's types (2.1.318), which only a run on that build checks (`SKYGGN_CLAUDE=<it> scripts/ci.sh`, or the hosted build job).
- `scripts/specs/types.spec.mjs` refuses by their text the ways those files could reach past 2.1.318 (its comments name each), and holds that no other test file fakes the theme. It reads only imports written on one line with single quotes, so write a test's imports that way: one over several lines or in double quotes goes unread.

### The go stage

- The go stage is `scripts/go-check.mjs` (`node scripts/go-check.mjs [module folder] [log file]` runs it alone). It runs every go command with `GO_ENV` (`scripts/lib/go-check.mjs`: `GOPROXY=off`, `GOSUMDB=off`, `GOFLAGS=-mod=readonly`, `GOTOOLCHAIN=local`, `GOWORK=off`) over the caller's environment, so no module is fetched and no checksum database is asked: the SDK is checked against `go.sum` as committed.
- After each command it compares `go.mod` and `go.sum` with the bytes it read (`moduleChanges`; the comment at `GO_ENV` says why). On a change it puts those bytes back, fails the stage and runs no command after it. `goStage`'s comment gives the commands in their order.
- It keeps what each command said in `.ci/go.log` and prints the stage as `status<TAB>why`, which two lines of `scripts/ci/commit.sh` record as the `go` stage before the script specs, whatever `SKYGGN_SKIP_TERMINAL` says; a script that printed nothing fails it.
- The verdict is `goStage` in `scripts/lib/go-check.mjs`. It is skipped with no go on the PATH, a go that names no version, a go older than `go.mod`'s line, or the SDK not in the module cache; each is failed instead when `SKYGGN_WANT_GO` is exactly `1`.
- It fails on a command that changed `go.mod` or `go.sum` (whatever `SKYGGN_WANT_GO` says), on a failing command, on `go test` with no test run, and unless `TestFilesEqualTheCode` and `TestTheFolderHoldsTheListedDashboardsAlone` both pass (`NEEDED_TESTS`).
- A pass records the go's version and the count of tests from the `-json` events, not of subtests.
- `scripts/specs/go-check.spec.mjs` drives `goStage` with recorded answers of `go`, and runs the script against a stub `go`, a POSIX shell script, so those tests need `/bin/sh`.

### CI: parts, lanes, stops and locks

The comments of `scripts/ci.sh` (its head and its lanes), of `held`, `ci_make` and `ci_end` in `scripts/ci/lib.sh`, and the head of `scripts/ci/commit.sh` state these rules; read them before you change one.

**Parts.**

- `SKYGGN_CI_PART` is `all` (the default: the build part, then the commit part), `build` or `commit`. Any other value is refused before `.ci` is touched.
- `commit` runs only `go` and the script specs, and `ci.sh` calls no `claude` there, not even `--version`; one spec, `access.spec.mjs`, runs `claude plugin validate` when a `claude` is on the PATH.
- `build` runs every other stage and writes `go` and `script specs` as skipped, naming why: they run once for a commit, not once for each build.
- `SKYGGN_CI_SPEC_FILES`, a whole number of 1 or more, is how many spec files run side by side (node's `--test-concurrency`); unset or empty, node's own default. Any other value fails the script specs stage in one line, and no spec runs.
- In every part, `withSpecSkips` (`scripts/lib/summary.mjs`) names each spec test that skipped on a `spec test` line of its own, with its reason. A summary missing a line every such run writes (`RUN_STAGES`, or `COMMIT_STAGES` for the commit part, in `scripts/lib/summary.mjs`) fails it as did not run.
- `scripts/specs/ci-summary.spec.mjs` runs `ci.sh` on stubs for each part, and pins the stages each writes.

**Order and lanes.**

- `scripts/ci.sh` sources its steps from `scripts/ci/`, one after another by default: `head.sh` (the engine, validate, the terminal check, the type-check), `sessions.sh` (the background, agent, workflow, backdrop and Grafana checks), `stack.sh` (the Alloy check), `tests.sh` (the tests on each build, then the images) and `commit.sh`; `lib.sh` holds what they share.
- `SKYGGN_CI_LANES=1` runs the head, then three lanes side by side: the stack, the sessions, and the tests with the commit part after them.
- The lanes stay in `ci.sh`'s process group, so a Ctrl-C reaches every lane and every check, and a kill of the group ends them all. `ci.sh` waits for each lane by its pid, never with `wait -n`, which bash 3.2 lacks.
- A lane that ends with a code other than 0, by a signal or by an error in a part file, gets a failed stage, `the <lane> lane`, and fails the run.
- In lanes the Grafana check runs at `SKYGGN_CI_GRAFANA_OFFSET` (12000 by default) and the Alloy check at `SKYGGN_CI_ALLOY_OFFSET` (13000), each handed to its check alone. The build part and the whole run refuse to start in lanes while `SKYGGN_GRAFANA_OFFSET` is set, since both checks read it.
- `commit.sh` hands the specs `SKYGGN_SPEC_HELD_OFFSETS` (`SKYGGN_CI_HELD_OFFSETS`, else those two offsets), and `freeOffset` in `scripts/specs/fakes.mjs` passes over every block that shares a port with them. It and `quietOffset` claim each port they give in a file under `/tmp/skyggn-spec-ports-<uid>` until their process ends, so spec files side by side never share a port.
- Two runs of the specs at once on one machine can claim every block, and their specs then fail with `no quiet ports` or `no free ports`, naming the folder.

**Stops.**

- Both stack checks tear their stacks down with a reset in a process group of its own, which no stop sent to the check's group cuts short. `ci.sh` waits for every process it stopped, up to two minutes, so the stacks are down before it exits; what is still there then gets KILL, and it waits a few seconds more for that to be gone.
- The clean-up (`ci_end` in `scripts/ci/lib.sh`) runs with INT, TERM and HUP ignored, so a second signal cuts it short nowhere: it removes the tests' copy and frees the lock.

**Locks.**

- `held <lock> <command…>` runs a step under a lock: `heavy` wraps the head, the workflow check, each round of the tests and the specs, each but the head under `nice -n 10`; `grafana` wraps the Grafana check. With the lanes off and no `SKYGGN_CI_LOCK`, it just runs the step.
- Only bash's noclobber (`set -C`, in `ci_make`) decides who holds a lock: of any number of takers at once exactly one makes the file. Never decide it with another program: a `mkdir` may answer 0 to two callers at once.
- The step runs with no `SKYGGN_CI_` setting in its environment, so nothing it starts, such as a spec's made-up `ci.sh`, takes the run's lock, lanes or part. When no lock folder can be made, the step does not run.

Specs `ci-lanes`, `ci-stops` and `ci-lock` hold the lanes, the stops and the locks on stubs; their titles say each rule.

### Several builds side by side

- `scripts/ci-builds.sh [--entry-proof] <claude>…` runs the build part in lanes on several builds side by side, each in a copy of the mod of its own outside the repo, and the commit part once in the repo. Its head comment says what it runs with no build named, its caps, records and stops, and its fail lines name each refusal below.
- It refuses two builds of one version, a build that prints no version, `SKYGGN_GRAFANA_OFFSET` set, and more than four builds: a fifth one's stack ports would reach 32768, where Linux's default range of temporary ports begins.
- Build i (from 0) gets the offsets 12000+2000i and 13000+2000i, and `SKYGGN_CI_HELD_OFFSETS` lists every build's, so the commit part's specs keep off them. `--entry-proof` sets `SKYGGN_WANT_ENTRY_PROOF=1` for the build after it alone.
- Every run is in a `systemd-run` user scope with a memory cap and no swap. The caps together stay under what `free` gives as available at the start, less `MARGIN`: each build's in proportion to `NEED_BUILD`, the commit part's to `NEED_COMMIT` (all three in `scripts/ci-builds.sh`). It refuses to start when they do not fit.
- `SKYGGN_CI_MEMORY` (in K, M, G or T) is every run's cap instead; it is refused under `NEED_BUILD`, and the caps must still fit. Without a scope it runs only with `SKYGGN_CI_UNCAPPED=1`.
- Every build and the commit part share one lock folder, so one heavy step runs at a time. Once the first build's head has run its type-check, its `.claude-plugin/types` goes into the repo through a copy and a rename (`.ci/.types-new.<pid>`, `.ci/.types-old.<pid>`, in `.ci`, which git ignores), and a stop meanwhile leaves the repo's types as they were.
- Records: each build's `.ci` goes to `.ci/builds/<version>/`, with what its `ci.sh` printed in `run.log`, and the commit part's output to `.ci/builds/commit.log`; the head comment names the stamp it writes last.
- An oom kill fails its run. It exits 1 when any run failed, 2 when it could not start.
- A run that leaves a process behind after its `ci.sh` ended fails, naming each, and those processes are stopped.
- Every run is in the driver's process group. A stop by INT, TERM or HUP sends TERM to the whole group when the driver leads it, else to each run and every process under it.
- From its INT trap to the last exit code read, the driver's shell runs no command substitution and sources no file, in its own lines or the functions they run: bash lets an INT go that arrives as it collects a command substitution that ended by itself, so a Ctrl-C there would not stop it. Looks at ps, git and systemctl go through files in the work folder; the cgroup files are read with `read`. Spec `ci-builds` holds that (`waitingPart`), with planted substitutions shown to fail it.
- After a stop it waits, bounded, for each run's `ci.sh` to end, sends KILL to what is left of the runs, then stops the scopes. The bound is `STOP_WAIT` in `scripts/ci-builds.sh`, longer than the two minutes a `ci.sh` in lanes waits for its stack checks' tear-downs (its comment says why): never lower it under that. Between the KILL and the scopes' stops it waits up to `LEFT_WAIT` seconds for what it killed to be gone.
- A `kill -9` can be caught by nothing: it leaves the work folder in `TMPDIR`, and any stack a check had started.
- `scripts/specs/ci-builds.spec.mjs` runs the driver on stubs, and in a real user scope where one can be made.

### The hosted run

What the hosted jobs run, and for how long their records are kept, is in [Testing](../development.md#testing). Beyond that:

- The `commit` job, on each push, installs Node 22, the packages, tmux, the DejaVu fonts and Go 1.26 with the SDK, then runs `scripts/ci.sh` with `SKYGGN_CI_PART=commit`, as the driver's commit call does, and `SKYGGN_CI_SPEC_FILES=4` (the workflow's comment says why).
- Its Go step fetches the SDK with `go mod download`, fails when that changed `go.mod` or `go.sum`, and runs `go version` and an offline `go mod download` with `GO_ENV`'s settings last, so it fails where the go stage would be skipped.
- No job downloads the stack, and the checks never download, so the stack checks show as skipped there (the workflow's comment says why).
- Spec `ci-builds` holds `.github/workflows/ci.yml` to the driver, each rule with a planted drift, so change the two together:
  - the env of the workflow, the job and the `scripts/ci.sh` step hands every `SKYGGN_` setting the driver hands that run, with the same value, and no other; the driver's lock and offsets are left out, and the commit job's `SKYGGN_CI_SPEC_FILES` is 4, for its runner alone;
  - no key outside a short list stands anywhere, and each action takes only its listed inputs;
  - the build job's `SKYGGN_CLAUDE` is `claude`, the build matrix is `TESTED` alone, both jobs install tmux, the commit job's Go step is whole, and every other command is an install or a report from a short list;
  - each action is pinned by its commit, with its tag in a comment beside it;
  - setup-node caches npm in the commit job alone, each upload keeps 14 days, and the workflow's `concurrency` group cancels a run in progress.

### The sandbox and the types

- The test sandbox has no fs, no dynamic import and no `toMatchSnapshot`. Snapshots live in a `.ts` file and leave through stdout lines (`SKYGGN-SNAPSHOT`, `SKYGGN-SVG`).
- `claude plugin test` does not rewrite `.claude-plugin/types`; loading the mod in a session does. CI's type-check runs in the head, right after the terminal check, whose load lays the types, and says whose types it used.
- It keeps tsc's words in `.ci/tsc.log` unless a log file is named (`node scripts/type-check.mjs <engine version> [log file]`); `typecheck.spec.mjs` names one in a temporary folder, so the tree's `.ci/tsc.log` is the type-check stage's.
- To read another build's types, load a copy of the mod in a scratch folder with that build, in tmux with a throwaway config, and open the copy's `.claude-plugin/types`.
- The tree's `.claude-plugin/types` is git-ignored. A check that loads the mod from the tree (`backdrop-check` among them) writes its build's types there, so after a CI run it holds the types of the build the real-engine checks ran on, and after `scripts/ci-builds.sh` those of the first build; the second engine's tests run from a copy and write none there.

### The real-engine checks

- A real-engine check needs tmux, pgrep for the workflow and install checks, git for the install check, a throwaway `CLAUDE_CONFIG_DIR`, an environment with every CLAUDE, ANTHROPIC and TMUX variable taken out, `--permission-mode default`, and a scripted fake model, never a real one.
- Its config seeds trust for the session's folder, the mod's and every folder above each (`trustedFolders`, whose comment says why).
- `close()` in `scripts/lib/session.mjs` stops the server it started and removes its socket file, which is under `/tmp/tmux-<uid>` whatever `TMUX_TMPDIR` says: the session starts tmux, and reaches it at `close()`, with no `TMUX` variable in its environment (`session.spec.mjs`).
- The checks press through one helper in `scripts/lib/session.mjs`, `s.press(words, shown, what, { lost })`, whose rules are in the comment at `pressUntil`. A press may be a toggle, so it is pressed again only while the screen still reads as before the press (`lost`), never over a slow draw. `session.spec.mjs` holds the helper in real tmux.
- A press whose effect must show while what it presses still lives takes `SHORT_PRESS_MS`: real-words and real-long-tool in the agent check, and the workflow check's `failed` session, whose row it opens (`openRow`, the session's `pressMs`).
- The terminal check compares only the pane's and the band's parts of the screen (`modRegions` in `scripts/lib/terminal.mjs`), so a Claude Code change to the rest does not fail it; the pane's `✕` and the `[-]` that ends the band's row are Claude Code's own marks, and a change to either does.
- The fake model spots subagents by `cc_is_subagent=true` in the system header, an internal detail that could change. It counts a worker's answers by the tools the worker asked for (`asked` in `scripts/lib/agents.mjs`, whose comment says why).
- `scripts/backdrop-check.mjs` reads the theme that stands through the fixture mod (a copy of it in the check's throwaway folder, so the engine writes no types beside the fixture). Its head comment names each session and each run in print mode (`-p`), and what each proves.
- It picks a palette in the terminal's fold with the keys (Down, Enter), never by a click on the open menu's option, which may not land in tmux (the comment at the pick says so); a click on the prompt's line gives the keys back.
- On a build before 2.1.330 it ends skipped, not passed. Spec `backdrop-check` holds its pure part, `scripts/lib/backdrop-check.mjs`; its record is `.ci/backdrop.json`, with each run's screens beside it.
- In the backdrop check, an `[ERROR]` line in a session's debug log fails that session, but for the engine's own line about a native install where it names no mod (`ENGINE_LINES` in `scripts/lib/backdrop-check.mjs`).
- `scripts/install-check.mjs` copies the tree as a commit would hold it (in a git checkout the files git lists, else the whole folder), commits it, and installs that commit by name from a local repo that git's `insteadOf` rules in a throwaway home put at the repository's GitHub address. mod/'s listing is read from that commit, not from the folder. Its head comment names each claim; spec `install-check` holds its pure part, `scripts/lib/install-check.mjs`.
- The install goes into a throwaway config, with stand-ins for `npm`, `npx` and `bun` first on the PATH and the check's recorder as the API's address.
- Its record is `.ci/install.json`, with the install's output (`install.install.txt`), the session's screen (`install.session.txt`) and the session's debug log (`install.debug.log`) beside it.
- Where the whole chain of `nsArgs` works, it runs itself again in a network namespace with loopback alone, offline. That run is marked by the argument `--in-namespace` and the scratch folder the outer run made (`runOf`), never by a variable.
- `GIT_ALLOW_PROTOCOL=file` is set for every child in both cases, and is the only guard outside a namespace: a git address the rules do not answer fails before any connection, and Claude Code's own HTTPS downloads still go out. Its passed line says which (`GUARD`). Claude Code's clone of the marketplace, in the folder `known_marketplaces.json` names, must be at the commit made for the run, which exists nowhere else.
- Its session is `startSession(null, …, { config, cwd, onStart })`: no `--plugin-dir`, the config the install wrote kept as it is. `onStart` hands the session's `close` over as soon as tmux has started, so a stop or the bound while the prompt is awaited ends tmux and claude. Every child gets a `TMPDIR` in the scratch folder, and an outer run whose inner one ended with no record ends that run's tmux server, removes the folder, then writes the record (`afterInside`).
- The scratch folder's removal never throws: it tries again for up to 10 s, as a git step of a killed run can still write there, and a folder that cannot go fails the run and is named in its record (`removeFolder`).
- A stop that also ends a git step is recorded as `stopped by <signal>`, not as a break (`breakLater`).
- `scripts/workflow-check.mjs` runs its nine sessions one child process each, because a session's tmux server is named after its process. It runs as many at a time as the processors node may use, less one (`atOnce`, at least one): all nine on ten or more. Each session's entry in `.ci/workflows.json` says how many seconds it took.
- `node scripts/workflow-check.mjs <session>` runs one, and a failed one leaves `.ci/workflows.<session>.txt`.
- It waits up to 30 s for Claude Code's own workflows screen after typing `/workflows`, then makes the move once more only when two looks a second apart, with the screen drawn anew between them, show it plainly did not land (`openWorkflows` and `plainly` in `scripts/workflow-check.mjs`, at `SCREEN_MS`; `workflowsScreen` in `scripts/lib/workflows.mjs` reads the screen). A second miss fails the session.
- Keep that wait and that rule: typed into a screen that opens late, `s` would save a workflow and `r` start an agent again.

### Time and memory

- Long mock-clock tests carry `timeoutMs: 30_000`, since under load the default five seconds is not enough. A test whose time comes near half its bound gets a bound of its own, or a larger one.
- The look's pictures are rendered with resvg, whose pictures live outside the JS heap and are freed only by a finalizer on a later turn of the event loop, so a loop that never yields keeps every picture it drew.
- So whatever renders them awaits `settle()` after each picture: the look spec, `scripts/visual.mjs` after each backdrop picture, and `scripts/lib/look-scene.mjs`, which runs with `--expose-gc`, one idea per process, its caller `scripts/look.mjs` running those processes one after another.
- The look spec holds itself under four minutes of its own processor time, so other programs on a busy processor do not count against it.

The Grafana check is in `stack.md`, "The Grafana check", and the Alloy check in `collector.md`, "The Alloy check"; `node scripts/grafana-alloy-check.mjs --alone` runs its Alloy alone proofs, with no stack and no `claude`.
