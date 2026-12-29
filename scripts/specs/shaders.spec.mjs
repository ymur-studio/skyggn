// How CI's stage `shaders` judges what `claude plugin validate --json` reports of the mod's shaders, on made-up reports.
// Nothing here runs validate or plays a shader.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { MOST_MEMORY, MOST_MS, SHARPNESS, judgeShaders, shaderFiles } from '../lib/shaders.mjs'

const FILE = 'hooks/shade/fjord.ts'
const pass = (kind, weak, first = weak) => ({ kind, name: kind, line: 1, frameMs: { weak, fast: weak / 4 }, startMs: { weak: first, fast: first / 4 } })
const PASSES = [pass('buffer', 0.25, 1), pass('table', 0.5), pass('picture', 1), pass('shapes', 2)]
const shader = (cost = {}, more = {}) => ({ module: FILE, verdict: 'any', refusal: null, cost: { sharpness: { weak: SHARPNESS, fast: 2 }, passes: PASSES, bytes: 50_000_000, ...cost }, ...more })
const report = (...shaders) => JSON.stringify({ contents: [{ file: 'hooks.json', modules: [{ module: './register.tsx', shaders: shaders.slice(0, 1) }, { module: './more.tsx', shaders: shaders.slice(1) }] }] })
const judged = (...shaders) => judgeShaders(report(...shaders), [FILE])
// The one shader's line, which must fail for what `why` says, and the stage with it, naming the shader.
function fails(why, ...shaders) {
  const stage = judged(...shaders)
  assert.equal(stage.status, 'failed')
  assert.match(stage.why, /fjord/)
  assert.deepEqual(stage.shaders.map(({ name, status }) => ({ name, status })), [{ name: 'fjord', status: 'failed' }])
  assert.match(stage.shaders[0].why, why)
}

test('a good report passes, and its shader\'s line holds the three figures, summed over passes of every kind', () => {
  const stage = judged(shader())
  assert.equal(stage.status, 'passed')
  assert.equal(stage.shaders[0].status, 'passed')
  assert.match(stage.shaders[0].why, /3\.75 ms a frame.*4\.50 ms for the first.*50\.0 MB/)
})

test('a shader is held to the time of its passes together, to its memory, and to full sharpness on a weak card', () => {
  const costly = ms => shader({ passes: [pass('buffer', MOST_MS / 2), pass('shapes', ms - MOST_MS / 2)] })
  fails(/^not under [^;]*ms a frame; an estimated [^;]*$/, costly(MOST_MS))
  assert.equal(judged(costly(MOST_MS - 0.001)).status, 'passed')
  fails(/^not under [^;]*MB of memory; an estimated [^;]*$/, shader({ bytes: MOST_MEMORY }))
  assert.equal(judged(shader({ bytes: MOST_MEMORY - 1 })).status, 'passed')
  fails(/sharpness/, shader({ sharpness: { weak: SHARPNESS - 0.01, fast: SHARPNESS } }))
})

test('a refused shader fails with its line and message in one line of text; so does one for fast cards alone, or of a verdict nobody knows', () => {
  // a report that validate itself failed on is whole, with the entry as it writes one
  const broken = { module: 'hooks/shade/rivers.ts', verdict: 'refused', refusal: { line: 148, message: 'this has no value here' }, cost: null }
  const failed = judgeShaders(JSON.stringify({ success: false, ...JSON.parse(report(broken)) }), [broken.module])
  assert.deepEqual([failed.status, failed.shaders], ['failed', [{ name: 'rivers', status: 'failed', why: 'refused by validate: this has no value here (line 148)' }]])
  // a message that would break the stage's line
  fails(/^refused by validate: a loop with no end$/, shader({}, { verdict: 'refused', refusal: { line: null, message: 'a loop\twith\nno end' }, cost: null }))
  fails(/fast graphics cards alone/, shader({}, { verdict: 'fast' }))
  fails(/does not know: some/, shader({}, { verdict: 'some' }))
})

test('a file the report does not name fails, and an entry with no file; one named twice is one line, the dearest', () => {
  fails(/not in validate's report/)
  const other = 'hooks/shade/dale.ts'
  const missing = judgeShaders(report(shader()), [other, FILE])
  assert.deepEqual([missing.status, ...missing.shaders.map(s => `${s.name} ${s.status}`)], ['failed', 'dale failed', 'fjord passed'])
  const extra = judged(shader(), shader({}, { module: 'hooks/else/\tdale.ts' }), shader({}, { module: '' }))
  assert.deepEqual([extra.status, ...extra.shaders.map(s => `${s.name} ${s.status}`)], ['failed', 'fjord passed', 'hooks/else/ dale.ts failed', 'no name failed'])
  fails(/not under.*9\.00 ms for the first/, shader(), shader({ passes: [pass('shapes', MOST_MS, 9)] }))
})

test('a report from an older build is skipped, never passed; one that cannot be read whole is neither', () => {
  const stage = contents => judgeShaders(JSON.stringify({ contents }), [FILE])
  for (const contents of [[{ file: 'hooks.json' }], [{ modules: [{ module: './register.tsx' }] }]]) assert.deepEqual([stage(contents).status, stage(contents).shaders], ['skipped', []])
  for (const contents of [[], [{ modules: null }], [{ modules: [] }], [{ modules: [{ shaders: null }] }], [{ modules: [{ shaders: {} }] }], [{ modules: [{ shaders: [shader()] }] }, { modules: null }]]) assert.equal(stage(contents).status, 'failed', JSON.stringify(contents))
  for (const text of ['{}', 'null', 'plain text', '']) assert.equal(judgeShaders(text, [FILE]).status, 'failed', text)
  assert.equal(judgeShaders(report(), []).status, 'failed', 'no file in the folder')
  for (const cost of [{ bytes: '5' }, { bytes: undefined }, { passes: [] }, { passes: [{ ...pass('shapes', 1), startMs: { weak: null } }] }, { sharpness: {} }]) fails(/shape this check does not know/, shader(cost))
})

test('the files are the .ts files of the folder but its index, and the script prints the stage, then a line for each', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-shaders-'))
  try {
    for (const name of ['index.ts', 'fjord.ts', 'dale.ts', '.DS_Store', 'notes.md']) writeFileSync(join(dir, name), '')
    assert.deepEqual(shaderFiles(dir), ['hooks/shade/dale.ts', FILE])
    const said = path => spawnSync(process.execPath, [fileURLToPath(new URL('../validate-shaders.mjs', import.meta.url)), path], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(line => line.split('\t'))
    const files = shaderFiles(fileURLToPath(new URL('../../mod/hooks/shade/', import.meta.url)))
    writeFileSync(join(dir, 'validate.json'), report(...files.map(module => shader({}, { module }))))
    const [stage, ...lines] = said(join(dir, 'validate.json'))
    assert.deepEqual([stage[0], stage.length], ['passed', 2])
    assert.deepEqual(lines.map(([name, status, ...why]) => [name, status, why.length]), files.map(file => [file.slice('hooks/shade/'.length, -'.ts'.length), 'passed', 1]))
    assert.equal(said(join(dir, 'none.json'))[0][0], 'failed')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
