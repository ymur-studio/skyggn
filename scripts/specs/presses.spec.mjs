// Two presses of the look fold at once: what stands behind the conversation must be what the fold's menu shows.
// The test kit runs a thread's presses one after another, so it cannot make two overlap. Here the mod's own
// `perform` and `restore` (hooks/ with their types taken out by Node itself, nothing else changed but the Backdrop
// hook taken out, whose JSX Node does not read and which these presses never reach) are driven against a fake engine whose theme set and clear
// can be held unanswered, so a second press runs while the first one's call is in flight. Whether the real engine
// ever runs two presses' handlers at once is not known: this holds the mod to the right end if it does, with the
// engine's answers in the order sent and reversed. The fake's `standing` is what the engine would have standing: the
// last set or clear in the order the mod sent them.
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as nodeModule from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mod', 'hooks')
const strip = nodeModule.stripTypeScriptTypes
const skip = typeof strip === 'function' ? false : `Node ${process.version} has no module.stripTypeScriptTypes (22.13 or later has it)`
const scratch = mkdtempSync(join(tmpdir(), 'skyggn-presses-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

// The Backdrop hook's part of backdrop.tsx, from its heading to the file's export line: all the JSX of the files a press
// reaches stands there. The load fails loudly if the heading or the export line is gone.
const HOOK_PART = /^\/\/ -{10} the Backdrop hook -{10}\n[\s\S]*?^(?=export \{)/m

// What `claude-code` gives these files: atoms held per fake engine, each read and write a turn of the event loop
// later, as the engine's are.
const STUB = `
const init = new Map()
export function atom(id, initial) { const a = { key: id.key, plugin: id.plugin }; init.set(a, initial); return a }
const stateOf = $ => ($.__state ??= new Map())
const turn = () => new Promise(r => setImmediate(r))
export async function read($, a) { await turn(); const s = stateOf($); return s.has(a.key) ? s.get(a.key) : init.get(a) }
export async function update($, a, fn) { await turn(); const s = stateOf($); s.set(a.key, fn(s.has(a.key) ? s.get(a.key) : init.get(a))) }
`

// hooks/ as plain modules in a folder of its own: one folder a case, so each case starts from a fresh load.
let built = 0
function loadHooks() {
  const out = join(scratch, String(built++))
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]))
  const warn = process.emitWarning
  process.emitWarning = () => {}
  try {
    for (const file of walk(HOOKS)) {
      const rel = relative(HOOKS, file)
      if (!/\.tsx?$/.test(rel)) continue
      let code = readFileSync(file, 'utf8')
      if (rel.endsWith('.tsx')) {
        if (rel !== 'backdrop.tsx') continue
        assert.match(code, HOOK_PART, 'backdrop.tsx has no part from the Backdrop hook\'s heading to its export line, which this spec takes out')
        code = code.replace(HOOK_PART, 'function backdropHooks() {}\n')
      }
      let js = strip(code, { mode: 'transform' })
      const depth = rel.split(sep).length - 1
      js = js.replace(/from 'claude-code'/g, `from '${depth ? '../'.repeat(depth) : './'}claude-code.stub.mjs'`)
      js = js.replace(/from '(\.{1,2}\/[^']+)'/g, (whole, spec) => {
        const base = resolve(dirname(file), spec)
        if (existsSync(base + '.ts') || existsSync(base + '.tsx')) return `from '${spec}.mjs'`
        if (existsSync(join(base, 'index.ts'))) return `from '${spec}/index.mjs'`
        if (existsSync(base + '.json')) return `from '${spec}.json' with { type: 'json' }`
        return whole
      })
      const dest = join(out, rel.replace(/\.tsx?$/, '.mjs'))
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, js)
    }
    for (const file of walk(HOOKS).filter(f => f.endsWith('.json'))) cpSync(file, join(out, relative(HOOKS, file)))
    writeFileSync(join(out, 'claude-code.stub.mjs'), STUB)
  } finally {
    process.emitWarning = warn
  }
  return out
}

