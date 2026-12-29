The test sandbox, the specs, CI and the real-engine checks: read before you add a test or a spec, change a check or CI, or regenerate a snapshot or an image.

# Tests and checks

[Development](../development.md) says what a person needs to run them; this page adds what an agent needs to change them.

## Where things are

### The mod's tests

`tests/` holds the mod's tests, which `claude plugin test` runs, one file an area. It stops a file after ten minutes and counts it as failed, and a hosted machine can need more than twice the time of your own: keep a file under three minutes on yours. `harness.tsx` is the shared kit; its store fake notes each call in order with its key, and its `engine()` has no environment variable set where the mod asks for one (`$.env.get`) unless a case gives it. `export.test.tsx` has an `engine()` of its own, which takes the variables from the `env` a test hands it: one test has one handler for that ask, and fails with a second. `snapshots/trees.ts`, the `terminal/` captures and the `visual/` references are generated, then reviewed. Each test's titles say what it holds.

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
| `backdrop-offers` | the extra labels the look fold offers, held against the drawings, and the note's reasons for the others |
| `backdrop-set` | 2.1.330 and later: the theme set, set again and cleared; `backdrop colors`; the extra labels' row; the layer's rows, and those with the labels at the pointer |
| `backdrop-live` | 2.1.330 and later: the backdrop's layer from outside: when it is drawn, what it is told, what counts as work and as a wait |
| `backdrop-walk` | 2.1.330 and later: long walks of presses, turns, agents and questions, the layer's numbers those of the Svg after each act |
| `backdrop-steps` | 2.1.330 and later: no backdrop step's run sets a theme or reaches the store, and its eye checks name every idea and every layer a person can pick |
| `backdrop-older` | builds before 2.1.330: the line in place of the menu, and the default rows |
| `look-kit`, `look-scenes`, `look-palettes`, `look-palettes-blek`, `look-colors` and `look-turned` | the backdrop's ideas drawn pure: the kit, motion and the backdrop pictures, every palette (blek in a file of its own), hues and readability floors, every color from the pair handed in; `look-told.ts` holds what all but the first share |
| `undo` and `refresh` | the band's clear and its undo; when the clock alone draws again |
| `export` | the records, reports, waiting and flips, the session's pick, folder and point, `/skyggn-grafana` |
| `snapshots` | the snapshots, the pane and the band at custom among them |
| `rows`, `failures`, `liveness`, `runs`, `state`, `demo`, `tour`, `controls`, `regressions`, `skyggn` | each its own area, as its file's titles say |

### Scripts and specs

