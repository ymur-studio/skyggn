// The extra labels the look fold offers over the backdrop, held against the drawings themselves: a word offered is one
// the drawing writes, a word left out stands under the reason the drawings give, at every idea, place, way the engine
// answers and set of ticks. A file of its own for its length: the engine stops a test file after ten minutes.
import { expect, test } from 'claude-code/testing'

import { dataOfShown } from '../mod/hooks/register'
import { toldOf, usageExtraOf, usageFrom, usageShownOf } from '../mod/hooks/usage'
import { drawIdea, IDEAS } from '../mod/hooks/look'
import type { Idea, Told as Telling } from '../mod/hooks/look'
import { EXTRA_REASONS, EXTRAS, extrasOffered } from '../mod/hooks/palette'
import { extrasNote } from '../mod/hooks/legend'
import type { Extra } from '../mod/hooks/palette'
import { PLACES } from '../mod/hooks/look/place'
import type { Data, Place } from '../mod/hooks/look/kit'
import { stepById } from '../mod/hooks/scenarios'
import type { UsageShown } from '../mod/types'
import { extrasNoteSays, parted, PARTS, QUIET_SAID, textsOf } from './harness'

const NOW = 10_000_000

// Each way the engine can answer what some extra labels need: a five-hour window or not, the week or not, each window
// with its own reset time to come, none, or one already past; and the context: none; a percent with a window of 0; a
// window with no breakdown; a breakdown with the room kept free and no part; one with parts and no room; one with both.
// The two windows' reset times go together at every context, and apart (one to come, none or past while the other is
// another of the three) with both windows told and the whole context. Read as the mod reads them, from the answer to
// `Told` and to what a drawing is handed, so a tell keyed on another figure than the drawing's fails here.
type Context = 'none' | 'bare' | 'window' | 'room' | 'parts' | 'all'
type Resets = 'told' | 'none' | 'past'
type Way = { five: boolean; week: boolean; fiveResets: Resets; weekResets: Resets; context: Context }
const CONTEXTS: Context[] = ['none', 'bare', 'window', 'room', 'parts', 'all']
const RESETS: Resets[] = ['told', 'none', 'past']
const TOLD_WAYS: Way[] = [
  ...[false, true].flatMap(five => [false, true].flatMap(week => RESETS.flatMap(resets => CONTEXTS.map(context => ({ five, week, fiveResets: resets, weekResets: resets, context }))))),
  ...RESETS.flatMap(fiveResets => RESETS.filter(weekResets => weekResets !== fiveResets).map(weekResets => ({ five: true, week: true, fiveResets, weekResets, context: 'all' as const }))),
]
const ALL_TOLD: Way = { five: true, week: true, fiveResets: 'told', weekResets: 'told', context: 'all' }
const NONE_USED = { messages: 0, tools: 0, memory: 0, skills: 0 }
function answerOf(way: Way) {
  const at = (resets: Resets, iso: string) => (resets === 'told' ? { resetsAt: iso } : resets === 'past' ? { resetsAt: '1970-01-01T01:00:00Z' } : {})
  const rateLimits = [...(way.five ? [{ kind: 'five_hour', percentUsed: 40, ...at(way.fiveResets, '2031-01-01T14:30:00Z') }] : []), ...(way.week ? [{ kind: 'seven_day', percentUsed: 60, ...at(way.weekResets, '2031-01-06T09:00:00Z') }] : [])]
  if (way.context === 'none') return { startedAt: 1000, rateLimits, cost: { usd: 1 } }
  if (way.context === 'bare' || way.context === 'window') return { startedAt: 1000, context: { tokens: 270_000, window: way.context === 'bare' ? 0 : 1_000_000, percent: 27 }, rateLimits, cost: { usd: 1 } }
  const answer = parted(way.context === 'room' ? NONE_USED : PARTS, 100_000, rateLimits)
  if (way.context !== 'parts') return answer
  return { ...answer, context: { ...answer.context, breakdown: { ...answer.context.breakdown, categories: answer.context.breakdown.categories.filter(category => category.kind !== 'buffer') } } }
}
const usageOf = (way: Way) => usageFrom(answerOf(way), { parts: [], windows: [], history: [] }, false)
const toldBy = (way: Way): Telling => toldOf(usageShownOf(usageOf(way)), NOW)
const dataBy = (way: Way): Data => {
  const u = usageOf(way)
  return dataOfShown(usageShownOf(u), NOW, usageExtraOf(u))
}
// The words of each extra label as a drawing writes them: every reset word, the week's and the five-hour window's.
const SAYS: Record<Extra, (line: string) => boolean> = {
  reset: line => /(^|· )resets \S/.test(line),
  five: line => /(^| )5h( |$)/.test(line),
  tokens: line => / of 1M$/.test(line),
  breakdown: line => /^(messages|tools|memory|skills) \d+%$/.test(line),
  compact: line => line.startsWith('compacts at'),
}
// The ticks the drawings are judged at: every word; every word but 5h (eitr's picture writes 5h's reset beside it);
// and every word but 5h and the reset, where a word offered unticked is judged by a press of it too.
const NO_FIVE_NOR_RESET: Extra[] = EXTRAS.filter(word => word !== 'five' && word !== 'reset')
const TICKS: Extra[][] = [[...EXTRAS], EXTRAS.filter(word => word !== 'five'), NO_FIVE_NOR_RESET]

