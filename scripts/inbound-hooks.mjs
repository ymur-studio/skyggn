#!/usr/bin/env node
// Prints the hooks the mod registers, one per line, from what `claude plugin validate mod/.claude-plugin/plugin.json` wrote.
// scripts/ci.sh compares the list with tests/allowed-hooks.txt, so a new one is always seen.
//
//   node scripts/inbound-hooks.mjs <validate log>
import { readFileSync } from 'node:fs'

import { hooksOf } from './lib/validate.mjs'

for (const hook of hooksOf(readFileSync(process.argv[2], 'utf8'))) console.log(hook)
