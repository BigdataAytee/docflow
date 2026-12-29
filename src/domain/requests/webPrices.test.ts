import { describe, expect, it } from 'vitest'

import { amountsIn, priceOn, pricesOn } from './webPrices'

const page = (title: string, content: string, url = 'https://parts.example.com/a') => ({ url, title, content })
const money = (text: string, host = 'shop.com') => amountsIn(text, host).map(({ minor, currency, from }) => [currency, minor, ...(from === true ? ['from'] : [])].join(' '))

describe('the mark is read whole', () => {
  it.each([
    ['R$582.04-1,920.72', ['BRL 58204 from']], ['US$46.99', ['USD 4699']], ['TOTAL PRICE $423.80 Add', ['USD 42380']], ['Current price is USD$352.31', ['USD 35231']],
    ['€592,90 inc. VAT', ['EUR 59290']], ['€4.440,69', ['EUR 444069']], ['Regular price €88,95 EUR', ['EUR 8895']], ['₦1,250,000', ['NGN 125000000']], ['NGN 45,000.00', ['NGN 4500000']],
    ['₸47,200.00 KZT', ['KZT 4720000']], ['1,022.99 USD', ['USD 102299']], ['$68-71', ['USD 6800 from']], ['CA$90.00', ['CAD 9000']],
  ])('%s', (text, wanted) => expect(money(text)).toEqual(wanted))
  it('and a dollar is the shop’s own', () => expect([money('$90', 'parts.ca'), money('$90', 'parts.com.au')]).toEqual([['CAD 9000'], ['AUD 9000']]))
  it.each(['Free shipping over $50', 'You save $12.00', 'Weight: 12.724 lbs', 'Part 77A10-20301', 'XY$40', '$0.00'])('is no price at all: %s', (text) => expect(money(text)).toEqual([]))
})

describe('the price beside the part', () => {
  it('is the first after its number on its own page, and not a neighbour’s', () => {
    const own = page('Starter 77A10-20301 12V', 'Starter 77A10-20301 77A10-20300\n$352.31\nBetter one $68.89')
    expect(priceOn(own, '77A10-20301')).toEqual({ minor: 35_231, currency: 'USD' })
  })
  it('is not the next thing’s down a list, nor one far away', () => {
    expect(priceOn(page('All valves', '77A10-20301 valve\nRead more\n88B20-10001 valve $40'), '77A10-20301')).toBeUndefined()
    expect(priceOn(page('All valves', `77A10-20301 valve ${'words '.repeat(60)} $40`), '77A10-20301')).toBeUndefined()
    expect(priceOn(page('All valves', '88B20-10001 valve $40\n77A10-20301 valve $55'), '77A10-20301')).toEqual({ minor: 5_500, currency: 'USD' })
  })
  it('is of the very same number, however it is written', () => {
    for (const said of ['77A1020301', '77a10 20301', '77A10-20301']) expect(priceOn(page(said, '$10'), '77A10-20301')).toEqual({ minor: 1_000, currency: 'USD' })
    for (const other of ['77A10-203011', '77A10-20302', 'A valve']) expect(priceOn(page(other, '$10'), '77A10-20301')).toBeNull()
  })
})

it('lists the cheapest first in our money, then the pages with no price, and never one about something else', () => {
  const rows = pricesOn(
    [
      page('77A10-20301', '$20', 'https://www.dear.com/a'), page('77A10-20301', 'ask us', 'https://quiet.com/a'), page('Another part', '$1', 'https://wrong.com'),
      page('77A10-20301', 'R$30.00', 'https://brazil.com'), page('77A10-20301', '$20', 'https://dear.com/b'), page('77A10-20301', '$9', 'javascript:alert(1)'), page('77A10-20301', '₸5 KZT', 'https://norate.com'),
    ],
    '77A10-20301', 'NGN', (from) => ({ USD: 1_400_000_000, BRL: 250_000_000 })[from] ?? null,
  )
  expect(rows.map(({ shop, homeMinor }) => [shop, homeMinor])).toEqual([['brazil.com', 750_000], ['dear.com', 2_800_000], ['norate.com', undefined], ['quiet.com', undefined]])
})
