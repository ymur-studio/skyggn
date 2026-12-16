// The backdrop's ideas with every extra label ticked and its figures at their longest, in the slower lane: every
// drawing of each idea, place, copies value and pair at many levels lints clean and keeps under the size budget.
// It draws thousands of pictures, so it runs before a release; look.spec.mjs holds the lint, the budget and
// every drawing without the extra labels on every change. Pure: it reads mod/hooks/look and runs nothing.
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { SCENE_BUDGET, lintScene, loadLook } from '../../lib/look.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const look = await loadLook(join(ROOT, 'mod/hooks/look'))
// A machine whose Node cannot load the scenes says so, and the test shows as skipped with why.
const needs = look.skipped ? { skip: look.skipped } : {}

if (look.skipped) console.log(`look-extras spec: SKIPPED the scenes: ${look.skipped}`)

test('with every extra label ticked and its figures at their longest, every drawing lints clean and keeps under the same budget', needs, () => {
  const { index, place, kit } = look
  const ALL = ['reset', 'five', 'tokens', 'breakdown', 'compact']
  // The longest an extra label can write: part names cut to the frame, a share under 1%, three windows told (the
  // five-hour, the week and another kind), the longest reset word, a window of 1M and room kept free.
  const longest = (context, used, five) => ({
    context,
    window: 1_000_000,
    buffer: 16.5,
    parts: [['mcp-server-tool', 33.3], ['someverylongnm', 22.2], ['agents', 11.1], ['skills', 0.5]],
    windows: [
      ...(five === undefined ? [] : [{ kind: 'five_hour', used: five, resetsWord: 'resets Wed 23:59' }]),
      { kind: 'seven_day', used, resetsWord: 'resets Wed 23:59' },
      { kind: 'seven_day_opus', used: 50, resetsWord: 'resets Dec 12' },
    ],
    agents: [],
    workflows: 0,
    history: [],
  })
  const CONTEXTS = [0, 0.4, 15, 40, 60, 85, 96.7, 99.9, 130]
  const WEEKS = [0, 10, 50, 85, 90, 99, 130]
  const FIVES = [undefined, 10, 85]
  const PAIRS = [...Object.keys(kit.PALETTES).map(name => ({ stronger: name })), ...[['indigo', 'rose'], ['sky', 'rose'], ['violet', 'gold'], ['gold', 'violet']].map(hues => ({ custom: hues }))]
  // The idea's own pair at every level, each other pair at three.
  const told = [
    ...CONTEXTS.flatMap(context => WEEKS.flatMap(used => FIVES.map(five => ['own', [context, used, five]]))),
    ...PAIRS.flatMap(pair => [[40, 85, 10], [99.9, 99, 85], [0.4, 0, undefined]].map(level => [pair, level])),
  ]
  const faults = []
  let count = 0
  let largest = { length: 0, label: '' }

  for (const idea of index.IDEAS) {
    for (const at of place.PLACES) {
      for (const copies of index.COPIES) {
        for (const [pair, [context, used, five]] of told) {
          const svg = index.drawIdea(idea, longest(context, used, five), { place: at, copies, details: ALL, pair })
          const label = `${idea} ${at} copies ${copies} ${JSON.stringify(pair)} context ${context} week ${used} five-hour ${five}`
          count++
          for (const fault of lintScene(svg, SCENE_BUDGET)) faults.push(`${label}: ${fault}`)
          if (svg.length > largest.length) largest = { length: svg.length, label }
        }
      }
    }
  }
  assert.deepEqual(faults.slice(0, 20), [], `${faults.length} faults`)
  assert.equal(count, index.IDEAS.length * place.PLACES.length * index.COPIES.length * told.length)
  // Reached: the extra labels were drawn, so the largest is past the largest with the reset alone.
  assert.ok(largest.length > 95_000, `the largest drawing with every extra label is ${largest.length} (${largest.label})`)
  console.log(`look-extras spec: ${count} drawings with every extra label lint clean; the largest is ${largest.length} characters (${largest.label}), the budget ${SCENE_BUDGET}`)
})
