// The pins of docs/dashboards.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => []

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = []
export const notSaidBack = []

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'CLAUDE.md', near: 'A person\'s runbook for this code, `docs/dashboards.md`', to: 'docs/dashboards.md', holds: '## Recipes' },
  { file: 'docs/agents/stack.md', near: 'the messages that do not name their fix, are in `docs/dashboards.md`', to: 'docs/dashboards.md', holds: '### When a check fails' },
  { file: 'docs/agents/testing.md', near: 'every path, spec, constant and command `docs/dashboards.md` names to the tree', to: 'docs/dashboards.md', holds: '## Recipes' },
  { file: 'docs/dashboards.md', near: 'and in `docs/agents/stack.md`, with `wrote the 5 files` there', to: 'docs/agents/stack.md', holds: '`cloud push` (`cloudPush` in `scripts/lib/grafana-cloud.mjs`' },
]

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

// docs/dashboards.md says what a recipe does as an example, never as a run told after the fact, and says
// that no check runs the recipe that needs the network.
export const TOLD = /\bTried:|\b(?:was|were) (?:run|tried|seen|used|taken)\b|\bthe run\b|\bWhat was run\b/
export const NO_NETWORK = 'This recipe needs the network, and no check runs it.'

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
