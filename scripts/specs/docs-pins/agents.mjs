// The pins of the pages under docs/agents/: the words scripts/specs/docs.spec.mjs holds them to, each list joined
// there with every other page's in the order written here. IDENTITY is scripts/specs/grafana-identity.spec.mjs's.

// What the pages under docs/agents/ opt into, each off until set here and holding for every one of them: FLAGS in
// scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// a bound, what a check or the design rests on, or a claim kept no wider than it is true. Its argument holds the values
// built from the code.
export const says = ({ REDIRECT_SAID }) => [
  { file: 'docs/agents/collector.md', says: "so a line pasted with it in that time never reaches the shell (`more` refuses it), and a line that comes later is the shell's", why: 'the token: what the moment after Enter covers' },
  { file: 'docs/agents/testing.md', says: 'so a clause runs on past `, about <figure>`', why: "the download check's clause" },
  { file: "docs/agents/engine.md", says: "The options in `.claude-plugin/plugin.json` carry no `min` or `max`", why: "the options: no min or max" },
  { file: "docs/agents/engine.md", says: "a value below this load's own time is such a reset", why: "the poller: a reset read from loadedAt" },
  { file: "docs/agents/engine.md", says: "A `/clear` and a `/branch` reset the atoms, fire no `session.start` and move the session's id, and the module's clock (`$.clock.every`) ticks on over them.", why: "the poller's clock over a /clear and a /branch, which the poller's reset rests on" },
  { file: "docs/agents/engine.md", says: "A `/resume` of a conversation the store holds nothing for cannot be told from a `/clear` without another hook, so it takes this thread's.", why: "the poller: a /resume of a conversation with no entry" },
  { file: "docs/agents/engine.md", says: "skyggn sees the reset in the poller instead, since where Claude Code's built-in guard loads, no `classic` hook of a user's mod runs", why: "the poller and not classic.SessionStart, which the guard passes over" },
  { file: "docs/agents/stack.md", says: "`another site` plays a web page of another site", why: "the Grafana check's another site proof" },
  { file: "docs/agents/stack.md", says: "Where a file `on` made, its mark no longer counting, still sends to this stack, the copy is that file with this command's keys taken out: what others wrote, never this command's values.", why: "the copy of a file on made that someone else changed since (writeSettings)" },
  { file: "docs/agents/pane.md", says: "shows a sample of each but the accent in two pieces kept whole", why: "the bars' key: no sample of the accent" },
  { file: "docs/agents/pictures.md", says: "`LEGEND_TOP` stands beside the key (`leg-key`) in the wrapping Box `leg-bars` while the line ends with `max`", why: "the bars' max beside the key" },
  { file: "docs/agents/stack.md", says: "a sum of the rendered configs that service reads (`grafana.ini` and `provisioning/` for Grafana, its own file for each other) and of its argument list (`nativeSumsOf`)", why: "the native sum: configs and arguments" },
  { file: "docs/agents/stack.md", says: "A service started before the sum was written is judged by the rendered configs in the data folder and the arguments it would be started with now.", why: "the native sum of a service started before it was written" },
  { file: "docs/agents/stack.md", says: "(each tail from two minutes before the session started, read for 3 s; one that opens counts only where Loki closes it with its limit on tails)", why: "another site: each tail's start, its wait and its close" },
  { file: "docs/agents/stack.md", says: "Each tail and each ask of a port carries that page's Origin, and each preflight its method and headers too (`originAsks`).", why: "another site: the Origin on each ask" },
  { file: "docs/agents/telemetry.md", says: "and shows an address with everything from `//` to its last `@`, the name and password it may hold, as `***` (`shownAddress` in `hooks/export.ts`): an address that counts holds no `\\` and no `@` after its first `/` past `//` (`addressOf`), so what follows that `@` is the host a URL parser reads.", why: "/skyggn-grafana: the address shown, for the agents" },
  { file: "docs/agents/telemetry.md", says: "or after a reset of the state, to load the thread's presses again (`keepAtMove`)", why: "the id asked after a reset of the state" },
  { file: "docs/agents/stack.md", says: "A name and password in an address, its query string and its fragment are printed as `***` everywhere (change, clash, kept and status lines; `hideSecrets`): for the name and password, everything from `//` to the last `@` where the value is an address (they may hold an `@`, a `/` or a `\\`), and to the last `@` before a blank or a double quote where an address stands inside other text.", why: "the command: what it prints of an address, for the agents" },
  { file: "docs/agents/stack.md", says: "`up` and `start` apply configs and arguments changed since the stack started", why: "up and start: configs and arguments changed" },
  { file: "docs/agents/telemetry.md", says: "skyggn's sending gives a POST up at 35 s on the module's clock (`POST_WAIT_MS` in `hooks/records.ts`), past the engine's own 30 s, so one that never settles counts as failed and frees the sending.", why: "the fetch: a POST's bound past the engine's own" },
  { file: "docs/agents/telemetry.md", says: "Every fetch in `hooks/` passes `redirect: 'manual'` (the access spec pins it; its init is written `as HttpInit`, since 2.1.318's types have no `redirect`): a build that honors it answers with the 3xx itself and follows none, and 2.1.318 follows the redirect all the same and answers with the other host's answer, whose keys are `status`, `ok`, `headers` and `text` alone, so nothing tells a redirect there.", why: "the fetch: redirect manual, and what a build that honors it and 2.1.318 each do" },
  { file: "docs/agents/telemetry.md", says: "Its answer is read for a redirect alone, which stops the sending as one answered to a POST of records does (below); any other answer touches nothing", why: "the point: its answer read for a redirect alone" },
  { file: "docs/agents/telemetry.md", says: "Each ask is given up at 3 s (`ID_WAIT_MS`, `answerBy`) and asked again at the next tick, or, for a point's, a minute on unless records come to wait sooner (`askedAt`).", why: "the id's asks: the sending's bounded" },
  { file: "docs/agents/telemetry.md", says: "`/skyggn-grafana` asks it only with an outbox and `grafanaUrl` set, given up at 3 s (`inTime`); where that gives no id, it takes the outbox's last id (`out.sessionId`).", why: "the id's asks: the command's bounded" },
  { file: "docs/agents/telemetry.md", says: "A redirect, answered to a POST of records or to a point, is a failure that stops the sending until the mod is loaded again (`out.redirected`): nothing more is sent, nothing retried and no point, its flip is said as a failure's is (`flipped`), and `/skyggn-grafana` says `" + REDIRECT_SAID + "` (`export.test.tsx`).", why: "the flip: a redirect stops the sending, and the command says so" },
  { file: "docs/agents/telemetry.md", says: "A POST that was out at the redirect and is answered later flips nothing: a 2xx still marks its records delivered, but neither the foot nor a toast says the sending goes again.", why: "the flip: a POST out at the redirect flips nothing" },
  { file: "docs/agents/telemetry.md", says: "When the call fails, gives nothing or has no answer in 3 s (`answerBy`, `ID_WAIT_MS`), the last segment of `session.start`'s `cwd` applies", why: "the folder's ask: bounded, the cwd then" },
  { file: "docs/agents/usage.md", says: "A failed call, or one with no answer in 3 s (`inTime`), keeps what was kept and says nothing, and lets the next ask go.", why: "the figures' ask: bounded, and what was kept stands" },
  { file: "docs/agents/testing.md", says: "`close()` in `scripts/lib/session.mjs` stops the server it started and removes its socket file, which is under `/tmp/tmux-<uid>` whatever `TMUX_TMPDIR` says: the session starts tmux, and reaches it at `close()`, with no `TMUX` variable in its environment (`session.spec.mjs`).", why: "a session's close: its tmux reached as it was started" },
  { file: 'docs/agents/stack.md', says: "Setup's step 4 (`CLOUD_ONCE`, left out under `--yes` with the stores on, and where Alloy alone has just started, whose own last lines name it), Alloy alone's last lines (`DASHBOARDS_ALONE`) and doctor's `cloud` line, with gcx on the PATH, each name it in one line, and none of them runs it.", why: 'cloud push: setup, start and doctor name it and never run it' },
  { file: 'docs/agents/stack.md', says: "which stores nothing and may pass with a Viewer's token too, so a clean check does not show that the push will be allowed", why: "cloud push: gcx's check may pass with a Viewer's token, so a clean check is no proof the push is allowed" },
  { file: 'docs/agents/stack.md', says: "gcx's stdout and stderr kept from the screen on every call, since gcx may print the lines around the fault in a config it cannot parse, a token among them, and a failure that gcx can explain names the gcx command that shows why instead", why: "cloud push: gcx's words never shown, since gcx may print a token of a config it cannot parse" },
  { file: 'docs/agents/testing.md', says: 'Two runs of the specs at once on one machine can claim every block, and their specs then fail with `no quiet ports` or `no free ports`, naming the folder.', why: 'the port claims run dry: the words of quietOffset and freeOffset in scripts/specs/fakes.mjs (ci-lock.spec.mjs)' },
  { file: 'docs/agents/testing.md', says: 'Any other value fails the script specs stage in one line, and no spec runs.', why: 'SKYGGN_CI_SPEC_FILES: what scripts/ci/commit.sh does with a value it does not take (ci-summary.spec.mjs)' },
  { file: 'docs/agents/testing.md', says: "After a stop it waits, bounded, for each run's `ci.sh` to end, sends KILL to what is left of the runs, then stops the scopes.", why: "the driver's stop: bounded, then KILL to what is left (STOP_WAIT in scripts/ci-builds.sh, held by ci-builds.spec.mjs)" },
  { file: 'docs/agents/testing.md', says: 'It waits up to 30 s for Claude Code\'s own workflows screen after typing `/workflows`', why: 'the workflow check: SCREEN_MS in scripts/workflow-check.mjs (workflows.spec.mjs)' },
  { file: 'docs/agents/testing.md', says: 'It runs as many at a time as the processors node may use, less one (`atOnce`, at least one): all nine on ten or more. Each session\'s entry in `.ci/workflows.json` says how many seconds it took.', why: 'the workflow check: atOnce and inTurns in scripts/lib/workflows.mjs (workflows.spec.mjs)' },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /a line pasted with it never reaches the shell \(/, why: 'a pasted line never reaching the shell, whenever it comes' },
  { re: /or a key an older version stored/, why: 'a key an older version stored, read on purpose' },
  { re: /\btimer stops only when the module is loaded again\b/i, why: "a timer that stops only at a load, which the pages do not say" },
]
export const notSaidBack = [
  ['docs/agents/collector.md', 'so a line pasted with it never reaches the shell (`more` refuses it)'],
  ['docs/agents/testing.md', 'a form outside skyggn or a key an older version stored, each on its list'],
  ["docs/agents/engine.md", "by those pages a timer stops only when the module is loaded again, so the poller goes on."],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'docs/grafana.md', near: 'The rest of the command\'s rules are in its help and in `docs/agents/collector.md`', to: 'docs/agents/collector.md', holds: '## Its rules' },
  { file: 'docs/dashboards.md', near: 'the line on the export labels in `docs/agents/stack.md`', to: 'docs/agents/stack.md', holds: '`start.json` asks none' },
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {
  '--keep <days>': 'a flag of the stack',
  '--stores on|off': 'a flag of the stack',
  "{text: '', value: <uid>}": 'what cloud files writes into a dashboard, not a line it prints',
  "'my stack'": 'a value, as the commands print it (in docs/agents/stack.md)',
}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The line of docs/agents/stack.md on the three dashboards that ask stores, which names the import.
export const ASKING = '- The three dashboards that ask stores'