// The extra labels a drawing writes, by idea, place, way the session tells and words ticked; kept as drawn.
const WRITTEN = new Map<string, Extra[]>()
function writtenAt(idea: Idea, place: Place, way: Way, ticks: readonly Extra[]): Extra[] {
  const key = `${idea} ${place} ${JSON.stringify(way)} ${ticks.join()}`
  const known = WRITTEN.get(key)
  if (known) return known
  const lines = textsOf(drawIdea(idea, dataBy(way), { place, copies: 'auto', details: ticks }))
  const written = EXTRAS.filter(word => lines.some(SAYS[word]))
  WRITTEN.set(key, written)
  return written
}
// A way with one tell more, as the engine answers it: the room and the parts come in a breakdown, which brings the
// window; the window alone brings no breakdown; the week comes with its reset time; each window's reset time to come is
// its own tell, `fiveResets` and `weekResets`.
const TELLS = ['five', 'buffer', 'parts', 'context', 'week', 'fiveResets', 'weekResets'] as const
type Tell = (typeof TELLS)[number]
const isTold = (way: Way, tell: Tell) =>
  tell === 'five' ? way.five : tell === 'week' ? way.week : tell === 'fiveResets' ? way.fiveResets === 'told' : tell === 'weekResets' ? way.weekResets === 'told' : tell === 'buffer' ? ['room', 'all'].includes(way.context) : tell === 'parts' ? ['parts', 'all'].includes(way.context) : !['none', 'bare'].includes(way.context)
