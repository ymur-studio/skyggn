// The backdrop's layers (mod/hooks/shade) held to the drawings they play over. A shader can import none of the mod's
// files, so it holds copies of the drawing's numbers, and nothing else says when a copy and the drawing part.
//
// The files under look/ and shade/ are loaded into plain Node with their types taken out. A shader is loaded beside a
// stand-in for `claude-code/shader`: true arithmetic on plain numbers, the ranges it declares kept, and nothing drawn. So
// its copied functions run here, and are held to what the drawing's own file works out and to the points it writes. A
// constant that a file keeps to itself is read by its name, through an export added to the copy that is loaded.
//
// Some rules are read in the source, since no value shows them: a shader's import lines (one line each under a
// ts-ignore, for the types of Claude Code 2.1.318), the path each layer is drawn by (the engine reads it in the source),
// a block that several shaders share, and a width limit, or a longer number of the marked block of copied numbers, written
// outside that block; and of frost's layer at the pointer the order its parts are laid in, and the lines that say in which
// window it moves, where its ice ends and what is told. And two of a drawing's, which stand inside its `draw`: the fades of aurora's two curtains, and how
// near the top and the foot the ends of plumb's unlabeled lines may come.
//
// A guest's shader plays over the drawings of several ideas. The figures' is held to what those hold alike: the two small
// squares a drawing without labels carries, and how a label writes a percent. A small layer, a guest a person picks, copies
// nothing of a drawing: its file is held to the blocks it shares with the others, by their names. An idea's second layer
// that brings the figures (`thaw`, over frost, and `gather`, over fimbul) is held to both: to what its idea's own layer is,
// and to what the figures are.
//
// The rules of the list are asked on a second copy of it that holds made-up guests besides its own.
//
// Of two steps in time, plumb's plucked thread and eitr's water, the file's own lines are worked out, for a slow frame and
// for frames of several lengths.
//
// What this does not hold: no shader is played or compiled here, so nothing is said of how a layer looks or moves. Nor
// three numbers of eitr's block that name places in the drawn pool by eye: how far under its surface the context's figure
// lies (the last of `FIGURE_AT`), and how far under its rim and its surface the inks are read (`RIM_UNDER`, `DEEP_UNDER`).
// Nor two things of eitr's shader that no value of the drawing names: which beads may let a drop fall, and how the pool's
// rim is laid about the window's middle.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as nodeModule from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { codeOf } from '../lib/code.mjs'
import { casesOf, importsOf } from '../lib/look.mjs'

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'mod', 'hooks')
const strip = nodeModule.stripTypeScriptTypes
const skip = typeof strip === 'function' ? false : `Node ${process.version} has no module.stripTypeScriptTypes (22.13 or later has it)`
const scratch = mkdtempSync(join(tmpdir(), 'skyggn-shade-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

const FROM_SHADER = 'claude-code/shader'
const sources = Object.fromEntries(readdirSync(join(HOOKS, 'shade')).filter(file => file.endsWith('.ts')).map(file => [file.slice(0, -3), readFileSync(join(HOOKS, 'shade', file), 'utf8')]))
const { index: listSource, ...shaders } = sources

// What the loaded copy of a file exports besides its own: the constants that are held here by their names. One that is
// gone from its file fails the load, which names it.
const NAMED = {
  'look/place.ts': 'LEFT, RIGHT, LEFT_GAP, PAST_BLOCK, TOP_EDGE, UNIT, ABOVE, HEIGHT, GAP_MIDDLE, GAP_HALF, BAND_TOP, BAND_FOOT, FIGURES_FROM, SWATCH_WIDE, SWATCH_TALL',
  'look/rivers.ts': 'SHAPE, TALL, bend, coldY, amberY, taper, ts, fine',
  'look/aurora.ts': 'hemOf, crestOf',
  'look/open.ts': 'LEFT_GAP, CORNER_LEFT, CORNER_RIGHT, PAST_BOX, FOOT_Y, BOB, TORCH',
  'look/eitr.ts': 'BASE, MEET, reach, DRIPS, WEEK_AT, CONTEXT_AT, AUTO',
  'look/frost.ts': '', // nothing more than its own: its levels
  'look/fimbul.ts': 'BASE, SPAN, RIDGE, PILLARS',
  'look/blek.ts': 'DEEP',
  'shade/rivers.ts': 'bend, taper, courseOf, poolAt, POOL, waterOf, LANE, GAP_FROM, GAP_TO, RIGHT_FROM, GAP_BARE, TOP_REACH, SPLIT_REACH, FOOT_GAP, FOOT_RISE, SHAPE, TALL, TALL_FROM, TALL_CONTEXT, TALL_WEEK, TALL_HALF, FIVE_ACROSS, FIVE_DOWN',
  'shade/aurora.ts': 'TAU, hemBaseOf, crestBaseOf, hemAt, crestAt, hemFade, crestFade, LEFT_FROM, LEFT_TO, RIGHT_FROM, RIGHT_TO, PAST_DX, PAST_WIDTH, PAST_BELOW, GAP_FROM, GAP_TO, GAP_BELOW, TOP_EDGE, GAP_MIDDLE, GAP_HALF, UNIT, DEEP_TOP, DEEP_SPLIT, OVER_GAP, UNDER_GAP, boxAt, labelAt, oneDigit, markAt, markDeep',
  'shade/plumb.ts': 'LINES, MARKS, DOWN_FROM, UP_FROM, SPAN, THREAD_LEAST, THREAD_MOST, POLE_LEAST, POLE_MOST, THIRD_THREAD, THIRD_POLE, FIRST_THREAD_AT, FIRST_POLE_AT, BOB_HALF, FLAME_TIP, TOP_END, FOOT_GAP, FOOT_TALL, FOOT_Y, HANGS_OVER, endAt, reachOf, crossesTop, crossesFoot, carriesMark',
  'shade/eitr.ts': 'DRIPS, BEADS, ALL_DRIPS, TAGGED, BASE, MEET, reach, DRIP_BOX, POOL_BOX, beadOf, waveAt, NOTCH, TOP_FOOT, TOP_SIDES, TOP_GAP, BEAD_ROW, CLEAR_AT, RIM_UNDER, DEEP_UNDER, GROUND_AT, FIGURE_AT',
  'shade/frost.ts': 'LOW, RISE, TILT, END, iceAt, fireAt, spread, FIRST_CORNER, liftOf, stretchOf, CORNERS, RIME_DEEP, CLEAR_ICE, CLEAR_NEAR, CLEAR_FAR, CLEAR_STEP, CLEAR_FIRE, LEFT_FULL, LEFT_GONE, MIDDLE_GONE, MIDDLE_FULL, TOP_LEFT_FULL, TOP_LEFT_GONE, TOP_RIGHT_GONE, TOP_RIGHT_FULL, FOOT_GAP, FOOT_RISE, TOP_FULL, TOP_GONE',
  'shade/fimbul.ts': 'BASE, SPAN, reach, RIDGE, drift, PILLARS, halfOf, unitOf, acrossOf',
  'shade/gather.ts': 'BASE, SPAN, reach, RIDGE, drift, PILLARS, halfOf, unitOf, acrossOf, steppedOf, WIDE_FROM, SWATCH_ACROSS, SWATCH_DOWN, LEAST, OFF_EDGE, ROOM, unitIn, unitBeside, hasRoom, writtenOf, signsOf, signAt',
  'shade/blek.ts': 'deepOf',
  'shade/figures.ts': 'WIDE_FROM, SWATCH_ACROSS, SWATCH_DOWN, POOL_WIDE, LEAST, OFF_EDGE, ROOM, unitIn, unitBeside, hasRoom, writtenOf, signsOf, signAt',
  'shade/thaw.ts': 'LOW, RISE, TILT, END, iceAt, fireAt, spread, FIRST_CORNER, liftOf, stretchOf, CORNERS, RIME_DEEP, CLEAR_ICE, CLEAR_FIRE, WIDE_FROM, SWATCH_ACROSS, SWATCH_DOWN, LIFE, LEAST, OFF_EDGE, ROOM, unitIn, unitBeside, hasRoom, writtenOf, signsOf, signAt',
}

// The stand-in one shader takes its names from, the names being those it imports. A name it does not know, and what the
// shader is told, answer while the file loads and does no sums with them. Once `end` is called they throw their name, so
// that a copied function which asks one fails here and never goes on with an answer that is none.
const standIn = names => `
export const declared = []
let isLoaded = false
export const end = () => { isLoaded = true }
const unknown = name => {
  const answer = () => {
    if (isLoaded) throw new Error('the stand-in for ${FROM_SHADER} has no answer for ' + name)
    return unknown(name)
  }
  return new Proxy(() => {}, { get: answer, apply: answer })
}
export const { ${names} } = (() => {
  const { sin, cos, floor, PI, min, max, abs, sign, sqrt, exp } = Math
  const clamp = (x, low, high) => min(high, max(low, x))
  const known = {
    sin, cos, floor, PI, min, max, abs, sign, sqrt, exp, clamp,
    fract: x => x - floor(x),
    mod: (a, b) => a - b * floor(a / b),
    step: (edge, x) => (x < edge ? 0 : 1),
    mix: (a, b, t) => a + (b - a) * t,
    smoothstep: (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) },
    table: rows => ({ rows, at: i => { const [x, y, z, w] = rows[i]; return { x, y, z, w } } }),
    values: ranges => (declared.push(ranges), unknown('values')),
  }
  return new Proxy(known, { get: (all, name) => all[name] ?? unknown(name) })
})()
`

// look/ and shade/ as plain modules in a scratch folder, and the ones the tests ask: the shaders (`layers`) and the
// drawings named above (`drawings`) by their files' names; the list, and a second copy of it (`made`) with the made-up
// guests in it, whose names are `guests`.
async function loaded() {
  const warn = process.emitWarning
  process.emitWarning = () => {}
  try {
    for (const dir of ['look', 'shade']) {
      mkdirSync(join(scratch, dir))
      for (const file of readdirSync(join(HOOKS, dir)).filter(name => name.endsWith('.ts'))) {
        const path = `${dir}/${file}`
        const code = readFileSync(join(HOOKS, path), 'utf8')
        const js = strip(code).replace(/from '([^']+)'/g, (whole, named) => {
          if (named === FROM_SHADER) return `from './${file}.stand-in.mjs'`
          return existsSync(`${resolve(HOOKS, dir, named)}.ts`) ? `from '${named}.mjs'` : `from '${named}/index.mjs'`
        })
        const names = new RegExp(`^import \\{([^}]*)\\} from '${FROM_SHADER}'`, 'm').exec(strip(code))?.[1]
        if (names) writeFileSync(join(scratch, dir, `${file}.stand-in.mjs`), standIn(names))
        writeFileSync(join(scratch, path.replace(/\.ts$/, '.mjs')), `${js}\n${NAMED[path] ? `export { ${NAMED[path]} }\n` : ''}`)
      }
    }
    const load = path => import(pathToFileURL(join(scratch, path)).href)
    const declared = {}
    const layers = {}
    for (const name of Object.keys(shaders)) {
      layers[name] = await load(`shade/${name}.mjs`)
      const { declared: ranges, end } = await load(`shade/${name}.ts.stand-in.mjs`)
      end()
      declared[name] = ranges
    }
    const { place, ...drawings } = Object.fromEntries(await Promise.all(Object.keys(NAMED).filter(path => path.startsWith('look/')).map(async path => [path.slice(5, -3), await load(path.replace(/\.ts$/, '.mjs'))])))

    const look = await load('look/index.mjs')
    // The question mark makes it another instance of the same file, so what is put into it is not in the tree's own list.
    const made = await import(`${pathToFileURL(join(scratch, 'shade/index.mjs')).href}?made`)
    // Guests that no file draws, for the rules of the list. They stand first, where a look for an idea's own would meet them.
    const GUESTS = {
      picked: { over: [...look.IDEAS, 'moss'], on: 'pick', told: ['busy', 'ask'], idle: 0.3 },
      calm: { over: look.IDEAS, on: 'pick', told: ['busy', 'ask'] },
      silent: { over: look.IDEAS, on: 'pick', told: [] },
      hand: { over: look.IDEAS.slice(1), on: 'pointer', told: ['ctxOn', 'weekOn', 'ask'] },
    }
    const owned = { ...made.SHADES }
    for (const name of Object.keys(owned)) delete made.SHADES[name]
    Object.assign(made.SHADES, GUESTS, owned)

    return { list: await load('shade/index.mjs'), made, guests: Object.keys(GUESTS), layers, drawings, look, kit: await load('look/kit.mjs'), place, declared }
  } finally {
    process.emitWarning = warn
  }
}
const { list, made, guests, layers, drawings, look, kit, place, declared } = skip ? { drawings: {} } : await loaded()
const { rivers, aurora, open: plumb, eitr, fimbul, blek } = drawings
// Whether an entry of the list is an idea's own layer, and no guest.
const isOwn = entry => (entry.on ?? 'own') === 'own'

const WEEK = { kind: 'seven_day', used: 50 }
const dataAt = (context, week, more = {}) => ({ context, parts: [], windows: [{ ...WEEK, used: week }], agents: [], workflows: 0, history: [], ...more })
const near = (mine, drawn, within, what) => assert.ok(Math.abs(mine - drawn) <= within, `${what}: ${mine} in the shader, ${drawn} in the drawing`)

// ---------- the list, the files and the paths ----------

test('each layer of the list has a file, each file is a layer, and the Backdrop hook draws each once by its own path', { skip }, () => {
  const names = Object.keys(list.SHADES).sort()
  assert.deepEqual(Object.keys(shaders).sort(), names, 'the files of shade/ and the names of SHADES')
  const hook = codeOf(readFileSync(join(HOOKS, 'backdrop.tsx'), 'utf8'))
  const drawn = [...hook.matchAll(/case '([^']+)':\s*return <Shader module="([^"]+)"/g)].map(found => found.slice(1)).sort()
  assert.deepEqual(drawn, names.map(name => [name, `./shade/${name}.ts`]))
  assert.equal(hook.match(/<Shader\b/g).length, names.length, 'an element a layer, and no other')
})

test('each idea\'s own layer starts at a dial a person can pick, keeps moving by half at most, and plays over ideas there are, the only one over each', { skip }, () => {
  for (const [name, { over, start, idle }] of Object.entries(list.SHADES).filter(([, entry]) => isOwn(entry))) {
    assert.ok(typeof start === 'number' && list.LIVES.includes(start), `${name} starts at ${start}`)
    assert.ok(idle > 0 && idle <= 0.5, `${name} keeps moving at ${idle}`)
    assert.ok(over.length > 0 && over.every(look.isIdea), `${name} plays over ${over}`)
    for (const idea of over) assert.equal(list.layerFor(idea, 'own'), name, `the layer drawn over ${idea}`)
  }
})

test('an idea that no layer of the list plays over has none, at either pick', { skip }, () => {
  assert.equal(list.hasLayer('moss'), false)
  for (const pick of list.LAYER_PICKS) assert.equal(list.layerFor('moss', pick), undefined, pick)
})

test('a guest plays where it is named and may play, and is never an idea\'s own', { skip }, () => {
  for (const idea of look.IDEAS) {
    const its = list.layerFor(idea, 'own')
    assert.deepEqual([made.hasLayer(idea), made.layerFor(idea, 'own'), made.layerFor(idea, 'off')], [list.hasLayer(idea), its, undefined], idea)
    for (const name of guests) assert.equal(made.layerFor(idea, name), made.SHADES[name].over.includes(idea) ? name : its, `${name} picked over ${idea}`)
  }
  // `picked` alone may play over an idea that has no layer of its own.
  assert.deepEqual([made.hasLayer('moss'), made.layerFor('moss', 'own'), made.layerFor('moss', 'picked'), made.layerFor('moss', 'calm')], [false, undefined, 'picked', undefined])
  // The list is read when it is asked: an own layer put in late is found. It has no levels, so it is taken out again.
  made.SHADES.late = { over: ['lichen'], on: 'own', start: 2, idle: 0.1 }
  try {
    assert.deepEqual([made.hasLayer('lichen'), made.layerFor('lichen', 'own')], [true, 'late'])
  } finally {
    delete made.SHADES.late
  }
})

