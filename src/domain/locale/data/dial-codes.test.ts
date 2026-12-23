import { describe, expect, it } from 'vitest'

import { internationalDigits } from './dial-codes'

describe('internationalDigits', () => {
  it.each([
    ['0803 555 0142', 'NG', '2348035550142'],
    ['+234 803 555 0142', 'GH', '2348035550142'],
    ['00234 803 555 0142', 'NG', '2348035550142'],
    ['2348035550142', 'NG', '2348035550142'],
    ['(415) 555-0142', 'US', '14155550142'],
    ['07 08 09 10 11', 'CI', '2250708091011'],
    ['0123', 'ZZ', '0123'],
    ['', 'NG', ''],
  ])('%s in %s', (written, region, expected) => {
    expect(internationalDigits(written, region)).toBe(expected)
  })
})
