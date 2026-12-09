// One idea in one process: draws every case, place and copies value, both modes in one drawing and each mode alone,
// lints each drawing and keeps the largest; with --out it also draws pictures of the stand-in app over the idea in a
// few windows, dark and light, and one sheet of them. It prints one JSON line per result and a last line with its own
// largest resident size. Its caller runs it one idea at a time, one process after another, with --expose-gc, so each
// picture is collected as soon as it is written.
//
//   node --expose-gc scripts/lib/look-scene.mjs <look folder> <idea> [--case a,b] [--window a,b] [--out <folder>]
//
// Lines: {"kind":"case",...} for each case (its drawings, faults and largest), {"kind":"picture",...} for each picture
// written, {"kind":"skipped",...}, {"kind":"end",...}.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { APP, WINDOWS, appOver, casesOf, drawingsOf, lintScene, loadLook, renderPng, SCENE_BUDGET, settle, sheetPng } from './look.mjs'

const args = process.argv.slice(2)
const flag = name => {
  const at = args.indexOf(name)

  return at === -1 ? undefined : (args.splice(at, 2)[1] ?? '')
}
const listOf = text => (text ?? '').split(',').filter(Boolean)
const only = listOf(flag('--case'))
const windows = listOf(flag('--window'))
const out = flag('--out')
const [lookDir, idea] = args
const started = Date.now()
const say = line => process.stdout.write(`${JSON.stringify(line)}\n`)
const look = await loadLook(lookDir)

if (look.skipped) {
  say({ kind: 'skipped', why: look.skipped })
  process.exit(0)
}
const { index, kit, place: places } = look

if (!index.isIdea(idea)) {
  console.error(`no idea named ${idea}: ${index.IDEAS.join(', ')}`)
  process.exit(2)
}
const every = casesOf(kit)
const unknown = [...only, ...windows].filter(name => !(name in every) && !(name in WINDOWS))

if (unknown.length) {
  console.error(`no case or window named ${unknown.join(', ')}: cases ${Object.keys(every).join(', ')}; windows ${Object.keys(WINDOWS).join(', ')}`)
  process.exit(2)
}
const cases = Object.fromEntries(Object.entries(every).filter(([name]) => only.length === 0 || only.includes(name)))

// Every drawing of the idea: linted against the engine's limit and held to the budget, its length kept.
for (const [name, data] of Object.entries(cases)) {
  const faults = []
  let drawings = 0
  let largest = { length: 0, label: '' }

  for (const drawing of drawingsOf({ ...look, index: { ...index, IDEAS: [idea] } }, { [name]: data })) {
    drawings++
    const label = `${drawing.place} copies ${drawing.copies} ${drawing.mode}`

    for (const fault of lintScene(drawing.svg, SCENE_BUDGET)) faults.push(`${label}: ${fault}`)
    if (drawing.svg.length > largest.length) largest = { length: drawing.svg.length, label }
  }
  say({ kind: 'case', idea, name, drawings, faults, largest })
}

// The pictures: each level of a session's life at the idea's own place, and mid at every place, dark and light, the
// stand-in app laid over it, in each window asked (by default the 2234 by 1106 window, `user`, a mid-width one with both panels open,
// and a laptop's).
if (out !== undefined) {
  const folder = join(out, idea)
  const pictured = windows.length ? windows : ['user', 'mid-both', 'small']
  const levels = ['low', 'mid', 'high', 'noweek', 'nocontext', 'untold'].filter(name => name in cases)
  const shots = [...levels.map(name => [name, 'own']), ...(('mid' in cases) ? places.PLACES.filter(where => where !== 'own').map(where => ['mid', where]) : [])]
  const cells = []

  mkdirSync(folder, { recursive: true })
  for (const window of pictured) {
    const L = WINDOWS[window]

    cells.push({ heading: `${window}: ${Math.round(L.w / 1.25)} by ${Math.round(L.h / 1.25)} CSS px${L.sidebar ? `, sidebar ${L.docks ? 'docked' : 'over'}` : ''}${L.pane ? ', pane open' : ''}` })
    for (const [name, where] of shots) {
      for (const mode of ['dark', 'light']) {
        const file = join(folder, `${name}-${where}-${mode}-${window}.png`)
        const svg = index.drawIdeaMode(idea, cases[name], { place: where, copies: 'auto' }, mode)

        writeFileSync(file, renderPng(appOver(svg, L, undefined, mode), L.w * 0.4, APP[mode].page))
        await settle()
        cells.push({ label: `${name} at ${where}, ${mode}`, file })
        say({ kind: 'picture', idea, file })
      }
    }
  }
  writeFileSync(join(folder, 'sheet.png'), sheetPng(`${idea}: each level at its own place and mid at each shared place, dark and light, copies auto`, 4, cells))
  await settle()
  say({ kind: 'picture', idea, file: join(folder, 'sheet.png') })
}
say({ kind: 'end', idea, ms: Date.now() - started, maxRssMb: Math.round(process.resourceUsage().maxRSS / 1024) })
