// The pins of docs/grafana.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here. IDENTITY is scripts/specs/grafana-identity.spec.mjs's.

import { grafanaSays } from '../../../mod/hooks/export.ts'
import { gcxSecondsOf, SIGN_IN_TIMES } from '../../lib/grafana-cloud.mjs'

// gcx's wait as the page says it, from the code: the seconds unless set, the least and most SKYGGN_GRAFANA_GCX_SECONDS
// takes (the most found by halving), and the sign-in's times in words.
const takes = n => gcxSecondsOf(String(n)).seconds === n
const WAIT = gcxSecondsOf(undefined).seconds
const LEAST = [0, 1, 2, 3, 4, 5].find(takes)
let MOST = LEAST
for (let hi = 10_000_000; MOST < hi;) { const m = Math.ceil((MOST + hi) / 2); if (takes(m)) MOST = m; else hi = m - 1 }
const TIMES = { 10: 'ten' }[SIGN_IN_TIMES] ?? `${SIGN_IN_TIMES}`

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: ['gcx-variables'] }

// What /skyggn-grafana prints, in the mod's own words: its first line when a send worked, before any answer, after a
// failed send with records waiting and dropped, and with no otlpEndpoint (the address shown as <address>, and a run of
// blanks as one, as a page is read).
const SENT = { ok: true, at: 1 }
const SAYS_AT = { endpoint: 'https://otel.example.com', reports: false, grafana: '', sent: SENT, sessionId: '' }
const firstLine = at => grafanaSays({ ...SAYS_AT, ...at }).split('\n')[0].replace('https://otel.example.com', '<address>').replace(/\s+/g, ' ')
const FIRST_LINES = [{}, { sent: { ok: true, at: 0 } }, { sent: { ok: false, at: 1 }, waiting: 37, dropped: 12 }, { endpoint: '' }].map(firstLine)

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// what a warning or a promise says where no check of the code holds it, and the lines of the mod it prints in order.
export const says = () => [
  { file: 'docs/grafana.md', says: "- **Names stay here.** No group carries what was written, so at a remote an agent, a workflow run and a task show by the first eight characters of their id, the session's **Project** reads `No project`, the **Session** menu lists each session by the start of its id, and no failure reason or report (`on --reports`) arrives.", why: 'a remote: names stay on the machine, as the contract places them at words' },
  { file: 'docs/grafana.md', says: '`setup` offers the same as `alone` at its second step while the stack is down', why: "setup's Alloy alone: offered only while the stack is down" },
  { file: 'docs/grafana.md', says: "which would gather what Alloy's own page on `127.0.0.1` shows: the remote, your id and the label, never the token", why: "Alloy alone's support bundle: why it is off" },
  { file: 'docs/grafana.md', says: "Where the integration's setup put it in the shell profile instead, as an `export` line, take that line out too, for the same reason, and start Claude Code from a new terminal, as a shell already open still holds the key.", why: "the integration's headers key in the shell profile" },
  { file: 'docs/grafana.md', says: "wherever such a key sits among the attributes of a resource, a scope, a point, a log record, a span or a span's event (not a key inside a value that is itself a list of keys)", why: 'identity: where the door reads a key' },
  { file: 'docs/grafana.md', says: 'The identity keys the collector holds back ([Who you are stays out](#who-you-are-stays-out), within its [Known limits](#known-limits)) never go', why: 'identity: what never goes, within its limits' },
  { file: "docs/grafana.md", says: "Grafana opens with no login, for anyone on this machine:", why: "Grafana's open door: anyone on this machine" },
  { file: "docs/grafana.md", says: "- **The stores have no login.**", why: "the stores with no login, in Known limits" },
  { file: "docs/grafana.md", says: "Explore's **Live** button does not stream on this stack: its road, through Grafana Live, answers `streaming is not supported`", why: "Explore's Live: does not stream on this stack" },
  { file: "docs/grafana.md", says: "- **The images are pinned by tag:** under Docker each of the six images is named by its tag, and a tag can be moved to other bytes; the native archives are pinned by their sha256.", why: "the images pinned by tag, the archives by hash" },
  { file: "docs/grafana.md", says: "showing a name and password in an address, and its query string, as `***`", why: "the command: what it prints of an address" },
  { file: "docs/grafana.md", says: "When the stack is down, or a send fails for any reason but a redirect (which stops the sending until the mod is loaded again), skyggn's records wait in order", why: "while sending fails: records wait, but not after a redirect" },
  { file: 'docs/grafana.md', says: `\`\`\`output ${FIRST_LINES.join(' ')} \`\`\``, why: "/skyggn-grafana: its first lines, the count of what waits and was dropped among them, in the mod's words" },
  { file: 'docs/grafana.md', says: 'does not reach gcx through the cloud commands', why: "gcx's children: the shell's proxy and certificate settings left out (gcxEnv passes PATH, HOME and XDG_CONFIG_HOME alone)" },
  { file: 'docs/grafana.md', says: 'run gcx with only `PATH`, `HOME` and `XDG_CONFIG_HOME` from your shell (the sign-in also gets `TERM`)', why: "gcx's children: gcxEnv's allow-list, and TERM for the sign-in alone (signInEnv)" },
  { file: 'docs/grafana.md', says: 'from any one machine with a clone, and again after each update of skyggn', why: 'the dashboards: pushed again to a Cloud stack after an update' },
  { file: 'docs/grafana.md', says: 'What comes with it in a moment (200 ms) after the Enter is refused, with nothing written; a line that comes later goes to the shell.', why: 'the token: a line that comes later is not refused (askUnseen)' },
  { file: 'docs/grafana.md', says: "You need a skyggn clone, gcx, and a service account token from your stack's Grafana. Not an access policy token from the Cloud portal: that one is for sending.", why: "cloud push: gcx's sign-in, which its lines and the runbook name, is a token of its own, not a machine's" },
  { file: 'docs/grafana.md', says: "Grafana shows it once. It starts with `glsa_`.", why: "the service account token: shown once, and of the form tokenShaped refuses on a command line" },
  { file: 'docs/grafana.md', says: "paste it from your browser's bar, `https://<stack>.grafana.net`. Nothing shows as you type.", why: "the guided sign-in: the stack's address asked unseen (askHidden, stackAddress)" },
  { file: 'docs/grafana.md', says: 'edits made there included? [y/N]`:** type `y`. Only `y` or `yes` pushes.', why: 'cloud push: the typed yes (agreed)' },
  { file: 'docs/grafana.md', says: "**The data sources:** where a menu has several, Enter takes your stack's own.", why: "cloud push: the picks, asked on a machine with no target file for that context, Grafana Cloud's own form first (pickSources)" },
  { file: 'docs/grafana.md', says: "After an update of skyggn, run `cloud push` again: it asks only the last question.", why: "cloud push again: gcx's only stack (pickContext) and the target file kept, so no sign-in and no picks, only the push's question" },
  { file: 'docs/grafana.md', says: 'With several stacks in gcx, name one: `node scripts/grafana.mjs cloud push <context>`.', why: 'cloud push with no name and several stacks refuses, naming them (pickContext)' },
  { file: 'docs/grafana.md', says: "**gcx's errors** can show your token's line: run gcx in your own terminal, and keep its errors out of a chat.", why: "gcx run by hand, such as the command a failure's line names: its error on a config it cannot parse can print the token's line" },
  { file: 'docs/grafana.md', says: 'type `y`, not the token. gcx asks for the token itself, and skyggn never sees it.', why: "the guided sign-in: a token pasted at the yes is refused, and gcx's own prompt takes the token; no argument or variable skyggn gives gcx holds one (loginArgs, signInEnv)" },
  { file: 'docs/grafana.md', says: "right after its own sign-in, `cloud push` asks before it goes on, since gcx then acts as you. A no pushes nothing, but gcx keeps that sign-in, and a later `cloud push` uses it without asking.", why: 'the guided sign-in: a browser sign-in, or one to grafana.com kept, asked about after that sign-in alone (signInWay); a stack signed in by hand is pushed with no such question (pushFlow)' },
  { file: 'docs/grafana.md', says: "where gcx's config file holds nothing but that sign-in, as right after `cloud push`'s own, delete it", why: "the browser sign-in undone: deleting gcx's file takes every stack and sign-in it holds" },
  { file: 'docs/grafana.md', says: '**"Save the context anyway?"** Answer no: gcx\'s check of the stack failed, from the token, the network, or a Grafana older than 12. Check the token and the address, then push again.', why: "the guided sign-in: gcx's question after its check of the stack failed (its health, then /apis, then the version), which the sign-in's words name too; after the no, gcx keeps nothing, so a push again signs in again" },
  { file: 'docs/grafana.md', says: '**gcx\'s menus:** pick "Service account token", then paste the token.', why: 'the guided sign-in: the pick the printed words name before the yes, "Service account token", by its name alone, then the token (signIn)' },
  { file: 'docs/grafana.md', says: 'At "Also log in to Grafana Cloud (grafana.com)?" pick "Skip".', why: 'the guided sign-in: the pick the printed words name before the yes, "Skip", by its name alone (signIn)' },
  { file: 'docs/grafana.md', says: "**gcx offers `--cloud-token`:** the push needs none, so run no command with a token in it.", why: "the guided sign-in: gcx's own closing lines offer a token on its command line, which the push does not need and a shell's history would keep" },
  { file: 'docs/grafana.md', says: "**A token on the command line** of a cloud command is refused and never shown: take it out of your shell's history.", why: 'the cloud commands: a token-shaped word refused before the parser (cloudTokenRefusal in main)' },
  { file: 'docs/grafana.md', says: `**gcx did not answer in ${WAIT} s:** \`SKYGGN_GRAFANA_GCX_SECONDS\`, a whole number from ${LEAST} to ${MOST}, gives it longer, and its sign-in ${TIMES} times that.`, why: "gcx's wait: its seconds unless set, the bounds and the sign-in's times, from the code (gcxSecondsOf, SIGN_IN_TIMES)" },
  { file: 'docs/grafana.md', says: 'Keychain off holds for every later gcx sign-in on this machine: gcx then keeps each token in its file', why: "the lines by hand: credentials.keychain off reaches every later gcx sign-in, as the guided run prints and SECURITY.md promises" },
  { file: 'docs/grafana.md', says: '`cloud push`, `cloud learn` and `cloud files` refuse while any of these is set and not empty in your shell', why: "the cloud commands: gcx's variables refused" },
  { file: 'docs/grafana.md', says: "Run steps 3 and 4 in the shell where `cloud files` just ran, from a folder with no `.gcx.yaml`, which can hold another stack's token.", why: "gcx run by hand: a shell where cloud files ran has none of gcx's variables set (gcxVariableRefusal), and gcx reads a .gcx.yaml in the folder it runs from" },
  { file: 'docs/grafana.md', says: "`-v` on the gcx push line `cloud push` printed names each refused one", why: "cloud push: how to find a refused dashboard, which its partial-push line points to; the push line is printed before the question (gcxLine)" },
  { file: 'docs/grafana.md', says: '**Some refused, or a 403 on the Folder:** the folder `skyggn` was made earlier without rights for your service account.', why: "cloud push: a part refused, and the check's 403 on the Folder, name that folder first (FOLDER_RIGHTS)" },
  { file: 'docs/grafana.md', says: '**All refused:** the service account needs the role **Editor**. Change it under **Service accounts** and push again.', why: 'cloud push: every file refused names the Editor role (pushFlow), which a new token alone does not change' },
  { file: 'docs/grafana.md', says: "**Fewer than five, and no error:** gcx left the others as they were there.", why: 'cloud push: fewer than five and no error, which its line points to' },
  { file: 'docs/grafana.md', says: 'Unlike `cloud push`, gcx does not ask before it replaces an edit made in the cloud.', why: 'a push replaces an edit made in the cloud: cloud push asks first' },
  { file: 'docs/grafana.md', says: 'which Prometheus counts from zero only for a counter first used within about an hour of the newest sample it holds', why: "the jump at a start that holds identity back: only for a counter first used within the hour (head_append_v2.go), as docs/agents/collector.md says" },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /\(a second line, a `Basic/, why: 'a second line refused, whenever it comes' },
  { re: /needs no account or network access/, why: "agento11y's local app said wider than its page" },
  { re: /remove the ones set elsewhere/, why: 'a managed key removing every other one' },
  { re: /\bon Ubuntu or macOS\b/, why: 'a run on macOS' },
  { re: /\), wherever it sits, /, why: 'identity read wherever a key sits' },
  { re: /\bevery (?:target|query|panel) of both dashboards\b/i, why: 'two dashboards, of four' },
  { re: /\bguards?\b(?:\b(?:e\.g|i\.e)\.|[^.]|\.(?=\S))*?\boff by default\b|\boff by default\b(?:\b(?:e\.g|i\.e)\.|[^.]|\.(?=\S))*?\bguards?\b/i, why: "agento11y's guards with a default its README does not give" },
  { re: /and natively if there is no `docker` command/, why: 'the native stack off Linux x86_64' },
  { re: /\b(?:streams nothing|no longer streams?)\b/i, why: "Explore's Live as stopped by the tail's limit" },
  { re: /Access-Control-Allow-Origin(?::\s*\*|[^.]*`\*`)/, why: "Prometheus sending *, where it sent the Origin back" },
  { re: /"(?:Service account token|Skip)"(?:,| \(|:)? ?the (?:first|second|third|fourth|fifth|last)\b/i, why: "a pick in gcx's menus named by its place, which gcx and the code's words can move: a page names the pick alone" },
  { re: /`cloud (?:push|learn)`[^.\n]*\b(?:passes|gives|hands)\b(?:\s+gcx\b[^.\n]*\btoken\b|[^.\n]*\btoken\b[^.\n]*\bto gcx\b)/i, why: 'a token handed to gcx by the cloud commands' },
]
export const notSaidBack = [
  ['docs/grafana.md', 'anything else (a second line, a `Basic …` header, the id) is refused'],
  ['docs/grafana.md', 'a local app that needs no account or network access'],
  ['docs/grafana.md', 'makes it remove the ones set elsewhere at startup'],
  ['docs/grafana.md', 'It all runs in a terminal on Ubuntu or macOS.'],
  ['docs/grafana.md', '(`user`, `enduser_id`), wherever it sits, so a key'],
  ['docs/grafana.md', 'in every target of both dashboards.'],
  ['docs/grafana.md', 'Its guards, off by default, check a tool call.'],
  ['docs/grafana.md', 'Every target of both dashboards answered.'],
  ['docs/grafana.md', 'The run compared every query of both dashboards.'],
  ['docs/grafana.md', 'Its guards are off by default.'],
  ['docs/grafana.md', 'Off by default, its Guards check a tool call.'],
  ['docs/grafana.md', 'The guards (off by default) check a tool call.'],
  ['docs/grafana.md', 'The guards in its config.toml are off by default.'],
  ['docs/grafana.md', 'Its guards (e.g. a pattern) are off by default.'],
  ['docs/grafana.md', 'with Docker, and natively if there is no `docker` command.'],
  ["docs/grafana.md", "so Explore's **Live** button streams nothing."],
  ["docs/grafana.md", "Prometheus answers any origin with `Access-Control-Allow-Origin: *`."],
  ['docs/grafana.md', 'In gcx\'s first menu pick "Service account token", the second.'],
  ['docs/grafana.md', '`cloud push` passes gcx the token in `GRAFANA_TOKEN`.'],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'scripts/lib/doc-tables/reach-levels.mjs', near: '([limits](docs/grafana.md#known-limits))', to: 'docs/grafana.md', holds: '### Known limits' },
  { file: 'CLAUDE.md', near: '`docs/guide.md` and `docs/grafana.md` are the references', to: 'docs/grafana.md', holds: '## The local stack' },
  { file: 'CLAUDE.md', near: 'and `docs/grafana.md` for the stack, each in its section of that name', to: 'docs/grafana.md', holds: '### Known limits' },
  { file: 'docs/agents/collector.md', near: 'a jump, left as it is, and said in `docs/grafana.md`', to: 'docs/grafana.md', holds: 'It happens on each start that changes `--identity` while such sessions are at work' },
  { file: 'docs/agents/stack.md', near: 'the import by hand is in `docs/grafana.md`', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'docs/agents/stack.md', near: 'so a push or an import carries neither: `docs/grafana.md` says how to set them in Grafana Cloud', to: 'docs/grafana.md', holds: 'A link from a log line to its trace, and from a span to its logs, is a setting of the data source' },
  { file: 'docs/dashboards.md', near: '`docs` fails `docs/grafana.md: tools.json said 0 times`', to: 'docs/grafana.md', holds: '#### Imported by hand' },
  { file: 'grafana/dashboards/start.json', near: 'is in docs/grafana.md of skyggn\'s repository', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'internal/dashboards/start.go', near: 'is in docs/grafana.md of skyggn\'s repository', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'The push of the push folder, as `docs/grafana.md` gives it', to: 'docs/grafana.md', holds: 'gcx --context=<context> resources push -p ' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'as docs/grafana.md says (The dashboards in Grafana Cloud)', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'runs a Grafana older than 12 (gcx exit 6): these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older)', to: 'docs/grafana.md', holds: '#### Grafana 12.x or older' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: '${health.version}: these dashboards need 13 or newer (docs/grafana.md, Grafana 12.x or older)', to: 'docs/grafana.md', holds: '#### Grafana 12.x or older' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'there (docs/grafana.md, Pushed with gcx)', to: 'docs/grafana.md', holds: '#### Pushed with gcx' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'so delete that copy (docs/grafana.md, Pushed with gcx, says how to find either)', to: 'docs/grafana.md', holds: 'Give it Edit: **Dashboards**, the folder `skyggn`, **Folder actions**, **Manage permissions**' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'with the Editor role there (docs/grafana.md, Pushed with gcx, step 1)', to: 'docs/grafana.md', holds: 'Give it the role **Editor**, then **Create**.' },
  // the guided sign-in's refusals of an address and of a name gcx has, and its two ends at a no
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'for another address, sign gcx in by hand as docs/grafana.md says (Pushed with gcx)', to: 'docs/grafana.md', holds: '#### Pushed with gcx' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'sign gcx in by hand under another name as docs/grafana.md says (Pushed with gcx)', to: 'docs/grafana.md', holds: '#### Pushed with gcx' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: "docs/grafana.md says how to sign in with a service account's token instead (Pushed with gcx)", to: 'docs/grafana.md', holds: '#### Pushed with gcx' },
  { file: 'scripts/lib/grafana-cloud.mjs', near: 'docs/grafana.md says how to sign in with Skip at grafana.com instead (Pushed with gcx)', to: 'docs/grafana.md', holds: '#### Pushed with gcx' },
  { file: 'scripts/lib/doctor.mjs', near: 'needed only to push the dashboards to Grafana Cloud, docs/grafana.md', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana-usage.mjs', near: 'as the help and docs/grafana.md name them', to: 'docs/grafana.md', holds: 'or with `Z` or `+hh:mm` / `-hh:mm` after it' },
  { file: 'scripts/lib/setup.mjs', near: 'the dashboards in Grafana Cloud: docs/grafana.md', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
  { file: 'scripts/lib/grafana.mjs', near: '(docs/grafana.md, The dashboards in Grafana Cloud)', to: 'docs/grafana.md', holds: '### The dashboards in Grafana Cloud' },
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {
  'No project': "a panel's words for a session that sent no project",
  'on --reports': 'a command the person types',
  'GCX_NO_UPDATE_NOTIFIER=1 gcx config path': 'a command the person types',
  'curl -fsSL https://raw.githubusercontent.com/grafana/gcx/main/scripts/install.sh | GCX_VERSION=1.9.1 sh': "gcx's install line, Grafana's script pinned to 1.9.1",
  'GCX_NO_UPDATE_NOTIFIER=1 gcx config check': 'a command the person types',
  'node scripts/grafana.mjs doctor': 'a command the person types',
  '1.9.1 on the PATH': "doctor's gcx line, with gcx 1.9.1",
  // quoted in the cloud lines of docs/agents/stack.md
  'gcx agent skills get setup-gcx': 'a command the person types',
  'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources validate -p <the folder cloud files named>': 'a command the person types',
  'No errors found.': "gcx's words",
  '5 resources pushed, 0 errors': "gcx's words",
  'Please select a data source': "Grafana's words",
  "Dashboard named '…' in folder '…' has the same UID": "Grafana's words",
  'label <name>': 'a command of the stack',
  'start --label <name>': 'a command of the stack',
  'No machine figures': "a panel's words",
  'No GPU figures': "a panel's words",
  '{service_name="${__span.tags["service.name"]}"} | trace_id="${__span.traceId}"': 'a query of Grafana',
}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {
  'disable-reporting': 'Alloy\'s own, in docs/grafana.md and SECURITY.md',
  token: 'refused: a token is never given on the command line (docs/grafana.md)',
  'omit-manager-fields': 'gcx\'s own, on the push line cloud files prints, in docs/grafana.md',
  'cloud-token': "gcx's own, which its last lines after a sign-in offer, in docs/grafana.md",
}

// The sections and words the other checks read.
export const LINKS = { changing: /^### Changing a dashboard$/, dashboards: '](dashboards.md)' }
// The figures of a download, as the stack's page gives them.
export const DOWNLOADS = ['about 768 MB to download', 'a 181 MB download', 'which take about 3.0 GB on disk']
// The Cloud section, and two of the lines it quotes.
export const CLOUD_SECTION = /^### The dashboards in Grafana Cloud$/
export const CLOUD_QUOTES = ['keep these for context <context> in <file>? [y/N]', 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources push -p ~/.cache/skyggn/push/<context> --omit-manager-fields']
// The sections step 7 of the runbook links.
export const PUSH_HEADINGS = ['The dashboards in Grafana Cloud', 'Pushed with gcx', 'Step by step with gcx', 'Imported by hand']
// The machine's own figures, and whose they are on macOS.
export const FIGURES = { heading: /^### The machine's own figures$/, macOS: "on macOS, where the stack runs under Docker, the figures of Docker Desktop's Linux virtual machine" }

// The note beside Grafana's own Claude Code tools: its heading, the two tools, and the words it says.
// The managed keys Claude Code's monitoring page gives a removal for, as a page names them.
export const REMOVING = "`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_PROTOCOL` or credential key (`OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_EXPORTER_OTLP_CLIENT_KEY`, `OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`, or one signal's own)"
export const BESIDE = {
  heading: /^### Beside Grafana's own Claude Code tools$/,
  tools: ["**Grafana Cloud's Claude Code integration**", '**agento11y**'],
  oneAddress: endpoint => `Claude Code's export goes to the one address its \`${endpoint}\` names`,
  startTo: '`start --to` ([Forwarding to a remote](#forwarding-to-a-remote))',
  managedWins: "A key in Claude Code's managed settings [wins over what `on` writes](https://code.claude.com/docs/en/monitoring-usage#how-managed-settings-lock-the-otlp-destination)",
  managedNamed: 'naming the managed settings file and each `OTEL_` key it sets, and so does `node scripts/grafana.mjs doctor`',
  bound: (removing, removes) => `for a managed ${removing}, Claude Code ${removes}`,
  headers: ['which `on` neither writes nor removes: take it out of the settings before `on --force`', "`start --to` sends the copy with skyggn's own token file"],
  localMode: 'in its local mode (**Local only**), keeps them on the machine in its local app, which needs no Grafana Cloud credentials',
  network: /network access/i,
  // words that would sell rather than say
  pitch: /\b(better|best|easier|easiest|simpler|faster|unlike|superior|instead of Grafana|recommended?)\b/i,
}

// The addresses /skyggn-grafana is said to show with a name and password hidden, and the two said to count for neither option.
export const SHOWN = { pair: /`(https?:\/\/[^`\s]+@[^`\s]+)` (?:shows )?as `([^`]+)`/g, neither: /`(https?:\/\/[^`\s]+)` and `(https?:\/\/[^`\s]+)` count for neither/g }

// What scripts/specs/grafana-identity.spec.mjs holds this page to, and refuses in a person's docs or in every doc: a
// jump at each start that changes --identity, counters of one resource and scope added together, and the keys the door
// holds back, each named.
export const IDENTITY = {
  eachStart: /It happens on each start that changes `--identity` while such sessions are at work; a start that does not change it adds nothing\./,
  laterStarts: /later starts change nothing/,
  oneTime: /a one-time jump/,
  merge: /adds counters of one resource and scope that only identity kept apart together/,
  twoProcesses: /Two processes of one session whose resources differ only by identity would hand a store or a remote points alike, and it keeps one/,
  // the section that names the keys the door holds back, the line that lists the bare names, and the keys it says pass
  heading: /^### Who you are stays out$/,
  names: 'The names: ',
  passing: ['user_prompt', 'user_prompt_length'],
}

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'groups', file: 'docs/grafana.md', re: /\brefused with the (\w+) names\b/g },
  { fact: 'keep days', file: 'docs/grafana.md', re: /\bThe stack keeps (\d+) days\b/g },
  { fact: 'keep days', file: 'docs/grafana.md', re: /\bthe stores keep (\d+) days\b/g },
  { fact: 'keep days', file: 'docs/grafana.md', re: /\bkeep it (\d+) days\b/g },
  { fact: 'keep days', file: 'docs/grafana.md', re: /\((\d+) days, or what `--keep` said\)/g },
  // any other keep of days on the page, said in other words, but Grafana Cloud's free tier
  { fact: 'keep days', file: 'docs/grafana.md', re: /(?<!free tier )(?<!-)\bkeeps? (?:[\w`-]+ ){0,3}?(?:for )?(\d+) days\b/g },
  { fact: 'kept: report', file: 'docs/grafana.md', re: /\bup to ([\d,]+) characters\b/g },
  { fact: 'records waiting', file: 'docs/grafana.md', re: /\bAbout ([\d,]+) wait\b/g },
  { fact: 'reports kept', file: 'docs/grafana.md', re: /\bit keeps the newest ([\d,]+)\)/g },
  { fact: 'Grafana', file: 'docs/grafana.md', re: /\bThe local stack runs Grafana (\d+\.\d+\.\d+)/g },
  { fact: 'Alloy', file: 'docs/grafana.md', re: /`grafana\/alloy:v(\d+\.\d+\.\d+)`/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {
  'No errors found.': "gcx's, at a validate that finds nothing wrong",
  '5 resources pushed, 0 errors': "gcx's, at a push of the five that all went",
  "Dashboard named '…' in folder '…' has the same UID": "Grafana's import page",
  'streaming is not supported': "Grafana Live's answer, on its socket",
}
