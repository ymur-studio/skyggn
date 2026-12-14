// The pins of CLAUDE.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// a bound, or what a rule of the page rests on. Its argument holds the values built from the code.
export const says = () => [
  { file: "CLAUDE.md", says: "Keep each process under 1.5 GB, and run one heavy job at a time", why: "the memory caps: each process, and one heavy job at a time" },
  { file: "CLAUDE.md", says: "A public version is tagged with `claude plugin tag mod`", why: "the version's tag, read from mod/'s manifest" },
  { file: "CLAUDE.md", says: "`scripts/lib/grafana-cloud.mjs`: the cloud commands, `cloud push`, `cloud learn` and `cloud files`, with their pure part", why: "the map: grafana-cloud.mjs holds the three cloud commands, push among them" },
  { file: "CLAUDE.md", says: "The root's manifest is `mod/`'s but that it names `mod/hooks/hooks.json` and `mod/types/index.d.ts`, so a clone loads the same files; an option goes in both.", why: "the two manifests: key for key the same but the hooks key and the types path (plugin-folder.spec.mjs), so an option goes in both" },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in. The recipes of docs/dashboards.md are examples, never runs told after.
export const notSaid = [
  { re: /each but the newer SDK's run\b/, why: 'the recipes as run' },
]
export const notSaidBack = [
  ['CLAUDE.md', "recipes, each but the newer SDK's run, with what each check says."],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = []

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. The page names no
// version and no tested build (TESTED in scripts/lib/doctor.mjs holds them), and the Go figures are docs/agents/'s.
export const facts = [
  { fact: 'call types', file: 'CLAUDE.md', re: /\blists the (\d+) call types\b/g },
  { fact: 'hooks', file: 'CLAUDE.md', re: /\bthe (\d+) events it listens to\b/g },
  { fact: 'grafana check offset', file: 'CLAUDE.md', re: /\bIt uses offset (\d+) unless `SKYGGN_GRAFANA_OFFSET` is set\b/g },
  { fact: 'grafana lane offset', file: 'CLAUDE.md', re: /`SKYGGN_CI_GRAFANA_OFFSET` \((\d+)\)/g },
  { fact: 'alloy lane offset', file: 'CLAUDE.md', re: /`SKYGGN_CI_ALLOY_OFFSET` \((\d+)\)/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
