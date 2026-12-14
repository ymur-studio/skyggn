// The block YAML the compose files and the configs under grafana/ are written in, read as YAML reads them: maps,
// lists of scalars and of maps, flow lists and flow maps, quotes, anchors, aliases and `<<` merges (a merge never
// replaces a key the map gives itself, wherever the merge stands, and of a list of merged maps the first wins). Enough
// for those files, and it refuses what it does not know (a tag, a block scalar, a key twice), so a reader of its
// result cannot pass on a misread. Pure.
//
//   composeYaml(text)   the document: maps as objects, lists as arrays, every scalar a string (null for a key
//                       with no value); throws, naming the line, for what it does not read

export function composeYaml(text) {
  const anchors = {}
  const lines = text.split('\n').map(l => l.replace(/\s+#.*$/, '').replace(/^#.*$/, '')).map((l, n) => ({ n: n + 1, indent: l.search(/\S/), text: l.trim() })).filter(l => l.text)
  let i = 0
  const alias = s => {
    if (!(s.slice(1) in anchors)) throw new Error(`no anchor ${s}`)
    return anchors[s.slice(1)]
  }
  // A flow list or map from where it starts in s: [value, where it ends]. A plain scalar in it ends at a comma or a
  // bracket, as YAML ends one there.
  const flow = (s, at) => {
    const skip = () => { while (s[at] === ' ') at++ }
    const close = s[at] === '[' ? ']' : '}'
    const out = close === ']' ? [] : {}
    at++
    for (skip(); s[at] !== close; skip()) {
      if (at >= s.length) throw new Error(`not read here: ${s}`)
      let key
      if (close === '}') {
        const m = /^([\w.\/-]+):\s+/.exec(s.slice(at))
        if (!m) throw new Error(`not read here: ${s}`)
        key = m[1]
        at += m[0].length
        if (key in out) throw new Error(`${key} twice in ${s}`)
      }
      let value
      if (s[at] === '[' || s[at] === '{') [value, at] = flow(s, at)
      else if (s[at] === '"' || s[at] === "'") {
        const end = s.indexOf(s[at], at + 1)
        if (end < 0) throw new Error(`not read here: ${s}`)
        value = s.slice(at + 1, end)
        at = end + 1
      } else {
        const end = s.slice(at).search(/[,[\]{}]/)
        const raw = s.slice(at, end < 0 ? s.length : at + end).trim()
        if (!raw || /^[&!|>]/.test(raw)) throw new Error(`not read here: ${s}`)
        value = raw.startsWith('*') ? alias(raw) : raw
        at = end < 0 ? s.length : at + end
      }
      if (close === ']') out.push(value)
      else out[key] = value
      skip()
      if (s[at] === ',') at++
      else if (s[at] !== close) throw new Error(`not read here: ${s}`)
    }
    return [out, at + 1]
  }
  const scalar = raw => {
    const s = raw.trim()
    if (/^".*"$/.test(s) || /^'.*'$/.test(s)) return s.slice(1, -1)
    if (s.startsWith('*')) return alias(s)
    if (s.startsWith('[') || s.startsWith('{')) {
      const [value, end] = flow(s, 0)
      if (s.slice(end).trim()) throw new Error(`not read here: ${s}`)
      return value
    }
    if (/^[\]}&|>!]/.test(s)) throw new Error(`not read here: ${s}`)
    return s
  }
  const KEY = /^([\w.\/<-]+):(?:\s+(.*))?$/
  function block(indent) {
    if (lines[i].text.startsWith('- ')) {
      const list = []
      while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('- ')) {
        const item = lines[i].text.slice(2).trim()
        // an item that begins with a key is a map: its first key on the dash's line, the rest under it
        if (KEY.test(item)) {
          lines[i] = { ...lines[i], indent: indent + 2, text: item }
          list.push(block(indent + 2))
        } else list.push(scalar(lines[i++].text.slice(2)))
      }
      return list
    }
    const map = {}
    let merged
    while (i < lines.length && lines[i].indent === indent && !lines[i].text.startsWith('- ')) {
      const { text: t, n } = lines[i]
      const m = KEY.exec(t)
      if (!m) throw new Error(`line ${n}: not read here: ${t}`)
      i++
      let value
      let anchor
      let rest = m[2] ?? ''
      if (rest.startsWith('&')) [anchor, rest] = [rest.slice(1).split(/\s+/)[0], rest.slice(1).split(/\s+/).slice(1).join(' ')]
      if (rest === '') value = i < lines.length && lines[i].indent > indent ? block(lines[i].indent) : null
      else value = scalar(rest)
      if (anchor) anchors[anchor] = value
      if (m[1] === '<<') {
        if (merged) throw new Error(`line ${n}: << twice`)
        merged = Array.isArray(value) ? value : [value]
        if (!merged.every(v => v && typeof v === 'object' && !Array.isArray(v))) throw new Error(`line ${n}: << merges what is no map`)
      } else {
        if (m[1] in map) throw new Error(`line ${n}: ${m[1]} twice`)
        map[m[1]] = value
      }
    }
    // the merged keys last, each only where the map gives none of its own and no earlier merged map gave it
    for (const from of merged ?? []) for (const [k, v] of Object.entries(from)) if (!(k in map)) map[k] = v
    return map
  }
  const doc = block(0)
  if (i !== lines.length) throw new Error(`line ${lines[i].n}: not read here`)
  return doc
}
