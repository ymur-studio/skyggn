// The license, file by file:
// - LICENSE: its sha256 is the digest written below, that of the Apache-2.0 text (LICENSE-2.0.txt, with its
//   leading blank line); NOTICE starts with skyggn and its copyright line.
// - .claude-plugin/plugin.json: Apache-2.0, the public author, and the repository as its homepage and repository.
// - package.json: the name skyggn, Apache-2.0, private, the repository, and the Node floor.
// - package-lock.json: its root's name and Apache-2.0, and package.json's engines and devDependencies. A lock
//   names no author and no repository, so none is asked of it.
// - Every manifest (any plugin.json or package.json, nested ones and the fixture's too, and the lock's root): no
//   license but Apache-2.0 under `license` or the key's British spelling, no `licenses` list in either spelling, and
//   no person but the public author under `author`, `contributors` or `maintainers`.
// - README.md: its last section, License, links LICENSE and NOTICE and names Apache-2.0, outside an HTML comment or
//   block, a fenced or indented code block and inline code (readmeProse says how each is told).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')

// The sha256 of the Apache-2.0 text, LICENSE-2.0.txt with its leading blank line: what LICENSE's bytes are held to.
export const LICENSE_SHA256 = 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30'
const SPDX = 'Apache-2.0'
const REPO = 'https://github.com/ymur-studio/skyggn'
const AUTHOR = { name: 'ymur-dev', url: 'https://github.com/ymur-dev' }
const NODE = '>=22.18'
// The other license the plants name, and a license's noun in its British spelling (a `c`
// for the `s` after `licen`, in any case), for the plants and keys that hold this spec to both spellings.
const uk = s => s.replace(/(icen)s(es?)(?![a-z])/gi, (_, a, b) => `${a}${a === 'ICEN' ? 'C' : 'c'}${b}`)
const OTHER = 'MIT'

// Every file of a tree, as bytes: not node_modules, .git, .ci or the engine's types. A session writes those types in
// .claude-plugin/types, and in mod/.claude-plugin/types when it loads mod/ alone.
const SKIP = new Set(['node_modules', '.git', '.ci'])
const TYPES = new Set(['.claude-plugin/types', 'mod/.claude-plugin/types'])
function treeFiles(root = ROOT) {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name)
    const rel = relative(root, p)
    if (SKIP.has(e.name) || TYPES.has(rel) || e.isSymbolicLink()) return []
    return e.isDirectory() ? walk(p) : [rel]
  })
  return new Map(walk(root).map(f => [f, readFileSync(join(root, f))]))
}

