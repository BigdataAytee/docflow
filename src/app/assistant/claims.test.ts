import { describe, expect, it } from 'vitest'

import { namedIn, wantsOne, wantsSummary, wantsToSee } from './claims'

describe('a document that is there already is shown', () => {
  it.each([
    'show me the invoice for Okoro', 'let me see the quote', 'please show me the latest quote', 'can I see the draft', 'give me the invoice for Okoro', 'send me the PO', 'I need the last receipt',
    'give me INV-0003', 'bring out the waybill', 'open QUO-0007', 'display it', 'summarise INV-0003', 'give me a summary of the quotation', 'what is on the invoice?', 'what’s in the waybill', 'tell me about the last invoice', 'summarise it',
    'show me the PDF then the summary', 'give me the quotation we made for Okoro',
  ])('%s', (said) => expect([wantsToSee(said), wantsOne(said)]).toEqual([true, false]))
  it.each([
    'give me an invoice for 3 pumps', 'make a quotation for Okoro', 'quote this', 'give me the quotation for this request', 'I need a quote for 3 hoses', 'draft an invoice', 'do an invoice', 'make the quotation and let me see it', 'prepare the invoice for Okoro',
  ])('and one to be made is still made: %s', (said) => expect(wantsOne(said)).toBe(true))
  it.each(['how do I open an invoice?', 'who owes me money?', 'give me a summary of what everybody owes', 'show me the prices online'])('and this is neither: %s', (said) => expect([wantsToSee(said), wantsOne(said)]).toEqual([false, false]))
  it('knows when words are wanted under it', () =>
    expect(['show me INV-0003', 'show me INV-0003 and a summary', 'summarise it'].map(wantsSummary)).toEqual([false, true, true]))
})

it('knows a paper by its own number, and never by part of another', () => {
  const papers = ['INV-0003', 'INV-00031', 'QUO-0007', '7'].map((name) => ({ id: name, names: [name] }))
  expect(namedIn('It is INV-00031.', papers)).toEqual(['INV-00031'])
  expect(namedIn('inv-0003 and QUO-0007, for 7', papers)).toEqual(['INV-0003', 'QUO-0007'])
  expect(namedIn('A1 A2 A3 A4', ['A1', 'A2', 'A3', 'A4'].map((id) => ({ id, names: [`${id}`.padEnd(2)] })))).toEqual([])
})