// What is wrong with an entry of the list. The first four its type lets through. The others are of a second layer, one idea's
// alone, which may be told that idea's shares: the type holds them where the list is type checked, and these where it is read.
const SECOND_ALONE = ['context', 'week', 'ctxTold', 'weekTold', 'gathered']
const entryFaults = (name, { over, on = 'own', told = [], start, idle }) => {
  const hears = told.some(each => SECOND_ALONE.includes(each))
  return [
    [['own', 'off'].includes(name), 'has the name of a pick'],
    [idle !== undefined && !(idle > 0 && idle <= 0.5), `keeps moving at ${idle}`],
    [over.length === 0, 'plays over nothing'],
    [new Set(told).size !== told.length || told.length > 8, `is told ${told}`],
    [hears && over.length !== 1, 'is told a share'],
    [hears && told[0] !== 'busy', 'is told a share, and not first how much is at work'],
    [hears && on === 'pick' && (start === undefined || idle === undefined), 'plays at a pick and has no start or no idle'],
    [on === 'pointer' && start !== undefined, 'plays at the pointer and has a start'],
    [hears && on === 'pointer' && idle !== undefined, 'plays at the pointer and has an idle'],
  ].flatMap(([isWrong, words]) => (isWrong ? [words] : []))
}

test('an entry of the list says what its kind may say', { skip }, () => {
  for (const [name, entry] of Object.entries(list.SHADES)) assert.deepEqual(entryFaults(name, entry), [], name)
  const nine = Array.from({ length: 9 }, (_, i) => `n${i}`)
  assert.deepEqual(entryFaults('off', { over: [], told: ['busy', 'busy'], idle: 0.6 }), ['has the name of a pick', 'keeps moving at 0.6', 'plays over nothing', 'is told busy,busy'])
  assert.deepEqual(entryFaults('made', { over: ['rivers'], told: nine }), [`is told ${nine}`])
  // A second layer: at the pointer and at a pick as it may stand, and each way it may not.
  const second = { over: ['frost'], on: 'pointer', told: ['busy', 'context', 'ctxTold'] }
  assert.deepEqual([entryFaults('made', second), entryFaults('made', { ...second, on: 'pick', start: 2, idle: 0.1 })], [[], []])
  for (const [change, fault] of [
    [{ over: ['frost', 'fimbul'] }, 'is told a share'],
    [{ told: ['ctxTold', 'busy'] }, 'is told a share, and not first how much is at work'],
    [{ on: 'pick', idle: 0.1 }, 'plays at a pick and has no start or no idle'],
    [{ on: 'pick', start: 2 }, 'plays at a pick and has no start or no idle'],
    [{ start: 2 }, 'plays at the pointer and has a start'],
    [{ idle: 0.1 }, 'plays at the pointer and has an idle'],
  ]) assert.deepEqual(entryFaults('made', { ...second, ...change }), [fault])
  // What has gathered in the thread is a second layer's alone too: one at a pick, and each way it may not stand.
  const picked = { over: ['fimbul'], on: 'pick', told: ['busy', 'dwell', 'gathered'], start: 1, idle: 0.1 }
  assert.deepEqual(entryFaults('made', picked), [])
  for (const [change, fault] of [
    [{ over: ['fimbul', 'frost'] }, 'is told a share'],
    [{ start: undefined }, 'plays at a pick and has no start or no idle'],
    [{ idle: undefined }, 'plays at a pick and has no start or no idle'],
    [{ told: ['gathered', 'busy'] }, 'is told a share, and not first how much is at work'],
    [{ told: ['busy', 'gathered', ...nine.slice(2)] }, `is told busy,gathered,${nine.slice(2)}`],
  ]) assert.deepEqual(entryFaults('made', { ...picked, ...change }), [fault])
  // No row of the table is one that no layer is told.
  const heard = new Set(Object.values(list.SHADES).flatMap(({ told }) => told ?? Object.keys(RANGES)))
  assert.deepEqual(Object.keys(list.NUMBERS).filter(each => !heard.has(each)), [])
})

// ---------- what a layer is told ----------

const SHARE = [0, 1]
const RANGES = { context: SHARE, week: SHARE, ctxOn: SHARE, weekOn: SHARE, busy: SHARE, ask: SHARE, labels: [0, 8], life: [0, 2] }

test('an idea\'s own layer declares the eight numbers, and the table of numbers has the same range for each', { skip }, () => {
  for (const [key, range] of Object.entries(RANGES)) assert.deepEqual(list.NUMBERS[key], range, `the row of ${key}`)
  for (const [name, entry] of Object.entries(list.SHADES)) if (isOwn(entry)) assert.deepEqual(declared[name], [RANGES], `what ${name} declares`)
})

test('a layer is told the numbers its entry names and no other, each in its range', { skip }, () => {
  const picks = { place: 'own', copies: 'auto' }
  const rest = { busy: 0, isAsking: false, isMoving: false, life: 'auto' }
  for (const [name, { told = Object.keys(RANGES), over }] of Object.entries(made.SHADES)) {
    const said = Object.fromEntries(told.map(key => [key, new Set()]))
    for (const data of [...Object.values(casesOf(kit)), dataAt(undefined, 40), dataAt(40, undefined), dataAt(100, 100, { buffer: 0 })])
      for (const at of place.PLACES) for (const copies of look.COPIES) for (const life of made.LIVES)
        for (const live of [{ busy: 0, isAsking: false, isMoving: true, wait: made.WAITS.quick, gathered: 0 }, { busy: 1, isAsking: true, isMoving: false, wait: made.WAITS.slow, gathered: 1023 }]) for (const idea of over.filter(each => look.IDEAS.includes(each))) {
          const sent = made.valuesOf(name, data, { place: at, copies }, { ...live, life }, idea)
          assert.deepEqual(Object.keys(sent), [...told], `what ${name} is told`)
          for (const [key, value] of Object.entries(sent)) {
            const [low, high] = made.NUMBERS[key]
            assert.ok(value >= low && value <= high, `${name} is told ${key} ${value}`)
            said[key].add(value)
          }
        }
    for (const [key, values] of Object.entries(said)) assert.ok(values.size > 1, `${key} of ${name} never moved`)
  }
  // `keep moving` lifts a guest by its own `idle`, and one that has none by nothing.
  const busyOf = (name, busy) => made.valuesOf(name, dataAt(50, 50), picks, { ...rest, busy, isMoving: true }, made.SHADES[name].over[0]).busy
  assert.deepEqual(['picked', 'calm'].map(name => [busyOf(name, 0), busyOf(name, 1)]), [[0.3, 1], [0, 1]])
  // Whether each percent is told, from the data itself: the week's from the first weekly window with a number, no other's.
  const windows = [{ kind: 'five_hour', used: 40 }, { ...WEEK, used: Number.NaN }]
  assert.deepEqual([dataAt(undefined, 40, { windows: [...windows, WEEK] }), dataAt(40, 40, { windows })].map(data => made.valuesOf('hand', data, picks, rest, made.SHADES.hand.over[0])), [{ ctxOn: 0, weekOn: 1, ask: 0 }, { ctxOn: 1, weekOn: 0, ask: 0 }])
})

test('a shader declares the numbers its entry names, with the table\'s ranges', { skip }, () => {
  for (const [name, { told = Object.keys(RANGES) }] of Object.entries(list.SHADES)) {
    const wanted = Object.fromEntries(told.map(key => [key, list.NUMBERS[key]]))
    // A layer that is told nothing asks for nothing: its file has no call of `values`.
    assert.deepEqual(declared[name], told.length > 0 ? [wanted] : [], `what ${name} declares`)
  }
})

test('where the labels stand is told by its number, and at an idea\'s own place by that of the shared place it names', { skip }, () => {
  const labels = (name, at, copies) => list.valuesOf(name, dataAt(50, 50), { place: at, copies }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, list.SHADES[name].over[0]).labels
  const told = name => place.PLACES.map(at => [labels(name, at, 'auto'), labels(name, at, 3)])
  assert.deepEqual(place.PLACES, ['own', 'foot', 'top', 'split'])
  // The two whose drawing names the foot as its own place, then every other idea's own layer. A guest is told no place.
  const atFoot = ['frost', 'blek']
  for (const name of atFoot) assert.deepEqual(told(name), [[1, 5], [1, 5], [2, 6], [3, 7]], name)
  for (const name of Object.keys(list.SHADES).filter(each => isOwn(list.SHADES[each]) && !atFoot.includes(each))) assert.deepEqual(told(name), [[0, 4], [1, 5], [2, 6], [3, 7]], name)
})

// A layer at the pointer that names an idea alone.
const secondsOf = (all, idea) => Object.keys(all.SHADES).filter(name => all.SHADES[name].on === 'pointer' && all.SHADES[name].over.length === 1 && all.SHADES[name].over[0] === idea)

test('over an idea at most one layer at the pointer is that idea\'s alone: it plays there at every pick but off, and the plain figures everywhere else', { skip }, () => {
  for (const idea of look.IDEAS) {
    const seconds = secondsOf(list, idea)
    assert.ok(seconds.length <= 1, `${seconds} over ${idea}`)
    assert.equal(list.hasPointerLayer(idea), seconds.length === 1, idea)
    if (!list.SHADES.figures.over.includes(idea)) continue
    // Every pick but `off`, and also a layer's name, which a pick kept from another idea may be.
    assert.deepEqual(['own', 'figures', 'rivers', 'off'].map(pick => list.pointerLayer(idea, pick)), [...Array(3).fill(seconds[0] ?? 'figures'), 'figures'], idea)
  }
  assert.deepEqual([list.pointerLayer('frost', 'own'), list.pointerLayer('frost', 'off')], ['thaw', 'figures'])
  // A second layer at a pick that brings the figures plays at its own name, and over no other idea.
  assert.deepEqual(['own', 'off', 'gather', 'rivers', 'thaw'].map(pick => list.pointerLayer('fimbul', pick)), ['figures', 'figures', 'gather', 'figures', 'figures'])
  assert.deepEqual(['rivers', 'frost'].map(idea => list.pointerLayer(idea, 'gather')), ['figures', 'thaw'])
  assert.deepEqual(['own', 'off', 'gather', 'figures'].map(pick => list.layerFor('fimbul', pick)), ['fimbul', undefined, 'gather', 'figures'])
  assert.equal(list.layerFor('frost', 'gather'), 'frost')
  assert.deepEqual(Object.keys(list.SHADES).filter(list.bringsFigures), ['figures', 'thaw', 'gather'])
  assert.deepEqual(look.IDEAS.filter(list.hasPointerLayer), ['frost'])
  assert.deepEqual([list.hasPointerLayer('moss'), made.hasPointerLayer('moss')], [false, false])
})

test('the layer at the pointer is told the shares its drawing without labels stands at, and the exact percents, each -100 where it is not told', { skip }, () => {
  const picks = { place: 'own', copies: 'auto' }
  const live = { busy: 0.5, isAsking: false, life: 'auto', isMoving: false }
  const { levels } = drawings.frost
  let apart = 0
  for (const percent of [3, 43, 47, 83, 96]) for (const other of [3, 43, 47, 83, 96]) {
    const data = dataAt(percent, other)
    const { context, week, ctxTold, weekTold } = list.valuesOf('thaw', data, picks, live, 'frost')
    const drawn = levels(place.steppedData(data))
    assert.deepEqual({ context, week, ctxTold, weekTold }, { ...drawn, ctxTold: percent, weekTold: other }, `at ${percent} and ${other}`)
    if (context !== levels(data).context) apart++
  }
  assert.ok(apart > 0, 'no exact share is another than the stepped one')
  const untold = list.valuesOf('thaw', { ...dataAt(undefined, 0), windows: [] }, picks, live, 'frost')
  assert.deepEqual([untold.context, untold.week, untold.ctxTold, untold.weekTold], [0, 0, -100, -100])
  const [noWeek, noContext] = [{ ...dataAt(43, 0), windows: [] }, dataAt(undefined, 83)].map(data => list.valuesOf('thaw', data, picks, live, 'frost'))
  assert.deepEqual([noWeek.week, noWeek.weekTold, noWeek.ctxTold], [0, -100, 43])
  assert.deepEqual([noContext.context, noContext.ctxTold, noContext.weekTold], [0, -100, 83])
  // A level told at nothing is told, and `keep moving` lifts nothing.
  assert.deepEqual(['ctxTold', 'weekTold'].map(key => list.valuesOf('thaw', dataAt(0, 0), picks, live, 'frost')[key]), [0, 0])
  assert.deepEqual([0, 0.5].map(busy => list.valuesOf('thaw', dataAt(50, 50), picks, { ...live, busy, isMoving: true }, 'frost').busy), [0, 0.5])
})

test('the second layer of fimbul is told the share its drawing without labels stands at, the exact percents, the dial and what has gathered', { skip }, () => {
  const picks = { place: 'foot', copies: 3 }
  const live = { busy: 0, isAsking: false, life: 'auto', isMoving: true, wait: 1, gathered: 37 }
  for (const percent of [3, 43, 47, 83, 96]) for (const other of [3, 43, 47, 83, 96]) {
    const data = dataAt(percent, other)
    const { context, week } = fimbul.levels(place.steppedData(data))
    assert.deepEqual(list.valuesOf('gather', data, picks, live, 'fimbul'), { busy: 0.1, context, ctxTold: percent, weekTold: other, ask: 0, life: 1, dwell: 1, gathered: 37 })
    // The week's share is no number told: the shader works it out from the percent, by the drawing's own steps.
    near(layers.gather.steppedOf(layers.gather.writtenOf(other)) / 100, week, 1e-9, `the week at ${other}`)
  }
  // With nothing counted, and with nothing told.
  const { gathered: _none, ...uncounted } = live
  assert.equal(list.valuesOf('gather', dataAt(50, 50), picks, uncounted, 'fimbul').gathered, 0)
  const untold = list.valuesOf('gather', { ...dataAt(undefined, 0), windows: [] }, picks, live, 'fimbul')
  assert.deepEqual([untold.context, untold.ctxTold, untold.weekTold], [0, -100, -100])
})