const turns = async (n = 50) => {
  for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r))
}

// A thread: the mod loaded afresh, a fake engine, and the theme's calls held while `hold` is on.
async function thread() {
  const dir = loadHooks()
  const load = name => import(pathToFileURL(join(dir, name)).href)
  const { perform } = await load('acts.mjs')
  const { ideaShown, restore } = await load('backdrop.mjs')
  const { drawnLook } = await load('state.mjs')
  const { loadPicks } = await load('picks.mjs')
  const t = { calls: [], gates: [], hold: false, standing: null, store: new Map() }
  const held = label => (t.hold ? new Promise(go => t.gates.push({ label, go })) : Promise.resolve())
  const $ = {
    theme: {
      async set(a) {
        t.calls.push(`set ${a.backdrop.scene}`)
        t.standing = a.backdrop.scene
        await held('set')
        return { isDrawn: false }
      },
      async clear() {
        t.calls.push('clear')
        t.standing = null
        await held('clear')
        return { isDrawn: false }
      },
    },
    store: { get: async k => (t.store.has(k) ? structuredClone(t.store.get(k)) : undefined), set: async (k, v) => void t.store.set(k, structuredClone(v)) },
    session: { id: async () => 'T1' },
    ui: { invalidate() {} },
    // A bound on the clock that never runs out here: every store call answers at once.
    clock: { now: async () => 1_000_000, every: () => ({ cancel() {} }) },
  }
  t.press = act => perform($, act)
  t.restore = () => restore($)
  t.loadPicks = () => loadPicks($)
  t.look = () => drawnLook($)
  t.menu = async () => ideaShown((await drawnLook($)).backdrop)
  // Lets every held answer go, oldest first or newest first, until the presses are done.
  t.drain = async (presses, newestFirst) => {
    let done = false
    const all = Promise.all(presses).then(() => (done = true))
    for (let i = 0; i < 200 && !done; i++) {
      await turns(5)
      if (t.gates.length) (newestFirst ? t.gates.pop() : t.gates.shift()).go()
    }
    await all
    await turns()
  }
  // The second press made while the first one's call is held.
  t.overlap = async (first, second, newestFirst) => {
    t.hold = true
    const a = first()
    await turns()
    assert.equal(t.gates.length, 1, `the first press's call is not held: calls ${t.calls.join(', ')}`)
    const b = second()
    await t.drain([a, b], newestFirst)
    t.hold = false
  }
  t.end = async () => `standing ${t.standing ?? 'nothing'}; menu ${await t.menu()}`
  return t
}

