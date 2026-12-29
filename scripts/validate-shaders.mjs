#!/usr/bin/env node
// CI's stage `shaders`, for scripts/ci/head.sh: what `claude plugin validate --json` reports of each shader in
// mod/hooks/shade/, held to the limits in scripts/lib/shaders.mjs. Prints the stage as `status<TAB>why`, then a line for
// each shader, `name<TAB>status<TAB>why`. It exits 0 whatever it found: the lines hold the outcome.
//
//   node scripts/validate-shaders.mjs <validate --json report>
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { judgeShaders, shaderFiles } from './lib/shaders.mjs'

// a report that is not there is judged as one that cannot be read
let report = ''
try { report = readFileSync(process.argv[2], 'utf8') } catch {}
const { status, why, shaders } = judgeShaders(report, shaderFiles(fileURLToPath(new URL('../mod/hooks/shade/', import.meta.url))))
console.log(`${status}\t${why}`)
for (const shader of shaders) console.log(`${shader.name}\t${shader.status}\t${shader.why}`)
