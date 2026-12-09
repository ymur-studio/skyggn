import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

import { INLINE, bandCell, boxRows, modRegions, requiredLines } from '../lib/terminal.mjs'

// A screen as tmux hands it over: Claude Code's own text left of the bar, the pane right of it,
// and the band above the prompt.
const screen = (pane, band) => [
  ` ▐▛███▛█   Claude Code v9.9.9                       │${pane[0]}`,
  `▝▜██████▀  Opus · API Usage Billing                 │${pane[1]}`,
  ...pane.slice(2).map(line => `                                                    │${line}`),
  `${band.padEnd(52)}│`,
  '                               ◐ medium · /effort   │',
  '────────────────────────────',
  '❯',
].join('\n')

const SCREENS = {
  'demo-mixed': screen([
    'DEMO · fake agents  [ end demo ]',
    '◈ skyggn DEMO  ▃▃▃▃▄▂█▅▃▂',
    'show: all ▾  sort: started ▾',
    '● ▸ ⟁ nightly-audit 2/4 ✕1 140k  7m',
    '✕   ▸ Audit billing         34k  3m',
    '  ▸ finished (1)  clear',
    '▸ look',
    '[ what do these mean? ]  skyggn 9.9.9',
    '[ tour ]',
    'demo: everything ▾  [ next demo ]',
  ], '◈ DEMO 5 agents live · 3 done  [ ✕ 2 failed ]  [ open ] [-]'),
  'demo-row-open': screen([
    'DEMO · fake agents  [ end demo ]',
    '◈ skyggn DEMO  █▅▃',
    '● ▾ Plan the migration   443k tok  6m',
    '    Plan · background · 14 steps',
    '    [ transcript ] [ message ] [ stop ]',
    '    ▸ last  Agent  Check schema drift',
    '    context 53k · out 9.1k',
    '● └ ▸ Check schema drift 133k tok  4m',
    '[ what do these mean? ]  skyggn 9.9.9',
    '[ tour ]',
    'demo: nested agents ▾  [ next demo ]',
  ], '◈ DEMO 2 agents live · 1 done  [ open ] [-]'),
}
SCREENS['look-open'] = screen([
  'DEMO · fake agents  [ end demo ]',
  '◈ skyggn DEMO  ▃▃▃▃▄▂█▅▃▂',
  '● ▸ ⟁ nightly-audit 2/4 ✕1 140k  7m',
  '  ▸ finished (1)  clear',
  '▾ look',
  '  pictures are drawn outside a terminal',
  '  above the prompt',
  '    open button     on · off',
  '     while nothing is at work, here and in new threads',
  '    prompt colors: as pane ▾',
  '  the pane',
  '    pane colors: grid (its own) ▾',
  '  more settings are in /config',
  '[ what do these mean? ]  skyggn 9.9.9',
  '[ tour ]',
  'demo: everything ▾  [ next demo ]',
], '◈ DEMO 5 agents live · 3 done  [ ✕ 2 failed ]  [ open ] [-]')
// A pane seated inline: a box above the prompt as wide as the terminal, framed on both sides.
const inlineScreen = (pane, band) => [
  ' ▐▛███▛█   Claude Code v9.9.9',
  '❯ /skyggn-demo',
  `╭${'─'.repeat(52)}✕─╮`,
  ...pane.map(line => `│ ${line.padEnd(52)} │`),
  `╰${'─'.repeat(54)}╯`,
  band,
  '                               ◐ medium · /effort',
  '────────────────────────────',
  '❯',
].join('\n')

SCREENS['legend-inline'] = inlineScreen([
  'DEMO · fake agents  [ end demo ]',
  '◈ skyggn DEMO  ▃▃▃▃▄▂█▅▃▂',
  '● running',
  '◌ quiet: running, silent for a while',
  '✓ done  ✕ failed  ■ stopped',
  '□ ended, outcome unknown',
  '⟁ a workflow',
  '└ started by the agent it sits under',
  '2/4 ✕1  2 of 4 ended, 1 failed',
  '140k 7m  tokens, time',
  '▁▄█ tokens ▄▄ model ▄ quiet ▄ failed ▄ ended  max 140k  tallest bar\'s tokens',
  '[ hide legend ]  skyggn 9.9.9  [ tour ]  demo: everything ▾',
], '◈ DEMO 5 agents live · 3 done  [ ✕ 2 failed ]  [ open ]     [-]')
const NAMES = Object.keys(requiredLines)

test('only the mod\'s regions are kept, so a Claude Code update does not break the capture', () => {
  const kept = modRegions(SCREENS['demo-mixed'])
  assert.doesNotMatch(kept, /Claude Code|Opus|effort/)
  assert.match(kept, /^\[pane\]\nDEMO · fake agents {2}\[ end demo \]\n/)
  assert.match(kept, /\n\[band\]\n◈ DEMO 5 agents live · 3 done {2}\[ ✕ 2 failed \] {2}\[ open \] \[-\]\n$/)
})

