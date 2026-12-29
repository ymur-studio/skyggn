# Security

skyggn is a Claude Code mod and an optional Grafana stack that runs on your own machine. Only the newest release is looked after, and a fix lands in the next one.

## Reporting a vulnerability

Report it privately, through GitHub's private vulnerability reporting: the **Report a vulnerability** button on the repository's **Security** tab. Please do not open an issue for it.

## Listeners

The mod listens on nothing. Where you pick a backdrop, its moving layer (`mod/hooks/shade/`) is run by Claude Code on the graphics card. The stack listens on `127.0.0.1` alone, natively and under Docker; under a Docker Engine older than 28.0.0, a machine on the same local network [can reach its ports all the same](https://docs.docker.com/engine/network/port-publishing/). `SKYGGN_GRAFANA_OFFSET` moves every port, and each has its own variable ([the stack's page](docs/grafana.md)). Nothing here has a login, so any program on this machine can reach every port while the stack is up.

| Port | What | What guards it |
|---|---|---|
| 3000 | Grafana | `127.0.0.1` alone. No login: a visitor is an Editor, who can add no data source or user (an Admin with `SKYGGN_GRAFANA_ANONYMOUS_ROLE=Admin`), and no one can install a plugin. It answers only to the address the command prints, and redirects any other host name (`enforce_domain`, `grafana/conf/grafana.ini`). |
| 4317, 4318 | the collector's OTLP doors (gRPC, HTTP): OpenTelemetry's collector, or Alloy in its place | `127.0.0.1` alone. It takes records from any program here, and holds identity back before any store, unless `start --identity keep` or `up --identity keep` was given ([Who you are stays out](docs/grafana.md#who-you-are-stays-out)). |
| 9090 | Prometheus | `127.0.0.1` alone. Its allowed web origin (the `web.cors.origin` flag) is a value no browser sends, so a web page's request gets no `Access-Control-Allow-Origin`. |
| 3100 | Loki | `127.0.0.1` alone. `max_concurrent_tail_requests` is 0, so every live tail is refused before a record is read (`grafana/conf/loki.yaml`). |
| 3200 | Tempo | `127.0.0.1` alone. |
| 12345 | Alloy's own page, while Alloy is the collector | `127.0.0.1` alone. |
| 9096, 9097, 4417, 7946 | natively only: Loki's gRPC, Tempo's gRPC, its OTLP door from the collector, and its memberlist | `127.0.0.1` alone; under Docker they stay inside Docker's network. |

A web page open on this machine is such a program. Prometheus, Loki, Tempo, the collector and Alloy's page do not check the host name they are asked under, so a page can reach them by DNS rebinding where the browser does not ask first. `node scripts/grafana.mjs stop` closes every port, and the stack's [Known limits](docs/grafana.md#known-limits) say what is left.

With Alloy alone (`start --stores off`), Alloy is all that listens: three sockets, the two OTLP doors and its own page, all on `127.0.0.1`. It starts with its profiling pages and its support bundle off (Alloy's `server.http.enable-pprof` set to false, and `server.http.disable-support-bundle`), since the bundle would gather what Alloy's own page shows: the remote, your id and the label, never the token.

## Outbound connections

- **The mod** sends only to the one address `otlpEndpoint` names, empty until you set it, and only where that address is on this machine (`127.0.0.1`, `localhost` or `[::1]`); it calls no other host itself ([What it can reach, and how to check](README.md#what-it-can-reach-and-how-to-check)):
  - The mod sends nothing while a web proxy could carry its records: one is set for Claude Code (`HTTP_PROXY`, `HTTPS_PROXY` or `ALL_PROXY`), and `NO_PROXY` does not name this machine. It asks Claude Code for those four variables before it sends its records, each in capitals and in small letters, and keeps, shows and sends no value of them. It does not see a proxy set in the system's own settings, by an auto-config file or by a launch flag. By Claude Code's own description of that call, most values that the settings set are left out in a background session whose folder is not trusted yet, so there the mod may not be told of a proxy they set, and may send ([Known limits](docs/guide.md#known-limits)).
  - A redirect that address answers with is not followed, and stops the mod's sending until the mod is loaded again. Claude Code 2.1.318 follows one whatever the mod asks, so there its records go where the redirect points ([Known limits](docs/guide.md#known-limits)).
  - A name and password written into `otlpEndpoint` or `grafanaUrl` are kept as plain text in Claude Code's settings file, `~/.claude/settings.json`, and in any copy of it, such as the one setup or `start` keeps beside it before its first write.
  - For a remote, send to the stack and forward with `start --to`, which reads the remote's token from a file of its own that `node scripts/grafana.mjs token` writes.
- **Claude Code's own export**, which `on`, or `start` with your yes, turns on, goes to the stack at `127.0.0.1` unless a key of Claude Code's own names another address. A signal's own key, such as `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`, wins over the general one ([One address](docs/grafana.md#beside-grafanas-own-claude-code-tools)): that signal goes where the key says, past the stack, with who you are on it. `status` and doctor name each such key in the settings file while the settings turn that signal's exporter on, and so do `on` and `start` when they write the export's keys.
- **An install by name:** Claude Code clones this repository from GitHub as the marketplace, and at the install and at each update copies its `mod` folder alone. It fetches nothing from npm: [Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs), and `mod` holds neither.
- **The stack's command** downloads its programs once, and after an update those that are new, each archive checked against its sha256 before it is unpacked. Under Docker, Docker pulls the images, each pinned by its tag, and a tag can move. Its other questions go to Docker's daemon, this machine's unless `DOCKER_HOST` or the Docker context points elsewhere: what runs, from which folder, and which volumes are its own.
- **Forwarding**, only with `start --to`, sends the groups you pick to that remote ([What leaves this machine](docs/what-leaves.md)). Nothing unattended widens what goes or to whom. With Alloy alone no store runs here: what Alloy takes goes to the remote, waiting in its queue on disk until the remote takes it, or nowhere. Identity and the groups you did not pick never reach it, and the token is on none of Alloy's own pages.
- **gcx**, only with `cloud learn <context>` or `cloud push [<context>]`, and in doctor, runs with its telemetry and update check turned off:
  - `cloud push` reads gcx's contexts, asks the Grafana Cloud stack of the one it takes for its health and its data sources, and has that stack check the files. Only after a typed yes does it push the Folder `skyggn` and the four dashboards to it, each over the one with the same uid; it deletes nothing.
  - `cloud push` refuses without a terminal and takes no flag, so neither a pipe nor a flag such as `--yes` can answer for you, and a line typed before a question shows is dropped, so a `y` typed ahead never answers it.
  - Where gcx has no stack and nothing in its file, `cloud push` can start gcx's own sign-in after a typed yes: it runs `gcx config set diagnostics.telemetry disabled`, `gcx config set credentials.keychain off`, then `gcx login <context> --server <address>` with your terminal, and gcx asks for the token itself; skyggn never reads, holds or passes it. Keychain off holds for every later gcx sign-in on this machine: gcx then keeps each token in its file, mode 600, which any program you run can read.
  - Before it offers that sign-in, `cloud push` reads gcx's view of its config, with the token hidden, and gcx's list of its config files, and looks at that file and the folders above it only as a listing shows them (their kind and owner). After a stop of the sign-in or of its two keys, it lists the names in gcx's folder. It never opens one of gcx's files.
  - After the sign-in, `cloud push` reads gcx's contexts and view again, and a push that did not just sign in reads gcx's view once.
  - `cloud learn <context>` reads gcx's view of its config once, with the token hidden, and asks the Grafana Cloud stack of that context for its data sources.
  - Both run gcx with no more of your environment than `PATH`, `HOME` and `XDG_CONFIG_HOME` (the sign-in also `TERM`), in an empty folder made for the run, and show what gcx prints only during that sign-in, when gcx's file holds no token yet; every other call keeps it hidden, since gcx's own errors can show a token's line ([Pushed with gcx](docs/grafana.md#pushed-with-gcx), at gcx's errors).
  - At a stop, skyggn asks gcx to end first: SIGINT, then SIGTERM 2 s later and SIGKILL 2 s after that, or SIGKILL after 35 s for a browser sign-in or where gcx's view could not be read.
  - doctor runs gcx only for its version and, on Linux where gcx's config file is there, `config path` and `config view`.
  - `cloud files` writes files and prints the gcx line that pushes them, and runs nothing.
  - The install line for gcx in [Pushed with gcx](docs/grafana.md#pushed-with-gcx) is yours to run, not skyggn's: it runs Grafana's install script from gcx's main branch on GitHub.
- **Doctor** (`node scripts/grafana.mjs doctor`) changes none of your files, never asks a remote, and prints none of a remote's address, id, label or token:
  - It reads Claude Code's settings file for which copy of skyggn loads, its options and the export's keys; the stack's own config file; and Claude Code's managed settings only for the names of the `OTEL_` keys they set and whether they turn its telemetry off. It never opens the token file, gcx's config files or the target files `cloud push` and `cloud learn` keep, reading only what a listing shows of them, such as their mode, and gcx's settings only as `gcx config view` gives them, with the token hidden.
  - It asks Docker's daemon, as the stack's command does, and the stack on `127.0.0.1` through its own `status`, and it runs `claude --version` and gcx as the item above says. Its one write is a temporary folder for gcx's state and cache, removed when it ends.
- **Grafana** sends no usage report, checks for no update of itself or its plugins, fetches no news feed, no Gravatar picture, no plugin and no plugin's signing key, publishes no snapshot outside this machine (none goes to snapshots.raintank.io), offers no migration to Grafana Cloud, and sends no alert: `grafana/conf/grafana.ini` turns each off. Three of its roads stay on:
  - a geomap panel's base map, which the browser fetches from CARTO unless the panel names another (none of skyggn's dashboards holds a geomap panel);
  - the import of a dashboard from grafana.com by its id, which an Editor can start;
  - Git Sync (`[provisioning]`), on by default.
- **Loki, Tempo and Alloy** send no usage report: it is turned off in `grafana/conf/loki.yaml` and `grafana/conf/tempo.yaml`, and by Alloy's `--disable-reporting`.

To take everything down, from forwarding to what is left in Grafana Cloud, follow the runbook's [Taking it down](docs/runbook.md#9-taking-it-down).
