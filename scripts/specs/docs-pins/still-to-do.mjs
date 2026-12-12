// The pins of docs/still-to-do.md: the words scripts/specs/docs.spec.mjs holds it to, each list joined there with every
// other page's in the order written here.

// What this page opts into, each off until set here: FLAGS in scripts/specs/docs.spec.mjs says what each does.
export const flags = { oneList: true, quoted: true, blockCap: true, blocks: [] }

// The sentences said in their bounded words, each in its file (lines joined, so a wrap does not matter), with why.
// Its argument holds the values built from the code. The page says plain items to do, and binds none.
export const says = () => []

// The wider claims, refused in every Markdown file that ships, each named by what it would claim; and the lines that
// plant each back, in the file it was in.
export const notSaid = []
export const notSaidBack = []

// The pointers in words to this page: the file a pointer is in, words of its line, the file it points at and words that
// file must hold (a heading where it names one).
export const pointers = []

// The quotes of the cloud texts that are no line of the code, each with what it is.
export const notPrinted = {}

// The flags named alone in code that are not the stack command's, each with whose it is.
export const notIts = {}

// The values of FACTS (scripts/specs/docs.spec.mjs) the page says, each found by a global pattern whose first group is
// the value as said, which must be the code's: a page that stops saying one drops its entry here.
export const facts = []

// The Claude Code builds the page names that are neither tested nor the backdrop's floor, each with why it is named.
export const otherBuilds = {}

// The lines the page quotes as printed output that another program prints, each with whose it is (read with flags.quoted).
export const quotedFrom = {}

// The not-checked family: the words that say how far a thing has been checked, or that it has not been. A page whose
// flags set oneList says none of them outside its code, this page too: what is still to do or try is said here as
// plain items. Each pattern is read on one line of the page with its code spans taken out.
export const PAGE = 'docs/still-to-do.md'
export const NOT_CHECKED = [
  { re: /\b(?:has|have|had|was|were|is|are)(?: not|n't) been (?:seen|run|tried|checked|measured|looked at|tested|verified)\b/i, what: 'not been seen, run, tried or checked' },
  { re: /\b(?:has|have|had|was|were)(?: not|n't) (?:run|tried|checked|measured|tested|verified)\b/i, what: 'was not run, tried or checked' },
  { re: /\b(?:has|have) been (?:seen|run|tried|looked at)\b/i, what: 'has been seen, run, tried or looked at' },
  { re: /\b(?:what|nothing) (?:has|have|was|were) (?:run|seen|tried|checked|looked at)\b/i, what: 'what has run, or was seen' },
  { re: /(?:^|[(:;,]\s*|\b(?:and|but) )not seen\b|\b(?:is|are) not seen[.)]/i, what: 'not seen' },
  { re: /(?:^|[(:;,]\s*)not run\b/i, what: 'not run' },
  { re: /\*\*not (?:run|seen|tried|checked)\b/i, what: 'not run, seen, tried or checked, as a heading of a list item' },
  { re: /\bnot tried\b|\buntried\b/i, what: 'not tried' },
  { re: /\bnot (?:been )?(?:looked at|measured)\b/i, what: 'not looked at, or not measured' },
  { re: /\b(?:is|are) not known[.)]/i, what: 'not known' },
  { re: /\btests? alone\b/i, what: 'in the tests alone' },
  { re: /\bread in [^.;,()]{0,40}?\b(?:types|docs|code)\b/i, what: "read in Claude Code's types, or in another's docs or code" },
  { re: /\bassumed\b/i, what: 'assumed' },
  { re: /\bseen (?:on|with|in) (?:Claude Code |gcx |Grafana |Docker )?\d+\.\d+/i, what: 'seen on a build' },
  { re: /\bseen in the Desktop app\b/i, what: 'seen in the Desktop app' },
  { re: /\bpassed (?:on|in|with)\b|\b(?:has|have|had) run (?:on|in)\b|\b(?:is|are|was|were) proven\b/i, what: 'passed on, has run on, or is proven' },
  { re: /\bby (?:Claude Code|Grafana|gcx|Alloy|Docker|Node|npm|its)(?:'s)? (?:own )?(?:pages|docs|documentation)\b/i, what: "by another's pages or docs" },
  { re: /\b(?:seen|measured|probed) (?:once|live|by hand)\b|\bwhen measured\b|\bboth seen\b/i, what: 'seen or measured once' },
]