const json = (files, f) => {
  try { return JSON.parse(files.get(f).toString('utf8')) } catch { return null }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// A manifest: any plugin.json or package.json, at any depth.
const MANIFEST = /(?:^|\/)(?:plugin|package)\.json$/
const ROOTS = ['.claude-plugin/plugin.json', 'package.json']
// The public author, as an object (its name, and its url if any) or as npm's one-string form.
const isAuthor = p => typeof p === 'string'
  ? p === AUTHOR.name || p === `${AUTHOR.name} (${AUTHOR.url})`
  : !!p && typeof p === 'object' && !Array.isArray(p) && p.name === AUTHOR.name && Object.keys(p).every(k => k === 'name' || (k === 'url' && p.url === AUTHOR.url))
// What one manifest names wrong of licenses and people: a key is absent, or holds Apache-2.0 or the public author.
export function manifestWrong(f, m) {
  if (!m || typeof m !== 'object') return ROOTS.includes(f) || f === 'package-lock.json' ? [] : [`${f}: not read`]
  const out = []
  // the lock's root license is held above, by its own line
  for (const k of f === 'package-lock.json' ? ['license'] : ['license', uk('license')]) if (k in m && m[k] !== SPDX) out.push(`${f}: ${k} ${JSON.stringify(m[k])}`)
  for (const k of ['licenses', uk('licenses')]) if (k in m) out.push(`${f}: ${k}`)
  if ('author' in m && !isAuthor(m.author)) out.push(`${f}: author ${JSON.stringify(m.author)}`)
  for (const k of ['contributors', 'maintainers']) if (k in m && !(Array.isArray(m[k]) && m[k].every(isAuthor))) out.push(`${f}: ${k} ${JSON.stringify(m[k])}`)
  return out
}

// Markdown with what is not prose taken out: HTML comments; fenced blocks (``` or ~~~, to a close at most three
// columns past the margin the fence opened at, or to the end); HTML blocks, in whose lines Markdown is not read (<pre>,
// <script>, <style> or <textarea> to its close tag, a block tag such as <div> or <p>, or a lone open or close tag after
// a blank line, to the next blank line); indented code blocks (four spaces or a tab past the margin, after a blank
// line), whose margin in a list item is its text's column, so a list item's paragraph indented under it is prose; and
// inline code, its backticks paired within one paragraph (a blank line or a heading ends it) and only with a run of
// the same length. A list item ends at a line left of its margin, unless that line carries on the item's paragraph (no
// blank line before it, and no heading, fence, rule, quote, HTML block or list item that would end a paragraph); a
// fence inside the item ends with it.
const RAW = /^ {0,3}<(pre|script|style|textarea)(?=[\s>]|$)/i
const BLOCK = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[\s/>]|$)/i
const LONE_TAG = /^ {0,3}(?:<[A-Za-z][\w-]*(?:\s[^<>]*)?\/?>|<\/[A-Za-z][\w-]*\s*>)\s*$/
const RULE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/
// what ends a paragraph, so a line left of a list item's margin is no lazy line of it
const ENDS_PARAGRAPH = l => /^ {0,3}(?:#{1,6}(?:[ \t]|$)|`{3,}|~{3,}|>|(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$))/.test(l) || RULE.test(l) || RAW.test(l) || BLOCK.test(l)
export function readmeProse(text) {
  const lines = text.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split('\n')
  const width = l => [...l.match(/^[ \t]*/)[0]].reduce((n, c) => (c === '\t' ? n + 4 - (n % 4) : n + 1), 0)
  let fence = null
  let raw = null
  let html = false
  let indented = false
  let item = null
  let para = false
  let blank = true
  const kept = lines.map(l => {
    const was = blank
    blank = l.trim() === ''
    if (raw) { if (raw.test(l)) raw = null; return '' }
    if (html) { html = !blank; return '' }
    const at = blank ? 0 : width(l)
    if (fence) {
      if (blank || at >= fence.margin) {
        if (at - fence.margin <= 3 && new RegExp(`^[ \\t]*${fence.mark[0]}{${fence.mark.length},}\\s*$`).test(l)) fence = null
        return ''
      }
      // left of the margin it opened at: the list item ends, and the fence in it
      fence = null
      item = null
    }
    if (blank) { para = false; return l }
    // a list item's margin: the column its text starts at; a line under it at that margin or past it is inside it,
    // and a line left of it ends it but a lazy line of its paragraph
    if (item !== null && at < item && (was || !para || ENDS_PARAGRAPH(l))) item = null
    const margin = item !== null && at >= item ? item : 0
    if (at - margin >= 4 && (indented || was)) { indented = true; para = false; return '' }
    indented = false
    para = true
    if (at - margin > 3) return l
    const open = l.trimStart().match(/^(`{3,}|~{3,})/)
    if (open) { fence = { mark: open[1], margin }; para = false; return '' }
    const rawOpen = l.trimStart().match(RAW)
    if (rawOpen) { if (!new RegExp(`</${rawOpen[1]}>`, 'i').test(l)) raw = new RegExp(`</${rawOpen[1]}>`, 'i'); para = false; return '' }
    if (BLOCK.test(l.trimStart()) || (was && LONE_TAG.test(l.trimStart()))) { html = true; para = false; return '' }
    if (/^#{1,6}(?:[ \t]|$)/.test(l.trimStart()) || RULE.test(l.trimStart())) { para = false; return l }
    const li = l.match(/^([ \t]*)([-+*]|\d{1,9}[.)])( {1,4}|\t)(?=\S)/)
    if (li) item = width(li[1]) + li[2].length + width(li[3])
    return l
  })
  return kept.join('\n').replace(/(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n|\n {0,3}#{1,6}(?:[ \t\n]|$))[\s\S])*?(?<!`)\1(?!`)/g, '')
}

// What is wrong with the license across the files given (a Map of path to bytes): one line each.
export function licenseWrong(files) {
  const out = []
  const license = files.get('LICENSE')
  if (!license) out.push('LICENSE: missing')
  else {
    const sum = createHash('sha256').update(license).digest('hex')
    if (sum !== LICENSE_SHA256) out.push(`LICENSE: sha256 ${sum}, not ${LICENSE_SHA256}`)
  }
  const notice = files.get('NOTICE')?.toString('utf8')
  if (!notice) out.push('NOTICE: missing')
  else if (!notice.startsWith('skyggn\nCopyright 2026 The skyggn Authors\n')) out.push('NOTICE: does not start with skyggn and its copyright line')

  const plugin = json(files, '.claude-plugin/plugin.json')
  if (!plugin) out.push('.claude-plugin/plugin.json: not read')
  else {
    if (plugin.license !== SPDX) out.push(`.claude-plugin/plugin.json: license ${JSON.stringify(plugin.license)}`)
    if (!same(plugin.author, AUTHOR)) out.push(`.claude-plugin/plugin.json: author ${JSON.stringify(plugin.author)}`)
    for (const k of ['homepage', 'repository']) if (plugin[k] !== REPO) out.push(`.claude-plugin/plugin.json: ${k} ${JSON.stringify(plugin[k])}`)
  }
  const pkg = json(files, 'package.json')
  if (!pkg) out.push('package.json: not read')
  else {
    if (pkg.name !== 'skyggn') out.push(`package.json: name ${JSON.stringify(pkg.name)}`)
    if (pkg.private !== true) out.push(`package.json: private ${JSON.stringify(pkg.private)}, not true`)
    if (pkg.license !== SPDX) out.push(`package.json: license ${JSON.stringify(pkg.license)}`)
    if (pkg.repository?.url !== `${REPO}.git`) out.push(`package.json: repository ${JSON.stringify(pkg.repository)}`)
    if (pkg.engines?.node !== NODE) out.push(`package.json: engines ${JSON.stringify(pkg.engines)}`)
  }
  const lock = json(files, 'package-lock.json')
  if (!lock) out.push('package-lock.json: not read')
  else {
    const root = lock.packages?.[''] ?? {}
    if (lock.name !== 'skyggn' || root.name !== 'skyggn') out.push(`package-lock.json: name ${JSON.stringify(lock.name)}, its root's ${JSON.stringify(root.name)}`)
    if (root.license !== SPDX) out.push(`package-lock.json: its root's license ${JSON.stringify(root.license)}`)
    if (pkg && !same(root.engines, pkg.engines)) out.push('package-lock.json: its root\'s engines are not package.json\'s')
    if (pkg && !same(root.devDependencies, pkg.devDependencies)) out.push('package-lock.json: its root\'s devDependencies are not package.json\'s')
  }

  // every manifest, and the lock's root: no license but this one, and no person but the public author
  const manifests = [...files.keys()].filter(f => MANIFEST.test(f)).map(f => [f, json(files, f)])
  if (lock) manifests.push(['package-lock.json', lock.packages?.[''] ?? {}])
  for (const [f, m] of manifests) out.push(...manifestWrong(f, m))

  // the README read with its HTML comments and blocks, fenced and indented code blocks and inline code taken out, so a
  // link kept only in one of them is not a link
  const readme = readmeProse(files.get('README.md')?.toString('utf8') ?? '')
  const at = readme.search(/^## License$/m)
  const section = at < 0 ? '' : readme.slice(at)
  if (at < 0) out.push('README.md: no ## License section')
  else if (/^## /m.test(section.slice(3))) out.push('README.md: ## License is not its last section')
  for (const link of ['[LICENSE](LICENSE)', '[NOTICE](NOTICE)', SPDX]) if (at >= 0 && !section.includes(link)) out.push(`README.md: ## License does not hold ${link}`)
  return [...new Set(out)]
}

const FILES = treeFiles()
const BASE = licenseWrong(FILES)
// A plant's lines are those it adds to the tree's own, so a fault in the tree fails only the test
// of its kind, not every plant below.
// Each line of the tree's own goes to one test by its kind, and a line of no other kind to the
// manifests-and-words test, so none is left unasked.
const kind = l => /^(LICENSE|NOTICE): /.test(l) ? 'license' : /^README\.md: /.test(l) ? 'readme'
  : /^(\.claude-plugin\/plugin\.json|package\.json|package-lock\.json): /.test(l) ? 'manifest' : 'others'
const ofKind = k => BASE.filter(l => kind(l) === k)
const added = lines => lines.filter(l => !BASE.includes(l))
const plant = (file, from, to) => {
  const files = new Map(FILES)
  const text = files.get(file).toString('utf8')
  assert.ok(text.includes(from), `${file} holds ${from}`)
  files.set(file, Buffer.from(text.replace(from, to)))
  return added(licenseWrong(files))
}
// A manifest edited as JSON: parsed, changed by `fn`, and written back in the file's own indent, so where a key sits
// in the tree's text (a key put after it, a key of the same name twice) never masks a fault. A key `put` adds goes
// last in its object; the lock's root is its `packages['']`. `lineIn` is the line a text holds a fragment at.
const edited = (file, fn) => {
  const text = FILES.get(file).toString('utf8')
  const m = JSON.parse(text)
  fn(m)
  return JSON.stringify(m, null, text.match(/\n([ \t]+)"/)?.[1] ?? 2) + (text.endsWith('\n') ? '\n' : '')
}
const withText = (file, text) => added(licenseWrong(new Map(FILES).set(file, Buffer.from(text))))
const edit = (file, fn) => withText(file, edited(file, fn))
const put = (o, keys) => { for (const [k, v] of Object.entries(keys)) { delete o[k]; o[k] = v } }
const atEnd = (file, keys) => edit(file, m => put(file === 'package-lock.json' ? m.packages[''] : m, JSON.parse(`{${keys}}`)))
const lineIn = (text, s) => text.split('\n').findIndex(l => l.includes(s)) + 1
const without = file => { const files = new Map(FILES); files.delete(file); return added(licenseWrong(files)) }

test('LICENSE is the Apache-2.0 text byte for byte, and NOTICE stands beside it', () => {
  assert.deepEqual(ofKind('license'), [])
  // planted: one byte changed, the leading blank line dropped, either file gone
  const license = FILES.get('LICENSE').toString('utf8')
  const changed = sum => [`LICENSE: sha256 ${sum}, not ${LICENSE_SHA256}`]
  const sumOf = t => createHash('sha256').update(t).digest('hex')
  const oneByte = license.replace('Version 2.0', 'Version 2.1')
  assert.deepEqual(plant('LICENSE', 'Version 2.0', 'Version 2.1'), changed(sumOf(oneByte)))
  assert.deepEqual(plant('LICENSE', '\n', ''), changed(sumOf(license.slice(1))))
  assert.deepEqual(without('LICENSE'), ['LICENSE: missing'])
  assert.deepEqual(without('NOTICE'), ['NOTICE: missing'])
  assert.deepEqual(plant('NOTICE', 'The skyggn Authors', 'skyggn\'s author'), ['NOTICE: does not start with skyggn and its copyright line'])
})

test('plugin.json says Apache-2.0, the public author and the repository; package.json Apache-2.0, private and the repository; the lock\'s root Apache-2.0 and package.json\'s engines and devDependencies', () => {
  const plugin = '.claude-plugin/plugin.json'
  assert.deepEqual(ofKind('manifest'), [])
  const other = edited(plugin, m => { m.license = OTHER })
  assert.deepEqual(withText(plugin, other), [`${plugin}: license "${OTHER}"`])
  assert.deepEqual(edit(plugin, m => { m.author.name = 'A Person' }), [`${plugin}: author {"name":"A Person","url":"https://github.com/ymur-dev"}`])
  assert.deepEqual(edit(plugin, m => { m.homepage = `${REPO}s` }), [`${plugin}: homepage "${REPO}s"`])
  assert.deepEqual(edit('package.json', m => { m.private = false }), ['package.json: private false, not true'])
  assert.deepEqual(edit('package.json', m => { m.private = 'true' }), ['package.json: private "true", not true'])
  assert.deepEqual(edit('package.json', m => { delete m.name }), ['package.json: name undefined'])
  assert.deepEqual(edit('package.json', m => { m.engines.node = '>=22' }), ['package.json: engines {"node":">=22"}', 'package-lock.json: its root\'s engines are not package.json\'s'])
  assert.deepEqual(edit('package-lock.json', m => { delete m.packages[''].license }), ['package-lock.json: its root\'s license undefined'])
  assert.deepEqual(edit('package-lock.json', m => { delete m.packages[''].name }), ['package-lock.json: name "skyggn", its root\'s undefined'])
  assert.deepEqual(edit('package.json', m => { m.devDependencies.typescript = '^7.0.3' }), ['package-lock.json: its root\'s devDependencies are not package.json\'s'])
  // planted: a person beside or in place of the public author, in each field of each manifest and in the lock's root
  const pat = '"Pat Example"'
  assert.deepEqual(atEnd('package.json', `"author": ${pat}`), [`package.json: author ${pat}`])
  assert.deepEqual(atEnd('package.json', `"author": { "name": ${pat}, "email": "pat@example.com" }`), [`package.json: author {"name":${pat},"email":"pat@example.com"}`])
  assert.deepEqual(atEnd('package.json', `"contributors": [${pat}]`), [`package.json: contributors [${pat}]`])
  assert.deepEqual(atEnd('package.json', `"maintainers": [{ "name": ${pat} }]`), [`package.json: maintainers [{"name":${pat}}]`])
  assert.deepEqual(atEnd(plugin, `"contributors": [{ "name": ${pat} }]`), [`${plugin}: contributors [{"name":${pat}}]`])
  assert.deepEqual(atEnd(plugin, `"maintainers": ${pat}`), [`${plugin}: maintainers ${pat}`])
  assert.deepEqual(atEnd(plugin, `"contributors": [{ "name": "ymur-dev" }, { "name": ${pat} }]`), [`${plugin}: contributors [{"name":"ymur-dev"},{"name":${pat}}]`])
  assert.deepEqual(atEnd('package-lock.json', `"author": ${pat}`), [`package-lock.json: author ${pat}`])
  // planted: the public name with a person's address, or with another url, in each field and form
  const email = '"pat@example.com"'
  for (const who of [`{ "name": "ymur-dev", "email": ${email} }`, '{ "name": "ymur-dev", "url": "https://example.com/pat" }', '{ "name": "ymur-dev", "url": "https://github.com/ymur-dev", "email": "pat@example.com" }', '"ymur-dev <pat@example.com>"', '"ymur-dev <pat@example.com> (https://github.com/ymur-dev)"', '"ymur-dev (https://example.com/pat)"']) {
    const said = JSON.stringify(JSON.parse(who))
    assert.deepEqual(atEnd('package.json', `"author": ${who}`), [`package.json: author ${said}`], who)
    assert.deepEqual(atEnd('package.json', `"contributors": ["ymur-dev", ${who}]`), [`package.json: contributors ["ymur-dev",${said}]`], who)
    assert.deepEqual(atEnd(plugin, `"maintainers": [${who}]`), [`${plugin}: maintainers [${said}]`], who)
    assert.deepEqual(atEnd('package-lock.json', `"contributors": [${who}]`), [`package-lock.json: contributors [${said}]`], who)
  }
  assert.deepEqual(edit(plugin, m => { m.author.email = JSON.parse(email) }), [`${plugin}: author {"name":"ymur-dev","url":"https://github.com/ymur-dev","email":"pat@example.com"}`])
  // planted: a license under the British keys, beside the right one
  assert.deepEqual(atEnd('package.json', `"${uk('license')}": "GPL-3.0"`), [`package.json: ${uk('license')} "GPL-3.0"`])
  assert.deepEqual(atEnd(plugin, `"${uk('licenses')}": ["${SPDX}"]`), [`${plugin}: ${uk('licenses')}`])
  // valid: the public author in every field and form, and the British key naming this license
  for (const who of ['"ymur-dev"', '"ymur-dev (https://github.com/ymur-dev)"', '{ "name": "ymur-dev" }', '{ "name": "ymur-dev", "url": "https://github.com/ymur-dev" }'])
    assert.deepEqual(atEnd('package.json', `"author": ${who},\n  "contributors": [${who}],\n  "maintainers": [${who}],\n  "${uk('license')}": "${SPDX}"`), [], who)
})

test('every nested manifest names no license but Apache-2.0 and no person but the public author', () => {
  const fixture = 'scripts/fixtures/backdrop-probe/.claude-plugin/plugin.json'
  assert.deepEqual(ofKind('others'), [])
  assert.equal(json(FILES, fixture).license, SPDX)
  // planted: the fixture back to the other license, under each key; a person in it; a manifest that is not JSON
  const back = edited(fixture, m => { m.license = OTHER })
  assert.deepEqual(withText(fixture, back), [`${fixture}: license "${OTHER}"`])
  assert.deepEqual(edit(fixture, m => { delete m.license; put(m, { licenses: [SPDX] }) }), [`${fixture}: licenses`])
  const british = edited(fixture, m => { delete m.license; put(m, { [uk('license')]: 'ISC' }) })
  assert.deepEqual(withText(fixture, british), [`${fixture}: ${uk('license')} "ISC"`])
  assert.deepEqual(edit(fixture, m => { delete m.license; put(m, { [uk('licenses')]: [] }) }), [`${fixture}: ${uk('licenses')}`])
  assert.deepEqual(atEnd(fixture, `"author": "Pat Example"`), [`${fixture}: author "Pat Example"`])
  assert.deepEqual(atEnd(fixture, `"maintainers": ["Pat Example"]`), [`${fixture}: maintainers ["Pat Example"]`])
  // the public name with a person's address or another url, in the fixture's author and a contributors list
  assert.deepEqual(atEnd(fixture, `"author": { "name": "ymur-dev", "email": "pat@example.com" }`), [`${fixture}: author {"name":"ymur-dev","email":"pat@example.com"}`])
  assert.deepEqual(atEnd(fixture, `"contributors": [{ "name": "ymur-dev", "url": "https://example.com/pat" }]`), [`${fixture}: contributors [{"name":"ymur-dev","url":"https://example.com/pat"}]`])
  assert.deepEqual(atEnd(fixture, `"author": "ymur-dev <pat@example.com>"`), [`${fixture}: author "ymur-dev <pat@example.com>"`])
  // valid: the fixture with the public author in its object form
  assert.deepEqual(atEnd(fixture, `"author": { "name": "ymur-dev", "url": "https://github.com/ymur-dev" }`), [])
  assert.deepEqual(plant(fixture, '{', '{,'), [`${fixture}: not read`])
  const nested = new Map(FILES).set('scripts/fixtures/x/package.json', Buffer.from('{ "name": "x", "contributors": ["Pat Example"] }'))
  assert.deepEqual(added(licenseWrong(nested)), ['scripts/fixtures/x/package.json: contributors ["Pat Example"]'])
  assert.deepEqual(edit(fixture, m => { delete m.license }), [])
})

test('the README\'s last section, License, points at LICENSE and NOTICE outside an HTML comment or block, a code block and inline code', () => {
  assert.deepEqual(ofKind('readme'), [])
  // Each plant writes the License section whole, the README's text before it kept: so how the tree's own section is
  // written never masks a fault a plant puts there, nor turns a valid plant red.
  const readme = FILES.get('README.md').toString('utf8')
  const at = readme.search(/^## License$/m)
  const head = at < 0 ? `${readme}\n` : readme.slice(0, at)
  const license = s => added(licenseWrong(new Map(FILES).set('README.md', Buffer.from(`${head}${s}\n`))))
  const links = 'see [LICENSE](LICENSE) and [NOTICE](NOTICE).'
  const section = s => license(`## License\n\nApache-2.0: ${s}`)
  const both = ['README.md: ## License does not hold [LICENSE](LICENSE)', 'README.md: ## License does not hold [NOTICE](NOTICE)']
  assert.deepEqual(section(links), [])
  assert.deepEqual(section('see <!-- [LICENSE](LICENSE) and [NOTICE](NOTICE) -->.'), both)
  assert.deepEqual(license(`<!--\n## License\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  assert.deepEqual(section('see <!-- a note --> [LICENSE](LICENSE) and [NOTICE](NOTICE).'), [])
  assert.deepEqual(section('see LICENSE and [NOTICE](NOTICE).'), ['README.md: ## License does not hold [LICENSE](LICENSE)'])
  assert.deepEqual(section('see [LICENSE](LICENSE) and NOTICE.'), ['README.md: ## License does not hold [NOTICE](NOTICE)'])
  assert.deepEqual(license(`## License\n\n${links}`), [`README.md: ## License does not hold ${SPDX}`])
  // planted: the heading in its British spelling
  assert.deepEqual(license(`## ${uk('License')}\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  assert.deepEqual(license(`## License\n\nText.\n\n## Later\n\nApache-2.0: ${links}`), ['README.md: ## License is not its last section'])
  // planted: the links kept only in a fenced block (either fence), inline code or an indented block
  assert.deepEqual(section(`see below.\n\n\`\`\`\n${links}\n\`\`\``), both)
  assert.deepEqual(section(`see below.\n\n~~~text\n${links}\n~~~`), both)
  assert.deepEqual(section(`see \`${links}\``), both)
  assert.deepEqual(section(`see \`\`[LICENSE](LICENSE)\`\` and \`[NOTICE](NOTICE)\`.`), both)
  assert.deepEqual(section(`see below.\n\n    ${links}`), both)
  assert.deepEqual(section(`see below.\n\n\t${links}`), both)
  assert.deepEqual(license(`\`\`\`\n## License\n\nApache-2.0: ${links}`), ['README.md: no ## License section'])
  // planted: two lone backticks in two paragraphs, around a later section, paired in neither; the links only in an
  // HTML block (<pre>, a block tag, a lone tag after a blank line); the links in a list item's code block
  const tick = '`'
  const later = ['README.md: ## License is not its last section']
  assert.deepEqual(section(`${links} A lone ${tick} here.\n\n## Later\n\nAnother lone ${tick} there.`), later)
  assert.deepEqual(section(`${links} A lone ${tick} here.\n## Later\nAnother lone ${tick} there.`), later)
  assert.deepEqual(section(`${links} Two ${tick}${tick} here.\n\n## Later\n\nOne ${tick} there.`), later)
  assert.deepEqual(section(`see below.\n\n<pre>\n${links}\n</pre>`), both)
  assert.deepEqual(section(`see below.\n\n<PRE class="x">${links}</PRE>`), both)
  assert.deepEqual(section(`see below.\n\n<textarea>\n\n${links}\n\n</textarea>`), both)
  assert.deepEqual(section(`see below.\n\n<div>\n${links}\n</div>`), both)
  assert.deepEqual(section(`see below.\n\n<p align="center">${links}</p>`), both)
  assert.deepEqual(section(`see below.\n\n<span>\n${links}\n</span>`), both)
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n      ${links}`), both)
  assert.deepEqual(section(`see below.\n\n1. the license and its notice:\n\n       ${links}`), both)
  // valid: a list item's paragraph indented under it, a lone backtick in a paragraph of its own, an HTML block
  // closed by a blank line before the links, a tag inside a paragraph
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n1. the license and its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`A lone ${tick} here.\n\n${links} Another ${tick} there.`), [])
  assert.deepEqual(section(`see below.\n\n<div>\nthe license\n</div>\n\n${links}`), [])
  assert.deepEqual(section(`see <b>both</b>:\n<span>${links}</span>`), [])
  // planted: a list item ended, with no blank line, by a heading, a rule, a fence, a quote or an HTML block, then the
  // links in an indented code block; a fence closed only by a fence line five columns in; a fence inside a list item,
  // four columns in
  for (const block of ['### Its terms', '***', '* * *', '```\nx\n```', '> a quote', '<div>\n</div>'])
    assert.deepEqual(section(`see below.\n\n- the license and its notice\n${block}\n\n    ${links}`), both, block)
  assert.deepEqual(section(`see below.\n\n\`\`\`\nnote\n     \`\`\`\n${links}`), both)
  assert.deepEqual(section(`see below.\n\n- the license and its notice:\n\n    \`\`\`\n    x\n\n    ${links}\n    \`\`\``), both)
  // planted: a list item's indented code, heading or fence, then a line left of its margin, which ends the item, then
  // the links in an indented code block
  for (const inner of ['\n      code', '  ## inner', '\n  ```\n  x\n  ```'])
    assert.deepEqual(section(`see below.\n\n- the item\n${inner}\nleft\n\n    ${links}`), both, inner)
  // valid: a lazy line of a list item's paragraph, then a paragraph of it indented under it; a fence in a list item
  // closed at its margin; a fence ended with its list item by a line left of the margin; a one-line <pre> closed on its
  // line; runs of backticks of two lengths, paired with none
  assert.deepEqual(section(`see below.\n\n- the license\nand its notice:\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n1. an example:\n\n   ~~~\n   x\n   ~~~\n\n${links}`), [])
  assert.deepEqual(section(`see below.\n\n- an example:\n\n  \`\`\`\n  x\n\n${links}`), [])
  assert.deepEqual(section(`see below.\n\n1.  an example:\n\n    \`\`\`\n    x\n    \`\`\`\n\n    ${links}`), [])
  assert.deepEqual(section(`see below.\n\n<pre>x</pre>\n\n${links}`), [])
  assert.deepEqual(section(`Two ${tick}${tick} here, ${links} One ${tick} there.`), [])
  // valid: a fence closed before the links, a heading in a fence after them, and inline code beside them
  assert.deepEqual(section(`\`skyggn\`: ${links}\n\n\`\`\`\n## not a heading\n\`\`\``), [])
  assert.deepEqual(license(`\`\`\`\n## License in a fence\n\`\`\`\n\n## License\n\nApache-2.0: ${links}`), [])
})

test('the engine\'s types a session writes in mod/ or the root are not read, so a manifest there is no manifest of skyggn\'s', () => {
  // a scratch tree: a file under mod/.claude-plugin/types or .claude-plugin/types is not read, the same file under mod/hooks is
  const dir = mkdtempSync(join(tmpdir(), 'skyggn-license-spec-'))
  try {
    for (const d of ['mod/.claude-plugin/types', 'mod/hooks', '.claude-plugin/types']) mkdirSync(join(dir, d), { recursive: true })
    for (const f of ['mod/.claude-plugin/types/package.json', 'mod/hooks/package.json', '.claude-plugin/types/package.json']) writeFileSync(join(dir, f), `{ "license": "GPL-3.0" }\n`)
    assert.deepEqual([...treeFiles(dir).keys()], ['mod/hooks/package.json'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
