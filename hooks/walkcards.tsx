// The walkthrough's cards in the pane: the tour's, an eye check's and a step's.
import type { EngineInterface } from 'claude-code'
import type { Walk } from '../types'
import { eyeChecks, judge, STEPS, TOUR } from './scenarios'
import type { Reading, Surface } from './scenarios'
import { look } from './palette'
import { endTourOnDemo, endWalk } from './demo'
import { autoOutcome, enterEyes, enterTour, judgeByEye, runStep, settleStep, startWalk, stepAt } from './walk'

const NEED_WORDS: Record<string, string> = {
  none: 'checked by the machine, no tokens',
  'human-eyes': 'needs your eyes, no tokens',
  'real-agents': 'needs real agents, costs tokens, never started for you',
}


// The tour: a stop per idea, a sentence and Next. Six stops, then one card that says it is done.
// Each card has one main button, drawn as the one to press.
function tourCard($: EngineInterface, els: { Box: any; Text: any; Button: any }, w: Walk, surface: string): JSX.Element {
  const { Box, Text, Button } = els
  const stop = TOUR[w.index]
  const row = (kids: JSX.Element[]) => <Box key="tour-acts" flexDirection="row" flexWrap="wrap" columnGap={2}>{kids}</Box>

  if (!stop) {
    return (
      <Box key="walk" flexDirection="column">
        <Text color={look.workflow} bold>Tour done</Text>
        {row([
          <Button key="tour-demo" variant="primary" label="see a demo" onPress={() => endTourOnDemo($)} />,
          <Button key="w-quit" plain label="close" onPress={() => endWalk($)} />,
        ])}
      </Box>
    )
  }

  const isTerminal = surface === 'terminal'
  return (
    <Box key="walk" flexDirection="column">
      <Text color={look.workflow} bold>{`${w.index + 1} of ${TOUR.length} · ${(isTerminal && stop.titleTerminal) || stop.title}`}</Text>
      <Text key="tour-say">{(isTerminal && stop.sayTerminal) || stop.say}</Text>
      {row([
        <Button key="tour-next" variant="primary" label="Next" onPress={() => enterTour($, w.index + 1)} />,
        ...(w.index > 0 ? [<Button key="tour-back" plain label="Back" onPress={() => enterTour($, w.index - 1)} />] : []),
        <Button key="w-quit" plain label="end tour" onPress={() => endWalk($)} />,
      ])}
    </Box>
  )
}

// The checks that need a person's eyes: what to look for, and their say. Then an honest count.
function eyesCard($: EngineInterface, els: { Box: any; Text: any; Button: any }, w: Walk, surface: string): JSX.Element {
  const { Box, Text, Button } = els
  const checks = eyeChecks(surface)
  const step = checks[w.index]
  const row = (kids: JSX.Element[]) => <Box key="eyes-acts" flexDirection="row" flexWrap="wrap" columnGap={2}>{kids}</Box>

  if (!step) {
    const count = (r: string) => checks.filter(s => w.results[s.id]?.result === r).length
    const wrong = checks.filter(s => w.results[s.id]?.result === 'fail')
    const left = checks.length - count('pass') - count('fail')
    return (
      <Box key="walk" flexDirection="column">
        <Text color={look.workflow} bold>{`Checks done: ${count('pass')} looked good · ${wrong.length} looked wrong · ${left} not checked`}</Text>
        {wrong.map(s => <Text key={`eyes-wrong-${s.id}`} color={look.state.failed}>{`✕ ${s.title}`}</Text>)}
        {wrong.length ? <Text dimColor>Tell Claude what you saw.</Text> : null}
        {left ? <Text dimColor>Not checked is not a pass.</Text> : null}
        {row([<Button key="eyes-restart" plain label="start over" onPress={() => enterEyes($, 0, surface)} />, <Button key="w-quit" plain label="close" onPress={() => endWalk($)} />])}
      </Box>
    )
  }

  const judged = (result: 'pass' | 'fail' | 'skip', note: string) => () => judgeByEye($, step, { result, note }, w.index, surface)
  return (
    <Box key="walk" flexDirection="column">
      <Text color={look.workflow} bold>{`${w.index + 1} of ${checks.length} · Your check: ${step.title}`}</Text>
      <Text key="eyes-say">{step.lookFor}</Text>
      {row([
        <Button key="eyes-good" plain label="Looks good" onPress={judged('pass', 'confirmed by you')} />,
        <Button key="eyes-bad" plain label="Looks wrong" onPress={judged('fail', 'marked wrong by you')} />,
        <Button key="eyes-again" plain label="again" onPress={() => enterEyes($, w.index, surface)} />,
        <Button key="eyes-skip" plain label="Skip" onPress={judged('skip', 'not checked')} />,
        <Button key="w-quit" plain label="end checks" onPress={() => endWalk($)} />,
      ])}
    </Box>
  )
}

