The collector, identity held back at its door, the token's file, Alloy and Alloy alone, forwarding a copy to a remote by named groups, the contract, and the Alloy check: read before you change any of them.

# The collector and Alloy

A person's reference is [Forwarding to a remote](../grafana.md#forwarding-to-a-remote), and [What leaves this machine](../what-leaves.md) for each key; this page keeps what a change must not break beyond them.

## Where things are

- `grafana/contract/records.v1.json`: the contract, every record the stack takes in, with every key and field of one.
  - Each record is in one `group`, with `needs` where it needs another group. Each attribute, span event, mask (`builtin-tools`, `model-arn`), resource key, shared key and record field (`fields`) has a type, a meaning, a class and a `place` ("What a remote is sent" below).
  - At its top: `groups` (in order, each with its `line` and `drawn`, whether a shipped panel or picker reads it), `needs`, `alone`, `label`, `mark` and `fields`.
  - A key that no shipped panel, picker or usage-report query reads carries a short `reason` (the dashboards spec's reasons rule).
  - A machine figure that one system alone sends carries `system` (`linux` or `macos`). Only the checks read it, to know which memory figure to wait for and which names must not be there (`systemFigures`). `remoteBranch`, `carried` and `expected` never do: such a figure goes in every list that holds `machine`, like every other (`grafana-machine.spec.mjs` renders lists with and without the key).
  - `scripts/specs/grafana-contract.spec.mjs` holds its shape (each entry in one known place, no agent id without `agents`, the API's ids and identity at `never`, a words key at `words`), and holds it to the wire and to `mod/hooks/export.ts`.
- `serviceOf(contract, name)` beside `familyOf(contract)`, in `scripts/lib/grafana.mjs`: the one place that judges which service a sender's name is, from the contract's `services.<key>.family`. `familyOf` also refuses a family that would take another service's key or another family's names.
  - The rendered branch, `share`, `status` and the Alloy check ask it. A store's selector of the family is `familyMatcher`.
  - No other script writes the prefix: the contract's spec pins it once, and holds every script's `service_name=~"claude…"` to `familyMatcher`. The one exception is the `usage` report's Loki question, which selects `claude-code.*` as the usage dashboard's own text does; its spec holds it to that text.
- `scripts/lib/grafana.mjs`, its last section, the groups: reading and refusing a list (`groupsOf`, `parseGroups`, `listRefusal`, `normalList`), what a list carries (`carried(contract, list)`), the branch and the rendered file (`remoteBranch(contract, list, { tag, next })`, `forwardText(base, contract, list)`), and the lines that show a list and its changes (`groupLines`, `shareList`, `listChange`, `markOf`).
- `scripts/lib/grafana-model.mjs`: `expected(contract, list)` and `refused(contract, list)`, the same rules read a second time from the contract alone. It imports node's own modules alone, and the renderer never imports it. `scripts/specs/grafana-groups.spec.mjs` holds both, renders every list against the model, and has golden lists written out by hand that catch a misreading the two share.
- `docs/what-leaves.md`: what leaves this machine, group by group, written by `scripts/what-leaves.mjs` from the contract, from `PANEL_NEEDS` in `scripts/lib/what-leaves.mjs` and from the model. `scripts/specs/what-leaves.spec.mjs` holds the page equal to them, and each of its absolutes to a proof. The help says what a remote is sent in the groups' own words, which no spec holds: read it after a change to the contract.
- `grafana/alloy/local.alloy`: the collector under Alloy, with no remote. `grafana/alloy/forward.base.alloy`: the same door and stores, with the remote's exporter and an empty branch between `BRANCH_START` and `BRANCH_END`. `grafana/docker-compose.alloy.yml`: the override that puts Alloy in the collector's place under Docker.
- `scripts/grafana-alloy-check.mjs`: the Alloy check. `scripts/lib/grafana-alloy-check.mjs`: its pure part (the tee's record and replay, the ticks and plants, the field walk, the judges, its failure and skip lines, and which leftover pids it may kill). The stand-in's protobuf reader, `scripts/lib/otlp.mjs`, is in `stack.md`, "Where things are".
- `scripts/specs/grafana-alloy.spec.mjs`: the pure part of the command's Alloy and forwarding. `scripts/specs/grafana-alloy-check.spec.mjs`: the check's pure part, and the override read beside the base compose file, as compose merges them.

## Its rules

### Words

*The collector* is the stack's OTLP door, whichever program plays it (its key in the code is `otelcol`). *The plain collector* is OpenTelemetry's standard `otelcol` build, the default. *Alloy* is Grafana Alloy in its place.

*Forwarding* is Alloy sending a copy of what the stack receives to a *remote*; a *group* is one of the contract's ten; *the list* is the groups a remote is sent (`--share`, `share`, saved as `forward.share`); *the mark* is `skyggn.share`; *the contract* is `grafana/contract/records.v1.json`. Never "export" (Claude Code's) or "sending" (skyggn's) for forwarding. With the stores off no history is kept here, so what goes is no copy: Alloy *sends* it. Some printed lines (`status`'s among them), `SECURITY.md` and the runbook's take-down say forward for it all the same.

### What a change leaves alone

- Nothing changes for a person who asks for neither `--alloy` nor `--to`: `grafana/conf/**` and `docker-compose.yml` stay byte for byte. A file added to the first, or an edit to the second, changes every service's sum and restarts every service of every running stack once.
  - The one exception is a file of `HANDED_ONLY` (the Mac's memory config, `stack.md`, "The machine's and the card's figures"): it counts only in the sum of a stack it is handed to.
- So Alloy's files are never under `grafana/conf/`, and never an edit to `docker-compose.yml`. `grafana-alloy.spec.mjs` pins the plain sums, natively and for Docker, and `grafana-alloy-check.spec.mjs` pins the base compose file's sha256.
- Alloy is not among a system's programs (`versionsOf`), which the Grafana check skips without; `SERVICES` names the five. Alloy is `alloyOf`, picked by `build()`.

### Identity at the door

- One rule holds identity back at the door, before any store: `grafana/conf/otelcol.yaml`, `grafana/alloy/local.alloy` and `grafana/alloy/forward.base.alloy` each delete every attribute it matches. It is `IDENTITY_KEYS` in JS, `IDENTITY_OTTL` as Go's `(?i)…`, and `IDENTITY_STATEMENT` as the statement; `grafana-identity.spec.mjs` holds each file to it.
- It matches a key that starts with one of `IDENTITY_PREFIXES` and a dot (`user.`, `organization.`, `identity.`, `enduser.`), in any case, or one of the bare and underscore names in `IDENTITY_NAMES`, which [Who you are stays out](../grafana.md#who-you-are-stays-out) lists for a person.
- It never matches every `user_`: Claude Code's `user_prompt` and `user_prompt_length` are words, not identity, and pass. Widening or narrowing the rule breaks the privacy promise or the prompt panels.
- It reads the resource, scope, point, record, span and span event, with `error_mode: propagate`, so a failing statement drops the batch rather than pass it uncleaned.
- The condition reads `SKYGGN_GRAFANA_IDENTITY`: only `keep` lets identity through, so unset fails closed. `start --identity keep|drop` (and `up`) sets it, saved as `"identity": "keep"`, and absent for drop.
- The remote's branch holds identity back again in every list (`remote_identity`, with no `sys.env` in it), so no option forwards identity. `grafana-groups.spec.mjs` renders every list and finds no identity key in any.
- While identity is dropped, `on` and `start` write `OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false`, and take it out once kept.
  - A person's own value is theirs: any value but `false`, or `false` while the copy from before holds it (`ownAccount`, `beforeText`). It is never a clash, and `on`, `start`, `off` and `stop` leave it.
  - `up --identity` writes no settings; while the switch is out of step, it says that `on` or `start` brings it in step (`accountOutOfStep`).
- Span links' attributes cannot be cleaned: OTTL has no context for them, and `set(span.links, [])` fails at run time. Exemplars' cannot be cleaned through Alloy, whose transform refuses the `exemplar` context; the collector's transform processor has an exemplar context (contrib v0.165.0), which the stack's statements do not use.
  - So a filter after the cleaning step (`filter/identity`, Alloy's `otelcol.processor.filter "identity"`) stores no span with a link unless identity is kept.
  - Prometheus runs with no `exemplar-storage` (a spec pins it), so it keeps no exemplar. skyggn sends neither.
- The collector notes what it was started with in `run/identity` (kept across stops), and under Docker in its label `skyggn.identity`. A start that holds identity back, in a stack whose stores have data, after a collector that held identity kept or recorded neither, says once that what the stores hold stays until it ages out or `reset --yes`.
- `FORMER` names `otelcol-otlp-0.165.0`, a build of the plain collector the command never fetches but finds and stops; taking it out leaves a stack started with it running with nothing to stop it.
- `IDENTITY_STORED`: the same keys as each store names them (its comment says how). No dashboard panel reads any of them (`grafana-identity.spec.mjs`).

### Points made alike

- The rule for anyone who deletes or narrows a point's keys (the door's identity step, `remote_identity`, the groups' `keep_keys`, a tool name masked to `mcp` or `other`): make the points that became alike one right after, with `MERGE_STATEMENTS` in `scripts/lib/grafana.mjs` (a sum's added together, a gauge's largest kept).
  - Otherwise the counting stops there: Prometheus keeps the first of two alike in one request and drops the other, and refuses the whole of a later request that carries the other (by its 3.16.0 source). The comment above `MERGE_STATEMENTS` says why each kind merges as it does.
- `aggregate_on_attributes` keeps points of other times apart, and joins points of one resource and scope only: two resources that differ only by an identity key stay two, so a store or a remote handed points alike from both keeps one.
  - The stack's [Known limits](../grafana.md#known-limits) say when a session makes such a pair.
- `COUNTER_GRID`: on a path that merges more than once, as the remote's does, a double counter's points below the grid's bound go on the grid before the path's first merge.
  - A merge hands its points on in an order that changes from one request to the next, and a later merge adds three or more doubles in that order. One total can then come out as two values a last bit apart, which a remote reads as a reset.
  - The comment above `COUNTER_GRID` gives the arithmetic. `grafana-groups.spec.mjs` holds the grid once in every list.
- The first `start` that holds identity back can count a running session's totals once more: each counter becomes a new series at its running total, which Prometheus with `created-timestamp-zero-ingestion` counts from zero only for a counter first used within about an hour of the newest sample it holds (by its 3.16.0 source). That is a jump, left as it is, and said in `docs/grafana.md`; each later `start` that changes `--identity` while such sessions are at work makes one more, either way.
- A running session may take a changed `OTEL_METRICS_INCLUDE_ACCOUNT_UUID` from the settings file; then its counters go under a new attribute set, new cumulative streams from 0, while the old ones stand still at their totals, and a cumulative reader exports both forever. So `on` and `start` never say that a running session goes on as it was when its settings change.

### Alloy's flags

- `alloyArgs` starts Alloy with `--disable-reporting`, `--stability.level=public-preview` and `--feature.component-shutdown-deadline=5s`, its server on loopback and its storage in the data folder. Its comments and the header of `forward.base.alloy` say why each flag is there.
  - Without the second, a rendered `forward.alloy` is refused at start. The third is the only bound on a stop while the remote hangs.
- The receiver must name its bind: its own default is 0.0.0.0.
- The override's command carries the same flags, and both specs pin them.
- Natively the command kills a service still running at the end of `stopGroup`'s wait, and says so when that service is Alloy; under Docker, compose's own grace period applies.

### The token

- The token is only ever in its file. Alloy reads it with `local.file` (`is_secret = true`), trimmed through `convert.nonsensitive` (a secret cannot be trimmed) into the `password` of `otelcol.auth.basic` itself, not of a `client_auth` block: the template's comment says why.
- It is never a variable (it would be in `/proc/<pid>/environ`), an argument, the config file, a rendered config or a printed line.
- `--user` is refused when it begins `glc_` or `glsa_`, or holds a colon, a space or anything a name would not (`userRefusal`): the user is saved, printed, written to `queues.json` and handed to Alloy in its environment.
- No refusal repeats a `--to` value: one that parses as an address of the wrong scheme may be a token behind one.
- Under Docker the token file is mounted read-only, alone, never its folder, which would hand the container whatever lies beside it. The image runs as root, so a file of mode 600 is read.
- A single-file mount keeps the file it was given, so after a rename over the token file the container still reads the old one. So the collector's sum under Docker covers which file it is (device and inode, never its content), the next `start` recreates the collector alone, and `status` says meanwhile that start takes the new token.
- `token` puts the token in its file (`writeSecret`), asked for by `askUnseen` in raw mode, the prompt printed only once nothing typed is echoed; after Enter it reads a moment more and drops it, so a line pasted with it in that time never reaches the shell (`more` refuses it), and a line that comes later is the shell's.
- `--stdin` reads a pipe, and is refused on a terminal. `tokenFrom` refuses, unrepeated, a value that is not one token alone; its comment and `tokenShape`'s name each case.
- The folder is made 700 when missing. The file goes through `<file>.skyggn-<pid>.tmp`, an exclusive create at 600 (never through a link), synced and renamed over.
- `writeRefusal` refuses a link at the file's place, a folder others can change or of another owner, or a file already there without `--yes`. `--remove` deletes only a plain file of the person's own holding one token (`removeRefusal`).
- The Windows refusal is in `stack.md`, "Help and Windows".

### What a remote is sent

- A remote is sent the groups of its list and nothing else, each group off until it is picked.
- A record goes when its group, each group its group needs, and each group in the record's own `needs` are on. Each span needs `prompts`; `claude_code.commit.count` needs `sessions`, since it adds up per session.
- A key or a record field goes when its `place` lets it: `record` or `always`, a group that is on, or two groups joined by `+` that are both on. One at `words`, `never` or `label` is in no list.
- A masked tool name goes masked (a built-in name, `mcp` or `other`) unless `names` is on.
- A model's name the contract masks `model-arn` goes as what follows its last slash when it begins `arn:`, or as `other` when no slash is left (`MASKS` in `scripts/lib/grafana.mjs`).
- Without `prompts`, no span goes, a log's `trace_id` and `span_id` are cleared, and the `tool_result` of `AskUserQuestion` or `ExitPlanMode` is dropped: their size and time are the person's answer.
- `carried(contract, list)` says what a list carries, and throws on a place it does not know, so an entry the contract spec missed does not pass silently.
- `listRefusal` refuses, each in one line, a name that is no group, a name twice, `usage` or `productivity` without `sessions`, and `names` alone.
- `grafana-groups.spec.mjs` renders each of the 1,024 lists (the empty one throws) and holds each text to the model. It also holds, each key by its own name:
  - no key of class words or identity in any text;
  - none of the API's four ids, and no `message.uuid`, which finds a prompt's or a reply's text in this machine's transcript;
  - no agent id without `agents`, no real name (`NAME_KEYS`) without `names`, no session's key without `sessions`, no prompt's id without `prompts`, and no counter of Claude Code's without `sessions`;
  - both trace clears in each list without `prompts` that carries a log.

### The rendered config

- What Alloy runs is rendered at start, and is not kept in the checkout.
- `writeAlloyConf` (`scripts/grafana.mjs`) writes one file into `<data>/conf-alloy`: the folder 750, the file 640, by a temporary file and a rename. It removes the other entry once compose has gone through (natively at once). A data folder that is not the stack's is refused.
- The file is `local.alloy`, a copy of `grafana/alloy/local.alloy`, when nothing is sent (`sends(cfg)`: a remote saved and its list not empty). Otherwise it is `forward.alloy`, `forwardText(base, contract, list)`: `forward.base.alloy` with a note on the groups sent, and the branch between `BRANCH_START` and `BRANCH_END`. With the stores off it is `alone.alloy` ("Alloy alone" below).
- `grafana-groups.spec.mjs` holds the base to `local.alloy` but for its header, the fan-out to `BRANCH_ENTRY`, the branch's place and the remote's exporter.
- A remote kept with the empty list runs `local.alloy` byte for byte, makes no queue, needs no token file and gets no forward variable.
- Under Docker `startStack` writes the file right before each compose run, and the override mounts the folder read-only, never one file: a single-file mount keeps the file it was given, and the file is written by a rename.
- `collectorExtra` sums the rendered text and the list, so a change of list restarts or recreates the collector alone.
- When compose fails, the file of that name and the config file are put back as this run read them (`putBack`), and the refusal ends `; <config file> and <data>/conf-alloy put back as they were`. With a service down they are not: the choice stays saved, the next `start` applies it, and the file the running collector reads stays beside the new one.
- A Ctrl-C, a TERM or a HUP while compose runs is handed on to compose and counts as its failure (`dockerUp`): the exit code is 128 and the signal's number. The docker command ends compose by force at its third; the run ends its own wait at the fourth.
- The files stay as asked where the new collector runs already (its label says so), as compose can fail or be cut after it, and where another run has changed the config file since (`undo` in `startStack`).
- Beside native services that run, `start`, `share` and `label` go in one order: the ports looked at (`portsAhead`), the programs fetched (`fetchBefore`), the config file read again (`sameStill`), saved, and only then the old collector stopped. A refusal or a cut before the save leaves all as it was; a cut after it leaves the choice saved, so no later `start` sends what was turned off. `up` saves once the stack is up.
- `waitsForStart` says whether what runs differs from what is saved: natively from the collector's record (or its sum, where the record does not say), under Docker from its label `skyggn.conf`, else from alloy's own port, which says that something goes but not what. `share` and `label` say `already` only where it says no, and `share` alone and `status` add a line where it says yes. A collector that cannot be told counts as yes. `status --json` has those lines as `forward.differs`, and as `stray` where no remote is saved.
- Under Docker, for a list whose file keeps its name, a `docker restart` of the collector between the write and compose's recreate reads the new text under the old environment. The next `start` puts the two in step again.
- `reset` deletes the folder natively, and under Docker once this project's stack is down. While that Docker stack runs, its collector reads the folder, so `reset` deletes nothing and names compose's `down`; with `--yes` it exits 1.

### The branch

- `remoteBranch` writes the branch for a list. Each step takes all three signals and hands all three to the next step alone: a step that takes a signal it has no output for makes the receiver answer the sender 503. Its steps, in order:
  1. `transform "remote_identity"`: the door's identity statement in each context; then, in its datapoint block after the delete, each point of a monotonic double sum below `COUNTER_GRID`'s bound put on the grid; then the merge.
  2. `filter "remote_identity"`: drops each point with an exemplar and each span with a link.
  3. `groupbyattrs "remote_resource"` with no keys: rebuilds each resource from its attributes alone, so a resource's entity refs, which no statement can reach, and its dropped-attributes count do not go.
  4. `transform "remote_name"`: the family's rename ("Claude Code's family" below).
  5. `filter "remote_groups"`: per signal what the list does not carry, and for logs each ask the list holds back, read on the tool's name as sent.
  6. `transform "remote_groups"`, for each signal carried (below).
  7. `transform "remote_label"`: the label.
  8. `transform "remote_mark"`: the mark, which alone feeds `otelcol.processor.batch.forward`.
- `grafana-identity.spec.mjs` holds the first two steps in every list; `grafana-groups.spec.mjs` the rest, the wiring among them; `grafana-contract.spec.mjs` the label step before the mark's.
- The rebuild's two fields, `fields.resource.entity_refs` and `fields.resource.dropped_attributes_count`, are at `never` in the contract. `remoteBranch` refuses a contract that lets either go.
- Step 6, for each signal carried: one `keep_keys` per carried service on the resource and per record, each block's masks before its first `keep_keys`, the fields the contract holds back cleared (`clearsOf`), a log's body set to its record's fixed name, a span's status message cleared, and a metric's points merged again.
- `CLEARS`, beside `clearsOf`, lists each clear of step 6; each field's `meaning` in the contract says why it is held back, and the comments in `remoteBranch` say why for the scope's words, a metric's description, a span's status message and a log's trace ids.
- No statements block is empty: a signal with nothing carried is dropped by `true`, never by an empty `not ()`.
- `tag` goes on each component's label, so two branches stand side by side.
- Values of kept keys go as sent but for the masks and the grid: keys are narrowed, values are not. A log's and a span's flags are at `record`. A metric's unit is kept, since Prometheus makes it part of the name.
- The ids Anthropic's API issues (`request_id`, `client_request_id`, `tool_use_id`, `gen_ai.tool.call.id`) are at `never`.
- Points that a deleted or narrowed key alone kept apart are made one right after `remote_identity` and after the groups' `keep_keys` (`MERGE_STATEMENTS`). So no request to a remote holds two points of one resource and scope alike, and its sums are what was sent, each double point moved by half a step of `COUNTER_GRID` at most.

### Claude Code's family

- A build may name its export by where it runs (`telemetry.md`, "Claude Code's export"). The contract's `services["claude-code"].family.prefix`, `claude-code-`, is the family rule's one text.
- `familyOf` refuses a prefix that does not begin with its own service and a hyphen: `claude-code` alone would take `claude-codex`.
- The rename step sets the resource's `service.name` to `claude-code` where it begins `claude-code-`, on all three signals. So the filter and each `keep_keys` read such a record as they read `claude-code`'s, and the longer name does not go.
- The step is on the remote's copy alone, so the stores keep the name as sent. It comes after `remote_identity`'s merge, which joins points within one resource only.
- Its condition asks `IsString` first, so a resource with no name, or one named by a number, stops at the first term. Without it such a resource fails the statement, and with `error_mode = "propagate"` the sender's whole request is answered 503 (the guard `IsString` out).
- A name that only contains the words, or begins `claude-code` with no hyphen after it, goes to no remote (`grafana-contract.spec.mjs`).

### The mark and this machine's label

- The mark: `transform "remote_mark"` sets `skyggn.share` on each resource of all three signals, its value the list in the contract's order joined by commas, in whatever order it was typed (the contract's `mark`, place `always`).
- It is the last step, so nothing after it narrows it, and it is on the remote's branch alone, so no store is handed it. The overview's **Groups sent** reads it (`stack.md`, "Panels"); locally that panel is empty, which `MAY_BE_EMPTY` in `scripts/lib/grafana-check.mjs` lets off.
- This machine's label is a name the person chose (`start --label <name>`, `label <name>`, `label --none`): the contract's `label` entry, key `service.instance.id`, variable `SKYGGN_GRAFANA_FORWARD_LABEL`. It is never guessed, and never a default.
- `remoteBranch` writes it as the step before the mark, after every narrowing: one resource statement a signal, `set(...) where "<value>" != ""`. Every record the list lets through carries it, nothing changes when it is empty, and nothing local passes through it.
- `carried` returns it apart from the services' resource keys, so no `keep_keys` keeps a sender's own `service.instance.id`.
- Natively `alloyEnv` hands the variable to Alloy while something is sent, empty when no label is set, so the shell's value never reaches the branch; with nothing sent, `local.alloy` reads no label. Under Docker `alloyEnvDocker` always hands it, empty when no label is set or nothing is sent.
- A label is `LABEL_RULE`, with no dot and no `@`, so it goes into the statement as it is and reads as no address (`labelRefusal`). `readSaved` refuses a bad one written by hand, without printing it.
- It is in the collector's sum and in `switchLine`, never in `queueName`: a change restarts the collector alone and keeps the queue, and what waits there goes with the label it came in under.
- A change starts new series at the remote, like a change of `--identity`. `label` never starts a stack that is down or not this command's, and refuses before anything stops when the token file would keep the collector from coming back.
- Why this key: at a remote such as Grafana Cloud, `service.instance.id` may become a label in each store with nothing set up there: `instance` on every metric series, Loki's `service_instance_id`, Tempo's `resource.service.instance.id`.
- The dashboards put it in Loki's stream selector (`{service_name=~"claude-code.*", service_instance_id=~"$machine"}`), so they read a machine only at a remote whose Loki indexes `service_instance_id` as a stream label; one that keeps it as metadata alone shows those panels empty.

### The command: start --to, --share, share, status

`grafana.spec.mjs` holds each rule here unless another spec is named.

- A first `start --to <address> --user <id>` on a terminal, for a remote not saved (or another address or user), asks first (`asksFirst`, `forwardQuestion`, `groupLines`).
- A typed list is the yes. Blank, `none` or the end of input saves the remote with the empty list (`nothingGoes`), and so does `--yes` with no `--share`. With the stores off, a blank saves and starts nothing.
- Ctrl-C at the question saves nothing, and leaves the stack as it was. A refused answer stops with its line, and saves nothing.
- `--share <groups>` takes the same values in place of the question (`parseGroups`). For a new remote on a terminal it shows what starts and asks. It is refused with `--plain` and with `--local`.
- An item of a list that begins `glc_` or `glsa_`, in any case, is refused and not repeated. Any other refused item that is long or not plain printable ASCII is not shown (`shownItem`).
- Nothing unattended widens what goes or to whom (`grafana-collector.spec.mjs`):
  - `--yes` without `--share` keeps the saved list for the same address and user, and saves the empty list for another address or user;
  - with no terminal and no `--yes`, a new remote saves nothing, `--share none` included.
- A list that gains a group asks, and with no terminal needs `--yes`; one that only loses says so. `up` does not ask, and refuses `--share`.
- `share` alone shows `shareList`: what the list sends, then what does not go.
- `share <groups> [--yes]` saves the list and restarts the collector alone, as `label` does, natively or under its own compose; otherwise the next start sends the list. `share none` saves the empty list and keeps the remote.
- `forward.share` is read strictly: anything `listRefusal` does not take stops `start`, `up`, `share` alone and `status`, the value not printed. `share <groups>` and `share none` write over it; `stop`, `down`, `reset`, `on` and `off` render nothing.
- `status` reads forwarding from the saved config and the kind file (`run/otelcol.kind`), not from Alloy. It names the forward row, the running list against the saved one, a missing label while `machine` is on, a token file missing or open to others, and a token file the container does not hold.

### The queue

- The forwarding collector keeps the sender's answer from the remote's state: the receiver feeds the local exporters directly, and the remote's exporter through a batch processor, so a full remote queue never answers a sender 503. The remote's branch statements run before that batch step, so a statement that fails there still answers the sender 503.
  - This rests on the batch processor returning once the data is on its channel, before the export ends, and dropping the export's error (Collector v0.164.0, which Alloy 1.22.0 pins). Upstream plans to deprecate it. A replacement that waits for the export's result would bring the remote's state back to the sender. The step still blocks the sender when its own channel fills.
- The queue's size, retries and the codes that drop what waits are in the header and the `sending_queue` of `forward.base.alloy`; its size on disk is `QUEUE_DISK`.
- Each remote, by address, user and list, has a queue folder of its own (`queueName`: `queue-` and the head of the sha256 of the address, the user and the list sorted). The empty list has none.
  - Natively it is under `<data>/alloy/` (`queueDir`). Under Docker it is in the volume `<project>_alloy`, where the command hands the name as `SKYGGN_GRAFANA_FORWARD_QUEUE`.
- So what waits for one remote, or under one list, goes to no other. It goes when forwarding to that remote with that list runs again.
- A change of list or remote names what waits in the old queue, how much, and the commands that send and delete it. `queues.json` keeps each queue's list, and `queuesHere` names it after the user.
- The address is saved and summed in one form (`normalUrl`), so another spelling of the same remote keeps its queue.
- Every line that names a queue names its user too. `reset` names only queues that hold something (`queueFileHolds`).
- An `http` loopback remote is refused under Docker, whether given or remembered.
- Natively `reset --yes` deletes every queue. Under Docker only `compose … down -v` with both files does, since `down -v` with the base file alone leaves `<project>_alloy`; the lines that say what deletes a queue name both files.
- Alloy's `/metrics` gives what waits, what was forwarded and refused, and every attempt by its answer, never the time of the last one.

### Alloy alone

- `start --stores off` or `up --stores off` runs Alloy alone, natively wherever the stack does (`runsNatively`: Linux x86_64 and arm64, and macOS on Apple silicon), as the stack's one service (`servicesOf`). What the command does in this mode is in `stack.md`, "Alloy alone".
- `readSaved` takes `"stores": "off"` only beside a saved forward whose list is not empty; `emptyAlone` names `share <groups>` for an empty one.
- Its one file is `<data>/conf-alloy/alone.alloy` (`ALONE_TEMPLATE`), `aloneText` of the text `forwardText` renders for the saved list: the stores' exporters (`STORE_BLOCKS`) cut out, the fan-out narrowed to `BRANCH_ENTRY`, and the comment lines `ALONE_WORDS` names reworded.
- Every other line, the remote's branch whole, is as `--to` renders it, so identity, the groups, the words, the label, the mark, the token file, the batch and the disk queue are as with `--to`.
- `aloneText` throws in one line when the template has moved and for an empty branch; `alloyText` never renders it for the empty list (`NOTHING_TO_SEND`). `grafana-groups.spec.mjs` renders every list both ways.
- `alloyArgs` adds `ALONE_ARGS`, turning off the profiling pages and the support bundle, which would gather the remote, the user and the label from Alloy's own page.
- `alloyEnv` hands no store's address. The machine's figures and the GPU poller run only while `machine` is in the list and their own switch is on (`machineRuns`, `gpuRuns`).
- `collectorExtra` adds the stores being off, so a switch either way restarts Alloy (`grafana-alloy.spec.mjs`).
- The queue is `queueDir(cfg)`, the same folder in both modes for one address, user and list, so a switch keeps what waits. A start that moves the way names where what waits stays, and the start that reads it.

### What proves it

The specs prove the command with stand-ins: a fake cache, a served stack, and a stub `docker` that must never be handed the token. The Alloy check proves Alloy and forwarding on the real programs, natively, against stand-in remotes that check the token. No check runs Alloy under Docker.

## The Alloy check

### Running it

- Its words: the *tee* records what reaches the stack's door (the *capture*) and can send it again; a *plant* is a made-up record the check sends through the tee; a *shaped tick* is a token point, a skyggn `task` log and an interaction span carrying the tick's mark (`shapedTick`), since a record the contract does not list goes to no remote; a *stand-in* is a loopback server playing the remote.
- `scripts/grafana-alloy-check.mjs` proves Alloy in the collector's place, and forwarding by groups, on the real programs, natively, with no real model: a real `claude` behind a fake model for its `groups` proof.
- Without tmux or `claude` it leaves `groups` out, saying why, and feeds the lists and the branches the plants alone. A run that left a proof out and failed none ends skipped, never passed, naming the proof (`leftOut`).
- It is skipped, never passed, without the stack's programs and `alloy-1.22.1` in the cache.
- It never downloads. Its data folder, config file, settings file and made-up token are in one throwaway folder, which it removes whatever happens.
- In a run one step at a time it runs after the Grafana check, at offset 13000 unless `SKYGGN_GRAFANA_OFFSET` is set; under `SKYGGN_CI_LANES=1`, in a lane of its own at `SKYGGN_CI_ALLOY_OFFSET`. Never give it a person's own stack's offset.
- `SKYGGN_SKIP_TERMINAL=1` is CI's (`scripts/ci/stack.sh`): the stack lane writes a skipped record, and does not start the check.
- Before forwarding it holds the check's lists, its own literals, against the contract and `parseGroups` (with `REBUILT_AWAY` at `never`), and the contract's family against the names of Claude Code's it plants. Either one ends the run.
- A proof that starts after an earlier one failed first puts the label, the list and the remote back as it needs them, or says in one line that it was not judged. That is never a pass.
- It runs a tee in front of the stack's door and two stand-ins for a remote, each held to the end on a loopback port that `scripts/grafana-alloy-check.mjs` binds between 39100 and 39199. When another run may hold those ports, run it in a network namespace of its own (`unshare -rn`), whose loopback has its own ports.
- `node scripts/grafana-alloy-check.mjs <folder>` writes its `grafana-alloy.json` there instead of `.ci/`, and a failure keeps the stack's logs beside it. Each proof's `ms` and the record's `afterMs` add up to the run (`proofClock`, `timed` in `scripts/lib/grafana-check.mjs`).
- Each wait through `until` asks again every `POLL_MS` up to its own bound. Where a proof needs Alloy to have tried a remote that is away, it waits for a dropped connection after the last tick and for the forward batch's timeout (`forwardBatchMs`, `triedSince`).
- In `none` and in each list run, the capture is fed again only once the stores hold the shaped tick: a batch the store refuses (Prometheus can answer 400 to one that holds replayed points) is dropped whole, the tick with it.
- `a refused token` asks less often than `POLL_MS`, because each pass runs `status` through `spawnSync`, which holds the stand-in remote that must answer.
- Past `BOUND_MS` (13 minutes, 20 on a Mac) it fails at the proof it was at, and never skips.
- What it reads of Alloy's process it reads through the readers of `scripts/lib/proc-read.mjs` (`testing.md`, "CI: parts, lanes, stops and locks", the native check's part): its arguments as one text, judged by `begins` and `hasArg`; whether it still runs; the programs of the cache that name the run's folder; its environment (on a Mac what `ps -Eww` prints after what `ps -ww` prints); its sockets (on a Mac `/usr/sbin/lsof -nP -a -p <pid> -i -Ts -F pftPnT`, read by its rows). No line of the check or its pure part names `/proc` (spec `grafana-alloy-check`), and no path is resolved there.
- An absence counts only once the same read showed what is surely there: Alloy's arguments hold `run` and its environment `SKYGGN_GRAFANA_BIND` (`readsWrong`) before the token is looked for in them, its sockets hold the door's listener (`doorWrong`) before none may leave the machine, a scan lists the check's own pid, and the command's `free()` calls the door's port taken before the ports after `down` or a stop are called free. A read that fails fails the proof; where macOS shows no environment for Alloy, the proof fails in those words.
- `SKYGGN_CHECK_READERS=macos` runs the check's Mac branches on Linux, with stand-ins for `ps` and `lsof` that `SKYGGN_CHECK_PS` and `SKYGGN_CHECK_LSOF` name.

### Its proofs

After `up --alloy`, in the order they print; the header of `scripts/grafana-alloy-check.mjs` says what each holds:

- `alloy runs`: the collector is the cache's Alloy, started with its flags; its own server answers; it holds no connection that leaves the machine. `dashboards`: the sample session on every dashboard. `machine`: the machine's own figures through Alloy, with no label naming the host.
- `forwarding`: `start --to … --share <every group>` to a stand-in that takes a copy only with the token. The stores and the stand-in each get every record once, and points that became alike on the way add up to what was sent; the token comes from a file ending in a line break.
- `identity`: records carrying identity on every part, in another case and spelling too, reach the stores and the remote with none of it. A span whose link carries it is not stored, Prometheus keeps no exemplar, and the remote gets no exemplar and no link.
  - Two counters that differ only by an identity key are one series in Prometheus, the two added together and rising, and one point at the remote; with `--identity keep` the stores get it and the remote still does not.
- `the token`: a refused token shows in `status`; the token is in no printed line, no file the command wrote, and not in Alloy's arguments or environment.
- `the label`, `groups`, `none`, `lists`, `one group a branch` and `a change of list`: each below.
- `two remotes`, `an outage`, `a held stop` (`down` with the remote holding the connection unanswered kills nothing), `a refused token`, `every POST 200` (the tee's answers counted too), `down and reset`, then Alloy alone's four.

Most proofs send shaped ticks ("Running it" says what one is). The identity pair is two token points that differ only by `user.account_uuid` (`shapedIdentityTick`).

### groups

- `groups` starts with every group on and `--identity keep`. With the tee on, one real session behind the fake model, its prompts and tool details logged, in a folder named with a marked word (`MARKWORD`), runs the work the check's header lists, named with it. A second session starts as the Desktop app starts it.
- The plants go through the tee too (`plants`, `extras`, `PAIRS`, `FAMILY`, `guardExtras`), and a refused plant fails the proof. They hold what one session may not send; the check's header lists each.
- Each planted field, id and name must be in the capture first (`captureLacks`), or the proof fails naming what it lacks. What the capture lacks of what the model lets go is printed one key a line as unproven.
- Presence first: each record and key of the capture reaches the remote, and the capture holds the marked word in the prompt and in `tool_parameters`.
- Then the family's judging (`familyJudged`), and `listJudged` at every group with `fieldsKeptWrong`, which compares, as captured, each field the rebuild keeps and the list lets go where it is neither 0 nor empty. At least one is compared, or it fails.
- The proof's last step is `start --identity drop`.

### none, lists, one group a branch, a change of list

- `none` (`noneWrong`): after `share none`, with a shaped tick in the stores and the capture sent again, the rendered folder holds `local.alloy` alone, Alloy's `/metrics` names no exporter to a remote, and the remote gets nothing.
- `lists`: `share usage --yes` must be refused, the collector's pid unchanged. Then `label desk` with `share tools,agents,requests,sessions,usage --yes` (typed out of order), then `label --none` with every group.
- At each list a shaped tick must reach the stores and the remote, the capture is sent again (`replayOf`, byte for byte), and each record the list carries must be present. Then `listJudged` and `storesMarkWrong` judge it.
- `listJudged`: the key sets of `captured ∩ expected(list)` per signal and record (`keySetsWrong`), and the field walk at the stand-in (`fieldsWrong`). The mark is on each resource, in the contract's order. It refuses what the list holds back, each on its own words; `GUARDS` in `grafana-alloy-check.spec.mjs` plant each.
- `storesMarkWrong`: Prometheus, Loki and Tempo hold none of the mark. Each is first shown to answer for `check.share`, a key of its shape posted to the door; a store blind to it is named, and its silence not judged.
- `one group a branch`: `branchesText` renders one Alloy with a tagged branch for each list of `LISTS`, each to its own stand-in path with no disk queue. The check runs it in place of the command's collector, feeds the capture once, judges each branch with `listJudged`, and `up` starts the stack's own again (`branchesWrong`).
- Then one made-up request is posted again and again, unchanged but for a fresh time (`gridRequest`), whose cost points add up to different values in different orders.
  - Beside the real branches stands a guard branch: `usage,sessions` rendered by `remoteBranch` with the line holding `COUNTER_GRID` cut out, on its own stand-in path.
  - The real branch must give each sum as one value every time, equal to the sum of its gridded addends, and the guard branch more than one value in the same run, or the proof fails (`spellingsWrong`, `gridJudged`).
- Elsewhere a sum is held to what was sent within the grid's rounding of its double points (`sumTolerance`).
- `a change of list`: shaped ticks are queued under every group while the remote is away. `share usage,sessions --yes` must name the bytes waiting; under the new list none of them arrive, and `share <every group> --yes` then sends each of them once.

### The label proof and the Desktop session

- The label proof (`labelTick`, `labelWrong`, `labelsByMark`, `labelPartsWrong`) sets `label desk` and reads each resource the stand-in got, asks each store for the label, sends a sender's own `service.instance.id` with none set, and queues ticks under one label before `label desk-2`.
- Before it judges the machine's figures it waits at the stand-in for this system's memory figure under Alloy (`MACHINE_MEMORY`: `node_memory_MemTotal_bytes` on Linux, `node_memory_total_bytes` on a Mac).
- A command holds the check's own process still, and its stand-in remotes with it. So after a command the check turns the loop (`turn()`) before a stand-in's mode changes: otherwise what the outgoing Alloy sent to a remote that was away reads as a leak. `modeAfterCommand` names any place that forgets.
- The Desktop session has `CLAUDE_CODE_ENTRYPOINT=claude-desktop` on its command line, written by `sessionCommand` in `scripts/lib/session.mjs`. It takes only the names of `SESSION_VARIABLES` (`CLAUDE_CODE_ENTRYPOINT` alone), so no session's variable can point the engine, its export or its traffic away from the local stand-in.
- `entryNameSaid` counts that session as the real proof only when it names itself in the family other than `claude-code`. Otherwise the line passes, unless the run sets `SKYGGN_WANT_ENTRY_PROOF=1`: set it on a build that names itself by its entry point.

### Alloy alone's four

- They run after `down and reset`, and only once it passed, with the config file, the settings file and the data folder deleted first, as a second machine starts it (`aloneProofs`): `start --stores off` to a stand-in, with a list and a label.
- `alone runs` (`aloneRunWrong`): one program runs from the run's folder, the cache's Alloy, on `alone.alloy` with `ALONE_FLAGS`. No store's folder (`STORE_FOLDERS`), variable (`STORE_VARIABLE`) or port is there, the door's port called taken first, and each socket of Alloy's is on loopback (`loopbackWrong`), the door's listener among them.
  - Each of `PROFILE_PATHS` is shut (`pageOpen`), and `SUPPORT_PATH` gives no 2xx (`supportOpen`). `status --json` is in the alone shape (`aloneStatusWrong`), and the queue is the one the same list had with the stores on.
- `alone sends`: the plants and a tick carrying identity (`aloneCapture`) are each answered 200, and reach the stand-in as `listJudged` holds that list, with no made-up identity value under any key (`identityValuesAt`).
- `the token alone`: the token, plain or as base64 of `user:token`, is in no printed line, no file of the run but its own, not in Alloy's arguments or environment, and on none of Alloy's own pages (`heldIn`). Too few pages read fails it.
- `alone stops`: after `stop` no program of the cache runs from the run's folder, and the ports are free. It is judged only where the scan of `alone runs` found Alloy's pid (`aloneStopsJudged`), else it is not judged: a scan that sees nothing finds nothing left too.
- `node scripts/grafana-alloy-check.mjs --alone [<folder>]` runs those four by themselves, with no stack and no `claude`, needing only Alloy in the cache. Its record is `grafana-alloy-alone.json`, never `grafana-alloy.json`.

## The Alloy check's guards

Each guard is one small edit a person makes, runs the real check on, sees fail on the words named, and puts back. Each fault is also planted in `scripts/specs/grafana-alloy-check.spec.mjs` (`GUARDS`), each both ways: the fault fails on its own words, and the copy without it passes.

The spec runs the check's judges on a model of the render, not on Alloy, so it holds what the render decides and nothing of OTTL. Only the real check shows what only Alloy does: the doubled points, the 503, the grid's swing.

| guard | the edit | the proof that fails, on these words |
|---|---|---|
| needs | `listRefusal` without the return for a missing need | `lists`: "share usage --yes was taken" |
| the span rule | `carried` ignores a record's `needs` | `lists`, at the render: "--yes failed: the contract holds back the traces field trace_id, which the branch cannot clear" |
| the span rule, both ways | that, and the render's own refusal taken out | `lists`: "a span reached the remote without prompts" |
| the trace clear | the two trace clears not pushed | `lists`: "a log reached the remote with a trace id without prompts" |
| the ask-tool filter | the ask condition not pushed | `lists`: "tool_result of AskUserQuestion reached the remote without prompts" |
| the agent-id hold | `agent_id`'s place `record` in the contract | `one group a branch`: "an agent id reached the remote without agents" |
| words | `project`'s place `record` in the contract | `groups`: "the marked word reached the remote in" |
| the empty list | `alloyTemplate` reads `cfg.forward` in place of `sends(cfg)` | `none`: "after share none the rendered folder holds forward.alloy, not local.alloy alone" |
| a key outside the list | `carried`'s keys not filtered by place | `lists`: "the remote got what the list does not carry" |
| a key outside the list, one record | the cost counter's keys not filtered by place, the other records' kept | `lists`: "the remote got what the list does not carry: claude_code.cost.usage agent.name" |
| a field outside the list | `clearsOf` returns no clear for a `description` | `groups`: "a field reached the remote that the list does not let go: metrics claude-code claude_code.cost.usage: description, which the list holds back" |
| the mark wrong | `parseGroups` returns the items as typed, and `carried` writes the mark from the list as given | the start, before any proof: "the check's lists are not the contract's: parseGroups reads" |
| the mark's order | the mark's list sorted by letter | `groups`: "the mark skyggn.share is not" |
| the mark in the stores | the mark set at the door, before the stores are fed (`forward.base.alloy`) | `lists`: "the stores answer for the mark skyggn.share" |
| the rename matching nothing | the family's prefix `claude-code-x-` | `groups`, before any record is sent, and the run ends: "the contract's family does not take claude-code-desktop" |
| the prefix widened | the rename's prefix `claude-code` | `groups`: "a name outside the family reached the remote: claude-codex" |
| `IsString` out | the rename statement without `IsString(...) and` | `groups`: "the request with a nameless record beside Claude Code's was answered 503" |
| the rebuild | the identity filter's three outputs wired to the name's step, past `groupbyattrs "remote_resource"` | `groups`: "a resource's entity refs reached the remote" (the dropped count is judged after them) |
| the model mask | no model mask statement rendered | `groups`: "a model named by a cloud resource name did not arrive as what follows its last slash, or other" |
| the message id | both `message.uuid` entries at `prompts` in the contract | `groups`: "an id that finds a prompt's or a reply's text reached the remote" |
| the counter's need | `claude_code.commit.count` without `"needs": ["sessions"]` in the contract | `one group a branch`: "a counter of Claude Code's reached the remote without sessions" |
| the counter grid | `COUNTER_GRID`'s bound `1048576.0` made `0.0`, the line kept, so the guard branch's cut still finds it once | `one group a branch`: "at the branch of usage,sessions: claude_code.cost.usage of grid-six arrived as" |
