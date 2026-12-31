import { describe, expect, it } from 'vitest'

import { reworded, wordedAs } from './naming'
import { labelledIn, partNumberOf } from './partNumber'
import type { RequestLine } from './types'

const line = (description: string, itemNumber?: string, name?: string): RequestLine => ({ description, quantityMilli: 1000, ...(itemNumber === undefined ? {} : { itemNumber }), ...(name === undefined ? {} : { name }) })

describe('the part number (owner, 31 Dec 2026: "when you see P stroke N, that is the part number")', () => {
  it.each([
    ['P/N: 55X10-0042 Acme', '55X10-0042'], ['p/n 0419988 Any Systems S.A.', '0419988'], ['PART NO. 55X10-0042 - GROUP 01', '55X10-0042'], ['Part number: QQ/7001', 'QQ/7001'],
    ['P/N: 55X10-\n0042 Acme', '55X10-0042'], ['MANUFACTURER P/N X1100F', 'X1100F'], ['(P/N LX-100)', 'LX-100'], ['P N: 7788-1', undefined], ['PN: 7788-1', '7788-1'], ['OEM No 5512-A.', '5512-A'], ['P\\N 6677', '6677'],
    ['part no longer made', undefined], ['spare part numbers to follow', undefined], ['PIN 10MM', undefined], ['UP/N 55', undefined],
  ])('is read from %j', (words, number) => expect(labelledIn(words)[0]?.number).toBe(number))

  it('comes before the buyer’s own code, which is used where there is no other', () => {
    expect(partNumberOf(line('BRAKE SHOE; P/N: 55X10-0042 Acme', 'S099881'))).toEqual({ number: '55X10-0042', isLabelled: true })
    expect(partNumberOf(line('BRAKE SHOE', 'S099881'))).toEqual({ number: 'S099881', isLabelled: false })
    expect(partNumberOf(line('BRAKE SHOE'))).toBeUndefined()
  })
})

describe('what goes on the quotation: the kind, the thing, what it is bought by, and its number', () => {
  it.each([
    ['TIRE, SOLID; COMMERCIAL SIZE 150/60-8, TIRE RIM NOMINAL DIAMETER 4.0E, MATERIAL NATURAL RUBBER, OUTSIDE DIAMETER 390 MM, WIDTH 140 MM, APPLICATION FORKLIFT TRUCK; P/N: QQ/7001 Acme Manufacturing, Inc., HEAVY DUTY.', 'S099880', 'Solid tire 150/60-8, P/N QQ/7001'],
    ['BRAKE SHOE; APPLICATION FORKLIFT, SPECIFICATION WITHOUT PIN; P/N: 55X10-0042 Acme Corporation, SHOE & LINING ASSY PART NO. 55X10-0042 - GROUP 01.', 'S099881', 'Brake shoe for forklift, P/N 55X10-0042'],
    ['CHARGER,BATTERY; TYPE LI-ION, POWER SUPPLY 48 V, 350 A OUTPUT, DIMENSION 700X600X1500(LXBXH) MM; P/N: 0419988 Any Systems S.A., REFERENCE NO: XX', 'S099882', 'Li-ion battery charger 48V 350A, P/N 0419988'],
    ['FILTER, OIL; P/N: LX-100 Acme', 'S099883', 'Oil filter, P/N LX-100'],
    ['FILTER, AIR; TYPE FIBER DUST SHEET, DIMENSIONS 2000X900X25 MM, MATERIAL FELT', 'S099884', 'Fiber dust sheet air filter 2000X900X25 MM, S099884'],
    ['VALVE, BALL; SIZE 1/2 IN, MATERIAL STAINLESS STEEL, STEAM RATED', 'S099885', 'Stainless steel ball valve 1/2 IN, steam rated, S099885'],
    ['BATTERY; VOLTAGE 12 V, CAPACITY 150 AH, TYPE LEAD ACID', undefined, 'Lead acid battery 12V 150Ah'],
    ['OIL FILTER P/N 1X-0750', 'S099886', 'OIL FILTER, P/N 1X-0750'],
    ['Hex bolt M12 x 50mm', 'S099887', 'Hex bolt M12 x 50mm, S099887'],
  ])('%s', (words, code, said) => expect(wordedAs(line(words, code), 'short')).toBe(said))

  it('is not cut to a word because whoever read the picture called it by one', () =>
    expect(wordedAs(line('CHARGER,BATTERY; TYPE LI-ION, POWER SUPPLY 48 V; P/N: 0419988 Any', 'S1', 'Charger'), 'short')).toBe('Li-ion battery charger 48V, P/N 0419988'))

  it('is offered to a draft that has the old short name, and not over what a person wrote', () => {
    const asked = line('BRAKE SHOE; APPLICATION FORKLIFT; P/N: 55X10-0042 Acme', 'S099881')
    const draft = (description: string) => [{ id: 'li_r_0', description, quantityMilli: 1000, taxable: true }]
    const short = (description: string) => reworded(draft(description), { id: 'r', lineItems: [asked] }, 'short')?.[0]?.description
    expect(short('Brake shoe, S099881')).toBe('Brake shoe for forklift, P/N 55X10-0042')
    expect(short('Our best brake shoe, S099881')).toBeUndefined()
  })
})
