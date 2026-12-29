import { describe, expect, it } from 'vitest'

import { likelyNames } from './ingest'
import { dateFrom, deadlineFrom, linesFrom, numberIn, readRfq, readTyped, referenceFrom } from './rfq'
import { searchTerms } from '../../domain/locale/profile'
import { regionProfile } from '../settings/region'

/** The shape these actually arrive in: a forwarded procurement email. */
const EMAIL = `From: Okoro & Sons Ltd
Subject: Request for quotation

RFQ No: 080743
Submission deadline: 24 December 2026
Delivery location: Ifo, Ogun State

Please quote your best price for the following:

32A66-10101  |  Hex bolt M12 x 60  |  200 pcs
32A66-10180  |  Spring washer M12  |  200 pcs
Threadlock 243 ........ 6 bottles

Regards,
Procurement`

describe('Reading an RFQ off a screenshot (§N)', () => {
  it('reads the four fields it came for', () => {
    const reading = readRfq(EMAIL)
    expect(reading.buyerName).toBe('Okoro & Sons Ltd')
    expect(reading.buyerReference).toBe('080743')
    expect(reading.deadlineAt).toBe('2026-12-24')
    expect(reading.deliveryLocation).toBe('Ifo, Ogun State')
  })

  it('reads the table, part numbers and all', () => {
    const lines = readRfq(EMAIL).lineItems
    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatchObject({
      itemNumber: '32A66-10101',
      description: 'Hex bolt M12 x 60',
      quantityMilli: 200_000,
      unit: 'pcs',
    })
    expect(lines[2]).toMatchObject({ description: 'Threadlock 243', quantityMilli: 6_000 })
  })

  it('reads NO prices, ever (Rule #3)', () => {
    // An RFQ that states a target price states the BUYER'S number. Carrying it
    // into the seller's quotation would read as the seller agreeing to it.
    const withTarget = `${EMAIL}\nTarget price: 450 per piece`
    for (const line of readRfq(withTarget).lineItems) {
      expect('unitPriceMinor' in line).toBe(false)
    }
  })

  it('leaves everything it cannot read BLANK', () => {
    const bare = readRfq('Please send your best price.\nThank you.')
    expect(bare.buyerReference).toBeUndefined()
    expect(bare.deadlineAt).toBeUndefined()
    expect(bare.deliveryLocation).toBeUndefined()
    // By hand there is no colon.
    expect(readRfq('20 bags of cement\nDeliver to Apapa.\nThanks').deliveryLocation).toBe('Apapa')
    expect(readRfq('Please deliver to us by Friday').deliveryLocation).toBeUndefined()
    expect(bare.lineItems).toEqual([])
  })

  it('does not read a header or a total as a line', () => {
    /*
     * The furniture of a table: a header row, and a total. Neither is a thing
     * anybody wants quoted, and both have a number in them.
     *
     * `Total  |  Amount  |  406` is the case that pins the rule a part number
     * must contain a digit: without it, `Total` read as a part number and the
     * line arrived in the quotation with `Amount` for a description.
     */
    const table = `S/N  |  Description  |  Qty
Total  |  Amount  |  406
Total .......... 406`
    expect(linesFrom(table)).toEqual([])
  })
})

describe('A date is read only where it can be read one way (§S)', () => {
  it('reads ISO and worded dates', () => {
    expect(dateFrom('2026-12-24').day).toBe('2026-12-24')
    expect(dateFrom('24 December 2026').day).toBe('2026-12-24')
    expect(dateFrom('Dec 24, 2026').day).toBe('2026-12-24')
  })

  it('reads a numeric date whose day cannot be a month', () => {
    expect(dateFrom('24/12/2026').day).toBe('2026-12-24')
    expect(dateFrom('12/24/2026').day).toBe('2026-12-24')
  })

  it('refuses one that could be read two ways, and says so', () => {
    // 3 April or 4 March: §S's locales disagree, and picking the likelier one
    // is wrong for half the world. Blank, and highlighted for a person.
    const read = dateFrom('03/04/2027')
    expect(read.day).toBeUndefined()
    expect(read.uncertain).toBe('03/04/2027')

    const deadline = deadlineFrom('Deadline: 03/04/2027')
    expect(deadline.day).toBeUndefined()
    expect(readRfq('Deadline: 03/04/2027').uncertain).toEqual(['03/04/2027'])
  })
})

describe('The buyer’s reference is carried, not interpreted', () => {
  it('reads the labels an enquiry actually uses', () => {
    expect(referenceFrom('RFQ No: 080743')).toBe('080743')
    expect(referenceFrom('Reference: P012717')).toBe('P012717')
    expect(referenceFrom('Ref - ABC/2026/11')).toBe('ABC/2026/11')
    expect(referenceFrom('Tender no. T-4471')).toBe('T-4471')
  })

  it('stops at the reference, so the same RFQ reads the same way twice', () => {
    // The duplicate check compares these strings. "(urgent)" on one forward
    // and not the other would make one enquiry look like two.
    expect(referenceFrom('RFQ No: 080743 (urgent)')).toBe('080743')
  })
})

