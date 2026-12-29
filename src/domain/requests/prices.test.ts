import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { quotationFromRequest } from './convert'
import { SHOPS, cheapestFirst, inHome, onLine, pricedOn, rateAsTyped, searchesFor, typedRate, webLink, withMarkup } from './prices'
import type { RequestRecord } from './types'

const FMN = { description: 'CHARGER,BATTERY; TYPE LI-ION, 48V 350A, P/N 0312456 Systems Sunlight', quantityMilli: 2000 }
const request = (lineItems: RequestRecord['lineItems']): RequestRecord => ({ id: 'r1', companyId: 'c', number: 'REQ-0001', buyerName: 'Okoro & Sons', receivedAt: '', changedAt: '', pages: [], lineItems })

describe('what to search for', () => {
  it('has the part number out of a long specification, and never the customer', () => {
    const searches = searchesFor(FMN)
    expect(searches[0]).toContain('0312456')
    expect(searches).toContain('0312456')
    expect(searches.some((each) => each.includes('48V') && each.includes('350A'))).toBe(true)
    expect(searches.join(' ')).not.toContain('Okoro')
  })
  it('takes the buyer’s own number, and says it once', () => {
    expect(searchesFor({ description: 'Hydraulic hose 32A66-10101', itemNumber: '32A66-10101', quantityMilli: 0 })).toEqual(['Hydraulic hose 32A66-10101', '32A66-10101', 'Hydraulic hose'])
  })
  it('puts it safely into every shop’s address', () => {
    for (const shop of SHOPS) {
      const url = new URL(shop.search('hose & 1/2" #7'))
      expect(url.protocol).toBe('https:')
      expect([...url.searchParams.values()][0]).toMatch(/^hose & 1\/2" #7/)
      expect(url.hash).toBe('')
    }
  })
})

describe('the money', () => {
  it('turns a price over exactly, and leaves one already in our own money alone', () => {
    expect(inHome(100_00, 'USD', 'NGN', 1_396_687_000)).toBe(139_668_70)
    expect(inHome(5_000_00, 'NGN', 'NGN', 0)).toBe(5_000_00)
    // No decimals on one side.
    expect(inHome(1_000, 'XOF', 'NGN', 2_500_000)).toBe(2_500_00)
  })
  it('is a whole number always, and dearer is never cheaper', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), fc.integer({ min: 0, max: 1e6 }), fc.integer({ min: 1, max: 3e9 }), fc.integer({ min: 0, max: 10_000_000 }), (minor, more, rate, markup) => {
        const [low, high] = [inHome(minor, 'USD', 'NGN', rate), inHome(minor + more, 'USD', 'NGN', rate)]
        expect(Number.isSafeInteger(low) && high >= low).toBe(true)
        expect(withMarkup(low, markup)).toBeGreaterThanOrEqual(low)
        expect(withMarkup(low, 0)).toBe(low)
      }),
    )
  })
  it('takes a rate as it is typed, and no rate that is none', () => {
    expect(typedRate('1,396.69')).toBe(1_396_690_000)
    for (const none of ['', '0', '-5', 'abc']) expect(typedRate(none)).toBeNull()
    expect(rateAsTyped(1_396_687_000)).toBe('1396.69')
    expect(typedRate(rateAsTyped(2_629))).toBe(2_629)
  })
  it('sorts by what each comes to, not by the figure on the page', () => {
    const price = (id: string, minor: number, homeMinor: number) => ({ id, minor, homeMinor, currency: 'USD', home: 'NGN', foundOn: '' })
    expect(cheapestFirst([price('a', 1, 900), price('b', 800, 800)]).map(({ id }) => id)).toEqual(['b', 'a'])
  })
})

describe('a link', () => {
  it('is only ever a web address', () => {
    expect(webLink('www.alibaba.com/x')).toBe('https://www.alibaba.com/x')
    for (const bad of ['javascript:alert(1)', 'javascript://a.b/%0aalert(1)', 'ftp://a.b/x', 'data:text/html,x', 'two words', 'nothing', 'file:///etc/x']) expect(webLink(bad)).toBeUndefined()
  })
})

describe('on to the paper', () => {
  const asked = { minor: 1_200_00, currency: 'NGN', markupPpm: 200_000 }
  it('carries the price that was chosen, and leaves the rest blank', () => {
    const { lineItems } = quotationFromRequest(request([{ ...FMN, asked }, FMN]), { currency: 'NGN' })
    expect(lineItems[0]?.unitPriceMinor).toBe(1_200_00)
    expect(lineItems[1]).not.toHaveProperty('unitPriceMinor')
  })
  it('never calls a price in one money a price in another', () => {
    expect(quotationFromRequest(request([{ ...FMN, asked }]), { currency: 'USD' }).lineItems[0]).not.toHaveProperty('unitPriceMinor')
  })
  it('puts it on the right line of the draft there is, and nowhere when that line is gone', () => {
    const { lineItems } = quotationFromRequest(request([FMN, FMN]), { currency: 'NGN' })
    expect(pricedOn(lineItems, 'r1', 1, 5)?.map(({ unitPriceMinor }) => unitPriceMinor)).toEqual([undefined, 5])
    expect(pricedOn(lineItems.slice(0, 1), 'r1', 1, 5)).toBeNull()
  })
  it('changes no line that has become another since', () => {
    const now = request([{ description: 'Something else', quantityMilli: 0 }])
    expect(onLine(now, 0, FMN, (line) => ({ ...line, asked }))).toEqual(now.lineItems)
  })
})
