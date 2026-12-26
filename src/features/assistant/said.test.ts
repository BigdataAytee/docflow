import { describe, expect, it } from 'vitest'

import { Said } from './said'

const said = (text: string): Said => {
  const heard = new Said()
  heard.add(text)
  return heard
}

describe('what was said', () => {
  it.each([
    ['the starter is 45,000', 45_000], ['N45,000.00 each', 45_000], ['₦45000/=', 45_000], ['45k', 45_000], ['45 k', 45_000],
    ['1.5m', 1_500_000], ['2 million', 2_000_000], ['45 000,00', 45_000], ['45.000,00', 45_000], ['add 7.5%', 7.5],
    ['add fifty percent', 50], ['4pcs', 4], ['2x45,000', 45_000], ['2x45,000', 2], ['(12)', 12], ['Qty:8', 8], ['it is 300.', 300],
    ['a starter', 1],
  ])('%s has %d in it', (text, value) => expect(said(text).number(value)).toBe(true))

  it.each([
    ['part 32A66-10101', 10_101], ['part 32A66-10101', 32], ['45,000', 45], ['45,000', 4_500], ['', 0], ['four at 45k', 180_000],
  ])('%s has no %d in it', (text, value) => expect(said(text).number(value)).toBe(false))

  it('knows a part number however it is written, and not one that is only like it', () => {
    const heard = said('STARTER ASSY 32a66 10101 (Mitsubishi)')
    expect(heard.words('32A66-10101')).toBe(true)
    expect(heard.words('32A66-10102')).toBe(false)
    expect(heard.words('  -- ')).toBe(false)
    // Most of one is a different part.
    expect(heard.words('32A66-1010')).toBe(false)
    expect(heard.words('2A66-10101')).toBe(false)
    expect(heard.words('Mitsu')).toBe(false)
  })

  it('picks out the figures nobody gave', () => {
    const heard = said('PR 0099231, two at N45,000.00, part 32A66-10101, 24V')
    expect(heard.madeUp('Two of 32A66-10101 (24V) at ₦45,000.00, ref PR 0099231.')).toEqual([])
    expect(heard.madeUp('9 weeks, 32A66-10109, ₦46,000.00')).toEqual(['9', '32A66-10109', '₦46,000.00'])
  })

  it('knows a place written over two lines, and not one with a part nobody said', () => {
    const said = new Said()
    said.add('Honeywell Flour Mills FZE L.P.O:\nShagamu, Date:\nLagos. TIN NO: 01616489')
    expect(said.place('Shagamu, Lagos')).toBe(true)
    expect(said.place('Shagamu, Ogun')).toBe(false)
    expect(said.place(', ')).toBe(false)
  })

  it('counts weeks and months as days, and nothing nobody said', () => {
    const said = new Said()
    said.add('VALIDITY OF QUOTE: THREE (3) WEEK')
    expect(said.days(21)).toBe(true)
    expect(said.days(14)).toBe(false)
    expect(said.days(90)).toBe(false)
    said.add('good for two months')
    expect(said.days(60)).toBe(true)
  })
})