describe('The enquiry labels are the locale’s own words (Rule #4)', () => {
  it('reads a reference under the locale’s word for the answer document', () => {
    // "Request for quotation" in Lagos, "request for quote" in Manchester. A
    // hardcoded list reads one region's emails and silently misses the other,
    // which is the same bug as a hardcoded word on a page — found later.
    const profile = regionProfile('GB')
    const terms = searchTerms(profile, 'quotation', null)
    for (const term of terms) {
      expect(referenceFrom(`Request for ${term} no. 080743`, profile)).toBe('080743')
    }
  })

  it('reads a deadline written as "<their word> by"', () => {
    const profile = regionProfile('NG')
    const term = searchTerms(profile, 'quotation', null)[0] ?? 'quotation'
    expect(deadlineFrom(`${term} by: 24 December 2026`, profile).day).toBe('2026-12-24')
  })
})

/**
 * A phone screenshot of a mail with a table in it, as the reader gives it back:
 * the tall cell comes out line by line, and only its last line is beside the
 * quantity. Every wrong answer refused here was given for a real one.
 */
describe('A table cell broken over many lines', () => {
  const MAIL = `Kindly treat urgently!!!
address; FMN AGBARA
CHARGER,BATTERY;
TYPE LI-ION, POWER
SUPPLY 48 V, 350 A
350 A OUTPUT
0312456 Systems
Sunlight S.A,
REFERENCE NO: LI-
1 P144347 |ONFORCE 3P-48V-350A 3.00
Ada B. Obi
Asst Procurement Manager
Flour Mills of Nigeria PLC
Lagos State, Nigeria`

  it('takes the one row that has a quantity, and no part number as a quantity', () => {
    expect(readRfq(MAIL).lineItems).toEqual([
      { description: 'ONFORCE 3P-48V-350A', quantityMilli: 3_000, itemNumber: 'P144347' },
    ])
  })

  it('takes a row whose number was read as a letter and whose edge was read as a bar', () => {
    expect(readRfq('n P059419 ASSEMBLY. 12.00 |').lineItems).toEqual([{ description: 'ASSEMBLY.', quantityMilli: 12_000, itemNumber: 'P059419' }])
  })

  it('takes nothing off the phone around it: not the clock, not the buttons', () => {
    expect(readRfq('16050 P © @ Wl =\n7 & Delete Reply Forward Move More').lineItems).toEqual([])
    expect(readRfq('3 TV\n20 starter @ 24V').lineItems).toHaveLength(2)
  })

  it('leaves the reference blank rather than half a model number', () => {
    expect(readRfq(MAIL).buyerReference).toBeUndefined()
    expect(readRfq('RFQ No: 080743 (urgent)').buyerReference).toBe('080743')
  })

  it('offers the business first, then the person, and no sentences', () => {
    expect(likelyNames(MAIL, []).map((option) => option.name)).toEqual(['Flour Mills of Nigeria PLC', 'Ada B. Obi'])
  })
})

/** A trader's own note, photographed and typed in: numbers, prices and all. */
describe('What somebody typed off a handwritten note', () => {
  it('takes the reference as people write it, and no price for a quantity', () => {
    expect(readTyped('RFQ 80600\n1) 250k\n2) 370k\n24mm')).toMatchObject({ buyerReference: '80600', lineItems: [] })
    expect(readTyped('RFQ for 20 bags of cement').buyerReference).toBeUndefined()
  })

  it.each([
    ['20 bags of cement', 'cement', 20_000],
    ['cement 20 bags', 'cement', 20_000],
    ['iron rods x 40', 'iron rods', 40_000],
  ])('reads %s', (typed, description, quantityMilli) => {
    expect(readTyped(typed).lineItems).toMatchObject([{ description, quantityMilli }])
  })
})

describe('The number a request is called by', () => {
  it('has the word the buyer uses in front of it', () => {
    expect(numberIn('RFQ No: 0007123')).toBe('RFQ 0007123')
    expect(numberIn('PR No. 0099231')).toBe('PR 0099231')
    expect(numberIn('Purchase Requisition No: 0099231')).toBe('PR 0099231')
    expect(numberIn('Reference: RFQ 0007123')).toBe('RFQ 0007123')
    expect(numberIn('Reference: PR-0099231')).toBe('PR 0099231')
    expect(numberIn('Reference: P012717')).toBe('P012717')
  })
  it('is found in the middle of a line, and a quantity is not one', () => {
    expect(numberIn('Kindly quote on RFQ 0007123 for motors')).toBe('RFQ 0007123')
    expect(numberIn('see PR#0099231, urgent')).toBe('PR 0099231')
    expect(numberIn('RFQ 20 bags of cement')).toBeUndefined()
    expect(numberIn('we expr 12345 and pr 12345 bags')).toBeUndefined()
    expect(numberIn('please quote cement')).toBeUndefined()
  })
})

describe('a line that says which figure is its part number', () => {
  it('is read with all its words, its number and how many', () => {
    expect(linesFrom('1. CHARGER,BATTERY; TYPE LI-ION, 48V 350A, P/N 0312456 Systems Sunlight 2 pcs')).toEqual([
      { description: 'CHARGER,BATTERY; TYPE LI-ION, 48V 350A, P/N 0312456 Systems Sunlight', quantityMilli: 2000, itemNumber: '0312456', unit: 'pcs' },
    ])
  })
  it('is not one without a count of something at the end', () => {
    for (const row of ['CHARGER,BATTERY; 48V 350A, P/N 0312456', 'Please quote P/N 0312456 by 30']) expect(linesFrom(row)).toEqual([])
  })
})
