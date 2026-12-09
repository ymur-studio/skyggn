# skyggn

A Claude Code mod (it loads as a plugin folder) that shows what a session's agents, workflows and background tasks are doing, at a glance and in detail, without leaving the conversation. Beside it sits an optional Grafana stack that keeps the history.

https://github.com/user-attachments/assets/3cfebf90-4ecc-49b9-8b8a-e4818359a33a

*skyggn in 54 seconds: see every agent, know what failed, message it or stop it, and keep the history on your own machine.*

![The pane's hologram of the mixed demo: one pillar for each fake agent, a workflow's bracket on the floor](docs/images/mixed.png)

*The hologram of the mixed demo, as CI's `hologram images` check draws it with resvg, outside the app.*

## Words used here

- **thread:** one Claude Code conversation. A `/clear` or a `/branch` does not start a new one.
- **band:** the row above the prompt.
- **pane:** what `/skyggn` opens.
- **hologram:** the pane's picture, one pillar an agent.
- **look fold:** the fold at the pane's foot where the colors, the pictures and the backdrop are picked.
- **backdrop**, **idea:** a picture behind the conversation in the Desktop app. There are four, and each is an idea.
- **export:** Claude Code's own telemetry.
- **record:** what skyggn itself sends of an agent, a workflow run, a task or a session.
- **stack:** the Grafana, Prometheus, Loki, Tempo and collector that keep the history on this machine.
- **remote:** a second place the stack forwards a copy to, such as Grafana Cloud.
- **group:** a named part of the data a remote can be sent. There are ten.

## What it does

