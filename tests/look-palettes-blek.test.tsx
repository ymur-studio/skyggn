// blek in each of the seven palettes, as `look-palettes` holds the other six ideas. A file of its own for its length: the
// engine stops a test file after ten minutes.
import { expect, test } from 'claude-code/testing'

import { inPalettes, LIMIT } from './look-told'

test('blek in each of the seven palettes, at every level (and one near full), place and copies, whole and in each mode: the scene drawn in the stronger of that palette\'s pair and its own, the same drawing twice, nothing unwritten, every color attribute a color, and every drawing under 100,000 characters', { timeoutMs: 480_000 }, () => {
  const { faults, largest } = inPalettes('blek')
  expect(faults).toEqual([])
  expect(largest).toBeLessThan(LIMIT)
})