test('the band\'s buttons are found by their words: the cell a click must land on, counted from 1', () => {
  const mixed = SCREENS['demo-mixed']
  const row = mixed.split('\n').findIndex(line => line.startsWith('◈ DEMO')) + 1
  // `◈ DEMO 5 agents live · 3 done  [ ✕ ` is 35 cells, and the click lands one cell into the words.
  assert.deepEqual(bandCell(mixed, '2 failed'), { column: 37, row })
  assert.equal([...mixed.split('\n')[row - 1]].slice(35, 43).join(''), '2 failed')
  // The open button after it: `◈ DEMO 5 agents live · 3 done  [ ✕ 2 failed ]  [ ` is 49 cells.
  assert.deepEqual(bandCell(mixed, 'open'), { column: 51, row })
  assert.equal([...mixed.split('\n')[row - 1]].slice(49, 53).join(''), 'open')
  // The open button alone on the screen, before any pane is up.
  assert.deepEqual(bandCell('welcome\n\n◈ skyggn  [ open ]      [-]\n❯', 'open'), { column: 14, row: 3 })
})

test('words the band does not say are not found, though the pane or the transcript says them', () => {
  const mixed = SCREENS['demo-mixed']
  assert.match(mixed, /end demo/)
  assert.equal(bandCell(mixed, 'end demo'), null)
  assert.equal(bandCell(mixed, 'tour'), null)
  assert.equal(bandCell('❯ please open the pane\n', 'open'), null)
})

test('one check takes four captures: the mixed demo, a row opened, the look fold opened, and the legend in a pane seated inline', () => {
  assert.deepEqual(NAMES, ['demo-mixed', 'demo-row-open', 'look-open', 'legend-inline'])
  assert.deepEqual(Object.keys(SCREENS), NAMES)
})

test('a pane seated inline is kept without its frame, as a docked one is without its bar', () => {
  const kept = modRegions(SCREENS['legend-inline'])
  assert.doesNotMatch(kept, /[│╭╰]|Claude Code|effort/)
  assert.match(kept, /^\[pane\]\nDEMO · fake agents {2}\[ end demo \]\n◈ skyggn DEMO {2}▃▃▃▃▄▂█▅▃▂\n● running\n/)
  assert.match(kept, /\n\[ hide legend \] {2}skyggn 9\.9\.9 {2}\[ tour \] {2}demo: everything ▾\n\[band\]\n◈ DEMO 5 agents live · 3 done {2}\[ ✕ 2 failed \] {2}\[ open \] {5}\[-\]\n$/)
})

test('the legend is captured in a box of twelve rows, and its reference fits there with the way back', () => {
  // The size the capture is taken at is what the check is about: a taller terminal would hide a legend grown too tall.
  assert.deepEqual(INLINE, { width: 80, height: 44 })
  assert.equal(boxRows(INLINE.height), 12)
  assert.deepEqual([24, 36, 50].map(boxRows), [6, 10, 14])
  const reference = readFileSync(new URL('../../tests/terminal/legend-inline.txt', import.meta.url), 'utf8')
  const pane = reference.slice(reference.indexOf('[pane]\n') + '[pane]\n'.length, reference.indexOf('\n[band]\n')).split('\n')
  assert.equal(pane.length <= boxRows(INLINE.height), true, `the legend's pane is ${pane.length} rows`)
  assert.match(pane.at(-1), /^\[ hide legend \] /)
  for (const row of pane) assert.equal([...row].length <= INLINE.width - 2, true, row)
})

for (const name of NAMES) {
  test(`${name}: a screen in the mod's shape holds every required line`, () => {
    const kept = modRegions(SCREENS[name])
    for (const re of requiredLines[name]) assert.match(kept, re)
  })

  test(`${name}: a screen with no demo, or the other capture's screen, fails the required lines`, () => {
    assert.equal(requiredLines[name].every(re => re.test(modRegions('❯ hello\n'))), false)
    for (const other of NAMES.filter(n => n !== name)) assert.equal(requiredLines[name].every(re => re.test(modRegions(SCREENS[other]))), false)
  })

  test(`${name}: the reference on file is in the mod's shape`, () => {
    const file = new URL(`../../tests/terminal/${name}.txt`, import.meta.url)
    assert.equal(existsSync(file), true, `no reference: run node scripts/terminal-check.mjs --update`)
    const reference = readFileSync(file, 'utf8')
    for (const re of requiredLines[name]) assert.match(reference, re)
    // A reference is the mod's two regions, and both hold something.
    assert.match(reference, /^\[pane\]\n[^]+\n\[band\]\n◈ [^\n]+\n$/)
  })
}