test('a layer told a share throws where no line says which drawing the share is read from', { skip }, () => {
  for (const share of ['context', 'week']) {
    made.SHADES.lone = { over: ['frost'], on: 'pointer', told: ['busy', share] }
    try {
      assert.throws(() => made.valuesOf('lone', dataAt(50, 50), { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'frost'), { name: 'TypeError', message: 'lone is told a share and has no line in LEVELS' })
    } finally {
      delete made.SHADES.lone
    }
  }
})

// ---------- what is read in the source ----------

test('a shader imports claude-code/shader alone, each import one line under a ts-ignore, and the list imports look/ alone', () => {
  for (const [name, text] of Object.entries(shaders)) {
    assert.deepEqual([...new Set(importsOf(text))], [`'${FROM_SHADER}'`], `what ${name} imports`)
    const lines = text.split('\n')
    lines.forEach((line, i) => {
      if (!/^\s*import\b/.test(line)) return
      assert.ok(line.endsWith(` from '${FROM_SHADER}'`), `${name}: an import over more than one line`)
      assert.equal(lines[i - 1], '// @ts-ignore', `${name}: over the import on line ${i + 1}`)
    })
  }
  for (const named of importsOf(listSource)) assert.match(named, /^'\.\.\/look(?:\/[\w-]+)?'$/, 'what shade/index.ts imports')
  // fimbul and blek each move by a clock of their own, which stands while nothing is at work, and never by the time that
  // has passed.
  for (const name of ['fimbul', 'blek']) {
    const taken = new RegExp(`^import \\{([^}]*)\\} from '${FROM_SHADER}'`, 'm').exec(shaders[name])[1].split(',').map(each => each.trim())
    assert.ok(taken.includes('dt'), `what ${name} takes is read`)
    assert.ok(!taken.includes('time'), `${name} imports time`)
  }
  // The layer that has fimbul's clock and the figures asks how long it has run for two things alone: how long a hand rests
  // in the first seconds after a start, and whether its empty buffers are those of a start.
  const asking = codeOf(shaders.gather).split('\n').filter(line => /\btime\b/.test(line) && !line.startsWith('import'))
  assert.deepEqual(asking.map(line => line.trim()), [
    'const waitFor = (): number => (time < NEW_FOR ? AT_ONCE : max(told.dwell, AT_ONCE))',
    'const isStart = (): boolean => first && time < 0.5',
  ])
})

// The faults of the blocks that files share, `// --- shared: <name> ---` to `// --- end shared ---`.
function blockFaults(files) {
  const faults = []
  const first = new Map()
  for (const [file, text] of Object.entries(files)) {
    const parts = text.split(/^\/\/ --- shared: (.+) ---$/m)
    for (let i = 1; i < parts.length; i += 2) {
      const [block, rest] = parts[i + 1].split(/^\/\/ --- end shared ---$/m)
      if (rest === undefined) faults.push(`${file}: "${parts[i]}" has no end`)
      const known = first.get(parts[i])
      if (!known) first.set(parts[i], { file, block })
      else if (known.file === file) faults.push(`${file}: "${parts[i]}" twice`)
      else if (known.block !== block) faults.push(`${file}: "${parts[i]}" is not ${known.file}'s`)
    }
  }
  return { faults, names: [...first.keys()] }
}

test('a block two shaders share is the same text in both', () => {
  const { faults, names } = blockFaults(shaders)
  assert.deepEqual(faults, [])
  assert.ok(names.length > 0, 'no shared block is marked')
  const block = body => `const a = 1\n// --- shared: rest ---\n${body}\n// --- end shared ---\n`
  assert.deepEqual(blockFaults({ one: block('const b = 2'), two: block('const b = 2') }).faults, [])
  assert.deepEqual(blockFaults({ one: block('const b = 2'), two: block('const b = 3') }).faults, ['two: "rest" is not one\'s'])
  assert.deepEqual(blockFaults({ one: '// --- shared: rest ---\nconst b = 2\n' }).faults, ['one: "rest" has no end'])
})

// The shared blocks each shader holds, by name. A block whose mark is gone or renamed in one file is held to no other
// file's any more, and the case above then compares it with nothing: this table sees it.
const BLOCKS = {
  aurora: [],
  blek: [],
  breath: ['arrive', 'begin', 'beside', 'day', 'free', 'letters'],
  eitr: [],
  figures: ['calmed', 'cursor', 'emptiest', 'place', 'room', 'said', 'seat', 'show', 'signs', 'times', 'unit', 'words'],
  fimbul: [
    'winter-beam', 'winter-clock', 'winter-field', 'winter-flakes', 'winter-ground', 'winter-inks', 'winter-mode',
    'winter-numbers', 'winter-veil', 'winter-wait',
  ],
  frost: ['colors', 'column', 'noise', 'shapes', 'shelf', 'warmth'],
  gather: [
    'calmed', 'cursor', 'emptiest', 'place', 'room', 'said', 'seat', 'show', 'signs', 'times', 'unit', 'winter-beam',
    'winter-clock', 'winter-field', 'winter-flakes', 'winter-ground', 'winter-inks', 'winter-mode', 'winter-numbers',
    'winter-veil', 'winter-wait', 'words',
  ],
  plumb: [],
  ring: ['beside', 'day', 'free', 'letters'],
  rivers: ['labels', 'life', 'rest'],
  snowfall: ['arrive', 'begin', 'beside', 'day', 'letters'],
  thaw: [
    'colors', 'column', 'cursor', 'emptiest', 'noise', 'place', 'room', 'said', 'seat', 'shapes', 'shelf', 'show',
    'signs', 'times', 'unit', 'warmth', 'words',
  ],
}
test('each shader holds the shared blocks named here, and no other', () => {
  const held = Object.entries(shaders).map(([name, text]) => [name, blockFaults({ [name]: text }).names.sort()])
  assert.deepEqual(Object.fromEntries(held), BLOCKS)
})

// A shader's code in its marked block of copied numbers, and the code outside it, comments out. A guest may have nothing
// to copy: with no mark in its file there is no block, and all of it stands outside.
function partsOf(name, text, isIts = true) {
  const parts = text.split(/^\/\/ ---- (?:NUMBERS COPIED FROM THE DRAWING|END OF THE COPIED NUMBERS)\b.*$/m)
  if (!isIts && parts.length === 1) return { outside: codeOf(text) }
  assert.equal(parts.length, 3, `${name}: one marked block of copied numbers`)
  return { block: codeOf(parts[1]), outside: codeOf(parts[0] + parts[2]) }
}
// Whether a file is held as an idea's own layer's: also where no list is loaded, or none names it.
const isOwnFile = name => isOwn(list?.SHADES[name] ?? {})

// The small layers, each a guest that plays at a person's pick, and whether `keep moving` keeps it going.
const SMALL = { snowfall: true, ring: false, breath: false }
test('a small layer holds no block of copied numbers, and snowfall alone keeps moving', { skip }, () => {
  // A second layer that is picked by its name (`gather`) has a dial, and a guest has none.
  const small = Object.entries(list.SHADES).filter(([, { on, start }]) => on === 'pick' && start === undefined)
  assert.deepEqual(Object.fromEntries(small.map(([name, { idle }]) => [name, idle !== undefined])), SMALL)
  // It plays over several drawings, so it finds what it needs in the picture.
  for (const [name] of small) assert.equal(partsOf(name, shaders[name], false).block, undefined, `${name} copies numbers of a drawing`)
})

const widthFaults = (name, text, isIts) => partsOf(name, text, isIts).outside.match(/\bstep\(\s*size\.x\s*,\s*[\d._]+\s*\)/g) ?? []

test('a window\'s width is compared with a number of the drawing only in the block of copied numbers', () => {
  for (const [name, text] of Object.entries(shaders)) assert.deepEqual(widthFaults(name, text, isOwnFile(name)), [], name)
  // With no block an idea's own layer is at fault, and a guest only for what its file holds.
  const bare = 'const a = 1'
  const wide = 'const a = step(size.x, 960)'
  for (const text of [bare, wide]) assert.throws(() => widthFaults('made', text, true), /one marked block/)
  assert.deepEqual([bare, wide].map(text => widthFaults('made', text, false)), [[], ['step(size.x, 960)']])
})

// The numbers of a block that stand outside it too, whatever form they stand in there. Only a longer number counts, one
// over 1,000 or of three digits or more once the zeros at its two ends are gone: a shorter one stands in a shader for
// many things. So this does not see a number of one or two digits, one that is a little off, or one worked out from
// others; nor one written with an exponent or as a hexadecimal.
const numbersOf = code => new Set((code.match(/(?<![\w$.])(?:\d[\d_]*)?\.?\d[\d_]*(?![\w$])/g) ?? []).map(each => Number(each.replaceAll('_', ''))))
const isLong = number => number > 1000 || String(number).replace('.', '').replace(/^0+|0+$/g, '').length >= 3
const strays = ({ block, outside }) => [...numbersOf(block)].filter(number => isLong(number) && numbersOf(outside).has(number))
// The shaders whose block holds short numbers alone, which the search below cannot see. blek copies one line, and its two
// numbers are held by the case on its depth further down.
const SHORT_ALONE = new Set(['blek'])

function strayFaults(name, text, isIts) {
  const parts = partsOf(name, text, isIts)
  if (parts.block === undefined) return []
  assert.equal([...numbersOf(parts.block)].some(isLong), !SHORT_ALONE.has(name), `${name}: whether a longer number is copied`)
  return strays(parts)
}

test('no longer number of the block of copied numbers stands outside it as well', () => {
  for (const [name, text] of Object.entries(shaders)) assert.deepEqual(strayFaults(name, text, isOwnFile(name)), [], name)
  // A guest with no block has nothing to hold here.
  assert.deepEqual(strayFaults('made', 'const a = 2_199', false), [])
  assert.throws(() => strayFaults('made', 'const a = 2_199', true), /one marked block/)
  assert.deepEqual(strays({ block: 'const A = 2_199\nconst B = 0.155\nconst C = 1000', outside: 'size.x > 2199 ? 0 : x * .155 + 1000' }), [2199, 0.155])
  assert.deepEqual(strays({ block: 'const A = 410\nconst B = 186', outside: 'vec186(410) + 1860 + 1.186' }), [])
})

// ---------- rivers: the copied numbers ----------

const pointsOf = (svg, shape) => [...svg.matchAll(new RegExp(`<${shape} points="([^"]+)"`, 'g'))].map(found => found[1].split(' ').map(point => Number(point.split(',')[1])))
// Half of the last decimal a drawing writes.
const WRITTEN = 0.0501

test('rivers: the shader\'s courses are the drawing\'s', { skip }, () => {
  for (const t of rivers.fine) {
    near(layers.rivers.bend(9 * t), rivers.bend(9 * t), 1e-9, `the bend at ${t}`)
    near(layers.rivers.courseOf(t, 0), rivers.coldY(t), 1e-9, `the cold river at ${t}`)
    near(layers.rivers.courseOf(t, 1), rivers.amberY(t), 1e-9, `the amber river at ${t}`)
    near(layers.rivers.taper(t), rivers.taper(t), 1e-9, `the taper at ${t}`)
  }
})

test('rivers: at the shares the layer is told, its water is as wide as the drawn water, and its lanes lie on the drawn threads', { skip }, () => {
  for (const more of [{}, { buffer: 0 }, { buffer: 16 }]) for (let level = 0; level <= 100; level += 4) {
    const data = dataAt(level, level, more)
    const { context, week } = list.valuesOf('rivers', data, { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'rivers')
    const svg = look.drawIdeaMode('rivers', data, { place: 'own', copies: 'auto' }, 'dark')
    const threads = pointsOf(svg, 'polyline')
    assert.equal(threads.length, 3)
    threads.forEach((ys, lane) => ys.forEach((y, i) => {
      const t = rivers.ts[i]
      near(layers.rivers.courseOf(t, 0) + layers.rivers.waterOf(t, 0, context, week) * layers.rivers.LANE * (lane - 1), y, WRITTEN, `thread ${lane} at ${t} and ${level}%`)
    }))
    // the amber water: the one body drawn in the fine steps at its full width, its upper bank and then its lower one back
    const steps = rivers.fine.length
    const [amber] = pointsOf(svg, 'polygon').filter(ys => ys.length === 2 * steps)
    amber.slice(0, steps).forEach((y, i) => near(layers.rivers.courseOf(rivers.fine[i], 1) - layers.rivers.waterOf(rivers.fine[i], 1, context, week), y, WRITTEN, `the amber upper bank at ${rivers.fine[i]} and ${level}%`))
    amber.slice(steps).reverse().forEach((y, i) => near(layers.rivers.courseOf(rivers.fine[i], 1) + layers.rivers.waterOf(rivers.fine[i], 1, context, week), y, WRITTEN, `the amber lower bank at ${rivers.fine[i]} and ${level}%`))
  }
})

test('rivers: a pool\'s number changes where the drawn water pinches, and POOL is the middle of the second pool', { skip }, () => {
  const half = t => layers.rivers.waterOf(t, 1, 0, 1) / layers.rivers.taper(t)
  assert.ok(half(layers.rivers.POOL) > 4)
  for (let off = 0; off < 1 / 14; off += 0.002) near(half(layers.rivers.POOL - off), half(layers.rivers.POOL + off), 1e-9, `the second pool ${off} from its middle`)
  for (let pool = 0; pool < 7; pool++) {
    const middle = layers.rivers.POOL + (pool - 1) / 7
    for (const off of [-0.0714, 0, 0.0714]) assert.equal(layers.rivers.poolAt(middle + off), pool, `the pool at ${middle + off}`)
    assert.equal(layers.rivers.poolAt(middle + 0.0715), pool + 1)
  }
})

test('rivers: the shader\'s places of the labels are those the shared places and the drawing name', { skip }, () => {
  const { LEFT_GAP, RIGHT, UNIT, ABOVE, GAP_MIDDLE, GAP_HALF, BAND_TOP } = place
  const same = (name, drawn, within = 1e-9) => near(layers.rivers[name], drawn, within, name)
  same('GAP_FROM', LEFT_GAP.x * 10)
  same('GAP_TO', (LEFT_GAP.x + LEFT_GAP.width) * 10)
  same('GAP_BARE', LEFT_GAP.hide.below - 0.02)
  // The width the drawing's own rule hides that copy up to, read from its text.
  const top = look.drawIdea('rivers', dataAt(50, 83), { place: 'top', copies: 'auto' })
  assert.equal(new RegExp(`@media \\(max-width: ([\\d.]+)px\\)\\{\\.${LEFT_GAP.name}\\{`).exec(top)?.[1], String(layers.rivers.GAP_BARE))
  same('RIGHT_FROM', RIGHT.x * 10)
  same('FOOT_GAP', GAP_MIDDLE + GAP_HALF)
  same('FOOT_RISE', (BAND_TOP + ABOVE) * UNIT * 10, 0.05)
  same('SHAPE', rivers.SHAPE)
  same('TALL', rivers.TALL)
})

test('rivers: the labels at the top reach as far down as the shader has them, with every line drawn', { skip }, () => {
  const data = dataAt(50, 50, { window: 1_000_000, buffer: 3, parts: [['messages', 30], ['tools', 12], ['system', 8]], windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] })
  for (const [at, name] of [['top', 'TOP_REACH'], ['split', 'SPLIT_REACH']]) {
    const svg = look.drawIdeaMode('rivers', data, { place: at, copies: 'auto', details: kit.DETAILS }, 'dark')
    // where the drawing yields under the right copy: its ellipse, less the 22 it reaches past the labels
    const [cy, ry] = /<ellipse cx="940" cy="([\d.]+)" rx="[\d.]+" ry="([\d.]+)" fill="url\(#sk-dip\)"/.exec(svg).slice(1).map(Number)
    near(layers.rivers[name], cy + ry - 22, 0.15, `${name}, against the drawing's dip`)
    // and the box of the copy in the gap, which keeps one label unit more under its last line than the dip does
    const [y, units] = /class="sk-place-wide" x="[\d.]+%" y="([\d.]+)%" width="[\d.]+%" height="[\d.]+%" viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(svg).slice(1).map(Number)
    near(layers.rivers[name], (y + (units - 1) * place.UNIT) * 10, 0.15, `${name}, against the box`)
  }
})

test('rivers: the shader\'s places of the labels in a tall window and in a mid one are where the drawing sets them', { skip }, () => {
  const picks = { place: 'own', copies: 'auto', details: ['reset', 'five'] }
  const boxesOf = (data, mask) => [...look.drawIdeaMode('rivers', data, picks, 'dark').matchAll(new RegExp(`mask="url\\(#${mask}\\)"[^>]*><svg x="([\\d.]+)%?" y="([\\d.]+)%" width="[\\d.]+%" height="([\\d.]+)%" viewBox="[-\\d.]+ [-\\d.]+ [\\d.]+ ([\\d.]+)"[^>]*><path d="[^"]+" transform="(?:rotate\\([^)]*\\) )?translate\\(([\\d.]+)`, 'g'))].map(found => found.slice(1).map(Number))
  // The tall way: the context's box and then the week's, each fitted by its height, its middle on the label's own line.
  const tall = boxesOf(dataAt(50, 50), 'sk-rv-tall-right')
  assert.equal(tall.length, 2)
  tall.forEach(([, y, height, units, from], i) => {
    near(layers.rivers[['TALL_CONTEXT', 'TALL_WEEK'][i]], (y + height / 2) * 10, 1.5, ['the context\'s row', 'the week\'s row'][i])
    const half = (height / 2) * 10
    assert.ok(layers.rivers.TALL_HALF >= half && layers.rivers.TALL_HALF <= half + 10, `the shader keeps ${layers.rivers.TALL_HALF} clear of a row's middle, and the drawn row is ${half} from its middle to its edge`)
    near(layers.rivers.TALL_FROM, (((from * height) / 100 / units) / layers.rivers.TALL) * 1000, 1, 'where a right label starts')
  })
  // The mid way: the week's copy, with its reset and the five-hour line under it.
  const mid = boxesOf(dataAt(50, 50, { windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] }), 'sk-rv-mid-left')
  assert.equal(mid.length, 2)
  near(layers.rivers.FIVE_ACROSS, mid[1][0] * 10, 2, 'the left end of the five-hour line')
  near(layers.rivers.FIVE_DOWN, (mid[1][1] + 0.57 * mid[1][2]) * 10, 4, 'how far down it ends')
})

