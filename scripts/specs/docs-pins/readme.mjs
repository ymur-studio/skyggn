// The pins of README.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: ['commands', 'reach-levels'] }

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
  { file: 'README.md', says: "An install by name and each update copy this repository's `mod` folder alone, and fetch nothing from npm: [Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs), and `mod` holds neither.", why: "what it can reach: an install copies mod/ alone and runs no package manager, as Claude Code's page on loading says, linked on those words; mod/ holds no package.json or lockfile (plugin-folder.spec.mjs)" },
  { file: 'README.md', says: "this repository's `mod` folder alone, under 1 MB, [into Claude Code's plugin cache](https://code.claude.com/docs/en/plugins/loading#in-place-and-copied-plugins)", why: "what an install copies: mod/ alone into the cache, as Claude Code's page on loading says, linked on those words; under 1 MB (plugin-folder.spec.mjs sums it)" },
  { file: 'README.md', says: "Claude Code also keeps [a clone of this whole repository](https://code.claude.com/docs/en/plugins/loading#find-plugins-on-disk) as the marketplace.", why: "the marketplace's clone, as Claude Code's page on loading lists what it keeps on disk (the Remove bullet names the command that takes it out)" },
  { file: 'README.md', says: "skyggn runs on Linux x86_64, and on Windows in its Linux side ([Tested builds](#tested-builds)).", why: "the systems skyggn runs on, near the top, before anyone installs" },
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
  { file: 'README.md', says: "In a clone, `claude plugin validate .` lists the events it listens to and the calls it makes", why: "the check of what the mod reaches: in a clone, since an installed copy holds no tests/" },
  { file: 'README.md', says: "[`tests/allowed-hooks.txt`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-hooks.txt)", why: "the list of events, linked on GitHub for a person with no clone" },
  { file: 'README.md', says: "[`tests/allowed-calls.txt`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-calls.txt)", why: "the list of call types, linked on GitHub for a person with no clone" },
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

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'scripts/lib/doc-tables/reach-levels.mjs', near: 'of README.md (written by scripts/doc-tables.mjs between its markers', to: 'README.md', holds: '<!-- doc-tables:reach-levels -->' },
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
  // the levels, in the block reach-levels: the dark picture for a dark page, the light one for a light page and as the img's own src
  levels: ['<source media="(prefers-color-scheme: dark)" srcset="docs/images/skyggn-levels-dark.svg">',
    '<source media="(prefers-color-scheme: light)" srcset="docs/images/skyggn-levels-light.svg">', 'src="docs/images/skyggn-levels-light.svg" width='],
}
// The figures of a download, as the README gives them.
export const DOWNLOADS = ['first start downloads about 768 MB, and 181 MB more with Alloy', 'images take about 3.0 GB on disk, and Alloy\'s about 1.0 GB more']
// What doctor prints of a remote, in Sending a change.
export const DOCTOR_PRINTS = 'doctor prints none of a remote\'s address, id or label'

