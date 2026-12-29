# The runbook

From nothing to skyggn in Claude Code, then the stack, a remote, and taking it all down. Each step says what to do and what to look for, and a command that stops says why and what to run next. The why is in [the guide](guide.md) for the mod and in [Grafana](grafana.md) for the stack.

## 1. Before you start

- **Windows:** installed by name, the mod runs in Claude Code on Windows itself (section 2). For a clone, setup and the stack, run Claude Code in a terminal in WSL, clone skyggn there, and run every command below there, as on Ubuntu. Setup writes the settings of that Claude Code, in your home in WSL; the Desktop app on Windows reads Windows' own settings, which setup does not write. Where doctor's `claude` line says `none in WSL`, install Claude Code in WSL as on Ubuntu, then run setup there.
  - Where it says `none on the PATH: the Desktop app runs its own Claude Code here`, do the same, and use Claude Code in a terminal there, not the Desktop app.
- **Ubuntu:** Claude Code. For setup, doctor and the stack, Node 22.18 or later, from nodejs.org or nvm: `node --version` tells which you have, and Ubuntu's own `nodejs` package is often older. On x86_64 and arm64 the stack needs nothing more; elsewhere it runs under Docker.
- **macOS:** Claude Code. For setup, doctor and the stack, Node 22.18 or later. On Apple silicon, Node's arm64 build (`node -p process.arch` says `arm64`) runs the stack natively, with nothing more; with its Intel build, doctor and `start` say what to run. On an Intel Mac the stack runs under Docker Desktop ([Tested builds](../README.md#tested-builds)).
- **Claude Code:** the backdrop needs 2.1.330 or later; the tested builds are in [the README](../README.md#tested-builds).

The mod itself needs no Node and no build step; Node runs setup, doctor and the stack.

## 2. Install the mod

There are two ways.

- **The mod alone, installed by name:** type `/plugin install skyggn --marketplace ymur-studio/skyggn` in Claude Code, or run `claude plugin install skyggn --marketplace ymur-studio/skyggn` in the shell. The [README's Install](../README.md#the-mod-alone) says what you see. Its id is `skyggn@skyggn`. Setup and the stack do not run from it: they need a clone.
- **The mod and the stack, from a clone:** the steps below. Where both are on, the clone loads in the installed copy's place; `enabledPlugins."skyggn@inline": false` turns the clone off.

1. Clone skyggn, say into `~/tools/skyggn`: `git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn`. On Windows, keep it in your home in WSL, not on a Windows drive.
2. From that folder, `node scripts/grafana.mjs setup`. It loads the mod, then offers the local stack (section 4), or where it runs natively Alloy alone (section 6, step 8), and a remote (section 6), and names `cloud push` for the dashboards in Grafana Cloud (section 6, step 7), which it never runs. It asks before each step that changes anything: a no skips a step, and Ctrl-C stops it, with what is done kept. Its last line says whether `/skyggn` opens the pane here, or what is missing.
   - Before it writes `CLAUDE_CODE_PLUGIN_DIRS`, naming this folder, into the `env` block of `~/.claude/settings.json`, it shows the line and asks `write it? [y/N]`, and its first write keeps a copy beside the file, `settings.json.before-skyggn-setup`.
3. Or by hand: keep a copy of the settings file, `~/.claude/settings.json`. Then add the folder's full path to its `env` block, beside any keys already there:

   ```json
   { "env": { "CLAUDE_CODE_PLUGIN_DIRS": "/home/you/tools/skyggn" } }
   ```

   Write the full path, not `~`: on macOS it starts `/Users/you`, and on Windows it is the path in WSL.

4. Or, for one terminal session alone: `claude --plugin-dir ~/tools/skyggn`.
5. Open a new thread. A thread that was open before may not know skyggn's commands.
   - In a terminal, `◈ skyggn  [ open ]` stands above the prompt from the start.
   - In a Desktop app that reads the settings setup wrote (not on Windows: section 1), `◈ skyggn` and its **open** button stand there from your first message on.
6. Type `/skyggn`: the pane opens, and its foot shows the version, `0.24.1`.

## 3. First look

1. `/skyggn-demo`: fake agents fill the row above the prompt and the pane, marked DEMO. No model is called.
2. Press the row's red or amber button, or click a row's name to open it. On a fake agent, **message** and **stop** send nothing, and the pane says so.
3. `/skyggn-demo off` ends the demo.
4. `/skyggn-walkthrough`: the tour, six stops on fake agents.
5. Open `▸ look` at the pane's foot: the colors, the open button, the pictures outside a terminal and, in the Desktop app, the backdrop. **make default** keeps the rows for new threads, and **forget default** lets them go.
6. `/skyggn help` lists the commands. `/skyggn off` hides skyggn in this thread, and `/skyggn on` brings it back.
7. Then work as you do. The row counts your agents, a failure stands as a button of its own, and **clear** forgets what has finished, with an **undo** for 30 seconds.

## 4. The local stack

Every command runs from a clone of skyggn (section 2).

1. `node scripts/grafana.mjs start`, or setup's second step. The first time, Docker pulls the stack's images, about 3.1 GB on disk (Alloy's image takes about 1.0 GB more on disk), or the native way downloads about 777 MB once. A remote (section 6) also needs Alloy: natively, Alloy is about 181 MB to download. On Linux arm64 the native way downloads about 712 MB, and Alloy downloads about 163 MB. On a Mac the native way downloads about 749 MB, and Alloy downloads about 98 MB. `start` takes a way that can run here, or says what would let one; after a reboot it brings back the stack it started, with its data.
2. It lists each key it would write into `~/.claude/settings.json`, asks `write these? [y/N]` (answer `y`), and at its first write keeps a copy beside the file, `settings.json.before-skyggn-grafana`.
3. It prints Grafana's address, `http://127.0.0.1:3000`. Open it: there is no login, and only this machine can reach it. `node scripts/grafana.mjs sample` sends a made-up session, which the dashboards show once the **Sample** menu says `shown`.
4. Open a new thread. Claude Code's own export reaches the stack only from an engine started after `start` (in the Desktop app, open the app again). In a thread that was already open, `/reload-plugins` brings skyggn's records alone.
5. Run something with an agent, then type `/skyggn-grafana`: it answers `sending to http://127.0.0.1:4318/v1/logs ✓`, then `this session:` and the link to this session's dashboard. The overview's **Sessions** table lists every session.
6. `node scripts/grafana.mjs status` says what runs, how long it keeps data, and what is on.
7. Each of these is remembered once given: `start --keep 30` keeps 30 days (7 unless set); `--machine off` stops the machine's own figures; `--gpu on` adds the graphics card's; `--identity keep` lets the stores keep who you are. `on --reports` also sends each ended agent's report. [Grafana](grafana.md) has each.

`node scripts/grafana.mjs help` lists every command and its flags.

## 5. Reading the numbers

- In the pane: [Reading the numbers](guide.md#reading-the-numbers).
- On the dashboards, **Cost at API prices** first: [The dashboards](grafana.md#the-dashboards) says what each panel reads.
- `node scripts/grafana.mjs usage` prints the last 24 hours as text, and `node scripts/grafana.mjs note "<words>"` marks the usage dashboard's charts. With Alloy alone both refuse: your Grafana Cloud's usage dashboard shows the same.

## 6. A remote: Grafana Cloud

One Grafana Cloud stack can take what several machines send, each with its own token file and `~/.config/skyggn/`: steps 1 to 6 forward a copy from the local stack, and steps 8 and 9 send with Alloy alone, which keeps no history here.

### On each machine

1. In the Cloud portal, your stack's OpenTelemetry tile gives the OTLP endpoint, `https://otlp-gateway-<region>.grafana.net/otlp`, and the instance id. Make an access policy token with `metrics:write`, `logs:write` and `traces:write`, one for each machine, so that one can be revoked alone: under the portal's **Security**, **Access Policies**, create a policy with those scopes, then **Add token** to it. Grafana shows a token once: keep it until step 2 has taken it.
2. `node scripts/grafana.mjs token`. Wait for its prompt, then paste the token alone. It is never shown, and never goes on a command line. It goes into a file readable by you alone, in `~/.config/skyggn/`: on Windows, in your home in WSL, not on a Windows drive.
3. `node scripts/grafana.mjs start --to <endpoint> --user <instance id> --label <name>`. A label is 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit. Everyone who reads the remote sees it, so pick one that says nothing about you, and give each machine its own.
4. It shows where the copy goes, then asks `send which?`. Type `usage,sessions,requests,agents,tools`. With these five, every panel of the four dashboards draws but **Memory**, **Load**, **GPU**, **GPU heat and power** and **Asked you**. `machine` adds **Memory** and **Load**, and the two GPU panels as well once `start --gpu on` is given. `prompts` adds **Asked you**. At the remote, names show as ids, and each machine's label is a pick of the **Machine** menu ([What a stack in the cloud shows](grafana.md#what-a-stack-in-the-cloud-shows)). [What leaves this machine](what-leaves.md) says what each group carries.
   - On a second machine, type the first one's list, which `node scripts/grafana.mjs share` prints there.
   - A blank answer sends nothing: `node scripts/grafana.mjs share <groups>` picks the groups later.
5. `node scripts/grafana.mjs status` now says where the copy goes, what waits, and what was sent. A `200` on its `answers` row is the remote taking the data.
6. Or let setup's third step do steps 2 to 4, in a terminal, on a stack this command started and that runs: it says where step 1's facts come from.

### Once for each Cloud stack

7. Put the four dashboards into your Grafana Cloud stack ([The dashboards in Grafana Cloud](grafana.md#the-dashboards-in-grafana-cloud)), from any one machine with a clone, and again after each update of skyggn (section 7). Pushed: make a service account with the role Editor and its token, install gcx, then run `node scripts/grafana.mjs cloud push` in your own terminal, as [Pushed with gcx](grafana.md#pushed-with-gcx) says. By hand: each file through Grafana's **Import** page ([Imported by hand](grafana.md#imported-by-hand)), or [step by step with gcx](grafana.md#step-by-step-with-gcx).
   - The first time, it asks your stack's address, `https://<stack>.grafana.net`, not shown as you type. At `start gcx's sign-in? [y/N]`, type `y`, not the token. In gcx's menus pick "Service account token", paste the token, then pick "Skip".
   - Where a data source menu has several, Enter takes your stack's own. Then type `y` at `keep these for context <context> in <file>? [y/N]`, and again at `replace the folder skyggn and its 4 dashboards in <context>, edits made there included? [y/N]`. It ends `pushed 5 of 5 to <context>: one push serves every machine that sends to it`, then the overview's address in your stack.

### Alloy alone

8. On Linux, x86_64 or arm64 (Ubuntu, and WSL on Windows), and on macOS with Apple silicon, `start --stores off` runs Grafana Alloy alone, with no Prometheus, Loki, Tempo or Grafana: the remote keeps the history, and this machine keeps none ([Alloy alone](grafana.md#alloy-alone)). The dashboards need nothing from this machine once another pushed them (step 7). Step 1 comes first, for this machine's own token.
   - By setup, while the stack is down: answer `alone` at its second step. It is never the default, and `setup --yes` never picks it.
   - By hand: step 2's `token`, then `node scripts/grafana.mjs start --stores off --to <endpoint> --user <instance id> --label <name>`. Answer `send which?` as in step 4, and `write these? [y/N]` with `y`.
   - A blank answer, or a list start refuses, starts nothing and saves nothing.
9. Open a new thread and work in it a little, then `node scripts/grafana.mjs status`: its first row is `alloy alone`, and its `answers` row reads as in step 5.
   - Nothing starts Alloy alone again after a reboot, and what Claude Code sends until then is lost; the same holds whenever Windows stops WSL. `node scripts/grafana.mjs start` brings it back.

## 7. Updating

skyggn installed by name: `claude plugin marketplace update skyggn`, then `claude plugin update skyggn@skyggn`. The first brings Claude Code's copy of the marketplace up to date; without it, the update can report the version you have as the latest. The new version loads in the next session. Each update copies the new `mod` folder alone and fetches nothing from npm ([What it can reach](../README.md#what-it-can-reach-and-how-to-check)). After any update, `/skyggn-grafana` in a thread says whether its records still go. The rest of this section is for a clone.

1. `git pull` in its folder. With a dashboard of your own changed, settle its Go, then run `go generate ./...` ([the dashboards' runbook](dashboards.md)): the JSON is made from the Go, so take either side of a conflict there.
2. Run `/reload-plugins` in each open thread: an open thread runs the version it loaded until then. The pane's foot shows which.
3. With the stack, run `node scripts/grafana.mjs start` again. It downloads what is new, restarts what changed, and the data stays. Give it the flags you set the stack up with, of these five: `--no-traces`, `--claude-only`, `--skyggn-only`, `--details` and `--reports`. `start` does not remember them (nor `--settings`, nor a `SKYGGN_GRAFANA_` variable), and without them it offers its usual settings.
4. With the dashboards in a Cloud stack: from one machine already on the new version, `node scripts/grafana.mjs cloud push` again, so the stack has the new version's dashboards (section 6, step 7). Step by step with gcx, `cloud files <context>` and the gcx line it prints; imported by hand, import the four files again.

## 8. Troubleshooting

Run `node scripts/grafana.mjs doctor` first. It prints a line on each thing skyggn needs here; a line to fix says what to run or change, and the last line says `nothing to fix` or which lines are to fix.

Doctor prints none of the remote's address, id, label or token, nor a gcx server or context; it opens neither the token file nor gcx's config files, and changes none of skyggn's, Claude Code's or gcx's files. It asks Docker's daemon (this machine's unless `DOCKER_HOST` or the Docker context points elsewhere) and the stack on 127.0.0.1, runs `claude` and gcx here, gcx with its telemetry off, and never asks the remote.

- **No `◈ skyggn` and no `/skyggn`:** installed by name, `claude plugin list` shows `skyggn@skyggn` and whether it is on; from a clone, check that the settings line names the folder. Open a new thread (in the Desktop app the row comes with your first message). In an option, write `true`, not `"true"`.
  - In a terminal, `/plugin`'s `mods active` line names the mods the session loaded.
  - `claude plugin test`, run from a folder with no mod, tells whether mods can load here.
  - Check that this folder's trust prompt was accepted, and that the session was not started with `claude --safe-mode`.
  - From a clone, doctor's `mod` line ends with `move this folder's hooks/ out of it` when a `hooks/hooks.json` at the clone's top names a hooks module beside `mod/hooks/hooks.json`: where the settings name the clone, Claude Code loads neither. Move that `hooks` folder out of the clone, then open a new thread.
  - The debug log (`claude --debug`) has a line starting `hooks module` for a mod it refused ([Claude Code's troubleshooting](https://code.claude.com/docs/en/plugins/mods/troubleshoot)).
  - On Windows, the Desktop app reads Windows' own settings, not WSL's (section 1): install by name from Claude Code on Windows itself, or use Claude Code in a terminal in WSL.
- **A background task or a workflow run keeps reading as running after it ended**, on a Team or Enterprise login or a machine with managed settings: Claude Code's built-in guard passes over the hook skyggn reads for it ([Known limits](guide.md#known-limits)).
- **doctor's `export` line says Claude Code's managed settings win over yours:** Claude Code's own export then [follows the administrator's settings](https://code.claude.com/docs/en/monitoring-usage#how-managed-settings-lock-the-otlp-destination), and skyggn's own records, sent to `otlpEndpoint`, still go. `/status` in Claude Code names the managed source it selected on its `Setting sources` line.
- **`/skyggn-grafana` says `not sending: otlpEndpoint is empty`:** set it in `/config`, or run `node scripts/grafana.mjs start` from a clone of skyggn, then `/reload-plugins` in that thread.
- **`/skyggn-grafana` says `not sending: otlpEndpoint takes an http or https address on this machine alone (127.0.0.1, localhost or [::1]); to send further, forward from the stack`,** the pane's foot, where it has the room, reads `not sending`, and a toast may have said `skyggn: not sending` in that thread: the option holds an address that does not count, such as one on another machine or of a form [the guide](guide.md#otlpendpoint-and-grafanaurl) lists (for a `\` or a misplaced `@` the line says so instead).
  - From a clone, run `node scripts/grafana.mjs start --force`, or `on --force` where the stack is up: it puts the stack's own address in its place, and says where the old one is. Without `--force` both refuse and name the keys in the way, Claude Code's own `OTEL_EXPORTER_OTLP_ENDPOINT` among them where it holds another address. `--force` replaces those keys, and with the stores on a `grafanaUrl` of your own too. A signal's own key, such as `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`, stays, and the command names it. `--skyggn-only` beside `--force` leaves Claude Code's own address as it is. An address written by hand stands in the settings file at the key the refusal names.
  - Installed by name, with a stack here, set it in `/config` to the stack's address, `http://127.0.0.1:4318`. With no stack here, empty it there, or make a clone first ([section 2](#2-install-the-mod)).
  - Then `/reload-plugins` in that thread: the foot reads `sending ✕` until a first good answer. To send further, forward from the stack ([section 6](#6-a-remote-grafana-cloud)).
- **`/skyggn-grafana` says `not sending: a web proxy is set for Claude Code and could carry skyggn's records; add localhost,127.0.0.1,::1 to NO_PROXY, and to no_proxy where it is set, then start Claude Code again`,** the pane's foot, where it has the room, reads `not sending`, and a toast may have said `skyggn: not sending` in that thread: `HTTP_PROXY`, `HTTPS_PROXY` or `ALL_PROXY` is set, in capitals or in small letters, and `NO_PROXY` does not name this machine.
  - The variables stand in the shell that starts Claude Code or in the `env` block of its settings. On Windows, in WSL, a proxy set in Windows [can be set in WSL too](https://learn.microsoft.com/en-us/windows/wsl/networking#auto-proxy). In a local session of the Desktop app a proxy can come from the app itself: [Claude Code's own page on it](https://code.claude.com/docs/en/network-config#set-a-proxy-or-no_proxy-for-claude-desktop-local-sessions) also says where to set `NO_PROXY` for the app's sessions. From a clone, `node scripts/grafana.mjs status` says so too where the settings file sets the proxy.
  - Do as the line says. An entry with a port, a suffix or a network does not count ([Known limits](guide.md#known-limits)).
  - With Claude Code started again, the foot says nothing of sending until a first answer, and once that is a good one reads `sending ✓`.
- **`sending ✕` at the pane's foot:** the stack does not answer. Run `node scripts/grafana.mjs status`, then `start`. About 2,000 records wait, and go once it answers ([While sending fails](grafana.md#while-sending-fails)).
  - The mark also stands, and nothing is sent, where Claude Code does not answer skyggn's question whether a web proxy is set. By [Claude Code's own page](https://code.claude.com/docs/en/plugins/mods/admin#enforce-a-policy-with-a-mod-of-your-own), a mod of your organization's own can refuse most of the calls a mod makes.
- **A panel says `No engine export`:** that thread's engine started before the export was on. Open a new thread (in the Desktop app, open the app again).
- **A panel says `No skyggn records`:** `otlpEndpoint` is empty in that thread, or holds an address that does not count, or a web proxy stops the sending: `/skyggn-grafana` there says which.
- **A port is busy:** `SKYGGN_GRAFANA_OFFSET` moves every port. The command does not keep it, so put it before `start` and before every later command of the stack, as in `SKYGGN_GRAFANA_OFFSET=10000 node scripts/grafana.mjs start`; Grafana is then at `http://127.0.0.1:13000`.
- **The remote refuses the token (401 or 403):** what is forwarded is dropped until the token is right. `node scripts/grafana.mjs token --yes` writes a new one.
- **Nothing arrives at the remote:** `node scripts/grafana.mjs status` tells why. Its `forward` row names the groups that go, or reads `sends nothing` until `share <groups>` picks some. On its `answers` row, `200` is the remote taking the data, and `no connection` or `no answer in time` is the network between. A `dropped` row is the remote refusing what was sent, for good: check the address and the id against section 6, step 1.
- **The backdrop row says `this version draws no backdrop`:** Claude Code before 2.1.330.

## 9. Taking it down

In this order, as far as you want to go. Every command runs from a clone of skyggn (section 2).

1. **Stop forwarding:** `node scripts/grafana.mjs start --local` keeps Alloy, `start --plain` stops it too. Alloy alone refuses `start --local` and `start --plain`: `stop` stops it, and `start --stores on` runs the whole stack in its place. `token --remove` deletes the token file, and `label --none` takes the label off. What was already sent stays at the remote.
2. **Stop sending:** `node scripts/grafana.mjs off` (or `off --reports` for the reports alone), then `/reload-plugins` in each open thread. A thread already running keeps Claude Code's own export until it ends; a new thread starts without it.
3. **Stop the stack:** `node scripts/grafana.mjs stop` takes its keys out of the settings, then stops the stack. The data stays.
4. **Delete the data**, in the data folder, `~/.local/share/skyggn/grafana`:
   - Natively, `node scripts/grafana.mjs reset` says what it would delete, and `reset --yes` deletes it. It deletes nothing beside a pid file in `run/` it cannot vouch for, and says what holds it back and what to do about it. `reset` without `--yes`, run before step 3, shows such a file: while any of the stack still runs, the `stop` of step 3 clears one that reads as gone without that check.
   - Under Docker, `docker compose -f grafana/docker-compose.yml -f grafana/docker-compose.alloy.yml down -v` deletes the stack's volumes, and those of every clone run under the same compose project name. Then `node scripts/grafana.mjs reset --yes` deletes what `start` wrote into the data folder.
5. **Delete the programs:** natively the cache, `~/.cache/skyggn/grafana`, by hand; under Docker the images named in `grafana/docker-compose.yml` and `grafana/docker-compose.alloy.yml`, and their older versions, which `docker image ls` lists, by hand; the dashboards written for a Grafana Cloud stack, `~/.cache/skyggn/push/`, by hand.
6. **Delete the stack's choices and the token:** `~/.config/skyggn/`, by hand. Where your shell sets `XDG_CONFIG_HOME`, it is the folder `skyggn/` there. With gcx, its own config file, which `gcx config path` names, holds gcx's sign-in, a service account's token or a browser sign-in: delete it by hand too.
7. **In a thread:** press `forget default` in the look fold, and pick `off` in its backdrop menu. Each thread's presses stay in Claude Code's plugin store, in a file under `~/.claude/plugins/store/`: `skyggn_skyggn-<hash>.json` for skyggn installed by name, and `skyggn_inline-<hash>.json` for a clone. It outlasts an update and an uninstall: delete it by hand.
8. **Remove the mod:** installed by name, `claude plugin uninstall skyggn@skyggn`: it deletes `pluginConfigs."skyggn@skyggn"`, and keeps the store file above and the marketplace entry, which [the README's Remove](../README.md#the-mod-alone) takes out. A clone: take `CLAUDE_CODE_PLUGIN_DIRS` out of the settings file, with `pluginConfigs.skyggn`, `pluginConfigs."skyggn@inline"` and, if you set it, `enabledPlugins."skyggn@inline"`, then open new threads. Then delete the files the stack's command wrote beside the settings file: its copy, `settings.json.before-skyggn-grafana`, and its mark, `settings.json.made-by-skyggn-grafana`, if there. Setup's copy, `settings.json.before-skyggn-setup`, goes too, if there.

In a Grafana Cloud stack, the folder `skyggn` and its four dashboards stay until you delete them there. So does the service account gcx used, or the browser sign-in gcx made, and in the Cloud portal each machine's access policy token: delete them there to revoke them.

`/skyggn off` hides skyggn in one thread and removes nothing.

## 10. What to look after

- **A new Claude Code build:** after Claude Code updates, open a new thread and run `node scripts/grafana.mjs doctor`: its `claude` line names a build outside the tested ones.
- **The token:** a remote's token lives in its file alone. When it expires or is changed in the Cloud portal, `node scripts/grafana.mjs token --yes` writes the new one; doctor's `token file` line says when others can read it.
- **The disk:** the data folder, `~/.local/share/skyggn/grafana`, takes about 10 MB for a busy hour and keeps 7 days unless `start --keep` says otherwise; `status` says how long.
