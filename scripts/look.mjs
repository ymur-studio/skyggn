// The backdrop's ideas, by hand: every idea drawn in every case, place and copies value, both modes in one drawing and
// each mode alone, each drawing linted against what the engine refuses and held to the size budget; and pictures of
// the stand-in app over each idea, dark and light, in a few windows, with one sheet an idea. Whether an idea is soft
// behind the text is for a person to see in the pictures: no check in this repo measures it.
//
//   node scripts/look.mjs                          every idea
//   node scripts/look.mjs aurora eitr              those ideas only
//   --case mid,noweek                              those cases only (a kit case or a level: low, mid, high, noweek, ...)
//   --window user,mid-both                         the windows pictured (default user, mid-both and small)
//   --out <folder>                                 where pictures and sheets go (default .ci/look)
//   --no-pictures                                  lint and size only
//
// One idea per process (scripts/lib/look-scene.mjs, with --expose-gc), one process after another, never side by
// side: a renderer's pictures live outside the JS heap. Ends ALL CLEAN, or names each drawing that is not and exits
// 1. A machine whose Node cannot load the ideas exits 2 and says why.
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadLook, SCENE_BUDGET } from './lib/look.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const LOOK = join(ROOT, 'mod/hooks/look')
const args = process.argv.slice(2)
const flag = name => {
  const at = args.indexOf(name)

  return at === -1 ? undefined : (args.splice(at, 2)[1] ?? '')
}
const only = flag('--case')
const windows = flag('--window')
const out = resolve(flag('--out') ?? join(ROOT, '.ci/look'))
const pictures = !args.includes('--no-pictures')
const asked = args.filter(arg => !arg.startsWith('--'))
const look = await loadLook(LOOK)

if (look.skipped) {
  console.log(`SKIPPED: ${look.skipped}`)
  process.exit(2)
}
const strange = asked.filter(idea => !look.index.isIdea(idea))

if (strange.length) {
  console.log(`no idea named ${strange.join(', ')}: ${look.index.IDEAS.join(', ')}`)
  process.exit(2)
}
const ideas = asked.length ? asked : [...look.index.IDEAS]
const started = Date.now()
let refused = 0
let drawings = 0
let peak = 0
let largest = { length: 0, label: '' }

for (const idea of ideas) {
  const child = spawnSync(
    process.execPath,
    ['--expose-gc', join(ROOT, 'scripts/lib/look-scene.mjs'), LOOK, idea, ...(only ? ['--case', only] : []), ...(windows ? ['--window', windows] : []), ...(pictures ? ['--out', out] : [])],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const lines = (child.stdout ?? '').split('\n').filter(Boolean).map(text => JSON.parse(text))
  const end = lines.find(line => line.kind === 'end')

  if (child.status !== 0 || !end) {
    console.log(`NOT  ${idea}: its process ended ${child.status ?? child.signal}: ${(child.stderr ?? '').slice(0, 400)}`)
    refused++
    continue
  }
  for (const line of lines.filter(found => found.kind === 'case')) {
    drawings += line.drawings
    if (line.faults.length) refused += line.faults.length
    if (line.largest.length > largest.length) largest = { length: line.largest.length, label: `${idea} ${line.name} ${line.largest.label}` }
    console.log(`${line.faults.length ? 'NOT ' : 'ok  '} ${idea.padEnd(6)} ${line.name.padEnd(10)} ${String(line.drawings).padStart(3)} drawings, largest ${String(line.largest.length).padStart(6)} chars (${line.largest.label})${line.faults.length ? ` | ${line.faults.join(' ; ')}` : ''}`)
  }
  peak = Math.max(peak, end.maxRssMb)
  const made = lines.filter(found => found.kind === 'picture').length

  console.log(`${idea}: ${Math.round(end.ms / 1000)} s, largest resident ${end.maxRssMb} MB${pictures ? `, ${made} pictures (the sheet among them) in ${join(out, idea)}` : ''}`)
}
console.log(`${drawings} drawings in ${Math.round((Date.now() - started) / 1000)} s; the largest is ${largest.length} characters (${largest.label}), the budget ${SCENE_BUDGET}; the largest idea process held ${peak} MB`)
console.log(refused ? `${refused} fault(s): NOT CLEAN` : 'ALL CLEAN: every drawing lints clean and keeps under the budget')
process.exit(refused ? 1 : 0)
