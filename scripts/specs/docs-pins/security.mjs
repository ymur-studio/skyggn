// The pins of SECURITY.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

import { BROWSER_WAITS, STOP_WAITS } from '../../lib/grafana-cloud.mjs'

// The waits of a stop of gcx, as the page says them: from the code.
const seconds = ms => `${ms / 1000} s`

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => [
  { file: "SECURITY.md", says: "Report it privately, through GitHub's private vulnerability reporting", why: "a security problem: through private vulnerability reporting" },
  { file: "SECURITY.md", says: "`max_concurrent_tail_requests` is 0, so every live tail is refused", why: "Loki's guard: no live tail" },
  { file: "SECURITY.md", says: "and holds identity back before any store, unless `start --identity keep` or `up --identity keep` was given", why: "the collector: identity held back unless kept" },
  { file: "SECURITY.md", says: "so a page can reach them by DNS rebinding where the browser does not ask first", why: "listeners: DNS rebinding" },
  { file: "SECURITY.md", says: "A redirect that address answers with is not followed, and stops the mod's sending until the mod is loaded again.", why: "outbound: a redirect not followed" },
  { file: "SECURITY.md", says: "Claude Code 2.1.318 follows one whatever the mod asks", why: "outbound: 2.1.318 following a redirect" },
  { file: "SECURITY.md", says: "are kept as plain text in Claude Code's settings file", why: "outbound: a name and password in the options, kept as plain text" },
  { file: "SECURITY.md", says: "It starts with its profiling pages and its support bundle off (Alloy's `server.http.enable-pprof` set to false, and `server.http.disable-support-bundle`)", why: 'Alloy alone: ALONE_ARGS' },
  { file: "SECURITY.md", says: "`cloud push` reads gcx's contexts, asks the Grafana Cloud stack of the one it takes for its health and its data sources, and has that stack check the files. Only after a typed yes does it push the Folder `skyggn` and the four dashboards to it, each over the one with the same uid; it deletes nothing.", why: "outbound: what cloud push asks of the stack, and what it writes there after the yes (grafana-cloud.mjs: contextsArgs, healthArgs, gcxArgs, validateArgs, pushArgs)" },
  { file: "SECURITY.md", says: "`cloud push` refuses without a terminal and takes no flag, so neither a pipe nor a flag such as `--yes` can answer for you", why: "cloud push: a terminal and no flag, so no pipe or flag answers (cloudCmd refuses every flag; cloudPush needs stdin and stdout a terminal)" },
  { file: "SECURITY.md", says: "a line typed before a question shows is dropped, so a `y` typed ahead never answers it", why: "cloud push: a yes typed ahead (dropTyped; cloud learn drops none)" },
  { file: "SECURITY.md", says: "Both run gcx with no more of your environment than `PATH`, `HOME` and `XDG_CONFIG_HOME` (the sign-in also `TERM`), in an empty folder made for the run, and show what gcx prints only during that sign-in, when gcx's file holds no token yet; every other call keeps it hidden", why: "outbound: gcx's child, by PASSED, gcxEnv and gcxFolder, its output captured; the sign-in alone with the terminal and TERM (runSignIn, signInEnv)" },
  { file: "SECURITY.md", says: "and gcx asks for the token itself; skyggn never reads, holds or passes it", why: "the guided sign-in: gcx's own prompt takes the token (loginArgs and signInEnv hold none)" },
  { file: "SECURITY.md", says: "Keychain off holds for every later gcx sign-in on this machine: gcx then keeps each token in its file, mode 600, which any program you run can read.", why: "the guided sign-in: the key it sets (SET_ARGS) is gcx's for every later sign-in" },
  { file: "SECURITY.md", says: "looks at that file and the folders above it only as a listing shows them (their kind and owner). After a stop of the sign-in or of its two keys, it lists the names in gcx's folder. It never opens one of gcx's files.", why: "the guided sign-in's gate and leftovers: lstat and readdir alone (look, leftoversSaid)" },
  { file: "SECURITY.md", says: `At a stop, skyggn asks gcx to end first: SIGINT, then SIGTERM ${seconds(STOP_WAITS.term)} later and SIGKILL ${seconds(STOP_WAITS.kill)} after that, or SIGKILL after ${seconds(BROWSER_WAITS.kill)} for a browser sign-in or where gcx's view could not be read.`, why: "every gcx call's stop (stopGroup, STOP_WAITS, BROWSER_WAITS; stopWaits gives BROWSER_WAITS for a view not read)" },
  { file: "SECURITY.md", says: "After the sign-in, `cloud push` reads gcx's contexts and view again, and a push to a stack signed in by hand reads gcx's view once.", why: "the guided sign-in's reads after gcx's own (signIn), and the view read before health (pushFlow)" },
  { file: "SECURITY.md", says: "`cloud learn <context>` reads gcx's view of its config once, with the token hidden,", why: "cloud learn: the view read first, for stopWaits (cloudLearn)" },
  { file: "SECURITY.md", says: "since gcx's own errors can show a token's line ([Pushed with gcx](docs/grafana.md#pushed-with-gcx), at gcx's errors)", why: "why gcx's output is never shown: the fact said once, at its step in docs/grafana.md" },
  { file: 'SECURITY.md', says: "Claude Code clones this repository from GitHub as the marketplace, and at the install and at each update copies its `mod` folder alone. It fetches nothing from npm: [Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs), and `mod` holds neither.", why: "an install by name: the marketplace's clone, then mod/ alone and no package manager, as Claude Code's page on loading says, linked on those words; mod/ holds no package.json or lockfile (plugin-folder.spec.mjs)" },
  { file: 'SECURITY.md', says: "since the bundle would gather what Alloy's own page shows: the remote, your id and the label, never the token", why: "Alloy alone's support bundle: why it is off" },
  { file: "SECURITY.md", says: "Its other questions go to Docker's daemon, this machine's unless `DOCKER_HOST` or the Docker context points elsewhere: what runs, from which folder, and which volumes are its own", why: "the stack's command's Docker questions, the compose project's folder among them" },
  { file: "SECURITY.md", says: "changes none of your files, never asks a remote, and prints none of a remote's address, id, label or token", why: "doctor: no file changed, no remote asked, nothing of a remote printed (scrub; status reads Alloy's own count of the remote's answers)" },
  { file: "SECURITY.md", says: "and Claude Code's managed settings only for the names of the `OTEL_` keys they set and whether they turn its telemetry off", why: "doctor: managed settings read for key names and the telemetry switch, never a value (managedRead)" },
  { file: "SECURITY.md", says: "It never opens the token file, gcx's config files or the target files `cloud push` and `cloud learn` keep", why: "doctor: the token file, gcx's config files and the target files of both commands that keep one stat'ed, never opened" },
  { file: "SECURITY.md", says: "It asks Docker's daemon, as the stack's command does, and the stack on `127.0.0.1` through its own `status`, and it runs `claude --version` and gcx as the item above says", why: "doctor: each thing it asks beyond this machine's files (its children: docker, status --json, claude --version, gcx with telemetry off)" },
  { file: "SECURITY.md", says: "Its one write is a temporary folder for gcx's state and cache, removed when it ends", why: "doctor: its one write, gcx's temporary state and cache folder" },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = []
export const notSaidBack = []

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = []

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// SECURITY.md's table of what the stack listens on: its section, the words of a row the stack does not publish under
// Docker, and of the guard every row says.
export const LISTENERS = { heading: /^## Listeners$/, nativeOnly: /^natively only\b/, alone: /^`127\.0\.0\.1` alone\b/ }
export const SERVICE_WORDS = { grafana: 'Grafana', otelcol: 'collector', prometheus: 'Prometheus', loki: 'Loki', tempo: 'Tempo' }

// SECURITY.md's outbound list, held to the code: every road it names, gcx's telemetry and update check off wherever
// a command runs gcx, and the usage report off in Loki's and Tempo's configs and in Alloy's arguments, native and Docker.
export const OUTBOUND_SECTION = /^## Outbound connections$/
export const OUTBOUND = ['**The mod**', '**The stack\'s command** downloads', 'Docker pulls the images', '**Forwarding**, only with `start --to`', '**gcx**, only with `cloud learn <context>` or `cloud push [<context>]`', 'doctor runs gcx', '**Grafana**', '**Loki, Tempo and Alloy**']
// The outbound list's item on Grafana, by how it starts.
export const GRAFANA_ITEM = '- **Grafana**'
// What grafana/conf/grafana.ini sets off, by section and line: each that ends a road out of this machine beside the
// words SECURITY.md's Grafana item says it in, and each other one with why it is no such road. A line that sets
// something off (a value false, or true for a key that says disable) in neither list fails until it is in one.
export const GRAFANA_OFF = [
  ['analytics', 'reporting_enabled = false', 'sends no usage report'],
  ['analytics', 'check_for_updates = false', 'checks for no update of itself'],
  ['analytics', 'check_for_plugin_updates = false', 'or its plugins'],
  ['news', 'news_feed_enabled = false', 'fetches no news feed'],
  ['security', 'disable_gravatar = true', 'no Gravatar picture'],
  ['plugins', 'preinstall_disabled = true', 'no plugin'],
  ['plugins', 'plugin_admin_enabled = false', 'no plugin'],
  ['plugins', 'public_key_retrieval_disabled = true', "no plugin's signing key"],
  ['snapshots', 'external_enabled = false', 'publishes no snapshot outside this machine (none goes to snapshots.raintank.io)'],
  ['cloud_migration', 'enabled = false', 'offers no migration to Grafana Cloud'],
  ['unified_alerting', 'enabled = false', 'sends no alert'],
  ['alerting', 'enabled = false', 'sends no alert'],
]
// The roads of Grafana's that grafana.ini does not turn off, each in the words SECURITY.md's Grafana item says it in.
export const GRAFANA_OPEN = [
  'Three of its roads stay on:',
  "a geomap panel's base map, which the browser fetches from CARTO unless the panel names another (none of skyggn's dashboards holds a geomap panel)",
  'the import of a dashboard from grafana.com by its id, which an Editor can start',
  'Git Sync (`[provisioning]`), on by default',
]
export const GRAFANA_NOT_ROADS = [
  ['analytics', 'feedback_links_enabled = false', 'links in its menus, which open nothing by themselves'],
  ['auth', 'disable_login_form = true', 'no login'],
  ['auth', 'disable_signout_menu = true', 'no login'],
  ['auth.anonymous', 'hide_version = false', 'the version shown'],
  ['auth.basic', 'enabled = false', 'no login'],
  ['users', 'allow_sign_up = false', 'no login'],
  ['public_dashboards', 'enabled = false', 'a public link to this Grafana, which listens on 127.0.0.1 alone'],
]

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = []

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