- **Above the prompt:** one row with the agents live and done, each running workflow's progress, background tasks and tokens. What needs you stands as a button of its own, and **open** opens the pane.
- **The pane** (`/skyggn`): a hologram with one pillar for each agent wherever the pane draws pictures, three pictures one over another in the Desktop app, and a line of bars in the terminal. Under it, a row for each agent, workflow run and task: its state, model, tokens and time, and once opened what it was asked and what it found. Where each part has been looked at: [Known limits](docs/guide.md#known-limits).
- **Actions where you look:** message an agent, stop one or a whole workflow, and clear what has finished, with an undo.
- **States told apart:** quiet, waiting on its own work, stopped from elsewhere, presumed gone, from what Claude Code tells a mod.
- **Your limits:** the session's context and your usage windows at the pane's foot and in the row. These figures are never sent or logged.
- **A backdrop**, in the Desktop app: four pictures behind the conversation that show the context and the week, off until you pick one.
- **Off in one thread:** `/skyggn off` hides it there, and `/skyggn on` brings it back.
- **History in Grafana**, if you want it: one command starts a local stack with four dashboards, and can forward the groups you pick to a remote such as Grafana Cloud.

## Install

You need Claude Code (the tested builds are at the end). The mod itself needs no build step and no Node: Claude Code loads its folder as it is. Node 22.18 or later runs `node scripts/grafana.mjs setup`, `node scripts/grafana.mjs doctor` and the stack, and is needed to work on skyggn (its checks, and changing a dashboard); Docker is needed for the stack only off Linux x86_64, and Go 1.26 is needed only to change a dashboard.

1. Clone this repository, say into `~/tools/skyggn`; on Windows, in the Linux side:

   ```bash
   git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn
   ```

2. From that folder, run the first steps:

   ```bash
   node scripts/grafana.mjs setup
   ```

   It asks before each step that changes anything, and a step already done is skipped:

   - It loads skyggn: it writes the folder into Claude Code's settings file, `~/.claude/settings.json`, keeping a copy of the file as it was.
   - It starts the local stack that keeps the history: natively on Linux x86_64, or under Docker. Natively the first start downloads about 768 MB, and 181 MB more with Alloy. Under Docker the images take about 3.0 GB on disk, and Alloy's about 1.0 GB more.
   - In a terminal, on a stack that runs and that it started, it offers to forward a copy to a remote such as Grafana Cloud.
   - Last, it says where putting the dashboards into Grafana Cloud is written (pushed with gcx, or imported by hand).

   A no skips a step, and Ctrl-C stops it with what is done kept.
3. Open a new thread. `◈ skyggn` and its **open** button stand above the prompt (`◈ skyggn  [ open ]` in a terminal): in a terminal from the start, in the Desktop app from your first message on. `/skyggn` opens the pane, and its foot shows the version.

By hand, without Node, step 2's first part is one line in the `env` block of `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "/home/you/tools/skyggn" } }
```

Write the full path, not `~`: on macOS it starts `/Users/you`, and on Windows it is the path in the Linux side.

`node scripts/grafana.mjs doctor` says what works here and what to fix. `npm link`, run once in the folder, gives the same command as `skyggn <what>` from any folder, where npm's global folder is yours to write (as with nvm, not through `sudo`).

The whole way, with the stack, a remote and taking it all down, and what has run on Windows, Ubuntu and macOS: [docs/runbook.md](docs/runbook.md).

## Commands

| Command | What it does |
|---|---|
| `/skyggn` | Opens the pane, as the open button above the prompt does. While skyggn is off in the thread, it turns it on first and says `on again in this thread.` |
| `/skyggn off` | Hides skyggn in this thread: its row above the prompt and its backdrop go, and an open pane shows only the way back. A new thread starts on, and a `/clear` or a `/branch` keeps it off. See [Off in one thread](docs/guide.md#off-in-one-thread). |
| `/skyggn on` | Brings skyggn back in this thread. |
| `/skyggn help` | Lists the commands, one line each, then the running version. |
| `/skyggn-clear` | Forgets finished agents and workflows, and ended tasks, at once, and says how many: unlike the **clear** above the prompt, it can't be undone. |
| `/skyggn-demo [name]` | Fills the pane with fake agents: `mixed` (the default), `failed`, `quiet`, `nested`, `workflow` or `background`. No model is called. |
| `/skyggn-demo help` | Lists the demos, and the fixtures the tests use. |
| `/skyggn-demo off` | Removes the fake agents. |
| `/skyggn-walkthrough` | Starts the tour. |
| `/skyggn-walkthrough eyes` | Runs the checks only your eyes can make, and counts each as good, wrong or not checked. |
| `/skyggn-walkthrough all` | Walks every test step, for debugging: CI already runs them. A skip is never reported as a pass. |
| `/skyggn-walkthrough off` | Ends whichever is on. |
| `/skyggn-grafana` | Says where this session's records go and whether they arrive, such as `sending to <address> ✓`, with a link to this session's dashboard where `grafanaUrl` is set. It draws nothing and sends nothing. See [Grafana](docs/grafana.md). |

## What it can reach, and how to check

A mod runs with your permissions: Claude Code's pages say [what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach). `claude plugin validate .`, run in skyggn's folder, prints the events skyggn listens to and the calls it makes, as those pages say to [before you install one](https://code.claude.com/docs/en/plugins/mods/overview#list-what-a-mod-does-before-you-install-one). They are the lists in `tests/allowed-hooks.txt` and `tests/allowed-calls.txt`, and CI fails when they differ.

- It hears each prompt, tool call, agent start and turn, and keeps what it shows in the session's state.
- It sends to one address, `otlpEndpoint`: its records, and a point at most once a minute while a session is at work. The option is empty until you set it, or until `on`, or `start` with your yes, writes it. It takes `http://` on this machine alone (a host a URL parser reads as `127.0.0.1`, `localhost` or `[::1]`), and `https://` to any host. A redirect that address answers with is not followed: it stops skyggn's sending until the mod is loaded again (seen on Claude Code 2.1.335). Claude Code 2.1.318 follows one whatever skyggn asks, so there the records and the point go where the redirect points ([Known limits](docs/guide.md#known-limits)).
- It calls one tool, `TaskStop`, when you press **yes, stop**.
- It sends one kind of message: the one you type to an agent.
- It writes one file: Claude Code's plugin store, with each thread's look fold presses and whether skyggn is off there, and the default for new threads.

What a remote may be sent is one file, `grafana/contract/records.v1.json`. The forwarding rules and [docs/what-leaves.md](docs/what-leaves.md) are generated from it. Your account, prompt text, project names, commands and tool details are in none of its groups (`scripts/specs/grafana-groups.spec.mjs`: "every one of the 1,024 lists").

CI drives a real Claude Code against a scripted fake model, so it spends no tokens. A check that cannot run is reported as skipped, never as passed. What the stack listens on, and how to report a security problem: [SECURITY.md](SECURITY.md).

## The stack, in one paragraph

skyggn shows what is happening now, and an optional Grafana stack keeps the history. `node scripts/grafana.mjs start`, run from skyggn's folder, starts a small stack on this machine (with Docker, or natively on Linux x86_64), asks before it writes into your settings the keys that send it Claude Code's own export and skyggn's records, and prints Grafana's address; `stop` undoes it. A copy goes to a remote only if you forward one, and then only the groups you pick, never the identity keys Claude Code sends (within [the stack's Known limits](docs/grafana.md#known-limits)). All of it is in [docs/grafana.md](docs/grafana.md), and what each group carries in [docs/what-leaves.md](docs/what-leaves.md). The dashboards are written in Go with Grafana's Foundation SDK (`internal/dashboards`); the JSON Grafana loads is generated from it ([Changing a dashboard](docs/grafana.md#changing-a-dashboard)).

## Read more

- [docs/runbook.md](docs/runbook.md): from nothing to skyggn, the stack and a remote, then troubleshooting and taking it down.
- [docs/guide.md](docs/guide.md): what each part draws and does, off in one thread, the demo and the tour, the settings, and reading the numbers.
- [docs/grafana.md](docs/grafana.md): the stack, its dashboards, what is sent and kept, and forwarding to a remote.
- [docs/what-leaves.md](docs/what-leaves.md): each group a remote can be sent, with its records, its keys and the panels that need it.
- [docs/dashboards.md](docs/dashboards.md): the dashboards' Go: how it is laid out, and recipes for changing and extending it.
- [docs/development.md](docs/development.md): the tests, the checks CI runs, the look kit, and what no check proves.
- Known limits: [the mod's](docs/guide.md#known-limits), [the stack's](docs/grafana.md#known-limits), and [what no check proves](docs/development.md#what-no-check-proves). For those who change the code: `CLAUDE.md` and `docs/agents/`.

## Tested builds

0.16.0 is tested with Claude Code 2.1.318, 2.1.335 and 2.1.337. The backdrop draws on 2.1.330 and later. Mods are on by default from 2.1.287 in the terminal and 2.1.286 in the Desktop app, by [Claude Code's pages](https://code.claude.com/docs/en/plugins/mods/overview#turn-mods-on-or-off). Claude Code's mods API gains events and methods from release to release, so a build newer than the tested ones may behave differently.

## Sending a change

skyggn is published in snapshots, each run through `scripts/ci.sh` first. An issue that names your Claude Code build (`claude --version`) and what `node scripts/grafana.mjs doctor` printed helps most: doctor prints none of a remote's address, id or label. A change is welcome as a diff in an issue, and the specs run with Node and `npm install`, one of them with the DejaVu fonts too ([With Node alone](docs/development.md#with-node-alone)). skyggn is maintained in spare time, so there is no set time for an answer. Report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in an issue.

## License

Apache-2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE).
