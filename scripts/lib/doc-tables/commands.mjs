// The block `commands`: the mod's commands, one item a line of what `/skyggn help` prints, from HELP in
// mod/hooks/register.tsx, read as source text (the file is TypeScript the engine loads, not one node imports).
//
//   read(root)   { help: [{ command, does }], helpOf }: HELP's lines but the version, and the command
//                whose `help` word prints them
//   make(data)   the Markdown: a list of each command and what it does, then the line that names the help.
//                A list, not a table: a hint's bars would split a table's cell.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const name = 'commands'
export const SOURCE = join('mod', 'hooks', 'register.tsx')

// HELP's lines as the source writes them, each a quoted string; the version line, a template that
// begins `skyggn ${`, is left out. A line this cannot read throws, naming it.
export function helpOf(source) {
  const body = source.match(/^const HELP = \[\n([\s\S]*?)\n\]\.join\('\\n'\)$/m)?.[1]
  if (body === undefined) throw new Error(`${SOURCE}: no const HELP = [ … ].join('\\n') to read`)
  const help = []
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(['`])((?:\\.|(?!\1).)*)\1,?$/)
    if (!m) throw new Error(`${SOURCE}: a HELP line this cannot read: ${line.trim()}`)
    if (m[1] === '`' && m[2].startsWith('skyggn ${')) continue
    if (m[2].includes('${')) throw new Error(`${SOURCE}: a HELP line with a value in it: ${m[2]}`)
    const text = m[2].replace(/\\(.)/g, '$1')
    const at = text.indexOf('  ')
    if (at < 1) throw new Error(`${SOURCE}: a HELP line with no two spaces after its command: ${text}`)
    help.push({ command: text.slice(0, at), does: text.slice(at).trim() })
  }
  return help
}

// The command whose handler answers its `help` word with HELP.
export function helpWordOf(source) {
  const found = [...source.matchAll(/on\('command\.run', \{ command: '([\w-]+)' \}[^\n]*\n(?:(?!\s*on\('command\.run')[^\n]*\n)*?\s*if \(arg === 'help'\) return \{ text: HELP \}/g)].map(m => m[1])
  if (found.length !== 1) throw new Error(`${SOURCE}: ${found.length} commands answer help with HELP, not one`)
  return found[0]
}

export const read = root => {
  const source = readFileSync(join(root, SOURCE), 'utf8')
  return { help: helpOf(source), helpOf: helpWordOf(source) }
}

const sentence = s => `${s}${/[.!?]$/.test(s) ? '' : '.'}`

export function make({ help, helpOf }) {
  return [
    ...help.map(h => `- \`${h.command}\`: ${sentence(h.does)}`),
    '',
    `\`/${helpOf} help\` prints these lines, then the running version.`,
  ].join('\n')
}
