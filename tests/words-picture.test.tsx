// What docs/guide.md says of the pane's picture, where a test can hold it and no other file does: the
// hologram's header counts every token whatever the `tokens counted` row holds, and its example of the
// dashed lines' figures. Each sentence is quoted where it is held, as docs/guide.md writes it. The rule
// behind the figures, and the rows of the look fold that leave the floor as it is, are held here alone.
import { expect, test } from 'claude-code/testing'

import { levelsOf, levelWord, measureOf, pictureTokens } from '../mod/hooks/register'
import { demoCards, LOOK_FOLD, scenarioById } from '../mod/hooks/scenarios'
import type { Act } from '../mod/hooks/scenarios'
import { fmtTok } from '../mod/hooks/view'
import { command, drive, engine, paneOn, start } from './harness'
import { paneLayers } from './picture-layers'

const fold: Act = { do: 'open', id: LOOK_FOLD }
const sw = (what: 'scale' | 'fresh' | 'motion' | 'pane', on: boolean): Act => ({ do: 'switch', what, on }) as Act

// The header's words for its token total: the figure as the rows write it, in capitals, then TOK.
const HEADER_TOTAL = /([\d.]+[KMB]?) TOK<\/text>/

// "The header counts the agents live and failed, and their tokens counting all, whatever the
// `tokens counted` row says."
test('the hologram\'s header counts every token at either value of the tokens counted row', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const cards = Object.values(demoCards(scenarioById('mixed')!, 10_000_000, 60_000))
  const sum = (count: 'all' | 'fresh') => cards.reduce((n, c) => n + pictureTokens(c, count), 0)
  // The two counts must write two figures, or this test could not tell them apart.
  expect(fmtTok(sum('all')) === fmtTok(sum('fresh')), 'the mixed demo reads cache').toBe(false)
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  const totals: string[] = []
  for (const fresh of [false, true, false]) {
    await drive($, pane, sw('fresh', fresh))
    const { picture, hover } = await paneLayers(pane, { layered: true })
    const total = picture.match(HEADER_TOTAL)?.[1]
    expect(total, `fresh ${fresh}`).toBe(fmtTok(sum('all')).toUpperCase())
    // The readout layer tells no total of its own that could follow the row.
    expect(hover?.includes(' TOK<'), `fresh ${fresh}: the hover layer`).toBe(false)
    totals.push(total ?? '')
  }
  expect(new Set(totals).size).toBe(1)
  await pane.unmount()
})

// "behind the pillars stand up to three dashed lines, each with a round figure at the left, such as
// `5M`, `1M` and `200k`". The rule that picks them: the top line is the first 1, 2 or 5 times a power
// of ten at or over the tallest pillar's tokens, never under `10k` (a tallest of 3.2M gives `5M`), and
// each line under it the largest such figure at or under a quarter of the one above; from a billion
// the figures read `1B`, `2B`, `5B`.
test('the dashed lines\' figures in docs/guide.md are the ones drawn for a tallest of 3.2M, the top is never under 10k, and from a billion they read 1B, 2B, 5B', () => {
  expect(levelsOf(measureOf(3_200_000)).map(levelWord)).toEqual(['5M', '1M', '200k'])
  // Past 500M the top reads 1B, 2B and 5B, and the lines under it keep the same words.
  expect([400_000_000, 600_000_000, 1_500_000_000, 3_200_000_000].map(t => levelWord(measureOf(t)))).toEqual(['500M', '1B', '2B', '5B'])
  expect(levelsOf(measureOf(3_200_000_000)).map(levelWord)).toEqual(['5B', '1B', '200M'])
  for (const tallest of [0, 1, 9_999]) expect(levelWord(measureOf(tallest)), String(tallest)).toBe('10k')
  // Each line under the top is the largest 1, 2 or 5 figure at or under a quarter of the one above.
  const round = (v: number) => [1, 2, 5].some(m => Number.isInteger(Math.log10(v / m)) && v / m >= 1)
  for (const tallest of [12_000, 180_000, 640_000, 3_200_000, 41_000_000]) {
    const [top, ...under] = levelsOf(measureOf(tallest))
    let above = top!
    for (const v of under) {
      expect(round(v) && v <= above / 4, `${tallest}: ${v} under ${above}`).toBe(true)
      // the next round figure up is over the quarter
      const next = [1, 2, 5, 10].map(m => m * 10 ** Math.floor(Math.log10(v))).find(x => x > v)!
      expect(next > above / 4, `${tallest}: ${v} is the largest under ${above / 4}`).toBe(true)
      above = v
    }
  }
})

// The floor is drawn again only when work starts or stops, or with `pane colors` and `floor
// motion`, and may blink once then; `token scale` and `tokens counted` leave it as it is.
test('on Desktop the token scale and the tokens counted row leave the floor as it is, and the floor motion and the pane\'s colors change it', async ($, on) => {
  engine(on)
  await start($, 'desktop')
  await command($, 'skyggn-demo', 'mixed')
  const pane = await $.ui.mount(paneOn('desktop'))
  await drive($, pane, fold)
  const floor = async () => (await paneLayers(pane, { layered: true })).floor ?? ''
  const first = await floor()
  expect(first.includes('class="grid flow"'), 'the mixed demo has an agent at work').toBe(true)
  for (const [what, value] of [['scale', false], ['fresh', true], ['scale', true], ['fresh', false]] as const) {
    await drive($, pane, sw(what, value))
    expect(await floor(), `${what} ${value}`).toBe(first)
  }
  await drive($, pane, sw('motion', false))
  expect(await floor() === first, 'floor motion off').toBe(false)
  await drive($, pane, sw('motion', true))
  expect(await floor(), 'floor motion on again').toBe(first)
  await drive($, pane, { do: 'palette', value: 'lit' } as Act)
  expect(await floor() === first, 'pane colors at lit').toBe(false)
  await pane.unmount()
})
