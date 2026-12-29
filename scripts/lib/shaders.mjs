// What `claude plugin validate --json` reports of the mod's shaders, held to limits: CI's stage `shaders`. The figures
// are validate's own estimate, its worst case in one window size. Nothing here plays a shader or measures one.
import { readdirSync } from 'node:fs'

// What a shader may cost by that estimate, so the picture stays smooth and at full sharpness on a weak graphics card:
// its ms a frame and its bytes of memory each stay under theirs, and its pixels a point do not go under theirs.
export const MOST_MS = 7
export const MOST_MEMORY = 120_000_000
export const SHARPNESS = 2

const FOLDER = 'hooks/shade/'

// The shaders the report must name: the folder's `.ts` files but its index, each as the report spells it.
// A file of another kind, as an editor or a Mac may leave there, is no shader; one the report names fails as an entry with no file.
// A file with no name in SHADES is not seen by a run of the build part alone: spec `shade`, in the commit part, holds the two to one another.
export function shaderFiles(folder) {
  return readdirSync(folder).filter(name => name.endsWith('.ts') && name !== 'index.ts').sort().map(name => `${FOLDER}${name}`)
}

// The stage, `{ status, why }`, with `shaders`: a `{ name, status, why }` for each file and for each entry of the report
// that is no file. It goes by the report's shape and by no build's number: a report that leaves out the key `modules` or
// `shaders` is an older build's and skips the stage; one that has the key and no list there could not be read, and fails.
// An item that is no object counts as one without the key.
export function judgeShaders(text, files) {
  const only = (status, why) => ({ status, why, shaders: [] })
  if (!files.length) return only('failed', 'no shader file in mod/hooks/shade/')
  let contents
  try { contents = JSON.parse(text)?.contents } catch {}
  if (!Array.isArray(contents) || !contents.length) return only('failed', 'a report this check cannot read: see .ci/validate.json')
  const older = only('skipped', "validate's report on this build says nothing of shaders")
  const modules = under(contents, 'modules')
  if (!modules.length) return older
  if (!modules.every(Array.isArray) || !modules.flat().length) return only('failed', "validate did not read the mod's module: see .ci/validate.json")
  const lists = under(modules.flat(), 'shaders')
  if (!lists.length) return older
  if (!lists.every(Array.isArray)) return only('failed', 'validate could not list every shader: see .ci/validate.json')

  const entries = lists.flat().map(Object)
  const shaders = [
    ...files.map(file => [file, entries.filter(entry => entry.module === file)]).map(([file, named]) => lineOf(file, named, named.length ? [] : ["not in validate's report"])),
    ...entries.filter(entry => !files.includes(entry.module)).map(entry => lineOf(entry.module, [entry], ["in validate's report, with no file in mod/hooks/shade/"])),
  ]
  const failed = shaders.filter(shader => shader.status === 'failed').map(shader => shader.name)
  if (failed.length) return { status: 'failed', why: `by validate's own estimate, over a limit, refused, or not as listed: ${failed.join(', ')}`, shaders }
  return { status: 'passed', why: `${shaders.length} listed, each within the limits by validate's own estimate`, shaders }
}

// What each item that has the key holds there.
const under = (items, key) => items.map(Object).filter(item => Object.hasOwn(item, key)).map(item => item[key])

// One line of text: validate cleans no name or message, and a tab or a line end in one would break the stage's line.
const clean = text => String(text).replace(/[\s\p{Cc}]+/gu, ' ').trim()

// A shader's line. A file may stand under more than one module: each entry is judged, and the dearest gives the figures.
function lineOf(file, entries, faults) {
  const costs = entries.map(costOf)
  const all = [...faults, ...entries.flatMap((entry, i) => faultsOf(entry, costs[i]))]
  const [dearest] = costs.filter(Boolean).sort((a, b) => b.frame - a.frame)
  const figures = dearest ? [`an estimated ${dearest.frame.toFixed(2)} ms a frame on a weak graphics card, ${dearest.first.toFixed(2)} ms for the first, ${(dearest.memory / 1e6).toFixed(1)} MB of memory`] : []
  const path = clean(file) || 'no name'
  return {
    name: path.startsWith(FOLDER) ? path.slice(FOLDER.length).replace(/\.ts$/, '') : path,
    status: all.length ? 'failed' : 'passed',
    why: clean([...new Set(all), ...figures].join('; ')),
  }
}

// What a shader costs on a weak graphics card, its passes of every kind summed, or nothing where a figure is no number.
function costOf({ cost }) {
  const passes = Array.isArray(cost?.passes) ? cost.passes : []
  const weak = name => passes.map(pass => pass?.[name]?.weak)
  if (!passes.length || ![cost.sharpness?.weak, cost.bytes, ...weak('frameMs'), ...weak('startMs')].every(Number.isFinite)) return undefined
  const sum = name => weak(name).reduce((ms, more) => ms + more)
  return { sharpness: cost.sharpness.weak, frame: sum('frameMs'), first: sum('startMs'), memory: cost.bytes }
}

// Each thing wrong with one entry. A refused shader has no cost where validate refused it before it worked one out.
function faultsOf({ verdict, refusal }, cost) {
  const out = []
  if (verdict === 'refused') out.push(`refused by validate: ${refusal?.message ?? 'no reason given'}${refusal?.line == null ? '' : ` (line ${refusal.line})`}`)
  else if (verdict === 'fast') out.push('validate says it runs on fast graphics cards alone')
  else if (verdict !== 'any') out.push(`a verdict this check does not know: ${verdict}`)
  if (!cost) return verdict === 'refused' ? out : [...out, 'a cost in a shape this check does not know']
  if (cost.sharpness < SHARPNESS) out.push(`sharpness ${cost.sharpness.toFixed(2)} on a weak graphics card, under ${SHARPNESS.toFixed(2)}`)
  if (cost.frame >= MOST_MS) out.push(`not under ${MOST_MS} ms a frame`)
  if (cost.memory >= MOST_MEMORY) out.push(`not under ${MOST_MEMORY / 1e6} MB of memory`)
  return out
}