for (const [order, newestFirst] of [['in the order sent', false], ['reversed', true]]) {
  test(`a palette press at palette while off's clear is in flight leaves nothing standing, the menu at off (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.press({ do: 'colors', value: 'palette' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'off' }), () => t.press({ do: 'palette', value: 'ember' }), newestFirst)
    assert.equal(await t.end(), 'standing nothing; menu off', `calls ${t.calls.join(', ')}`)
    assert.equal((await t.look()).palette, 'ember')
  })

  test(`a colors press while off's clear is in flight leaves nothing standing, the menu at off (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'off' }), () => t.press({ do: 'colors', value: 'palette' }), newestFirst)
    assert.equal(await t.end(), 'standing nothing; menu off', `calls ${t.calls.join(', ')}`)
    assert.equal((await t.look()).colors, 'palette')
  })

  test(`a palette press at palette while a pick of another idea is in flight leaves that idea standing, in the menu (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.press({ do: 'colors', value: 'palette' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'rivers' }), () => t.press({ do: 'palette', value: 'ember' }), newestFirst)
    assert.equal(await t.end(), 'standing rivers; menu rivers', `calls ${t.calls.join(', ')}`)
    assert.equal((await t.look()).palette, 'ember')
  })

  test(`an off press while a set again is in flight leaves nothing standing, the menu at off, and the next off clears nothing (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'plumb' })
    await t.overlap(() => t.press({ do: 'colors', value: 'palette' }), () => t.press({ do: 'backdrop', scene: 'off' }), newestFirst)
    assert.equal(await t.end(), 'standing nothing; menu off', `calls ${t.calls.join(', ')}`)
    await t.press({ do: 'backdrop', scene: 'off' })
    assert.deepEqual(t.calls, ['set plumb', 'set plumb', 'clear'])
  })

  test(`two palette presses at palette draw and keep the last palette (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.press({ do: 'colors', value: 'palette' })
    await t.overlap(() => t.press({ do: 'palette', value: 'ember' }), () => t.press({ do: 'palette', value: 'lit' }), newestFirst)
    assert.equal(await t.end(), 'standing aurora; menu aurora')
    assert.equal((await t.look()).palette, 'lit')
    assert.match(JSON.stringify(t.store.get('look-picks-1')), /"palette":"lit"/)
  })

  test(`a colors press before the start's put-back answered sets nothing more, and the put-back stands (answers ${order})`, { skip }, async () => {
    const t = await thread()
    t.store.set('look-picks-1', [['T1', { backdrop: 'eitr', palette: 'lit' }]])
    await t.loadPicks()
    await t.overlap(() => t.restore(), () => t.press({ do: 'colors', value: 'palette' }), newestFirst)
    assert.equal(await t.end(), 'standing eitr; menu eitr')
    assert.deepEqual(t.calls, ['set eitr'])
  })

  test(`a colors press while a pick of another idea is in flight leaves that idea standing, in the menu (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'rivers' }), () => t.press({ do: 'colors', value: 'palette' }), newestFirst)
    assert.equal(await t.end(), 'standing rivers; menu rivers', `calls ${t.calls.join(', ')}`)
    assert.equal((await t.look()).colors, 'palette')
  })

  test(`an off press while a palette press's set again is in flight leaves nothing standing, the menu at off (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'plumb' })
    await t.press({ do: 'colors', value: 'palette' })
    await t.overlap(() => t.press({ do: 'palette', value: 'ember' }), () => t.press({ do: 'backdrop', scene: 'off' }), newestFirst)
    assert.equal(await t.end(), 'standing nothing; menu off', `calls ${t.calls.join(', ')}`)
  })
}

// Presence: with no press in flight, the same presses set the standing idea again, and off clears it.
test('one press at a time: a colors press and a palette press at palette set the idea again, and off clears it', { skip }, async () => {
  const t = await thread()
  await t.press({ do: 'backdrop', scene: 'aurora' })
  await t.press({ do: 'colors', value: 'palette' })
  await t.press({ do: 'palette', value: 'ember' })
  assert.equal(await t.end(), 'standing aurora; menu aurora')
  await t.press({ do: 'backdrop', scene: 'off' })
  assert.equal(await t.end(), 'standing nothing; menu off')
  assert.deepEqual(t.calls, ['set aurora', 'set aurora', 'set aurora', 'clear'])
})

