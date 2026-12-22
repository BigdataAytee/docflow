/**
 * The screenshot records add up (Rule #3).
 *
 * A store screenshot is a picture of money. The document page totals the LINE
 * ITEMS; the balance strip beneath it, the list row and Home's Outstanding all
 * read the record's stored `totalMinor`. If those two disagree the listing
 * shows a product that contradicts itself in one frame — which is what it did:
 * four units at `amount / 6` plus two at `amount / 12` is five sixths of the
 * amount, so INV-001 printed a payable of ₦154,166.66 above a strip reading
 * "₦185,000.00 left".
 *
 * Two assertions, because they fail to different mistakes:
 *
 *  · The stored total must equal what `computeTotals` makes of the lines.
 *    This is the symptom itself: the page and the strip disagreeing.
 *  · That figure must equal the amount the market fixture asked for — red if
 *    the prices stop summing to it. The first assertion cannot see that one:
 *    a wrong price and a total derived from it agree with each other
 *    perfectly.
 *
 * Neither is "nobody may declare a total by hand". That was the wording here
 * first, and the mutation disproved it: putting `totalMinor: amount` back,
 * with the prices right, leaves all sixteen green — because the lines now come
 * to `amount`, so the hand-written figure is simply correct. What goes red is
 * a stored total that DISAGREES, which is the only version a reader can see.
 * Three mutations, two of them red: hand total alone passes, the /12 price
 * alone reddens the second assertion in all seven markets, and the two
 * together — the defect as it actually shipped — redden the first.
 */

import { describe, expect, it } from 'vitest'

import { carriesMoney } from '../../domain/documents/types'
import { computeTotals } from '../../domain/money/totals'
import { MARKETS, SHOT_COMPANY_ID, shotState } from './fixtures'

describe('The screenshot fixtures add up (Rule #3)', () => {
  const regions = Object.keys(MARKETS)

  it('covers every market', () => {
    expect(regions.length).toBeGreaterThan(1)
  })

  it.each(regions)('%s: every stored total is the total of its own lines', (region) => {
    const state = shotState(region, SHOT_COMPANY_ID)
    const money = state.documents.filter((document) => carriesMoney(document.type))
    expect(money.length).toBeGreaterThan(0)

    for (const document of money) {
      const computed = computeTotals({
        type: document.type,
        currency: document.currency,
        lines: document.lineItems,
      })
      expect(
        document.totalMinor,
        `${document.issuedReference ?? document.id} stores ${document.totalMinor} but its ` +
          `lines come to ${computed.payable.minor}`,
      ).toBe(computed.payable.minor)
    }
  })

  it.each(regions)('%s: the lines come to the amount the fixture asked for', (region) => {
    const state = shotState(region, SHOT_COMPANY_ID)
    const wanted = MARKETS[region]?.amounts ?? []

    for (const document of state.documents.filter((d) => carriesMoney(d.type))) {
      /* `${type}_${index + 1}` — the index says which amount it was built from. */
      const index = Number(document.id.split('_').at(-1)) - 1
      expect(
        document.totalMinor,
        `${document.issuedReference ?? document.id} came to ${document.totalMinor}, not the ` +
          `${wanted[index]} its market fixture asks for`,
      ).toBe(wanted[index])
    }
  })

  it('a waybill carries no money at all (§G, §V)', () => {
    const state = shotState('NG', SHOT_COMPANY_ID)
    for (const waybill of state.documents.filter((d) => d.type === 'waybill')) {
      expect(waybill.totalMinor).toBe(0)
      for (const item of waybill.lineItems) expect(item.unitPriceMinor).toBeUndefined()
    }
  })
})
