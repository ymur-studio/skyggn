// The pins of SECURITY.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: [] }

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = []
export const notSaidBack = []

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
export const OUTBOUND = ['**The mod**', '**Claude Code\'s own export**', '**The stack\'s command** downloads', 'Docker pulls the images', '**Forwarding**, only with `start --to`', '**gcx**, only with `cloud learn <context>` or `cloud push [<context>]`', 'doctor runs gcx', '**Grafana**', '**Loki, Tempo and Alloy**']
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
