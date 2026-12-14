// The pins of docs/what-leaves.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => [
  { file: 'docs/what-leaves.md', says: "With Alloy alone (`start --stores off`) no store runs here: what those groups carry waits only in Alloy's queue on disk until the remote takes it, and the remote alone keeps it", why: 'Alloy alone: the remote the one place, with the same groups' },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /\b(?:sees|reads) no false reset\b(?![^.]*\bwatched\b)/, why: 'no false reset at a remote, as seen' },
  { re: /\bfrom a copy sent without the grid\b/i, why: 'the counter grid: a series held from a copy sent without it' },
]
export const notSaidBack = [
  ['docs/what-leaves.md', 'and the remote reads no false reset (a spec).'],
  ['docs/grafana.md', 'and the remote sees no false reset.'],
  ['docs/what-leaves.md', 'a series the remote already holds from a copy sent without the grid can read one more reset, once'],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'scripts/lib/doc-tables/reach-levels.mjs', near: '](docs/what-leaves.md)) and any label you give', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'CLAUDE.md', near: '(`docs/what-leaves.md`, panel needs)', to: 'docs/what-leaves.md', holds: '## What each panel needs' },
  { file: 'docs/agents/collector.md', near: '- `docs/what-leaves.md`: what leaves this machine, group by group', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'docs/agents/telemetry.md', near: 'with `detail` on (`docs/what-leaves.md`)', to: 'docs/what-leaves.md', holds: '### `detail`' },
  { file: 'docs/agents/telemetry.md', near: 'what each group sends in `docs/what-leaves.md`', to: 'docs/what-leaves.md', holds: '## What each group sends' },
  { file: 'scripts/lib/what-leaves.mjs', near: 'and the page docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/lib/what-leaves.mjs', near: 'the text of docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/what-leaves.mjs', near: 'Writes docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
  { file: 'scripts/what-leaves.mjs', near: 'writes docs/what-leaves.md', to: 'docs/what-leaves.md', holds: '# What leaves this machine' },
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The key the page names that holds WSL in its name.
export const WSL_KEY = 'wsl.version'

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = []

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
