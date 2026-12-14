// Color by hue: OKLCH read from and written back to hex, the eight hues a person picks from, and the two pairs an
// idea is handed besides its own. `stronger` takes a palette's hues at the stronger of the palette's color and the
// idea's own; `custom` takes two picked hues at the idea's own lightness and strength. The idea's own pair is read
// only as the strength of its `cool` and `warm` (OKLCH lightness and chroma, to three decimals), never their hue, so a
// drawing in a palette or in picked hues holds nothing of the idea's own colors. Pure.
import type { Palette, PalettePair } from './kit'

/** The eight hues a person picks from, in the order offered, each by its OKLCH hue in degrees. */
export const HUES = { rose: 340, gold: 95, lime: 125, mint: 160, teal: 195, sky: 235, indigo: 275, violet: 310 } as const
export type Hue = keyof typeof HUES
export const HUE_NAMES = Object.keys(HUES) as Hue[]

/** Whether a word names one of the eight hues. */
export const isHue = (word: unknown): word is Hue => typeof word === 'string' && (HUE_NAMES as readonly string[]).includes(word)

// ---------- OKLCH ----------

type Lch = { L: number; C: number; h: number }

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** A hex color (`#rrggbb`) in OKLCH: lightness 0 to 1, chroma, and hue in degrees. */
export function lchOf(hex: string): Lch {
  const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const h = (Math.atan2(bb, a) * 180) / Math.PI
  return { L, C: Math.hypot(a, bb), h: h < 0 ? h + 360 : h }
}

// An OKLCH color as linear sRGB, each channel unclamped.
function rgbOf(L: number, C: number, h: number): [number, number, number] {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
}

const isInside = (rgb: number[]) => rgb.every(v => v >= -0.0005 && v <= 1.0005)

/** Whether an OKLCH color lies inside sRGB. */
export const inGamut = (L: number, C: number, h: number) => isInside(rgbOf(L, C, h))