// A dot pressed while a pick of another idea is in flight: the picked idea stands, in the menu, in the hues pressed.
for (const [order, newestFirst] of [['in the order sent', false], ['reversed', true]]) {
  test(`a dot press at custom while a pick of another idea is in flight leaves that idea standing, in the menu (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.press({ do: 'colors', value: 'custom' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'eitr' }), () => t.press({ do: 'hue', key: 'context', value: 'sky' }), newestFirst)
    assert.equal(await t.end(), 'standing eitr; menu eitr', `calls ${t.calls.join(', ')}`)
    assert.equal((await t.look()).context, 'sky')
  })
}

// One at a time: a dot press sets the idea again only when it moved a hue the drawing is in.
test('one press at a time: a dot of the backdrop at custom, or of the pane\'s accent or usage while the backdrop is as pane and the pane custom, sets the idea again; any other dot sets nothing, and so does the dot a row has already', { skip }, async () => {
  const t = await thread()
  await t.press({ do: 'backdrop', scene: 'plumb' })
  await t.press({ do: 'colors', value: 'custom' })
  await t.press({ do: 'hue', key: 'week', value: 'rose' })
  assert.deepEqual(t.calls, ['set plumb', 'set plumb', 'set plumb'])
  // The same dot again: the week has rose already, so nothing moved.
  await t.press({ do: 'hue', key: 'week', value: 'rose' })
  assert.deepEqual(t.calls.length, 3)
  // The pane's dots, while the backdrop is custom: not in its drawing.
  await t.press({ do: 'palette', value: 'custom' })
  await t.press({ do: 'hue', key: 'paneAccent', value: 'lime' })
  assert.deepEqual(t.calls.length, 3)
  // As pane with the pane custom: the accent and the usage are, the workflow is not.
  await t.press({ do: 'colors', value: 'palette' })
  await t.press({ do: 'hue', key: 'paneUsage', value: 'indigo' })
  await t.press({ do: 'hue', key: 'paneWorkflow', value: 'mint' })
  await t.press({ do: 'band-colors', value: 'custom' })
  await t.press({ do: 'hue', key: 'bandAccent', value: 'rose' })
  assert.deepEqual(t.calls, ['set plumb', 'set plumb', 'set plumb', 'set plumb', 'set plumb'])
  assert.equal(await t.end(), 'standing plumb; menu plumb')
})

// An extra label pressed while a pick of another idea is in flight: the picked idea stands and the word is ticked; the
// press itself calls no theme.
for (const [order, newestFirst] of [['in the order sent', false], ['reversed', true]]) {
  test(`an extra label press while a pick of another idea is in flight keeps both, and calls no theme (answers ${order})`, { skip }, async () => {
    const t = await thread()
    await t.press({ do: 'backdrop', scene: 'aurora' })
    await t.overlap(() => t.press({ do: 'backdrop', scene: 'plumb' }), () => t.press({ do: 'extra', word: 'tokens' }), newestFirst)
    assert.equal(await t.end(), 'standing plumb; menu plumb', `calls ${t.calls.join(', ')}`)
    assert.deepEqual(t.calls, ['set aurora', 'set plumb'])
    assert.deepEqual((await t.look()).extras, ['reset', 'tokens'])
    // Two presses one after the other turn two words; a word pressed twice is as it was.
    await t.press({ do: 'extra', word: 'compact' })
    await t.press({ do: 'extra', word: 'reset' })
    await t.press({ do: 'extra', word: 'five' })
    await t.press({ do: 'extra', word: 'five' })
    assert.deepEqual((await t.look()).extras, ['tokens', 'compact'])
    assert.match(JSON.stringify(t.store.get('look-picks-1')), /"extras":\["tokens","compact"\]/)
    assert.deepEqual(t.calls, ['set aurora', 'set plumb'])
  })
}

// The rows that write the default for new threads, in plain node too: a start reads the default, and make default,
// the open button and forget default each write it, with no call to the theme.
test('a start reads the default for new threads, and make default, the open button and forget default write it, calling no theme', { skip }, async () => {
  const t = await thread()
  t.store.set('look-default-1', { palette: 'ember', later: 1, band: true })
  await t.loadPicks()
  assert.deepEqual([(await t.look()).palette, (await t.look()).band], ['ember', true])
  // make default saves the band as this thread draws it, over the record's.
  await t.press({ do: 'switch', what: 'band', on: false })
  await t.press({ do: 'make-default', keys: ['band', 'palette'] })
  assert.deepEqual(t.store.get('look-default-1'), { palette: 'ember', later: 1, band: false })
  await t.press({ do: 'open-button', on: false })
  assert.deepEqual(t.store.get('look-default-1'), { palette: 'ember', later: 1, band: false, openButton: false })
  await t.press({ do: 'forget-default' })
  assert.deepEqual(t.store.get('look-default-1'), { openButton: false })
  // This thread keeps the look it had, as its own picks; the open button keeps its state.
  const drawn = await t.look()
  assert.deepEqual([drawn.band, drawn.palette, drawn.openButton], [false, 'ember', false])
  assert.deepEqual(t.calls, [])
})