function withTell(way: Way, tell: Tell): Way {
  if (tell === 'five') return { ...way, five: true }
  if (tell === 'week') return { ...way, week: true, weekResets: 'told' }
  if (tell === 'fiveResets') return { ...way, fiveResets: 'told' }
  if (tell === 'weekResets') return { ...way, weekResets: 'told' }
  if (tell === 'context') return { ...way, context: 'window' }
  const has = { buffer: isTold(way, 'buffer') || tell === 'buffer', parts: isTold(way, 'parts') || tell === 'parts' }
  return { ...way, context: has.buffer && has.parts ? 'all' : has.buffer ? 'room' : 'parts' }
}
// The tells one more brings with it: a breakdown brings the window; the week its reset time.
const BRINGS: Partial<Record<Tell, Tell[]>> = { buffer: ['context'], parts: ['context'], week: ['weekResets'] }
// Why a word the place does not draw is not drawn, read from the drawings alone, with the word ticked: the reset,
// written at this place once 5h is ticked too (`beside`); written at no place, and at the top once one tell more is
// told, the least that does (`five`, `buffer`, `parts`, `context`; the week or a window's reset time, which for the
// reset is `reset`, and the week for any other word `week`); or not written at this place with everything told and
// written at the top (`top`); or written at this place once the week (`week`, or for the reset `reset`) or a window's
// reset time (`reset`) is told too.
function whyNot(idea: Idea, place: Place, way: Way, ticked: readonly Extra[], word: Extra): string {
  const ticks = EXTRAS.filter(each => each === word || ticked.includes(each))
  if (word === 'reset' && !ticks.includes('five') && writtenAt(idea, place, way, EXTRAS.filter(each => each === 'five' || ticks.includes(each))).includes('reset')) return 'beside'
  const reasonOf = (tell: Tell) => (tell === 'fiveResets' || tell === 'weekResets' || (tell === 'week' && word === 'reset') ? 'reset' : tell)
  // The least tells of `tells` that, told, write the word at `at`, each as its reason, once.
  const least = (tells: readonly Tell[], at: Place) => {
    const writes = tells.filter(tell => !isTold(way, tell) && writtenAt(idea, at, withTell(way, tell), ticks).includes(word))
    return [...new Set(writes.filter(tell => !(BRINGS[tell] ?? []).some(other => writes.includes(other))).map(reasonOf))]
  }
  if (PLACES.every(at => !writtenAt(idea, at, way, ticks).includes(word))) return least(TELLS, 'top').join('+') || 'none'
  const reasons = [...(!writtenAt(idea, place, ALL_TOLD, ticks).includes(word) && writtenAt(idea, 'top', way, ticks).includes(word) ? ['top'] : []), ...least(['week', 'fiveResets', 'weekResets'], place)]
  return reasons.join('+') || 'none'
}

test('the look fold offers exactly the extra labels the drawing then writes, the reset too, and its note names each other word once, in the sentence of why it is not drawn there, every idea and place, each way the engine answers the figures with the two windows\' reset times together or apart, and with every word ticked, all but 5h, or all but 5h and the reset, each word offered unticked written once pressed', { timeoutMs: 480_000 }, () => {
  const faults: string[] = []
  for (const way of TOLD_WAYS) {
    const told = toldBy(way)
    for (const ticks of TICKS) {
      const said = `five ${way.five} week ${way.week} resets ${way.fiveResets}/${way.weekResets} context ${way.context} ticks ${ticks.join()}`
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `${said}, ${idea} ${place}`
          const { offered, apart } = extrasOffered(idea, place, told, ticks)
          const written = writtenAt(idea, place, way, ticks)
          if (written.join() !== offered.filter(word => ticks.includes(word)).join()) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          // A word offered unticked is one a press writes: the drawing with it ticked too writes it.
          for (const word of offered.filter(each => !ticks.includes(each))) {
            const pressed = writtenAt(idea, place, way, EXTRAS.filter(each => each === word || ticks.includes(each)))
            if (!pressed.includes(word)) faults.push(`${at}: offers ${word} unticked, and with it ticked writes [${pressed.join()}]`)
          }
          // Each word not drawn here is under one reason, the one the drawings give (read once a word); a word drawn here under none.
          const notDrawn = EXTRAS.filter(word => !offered.includes(word))
          const why = new Map(notDrawn.map(word => [word, whyNot(idea, place, way, ticks, word)]))
          for (const word of EXTRAS) {
            const under = EXTRA_REASONS.filter(reason => apart[reason].includes(word))
            const want = why.get(word) ?? ''
            if (under.join('+') !== want) faults.push(`${at}: ${word} under [${under.join()}], the drawings say [${want}]`)
          }
          // The note, as a person reads it: a sentence for each reason with words, each naming exactly those, in order.
          const note = extrasNote(apart, told.quiet)
          const says = extrasNoteSays(note)
          const wantSays = EXTRA_REASONS.filter(reason => notDrawn.some(word => why.get(word) === reason))
            .map(reason => ({ reason, words: notDrawn.filter(word => why.get(word) === reason) }))
          if (JSON.stringify(says) !== JSON.stringify(wantSays)) faults.push(`${at}: the note "${note}" says ${JSON.stringify(says)}`)
          if (says.some(sentence => sentence.words.some(word => offered.some(each => each === word)))) faults.push(`${at}: the note names a word drawn here`)
          if (notDrawn.some(word => says.filter(sentence => sentence.words.includes(word)).length !== 1)) faults.push(`${at}: a word not drawn here is not named once`)
          if ((note === '') !== (offered.length === EXTRAS.length)) faults.push(`${at}: the note "${note}" with [${offered.join()}] drawn`)
        }
      }
    }
  }
  // A count and the first few: every row at fault would be a report too long to come back.
  expect(faults.length === 0 ? [] : [`${faults.length} faults`, ...faults.slice(0, 10)]).toEqual([])
  // Reached: every reason is given somewhere but the quiet one, which the next test holds.
  const given = new Set(TOLD_WAYS.flatMap(way => TICKS.flatMap(ticks => IDEAS.flatMap(idea => PLACES.flatMap(place => EXTRA_REASONS.filter(reason => extrasOffered(idea, place, toldBy(way), ticks).apart[reason].length > 0))))))
  expect(EXTRA_REASONS.filter(reason => !given.has(reason))).toEqual(['quiet'])
  // Reached: eitr's own reset beside its 5h with the two unticked, where a press of the reset alone writes nothing.
  expect(TOLD_WAYS.some(way => extrasOffered('eitr', 'own', toldBy(way), NO_FIVE_NOR_RESET).apart.beside.includes('reset'))).toBe(true)
  // Reached: the five-hour window's reset time to come while the week is told with none, or with one past.
  expect((['none', 'past'] as const).map(weekResets => TOLD_WAYS.some(way => way.five && way.week && way.fiveResets === 'told' && way.weekResets === weekResets))).toEqual([true, true])
})