// What scripts/specs/grafana-identity.spec.mjs holds docs/agents/collector.md to, and refuses in every doc: no build,
// round or who runs a check; a jump at each later start; a running session that may take a changed setting; the merge
// of one resource and scope, and what the Alloy check's proofs show of it.
export const IDENTITY = {
  never: [/\bin this round\b/i, /\bthe main session runs (them|it|the)\b/i, /\bstage G\d/i],
  eachLater: /each later `start` that changes `--identity` under running sessions makes one more/,
  beforeFix: /from before this fix/,
  roseAgain: /they rose again from the next `start`/,
  runningSession: /A session already running takes that switch within seconds/,
  mayTake: /A running session may take a changed `OTEL_METRICS_INCLUDE_ACCOUNT_UUID`/,
  oneResource: /joins points of one resource and scope only: two resources that differ only by an identity key stay two, so a store or a remote handed points alike from both keeps one/,
  noRequest: /no request to a remote holds two points of one resource and scope alike/,
  noRequestWider: /so no request to a remote holds two points alike/,
  addedRising: /the two added together and rising, and one point at the remote;/,
  alike: /points that became alike on the way add up to what was sent;/,
}

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here.
export const facts = [
  { fact: 'reports kept', file: 'docs/agents/engine.md', re: /\bthe newest (\d[\d,]*) \(`REPORTS_KEPT`\)/g },
  { fact: 'picks kept', file: 'docs/agents/engine.md', re: /\bthe newest ([\d,]+) threads \(`PICKS_KEPT`\)/g },
  { fact: 'throttle seconds', file: 'docs/agents/engine.md', re: /`THROTTLE_MS` \((\d+) s\)/g },
  { fact: 'undo seconds', file: 'docs/agents/engine.md', re: /\bfor (\d+) s \(`UNDO_MS`/g },
  { fact: 'refresh range', file: 'docs/agents/engine.md', re: /`refreshSeconds` (from \d+ to \d+) \(`refreshEvery`\)/g },
  { fact: 'picks wait seconds', file: 'docs/agents/engine.md', re: /\bgiven up at (\d+) s on the module's clock \(`PICKS_WAIT_MS`/g },
  { fact: 'picks wait seconds', file: 'docs/agents/engine.md', re: /\bwaits up to (\d+) s for each ask it waits on\b/g },
  { fact: 'post wait seconds', file: 'docs/agents/telemetry.md', re: /\bgives a POST up at (\d+) s on the module's clock\b/g },
  { fact: 'doctor lines', file: 'docs/agents/stack.md', re: /\ba line on each of the (\d+) things in `LINES`/g },
  { fact: 'records waiting', file: 'docs/agents/telemetry.md', re: /\bheld to ([\d,]+) \(`WAITING_KEPT`\)/g },
  { fact: 'keep days', file: 'docs/agents/stack.md', re: /\bThe stores keep (\d+) days by default\b/g },
  { fact: 'grafana check offset', file: 'docs/agents/stack.md', re: /\bruns its own stack at offset (\d+), or at `SKYGGN_GRAFANA_OFFSET` when that is set\b/g },
  { fact: 'SDK', file: 'docs/agents/stack.md', re: /\bFoundation SDK \((v\d+\.\d+\.\d+)\b/g },
  { fact: 'lists', file: 'docs/agents/collector.md', re: /\beach of the ([\d,]+) lists\b/g },
  { fact: 'groups', file: 'docs/agents/collector.md', re: /\ba \*group\* is one of the contract's (\w+)\b/g },
  { fact: 'alloy check offset', file: 'docs/agents/collector.md', re: /\bat offset (\d+) unless `SKYGGN_GRAFANA_OFFSET` is set\b/g },
  { fact: 'Alloy', file: 'docs/agents/collector.md', re: /`alloy-(\d+\.\d+\.\d+)` in the cache\b/g },
  { fact: 'grafana lane offset', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_GRAFANA_OFFSET` \((\d+) by default\)/g },
  { fact: 'alloy lane offset', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_ALLOY_OFFSET` \((\d+)\)/g },
  { fact: 'Go', file: 'docs/agents/testing.md', re: /\bGo (\d+\.\d+) with the SDK\b/g },
  { fact: 'hosted spec files', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_SPEC_FILES=(\d+)`/g },
  { fact: 'hosted spec files', file: 'docs/agents/testing.md', re: /\bthe commit job's `SKYGGN_CI_SPEC_FILES` is (\d+)\b/g },
]

// The Claude Code builds the pages name that are neither tested nor the backdrop's floor, each with why it is named:
// none, as the pages name a build only where the code branches on it.
export const otherBuilds = {}

// The lines the pages quote as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {
  'Task … is not running (status: killed|completed|failed)': "Claude Code's TaskStop answer for a task that has ended, which endedAs in hooks/changes.ts reads (docs/agents/engine.md)",
}
