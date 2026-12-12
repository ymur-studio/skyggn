// The block `settings`: the mod's options as the manifest gives them, from `userConfig` in
// .claude-plugin/plugin.json: each key in its order, its default, its title, what it does in the
// manifest's words, and the values it offers.
//
//   read(root)   the manifest's userConfig
//   make(data)   the Markdown table
//   shown(value) a default as the table writes it: a number as it is, on or off, empty, or the word

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const name = 'settings'
export const SOURCE = join('.claude-plugin', 'plugin.json')

export const read = root => {
  const config = JSON.parse(readFileSync(join(root, SOURCE), 'utf8')).userConfig
  if (!config || typeof config !== 'object' || !Object.keys(config).length) throw new Error(`${SOURCE}: no userConfig`)
  return config
}

export function shown(value) {
  if (value === true) return 'on'
  if (value === false) return 'off'
  if (value === '') return 'empty'
  return String(value)
}

const cell = s => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
const listed = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0])

export function make(config) {
  const rows = Object.entries(config).map(([key, o]) => {
    for (const k of ['type', 'title', 'description']) if (typeof o[k] !== 'string' || !o[k]) throw new Error(`${SOURCE}: userConfig.${key} has no ${k}`)
    if (!('default' in o)) throw new Error(`${SOURCE}: userConfig.${key} has no default`)
    const values = Array.isArray(o.options) ? ` Values: ${listed(o.options.map(v => `\`${v}\``))}.` : ''
    return `| \`${key}\` | ${cell(shown(o.default))} | ${cell(o.title)} | ${cell(o.description)}${cell(values)} |`
  })
  return ['| Option | Default | Title | What it does |', '|---|---|---|---|', ...rows].join('\n')
}
