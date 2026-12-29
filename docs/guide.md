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
- **Sending:** with `otlpEndpoint` set, the foot's version adds `sending ✓` while skyggn's records arrive and a red `sending ✕` once a send has failed ([While sending fails](grafana.md#while-sending-fails)). A red `not sending` means the address does not count ([otlpEndpoint and grafanaUrl](#otlpendpoint-and-grafanaurl)) or a web proxy could carry the records ([Known limits](#known-limits)): `/skyggn-grafana` says which. In a narrow terminal pane these words give way, and `/skyggn-grafana` still says how sending goes.

### The look fold

`▸ look`, at the pane's foot, opens these rows, each one press:

| Row | Where | Values |
|---|---|---|
| `backdrop`, `backdrop colors`, `layer`, `movement`, `keep moving`, `labels`, `figures come`, `extra labels`, `text copies` | Desktop | [The backdrop](#the-backdrop) |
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

On Desktop, with Claude Code 2.1.330 or later, a picture behind the conversation of this session's context and your week's usage. It moves while Claude works, and answers the pointer. Pick an idea in the fold's `backdrop` menu, make a default holding one, or set the `backdrop` option; `off` gives the app back its own look.

| Idea | The context | The week |
|---|---|---|
| `rivers` | the upper river | the lower river |
| `aurora` | the curtain from the top | the curtain from the foot |
| `plumb` | plumb bobs at the left | torches at the right |
| `eitr` | the pool at the foot | the drips from the top |
| `frost` | a shelf of ice at the left | a bank of fire at the right; ice at both sides while no week is told |
| `fimbul` | how deep the snow in front lies; a small dash at each edge of the window marks how deep it lies when the context is full | how high the fires on the far hill reach, whatever the depth of the snow |
| `blek` | how far down the ink from the top left sinks into still water | how far down the ink from the top right sinks |

- **The ideas:** `rivers`, `aurora`, `plumb`, `eitr`, `frost`, `fimbul` and `blek`. The table above says where each shows the two figures.
- **Light, dark and motion:** each idea follows the app's light or dark mode and has a layer of its own, which the app plays over the picture on the graphics card. Nothing moves where the system asks for less motion.

**layer** says what plays over the picture. At `its own` the picture moves while Claude or an agent works and where the pointer is, and holds still while Claude waits for your answer to a question. This table says how:

| Idea | While Claude or an agent works | Under the pointer | While Claude waits for your answer |
|---|---|---|---|
| `rivers` | the water runs | it draws a wake in the water | a steady light stands in the water |
| `aurora` | folds of light drift | the folds open, and close again | a steady light stands along the two edges; in light mode it is faint |
| `plumb` | the bobs swing and the flames lean; a bob beside a figure hangs still | a bob it passes swings | a steady light stands over the bobs and under the torches |
| `eitr` | soft swells come slowly down the drips, and now and then a drop falls into the pool | the drips lean away, and it draws a wake in the pool | a steady light stands under the pool's rim, and a drop hangs on each side where there is room; your answer lets it fall |
| `frost` | the flames lick, with a few embers over them, and a mist drifts over the ice | it melts the rime, which grows back, and draws the flames up | a steady light stands in the rime, and the flames stand tall and still |
| `fimbul` | snow blows low over the drifts, flakes fall, and warmth rises in the fires | it presses a furrow into the snow, which closes again, and the snow that blows gives way to it | a steady light stands along the far hill, or along the snow in front while no week is told |
| `blek` | the lines in the ink drift | the lines fold where it goes through the ink, and come back; in the clear water under the ink it does nothing | a broad soft band of each ink stands over its lower edge, darker than the ink in light mode and lighter in dark mode |

- **How much:** more with each at work, up to four in all, Claude among them. With nothing going on the picture comes to rest within about ten seconds.
- **A wait** is a question of Claude's: a permission it asks for does not show. At `its own`, in a tall narrow window the sign of a wait is faint in every idea but `fimbul`.
- **A press** on bare ground is answered softly at `its own`: by a ring in `rivers`' water, in `eitr`'s pool, in `frost` and in `fimbul`, and by a drop of clear water in `blek`'s ink. In `plumb` the bobs near it swing, and in `aurora` the folds open a little wider.
- **`off`** is the picture alone, but for figures that come to the pointer. With the labels anywhere else, aurora and plumb then move gently all the time, eitr does in dark mode alone, and rivers, frost, fimbul and blek stand still.
- **With no figure** a part does not move: a river, a curtain, a side of plumb, the drips, the pool, the ice, the snow, a fire or an ink. With `usage` off, or a demo on show, nothing moves at `its own`.
- **blek in a smaller window:** soft lines lie in its ink. In a window under 1,600 pixels wide blek shows two soft colors and no line, and nothing you would notice moves in it but for the sign of a wait. With the sidebar and the pane both open it stands nearly still in a wider window too.
- **More layers:** over some ideas the menu offers others, each in place of the idea's own movement. In the `backdropLayer` option `ring` is `a ring at a press`, `breath` is `a breath while Claude works` and `gather` is `snow that gathers`.
  - `snowfall`, over `rivers`, `aurora`, `plumb` and `eitr`: flakes fall while Claude or an agent works, more with more agents, and one near a moving pointer moves aside a little. While Claude waits for your answer to a question they hang still. In a narrow window, or with the sidebar and the pane open, there is little bare ground beside the words, and so little snow.
  - `a ring at a press`, over `rivers`, `aurora`, `plumb` and `eitr`: a press on bare ground beside the words is answered by a ring that runs out from it and is gone within a second. It shows neither work nor a wait.
  - `a breath while Claude works`, over `aurora` and `eitr`: the picture's own colors swell slowly and ebb while Claude or an agent works, more with more agents. While Claude waits for your answer to a question the swells stop and a soft light stands by the prompt box, still. It is quieter with a label at the box than with the labels at the top.
  - `snow that gathers`, over `fimbul`: the picture moves and answers as at `its own`, and the snow also shows how long the thread has gone on. After about half an hour stones stand in it, later they are capped and half buried, and every few turns add to a track beside the words. How deep the snow lies stays the context's.
    - What counts is the time the thread has been open, but for the time the machine slept, and Claude's turns, a stopped one too, but not an agent's. A reload, a `/clear` and a `/branch` keep both, and they go on counting while skyggn is off in the thread. A new start of Claude Code begins with clean snow, also where it opens an older conversation. A `/resume` without a new start goes on from the snow that stands. There is a most of each: a very long thread looks like a long one.
    - The figures come to a resting pointer, as at `at the pointer` below. So `labels`, `extra labels` and `text copies` give way to one line, your picks there are kept, and `figures come` stands under it.
    - With the labels at the pointer and another layer picked, the fold has no row `layer` over fimbul: to pick this layer, set `labels` to another place first. For the picture's labels again, pick another layer, and another place in `labels` where that stands at the pointer. For the plain figures at the pointer, pick another layer, and then `at the pointer` in `labels`.
  - `snowfall` and `a breath while Claude works` keep off the labels. `a ring at a press` bends none, and its light passes over one faintly. All three show nothing while nothing goes on. With `usage` off, or a demo on show, a ring still answers a press, and the others show nothing. `snow that gathers` then shows nothing that has gathered and no figure, and nothing moves.
  - Over an idea a pick does not go with, the idea's own layer plays, and the menu shows `its own`. The pick is kept for the ideas it goes with, and **make default** saves it too.
- **movement**, while `layer` is `its own` or `snow that gathers`: how much the picture moves by itself, from `0` to `2`. `auto` is 2, and 1 for `snow that gathers`. At `0` it still answers the pointer and shows a wait.
- **keep moving**, while `layer` is `its own`, `snowfall` or `snow that gathers`: a little movement, or a little snow, goes on between turns, and the graphics card then goes on working. With `movement` at `0`, only the snow of `snowfall` does.
- **labels**, **text copies** and **extra labels** set where the figures stand, how many copies, and which extra words show. frost and blek write no figures in their pictures: at `in the picture` they stand by the prompt. In a narrow window, or with the sidebar or pane open, a label can land on the words.
- **labels** at `at the pointer`: the picture carries no figure and stands still, but for frost's, and for fimbul's with `snow that gathers`. Rest the pointer on bare ground beside the words: after a moment the picture gives way there, and two percents stand beside the pointer: the week's, with a small clock, over the context's, with three short lines. They go a moment after the pointer moves on, and by themselves about ten seconds after it last moved; a stir brings them back, and a click on bare ground brings them at once. In dark mode a steady light stands at both sides of the prompt box while Claude waits for your answer to a question.
  - **figures come** sets how long the pointer rests before they do: `quick`, `normal` or `slow`. For a short while after a pick, or after the picture has changed, they come at once.
  - The figures come over `rivers`, `aurora`, `plumb`, `eitr`, `frost`, `fimbul` and `blek`, with `layer` at `off` too.
  - Over frost, with `layer` not at `off`, the picture goes on moving round the figures: its flames lick and a mist drifts over its ice while Claude works, and while Claude waits for your answer the flames stand tall and still and the rime is lit, in light mode too. That is its sign of a wait, in place of the light by the prompt box.
  - The rows `extra labels` and `text copies` give way to one line. So do `movement` and `keep moving`, and `layer` but over frost; over fimbul with `snow that gathers` these three stand. Your picks there are kept, and stand again with any other place of the labels. Until then, but for frost, and for fimbul with `snow that gathers`, the figures are the one layer that plays, whatever `layer` holds.
  - In a window under 980 pixels wide, or where the system asks for less motion, the picture shows labels of its own, each percent from 5 to 90 rounded to five and written so, as in `~45%`. Frost stands still there too, and no light stands while Claude waits. It is the same with `snow that gathers`: nothing it has gathered shows there, and the labels stand by the prompt, as many as you last picked in `text copies`. In a tall narrow window wider than that, such as one on a screen on its side, the figures come, but frost stands still, nothing that has gathered shows, and neither shows a sign of a wait.
  - Where the graphics card is too weak for the layer, or the sidebar and the pane leave too little bare ground beside the words, no figure comes: a wider window or a closed pane brings them back, and the pane's foot has the same two. With `usage` off, or a demo on show, none comes at all.
- **backdrop colors:** `its own`, `as pane`, a palette by name, or `custom`, with a context color and a week color.
- **What it touches:**
  - Claude Code's theme: a pick sets it, and `off`, or skyggn turned off in the thread, clears an idea skyggn set.
  - The plugin store, which keeps each thread's presses and off, and the default.
  - The `Backdrop` render hook, which draws it; the figures go only into that drawing and its layer, on this machine.
- **Another mod's theme:** a pick replaces whatever theme stands, and `off` clears only an idea skyggn set.

## What it keeps, and who can read it

- **Session state:** what an agent was asked (up to 240 characters), its latest words (200) and its final report (2,000; the newest 50 reports) come from the events skyggn already hears, cleaned of control characters. They sit in skyggn's session state with the rest of what it shows, and end with the session.
- **Who can read it:** any plugin in the session can read that state. Only skyggn sets it, and a plugin that hooks those sets can change the values written; any plugin that hooks agent events already sees the same words in full.
- **The context and usage figures:** asking for them sends no request. They stay in session state, and are never sent or logged. So do the minutes a thread has been open and the count of its turns, which `snow that gathers` shows.
- **The plugin store** holds nothing but the look fold's presses, whether skyggn is off in the thread, and the default made in the fold.
- **What leaves:** `otlpEndpoint` takes an address on this machine alone, though a redirect on Claude Code 2.1.318 can carry the records further ([Known limits](#known-limits)). While it is empty, the mod sends nothing; with it set, skyggn's own records go to that address, and an agent's final report with them only if you also turn `otlpReports` on. To send a copy to another machine, forward one from the stack, with the groups you pick ([What a remote is sent](grafana.md#what-a-remote-is-sent)). Whatever `otlpReports` says, the records carry names: an agent's (the description it was spawned with, or its label in a workflow), a task's description, a workflow's name and the name of the folder the session was opened in.
- **What never goes:** what an agent was asked, its latest words, a tool's input and a command line ([Grafana](grafana.md)).
- **After a clear:** a press of **clear** keeps an agent's words, with the agent, for 30 seconds more in session state, so the clear can be undone. `/skyggn-clear` forgets them at once.

## Off in one thread

`/skyggn off` hides skyggn in the thread it is typed in.

- **What goes:** the row above the prompt, and a backdrop skyggn set in this thread. Each Desktop thread keeps its own backdrop, so another thread's stays. An open pane shows a **turn on** button.
- **What goes on:** skyggn still counts agents, workflows and tasks, and still sends its records where `otlpEndpoint` holds an address that counts and neither a redirect nor a web proxy has stopped the sending. Its reply then says so, and `/skyggn-grafana` still tells where they go. An agent that starts while off shows once skyggn is on again. Claude Code's own export is not touched.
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
| `otlpEndpoint` | empty | Send to Grafana (OTLP address) | Where skyggn sends its own records, as OTLP over HTTP: for example http://127.0.0.1:4318. Only an address on this machine counts, http or https: a host that a URL parser reads as 127.0.0.1, localhost or [::1]. Empty sends nothing. An address holding a \\, or an @ in its path, sends nothing: write / \\ @ in a name or password as %2F %5C %40. |
| `otlpReports` | off | Send reports to Grafana | With an OTLP address set, also send what each agent found: its final report, up to 2,000 characters. Off, no report goes. Names, such as an agent's description, go either way. |
| `grafanaUrl` | empty | Grafana's address | Where Grafana answers, for the link /skyggn-grafana gives: for example http://127.0.0.1:3000. Empty gives no link, as does an address holding a \\, or an @ in its path: write / \\ @ in a name or password as %2F %5C %40. |
| `usage` | on | Context and usage | Show this session's context and your account's usage windows at the pane's foot and above the prompt. Off, they are never asked for. |
| `palette` | grid | Pane colors | The colors of the pane's pictures and text, and of the band's while the look fold's prompt colors is as pane, and the hues of the backdrop with Backdrop colors at palette. grid is skyggn's own. A default made in skyggn's look fold wins over this. Values: `grid`, `paper`, `warm`, `lit`, `hologram`, `ember` or `mono`. |
| `backdrop` | off | Backdrop | A picture behind the conversation, drawn from this session's context and your week's usage (Desktop, Claude Code 2.1.330 or later). off draws none. A default made in skyggn's look fold wins over this. Values: `off`, `rivers`, `aurora`, `plumb`, `eitr`, `frost`, `fimbul` or `blek`. |
| `backdropLabels` | in the picture | Backdrop labels | Where the backdrop writes its figures. A default made in skyggn's look fold wins over this. Values: `in the picture`, `by the prompt`, `at the top`, `top and prompt` or `at the pointer`. |
| `backdropCopies` | auto | Backdrop text copies | How many copies of each figure the backdrop draws. auto is the picture's own count, or three at a shared place. A default made in skyggn's look fold wins over this. Values: `auto`, `1`, `2` or `3`. |
| `backdropColors` | own | Backdrop colors | own: the idea's own colors; palette: in the pane's palette's hues, at the stronger of its colors and the idea's own (the look fold says as pane). The look fold also picks a palette by name, or custom hues. A default made in skyggn's look fold wins over this. Values: `own` or `palette`. |
| `backdropLayer` | its own | Backdrop layer | What moves over the backdrop. its own: the idea's own layer, which moves while Claude works and near the pointer. In its place: snowfall, snow while Claude works; ring, a ring at a press; breath, the picture's colors swell while Claude works; gather, with fimbul, snow in which the hours and turns of the thread leave stones and tracks. An idea that one does not go with plays its own. off: the picture alone, but for figures that come to the pointer. A default made in skyggn's look fold wins over this. Values: `its own`, `snowfall`, `ring`, `breath`, `gather` or `off`. |

<!-- /doc-tables:settings -->

Whatever `otlpReports` says, skyggn's records carry names, such as an agent's description ([What it keeps, and who can read it](#what-it-keeps-and-who-can-read-it)).

What wins, row by row: this thread's own press in the look fold, else the default made in the fold, else the setting in `/config`, else skyggn's own. A running thread draws a `/config` change at `/reload-plugins`, for the rows its fold has not pressed.

Write `true`, not `"true"`: Claude Code refuses a true-or-false option written as a string, and skyggn then does not load at all. For example, for a clone:

```json
{ "pluginConfigs": { "skyggn@inline": { "options": { "bandPicture": true, "refreshSeconds": 15 } } } }
```

For skyggn installed by name, the key is `"skyggn@skyggn"`.

### otlpEndpoint and grafanaUrl

- **`otlpEndpoint`** takes an `http://` or `https://` address on this machine alone, one whose host a URL parser reads as `127.0.0.1`, `localhost` or `[::1]`: `http://127.1:4318` counts, and `https://otel.example.com:4318` does not. It sends nothing to one with no host, a space, `?`, `#`, `\` or any character but plain visible ASCII, or an `@` after its first `/` past `//`, or one a URL parser cannot read, such as one with a port past 65535: write a `/`, `\` or `@` in a name or password as `%2F`, `%5C` or `%40`.
- **`grafanaUrl`**, for the link `/skyggn-grafana` gives: an `http://` or `https://` address may name any host; empty gives no link, and so does each other form the `otlpEndpoint` item refuses; write a name or password as there.
- **To send further,** forward from the stack ([Forwarding to a remote](grafana.md#forwarding-to-a-remote)). With an address that does not count in `otlpEndpoint`, such as one on another machine, skyggn sends nothing: a toast in the thread says `skyggn: not sending`, once, and the pane's foot reads `not sending` where it has the room. A program at an address here, such as a tunnel or a collector of your own, can pass on all it gets, names among it: the groups do not apply there.
- **While sending fails**, for any reason but a redirect, the records wait, about 2,000 at most, and go in order once it works again.
- **A redirect** the address answers with is not followed, and stops skyggn's sending until the mod is loaded again; Claude Code 2.1.318 follows one ([Known limits](#known-limits)).
- **A name and password** in the address are kept as plain text in the settings file ([Security](../SECURITY.md#outbound-connections)). A remote's token does not belong there: `start --to` reads it from a file of its own, which `node scripts/grafana.mjs token` writes ([Grafana](grafana.md)).

## Reading the numbers

- **Tokens** are every token an agent's requests carried: input, cache reads, cache writes and output. Cache reads count in full, so this measures throughput, not price, and the main session's own are not included.
- **Quiet** means a running agent has shown no activity for `quietMinutes`. A tool still running is not silence, and neither is an agent the session lists as waiting.
- **Waiting:** an agent that answers while background work of its own still runs stays `●` until that work ends and it has reported.
- **An agent's time** is how long it has run; when one that had ended runs again, the time in between is left out.
- **Stale:** an agent outside the session's agent list that stays silent for `staleMinutes` shows as stopped, the same as one that was stopped, until a later step brings it back.
- **A second try:** when Claude Code starts a workflow agent again (it gave the agent up, a reply was throttled, or you pressed `r` in `/workflows`), skyggn is not told. The agent shows as stopped, or done after a throttled reply, and its workflow stays `●`, with **stop all**, until Claude Code says the workflow has ended.
- **Rate limits:** an agent the API rate-limits shows as failed, and its workflow ends `✕`, even if Claude Code's second run succeeds.
- **Stopped from `/workflows`:** one agent skipped with `x` shows as stopped. A workflow stopped or paused there reads `■` once nothing of it is at work; one stopped between two agents stays `●` until the main session's next turn ends.
- **A workflow shows** from its first agent on. Compaction and memory forks are not shown.
- **Tasks:** a task that ended with no word of how shows as `□`, and a task you stop from the pane shows as `■` at once.

## Known limits

What skyggn cannot tell or do. What is still to try is in [Still to do](still-to-do.md).

- **The backdrop** draws only in the Desktop app, on Claude Code 2.1.330 or later. On an older build the fold shows `this version draws no backdrop` in place of its menu.
- **The backdrop's layer:** by Claude Code's own description, the picture stands alone in an app that plays no layers, where the system asks for less motion, and when a layer fails, flashes or runs too slowly. The picture then stands still, also for an idea that moves with its layer off. With the labels at the pointer, or with `snow that gathers`, it then holds no figure, and two small squares of color can show at the window's top left corner; in a window under 980 pixels wide, or where the system asks for less motion, it holds labels of its own. To have the figures back, pick `its own` in `layer` where `snow that gathers` stands, then `in the picture` in `labels`. skyggn is not told which of the two you see.
- **Flicker:** in light mode a pointer rubbed fast to and fro across a moving part of the backdrop can make a small spot flicker. Pick `off` in `layer`, with the labels anywhere but at the pointer, or ask the system for less motion, and nothing answers the pointer.
- **About 2,000 agents:** finished agents stay until you clear them, and past about 2,000 a new agent gets no row and nothing says so, a stop from `/workflows` goes unseen, and a clear of that many may leave nothing to undo. In a long session, clear finished agents now and then.
- **An undo is lost** when the mod is loaded again (`/reload-plugins`, a new session) and when a demo is turned on or off.
- **A narrow terminal:** under 110 columns the pane above the prompt shows 6 to 12 rows. An opened row's buttons can sit below it, where only the mouse wheel reaches them.
- **A new Desktop thread** shows nothing above the prompt before its first message. If you add skyggn in the middle of a Desktop thread, that thread does not know `/skyggn`: use the open button.
- **The keyboard on Desktop:** after a click on a button in the pane, the keys stay there and the wheel can stop scrolling it. Click in the conversation to get them back.
- **The message box on Desktop** shows no `click here to type`: click in it to type.
- **`/resume` of an older conversation:** where skyggn kept nothing for it, it takes this thread's off and look fold presses.
- **Team and Enterprise logins**, and machines with managed settings: Claude Code's built-in guard [passes over the hook skyggn reads for a task's end](https://code.claude.com/docs/en/plugins/mods/admin#hooks-the-guard-passes-over). There a background task or a workflow run that ends without notice keeps reading as running.
- **A redirect on Claude Code 2.1.318:** skyggn stops its sending at a redirect from `otlpEndpoint`, but 2.1.318 follows it all the same, so there the records go where the redirect points, even to a host `otlpEndpoint` could not name, and an answer of 200 there counts them sent.
- **A web proxy:** where one is set for Claude Code (`HTTP_PROXY`, `HTTPS_PROXY` or `ALL_PROXY`, in capitals or in small letters) and `NO_PROXY` does not name this machine, skyggn sends nothing, since the proxy could carry its records away from here.
  - Add `localhost,127.0.0.1,::1` to `NO_PROXY`, and to `no_proxy` where it is set, then start Claude Code again. Entries stand apart by commas or spaces. An entry that is `*` alone counts too; one with a port, a suffix or a network does not.
  - skyggn sees only those variables, not a proxy that Claude Code may take from elsewhere, such as the system's own settings, an auto-config file or a launch flag.
  - By Claude Code's own description of the call skyggn asks with, most values that the settings set are left out in a background session whose folder is not trusted yet. skyggn may not be told of a proxy set there, and may send.
