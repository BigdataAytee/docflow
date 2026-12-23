import { describe, expect, it } from 'vitest'

import type { RequestPage, RequestRecord } from '../../domain/requests/types'
import { requestEntries } from './index'
import { placeWords } from './ingest'
import { excerptOf, highlights, matchRequest, wordsUnder } from './match'
import { search } from '../search'

const page = (text: string, id = 'p'): RequestPage => ({ id, text, addedAt: '2026-12-20T09:00:00Z' })

const EMAIL = [
  'From: Ngozi Bello <ngozi@flourmills.example>',
  'Flour Mills of Nigeria, Km 12 Badagry Road, Agbara',
  'Tel: +234 803 555 0142',
  'Please quote for our Caterpillar forklift:',
  'starter  43102-36601-71   2 pcs',
  'hose 32A66-10101, filter P012717, belt 6PK/1885.B',
].join('\n')

const request = (over: Partial<RequestRecord> = {}): RequestRecord => ({
  id: 'r',
  companyId: 'c',
  number: 'REQ-0007',
  receivedAt: '2026-12-20',
  changedAt: '2026-12-20T09:00:00Z',
  lineItems: [],
  pages: [page(EMAIL)],
  ...over,
})
const finds = (typed: string, over: Partial<RequestRecord> = {}): boolean =>
  matchRequest(request(over), typed) !== null

describe('every word on the picture finds it, with NOTHING extracted', () => {
  it.each([
    '32A66-10101', 'P012717', 'Caterpillar', 'Agbara', 'forklift', 'Flour Mills', 'starter',
    '+234 803 555 0142', '08035550142', '0803 555 0142', '2348035550142', '5550142',
    'ngozi@flourmills.example', 'badagry', 'CATERPILLAR',
  ])('%s', (typed) => expect(finds(typed)).toBe(true))

  it('finds a local number from its international form as well', () => {
    expect(finds('+2348035550142', { pages: [page('Call 0803-555-0142')] })).toBe(true)
  })
})

describe('codes match in part, and whatever the punctuation', () => {
  it.each([
    '32A66', '32a6610101', '32A66 10101', '32A66/10101', '6610101', '32A66.101',
    '310236601', '4310236601', '43102 36601', '3660171', '6PK1885B', '6pk-1885',
  ])('%s', (typed) => expect(finds(typed)).toBe(true))

  it('matches when the READER put a space where the email had a dash', () => {
    expect(finds('32A66-10101', { pages: [page('hose 32A66 - 10101')] })).toBe(true)
    expect(finds('32A66-10101', { pages: [page('hose 32A66\n10101')] })).toBe(true)
  })

  it('does not find what is not there', () => {
    for (const typed of ['32A67', 'P012718', 'excavator', '---', '  ']) expect(finds(typed)).toBe(false)
    // Across a space only for codes: `arty` is not in `car tyre`.
    expect(finds('arty', { pages: [page('car tyre')] })).toBe(false)
  })
})

describe('one box covers the rest too', () => {
  it('searches the number, the customer, and every detail typed by hand', () => {
    const typed = request({
      pages: [],
      buyerName: 'Okoro & Sons',
      buyerReference: 'T/44-71',
      deliveryLocation: 'Trans-Amadi',
      lineItems: [{ description: 'Gasket', itemNumber: 'GX.9-1', quantityMilli: 1000, unit: 'cartons' }],
    })
    for (const query of ['REQ-0007', 'req7'.replace('7', '0007'), 'okoro', 't4471', 'trans amadi', 'gasket', 'gx91', 'cartons', 'dangote']) {
      expect(matchRequest(typed, query, 'Dangote Cement'), query).not.toBeNull()
    }
  })

  it('finds words from different pages together', () => {
    const pages = [page('Okoro and Sons'), page('terms'), page('hydraulic hose')]
    expect(matchRequest(request({ pages }), 'okoro hose')).not.toBeNull()
    expect(matchRequest(request({ pages }), 'okoro gasket')).toBeNull()
  })

  it('is the same search from Home', () => {
    const entries = requestEntries([request()])
    expect(search(entries, '3660171').map((entry) => entry.id)).toEqual(['r'])
    expect(search(entries, '32A67')).toEqual([])
  })
})

describe('it says where', () => {
  it('names page 4 of 5', () => {
    const pages = ['one', 'two', 'three', 'deliver to Agbara depot', 'five'].map((text) => page(text))
    const hit = matchRequest(request({ pages }), 'agbara')
    expect(hit?.page).toBe(3)
    expect(hit?.excerpt).toEqual({ before: 'deliver to ', match: 'Agbara', after: ' depot' })
  })

  it('points at the code as it was written, however it was typed', () => {
    const [range] = highlights(page(EMAIL), '310236601')
    expect(range && EMAIL.slice(range.start, range.end)).toBe('3102-36601')
    expect(range && excerptOf(EMAIL, range).match).toBe('3102-36601')
  })

  it('pairs each word with its own box, repeats included', () => {
    const text = 'qty 6\nsize 6\n32A66-10101'
    const seen = ['qty', '6', 'size', '6', '32A66-10101'].map((t, at) => ({ t, x: 0.1, y: at / 10, w: 0.2, h: 0.05 }))
    const words = placeWords(text, seen)
    const at = (typed: string) => wordsUnder(words, highlights(page(text), typed)).map((word) => word[3])
    expect(at('size 6')).toEqual([0.2, 0.3])
    expect(at('32a66')).toEqual([0.4])
  })
})

it('answers a keystroke at once over 300 requests of 5 full pages', () => {
  const long = `${EMAIL}\n`.repeat(12)
  const many = Array.from({ length: 300 }, (_, i) =>
    request({ id: `r${i}`, pages: Array.from({ length: 5 }, () => page(long)) }),
  )
  many.forEach((each) => matchRequest(each, 'warm'))
  const began = performance.now()
  expect(many.filter((each) => matchRequest(each, 'zz99-nowhere') !== null)).toEqual([])
  const took = performance.now() - began
  console.info(`search over 1,500 pages: ${took.toFixed(1)} ms`)
  expect(took).toBeLessThan(400)
})

describe('Short codes, and a page read twice', () => {
  const page = (text: string, also?: string): RequestRecord['pages'][number] => ({
    id: 'pg',
    text,
    addedAt: '2026-12-20',
    ...(also === undefined ? {} : { also }),
  })
  const request = (...pages: RequestRecord['pages']): RequestRecord => ({
    id: 'r',
    companyId: 'c',
    number: 'REQ-0001',
    receivedAt: '2026-12-20',
    changedAt: '2026-12-20',
    lineItems: [],
    pages,
  })

  it('finds 48V where the page has 48 V, and does not find words across a gap', () => {
    const charger = request(page('POWER SUPPLY 48 V, 350 A'))
    expect(matchRequest(charger, '48V')?.page).toBe(0)
    expect(matchRequest(charger, 'v35')).not.toBeNull()
    expect(matchRequest(request(page('car tyre')), 'rty')).toBeNull()
  })

  it('finds a file by its name when nothing in it could be read', () => {
    const drawing = request({ ...page(''), file: { name: 'pump-drawing.dwg', type: '' }, reading: 'unreadable' })
    expect(matchRequest(drawing, 'pump drawing')).not.toBeNull()
  })

  it('finds on its page what only the second reading saw', () => {
    const hit = matchRequest(request(page('first'), page('BATTAERY', 'CHARGER,BATTERY')), 'battery')
    expect(hit).toMatchObject({ page: 1, excerpt: { match: 'BATTERY' } })
  })
})