// The ticks a press is judged from: every word, every word but one, every word but 5h and the reset, and none.
const PRESS_TICKS: Extra[][] = [[...EXTRAS], ...EXTRAS.map(word => EXTRAS.filter(each => each !== word)), NO_FIVE_NOR_RESET, []]

test('the look fold offers a word unticked only where a press of it then writes it, and of the words ticked offers exactly those the drawing writes, with every word ticked, each word unticked alone, 5h and the reset unticked, and none ticked, every idea and place, each way the engine answers the figures', { timeoutMs: 480_000 }, () => {
  const faults: string[] = []
  for (const way of TOLD_WAYS) {
    const told = toldBy(way)
    for (const ticks of PRESS_TICKS) {
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `five ${way.five} week ${way.week} resets ${way.fiveResets}/${way.weekResets} context ${way.context} ticks ${ticks.join()}, ${idea} ${place}`
          const { offered } = extrasOffered(idea, place, told, ticks)
          const written = writtenAt(idea, place, way, ticks)
          if (written.join() !== offered.filter(word => ticks.includes(word)).join()) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          for (const word of offered.filter(each => !ticks.includes(each))) {
            const pressed = writtenAt(idea, place, way, EXTRAS.filter(each => each === word || ticks.includes(each)))
            if (!pressed.includes(word)) faults.push(`${at}: offers ${word} unticked, and with it ticked writes [${pressed.join()}]`)
          }
        }
      }
    }
  }
  expect(faults.length === 0 ? [] : [`${faults.length} faults`, ...faults.slice(0, 10)]).toEqual([])
  // Reached: each word offered unticked somewhere.
  expect(EXTRAS.filter(word => !TOLD_WAYS.some(way => PRESS_TICKS.some(ticks => !ticks.includes(word) && IDEAS.some(idea => PLACES.some(place => extrasOffered(idea, place, toldBy(way), ticks).offered.includes(word))))))).toEqual([])
})

