#!/usr/bin/env node
// A real terminal check: starts claude in tmux with this mod and no model behind it.
//
// It presses the band's buttons, which must reach the mod: beside a pane that has only just
// docked, the failed agent the band names must open that agent's row; with nothing at work and
// no pane up, the open button alone must open the pane with its look fold shut; and once the band
// has taken the open button's place beside the docked pane, its open button must open the failed
// row. A test kit can't tell a press that lands from one that doesn't, or an open the engine
// honors from one it holds back. Then it presses the band's clear, which must forget the
// finished agents and turn to undo, and that undo, which must bring them back.
//
// And it compares tmux capture-pane output with four approved captures: the mixed demo as it
// opens, the nested demo with a row opened by a click, the mixed demo with the look fold opened
// by a click, and, at 80 columns, where the pane is a box above the prompt, the legend opened by
// a click: what a press adds must be inside the box.
//
// No prompt is sent to a model. To prove it, each session's API address points at a local
// recorder that answers nothing useful and counts every model request.
//
//   node scripts/terminal-check.mjs            compare, and write .ci/terminal.json
//   node scripts/terminal-check.mjs --update   write the captures as the new references
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { HEIGHT, startSession, toolsMissing, wait } from './lib/session.mjs'
import { INLINE, bandCell, modRegions, requiredLines } from './lib/terminal.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const REFERENCES = join(ROOT, 'tests/terminal')
const OUT = join(ROOT, '.ci')
const update = process.argv.includes('--update')
// Beside a docked pane at the usual width the band's clear is the first cell to give way, so
// it is pressed on a wider terminal.
const WIDE = 160

const pane = screen => screen.split('\n').map(line => line.slice(line.indexOf('│') + 1)).join('\n')
const HINT = /tmux (detected|focus-events)/
const band = screen => screen.split('\n').filter(line => line.startsWith('◈')).map(line => line.split('│')[0]).join('\n')
const recorder = (_req, _body, res) => {
  res.writeHead(503, { 'content-type': 'application/json' })
  res.end('{"type":"error","error":{"type":"api_error","message":"recorder"}}')
}

// The press waits for the whole screen to stand still, band and all: it is meant for the row as it
// stands, not for one still being drawn. `lost` is how the screen reads while the press has not landed.
async function pressInBand(session, words, shown, what, lost) {
  return session.press(words, shown, what, {
    lost,
    region: screen => screen,
    at: async () => {
      const at = bandCell(session.capture(), words)
      if (!at) throw new Error(`the band does not say ${words}. Screen:\n${session.capture()}`)
      await session.click(at.column, at.row)
    },
  })
}

// One session, four captures. Each sets its screen up, and is named after its reference.
const CAPTURES = [
  {
    name: 'demo-mixed',
    setUp: async session => {
      await session.type('/skyggn-demo mixed')
      await session.until(s => /skyggn DEMO/.test(s) && /nightly/.test(pane(s)), 15000, 'the mixed demo')
    },
  },
  {
    name: 'demo-row-open',
    setUp: async session => {
      await session.type('/skyggn-demo nested')
      await session.until(s => /Plan the migration/.test(pane(s)) && !/nightly/.test(pane(s)), 15000, 'the nested demo')
      await session.press('Plan the migration', s => /\[ transcript \]/.test(pane(s)), 'the row to open', { lost: s => /▸ Plan the migration/.test(pane(s)) })
    },
  },
  {
    name: 'look-open',
    setUp: async session => {
      await session.type('/skyggn-demo mixed')
      await session.until(s => /nightly/.test(pane(s)) && /^▸ look$/m.test(pane(s)), 15000, 'the mixed demo with the look fold shut')
      await session.press('▸ look', s => /pictures are drawn outside a terminal/.test(pane(s)), 'the look fold to open', { lost: s => /^▸ look$/m.test(pane(s)) })
      // Claude Code's own hint about tmux can stand under the band for a few seconds.
      await session.until(s => !/tmux (detected|focus-events)/.test(s), 20000, 'the tmux hint to go')
    },
  },
  {
    // Last, since it leaves the terminal narrow. The box has twelve rows at this height, which
    // the legend standing alone takes with a demo's banner, the bars and the foot. It does not
    // move to follow a press, so the wait is for the legend's last line and the foot on the screen.
    name: 'legend-inline',
    setUp: async session => {
      session.resize(INLINE.width, INLINE.height)
      await session.type('/skyggn-demo mixed')
      await session.until(s => /^╭─+✕─╮$/m.test(s) && /what do these mean\?/.test(pane(s)), 15000, 'the mixed demo in a box above the prompt')
      await session.press('what do these mean?', s => /hide legend/.test(pane(s)), 'the legend\'s toggle to turn', { lost: s => /what do these mean\?/.test(pane(s)) })
      await session.until(s => /▁▄█ tokens/.test(pane(s)) && /hide legend/.test(pane(s)), 6000, 'the legend inside the box, not under its last row')
      // Claude Code's own hint about tmux can stand under the band for a few seconds.
      await session.until(s => !/tmux (detected|focus-events)/.test(s), 20000, 'the tmux hint to go')
    },
  },
]

function finish(result) {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'terminal.json'), JSON.stringify(result, null, 2))
  console.log(`terminal check: ${result.status}${result.why ? `: ${result.why}` : ''}`)
  process.exit(result.status === 'failed' ? 1 : 0)
}

