// The look fold's rows in the pane, by group. The pane's hook asks for them and places them above its foot.
import { atom, read } from 'claude-code'
import type { Elements, EngineInterface } from 'claude-code'
import type { Walk } from '../types'
import { eyeChecks, LOOK_FOLD } from './scenarios'
import type { Act } from './scenarios'
import { GUTTER } from './constants'
import { NO_SHOWN } from './defaults'
import { dotOf, EXTRAS, extrasOffered, figuresCome, HUE_ROWS, isSame, placeAt, shownKeys } from './palette'
import type { Extra, HueKey, InForce } from './palette'
import { HUE_NAMES } from './look/hue'
import type { Hue } from './look/hue'
import { isIdea, ownDot } from './look'
import { limits } from './options'
import { cells } from './text'
import { defaultStands, freshLook } from './state'
import { toldOf } from './usage'
import { perform } from './acts'
import { BAND_COLORS_OPTIONS, COLORS_OPTIONS, COPIES_OPTIONS, DWELL_OPTIONS, extraDrawn, extrasNote, HUE_WORDS, IDEA_OPTIONS, LABEL_OPTIONS, LAYER_OPTIONS, LAYER_WORDS, LIFE_OPTIONS, LOOK_NAME, LOOK_WORDS, PALETTE_OPTIONS } from './legend'
import { canBackdrop, ideaShown } from './backdrop'
import { hasLayer, hasPointerLayer, layerPickOver, layerPicksOver, layerTakes, pickBringsFigures } from './shade'

const usageShown = atom({ plugin: 'skyggn', key: 'usageShown' } as const, NO_SHOWN, { shape: 'usage-shown-1' })

// The elements the fold is drawn with, the pane's own; no Select where the surface has none.
type FoldElements = Pick<Elements['desktop'], 'Box' | 'Text' | 'Button'> & { Select?: Elements['desktop']['Select'] }
// What the pane knows as it draws: its surface and columns, the time it tells by, the look this session draws,
// the walkthrough and whether it speaks for itself, whether the fold is open, whether a demo is on, and whether
// the pane draws its picture.
type FoldAt = { surface: string; cols: number; shownAt: number; picks: InForce; w: Walk; isGuided: boolean; isLookOpen: boolean; isDemo: boolean; hasHologram: boolean }

