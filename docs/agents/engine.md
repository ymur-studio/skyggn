The engine's rules for loading and state, what it tells a mod, how the mod keeps a thread's picks and its theme through a reset, and how the files under mod/hooks/ share state: read before you change a hook, an atom, what is stored, the theme, or how the mod reads the engine's events.

# The engine's rules

## Loading and state

### Atoms

- `read` and `update` need a literally named atom, so demo state is one `demo` atom and `change()` switches over literal real atoms.
- `$` can only be passed to named functions, not dynamic ones.
- A hook that throws or overruns is skipped and the call goes ahead. So the four gating hooks (`tool.call`, `prompt.submit`, `classic.Stop`, `agent.spawn`) keep no `.catch`, and a fault in skyggn lets the call go ahead. Their four validate warnings stand in `tests/known-warnings.txt`: a `.catch` added or a new gating hook changes them.
- A tagged atom's value crosses `state.set` as `{ shape, value }`. An untagged atom reads a value stored under a tag as that raw envelope.
- Tagged: `cards` (`cards-3`), `runs` (`runs-1`), `demo` (`demo-1`), `walk` (`walk-1`), `usage` (`usage-1`), `usageShown` (`usage-shown-1`) and `usageExtra` (`usage-extra-1`). The rest have no tag, `tasks` among them, so running tasks survive an upgrade.
- Adding or changing an atom's tag drops its stored value once: a new `cards` or `runs` tag drops the session's agents or workflows, a new `demo` or `walk` tag a demo or tour under way.
- New fields on stored records are optional and read with a default, and `session.start` cleans what an older version stored (`tidyKept` in `mod/hooks/changes.ts`).
- Every write to the agents' cards goes through one queue (`writeCards`), or two hooks overwrite each other.
- An agent's words come from the events already hooked: `agent.spawn`'s `prompt` (the card's `task`), `turn.step`'s `answer` (`said`) and `turn.complete`'s `answer` (its report, in the `reports` atom by agent id, the newest 50 (`REPORTS_KEPT`), so the cards stay small).
- Nothing is written per streamed chunk: each write of an atom redraws every hook that read it. None of an agent's words goes to `$.store`.
- A clear made by a press keeps what it forgot in the `undo` atom (untagged) for 30 s (`UNDO_MS`, in `mod/hooks/defaults.ts`), the last clear alone. The poller drops it once `UNDO_MS` has passed, and `/skyggn-clear`, `session.start` and a demo turned on or off drop it too (`dropUndo`).
- `undoKeptAt`, in the module's memory, spares the poller and every draw a read while there is no undo. An undo merges under what is there now: an id that came back is never overwritten (`undoClear` in `mod/hooks/changes.ts`).

### The options

- The options are in both manifests, `.claude-plugin/plugin.json` and `mod/.claude-plugin/plugin.json`, key for key the same (spec `plugin-folder`). They carry no `min` or `max`: one value that fails its `userConfig` field [keeps the whole hooks module from loading](https://code.claude.com/docs/en/plugins/mods/troubleshoot#options-do-not-fit-plugin-json-userconfig).
- `mod/hooks/options.ts` holds `refreshSeconds` from 1 to 60 (`refreshEvery`).

### The store

- `$.store` holds only the look fold's state and whether skyggn is off in a thread, and `mod/hooks/picks.ts` is the one file that calls it:
  - the presses and `off`, one list under one key by thread id (`look-picks-1`): the newest 200 threads (`PICKS_KEPT`), an id longer than `ID_KEPT` dropped;
  - the default for new threads, one record under a key of its own (`look-default-1`).
- A later version that changes what a key means writes a key of its own. How the picks are read is in `pane.md`, "The look fold's state".
- The store is one file in the config folder (`plugins/store/`) for each plugin id: `skyggn_skyggn-<hash>.json` installed by name, `skyggn_inline-<hash>.json` for every clone. It outlasts an update and an uninstall.
- So every clone on one config reads and writes the same file, and a check that loads a clone needs a throwaway `CLAUDE_CONFIG_DIR`.
- A reload that loads the mod again keeps the atoms and drops a theme the mod set. A resume in a new process loses the atoms; a stored value and the thread's id outlast it.
- One store serves every thread of the mod: a `get` in one live process reads what another has just stored, and a thread started later reads it at its `session.start`, before its theme is set.
- The store's write that checks what it holds (`ifVersion`) is missing on 2.1.318, so the mod does not use it. Two threads writing in the same instant can lose one of the two writes.
- A store file that is not JSON makes the engine throw on every get and set of it: the session starts clean, and the fold's saving does nothing and says nothing until the file is removed.
- The head comment of `mod/hooks/picks.ts` says when the store is read and written. Each write reads its key again just before, so an entry or a key another thread or a later version wrote is kept.

### Loads and reloads

- The *poller* is the one-second `$.clock.every` that the `session.start` hook starts (`mod/hooks/register.tsx`). Each tick it checks `loadedAt` for a reset, sweeps the cards against `$.agent.list()` (the *sweep*), sends what waits (`sendRecords`), writes `pulse` while a layer of the backdrop is drawn, and `gathered`, both before it asks for the agent list, and asks for a redraw where `clockSays` changed, when it drops an undo, and once a reset's picks are loaded again.
- The engine drops a mod's theme when the mod unloads, so `restore` sets it again at `session.start`; it makes no clear there.
- In a terminal, `/reload-plugins` runs `session.start` again only where a file of the mod changed in content. With none changed, or a file's time alone, an open thread reads no default another thread wrote since.
- A reload keeps the old module's timers until its in-flight hooks settle, so an old poller can tick beside the new one for seconds.
- `loadedAt`, a plain number with no tag written at `session.start`, lets a poller see that a newer load took over and stop, and, below its own time, that the state was reset under it. Every later version must keep writing it.
- Inside `session.start`, an atom read again after a long await can still give its value from before a write a command made meanwhile.
- So a pick's set in flight reads whether the thread is off from the module's memory (`markHidden` in `mod/hooks/backdrop.tsx`), and every turn off or on, `/skyggn`, `/skyggn-demo` and `/skyggn-walkthrough` await the start's read of the picks (`picksRead` in `mod/hooks/acts.ts`) before they read a pick.
- The help of `/skyggn` and `/skyggn-demo`, and a word a command does not take, read nothing kept and are answered at once.
- A command of a mod added in the middle of a Desktop thread is unknown to that thread: [the guide's Known limits](../guide.md#known-limits).

## The theme

Claude Code's theme is what the backdrop draws through (`mod/hooks/backdrop.tsx`, whose head comment holds these rules too); `canBackdrop` says whether the engine has one.

- A pick of an idea sets it (`pickIdea`) and replaces whatever theme stands, another mod's too. A pick Claude Code refuses changes nothing, and the menu shows what stands.
- A press that changes the backdrop's colors sets the theme again (`setAgain`); which presses do is in `pane.md`, "Presses that set the theme again".
- At a session's start `restore` puts back the thread's pick, else the default, else the setting.
- When skyggn is turned on, `putBack` puts the idea back where turning off took it away, or where the thread started off and so none was put back: an idea is then *owed*.
- `turnOff` clears the theme at a press of `off` and when skyggn is turned off in the thread, only while an idea skyggn set since it was loaded stands. A pick's set that answers while the thread is off is cleared too (`markHidden`).
- After a reset, `restoreAgain` puts the idea back only where an idea skyggn set stood before it or one is owed, and `pickedUp` clears it in a thread kept off or whose backdrop is `off`.
- Once Claude Code asks skyggn to draw another mod's backdrop, that mod's theme stands: `off`, `on`, a `/clear`, a `/branch`, a `/resume`, `backdrop colors` and `pane colors` set and clear nothing until an idea is picked again, and the fold's next drawing shows `off` (tests `backdrop-set` and `off-theme`).

## The look fold's picks through a reset

### A reset

- A `/clear` and a `/branch` reset the atoms, fire no `session.start` and move the session's id, and the module's clock (`$.clock.every`) ticks on over them.
- A `/resume` in the same process [resets every atom to its default and fires no `session.start`](https://code.claude.com/docs/en/plugins/mods/interface#keep-state) too.
- A thread's entry in the store is keyed by the session's id, which a `/clear` and a `/branch` move: the thread goes on under the new id.
- The poller reads `loadedAt` each tick: a value below this load's own time is such a reset. It then:
  - holds every turn off or on (`holdTurns`, at most `PICKS_WAIT_MS`);
  - marks the picks owed and lends the state the thread's presses and off as this load last held them, with what the state holds since over them (`owePicks`, then `lend`), so they hold while the reset's read is out, refused or never answers;
  - writes this load's time back.
- Then `keepAtMove` calls `pickUp`, which loads the store's entry for the session's new id where it holds one (a `/resume` of another conversation), else the thread's picks from the module's memory (a `/clear` or a `/branch`), with what was pressed or turned since over them.
- `pickUp` writes them under the new id where they hold anything or the store held an entry there, unless that entry is all they hold. Its comment, and those of `lend` and `pressedSince` in `mod/hooks/picks.ts`, say how a press since is told apart.
- Then `pickedUp` (`mod/hooks/acts.ts`) clears or puts back the backdrop, as "The theme" says for after a reset.
- `/skyggn off` and `on` load the picks first where they see a reset before the poller's tick; the comment in `turnSkyggn` says what a store that does not answer leaves.
- A `/resume` of a conversation the store holds nothing for cannot be told from a `/clear` without another hook, so it takes this thread's.
- That hook is `classic.SessionStart`, which [can load again a value a reset lost](https://code.claude.com/docs/en/plugins/mods/troubleshoot), and whose `source` [names the kind of reset](https://code.claude.com/docs/en/plugins/mods/interface#load-a-saved-value-again-after-clear).
- skyggn sees the reset in the poller instead, since where Claude Code's built-in guard loads, no `classic` hook of a user's mod runs ([the hooks it passes over](https://code.claude.com/docs/en/plugins/mods/admin#hooks-the-guard-passes-over)), and the poller runs there too.

### How a press or a turn off is saved

A *keeping* is one write of the thread's entry in the store's list (`keepPicks` in `mod/hooks/picks.ts`).

- A turn off or on goes into the module's memory before anything is awaited (`turnTyped`). A look fold press goes in once any reset that landed is seen, as it is written into the state, before its keeping awaits anything (`pressed` in `mod/hooks/acts.ts`, then `pressMade`). So a reset at any later point lends either.
- A turn asks the session's id before its write, and a press as it is made (`askTurnId`).
- Keepings read and write the list one after another (`listed`), so each one not refused or given up, and that meets no reset, writes its own id's entry over the list as the earlier ones left it.
- A write given up at its bound may still be taken by the store later. Where another write of the list was taken meanwhile, the thread's entry is then written again (`lateWrite`).
- The follow of a moved id asks no keeping under an id that a write of the list is still out under, for `OUT_LAPSE_MS` at most (`outUnder`).
- While a reset is owed, or once one landed since a keeping's id was asked, it writes nothing of what the state holds. A turn's or a press's entry then goes under the id it asked before that reset, with the thread's picks as this load held them then (`keptAtReset`).

### What a reset does not hold

The design leaves these cases open. Each is known, so none is a new bug to fix on its own.

- An id ask (`askTurnId`) answered once a `/clear`, a `/branch` or a `/resume` has moved the id gives the new id, so its keeping writes nothing (`keptAtReset`). After a `/clear` or a `/branch` the turn or press goes with the thread under its new id, and a later `/resume` of the old id comes back without it where the store holds an entry for it; after a `/resume` it is kept for neither.
- After a `/clear` or a `/branch` and then a `/resume` back: a turn or a press whose id ask answers, or whose keeping is made, only after both have loaded writes nothing, and the resumed conversation, where the store holds an entry for it, comes back without it.
- `/skyggn off` or `on` asks its id only after `turnSkyggn`'s wait on a reset's read, so a second `/clear` or `/branch` in that wait puts its entry under the second's conversation.
- A late write of the list is followed under the session's id as it is then (`keepPicks`), not under an earlier id a `keptAtReset` write took meanwhile. Where the store is slower than the bound and a reset lands first, a later `/resume` of that conversation can come back without the newer press, off or on.
- Two resets before one tick loads the first count as one (`owePicks`), so a `/resume` and then a `/clear` or a `/branch` within the same second can leave the resumed conversation with this one's look.

### The bounds

- Every ask of the store or of the session's id in `mod/hooks/picks.ts` is given up at 3 s on the module's clock (`PICKS_WAIT_MS`, `inTime`, whose give-up is a `NoAnswer`, which `givenUp` tells from a refusal) and counts then as refused:
  - a start's reads (the default, then the thread's list and its id), so a store that does not answer holds a start, and every hook after skyggn's, at most that bound for each;
  - a reset's id and read, where the reset then stays owed, the lent picks stay in the state, and a later tick asks again.
- Given up at the same bound:
  - the theme's set at a put-back (`restore`), which still counts as drawn if it answers later, and its clear (`turnOff`), which counts from the send, in `mod/hooks/backdrop.tsx`;
  - `/skyggn-grafana`'s ask of the id;
  - the sweep's ask of the agent list, whose comment in `mod/hooks/register.tsx` says what a give-up and a refusal skip.
- The figures' ask is bounded as `usage.md`, "Asked" says. The sending's asks and its POST are bounded as `telemetry.md`, "Every ask of the id" and "Sending" say. A start's ask of the session's folder (`askRoot`) is bounded as `telemetry.md`, "The session: id, folder and pick" says.
- Each command's register at a start, and the pane's open at `/skyggn`, at a press, at `/skyggn-demo` and at `/skyggn-walkthrough`, are waited for at most the same bound (`within` in `mod/hooks/acts.ts`), which then goes on.
- So `/skyggn off` or `on` waits up to 3 s for each ask it waits on: the picks read again after a reset, the session's id, the theme's clear or put-back, and the store's asks for its own keeping and each one ahead of it.
- The thread's state, read and written through `read` and `update`, has no such bound: where those stop answering, `/skyggn off` or `on` waits as long as they take.
- Each bound (`inTime`, `answerBy`, `within`) changes only what happens when no answer comes. A refusal goes through as it came: a refused open fails the command or the press that asked for it, and a refused register ends the start with no command after it registered.
- The access spec holds every other awaited call on the engine in `mod/hooks/` to one of these bounds. `UNBOUND_CALLS` in `scripts/specs/access.spec.mjs` names each call left without one, with why: a new await is bounded, or listed there.
- A new call type that reaches past Claude Code's own state and screen is said by a bullet of [What it can reach](../../README.md#what-it-can-reach-and-how-to-check) (`REACH` in `scripts/specs/docs-pins/readme.mjs`); any other is placed in `NO_REACH` with what it reaches. Spec `docs` fails until one holds it.

## What the engine tells a mod, and what it does not

- Tools start while a response still streams, so "no tool is running" is only sure at the next request.
- Workflow agents are never in `$.agent.list()`, so the sweep ends a running card that no list names once it has been silent past `staleMinutes` (`staleMs`, in `swept` in `mod/hooks/changes.ts`), marked `presumed`; a later step brings it back.
- A subagent's `turn.complete` is fired without being awaited, so the mod's clock there trails the engine by a few milliseconds.
- A new agent's first request is heard after its spawn's `next()` resolves, before the mod has written its card, so a request heard while a spawn is under way is decided when the spawn lands. The engine may hold a spawn a few seconds for prompt-cache warm-up.
- Claude Code starts a workflow agent again under a new id, with no spawn event, when its stall watch gives it up, and a while after a throttled reply; the second try's first request comes just after the first was cut. `scripts/workflow-check.mjs` plays both with a scripted model.
- `THROTTLE_MS` (45 s) is how long Claude Code waits before it starts a throttled workflow agent again. Its log names such a retry `throttled response`, and the second run's label ends `(throttle-retry)`: compare the two times there when a build changes.
- The mod ties a loop no spawn named, at its first request, to the closest cut within `RETRY_MS` in `mod/hooks/constants.ts`, or to a throttled agent whose `THROTTLE_MS` wait has just run out (`takeOver` in `mod/hooks/changes.ts`). These ties live in the module's memory and are lost at a reload.
- In `/workflows`, a stop or a pause sends no notification. A resume asks the model to call Workflow again with `resumeFromRunId`, and the run keeps its id.
- TaskStop answers `Task … is not running (status: killed|completed|failed)` while it still holds an ended task, and `No task found with ID: …` once the next prompt has let it go, both wrapped in `<tool_use_error>`. `endedAs` in `mod/hooks/changes.ts` reads both, so a change of wording breaks the stop's toast.
- A task notification without `<status>` is about a task still running, except a monitor's deadline notice. A task stopped from the pane gets no notification.
- An agent that answers while its own background work runs is listed as `waiting`, and reports only when that work ends.
- What the backdrop's layer is told of the session is `pulse`, which only the poller writes, and only on a change (test `backdrop-live`):
  - `busy`, how much is at work (`busyOf` in `mod/hooks/view.ts`): a quarter for the main turn and a quarter for each agent, 1 at most. A quiet agent and a held one count for nothing.
  - The main turn is at work from its first request until it ends, whatever the reason, or a `/clear`. A load in mid-turn says rest until the main turn's next request.
  - `isAsking`, a wait: a call of `AskUserQuestion` that is no agent's is open, the main turn's or one asked with no turn at work. It ends at the answer, at a question that fails, at the turn's end and at a `/clear`; of two open, the last to end ends it. One asked with no turn at work stands until its answer or a main turn's end. An agent's own question is no wait.
- What has gathered in a thread is `gathered`: the minutes it has been open and the turns that ended in it (`mod/hooks/gathered.ts`; tests `refresh`, `backdrop-live`).
  - The time the machine slept is left out: a gap of over a minute between two ticks counts for nothing. A turn of the main loop that made a request counts, a stopped one too, and an agent's does not. Both go on counting while skyggn is off in the thread.
  - The poller alone writes it, whatever is drawn: at a turn's end and each quarter of an hour, and never less than what stands there. The Backdrop hook alone reads it for a drawing, and only for a layer that is told it.
  - The count is in the module's memory too. A `/clear`, a `/branch` and a `/resume` in the same process empty the atom and a reload the memory, so each brings the other back, and a conversation resumed so goes on from this one's count. A new process starts at nothing, a resume in one too.

## How the files under mod/hooks/ share state

- The engine's state scan takes a direct `read` or `update` of an atom only from a `const` of the same file: one imported, or handed to another file's function, fails validate.
- Validate does not notice two files declaring one atom differently, so `scripts/specs/atoms.spec.mjs` holds every declaration of an atom to the same text.
- So a file declares, in a plain `const` of one line named as its key (plugin `skyggn`), each atom it reads or updates directly and no other. A default given by a name is taken as it is from `mod/hooks/defaults.ts`, which makes it once; a literal default needs none. An atom is never exported or passed to another file's function.
- `atom`, `read` and `update` are taken from `claude-code` under their own names and only called; the atoms spec holds this. A new atom also needs its key in `mod/types/index.d.ts`.
- What is on show (the `View` keys) is read through `currentView` or `currentWords` and written through `change` (`mod/hooks/state.ts`), so a demo's copy takes it. A direct read or update of one of those atoms is of real state alone.
- An atom's comment stands at one of its declarations, where its meaning lives; the others carry none. Search for `key: '<name>'` to find it.
- No file under `mod/hooks/` imports `mod/hooks/register.tsx`, and the imports under `mod/hooks/` have no cycle (`scripts/specs/imports.spec.mjs`), so each file may use at load what it imports. `mod/hooks/register.tsx` re-exports every name the tests import from it, so a move between files changes no test.
- A module `let` lives with what assigns it, and another file sets it through a function and reads it as a live import: `limits` (`setLimits`), `look` (`setLook`), `undoKeptAt` (`setUndoKeptAt`), `paneDrawnAt` (`setPaneDrawnAt`).
- A `/clear`, a `/branch` and a `/resume` in the same process put every atom back to its default and keep every module value; a reload keeps the atoms and starts every module value anew. A value kept beside an atom must hold after both: `resettable` in `tests/harness.tsx` plays a reset.
- `const PANE = 'skyggn'` is written in `mod/hooks/constants.ts` and again in `mod/hooks/pane.tsx`, since the state scan reads the `Pane` hook's filter only from a const of its own file. The atoms spec holds the two equal.
- `mod/hooks/export.ts` makes no `$` call; its head comment says why.
