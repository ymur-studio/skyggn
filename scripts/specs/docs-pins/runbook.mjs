// The pins of docs/runbook.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

const RUNBOOK = 'docs/runbook.md'

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why:
// the bound a claim keeps, and what Claude Code's own pages give. Its argument holds the values built from the code.
export const says = () => [
  { file: RUNBOOK, says: 'the dashboards written for a Grafana Cloud stack, `~/.cache/skyggn/push/`, by hand.', why: "the take-down: the push folder cloud files writes and keeps (pushFolder)" },
  { file: RUNBOOK, says: 'In a Grafana Cloud stack, the folder `skyggn` and its four dashboards stay until you delete them there.', why: 'the take-down: what a Grafana Cloud stack keeps' },
  { file: RUNBOOK, says: '`/status` in Claude Code names the managed source it selected on its `Setting sources` line', why: "/status: the managed source selected" },
  { file: RUNBOOK, says: "`git clone https://github.com/ymur-studio/skyggn ~/tools/skyggn`", why: "the repository's address" },
  { file: RUNBOOK, says: "`claude plugin test`, run from a folder with no mod, tells whether mods can load here", why: "nothing shows: whether mods can load here" },
  { file: RUNBOOK, says: "Check that this folder's trust prompt was accepted, and that the session was not started with `claude --safe-mode`.", why: "nothing shows: the trust prompt and safe mode" },
  { file: RUNBOOK, says: "**A background task or a workflow run keeps reading as running after it ended**", why: "the built-in guard: a task or a run that keeps reading as running" },
  { file: RUNBOOK, says: "## 10. What to look after", why: "what to look after" },
  { file: RUNBOOK, says: "The debug log (`claude --debug`) has a line starting `hooks module` for a mod it refused ([Claude Code's troubleshooting](https://code.claude.com/docs/en/plugins/mods/troubleshoot))", why: "nothing shows: the debug log's line to look for, on Claude Code's page" },
  { file: RUNBOOK, says: "About 2,000 records wait, and go once it answers ([While sending fails](grafana.md#while-sending-fails)).", why: "sending fails in the runbook: records wait and go again (a redirect is the guide's Known limits)" },
  { file: RUNBOOK, says: 'A label is 1 to 32 letters, digits, dashes or underscores, starting with a letter or a digit.', why: "the label's rule, in LABEL_RULE's words" },
  { file: RUNBOOK, says: 'Everyone who reads the remote sees it, so pick one that says nothing about you, and give each machine its own.', why: 'the label: seen by every reader of the remote, one per machine' },
  { file: RUNBOOK, says: 'By setup, while the stack is down: answer `alone`', why: "setup's Alloy alone: offered only while the stack is down, as its heading says" },
  { file: RUNBOOK, says: "under the portal's **Security**, **Access Policies**, create a policy with those scopes, then **Add token** to it. Grafana shows a token once", why: "the token: where it is made, and shown once, by Grafana's page on access policies" },
  { file: RUNBOOK, says: 'It is never shown, and never goes on a command line.', why: 'the token: asked for unseen, never in an argument' },
  { file: RUNBOOK, says: 'It goes into a file readable by you alone, in `~/.config/skyggn/`: on Windows, in the Linux home, not on a Windows drive.', why: "the token's file: its mode, and in the Linux home on Windows (tokenFileOf)" },
  { file: RUNBOOK, says: 'installed by name, `claude plugin list` shows `skyggn@skyggn` and whether it is on', why: "nothing shows: an install by name looked for where Claude Code's pages say it shows" },
  { file: RUNBOOK, says: 'answer `alone` at its second step. It is never the default, and `setup --yes` never picks it.', why: "setup's Alloy alone: offered, never the default, never under --yes" },
  { file: RUNBOOK, says: 'A blank answer, or a list start refuses, starts nothing and saves nothing.', why: 'Alloy alone: a blank or refused list starts nothing and saves nothing' },
  { file: RUNBOOK, says: 'Nothing starts Alloy alone again after a reboot, and what Claude Code sends until then is lost', why: 'Alloy alone after a reboot' },
  { file: RUNBOOK, says: '### Once for each Cloud stack', why: 'the dashboards: once for each Cloud stack, not each machine' },
  { file: RUNBOOK, says: "from one machine already on the new version, `node scripts/grafana.mjs cloud push` again, so the stack has the new version's dashboards", why: 'updating: the dashboards pushed again to each Cloud stack that has them' },
  { file: RUNBOOK, says: 'and names `cloud push` for the dashboards in Grafana Cloud (section 6, step 7), which it never runs.', why: "setup's step 4, or Alloy alone's last lines: it names cloud push and never runs it" },
  { file: RUNBOOK, says: 'then run `node scripts/grafana.mjs cloud push` in your own terminal', why: 'step 7: cloud push needs a terminal of your own, and refuses without one' },
  { file: RUNBOOK, says: "The first time, it asks your stack's address, `https://<stack>.grafana.net`, not shown as you type.", why: "step 7: the guided sign-in's first question, the address asked unseen (askHidden)" },
  { file: RUNBOOK, says: "At `start gcx's sign-in? [y/N]`, type `y`, not the token.", why: "step 7: the yes before gcx's own sign-in, whose own prompt takes the token; a token pasted at the yes is refused (signIn)" },
  { file: RUNBOOK, says: "Where a data source menu has several, Enter takes your stack's own.", why: "cloud push: Grafana Cloud's own form listed first (pickSources), so Enter takes it" },
  { file: RUNBOOK, says: 'The dashboards need nothing from this machine once another pushed them (step 7).', why: 'machine two: the dashboards are the Cloud stack\'s, pushed once from any one machine' },
  { file: RUNBOOK, says: 'is lost; the same holds whenever Windows stops its Linux side.', why: 'Alloy alone down once Windows stops its Linux side' },
  { file: RUNBOOK, says: "Setup writes the settings of that Claude Code, in the Linux home; the Desktop app on Windows reads the Windows side's settings, which setup does not write.", why: 'Windows: setup writes the Linux side\'s settings alone' },
  { file: RUNBOOK, says: "Where both are on, the clone loads in the installed copy's place; `enabledPlugins.\"skyggn@inline\": false` turns the clone off.", why: 'a clone beside skyggn installed by name, and the key that turns the clone off (cloneOffLine)' },
  { file: RUNBOOK, says: "it shows the line and asks `write it? [y/N]`, and its first write keeps a copy beside the file, `settings.json.before-skyggn-setup`.", why: "setup asks before it writes the settings, and keeps a copy (COPY_SUFFIX)" },
  { file: RUNBOOK, says: "asks `write these? [y/N]` (answer `y`), and at its first write keeps a copy beside the file, `settings.json.before-skyggn-grafana`.", why: 'start asks before it writes the settings, and keeps a copy (copyOf)' },
  { file: RUNBOOK, says: "Open it: there is no login, and only this machine can reach it.", why: 'Grafana on 127.0.0.1 with no login' },
  { file: RUNBOOK, says: "Each update copies the new `mod` folder alone and fetches nothing from npm", why: "what an update of the install by name reaches: mod/ alone, and no npm (the README says why; plugin-folder.spec.mjs holds mod/)" },
  { file: RUNBOOK, says: "From a clone, doctor's `mod` line ends with `move this folder's hooks/ out of it` when a `hooks/hooks.json` at the clone's top names a hooks module beside `mod/hooks/hooks.json`: where the settings name the clone, Claude Code loads neither.", why: "a hooks/hooks.json left at a clone's top: doctor's leftover line, its end quoted (quoted holds it to doctor.mjs; doctor.spec.mjs holds when it shows)" },
  { file: RUNBOOK, says: "Doctor prints none of the remote's address, id, label or token, nor a gcx server or context; it opens neither the token file nor gcx's config files, and changes none of skyggn's, Claude Code's or gcx's files.", why: "what doctor prints, opens and changes (doctor.mjs's head)" },
  { file: RUNBOOK, says: "It asks Docker's daemon (this machine's unless `DOCKER_HOST` or the Docker context points elsewhere) and the stack on 127.0.0.1, runs `claude` and gcx here, gcx with its telemetry off, and never asks the remote.", why: "what doctor asks, and the remote never (cleanGcxEnv's GCX_TELEMETRY)" },
  { file: RUNBOOK, says: "deletes the stack's volumes, and those of every clone run under the same compose project name.", why: 'the take-down: down -v reaches every clone under one compose project' },
]

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /names the one in force on its `Setting sources` line/, why: "/status naming the source of every env key" },
  { re: /\b(?:otherwise|each time)\b[^.;]*\bprints the three (?:gcx )?lines\b/i, why: "cloud push's lines by hand said wider than where gcx has no stack: a context with a stack is pushed, with no lines by hand (pushFlow)" },
  { re: /\bstays? loaded\b/i, why: "setup's no as keeping the other copy loaded, which it does not see" },
  { re: /\b(?:loaded|loads?) (?:in (?:its|this folder's) place|another (?:copy of )?skyggn)\b|\b(?:another (?:copy|skyggn)|the other copy)\b[^.;:]*\b(?:is|are|still|remains?|left) loaded\b|\b(?:another (?:copy(?: of skyggn)?|skyggn)|the other copy) (?:still )?loaded\b|\b(?:is|are|still|remains?|left) loaded\b[^.;:]*\b(?:another (?:copy|skyggn)|the other copy)\b/i, why: "another copy as loaded, where setup and doctor say the settings name it" },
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
]

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = [
  { file: 'scripts/lib/doc-tables/reach-levels.mjs', near: '[The runbook, section 9](docs/runbook.md#9-taking-it-down)', to: RUNBOOK, holds: '## 9. Taking it down' },
  { file: 'CLAUDE.md', near: '`docs/runbook.md` takes a person through it', to: RUNBOOK, holds: '## 2. Install the mod' },
  { file: 'scripts/lib/grafana.mjs', near: 'and one on the Windows side reads its own (docs/runbook.md, 1)', to: RUNBOOK, holds: 'Where doctor\'s `claude` line says `none in the Linux side`, install Claude Code in the Linux side' },
  { file: 'scripts/lib/setup.mjs', near: 'or add it by hand (docs/runbook.md, 2)', to: RUNBOOK, holds: '## 2. Install the mod' },
  { file: 'scripts/lib/setup.mjs', near: '--label <name> (docs/runbook.md, 6)', to: RUNBOOK, holds: '## 6. A remote: Grafana Cloud' },
  { file: 'scripts/lib/setup.mjs', near: 'traces:write (docs/runbook.md, 6)', to: RUNBOOK, holds: '## 6. A remote: Grafana Cloud' },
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
export const DOWNLOADS = ['downloads about 768 MB', 'about 3.0 GB on disk', 'about 1.0 GB more on disk', 'about 181 MB to download']
// The Cloud section, and its step that answers send which?
export const CLOUD = { heading: /^## \d+\. A remote: Grafana Cloud$/, step: 'send which?' }
// Step 7, the dashboards in Grafana Cloud: what it gives: cloud push, and the ways by hand linked.
export const PUSH_STEP = {
  step: /^7\. Put the \w+ dashboards into your Grafana Cloud stack/,
  want: [
    '](grafana.md#the-dashboards-in-grafana-cloud)', '`node scripts/grafana.mjs cloud push`', '](grafana.md#pushed-with-gcx)', '](grafana.md#step-by-step-with-gcx)',
    "Grafana's **Import** page", '](grafana.md#imported-by-hand)',
  ],
}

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