// The look fold, just above the foot, shut until pressed: `▸ look`. Open, its rows in three
// groups by where they draw, each a press kept for the thread. The backdrop (`look-group-backdrop`),
// on Desktop: its menu (`look-backdrop`), then, only while it shows an idea, its colors
// (`look-tint`, with the dim `look-tint-note` naming the pane's hues while it is as pane and the
// pane is custom) with a row of hue dots for its context and one for its week while they are
// custom (`look-hue-context`, `look-hue-week`), then, for an idea that has a layer (`hasLayer`), the
// layer (`look-layer`: the picks that go with the idea, the one that plays shown, with its dim note
// while it is not off) and, where the layer that plays takes them (`layerTakes`), how much it moves
// (`look-life`) and whether it keeps moving between turns (`look-idle`), each with its dim note; then
// where its labels stand (`look-scene`), its extra
// labels (`look-extras`, every word with its box, with the dim `look-extras-note` under it while a
// word is not drawn where the labels stand) and how many text copies it draws (`look-copies`). While the
// figures come to the pointer over the idea (`figuresCome`), one dim line (`look-pointer-note`) stands
// where the layer's rows do (the layer's own row stays over it where the idea has a second layer there,
// `hasPointerLayer`, and the line then says that movement and keep moving have no say, or with the
// layer off that the picture stands still), how long the pointer rests for them (`look-dwell`, with a
// dim note of what brings them) follows the labels, and the extra labels and the copies are left out.
// While a picked layer brings the figures itself (`pickBringsFigures`), wherever the labels are picked,
// its rows show as any layer's do, that dim line stands in place of the labels and what goes with them,
// and how long the pointer rests follows it. Above the prompt (`look-group-prompt`): the open button
// (`look-open-button`), kept with the default and not the thread's own, then the prompt's picture
// (`look-band`) and its colors (`look-band-colors`, with the dim `look-band-colors-note` naming
// the pane's hues while it is as pane and the pane is custom), with their two rows of dots while custom
// (`look-hue-bandAccent`, `look-hue-bandWorkflow`). The pane (`look-group-pane`): its picture
// (`look-pane`) and its colors (`look-colors`), with their three rows of dots while custom
// (`look-hue-paneAccent`, `look-hue-paneUsage`, `look-hue-paneWorkflow`). Then make
// default (`look-default-make`) and forget default (`look-default-forget`), each only when it
// has something to do, and `look-config` last. On a build whose engine has no theme, one dim
// line stands in place of the backdrop's menu from the first set tried. On the phone one dim line
// says the backdrop is drawn in the Desktop app; in the terminal, which draws no picture, one dim
// line says where they are drawn, and the picture switches, which would do nothing there, are
// left out. Each row is a Box of its own key. Not drawn under the tour or the eye checks, which
// speak for themselves, but for an eye check on Desktop whose step asks for it (`lookFold`): a
// press there is the person's own, as anywhere.
async function foldRows($: EngineInterface, els: FoldElements, at: FoldAt): Promise<JSX.Element[]> {
  const { Box, Text, Button, Select } = els
  const { surface, cols, shownAt, picks, w, isGuided, isLookOpen, isDemo, hasHologram } = at
  const isTerminal = surface === 'terminal'
  const act = (a: Act) => () => perform($, a)
  const hasFold = !isGuided || (w.mode === 'eyes' && surface === 'desktop' && eyeChecks('desktop')[w.index]?.lookFold === true)
  const fold: JSX.Element[] = []
  if (hasFold) {
    fold.push(
      <Box key="look-head" flexDirection="row">
        <Button key="look-fold" plain dimColor label={`${isLookOpen ? '▾' : '▸'} look`} onPress={act({ do: 'open', id: LOOK_FOLD })} />
      </Box>,
    )
  }
  if (hasFold && isLookOpen) {
    const W = LOOK_WORDS
    // A group's rows stand under its head, set in once more.
    const under = 2 * GUTTER
    // A dim line of words: a group's head, a line in place of rows this surface does not draw, the last line.
    const said = (key: string, words: string, indent = GUTTER) => (
      <Box key={key} flexDirection="row" paddingLeft={indent}><Text dimColor wrap="wrap">{words}</Text></Box>
    )
    // A menu's row, then its note if it has one. Every row wraps, so a note or a long value goes
    // under it in a narrow pane.
    const menu = (key: string, select: JSX.Element, note: JSX.Element | null = null) => (
      <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={under}>
        {select}
        {note ? <Box key={`${key}-note`}>{note}</Box> : null}
      </Box>
    )
    // The hues a row of colors takes from the pane, each its dot in the color it is drawn in there
    // and its name, dim but the dots: `● teal and ● violet, from the pane`.
    const fromPane = (hues: [Hue, string][]) => (
      <Text wrap="wrap">
        {hues.flatMap(([hue, color], i) => [...(i > 0 ? [<Text dimColor> and </Text>] : []), <Text color={color}>●</Text>, <Text dimColor>{` ${hue}`}</Text>])}
        <Text dimColor>{`, ${W.fromPane}`}</Text>
      </Text>
    )
    // A row of hue dots: its name, then a Button for each of the eight hues holding one dot in that
    // hue as its surface draws it, named by the hue, the hue in force the primary Button, then its
    // note if it has one. A press is the dot's row taking that hue (a row of the same surface that
    // held it swaps). In the terminal, where each dot is a Button of five cells, the name and its
    // note stand on a line of their own and the eight dots on the lines under it, set in once more,
    // so no dot stands beside the name.
    const dots = (key: HueKey, colorOf: (hue: Hue) => string) => {
      const buttons = HUE_NAMES.map(hue =>
        picks[key] === hue
          ? <Button key={`look-hue-${key}-${hue}`} label={hue} variant="primary" onPress={act({ do: 'hue', key, value: hue })}><Text color={colorOf(hue)}>●</Text></Button>
          : <Button key={`look-hue-${key}-${hue}`} label={hue} onPress={act({ do: 'hue', key, value: hue })}><Text color={colorOf(hue)}>●</Text></Button>,
      )
      const name = <Box width={LOOK_NAME} flexShrink={0}><Text>{HUE_WORDS[key].name}</Text></Box>
      const note = HUE_WORDS[key].note ? <Box key={`look-hue-${key}-note`} paddingLeft={1}><Text dimColor wrap="wrap">{HUE_WORDS[key].note}</Text></Box> : null
      return isTerminal
        ? (
          <Box key={`look-hue-${key}`} flexDirection="column" paddingLeft={under}>
            <Box flexDirection="row" flexWrap="wrap" columnGap={1}>{name}{note}</Box>
            <Box key={`look-hue-${key}-dots`} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={GUTTER}>{buttons}</Box>
          </Box>
        )
        : (
          <Box key={`look-hue-${key}`} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
            {name}
            {buttons}
            {note}
          </Box>
        )
    }
    // A switch: its name, then `on · off`, the one in force bright and the other dim, then its note
    // if it has one. Both are always drawn under the same keys, so a press never leaves the focus
    // on nothing.
    const toggle = (key: string, name: string, isOn: boolean, press: (isOn: boolean) => Act, note = '') => (
      <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
        <Box width={LOOK_NAME} flexShrink={0}><Text>{name}</Text></Box>
        {isOn
          ? <Button key={`${key}-on`} plain label="on" onPress={act(press(true))} />
          : <Button key={`${key}-on`} plain dimColor label="on" onPress={act(press(true))} />}
        <Text dimColor>·</Text>
        {isOn
          ? <Button key={`${key}-off`} plain dimColor label="off" onPress={act(press(false))} />
          : <Button key={`${key}-off`} plain label="off" onPress={act(press(false))} />}
        {note ? <Box key={`${key}-note`} paddingLeft={1}><Text dimColor wrap="wrap">{note}</Text></Box> : null}
      </Box>
    )
    // The backdrop's extra labels: every word of `EXTRAS`, in its order, each with its box, `☑` (with
    // U+FE0E, its text form) while ticked and `☐` while not, joined by dim dots. A word drawn where the
    // labels stand with what the session tells (`extrasOffered`) is a Button, bright while ticked and
    // dim while not, one press turning it, never italic; any other is dim italic Text, which no press
    // reaches, its box still showing its tick, so a tick kept from another place shows here and draws
    // again where the word does. While a word is not drawn here, a dim line under the row names it with
    // why (`extrasNote`); while a demo is on show or usage is off, no word is drawn and the line says so.
    const extraWords = (offered: readonly Extra[], ticked: readonly Extra[], note: string) => [
      <Box key="look-extras" flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
        <Box width={LOOK_NAME} flexShrink={0}><Text>{W.extras}</Text></Box>
        {EXTRAS.flatMap((word, i) => [
          ...(i > 0 ? [<Text key={`look-extra-${word}-dot`} dimColor>·</Text>] : []),
          !offered.includes(word)
            ? <Text key={`look-extra-${word}`} dimColor italic>{extraDrawn(word, ticked.includes(word))}</Text>
            : ticked.includes(word)
              ? <Button key={`look-extra-${word}`} plain label={extraDrawn(word, true)} onPress={act({ do: 'extra', word })} />
              : <Button key={`look-extra-${word}`} plain dimColor label={extraDrawn(word, false)} onPress={act({ do: 'extra', word })} />,
        ])}
      </Box>,
      ...(note ? [said('look-extras-note', note, under)] : []),
    ]
    // make default, forget default and turn off here: the button, then a dim note of what it does.
    const ending = (key: string, name: string, note: string, press: Act) => (
      <Box key={key} flexDirection="row" flexWrap="wrap" columnGap={2} paddingLeft={GUTTER}>
        <Button key={`${key}-press`} plain label={name} onPress={act(press)} />
        <Box key={`${key}-note`}><Text dimColor wrap="wrap">{note}</Text></Box>
      </Box>
    )
    const hasTheme = canBackdrop()
    const shownIdea = ideaShown(picks.backdrop)
    // The backdrop: on Desktop alone. The phone and the terminal say where it is drawn instead.
    if (surface === 'desktop' && Select) {
      fold.push(said('look-group-backdrop', W.backdropGroup))
      fold.push(hasTheme
        ? menu('look-backdrop', <Select key="look-idea" label={W.backdrop} value={shownIdea} options={IDEA_OPTIONS} onSelect={value => perform($, { do: 'backdrop', scene: value })} />)
        : <Box key="look-backdrop" flexDirection="row" paddingLeft={under}><Box key="look-backdrop-note"><Text dimColor wrap="wrap">{W.noBackdrop}</Text></Box></Box>)
      if (hasTheme && isIdea(shownIdea)) {
        const idea = shownIdea
        // As the pane while it is custom, the note names the pane's accent and usage hues, which
        // the context and the week then take, each dot as the backdrop draws that reading.
        const tintFromPane = picks.colors === 'palette' && picks.palette === 'custom'
          ? fromPane([[picks.paneAccent, ownDot(idea, 'context', picks.paneAccent)], [picks.paneUsage, ownDot(idea, 'week', picks.paneUsage)]])
          : null
        fold.push(menu('look-tint', <Select key="look-tint-pick" label={W.colors} value={picks.colors} options={COLORS_OPTIONS} onSelect={value => perform($, { do: 'colors', value })} />, tintFromPane))
        if (picks.colors === 'custom') fold.push(...HUE_ROWS.backdrop.map(key => dots(key, hue => ownDot(idea, key, hue))))
        // A picked layer that brings the figures itself does so at every pick of the labels.
        const isBrought = pickBringsFigures(idea, picks.layer)
        const isAtPointer = !isBrought && figuresCome(idea, picks.labels)
        const noted = (words: string) => <Text dimColor wrap="wrap">{words}</Text>
        // Only what goes with this idea is offered, and what the menu shows is what plays: a pick kept from another
        // idea that does not go with this one shows as its own here, and stays kept.
        const offered = layerPicksOver(idea)
        const stands = layerPickOver(idea, picks.layer)
        const { note } = LAYER_WORDS[stands]
        const layerRow = menu('look-layer', <Select key="look-layer-pick" label={W.layer} value={stands} options={LAYER_OPTIONS.filter(({ value }) => offered.includes(value))} onSelect={value => perform($, { do: 'layer', value })} />, note ? noted(note) : null)
        if (isAtPointer) {
          // With a second layer there the pick of the layer still counts. While it is not off the layer moves by itself,
          // and the line says that the rows of movement and keep moving have no say.
          const hasSecond = hasPointerLayer(idea)
          if (hasSecond) fold.push(layerRow)
          fold.push(said('look-pointer-note', hasSecond && stands !== 'off' ? W.pointerMovesNote : W.pointerNote, under))
        } else if (hasLayer(idea)) {
          const takes = layerTakes(idea, picks.layer)
          fold.push(layerRow)
          if (takes.life) fold.push(menu('look-life', <Select key="look-life-pick" label={W.life} value={String(picks.life)} options={LIFE_OPTIONS} onSelect={value => perform($, { do: 'life', value })} />, noted(W.lifeNote)))
          if (takes.idle) fold.push(toggle('look-idle', W.idle, picks.idle, to => ({ do: 'switch', what: 'idle', on: to }), W.idleNote))
        }
        fold.push(isBrought
          ? said('look-pointer-note', W.figuresNote, under)
          : menu('look-scene', <Select key="look-labels" label={W.labels} value={picks.labels} options={LABEL_OPTIONS} onSelect={value => perform($, { do: 'labels', place: value })} />))
        if (isAtPointer || isBrought) {
          fold.push(menu('look-dwell', <Select key="look-dwell-pick" label={W.dwell} value={picks.dwell} options={DWELL_OPTIONS} onSelect={value => perform($, { do: 'dwell', value })} />, noted(W.dwellNote)))
        } else {
          // The words this place draws for this idea with what the session tells and the words ticked, as
          // the backdrop draws it: with a demo on show or usage off, it reads no figure and writes no label,
          // so none (`quiet`); else each only with the figures it writes told (`whyNotDrawn`); and why each
          // of the others is not drawn here.
          const told = toldOf(limits.usage && !isDemo ? await read($, usageShown) : NO_SHOWN, shownAt, isDemo ? 'demo' : limits.usage ? undefined : 'usage')
          const { offered, apart } = extrasOffered(idea, placeAt(picks.labels), told, picks.extras)
          fold.push(...extraWords(offered, picks.extras, extrasNote(apart, told.quiet)))
          fold.push(menu('look-copies', <Select key="look-copies-pick" label={W.copies} value={String(picks.copies)} options={COPIES_OPTIONS} onSelect={value => perform($, { do: 'copies', value })} />))
        }
      }
    }
    if (surface === 'mobile') fold.push(said('look-phone', W.phone))
    if (isTerminal) fold.push(said('look-desktop', W.terminal))
    // Above the prompt: the open button on every surface; the picture where one can be drawn.
    fold.push(said('look-group-prompt', W.promptGroup), toggle('look-open-button', W.openButton, picks.openButton, to => ({ do: 'open-button', on: to }), W.openButtonNote))
    if (!isTerminal) fold.push(toggle('look-band', W.band, picks.band, to => ({ do: 'switch', what: 'band', on: to })))
    // The prompt's colors: as the pane's, a palette, or picked hues. As the pane while it is custom,
    // the note names the pane's accent and workflow hues, which the band then takes.
    const bandFromPane = picks.bandColors === 'pane' && picks.palette === 'custom'
      ? fromPane([[picks.paneAccent, dotOf('paneAccent', picks.paneAccent)], [picks.paneWorkflow, dotOf('paneWorkflow', picks.paneWorkflow)]])
      : null
    if (Select) fold.push(menu('look-band-colors', <Select key="look-band-palette" label={W.bandColors} value={picks.bandColors} options={BAND_COLORS_OPTIONS} onSelect={value => perform($, { do: 'band-colors', value })} />, bandFromPane))
    if (Select && picks.bandColors === 'custom') fold.push(...HUE_ROWS.band.map(key => dots(key, hue => dotOf(key, hue))))
    // The pane: its picture where one can be drawn, and its colors.
    fold.push(said('look-group-pane', W.paneGroup))
    if (!isTerminal) fold.push(toggle('look-pane', W.pane, picks.pane, to => ({ do: 'switch', what: 'pane', on: to })))
    if (Select) fold.push(menu('look-colors', <Select key="look-palette" label={W.palette} value={picks.palette} options={PALETTE_OPTIONS} onSelect={value => perform($, { do: 'palette', value })} />))
    if (Select && picks.palette === 'custom') fold.push(...HUE_ROWS.pane.map(key => dots(key, hue => dotOf(key, hue))))
    // The pane's picture rows, each note saying what its surface draws: the picture, or the bar line
    // (the terminal, and wherever the picture is off). The token scale and the count act on both;
    // the floor's motion only on Desktop's picture, the one place its floor moves. The count is a
    // switch whose two sides are named: all tokens (off), or without cache reads (on).
    fold.push(toggle('look-scale', W.scale, picks.scale, to => ({ do: 'switch', what: 'scale', on: to }), hasHologram ? W.scaleNote : W.scaleBarsNote))
    // Its two values stand together in a Box of their own, never split across lines. In the
    // terminal, where they do not fit beside the name, they stand on a line of their own under it,
    // set in once more, as a row of dots does; the note then follows on its own line.
    const countTo = (isOn: boolean) => act({ do: 'switch', what: 'fresh', on: isOn })
    const countValues = (
      <Box key="look-fresh-values" flexDirection="row" columnGap={1} flexShrink={0}>
        {picks.fresh
          ? <Button key="look-fresh-off" plain dimColor label={W.countAll} onPress={countTo(false)} />
          : <Button key="look-fresh-off" plain label={W.countAll} onPress={countTo(false)} />}
        <Text dimColor>·</Text>
        {picks.fresh
          ? <Button key="look-fresh-on" plain label={W.countFresh} onPress={countTo(true)} />
          : <Button key="look-fresh-on" plain dimColor label={W.countFresh} onPress={countTo(true)} />}
      </Box>
    )
    const countName = <Box width={LOOK_NAME} flexShrink={0}><Text>{W.count}</Text></Box>
    const countNote = <Box key="look-fresh-note" paddingLeft={1}><Text dimColor wrap="wrap">{hasHologram ? W.countNote : W.countBarsNote}</Text></Box>
    const countFits = under + LOOK_NAME + 1 + cells(`${W.countAll} · ${W.countFresh}`) <= cols
    fold.push(isTerminal && !countFits
      ? (
        <Box key="look-fresh" flexDirection="column" paddingLeft={under}>
          {countName}
          <Box flexDirection="row" paddingLeft={GUTTER}>{countValues}</Box>
          {countNote}
        </Box>
      )
      : (
        <Box key="look-fresh" flexDirection="row" flexWrap="wrap" columnGap={1} paddingLeft={under}>
          {countName}
          {countValues}
          {countNote}
        </Box>
      ))
    if (hasHologram && surface === 'desktop') fold.push(toggle('look-motion', W.motion, picks.motion, to => ({ do: 'switch', what: 'motion', on: to }), W.motionNote))
    // make default while a row the fold shows differs from what a new thread starts with; forget
    // default while a default made here stands. Both can stand, each on its own line.
    const fresh = freshLook()
    const keys = shownKeys({ surface, hasTheme: hasTheme && Select !== undefined, menu: shownIdea }, picks)
    if (keys.some(key => !isSame(picks[key], fresh[key]))) fold.push(ending('look-default-make', W.makeDefault, W.makeDefaultNote, { do: 'make-default', keys }))
    if (defaultStands()) fold.push(ending('look-default-forget', W.forgetDefault, W.forgetDefaultNote, { do: 'forget-default' }))
    // Below the default rows, so make default's note still says only what stands above it: skyggn off
    // in this thread. The fold draws only while skyggn is on, so it is one press, never a switch.
    fold.push(ending('look-turn-off', W.turnOffHere, W.turnOffHereNote, { do: 'turn-off' }))
    fold.push(said('look-config', W.last))
  }
  return fold
}

export { foldRows }
