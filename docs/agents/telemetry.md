What Claude Code exports and what skyggn sends of its own, with the privacy rules and the call site of each: read before you change `mod/hooks/export.ts`, `mod/hooks/records.ts`, a record, the session's point, or any call that reaches the network.

# Telemetry

## Where things are

- `mod/hooks/export.ts`: skyggn's own records, pure: which subjects are due, each record's attributes, what waits while sending fails, the OTLP body (`bodyOf`), the session's point (`pointBody`, `metricsOf`), and what `/skyggn-grafana` says (`grafanaSays`).
- `mod/hooks/records.ts`: the outbox (`outboxTo`), the session's id (`askId`) and folder (`askRoot`), whether a web proxy could carry what goes (`askProxied`), the sending the poller calls (`sendRecords`), the session's point (`sendPoints`), and the bounds on each ask and POST (`answerBy`, `ID_WAIT_MS`, `POST_WAIT_MS`).
- `mod/hooks/register.tsx`: where each of those calls stands, the `/skyggn-grafana` command among them.
- `exportKeys` in `scripts/lib/grafana.mjs`: the env that turns Claude Code's export on, and skyggn's options, as the stack's command writes them.
- `scripts/probes/wire-capture.mjs`, run by hand: every key a real `claude` sends, written to `<out>/keys.json`.
- Tests: `export`; specs `access` (each call site) and `grafana-contract`.

## Words

