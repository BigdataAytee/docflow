import { describe, expect, it } from 'vitest'

import type { LineItem } from '../documents/types'
import { quotationFromRequest } from './convert'
import { nameOf, reworded, shortName, shortened, unspecified } from './naming'
import type { RequestRecord } from './types'

const PUMP =
  'PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,CURRENT 9.5A,POTENTIAL 220VAC,PHASE QUANTITY SINGLE,PRIME Mover POWER RATING 1.1KW,FREQUENCY 50HZ,MAXIMUM DISCHARGE FLOW RATE 30M3/HR,OUTLET SIZE DN50,MANUFACTURER P/N X1100F'

const request: RequestRecord = {
  id: 'req_1', companyId: 'co_1', number: 'REQ-0001', receivedAt: '2026-12-01', changedAt: '2026-12-01', pages: [],
  lineItems: [
    { description: PUMP, quantityMilli: 1_000 },
    { description: PUMP, name: 'Sewage pump', quantityMilli: 1_000, itemNumber: 'X1100F' },
    { description: 'Washers', quantityMilli: 1_000 },
  ],
}

describe('An item is called by a short name (owner, 28 Dec 2026)', () => {
  it('says what it is and what tells it apart, and nothing else', () => {
    expect(shortName(PUMP)).toBe('Sewage centrifugal pump unit 220VAC 1.1kW')
  })
  it('leaves alone what is already a name', () => {
    for (const name of ['Washers', 'Flexible cable 4x1.5mm, 100 metres', 'Tyre, 10.00-20 16PR']) expect(shortName(name)).toBe(name)
  })
  it('cuts a long sentence between two words', () => {
    const long = 'Supply of heavy duty industrial battery charger for electric forklift trucks complete with cables and connectors'
    expect(long.toLowerCase()).toContain(shortName(long).toLowerCase())
    expect(shortName(long).length).toBeLessThanOrEqual(60)
    expect(shortName(long)).not.toMatch(/\s$/)
  })
  it('uses the name whoever read the page gave it', () => {
    expect(nameOf({ description: 'Pump for the sewage pit behind the mill', name: 'Sewage pump' })).toBe('Sewage pump')
  })
})

describe('A quotation from a request uses them, and every word is one tap away', () => {
  const { lineItems } = quotationFromRequest(request, { currency: 'NGN' })
  it('by default', () => {
    expect(lineItems.map((line) => line.description)).toEqual(['Sewage centrifugal pump unit 220VAC 1.1kW, P/N X1100F', 'Sewage centrifugal pump unit 220VAC 1.1kW, P/N X1100F', 'Washers'])
  })
  it('puts every word back, and takes them off again', () => {
    const full = reworded(lineItems, request, 'full')!
    expect(full[0]?.description).toBe(PUMP)
    expect(reworded(full, request, 'full')).toBeNull()
    expect(reworded(full, request, 'short')).toEqual(lineItems)
  })
  it('knows a draft from when the number came first', () => {
    const before = [{ ...lineItems[1]!, description: 'X1100F – Sewage pump' }]
    expect(reworded(before, request, 'full')?.[0]?.description).toBe(PUMP)
  })
  it('never writes over what a person wrote', () => {
    const mine: LineItem[] = lineItems.map((line, at) => (at === 0 ? { ...line, description: 'The big pump' } : line))
    expect(reworded(mine, request, 'full')?.[0]?.description).toBe('The big pump')
  })
})

describe('a long description, however it got there', () => {
  const RUN = 'PUMP UNIT CENTRIFUGAL TYPE SEWAGE CURRENT 16.5A PHASE QUANTITY SINGLE POTENTIAL 230V MOUNTING VERTICAL ENCLOSURE CAST IRON'
  it('is cut with its commas lost, and from an enquiry whatever its shape', () => {
    expect(unspecified(RUN).length).toBeLessThan(45)
    expect(unspecified(RUN)).toBe('Sewage pump unit centrifugal 230V 16.5A')
    const plain = 'BEARING BALL DEEP GROOVE FOR THE MAIN CONVEYOR DRIVE MOTOR NUMBER FOUR IN THE PACKING HALL'
    expect(unspecified(plain)).toBe(plain)
    expect(unspecified(plain, true).length).toBeLessThanOrEqual(60)
  })
  it('is left alone when somebody could have typed it', () => {
    for (const typed of ['Steel plate, 5m, 2m, 10mm', 'Supply and installation of one 20kVA generator at the Apapa office, with the cable and one year of service'])
      expect(unspecified(typed)).toBe(typed)
  })
  it('is cut on a document’s lines, keeping the part number, wherever it stood', () => {
    const line = (description: string) => ({ id: description, description, quantityMilli: 1000, unitPriceMinor: 0 }) as unknown as Parameters<typeof shortened>[0][number]
    const [first, second] = shortened([line(`10044 – ${RUN}`), line('Fan belt')]) ?? []
    expect(first?.description).toBe('Sewage pump unit centrifugal 230V 16.5A, 10044')
    expect(shortened([line(`${RUN}, X1100F`)])?.[0]?.description).toBe('Sewage pump unit centrifugal 230V 16.5A, X1100F')
    expect(second?.description).toBe('Fan belt')
    expect(shortened([line('Fan belt')])).toBeNull()
  })
})