- `scripts/`: CI (`ci.sh` and the part files it sources under `ci/`, `ci-builds.sh` and `ci-summary.mjs`), the look's full run (`look.mjs`, by hand; its library `lib/look.mjs`, and `lib/look-scene.mjs`, one idea in one process), the image tool and the snapshot tool.
- The image tool, `visual.mjs`, draws the holograms' pictures and the backdrop's, each kind by its own rule (`pictures.md`, "The reference pictures").
- The real-engine checks: `terminal-check.mjs`, `background-check.mjs`, `agent-check.mjs`, `workflow-check.mjs`, `backdrop-check.mjs`, `install-check.mjs`, `grafana-check.mjs` and `grafana-alloy-check.mjs`. `scripts/lib/` holds what they share, and `scripts/specs/` the specs.
- `scripts/probes/` holds hand-run probes outside CI.
- `scripts/fixtures/backdrop-probe` is a second small mod the backdrop check loads beside this one: a fixture of that check, not part of the mod. It is outside `mod/hooks/`, so validate's lists and the access spec's counts do not take it in.
- `layers.spec.mjs` holds that every Svg of `mod/hooks/pane.tsx` and `mod/hooks/band.tsx` stands between that file's `// LAYERS-BEGIN` and `// LAYERS-END` markers with no key and no spread, since the drawn tree a test reads drops an Svg's key.
- `presses.spec.mjs` drives the mod's own `perform` and `restore` in plain node with a fake engine, so that two presses of the look fold overlap, which the kit cannot make: what stands must be what the menu shows, with the theme's answers in the order sent and reversed.
- `shade.spec.mjs` loads the backdrop's layers and their drawings in plain node, each shader beside a stand-in for `claude-code/shader`, and holds the copied numbers of the layers, the values each shader declares, the blocks shaders share and which shader holds each, and a drawing at rest (`pictures.md`, "The backdrop's layers"). It plays and compiles no shader.
- `shaders.spec.mjs` holds how CI's stage `shaders` judges validate's report (`scripts/lib/shaders.mjs`), on made-up reports. The figures are validate's own estimate: nothing in CI plays a shader. A shader over a limit fails the stage while validate still passes.
- `scripts/doc-tables.mjs` writes each block a page holds, between a line `<!-- doc-tables:NAME -->` and `<!-- /doc-tables:NAME -->`, from the code, and nothing else of the page, and the whole files a block gives (`--to <dir>` writes them there instead). Each block is a module under `scripts/lib/doc-tables/`, joined in `scripts/lib/doc-tables.mjs`:
  - `commands` in [the README](../../README.md#commands), from `HELP` in `mod/hooks/register.tsx`, read as text;
  - `settings` in [the guide](../guide.md#settings), from `userConfig` in `.claude-plugin/plugin.json`;
  - `gcx-variables` in [grafana.md](../grafana.md), from `GCX_VARIABLES` and `GRAFANA_OVERRIDES` in `scripts/lib/grafana-cloud.mjs`;
  - `reach-levels` in [the README](../../README.md#what-it-can-reach-and-how-to-check), from the levels in `scripts/lib/doc-tables/reach-levels.mjs`, with the stack's listen address, the groups and the dashboards read from their files; it also gives the two pictures of the levels, `docs/images/skyggn-levels-light.svg` and `-dark.svg`.
- Run it after a change to any of those; `scripts/specs/doc-tables.spec.mjs` holds each block and picture equal to what it makes.
- The levels' address is read from every argument and environment key of the native plan (`PLAN` in reach-levels.mjs says what each names), each listen key of every config file a service is handed (natively, or a compose collector by its mounts), every port the compose files publish (both read with `scripts/lib/compose-yaml.mjs`, the YAML reader the Alloy check's spec also uses) and each endpoint of the Alloy configs, rendered too.
- `grafana-stack.spec.mjs` holds every address the reader finds in the stack to `127.0.0.1`, and that it throws on a listen key left out and on an address other than `127.0.0.1` (a port published with none, `0.0.0.0` or `::` on a native line, and `0.0.0.0` in a config a service is handed).
- `internal/dashboards/*_test.go`: the dashboards' Go tests, run by `go test ./...` and by CI's go stage; [What the checks cover](../dashboards.md#what-the-checks-cover) says what each holds.

### The docs spec and its pins

`scripts/specs/docs.spec.mjs` holds a person's pages and the agents' pages to the code: links and anchors, the commands and flags against the help, every figure FACTS reads from the code, the lines a page quotes as printed output, the README's reach bullets against the call sites, SECURITY.md's ports and roads, and named specs and tests. It also refuses words: the wider claims each module's `notSaid` lists, and (`oneList`) the words that say how far a check got outside `docs/still-to-do.md`. Its data is one module a page under `scripts/specs/docs-pins/`: `facts`, `notSaid`, `flags` and `quotedFrom`. It also pins some sentences and phrases word for word: those a check reads by name from a module (`DOCTOR_PRINTS`, `FONTS`, `GUIDE_SAME`, `GUIDE_ENCODED`, `TAKE_DOWN`, `PUSH_STEP`, `CLOUD`, `ASKING`, the `DOWNLOADS` phrases), and each line its checks plant into on a real page, which must stand there once. A reworded sentence of either kind fails `docs` until its module or plant says the new words. Every other sentence is a person's read.

- FACTS (`factsOf` in the spec) reads each value from the code: a version, a count, a bound, an offset. A module's `facts` row finds the page's mentions of one by a pattern: it must find at least one, and each must equal the code's value, so a change to `WAITING_KEPT`, `TESTED`, an offset or `go.mod` fails `docs` until every page says the new value.
- Spec `agent-docs` holds the agents' pages' shape: every name in backticks is in the tree, or on that spec's list of outside names with why, and a pointer from one agents' page to another, the file in a code span and its heading in double quotes, names a heading that page holds.

## Writing a spec

1. **When a spec is worth writing.** When it holds something no mod test, real run or reviewer would see on the next change: a promise in README.md or SECURITY.md, as behavior; a decision another file could break unseen (an order, a portability floor, a join between stages); a generated file equal to its generator. One regression test for a fault a real run found is worth writing, at the level of the behavior. Not for wording, counts, source spelling, a picture's layout, or the inside of the test tooling beyond its verdict rules (skipped is never passed; missing is failed).
2. **Behavior, not text.** Key words of a printed line, not the whole line. No source-line pins. No count literals: read the folder or the file. A sum only as one change detector whose message says what the change means. One decision has one home. A spec's new lines should not exceed the new code's lines in the same stage.
3. **Pages.** Pinned: generated blocks byte for byte, figures read from the code (FACTS), commands and flags against the help, links and anchors, quoted output lines, named specs and tests, code names on the agents' pages, and the word rules (the not-checked words, `notSaid`). The docs spec also holds the sentences its modules name and the lines its plants find on the real pages (above); a new check adds none. Every other sentence is a person's read. A page claims no more of the specs than the check it names.
4. **Where a test runs.** On every change, unless it waits on a clock or a signal for seconds, starts tmux, or walks a matrix of many variants: then in `scripts/specs/slow/`, with one case of the same promise kept on every change. A test that fails twice on timing goes to `scripts/specs/slow/` until it is fixed. A new test takes a stack's ports from `freeOffset` or `quietOffset` alone. A spec awaits nothing outside a test after its first test: CI's `--test-force-exit` ends a file once the tests registered so far are done, so the ones after the await never run (spec `ci-summary` refuses it).
5. **Plants.** One plant per fix, in a scratch copy of the tree, to prove the test bites. A new test keeps none in the spec as a source replacement, and none in a real page's text, though the docs spec's checks plant into the real pages (above).
6. **When a check round stops.** A stage gets one build, one review, one adversarial check and one fix. A second check only for a must-fix in the product or a page. "A spec would not see X" is a fix only when X is a likely change that breaks a promise to people. Past two rounds, ask the maintainer.
7. **The slower lane.** It runs before each release (`SKYGGN_CI_PART=slow scripts/ci.sh`, or the hosted `slow` job), and after a change to a script one of its specs drives. A red there blocks the release, not the commit.

## Running tests and CI

### Running tests and specs

- `scripts/run-tests.sh [file…]` runs the mod's tests a file at a time, each in a scratch copy of the mod under a memory cap (`systemd-run`, 1400M unless `SKYGGN_TEST_MEMORY`), with a throwaway config so no login is touched, on the `claude` that `SKYGGN_CLAUDE` names (the PATH's unless set). Its head names the rest.
- It counts a run killed with no fail count, or one that printed no counts, as a failure, and stops with 2, naming the folder, at a copy it cannot remove. It refuses a folder with no test file and a name that starts with a dot, and without `systemd-run` it runs only with `SKYGGN_TEST_UNCAPPED=1`. `scripts/specs/run-tests.spec.mjs` holds it with a stand-in claude and systemd-run, and takes every other tool of its made-up PATH from `/usr/bin` or `/bin`: a test that needs one found in neither skips, saying which.
- `scripts/specs/no-network.mjs` keeps the script specs on this computer. `spec_run` in `scripts/ci/lib.sh` loads it for the commit part and the slow part through `NODE_OPTIONS`, which every node child inherits, and `cleanEnv` in `scripts/specs/fakes.mjs` puts it in a spec's children's `NODE_OPTIONS` too.
- It refuses, in one line, a fetch, an http or https request, a socket or TLS connection, a UDP send and a dns lookup or question to any host but 127.0.0.0/8, `::1`, `localhost` or a Unix socket, so a spec that reaches `start`'s download stops there.
- A program that is not node, such as curl or docker, is outside the guard: spec `no-network` runs its cases that could reach the network in a namespace with none (`unshare -rn`).
- A spec that starts a child bounds its wait and ends the child's process group whatever happens (`bounded`, `hangProgram` and `endHangs` in `scripts/specs/fakes.mjs`): a child left running that holds the file's output keeps the file open until its time limit fails it (`CI_SPEC_LIMIT`, under CI below), and fails a run of `scripts/ci-builds.sh`.
- Its child gets `cleanEnv`, or `callerEnv` where it needs the caller's own, and its files go in a temporary folder of its own, since spec files run side by side.

### The build gate

- The build gate is `scripts/lib/builds.sh`, which `run-tests.sh`, `scripts/ci/lib.sh` and `scripts/ci-builds.sh` source. A build is the first three numbers of the first word `claude --version` prints (`version_of`); one that prints no such word is read as a build before 2.1.330 (`THEME_FROM`).
- A build of 2.1.330 or later leaves out `OLDER_TESTS` (`backdrop-older`), an older one `THEME_TESTS` (`backdrop-live`, `backdrop-set`, `backdrop-steps`, `backdrop-walk`, `off-theme`), each with a line `<file> left out: <why>`, which says when no version was read.
- A file named that this build cannot run is refused with exit 2 before anything runs, and so is a folder whose every file was left out. A left-out file is not counted in the TOTAL line, so it never reads as passed.
- `scripts/ci.sh` runs each build's tests (`tests_on` in `scripts/ci/lib.sh`) from a copy of the mod outside the repo without that build's left-out file, since `plugin test` runs every file under its folder, and adds a skipped stage `tests left out on Claude Code <version>` naming it.
- The copy has a throwaway `CLAUDE_CONFIG_DIR` beside it; both go after the run, after failing tests, and on a stop by an interrupt, a TERM or a closed terminal; a KILL leaves them. `scripts/specs/ci-summary.spec.mjs` runs `tests_on` against a stub claude and pins it.
- With one build, one list never runs: `THEME_TESTS` before 2.1.330, `OLDER_TESTS` from it; CI still ends PASS with that stage skipped, and the summary says so. `THEME_TESTS` must also type-check on the oldest tested build's types (2.1.318), which only a run on that build checks (`SKYGGN_CLAUDE=<it> scripts/ci.sh`, or the hosted build job).

### The go stage

- The go stage is `scripts/go-check.mjs` (`node scripts/go-check.mjs [module folder] [log file]` runs it alone). It runs every go command with `GO_ENV` (`scripts/lib/go-check.mjs`: `GOPROXY=off`, `GOSUMDB=off`, `GOFLAGS=-mod=readonly`, `GOTOOLCHAIN=local`, `GOWORK=off`) over the caller's environment, so no module is fetched and no checksum database is asked: the SDK is checked against `go.sum` as committed.
- After each command it compares `go.mod` and `go.sum` with the bytes it read (`moduleChanges`; the comment at `GO_ENV` says why). On a change it puts those bytes back, fails the stage and runs no command after it. `goStage`'s comment gives the commands in their order.
- It keeps what each command said in `.ci/go.log` and prints the stage as `status<TAB>why`, which two lines of `scripts/ci/commit.sh` record as the `go` stage before the script specs, whatever `SKYGGN_SKIP_TERMINAL` says; a script that printed nothing fails it.
- The verdict is `goStage` in `scripts/lib/go-check.mjs`. It is skipped with no go on the PATH, a go that names no version, a go older than `go.mod`'s line, or the SDK not in the module cache; each is failed instead when `SKYGGN_WANT_GO` is exactly `1`.
- It fails on a command that changed `go.mod` or `go.sum` (whatever `SKYGGN_WANT_GO` says), on a failing command, on `go test` with no test run, and unless `TestFilesEqualTheCode` and `TestTheFolderHoldsTheListedDashboardsAlone` both pass (`NEEDED_TESTS`).
- A pass records the go's version and the count of tests from the `-json` events, not of subtests.
- `scripts/specs/go-check.spec.mjs` drives `goStage` with recorded answers of `go`, and runs the script against a stub `go`, a POSIX shell script, so those tests need `/bin/sh`.

### CI: parts, lanes, stops and locks

The comments of `scripts/ci.sh` (its head and its lanes), of `held`, `ci_make`, `ci_end` and `spec_run` in `scripts/ci/lib.sh`, and the heads of `scripts/ci/commit.sh` and `scripts/ci/slow.sh` state these rules; read them before you change one.

**Parts.**

- `SKYGGN_CI_PART` is `all` (the default: the build part, the commit part, then the slow part), `build`, `commit`, `slow` or `stack`. Any other value is refused before `.ci` is touched.
- `stack` (`scripts/ci/native.sh`) runs alone, and no other part runs any of it: the native check, then the Grafana check and the Alloy check on `SKYGGN_CLAUDE`, each under the `grafana` lock, all three on one cache, the one `SKYGGN_GRAFANA_CACHE` names, else a folder of the run's own under `TMPDIR`, removed at the end and on a stop (it is `CI_WORK` meanwhile). Its summary (`stackSummary`) reads their three records, `.ci/native.json`, `.ci/grafana.json` and `.ci/grafana-alloy.json`, a missing one failed as did not run, and names each native case that did not pass on a `native case` line of its own. The part is there to make these proofs, so a skip fails it: a skipped native case, native record, Grafana check or Alloy check is failed, `skipped in the stack part: ` before its why. `SKYGGN_SKIP_TERMINAL=1` leaves the two that start a real `claude` out, as skipped (`LEFT_OUT`), the one skip the part takes.
- `commit` runs only `go` and the script specs, and `ci.sh` calls no `claude` there, not even `--version`; one spec, `access.spec.mjs`, runs `claude plugin validate` when a `claude` is on the PATH. It writes `slow specs` as skipped, naming why.
- `build` runs every other stage and writes `go`, `script specs` and `slow specs` as skipped, naming why: the first two run once for a commit, not once for each build, and the last before a release.
- `slow` runs only the specs under `scripts/specs/slow/`, the signal, timing and tmux cases and the matrices of many variants, one file at a time whatever `SKYGGN_CI_SPEC_FILES` says, and calls no `claude`. A spec there shares no base name with one directly under `scripts/specs/`, imports what it shares from the folder above (`scripts/specs/fakes.mjs` or a helper module there), and finds the tree three folders up. A helper both need lives directly under `scripts/specs/`, never copied.
- `SKYGGN_CI_SPEC_FILES`, a whole number of 1 or more, is how many spec files run side by side (node's `--test-concurrency`); unset or empty, node's own default. Any other value fails the script specs stage in one line, and no spec runs.
- Each spec file, in the commit part and the slow part, has `CI_SPEC_LIMIT` (ten minutes, in `scripts/ci/lib.sh`) to end, and so has each test with no timeout of its own: a file still running then is stopped and named as failed, and the files after it still run (node's `--test-timeout` and `--test-force-exit`; the comment at `spec_run` says why both, and why `scripts/specs/blocking-output.mjs` is loaded after the network guard: it has a spec file write each report before it goes on, since `--test-force-exit` ends the file without waiting for them).
- In every part, `withSpecSkips` (`scripts/lib/summary.mjs`) names each spec test that skipped on a `spec test` line of its own, with its reason. A summary missing a line every such run writes (`RUN_STAGES`; `COMMIT_STAGES` and `SLOW_STAGES` for the commit part; `SLOW_STAGES` for the slow part; in `scripts/lib/summary.mjs`) fails it as did not run.
- `scripts/specs/ci-summary.spec.mjs` runs `ci.sh` on stubs for each part, and pins the stages each writes.

**The native check.**

- `scripts/native-check.mjs` downloads and starts the stack's real programs, so only the stack part runs it, or a person by hand; an agent never does. Its head comment lists its cases in order; its pure part is `scripts/lib/native-check.mjs`, where `CASES` holds each system's list: Linux's, and a Mac's, which needs no `/proc` and no namespace, so it has no skip.
- What it reads of processes it reads through `scripts/lib/proc-read.mjs` (spec `proc-read`), the dev checks' reader, the Alloy check's too: `/proc` on Linux, `ps` and `/usr/sbin/lsof` on macOS (`SKYGGN_CHECK_READERS=macos` picks the Mac's on Linux, with stand-ins that `SKYGGN_CHECK_PS` and `SKYGGN_CHECK_LSOF` name there; a Mac's own tools are never stood in for). A pid's arguments are one text, never split at blanks, judged by `begins` and `hasArg`; no path is resolved on a Mac, where `ps` prints the path a program was handed, so a cache is read in the form `join` hands it (`within`, `//` and `/./` tidied); and a scan that lists nothing proves nothing unless the same read listed the check's own pid (its `why`). A port is free by the command's own `free` (`scripts/lib/process.mjs`).
- On a Mac, `start` and `up` run in one zone and locale and every other command in another (`ZONES`), so a start's text that moved with either reads as another process's. While the stack runs, `lsof` (on the PATH, else `/usr/sbin/lsof`, judged by its rows, never its status) must show each port that `free` calls taken listening, and each port of the stack that listens doing so on 127.0.0.1 alone; after a stop none listens. `ps that cannot run` uses `sandbox-exec` (on the PATH, else `/usr/bin/sandbox-exec`) with a profile that allows all but running `/bin/ps`, first shown to stop `/bin/ps -p $$`; `signals refused` and `may not listen` use profiles that refuse a signal (`NO_SIGNAL`) or a bind (`NO_BIND`), each first shown to bite by a probe, and judge only what can be judged there (sandbox-exec runs no setuid program, so no `ps`). `a bare start` runs with no docker command, no data and no way saved, beside doctor's lines. Facts it cannot judge (`ls -l /bin/ps`, `ps` under a sandbox that allows all, what `kill(pid, 0)` says inside the sandbox, `vm_stat` beside the memory figures) are printed as `for the record` lines and kept in `native.json`.
- Each case must be able to fail on what a real machine shows: a status read whole (every service listed, so an empty list is no pass), a port checked taken before it is checked free, the sample checked absent before it is checked held, a process checked the same by its pid and start, and nothing sent checked 3 s on by the process still its own and answering.
- Its record is `.ci/native.json` (each case's status, why and ms), what each command printed goes to `native.commands.log` in `.ci`, and each service's own log to `.ci/native.<service>.log`, copied before every reset.
- A case the machine cannot make (`unshare -rm` with a tmpfs over `/proc`, `unshare -rpf --mount-proc`) is tried first with a step that shows it took, and is skipped with unshare's reason, never passed; the stack part then fails.
- Each command it runs leads a process group of its own. At a signal, or past a command's time limit, it KILLs that whole group and waits up to 5 s until none of it is left (`groupsLeft`): the command inside `unshare` and the tar that `start` runs go with it, and the stack's programs, which lead groups of their own, are left to the tear-down. So a `start` mid-download starts nothing after the tear-down. At its end, or at a signal, it runs `reset --yes` in a group of its own, then signals only what a record it read still shows is its own, and fails, naming it. It notes a record only when the record is its own when read, and never notes another over it.
- Before it sends the sample it asks the stores again for up to 60 s while one answers with an error, as a store still starting does; a store that holds the sample already fails it at once.
- Specs: `native-check` (its pure part, its refusals, its skip where the native stack does not run, a start that fails), `proc-read`, and `scripts/specs/slow/native-run.spec.mjs` (every case through the command, with small servers in the programs' place whose first search of the sample answers with an error; the Mac's list with darwin faked by `asMac`, stand-ins for `sandbox-exec` (by its profile it sets `SKYGGN_SPEC_NO_PS`, and `SKYGGN_SPEC_NO_SIGNAL` or `SKYGGN_SPEC_NO_BIND`), `lsof` (the Mac's field form, from `/proc`) and `tar` first on the PATH, and none of `claude` or `gcx`, which doctor would run; Prometheus's stand-in answering the Mac's memory figures as the collector it was handed would send them (a swap figure only where the Mac's config leaves it on, and the plain collector's last figures within the minute for a few seconds after Alloy starts), and a zombie planted in a program's process group that outlives each stop; a TERM to the check while `start` is held before the data folder, and while the `stop` in another pid namespace is held; and a record altered after it was noted and not put back). The darwin-faked run reads Linux's `ps`: it is no proof of macOS.

**Order and lanes.**

- `scripts/ci.sh` sources its steps from `scripts/ci/`, one after another by default: `head.sh` (the engine, validate and what its report says of warnings and shaders, the terminal check, the type-check), `sessions.sh` (the background, agent, workflow, backdrop, install and Grafana checks), `stack.sh` (the Alloy check), `tests.sh` (the tests on each build, then the images), `commit.sh` and `slow.sh`, and `native.sh` for the stack part alone; `lib.sh` holds what they share, `spec_run`, the one way both spec stages run, among it.
- `SKYGGN_CI_LANES=1` runs the head, then three lanes side by side: the stack, the sessions, and the tests with the commit part and the slow part after them.
- The lanes stay in `ci.sh`'s process group, so a Ctrl-C reaches every lane and every check, and a kill of the group ends them all. `ci.sh` waits for each lane by its pid, never with `wait -n`, which bash 3.2 lacks.
- A lane that ends with a code other than 0, by a signal or by an error in a part file, gets a failed stage, `the <lane> lane`, and fails the run.
- In lanes the Grafana check runs at `SKYGGN_CI_GRAFANA_OFFSET` (12000 by default) and the Alloy check at `SKYGGN_CI_ALLOY_OFFSET` (13000), each handed to its check alone. The build part and the whole run refuse to start in lanes while `SKYGGN_GRAFANA_OFFSET` is set, since both checks read it.
- `spec_run` hands the specs `SKYGGN_SPEC_HELD_OFFSETS` (`SKYGGN_CI_HELD_OFFSETS`, else those two offsets). `freeOffset` and `quietOffset` in `scripts/specs/fakes.mjs` give blocks below the temporary ports alone, and pass over every block that shares a port with those offsets. Each port of a block given is claimed in a file under `/tmp/skyggn-spec-ports-<uid>` with its process's pid and start time, and bound once to see it free, so spec files side by side never share a port.
- A process keeps one quiet block. A free block stays claimed until its process ends, or until `giveBack` hands it to the other spec files (`startCase` does at its `done`); that process never takes it again.
- Two runs of the specs at once on one machine can claim every block, and their specs then fail with `no quiet ports` or `no free ports`, naming the folder.

**Stops.**

- Both stack checks tear their stacks down with a reset in a process group of its own, which no stop sent to the check's group cuts short. `ci.sh` waits for every process it stopped, up to two minutes, so the stacks are down before it exits; what is still there then gets KILL, and it waits a few seconds more for that to be gone.
- The clean-up (`ci_end` in `scripts/ci/lib.sh`) runs with INT, TERM and HUP ignored, so a second signal cuts it short nowhere: it removes the tests' copy and frees the lock.

**Locks.**

- `held <lock> <command…>` runs a step under a lock: `heavy` wraps the head, the workflow check, each round of the tests and the specs, each but the head under `nice -n 10`; `grafana` wraps the Grafana check, and in the stack part each of that part's three checks. With the lanes off and no `SKYGGN_CI_LOCK`, it just runs the step.
- Only bash's noclobber (`set -C`, in `ci_make`) decides who holds a lock: of any number of takers at once exactly one makes the file. Never decide it with another program: a `mkdir` may answer 0 to two callers at once.
- The step runs with no `SKYGGN_CI_` setting in its environment, so nothing it starts, such as a spec's made-up `ci.sh`, takes the run's lock, lanes or part. When no lock folder can be made, or it is removed while the step waits, `held` says so and answers 1, and the step does not run.

On stubs, `ci-summary` holds the order of the lanes' stages, the heavy steps one at a time and the refusal of an exported offset, and `ci-lock` the lock's own rules; before a release, `scripts/specs/slow/ci-lanes.spec.mjs` holds the rest of the lanes and the second build, `slow/ci-lock-waits.spec.mjs` where the lock waits, and `slow/ci-stops.spec.mjs` a stop in lanes and a spec file stopped at its time limit. Their made-up trees are in `scripts/specs/ci-stubs.mjs`; their titles say each rule.

### Several builds side by side

- `scripts/ci-builds.sh [--entry-proof] <claude>…` runs the build part in lanes on several builds side by side, each in a copy of the mod of its own outside the repo, the commit part once in the repo, then the slow part once, in a copy of its own, once every build and the commit part have ended. Its head comment says what it runs with no build named, its caps, records and stops, and its fail lines name each refusal below.
- It refuses two builds of one version, a build that prints no version, `SKYGGN_GRAFANA_OFFSET` set, and more than four builds: a fifth one's stack ports would reach 32768, where Linux's default range of temporary ports begins.
- Build i (from 0) gets the offsets 12000+2000i and 13000+2000i, and `SKYGGN_CI_HELD_OFFSETS` lists every build's, so the commit part's specs keep off them. `--entry-proof` sets `SKYGGN_WANT_ENTRY_PROOF=1` for the build after it alone.
- Every run is in a `systemd-run` user scope with a memory cap and no swap. The caps together stay under what `free` gives as available at the start, less `MARGIN`: each build's in proportion to `NEED_BUILD`, the commit part's to `NEED_COMMIT` (all three in `scripts/ci-builds.sh`); the slow part, alone after them, takes the commit part's cap. It refuses to start when they do not fit.
- `SKYGGN_CI_MEMORY` (in K, M, G or T) is every run's cap instead; it is refused under `NEED_BUILD`, and the caps must still fit. Without a scope it runs only with `SKYGGN_CI_UNCAPPED=1`.
- Every build and the commit part share one lock folder, so one heavy step runs at a time. Once the first build's head has run its type-check, its `.claude-plugin/types` goes into the repo through a copy and a rename (`.ci/.types-new.<pid>`, `.ci/.types-old.<pid>`, in `.ci`, which git ignores), and a stop meanwhile leaves the repo's types as they were.
- Records: each build's `.ci` goes to `.ci/builds/<version>/`, with what its `ci.sh` printed in `run.log`, and the commit part's output to `.ci/builds/commit.log`; the slow part's `.ci` goes to `.ci/builds/slow/`, with its `run.log`. The head comment names the stamp it writes last.
- An oom kill fails its run. It exits 1 when any run failed, 2 when it could not start.
- A run that leaves a process behind after its `ci.sh` ended fails, naming each, and those processes are stopped.
- Every run is in the driver's process group. A stop by INT, TERM or HUP sends TERM to the whole group when the driver leads it, else to each run and every process under it.
- From its INT trap to the last exit code read, the driver's shell runs no command substitution and sources no file: the comment at that trap says why, and what to do instead.
- After a stop it waits, bounded, for each run's `ci.sh` to end, sends KILL to what is left of the runs, then stops the scopes. The bound is `STOP_WAIT` in `scripts/ci-builds.sh`, longer than the two minutes a `ci.sh` in lanes waits for its stack checks' tear-downs (its comment says why): never lower it under that. Between the KILL and the scopes' stops it waits up to `LEFT_WAIT` seconds for what it killed to be gone.
- A `kill -9` can be caught by nothing: it leaves the work folder in `TMPDIR`, and any stack a check had started.
- `scripts/specs/slow/ci-builds.spec.mjs` runs the driver on stubs, before a release (its runs are in `scripts/specs/ci-driver.mjs`).

### The hosted run

What the hosted jobs run, and for how long their records are kept, is in [Testing](../development.md#testing). Beyond that:

- The `commit` job, on each push, installs Node 22, the packages, tmux, the DejaVu fonts and Go 1.26 with the SDK, then runs `scripts/ci.sh` with `SKYGGN_CI_PART=commit`, as the driver's commit call does, and `SKYGGN_CI_SPEC_FILES=4` (the workflow's comment says why).
- Its Go step fetches the SDK with `go mod download`, fails when that changed `go.mod` or `go.sum`, and runs `go version` and an offline `go mod download` with `GO_ENV`'s settings last, so it fails where the go stage would be skipped.
- The `build` job downloads no stack, and the checks never download, so the stack checks show as skipped there (the workflow's comment says why).
- The `stack` job, on every push and by hand, runs the stack part on `ubuntu-24.04-arm`, on the newest build of `TESTED`, with `SKYGGN_CLAUDE=claude` and nothing else. Ubuntu 24.04 refuses an unprivileged user namespace by default: a step of its own before `scripts/ci.sh` turns that off on the runner, never the script. The driver never runs this part.
- The `stack-macos` job runs the same part with the same two settings on `macos-latest` (Apple silicon), on the newest build of `TESTED`, within 60 minutes. A Mac's minute costs about ten of Linux's, so it runs by hand, and on a push only where the repository is public: its `if` is `${{ github.event_name == 'workflow_dispatch' || !github.event.repository.private }}`, the whole test inside `${{ }}`, since a value that begins with a bare `!` is a YAML tag. It installs tmux with `HOMEBREW_NO_AUTO_UPDATE=1 brew install tmux`, and no fonts and no namespaces.
- On a Mac the stack part runs under its bash 3.2 and BSD tools: `scripts/ci.sh`, its part files and `scripts/lib/builds.sh` use no form those lack (`mapfile`, `declare -A`, `${x,,}`, `;;&`, `|&`, `wait -n`, `readlink -f`, a `sed -i` with no suffix joined to it, `date -d`, `stat -c`, `timeout`, `flock`, `setsid`, `nproc`, `grep -P`, or `"${a[@]}"` of an array they never fill); spec `ci-workflow` holds them to it.
- The `slow` job, started by hand as the `build` job is, runs `scripts/ci.sh` with `SKYGGN_CI_PART=slow`, as the driver's slow run does; the slow part runs its files one at a time by itself, so the job sets nothing else. A run by hand starts every job.
- Spec `ci-workflow` holds `.github/workflows/ci.yml` to the driver, each rule with a planted drift, so change the two together:
  - the env of the workflow, the job and the `scripts/ci.sh` step hands every `SKYGGN_` setting the driver hands that run, with the same value, and no other; the driver's lock and offsets are left out, and the commit job's `SKYGGN_CI_SPEC_FILES` is 4, for its runner alone;
  - no key outside a short list stands anywhere, and each action takes only its listed inputs;
  - the build job's `SKYGGN_CLAUDE` is `claude`, the build matrix is `TESTED` alone, the build and slow jobs run by hand alone, every job installs tmux, the commit job's Go step is whole, and every other command is an install or a report from a short list;
  - each action is pinned by its commit, with its tag in a comment beside it;
  - setup-node caches npm in the commit and slow jobs alone, each upload keeps 14 days, and the workflow's `concurrency` group cancels a run in progress.
  - the `stack` job runs on `ubuntu-24.04-arm` on every push with the stack part's two settings alone, the newest tested build, and no npm cache; the `stack-macos` job the same on `macos-latest`, by its `if` alone, within 60 minutes, with Homebrew's tmux and no `apt-get`;
  - the `commit`, `slow` and `stack` jobs each allow unprivileged user namespaces in a step of its own before `scripts/ci.sh`, and the `build` job does not.
- The same spec holds three rules over every file in `.github/workflows`: permissions read-only, each action pinned by its commit with its tag beside it, and `persist-credentials: false` at each checkout. `ci.yml` runs on `ubuntu-latest` but for its `stack` and `stack-macos` jobs: a workflow for another system goes in a file of its own, keeps the three rules, and runs `scripts/ci.sh` as a run on a person's machine does.

### The sandbox and the types

- The test sandbox has no fs, no dynamic import and no `toMatchSnapshot`. Snapshots live in a `.ts` file and leave through stdout lines (`SKYGGN-SNAPSHOT`, `SKYGGN-SVG`).
- `claude plugin test` does not rewrite `.claude-plugin/types`; loading the mod in a session does. CI's type-check runs in the head, right after the terminal check, whose load lays the types, and says whose types it used.
- It keeps tsc's words in `.ci/tsc.log` unless a log file is named (`node scripts/type-check.mjs <engine version> [log file]`).
- To read another build's types, load a copy of the mod in a scratch folder with that build, in tmux with a throwaway config, and open the copy's `.claude-plugin/types`.
- The tree's `.claude-plugin/types` is git-ignored. A check that loads the mod from the tree (`backdrop-check` among them) writes its build's types there, so after a CI run it holds the types of the build the real-engine checks ran on, and after `scripts/ci-builds.sh` those of the first build; the second engine's tests run from a copy and write none there.

### The real-engine checks

- A real-engine check needs tmux, pgrep for the workflow, backdrop and install checks, git for the install check, a throwaway `CLAUDE_CONFIG_DIR`, an environment with every CLAUDE, ANTHROPIC and TMUX variable taken out, and a scripted fake model or a recorder as the API's address, never a real model. A check behind the fake model starts its sessions with `--permission-mode default`.
- Its config seeds trust for the session's folder, the mod's and every folder above each (`trustedFolders`, whose comment says why).
- `close()` in `scripts/lib/session.mjs` stops the server it started and removes its socket file, which is under `/tmp/tmux-<uid>` whatever `TMUX_TMPDIR` says: the session starts tmux, and reaches it at `close()`, with no `TMUX` variable in its environment (`scripts/specs/slow/session-tmux.spec.mjs`).
- The checks press through one helper in `scripts/lib/session.mjs`, `s.press(words, shown, what, { lost })`, whose rules are in the comment at `pressUntil`. A press may be a toggle, so it is pressed again only while the screen still reads as before the press (`lost`), never over a slow draw. `session.spec.mjs` holds the helper's rules on a stand-in pane, and `slow/session-tmux.spec.mjs` a click in real tmux.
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

- Long mock-clock tests carry `timeoutMs: 30_000`, since under load the default five seconds is not enough. A test whose time comes near half its bound gets a bound of its own, or a larger one. Read that time from the slowest hosted build: two machines can differ by a factor of two on the same commit, and a build after 2.1.318 takes several times as long over the drawings.
- The look's pictures are rendered with resvg, whose pictures live outside the JS heap and are freed only by a finalizer on a later turn of the event loop, so a loop that never yields keeps every picture it drew.
- So whatever renders them awaits `settle()` after each picture: the look spec, `scripts/visual.mjs` after each backdrop picture, and `scripts/lib/look-scene.mjs`, which runs with `--expose-gc`, one idea per process, its caller `scripts/look.mjs` running those processes one after another.

The Grafana check is in `stack.md`, "The Grafana check", and the Alloy check in `collector.md`, "The Alloy check"; `node scripts/grafana-alloy-check.mjs --alone` runs its Alloy alone proofs, with no stack and no `claude`.
