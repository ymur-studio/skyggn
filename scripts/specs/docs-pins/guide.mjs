// The pins of docs/guide.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blocks: ['settings'] }

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = [
  { re: /\b(?:\/clear|\/branch|reset)\b[^.]*\b(?:off|presses|picks)\b[^.]*\b(?:without the store|whatever the store does|even (?:where|when|if) the store (?:refuses|fails|does not answer))\b/i, why: "off kept over a /clear without the store" },
  { re: /\bthe terminal's bars and (?:its )?`top`/, why: "the line of bars ending with top, which it does not draw" },
  { re: /\bThe same address rules as `otlpEndpoint`/, why: "grafanaUrl under otlpEndpoint's loopback rule" },
  { re: /#know-which-hooks-of-a-users-mod-dont-run\b/, why: "the guard's hooks under an anchor Claude Code's admin page does not have" },
]
export const notSaidBack = [
  ["docs/guide.md", "A `/branch` or a reset keeps the thread's presses, even where the store fails."],
  ["docs/guide.md", "the terminal's bars and its `top` leave cache reads out."],
  ["docs/guide.md", "The same address rules as `otlpEndpoint`; empty gives no link."],
  ["docs/guide.md", "([the hooks it passes over](https://code.claude.com/docs/en/plugins/mods/admin.md#know-which-hooks-of-a-users-mod-dont-run))"],
]

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The link the link check asks for.
export const LINKS = { off: '](#off-in-one-thread)' }
// The words the guide writes by hand on an address option (otlpEndpoint, grafanaUrl): the forms that count and those
// that do not, read from the guide with its blocks made from the code blanked (`hand`). Here, the option's item in the
// list under `### otlpEndpoint and grafanaUrl`, the line that begins with the option's name in bold; it must be one piece
// of the guide's text, which the spec's plants change.
export const optionWords = (hand, option) => hand.split('\n').find(l => l.startsWith(`- **\`${option}\`**`)) ?? ''
// The pair of addresses the otlpEndpoint words give, one that counts and one that does not.
export const ENDPOINT_PAIR = /`(http[^`]+)` counts, and `(http[^`]+)` does not/

// The forms the guide's otlpEndpoint and grafanaUrl items say give nothing, each beside a made-up address of that form,
// and how a name or password writes the characters they refuse: the otlpEndpoint item says each, the grafanaUrl item
// says each too or GUIDE_SAME's words, and each option's reading
// (endpointOf, grafanaOf) refuses each form and takes the written one.
export const GUIDE_REFUSED = [
  ['`#`, `\\` or any character', 'https://user:pa\\ss@otel.example.com'],
  ['or an `@` after its first `/` past `//`', 'https://user:pa/ss@otel.example.com'],
  ['or one a URL parser cannot read, such as one with a port past 65535', 'https://otel.example.com:99999'],
]
// The grafanaUrl item's words for the forms it gives no link for: those the otlpEndpoint item refuses, written as there.
export const GUIDE_SAME = 'each other form the `otlpEndpoint` item refuses; write a name or password as there'
export const GUIDE_ENCODED = ['write a `/`, `\\` or `@` in a name or password as `%2F`, `%5C` or `%40`', 'https://user:p%2Fa%5Cs%40s@otel.example.com']

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here. A version a page
// names as the one a thing was seen or read on is none: it stays what was seen when the stack's version moves.
export const facts = [
  { fact: 'backdrop floor', file: 'docs/guide.md', re: /\bwith Claude Code (\d+\.\d+\.\d+) or later, a picture\b/g },
  { fact: 'backdrop floor', file: 'docs/guide.md', re: /\bdraws only in the Desktop app, on Claude Code (\d+\.\d+\.\d+) or later\b/g },
  { fact: 'undo seconds', file: 'docs/guide.md', re: /\bFor (\d+) seconds after\b/g },
  { fact: 'undo seconds', file: 'docs/guide.md', re: /\bfor (\d+) seconds after a clear\b/g },
  { fact: 'undo seconds', file: 'docs/guide.md', re: /\bwith the agent, for (\d+) seconds more\b/g },
  { fact: 'kept: asked', file: 'docs/guide.md', re: /\bwhat an agent was asked \(up to ([\d,]+) characters\)/g },
  { fact: 'kept: said', file: 'docs/guide.md', re: /\bits latest words \(([\d,]+)\)/g },
  { fact: 'kept: report', file: 'docs/guide.md', re: /\bits final report \(([\d,]+);/g },
  { fact: 'reports kept', file: 'docs/guide.md', re: /\bthe newest (\d+) reports\b/g },
  { fact: 'picks kept', file: 'docs/guide.md', re: /\bfor the newest ([\d,]+) threads\b/g },
  { fact: 'records waiting', file: 'docs/guide.md', re: /\bthe records wait, about ([\d,]+) at most\b/g },
  { fact: 'pillars', file: 'docs/guide.md', re: /\bPast (\d+) agents\b/g },
  { fact: 'all named', file: 'docs/guide.md', re: /\bUp to (\w+) pillars, every agent is named\b/g },
  { fact: 'chips', file: 'docs/guide.md', re: /\bchips along the bottom edge, (\d+) at the most\b/g },
]

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}
