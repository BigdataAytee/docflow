import { describe, expect, it } from 'vitest'

import { regionProfile } from '../settings/region'
import { extract } from './extract'
import { asTyped } from './spoken'

describe('asTyped', () => {
  it.each([
    ['Ten bags of cement at five thousand naira each.', '10 bags of cement at 5000 each.'],
    ['twenty five at seven thousand five hundred', '25 at 7500'],
    ['Twenty-five buckets', '25 buckets'],
    ['one hundred and twenty thousand, please', '120000, please'],
    ['3 bags at 5 thousand', '3 bags at 5000'],
    ['at 18,000.', 'at 18000.'],
    ['two million five hundred thousand', '2500000'],
    // Two numbers, and not for this to choose between.
    ['five ten', 'five ten'],
    ['salt and pepper', 'salt and pepper'],
    ['Someone often', 'Someone often'],
  ])('%s', (heard, typed) => {
    expect(asTyped(heard)).toBe(typed)
  })

  /** "Putty" was "twenty". Money that was said is never dropped in silence. */
  it('says so when a price belongs to no line it could make', () => {
    const heard = 'Invoice for a Coro and Sons, putty bags of cement at 5000 naira each, and three rolls of wire at 1200.'
    const found = extract(asTyped(heard), { profile: regionProfile('NG'), currency: 'NGN' })
    expect(found.items.map((item) => item.description)).toEqual(['wire'])
    expect(found.uncertain).toEqual(['putty bags of cement at 5000'])
  })

  /** Exactly what the model heard, from recordings made for this. */
  it('makes lines out of real hearings, prices and all', () => {
    const read = (heard: string) => {
      const found = extract(asTyped(heard), { profile: regionProfile('NG'), currency: 'NGN' })
      return [
        found.customerName,
        ...found.items.map((item) => `${item.quantityMilli / 1000} ${item.unit ?? ''} ${item.description} ${(item.unitPriceMinor ?? 0) / 100}`),
      ]
    }
    expect(read("Invis for O'Koro and Sons, 10 bags of cement at 5000 Nara each.")).toEqual(["O'Koro and Sons", '10 bags cement 5000'])
    expect(read('three bags of cement at 5000 each, two rolls of wire at 1200 for a demi hardware.')).toEqual(['a demi hardware', '3 bags cement 5000', '2 rolls wire 1200'])
    expect(read('Quitation for Chaku Building Supplies 25 lengths of iron rod at 7500 each and 4 buckets of white paint at 18000.')).toEqual(['Chaku Building Supplies', '25 lengths iron rod 7500', '4 buckets white paint 18000'])
  })
})
