// What the type-check comes to in the summary, and whose types it ran against. The engine lays
// its types in the .claude-plugin/types of the folder a session loads, the repository root
// here, so they can be another build's than the one CI runs on.

// The Claude Code build that wrote the engine's types, as their first line names it: '' when
// it names none.
export function typesBuild(source) {
  return /^\/\/ Written by Claude Code (\d+(?:\.\d+)*)\./.exec(source)?.[1] ?? ''
}

// The stage, from the engine's version, its types' and whether tsc found nothing. A clean run
// against another build's types says nothing of this engine: skipped, never passed. A failure
// names `log`, where tsc's words were kept.
export function typeCheckStage({ engine, types, isClean, log = '.ci/tsc.log' }) {
  const whose = types ? `Claude Code ${types}'s types` : 'types that name no build'
  if (!isClean) return { status: 'failed', why: `with ${whose}: see ${log}` }
  if (types && types === engine) return { status: 'passed', why: `with ${whose}` }
  return { status: 'skipped', why: `clean with ${whose}, but the engine is ${engine || 'unknown'}: run the terminal check, or load the repository root once on this build, so its .claude-plugin/types is laid` }
}