// One step at a time: explain, Run or Skip, then the result and what to look for.
function walkCard($: EngineInterface, els: { Box: any; Text: any; Button: any }, w: Walk, surface: Surface, pane: Reading, band: Reading | null): JSX.Element {
  const { Box, Text, Button } = els
  const step = stepAt(w.index)
  const color = look.workflow
  const row = (key: string, kids: JSX.Element[]) => <Box key={key} flexDirection="row" columnGap={2}>{kids}</Box>

  if (!step) {
    const results = STEPS.map(s => ({ step: s, outcome: w.results[s.id] }))
    const count = (r: string) => results.filter(x => x.outcome?.result === r).length
    const unsettled = results.filter(x => !x.outcome || x.outcome.result !== 'pass')
    return (
      <Box key="walk" flexDirection="column">
        <Text color={color} bold>{`Walkthrough done: ${count('pass')} passed · ${count('fail')} failed · ${count('skip')} skipped`}</Text>
        {count('skip') ? <Text dimColor>A skipped step did not pass.</Text> : null}
        {unsettled.map(x => (
          <Text key={`w-left-${x.step.id}`} color={x.outcome?.result === 'fail' ? look.state.failed : undefined} wrap="truncate-end">
            {`${x.outcome?.result === 'fail' ? '✕' : '–'} ${x.step.id}: ${x.outcome?.note || 'skipped'}`}
          </Text>
        ))}
        {row('w-end', [
          <Button key="w-restart" plain label="start over" onPress={() => startWalk($)} />,
          <Button key="w-quit" plain label="close" onPress={() => endWalk($)} />,
        ])}
      </Box>
    )
  }

  const head = <Text key="w-head" color={color} bold>{`Step ${w.index + 1} of ${STEPS.length} · ${step.title}`}</Text>
  const need = <Text key="w-need" dimColor>{NEED_WORDS[step.needs]}</Text>
  const quit = <Button key="w-quit" plain label="end walkthrough" onPress={() => endWalk($)} />
  const skip = (note: string) => <Button key="w-skip" plain label="Skip" onPress={() => settleStep($, step, { result: 'skip', note })} />

  if (w.stage === 'intro') {
    return (
      <Box key="walk" flexDirection="column">
        {head}
        {need}
        <Text key="w-explain">{step.explain}</Text>
        <Text key="w-will" dimColor>{`Run will: ${step.willDo}`}</Text>
        {row('w-acts', [<Button key="w-run" plain label="Run" onPress={() => runStep($, step)} />, skip('skipped by you'), quit])}
      </Box>
    )
  }

  const lookFor = <Text key="w-look">{`Look for: ${step.lookFor}`}</Text>
  if (step.needs !== 'none') {
    const decide = (result: 'pass' | 'fail') => () => settleStep($, step, { result, note: result === 'pass' ? 'confirmed by you' : 'marked failed by you' })
    return (
      <Box key="walk" flexDirection="column">
        {head}
        {need}
        {step.why ? <Text key="w-why" dimColor>{`Why you: ${step.why}`}</Text> : null}
        {step.byHand ? <Text key="w-hand">{`By hand: ${step.byHand}`}</Text> : null}
        {lookFor}
        {row('w-acts', [
          <Button key="w-pass" plain label="Pass" onPress={decide('pass')} />,
          <Button key="w-fail" plain label="Fail" onPress={decide('fail')} />,
          skip(step.needs === 'real-agents' ? 'not run: needs real agents' : 'not confirmed'),
          quit,
        ])}
      </Box>
    )
  }

  const verdicts = judge(step.check, pane, band, surface)
  const outcome = autoOutcome(step, surface, verdicts)
  const missed = verdicts.filter(v => !v.ok)
  return (
    <Box key="walk" flexDirection="column">
      {head}
      {outcome.result === 'skip'
        ? <Text key="w-result" color={look.demo}>{`Not checked here: ${outcome.note}`}</Text>
        : <Text key="w-result" color={missed.length ? look.state.failed : look.state.done}>{`${verdicts.length - missed.length} of ${verdicts.length} checks passed`}</Text>}
      {outcome.result === 'fail' ? missed.map((v, i) => <Text key={`w-miss-${i}`} color={look.state.failed} wrap="truncate-end">{`✕ ${v.label}`}</Text>) : null}
      {lookFor}
      {row('w-acts', [<Button key="w-next" plain label="Next" onPress={() => settleStep($, step, outcome)} />, quit])}
    </Box>
  )
}

export { eyesCard, tourCard, walkCard }
