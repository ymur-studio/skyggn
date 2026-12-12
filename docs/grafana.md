# Grafana

skyggn shows what is happening now; Grafana keeps the history. A small stack runs on your machine: Claude Code's export and skyggn's records come in over OTLP on ports 4317 and 4318, to the OpenTelemetry Collector or to Grafana Alloy, which hand them to Prometheus, Loki and Tempo, and Grafana 13 draws four dashboards written as code. Or, on Linux x86_64, [Alloy alone](#alloy-alone) sends them to a remote such as Grafana Cloud, and nothing else runs here.

Here *export* is Claude Code's own telemetry, and *sending* is skyggn's. A *record* is what skyggn sends of a session, an agent, a workflow run or a task. A *remote* is a second place that gets a copy, and a *group* is a named part of the data a remote can be sent.

The steps in order are in [the runbook](runbook.md#4-the-local-stack); this page is the reference. Every command runs from a clone of skyggn, and `node scripts/grafana.mjs help` lists them all.

## The local stack

### First run

From a clone of skyggn:

```bash
node scripts/grafana.mjs start
```

`start` runs the stack natively on Linux x86_64, or under Docker, with the same configs, ports and dashboards either way. It takes the way you name, `--native` or `--docker`; without one, the way it last ran, else the way that already holds the stack's data, else Docker where Docker answers, else the native stack where there is no `docker` command. Where it cannot choose, or Docker does not answer, it stops and says what to run.

When the stack is ready, it lists each key it would add to `~/.claude/settings.json` and asks `write these? [y/N]` (`--yes` writes without asking), and prints Grafana's address, `http://127.0.0.1:3000`. A stack already up is used as it is, and one it did not start is left alone. `node scripts/grafana.mjs stop` takes out of the settings what `start` put in, keeping a value you changed, and stops the stack, keeping the data.

Sessions already running keep their export until they end, and skyggn's sending until `/reload-plugins`.

The stack keeps 7 days of data. `start --keep 30` keeps 30, and is remembered; a smaller number lets the stores drop what is older within hours.

The native stack needs no Docker, and keeps about 3 GB of programs and their archives in `~/.cache/skyggn/grafana`. `node scripts/grafana.mjs setup` runs `start` as its second step ([the runbook](runbook.md#2-install-the-mod)), and in a terminal on Linux x86_64 also offers [Alloy alone](#alloy-alone).

### By hand, native

`node scripts/grafana.mjs up` fetches what it needs once and starts the stack. On a stack already up, `up` and `start` restart a service whose configs or arguments changed, keeping the data: natively a changed `loki.yaml` reads `its configs or its arguments changed since it started: restarting loki and otelcol`. `node scripts/grafana.mjs sample` sends a made-up 25-minute session and prints the address that shows it. `on` turns both switches on, and `down` stops the stack, keeping its data.

### By hand, with Docker

`docker compose -f grafana/docker-compose.yml up -d` pulls an image for each of the five services, which take about 3.0 GB on disk, and Alloy's image about 1.0 GB more. `sample`, `on` and `off` work as natively. `docker compose -f grafana/docker-compose.yml down` keeps the data in Docker's volumes; `down -v` deletes it.

By hand the stores keep 7 days: `SKYGGN_GRAFANA_RETENTION_DAYS` changes that for Prometheus and Loki, `SKYGGN_GRAFANA_RETENTION_HOURS` for Tempo, and the per-port variables (such as `SKYGGN_GRAFANA_PORT`) move the ports.

After you join the `docker` group, only a new login, or a shell after `newgrp docker`, reaches Docker; a Claude Code session already running does not. Two clones' stacks side by side need a compose project each (`COMPOSE_PROJECT_NAME`): under one name they share one set of volumes, which `down -v` deletes.

### Grafana without a login

Grafana opens with no login, for anyone on this machine: it listens on `127.0.0.1` and answers only to the address the command prints. The visitor is an **Editor**: the dashboards, Explore and the trace links all work, and no one can add a datasource, a user or a plugin.

`Viewer` is accepted too, but Explore and the trace links need an Editor. For an **Admin** with no login, set the variable for the command, or for `docker compose` run by hand; without it, the next `start` or `up` makes the visitor an Editor again:

```bash
SKYGGN_GRAFANA_ANONYMOUS_ROLE=Admin node scripts/grafana.mjs start
```

### What `on` and `off` change

`on` writes into `~/.claude/settings.json`, or the file `--settings <file>` names. It writes an `env` block that turns on Claude Code's export to the stack. Under `pluginConfigs.skyggn.options`, and a clone's `skyggn@inline` options where the file holds them, it writes skyggn's `otlpEndpoint` and, with the stores on, `grafanaUrl`. skyggn installed by name reads `pluginConfigs."skyggn@skyggn"` alone, so its records reach the stack only from a clone that loads, and `on` and `start` say so.

The command's first write to the file copies it to `settings.json.before-skyggn-grafana`. A key that holds another value is named and left; `--force` replaces it, showing a name and password in an address, and its query string, as `***`. It refuses to replace a value holding a name and password or a query string that the copy does not keep. `off` removes each key `on` wrote while it still holds `on`'s value. A file you made read-only is not written. `start` and `stop` do the same.

Claude Code reads these settings when a session starts. `/reload-plugins` brings in skyggn's records, but Claude Code's export starts only in an engine process started after `on` (in the Desktop app, open the app again); until then that thread's requests and tool results read `No engine export`.

### What `/skyggn-grafana` says

`/skyggn-grafana` says where this session's records go and whether they arrive. It sends nothing, and answers while skyggn is off in the thread too. Its first line reads like one of these, `<address>` standing for the address; a `not sending` line says why:

```output
sending to <address> ✓
sending to <address>, no answer yet
sending to <address> ✕  the last send failed, 37 waiting, 12 dropped
not sending: otlpEndpoint is empty
```

Then it gives the link to this session on the session dashboard, or says why there is none.

A name and password in an address are hidden: `https://user:secret@otel.example.com/v1/logs` shows as `https://***@otel.example.com/v1/logs`, and `https://user:pa%2Fss@otel.example.com/v1/logs` shows as `https://***@otel.example.com/v1/logs`. `https://user:pa\ss@otel.example.com` and `https://user:pa/ss@otel.example.com` count for neither option: write a `/`, `\` or `@` in a name or password as `%2F`, `%5C` or `%40`.

### The dashboards

The four dashboards are written in Go, and the files in `grafana/dashboards/` are generated from that code ([Changing a dashboard](#changing-a-dashboard)). Each panel's (i) says what it reads.

- **skyggn start here:** words, no figures: what each dashboard shows, each picker picks and cost means.
- **skyggn overview:** sessions, agents, workflow runs, failures, cost and tokens over time, beside the machine's **Memory**, **Load** and **GPU**, and a table of each.
- **skyggn session:** one session's agents on a timeline, grouped by workflow, with each one's cost and, when reports are on, its report; its requests and tool results, each opening its trace; and **Asked you**, each permission prompt that held a tool more than a second.
- **skyggn usage:** where the tokens and the money went: the cache, spend by who asked, by model and by `query_source`, **Avoidable spend** and **Main context**.

`node scripts/grafana.mjs usage 6 abcd1234` prints much the same as text: hours back, then a session. `node scripts/grafana.mjs note "cache lifetime changed" --at "2026-10-14 09:30"` adds a mark to the usage dashboard's **Changes**: now without `--at`, which takes `YYYY-MM-DD hh:mm` in this machine's time, or with `Z` or `+hh:mm` / `-hh:mm` after it.

**Metrics**, **Logs** and **Traces** pick the stores; **Machine** picks a forwarding machine at a remote (leave it at All here); **Session** lists each session that sent skyggn's once-a-minute point in the range. A session known only from Claude Code's export is opened from the overview's **Sessions** table.

**All tokens** counts every request, cache reads included; the pane counts agents alone. **Cost at API prices** is Claude Code's estimate at API prices, not what a plan bills.

An empty panel says why in a word of its own:

- `No engine export`: Claude Code's export sent nothing for it, as when the export is off or the session's engine started before `on`.
- `No skyggn records`: skyggn sent nothing for it, as when `otlpEndpoint` is empty or the thread has not reloaded since `on`.
- `0`, `None seen`, `No machine figures` and the other words of that form: nothing of that kind in the range, or figures or traces turned off (for **Asked you**, `None seen` also when the session sent no trace); at a remote, also a group not shared.

### What is sent, and where it is kept

- **Claude Code's export:** token and cost counters, and events for each prompt, request, tool decision and result, with ids, tokens, times, the tool's name, the first word of each shell command (such as `curl`) and error messages. Prompts and replies go as `<REDACTED>`. Who you are does not reach the stores. Traces go too, unless `on --no-traces`. `--details` adds `OTEL_LOG_TOOL_DETAILS=1`, which sends what each tool was given (whole commands, an agent's prompt, a workflow's script).
- **skyggn's records:** on each, the session's id, its start, and the name of the folder it was opened in (the last part of the path alone). For each agent, workflow run and background task: its name, state (with why it failed), counts, tokens and times; for an agent, also its model and type. Once a minute, `skyggn.session.info` for each session at work.
- **Never sent by skyggn:** what an agent was asked or said, a tool's input, a command line. A workflow agent given no label, which Claude Code names by how its prompt starts, goes by its type, and a task with no description by its kind.
- **An agent's report**, only with `on --reports` (the `otlpReports` setting): once an agent has ended, as the pane keeps it, up to 2,000 characters (it keeps the newest 50).
- Everything goes to `127.0.0.1` unless you change the address. Prometheus, Loki and Tempo keep it 7 days, or as many as `start --keep` last said.

### The machine's own figures

Every 30 seconds the collector also reads the machine's memory, swap, load and CPU use: the whole machine, with no host name or machine id (on Windows, the Linux side's; on macOS, where the stack runs under Docker, the figures of Docker Desktop's Linux virtual machine). They stay here; a remote gets them only with the group `machine`. `start --machine off` stops it, and `--machine on` brings it back.

The graphics card's use, memory, temperature and power come only with `start --gpu on`: a small poller reads `nvidia-smi` every 30 seconds. On Windows its figures are all apps together.

### Who you are stays out

Claude Code's export names the account it runs under on every metric, event and span: your email, the account's two ids, the organization's id and the install's id (`user.email`, `user.account_uuid`, `user.account_id`, `user.id`, `organization.id`). The collector holds all of it back before any store sees it, and no panel reads it.

It holds back every attribute whose key starts `user.`, `organization.`, `identity.` or `enduser.`, in any case, or is one of the bare and underscore names below, wherever such a key sits among the attributes of a resource, a scope, a point, a log record, a span or a span's event (not a key inside a value that is itself a list of keys), so a key of that kind a later Claude Code adds is held back too.

The names: `user`, `organization`, `enduser`, `user_id`, `user_email`, `user_name`, `user_uuid`, `user_account_uuid`, `user_account_id`, `organization_id`, `organization_uuid`, `organization_name`, `enduser_id`. Claude Code's `user_prompt` and `user_prompt_length` are a prompt and its length, and pass.

`on` and `start` also write `OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false`, Claude Code's own switch for the two account ids; a value of it you set yourself is left, and they say so.

The collector adds counters of one resource and scope that only identity kept apart together, and forwarding does the same. So **All tokens** and **Tokens by type** jump once in any range that holds the minute identity is first held back. It happens on each start that changes `--identity` while sessions are at work; a start that does not change it adds nothing.

`start --identity keep` keeps identity in the stores (several machines sharing one stack, say), until `start --identity drop`; by hand, `SKYGGN_GRAFANA_IDENTITY=keep`. A remote never gets it: forwarding holds identity back again, whatever `--identity` says. What the stores took before stays until it ages out (7 days, or what `--keep` said) or `reset --yes` deletes the stack's data (under Docker, `down -v`).

Exemplars and span links carry attributes the collector cannot clean, so while identity is held back a span with a link is not stored, and Prometheus keeps no exemplar. skyggn sends neither.

### While sending fails

When the stack is down, or a send fails for any reason but a redirect (which stops the sending until the mod is loaded again), skyggn's records wait in order and go oldest first once a send works again. About 2,000 wait; past that the oldest are dropped and counted. A toast says `skyggn: sending fails`, and the foot reads `sending ✕` meanwhile.

What waits is kept in the mod's memory, so a reload loses it. Claude Code's export drops what it cannot send, and Prometheus refuses samples half an hour to an hour old. Loki refuses, silently, a record more than 24 hours behind the newest of its stream.

## Forwarding to a remote

### Alloy, and a copy to a remote

The collector is the stack's OTLP door: the plain OpenTelemetry Collector unless you ask for Grafana Alloy. To forward a copy to a remote, put its token in its file first, then name the address and your id:

```bash
node scripts/grafana.mjs start --alloy
node scripts/grafana.mjs token
node scripts/grafana.mjs start --to https://otlp-gateway-<region>.grafana.net/otlp --user <id>
```

The plain collector stays the default. Alloy is Grafana's own collector: a 181 MB download, and about twice the plain collector's memory. Both hold identity back, and the stores get the same through either; only Alloy forwards. `--alloy` checks Alloy against its release's published sum, and `--plain` goes back.

Alloy's usage report to Grafana Labs is off (`--disable-reporting`), and it takes OTLP on `127.0.0.1` only. Its own UI is on `127.0.0.1:12345` (`SKYGGN_GRAFANA_ALLOY_PORT` moves it), with no login, for anyone on this machine. Under Docker it is the image `grafana/alloy:v1.22.0`.

`--to <address>` forwards a copy of the groups you pick, and nothing until you pick ([What a remote is sent](#what-a-remote-is-sent)). The address is `https`, or, natively, a loopback one for a test remote. It is remembered with your id, the groups and where the token file is, never the token. `--user <id>` is needed once; your id is not a secret.

The token file is `~/.config/skyggn/remote.token`, or the one `--token-file` names. Alloy reads it itself, so the token is in no argument, no variable, no config and no printed line. Under Docker a file renamed over it, as editors do, waits for the next `start`.

`start` refuses a token on the command line (such as `--token`, or an address holding a name and password), a `--user` that looks like a token, and a token file that is not a plain file of yours that no one else can read. No refusal repeats the address, your id or a word that looks like a token.

It asks first: the first time, and whenever the address or your id changes, `start` shows where the copy goes and asks which groups to send. Unattended, it saves nothing. `start --local` stops forwarding and keeps Alloy.

Each remote has a queue of its own on disk. While the remote is away, its copy waits there and goes once the remote is back, never to another remote; the stores never wait for it. The queue holds up to 32 MiB of OTLP per signal. `reset --yes` deletes the queues; under Docker, `down -v` with both compose files does.

**The token.** `node scripts/grafana.mjs token` asks for it with nothing shown and writes the token file, readable by you alone; it never prints it. Paste the token alone at its prompt. What comes with it in a moment (200 ms) after the Enter is refused, with nothing written; a line that comes later goes to the shell. `token --stdin` takes it from a pipe, and `token --remove` deletes it.

**On Windows**, clone skyggn and run every command of the stack in the Linux side ([the runbook](runbook.md#1-before-you-start)), and keep the clone and the token file in your home there, not on a Windows drive.

**This machine's label.** `node scripts/grafana.mjs label <name>` (or `--label <name>` on `start`) names this machine at the remote; `label --none` takes it off. Everyone who reads the remote sees it: pick a name that says nothing about you, one for each machine. It is never guessed. It goes as `service.instance.id` to the remote alone, never to the local stores: `instance="desk"` in a metrics query, `service_instance_id="desk"` in Loki and `resource.service.instance.id = "desk"` in Tempo.

What is lost: what Alloy forwards, and what waited, when the remote answers 400, 401, 403, 404 or 413 (a wrong or expired token among them); the newest while the queue is full; the order, after an outage; and records the remote refuses as too old, such as metric samples some hours old. `status` counts what was refused and dropped.

For Grafana Cloud, the address, the id and the token come from [the runbook's step 1](runbook.md#6-a-remote-grafana-cloud). Two checks of CI run the stack's own programs end to end on stacks of their own, the second with Alloy forwarding and with Alloy alone ([The stages](development.md#the-stages)).

### Alloy alone

On Linux x86_64 (Ubuntu, and Windows in its Linux side), `start --stores off` runs Grafana Alloy alone: it sends what you share to the remote, which keeps the history, and no Prometheus, Loki, Tempo or Grafana runs here; only what waits to go is kept. It is one program, Alloy, about 181 MB downloaded once, remembered until `start --stores on`. On macOS the stack runs under Docker and forwards a copy instead.

```bash
node scripts/grafana.mjs token
node scripts/grafana.mjs start --stores off --to https://otlp-gateway-<region>.grafana.net/otlp --user <id> --label <name>
```

`setup` offers the same as `alone` at its second step while the stack is down, never as the default, and `setup --yes` never picks it. `start` asks which groups to send: a blank answer starts nothing and saves nothing.

It runs what `--to` runs, with the stores' part cut out: identity held back, the groups, the label, the token file and the queue. Its profiling pages are off, and so is its support bundle, which would gather what Alloy's own page on `127.0.0.1` shows: the remote, your id and the label, never the token. The machine's figures are read, and the card's poller runs, only while the group `machine` is shared.

No `grafanaUrl` is written, and the local one `start` wrote is taken out: for a link to each session, set `grafanaUrl` in `/config` to your Grafana Cloud's address. Commands that need the stores refuse, saying why. `status` shows one row, `alloy alone`. Nothing starts it again after a reboot ([Known limits](#known-limits)): run `start`.

### The dashboards in Grafana Cloud

The four dashboards work in a Grafana Cloud stack too, from the same files: no panel names a store of its own, each asks the stores picked in its **Metrics**, **Logs** and **Traces** menus. They go there pushed by `cloud push` with gcx, Grafana's command line tool, or imported by hand, and need Grafana 13 or newer ([Grafana 12.x or older](#grafana-12x-or-older)). Run it all in a terminal on Ubuntu, or on Windows in the Linux side.

They go to each Cloud stack once, from any one machine with a clone, and again after each update of skyggn: a machine that only sends needs no gcx.

#### Pushed with gcx

Once, on the machine you push from, sign gcx in to your stack with a service account's token, not the access policy token a machine sends with:

1. Install gcx 1.9.1 with Grafana's script, fetched from gcx's main branch; the script [checks the download's SHA-256](https://github.com/grafana/gcx/blob/main/scripts/install.sh) and installs gcx to `~/.local/bin`. It is yours to run:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/grafana/gcx/main/scripts/install.sh | GCX_VERSION=1.9.1 sh
   ```

   Where your shell then finds no `gcx`, add `~/.local/bin` to your PATH.

   In your stack's Grafana, make a service account with the role Editor, and a token for it. A push needs Editor, and the stack's check of the files (gcx's validate) can pass with a Viewer's token too, so a check with no errors does not show that the push will be allowed.
2. `gcx config path` names gcx's config file. Write it from this template, `<context>` a name of your own for the stack:

   ```yaml
   version: 1
   stacks:
     <context>:
       grafana:
         server: <your stack's address>
         token: <paste the token here>
   contexts:
     <context>:
       stack: <context>
   current-context: <context>
   credentials:
     keychain: "off"
   diagnostics:
     telemetry: disabled
   ```

   The token is in that file alone: never in a variable such as `GRAFANA_TOKEN`, an argument, or a chat. `telemetry: disabled` keeps gcx from sending usage reports, and `GCX_NO_UPDATE_NOTIFIER=1` before each gcx command keeps it from asking GitHub for a newer gcx.
3. `GCX_NO_UPDATE_NOTIFIER=1 gcx config check` checks the file. Where it says the configuration is invalid, `missing stacks.<context>.grafana.org-id or stacks.<context>.grafana.stack-id`, and the address is right, set `stack-id:` under `grafana:` to your stack's id.

   Where gcx cannot parse its file, its error can show the lines around the fault, the token's line among them when it is near: keep what gcx run by hand prints off a shared screen and out of a chat.

Then push, in your own terminal, not through an agent:

```bash
node scripts/grafana.mjs cloud push
```

With no name it takes the one context with a stack, never gcx's current one; where gcx has several, it names them and stops, and `node scripts/grafana.mjs cloud push <context>` names one. It names the stack at its address and asks its Grafana's version: below 13 it stops ([Grafana 12.x or older](#grafana-12x-or-older)), and where the stack does not say it, a line says so and the push goes on.

The first time on this machine for a context, it lists the stack's Prometheus, Loki and Tempo by name and uid for the **Metrics**, **Logs** and **Traces** menus, asks which where there are several (Enter takes the stack's own, listed first), and asks `keep these for context <context> in <file>? [y/N]`: a no keeps nothing and pushes nothing. Later, it checks that the stack still lists each kept uid; `node scripts/grafana.mjs cloud learn <context>` picks again.

It writes the Folder and the four dashboards into `~/.cache/skyggn/push/<context>/`, a folder of yours alone, never a link, and has the stack check the five files.

Then it shows what goes where and asks `replace the folder skyggn and its 4 dashboards in <context>, edits made there included? [y/N]`: only `y` or `yes` pushes, and anything else, Enter too, pushes nothing. It pushes the five files as checked: where the folder changed before the push starts, it pushes nothing. A push ends `pushed 5 of 5 to <context>: one push serves every machine that sends to it`, then the overview's address.

It refuses without a terminal and takes no flag, so neither a pipe nor a flag such as `--yes` can answer for you: run it yourself. In `cloud push`, a line typed before a question shows is dropped, so a `y` typed ahead never answers it. A Ctrl-C, or the terminal closing, stops it and gcx with it. gcx has 60 s for each answer, in `cloud push` and in `cloud learn` (`SKYGGN_GRAFANA_GCX_SECONDS`, a whole number from 1 to 3600, gives another wait).

It gives gcx no more of your shell than `PATH`, `HOME` and `XDG_CONFIG_HOME`, and runs it in an empty folder of its own, so neither gcx's variables in your shell nor a `.gcx.yaml` reach it. It never shows gcx's own output: where a step fails, one line says what is true then, such as `nothing pushed`, and most such lines name the gcx command that says why, for you to run in your own terminal, not through an agent, as step 3 says.

**By hand.** `cloud learn` and `cloud files` take the push's first steps and leave gcx's to you:

1. `node scripts/grafana.mjs cloud learn <context>`, in your own terminal, not through an agent: its output names the stack. It picks the data sources as a first push does, and a yes keeps the three uids in a file readable by you alone, the one `cloud push` keeps.
2. Each time, after an update of skyggn too, `node scripts/grafana.mjs cloud files <context>` copies the four dashboards into `~/.cache/skyggn/push/<context>/`, readable by you alone, each menu set to the data source `cloud learn` kept, and prints the gcx line that pushes them. It never runs gcx and prints no name or uid.

`cloud push`, `cloud learn` and `cloud files` refuse while any of these is set and not empty in your shell, naming each:

<!-- doc-tables:gcx-variables -->

- `GCX_CONFIG` and `GCX_CONTEXT`
- gcx's runtime overrides: `GRAFANA_SERVER`, `GRAFANA_TOKEN`, `GRAFANA_USER`, `GRAFANA_PASSWORD`, `GRAFANA_ORG_ID`, `GRAFANA_STACK_ID`, `GRAFANA_PROXY_ENDPOINT`, `GRAFANA_TLS_CERT_FILE`, `GRAFANA_TLS_KEY_FILE`, `GRAFANA_TLS_CA_FILE`, `GRAFANA_CLOUD_TOKEN`, `GRAFANA_CLOUD_API_URL`, `GRAFANA_CLOUD_OAUTH_URL` and `GRAFANA_CLOUD_STACK`

<!-- /doc-tables:gcx-variables -->

A `GRAFANA_SERVER` with a `GRAFANA_TOKEN`, or a `.gcx.yaml` holding a token in the folder gcx runs from, can send gcx's requests to that server with that token. So run the lines below in the shell where `cloud files` just ran, from a folder with no `.gcx.yaml`.

3. Validate: `GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources validate -p <the folder cloud files named>` says `No errors found.`
4. Push, with the line `cloud files` printed:

   ```bash
   GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources push -p ~/.cache/skyggn/push/<context> --omit-manager-fields
   ```

   gcx counts what it pushed, `5 resources pushed, 0 errors`; add `-v` to name each that failed.

The dashboards keep their uids, in the folder `skyggn`. A push replaces an edit made in the cloud, which `cloud push` asks about first and gcx alone does not: the files in this repo are the source. Neither asks gcx to delete anything. `--omit-manager-fields`, which `cloud push` always gives, keeps your home folder's path out of the pushed dashboards.

- **A push gcx stops part way:** `cloud push` says how many of the five went, where gcx counted them. An Editor's push over a copy imported at the top of the list, with one of the four uids, can fail with `err="403 : "`. Step 4's push line, with `-v`, pushes the five again and names each refused one: delete that copy in your stack and push again.
- **Fewer than five, and no error:** gcx left the others as they were there: its push may leave out a resource another tool manages.

#### Imported by hand

1. In your stack's Grafana: **Dashboards**, **New**, **Import**, **Upload dashboard JSON file**: `grafana/dashboards/start.json`, then `overview.json`, `session.json` and `usage.json`.
2. Pick a folder to keep the four together.
3. It asks one data source for each label the file's queries carry, each marked `Please select a data source` until picked. `session.json` asks three: under **Metrics** pick your stack's Prometheus, under **Logs** its Loki, under **Traces** its Tempo. `overview.json` and `usage.json` ask two, **Metrics** and **Logs**. `start.json` asks none. The overview's and usage's **Traces** menu opens on the first Tempo, and their links carry it into the session dashboard: with several Tempos, pick that first one for `session.json` too.
4. Keep each dashboard's uid (`skyggn-start`, `skyggn-overview`, `skyggn-session`, `skyggn-usage`): the links between them use it.
5. **Import**. Where a dashboard with that uid is there already, the page says `Dashboard named '…' in folder '…' has the same UID`, and **Import (Overwrite)** writes the file over it: keep a copy of an edit made in the cloud first.

#### Grafana 12.x or older

The files are Grafana 13's dashboard form, which Grafana 12 and older do not take. The local stack runs Grafana 13.3.1: open a dashboard there, **Export**, **Export as code**, under **Advanced options** **Model: Classic**, and **Share dashboard with another instance**; then import that file as above.

#### What a stack in the cloud shows

- **One label for each machine.** Each machine that sends needs its own label (`label <name>`, or `start --label <name>`): **Machine** lists them, and a pick shows that machine alone. Two machines with one label read as one, and so do two with none.
- **The machine's own figures** at All draw a line for each label, and machines with no label share one. A machine that sends none shows `No machine figures` and `No GPU figures`.
- **Names stay here.** No group carries what was written, so at a remote an agent, a workflow run and a task show by the first eight characters of their id, the session's **Project** reads `No project`, the **Session** menu lists each session by the start of its id, and no failure reason or report (`on --reports`) arrives.
- **Token figures** can come out short for a session that started inside the range, since Grafana Cloud writes none of the zero a local Prometheus writes for a new series; the cost counts every request.
- **The Changes marks** stay in the Grafana they were added in.
- **Do not deduplicate.** A log line's text is only its event's name, so hiding a line equal to the one before hides records. Leave **Deduplication** at **None** in Explore and in log panels.

**Links to traces.** A link from a log line to its trace, and from a span to its logs, is a setting of the data sources, which a push or an import does not carry. Look first: in Explore on your Logs data source, open an `api_request` line; if its `trace_id` opens the trace, there is nothing to set. Otherwise set them as `grafana/conf/provisioning/datasources/datasources.yaml` does:

1. On your Logs data source, under **Derived fields**, add one: name `TraceID`, type **Label**, label `trace_id`, an internal link to your Traces data source, query `${__value.raw}`.
2. On your Traces data source, under **Trace to logs**: your Logs data source, span start time shift `-5m` and end time shift `5m`, **Filter by trace ID** on, and the custom query `{service_name="${__span.tags["service.name"]}"} | trace_id="${__span.traceId}"`.

### What a remote is sent

A remote is sent the groups you pick, and nothing until you pick. [What leaves this machine](what-leaves.md) lists each group with its records, its keys and the panels that need it: `usage`, `sessions`, `requests`, `agents`, `tools`, `prompts`, `productivity`, `detail`, `machine`, `names`.

```bash
node scripts/grafana.mjs share                          # the list, what goes and what does not
node scripts/grafana.mjs share usage,sessions,requests  # sets it; the collector alone restarts
node scripts/grafana.mjs share none                     # sends nothing, keeps the remote
```

At the first `start --to`, a blank answer keeps the remote with no groups, and Ctrl-C saves nothing. Nothing unattended widens what goes or to whom. `usage` and `productivity` need `sessions`, and a name that is no group is refused with the ten names. The rest of the command's rules are in its help and in `docs/agents/collector.md`.

The identity keys the collector holds back ([Who you are stays out](#who-you-are-stays-out), within its [Known limits](#known-limits)) never go, in any group, nor what was written: prompt text, project names, commands and tool details. Without `prompts` no span goes; without `names` an MCP tool's name goes as `mcp`. Exemplars and span links go to no remote.

Each resource sent carries `skyggn.share`, the groups it holds, which the overview's **Groups sent** reads; each panel's (i) names the groups it needs. Claude Code's records go to a remote as `claude-code`; a name outside Claude Code's family goes to no remote (the stores keep it as sent), and a renamed record or key is not forwarded until the contract lists it: `status` names a renamed record, not a renamed key.

## More

### Changing a dashboard

The dashboards are written in Go with Grafana's Foundation SDK, in `internal/dashboards`, and the JSON is generated: change the Go, then run `go generate ./...` and `go test ./...` with Go 1.26 ([What it needs](development.md#what-it-needs)). A stack that is up takes the new files within 10 s; a Grafana Cloud stack at the next `cloud push` or import. The steps are in [Working on the dashboards' Go](dashboards.md).

### Sending the same shape from another tool

Another tool can send the same shape, so that its sessions, agents and workflows show beside skyggn's. A sender POSTs OTLP/HTTP (JSON or protobuf) to `http://127.0.0.1:4318/v1/logs` and `/v1/metrics`, under the resource `service.name` = `skyggn`, one log record per change of a session, agent, workflow or task, its body `skyggn.<kind>`, with these attributes (the contract's `logs skyggn …` records give their types and meanings):

- on every record: `event.name` (`session`, `agent`, `workflow` or `task`), `session.id`, `session.started_at` (ms), `project`, `session.pick` (`YYYY-MM-DD HH:MM <project> | <session id>`);
- `agent`: `agent_id`, `state` (`running`, `quiet`, `waiting`, `stopping`, `done`, `failed`, `stopped`), `agent.name`, `started_at`, `ended_at`, `duration_ms`, `tokens`, `steps`, `tool_calls`, `model`, `agent_type`, `workflow.run_id` and `workflow.name`, `why` and `found`;
- `workflow`: `workflow.run_id`, `workflow.name`, `state`, `agents`, `agents_ended`, `agents_failed`, `tokens`, `started_at`, `ended_at`, `duration_ms`;
- `task`: `task_id`, `task.name`, `task_kind`, `state`, `started_at`, `ended_at`, `duration_ms`;
- once a minute while a session is at work, the gauge `skyggn.session.info` (value 1) with `session.id`, `session.pick`, `project` and `session.started_at`, which the session menu lists.

The panels read the newest record of each id, so a sender sends the whole state again at each change. Cost, **All tokens**, **Requests**, **Tool results**, **Tools** and **Asked you** come from Claude Code's own export, so for another tool they stay empty. No command checks a sender's keys against the contract.

### What it costs

The native stack: about 768 MB to download once, kept with what it unpacks in `~/.cache/skyggn/grafana` (about 3 GB in all; nothing removes the cache, not even `reset`); about 0.85 GB of memory while the stack is up; data in `~/.local/share/skyggn/grafana`, about 10 MB for a busy hour.

With the stack down, sessions are not slower; leaving one takes about two seconds longer only where a stopped stack's port hangs instead of refusing.

### status

`node scripts/grafana.mjs status` says what runs and how long it keeps data, which switches are on, when records last arrived, and where forwarding goes. It also names what the stores held over the last day that the contract does not list. `status --json` prints the same for a script, and opens no token file. `node scripts/grafana.mjs doctor` reads it and says what to fix ([the runbook](runbook.md#8-troubleshooting)).

### reset, ports and logs

`node scripts/grafana.mjs reset` says what it would delete; `reset --yes` stops the stack and deletes only what the stack made. `up` and `reset` refuse a folder that holds other things and was never the stack's. `down`, `status` and `reset` know each service by the program it runs, so a process that only took over an old pid is left alone.

Ports start at 3000 for Grafana and 4318 for OTLP; `SKYGGN_GRAFANA_OFFSET` moves them all, and each has its own variable. Each service's log is in `run/` in the data folder. Tempo's log shows a warning and an error reading `no jobs found` about every 30 seconds while it has no work: they are not a fault.

### Beside Grafana's own Claude Code tools

Two of Grafana's own tools work with Claude Code:

- **Grafana Cloud's Claude Code integration**: [four dashboards in a Grafana Cloud stack over Claude Code's own metrics and logs](https://grafana.com/docs/grafana-cloud/observe-and-act/monitor-infrastructure/integrations/integration-reference/integration-claude-code/), set up with `OTEL_EXPORTER_OTLP_ENDPOINT` and the other `OTEL_EXPORTER_OTLP_*` keys, in a shell profile, in `~/.claude/settings.json`, or in Claude Code's managed settings.
- **agento11y**, Grafana Labs' [command line tool for coding agents](https://grafana.com/docs/grafana-cloud/observe-and-act/agent-observability/get-started/instrument-coding-agents/), sends their sessions to Agent Observability in Grafana Cloud, or, in its local mode (**Local only**), keeps them on the machine in its local app, which needs no Grafana Cloud credentials.

Beside skyggn's stack:

- **One address.** Claude Code's export goes to the one address its `OTEL_EXPORTER_OTLP_ENDPOINT` names (or, for a signal, that signal's own endpoint key), so the integration's address and the one `on` writes take each other's place: `on` names another address and changes nothing, and `on --force` replaces it. To keep both, keep skyggn's local address and forward a copy to the Grafana Cloud stack with `start --to` ([Forwarding to a remote](#forwarding-to-a-remote)).
- **Its token.** The integration's setup [also writes `OTEL_EXPORTER_OTLP_HEADERS`](https://grafana.com/docs/grafana-cloud/observe-and-act/monitor-infrastructure/integrations/integration-reference/integration-claude-code/), an `Authorization` header with its token, which `on` neither writes nor removes: take it out of the settings before `on --force`, or the export carries it to the local stack; `start --to` sends the copy with skyggn's own token file. Where the integration's setup put it in the shell profile instead, as an `export` line, take that line out too, for the same reason, and start Claude Code from a new terminal, as a shell already open still holds the key.
- **A managed key.** A key in Claude Code's managed settings [wins over what `on` writes](https://code.claude.com/docs/en/monitoring-usage#how-managed-settings-lock-the-otlp-destination), and, for a managed `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_PROTOCOL` or credential key (`OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_CLIENT_KEY`, `OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`, or one signal's own), Claude Code removes the developer-set keys that conflict with it at startup. `on` and `start` say so in a line, naming the managed settings file and each `OTEL_` key it sets, and so does `node scripts/grafana.mjs doctor`.

### Known limits

What the stack cannot tell or do. The mod's own are in [the guide](guide.md#known-limits), and what is still to try is in [Still to do](still-to-do.md).

- **The stores have no login.** Prometheus, Loki, Tempo, the collector's doors and Alloy's page listen on `127.0.0.1` with none, so any program on this machine, and anyone with an account on it, can read and write them. A web page open in a browser here is such a program, and none of them checks the host name it is asked under, so a page can reach them by DNS rebinding. `stop` closes all of it ([SECURITY.md](../SECURITY.md) lists each port).
- **Live views.** Loki refuses every live tail (`max_concurrent_tail_requests: 0`, `grafana/conf/loki.yaml`), on its port and through Grafana's data source proxy. Explore's **Live** button does not stream on this stack: its road, through Grafana Live, answers `streaming is not supported`. Prometheus gives a web page no `Access-Control-Allow-Origin`; Grafana sends a host name other than its own to its own address.
- **The images are pinned by tag:** under Docker each of the six images is named by its tag, and a tag can be moved to other bytes; the native archives are pinned by their sha256.
- **After a reboot** the Docker stack comes back, except on Windows when Docker starts before the Linux side does: its containers then stay stopped. The native stack and Alloy alone do not come back, and neither do they once Windows stops its Linux side. `node scripts/grafana.mjs start` brings each back. While Alloy alone is down what Claude Code sends is lost. Grafana's alerting is off, so only skyggn's own toast says that sending stopped.
- **Proxy and certificate settings:** `cloud push` and `cloud learn` run gcx with only `PATH`, `HOME` and `XDG_CONFIG_HOME` from your shell, so a proxy or certificate setting of your shell, such as `HTTPS_PROXY` or `SSL_CERT_FILE`, does not reach gcx through the cloud commands. The gcx lines you run yourself have your shell's whole environment.
- **Sent twice, rarely:** a reload while a send is under way loses the answer, so that batch goes again.
- **Counters added together:** the stack adds up counters that only identity kept apart within one resource and scope alone. Two processes of one session whose resources differ only by identity would hand a store or a remote points alike, and it keeps one.
- **Two runs of `on` or `off` at the same moment** can lose one half: nothing locks the settings file.
- **Who you are:** the door reads each attribute's own key, not keys inside a value that is itself a list. A remote such as Grafana Cloud learns the Grafana Cloud account and the network address of whoever forwards to it, whatever the groups.
- **A crowded session:** past about 20 agents the names beside **Agents over time** overlap, and the tables read at most the newest 5,000 records in range.
- **Late traces:** a span that arrives late can take minutes to be found by search, though by its id at once.
- **No swap:** on a machine with no swap, **Memory**'s swap line is empty.
- **Configs changed** since the stack started are applied by `up` and `start` alone.
