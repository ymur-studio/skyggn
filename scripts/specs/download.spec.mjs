// The stack's command's download (scripts/lib/download.mjs) and how the command ends with an error.
// A download whose connection breaks, or any throw outside every promise while one is under way, ends
// with the download's own could-not-fetch line, exit 1 and its .part removed; any other throw outside
// a promise, or a rejection nobody handles, ends with one line and a stop's own code, else 1. Each
// download runs in a child node process against a server on 127.0.0.1 in that child (an uncaught
// throw would end this spec's own process); nothing here reaches the network.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { finished } from 'node:stream/promises'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { openPart } from '../lib/download.mjs'
import { versionsOf } from '../lib/grafana.mjs'
import { CLI, bounded, cleanEnv, freeOffset } from './fakes.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DOWNLOAD = pathToFileURL(join(ROOT, 'scripts', 'lib', 'download.mjs')).href
const LIB = pathToFileURL(join(ROOT, 'scripts', 'lib', 'grafana.mjs')).href
const AGAIN = 'check the network and run made-up-command again'

// The child: a server on 127.0.0.1 and the real download against it, its sink and its check wrapped
// by `mode`. Mode `broken` alone is served the shape of undici's fault (HTTP/1.0 200 with no length,
// 256 KiB, the socket ended); every other mode gets a length and a socket left open, so the fault
// never comes to a mode that must end another way, even with a slow writer. No case here holds that
// shape: a probe with slow writers, outside this spec, does. It notes in `notes` whether the .part was
// there when the sink first wrote, each uncaught error's name and origin (a monitor, which changes
// nothing), and a landing.
const CHILD = `
import { createHash } from 'node:crypto'
import fs, { appendFileSync, existsSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { Stop, download, ending, openPart, uncaught } from ${JSON.stringify(DOWNLOAD)}
import { checkArchive } from ${JSON.stringify(LIB)}

process.on('uncaughtException', uncaught)
const [dir, mode] = process.argv.slice(2)
const note = line => appendFileSync(join(dir, 'notes'), line + '\\n')
process.on('uncaughtExceptionMonitor', (err, origin) => note('uncaught ' + err?.name + ' ' + origin))
const fault = message => { throw new Error(message) }
// what a mode throws outside every promise after the sink's first write
const THROWN = {
  lines: () => new Error(' made-up\\r\\t\\v\\u2028fault  '),
  locked: () => new Error('made-up fault'),
  stopped: () => new Stop('made-up fault', 130),
  blank: () => new Error(''),
  spaces: () => new Error('   '),
  cause: () => new Error('made-up', { cause: 'made-up cause' }),
  coded: () => new Error('made-up', { cause: { code: Object.create(null), message: 'made-up cause' } }),
}
if (mode === 'unreachable') globalThis.fetch = async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('made-up\\n\\tfault'), { code: 'MADE_UP_CODE' }) }) }
const BODY = Buffer.alloc(256 * 1024, 7)
const missing = mode === '404' || mode === 'caught'
const server = createServer(s => {
  s.on('error', () => {})
  s.once('data', () => {
    // the connection is in, and no answer comes before the throw
    if (mode === 'waiting') return setTimeout(fault, 100, 'made-up fault')
    if (mode === 'broken') {
      // undici's fault: the sink holds its first write until 200 ms after this end (2 s at most)
      s.write('HTTP/1.0 200 OK\\r\\n\\r\\n')
      return s.end(BODY, () => setTimeout(() => { ended = true; release() }, 200))
    }
    s.unref()
    s.write(missing ? 'HTTP/1.1 404 Not Found\\r\\nContent-Length: 0\\r\\n\\r\\n' : 'HTTP/1.1 200 OK\\r\\nContent-Length: ' + BODY.length + '\\r\\n\\r\\n')
    if (!missing) s.write(BODY)
  })
})
let ended = false
let held = null
const release = () => { const h = held; held = null; h?.() }
const sink = part => {
  const real = openPart(part)
  let first = true
  return new Writable({
    write(chunk, enc, done) {
      if (!first) return real.write(chunk, done)
      first = false
      note('part ' + existsSync(part))
      // a cause with no message: only the catch's own fold puts its text on one line
      if (mode === 'refuses') return done(new Error('made-up', { cause: 'made-up\\n  fault' }))
      if (mode === 'broken') {
        setTimeout(release, 2000)
        return real.write(chunk, err => { held = () => done(err); if (ended) release() })
      }
      real.write(chunk, err => {
        done(err)
        if (mode === 'locked') { fs.rmSync = () => fault('made-up refusal'); syncBuiltinESMExports() }
        if (THROWN[mode]) process.nextTick(() => { throw THROWN[mode]() })
        if (mode === 'twice') process.nextTick(() => { setImmediate(fault, 'made-up second fault'); fault('made-up fault') })
      })
    },
    final(done) { real.end(done) },
    destroy(err, done) { real.destroy(); done(err) },
  })
}
// the throw lands while the real check reads the .part
const check = async (part, sum) => {
  if (mode === 'check') process.nextTick(fault, 'made-up fault')
  await checkArchive(part, sum)
}
async function main() {
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  server.unref()
  const url = 'http://127.0.0.1:' + server.address().port + '/made-up.tar.gz'
  if (mode === 'refused') server.close()
  const sum = mode === 'sum' ? '0'.repeat(64) : createHash('sha256').update(BODY).digest('hex')
  try {
    await download({ id: 'made-up 1.0', size: BODY.length, url, sha256: sum }, join(dir, 'made-up.tar.gz'), { again: ${JSON.stringify(AGAIN)}, sink, check })
  } catch (err) {
    // a failed download caught, then a throw outside every promise: no download's
    if (mode !== 'caught') throw err
    return setImmediate(fault, 'made-up later')
  }
  note('landed')
  if (mode === 'after') setImmediate(fault, 'made-up\\nlater')
}
main().catch(ending)
`