test('while a demo is on show or usage is off the look fold offers no extra label, as the backdrop then writes none, every word under that one reason and the note that cause\'s sentence alone, ticks kept', () => {
  // What the Backdrop is handed then: no figure (`NO_SHOWN`, `NO_EXTRA`).
  const quietData = dataOfShown({ windows: [] }, NOW, { parts: [] })
  const faults: string[] = []
  for (const quiet of ['demo', 'usage'] as const) {
    // The fold hands `NO_SHOWN`; the quiet stands with every figure told too.
    for (const told of [toldOf({ windows: [] }, NOW, quiet), toldOf(usageShownOf(usageOf(ALL_TOLD)), NOW, quiet)]) {
      for (const idea of IDEAS) {
        for (const place of PLACES) {
          const at = `${quiet} ${told.five}, ${idea} ${place}`
          const { offered, apart } = extrasOffered(idea, place, told, EXTRAS)
          const written = EXTRAS.filter(word => textsOf(drawIdea(idea, quietData, { place, copies: 'auto', details: EXTRAS })).some(SAYS[word]))
          if (offered.length > 0 || written.length > 0) faults.push(`${at}: offers [${offered.join()}], writes [${written.join()}]`)
          if (apart.quiet.join() !== EXTRAS.join() || EXTRA_REASONS.some(reason => reason !== 'quiet' && apart[reason].length > 0)) faults.push(`${at}: apart ${JSON.stringify(apart)}`)
          const note = extrasNote(apart, told.quiet)
          if (note !== QUIET_SAID[quiet]) faults.push(`${at}: the note "${note}"`)
          if (JSON.stringify(extrasNoteSays(note)) !== JSON.stringify([{ reason: 'quiet', words: [...EXTRAS] }])) faults.push(`${at}: the note says ${JSON.stringify(extrasNoteSays(note))}`)
        }
      }
    }
  }
  expect(faults).toEqual([])
})

