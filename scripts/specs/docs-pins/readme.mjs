// The pins of README.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: ['commands', 'reach-levels'] }

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /\bnever who you are\b|\bwho you are never goes\b/i, why: 'identity, with no limits' },
  { re: /\b(?:your|the) (?:Claude )?account\b[^.]*\bnever (?:sent|goes|leaves)\b|\bnever (?:sent|goes|leaves)\b[^.]*\byour (?:Claude )?account\b/i, why: 'identity (the account), with no limits' },
  { re: /(?<!\bvariables?\b[^.]*)\bearly[\s-]+access\b(?![^.]*\bvariables?\b)/i, why: "mods as early access, with no build they are on by default from" },
  { re: /(?<!\/branch`?\b[^.]*)\/clear`?(?![^.]*\/branch)[^.]*\b(?:keeps? (?:it|skyggn|the thread|this thread) off|stays off)\b/i, why: "a /clear keeping off, with no /branch beside it" },
  { re: /\bthe image check\b/i, why: "the image check, under a name CI does not print" },
  { re: /github\.com\/ymur-dev\/skyggn/, why: "the repository under the author's handle" },
  { re: /\bit has not been seen in either form\b/, why: "the pane's picture as never seen in the Desktop app" },
  { re: /Each command reads its word with any case\. A word it does not take gets one line/, why: "the commands' word rule said again under the README's commands block" },
  { re: /\bbefore 2\.1\.339\b/, why: "the options screen after an install with a cutoff build no run saw" },
  { re: /pluginConfigs\[/, why: "an options key in brackets, where the docs write pluginConfigs.\"<id>\"" },
  // npm's or developer packages, or dependencies, with any verb, or packages from npm; not after "no" and at most one
  // word, so a sentence that says there are none passes
  { re: /(?<!\bno [`*_]*(?:[\w-]+(?:['’]s)?[`*_]* )?)\b(?:npm|dev(?:eloper)?)[`*_'’s -]{0,6}(?:packages|dependenc(?:y|ies))\b|(?<!\bno [`*_]*(?:[\w-]+(?:['’]s)?[`*_]* )?)\b(?:packages|dependenc(?:y|ies))\b[^.]{0,80}?\bfrom[`*_ ]+npm\b/i, why: "an install by name getting packages from npm: an install copies mod/ alone, which holds no package.json or lockfile (plugin-folder.spec.mjs)" },
]
export const notSaidBack = [
  ['README.md', 'only the groups you pick, never who you are.'],
  ['docs/grafana.md', 'Who you are never goes, in any group.'],
  ['README.md', 'Your account is never sent to a remote.'],
  ["README.md", "Mods are early access, so events and methods can change between releases."],
  ["README.md", "Mods are still Early-Access, so events and methods can change between releases."],
  ["README.md", "A new thread starts on, and a `/clear` keeps it off."],
  ["docs/guide.md", "After a `/clear` the conversation stays off: its entry follows the session's new id."],
  ["README.md", "The hologram of the mixed demo, as the image check draws it."],
  ["README.md", "git clone https://github.com/ymur-dev/skyggn ~/tools/skyggn"],
  ["README.md", "it has not been seen in either form, and the phone and the editor have not been looked at."],
  ["README.md", "Each command reads its word with any case. A word it does not take gets one line, and nothing else happens."],
  ['README.md', "At an install by name and at each update, Claude Code fetches skyggn's developer packages from npm; the mod loads none of them."],
  ['docs/runbook.md', 'Each update fetches the developer packages from npm again; the mod loads none of them.'],
  ['SECURITY.md', "at the install and at each update, Claude Code fetches the developer packages that `package-lock.json` lists from npm's registry"],
  ['SECURITY.md', "Claude Code installs skyggn's npm dependencies, with their install scripts off."],
  ['README.md', 'Each update downloads the packages it needs from `npm` again.'],
  ['docs/guide.md', 'An install by name also installs the devDependencies.'],
  ["README.md", "Claude Code asks to add the marketplace, then installs skyggn for you; on builds before 2.1.339 an options screen follows."],
  ["README.md", "- **Options:** under `pluginConfigs[\"skyggn@skyggn\"]` in your settings file."],
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The sections and words the other checks read.
export const MOD_ALONE = /^### The mod alone\n/m
// The stack's commands: the setup line in code, and the mod's own words quoted.
export const STACK = { setup: 'node scripts/grafana.mjs setup', quoted: ['`◈ skyggn  [ open ]`', '`/skyggn off`'] }
// The links the link check asks for: the line of known limits and the page of what is still to do, the picture, the dashboards' runbook,
// and the mark at the top: the dark lockup for a dark page, the light one for a light page and as the img's own src, named skyggn.
export const LINKS = {
  limits: ['docs/guide.md#known-limits', 'docs/grafana.md#known-limits', 'docs/still-to-do.md'], picture: '](docs/images/mixed.png)', dashboards: '](docs/dashboards.md)',
  mark: ['<source media="(prefers-color-scheme: dark)" srcset="docs/images/skyggn-lockup-dark.svg">',
    '<source media="(prefers-color-scheme: light)" srcset="docs/images/skyggn-lockup-light.svg">', '<img alt="skyggn" src="docs/images/skyggn-lockup-light.svg"'],
  // the levels, in the block reach-levels: the dark picture for a dark page, the light one for a light page and as the img's own src
  levels: ['<source media="(prefers-color-scheme: dark)" srcset="docs/images/skyggn-levels-dark.svg">',
    '<source media="(prefers-color-scheme: light)" srcset="docs/images/skyggn-levels-light.svg">', 'src="docs/images/skyggn-levels-light.svg" width='],
}
// The figures of a download, as the README gives them.
export const DOWNLOADS = ['first start downloads about 777 MB, and 181 MB more with Alloy', 'on Linux arm64 it downloads about 712 MB, and 163 MB more with Alloy', 'images take about 3.1 GB on disk, and Alloy\'s about 1.0 GB more', 'on a Mac it downloads about 749 MB, and 98 MB more with Alloy']
// What doctor prints of a remote, in Sending a change.
export const DOCTOR_PRINTS = 'doctor prints none of a remote\'s address, id or label'

// The README's bullets under "What it can reach", each with the call types or events it says, and the call types
// no bullet says, each with why it reaches nothing outside Claude Code. A call type of tests/allowed-calls.txt in
// neither fails, so a new one is said or placed here.
export const REACH_SECTION = /^## What it can reach, and how to check$/
export const REACH = [
  { says: "It hears each prompt, tool call, agent start and turn, and keeps what it shows in the session's state.", calls: ['$.state.get', '$.state.set'], hooks: ['prompt.submit', 'tool.call', 'agent.spawn', 'turn.step', 'turn.complete'] },
  { says: 'It sends to one address, `otlpEndpoint`', calls: ['$.http.fetch'], hooks: [] },
  { says: 'It calls one tool, `TaskStop`, when you press **yes, stop**.', calls: ['$.tool.call'], hooks: [] },
  { says: 'It sends one kind of message: the one you type to an agent.', calls: ['$.session.send'], hooks: [] },
  { says: "It writes one file: Claude Code's plugin store", calls: ['$.store.get', '$.store.set'], hooks: [] },
]
export const NO_REACH = {
  '$.agent.list': "reads the session's agents", '$.clock.every': 'the poller', '$.clock.now': 'the time', '$.command.register': 'its commands', '$.env.get': 'whether a web proxy is set, and what NO_PROXY spares',
  '$.session.id': "the session's id", '$.session.root': "the session's folder", '$.session.usage': "the session's figures",
  '$.theme.clear': "Claude Code's theme, the backdrop", '$.theme.set': "Claude Code's theme, the backdrop",
  '$.ui.invalidate': 'a redraw', '$.ui.open': 'the pane', '$.ui.resolve': 'a confirmation', '$.ui.toast': 'a toast', '$.ui.view': 'what is drawn',
}
const COUNT = ['none', 'one', 'two', 'three']
// The tools bullet, built from the tools the call sites name.
export const toolsBullet = tools => `It calls ${COUNT[tools.length] ?? tools.length} tool${tools.length === 1 ? '' : 's'}, ${tools.map(x => `\`${x}\``).join(', ')}`

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'version', file: 'README.md', re: /\b(\d+\.\d+\.\d+) is tested with Claude Code\b/g },
  { fact: 'tested builds', file: 'README.md', re: /is tested with Claude Code ((?:\d+\.\d+\.\d+)(?:(?:, | and )\d+\.\d+\.\d+)*)/g },
  { fact: 'backdrop floor', file: 'README.md', re: /The backdrop draws on (\d+\.\d+\.\d+) and later/g },
  { fact: 'Node', file: 'README.md', re: /\bNode (\d+\.\d+) or later\b/g },
  { fact: 'repository', file: 'README.md', re: /git clone (https:\/\/github\.com\/[\w.-]+\/[\w.-]+)/g },
  { fact: 'repository path', file: 'README.md', re: /--marketplace ([\w.-]+\/[\w.-]+)/g },
  { fact: 'groups', file: 'README.md', re: /\bnamed parts of the data; there are (\w+)\)/g },
  { fact: 'call types', file: 'README.md', re: /\bthe (\d+) call types of \[?`tests\/allowed-calls\.txt`/g },
  { fact: 'hooks', file: 'README.md', re: /\bthe (\d+) hooks of \[?`tests\/allowed-hooks\.txt`/g },
  { fact: 'mod files', file: 'README.md', re: /\bcounts what an install by name loads: (\d+) files\b/g },
  { fact: 'fetch lines', file: 'README.md', re: /\bshows the only (\w+) places the mod reaches the network\b/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