// Runs node with `args` in `env`, leading a process group of its own, and waits for its end, 20 s at
// most: its exit code and stderr. Its group is killed whatever happens. No child here starts a program
// (the up case's spawn log holds that for `up`).
async function run(args, env) {
  const p = spawn(process.execPath, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let err = ''
  p.stdout.resume()
  p.stderr.on('data', d => { err += d })
  try {
    const r = await bounded(new Promise(done => { p.on('error', e => done({ code: null, err: String(e) })); p.on('close', code => done({ code, err })) }), 20000)
    assert.ok(!r.hung, `no end within 20 s: ${err}`)
    return r
  } finally {
    try { process.kill(-p.pid, 'SIGKILL') } catch {}
  }
}

// Runs the child in `mode` in a folder of its own: how it ended, what it printed, its notes, and the
// folder's files.
async function child(mode, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-download-spec-'))
  try {
    const program = join(dir, 'child.mjs')
    writeFileSync(program, CHILD)
    const files = join(dir, 'files')
    mkdirSync(files)
    const r = await run([program, files, mode], cleanEnv(dir, extra))
    const notes = existsSync(join(files, 'notes')) ? readFileSync(join(files, 'notes'), 'utf8') : ''
    return { ...r, notes, files: readdirSync(files).filter(f => f !== 'notes').sort() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// The one line on stderr: no second line, so no stack.
function onlyLine(err) {
  const lines = err.split('\n').filter(Boolean)
  assert.equal(lines.length, 1, err)
  return lines[0]
}

// One line on stderr, the download's own, naming `why`; no stack; exit 1; `files` left (none).
function brokenDownload(r, why = /.+/, files = []) {
  assert.equal(r.code, 1, r.err)
  onlyLine(r.err)
  const [, said] = /^could not fetch http:\/\/127\.0\.0\.1:\d+\/made-up\.tar\.gz: (.+); (.+)\n$/.exec(r.err) ?? []
  assert.match(said ?? '', why, r.err)
  assert.ok(r.err.trimEnd().endsWith(AGAIN), r.err)
  assert.deepEqual(r.files, files)
}

test("a download whose connection breaks while its writer is held (undici's own fault) ends with the could-not-fetch line and no .part, or lands whole", async t => {
  const r = await child('broken')
  assert.match(r.notes, /^part true$/m)
  if (r.code === 0) {
    // a Node whose undici does not fault: the whole file under its name
    assert.equal(r.err, '')
    assert.deepEqual(r.files, ['made-up.tar.gz'])
    t.diagnostic('end seen: landed whole (no fault on this Node)')
    return
  }
  brokenDownload(r)
  const thrown = /^uncaught (\S+) uncaughtException$/m.exec(r.notes)?.[1]
  t.diagnostic(`end seen: ${thrown ? `the handler's, ${thrown} thrown outside a promise` : "download's own catch, a body that rejected"}`)
})

test('a throw outside every promise during a download ends with one could-not-fetch line, its words on one line, exit 1 even for a stop, no .part, and the stack after it only with SKYGGN_GRAFANA_DEBUG, never for a stop', async () => {
  const r = await child('lines')
  assert.match(r.notes, /^part true$/m)
  brokenDownload(r, /^made-up fault$/)
  brokenDownload(await child('stopped', { SKYGGN_GRAFANA_DEBUG: '1' }), /^made-up fault$/)
  const d = await child('lines', { SKYGGN_GRAFANA_DEBUG: '1' })
  assert.equal(d.code, 1)
  assert.match(d.err.split('\n')[0], /^could not fetch http:\/\/127\.0\.0\.1:\d+\/made-up\.tar\.gz: made-up fault; /)
  assert.match(d.err, /^\s+at /m)
  assert.deepEqual(d.files, [])
})

test('a thrown value with no message or one of blanks only, or a cause that is no error or whose code has no text, still gives the could-not-fetch line one line of words', async () => {
  brokenDownload(await child('blank'), /^Error$/)
  brokenDownload(await child('spaces'), /\S/)
  brokenDownload(await child('cause'), /^made-up cause$/)
  brokenDownload(await child('coded'), /\S/)
})

test('when the handler cannot remove the .part, it still prints its one line and exits 1', async () => {
  brokenDownload(await child('locked'), /^made-up fault$/, ['made-up.tar.gz.part'])
})

test("a throw while the fetch waits for its answer, or while the sum of the .part is checked, is still the download's: the could-not-fetch line, no .part", async () => {
  brokenDownload(await child('waiting'), /^made-up fault$/)
  brokenDownload(await child('check'), /^made-up fault$/)
})

test('a fault that throws twice prints one line: the exit comes before the second throw', async () => {
  const r = await child('twice')
  brokenDownload(r, /^made-up fault$/)
  assert.doesNotMatch(r.err, /second/)
})

test("a throw after the download has landed, or after a failed one was caught, is no download's: one line of its own, exit 1, and the stack after it only with SKYGGN_GRAFANA_DEBUG", async () => {
  const r = await child('after')
  assert.equal(r.code, 1)
  assert.match(onlyLine(r.err), /^made-up later$/)
  assert.deepEqual(r.files, ['made-up.tar.gz'])
  const c = await child('caught')
  assert.equal(c.code, 1)
  assert.match(onlyLine(c.err), /^made-up later$/)
  const d = await child('after', { SKYGGN_GRAFANA_DEBUG: '1' })
  assert.match(d.err.split('\n')[0], /made-up later/)
  assert.match(d.err, /^\s+at /m)
})

test('a download that works, or fails by a rejection, ends by its own catch, its words on one line: landed whole, the sum line, the HTTP line, the refused line, a failed write, a failed fetch', async () => {
  const whole = await child('whole')
  assert.equal(whole.code, 0, whole.err)
  assert.equal(whole.err, '')
  assert.deepEqual(whole.files, ['made-up.tar.gz'])
  const sum = await child('sum')
  assert.equal(sum.code, 1)
  assert.match(onlyLine(sum.err), /made-up\.tar\.gz does not match its pinned sha256/)
  assert.deepEqual(sum.files, [])
  brokenDownload(await child('404'), /^HTTP 404$/)
  brokenDownload(await child('refused'), /^connect ECONNREFUSED 127\.0\.0\.1:\d+$/)
  brokenDownload(await child('refuses'), /^made-up fault$/)
  // a code the cause's words do not hold comes before them
  brokenDownload(await child('unreachable'), /^MADE_UP_CODE made-up fault$/)
})

test('the .part is there, and open, when its writer is made', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-download-spec-'))
  try {
    const part = join(dir, 'made-up.tar.gz.part')
    const w = openPart(part)
    assert.ok(existsSync(part))
    // opened before openPart returned: no open left on the thread pool
    assert.equal(w.pending, false)
    assert.equal(typeof w.fd, 'number')
    w.end('made-up')
    await finished(w)
    assert.equal(readFileSync(part, 'utf8'), 'made-up')
    // the next writer writes over a .part left there
    const next = openPart(part)
    next.end('new')
    await finished(next)
    assert.equal(readFileSync(part, 'utf8'), 'new')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// --- the command itself: the handler installed in scripts/grafana.mjs ---

// The command run with a preload, in a clean environment in a folder of its own: how it ended, what
// it printed on stderr, the .part files of its cache, and the programs it started (a preload notes
// them in HOME's `spawned`).
async function command(preload, args, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-download-spec-'))
  try {
    const file = join(dir, 'preload.mjs')
    writeFileSync(file, preload)
    const env = cleanEnv(dir, extra)
    const r = await run(['--import', pathToFileURL(file).href, CLI, ...args], env)
    const dl = join(env.SKYGGN_GRAFANA_CACHE, 'dl')
    const spawned = join(env.HOME, 'spawned')
    return { ...r, parts: existsSync(dl) ? readdirSync(dl).filter(f => f.endsWith('.part')) : [], spawned: existsSync(spawned) ? readFileSync(spawned, 'utf8') : '' }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// Once the command has loaded (its stdout listener is the last thing it sets before main runs).
const LOADED = 'const loaded = then => process.stdout.listenerCount(\'error\') ? then() : setImmediate(loaded, then)\n'
const throwing = value => `${LOADED}setImmediate(loaded, () => { throw ${value} })\n`

test("up's download: a throw outside every promise once the first bytes are in the .part ends with the could-not-fetch line, no stack, no .part, and no program started before", async () => {
  // fetch served from 127.0.0.1: the first 64 KiB, then the connection held open
  const preload = `import { appendFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { createServer } from 'node:net'
import { join } from 'node:path'
const cp = createRequire(import.meta.url)('node:child_process')
for (const k of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork']) { const real = cp[k]; cp[k] = (...a) => { appendFileSync(join(process.env.HOME, 'spawned'), k + ' ' + a[0] + '\\n'); return real(...a) } }
syncBuiltinESMExports()
const server = createServer(s => { s.on('error', () => {}); s.once('data', () => s.write('HTTP/1.0 200 OK\\r\\n\\r\\n' + 'x'.repeat(65536))) })
await new Promise(done => server.listen(0, '127.0.0.1', done))
server.unref()
const real = globalThis.fetch
globalThis.fetch = (url, options) => real('http://127.0.0.1:' + server.address().port + '/', options)
const dl = join(process.env.SKYGGN_GRAFANA_CACHE, 'dl')
const written = () => { try { return readdirSync(dl).some(f => f.endsWith('.part') && statSync(join(dl, f)).size > 0) } catch { return false } }
setInterval(() => { if (written()) throw new Error('made-up fault') }, 10).unref()
`
  const r = await command(preload, ['up'], { SKYGGN_GRAFANA_OFFSET: await freeOffset() })
  const line = onlyLine(r.err)
  assert.ok(line.startsWith(`could not fetch ${versionsOf()[0].url}: `), r.err)
  assert.match(line, /: made-up fault; .*\bup again$/)
  assert.equal(r.code, 1)
  assert.deepEqual(r.parts, [])
  assert.equal(r.spawned, '')
})

test('the command installs the handler as its first statement after its imports', () => {
  const rest = readFileSync(CLI, 'utf8').replace(/^(?:#!.*\n|\/\/.*\n|\s*\n|import\b[^;]*?\bfrom\s*'[^']*'\n)*/, '')
  assert.match(rest, /^process\.on\('uncaughtException', uncaught\)\n/)
})

test('the command: a rejection nobody handles prints one line, its words on one line, and exits 1', async () => {
  const r = await command(`${LOADED}setImmediate(loaded, () => Promise.reject(new Error('made\\nup')))\n`, ['help'])
  assert.match(onlyLine(r.err), /^made up$/)
  assert.equal(r.code, 1)
  // a reason that is no error comes as Node's own error, whose sentence names it
  const s = await command(`${LOADED}setImmediate(loaded, () => Promise.reject('made-up'))\n`, ['help'])
  assert.match(onlyLine(s.err), /rejected with the reason "made-up"/)
  assert.equal(s.code, 1)
})

test('the command: a thrown value with no message, one of blanks only, one whose message cannot be read, no text or no stack still ends with one line of words and exit 1', async () => {
  for (const [value, words] of [["new Error('')", /^Error$/], ["new Error('   ')", /\S/], ["{ get message() { throw new Error('made-up') } }", /^an error that cannot be printed$/], ['Object.create(null)', /\S/]]) {
    const r = await command(throwing(value), ['help'])
    assert.match(onlyLine(r.err), words, value)
    assert.equal(r.code, 1, value)
  }
  const text = await command(throwing("'made-up'"), ['help'], { SKYGGN_GRAFANA_DEBUG: '1' })
  assert.match(onlyLine(text.err), /^made-up$/)
  assert.equal(text.code, 1)
})

test("the command: a stop thrown outside every promise exits with the stop's own code, its line as it is and no stack, even with SKYGGN_GRAFANA_DEBUG", async () => {
  const stopThrown = `import { Stop } from ${JSON.stringify(DOWNLOAD)}\n${throwing("new Stop('made-up  stop', 130)")}`
  const r = await command(stopThrown, ['help'])
  assert.match(onlyLine(r.err), /made-up {2}stop/)
  assert.equal(r.code, 130)
  const d = await command(stopThrown, ['help'], { SKYGGN_GRAFANA_DEBUG: '1' })
  assert.equal(d.err, 'made-up  stop\n')
  assert.equal(d.code, 130)
})