// The README's bullets under "What it can reach", each with the call types or events it says, and the call types
// no bullet says, each with why it reaches nothing outside Claude Code. A call type of tests/allowed-calls.txt in
// neither fails, so a new one is said or placed here.
export const REACH_SECTION = /^## What it can reach, and how to check$/
// Check it yourself, under it: its checks, one list item each, counted in its first line.
export const CHECK_SECTION = /^### Check it yourself$/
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
  { fact: 'call types', file: 'README.md', re: /\bthe (\d+) call types of \[?`tests\/allowed-calls\.txt`/g },
  { fact: 'hooks', file: 'README.md', re: /\bthe (\d+) events of \[?`tests\/allowed-hooks\.txt`/g },
  { fact: 'mod files', file: 'README.md', re: /\bcounts what an install by name loads: (\d+) files\b/g },
  { fact: 'fetch lines', file: 'README.md', re: /\bshows the only (\w+) places the mod reaches the network\b/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}

// The words of the levels and of Check it yourself, each held to what it rests on (scripts/specs/docs.spec.mjs, "every
// word of the levels", with cellsWrong for the table). `says`: the words in the README, a figure as the code gives it (the argument: the levels'
// address and counts, and the counts FACTS reads), so a pin follows its figure. `on`: [file, words] the file must hold,
// lines joined: the code it rests on. `checks`: the checks of the docs spec that work it out from the code (RESTS_CHECKS
// there). `half`: why it rests on no code of this repository, only on a page or on what a remote does; such a pin holds
// the words, and the page it names, alone; a half placed in a cell names its page's own sentence, never a heading.
export const RESTS = ({ bind, groups, dashboards, hooks, calls, modFiles, fetchLines }) => [
  // the line at the top
  { says: 'Like any mod, it runs with your permissions', on: [['README.md', 'A mod runs with your permissions ([what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach))']], half: "Claude Code's page on what a mod can reach, linked under the levels" },
  { says: 'and hears each prompt and tool call.', on: [['tests/allowed-hooks.txt', 'prompt.submit'], ['tests/allowed-hooks.txt', 'tool.call'], ['mod/hooks/register.tsx', "on('prompt.submit', async ($, e, next) => {"], ['mod/hooks/register.tsx', "on('tool.call', async ($, e, next) => {"]] },
  { says: 'Out of the box it opens no port,', checks: ['no port'] },
  { says: 'makes no network connection until you give it an address,', on: [['mod/hooks/export.ts', "if (!base) return ''"]], checks: ['empty address', 'fetch in records'] },
  { says: 'writes one file,', on: [['mod/hooks/picks.ts', '$.store.set(PICKS,'], ['mod/hooks/picks.ts', '$.store.set(LOOK_DEFAULT,']], checks: ['store in picks'] },
  { says: 'sends an agent only the words you type,', on: [['mod/hooks/acts.ts', 'const body = act.text.trim()']], checks: ['one send'] },
  { says: 'and stops an agent, a workflow or a background task only when you press **yes, stop**', on: [['mod/hooks/changes.ts', "$.tool.call({ tool: 'TaskStop', task_id: id, consent })"]], checks: ['stop at yes'] },
  { says: '([What it can reach, and how to check](#what-it-can-reach-and-how-to-check)).', on: [['README.md', '## What it can reach, and how to check']], half: 'a link to the section below, which the link check holds' },
  // the line under the heading
  { says: 'Each level above the mod is a choice of its own, made with a command in a clone.', on: [['.claude-plugin/marketplace.json', '"source": "./mod"'], ['package.json', '"bin"']], checks: ['stack outside mod'] },
  { says: 'Nothing unattended widens what goes or to whom.', on: [['scripts/grafana.mjs', 'nothing written: no terminal to ask on.'], ['scripts/lib/setup.mjs', 'a remote is set up in a terminal'], ['scripts/lib/grafana.mjs', 'export const asksFirst = (want, saved) =>']] },
  // the table, cell by cell: each pin placed in its cell by `at` ([level, column]; 'level' is the first column, the
  // level's name and its note), and each cell exactly the pins placed there, in order; beside each row's cells, each step
  // of the picture as its short form (`step`: [level, field]), from the cell pins it shortens (`from`), which the
  // picture's step must say word for word (scripts/specs/doc-tables.spec.mjs)
  { says: 'The mod', at: ['The mod', 'level'], on: [['.claude-plugin/marketplace.json', '"source": "./mod"']] },
  { says: '(the default)', at: ['The mod', 'level'], on: [['.claude-plugin/marketplace.json', '"source": "./mod"']] },
  { says: 'install it by name ([Install](#install))', at: ['The mod', 'You do'], on: [['.claude-plugin/marketplace.json', '"source": "./mod"']] },
  { says: 'the band and the pane', at: ['The mod', 'You get'], on: [['mod/hooks/register.tsx', 'bandHooks(on)'], ['mod/hooks/register.tsx', 'paneHooks(on)']] },
  { says: 'nothing from skyggn', at: ['The mod', 'What leaves this machine'], checks: ['empty address', 'fetch in records'] },
  { says: '`claude plugin uninstall skyggn@skyggn`;', at: ['The mod', 'To undo'], checks: ['plugin id'] },
  { says: 'its one file', at: ['The mod', 'To undo'], on: [['mod/hooks/picks.ts', '$.store.set(PICKS,'], ['mod/hooks/picks.ts', '$.store.set(LOOK_DEFAULT,']], checks: ['store in picks'] },
  { says: 'and the marketplace entry stay', at: ['The mod', 'To undo'], on: [['README.md', 'Then `claude plugin marketplace remove skyggn` takes out the marketplace and its cache.']], half: "what Claude Code's uninstall keeps, as its pages say; the Remove bullet of Install names the rest" },
  { step: ['The mod', 'note'], says: 'the default', from: ['(the default)'] },
  { step: ['The mod', 'does'], says: 'install it by name', from: ['install it by name ([Install](#install))'] },
  { step: ['The mod', 'leaves'], says: 'nothing from skyggn', from: ['nothing from skyggn'] },
  { says: 'A local stack', at: ['A local stack', 'level'], checks: ['stack outside mod', 'levels figures'] },
  { says: 'a clone, then `start`,', at: ['A local stack', 'You do'], checks: ['stack outside mod'] },
  { says: 'and a yes to the settings keys it writes', at: ['A local stack', 'You do'], on: [['scripts/grafana.mjs', "yes = agreed(await ask('write these? [y/N] '))"]] },
  { says: `Grafana, its stores and ${dashboards} dashboards, open on \`${bind}\``, at: ['A local stack', 'You get'], on: [['scripts/lib/doc-tables/reach-levels.mjs', 'export function bindsOf(root, plan = commands) {']], checks: ['levels figures'] },
  { says: 'with no login ([SECURITY.md](SECURITY.md#listeners))', at: ['A local stack', 'You get'], on: [['grafana/conf/grafana.ini', '[auth] disable_login_form = true'], ['grafana/conf/grafana.ini', '[auth.anonymous] enabled = true']] },
  { says: 'nothing of yours;', at: ['A local stack', 'What leaves this machine'], on: [['grafana/conf/grafana.ini', 'reporting_enabled = false'], ['grafana/conf/grafana.ini', 'check_for_updates = false'], ['scripts/lib/grafana.mjs', 'an empty list runs local.alloy']] },
  { says: 'the first start downloads the stack ([how it is checked](SECURITY.md#outbound-connections))', at: ['A local stack', 'What leaves this machine'], on: [['scripts/lib/grafana.mjs', 'does not match its pinned sha256']] },
  { says: '`stop`; the data stays until you delete it', at: ['A local stack', 'To undo'], on: [['scripts/specs/grafana-start.spec.mjs', 'takes the export out and stops the native stack, the collector first, and every file of the data stays'], ['scripts/specs/grafana-token.spec.mjs', 'stop leaves it, and every file of the data']], checks: ['stop keeps data'] },
  { step: ['A local stack', 'note'], says: `open on \`${bind}\``, from: [`Grafana, its stores and ${dashboards} dashboards, open on \`${bind}\``] },
  { step: ['A local stack', 'does'], says: 'a clone, `start`, one yes', from: ['a clone, then `start`,', 'and a yes to the settings keys it writes'] },
  { step: ['A local stack', 'leaves'], says: 'nothing of yours', from: ['nothing of yours;'] },
  { says: 'A remote', at: ['A remote', 'level'], on: [['grafana/alloy/forward.base.alloy', 'metrics = [otelcol.exporter.otlphttp.prometheus.input, otelcol.processor.transform.remote_identity.input]']] },
  { says: '`token`, then `start --to` and the groups you pick', at: ['A remote', 'You do'], on: [['scripts/grafana.mjs', 'async function tokenCmd(words, flags) {'], ['scripts/grafana.mjs', "const QUESTION = 'send which? (blank: nothing;"]] },
  { says: 'a copy at your remote, such as Grafana Cloud', at: ['A remote', 'You get'], on: [['grafana/alloy/forward.base.alloy', 'a copy to a remote OTLP/HTTP endpoint (such as Grafana Cloud'], ['grafana/alloy/forward.base.alloy', 'metrics = [otelcol.exporter.otlphttp.prometheus.input, otelcol.processor.transform.remote_identity.input]']] },
  { says: `the groups you pick (of [${groups}](docs/what-leaves.md))`, at: ['A remote', 'What leaves this machine'], on: [['scripts/lib/grafana.mjs', "the remote's branch is rendered at start from the contract for the saved list"], ['scripts/lib/grafana.mjs', 'export function alloyText(cfg, root, contract = readContract(root)) {']], checks: ['levels figures'] },
  { says: 'and any label you give;', at: ['A remote', 'What leaves this machine'], on: [['scripts/lib/grafana.mjs', 'as service.instance.id on every record']] },
  { says: 'never your Claude account, email, organization or install id ([limits](docs/grafana.md#known-limits));', at: ['A remote', 'What leaves this machine'], on: [['grafana/contract/records.v1.json', '"identity": "who the person is: never forwarded']] },
  { says: 'the remote learns your account there and your network address', at: ['A remote', 'What leaves this machine'], on: [['docs/grafana.md', 'A remote such as Grafana Cloud learns the Grafana Cloud account and the network address of whoever forwards to it, whatever the groups.']], half: 'what any server learns of who sends to it; no code here can hold it' },
  { says: '`start --local` (Alloy alone: `start --stores on --local`);', at: ['A remote', 'To undo'], on: [['scripts/lib/grafana.mjs', '// --local stops forwarding alone'], ['scripts/lib/grafana.mjs', "or ${what} --stores on --local`"]] },
  { says: '`stop` only pauses it;', at: ['A remote', 'To undo'], on: [['scripts/lib/grafana.mjs', "const forward = flags.local || collector !== 'alloy' || !had ? undefined : labeled("]] },
  { says: 'what was sent stays there', at: ['A remote', 'To undo'], on: [['docs/runbook.md', 'What was already sent stays at the remote.']], half: 'what a remote keeps; no code here can hold it' },
  { step: ['A remote', 'does'], says: '`token`, `start --to`, your groups', from: ['`token`, then `start --to` and the groups you pick'] },
  { step: ['A remote', 'leaves'], says: `the groups you pick, of ${groups}`, from: [`the groups you pick (of [${groups}](docs/what-leaves.md))`] },
  { says: 'Cloud dashboards', at: ['Cloud dashboards', 'level'], on: [['scripts/lib/grafana-cloud.mjs', "...io.committed(join('grafana', 'dashboards'))"]] },
  { says: 'gcx signed in as an Editor,', at: ['Cloud dashboards', 'You do'], on: [['scripts/lib/grafana-cloud.mjs', 'pushing needs gcx signed in with the Editor role there']] },
  { says: 'then `cloud push`, and a yes before it stores anything', at: ['Cloud dashboards', 'You do'], on: [['scripts/lib/grafana-cloud.mjs', "// the stack's own check of the files: nothing is stored"], ['scripts/lib/grafana-cloud.mjs', 'const yes = await io.ask(pushQuestion(files, name))']] },
  { says: `the ${dashboards} dashboards in your Grafana Cloud stack`, at: ['Cloud dashboards', 'You get'], on: [['scripts/lib/grafana-cloud.mjs', "...io.committed(join('grafana', 'dashboards'))"]], checks: ['levels figures'] },
  { says: 'the folder `skyggn` and its dashboards, none of your records;', at: ['Cloud dashboards', 'What leaves this machine'], on: [['scripts/lib/grafana-cloud.mjs', "manifestsFor([...io.committed(join('grafana', 'folders')), ...io.committed(join('grafana', 'dashboards'))]"], ['grafana/folders/skyggn.json', '"kind": "Folder", "metadata": { "name": "skyggn" }']] },
  { says: "the token stays in gcx's file ([more](SECURITY.md#outbound-connections))", at: ['Cloud dashboards', 'What leaves this machine'], on: [['scripts/lib/grafana-cloud.mjs', "join(home, '.config', 'gcx', 'config.yaml')"]] },
  { says: "delete the folder `skyggn` and the service account there, and gcx's file here", at: ['Cloud dashboards', 'To undo'], on: [['docs/runbook.md', `In a Grafana Cloud stack, the folder \`skyggn\` and its ${dashboards} dashboards stay until you delete them there. So does the service account gcx used`], ['docs/runbook.md', "With gcx, its own config file, which `gcx config path` names, holds gcx's sign-in, a service account's token or a browser sign-in: delete it by hand too."]], half: "what a person deletes at the remote and in gcx's file; no command of skyggn does it" },
  { step: ['Cloud dashboards', 'does'], says: 'gcx, `cloud push`, a yes', from: ['gcx signed in as an Editor,', 'then `cloud push`, and a yes before it stores anything'] },
  { step: ['Cloud dashboards', 'leaves'], says: 'the dashboards, no records', from: ['the folder `skyggn` and its dashboards, none of your records;'] },
  // the line under the table
  { says: '`setup`, `start`, `stop`, `token` and `cloud push` are `node scripts/grafana.mjs` commands, run in a clone;', checks: ['stack commands', 'stack outside mod'] },
  { says: '`setup` offers the stack and a remote, asking before each step.', on: [['scripts/lib/setup.mjs', '// setup: the first steps, asking before each.']] },
  { says: '[The runbook, section 9](docs/runbook.md#9-taking-it-down) takes each level down in full.', on: [['docs/runbook.md', '## 9. Taking it down']], half: 'a page, which the link check holds' },
  // the line under the block
  { says: 'The picture and the table are written by `node scripts/doc-tables.mjs` from `scripts/lib/doc-tables/reach-levels.mjs`,', checks: ['levels block'] },
  { says: "which reads the stack's address and how many groups and dashboards there are from the files that hold them.", on: [['scripts/lib/doc-tables/reach-levels.mjs', 'const groups = readContract(root).groups.length'], ['scripts/lib/doc-tables/reach-levels.mjs', "const dashboards = readdirSync(join(root, 'grafana', 'dashboards')).filter(f => f.endsWith('.json')).length"]], checks: ['levels figures'] },
  { says: 'A spec fails when either differs from what it writes,', on: [['scripts/specs/doc-tables.spec.mjs', 'assert.deepEqual(blocksWrong(PAGES, MADE), [])'], ['scripts/specs/doc-tables.spec.mjs', 'assert.deepEqual(filesWrong(ROOT, FILES), [])']] },
  { says: 'and holds each cell to the code it rests on or, where no code here can, to a page.', checks: ['cells held'] },
  { says: 'Run it in a clone; `git diff` then shows no change.', on: [['scripts/specs/doc-tables.spec.mjs', "for (const file of written) assert.equal(readFileSync(file, 'utf8'), read(file.slice(tree.length + 1)), file)"]] },
  // the rest of the section, down to Check it yourself: what the mod alone does, each bullet also held to the call sites
  // (reach bullets), then what start, stop and a remote do
  { says: 'A mod runs with your permissions ([what a mod can reach](https://code.claude.com/docs/en/plugins/mods/overview#what-a-mod-can-reach)).', half: "Claude Code's page on what a mod can reach, linked on those words" },
  { says: 'What the mod alone does with them:', checks: ['reach bullets'] },
  { says: "It hears each prompt, tool call, agent start and turn, and keeps what it shows in the session's state.", on: [['tests/allowed-hooks.txt', 'prompt.submit'], ['tests/allowed-hooks.txt', 'tool.call'], ['tests/allowed-hooks.txt', 'agent.spawn'], ['tests/allowed-hooks.txt', 'turn.step'], ['tests/allowed-hooks.txt', 'turn.complete']], checks: ['reach bullets'] },
  { says: 'It calls one tool, `TaskStop`, when you press **yes, stop**.', checks: ['stop at yes', 'reach bullets'] },
  { says: 'It sends one kind of message: the one you type to an agent.', checks: ['one send', 'reach bullets'] },
  { says: "It writes one file: Claude Code's plugin store, with each thread's look fold presses and off, and the default for new threads.", on: [['mod/hooks/picks.ts', '$.store.set(PICKS,'], ['mod/hooks/picks.ts', '$.store.set(LOOK_DEFAULT,']], checks: ['store in picks', 'reach bullets'] },
  { says: "An install by name and each update copy this repository's `mod` folder alone, and fetch nothing from npm:", on: [['.claude-plugin/marketplace.json', '"source": "./mod"'], ['scripts/specs/plugin-folder.spec.mjs', "test('a package.json or a lockfile anywhere in mod/ is refused, and a file of another name passes'"]] },
  { says: '[Claude Code runs a package manager (npm or Bun) only for a plugin folder that holds a `package.json` and a lockfile](https://code.claude.com/docs/en/plugins/loading#when-the-dependency-install-runs),', half: "Claude Code's page on loading, linked on those words" },
  { says: 'and `mod` holds neither.', on: [['scripts/specs/plugin-folder.spec.mjs', "test('a package.json or a lockfile anywhere in mod/ is refused, and a file of another name passes'"]] },
  { says: 'It sends to one address, `otlpEndpoint`,', checks: ['empty address', 'fetch in records', 'reach bullets'] },
  { says: 'empty until you set it, or until `on`, or `start` with your yes, writes it:', on: [['scripts/lib/grafana.mjs', "['otlpEndpoint', endpoint],"], ['scripts/grafana.mjs', "yes = agreed(await ask('write these? [y/N] '))"]], checks: ['empty address'] },
  { says: 'its records of each agent, workflow run, task and session, and a metrics point at most once a minute while a session is at work;', on: [['mod/hooks/export.ts', 'export function agentRecord('], ['mod/hooks/export.ts', 'export function runRecord('], ['mod/hooks/export.ts', 'export function taskRecord('], ['mod/hooks/export.ts', 'export function sessionRecord('], ['mod/hooks/export.ts', 'export const POINT_MS = 60 * 1000'], ['mod/hooks/export.ts', 'return last === undefined || now - last >= POINT_MS']] },
  { says: '`https://` to any host, or `http://` to this machine alone (`127.0.0.1`, `localhost` or `[::1]`, as a URL parser reads the host);', on: [['mod/hooks/export.ts', "const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]']"], ['mod/hooks/export.ts', "if (url.protocol === 'http:' && !LOOPBACK.includes(url.hostname)) return ''"]] },
  { says: "never after a redirect, which stops skyggn's sending until the mod is loaded again,", on: [['mod/hooks/records.ts', "redirect: 'manual'"], ['mod/hooks/records.ts', 'if (redirected) out.redirected = true'], ['mod/hooks/records.ts', 'if (out.redirected) return']] },
  { says: 'except on Claude Code 2.1.318, which follows one, so the records and the point go where the redirect points ([Known limits](docs/guide.md#known-limits)).', on: [['mod/hooks/records.ts', '2.1.318 follows one whatever a POST asks'], ['docs/guide.md', 'but 2.1.318 follows it all the same, so there the records go where the redirect points']], half: 'what Claude Code 2.1.318 does with a redirect, which no code here decides; the guide\'s Known limits say it' },
  { says: "`node scripts/grafana.mjs start` asks before it writes the settings keys that send the stack Claude Code's telemetry and skyggn's records,", on: [['scripts/grafana.mjs', "yes = agreed(await ask('write these? [y/N] '))"], ['scripts/lib/grafana.mjs', "['CLAUDE_CODE_ENABLE_TELEMETRY', '1'],"], ['scripts/lib/grafana.mjs', "['otlpEndpoint', endpoint],"]] },
  { says: 'and `stop` takes them out.', on: [['scripts/grafana.mjs', 'const { file, out } = planOff(cfg, {}, settingsPath)']] },
  { says: 'A remote gets a copy only if you forward one.', on: [['scripts/lib/grafana.mjs', 'an empty list runs local.alloy'], ['scripts/lib/grafana.mjs', 'return sends(cfg) ? forwardText(']] },
  { says: `It gets only the groups you pick (named parts of the data; there are ${groups}),`, on: [['scripts/lib/grafana.mjs', "the remote's branch is rendered at start from the contract for the saved list"]], checks: ['levels figures'] },
  { says: "never the identity keys Claude Code sends (within [the stack's Known limits](docs/grafana.md#known-limits)): your Claude account and email, organization and install id.", on: [['grafana/contract/records.v1.json', '"identity": "who the person is: never forwarded']] },
  { says: 'Prompt text, project names, commands and tool details are in no group either.', on: [['grafana/contract/records.v1.json', 'Identity and words never go.'], ['grafana/contract/records.v1.json', '"words": "what a person or an agent wrote: prompts, replies, descriptions, labels, error texts, folder names"']] },
  { says: 'The groups come from one file, `grafana/contract/records.v1.json`,', on: [['scripts/lib/grafana.mjs', "export const CONTRACT = join('grafana', 'contract', 'records.v1.json')"], ['scripts/lib/grafana.mjs', 'export function alloyText(cfg, root, contract = readContract(root)) {']] },
  { says: 'and [docs/what-leaves.md](docs/what-leaves.md) lists each key.', on: [['scripts/what-leaves.mjs', 'const text = whatLeaves(readContract(root), PANEL_NEEDS)']] },
  { says: 'A remote still learns your Grafana Cloud account and the network address you send from.', on: [['docs/grafana.md', 'A remote such as Grafana Cloud learns the Grafana Cloud account and the network address of whoever forwards to it, whatever the groups.']], half: 'what any server learns of who sends to it; no code here can hold it' },
  { says: 'Ports, and how to report a security problem: [SECURITY.md](SECURITY.md).', on: [['SECURITY.md', '## Listeners'], ['SECURITY.md', '## Reporting a vulnerability']], half: 'a page, which the link check holds' },
  // Check it yourself
  { says: 'Three checks, for a reader who trusts nothing:', checks: ['three checks'] },
  { says: 'In a clone, `claude plugin validate .` lists the events it listens to and the calls it makes,', on: [['scripts/specs/access.spec.mjs', "test('the approved call types are exactly the ones the mod makes, one a line, sorted'"]] },
  { says: `which should be the ${hooks} events of [\`tests/allowed-hooks.txt\`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-hooks.txt) and the ${calls} call types of [\`tests/allowed-calls.txt\`](https://github.com/ymur-studio/skyggn/blob/main/tests/allowed-calls.txt).`, on: [['scripts/specs/access.spec.mjs', "test('the approved hooks are exactly the ones the mod registers, one a line'"]] },
  { says: 'The line at the top rests on four of them: `$.http.fetch` for the one address, `$.store.set` for the one file, `$.session.send` for the message you type, and `$.tool.call` for `TaskStop`.', checks: ['four call types'] },
  { says: `\`find mod -type f | wc -l\` counts what an install by name loads: ${modFiles} files, all of them text.`, on: [['.claude-plugin/marketplace.json', '"source": "./mod"']], checks: ['mod files text'] },
  { says: `\`grep -rnF '$.http.fetch' mod\` then shows the only ${fetchLines} places the mod reaches the network, both in \`mod/hooks/records.ts\`.`, checks: ['fetch lines'] },
  { says: "`node scripts/what-leaves.mjs` writes [docs/what-leaves.md](docs/what-leaves.md) again from the contract and the dashboards' needs;", on: [['scripts/what-leaves.mjs', 'const text = whatLeaves(readContract(root), PANEL_NEEDS)']] },
  { says: '`git diff` then shows no change.', on: [['scripts/specs/what-leaves.spec.mjs', "test('the page is what the generator makes of the contract and the map, byte for byte, and written again it changes nothing'"]] },
  { says: 'The groups a remote gets are rendered at each start from the same contract.', on: [['scripts/lib/grafana.mjs', "the remote's branch is rendered at start from the contract for the saved list"], ['scripts/lib/grafana.mjs', 'export function alloyText(cfg, root, contract = readContract(root)) {']] },
  { says: "An update that adds a call type or an event changes `tests/allowed-calls.txt` or `tests/allowed-hooks.txt`, since a spec holds both to validate's own lists:", on: [['scripts/specs/access.spec.mjs', "test('the approved call types are exactly the ones the mod makes, one a line, sorted'"], ['scripts/specs/access.spec.mjs', "test('the approved hooks are exactly the ones the mod registers, one a line'"]] },
  { says: 'compare them between two versions before you update.', half: 'advice to a person, which rests on the words before it' },
]
// The README's paragraphs and list items every word of which RESTS holds, each found by its first words; the table's
// cells are held by the pins placed in them.
export const RESTED = ['Like any mod, it runs with your permissions', 'Each level above the mod is a choice', '`setup`, `start`, `stop`, `token` and `cloud push` are', 'The picture and the table are written by',
  'A mod runs with your permissions', '- It hears each prompt', '- It calls one tool', '- It sends one kind of message', '- It writes one file', '- An install by name and each update', '- It sends to one address',
  '`node scripts/grafana.mjs start` asks before', 'The groups come from one file',
  'Three checks, for a reader who trusts nothing', '- In a clone, `claude plugin validate .`', '- `find mod -type f | wc -l`', '- `node scripts/what-leaves.mjs` writes', 'An update that adds a call type']