// ---------- aurora: the copied numbers ----------

const BASES = [60, 300, 900]

test('aurora: the shader\'s two edges run as the drawing\'s', { skip }, () => {
  for (const base of BASES) for (let x = 0; x <= 1000; x += 10) {
    near(layers.aurora.hemAt(x, base), aurora.hemOf(base, 1)(x), 1e-9, `the hem at ${x} from ${base}`)
    near(layers.aurora.crestAt(x, base), aurora.crestOf(base, 1)(x), 1e-9, `the crest at ${x} from ${base}`)
  }
})

test('aurora: at the shares the layer is told, its edges lie on the drawn ones', { skip }, () => {
  const { hemAt, hemBaseOf, crestAt, crestBaseOf } = layers.aurora
  for (const more of [{}, { buffer: 0 }, { buffer: 16 }]) for (let level = 0; level <= 100; level += 4) {
    const data = dataAt(level, level, more)
    const { context, week } = list.valuesOf('aurora', data, { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'aurora')
    const svg = look.drawIdeaMode('aurora', data, { place: 'own', copies: 'auto' }, 'dark')
    for (const [id, edge] of [['ctx', x => hemAt(x, hemBaseOf(context))], ['week', x => crestAt(x, crestBaseOf(week))]]) {
      const points = new RegExp(`<path id="sk-${id}-edge" d="M([^"]+)"`).exec(svg)[1].split('L').map(point => point.split(',').map(Number))
      assert.equal(points.length, 71)
      for (const [x, y] of points) near(edge(x), y, WRITTEN, `the ${id} edge at ${x} and ${level}%`)
    }
  }
})

test('aurora: the light fades as the drawing\'s two curtains do, the context\'s and then the week\'s', { skip }, () => {
  // `tau`, as `draw` hands it to each curtain
  const fades = [...codeOf(readFileSync(join(HOOKS, 'look', 'aurora.ts'), 'utf8')).matchAll(/\btau: (\d[^,]*),/g)].map(found => new Function('base', `return ${found[1]}`))
  assert.equal(fades.length, 2)
  for (const base of BASES) ['hemFade', 'crestFade'].forEach((name, i) => near(layers.aurora[name](base), fades[i](base), 1e-9, `${name} at ${base}`))
})

test('aurora: the shader\'s places of the labels are those the shared places name', { skip }, () => {
  const { LEFT, RIGHT, LEFT_GAP, PAST_BLOCK, TOP_EDGE, UNIT, ABOVE, HEIGHT, GAP_MIDDLE, GAP_HALF, BAND_TOP, BAND_FOOT } = place
  const same = (name, drawn) => near(layers.aurora[name], drawn, 1e-9, name)
  same('LEFT_FROM', LEFT.x / 100)
  same('LEFT_TO', (LEFT.x + LEFT.width) / 100)
  same('RIGHT_FROM', RIGHT.x / 100)
  same('RIGHT_TO', (RIGHT.x + RIGHT.width) / 100)
  assert.equal(PAST_BLOCK.x, 50, 'the shader starts from the middle')
  same('PAST_DX', PAST_BLOCK.dx)
  same('PAST_WIDTH', PAST_BLOCK.width / 100)
  same('PAST_BELOW', PAST_BLOCK.hide.below)
  same('GAP_FROM', LEFT_GAP.x / 100)
  same('GAP_TO', (LEFT_GAP.x + LEFT_GAP.width) / 100)
  same('GAP_BELOW', LEFT_GAP.hide.below)
  same('TOP_EDGE', TOP_EDGE / 100)
  same('UNIT', UNIT / 100)
  same('GAP_MIDDLE', GAP_MIDDLE)
  same('GAP_HALF', GAP_HALF)
  for (const [name, drawn] of [['OVER_GAP', ABOVE + BAND_TOP], ['UNDER_GAP', HEIGHT - BAND_FOOT]]) {
    const over = layers.aurora[name] - drawn
    assert.ok(over >= 0 && over <= 3, `${name} is ${over} units over the drawn ${drawn}`)
  }
})

test('aurora: a copy at the top is no deeper than the shader has it, with every line drawn', { skip }, () => {
  const data = dataAt(50, 50, { window: 1_000_000, buffer: 3, parts: [['messages', 30], ['tools', 12], ['system', 8]], windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] })
  for (const [at, name] of [['top', 'DEEP_TOP'], ['split', 'DEEP_SPLIT']]) {
    const svg = look.drawIdeaMode('aurora', data, { place: at, copies: 'auto', details: kit.DETAILS }, 'dark')
    // the box of the copy in the left gap, which keeps one label unit under its last line
    const units = Number(/class="sk-place-wide" x="[\d.]+%" y="[\d.]+%" width="[\d.]+%" height="[\d.]+%" viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(svg)[1])
    const over = layers.aurora[name] - (units - 1)
    assert.ok(over >= 0 && over <= 10, `${name} is ${over} units over the drawn ${units - 1}`)
  }
})

// The labels of the picture itself, as the drawing writes them: the box each stands in, and the ray in it that ties the
// label to its edge. The shader numbers the four whose rays can end inside a curtain.
test('aurora: the marks of the picture\'s own labels stand and end where the shader has them, in windows of every shape', { skip }, () => {
  const { hemAt, hemBaseOf, crestAt, crestBaseOf, boxAt, labelAt, markAt, markDeep } = layers.aurora
  const shareOf = (tag, name) => Number(new RegExp(` ${name}="(-?[\\d.]+)%"`).exec(` ${tag}`)[1]) / 100
  // a week of one digit has its mark at another place (9 and 10 stand on either side), and a reset keeps a pair of labels
  // farther apart
  for (const context of [12, 50, 85, 96]) for (const week of [5, 9, 10, 12, 40, 75, 97]) {
    const data = dataAt(context, week, { windows: [{ ...WEEK, used: week, resetsWord: 'resets Thu' }] })
    const told = list.valuesOf('aurora', data, { place: 'own', copies: 3 }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'aurora')
    const svg = look.drawIdeaMode('aurora', data, { place: 'own', copies: 3 }, 'dark')
    const labels = [...svg.matchAll(/<g class="sk-label"><svg([^>]*)>(.*?)<\/svg><\/g>/g)]
    assert.equal(labels.length, 6)
    // the drawing writes the context's three from left to right, then the week's
    for (const [mark, drawn] of [[0, labels[2]], [1, labels[5]], [2, labels[3]], [3, labels[4]]]) {
      const [, tag, inside] = drawn
      const what = `the mark ${mark} at ${context}/${week}`
      const base = mark === 0 ? hemBaseOf(told.context) : crestBaseOf(told.week)
      const [left, top, wide, tall] = /viewBox="([^"]+)"/.exec(tag)[1].split(' ').map(Number)
      const [across, end] = /<path d="M(-?[\d.]+),(-?[\d.]+)V/.exec(inside).slice(1).map(Number)
      // a box is written to a tenth of a percent, which is a whole unit here
      near(labelAt(mark, base), 1000 * (shareOf(tag, 'y') + shareOf(tag, 'height') / 2), 1, `the label of ${what}`)
      const isRight = tag.includes('xMaxYMid')
      near(boxAt(mark), 1000 * (shareOf(tag, 'x') + (isRight ? shareOf(tag, 'width') : 0)), 1, `the box of ${what}`)
      for (const [w, h] of [[1200, 1200], [1080, 1320], [900, 1600], [1480, 960], [1700, 840]]) {
        const scale = Math.min((shareOf(tag, 'width') * w) / wide, (shareOf(tag, 'height') * h) / tall)
        const x = shareOf(tag, 'x') * w + (isRight ? shareOf(tag, 'width') * w - wide * scale : 0) + (across - left) * scale
        const y = (shareOf(tag, 'y') + shareOf(tag, 'height') / 2) * h + (end - top - tall / 2) * scale
        const edge = ((mark === 0 ? hemAt : crestAt)((1000 * x) / w, base) * h) / 1000
        near((markAt(mark, base, w, h) * w) / 1000, x, 3, `${what}, across, in ${w} by ${h}`)
        near(markDeep(mark, base, w, h), mark === 0 ? edge - y : y - edge, 2, `how deep ${what} ends in ${w} by ${h}`)
      }
    }
  }
})

// ---------- plumb: the copied numbers ----------

// The rows of the shader's lines, a number a line: 0 to 5 the threads, 6 to 11 the poles.
const linesOf = () => Array.from({ length: 2 * layers.plumb.LINES }, (_, line) => ({ line, isPole: line >= layers.plumb.LINES, ...layers.plumb.MARKS.at(line) }))
const plumbAt = (data, picks = {}, mode = 'dark') => look.drawIdeaMode('plumb', data, { place: 'own', copies: 'auto', ...picks }, mode)
// Every line a figure can carry, told.
const EVERY = { window: 1_000_000, buffer: 3, parts: [['messages', 30], ['tools', 12], ['system', 8]], windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] }

