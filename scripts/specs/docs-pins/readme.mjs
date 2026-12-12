// The pins of README.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: ['commands'] }

// The sentences held in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => [
  { file: 'README.md', says: 'which keeps the history on your machine', why: 'the opening: the local stack keeps the history on this machine' },
  { file: 'README.md', says: 'A remote such as Grafana Cloud gets a copy only if you forward one', why: 'the opening: a remote gets the history only when you forward a copy' },
  { file: 'README.md', says: "never the identity keys Claude Code sends (within [the stack's Known limits](docs/grafana.md#known-limits))", why: 'identity: the keys the door reads, within its limits' },
  { file: "README.md", says: "a Claude Code conversation, carried on across a `/clear` or a `/branch`", why: "the thread: carried on across a /clear or a /branch" },
  { file: "README.md", says: "your usage windows, at the pane's foot and in the band, never sent or logged; asking for them sends no request", why: "your limits: never sent or logged, and asked with no request" },
  { file: "README.md", says: "empty until you set it, or until `on`, or `start` with your yes, writes it", why: "what it can reach: who writes otlpEndpoint" },
  { file: "README.md", says: "`https://` to any host, or `http://` to this machine alone (`127.0.0.1`, `localhost` or `[::1]`, as a URL parser reads the host)", why: "what it can reach: the addresses it sends to" },
  { file: "README.md", says: "never after a redirect, which stops skyggn's sending until the mod is loaded again", why: "what it can reach: a redirect not followed" },
  { file: "README.md", says: "except on Claude Code 2.1.318, which follows one", why: "what it can reach: 2.1.318 following a redirect" },
  { file: "README.md", says: "At an install by name and at each update, Claude Code fetches skyggn's developer packages from npm, [with their install scripts off](https://code.claude.com/docs/en/plugins/loading#limits-on-the-dependency-install); the mod loads none of them.", why: "what it can reach: the npm fetch at an install by name, Claude Code's, its install scripts off as Claude Code's page on loading says, linked on those words" },
  { file: "README.md", says: "Prompt text, project names, commands and tool details are in no group either.", why: "what a remote can get: words and commands in no group" },
  { file: "README.md", says: "A remote still learns your Grafana Cloud account and the network address you send from.", why: "what a remote learns whatever the groups" },
  { file: "README.md", says: "A newer build may behave differently.", why: "a build newer than the tested ones" },
  { file: "README.md", says: "skyggn and its stack run on Linux x86_64, and on Windows in its Linux side; macOS, ARM machines and Windows outside its Linux side are in [Still to do](docs/still-to-do.md).", why: "the systems skyggn runs on, and the ones still to try, before anyone installs" },
  { file: "README.md", says: "report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in an issue", why: "a security problem: reported privately" },
  { file: 'README.md', says: 'Claude Code may ask to add the marketplace and where to install it: Enter takes `Install for you (user scope)`, and Escape skips an options screen if one follows.', why: 'the install by name: its questions as ones a build may ask, since builds differ in them' },
  { file: 'README.md', says: '`claude plugin install skyggn --marketplace ymur-studio/skyggn` installs without asking', why: 'the install by name from the shell: no question asked' },
  { file: 'README.md', says: "on Linux x86_64 it also offers Alloy alone in the stack's place", why: 'setup: Alloy alone offered on Linux x86_64' },
  { file: 'README.md', says: 'a session already open loads it at `/reload-plugins`', why: "an install from the shell beside an open session, by Claude Code's pages" },
  { file: 'README.md', says: "**The Desktop app** [reads the settings a terminal on the same machine writes](https://code.claude.com/docs/en/plugins/install#choose-an-install-scope), so install from that terminal.", why: "the Desktop app's road to an install, as Claude Code's page on installing says, linked on those words" },
  { file: 'README.md', says: "On Windows the app reads the Windows side's settings, not the Linux side's ([the runbook, section 1](docs/runbook.md#1-before-you-start)).", why: "the Desktop app on Windows: not the Linux side's settings, as the runbook's section 1 says" },
  { file: 'README.md', says: "Then `claude plugin marketplace remove skyggn` takes out the marketplace and its cache.", why: "what an uninstall keeps, and the command that takes it out, by Claude Code's pages" },
  { file: 'README.md', says: "Where skyggn is also installed by name, the clone loads in the installed copy's place.", why: 'a clone beside an install by name: the clone loads' },
]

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
  ["README.md", "Claude Code asks to add the marketplace, then installs skyggn for you; on builds before 2.1.339 an options screen follows."],
  ["README.md", "- **Options:** under `pluginConfigs[\"skyggn@skyggn\"]` in your settings file."],
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'CLAUDE.md', near: 'The README says what it is and how to install it', to: 'README.md', holds: '## Install' },
  { file: 'CLAUDE.md', near: 'Update the README or the doc it links', to: 'README.md', holds: '## Read more' },
  { file: 'docs/agents/testing.md', near: '`scripts/specs/docs.spec.mjs` holds a person\'s docs', to: 'README.md', holds: '## Commands' },
  { file: 'scripts/lib/grafana.mjs', near: 'clone skyggn and run setup there (README.md, Install)', to: 'README.md', holds: '## Install' },
  // a made-up finding of one of the sample session's agents, no pointer
  { file: 'scripts/lib/grafana-demo.mjs', near: 'The README still names the old config file', to: null },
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
}
// The figures of a download, as the README gives them.
export const DOWNLOADS = ['first start downloads about 768 MB, and 181 MB more with Alloy', 'images take about 3.0 GB on disk, and Alloy\'s about 1.0 GB more']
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
  '$.agent.list': "reads the session's agents", '$.clock.every': 'the poller', '$.clock.now': 'the time', '$.command.register': 'its commands',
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
  { fact: 'call types', file: 'README.md', re: /\bthe (\d+) call types of `tests\/allowed-calls\.txt`/g },
  { fact: 'hooks', file: 'README.md', re: /\bthe (\d+) events of `tests\/allowed-hooks\.txt`/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