test('the extra labels offered and the note, in the cases that tell them apart: no five-hour window, no room kept free, no parts, no context window, no week for the reset or beside rivers\' own 5h, eitr\'s 5h reset and its 5h not ticked, the quiet', () => {
  const ALL: Telling = { five: true, week: true, fiveReset: true, weekReset: true, buffer: true, parts: true, context: true }
  const NONE: Telling = { five: false, week: false, fiveReset: false, weekReset: false, buffer: false, parts: false, context: false }
  const NO_WEEK: Telling = { ...ALL, week: false, weekReset: false }
  const FIVE = 'a five-hour window, and this session reports none'
  const ROOM = 'the autocompact buffer, and this session reports none'
  const PARTS_ = 'the context\'s parts, and this session reports none'
  const WINDOW = 'the context window, and this session reports none'
  const WEEK = 'the week\'s next reset time, and this session reports none'
  const BESIDE = 'beside 5h in this picture, and 5h is not ticked'
  const cases: [Idea, Place, Telling, readonly Extra[], readonly Extra[], string][] = [
    ['plumb', 'own', ALL, EXTRAS, ['reset', 'tokens', 'breakdown', 'compact'], '5h shows with labels at the top'],
    // No five-hour window told: 5h draws nowhere, whatever the place.
    ['plumb', 'own', { ...ALL, five: false }, EXTRAS, ['reset', 'tokens', 'breakdown', 'compact'], `5h needs ${FIVE}`],
    ['plumb', 'own', { ...ALL, buffer: false }, EXTRAS, ['reset', 'tokens', 'breakdown'], `compact needs ${ROOM}; 5h shows with labels at the top`],
    ['plumb', 'top', { ...ALL, five: false, buffer: false }, EXTRAS, ['reset', 'tokens', 'breakdown'], `5h needs ${FIVE}; compact needs ${ROOM}`],
    ['plumb', 'own', { ...ALL, parts: false }, EXTRAS, ['reset', 'tokens', 'compact'], `breakdown needs ${PARTS_}; 5h shows with labels at the top`],
    ['plumb', 'own', { ...ALL, buffer: false, parts: false, context: false }, EXTRAS, ['reset'], `compact needs ${ROOM}; breakdown needs ${PARTS_}; tokens needs ${WINDOW}; 5h shows with labels at the top`],
    ['aurora', 'split', { ...ALL, buffer: false }, EXTRAS, ['reset', 'five', 'tokens', 'breakdown'], `compact needs ${ROOM}`],
    ['aurora', 'foot', ALL, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    ['aurora', 'own', { ...ALL, five: false }, EXTRAS, ['reset'], `5h needs ${FIVE}; tokens, breakdown and compact show with labels at the top`],
    ['aurora', 'top', ALL, EXTRAS, EXTRAS, ''],
    ['aurora', 'top', NO_WEEK, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // A week with no reset time to come: its reset writes nothing.
    ['aurora', 'top', { ...ALL, weekReset: false }, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // rivers' own 5h hangs under the week: with no week told it is not offered; at a shared place and in eitr's it is.
    ['rivers', 'own', ALL, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    ['rivers', 'own', NO_WEEK, EXTRAS, [], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top; 5h sits under the week in this picture, and this session reports no week`],
    ['rivers', 'top', NO_WEEK, EXTRAS, ['five', 'tokens', 'breakdown', 'compact'], `reset needs ${WEEK}`],
    // eitr's own 5h writes its own reset: with no week told, the reset draws there while 5h is drawn and ticked.
    ['eitr', 'own', NO_WEEK, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    // There, with 5h not ticked, a tick of 5h would make the reset pressable: the note says so.
    ['eitr', 'own', NO_WEEK, ['reset', 'tokens'], ['five'], `reset sits ${BESIDE}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...ALL, weekReset: false }, ['reset'], ['five'], `reset sits ${BESIDE}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...ALL, weekReset: false }, EXTRAS, ['reset', 'five'], 'tokens, breakdown and compact show with labels at the top'],
    // rivers' own 5h writes no reset of its own: the five-hour window's reset time to come, the week's none or past.
    ['rivers', 'own', { ...ALL, weekReset: false }, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['aurora', 'own', { ...ALL, weekReset: false }, EXTRAS, [], `reset needs ${WEEK}; 5h, tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...NO_WEEK, fiveReset: false }, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'own', { ...NO_WEEK, five: false, fiveReset: false }, EXTRAS, [], `5h needs ${FIVE}; reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['eitr', 'foot', NO_WEEK, EXTRAS, ['five'], `reset needs ${WEEK}; tokens, breakdown and compact show with labels at the top`],
    ['rivers', 'own', NONE, EXTRAS, [], `5h needs ${FIVE}; compact needs ${ROOM}; breakdown needs ${PARTS_}; tokens needs ${WINDOW}; reset needs ${WEEK}`],
    // The quiet: nothing offered, ticks or figures what they may.
    ['aurora', 'top', { ...ALL, quiet: 'demo' }, EXTRAS, [], QUIET_SAID.demo],
    ['plumb', 'own', { ...NONE, quiet: 'usage' }, ['reset'], [], QUIET_SAID.usage],
  ]
  for (const [idea, place, told, ticks, offered, note] of cases) {
    const got = extrasOffered(idea, place, told, ticks)
    expect(`${idea} ${place} ${JSON.stringify(told)} ${ticks.join()}: ${JSON.stringify(got.offered)} ${extrasNote(got.apart, told.quiet)}`).toBe(`${idea} ${place} ${JSON.stringify(told)} ${ticks.join()}: ${JSON.stringify(offered)} ${note}`)
  }
  // Several words under one reason join with commas and `and`, and take the verb for many.
  const none = Object.fromEntries(EXTRA_REASONS.map(reason => [reason, []])) as unknown as Record<(typeof EXTRA_REASONS)[number], Extra[]>
  expect(extrasNote({ ...none, top: ['five'] })).toBe('5h shows with labels at the top')
  expect(extrasNote({ ...none, top: ['five', 'tokens'] })).toBe('5h and tokens show with labels at the top')
  expect(extrasNote({ ...none, five: ['five', 'tokens'] })).toBe(`5h and tokens need ${FIVE}`)
  expect(extrasNote({ ...none, buffer: ['compact', 'tokens'] })).toBe(`compact and tokens need ${ROOM}`)
  expect(extrasNote({ ...none, parts: ['breakdown', 'tokens'] })).toBe(`breakdown and tokens need ${PARTS_}`)
  expect(extrasNote({ ...none, context: ['tokens', 'breakdown'] })).toBe(`tokens and breakdown need ${WINDOW}`)
  expect(extrasNote({ ...none, reset: ['reset', 'five'] })).toBe(`reset and 5h need ${WEEK}`)
  expect(extrasNote({ ...none, beside: ['reset'] })).toBe(`reset sits ${BESIDE}`)
  expect(extrasNote({ ...none, beside: ['reset', 'tokens'] })).toBe(`reset and tokens sit ${BESIDE}`)
  expect(extrasNote({ ...none, week: ['reset', 'five', 'tokens'] })).toBe('reset, 5h and tokens sit under the week in this picture, and this session reports no week')
  expect(extrasNote(none)).toBe('')
  expect([extrasNote({ ...none, quiet: [...EXTRAS] }, 'demo'), extrasNote({ ...none, quiet: [...EXTRAS] }, 'usage')]).toEqual([QUIET_SAID.demo, QUIET_SAID.usage])
  // What the figures drawn tell: each window by its kind, the room and the parts by the context's flags, the context by
  // its window, and the quiet as handed.
  const shown = (kinds: string[], flags: { isBufferTold?: true; isPartsTold?: true }, after = 'of 1M', resetsAt = '2031-01-06T09:00:00Z'): UsageShown => ({ context: { bar: '', percent: '27%', level: 0, after, ...flags }, windows: kinds.map(kind => ({ kind, bar: '', percent: '40%', level: 0, ...(resetsAt ? { resetsAt } : {}) })) })
  expect(toldOf(shown(['five_hour', 'seven_day'], { isBufferTold: true, isPartsTold: true }), NOW)).toEqual(ALL)
  expect(toldOf(shown(['five_hour'], {}), NOW)).toEqual({ ...NONE, five: true, fiveReset: true, context: true })
  expect(toldOf(shown(['five_hour'], {}, ''), NOW)).toEqual({ ...NONE, five: true, fiveReset: true })
  expect(toldOf(shown(['seven_day_opus', 'spend_limit'], { isPartsTold: true }), NOW)).toEqual({ ...NONE, parts: true, context: true })
  // A reset time not told, or past at the shown clock, is no reset word.
  expect(toldOf(shown(['five_hour', 'seven_day'], {}, 'of 1M', ''), NOW)).toEqual({ ...NONE, five: true, week: true, context: true })
  expect(toldOf(shown(['five_hour', 'seven_day'], {}), Date.parse('2031-01-06T09:00:00Z'))).toEqual({ ...NONE, five: true, week: true, context: true })
  expect(toldOf(shown(['five_hour', 'seven_day'], {}), Date.parse('2031-01-06T08:59:00Z'))).toEqual({ ...NONE, five: true, week: true, fiveReset: true, weekReset: true, context: true })
  expect(toldOf({ windows: [] }, NOW)).toEqual(NONE)
  expect([toldOf({ windows: [] }, NOW, 'demo'), toldOf({ windows: [] }, NOW, 'usage')]).toEqual([{ ...NONE, quiet: 'demo' }, { ...NONE, quiet: 'usage' }])
  // And from the engine's answers: the context, its window, its parts, its room, as each way gives them.
  expect(CONTEXTS.map(context => toldBy({ five: false, week: false, fiveResets: 'told', weekResets: 'told', context })).map(told => `${told.context} ${told.parts} ${told.buffer}`)).toEqual([
    'false false false', 'false false false', 'true false false', 'true false true', 'true true false', 'true true true',
  ])
})

test('the extra labels eye step says reset alone can be pressed in aurora\'s picture while the session reports what the fold\'s note says the reset needs', () => {
  const lookFor = stepById('eyes-backdrop-extras')?.lookFor ?? ''
  // Reached: with everything told, aurora's picture offers the reset alone.
  expect(extrasOffered('aurora', 'own', toldBy(ALL_TOLD), EXTRAS).offered).toEqual(['reset'])
  // With the week's reset time not told, or past, it offers none, and the note says what the reset needs.
  for (const weekResets of ['none', 'past'] as const) {
    const told = toldBy({ ...ALL_TOLD, weekResets })
    const { offered, apart } = extrasOffered('aurora', 'own', told, EXTRAS)
    expect(offered).toEqual([])
    const need = /^reset needs the (.+), and this session reports none$/.exec(extrasNote(apart, told.quiet).split('; ')[0] ?? '')?.[1]
    expect(`${weekResets}: ${need !== undefined}`).toBe(`${weekResets}: true`)
    expect(lookFor).toContain(`reset alone can be pressed while the session reports your ${need}`)
  }
})
