The local stack: its command, its stores, its dashboards and the Go that writes them, and the Grafana check. Read before you change `scripts/grafana.mjs`, `scripts/lib/grafana*.mjs`, `grafana/`, the dashboards' Go or the Grafana check.

# The stack

A person's reference is [Grafana](../grafana.md), and [Working on the dashboards' Go](../dashboards.md) for the dashboards; this page keeps what a change must not break beyond them.

## Where things are

- `grafana/`: the stack's configs (`conf/`, templates the command fills in), `docker-compose.yml` (the same stack under Docker), the four dashboards (`dashboards/`: overview, session, usage, and start, the start-here dashboard of words alone) and the Folder they are filed in (`folders/skyggn.json`), which `cloud push` and `cloud files` copy with them. The dashboards and the Folder are generated from the Go and never edited by hand.
- `scripts/grafana.mjs`: the command (`package.json`'s `bin`), whose `HELP` lists every command: `setup`, the first steps asked one by one; `start`, the first run in one command; `stop`, its undo; and the rest, `cloud push`, `cloud learn` and `cloud files` among them. `start` and `up` take `--keep <days>` and `--stores on|off`.
  - The Alloy check finds some of its lines by their words (`keptQueueLine`'s, and the line a move to another remote ends with): after a change to one, search `scripts/grafana-alloy-check.mjs` for the words it had, since that check is skipped without the stack's programs.
- `scripts/lib/grafana.mjs`: the command's pure part. Beside it, each with its spec: `grafana-usage.mjs` (`usage` and `note`), `grafana-drift.mjs` (the names `status` says the contract does not list), `grafana-demo.mjs` (the sample session) and `grafana-cloud.mjs` (the cloud commands and their pure part).
- `scripts/lib/doctor.mjs`: `doctor`, loaded only when asked for: a line on each of the 17 things in `LINES`, judged by `judgeLine`; `FIXES` lists, for each line, the kinds of answer doctor counts as something to fix (specs `doctor` and `doctor-children`).
- `scripts/lib/setup.mjs`: `setup`, loaded only when asked for: the four steps, each choice a pure function, the run through `setupIo` (spec `setup`).
- `scripts/lib/child.mjs`: doctor's children, setup's waits, and both commands' stop at a signal (spec `child`). `scripts/specs/fakes.mjs` (not a spec) gives these specs a clean environment and fake `claude`, `gcx` and `docker` programs.
- `scripts/grafana-gpu.mjs`: the graphics card's poller; `scripts/lib/grafana-gpu.mjs` its pure part. `grafana/conf/otelcol-machine.yaml`: the plain collector's second config, the machine's own figures. `scripts/specs/grafana-machine.spec.mjs` holds both, the poller against a made-up `nvidia-smi` on the PATH.
- `scripts/lib/otlp.mjs`: reads OTLP bodies whole (protobuf and JSON) and lists every attribute key by where it sits. `scripts/probes/wire-capture.mjs` uses it to capture what a real `claude` sends, and the Alloy check's stand-in reads with it.
- `scripts/grafana-check.mjs`: the Grafana check (below); `scripts/lib/grafana-check.mjs` what it reads and judges (spec `grafana-check`).
- `scripts/lib/dashboard-files.mjs`: the reader of the dashboard files' panels, queries and variables, by v2's own keys (spec `dashboard-files`).
- `go.mod` (`node_modules` ignored) and `go.sum`; `cmd/skyggn-dashboards/main.go`, what `go generate ./...` runs; `internal/dashboards/`, the dashboards' Go and its tests; `internal/queries/queries.go`, the query texts more than one dashboard asks and the usage command's panel ids and texts.
- `.gitattributes`: LF for every text file, with `core.autocrlf=true` too; `binary` on the PNGs; `-text` and `linguist-generated` on the generated files; `text eol=lf` on the Go files, `go.mod`, `go.sum`, `.mjs` and `.sh`. `write_test.go` holds the last two (on the Go files, `go.mod` and `go.sum`), read as git reads the file: the last line that sets an attribute for a file wins.

## Its rules

### Help and Windows

- `help`, `--help` and `-h` print the help (`helpAsked`; the comment on `COMMANDS` names the two commands after which they do not).
- The help is read after the refusal of a token on the command line, and before the label's dash rule, the parser and any read of the config file; the comments in `main` say why each comes where it does.
- On Windows itself (`win32`) every other run refuses in `WINDOWS_LINE` (`windowsRefusal`), after the token refusal and before the config file is read, so nothing reads or writes a config on Windows itself. Node there has no owner and made-up modes, and Claude Code's settings and the token file are in the Linux side. `scripts/specs/grafana-token.spec.mjs` holds both.

### Children, signals and gcx's environment

- `run` in `scripts/lib/child.mjs` starts each child in its own process group, held while it runs and ended whole at its time limit. A child left running would hold the terminal or a port.
- `stopOnSignals`: at SIGINT, SIGTERM or SIGHUP every group held is ended, one line is said, and the command exits 130, 143 or 129.
- Setup's steps run through its own `stepRunner`, with the terminal handed over and the child's group held the same way. A step that exits 130 (`token`'s own Ctrl-C) is the person's stop.
- `cleanGcxEnv` builds doctor's gcx environment from an allow-list, never the parent's, with telemetry, the update check and agent mode off. It differs from the gcx environment of the cloud commands (`gcxEnv`) in two things on purpose, each named by a test of spec `child`: `XDG_CONFIG_DIRS` and `GCX_CONFIG` are passed, so gcx reads the config files doctor names, and its state and cache (`XDG_STATE_HOME`, `XDG_CACHE_HOME`) go to the run's temp folder.
- The command and the files it imports take only `node:` modules and their own, so `setup` and `doctor` run on a clone with no `npm install` (spec `child`).

### Settings it writes

- Doctor's mod line is `leftover`, to fix, where a hooks folder at the clone's top holds a `hooks.json` that names a module beside `mod/hooks/hooks.json`: Claude Code then loads neither (`leftoverHooks` in `scripts/lib/doctor.mjs`). Where the settings do not name this folder, the line says Claude Code would load neither once setup names it.
- An entry whose real path is this clone's own `mod/`, its manifest named skyggn, is this clone's plugin folder and no other skyggn (`own` in `modFacts`, `scripts/lib/doctor.mjs`, and in `settingsFacts`, `scripts/lib/setup.mjs`). Doctor's mod line says it loads, not to fix, unless the settings turn `skyggn@inline` off; setup replaces it with the clone's root, which the stack's commands need, asking first unless `--yes` is given (`settingsStep`).
- Doctor and setup read which copy loads with `copiesOf` in `scripts/lib/grafana.mjs`. Doctor's mod line gives `installed` and `both` as nothing to fix, and its options line reads the options of the copy that loads: `pluginConfigs."skyggn@skyggn"` alone, or a clone's `pluginConfigs.skyggn` with `skyggn@inline` over it, key by key.
- Setup and `start` refuse to run from inside a copy installed by name; there the commands doctor names end with the words of `CLONE_HOW`. Such a copy holds these scripts only when it holds the whole repository: versions before 0.19.0, or a marketplace that names the repository's root.
- `on` and `start` write skyggn's keys under `pluginConfigs.skyggn.options`, and under `pluginConfigs."skyggn@inline".options` too where the file holds that object. `off` and `stop` take them out of both while they hold the value `on` writes: a value the person changed stays. `--reports` replaces an `otlpReports` of `false` with no clash.
- Only the installed copy reads `pluginConfigs."skyggn@skyggn"`, so where it alone loads, `on` and `start` say that skyggn's own records reach Grafana only from a clone that loads. `status` reads skyggn's and the reports line from the options of the copy that loads.
- `on` and `start` write `grafanaUrl`, `http://127.0.0.1:<Grafana's port>`, with skyggn's half (not under `--claude-only`); `off` and `stop` take it out while it holds that value. With the stores off they write none: they take out that loopback value under `skyggn` and `skyggn@inline` and keep the person's own, shown as `(yours)`, under `--force` too. `up` writes no settings; with the stores off, while the file still holds that loopback value, its last lines tell that `on` takes it out (`staleGrafana`).
- Doctor's export line, `on` and `start` read Claude Code's managed settings, never writing them, for the names of the `OTEL_` keys they set and whether their `CLAUDE_CODE_ENABLE_TELEMETRY` turns the telemetry off.
  - `managedSettingsFile` gives the file's place on each system, and `managedEnv` merges it with the `managed-settings.d` folder beside it, as Claude Code does.
  - `SKYGGN_GRAFANA_MANAGED_SETTINGS` names another file, so no spec reads this machine's.
- `status` fills one `facts` object beside each line it prints, and with `--json` prints that alone, never opening the token file (spec `status-json`, which holds each line to its field). Doctor's facts of the stack come from it. `start` and `up` keep the way the stack ran as `way` in the config file (spec `start-way`).

The copy and the mark are all that stands between the command and a person's settings file:

- `<settings>.before-skyggn-grafana` is the file as it was before this command first changed it. A file that was there before the command first wrote to it is copied at that write (`on`, `start`, `off` or `stop`), whatever it holds.
- Later the copy is made anew only while the file holds none of the keys `on` writes at the value it writes (an address `http://127.0.0.1:<any port>` counts, so keys from another offset do too); while it holds any, an existing copy is left alone.
- A file `on` made from nothing gets no copy but `<settings>.made-by-skyggn-grafana` beside it. The mark holds a sum of the file as the command last wrote it and counts only while the file is still that. A file anything else has written since, or one put there after it was removed, is the person's: copied at the command's next write and never removed.
- Where a file `on` made, its mark no longer counting, still sends to this stack, the copy is that file with this command's keys taken out: what others wrote, never this command's values. Only a file whose mark counts is ever removed, once `off` or `stop` leaves nothing in it; a mark that does not count goes at the next `on`, `off` or `stop`.
- `--force` prints each value it replaced on its `~` line, and its last line gives where they are: the copy when it holds each, else the `~` lines above.
- A name and password in an address, its query string and its fragment are printed as `***` everywhere (change, clash, kept and status lines; `hideSecrets`): for the name and password, everything from `//` to the last `@` where the value is an address (they may hold an `@`, a `/` or a `\`), and to the last `@` before a blank or a double quote where an address stands inside other text.
- `--force` refuses to replace a value that holds one of them unless the copy keeps it.

### The way it runs

- Docker runs `grafana/docker-compose.yml` as it is: five services, ports on 127.0.0.1 only, the same Grafana settings and dashboards, data in named volumes.
- Keep a run apart with `-p <project>` and the per-port variables, end with `down -v`, and never prune. A compose run on the default project, or a prune, removes a person's own stack and its volumes.
- Compose takes Tempo's retention as `SKYGGN_GRAFANA_RETENTION_HOURS` beside `SKYGGN_GRAFANA_RETENTION_DAYS` for the other two (the compose file's head says why), each on its store's own service: a change recreates the stores, not Grafana or the collector.
- Beside a stack the command did not start, `status` shows each service as `up (not started by this command)`, and `down` and `up` print the `docker compose` line that stops it.
- On some machines a connection to a closed 127.0.0.1 port hangs instead of being refused, so a stopped stack looks like one that never answers. Test a port by binding it (`free` in `scripts/grafana.mjs`), never by connecting without a timeout of 2 s or less.
- `startWay` in the lib is the one judgment of the way: `start`, setup's default way and doctor's docker and native lines all take it (spec `start-way`). A second judgment would let setup and `start` disagree and start the wrong stack.
- Docker is usable when `docker compose version` and `docker info` both answer within their time limits (`dockerVerdict`); a `docker` that links to a missing path reads as stopped (`dockerLink`).
- `startWay`'s order is the one [First run](../grafana.md#first-run) gives, with a native stack of its own partly up before the saved way. With no way saved, data both in the native data folder and in this command's Docker volumes stops `start`, naming both flags (`bothLine`). With no way saved and no native data, a `docker` that is there and not usable stops it where the stack could run natively, so no way is picked while Docker is installed and down. A saved `docker` way with Docker not usable stops `start` too.
- `start` hands compose every port as its own variable, so the ports follow `SKYGGN_GRAFANA_OFFSET` under Docker too. Its question is asked only when stdin is a terminal; the spec gives it one with `script(1)`.
- Under Docker, `start` asks Docker which folder this compose project's containers, running or stopped, were made from (`otherFolder`, bounded), before anything is saved. Compose makes a project by its name whichever folder hands it the files, and two clones share `skyggn-grafana`: without this, one clone's `start` would recreate another's stack.
  - Folders are compared as real paths, so a link to this folder is it and a folder that is gone is another. A call that fails or takes too long, or a label that is no absolute path, reads as none.
  - Another folder's project is refused in one of three lines (`notOtherFolder`), each naming what stops that stack or keeps this one apart.
  - With the stores off none of this is asked. Beside another folder's stack, `share` and `label` only remember (`awayLine`). Specs: `grafana-start.spec.mjs` and `grafana.spec.mjs`.

### Retention, access and changed configs

- The stores keep 7 days by default. `start --keep <days>` and `up --keep <days>` (1 to 3650) set it and save it as `keepDays` in `${XDG_CONFIG_HOME:-~/.config}/skyggn/grafana.json`, which `SKYGGN_GRAFANA_CONFIG` moves (every run by an agent moves it, and the specs do).
- What wins: the flag, then `SKYGGN_GRAFANA_RETENTION_DAYS` (not saved), then the file, then 7. A bad file stops `start`, `up` and `status` before anything.
- What a running stack keeps is read off the stores themselves, so it is true whoever started it. When it differs, `start` restarts the stores of its own native stack (the collector first, Grafana stays) or runs `compose up -d` again for its compose project; any other stack is left with one line.
- Loki's `max_query_length` and Tempo's search `max_duration` are off, so a query may span all that is kept.
- Grafana's visitor with no login is an Editor (`org_role = ${SKYGGN_GRAFANA_ANONYMOUS_ROLE}` in `grafana.ini`, set by compose with `GF_AUTH_ANONYMOUS_ORG_ROLE` beside it), and `POST /api/datasources` is refused (403). The stack has no login, so the role is its whole access rule.
- `SKYGGN_GRAFANA_ANONYMOUS_ROLE=Admin` (or `Viewer`) gives that role (`anonymousRole`); any other value stops every command in one line.
- `up` and `start` apply configs and arguments changed since the stack started, for a stack that is the command's own. A stack the command did not start is left as it is.
  - Natively `up` writes beside each pid `<service>.conf`, a sum of the rendered configs that service reads (`grafana.ini` and `provisioning/` for Grafana, its own file for each other) and of its argument list (`nativeSumsOf`).
  - A running service whose sum differs is stopped and started again (the collector first whenever a store goes), the data kept, with one line naming every service restarted (`its configs or its arguments changed since it started: restarting loki and otelcol`).
  - A service started before the sum was written is judged by the rendered configs in the data folder and the arguments it would be started with now.
  - Grafana's sum covers `grafana.ini`, which holds the dashboards' path, so running the command from a second checkout restarts Grafana once. Dashboards are read from disk live and are in no sum.
  - Under Docker `start` hands compose `SKYGGN_GRAFANA_CONF_<SERVICE>`, a sum of the raw configs that service reads and the compose file (Grafana's with its role too), which compose sets as the label `skyggn.conf`. `start` reads the labels with `docker ps` and runs `compose up -d` again when one differs (a missing label counts, once).

### Alloy alone

- `--stores off` on `start` or `up` turns the stores off and runs Alloy alone; the stores are on unless it is set. Its file, flags and queue are in `collector.md`, "Alloy alone". It needs a remote (`--to <address> --user <id>`, or one saved) and a list that is not empty.
- Before anything is read from Docker or saved, `storesRefusal` refuses, one thing a line and in its own order, a system Alloy alone does not run on and each flag or remembered choice it cannot take.
- Then `aloneClash` refuses another's program on the collector's port (`strangerAlone`), unless it is this command's own native stack whose stores stop for it, and `start --stores on --docker` while Alloy alone runs. An alone start saves `"way": "native"`.
- The switch on this command's running native stack (`applyStores`): off stops Alloy, then Prometheus, Loki, Tempo and Grafana, their data kept (`storesOffLine`), and starts Alloy on `alone.alloy`; on starts the four natively (`storesOnLine`). What waits for the remote stays queued both ways.
- While off, `sample`, `usage`, `note` and `share none` refuse in one line. `status` shows one `alloy alone` row (`ALONE_SHOWN`), its data line and the remote's lines, and no keeps, identity, last records or unlisted names; `status --json` gives `stores` as off.
- Doctor reads `stores` from `status --json`; its line for Alloy alone down, which says that what Claude Code sends meanwhile is lost, is not a thing to fix.
- start's and up's last lines are `aloneLines`: what goes where, where the dashboards come from (`DASHBOARDS_ALONE`, which names `node scripts/grafana.mjs cloud push` for the person's own terminal, unless another machine pushed them, and [The dashboards in Grafana Cloud](../grafana.md#the-dashboards-in-grafana-cloud)), and how a session's link is had. Nothing starts Alloy alone again after a reboot.
- Specs: `grafana.spec.mjs`, `grafana-start.spec.mjs`, `grafana-alloy.spec.mjs`, `status-json.spec.mjs` and `doctor.spec.mjs`.

### The machine's and the card's figures

- The machine's own figures come every 30 s as service `machine` (Prometheus `job="machine"`), on unless `start --machine off` (saved `"machine": "off"`; `up` takes the flag too). The overview draws used memory as total less available, as `free` does, not hostmetrics's own `used` state.
- The plain collector reads them with hostmetrics from `grafana/conf/otelcol-machine.yaml`, a second `--config` handed only while on (under Docker through `SKYGGN_GRAFANA_MACHINE_CONFIG`). Alloy's templates read them with `prometheus.exporter.unix`, and drop the target while `SKYGGN_GRAFANA_MACHINE` says off.
- Each overview line takes `hostmetrics or unix` over the last minute alone (`last_over_time(…[1m])`), so after a switch of collector the other's last figure does not stand for Prometheus's five-minute lookback.
- No resource detection, nothing per process: a host name is a person's identity. The Grafana check and the Alloy check prove Prometheus holds the series with no label naming the host (`machineWrong`). Under Docker the container's own `/proc` gives the kernel's memory, swap, load and CPU, so nothing more is mounted.
- The graphics card's figures are off unless `start --gpu on` (saved `"gpu": "on"`). `start` and `up` start the poller after the stack, natively and under Docker alike, never for a stack the command did not start. `--gpu off`, `down`, `stop`, `reset --yes` and a `start` or `up` that stops the native stack because a service did not become ready stop it.
- Its pid is in `<data>/run/gpu.pid`, known by its command line, never two: it leaves at its next reading once that file is gone or names another process.
- Every `GPU_EVERY_MS` it asks `nvidia-smi` for `GPU_ARGS` and POSTs the `hw.*` figures as OTLP/JSON to the collector, each with the card's index and model; never the serial or UUID. With no `nvidia-smi`, `start --gpu on` starts no poller and says so in one line.

### status

- `status` asks the stores that are up (its own, or one that answers on its ports), on loopback, read-only, each answer bounded, which names they held over the last day (`scripts/lib/grafana-drift.mjs`, spec `grafana-drift`). Loki answers label values from what its ingester holds whatever the window, so a name held only in Loki may be up to about two days old (`max_chunk_age`).
- It asks in two rounds, the service names and then the family's event, metric and span names (`driftAsks`, `driftDetails`, judged by the contract's `serviceOf`), and `driftLines` prints a line for each kind of name the contract does not list, then one for the stores that gave no answer of the right shape. The file's head comment gives its rules.
- A store that is down is not asked and costs no line, and one that does not answer leaves the exit code as it was (spec `grafana-stack`). When every name is listed nothing is printed.
- A name is printed only in the shape of the engine's own, plain words (`plain`, with each kind's length bound); any other is counted, never shown.
- A name with a character a question would have to quote is never written into one (`safe`, the contract's rule). A name of plain words that is an address or a person's words has the engine's shape and is printed: the line goes to the person's own terminal and leaves nothing.
- A build that renames a record (an event, a metric or a span of the family, or its service name) is forwarded to no remote until the contract lists it, and shows at the next `status`. A renamed key is not forwarded either, and `status`, which asks names and not keys, does not show it.
- The `last claude` line asks Loki for the family alone (`lastClaudeSelector`, from `familyMatcher`), so `claude-codex` is not counted as Claude Code's.
- `status --json`'s keys, and each service's `whose`, are held by spec `status-json`.

### usage and note

- `usage [hours] [session]` asks the stack's Prometheus and Loki, on the command's ports, only read-only questions. It prints no identity and no session id but the one given, and follows no redirect; a stack that does not answer, answers with no JSON or sends it elsewhere is one line and exit 1.
- Three of its sections are the usage dashboard's own targets, read from `grafana/dashboards/usage.json` at each run and filled: tokens by kind (panel 3), spend by who, model and effort (panel 21) and the written split (panel 9).
  - The panels and refs it reads, and the shape each must have, are `FROM_DASHBOARD` in `scripts/lib/grafana-usage.mjs` (its comment says the shape). `dashboardQuestion` stops it in one line, exit 1, before any question, on a target of another shape; the spec holds each question equal to its target filled.
- Its own two questions: tokens by who and kind (the counter, `increase(…[r] anchored)`), and skyggn's ended agent records, `PAGE` at a time, newest first, up to `MAX_PAGES`, each agent's newest record taken by time (Loki gives each set of metadata as its own stream, in no order of time).
- The sample is left out unless a session is given; a session matches every id that starts with what was given.
- `note "<words>" [--at <time>]` posts one organization annotation tagged `skyggn` to `/api/annotations` as the visitor with no login (an Editor, with no credential), and follows no redirect. A 401 or 403 says to add it by hand.

### Grafana Cloud

- `cloud push` (`cloudPush` in `scripts/lib/grafana-cloud.mjs`, spec `grafana-cloud`) puts the Folder and the four dashboards into a Grafana Cloud stack with gcx, under one of gcx's own contexts, each data source picker opening on that stack's own source; `cloud push <context>` names the context. A person's steps are in [Pushed with gcx](../grafana.md#pushed-with-gcx).
  - Setup's step 4 (`CLOUD_ONCE`, left out under `--yes` with the stores on, and where Alloy alone has just started, whose own last lines name it), Alloy alone's last lines (`DASHBOARDS_ALONE`) and doctor's `cloud` line, with gcx on the PATH, each name it in one line, and none of them runs it.
  - It refuses the context names and the variables `cloud learn` refuses (below), in lines of its own, before gcx runs. With no context named, it checks the name gcx gives it in the same way, and never takes or shows a stack whose name is `tokenShaped` (`TOKEN_CONTEXT`; a list counts it).
- `cloud push` runs these steps in order. Each gcx call but the sign-in goes through `runGcx`, with `gcxEnv` and the same wait as `cloud learn` (`gcxSecondsOf`), in one empty folder made for the whole run (`skyggn-gcx-XXXXXX` under `os.tmpdir()`, removed at its end).
  - `contextsArgs` asks gcx for its contexts. `pickContext` takes the one named if it has a stack, or with none named gcx's only context with a stack, never gcx's current one; otherwise it refuses in one line, naming the stacks where there are several. With none named and no stack, `signIn` (below) runs first; with one named and no stack, the refusal follows `byHand`'s three lines.
  - For a stack signed in by hand, `viewArgs` reads gcx's view once, and `stopWaits` picks how long a stop waits from it (`BROWSER_WAITS` for a browser sign-in or a view it cannot read, else `STOP_WAITS`).
  - `healthArgs` asks the stack for Grafana's version. Below 13 the run refuses before any question or file; where the answer holds no version it can read, one line says so and the run goes on.
  - `gcxArgs` asks for the data sources. With no target file (`targetFile`, beside the config file in `targets/`), `keepPicks` shows the picks and asks the keep question, as `cloud learn` does; with one, `keptListed` checks that the stack still lists each kept uid.
  - `writeFiles` writes the push folder (`pushFolder`: `push/<context>` beside the stack's cache folder) as `cloud files` does, and prints `wrote the 5 files to <folder>`.
  - `validateArgs` then has the stack check the files (gcx's validate), which stores nothing and may pass with a Viewer's token too, so a clean check does not show that the push will be allowed.
  - `pushRows` shows what goes where; then the question's line reads `replace the folder skyggn and its 4 dashboards in <context>, edits made there included? [y/N]`, and only `y` or `yes`, in either case, answers yes (`agreed`).
  - `pushArgs` runs the push, with `--omit-manager-fields` and `--on-error=fail`, and `pushCount` reads how it ended from gcx's count on stdout or stderr. With fewer than five pushed and no error, the run says the others are as they were there: gcx's push may leave out a resource another tool manages. A whole push prints `pushed 5 of 5 to <context>: one push serves every machine that sends to it`, then a link to the overview when the stack's address is http: or https: (`shownServer`).
  - Learned in passing: before the question it prints the push by hand (`gcxLine`), and after a first keep the `cloud learn` line.
- `cloud push` with no context named and no stack in gcx's list runs `signIn`, gcx's own sign-in, guided. gcx asks for the token itself: nothing of skyggn's reads, holds or passes one.
  - The gate (`gateWhy`), before any question: stderr a terminal too; gcx's view (`viewArgs`) holding nothing (`heldIn`: an empty `default` is nothing, a keychain other than off is something); gcx's config files (`pathArgs`, `gcxUserFiles`, `filesWhy`: one plain file of the person's under the home folder, no link above it there and no folder of another's, by `lstat` alone, and gcx's own list of its config files naming no other, such as a system file beside it). Any reason prints it, `byHand`'s three lines and the refusal.
  - gcx makes an empty context `default`, which `GCX_NO_UPDATE_NOTIFIER=1 gcx config check` calls invalid: `heldIn` takes it as nothing, and `stacksOf` as no stack.
  - The address is asked unseen (`askHidden`), and `stackAddress` takes `https://<stack>.grafana.net`, dropping a path, query or fragment after it and refusing anything else, a token-shaped answer among them, and never prints what was typed. A name gcx has already is refused. Then the three lines, the keychain's reach, the picks in gcx's menus, and a typed yes. A `tokenShaped` answer there ends the run with a line that says the terminal showed it, never repeating it.
  - After the yes: the two keys (`SET_ARGS`), `filesWhy` again, `releaseInput`, then `runSignIn` (`loginArgs`, `signInEnv`), the one call with the terminal. Then gcx's contexts again (`sameServer`) and its view (`signInWay`): exit 0 is no proof. A browser sign-in, or one to grafana.com kept beside it, is said and asked about: a no pushes nothing and leaves gcx's sign-in as it is, so a later `cloud push` takes that stack as gcx's only one.
  - After a stop of the keys or the sign-in, `gcxLeftovers` names gcx's temporary copies in its folder, never opening one. After the yes the later stops say `nothing pushed` (`run.none`).
- The stop that waits: `stopGroup` sends gcx's group SIGINT first, so gcx can finish or drop a file it is writing, then SIGTERM after `STOP_WAITS.term` and SIGKILL after `STOP_WAITS.kill` more, or with `BROWSER_WAITS` SIGKILL alone after 35 s, saying so. gcx ends at SIGINT and at SIGTERM at once. Once gcx has ended, its group gets one SIGKILL. `runGcx`, `runSignIn` and `ended` all stop gcx through it.
- The token refusal: `main` in `scripts/grafana.mjs` asks `cloudTokenRefusal` before the parser and every other line, where `cloud` is the first word the parser takes as no flag's (`firstWord`: the word after `--`, else the first that is neither a flag nor the value of one given without `=`). A word `tokenShaped`, a flag's name or value so shaped, or a flag named as a token's gives `TOKEN_REFUSAL`, which never holds the word.
- What a change to `cloud push` must keep:
  - `cloud push` refuses before gcx runs unless stdin and stdout are both a terminal, so no pipe answers for the person.
  - The push, the one call of the run meant to store anything on the stack, waits for a typed yes, asked once the context and its address, Grafana's version, the clean check and what goes where are on screen. A line typed before a question shows is dropped (`dropTyped`), so a y typed ahead answers nothing.
  - `writeFiles` refuses a push folder that is a link or not the person's, sets it to mode 700, makes each file new, and refuses one that holds anything `cloud push` does not write.
  - Nothing is pushed if the folder changed before the push starts: after the yes, `asWritten` compares it once more with the files as written, checked and shown, and a file added, rewritten or removed ends the run with `nothing pushed`.
  - No token from skyggn on a command line: no argument it gives gcx and no variable of `gcxEnv` holds one. Each call names only the context, the push folder, a key it sets (`SET_ARGS`) or the stack's address the person typed (`loginArgs`), and the sign-in is gcx's own.
  - gcx's stdout and stderr kept from the screen on every call but the sign-in, where gcx's file holds no token yet, since gcx may print the lines around the fault in a config it cannot parse, a token among them, and a failure that gcx can explain names the gcx command that shows why instead (`checkLine`, or gcx's validate for errors in the files).
  - `pushArgs` gives gcx no prune or other flag that deletes, so the push asks for no delete on the stack.
  - `manifestsFor` sets the annotation `grafana.app/grant-permissions` to `default` on each of the five copies (`GRANT`), and on nothing else: the committed files and the local stack's provisioning carry none. Grafana Cloud grants a new folder its default rights only when the create carries it (Admin to the one who makes it, Edit and View to the Editor and Viewer roles), and Grafana reads it on a create alone.
  - Without it, on Grafana Cloud, a first push makes the folder `skyggn` with no rights for gcx's service account, and files none of the four dashboards in it. A folder `skyggn` made before without those rights keeps none, since a push only updates it. The check's refusal (gcx exit 4) names a 403 on the Folder, and a push that refused a part names that folder first, then an Admin's copy at the top of Dashboards (`FOLDER_RIGHTS`): Edit on the folder for the service account mends it.
  - The signals: a Ctrl-C is noted for the whole run and stops it at the next step with that step's line; a SIGHUP or SIGTERM stops gcx's group and waits for it (`stopGroup`: SIGINT, then SIGTERM, then SIGKILL), removes its folder, prints what is true then (`run.end`) and exits 129 or 143. Once the run is ending, the flow's own stops print nothing.
  - Every way the run ends prints one line of what is true then, such as `nothing written`, `nothing pushed`, or, where gcx may have pushed part, the command to run again.
- Specs: `grafana-cloud.spec.mjs`, against a fake gcx on the PATH and a terminal made with `script`; and for the lines that name `cloud push`, `setup.spec.mjs`, `grafana.spec.mjs`, `grafana-alloy.spec.mjs` and `doctor.spec.mjs`.
- `cloud learn <context>` and `cloud files <context>` are the same way in a person's own hands: `cloud learn` keeps the picks, and `cloud files` writes the push folder and prints the push line the person runs with gcx (`gcxLine`). A person's steps are in [The dashboards in Grafana Cloud](../grafana.md#the-dashboards-in-grafana-cloud).
- `cloud learn` and `cloud files` refuse a context name that is empty, holds `/`, `\`, `..` or a control character, starts with `-`, or is dots alone (`contextRefusal`): a context name names the target file and the push folder. `cloud` takes no flag, so no flag answers for the person.
- Then both refuse in one line while `GCX_CONFIG`, `GCX_CONTEXT` or any of `GRAFANA_OVERRIDES` is set and not empty, naming each set and never its value (`gcxVariableRefusal`), so `cloud learn` and the push line read the same config and context. The comments on `GCX_VARIABLES` and `GRAFANA_OVERRIDES` say what each changes.
- `GRAFANA_OVERRIDES` are the variables gcx's own setup guide (`gcx agent skills get setup-gcx`) lists as overriding the selected context's fields at runtime: `GRAFANA_SERVER`, `GRAFANA_TOKEN`, `GRAFANA_USER`, `GRAFANA_PASSWORD`, `GRAFANA_ORG_ID`, `GRAFANA_STACK_ID`, `GRAFANA_PROXY_ENDPOINT`, the three `GRAFANA_TLS_*` and the four `GRAFANA_CLOUD_*`. The gcx children of `cloud learn` and `cloud push` get none of them, while the push line runs in the person's shell with any set there.
- `cloud learn` runs once, at a terminal only, stdin and stdout both. It reads its wait from `SKYGGN_GRAFANA_GCX_SECONDS` (`gcxSecondsOf`: 60 unless set, and anything but a whole number from 1 to 3600 is refused before gcx runs; gcx's sign-in in `cloud push`, `runSignIn`, gets ten times that wait, `SIGN_IN_TIMES`), reads gcx's view once (`viewArgs`), for how long a stop waits (`stopWaits`), then says `asking gcx for the data sources of context <context> (it has <n> s to answer)` and runs gcx with `gcxArgs`.
- The gcx child of `cloud learn` gets `gcxEnv`, an allow-list (`PATH`, `HOME`, `XDG_CONFIG_HOME`, and gcx's three quiet variables), never the parent's (the sign-in of `cloud push` gets `signInEnv`: `gcxEnv` and `TERM`), and an empty working folder made for that run under the system temp folder, removed once gcx has ended. gcx reads a `.gcx.yaml` only in the folder it runs from, so none is read: a stray one, or a `GRAFANA_SERVER` with a `GRAFANA_TOKEN`, could point gcx at another stack with another token.
- Past that wait, at a Ctrl-C, or past `GCX_MOST` bytes of answer, `runGcx` stops gcx's process group with `stopGroup` (SIGINT, then SIGTERM, then SIGKILL), in `cloud learn` and `cloud push` alike: gcx and every process of its own still in that group.
- `cloud learn` shows the stack's own Prometheus, Loki and Tempo, Grafana Cloud's form first (`likely`), and on a yes writes the uids alone to the target file (`targetFile`, mode 600).
- Until that write `cloud learn` makes no folder, neither the push folder nor the cache folder, and a write that fails takes away the folders it made, so each `nothing written` holds of every folder.
- `cloud files` never runs gcx: it writes the committed Folder and dashboards (every `.json` at the top of `grafana/folders` and `grafana/dashboards`), each with the annotation `grafana.app/grant-permissions` set to `default` (`GRANT`), each picker's `current` `{text: '', value: <uid>}` from the target file, and nothing else changed (`manifestsFor`), into the push folder (`pushFolder`, made 700; files 600), and prints the push line (`gcxLine`).
- The push line pushes the whole folder, so `cloud files` refuses one holding anything it does not write, each named, before it writes (`strayFiles`). It refuses a picker it does not know, or one of another type.
- Every command `cloud push`, `cloud learn` or `cloud files` prints back names the context as a shell takes it (`cloudCommand`, quoted as `gcxLine` quotes: `'my stack'`). None prints a token; `files` prints no name or uid.

## The stores: late records and selectors

- Prometheus refuses a sample half an hour to an hour behind its newest, by the age of its head (`too old sample`), so count on half an hour: the engine's metrics sent later are lost. Through the collector the sender is answered 200 and the refusal comes later: the collector drops its whole batch (everything sent within its `flush_timeout`, the engine's counters included), so in Prometheus a point an hour late loses its neighbors too. Loki takes a push's entries in time and refuses only the late ones.
- So the mod sends its point at the time it sends it, and the sample's points lie within the last 25 minutes.
- For exact totals use `increase(…[r] anchored)` with `created-timestamp-zero-ingestion`, as the local stack runs. On Prometheus 3.16.0 the flag writes a zero for an OTLP counter's new series (measured), though the flag's page names scrape formats only. It writes one only for a series whose start time is within about an hour of the newest sample (by its source), so a backlog sent later gets none. A remote, Grafana Cloud among them, may write no such zero for a new series; there `anchored` misses its first export, as plain `increase` does.
- Loki refuses an entry more than half of `ingester.max_chunk_age` behind the newest of its stream (`entry too far behind`), and skyggn's streams (`service_name`, `event_name`) are shared by every session, so records that waited while sending failed can land behind another session's.
- `loki.yaml` sets `max_chunk_age: 48h`, so up to 24 h behind is taken, and `querier.query_ingesters_within: 0`, so a late record shows in queries at once (the ingesters are otherwise asked only for the last 3 h). The collector answers the mod before Loki answers the collector, so a record refused past that window counts as delivered.
- Never index `session.id` to get around it: a label per session makes a stream for every session, which Loki's stream limits are not made for, and the dashboards' selectors read only `service_name` and `service_instance_id` at a remote.
- A Loki stream selector needs a matcher that cannot be empty: `{service_name=~".*"}` is refused. Locally only `service_name` and `event_name` are labels; the rest is structured metadata with dots as underscores.
- A remote's Loki may index only `service_name` and `service_instance_id` and keep `event_name` as structured metadata, where a selector naming it answers empty with no error. The label at a remote is in `collector.md`, "The mark and this machine's label".
- So a dashboard's selector holds only those two, `{service_name=~"claude-code.*", service_instance_id=~"$machine"}` for Claude Code's records and `{service_name="skyggn", service_instance_id=~"$machine"}` for skyggn's, and the event's name follows it as a filter (`| event_name="agent"`).
- Claude Code's records are matched as a family, `claude-code` and anything after it, since a build may name its export with a suffix (`telemetry.md`, "Claude Code's export"); never `="claude-code"`.
- The Grafana check cannot catch a selector naming `event_name`, which answers here: the dashboards spec refuses it and an exact `claude-code` (`lokiWrong`). The usage command asks the local stack alone, so its own agent question keeps `event_name` in its selector.

## The dashboards

### As code

- The four are written in Go with Grafana's Foundation SDK (v0.0.22, one module at the root, `go.mod`). Their shape and the file of each part are in [The shape](../dashboards.md#the-shape), and one panel read through in [One panel, read through](../dashboards.md#one-panel-read-through); what each check covers, in [What the checks cover](../dashboards.md#what-the-checks-cover).
- The Folder's name in `folder.go` is the `folderUid` of the stack's provisioning (its comment says why).
- `files_test.go` holds the files to the code, and `theLayout` in it is every panel's id and place. Two of its rules carry a why:
  - the `.json` files under the two folders, at any depth, are exactly a file for each name of `boards` and the Folder, since Grafana's file provider takes every `.json` at any depth and the cloud commands copy every `.json` at the top of each folder;
  - each uid and the Folder's name are 40 characters or fewer (`maxNameLength`, Grafana's limit on a uid).
- The scripts and specs that read the files' panels, queries, variables, annotations or links read them through `scripts/lib/dashboard-files.mjs` (`loadBoards`, `panelsOf`, `variablesOf`, `annotationsOf`, `linksOf`). The words and identity specs read the files as text.
  - It refuses a file of another form, a row, a tab or a library panel; and, in one line naming the dashboard and the key, a part of another kind (`QueryGroup`, `DataQuery` and the rest), a `DataQuery` of another version than `v0`, or a list that is not one (absent or `null` reads as none).
  - It refuses a grid item holding more than `place` writes or a place that is not a whole number, a hidden query and a disabled transformation.
- The queries, descriptions, Needs lines and pickers are held by the Node specs over the generated files, as below; CI's go stage is in `testing.md`, "The go stage". A person's recipes for changing and extending this code, with the checks that fail until each is whole, and the messages that do not name their fix, are in `docs/dashboards.md`.

### Data sources and export labels

- The three dashboards that ask stores name no store's uid: every target asks through a data source variable, `${metrics}` (Prometheus), `${logs}` (Loki) or `${traces}` (Tempo), and its query carries the label `grafana.app/export-label`, which an import asks a data source for (`session.json` asks three, `Metrics`, `Logs` and `Traces`; `overview.json` and `usage.json` ask two, `Metrics` and `Logs`; `start.json` asks none); the import by hand is in `docs/grafana.md` ("The dashboards in Grafana Cloud").
  - One text of each query serves the local stack and a Grafana Cloud stack; the cloud commands set each picker's `current` to that stack's own source instead.
  - Each data source picker opens empty (`current` text and value `""`), so Grafana opens it on the first data source of its plugin.
  - The overview's and usage's `traces` picker, whose label no query carries, is set by no import, and their links carry it into the session dashboard (`var-traces`).
  - Locally the provisioning (`grafana/conf/provisioning/datasources/datasources.yaml`) holds one store of each type, which the Grafana check fills the variables with (`LOCAL_UIDS`).
- The dashboards spec refuses a store's uid written anywhere in the four files and a target on a store other than its variable (`fixedUids`). It also refuses a hidden query or a disabled transformation in the files as written, and on the start dashboard a picker, an annotation or a query (`startWrong`).

### Pickers

- **Machine** (`machinePicker` in `variables.go`) lists the token counter's `instance` values, All by default (`.*`, which also matches a series or a record with no label).
  - Every selector holds it, `instance=~"$machine"` first in a Prometheus one and `service_instance_id=~"$machine"` in a Loki one, but the session's **Asked you** (Tempo, pinned by the session id).
  - The dashboards spec holds them (`promWrong`, `machinesMixed`, `lokiWrong`), and the Grafana check's `two machines` holds them to the menu with two labels.
- A machine's label goes to a remote alone, so locally Machine has no label to list and stands at All. At a remote each forwarding machine needs its own label: two with one label read as one, as do two with none, whose machine figures share one line and overwrite each other. The menu reads the token counter alone, so it lists a labeled machine once one of its sessions has sent `usage` in the range.
- **Session** is a Prometheus `query_result` variable over `skyggn_session_info` (the mod's `skyggn.session.info`), one text on the three dashboards (`sessionPicker` in `variables.go`). Each session with a point in the range is offered once, the newest first, under a label `pick`: its `session_pick` where the point carries one, else its id. Sort `disabled` keeps that order.
- Grafana asks it as an instant query and makes each series' text `{k="v",…} value tsms`. The regex takes each label only after `{` or `",`, in either label order, and keeps the value only when the pick ends with it, so a project holding label-like text cannot give a wrong value. That rests on the mod sending no double quote and no line break in a project.
- Overview and usage offer All (`.*`) and open on it; every selector but the machine figures' matches `session_id=~"$session"`, in Loki after the event's name (`sessionAfter`, `promWrong`). The session dashboard has no All, opens on the session at work most recently, and keeps its exact `session_id="$session"`.
- A `var-session` not in the list is taken as it is, so the overview's Sessions table opens a session known only from the engine's export. So no header link carries the session into the session dashboard from overview or usage: with `includeVars` Grafana writes their All as `var-session=All`, which the session dashboard would take as a session.
- The picker reads Prometheus, not Loki. Loki's detected-field values come from a limited number of the newest lines matched, and Grafana's Loki variable sends no `line_limit`, so a quiet session falls out of short ranges and a busy one hides the others.
- Grafana does not fill variables into a panel's empty words, so a panel cannot speak of an empty `$session` by its words alone. The session dashboard's panels whose empty words name no records or no export take one more row only then: the probe, `noSessionProbe` in `internal/dashboards/session.go`, mapped to `No session chosen`.
  - The probe is joined by `or on()`, so it adds its row only where the panel's own answer is empty. It holds no regex of the session, and both Loki and Prometheus answer it; its comment says how it reads All and `.*`, so a session named `All` or `.*` in a URL reads as none chosen.
  - With a session chosen it answers nothing, so every panel reads as it would without the probe.
  - A state-timeline warns on any empty frame, and partitionByValues gives back an empty frame unchanged unless its key fields exist, so the timeline partitions on the log line too (always `skyggn.agent`) to leave no frame when nothing came back.

### Panels

- Where a record may not carry a name, a panel shows the id's first eight in its place, and the dashboards spec wants the else branch of every name template (`fallbackWrong`, `templateWrong`).

**Money.**

- Every money figure on the dashboards is Claude Code's `api_request` records' `cost_usd`, summed with `sum_over_time(… | unwrap cost_usd | __error__="" [r])`, and no target reads the cost counter `claude_code_cost_usage_USD_total` (`costWrong`).
- At a remote the counter can swing between two spellings of one value, which `increase` reads as resets; `collector.md`, "Points made alike" owns the grid that steadies it (`COUNTER_GRID`). The token counters stay the source of tokens.
- **Spend so far** and **Model and effort** split by skyggn's `WHO` (main, subagent, other).

**Agents at work and Agent tokens.**

- The overview's **Agents at work** and **Agent tokens** read skyggn's agent records alone, so every session shows there, also one with no engine export: one series a project. An agent sends a record at spawn, on a change of state, and when its figures moved and 30 s have passed, so it can be silent for many minutes.
- Agents at work counts those with any record in the last half hour `unless` they have an end (`done|failed|stopped`; an end is always an agent's last record) from before the interval. An agent silent over half an hour drops out until it sends again, and one whose session closed with no end record counts for half an hour more.
- **Agent tokens** (`agentTokens`) takes each agent's growth in an interval from its running `tokens` less its last record in the day before. An agent silent longer than that day counts its whole total again when it next sends.
- Loki counts against `max_query_series` every agent with a record in what one bar looks at, at any range; its default of 500 fails past 500 agents there, so `loki.yaml` sets 20000.
- The **Sessions** table's Cost and Tokens union the engine's figure with `NaN` for each session with a point in range (`skyggn_session_info`), mapped, like an empty cell, to `No engine export`, so the columns are there when no session in range exports.
- Two edges are known and left: a second try that starts in the bar its first try ended in counts as two agents for that one bar; and a session whose project changes while its agents run splits them across two series, counting their tokens once more under the new name.

**The usage dashboard.**

- No kind's share of the cost is drawn on the usage dashboard: the records carry one `cost_usd` a request, and a kind's price differs by model and by how long a write is kept, so any split would be a guess.
- **Avoidable spend** (`avoidableSpend`) names three causes, each 0 where requests exist and none is of it, and counts each request under one cause at most: main requests that wrote the context again, agents whose newest record is `failed` or `stopped`, and `prompt_suggestion` requests. The first counts a session's first large write too, since it cannot be told apart from a cold resume.
- **Main context** is each main-thread request's whole prompt, the largest in each interval, a line a session, dashed at 200,000 and 1,000,000 tokens, two window sizes, since the records do not say which a thread had.
- A request's who comes from its `query_source` in one place, the `WHO` template and `MAIN` filter the dashboards spec pins: `agent:…` a subagent, `sdk` or `repl_main_thread…` main, anything else other, never main.
- A request carrying neither `cache_creation_5m_tokens` nor `cache_creation_1h_tokens` is drawn from `cache_creation_tokens` as `no split`, never as 0, and a kind with no tokens draws no series.
- Its annotations are Grafana's own tagged `skyggn`: no date or moment is written into the file. A share divides by a whole kept only above 0, so nothing reads 0 of 0.

**Groups sent.**

- The overview's **Groups sent** is the one panel that reads the mark `skyggn.share` (`collector.md`, "The mark and this machine's label"): a table of `-- Mixed --` with two instant targets, Prometheus `target_info`'s `skyggn_share` (with the machine matcher and no sample or session matcher, since `target_info` carries no session) and Loki's `skyggn_share`, keyed by `service_instance_id`.
- Its description says only a remote's copy carries the mark (the dashboards spec: "Groups sent is the one panel that reads the mark").

**Descriptions and Needs.**

- Every panel of the four dashboards has a description, its (i), written in the panel's Go function: one line of at most 240 characters naming at least one record it reads in the contract's words.
- None tells history in the words `HISTORY` lists. The dashboards spec holds these (`describedWrong`), and holds what a description names to what its panel reads (`readsWrong`).
- Every panel and picker that reads a store ends its description with ` Needs: <groups>.`, the groups it needs to draw at a remote, then, if any, ` More with <groups>.`, the groups that only add a column, a link or a name (`needsWrong`). The 240 characters are counted before that tail.
- The tail is `PANEL_NEEDS` in `scripts/lib/what-leaves.mjs`, which `readsOf` holds to what the queries read: a read needs the groups of the records it may draw from and of the keys it filters on, and any other key it reads is More. `readsOf` refuses a query form it cannot follow.
- Every key a group carries is read by a target, a picker or the usage report, or has a `reason` in the contract (`unreasoned`, `falseReasons`). That a description says all a panel reads is left to the eye.
- Every `unwrap` on the three dashboards is followed at once by `| __error__=""`, as in the report, so a record whose number or time cannot be read drops itself, not the panel (`unwrapsWrong` counts every one).

**Agents over time.**

- The session's **Agents over time** draws each agent's states from its records: a state runs to its next record, so a last state would run to the chart's edge. A state with no newer record ends half an hour after its record (`insertNulls`, Grafana's Disconnect values), the half hour **Agents at work** counts an agent silent that long out by.
- An agent's states once it is over (`done`, `failed`, `stopped`, `ended`) are faint, those at work strong, so a failed agent's strong bar is its time at work. No override sets its `mappings`, `color`, `custom.insertNulls` or `custom.spanNulls`, and its description's `ends after` says the half hour `insertNulls` holds (`timelineWrong`).
- Its **Run** box is written `` workflow_run_id=~`${run:regex}.*` ``: Grafana escapes the regex signs typed, and the backtick string takes a typed quote or backslash as it is. No other place on the three dashboards reads the box, as `$run`, `${run}`, `${run:…}` or `[[run]]` (`runReadsWrong`).

### Links

- Each dashboard links to the other three on the same range, with the variables (`includeVars`), but where a link would carry a session into a menu that reads it otherwise.
  - The overview's and usage's **Session** link, and the session dashboard's **Overview** link, carry every picker but the session (`pickersLink`), so the session dashboard opens on its first session and the overview on All.
  - The session dashboard's **Usage** link keeps the session (`headerLinksWrong`).
- Every other link into the session dashboard from the overview or usage, a panel's own or a data link, carries no `includeVars` and reads no `$session` in any spelling, no `__all_variables`, and the page's own address (`__url.params`) only with `var-session` taken out: it opens a row's own session (`sessionLinksWrong`).
- A `${machine}` at All is written `.*`, which the other dashboard reads back as All. A row of **Requests**, **Tool results** or **Asked you** opens its trace by an internal link on `${traces}`.
- From a log line to its trace and from a span to its logs are settings of the data sources, not of a dashboard (locally Loki's derived field `TraceID` and Tempo's `tracesToLogsV2` in `datasources.yaml`), so a push or an import carries neither: `docs/grafana.md` says how to set them in Grafana Cloud, with the local file's own query.

## The Grafana check

### Its stack

- The Grafana check runs its own stack at offset 12000, or at `SKYGGN_GRAFANA_OFFSET` when that is set, in a throwaway data folder and with a throwaway config file, and removes both whatever happens. No check uses the default ports, which a person's own stack may hold.
- Under `SKYGGN_CI_LANES=1` it runs at `SKYGGN_CI_GRAFANA_OFFSET` and under the `grafana` lock, so builds run side by side start one such stack at a time.

### The dashboards as provisioned

- Before the session it asks Grafana's v2 API for each file of `grafana/dashboards` by its `metadata.name` (`dashboardPath`), for up to a minute, since the provider reads the folder every 10 s.
- It proves Grafana holds each file as a resource provisioned from that very file by the provider `skyggn`, with each annotation the file holds and its spec key for key (`provisioned`). The judgment is `provisionedWrong` in `scripts/lib/grafana-check.mjs`, which `grafana-check.spec.mjs` drives with answers cut from Grafana's own.

### Identity

- It proves no store holds identity by name. Claude Code sends `user.id` (`telemetry.md`, "Claude Code's export"), and the Alloy check's `identityTick` is posted to the plain collector too, with identity in another letter case, as `user_email` and `enduser.id`, and in a link and an exemplar, so the proof fails without the collector's identity step (`collector.md`, "Identity at the door").
- The tick's pair (two counters that differ only by an identity key, sent twice, the second time with only the one that counts risen) is one series in Prometheus, the two added together and rising (`pairWrong`; two series under keep).
- Tempo still holds Claude Code's `user_prompt_length`.
- `SKYGGN_GRAFANA_CHECK_IDENTITY=keep` asks the opposite. `SKYGGN_GRAFANA_CHECK_ACCOUNT=1` signs in a made-up account and refuses to run unless loopback is the only network (run it under `unshare -rn`): never sign in a made-up account where the network can leave the machine.

### The session's records

- Its throwaway settings hold what `on --reports` writes, so the subagent's record must carry the fake model's two-line report whole as `found`.
- Its workflow agents' prompts hold a marked word and one has no label, so it proves on the real engine that no skyggn record carries a prompt.
- A session a minute old can fall between two steps of a range query, so it asks the dashboards again for up to two minutes.
- It moves the shell into `mod/` with a Bash `cd`, then loads the mod again by rewriting one option in the session's settings, and proves every skyggn record, those after the reload too, is under the project the session was opened in, the pick unchanged.
- It proves every record beside the session's own carries its `session_pick` and `session_started_at`, and that the session's point is in Prometheus as one series under the pick, project and start its records carry.
- It asks the picker as the page does (`pickerRequest`, `offeredBy` in `scripts/lib/grafana-check.mjs`), reading its `pick` label (`session_pick` where a series has none) in the answer's order, as its sort `disabled` leaves it.

### Every panel asked

- It fills every target as the page would (`fill`, `openVars`): each data source variable with the local store of its type (`LOCAL_UIDS`), Machine with `.*`, Run empty, the session, and Sample hidden. Run in Grafana's regex format (`${run:regex}`) is filled as Grafana writes it, each regex sign behind a backslash.
- A target, the picker's question or the overview's Sessions row (`sessionsRow`) with any variable left is not sent, and fails on its own words (`unfilled`).
- Every panel of the layout is asked (`panelsOf`, `ASKS_AT_ONCE` targets at a time). The start-here dashboard has no target and is asked nothing.
- Each panel the session must fill names the targets that must each have rows (`MUST_HAVE_DATA`), so a cost beside an agent's records does not stand in for them.
- A target with a branch that answers without the records (`or (0 * …)`, `or vector(0)`, the probe, `or absent(…)` or `or absent_over_time(…)`: `answersAlone`) must also add up to more than 0. An `absent` branch answers 1, so that sum does not tell it from the records: the check spec pins which needed targets answer alone, none with `absent`.
- Avoidable spend and Big writes, which only such a branch fills with the fake model, are let off with why; so is the overview's **Groups sent**, which reads the mark that a remote's copy alone carries (`MAY_BE_EMPTY`). An entry there names its panel and why, and lets off nothing else.
- `run timeline` proves that the session's **Agents over time**, Run empty, holds the subagent, an agent of no run (`plainWorkerMissing`).

### Another site

- `another site` plays a web page of another site (`FOREIGN` and its judgment `originWrong` in `scripts/lib/grafana-check.mjs`):
  - once skyggn's records are shown in Loki, Loki's live tail of them gives that page none, on Loki's port and through Grafana's data source proxy (each tail from two minutes before the session started, read for 3 s; one that opens counts only where Loki closes it with its limit on tails);
  - no HTTP port of the stack (`ORIGIN_PATHS`) answers its Origin with `Access-Control-Allow-Origin`, to a GET or a preflight;
  - Grafana asked under its host name redirects to Grafana's own address;
  - Grafana Live's socket refuses its Origin and takes Grafana's own.
- Each tail and each ask of a port carries that page's Origin, and each preflight its method and headers too (`originAsks`).

### Two machines

- `two machines` runs last, after `machine`, so that proof reads this machine's figures alone.
- It posts two made-up machines' figures (`TWO_MACHINES`, `twoMachinesBody`) straight to the check's Prometheus OTLP receiver, each with its label as `service.instance.id`, as a remote holds them, since a label never reaches the local stores.
- It reads the overview's **Memory**, **Load**, **GPU** and **GPU heat and power** targets from the file (`MACHINE_PANELS`, held to the file by `machinePanelsWrong`), and asks each at each made-up machine's label and at All (`machineTargets`, `MACHINE_PICKS`).
- At a label each target must answer that machine's one series alone, with its own figure; at All one series of each machine with its own figure, beside the check's own machine, which has no label (`machinesWrong`).

### Its lines and its record

- Two lines report what they find and are never a pass: each is `failed` only when the session's series or records it reads are missing, and otherwise says what it saw. `machine label` gives the labels on the session's token series and records (locally none, since a label goes to a remote alone); `cost counter` gives the cost counter's resets for the session over an hour, the swing `collector.md`, "Points made alike" explains.
- Each proof's line ends with the seconds since the proof before it, and the end line with the whole run's.
- `.ci/grafana.json` holds each proof's `ms`, `seconds`, and `afterMs`, the time from the last proof to the record, the stack's removal in it, so the proofs' `ms` and `afterMs` add up to the run that `seconds` rounds.

The collector, identity at the door, Alloy and forwarding are in `collector.md`.