/** An OKLCH color as hex, its chroma brought down until it lies inside sRGB. */
export function hexOf(L: number, C: number, h: number): string {
  let c = C
  let rgb = rgbOf(L, c, h)
  for (let i = 0; i < 60 && !isInside(rgb); i++) {
    c *= 0.96
    rgb = rgbOf(L, c, h)
  }
  const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
  return `#${rgb.map(v => Math.round(Math.max(0, Math.min(1, gamma(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/**
 * A color of hue `h` at chroma `C`, the chroma kept before the lightness: from `L` toward `toward` until sRGB holds
 * `C`; where it never does, the lightness on that way where it holds the most chroma.
 */
export function keepChroma(L: number, C: number, h: number, toward: number): string {
  let best = { L, c: 0 }
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const l = L + (toward - L) * t
    if (inGamut(l, C, h)) return hexOf(l, C, h)
    let c = C
    while (c > 0 && !inGamut(l, c, h)) c -= 0.004
    if (c > best.c) best = { L: l, c }
  }
  return hexOf(best.L, best.c, h)
}

const thousandths = (x: number) => Math.round(x * 1000) / 1000

/** A color's strength: its OKLCH lightness and chroma, each to three decimals. All the derived pairs read of the idea's own. */
export function strengthOf(hex: string): { L: number; C: number } {
  const c = lchOf(hex)
  return { L: thousandths(c.L), C: thousandths(c.C) }
}

// The lightness a hue is moved toward where sRGB cannot hold its chroma: the middle of a dark ground's range, or of a light one's.
const towardOf = (mode: 'dark' | 'light') => (mode === 'dark' ? 0.62 : 0.5)

/** Of the eight hues, the nearest to a color's own. */
export function nearestHue(hex: string): Hue {
  const h = lchOf(hex).h
  const gap = (a: number) => Math.min(Math.abs(a - h), 360 - Math.abs(a - h))
  return HUE_NAMES.reduce((best, name) => (gap(HUES[name]) < gap(HUES[best]) ? name : best))
}

// ---------- the two derived pairs ----------

// Under this chroma a reading is gray: it has no hue to keep.
const GRAY = 0.04
// The palette's own color is kept unless the idea's own is stronger by more than this.
const MARGIN = 0.02
// A hue the accent of a gray palette is taken from is at least this strong.
const ACCENT = 0.06

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))

// The hue a gray reading takes: the first of the palette's running, workflow, quiet and done, then its opus, fable
// and haiku families, strong enough, 50 degrees from every hue already taken and 20 from the palette's alarm.
function accentOf(p: Palette, taken: number[], alarm: number): number | undefined {
  for (const hex of [p.states.running, p.workflow, p.states.quiet, p.states.done, p.families.opus, p.families.fable, p.families.haiku]) {
    const c = lchOf(hex)
    if (c.C < ACCENT || taken.some(h => hueGap(h, c.h) < 50) || hueGap(c.h, alarm) < 20) continue
    return c.h
  }
  return undefined
}

const ROLES = ['cool', 'warm'] as const

/**
 * An idea in a palette, at the stronger of the two: each of the palette's `cool` and `warm`, where it has a hue, kept
 * unless the idea's own reading is stronger, then taken at the idea's strength in the palette's hue, and never less
 * strong than the palette's own; a gray reading takes the palette's accent hue (none in paper and mono, which stay
 * gray); `near` follows `warm` where the palette has them equal. Every other role is the palette's.
 */
export function stronger(own: PalettePair, pal: PalettePair): PalettePair {
  const half = (mode: 'dark' | 'light'): Palette => {
    const p: Palette = { ...pal[mode] }
    const alarm = lchOf(p.alarm).h
    const taken: number[] = []
    const plan: Partial<Record<(typeof ROLES)[number], { h: number; keep: boolean }>> = {}
    for (const role of ROLES) {
      const c = lchOf(p[role])
      if (c.C < GRAY) continue
      plan[role] = { h: c.h, keep: c.C + MARGIN >= strengthOf(own[mode][role]).C }
      taken.push(c.h)
    }
    for (const role of ROLES) {
      if (plan[role]) continue
      const h = accentOf(p, taken, alarm)
      if (h === undefined) continue
      plan[role] = { h, keep: false }
      taken.push(h)
    }
    for (const role of ROLES) {
      const step = plan[role]
      if (!step || step.keep) continue
      const o = strengthOf(own[mode][role])
      const derived = keepChroma(o.L, o.C, step.h, towardOf(mode))
      // Never less strong than the palette's own: where the gamut holds the idea's strength lower, the palette's stays.
      if (lchOf(derived).C > lchOf(pal[mode][role]).C) p[role] = derived
    }
    if (pal[mode].near.toLowerCase() === pal[mode].warm.toLowerCase()) p.near = p.warm
    return p
  }
  return { dark: half('dark'), light: half('light') }
}

/**
 * An idea in two picked hues: its `cool` (the context) in the first, its `warm` (the week) in the second, each at the
 * idea's own lightness and strength (a chroma of 0.06 at least) where the hue allows it, and every part the idea draws
 * in its own `cool` or `warm` in the new color with it. Every other role is the idea's own.
 */
export function custom(own: PalettePair, context: Hue, week: Hue): PalettePair {
  const half = (mode: 'dark' | 'light'): Palette => {
    const o = own[mode]
    const c = strengthOf(o.cool)
    const w = strengthOf(o.warm)
    const cool = keepChroma(c.L, Math.max(c.C, ACCENT), HUES[context], towardOf(mode))
    const warm = keepChroma(w.L, Math.max(w.C, ACCENT), HUES[week], towardOf(mode))
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
    const parts = Object.fromEntries(Object.entries(o.parts).map(([name, hex]) => [name, same(hex, o.cool) ? cool : same(hex, o.warm) ? warm : hex]))
    return { ...o, cool, warm, parts }
  }
  return { dark: half('dark'), light: half('light') }
}

/**
 * The color one hue takes at the strength of a reading by night, as `custom` gives it: what a dot of that hue shows
 * for the reading, and a role of a look in picked hues. Each is made once.
 */
const AT = new Map<string, string>()
export function hueAt(hex: string, hue: Hue): string {
  const key = `${hex} ${hue}`
  const made = AT.get(key)
  if (made) return made
  const o = strengthOf(hex)
  const fresh = keepChroma(o.L, Math.max(o.C, ACCENT), HUES[hue], towardOf('dark'))
  AT.set(key, fresh)
  return fresh
}
