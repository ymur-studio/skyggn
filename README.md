<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/skyggn-lockup-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/skyggn-lockup-light.svg">
  <img alt="skyggn" src="docs/images/skyggn-lockup-light.svg" width="420">
</picture>

skyggn (second-sighted, pronounced *skik-n*) is a mod for Claude Code. It shows what your session's agents, workflows and background tasks are doing, without leaving the conversation.

To try it, type `/plugin install skyggn --marketplace ymur-studio/skyggn` in Claude Code, then `/skyggn-demo`: fake agents, no model calls ([Install](#install)).

Like any mod, it runs with your permissions and hears each prompt and tool call. Out of the box it opens no port, makes no network connection until you give it an address, writes one file, sends an agent only the words you type, and stops an agent, a workflow or a background task only when you press **yes, stop** ([What it can reach, and how to check](#what-it-can-reach-and-how-to-check)).

skyggn runs on Windows x86_64, Linux x86_64, Linux arm64 and macOS arm64 (Apple silicon). On Windows the stack runs in WSL ([Tested builds](#tested-builds) says what is checked on each).

https://github.com/user-attachments/assets/3cfebf90-4ecc-49b9-8b8a-e4818359a33a

*skyggn in 54 seconds: see every agent, know what failed, message it or stop it, and keep the history on your own machine.*

A band above the prompt counts what is live and puts what needs you on a button. In a terminal:

```text
◈ 1 agent live  [ ✕ Run test suite failed ]  [ open ]  [ clear ]
```

Press **open**, or type `/skyggn`, for a pane with a row for each agent, workflow run and task. There you read what an agent was asked and found, message or stop a running agent, or stop a whole workflow.

It shows state, not only tokens. An agent gone silent is flagged quiet; one in a long tool call, or waiting on its own work, is not. A failure shows its reason when Claude Code gives one.

![The pane's hologram in the demo](docs/images/mixed.png)

*What `/skyggn-demo` shows outside the terminal: one pillar for each agent, the quiet one dashed, its name in amber, two failed with ✕, a workflow's bracket on the floor.*

History is optional. From a clone, `node scripts/grafana.mjs setup` starts a local Grafana stack with four dashboards, which keeps the history on your machine. A remote such as Grafana Cloud gets a copy of it only if you forward one: [What leaves](docs/what-leaves.md) lists every key.

## What it does

- **Each row:** its state, model, tokens and time.
- **Clear and undo:** **clear** forgets what has finished, and reads **undo** for 30 seconds after; `/skyggn-clear` can't be undone.
- **Your limits:** session context and your usage windows, at the pane's foot and in the band, never sent or logged; asking for them sends no request.
- **The look fold**, at the pane's foot: colors, pictures and, in the Desktop app, a backdrop behind the conversation that pictures your context and the week's usage, off until you pick one. The backdrop moves while Claude works and answers the pointer; its moving layer runs on the graphics card.
- **[Off in one thread](docs/guide.md#off-in-one-thread):** `/skyggn off` hides skyggn in a thread (a Claude Code conversation, carried on across a `/clear` or a `/branch`); `/skyggn on` brings it back.

## Install

You need Claude Code 2.1.318 or later, with [mods on](https://code.claude.com/docs/en/plugins/mods/overview#turn-mods-on-or-off). The mod installs by name; the stack's commands need a clone.

### The mod alone

In Claude Code, type:

```text
/plugin install skyggn --marketplace ymur-studio/skyggn
```

Claude Code may ask to add the marketplace and where to install it: Enter takes `Install for you (user scope)`, and Escape skips an options screen if one follows. From a shell, `claude plugin install skyggn --marketplace ymur-studio/skyggn` installs without asking, and a session already open loads it at `/reload-plugins`. The band shows in a terminal at once, and in the Desktop app from your next message.

- **The Desktop app** [reads the settings a terminal on the same machine writes](https://code.claude.com/docs/en/plugins/install#choose-an-install-scope), so install from that terminal. On Windows the app reads Windows' own settings, not WSL's ([the runbook, section 1](docs/runbook.md#1-before-you-start)).
- **Update:** installed by name, `claude plugin marketplace update skyggn`, then `claude plugin update skyggn@skyggn`; the new version loads in the next session, or at `/reload-plugins`. From a clone, `git pull` in its folder ([the runbook, section 7](docs/runbook.md#7-updating)).
- **Remove:** installed by name, `claude plugin uninstall skyggn@skyggn` deletes its options and keeps the saved picks file and the marketplace entry. Then `claude plugin marketplace remove skyggn` takes out the marketplace and its cache. The rest, and a clone's way at step 8, is in [the runbook, section 9](docs/runbook.md#9-taking-it-down).
- **What it copies:** this repository's `mod` folder alone, under 2 MB, [into Claude Code's plugin cache](https://code.claude.com/docs/en/plugins/loading#in-place-and-copied-plugins). Claude Code also keeps [a clone of this whole repository](https://code.claude.com/docs/en/plugins/loading#find-plugins-on-disk) as the marketplace.
- **Options:** every one has a default, so the mod runs with none set. They are under `pluginConfigs."skyggn@skyggn".options` in `~/.claude/settings.json`, and [the guide's Settings](docs/guide.md#settings) has each.

### The mod and the stack

Node 22.18 or later runs setup, doctor and the stack; the mod itself needs no Node. The stack runs natively on Linux (x86_64 or arm64) and macOS (Apple silicon), and under Docker elsewhere; on Windows it runs in WSL. Natively the first start downloads about 777 MB, and 181 MB more with Alloy, Grafana's collector; on Linux arm64 it downloads about 712 MB, and 163 MB more with Alloy; on a Mac it downloads about 749 MB, and 98 MB more with Alloy. Under Docker the images take about 3.1 GB on disk, and Alloy's about 1.0 GB more.

1. Clone this repository (on Windows, in WSL):

   ```bash
   git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn
   ```

2. In that folder, run setup. It loads the mod, starts the stack and, in a terminal, offers a remote, asking before each step that changes anything; where the stack runs natively it also offers Alloy alone in the stack's place, sending straight to a remote:

   ```bash
   node scripts/grafana.mjs setup
   ```

3. Open a new thread: `◈ skyggn` and its **open** button stand above the prompt (`◈ skyggn  [ open ]` in a terminal; in a Desktop app that reads the same settings, from your first message on).

`node scripts/grafana.mjs doctor` says what works here and what to fix. Where skyggn is also installed by name, the clone loads in the installed copy's place. [The runbook, section 2](docs/runbook.md#2-install-the-mod) has each step and loading the mod by hand, and [section 7](docs/runbook.md#7-updating) updating.

## Commands

<!-- doc-tables:commands -->

- `/skyggn`: open the pane.
- `/skyggn off · on`: hide skyggn in this thread, and bring it back.
- `/skyggn-clear`: forget finished agents, workflows and ended tasks, with no undo.
- `/skyggn-demo [name|help|off]`: fake agents in the pane; no model calls.
- `/skyggn-walkthrough [eyes|all|off]`: the tour, the eye checks, or every step.
- `/skyggn-grafana`: where this session's records go, and whether they arrive.

`/skyggn help` prints these lines, then the running version.

<!-- /doc-tables:commands -->

`/skyggn-demo` alone loads the mixed demo.

## What it can reach, and how to check

Each level above the mod is a choice of its own, made with a command in a clone. Nothing unattended widens what goes or to whom.

<!-- doc-tables:reach-levels -->

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/skyggn-levels-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/skyggn-levels-light.svg">
  <img alt="Four steps, bottom first: The mod (the default), A local stack, A remote, Cloud dashboards. Each says what you do and what leaves this machine." src="docs/images/skyggn-levels-light.svg" width="540">
</picture>

| | You do | You get | What leaves this machine | To undo |
|---|---|---|---|---|
| **The mod** (the default) | install it by name ([Install](#install)) | the band and the pane | nothing from skyggn | `claude plugin uninstall skyggn@skyggn`; its one file and the marketplace entry stay |
| **A local stack** | a clone, then `start`, and a yes to the settings keys it writes | Grafana, its stores and four dashboards, open on `127.0.0.1` with no login ([SECURITY.md](SECURITY.md#listeners)) | nothing of yours; the first start downloads the stack, and one after an update what is new ([how it is checked](SECURITY.md#outbound-connections)) | `stop`; the data stays until you delete it |
| **A remote** | `token`, then `start --to` and the groups you pick | a copy at your remote, such as Grafana Cloud | the groups you pick (of [ten](docs/what-leaves.md)) and any label you give; never your Claude account, email, organization or install id ([limits](docs/grafana.md#known-limits)); the remote learns your account there and your network address | `start --local` (Alloy alone: `start --stores on --local`); `stop` only pauses it; what was sent stays there |
| **Cloud dashboards** | gcx signed in as an Editor, then `cloud push`, and a yes before it stores anything | the four dashboards in your Grafana Cloud stack | the folder `skyggn` and its dashboards, none of your records; the token stays in gcx's file ([more](SECURITY.md#outbound-connections)) | delete the folder `skyggn` and the service account there, and gcx's file here |

`setup`, `start`, `stop`, `token` and `cloud push` are `node scripts/grafana.mjs` commands, run in a clone; `setup` offers the stack and a remote, asking before each step. [The runbook, section 9](docs/runbook.md#9-taking-it-down) takes each level down in full.

<!-- /doc-tables:reach-levels -->

The picture and the table are written by `node scripts/doc-tables.mjs` from `scripts/lib/doc-tables/reach-levels.mjs`, which reads the stack's address and how many groups and dashboards there are from the files that hold them. A spec fails when either differs from what it writes. Run it in a clone; `git diff` then shows no change.

A mod runs with your permissions ([what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach)). What the mod alone does with them:

- It hears each prompt, tool call, agent start and turn, and keeps what it shows in the session's state.
- It calls one tool, `TaskStop`, when you press **yes, stop**.
- It sends one kind of message: the one you type to an agent.
- It writes one file: Claude Code's plugin store, with each thread's look fold presses and off, and the default for new threads.
- An install by name and each update copy this repository's `mod` folder alone, and fetch nothing from npm: [Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs), and `mod` holds neither.
- It sends to one address, `otlpEndpoint`, empty until you set it, or until `on`, or `start` with your yes, writes it:
  - its records of each agent, workflow run, task and session, with the names of the first three and of the session's folder, and a metrics point at most once a minute while a session is at work;
  - only where that address is on this machine, over `http://` or `https://` (`127.0.0.1`, `localhost` or `[::1]`, as a URL parser reads the host): to send further, [forward](docs/grafana.md#forwarding-to-a-remote) from the stack, in the groups you pick. Nothing goes while the mod finds a web proxy set for Claude Code and `NO_PROXY` does not name this machine; to tell, it asks Claude Code for the proxy variables before it sends its records ([Known limits](docs/guide.md#known-limits) say what it cannot see);
  - never after a redirect, which stops skyggn's sending until the mod is loaded again, except on Claude Code 2.1.318, which follows one, so the records and the point go where the redirect points ([Known limits](docs/guide.md#known-limits)).

`node scripts/grafana.mjs start` asks before it writes the settings keys that send the stack Claude Code's telemetry and skyggn's records, and `stop` takes them out. The stack sends a copy to a remote only if you forward one, and that remote gets only the groups you pick (named parts of the data; there are ten), never the identity keys Claude Code sends (within [the stack's Known limits](docs/grafana.md#known-limits)): your Claude account and email, organization and install id. Prompt text, project names, commands and tool details are in no group either.

The groups come from one file, `grafana/contract/records.v1.json`, and [docs/what-leaves.md](docs/what-leaves.md) lists each key. A remote still learns your Grafana Cloud account and the network address you send from. Ports, and how to report a security problem: [SECURITY.md](SECURITY.md).

### Check it yourself

Three checks, for a reader who trusts nothing:

- In a clone, `claude plugin validate .` lists the hooks it registers and the calls it makes (newer builds print hundreds of lines on the backdrop's shaders as well: `claude plugin validate . | grep -v ' shader '` leaves them out), which should be the 16 hooks of [`tests/allowed-hooks.txt`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-hooks.txt) and the 22 call types of [`tests/allowed-calls.txt`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-calls.txt). The line at the top rests on four of them: `$.http.fetch` for the one address, `$.store.set` for the one file, `$.session.send` for the message you type, and `$.tool.call` for `TaskStop`. It passes with two warnings, both expected: `CLAUDE.md` is not loaded as context (it is for those who change the code), and the manifest names no icon (which Claude Code does not read). Some builds also print `Hosts not declared`, a note and no warning: the manifest has no host to list, since the one address the mod reaches is the one you give it, on this machine.
- `find mod -type f | wc -l` counts what an install by name loads: 58 files, all of them text. `grep -rnF '$.http.fetch' mod` then shows the only two places the mod reaches the network, both in `mod/hooks/records.ts`.
- `node scripts/what-leaves.mjs` writes [docs/what-leaves.md](docs/what-leaves.md) again from the contract and the dashboards' needs; `git diff` then shows no change. The groups a remote gets are rendered at each start from the same contract.

An update that adds a call type or a hook changes `tests/allowed-calls.txt` or `tests/allowed-hooks.txt`, since a spec holds both to validate's own lists: compare them between two versions before you update.

## The stack

It runs Grafana, Prometheus, Loki and Tempo on 127.0.0.1 behind the OpenTelemetry collector or Grafana Alloy, with four dashboards written in Go with Grafana's Foundation SDK ([Changing a dashboard](docs/grafana.md#changing-a-dashboard)). It can forward the groups you pick to a remote such as Grafana Cloud, and push the dashboards there with gcx, Grafana's command line tool ([The dashboards in Grafana Cloud](docs/grafana.md#the-dashboards-in-grafana-cloud)). On Linux (x86_64 or arm64) and macOS (Apple silicon), Alloy alone (`start --stores off`) runs Alloy by itself: the remote keeps the history, and only what waits to go is kept here.

## Read more

- [docs/runbook.md](docs/runbook.md): from nothing to skyggn, the stack and a remote; troubleshooting; taking it down.
- [docs/guide.md](docs/guide.md): each part, the settings, the numbers.
- [docs/grafana.md](docs/grafana.md): the stack, what is sent and kept, and forwarding.
- [docs/what-leaves.md](docs/what-leaves.md): every key each group sends.
- [docs/dashboards.md](docs/dashboards.md): changing the dashboards' Go.
- [docs/development.md](docs/development.md): the tests and the look kit.
- Known limits: [the mod's](docs/guide.md#known-limits) and [the stack's](docs/grafana.md#known-limits). For those who change the code: `CLAUDE.md` and `docs/agents/`.

## Tested builds

0.24.1 is tested with Claude Code 2.1.318, 2.1.341, 2.1.345, 2.1.346, 2.1.347, 2.1.351 and 2.1.358. The backdrop draws on 2.1.330 and later. A newer build may behave differently. The mod runs on each system named at the top of this page, and on Windows the stack runs in WSL. Every check runs on Linux x86_64, and none on Windows itself. On Linux arm64 and on macOS with Apple silicon the stack runs natively, checked by the native check and the two Grafana checks on Claude Code 2.1.358 against a fake model; the two run the mod there too, in a real session. What is still to try is in [Still to do](docs/still-to-do.md).

## Sending a change

Name your Claude Code build (`claude --version`) in an issue, with what `node scripts/grafana.mjs doctor` printed: doctor prints none of a remote's address, id or label. A change is welcome as a diff in an issue; [docs/development.md](docs/development.md#with-node-alone) says how to run the checks. skyggn is maintained in spare time, with no set time for an answer; report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in an issue.

## License

Apache-2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE). skyggn is independent of Anthropic and Grafana Labs.
