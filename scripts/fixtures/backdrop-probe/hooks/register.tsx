// A fixture of scripts/backdrop-check.mjs, loaded by that check alone beside the mod: it is a mod of its own,
// so it lives under scripts/ and not under hooks/, and the mod's call types and hooks (tests/allowed-calls.txt,
// tests/allowed-hooks.txt, which validate reads off the mod's own hooks/hooks.json) never count it. The check
// loads a copy of it from its throwaway folder, so the engine's types are never written into this tree.
//
// The engine has no way to read the theme that stands; a clear says in its reason whether one stood. So
// `/backdrop-probe clear` clears and answers that reason, `/backdrop-probe id` the session's id. It sets
// nothing and clears nothing at a start: only a typed word does, so a theme it finds is another mod's doing.
import type { EngineInterface, Register } from 'claude-code'

type Themed = EngineInterface & { theme: { clear: () => Promise<{ reason?: string }> } }

// The engine refuses `$.theme` read as a value, so a build with no theme shows as a TypeError of the call.
async function said($: Themed, word: string): Promise<string> {
  if (word === 'id') return `id: ${String(await $.session.id())}`
  if (word !== 'clear') return `unknown word: ${word}`
  try {
    const answer = await $.theme.clear()
    return `clear: ${String(answer?.reason ?? '')}`
  } catch (error) {
    return error instanceof TypeError ? 'clear: this build has no theme' : `clear: threw ${String(error)}`
  }
}

// How many answers this load gave, so a check can wait for the next one on a screen that still shows the last.
let answers = 0

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'backdrop-probe', description: 'Says whether a theme stood, by clearing it', immediate: true })
    return started
  })

  on('command.run', { command: 'backdrop-probe' }, async ($, e) => {
    const lines: string[] = []
    for (const word of e.args.trim().split(/\s+/).filter(Boolean)) lines.push(await said($, word))
    answers += 1
    return { text: `backdrop-probe says ${answers}\n${lines.join('\n')}\nbackdrop-probe done` }
  })
}
