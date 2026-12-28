import { describe, expect, it } from 'vitest'

import { askedIn, onFile } from './enquiry'

const PHONE = '0803 555 0101'
const LIST = '2 pcs hex bolt M12\n5 pcs fan belt A42'

describe('copied into the chat', () => {
  it.each([
    'Good morning, how much is your 20kva generator?',
    'Do you have Perkins oil filter 2654403',
    'We need 40 bags of cement delivered on Monday',
    'Kindly quote for the items below',
    'Please send us your price for a water pump',
    'I need a quotation for 5 pumps',
    'Quotation needed urgently for a gearbox',
    LIST,
    'P144347 | Charger 48V | 3 pcs',
  ])('is asked about: %s', (words) => {
    expect(askedIn(words, words, PHONE)).toBe(words)
  })
  it.each([
    'Meeting moved to Tuesday',
    '2 Wharf Road\nApapa, Lagos',
    '0803 111 2222',
    '12 Creek Road, Apapa\n14 Marina Street, Lagos',
    '25 December 2026',
    'Thank you, payment has been made',
    'ok',
    // Their own paper, by its number.
    `QUOTATION\nTel: ${PHONE}\n1. 02 BALL VALVE N80,000`,
    'Make a quotation for Okoro: 5 pumps at 20,000',
  ])('is not: %s', (words) => {
    expect(askedIn(words, words, PHONE)).toBeNull()
  })
  it('is only the part that was copied', () => {
    expect(askedIn(`quote this for Okoro\n${LIST}`, `${LIST}\r\n`, PHONE)).toBe(LIST)
  })
  it('is nothing once it has been taken out of the box again', () => {
    expect(askedIn('who owes me money?', LIST, PHONE)).toBeNull()
  })
})

describe('typed or spoken', () => {
  it.each(['Dear Sir, kindly send us your best price for a 20kva generator', LIST, 'REQUEST FOR QUOTATION\n1. Hex bolt  20 pcs'])('is asked about: %s', (words) => {
    expect(askedIn(words, '', PHONE)).toBe(words)
  })
  it.each([
    'who owes me money?',
    'how much did we charge Okoro for the pump last time?',
    'Make a quotation for Flour Mills: 5 pumps, 2 belts',
    'please create an invoice for Okoro\n2 pcs hex bolt\n5 pcs fan belt',
    'I want you to make a waybill\n2 pcs hex bolt\n5 pcs fan belt',
    'Quotation for Okoro\n2 pcs hex bolt\n5 pcs fan belt',
    'show me the last quotation for Dangote',
    'add 50% to the prices, delivery 3 weeks, valid 30 days',
    'which quotations are waiting for an answer?',
  ])('is an instruction, and not asked about: %s', (words) => {
    expect(askedIn(words, '', PHONE)).toBeNull()
  })
})

describe('on a file or a picture', () => {
  it('is an enquiry by its words, or by the rows a picture was read into', () => {
    expect(onFile('REQUEST FOR QUOTATION', PHONE)).toBe(true)
    expect(onFile('Buyer: Okoro\n1. | Gearbox for a Hilux | quantity not given', PHONE)).toBe(true)
    expect(onFile('Meeting moved to Tuesday', PHONE)).toBe(false)
    expect(onFile('', PHONE)).toBe(false)
  })
})