test('plumb: at the shares the layer is told, each line ends where the drawing ends it', { skip }, () => {
  const { LINES, THIRD_THREAD, THIRD_POLE, endAt } = layers.plumb
  for (const context of [0, 1, 15, 33.3, 47.4, 85, 99, 100]) for (const week of [0, 2, 10, 47.4, 80, 97, 100]) for (const at of place.PLACES) for (const copies of ['auto', 3]) {
    const data = dataAt(context, week)
    const told = list.valuesOf('plumb', data, { place: at, copies }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'plumb')
    // the lit part of each line, a box 6% wide round it: a thread's runs down to its end, a pole's down from it
    const lit = [...plumbAt(data, { place: at, copies }).matchAll(/<svg x="([-\d.]+)%" y="([-\d.]+)%" width="6%" height="([-\d.]+)%"[^>]*><rect[^>]*url\(#sk-thr-([cw])\)/g)].map(([, x, y, height, side]) => ({ x: Number(x) + 3, isPole: side === 'w', end: Number(y) + (side === 'c' ? Number(height) : 0) }))
    assert.equal(lit.length, 2 * LINES)
    for (const { line, isPole, x, y: off } of linesOf()) {
      const what = `line ${line} at ${context}% and ${week}%, ${at}, copies ${copies}`
      const drawn = lit.filter(each => each.isPole === isPole && Math.abs(each.x - x) <= 0.06)
      assert.equal(drawn.length, 1, `${what}: lines drawn at ${x}%`)
      const isThird = at === 'own' && copies === 3 && (line === THIRD_THREAD || line === THIRD_POLE)
      near(endAt(line, told.context, told.week, isThird ? 0 : off), drawn[0].end, 0.11, what)
    }
  }
})

test('plumb: the shader keeps an unlabeled line\'s end as far from the top and the foot as the drawing does', { skip }, () => {
  // No level reaches two of the four, how low a thread may end and how high a pole, so no drawing shows them: they are read
  // in the source, the last two numbers of each clamp that takes an offset of JIT.
  const clamps = [...codeOf(readFileSync(join(HOOKS, 'look', 'open.ts'), 'utf8')).matchAll(/\bclamp\([^\n]*?\bJIT\[[^\n]*?,\s*([\d.]+),\s*([\d.]+)\)/g)].map(found => found.slice(1).map(Number))
  const { THREAD_LEAST, THREAD_MOST, POLE_LEAST, POLE_MOST } = layers.plumb
  assert.deepEqual([[THREAD_LEAST, THREAD_MOST], [POLE_LEAST, POLE_MOST]], clamps)
})

test('plumb: no strip reaches the figure in the left gap, nor another line\'s strip', { skip }, () => {
  const { reachOf } = layers.plumb
  const past = linesOf().filter(({ isPole, x }) => !isPole && x > plumb.LEFT_GAP.to)[0]
  const clear = past.x - 100 * reachOf(past.line, -1) - plumb.LEFT_GAP.to
  assert.ok(clear > 0 && clear <= 0.25, `the strip of the thread at ${past.x}% ends ${clear}% past the figure's room`)
  for (const isPole of [false, true]) {
    const side = linesOf().filter(each => each.isPole === isPole).sort((a, b) => a.x - b.x)
    side.slice(1).forEach((right, i) => {
      const left = side[i]
      const both = 100 * (reachOf(left.line, 1) + reachOf(right.line, -1))
      assert.ok(both < right.x - left.x, `the strips between the lines at ${left.x}% and ${right.x}% take ${both}% of ${right.x - left.x}%`)
    })
  }
})

test('plumb: the lines the shader holds still for their mark are those the drawing gives a crisp one', { skip }, () => {
  const marked = [plumb.CORNER_LEFT, plumb.LEFT_GAP, plumb.CORNER_RIGHT].map(room => room.line)
  for (const { line, x } of linesOf()) assert.equal(layers.plumb.carriesMark(line), marked.includes(x) ? 1 : 0, `the line at ${x}%`)
})

test('plumb: the lines that run through a shared label are those the shared places name', { skip }, () => {
  const { LEFT, LEFT_GAP, RIGHT } = place
  const isIn = (x, rooms) => rooms.some(room => x >= room.x && x <= room.x + room.width)
  for (const { line, isPole, x } of linesOf()) {
    assert.equal(layers.plumb.crossesTop(line), isIn(x, [LEFT, LEFT_GAP, RIGHT]) ? 1 : 0, `the line at ${x}%, at the top`)
    // Every pole: the copy beside the prompt box stands at another share in each window.
    assert.equal(layers.plumb.crossesFoot(line), isPole || isIn(x, [LEFT, RIGHT]) ? 1 : 0, `the line at ${x}%, at the foot`)
  }
})

test('plumb: the shader\'s single numbers are those of the drawing and the shared places', { skip }, () => {
  const { UNIT, ABOVE, GAP_MIDDLE, GAP_HALF, BAND_TOP } = place
  const same = (name, drawn, within = 1e-9) => near(layers.plumb[name], drawn, within, name)
  const between = (name, a, b) => assert.ok(layers.plumb[name] > a && layers.plumb[name] < b, `${name} is ${layers.plumb[name]}, between ${a} and ${b} wanted`)
  same('FIRST_THREAD_AT', plumb.CORNER_LEFT.line / 100)
  same('FIRST_POLE_AT', plumb.CORNER_RIGHT.line / 100)
  same('FOOT_Y', plumb.FOOT_Y)
  same('FOOT_GAP', GAP_MIDDLE + GAP_HALF)
  same('FOOT_TALL', (BAND_TOP + ABOVE) * UNIT, 0.051)
  const svg = plumbAt(dataAt(50, 50))
  const soft = side => Number(new RegExp(`<ellipse rx="([\\d.]+)" ry="[\\d.]+" fill="url\\(#sk-bob-${side}\\)"`).exec(svg)[1])
  between('BOB_HALF', Math.max(...plumb.BOB.body.flatMap(([, ...points]) => points.filter((_, i) => i % 2 === 0))), soft('c'))
  // the soft torch of the pole past the box, which stands at the level itself: how high its box's middle stands over the
  // pole's end, in units of a tenth of a percent, and half its own height
  const torches = [...svg.matchAll(/<svg x="([\d.]+)%" y="([\d.]+)%" width="([\d.]+)%" height="([\d.]+)%"[^>]*><g class="sk-torch-\d sk-move">.*?<\/g>/g)].filter(([, x, , width]) => Math.abs(Number(x) + Number(width) / 2 - plumb.PAST_BOX.line) < 0.1)
  assert.equal(torches.length, 1)
  const [drawn, , y, , height] = torches[0]
  const end = layers.plumb.endAt(2 * layers.plumb.LINES - 1, 0.5, 0.5, 0)
  between('FLAME_TIP', -Math.min(...plumb.TORCH.flame.flatMap(([, ...points]) => points.filter((_, i) => i % 2 === 1))), (end - Number(y) - Number(height) / 2) * 10 + Number(/ry="([\d.]+)" fill="url\(#sk-bob-w\)"/.exec(drawn)[1]))
})

test('plumb: the labels at the top reach as far down as the shader has them, with every line drawn', { skip }, () => {
  const feet = ['top', 'split'].flatMap(at => {
    const boxes = [...plumbAt(dataAt(50, 50, EVERY), { place: at, copies: 3, details: kit.DETAILS }).matchAll(/ y="([\d.]+)%" width="[\d.]+%" height="([\d.]+)%" viewBox="0 [-\d.]+ 136 /g)].map(found => found.slice(1).map(Number)).filter(([y]) => y < 50)
    assert.ok(boxes.length > 0, `no copy is found at ${at}`)
    return boxes.map(([y, height]) => y + height)
  })
  near(layers.plumb.TOP_END, Math.max(...feet), 0.051, 'TOP_END')
})

test('plumb: the lines a figure carries turn over it where the shader has it', { skip }, () => {
  const isOver = tenths => plumbAt(dataAt(tenths / 10, 50, EVERY), { details: kit.DETAILS }).includes('xMinYMax')
  assert.ok(!isOver(920), 'they stand over it at 92% already')
  let tenths = 920
  while (tenths < 940 && !isOver(tenths)) tenths++
  assert.ok(isOver(tenths), 'they do not stand over it by 94%')
  near(100 * layers.plumb.HANGS_OVER, tenths / 10, 0.11, 'HANGS_OVER')
})

test('plumb: no line\'s place and no strip\'s reach stands outside the block of copied numbers', { skip }, () => {
  const { reachOf } = layers.plumb
  // The two corners are left out: 2, 0.02 and 0.98 stand in the shader for other things.
  const corners = [plumb.CORNER_LEFT.line, plumb.CORNER_RIGHT.line]
  const places = linesOf().map(({ x }) => x).filter(x => !corners.includes(x))
  assert.equal(places.length, 10)
  const reaches = linesOf().flatMap(({ line }) => [reachOf(line, -1), reachOf(line, 1)])
  const outside = numbersOf(partsOf('plumb', shaders.plumb).outside)
  assert.deepEqual([...new Set([...places, ...places.map(x => Number((x / 100).toFixed(8))), ...reaches])].filter(number => outside.has(number)), [])
})

// The statements of a shader between two pieces of its text, as they stand there: a function that is handed what stands for
// the app and for the values worked out before them, and gives the wanted ones.
function ranBetween(name, from, to, wanted, app) {
  const code = codeOf(shaders[name])
  const start = code.indexOf(from)
  const end = code.indexOf(to, start)
  assert.ok(start >= 0 && end > start && code.indexOf(from, start + 1) < 0, `${name}: the lines from "${from}" to "${to}"`)
  return new Function(`{ ${app.join(', ')} }`, `${strip(code.slice(start + from.length, end))}\nreturn { ${wanted.join(', ')} }`)
}

// A layer goes on from one frame to the next by a step of time, and a slow frame makes a long one. A brake that takes more
// off a speed than there is turns it round, and one that takes twice as much throws it back stronger each time: then what
// moves never comes to rest.
test('plumb: in a slow frame the brake on a plucked thread stops it at the most, however tired the thread is', { skip }, () => {
  const beat = 0.05 // the longest step there is, in seconds: a longer frame counts for that much
  assert.match(codeOf(shaders.plumb), /^const held: Buffer = [^\n]*\n(?: {2}const [^\n]*\n)* {2}const beat = min\(dt, 0\.05\)$/m)
  const eased = ranBetween('plumb', 'const speed = now.y + swing * beat + kick * swings * u * free', 'const moved =', ['quick'], ['min', 'clamp', 'exp', 'now', 'tired', 'beat', 'pull', 'gives', 'heeds', 'u', 'free'])
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x))
  // Nothing pulls: the thread is where it hangs, and has a speed left.
  for (let tired = 0; tired <= 20; tired += 0.25) for (const speed of [0.3, 5, 60, 900]) for (const way of [-1, 1]) {
    const { quick } = eased({ min: Math.min, clamp, exp: Math.exp, now: { z: 0, w: way * speed }, tired, beat, pull: 0, gives: 1, heeds: 1, u: 1, free: 1 })
    const left = quick / (way * speed)
    assert.ok(left >= 0 && left < 1, `a speed of ${way * speed} goes on as ${quick} at a share of ${tired}`)
  }
})

// ---------- eitr: the copied numbers ----------

// The places across of the labels that `auto` draws, in shares.
const autoOf = places => places.slice(0, eitr.AUTO).map(place => place / 100)
const eitrSvg = (data, more = {}) => look.drawIdeaMode('eitr', data, { place: 'own', copies: 'auto', ...more }, 'dark')

test('eitr: the shader\'s drips are the drawing\'s, the beaded ones first, and so are the ones a week\'s label hangs from', { skip }, () => {
  const { DRIPS, BEADS, ALL_DRIPS, TAGGED } = layers.eitr
  const beaded = eitr.DRIPS.filter(drip => drip[3] === 1)
  const drawn = [...beaded, ...eitr.DRIPS.filter(drip => drip[3] === 0)]
  assert.deepEqual([BEADS, ALL_DRIPS, DRIPS.rows.length], [beaded.length, eitr.DRIPS.length, eitr.DRIPS.length])
  DRIPS.rows.forEach(([x, long, thick, mark], i) => {
    near(x, drawn[i][0] / 100, 1e-9, `the place of drip ${i}`)
    near(long, drawn[i][1], 1e-9, `the length of drip ${i}`)
    near(thick, drawn[i][2], 1e-9, `the thickness of drip ${i}`)
    assert.equal(mark < 0, drawn[i][3] === 0, `drip ${i} is marked ${mark}`)
  })
  assert.equal(TAGGED.length, eitr.AUTO)
  autoOf(eitr.WEEK_AT).forEach((x, i) => {
    near(TAGGED[i][0], x, 1e-9, `the place of label ${i}`)
    near(TAGGED[i][1], eitr.DRIPS.find(drip => drip[0] === eitr.WEEK_AT[i])[1], 1e-9, `the length of its drip`)
  })
})

test('eitr: at the shares the layer is told, each bead lies where it is drawn and is as large, and a share reaches as far', { skip }, () => {
  const { DRIPS, BEADS, reach, beadOf, DRIP_BOX } = layers.eitr
  for (let share = 0; share <= 1; share += 0.05) near(reach(share), eitr.reach(share), 1e-9, `the reach of ${share}`)
  for (const more of [{}, { buffer: 0 }, { buffer: 16 }]) for (let level = 0; level <= 100; level += 4) {
    const data = dataAt(level, level, more)
    const { week } = list.valuesOf('eitr', data, { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'eitr')
    // each beaded drip's halo, laid about its bead: 2.6 radii across, 2.8 down, its middle a radius over the tip
    const halos = [...eitrSvg(data).matchAll(/<ellipse cx="50" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)" fill="url\(#sk-halo-g\)"/g)].map(found => found.slice(1).map(Number))
    assert.equal(halos.length, BEADS)
    halos.forEach(([middle, across, down], i) => {
      const { y: long, z: thick } = DRIPS.at(i)
      const radius = beadOf(week, thick)
      near(DRIP_BOX * reach(week) * long - radius, middle, WRITTEN, `the middle of bead ${i} at ${level}%`)
      near(2.6 * radius, across, WRITTEN, `the width of bead ${i} at ${level}%`)
      near(2.8 * radius, down, WRITTEN, `the height of bead ${i} at ${level}%`)
    })
  }
})

test('eitr: the shader\'s boxes, its waves and its two marks are the drawn ones', { skip }, () => {
  const { DRIP_BOX, POOL_BOX, waveAt, NOTCH: [aside, tall] } = layers.eitr
  const svg = eitrSvg(dataAt(50, 50))
  const boxes = (how, holds) => [...new Set([...svg.matchAll(new RegExp(`viewBox="([^"]+)" preserveAspectRatio="${how}"><${holds}`, 'g'))].map(found => found[1]))]
  assert.deepEqual(boxes('xMidYMin meet', 'ellipse'), [`0 0 100 ${DRIP_BOX}`], 'a drip\'s box')
  assert.deepEqual(boxes('xMidYMax slice', 'rect class="sk-breathe'), [`0 0 ${POOL_BOX.join(' ')}`], 'the pool\'s box')
  // The drawn surface less the wave is one height all along: the pool's mean surface, set off by a constant.
  const points = /<path d="M-60 1060L([^"Z]+)L2060 1060Z" fill="url\(#sk-pool-g\)"/.exec(svg)[1].split('L').map(point => point.split(' ').map(Number))
  assert.equal(points.length, 54)
  const flat = points.map(([x, y]) => y - waveAt(x))
  assert.ok(Math.max(...flat) - Math.min(...flat) <= 0.11, `the surface less the wave runs from ${Math.min(...flat)} to ${Math.max(...flat)}`)
  const marks = [[0, aside], [1000, 1000 - aside]].flatMap(([side, inner]) => [`M${side} ${500 - tall}L${inner} 500L${side} 500Z`, `M${side} 500L${inner} 500L${side} ${500 + tall}Z`])
  assert.deepEqual([...svg.matchAll(/<path d="(M\d+ \d+L\d+ \d+L\d+ \d+Z)"/g)].map(found => found[1]), marks)
})

test('eitr: the inks are read clear of every drip and label, and the context\'s figures stand where the shader looks for them', { skip }, () => {
  const { DRIPS, BEADS, BEAD_ROW, CLEAR_AT, GROUND_AT, FIGURE_AT } = layers.eitr
  assert.ok(BEAD_ROW >= 0 && BEAD_ROW < BEADS && !autoOf(eitr.WEEK_AT).includes(DRIPS.at(BEAD_ROW).x), `row ${BEAD_ROW} is a bead with no label under it`)
  for (const [x] of DRIPS.rows) assert.ok(Math.abs(GROUND_AT[0] - x) >= 0.03, `the ground is read at ${GROUND_AT[0]}, close to the drip at ${x}`)
  for (const x of autoOf(eitr.CONTEXT_AT)) assert.ok(Math.abs(CLEAR_AT - x) >= 0.05, `the pool is read at ${CLEAR_AT}, close to the label at ${x}`)
  near(FIGURE_AT[0], eitr.CONTEXT_AT[2] / 100, 1e-9, 'the figure at the left')
  near(FIGURE_AT[1], eitr.CONTEXT_AT[1] / 100, 1e-9, 'the figure at the right')
})

test('eitr: the shader takes in the labels at the top, with every line drawn, and little more', { skip }, () => {
  const { TOP_FOOT, TOP_SIDES, TOP_GAP } = layers.eitr
  const data = dataAt(50, 50, { window: 1_000_000, buffer: 3, parts: [['messages', 30], ['tools', 12], ['system', 8]], windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] })
  const [top, split] = ['top', 'split'].map(at => {
    // the box of the copy in the left gap, which keeps one label unit under its last line
    const [y, units] = /class="sk-place-wide" x="[\d.]+%" y="([\d.]+)%" width="[\d.]+%" height="[\d.]+%" viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(eitrSvg(data, { place: at, details: kit.DETAILS })).slice(1).map(Number)
    return (y + (units - 1) * place.UNIT) / 100
  })
  assert.ok(TOP_FOOT >= top && TOP_FOOT >= split && TOP_FOOT <= top + 0.005, `the labels at the top reach down to ${top}, at split to ${split}, and the shader has ${TOP_FOOT}`)
  const { LEFT, RIGHT, LEFT_GAP } = place
  const holds = (from, to, wantedFrom, wantedTo, what) => assert.ok(from <= wantedFrom + 1e-9 && to >= wantedTo - 1e-9 && from >= wantedFrom - 0.021 && to <= wantedTo + 0.021, `${what}: ${from} to ${to} in the shader, ${wantedFrom} to ${wantedTo} in place.ts`)
  holds(0, 0.5 - TOP_SIDES, 0, (LEFT.x + LEFT.width) / 100, 'the left corner')
  holds(0.5 + TOP_SIDES, 1, RIGHT.x / 100, 1, 'the right corner')
  holds(TOP_GAP[0] - TOP_GAP[1], TOP_GAP[0] + TOP_GAP[1], LEFT_GAP.x / 100, (LEFT_GAP.x + LEFT_GAP.width) / 100, 'the left gap')
})

test('eitr: no place of a drip, and neither length of the pool\'s waves, stands outside the block of copied numbers', { skip }, () => {
  const outside = numbersOf(partsOf('eitr', shaders.eitr).outside)
  // A tenth of the width is a drip's place, and stands in a shader for many things.
  const copied = [...eitr.DRIPS.map(drip => Number((drip[0] / 100).toFixed(4))).filter(x => x !== 0.1), 151, 67]
  assert.deepEqual(copied.filter(number => outside.has(number)), [])
})

// The shortest wave the cells can hold goes up at one cell and down at the next. A pass holds while what it takes such a wave
// down by is under 2 and twice the share of its speed the smoothing leaves it: past that the wave turns round higher at
// each pass, and the water never comes to rest. In passes now short and now long it would grow under that bound too, so a
// pass is as long in a frame of any length.
test('eitr: a pass pulls the water back by no more than its cells bear and as much in a frame of any length, in windows from 480 by 360 up, at every context', { skip }, () => {
  const size = { x: 0, y: 0 }
  const told = { context: 0 }
  const water = workedOut('eitr', ['BASE', 'MEET', 'reach', 'POOL_BOX', 'poolUnit', 'level', 'flat', 'OVER', 'fieldTop', 'fieldHigh', 'CELLS', 'EVEN'], { size, told })
  const { CELLS } = water
  const vec2 = (x, y) => ({ x, y })
  const next = ranBetween('eitr', 'filter: \'linear\', repeat: 2 }, (p: Pixel): vec4 => {', 'let ink =', ['speed', 'next'], ['min', 'max', 'mix', 'smoothstep', 'exp', 'vec2', 'size', 'dt', 'beat', 'pool', 'p', 'CELLS', 'EVEN', 'fieldTop', 'fieldHigh', 'level', 'flat'])
  // One cell in the middle across, in the row `row`, with that wave in the heights (`high`) or in the speeds (`quick`). What
  // else takes speed away is left out (`exp` is 1): it only helps.
  const stepOf = (row, high, quick, dt) => {
    const cell = vec2(160, row)
    const pool = { at: at => ((at.x + at.y - cell.x - cell.y) % 2 ? { r: -high, g: -quick } : { r: high, g: quick }) }
    const p = { cell, uv: vec2((cell.x + 0.5) / CELLS[0], (row + 0.5) / CELLS[1]) }
    return next({ ...water, vec2, size, pool, p, dt, exp: () => 1, beat: { at: () => vec2(0, 0) }, min: Math.min, max: Math.max, mix: (a, b, share) => a + (b - a) * share, smoothstep: () => 1 })
  }
  for (const across of [480, 600, 768, 900, 1080, 1280, 1512, 1920, 2560, 3440]) for (const down of [360, 480, 600, 800, 945, 1200, 1440]) {
    Object.assign(size, toldWindow(across, down))
    for (let context = 0; context <= 100; context++) {
      told.context = context / 100
      for (let row = 0; row < CELLS[1]; row++) {
        const { speed: left, next: gone } = stepOf(row, 0, 1, 0.05)
        const { speed, next: high } = stepOf(row, 1, 0, 0.05)
        const at = `${across} by ${down} at a context of ${context}, row ${row}`
        if (!(1 - high < 2 + 2 * left)) assert.fail(`${at}: ${1 - high} of ${2 + 2 * left}`)
        const short = [stepOf(row, 0, 1, 1 / 120), stepOf(row, 1, 0, 1 / 120)]
        if (short[0].next !== gone || short[1].speed !== speed || short[1].next !== high) assert.fail(`${at}: a pass goes another way in a short frame`)
      }
    }
  }
})

// ---------- frost: the copied numbers ----------

// Pairs of levels, among them two with no week and one with no context. The rime hangs deepest at the right of a full
// shelf that reaches over the whole width. Half a percent is drawn as a whole one, and the layer is told so.
const FROST_LEVELS = [[0, 0], [0.5, 0.5], [15, 10], [50, 50], [85, 90], [97, 100], [60, undefined], [100, undefined], [undefined, 40]]
// What a crest may be off by, in thousandths of the window: what the drawing rounds away, and no more.
const FROST_OFF = 0.1
const numbersIn = path => (path.match(/-?[\d.]+/g) ?? []).map(Number)
const pairsIn = path => numbersIn(path).reduce((all, number, i) => (i % 2 ? all[all.length - 1].push(number) : all.push([number]), all), [])
// The two layers that play over it: its own, and the one at the pointer, which holds the same numbers of the drawing.
const OVER_FROST = ['frost', 'thaw']
// The drawing at a pair of levels, as it lies under one of the two: the paths of one of its two shapes (`l` the ice, `r`
// the fire), and what the layer is told, with whether a week is told as a number whichever way it is told.
function frostAt([context, week], name) {
  const data = { ...dataAt(context, week ?? 0), ...(week === undefined ? { windows: [] } : {}) }
  const picks = { place: 'own', copies: 'auto' }
  const svg = look.drawIdeaMode('frost', data, list.SHADES[name].on === 'pointer' ? { ...picks, withoutLabels: true } : picks, 'dark')
  const values = list.valuesOf(name, data, picks, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'frost')
  const told = { ...values, weekOn: values.weekOn ?? (values.weekTold >= 0 ? 1 : 0) }
  return { svg, told, shape: side => [...svg.slice(svg.indexOf(`<g id="sk-${side}-shape">`)).matchAll(/ d="([^"]*)"/g)].map(found => found[1]) }
}

test('frost: the shelf\'s corners are the drawing\'s at every level, and the shader steps over enough of them to pass the right side', { skip }, () => {
  for (const name of OVER_FROST) {
    const { iceAt, liftOf, stretchOf, FIRST_CORNER, CORNERS } = layers[name]
    for (const levels of FROST_LEVELS.filter(([context]) => context !== undefined)) {
      const { told, shape } = frostAt(levels, name)
      // the body of the ice: from its foot at the left up to the shelf, along it, and down again
      const corners = pairsIn(shape('l')[0]).slice(2, -1)
      assert.ok(corners.length > 8, `${name}: ${corners.length} corners at ${levels}`)
      let x = FIRST_CORNER
      corners.forEach(([across, down], i) => {
        near(1000 * x, across, FROST_OFF, `${name}: corner ${i} across at ${levels}`)
        near(1000 * (1 - iceAt(x, told.context, told.weekOn) - liftOf(i)), down, FROST_OFF, `${name}: corner ${i} down at ${levels}`)
        x += stretchOf(i)
      })
    }
    let last = FIRST_CORNER
    for (let i = 0; i < CORNERS; i++) last += stretchOf(i)
    assert.ok(last > 1, `${name}: the last corner stands at ${last}`)
  }
})

test('frost: the fire\'s crest rides the level the shader has', { skip }, () => {
  for (const name of OVER_FROST) for (const levels of FROST_LEVELS.filter(([, week]) => week !== undefined)) {
    const { told, shape } = frostAt(levels, name)
    const crest = shape('r').map(path => /^(M[^L]*Q[^L]*)L[\d.]+ 1060L/.exec(path)?.[1]).find(Boolean)
    // each hump is a point it bends to, and its end, which lies on the level
    const ends = crest.split('Q').map(hump => pairsIn(hump).at(-1))
    assert.ok(ends.length > 8, `${ends.length} humps at ${levels}`)
    for (const [across, down] of ends) near(1000 * (1 - layers[name].fireAt(across / 1000, told.week)), down, FROST_OFF, `${name}: the crest at ${across} and ${levels}`)
  }
})

test('frost: the uprights the shader reads its colors and the shelf on are clear of spires and of labels', { skip }, () => {
  const { CLEAR_ICE, CLEAR_NEAR, CLEAR_FAR, CLEAR_STEP, CLEAR_FIRE, END } = layers.frost
  const { LEFT, LEFT_GAP, RIGHT } = place
  const uprights = [CLEAR_ICE, ...[0, 1, 2, 3].flatMap(k => [CLEAR_NEAR + CLEAR_STEP * k, CLEAR_FAR + CLEAR_STEP * k])].map(at => 1000 * at)
  // The layer at the pointer reads its colors on the same two, and the shelf on none.
  assert.deepEqual([layers.thaw.CLEAR_ICE, layers.thaw.CLEAR_FIRE], [CLEAR_ICE, CLEAR_FIRE])
  let spires = 0
  for (const name of OVER_FROST) for (const levels of FROST_LEVELS.filter(([context]) => context !== undefined)) for (const spire of frostAt(levels, name).shape('l')[1].split('M').slice(1)) {
    const across = pairsIn(spire).map(([x]) => x)
    spires++
    for (const at of uprights) assert.ok(at < Math.min(...across) - 1 || at > Math.max(...across) + 1, `the upright at ${at} meets the spire from ${Math.min(...across)} to ${Math.max(...across)} at ${levels}`)
  }
  assert.ok(spires > 40, `${spires} spires`)
  for (const at of uprights) for (const { x, width } of [LEFT, LEFT_GAP]) assert.ok(at < x * 10 || at > (x + width) * 10, `the upright at ${at} meets the labels from ${x * 10}`)
  assert.ok(CLEAR_FIRE > 1 - END && CLEAR_FIRE < RIGHT.x / 100, `the fire is read at ${CLEAR_FIRE}`)
})

test('frost: the rime hangs no deeper than the shader has it', { skip }, () => {
  for (const name of OVER_FROST) {
    let deepest = 0
    for (const levels of FROST_LEVELS.filter(([context]) => context !== undefined)) {
      const { svg, told } = frostAt(levels, name)
      const rime = /<g id="sk-l-fine"><path d="([^"]*)" fill="none" stroke="url\(#sk-l-rime\)"/.exec(svg)[1]
      for (const stroke of rime.split('M').slice(1)) {
        const [stem, drop] = stroke.split('l')
        const points = pairsIn(stem)
        // a stem's end is written as a step from its root, a barb's three points as places
        if (drop) points.push(numbersIn(drop).map((step, i) => points[0][i] + step))
        for (const [across, down] of points) deepest = Math.max(deepest, down / 1000 - (1 - layers[name].iceAt(across / 1000, told.context, told.weekOn)))
      }
    }
    const over = layers[name].RIME_DEEP - deepest
    assert.ok(over > 0 && over <= 0.045, `${name}: the rime reaches ${deepest} under the level, and the shader has ${layers[name].RIME_DEEP}`)
  }
})

// The drawing's outermost pixels may be half clear, and a gleam worked out from one stands as a line along the window's edge.
// A pixel is a point wide at the most on a sharp screen, and up to 2 on a coarse one.
test('frost: the layer at the pointer reads the picture it keeps clear of the window\'s outermost pixel, and further in only where a pixel is wider than a point', () => {
  const code = codeOf(shaders.thaw)
  const [, kept] = /\bconst still = buffer\(.*scene\.sample\(vec2\(clamp\(p\.uv, ([\d.]+) \/ size, 1 - \1 \/ size\)\)\)/.exec(code) ?? []
  assert.ok(Number(kept) >= 1.5, `the picture is kept from ${kept} points inside the edge`)
  const [, from, times, more] = /\bconst insetFor = \(wide: number\): number => \(wide > ([\d.]+) \? ([\d.]+) \* wide \+ ([\d.]+) : 0\)/.exec(code) ?? []
  assert.equal(Number(from), 1, 'the pixel that is no wider reads it up to the edge')
  for (const wide of [1.25, 1.5, 2]) {
    const inset = Number(times) * wide + Number(more)
    assert.ok(inset >= 1.5 * wide + 0.5 && inset <= 2 * wide + 0.5, `${inset} points inside the edge where a pixel is ${wide} wide`)
  }
  // The strip's corners work it out and each pixel holds to it, in the one place that reads the kept picture.
  assert.match(code, /const inset = vec2\(insetFor\(px\) \/ size\)[^}]*\ba: vec4\(base, keep, inset\)/)
  assert.deepEqual(code.match(/\bstill\.\w+\(.*/g), ['still.sample(vec2(clamp(p.uv, p.a.zw, 1 - p.a.zw))).rgb'])
})

test('frost: the layer at the pointer moves by itself as much as frost\'s own does while no dial is picked', { skip }, () => {
  assert.equal(layers.thaw.LIFE, list.SHADES.frost.start)
})

// What a shader draws, in the order it lays it: the shapes of its list of passes, the first lowest.
const laidBy = name => {
  const code = codeOf(shaders[name])
  const shapes = [...code.matchAll(/^const (\w+) = shapes\(/gm)].map(found => found[1])
  return /\bpasses: \[([^\]]*)\]/.exec(code)[1].split(',').map(each => each.trim()).filter(each => shapes.includes(each))
}
// The text of one of a shader's shapes.
const shapeOf = (name, shape) => new RegExp(`^const ${shape} = shapes\\(\\n([\\s\\S]*?)^\\)`, 'm').exec(codeOf(shaders[name]))[1]
const MOVING = ['ice', 'fire', 'embers']

// Constants of a shader, each of one line, worked out from its text with what stands for the app: the stand-in above
// answers for no window and no number told.
function workedOut(name, wanted, app) {
  const code = codeOf(shaders[name])
  const lines = wanted.map(each => {
    const found = new RegExp(`^const ${each} = .*$`, 'm').exec(code)
    assert.ok(found, `${name}: no line for ${each}`)
    return strip(found[0])
  })
  const known = { min: Math.min, max: Math.max, clamp: (x, low, high) => Math.min(high, Math.max(low, x)), mix: (a, b, t) => a + (b - a) * t, step: (edge, x) => (x < edge ? 0 : 1), ...app }
  return new Function(...Object.keys(known), `${lines.join('\n')}\nreturn { ${wanted.join(', ')} }`)(...Object.values(known))
}

test('frost: at the pointer the calm place is laid after the ice, the fire and the embers, and the figures over it', { skip }, () => {
  const laid = laidBy('thaw')
  assert.deepEqual(laid.filter(each => MOVING.includes(each)).sort(), [...MOVING].sort())
  for (const each of MOVING) assert.ok(laid.indexOf(each) < laid.indexOf('aside'), `the calm place lies under the ${each}`)
  assert.deepEqual(laid.slice(-2), ['aside', 'figures'])
})

test('frost: at the pointer the ground over the drawing\'s two squares is laid before all that moves', { skip }, () => {
  assert.equal(laidBy('thaw')[0], 'cover')
})

// A window as a shader is told of it: one of a larger area is told at 1,428,840 square points, in its own form.
const toldWindow = (across, down) => {
  const scale = Math.min(1, Math.sqrt(1428840 / (across * down)))
  return { x: across * scale, y: down * scale }
}
const livelyIn = (across, down) => {
  const { isWide, isLively } = workedOut('thaw', ['WIDE_FROM', 'LARGEST', 'isWide', 'isLively'], { size: toldWindow(across, down) })
  return [isWide(), isLively()]
}

test('frost: at the pointer nothing moves in a window whose drawing shows labels of its own, and all of it may in a wider one', { skip }, () => {
  // As wide as a shader is told, and in the last one with nearly the largest area.
  for (const [across, down] of [[480, 800], [960, 1080], [979, 1400], [977, 1455]]) assert.deepEqual(livelyIn(across, down), [0, 0], `${across} by ${down}`)
  for (const [across, down] of [[980, 700], [980, 1400], [1512, 945], [2560, 1440], [3440, 1440]]) assert.deepEqual(livelyIn(across, down), [1, 1], `${across} by ${down}`)
  // Each part that moves asks it first.
  for (const each of MOVING) assert.match(shapeOf('thaw', each), /\bif \(isLively\(\) < 0\.5 \|\| [^\n]*\) return \{ hide: true \}/, each)
  // The plain figures come in the same windows.
  assert.equal(workedOut('figures', ['WIDE_FROM', 'isWide'], { size: toldWindow(977, 1455) }).isWide(), 0)
})

test('frost: at the pointer nothing moves on a tall narrow screen, whose width a shader is not told; the figures may still come', { skip }, () => {
  for (const [across, down] of [[900, 1600], [960, 1600], [1080, 1920], [1200, 1920]]) assert.deepEqual(livelyIn(across, down), [1, 0], `${across} by ${down}`)
})

test('frost: in its own layer and at the pointer the ice is gone at the end of its strip, also in a very wide window, and whole over most of it', { skip }, () => {
  for (const name of ['frost', 'thaw']) for (const [across, down, told] of [[1512, 945, 1512], [1920, 950, 1699], [3440, 1440, 1847], [5120, 1440, 2254]]) {
    const size = toldWindow(across, down)
    assert.ok(Math.abs(size.x - told) < 1, `${across} by ${down} is told ${size.x} wide`)
    const written = /^\s*const keep = (.*)$/m.exec(shapeOf(name, 'ice'))[1]
    const { line } = workedOut(name, ['line'], {})
    const keep = (in_, beside) => new Function('min', 'line', 'beside', 'x', 'in_', 'size', `return ${written}`)(Math.min, line, () => beside, in_, in_, size)
    // How far in the strip reaches where the words leave it all the room it asks for.
    const { iceWide } = workedOut(name, ['iceWide'], { size, column: () => ({ x: 0.5, y: 0.5 }) })
    for (const side of [0, 1]) {
      assert.equal(keep(iceWide(side), 1), 0, `${name}, side ${side}, told ${told} wide`)
      assert.deepEqual([0, 0.25, 0.5, 0.75].map(share => keep(share * iceWide(side), 1)), [1, 1, 1, 1], `${name}, side ${side}, told ${told} wide`)
    }
    assert.equal(keep(0, 0), 0, `${name}: over the words`)
  }
})

// By night the flames follow a hand at a rate that goes from an orange fire's down to a white one's. A higher rate lets a
// hand that rubs across a fire turn a spot of it light and dark more often. By day one rate serves every ink. The
// inks stand up to 0.66 from the paper in brightness, as far as a white fire from the night, so that rate is no higher than
// a white fire's, nor than the 0.9 the file has. No spec plays a shader, so the numbers are held here.
test('frost: in its own layer and at the pointer the flames follow a hand by night at a rate of 2.9 at the most, and by day of 0.9', () => {
  for (const name of ['frost', 'thaw']) {
    const written = /\bmix\(mix\(([\d.]+), ([\d.]+), line\([^)]*\)\), ([\d.]+), day\)/.exec(codeOf(shaders[name]))
    assert.ok(written, `${name}: the line of the rate`)
    const [orange, white, byDay] = written.slice(1).map(Number)
    assert.ok(white <= orange && orange <= 2.9, `${name}: ${orange} for an orange fire, ${white} for a white one`)
    assert.ok(byDay <= white && byDay <= 0.9, `${name}: ${byDay} by day, ${white} for a white fire by night`)
  }
})

test('frost: at the pointer a level told at nothing is told, and only one that is not told is none', { skip }, () => {
  const live = { busy: 0, isAsking: false, life: 'auto', isMoving: false }
  const isTold = data => {
    const told = list.valuesOf('thaw', data, { place: 'own', copies: 'auto' }, live, 'frost')
    const { isContextTold, isWeekTold } = workedOut('thaw', ['isContextTold', 'isWeekTold'], { told })
    return [isContextTold(), isWeekTold()]
  }
  for (const percent of [0, 0.5, 1, 100]) {
    assert.deepEqual(isTold(dataAt(percent, percent)), [1, 1], `at ${percent}`)
    assert.deepEqual(isTold(dataAt(undefined, percent)), [0, 1], `the week alone at ${percent}`)
    assert.deepEqual(isTold({ ...dataAt(percent, 0), windows: [] }), [1, 0], `the context alone at ${percent}`)
  }
})

test('frost: the shader lets go where the shared places have a label, and no sooner than it must', { skip }, () => {
  const { LEFT, RIGHT, LEFT_GAP, PAST_BLOCK, UNIT, ABOVE, GAP_MIDDLE, GAP_HALF, BAND_TOP } = place
  const shader = layers.frost
  // `by`: how far past the label's side the layer is gone; `rim`: over how much more it comes back, which is neither an
  // edge nor a good part of its side.
  const holds = (name, by, most) => assert.ok(by >= -1e-9 && by <= most, `${name}: ${by} past the label, ${most} at most`)
  const comesBack = (name, rim) => assert.ok(rim > 0.014 && rim <= 0.12, `${name}: the layer comes back over ${rim}`)
  holds('LEFT_FULL', shader.LEFT_FULL - (LEFT.x + LEFT.width) / 100, 0.006)
  comesBack('LEFT_GONE', shader.LEFT_GONE - shader.LEFT_FULL)
  holds('TOP_LEFT_FULL', shader.TOP_LEFT_FULL - (LEFT_GAP.x + LEFT_GAP.width) / 100, 0.006)
  comesBack('TOP_LEFT_GONE', shader.TOP_LEFT_GONE - shader.TOP_LEFT_FULL)
  holds('TOP_RIGHT_FULL', RIGHT.x / 100 - shader.TOP_RIGHT_FULL, 0.011)
  comesBack('TOP_RIGHT_GONE', shader.TOP_RIGHT_FULL - shader.TOP_RIGHT_GONE)
  // The copy past the middle starts nearest the middle in the widest window, here one of 3840 CSS pixels.
  const past = PAST_BLOCK.x / 100 + PAST_BLOCK.dx / 3840
  holds('MIDDLE_GONE', past - shader.MIDDLE_GONE, 0.005)
  assert.ok(Math.abs(shader.MIDDLE_FULL - past) <= 0.011 && shader.MIDDLE_FULL < RIGHT.x / 100, `MIDDLE_FULL: ${shader.MIDDLE_FULL}, where the copy starts at ${past}`)
  comesBack('MIDDLE_GONE', shader.MIDDLE_FULL - shader.MIDDLE_GONE)
  holds('FOOT_GAP', shader.FOOT_GAP - (GAP_MIDDLE + GAP_HALF), 1)
  holds('FOOT_RISE', shader.FOOT_RISE - ((BAND_TOP + ABOVE) * UNIT) / 100, 0.005)
  // The copy in the gap at the top, with every line drawn: its box keeps one label unit under its last line.
  const data = dataAt(50, 50, { window: 1_000_000, buffer: 3, parts: [['messages', 30], ['tools', 12], ['system', 8]], windows: [{ kind: 'five_hour', used: 42 }, { ...WEEK, resetsWord: 'resets Thu' }] })
  const svg = look.drawIdeaMode('frost', data, { place: 'top', copies: 'auto', details: kit.DETAILS }, 'dark')
  const [y, units] = /class="sk-place-wide" x="[\d.]+%" y="([\d.]+)%" width="[\d.]+%" height="[\d.]+%" viewBox="[-\d.]+ [-\d.]+ [\d.]+ ([\d.]+)"/.exec(svg).slice(1).map(Number)
  holds('TOP_FULL', 1 - shader.TOP_FULL - (y + (units - 1) * UNIT) / 100, 0.015)
  comesBack('TOP_GONE', shader.TOP_FULL - shader.TOP_GONE)
})

// ---------- fimbul: the copied numbers ----------

// The two layers that play over it: its own, and the one in which snow gathers.
const OVER_FIMBUL = ['fimbul', 'gather']

test('fimbul: the scale of both readings, the ridge and the waves of the crest are the drawing\'s', { skip }, () => {
  for (const layer of OVER_FIMBUL) {
    const shader = layers[layer]
    for (const name of ['BASE', 'SPAN', 'RIDGE']) assert.equal(shader[name], fimbul[name], `${name} in ${layer}`)
    for (const share of [-0.2, 0, 0.15, 0.5, 0.85, 1, 1.3]) near(shader.reach(share), fimbul.reach(share), 1e-9, `the reach of ${share} in ${layer}`)
    for (const x of [0, 140, 360, 610, 1000, 1330, 1640, 1880, 2000]) for (const share of [0, 0.15, 0.5, 1])
      near(shader.reach(share) + shader.drift(x), fimbul.reach(share) + fimbul.drift(x), 1e-9, `the crest at ${x} and ${share} in ${layer}`)
    // The crest is asked for the context as it is told, never divided again, and the fires for the week.
    const code = codeOf(shaders[layer])
    assert.deepEqual([...new Set(code.match(/reach\((?!share\b)(?:[^()]|\(\))*\)/g))].sort(), ['reach(contextShare())', 'reach(weekShare())'], layer)
    assert.deepEqual(code.split('\n').filter(line => /told\.context\b/.test(line)), ['const contextShare = (): number => told.context'], layer)
  }
})

// The strips the pillars are drawn in, each with the ellipses of its glows: their middles, their half widths and heights,
// and their strengths.
const pillarsOf = svg => [...svg.matchAll(/<svg x="(-?[\d.]+)%"[^>]*>((?:<ellipse [^>]*fill="url\(#sk-fire-glow\)"[^>]*>)+)<\/svg>/g)].map(([, x, glows]) => ({
  x: Number(x) + 50,
  glows: [...glows.matchAll(/cy="(-?[\d.]+)" rx="([\d.]+)" ry="([\d.]+)"[^>]*fill-opacity="([\d.]+)"/g)].map(found => found.slice(1).map(Number)),
}))

test('fimbul: the shader\'s twelve pillars are the drawing\'s, in its list and in what it draws', { skip }, () => {
  const mine = layers.fimbul.PILLARS.rows
  assert.equal(mine.length, 12)
  assert.deepEqual(layers.gather.PILLARS.rows, mine)
  assert.equal(fimbul.PILLARS.length, 12)
  mine.forEach(([x, ...more], i) => {
    near(x, fimbul.PILLARS[i][0] / 100, 1e-9, `where pillar ${i} stands`)
    assert.deepEqual(more, fimbul.PILLARS[i].slice(1), `the height, the width and the strength of pillar ${i}`)
  })
  for (const used of [0, 50, 100]) {
    const drawn = pillarsOf(look.drawIdeaMode('fimbul', dataAt(50, used), { place: 'own', copies: 'auto' }, 'dark'))
    assert.equal(drawn.length, 12)
    drawn.forEach(({ x, glows }, i) => {
      const [, tall, wide] = mine[i]
      const [cy, rx, ry] = glows.at(-1)
      near(mine[i][0] * 100, x, WRITTEN, `where pillar ${i} is drawn`)
      for (const layer of OVER_FIMBUL) {
        const { halfOf, reach, RIDGE } = layers[layer]
        near(halfOf(used / 100, wide), rx, WRITTEN, `how wide pillar ${i} is at ${used}% in ${layer}`)
        // the last glow ends a little past the head, which stands at the reading over the ridge
        near(RIDGE + reach(used / 100) * tall * 1.06, 1000 - cy + ry, 2 * WRITTEN, `how high pillar ${i} stands at ${used}% in ${layer}`)
      }
    })
  }
})

test('fimbul: the shader lays its places in the drawing\'s stretched box, in a wide, a small and a tall window', { skip }, () => {
  // the box the crest is drawn in, and the points of its middle layer, which lies on the level and its waves
  const svg = look.drawIdeaMode('fimbul', dataAt(50, 50), { place: 'own', copies: 'auto' }, 'dark')
  const [, box, height, inside] = /<svg width="100%" height="100%" viewBox="0 0 (\d+) (\d+)" preserveAspectRatio="none">((?:<path [^>]*fill="url\(#sk-snow-g\)"[^>]*>)+)<\/svg>/.exec(svg)
  const layer = /^<path d="M-50 1060L-50 -?[\d.]+L([^"]+?)L2050 /.exec(inside.split('/>')[5])[1].split('L').map(point => point.split(' ').map(Number))
  assert.ok(layer.length > 30)
  const { levels } = fimbul
  const share = levels(dataAt(50, 50)).context
  for (const name of OVER_FIMBUL) for (const [wide, tall] of [[2234, 1106], [1268, 777], [634, 1553]]) {
    const { unitOf, acrossOf, reach, drift } = layers[name]
    near(unitOf(tall), tall / Number(height), 1e-9, `a unit in ${wide}x${tall} in ${name}`)
    for (const [x, down] of layer) {
      const point = (x / Number(box)) * wide
      near(acrossOf(point, wide), x, 1e-6, `the place ${x} in ${wide}x${tall} in ${name}`)
      near(reach(share) + drift(acrossOf(point, wide)), 1000 - down, 0.51, `the crest at ${x} in ${wide}x${tall} in ${name}`)
    }
  }
})

// ---------- blek: the copied numbers ----------

test('blek: an ink stands as far down in the shader as in the drawing', { skip }, () => {
  for (let level = 0; level <= 100; level += 5) near(layers.blek.deepOf(level / 100), blek.DEEP(level / 100), 1e-9, `the depth at ${level}%`)
})

test('blek: at the shares the layer is told, its fronts lie at the drawn ones', { skip }, () => {
  // The mean height of a front's core over the outer fifth of the window, in the drawing's units of 800 to the height. It
  // is written as its first spot, then curves as steps from the spot before, `qdx dy dx dy`.
  const heightOf = (svg, side) => {
    const [x0, y0, ...steps] = new RegExp(`<path id="sk-blek-${side}-front-0" d="([^"]+)"`).exec(svg)[1].match(/-?\d+/g).map(Number)
    const spots = [[x0, y0]]
    for (let i = 0; i + 3 < steps.length; i += 4) spots.push([spots.at(-1)[0] + steps[i + 2], spots.at(-1)[1] + steps[i + 3]])
    const outer = spots.filter(([x]) => Math.min(x, 1600 - x) >= 0 && Math.min(x, 1600 - x) <= 320)
    assert.ok(outer.length > 5, `${side}: ${outer.length} spots`)

    return outer.reduce((sum, [, y]) => sum + y, 0) / outer.length
  }
  // The water's slow lean sets the core a few units off the ink's depth, on each side by its own measure. Half of what one
  // whole percent of level moves a front is 3.16 units.
  for (const more of [{}, { buffer: 0 }, { buffer: 16 }]) for (let level = 0; level <= 100; level += 4) {
    const data = dataAt(level, level, more)
    const { context, week } = list.valuesOf('blek', data, { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'blek')
    const svg = look.drawIdeaMode('blek', data, { place: 'own', copies: 'auto' }, 'dark')
    near(layers.blek.deepOf(context) * 800 + 4.2, heightOf(svg, 'left'), 3.16, `the context's front at ${level}%`)
    near(layers.blek.deepOf(week) * 800 - 1.9, heightOf(svg, 'right'), 3.16, `the week's front at ${level}%`)
  }
})

test('fimbul: the layer in which snow gathers steps a week as the drawing without labels does, at every percent', { skip }, () => {
  const { steppedOf } = layers.gather
  let apart = 0
  for (const percent of [0, 0.5, ...Array.from({ length: 100 }, (_, i) => i + 1)]) {
    const drawn = place.steppedData(dataAt(50, percent)).windows[0].used
    assert.equal(steppedOf(percent), drawn, `at ${percent}`)
    if (drawn !== percent) apart++
  }
  assert.ok(apart > 50, 'the drawing steps hardly any percent')
})

// What a layer that brings the figures keeps, held of the one in which snow gathers as of frost's at the pointer: the
// order it lays its shapes in, the windows it is alive in, and a level told at nothing.
const DRIFTING = ['standing', 'flakes']

test('fimbul: where snow gathers the ground over the drawing\'s two squares is laid before all that stands and falls, the calm place after it, and the figures last', { skip }, () => {
  const laid = laidBy('gather')
  assert.equal(laid[0], 'cover')
  assert.deepEqual(laid.filter(each => DRIFTING.includes(each)).sort(), [...DRIFTING].sort())
  for (const each of DRIFTING) assert.ok(laid.indexOf(each) < laid.indexOf('aside'), `the calm place lies under the ${each}`)
  assert.deepEqual(laid.slice(-2), ['aside', 'figures'])
})

const gatherIn = (across, down) => {
  const { isWide, isLively } = workedOut('gather', ['WIDE_FROM', 'LARGEST', 'isWide', 'isLively'], { size: toldWindow(across, down) })
  return [isWide(), isLively()]
}

test('fimbul: where snow gathers nothing is alive in a window whose drawing shows labels of its own, nor on a tall narrow screen, and all of it may be in a wider one', { skip }, () => {
  for (const [across, down] of [[480, 800], [960, 1080], [979, 1400], [977, 1455]]) assert.deepEqual(gatherIn(across, down), [0, 0], `${across} by ${down}`)
  for (const [across, down] of [[980, 700], [980, 1400], [1512, 945], [2560, 1440], [3440, 1440]]) assert.deepEqual(gatherIn(across, down), [1, 1], `${across} by ${down}`)
  // A tall narrow screen, whose width a shader is not told: the figures may still come.
  for (const [across, down] of [[900, 1600], [960, 1600], [1080, 1920], [1200, 1920]]) assert.deepEqual(gatherIn(across, down), [1, 0], `${across} by ${down}`)
  // The flakes ask it through the room a place has, and what stands asks it itself.
  assert.match(codeOf(shaders.gather), /^const roomAt = \(_uv: vec2\): number => isLively\(\)$/m)
  assert.match(shapeOf('gather', 'standing'), /\* isLively\(\)/)
})

test('fimbul: where snow gathers a level told at nothing is told, and only one that is not told is none', { skip }, () => {
  const live = { busy: 0, isAsking: false, life: 'auto', isMoving: false }
  const toldBy = told => {
    const { isContextTold, isWeekTold } = workedOut('gather', ['isContextTold', 'isWeekTold'], { told })
    return [isContextTold(), isWeekTold()]
  }
  const isTold = data => toldBy(list.valuesOf('gather', data, { place: 'own', copies: 'auto' }, live, 'fimbul'))
  for (const percent of [0, 0.5, 1, 100]) {
    assert.deepEqual(isTold(dataAt(percent, percent)), [1, 1], `at ${percent}`)
    assert.deepEqual(isTold(dataAt(undefined, percent)), [0, 1], `the week alone at ${percent}`)
    assert.deepEqual(isTold({ ...dataAt(percent, 0), windows: [] }), [1, 0], `the context alone at ${percent}`)
  }
  // The line itself counts a level as told from -0.5 on: one written as 0 is told, and -100 is the one not told.
  assert.deepEqual(toldBy({ ctxTold: 0, weekTold: 0 }), [1, 1])
  assert.deepEqual(toldBy({ ctxTold: -100, weekTold: -100 }), [0, 0])
})

test('fimbul: where snow gathers the hours and the turns are taken out of their one number as they were put into it', { skip }, async () => {
  const file = join(scratch, 'gathered.mjs')
  writeFileSync(file, strip(readFileSync(join(HOOKS, 'gathered.ts'), 'utf8')))
  const { packedOf } = await import(pathToFileURL(file).href)
  const taken = ranBetween('gather', 'const number = isTaken ? whole : was.x', 'if (p.cell.x < 0.5)', ['goal'], ['number', 'vec2', 'floor', 'mod'])
  // Minutes and turns, and the steps they are: a quarter of an hour, three turns, 31 of each at the most.
  for (const [minutes, turns, ...steps] of [[0, 0, 0, 0], [15, 0, 1, 0], [0, 3, 0, 1], [100, 47, 6, 15], [300, 8, 20, 2], [465, 93, 31, 31], [6000, 900, 31, 31]]) {
    const { goal } = taken({ number: packedOf({ minutes, turns }), vec2: (x, y) => [x, y], floor: Math.floor, mod: (a, b) => a - b * Math.floor(a / b) })
    assert.deepEqual(goal, steps, `${minutes} minutes and ${turns} turns`)
  }
})

// ---------- figures: the copied numbers, and what it writes ----------

test('figures: it starts at the width the drawing\'s own labels end at, and reads its colors in the drawing\'s two squares', { skip }, () => {
  const { WIDE_FROM, SWATCH_ACROSS, SWATCH_DOWN } = layers.figures
  for (const { WIDE_FROM: from, SWATCH_ACROSS: across, SWATCH_DOWN: down } of [layers.figures, layers.thaw, layers.gather]) assert.deepEqual([from, across, down], [place.FIGURES_FROM, place.SWATCH_WIDE, place.SWATCH_TALL])
  for (const idea of look.IDEAS) for (const mode of ['dark', 'light']) {
    const svg = look.drawIdeaMode(idea, dataAt(50, 83), { place: 'own', copies: 1, withoutLabels: true }, mode)
    assert.ok(svg.includes(`@media (max-width: ${WIDE_FROM - 0.02}px), (prefers-reduced-motion: reduce)`), `the width of ${idea}`)
    const squares = [...svg.matchAll(/<rect x="([\d.]+)%" y="0" width="([\d.]+)%" height="([\d.]+)%" fill="(#[0-9a-f]{6})"\/>/g)].slice(-2)
    // The color of each figure is the one the shared label of the stepped level has.
    const labels = look.drawIdeaMode(idea, dataAt(50, 85), { place: 'foot', copies: 1 }, mode)
    squares.forEach(([, x, wide, tall, color], i) => {
      const what = `square ${i} of ${idea}, ${mode}`
      for (const [drawn, at] of [[x, i * SWATCH_ACROSS], [wide, SWATCH_ACROSS], [tall, SWATCH_DOWN]]) near(at * 100, Number(drawn), 1e-3, what)
      assert.ok(labels.includes(`fill="${color}"><tspan font-weight="bold">${[50, 85][i]}%`), `${what} is ${color}`)
    })
    assert.equal(squares.length, 2)
  }
})

test('figures: nothing opens where the drawing holds no color for a level that is told, as in a narrow window told as a wide one', { skip }, () => {
  const GROUND = 0.1
  for (const name of ['figures', 'thaw', 'gather']) {
    // The dyes and the ground are grays here, one number for the three lanes, and `isTold` says which levels are told.
    const opens = (grays, isTold) => {
      const [ctxOn, weekOn] = isTold.map(Number)
      const told = { ctxOn, weekOn, ctxTold: ctxOn ? 50 : -100, weekTold: weekOn ? 50 : -100 }
      const colors = { dyes: { at: side => ({ rgb: grays[side] }) }, emptiest: { at: () => ({ rgb: GROUND }) }, vec2: x => x, vec3: x => x, length: gray => Math.sqrt(3) * Math.abs(gray) }
      const { hasInk } = workedOut(name, ['isContextTold', 'isWeekTold', 'inkOff', 'hasInk'], { told, ...colors })
      return hasInk() === 1
    }
    assert.equal(opens([GROUND, GROUND], [true, true]), false, `${name}: both level with the ground`)
    for (const isTold of [[true, true], [true, false]]) assert.equal(opens([0.7, GROUND], isTold), true, `${name}: the context stands off and is told`)
    for (const isTold of [[true, true], [false, true]]) assert.equal(opens([GROUND, 0.7], isTold), true, `${name}: the week stands off and is told`)
    assert.equal(opens([0.7, GROUND], [false, true]), false, `${name}: the context stands off and is not told`)
    assert.equal(opens([GROUND, 0.7], [true, false]), false, `${name}: the week stands off and is not told`)
    assert.equal(opens([0.7, 0.7], [false, false]), false, `${name}: neither is told`)
    // Where the two squares are left out the picture itself is read, a little off the ground, and a color a level is
    // written in lies further from it: 0.62 at the least of what was measured.
    const off = far => GROUND + far / Math.sqrt(3)
    assert.equal(opens([off(0.4), off(0.4)], [true, true]), false, `${name}: only the picture is read there`)
    for (const isTold of [[true, false], [false, true]]) assert.equal(opens([off(0.62), off(0.62)], isTold), true, `${name}: a pale color is read there`)
    // The calm place asks it, and by then both colors are read.
    assert.match(codeOf(shaders[name]), /^ {2}const isClear = .* && isWide\(\) \* hasInk\(\) > 0\.5$/m, name)
    const passes = /\bpasses: \[([^\]]*)\]/.exec(codeOf(shaders[name]))[1].split(',').map(each => each.trim())
    for (const read of ['emptiest', 'dyes']) assert.ok(passes.includes(read) && passes.indexOf(read) < passes.indexOf('show'), `${name}: ${read} before show`)
  }
})

test('figures: their pocket is filled with the ground it lies on over fimbul, and with the drawing\'s emptiest color over every other idea', { skip }, () => {
  const live = { busy: 0, isAsking: false, life: 'auto', isMoving: false }
  const { over } = list.SHADES.figures
  for (const context of [undefined, 0, 47, 100]) for (const place of ['own', 'top'])
    assert.deepEqual(over.map(idea => [idea, list.valuesOf('figures', dataAt(context, 63), { place, copies: 'auto' }, live, idea).fills]), over.map(idea => [idea, idea === 'fimbul' ? 1 : 0]), `at ${context}`)
  // The number is asked in one line, and the layer over fimbul alone fills its pocket so without being told.
  assert.deepEqual(codeOf(shaders.figures).split('\n').filter(line => /\btold\.fills\b/.test(line)).map(line => line.trim()), ['const fill = told.fills > 0.5 ? calmed(clamp(row, 0, ROWS - 1)) : vec3(emptiest.at(vec2(0, 0)).rgb)'])
  assert.equal(codeOf(shaders.gather).split('\n').filter(line => /\bcalmed\(row\)/.test(line)).length, 1)
})

// `givesAt` asks the window and what is told, which the stand-in does not answer, so its sum stands here once more.
test('figures: rivers and aurora give way everywhere, plumb, frost, fimbul and blek nowhere, and eitr up to the line of its drawn pool', { skip }, () => {
  const picks = { place: 'own', copies: 'auto' }
  const live = { busy: 0, isAsking: false, life: 'auto', isMoving: false }
  const givesOf = (idea, data) => list.valuesOf('figures', data, picks, live, idea).gives
  const levels = [undefined, 0, 3, 47, 97, 100]
  // The ideas whose answer is one number at every level.
  const flat = ['rivers', 'aurora', 'plumb', 'frost', 'fimbul', 'blek']
  for (const context of levels) for (const week of levels) {
    const data = dataAt(context, week)
    assert.deepEqual(flat.map(idea => givesOf(idea, data)), [1, 1, 0, 0, 0, 0], `at ${context} and ${week}`)
  }
  // Those six and eitr are the whole of the list, so an idea that joins it has its answer written into this case.
  assert.deepEqual([...flat, 'eitr'].sort(), [...list.SHADES.figures.over].sort())
  // An idea the figures may not play over has no answer, so the numbers throw and give no answer of another idea's.
  const others = look.IDEAS.filter(idea => !list.SHADES.figures.over.includes(idea))
  for (const idea of [...others, 'moss']) assert.throws(() => givesOf(idea, dataAt(47, 63)), { name: 'TypeError', message: `figures does not play over ${idea}` })
  assert.equal(givesOf('eitr', dataAt(undefined, 50)), 0, 'no pool, so nothing gives way')
  const { POOL_WIDE } = layers.figures
  const { waveAt } = layers.eitr
  for (const context of [0, 47, 100]) {
    const data = dataAt(context, 50)
    // The pool as the drawing under the layer holds it, at the stepped level: its box, and its surface less the wave, the
    // middle of the thin layers that soften it.
    const svg = look.drawIdeaMode('eitr', data, { ...picks, withoutLabels: true }, 'dark')
    const [, wide, high] = /viewBox="0 0 (\d+) (\d+)" preserveAspectRatio="xMidYMax slice"/.exec(svg).map(Number)
    const points = [...svg.matchAll(/<path d="M-60 1060L([^"Z]+)L2060 1060Z" fill="url\(#sk-pool-g\)"/g)].flatMap(found => found[1].split('L').map(point => point.split(' ').map(Number)))
    assert.equal(points.length, 540)
    const line = high - points.reduce((sum, [x, y]) => sum + y - waveAt(x), 0) / points.length
    assert.equal(wide / high, POOL_WIDE)
    // A wide window, a small one and a tall one, in points. The box covers the window from its foot.
    for (const [across, down] of [[2560, 900], [1152, 720], [900, 1600]]) {
      const drawn = line * Math.max(across / wide, down / high)
      near(givesOf('eitr', data) * Math.max(down, across / POOL_WIDE), drawn, down * 0.004, `the line at ${context} in ${across} by ${down}`)
    }
  }
})

test('figures: they are as large as the window asks where the ground beside the words has room for that, and as small as a narrower ground asks', { skip }, () => {
  const { LEAST, OFF_EDGE, ROOM, unitIn, unitBeside, hasRoom } = layers.figures
  // The place's half width, the ground kept before the words and the figures' half width; the points off the window's edge.
  assert.deepEqual([LEAST, ROOM, OFF_EDGE], [0.75, 127, 8])
  // In a layer of an idea's own that brings them they find the same room and are as large.
  for (const layer of ['thaw', 'gather']) for (const name of ['LEAST', 'ROOM', 'OFF_EDGE']) assert.equal(layers[layer][name], layers.figures[name], `${name} in ${layer}`)
  for (const layer of ['thaw', 'gather']) for (const free of [0, 103.2, 103.25, 120, 147.7, 560]) for (const [across, down] of [[1512, 945], [1280, 800], [980, 500]])
    assert.deepEqual([layers[layer].hasRoom(free), layers[layer].unitIn(across, down), layers[layer].unitBeside(across, down, free)], [hasRoom(free), unitIn(across, down), unitBeside(across, down, free)], `${free} points in ${across} by ${down} in ${layer}`)
  // A side of the words has room from here on, whatever the window.
  const least = 103.25
  for (const [free, has] of [[0, false], [86.8, false], [103.2, false], [least, true], [112, true], [560, true]]) assert.equal(hasRoom(free), has, `room in ${free} points`)
  // Windows in points: a laptop's, larger, wide and low, small, and the narrowest with figures.
  for (const [across, down, own] of [[1512, 945, 1.1], [1483, 964, 1.1], [1699, 841, 841 / 840], [1280, 800, 800 / 840], [1152, 720, 720 / 840], [980, 800, 980 / 1300], [980, 500, 0.75]]) {
    const window = `${across} by ${down}`
    near(unitIn(across, down), own, 1e-9, `the unit of ${window}`)
    const full = 127 * own + 8
    let before = 0
    for (let free = least; free < across / 2; free += 0.5) {
      const unit = unitBeside(across, down, free)
      const what = `the unit in ${window} beside ${free} points`
      if (free >= full) assert.equal(unit, unitIn(across, down), what)
      else near(unit, (free - 8) / 127, 1e-9, what)
      assert.ok(unit >= before && unit >= LEAST, what)
      assert.ok(127 * unit + 8 <= free + 1e-9, `${what}: more than the ground holds`)
      before = unit
    }
  }
})

test('figures: every percent it is told is written as a label writes it', { skip }, () => {
  // The plain figures', and those of the two layers that bring them, which are told their percents in a wider range.
  for (const [name, keys] of [['figures', ['ctxSaid', 'weekSaid']], ['thaw', ['ctxTold', 'weekTold']], ['gather', ['ctxTold', 'weekTold']]]) for (const percent of [0, 0.5, ...Array.from({ length: 100 }, (_, i) => i + 1)]) {
    const { writtenOf, signsOf, signAt } = layers[name]
    const said = list.valuesOf(name, dataAt(percent, percent), { place: 'own', copies: 'auto' }, { busy: 0, isAsking: false, life: 'auto', isMoving: false }, 'frost')
    assert.deepEqual(keys.map(key => said[key]), [percent, percent], name)
    // Claude Code rounds what a shader is told to a 1,024th of its range.
    const [low, high] = list.NUMBERS[keys[0]]
    const written = writtenOf(low + (Math.round(((percent - low) / (high - low)) * 1024) / 1024) * (high - low))
    const signs = Array.from({ length: signsOf(written) }, (_, i) => signAt(written, i)).reverse()
    assert.equal(`${signs.map(sign => (sign === 13 ? '<' : sign)).join('')}%`, kit.percentWord(percent))
  }
})

// ---------- the picture under a layer ----------

test('under a layer lies the drawing at rest; under one that brings the figures it is without labels, and keeps the rule that shows its own', { skip }, () => {
  const JOINED = '@media (max-width: 979.98px), (prefers-reduced-motion: reduce){.sk-asked{display:inline}.sk-dyes{display:none}}'
  for (const idea of look.IDEAS) {
    const [data, picks] = [dataAt(50, 50), { place: 'foot', copies: 'auto', details: ['reset'] }]
    const own = list.layerFor(idea, 'own')
    assert.equal(list.pictureUnder(own, idea, data, picks), list.atRest(look.drawIdea(idea, data, picks)), own)
    const under = list.pictureUnder('figures', idea, data, picks)
    assert.equal(under, list.atRest(look.drawIdea(idea, data, { ...picks, withoutLabels: true })), idea)
    assert.ok(under.includes(JOINED), `the rule under ${idea}`)
    assert.doesNotMatch(under.replaceAll(JOINED, '').replaceAll(JOINED.replaceAll('.sk-', '.skl-'), ''), /animation|@keyframes|prefers-reduced-motion|<animate|transition/, `the motion under ${idea}`)
    // It goes by the layer and by no pick: a layer at a pick that brings them has the same picture under it.
    if (idea === 'fimbul') assert.equal(list.pictureUnder('gather', idea, data, picks), under)
  }
})

// ---------- a drawing at rest ----------

test('a drawing at rest has no motion left, and all the rest of it as it was', { skip }, () => {
  const MOTION = /animation|@keyframes|prefers-reduced-motion|<animate|transition/
  const STYLE = /<style>[\s\S]*?<\/style>/g
  // The rules that show and hide, by the color scheme and by the window's width, with the conditions they stand under.
  const shows = svg => (svg.match(STYLE) ?? []).join('').match(/@media[^{]*\{|[^{}]*\{display:[^{}]*\}/g)?.filter(rule => !rule.includes('reduced-motion')) ?? []
  // The ideas with no motion of their own: at rest their drawing is the very same.
  const STILL = ['rivers', 'frost', 'fimbul', 'blek']
  const moved = new Set()
  const ruled = new Set()
  for (const idea of look.IDEAS) for (const [name, data] of Object.entries(casesOf(kit))) for (const at of place.PLACES) for (const copies of ['auto', 1]) {
    const drawn = look.drawIdea(idea, data, { place: at, copies })
    const still = list.atRest(drawn)
    const what = `${idea}, ${name}, ${at}, ${copies}`
    assert.doesNotMatch(still, MOTION, what)
    assert.equal(still.replace(STYLE, ''), drawn.replace(STYLE, ''), what)
    assert.deepEqual(shows(still), shows(drawn), what)
    if (STILL.includes(idea)) assert.equal(still, drawn, what)
    if (MOTION.test(drawn)) moved.add(idea)
    for (const rule of shows(drawn)) for (const kind of ['prefers-color-scheme', 'max-width', 'min-width']) if (rule.includes(kind)) ruled.add(kind)
  }
  // what is looked for is there to be found
  assert.deepEqual([...moved], look.IDEAS.filter(idea => !STILL.includes(idea)))
  assert.equal(ruled.size, 3)
})
