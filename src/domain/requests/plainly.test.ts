import { describe, expect, it } from 'vitest'

import { nameOf, wordedAs } from './naming'
import { plainly } from './plainly'

describe('only what the thing is (owner, 31 Dec 2026)', () => {
  it.each([
    ['Oil filter, dimension 90mm x 120mm, colour black', 'LX100', 'Oil filter'],
    ['Oil filter 90mm x 120 mm black', 'LX100', 'Oil filter'],
    ['OIL FILTER 24V', 'AB-9', 'OIL FILTER 24V'],
    ['Hydraulic filter; material steel; weight 2kg', 'HF-22A', 'Hydraulic filter'],
    ['Air filter, outer', 'AF-1', 'Air filter, outer'],
  ])('%j with %s is %j', (words, number, name) => expect(plainly(words, number)).toBe(name))

  it('keeps the size of what is bought by its size, and where there is only a stock code or no number', () => {
    expect(plainly('Tyre 10.00-20 16PR', 'TY20A')).toBe('Tyre 10.00-20 16PR')
    expect(plainly('Fuel filter 90mm', '10044')).toBe('Fuel filter 90mm')
    expect(plainly('Flexible cable 4x1.5mm, 100 metres')).toBe('Flexible cable 4x1.5mm, 100 metres')
  })
  it('takes a labelled detail off whatever the number', () => {
    expect(plainly('Fuel filter, colour: red, weight 2kg')).toBe('Fuel filter')
    expect(plainly('Hose 2in, 50 metres, colour black')).toBe('Hose 2in, 50 metres')
  })
  it('is never left with nothing', () => expect(plainly('90mm black', 'LX100')).toBe('90mm black'))

  it('says the number once, after the name, and keeps every word a tap away', () => {
    const line = { description: 'Oil filter LX100 black 90mm', itemNumber: 'LX100', quantityMilli: 1000 }
    expect(nameOf(line)).toBe('Oil filter')
    expect(wordedAs(line, 'short')).toBe('Oil filter, LX100')
    expect(wordedAs(line, 'full')).toBe('Oil filter LX100 black 90mm')
    expect(wordedAs({ ...line, description: 'Oil filter (P/N LX100)' }, 'short')).toBe('Oil filter, P/N LX100')
  })
})
