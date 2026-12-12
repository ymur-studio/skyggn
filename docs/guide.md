# The guide

What skyggn draws and does, part by part, and its settings. A thread is a Claude Code conversation, carried on across `/clear` and `/branch`. Getting skyggn running is in [the runbook](runbook.md), the commands in [the README](../README.md#commands), and the Grafana stack in [Grafana](grafana.md).

## Above the prompt and in the pane

### The band

- **One row above the prompt:** agents live and done, each running workflow's progress, background tasks and tokens. In a new terminal session it stands before your first message.
- **What needs you**, a failure you haven't looked at or a quiet agent, is a button in its color before **open**, and **clear** comes after: `◈ 1 agent live  [ ✕ Run test suite failed ]  [ open ]  [ clear ]` in the terminal. A press of the need takes you to it.
- **With nothing to show** the row is `◈ skyggn` and its open button. The `openButton` setting or the `open button` row of [the look fold](#the-look-fold) turns it off.
- **open** opens the pane, on what needs you if anything does.
- **clear** forgets what has finished, as `/skyggn-clear` does. For 30 seconds after, it reads **undo**.
- **The band's picture** (`bandPicture`), everywhere but the terminal: a bar per agent above the row. A click under a bar opens that agent's row.
- While skyggn is off in the thread, nothing of it stands above the prompt ([Off in one thread](#off-in-one-thread)).

### The pane

`/skyggn` opens it. Outside the terminal it holds a hologram: one pillar per agent, its height set by tokens and its color by model. Drag the pane wider, or press its expand button, for a bigger one. The legend at its foot, **what do these mean?**, names each mark.

- **Pillars:** a finished agent's is hollow, and a failed one has a red ✕. Spawned agents stand a row further back, joined to their parents by arcs. Past 24 agents, a `+N` stub counts the rest.
- **Brackets** on the floor mark workflows; hover one for its whole name.
- **Names:** a failed or quiet agent is named under its pillar, in red or amber. Up to eight pillars, every agent is named.
- **The header** counts the agents live and failed, and their tokens counting all, whatever the look fold's `tokens counted` row says.
- **The dashed lines:** behind the pillars stand up to three dashed lines, each with a round figure at the left, such as `5M`, `1M` and `200k`: a front-row pillar that reaches a line has used that many tokens.
- **Under each pillar** a thin line opens that agent's row.
- **What moves:** while an agent is at work, the floor flows. The `floor motion` row turns this off, as does a system set to reduce motion. On Desktop the floor may blink once when work starts or stops.
- **Tips:** hover a pillar for its name, model and state.
- **In the terminal**, or with the pane's picture off, a line of bars stands in for the hologram, with `+N` for those that do not fit.

### Rows and actions

- **Rows:** one per workflow run and per agent: its state mark, name, tokens and time. Finished rows are dimmer, and a failed agent's reason sits in red under its name.
- **Open a row** (its name, or the line under its pillar) for what the agent was asked, its latest words and, once it ends, its report; then its steps, buttons, last tool call and context use.
- **An open call:** the line says `now` and how long it has run, `▸ now  Bash  go test ./... · 20m`, so a stuck call does not pass for work. **last** unfolds the calls before it and the token breakdown.
- **Failures first:** a failed agent never folds away.
- **message** opens a box under the row. While your prompt holds a draft, the box reads `click here to type`: click it to type. Once delivered the row's last line reads `you: …`; if not, the text stays, with why in red.
- **stop** and a workflow's **stop all** ask first, and a refused stop says why in red. A stop tells Claude Code it was your press. A workflow's agents can't be messaged or stopped one at a time, so an open one offers its workflow's **stop all**.
- **transcript** opens the agent's transcript. While you view it the pane says `viewing <name>` with **back**, and your next Enter goes to that agent.
- **Tree:** agents nest under the agent that spawned them.
- **Background tasks** count in the band and have their own section, with **stop** on the running ones; ended ones fold under `▸ finished (n)`. In the hologram they are chips along the bottom edge, 20 at the most.
- **Filter and sort:** the menus filter by state and model and sort by start, tokens, duration or name.
- **Clear and undo:** **clear** beside `finished` forgets the agents and workflows that have ended, failed ones too; a running workflow keeps all its agents. A line reads `cleared 3`, with **undo**, for 30 seconds after a clear. Only the last clear can be undone, and `/skyggn-clear` can't be undone.
- **Context and usage:** at the pane's foot, a bar for this session's context and one for each usage window your account reports; above the prompt, one cell, `ctx 62% · 7d 3%`. An API key has no usage windows, and the `usage` setting turns both off.
- **The way in:** an empty pane offers **see a demo** and **take the tour**. With agents listed, its foot has **tour**, the **demo** menu and the legend.
- **Sending:** with `otlpEndpoint` set, the foot's version adds `sending ✓` while skyggn's records arrive and a red `sending ✕` once a send has failed ([While sending fails](grafana.md#while-sending-fails)).

### The look fold

`▸ look`, at the pane's foot, opens these rows, each one press:

| Row | Where | Values |
|---|---|---|
| `backdrop`, `backdrop colors`, `labels`, `extra labels`, `text copies` | Desktop | [The backdrop](#the-backdrop) |
| `open button` | everywhere | `on`, `off` |
| `prompt picture`, `pane picture` | not the terminal | `on`, `off` |
| `prompt colors` | everywhere | `as pane` (the default), a palette by name, `custom` |
| `pane colors` | everywhere | `grid (its own)`, `paper`, `warm`, `lit`, `hologram`, `ember`, `mono`, `custom` |
| `token scale` | everywhere | `on`, `off` |
| `tokens counted` | everywhere | `all`, `without cache reads` |
| `floor motion` | Desktop | `on`, `off` |

- **A press** is the thread's, and wins there over a default and the setting. It is kept in Claude Code's plugin store on this machine for the newest 200 threads, so a reload and a resume find it.
- **`without cache reads`** changes the heights, the lines' figures and the bars; the rows, the header and the band count all.
- **custom** gives rows of hue dots: the accent, the workflows' color and, for the pane, the usage bars. Every palette draws in its dark colors whatever the app's mode.
- **make default** saves what the fold shows as the look new threads start with. **forget default** removes it, but for the open button's state.
- **open button** is kept as a default at once, and wins over the `openButton` setting.
- **turn off here** hides skyggn in this thread, as `/skyggn off` does.
- **A new default** reaches a thread at its next start, or at a reload that loads the mod again. In a terminal, `/reload-plugins` with no file of the mod changed does not load it again.

### The backdrop

On Desktop, with Claude Code 2.1.330 or later, a picture behind the conversation of this session's context and your week's usage. Pick an idea in the fold's `backdrop` menu, make a default holding one, or set the `backdrop` option; `off` gives the app back its own look.

- **The ideas:** `rivers`, the context the upper river and the week the lower; `aurora`, curtains from the top and the foot; `plumb`, plumb bobs at the left and torches at the right; `eitr`, the week's drips from the top and the context's pool at the foot.
- **Light, dark and motion:** each idea follows the app's light or dark mode. aurora, plumb and eitr move gently, unless the system asks for less motion.
- **labels**, **text copies** and **extra labels** set where the figures stand, how many copies, and which extra words show. In a narrow window, or with the sidebar or pane open, a label can land on the words.
- **backdrop colors:** `its own`, `as pane`, a palette by name, or `custom`, with a context color and a week color.
- **What it touches:**
  - Claude Code's theme: a pick sets it, and `off`, or skyggn turned off in the thread, clears an idea skyggn set.
  - The plugin store, which keeps each thread's presses and off, and the default.
  - The `Backdrop` render hook, which draws it; the figures go only into that drawing, on this machine.
- **Another mod's theme:** a pick replaces whatever theme stands, and `off` clears only an idea skyggn set.

## What it keeps, and who can read it

- **Session state:** what an agent was asked (up to 240 characters), its latest words (200) and its final report (2,000; the newest 50 reports) come from the events skyggn already hears, cleaned of control characters. They sit in skyggn's session state with the rest of what it shows, and end with the session.
- **Who can read it:** any plugin in the session can read that state. Only skyggn sets it, and a plugin that hooks those sets can change the values written; any plugin that hooks agent events already sees the same words in full.
- **The context and usage figures:** asking for them sends no request. They stay in session state, and are never sent or logged.
- **The plugin store** holds nothing but the look fold's presses, whether skyggn is off in the thread, and the default made in the fold.
- **What leaves:** unless `otlpEndpoint` is set, nothing leaves your machine; with it set, skyggn sends its own records to that address. An agent's final report goes with them only if you also turn `otlpReports` on. Whatever `otlpReports` says, the records carry names: an agent's (the description it was spawned with, or its label in a workflow), a task's description, a workflow's name and the name of the folder the session was opened in.
- **What never goes:** what an agent was asked, its latest words, a tool's input and a command line ([Grafana](grafana.md)).
- **After a clear:** a press of **clear** keeps an agent's words, with the agent, for 30 seconds more in session state, so the clear can be undone. `/skyggn-clear` forgets them at once.

## Off in one thread

`/skyggn off` hides skyggn in the thread it is typed in.

- **What goes:** the row above the prompt, and a backdrop skyggn set in this thread. Each Desktop thread keeps its own backdrop, so another thread's stays. An open pane shows a **turn on** button.
- **What goes on:** skyggn still counts agents, workflows and tasks, and still sends its records where `otlpEndpoint` is set and no redirect has stopped the sending. Its reply then says so, and `/skyggn-grafana` still tells where they go. An agent that starts while off shows once skyggn is on again. Claude Code's own export is not touched.
- **The way back:** `/skyggn on`, the pane's **turn on**, or `/skyggn` alone, which also opens the pane. A demo or the tour started while off turns it on too.
- **Where it is kept:** with the thread's look fold presses, in Claude Code's plugin store. A reload, a `/clear`, a `/branch` and a resume of the thread keep it off, and a new thread starts on. Off is never part of a default. If the store refuses to keep it, the thread stays off for this session alone, and nothing says so.

`/skyggn off` removes nothing: taking skyggn off the machine is in [the runbook](runbook.md#9-taking-it-down). `/skyggn help` lists the commands and the running version.

## Demo and tour

Neither calls a model or starts an agent.

- **A demo:** **see a demo** or the **demo** menu fills the pane with fake agents; **next demo** steps through the six demos, and **end demo** ends it. `/skyggn-demo help` lists them, and the five fixtures the tests use, which the menu leaves out.
- **The tour:** **take the tour** or **tour**: six stops on fake agents, each with a sentence or two and **Next**.
- **Apart from real work:** fake agents are labeled DEMO everywhere and draw the same every time. Real agents keep counting underneath, hidden, and the band says how many.
- **Nothing is sent:** stop, message and transcript on a fake agent call nothing; the pane says what was pressed, `DEMO · nothing sent · stop demo-plan`.

## Settings

Set these in `/config`. By hand, in `~/.claude/settings.json`, skyggn installed by name reads `pluginConfigs."skyggn@skyggn".options`, and a clone reads `pluginConfigs."skyggn@inline".options` over `pluginConfigs.skyggn.options`.

<!-- doc-tables:settings -->

| Option | Default | Title | What it does |
|---|---|---|---|
| `hideAfterMinutes` | 10 | Hide the band's figures after (minutes) | How long the band's figures stay up once every agent and task has ended; then only its open button stays, unless the open button is off. 0 keeps them up always, even before the first agent. |
| `openButton` | on | Open button while nothing is at work | While the band has nothing to show, keep ◈ skyggn and its open button above the prompt. Off, nothing is drawn above the prompt once the band has hidden; with a hide time of 0 the band never hides, so this changes nothing. /skyggn opens the pane, where the look fold turns it on again. A default made in skyggn's look fold wins over this. |
| `quietMinutes` | 3 | Quiet warning after (minutes) | How long a running agent can stay silent before it is flagged quiet. A running tool does not count as silence. |
| `staleMinutes` | 15 | Presume gone after (minutes) | How long an agent outside the session list can stay silent before it shows as stopped. 0 never presumes. |
| `refreshSeconds` | 5 | Refresh every (seconds) | How often the times in the rows update while nothing else changes. Events show at once; the pictures change only when what they show does. |
| `bandPicture` | off | Prompt picture | Show a small picture of your agents above the prompt (not in a terminal). A default made in skyggn's look fold wins over this. |
| `panePicture` | on | Pane picture | Show the picture of your agents in the pane (not in a terminal, which draws a line of bars). Off, the pane shows its rows under a line of bars. A default made in skyggn's look fold wins over this. |
| `otlpEndpoint` | empty | Send to Grafana (OTLP address) | Where skyggn sends its own records, as OTLP over HTTP: for example http://127.0.0.1:4318. An https address may name any host; an http one only a host that a URL parser reads as 127.0.0.1, localhost or [::1]. Empty sends nothing. An address holding a \\, or an @ in its path, sends nothing: write / \\ @ in a name or password as %2F %5C %40. |
| `otlpReports` | off | Send reports to Grafana | With an OTLP address set, also send what each agent found: its final report, up to 2,000 characters. Off, skyggn sends none of an agent's words. |
| `grafanaUrl` | empty | Grafana's address | Where Grafana answers, for the link /skyggn-grafana gives: for example http://127.0.0.1:3000. Empty gives no link, as does an address holding a \\, or an @ in its path: write / \\ @ in a name or password as %2F %5C %40. |
| `usage` | on | Context and usage | Show this session's context and your account's usage windows at the pane's foot and above the prompt. Off, they are never asked for. |
| `palette` | grid | Pane colors | The colors of the pane's pictures and text, and of the band's while the look fold's prompt colors is as pane, and the hues of the backdrop with Backdrop colors at palette. grid is skyggn's own. A default made in skyggn's look fold wins over this. Values: `grid`, `paper`, `warm`, `lit`, `hologram`, `ember` or `mono`. |
| `backdrop` | off | Backdrop | A picture behind the conversation, drawn from this session's context and your week's usage (Desktop, Claude Code 2.1.330 or later). off draws none. A default made in skyggn's look fold wins over this. Values: `off`, `rivers`, `aurora`, `plumb` or `eitr`. |
| `backdropLabels` | in the picture | Backdrop labels | Where the backdrop writes its figures. A default made in skyggn's look fold wins over this. Values: `in the picture`, `by the prompt`, `at the top` or `top and prompt`. |
| `backdropCopies` | auto | Backdrop text copies | How many copies of each figure the backdrop draws. auto is the picture's own count, or three at a shared place. A default made in skyggn's look fold wins over this. Values: `auto`, `1`, `2` or `3`. |
| `backdropColors` | own | Backdrop colors | own: the idea's own colors; palette: in the pane's palette's hues, at the stronger of its colors and the idea's own (the look fold says as pane). The look fold also picks a palette by name, or custom hues. A default made in skyggn's look fold wins over this. Values: `own` or `palette`. |

<!-- /doc-tables:settings -->

Whatever `otlpReports` says, skyggn's records carry names, such as an agent's description ([What it keeps, and who can read it](#what-it-keeps-and-who-can-read-it)).

What wins, row by row: this thread's own press in the look fold, else the default made in the fold, else the setting in `/config`, else skyggn's own. A running thread draws a `/config` change at `/reload-plugins`, for the rows its fold has not pressed.

Write `true`, not `"true"`: Claude Code refuses a true-or-false option written as a string, and skyggn then does not load at all. For example, for a clone:

```json
{ "pluginConfigs": { "skyggn@inline": { "options": { "bandPicture": true, "refreshSeconds": 15 } } } }
```

For skyggn installed by name, the key is `"skyggn@skyggn"`.

### otlpEndpoint and grafanaUrl

- **`otlpEndpoint`** takes `https://` to any host, or an `http://` one only where a URL parser reads its host as `127.0.0.1`, `localhost` or `[::1]`: `http://127.1:4318` counts, and `http://otel.example.com:4318` does not. It sends nothing to one with no host, a space, `?`, `#`, `\` or any character but plain visible ASCII, or an `@` after its first `/` past `//`, or one a URL parser cannot read, such as one with a port past 65535: write a `/`, `\` or `@` in a name or password as `%2F`, `%5C` or `%40`.
- **`grafanaUrl`**, for the link `/skyggn-grafana` gives: an `http://` or `https://` address may name any host; empty gives no link, and so does each other form the `otlpEndpoint` item refuses; write a name or password as there.
- **While sending fails**, for any reason but a redirect, the records wait, about 2,000 at most, and go in order once it works again.
- **A redirect** the address answers with is not followed, and stops skyggn's sending until the mod is loaded again; Claude Code 2.1.318 follows one ([Known limits](#known-limits)).
- **A name and password** in the address are kept as plain text in the settings file ([Security](../SECURITY.md#outbound-connections)). For a remote that needs a token, `start --to` reads it from a file of its own, which `node scripts/grafana.mjs token` writes ([Grafana](grafana.md)).

## Reading the numbers

- **Tokens** are every token an agent's requests carried: input, cache reads, cache writes and output. Cache reads count in full, so this measures throughput, not price, and the main session's own are not included.
- **Quiet** means a running agent has shown no activity for `quietMinutes`. A tool still running is not silence, and neither is an agent the session lists as waiting.
- **Waiting:** an agent that answers while background work of its own still runs stays `●` until that work ends and it has reported.
- **An agent's time** is how long it has run; when one that had ended runs again, the time in between is left out.
- **Stale:** an agent outside the session's agent list that stays silent for `staleMinutes` shows as stopped, until a later step brings it back.
- **A second try:** when Claude Code starts a workflow agent again (it gave the agent up, a reply was throttled, or you pressed `r` in `/workflows`), skyggn is not told. The agent shows as stopped, or done after a throttled reply, and its workflow stays `●`, with **stop all**, until Claude Code says the workflow has ended.
- **Rate limits:** an agent the API rate-limits shows as failed, and its workflow ends `✕`, even if Claude Code's second run succeeds.
- **Stopped from `/workflows`:** one agent skipped with `x` shows as stopped. A workflow stopped or paused there reads `■` once nothing of it is at work; one stopped between two agents stays `●` until the main session's next turn ends.
- **A workflow shows** from its first agent on. Compaction and memory forks are not shown.
- **Tasks:** a task that ended with no word of how shows as `□`, and a task you stop from the pane shows as `■` at once.

## Known limits

What skyggn cannot tell or do. What is still to try is in [Still to do](still-to-do.md).

- **The backdrop** draws only in the Desktop app, on Claude Code 2.1.330 or later. On an older build the fold shows `this version draws no backdrop` in place of its menu.
- **About 2,000 agents:** finished agents stay until you clear them, and past about 2,000 a new agent gets no row and nothing says so, a stop from `/workflows` goes unseen, and a clear of that many may leave nothing to undo. In a long session, clear finished agents now and then.
- **An undo is lost** when the mod is loaded again (`/reload-plugins`, a new session) and when a demo is turned on or off.
- **A narrow terminal:** under 110 columns the pane above the prompt shows 6 to 12 rows. An opened row's buttons can sit below it, where only the mouse wheel reaches them.
- **A new Desktop thread** shows nothing above the prompt before its first message. If you add skyggn in the middle of a Desktop thread, that thread does not know `/skyggn`: use the open button.
- **The keyboard on Desktop:** after a click on a button in the pane, the keys stay there and the wheel can stop scrolling it. Click in the conversation to get them back.
- **The message box on Desktop** shows no `click here to type`: click in it to type.
- **`/resume` of an older conversation:** where skyggn kept nothing for it, it takes this thread's off and look fold presses.
- **Team and Enterprise logins**, and machines with managed settings: Claude Code's built-in guard [passes over the hook skyggn reads for a task's end](https://code.claude.com/docs/en/plugins/mods/admin#hooks-the-guard-passes-over). There a background task or a workflow run that ends without notice keeps reading as running.
- **A redirect on Claude Code 2.1.318:** skyggn stops its sending at a redirect from `otlpEndpoint`, but 2.1.318 follows it all the same, so there the records go where the redirect points, even to a host `otlpEndpoint` could not name, and an answer of 200 there counts them sent.
