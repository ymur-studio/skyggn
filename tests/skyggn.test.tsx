import { expect, mock, test } from 'claude-code/testing'

import { paneLayers } from './picture-layers'

const BAND = {
  plugin: 'skyggn',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 6, bodyColumns: 90, scroll: { offset: 0, bodyRows: 6 }, view: {} },
} as const

const PANE = {
  plugin: 'skyggn',
  component: 'Pane',
  requestId: 'skyggn',
  props: { title: 'skyggn', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

const USAGE = { input_tokens: 1200, output_tokens: 800, cache_read_input_tokens: 40000, cache_creation_input_tokens: 2000, model: 'claude-sonnet-4-6' }

// Stands in for the engine beneath the mod: spawns answer with an id, steps with usage.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function engine(on: any) {
  mock.clock(on, { now: 1_000_000 })
  on('command.register', () => ({ value: { command: 'skyggn' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => ({ value: [] }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('agent.spawn', (_: any, e: any) => ({ model: 'claude-sonnet-4-6', agentId: e.description === 'Review tests' ? 'a2' : 'a1' }))
  on('turn.step', async function* (_: any, e: any) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE }
  })
  on('turn.complete', () => ({ text: '' }))
  // The engine draws nothing in the band beneath the mod.
  on('ui.render', ($: any, e: any) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
}

async function spawnAndStep($: any, description: string, agentId: string) {
  await $.agent.spawn({
    prompt: 'go', description, subagentType: 'general-purpose', tool_use_id: `tu-${agentId}`,
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5', background: true, fork: false,
  })
  for await (const _ of $.turn.step({ turnId: `t-${agentId}`, index: 0, model: 'claude-sonnet-4-6', messageCount: 3, agentId })) void _
  await $.tool.call({ tool: 'Bash', command: 'go test ./...', agentId })
}

test('the band shows what is live and what it costs', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await spawnAndStep($, 'Verify DB track', 'a1')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /live/ }))?.text).toBe('1 agent live')
    expect((await ui.find({ type: 'Text', text: /tok$/ }))?.text).toBe('44k tok')
    // The model mix is the pane's to show.
    expect(await ui.find({ type: 'Text', text: /sonnet/ })).toBeUndefined()
    expect((await ui.find({ key: 'skyggn-open' }))?.props?.label).toBe('open')
    await ui.unmount()
  }
})

test('the pane unfolds an agent layer by layer', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await spawnAndStep($, 'Verify DB track', 'a1')
  await spawnAndStep($, 'Review tests', 'a2')
  await $.turn.complete({ turnId: 't-a2', agentId: 'a2', answer: 'ok', durationMs: 5000, isAborted: false, reason: 'answer' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    if (surface === 'desktop') expect((await paneLayers(ui, { layered: true })).picture.startsWith('<svg')).toBe(true)

    // Layer 1: the live agent's row; the finished one folds into a group.
    expect(await ui.find({ key: 'ao-a1' })).toBeDefined()
    expect(await ui.find({ key: 'ao-a2' })).toBeUndefined()
    expect(await ui.find({ key: 'done-toggle' })).toBeDefined()

    // Layer 2: the counters, and the last call as a fold.
    await ui.press({ key: 'ao-a1' })
    expect(await ui.find({ type: 'Text', text: /context 43k/ })).toBeDefined()
    expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▸ last  Bash  go test ./...')
    expect(await ui.find({ type: 'Text', text: /claude-sonnet-4-6|tools Bash/ })).toBeUndefined()

    // Layer 3: the fold opens on the token breakdown and the tool mix.
    await ui.press({ key: 'ad-a1' })
    expect((await ui.find({ key: 'ad-a1' }))?.props?.label).toBe('▾ last  Bash  go test ./...')
    expect(await ui.find({ type: 'Text', text: /in 1\.2k · read 40k · write 2\.0k · claude-sonnet-4-6/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /tools Bash×1/ })).toBeDefined()

    // Fold everything back for the next surface
    await ui.press({ key: 'ad-a1' })
    await ui.press({ key: 'ao-a1' })
    await ui.unmount()
  }
})