- *Demo* is the pane's fake agents only. Grafana's made-up session is the *sample* (`node scripts/grafana.mjs sample`, the dashboards' **Sample** menu, `var-sample=shown`, ids starting `sample-`).
- *Export* is Claude Code's own exporter only (`No engine export`). The mod's is *sending* (the foot's `sending ✓ / ✕` and `not sending`, which stands for an address that does not count or a web proxy, and `/skyggn-grafana`) or *skyggn's records*.
- **All tokens** is the engine's count of every request; **Tokens** is what an agent or a workflow used, as the pane counts.
- **Asked you** (column **Held**) is a permission prompt; *waiting* is skyggn's state of an agent held on its own work.
- File, function and atom names (`grafana-demo.mjs`, `demoPayloads`, `exported`) and the attribute `agent.name` keep their names: these words are for what a person reads.

## What never leaves

- Never `task`, `said`, tool lines or command lines, whatever the options: the first privacy rule of `CLAUDE.md`. The head comment of `mod/hooks/export.ts` says it at the source.
- The mod sends to an address on this machine alone, whatever the scheme: `endpointOf` judges the host a URL parser reads, against `LOOPBACK`. The check is on the address and not on the keys, so a new key or option cannot get past it. `skyggnSends` in `scripts/lib/grafana.mjs` is its copy for `status`, and spec `grafana-stack` holds the two equal. An address that is given and does not count (`otlpGiven`) shows as `not sending` at the foot, and the thread says so in a toast ("Flips and redirects" has when).
- Nothing goes while a web proxy could carry it. Before each POST of records and each point alone, `askProxied` in `mod/hooks/records.ts` asks the engine for `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY` and `NO_PROXY`, each in capitals and in small letters, all eight inside one bound of 3 s (`ID_WAIT_MS`). A point that follows an answered POST goes under that POST's ask.
  - `isProxied` in `mod/hooks/export.ts` judges the answers: a proxy variable that holds anything counts, whatever the address's scheme, unless each of `NO_PROXY` and `no_proxy` that is set has an entry that is the address's host, or `*` alone. Entries stand apart by commas and spaces, and nothing else separates them. A port, a suffix or a network does not count, whatever the engine makes of it: a needless stop is mended in one line, and a record at a proxy cannot be taken back.
  - Only a yes or a no is kept, in the module's memory (`limits.proxied`), for the foot, the toast, the replies and the limit on what waits. The sending never rests on it: it asks again each time, a minute on while a proxy stops it (`RETRY_MAX_MS`). A value goes into `isProxied` and nowhere else: none is kept, shown or sent.
  - It sees only what the engine answers for those variables: not a proxy that Claude Code may take from elsewhere, and in a background session whose folder is not trusted yet maybe not one that the settings set ([Known limits](../guide.md#known-limits)).
  - `isProxied` in `scripts/lib/grafana.mjs` is its copy, for what `status`, doctor, `on` and `start` say of the settings file (`stack.md`), and spec `grafana-stack` holds the two equal.
- An ended agent's report goes, as `found`, only when `otlpReports` is exactly `true` beside an `otlpEndpoint` that counts (`reportsOn`), and `sendRecords` reads the `reports` atom only then. A running agent's report goes nowhere.
- A report's digest goes in `told`, so a report that lands after the end sends the record once more, and a reload sends it no more.
- The engine checks an option's type against `userConfig` before the mod loads: `"otlpReports": "true"` or `1` makes the whole mod fail to load (`options do not fit plugin.json userConfig`). So `on --reports` writes the JSON `true`.
- A workflow agent given no label is named by Claude Code with the start of its prompt, which `agent.spawn`'s `description` holds. The pane shows it; skyggn's records send such an agent's type instead (`agentName`), so no prompt goes out.
- A task with no description goes by its kind (`taskRecord`).
- `mod/hooks/export.ts` makes no `$` call: every call is in `mod/hooks/register.tsx` or a file beside it (its head comment says why).
- Never sign in a made-up account where the network can leave the machine. The wire-capture probe signs a throwaway `claude` in with a made-up `oauthAccount` and `CLAUDE_CODE_OAUTH_TOKEN`, so it runs itself in a network namespace with loopback alone (`unshare -rn`, then `unshare -U` back to the same uid).

## Claude Code's export

- Claude Code exports metrics, events (OTel logs) and, with `CLAUDE_CODE_ENHANCED_TELEMETRY_BETA=1` beside `OTEL_TRACES_EXPORTER`, traces. Its env must be in the shell or in the `env` block of Claude Code's user settings: a project's `.claude/settings.json` turns nothing on.
- A build may have no default protocol, so `exportKeys` sets `OTEL_EXPORTER_OTLP_PROTOCOL`. Metrics are delta unless `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=cumulative`, which it sets too.
- Keep `DISABLE_TELEMETRY=1` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` in every check (`sessionCommand` in `scripts/lib/session.mjs` sets both): they do not stop the export, and without them the engine reaches for Anthropic hosts and GitHub.
- Claude Code names its export (`service.name`) `claude-code`. A build may name it `claude-code-desktop` when the Desktop app starts it or `CLAUDE_CODE_ENTRYPOINT=claude-desktop` is set; the stack takes any name of the family (`collector.md`, "Claude Code's family").
- A Desktop build may send `feedback_survey` when the app shows its session survey. An answered survey could carry words the person typed, so the contract places it and its keys in `detail`, and a remote is sent it with `detail` on (`docs/what-leaves.md`).
- The contract places `claude_code.commit.count` in `detail` and has it need `sessions`, since it adds up per session, so a remote is sent it with both on (spec `grafana-contract`).
- Ids are on events and spans only, never on metrics: `agent_id` on everything inside an agent (absent in the main loop), `parent_agent_id` only for an agent an agent spawned, `workflow.run_id` on a workflow agent's records, and `workflow.name`, the script's name only with `OTEL_LOG_TOOL_DETAILS=1` (else `custom`). `session.id` is on every record, point and span.
- `subagent_completed` is sent only for Agent-tool subagents that finish: never for workflow agents, failed or stopped ones. Its `total_tokens` is the last request's.
- The Agent call's description (the card's label) and background tasks are exported nowhere: skyggn's own records carry them.
- The joins: card id = `agent_id` = a subagent span's `gen_ai.conversation.id`; card `parentId` = `parent_agent_id`; run id = `workflow.run_id`; `$.session.id()` = `session.id`. The dashboards and the Grafana check rest on them (`stack.md`, "The Grafana check").
- On 2.1.330 a subagent's spans hang under its Agent call's `claude_code.tool.execution`, and a workflow agent's under the Workflow call's; Claude Code's monitoring page draws them under `claude_code.tool`, its parent. Claude Code makes no agent or workflow span.
- `/exit`, TERM and HUP flush the export; KILL loses it.
- The engine puts its identity keys on every metric point, event and span; on 2.1.318 and 2.1.330, with a made-up sign-in, none is on the resource, scope, span event or link. A person's own key in `OTEL_RESOURCE_ATTRIBUTES` is on the resource, and the door cleans the resource too. Their names are in [Who you are stays out](../grafana.md#who-you-are-stays-out), and the door's rule in `collector.md`, "Identity at the door".
- With an API key only `user.id` comes; the rest come from a signed-in account. `OTEL_METRICS_INCLUDE_ACCOUNT_UUID=false` takes the two account ids off all three signals, and nothing else.
- Span status messages hold the API's error text whole, and `user_prompt` on interaction spans is the prompt, not identity.

## The session: id, folder and pick

- A load is given the folder the shell is in: `session.start`'s `cwd` is `$.session.cwd()`, which a `cd` in a Bash call moves, and a reload after such a `cd` hands the moved folder.
- So a load asks `$.session.root()` once, at `session.start` and only with an outbox, in one function (`askRoot($, outbox)`), from which only the folder's last segment leaves; the access spec pins both. The session's project is that last segment.
- `$.session.root()` stays the folder the session opened in through a `cd`, a reload and a `/clear`, so a session's project changes only when its root's name does.
- When the call fails, gives nothing or has no answer in 3 s (`answerBy`, `ID_WAIT_MS`), the last segment of `session.start`'s `cwd` applies, with the kept project.
- A project is one line with no double quote (`projectOf`, whose comment says why): control characters, U+2028 and U+2029 in the folder's name become spaces, and `"` becomes `'`.
- A session whose record went out under another project, or with none kept, sends its own record once more with the new pick, its start unchanged. `told` keeps the new project and the start in that session's entry, together or not at all (`toldKept`, `keptOf`).
- Session state does not outlive the process: a resumed session in a new process (as Desktop gives a thread resumed after standing idle) starts with nothing delivered, and sends its record again with the resume's time as its start.
- The session record carries `session.pick` (`pickOf`): its start as `YYYY-MM-DD HH:MM`, the project when known, ` | `, then the id (`2026-01-02 03:04 shop | abcd1234-…`), so sorted as text it is sorted by time.
- The time is the machine's local time, as `Date` gives it (`zoneAt`); with no offset to be had the pick is UTC, ending in `Z`. The test kit ignores `TZ`, so a test that pins a pick works the expected time out with the kit's own Date.
- Every record skyggn sends carries, after `event.name` and `session.id`, the session's `project` (when known), `session.pick` and `session.started_at` (ms): the values the session's own record has, worked out for each record's own id as its POST is made (`bodyOf`'s `named`).
- In Loki they are `project`, `session_pick` and `session_started_at`: the mod's contract with the dashboards.
- Nothing else is on every record: no path and no word of an agent's.

## Sending

- A *subject* is one session, agent, workflow run or task. Its record's *signature* (`sig`) is what of it a person would call a change (`SESSION_SIG` for a session). Each tick `sendRecords` puts on the waiting list a record for each subject that is due (`isDue`, below), and the `told` atom holds what was last delivered of each.
- `sendRecords` reads the real atoms alone, so nothing of a demo is ever sent.
- `$.http.fetch` has no timeout option: the engine gives up after 30 s. Bodies over 4,194,304 characters are refused. In the kit, `on('http.fetch', …)` fakes it.
- The fetch is never awaited, so the poller sweeps meanwhile. An unawaited fetch costs the hook that fired it nothing, and a reload or an exit drops its `.then` while the request has already gone, so a record can be sent twice.
- skyggn's sending gives a POST up at 35 s on the module's clock (`POST_WAIT_MS` in `mod/hooks/records.ts`), past the engine's own 30 s, so one that never settles counts as failed and frees the sending.
- Every fetch in `mod/hooks/` passes `redirect: 'manual'` (the access spec pins it; its init is written `as HttpInit`, since 2.1.318's types have no `redirect`): a build that honors it answers with the 3xx itself and follows none, and 2.1.318 follows the redirect all the same and answers with the other host's answer, whose keys are `status`, `ok`, `headers` and `text` alone, so nothing tells a redirect there.
- A POST takes at most `BATCH` records, oldest first, one POST at a time. Only a 2xx marks them delivered, and `told` marks a subject by what was last delivered of it.
- Test `export` holds a full POST (`BATCH` records) under a tenth of the engine's limit, and one of the largest ended agents under a quarter.
- After a failed POST the next waits `RETRY_MS` in `mod/hooks/export.ts`, doubling up to `RETRY_MAX_MS` (`backoff`).
- A subject adds a record when its signature changes, or while at work when its figures moved and `PROGRESS_MS` has passed since its last record, sent or waiting, so a stack that is down does not add one per tick.
- A field joins its record's `sig` when a change of it is a change of state, or `figs` when it is a figure: `isDue` compares those, a session's project and an agent's report alone, so a field in neither goes out only with another change. A widened `sig` differs from every one `told` holds, so each subject goes once more after the update.
- While a send fails, or a web proxy stops the sending, what waits is a list in the order noticed, each record with its own time, held to 2,000 (`WAITING_KEPT`): past that the oldest goes and is counted (`trimmed`, whose comment says what a subject is then owed).
- The limit holds only after a failed answer or while a web proxy stops the sending, so nothing is dropped while sending works or while the first POST has had no answer yet. Even then the records in the POST that is out and each session's own record are never dropped, so more can wait for a while.
- Each waiting record keeps the session id of the first POST tried after it was noticed, so a `/clear` while sending fails moves only what was noticed since the last try to the next session.
- The list lives in the module's memory: a reload loses it, and each subject's current state goes instead.

## The session's point

- A session's point (`skyggn.session.info`, value 1; the session's id, pick, project and start as attributes) goes to the records' own address with `/v1/metrics` in place of its `/v1/logs` (`metricsOf`), at most once a minute for an id (`POINT_MS`, `pointed`), never awaited.
- Its answer is read for two things. Any other answer touches nothing: not the foot, the `exported` atom, the toasts or `/skyggn-grafana`.
  - A redirect stops the sending as one answered to a POST of records does (below).
  - A 2xx ends a last answer kept as not good (`pointArrived`), as a load whose address did not count, or a web proxy, leaves it: only while no record waits, no POST of records is out, the last one of this load did not fail and no redirect has stopped the sending. A thread with no last answer kept (`at` 0) is left as it is.
- It goes after a POST of records is answered 2xx, for each id in that batch, and also while the session is at work with nothing to send.
- At work means one of six hooks heard the session since its last point (`prompt.submit`, `turn.step`, `tool.call`, `turn.complete`, `classic.Stop`, `agent.spawn`), or a card or a task of its own is running. The hooks note it with `stir()`, a count in the module's memory (`outbox.stirs`): nothing written, nothing asked.
- A changed id (a `/clear`) sends its own record first, and its point once that is delivered.
- No point goes alone while any record waits or while the last POST of records in this load failed (`isPointing`).
- One edge: a session working in its main thread alone, with nothing waiting, goes on sending its point once a minute to a stack that went down after its last delivered POST.
- The access spec pins the two fetches (`out.url`, `out.points`) and `stir`.

## Every ask of the id

- The session's id is asked in one function, `askId($)` in `mod/hooks/records.ts`. The access spec pins every call and where each stands.
- A `/clear` or a `/branch` moves the session's id and fires no `session.start` (`engine.md`, "A reset"), so the sending asks the id before each POST, and a new id sends its own session record.
- The sending asks it before each POST of records, and at most once a minute for a point while the session is at work with nothing waiting. Each ask is given up at 3 s (`ID_WAIT_MS`, `answerBy`) and asked again at the next tick, or, for a point's, a minute on unless records come to wait sooner (`askedAt`). It comes after the ask for the proxy variables ("What never leaves"), and not at all while a web proxy stops the sending or that ask fails.
- `/skyggn-grafana` asks it only with an outbox and `grafanaUrl` set, given up at 3 s (`inTime`); where that gives no id, it takes the outbox's last id (`out.sessionId`).
- With `otlpEndpoint` empty, or holding an address that does not count, there is no outbox: nothing is sent, and neither of these asks the id.
- The look fold's keeping (`mod/hooks/picks.ts`) calls it at a start only when the store holds a list and the thread holds no press, at each press in the fold, when skyggn is turned off or on in the thread, and at each tick of the poller while the thread is off, to follow the id where a `/clear` moves it, or after a reset of the state, to load the thread's presses again (`keepAtMove`).
- The keeping puts the id only into the store, a file on this machine.

## /skyggn-grafana

- `/skyggn-grafana` reads the same `exported` atom as the foot, fetches nothing, and shows an address with everything from `//` to its last `@`, the name and password it may hold, as `***` (`shownAddress` in `mod/hooks/export.ts`): an address that counts holds no `\` and no `@` after its first `/` past `//` (`addressOf`), so what follows that `@` is the host a URL parser reads.
- `export.test.tsx` holds what the command says.

## Flips and redirects

- A flip in how sending goes is said once with a toast (`flipped`), in fixed words: `skyggn: sending fails` when a failure follows a success or is the first answer of all, `skyggn: sending again` when a success follows a failure. Never one per failed attempt, and a demo has no say in it: the real state's alone.
- While the thread is off (`isOff`, handed to `sendRecords` as `quiet`) a flip is written to `exported` with no toast, so it is not said once the thread is on again; `/skyggn-grafana` still tells it.
- A flip is written with the `exported` atom, so a reload does not say it again.
- An address that is given and does not count, or a web proxy that could carry the records, is said with `skyggn: not sending` (`refused`, called by the poller): in a thread with no answer yet, and at each change from sending to not sending. `exported` is written as not ok, so a reload says nothing more while it stands. A thread whose last answer was a failure is not told.
  - Once that is mended, `sending ✓` waits for a first good answer, to a record or to a point. The toast `skyggn: sending again` comes with it where the mark was kept, which is in the same process: a reload keeps it, and a new start of Claude Code has none.
  - It waits for the start's read of the thread's picks (`picksRead`) and while a demo is on show. A thread that is off is not told, then or later.
  - A `/clear` loses the atom: the load at work writes it again and says nothing.
- An ask for the proxy variables that fails, or has no answer in its bound, sends nothing. With records waiting it counts as a failed send: its flip is said (`flipped`), and it is tried again at the pace of one. For a point alone nothing is said, and it is asked again a minute on.
- A redirect, answered to a POST of records or to a point, is a failure that stops the sending until the mod is loaded again (`out.redirected`): nothing more is sent, nothing retried and no point, its flip is said as a failure's is (`flipped`), and `/skyggn-grafana` says `not sending: otlpEndpoint answered with a redirect, which skyggn does not follow` (`export.test.tsx`).
- A POST that was out at the redirect and is answered later flips nothing: a 2xx still marks its records delivered, but neither the foot nor a toast says the sending goes again.

## A new record or attribute

A new record or attribute is listed first in the contract, `grafana/contract/records.v1.json`, with its class and its place (its group, two groups joined by `+`, with its record, `always`, `words`, `never` or `label`), which decides what a remote gets: its rules are in `collector.md`, "Its rules", and what each group sends in `docs/what-leaves.md`. [Sending the same shape from another tool](../grafana.md#sending-the-same-shape-from-another-tool) lists by hand the keys another tool sends, and no spec holds that list: add a new key a panel reads there too. The stack's own rules are in `stack.md`, "Its rules".
