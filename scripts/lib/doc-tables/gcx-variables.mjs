// The block `gcx-variables`: the variables `cloud push`, `cloud learn` and `cloud files` refuse to run
// beside, from scripts/lib/grafana-cloud.mjs: GCX_VARIABLES, then gcx's runtime overrides,
// GRAFANA_OVERRIDES, each in the code's order.
//
//   read()      { gcx, overrides }
//   make(data)  the Markdown list

import { GCX_VARIABLES, GRAFANA_OVERRIDES } from '../grafana-cloud.mjs'

export const name = 'gcx-variables'

export const read = () => ({ gcx: GCX_VARIABLES, overrides: GRAFANA_OVERRIDES })

const listed = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
const ticked = names => names.map(n => `\`${n}\``)

export function make({ gcx, overrides }) {
  if (!gcx.length || !overrides.length) throw new Error('no variables to list')
  const twice = [...gcx, ...overrides].filter((n, i, all) => all.indexOf(n) !== i)
  if (twice.length) throw new Error(`named twice: ${twice.join(', ')}`)
  return [`- ${listed(ticked(gcx))}`, `- gcx's runtime overrides: ${listed(ticked(overrides))}`].join('\n')
}
