#!/usr/bin/env node
// The go stage, for scripts/ci.sh: checks the dashboards' Go code with the go on the PATH, offline
// from the module cache, keeps what each command said in .ci/go.log, and prints the stage it comes
// to as `status<TAB>why`. SKYGGN_WANT_GO=1 fails what would otherwise be skipped. go.mod and go.sum
// leave it as it found them: a command that changes either fails the stage, its bytes are put
// back, and no command runs after it.
//
//   node scripts/go-check.mjs [module folder] [log file]
//
// The module folder is the repo unless named, the log file .ci/go.log in it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { GO_ENV, MODULE_FILES, goFound, goLineOf, goStage, moduleChanges } from './lib/go-check.mjs'

const ROOT = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..')
const LOG = process.argv[3] || join(ROOT, '.ci/go.log')
const env = { ...process.env, ...GO_ENV }
const said = []

// go.mod and go.sum as the stage found them, before its first command: each file's bytes, or null
// when it is not there.
const bytesOf = file => {
  try {
    return readFileSync(join(ROOT, file))
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}
const bytesNow = () => Object.fromEntries(MODULE_FILES.map(file => [file, bytesOf(file)]))
const found = bytesNow()

// Thrown by run when a command changed go.mod or go.sum, after their bytes are put back.
class Changed {
  constructor(changed) {
    this.changed = changed
  }
}

// One command's answer, as the stage reads it, and its words kept for the log. A command that left
// go.mod or go.sum otherwise than the stage found them stops the stage, with what it changed.
function run(command, args, timeout) {
  const r = spawnSync(command, args, { cwd: ROOT, env, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024 })
  const answer = r.error?.code === 'ENOENT' ? { missing: true } : { code: r.error ? null : r.status, out: r.stdout ?? '', err: `${r.stderr ?? ''}${r.error && r.error.code !== 'ENOENT' ? `${r.error.message}\n` : ''}` }
  said.push(`$ ${command} ${args.join(' ')}\n${answer.missing ? 'not found\n' : `${answer.out}${answer.err}exit ${answer.code}\n`}`)
  const files = moduleChanges(found, bytesNow())
  if (files.length) {
    const notBack = []
    for (const { file } of files) {
      try {
        if (found[file] === null) rmSync(join(ROOT, file), { force: true })
        else writeFileSync(join(ROOT, file), found[file])
      } catch (err) {
        notBack.push(`${file}: ${err.message}`)
      }
    }
    if (!notBack.length && moduleChanges(found, bytesNow()).length) notBack.push('the bytes read back differ')
    throw new Changed({ by: [command, ...args.filter(a => !a.startsWith('-'))].join(' '), files, notBack: notBack.join('; ') })
  }
  return answer
}

function answers() {
  const version = run('go', ['version'], 30000)
  if (version.missing || version.code !== 0) return { version }
  const goLine = found['go.mod'] === null ? '' : goLineOf(found['go.mod'].toString('utf8'))
  const first = { version, goLine }
  // a stage the version or the go line decides runs nothing more
  if (goFound(first)) return first
  const download = run('go', ['mod', 'download', '-json'], 120000)
  if (download.code !== 0) return { ...first, download }
  const verify = run('go', ['mod', 'verify'], 120000)
  const root = run('go', ['env', 'GOROOT'], 30000)
  const gofmtBin = join(String(root.out ?? '').trim(), 'bin', process.platform === 'win32' ? 'gofmt.exe' : 'gofmt')
  const gofmt = root.code === 0 && existsSync(gofmtBin) ? run(gofmtBin, ['-l', 'cmd', 'internal'], 60000) : { missing: true }
  const vet = run('go', ['vet', './...'], 300000)
  const test = run('go', ['test', '-json', '-count=1', './...'], 600000)
  return { ...first, download, verify, gofmt, vet, test }
}

function answered() {
  try {
    return answers()
  } catch (err) {
    if (err instanceof Changed) return { changed: err.changed }
    throw err
  }
}

const { status, why } = goStage({ want: process.env.SKYGGN_WANT_GO === '1', ...answered() })
mkdirSync(dirname(LOG), { recursive: true })
writeFileSync(LOG, `${said.join('\n')}\n${status}: ${why}\n`)
console.log(`${status}\t${why}`)
