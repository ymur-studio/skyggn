// The pins of docs/runbook.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

const RUNBOOK = 'docs/runbook.md'

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: [] }

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /names the one in force on its `Setting sources` line/, why: "/status naming the source of every env key" },
  { re: /\b(?:otherwise|each time)\b[^.;]*\bprints the three (?:gcx )?lines\b/i, why: "cloud push's lines by hand said wider than where gcx has no stack: a context with a stack is pushed, with no lines by hand (pushFlow)" },
  { re: /\bstays? loaded\b/i, why: "setup's no as keeping the other copy loaded, which it does not see" },
  { re: /\b(?:loaded|loads?) (?:in (?:its|this folder's) place|another (?:copy of )?skyggn)\b|\b(?:another (?:copy|skyggn)|the other copy)\b[^.;:]*\b(?:is|are|still|remains?|left) loaded\b|\b(?:another (?:copy(?: of skyggn)?|skyggn)|the other copy) (?:still )?loaded\b|\b(?:is|are|still|remains?|left) loaded\b[^.;:]*\b(?:another (?:copy|skyggn)|the other copy)\b/i, why: "another copy as loaded, where setup and doctor say the settings name it" },
  { re: /\bwith neither\b[^.]*\bruns the stack under Docker\b/, why: "an Intel Node on Apple silicon taking Docker wherever no native stack runs and there is no native data, though a native way remembered stops it too (intelRefusal)" },
]
export const notSaidBack = [
  [RUNBOOK, '`/status` in Claude Code names the one in force on its `Setting sources` line'],
  [RUNBOOK, "Where gcx has no stack yet and nothing in its file, `cloud push` starts gcx's own sign-in, and gcx asks for the token itself; otherwise it prints the three gcx lines to run by hand."],
  ['docs/grafana.md', 'Nor where a context is named on its command line. Each time it prints the three lines by hand and stops.'],
  [RUNBOOK, "A no keeps the other copy, and setup says it stays loaded."],
  [RUNBOOK, "the mod not loaded, another copy loaded in its place, or no Claude Code here yet."],
  [RUNBOOK, "`one copy at a time`: another skyggn is loaded there"],
  [RUNBOOK, "It exits 1 where the settings have another skyggn loaded."],
  ["README.md", "A no at setup leaves the other copy still loaded."],
  [RUNBOOK, "Setup's last line says the mod is still loaded from another copy."],
  [RUNBOOK, 'beside one, or its data, it stops and asks for the arm64 Node; with neither it runs the stack under Docker, as on an Intel Mac.'],
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The sections and words the other checks read.
export const GROUPS_LIST = 'usage,sessions,requests,agents,tools'
export const STACK = { quoted: ['`pluginConfigs.skyggn`'] }
export const TAKE_DOWN = {
  heading: /^## \d+\. Taking it down$/, ifThere: /\bif there\b/,
  // the steps that take skyggn's keys out of the settings: stop's, and a clone's by hand
  keys: ['`node scripts/grafana.mjs stop` takes its keys out of the settings', 'take `CLAUDE_CODE_PLUGIN_DIRS` out of the settings file', '`pluginConfigs.skyggn`', '`pluginConfigs."skyggn@inline"`'],
}
// The figures of a download, as the runbook gives them once, in section 4's first step.
export const DOWNLOADS = ['downloads about 768 MB', 'about 3.0 GB on disk', 'about 1.0 GB more on disk', 'about 181 MB to download', 'On Linux arm64 the native way downloads about 704 MB, and Alloy downloads about 163 MB.', 'On a Mac the native way downloads about 741 MB, and Alloy downloads about 98 MB']
// The Cloud section, and its step that answers send which?
export const CLOUD = { heading: /^## \d+\. A remote: Grafana Cloud$/, step: 'send which?' }
// Step 7, the dashboards in Grafana Cloud: the line it begins with.
export const PUSH_STEP = { step: /^7\. Put the \w+ dashboards into your Grafana Cloud stack/ }

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'version', file: 'docs/runbook.md', re: /its foot shows the version, `(\d+\.\d+\.\d+)`/g },
  { fact: 'backdrop floor', file: 'docs/runbook.md', re: /\bthe backdrop needs (\d+\.\d+\.\d+) or later/g },
  { fact: 'backdrop floor', file: 'docs/runbook.md', re: /\bClaude Code before (\d+\.\d+\.\d+)/g },
  { fact: 'Node', file: 'docs/runbook.md', re: /\bNode (\d+\.\d+) or later\b/g },
  { fact: 'repository', file: 'docs/runbook.md', re: /git clone (https:\/\/github\.com\/[\w.-]+\/[\w.-]+)/g },
  { fact: 'repository path', file: 'docs/runbook.md', re: /--marketplace ([\w.-]+\/[\w.-]+)/g },
  { fact: 'keep days', file: 'docs/runbook.md', re: /\bkeeps (\d+) days unless `start --keep`/g },
  { fact: 'keep days', file: 'docs/runbook.md', re: /`start --keep \d+` keeps \d+ days \((\d+) unless set\)/g },
  // any other keep of days on the page, said in other words, but the one `--keep` was given
  { fact: 'keep days', file: 'docs/runbook.md', re: /(?<!--keep \d+` )(?<!-)\bkeeps? (?:[\w`-]+ ){0,3}?(?:for )?(\d+) days\b/g },
  { fact: 'records waiting', file: 'docs/runbook.md', re: /\bAbout ([\d,]+) records wait\b/g },
  { fact: 'undo seconds', file: 'docs/runbook.md', re: /\ban \*\*undo\*\* for (\d+) seconds\b/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
