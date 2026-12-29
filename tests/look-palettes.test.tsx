// The ideas of the backdrop but blek in each of the seven palettes, at every level, place and copies: drawn alike twice,
// whole and in each mode, every color attribute a color, and within the size the engine takes. A file of its own for
// its length: the engine stops a test file after ten minutes.
import { expect, test } from 'claude-code/testing'

import { IDEAS } from '../mod/hooks/look'
import { inPalettes, LIMIT } from './look-told'

// blek, the longest to draw, is in `look-palettes-blek`.
for (const idea of IDEAS.filter(each => each !== 'blek')) {
  test(`${idea} in each of the seven palettes, at every level (and one near full), place and copies, whole and in each mode: the scene drawn in the stronger of that palette's pair and its own, the same drawing twice, nothing unwritten, every color attribute a color, and every drawing under 100,000 characters`, { timeoutMs: 480_000 }, () => {
    const { faults, largest } = inPalettes(idea)
    expect(faults).toEqual([])
    expect(largest).toBeLessThan(LIMIT)
  })
}
