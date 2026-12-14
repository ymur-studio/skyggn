#!/usr/bin/env node
// Prints each warning `claude plugin validate --json` gave, one per line, known or new, and exits 1 on a
// new one: a warning stands only where it is a line of tests/known-warnings.txt, whole or as its first sentence. A report it
// cannot read prints why and exits 2, so it never passes as one with no warnings.
// The report is of mod/.claude-plugin/plugin.json, the manifest that ships; with --marketplace it is of .claude-plugin/marketplace.json, and no
// warning of it is known.
//
//   node scripts/validate-warnings.mjs <validate --json report>
//   node scripts/validate-warnings.mjs --marketplace <validate --json report>
import { readFileSync } from 'node:fs'

import { judgeWarnings, warningsOf } from './lib/validate.mjs'

const isMarketplace = process.argv[2] === '--marketplace'
const file = process.argv[isMarketplace ? 3 : 2]
const known = isMarketplace ? '' : readFileSync(new URL('../tests/known-warnings.txt', import.meta.url), 'utf8')
try {
  const judged = judgeWarnings(warningsOf(readFileSync(file, 'utf8'), isMarketplace ? 'marketplace' : 'plugin'), known)
  for (const { warning, known } of judged) console.log(`${known ? 'known' : 'new'}: ${warning}`)
  process.exitCode = judged.some(w => !w.known) ? 1 : 0
} catch (error) {
  console.log(`unread: ${error.message}`)
  process.exitCode = 2
}
