// The pins of docs/development.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => [
  { file: 'docs/development.md', says: 'no other license named but where its allow list says why', why: "the license spec's allow list" },
  { file: "docs/development.md", says: "CI runs `claude plugin validate mod/.claude-plugin/plugin.json`, the manifest that ships, not `claude plugin validate --strict mod/.claude-plugin/plugin.json`", why: "validate without its strict form, on mod/'s manifest (scripts/ci/head.sh, validate.spec.mjs)" },
  { file: "docs/development.md", says: "These four fail open on purpose", why: "the gating hooks that fail open" },
  { file: 'docs/development.md', says: '| workflows on the real engine | Nine sessions, as many at a time as the processors less one, at least one:', why: 'the workflow check: atOnce in scripts/lib/workflows.mjs (workflows.spec.mjs)' },
  { file: 'docs/development.md', says: 'three kinds of warning stand by design, listed in `tests/known-warnings.txt`', why: "validate's warnings: three kinds, each a bullet below; the lines of tests/known-warnings.txt differ by build" },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /no other license named\)/, why: "the license spec, its allow list unsaid" },
  { re: /has run on Ubuntu alone, natively|tested with [\d.]+ on Ubuntu\)|proven on Ubuntu and in the Linux side/, why: 'Ubuntu on its own machine, as run' },
]
export const notSaidBack = [
  ['docs/development.md', '(LICENSE, no other license named)'],
  ['docs/development.md', 'The stack has run on Ubuntu alone, natively and under Docker Desktop.'],
  ['docs/development.md', 'Go 1.26 (tested with 1.26.10 on Ubuntu)'],
  ['docs/grafana.md', 'That check is proven on Ubuntu and in the Linux side on Windows.'],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'CLAUDE.md', near: '`docs/development.md` covers the tests', to: 'docs/development.md', holds: '## Testing' },
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {
  'no-pictures': 'scripts/look.mjs, in docs/development.md',
}

// Testing names these specs; the spec that holds the license.
export const TESTING = { heading: /^## Testing$/, specs: ['scripts/specs/license.spec.mjs'] }
// With Node alone: the specs that draw with the DejaVu fonts, and where the fonts are said.
export const FONTS = { heading: /^## With Node alone$/, says: /`scripts\/specs\/visual\.spec\.mjs` needs the DejaVu fonts too, at their path in \[What it needs\]\(#what-it-needs\)/ }

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'Node', file: 'docs/development.md', re: /\bNode (\d+\.\d+) or later\b/g },
  { fact: 'backdrop floor', file: 'docs/development.md', re: /\brun on Claude Code (\d+\.\d+\.\d+) and later\b/g },
  { fact: 'backdrop floor', file: 'docs/development.md', re: /\bOn Claude Code (\d+\.\d+\.\d+) and later\b/g },
  { fact: 'backdrop pictures', file: 'docs/development.md', re: /\bthe (\w+) backdrop pictures\b/g },
  { fact: 'Go', file: 'docs/development.md', re: /\bGo (\d+\.\d+)(?![.\d])/g },
  { fact: 'grafana check offset', file: 'docs/development.md', re: /\bthe Grafana check starts a stack of its own at offset (\d+)/g },
  { fact: 'alloy check offset', file: 'docs/development.md', re: /\bthe Alloy check one at offset (\d+)/g },
  { fact: 'hosted spec files in words', file: 'docs/development.md', re: /\bthe commit part on each push, (\w+) spec files side by side\b/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
