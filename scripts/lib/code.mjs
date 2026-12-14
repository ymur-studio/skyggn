// A file's text with its comments blanked (each comment character a space, its line breaks kept),
// so that a use written only in a comment is no use. Strings, templates and regular expressions
// are walked over whole, so a // or /* inside one starts no comment. With `strings`, the text of
// each string, template and regular expression is blanked too (its quotes, slashes and a
// template's `${…}` code kept). Pure: the specs that read the files under mod/hooks share it.
export function codeOf(text, strings = false) {
  let out = ''
  let i = 0
  const braces = [] // for each `${` open inside a template, the depth of braces it opened at
  let depth = 0
  let last = '' // the last character of code that is not white space
  const blank = s => s.replace(/[^\n]/g, ' ')
  const template = () => {
    // from just after a backtick, or the } that ends a `${`, to the closing backtick or a `${`
    let j = i
    while (j < text.length && text[j] !== '`' && !(text[j] === '$' && text[j + 1] === '{')) j += text[j] === '\\' ? 2 : 1
    const said = strings ? blank(text.slice(i, j)) : text.slice(i, j)
    if (text[j] === '$') { out += `${said}\${`; i = j + 2; braces.push(depth); depth += 1; last = '{' } else { out += said + text.slice(j, j + 1); i = j + 1; last = '`' }
  }
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '/' && next === '/') { const end = text.indexOf('\n', i); const j = end < 0 ? text.length : end; out += blank(text.slice(i, j)); i = j }
    else if (c === '/' && next === '*') { const end = text.indexOf('*/', i + 2); const j = end < 0 ? text.length : end + 2; out += blank(text.slice(i, j)); i = j }
    else if (c === "'" || c === '"') { let j = i + 1; while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1; out += strings ? c + blank(text.slice(i + 1, j)) + text.slice(j, j + 1) : text.slice(i, j + 1); i = j + 1; last = c }
    else if (c === '`') { out += c; i += 1; template() }
    else if (c === '/' && (last === '' || '(,=:[!&|?{};+-*%<>~^'.includes(last) || /\b(?:return|typeof|case|in|of|void|delete|throw|new|else|do)$/.test(out.trimEnd()))) {
      // a regular expression: to the / that ends it, past escapes and character classes
      let j = i + 1
      let inClass = false
      while (j < text.length && text[j] !== '\n' && (inClass || text[j] !== '/')) { if (text[j] === '\\') j += 1; else if (text[j] === '[') inClass = true; else if (text[j] === ']') inClass = false; j += 1 }
      out += strings ? `/${blank(text.slice(i + 1, j))}${text.slice(j, j + 1)}` : text.slice(i, j + 1); i = j + 1; last = '/'
    }
    else if (c === '}' && braces.length && braces[braces.length - 1] === depth - 1) { braces.pop(); depth -= 1; out += c; i += 1; template() }
    else { if (c === '{') depth += 1; else if (c === '}') depth -= 1; out += c; i += 1; if (!/\s/.test(c)) last = c }
  }
  return out
}
