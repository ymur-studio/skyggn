# Security

skyggn is a Claude Code mod and an optional Grafana stack that runs on your own machine. This repository is published in snapshots: a fix lands in the next one, and only the newest is looked after.

## Reporting a vulnerability

Report it privately, through GitHub's private vulnerability reporting: the **Report a vulnerability** button on the repository's **Security** tab. Please do not open an issue for it.

## Listeners

The mod listens on nothing. The stack listens on `127.0.0.1` alone, natively and under Docker, where each port below is published on `127.0.0.1` only. `SKYGGN_GRAFANA_OFFSET` moves every port, and each has its own variable ([the stack's page](docs/grafana.md)). Nothing here has a login, so any program on this machine can reach every port while the stack is up.

| Port | What | What guards it |
|---|---|---|
| 3000 | Grafana | `127.0.0.1` alone. No login: a visitor is an Editor, who can add no data source or user (an Admin with `SKYGGN_GRAFANA_ANONYMOUS_ROLE=Admin`), and no one can install a plugin. It answers only to the address the command prints, and redirects any other host name (`enforce_domain`, `grafana/conf/grafana.ini`). |
| 4317, 4318 | the collector's OTLP doors (gRPC, HTTP): OpenTelemetry's collector, or Alloy in its place | `127.0.0.1` alone. It takes records from any program here, and holds identity back before any store, unless `start --identity keep` or `up --identity keep` was given ([Who you are stays out](docs/grafana.md#who-you-are-stays-out)). |
| 9090 | Prometheus | `127.0.0.1` alone. Its allowed web origin (the `web.cors.origin` flag) is a value no browser sends, so a web page's request gets no `Access-Control-Allow-Origin`. |
| 3100 | Loki | `127.0.0.1` alone. `max_concurrent_tail_requests` is 0, so every live tail is refused before a record is read (`grafana/conf/loki.yaml`). |
| 3200 | Tempo | `127.0.0.1` alone. |
| 12345 | Alloy's own page, while Alloy is the collector | `127.0.0.1` alone. |
| 9096, 9097, 4417, 7946 | natively only: Loki's gRPC, Tempo's gRPC, its OTLP door from the collector, and its memberlist | `127.0.0.1` alone; under Docker they stay inside Docker's network. |

A web page open on this machine is such a program. Prometheus, Loki, Tempo, the collector and Alloy's page do not check the host name they are asked under, so a page can reach them by DNS rebinding where the browser does not ask first. `node scripts/grafana.mjs stop` closes every port. [Known limits](docs/grafana.md#known-limits) says what is left.

## Outbound connections

- **The mod** sends to the one address `otlpEndpoint` names, empty until you set it, and calls no other host itself ([What it can reach, and how to check](README.md#what-it-can-reach-and-how-to-check)). A redirect that address answers with is not followed, and stops the mod's sending (seen on Claude Code 2.1.335); Claude Code 2.1.318 follows one whatever the mod asks, so there its records go where the redirect points ([Known limits](docs/guide.md#known-limits)). A name and password written into `otlpEndpoint` or `grafanaUrl` are kept as plain text in Claude Code's settings file, `~/.claude/settings.json`, under `pluginConfigs.skyggn.options`, where `/config` writes them, and in any copy of that file, such as the one setup or `start` keeps beside it before its first write. For a remote that needs a token, send to the stack and forward with `start --to`, which reads the token from a file of its own that `node scripts/grafana.mjs token` writes.
- **The stack's command** downloads its programs once, each archive checked against its sha256 before it is unpacked; under Docker, Docker pulls the images, each pinned by its tag, and a tag can move.
- **Forwarding**, only with `start --to`, sends the groups you pick to that remote, with the token read from its file ([What leaves this machine](docs/what-leaves.md)).
- **gcx**, only with `cloud learn <context>`, asks the Grafana Cloud stack of that context for its data sources, with gcx's telemetry and update check turned off; `cloud files` writes files and prints the gcx line that pushes them, and runs nothing. doctor runs gcx only for its version and, on Linux where gcx's config file is there, `config path` and `config view`, with the same two turned off.
- **Grafana** sends no usage report, checks for no update of itself or its plugins, fetches no news feed, no Gravatar picture, no plugin and no plugin's signing key, publishes no snapshot outside this machine (none goes to snapshots.raintank.io), offers no migration to Grafana Cloud, and sends no alert: `grafana/conf/grafana.ini` turns each off. Three of its roads are not turned off there (from Grafana 13.3.1's `defaults.ini` and Grafana's docs, not seen on a running Grafana): a geomap panel's base map, which the browser fetches from CARTO unless the panel names another (none of skyggn's dashboards holds a geomap panel); the import of a dashboard from grafana.com by its id, which an Editor can start; and Git Sync (`[provisioning]`), on by default.
- **Loki, Tempo and Alloy** send no usage report: it is turned off in `grafana/conf/loki.yaml` and `grafana/conf/tempo.yaml`, and by Alloy's `--disable-reporting`.
