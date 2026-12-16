// The pins of docs/dashboards.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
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

// The link the link check asks for.
export const LINKS = { shared: '](#add-a-query-text-two-dashboards-share)' }
// Names the page gives: paths, specs, constants said in their files, and commands of each kind.
export const NAMED = ['internal/dashboards/layout.go', 'files_test.go', 'grafana-dashboards', 'what-leaves', 'PANEL_NEEDS', 'PICKER_KEYS', 'NUMBERS', 'SKYGGN_WANT_GO=1', 'cloud files', 'cloud push', 'node scripts/grafana.mjs usage', 'node scripts/go-check.mjs']
export const SAID_IN = ['`PICKER_KEYS` in `scripts/lib/what-leaves.mjs`', '`FROM_DASHBOARD`, `scripts/lib/grafana-usage.mjs`']
// The names the fifth-dashboard recipe makes up, which are not paths of the tree; a run's own log is written by the run.
export const MADE_UP = ['internal/dashboards/tools.go', 'tools.json', 'skyggn-tools', '.ci/go.log']
// The words of a message the page quotes that read as a constant.
export const NOT_CONSTANTS = ['SHOULD', 'HAPPEN']

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'Go', file: 'docs/dashboards.md', re: /\bGo (\d+\.\d+)(?![.\d])/g },
  { fact: 'Go release', file: 'docs/dashboards.md', re: /`go (\d+\.\d+\.\d+)`/g },
  { fact: 'go module', file: 'docs/dashboards.md', re: /`module (github\.com\/[\w.-]+\/[\w.-]+)`/g },
  { fact: 'SDK', file: 'docs/dashboards.md', re: /\bFoundation SDK \((v\d+\.\d+\.\d+)\)/g },
  { fact: 'SDK', file: 'docs/dashboards.md', re: /`github\.com\/grafana\/grafana-foundation-sdk\/go (v\d+\.\d+\.\d+)`/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
