// Which outfit Wick wears for a stored or generated `mascot.set` value.
import { describe, expect, it } from 'vitest'
import { DEFAULT_MASCOT_SET, MASCOT_SETS } from '../../shared/utils/mascot-sets'
import { toWickOutfit } from '../../app/utils/wick'
import { WICK_ACCESSORY_ART } from '../../app/utils/wick-art'

describe('toWickOutfit', () => {
  it('keeps every outfit the AI may return', () => {
    for (const set of MASCOT_SETS) expect(toWickOutfit(set)).toBe(set)
  })

  it('gives no outfit for a value that is not a known outfit', () => {
    for (const value of ['wizard', 'chess', '', 'Guitar', 'founding', null, undefined]) {
      expect(toWickOutfit(value)).toBe('none')
    }
  })

  it('the default is no outfit, and every other outfit has a drawing', () => {
    expect(DEFAULT_MASCOT_SET).toBe('none')
    for (const set of MASCOT_SETS) {
      if (set !== 'none') expect(WICK_ACCESSORY_ART[set]).toBeTruthy()
    }
  })
})
