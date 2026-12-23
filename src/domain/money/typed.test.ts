import { describe, expect, it } from 'vitest'

import { minorAsTyped, typedMinor } from './typed'

describe('An amount in a box', () => {
  it('reads what people write', () => {
    expect(typedMinor('5,000', 'NGN')).toBe(500_000)
    expect(typedMinor('12.50', 'NGN')).toBe(1250)
    expect(typedMinor('', 'NGN')).toBeNull()
    expect(typedMinor('ten', 'NGN')).toBeNull()
  })

  /** Stored a hundred times over: each box multiplied by 100 itself. */
  it('knows a currency with no decimals', () => {
    expect(typedMinor('5,000', 'XOF')).toBe(5000)
    expect(minorAsTyped(5000, 'XOF')).toBe('5000')
  })
})
