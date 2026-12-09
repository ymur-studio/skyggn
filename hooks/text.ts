// The terminal's text measured in cells: how wide a glyph is, text fitted, wrapped or made one
// line to a width, an age said short, and the band's Cell.

// Glyphs the terminal draws two cells wide: East Asian wide and fullwidth forms, and emoji.
const WIDE = /[\u{1100}-\u{115f}\u{2329}\u{232a}\u{2e80}-\u{303e}\u{3041}-\u{a4cf}\u{a960}-\u{a97f}\u{ac00}-\u{d7a3}\u{f900}-\u{faff}\u{fe10}-\u{fe19}\u{fe30}-\u{fe6f}\u{ff01}-\u{ff60}\u{ffe0}-\u{ffe6}\u{16fe0}-\u{1b2ff}\u{1f200}-\u{1f251}\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}/u
// Marks, joiners and skin tones ride on the glyph before them and take no cell of their own.
const NO_CELL = /\p{M}|\p{Cf}|\p{Cc}|\p{Emoji_Modifier}/u
// Half a flag is one cell, so the pair that makes a flag is two.
const FLAG_HALF = /[\u{1f1e6}-\u{1f1ff}]/u
// Printable ASCII is one cell a character. Most of what a row says is only that.
const PLAIN = /^[\x20-\x7e]*$/

// How many terminal cells a string takes, counted the way the engine lays text out. A string's
// length counts UTF-16 units, which is wrong for every wide glyph and every emoji.
export function cells(s: string): number {
  if (PLAIN.test(s)) return s.length
  let total = 0
  let last = 0
  let isJoined = false
  for (const ch of s) {
    if (ch === '\u{200d}') {
      isJoined = true
    } else if (ch === '\u{fe0f}') {
      // The emoji selector widens a narrow glyph before it.
      if (last === 1) {
        total++
        last = 2
      }
    } else if (!NO_CELL.test(ch)) {
      last = isJoined ? 0 : FLAG_HALF.test(ch) ? 1 : WIDE.test(ch) ? 2 : 1
      total += last
      isJoined = false
    }
  }
  return total
}

// `s` in at most `room` cells: cut at the end, with an ellipsis, when it is wider.
function fit(s: string, room: number): string {
  if (cells(s) <= room) return s
  let out = ''
  for (const ch of s) {
    if (cells(out + ch) >= room) break
    out += ch
  }
  return `${out.replace(/[\s\u{200d}]+$/u, '')}…`
}

// `s` broken into lines of at most `room` cells, between words where it can: a word wider than
// the room is cut where the room ends.
export function wrapped(s: string, room: number): string[] {
  const lines: string[] = []
  let line = ''
  let gap = ' '
  // Words, and the spaces between them as they were: a break takes the spaces it falls on.
  for (const [i, word] of s.split(/( +)/).entries()) {
    if (i % 2) gap = word
    if (i % 2 || word === '') continue
    const joined = line ? `${line}${gap}${word}` : word
    if (cells(joined) <= room) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    let rest = word
    while (cells(rest) > room) {
      let head = ''
      for (const ch of rest) {
        if (cells(head + ch) > room) break
        head += ch
      }
      if (!head) break
      lines.push(head)
      rest = rest.slice(head.length)
    }
    line = rest
  }
  if (line) lines.push(line)
  return lines
}

// A name as one line: a line break in it would break the band's row.
function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

// A span of time to the minute once it is past one. Neither the band nor a row has room for
// seconds, and a figure that changed every second would never sit still.
function fmtAge(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  if (m < 1) return `${s}s`
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

// One cell of the band. A name is the one kind of cell the terminal may cut short itself,
// should a glyph turn out wider than `cells` counted it.
type Cell = { text: string; color?: string; isDim?: boolean; isBold?: boolean; isName?: boolean }

export { fit, fmtAge, oneLine, PLAIN, WIDE }
export type { Cell }
