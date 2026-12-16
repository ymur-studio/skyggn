// The pins of the pages under docs/agents/: the words scripts/specs/docs.spec.mjs holds them to, each list joined
// there with every other page's in the order written here.

// What the pages under docs/agents/ opt into, each off until set here and holding for every one of them: FLAGS in
// scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: [] }

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /a line pasted with it never reaches the shell \(/, why: 'a pasted line never reaching the shell, whenever it comes' },
  { re: /or a key an older version stored/, why: 'a key an older version stored, read on purpose' },
  { re: /\btimer stops only when the module is loaded again\b/i, why: "a timer that stops only at a load, which the pages do not say" },
]
export const notSaidBack = [
  ['docs/agents/collector.md', 'so a line pasted with it never reaches the shell (`more` refuses it)'],
  ['docs/agents/testing.md', 'a form outside skyggn or a key an older version stored, each on its list'],
  ["docs/agents/engine.md", "by those pages a timer stops only when the module is loaded again, so the poller goes on."],
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {
  '--keep <days>': 'a flag of the stack',
  '--stores on|off': 'a flag of the stack',
  "{text: '', value: <uid>}": 'what cloud files writes into a dashboard, not a line it prints',
  "'my stack'": 'a value, as the commands print it (in docs/agents/stack.md)',
}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The line of docs/agents/stack.md on the three dashboards that ask stores, which names the import.
export const ASKING = '- The three dashboards that ask stores'

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here.
export const facts = [
  { fact: 'reports kept', file: 'docs/agents/engine.md', re: /\bthe newest (\d[\d,]*) \(`REPORTS_KEPT`\)/g },
  { fact: 'picks kept', file: 'docs/agents/engine.md', re: /\bthe newest ([\d,]+) threads \(`PICKS_KEPT`\)/g },
  { fact: 'throttle seconds', file: 'docs/agents/engine.md', re: /`THROTTLE_MS` \((\d+) s\)/g },
  { fact: 'undo seconds', file: 'docs/agents/engine.md', re: /\bfor (\d+) s \(`UNDO_MS`/g },
  { fact: 'refresh range', file: 'docs/agents/engine.md', re: /`refreshSeconds` (from \d+ to \d+) \(`refreshEvery`\)/g },
  { fact: 'picks wait seconds', file: 'docs/agents/engine.md', re: /\bgiven up at (\d+) s on the module's clock \(`PICKS_WAIT_MS`/g },
  { fact: 'picks wait seconds', file: 'docs/agents/engine.md', re: /\bwaits up to (\d+) s for each ask it waits on\b/g },
  { fact: 'post wait seconds', file: 'docs/agents/telemetry.md', re: /\bgives a POST up at (\d+) s on the module's clock\b/g },
  { fact: 'doctor lines', file: 'docs/agents/stack.md', re: /\ba line on each of the (\d+) things in `LINES`/g },
  { fact: 'records waiting', file: 'docs/agents/telemetry.md', re: /\bheld to ([\d,]+) \(`WAITING_KEPT`\)/g },
  { fact: 'keep days', file: 'docs/agents/stack.md', re: /\bThe stores keep (\d+) days by default\b/g },
  { fact: 'grafana check offset', file: 'docs/agents/stack.md', re: /\bruns its own stack at offset (\d+), or at `SKYGGN_GRAFANA_OFFSET` when that is set\b/g },
  { fact: 'SDK', file: 'docs/agents/stack.md', re: /\bFoundation SDK \((v\d+\.\d+\.\d+)\b/g },
  { fact: 'lists', file: 'docs/agents/collector.md', re: /\beach of the ([\d,]+) lists\b/g },
  { fact: 'groups', file: 'docs/agents/collector.md', re: /\ba \*group\* is one of the contract's (\w+)\b/g },
  { fact: 'alloy check offset', file: 'docs/agents/collector.md', re: /\bat offset (\d+) unless `SKYGGN_GRAFANA_OFFSET` is set\b/g },
  { fact: 'Alloy', file: 'docs/agents/collector.md', re: /`alloy-(\d+\.\d+\.\d+)` in the cache\b/g },
  { fact: 'grafana lane offset', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_GRAFANA_OFFSET` \((\d+) by default\)/g },
  { fact: 'alloy lane offset', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_ALLOY_OFFSET` \((\d+)\)/g },
  { fact: 'Go', file: 'docs/agents/testing.md', re: /\bGo (\d+\.\d+) with the SDK\b/g },
  { fact: 'hosted spec files', file: 'docs/agents/testing.md', re: /`SKYGGN_CI_SPEC_FILES=(\d+)`/g },
  { fact: 'hosted spec files', file: 'docs/agents/testing.md', re: /\bthe commit job's `SKYGGN_CI_SPEC_FILES` is (\d+)\b/g },
]

// The Claude Code builds the pages name that are neither tested nor the backdrop's floor, each with why it is named:
// none, as the pages name a build only where the code branches on it.
export const otherBuilds = {}

// The lines the pages quote as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {
  'Task … is not running (status: killed|completed|failed)': "Claude Code's TaskStop answer for a task that has ended, which endedAs in mod/hooks/changes.ts reads (docs/agents/engine.md)",
}