// What is wrong with one capture, or '' when it matches its reference.
function fault({ name, final }) {
  const reference = join(REFERENCES, `${name}.txt`)
  const missing = requiredLines[name].filter(re => !re.test(final)).map(String)
  if (missing.length) return `${name}: screen is missing ${missing.join(', ')}`
  if (update) return ''
  if (!existsSync(reference)) return `${name}: no reference capture: run with --update`
  return readFileSync(reference, 'utf8') === final ? '' : `${name}: capture differs from the reference: see .ci/terminal.${name}.actual.txt`
}

const missing = toolsMissing()
if (missing) finish({ status: 'skipped', why: missing })

let result
let session
try {
  mkdirSync(OUT, { recursive: true })
  const requests = []

  // The first session is as a person finds it. The demo brings the band up as the pane docks:
  // the moment at which a band that is not drawn once more is left with a button no press reaches.
  session = await startSession(ROOT, recorder)
  await session.type('/skyggn-demo failed')
  // The band names the failure, then its open button, each in its brackets.
  await session.until(s => /Run test suite failed \] {2}\[ open \]/.test(band(s)) && /Run test suite/.test(pane(s)), 15000, 'the failed demo and its band')
  await pressInBand(session, 'Run test suite failed', s => /API error/.test(pane(s)), 'the failure the band names to open the failed row', s => /▸ Run test suite/.test(pane(s)))

  const taken = []
  for (const { name, setUp } of CAPTURES) {
    await setUp(session)
    await wait(1500)
    // Claude Code's own hint about tmux can come up under the band at any moment, and stand there
    // for a few seconds: the capture is taken once a moment has passed with it gone.
    while (HINT.test(session.capture())) {
      await session.until(s => !HINT.test(s), 20000, 'the tmux hint to go')
      await wait(1500)
    }
    const raw = session.capture()
    const final = modRegions(raw)
    writeFileSync(join(OUT, `terminal.${name}.actual.txt`), final)
    writeFileSync(join(OUT, `terminal.${name}.raw.txt`), raw)
    taken.push({ name, final })
  }
  requests.push(...session.requests)
  session.close()
  session = undefined

  // The second starts with nothing at work and no pane: the open button stands alone. An open
  // the person asked for is placed at this width, and one they did not is held back: the press
  // must still count as theirs. In the terminal it opens the pane with its look fold shut.
  session = await startSession(ROOT, recorder)
  await session.until(s => /^◈ skyggn {2}\[ open \]/m.test(band(s)) && !s.includes('│'), 15000, 'the open button alone with no pane up')
  await pressInBand(session, 'open', s => /No agents yet\./.test(pane(s)) && /^▸ look$/m.test(pane(s)), 'the open button alone to open the pane', s => /^◈ skyggn {2}\[ open \]/m.test(band(s)) && !s.includes('│'))
  if (/pictures are drawn outside a terminal/.test(pane(session.capture()))) throw new Error(`the open button alone opened the look fold in the terminal. Screen:\n${session.capture()}`)

  // The band takes the open button's place beside the docked pane, at the width it stood at: a
  // row no press reaches until it is drawn again would hold the click back here.
  await session.type('/skyggn-demo failed')
  await session.until(s => /Run test suite.* {2}\[ open \]/.test(band(s)) && /Run test suite/.test(pane(s)), 15000, 'the band in the open button\'s place beside the pane')
  await pressInBand(session, 'open', s => /API error/.test(pane(s)), 'the band\'s open button to open the failed row', s => /▸ Run test suite/.test(pane(s)))

  // Last, since a resize can bring Claude Code's own tmux hint back over the band for a while:
  // the band's clear, which must forget the finished agents and turn to undo, and that undo.
  session.resize(WIDE, HEIGHT)
  await session.until(s => /\] {2}\[ clear \]/.test(band(s)), 15000, 'the band\'s clear on a wide terminal')
  await pressInBand(session, 'clear', s => /cleared 2 · \[ undo \]/.test(pane(s)) && !/Run test suite/.test(pane(s)) && /\] {2}\[ undo \]/.test(band(s)), 'the band\'s clear to forget the finished agents', s => /\] {2}\[ clear \]/.test(band(s)) && /Run test suite/.test(pane(s)))
  await pressInBand(session, 'undo', s => /Run test suite/.test(pane(s)) && !/cleared \d/.test(pane(s)) && /\] {2}\[ clear \]/.test(band(s)), 'the band\'s undo to bring them back', s => /\] {2}\[ undo \]/.test(band(s)) && !/Run test suite/.test(pane(s)))
  requests.push(...session.requests)

  const modelCalls = requests.filter(r => /\/v1\/messages/.test(r) && !/count_tokens/.test(r))
  writeFileSync(join(OUT, 'terminal.requests.txt'), requests.join('\n'))

  // Both captures must hold: one that differs fails the check, whatever the other did.
  const faults = taken.map(fault).filter(Boolean)
  const presses = 'the band\'s need and open button opened a failed row, the open button alone the pane, the clear forgot and its undo brought back'
  if (modelCalls.length) result = { status: 'failed', why: `${modelCalls.length} model requests: ${modelCalls.join(', ')}` }
  else if (faults.length) result = { status: 'failed', why: faults.join('; ') }
  else if (update) {
    mkdirSync(REFERENCES, { recursive: true })
    for (const { name, final } of taken) writeFileSync(join(REFERENCES, `${name}.txt`), final)
    result = { status: 'updated', why: `${taken.length} references written, review them before trusting them` }
  } else result = { status: 'passed', why: `${taken.length} captures match, ${presses}, ${requests.length} API requests, 0 to the model` }
} catch (err) {
  result = { status: 'failed', why: String(err.message ?? err) }
} finally {
  session?.close()
}
finish(result)
