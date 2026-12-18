// The pins of docs/grafana.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here. IDENTITY is scripts/specs/grafana-identity.spec.mjs's.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: ['gcx-variables'] }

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
export const DOWNLOADS = ['about 768 MB to download', 'a 181 MB download', 'which take about 3.0 GB on disk', '(704 MB on Linux arm64)', '(163 MB on Linux arm64)', 'On a Mac, Alloy is a 98 MB download', 'on a Mac about 741 MB to download']
// The Cloud section, and two of the lines it quotes.
export const CLOUD_SECTION = /^### The dashboards in Grafana Cloud$/
export const CLOUD_QUOTES = ['keep these for context <context> in <file>? [y/N]', 'GCX_NO_UPDATE_NOTIFIER=1 gcx --context=<context> resources push -p ~/.cache/skyggn/push/<context> --omit-manager-fields']

// The addresses /skyggn-grafana is said to show with a name and password hidden, and the two said to count for neither option.
export const SHOWN = { pair: /`(https?:\/\/[^`\s]+@[^`\s]+)` (?:shows )?as `([^`]+)`/g, neither: /`(https?:\/\/[^`\s]+)` and `(https?:\/\/[^`\s]+)` count for neither/g }

// What scripts/specs/grafana-identity.spec.mjs holds this page to: the section that names the keys the door holds
// back, the line that lists the bare names, and the keys it says pass.
export const IDENTITY = {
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
