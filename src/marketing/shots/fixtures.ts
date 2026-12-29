/**
 * The records a store screenshot is taken of.
 *
 * These are **not** the §R first-run sample. That sample is deliberately
 * marked in the UI as a sample and excluded from balances — which is right
 * inside the app and wrong in a store listing, where a "SAMPLE" badge across
 * every screenshot describes a product nobody wants. Removing the badge while
 * keeping the sample records would be worse: the app would be depicting
 * records as ordinary that it labels as samples.
 *
 * So these are their own thing: ordinary demo records for a demo company,
 * created for the screenshot build and reachable nowhere else. They ship in
 * `dist-shots`, never in `dist` — asserted by a test, because "it is only in
 * the screenshot build" is a claim that rots.
 *
 * Every figure is plausible for the market and obviously modest. Nothing here
 * states a fact about DocFlow — no user counts, no ratings, no savings — for
 * the same reason the Offer markup carries no invented price.
 */

import type { PageWord } from '../../domain/requests/types'
import { type MemoryState, emptyState } from '../../data/repositories'
import type { DocumentRecord } from '../../data/repositories/types'
import { quantity } from '../../domain/documents/types'
import { computeTotals } from '../../domain/money/totals'
import { TERMINOLOGY_TABLES } from '../../domain/locale/data/terminology'
import { regionProfile } from '../../features/settings/region'

export const SHOT_COMPANY_ID = 'co_shots'

/** A believable trading name per market, and its customers. */
interface MarketFixture {
  readonly company: string
  readonly customers: readonly { id: string; name: string; address: string }[]
  /** Minor units, in the region's own currency. */
  readonly amounts: readonly number[]
}

export const MARKETS: Readonly<Record<string, MarketFixture>> = {
  NG: {
    company: 'Dynamic Renaissance Ltd',
    customers: [
      { id: 'cu_1', name: 'Okoro & Sons', address: 'Ifo, Ogun State' },
      { id: 'cu_2', name: 'Adeyemi Hardware', address: 'Ikeja, Lagos' },
      { id: 'cu_3', name: 'Chukwu Building Supplies', address: 'Abeokuta' },
    ],
    amounts: [185_000_00, 42_500_00, 96_000_00],
  },
  GH: {
    company: 'Akoto Trading Ltd',
    customers: [
      { id: 'cu_1', name: 'Mensah & Partners', address: 'Osu, Accra' },
      { id: 'cu_2', name: 'Boateng Hardware', address: 'Kumasi' },
      { id: 'cu_3', name: 'Asante Supplies', address: 'Tema' },
    ],
    amounts: [4_250_00, 1_180_00, 2_640_00],
  },
  GB: {
    company: 'Northgate Joinery Ltd',
    customers: [
      { id: 'cu_1', name: 'Hartley & Co', address: 'Stockport' },
      { id: 'cu_2', name: 'Ferndale Builders', address: 'Manchester' },
      { id: 'cu_3', name: 'Brookside Interiors', address: 'Leeds' },
    ],
    amounts: [2_480_00, 615_00, 1_340_00],
  },
  US: {
    company: 'Westbrook Contracting LLC',
    customers: [
      { id: 'cu_1', name: 'Halvorsen & Daughters', address: 'Austin, TX' },
      { id: 'cu_2', name: 'Cedar Ridge Builders', address: 'Round Rock, TX' },
      { id: 'cu_3', name: 'Lakeview Interiors', address: 'San Marcos, TX' },
    ],
    amounts: [3_150_00, 780_00, 1_925_00],
  },
  FR: {
    company: 'Atelier Fontaine SARL',
    customers: [
      { id: 'cu_1', name: 'Maison Bertrand', address: 'Lyon' },
      { id: 'cu_2', name: 'Duval & Fils', address: 'Villeurbanne' },
      { id: 'cu_3', name: 'Constructions Morel', address: 'Saint-Étienne' },
    ],
    amounts: [2_940_00, 690_00, 1_480_00],
  },
  ES: {
    company: 'Talleres Herrera SL',
    customers: [
      { id: 'cu_1', name: 'Casa Jiménez', address: 'Sevilla' },
      { id: 'cu_2', name: 'Construcciones Vega', address: 'Dos Hermanas' },
      { id: 'cu_3', name: 'Muebles Ortega', address: 'Utrera' },
    ],
    amounts: [2_310_00, 540_00, 1_270_00],
  },
  AE: {
    company: 'Al Noor Trading LLC',
    customers: [
      { id: 'cu_1', name: 'Al Rashid Stores', address: 'Deira, Dubai' },
      { id: 'cu_2', name: 'Gulf Interiors', address: 'Sharjah' },
      { id: 'cu_3', name: 'Marina Fit-Out', address: 'Abu Dhabi' },
    ],
    amounts: [18_400_00, 4_250_00, 9_600_00],
  },
}

export class NoFixtureError extends Error {}

const line = (id: string, description: string, units: number, minor?: number) => ({
  id,
  description,
  quantityMilli: quantity(units),
  ...(minor === undefined ? {} : { unitPriceMinor: minor }),
  taxable: true,
})

/**
 * FOUR UNITS AND TWO UNITS THAT ADD UP TO THE AMOUNT.
 *
 * The prices used to be `amount / 6` and `amount / 12`, which comes to
 * 4/6 + 2/12 = **five sixths** of the amount. The lines said ₦154,166.66
 * while the record's `totalMinor` said ₦185,000.00, and both were on screen
 * at once: the printed page totalled the lines, the balance strip under it
 * read the stored figure. Found by opening the demo and reading the two
 * numbers, not by any guard.
 *
 * Four of the first and two of the second, summing to the amount exactly.
 * `amount` is always whole currency units, so `amount - 4 * first` is even
 * and the second price is a whole number of minor units — no rounding to
 * leave a kobo behind (Rule #3).
 */
const unitPrices = (amount: number): readonly [number, number] => {
  const first = Math.floor(amount / 6)
  return [first, (amount - first * 4) / 2]
}

/**
 * Issued documents, because a list of drafts is not what the app is for — and
 * because an issued document carries the reference and frozen labels a
 * screenshot should show (§M, Rule #5).
 */
function documents(companyId: string, currency: string, market: MarketFixture): DocumentRecord[] {
  const out: DocumentRecord[] = []
  const specs = [
    { type: 'invoice' as const, status: 'sent', prefix: 'INV' },
    { type: 'quotation' as const, status: 'sent', prefix: 'QUO' },
    { type: 'receipt' as const, status: 'issued', prefix: 'REC' },
    { type: 'waybill' as const, status: 'dispatched', prefix: 'WAY' },
  ]

  for (const spec of specs) {
    market.customers.forEach((customer, index) => {
      const amount = market.amounts[index] ?? 0
      const money = spec.type !== 'waybill'
      const [firstPrice, secondPrice] = unitPrices(amount)
      const lineItems = [
        line('li_1', 'Hardwood panels', 4, money ? firstPrice : undefined),
        line('li_2', 'Fixings and fittings', 2, money ? secondPrice : undefined),
      ]
      /*
       * The stored total comes from the SAME function a real issue uses, over
       * the same lines, so the record cannot disagree with the page drawn from
       * it. `showcase.ts` fixes this for the in-app samples and says why; the
       * screenshot fixtures were left declaring a total by hand.
       */
      const totals = money
        ? computeTotals({ type: spec.type, currency, lines: lineItems })
        : null
      out.push({
        id: `${spec.type}_${index + 1}`,
        companyId,
        type: spec.type,
        status: spec.status,
        customerId: customer.id,
        currency,
        lineItems,
        issueDate: `2026-0${index + 3}-1${index + 2}`,
        issuedReference: `${spec.prefix}-00${index + 1}`,
        frozenLabels: null,
        totalMinor: totals?.payable.minor ?? 0,
        ...(spec.type === 'waybill'
          ? { deliveryAddress: customer.address, driverName: 'Musa', vehicleNumber: 'LAG-482' }
          : {}),
        ...(spec.type === 'receipt' ? { paymentId: `pay_${index + 1}` } : {}),
      })
    })
  }
  return out
}

const ENQUIRY_LINES = [
  'Request for quotation',
  '',
  'Tender no. T-4471',
  'Closing: 24 December 2026',
  '',
  '1. 32A66-10101',
  '   Hydraulic hose assembly   12',
  '2. P012717',
  '   Filter element, fuel      6',
]

const ENQUIRY_MORE = [
  'Page 2',
  '',
  'For: Caterpillar forklift',
  'Starter motor 43102-36601-71',
  'Payment: 30 days',
  'Certificates required',
  'Phone: 0800 555 0142',
]

const LINE = { size: 16, wide: 9.6, top: 100, step: 36, left: 20, width: 360, height: 560 }

/** What the phone's reader returns for `emailPicture`: each word and its box. */
const wordsOf = (lines: readonly string[]): PageWord[] => {
  let offset = 0
  return lines.flatMap((line, at) => {
    const from = offset
    offset += line.length + 1
    return [...line.matchAll(/\S+/g)].map((word): PageWord => [
      from + word.index,
      from + word.index + word[0].length,
      (LINE.left + word.index * LINE.wide) / LINE.width,
      (LINE.top + at * LINE.step - LINE.size) / LINE.height,
      (word[0].length * LINE.wide) / LINE.width,
      (LINE.size * 1.3) / LINE.height,
    ])
  })
}

/** A page that looks like one: the gallery is about recognising an email. */
const emailPicture = (lines: readonly string[]): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="560"><rect width="360" height="560" fill="white"/><rect width="360" height="56" fill="#dbe3f4"/><g font-family="monospace" font-size="16" fill="#223">${lines
      .map((line, at) => `<text x="20" y="${LINE.top + at * LINE.step}" textLength="${line.length * LINE.wide}" xml:space="preserve">${line}</text>`)
      .join('')}</g></svg>`,
  )}`

/** A page of a notebook, each letter leaning its own way. */
const notePicture = (lines: readonly string[]): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="420"><rect width="360" height="420" fill="#fbf6e6"/>${[1, 2, 3, 4, 5]
      .map((row) => `<path d="M0 ${row * 72}h360" stroke="#c9d6ea"/>`)
      .join('')}<g font-family="cursive" font-style="italic" font-size="30" fill="#2b3a75">${lines
      .map((line, row) =>
        [...line]
          .map((letter, at) => {
            const [x, y] = [24 + at * 17, 64 + row * 72 + Math.round(Math.sin(at * 1.7) * 5)]
            return `<text x="${x}" y="${y}" transform="rotate(${Math.round(Math.sin(at * 2.3 + row) * 16)} ${x} ${y})">${letter}</text>`
          })
          .join(''),
      )
      .join('')}</g></svg>`,
  )}`

/** The whole screenshot company, for one market. */
export function shotState(region: string, companyId = SHOT_COMPANY_ID): MemoryState {
  const market = MARKETS[region]
  if (market === undefined) {
    throw new NoFixtureError(
      `No screenshot fixture for region "${region}". A market gets records a local ` +
        'business would recognise, or it does not get a screenshot.',
    )
  }
  const profile = regionProfile(region)

  return {
    ...emptyState(),
    companies: [
      {
        id: companyId,
        name: market.company,
        localeRegion: region,
        // The market's own language, not English. A fixture that quietly said
        // 'en' for France would make the blocked-locale check look like the
        // only thing standing between here and a French screenshot, when in
        // fact there is no French UI to photograph.
        localeLanguage: TERMINOLOGY_TABLES[profile.locale]?.language ?? 'en',
        currency: profile.currency,
        numberingPrefixes: {},
        bankFields: {},
        enabledPaymentMethods: [],
        nameStyle: 'classic',
        logoSize: 'M',
      },
    ],
    customers: market.customers.map((customer) => ({
      id: customer.id,
      companyId,
      kind: 'company' as const,
      name: customer.name,
      address: customer.address,
      labels: [],
    })),
    documents: documents(companyId, profile.currency, market),
    /*
     * THREE ENQUIRIES, a picture of two pages, one pasted and a note written by hand, so the sweeps have something to measure.
     *
     * A screen with an empty state is a screen the contrast and large-text
     * sweeps cannot see: no row, no badge, no deadline chip. The text is a
     * plausible OCR of a screenshot — ragged spacing included, because that is
     * what ML Kit returns and what the reader has to cope with.
     */
    requests: [
      {
        id: 'req_1',
        companyId,
        number: 'REQ-0001',
        // `exactOptionalPropertyTypes`: an absent field and a field set to
        // undefined are not the same thing, and a request with no customer is
        // a real state — so the spread, not the undefined.
        ...(market.customers[0] === undefined
          ? {}
          : { customerId: market.customers[0].id, deliveryLocation: market.customers[0].address }),
        buyerReference: 'T-4471',
        receivedAt: '2026-12-20',
        deadlineAt: '2026-12-24',
        changedAt: '2026-12-20T09:12:00.000Z',
        lineItems: [
          { description: 'Hydraulic hose assembly', itemNumber: '32A66-10101', quantityMilli: 12_000 },
          { description: 'Filter element, fuel', itemNumber: 'P012717', quantityMilli: 6_000 },
        ],
        pages: [
          {
            id: 'pg_1',
            assetId: 'as_req_page_1',
            text: ENQUIRY_LINES.join('\n'),
            words: wordsOf(ENQUIRY_LINES),
            addedAt: '2026-12-20T09:12:00.000Z',
          },
          {
            id: 'pg_2',
            assetId: 'as_req_page_2',
            text: ENQUIRY_MORE.join('\n'),
            words: wordsOf(ENQUIRY_MORE),
            addedAt: '2026-12-20T09:13:00.000Z',
          },
        ],
      },
      {
        // One that was pasted: no picture, so the gallery shows its words.
        id: 'req_2',
        companyId,
        number: 'REQ-0002',
        ...(market.customers[1] === undefined ? {} : { customerId: market.customers[1].id }),
        receivedAt: '2026-12-21',
        changedAt: '2026-12-21T15:40:00.000Z',
        lineItems: [{ description: 'Roofing sheets, long span', quantityMilli: 40_000 }],
        pages: [
          {
            id: 'pg_3',
            text: 'Good afternoon. Please send your best price for 40 roofing sheets, long span, delivered this week. Thank you.',
            addedAt: '2026-12-21T15:40:00.000Z',
          },
        ],
      },
      {
        // A photo of a note, which the reader made next to nothing of.
        id: 'req_3',
        companyId,
        number: 'REQ-0003',
        buyerName: '',
        receivedAt: '2026-12-19',
        changedAt: '2026-12-19T11:05:00.000Z',
        lineItems: [],
        pages: [
          {
            id: 'pg_4',
            assetId: 'as_req_page_3',
            text: '2O bogs af cernent',
            reading: 'poor' as const,
            addedAt: '2026-12-19T11:05:00.000Z',
          },
        ],
      },
      {
        // What came back for the first of them.
        id: 'req_4',
        companyId,
        number: 'REQ-0004',
        ...(market.customers[0] === undefined ? {} : { customerId: market.customers[0].id }),
        buyerReference: 'PO 4500012345',
        receivedAt: '2026-12-22',
        changedAt: '2026-12-22T10:00:00.000Z',
        lineItems: [{ description: 'Hydraulic hose assembly', itemNumber: '32A66-10101', quantityMilli: 12_000 }],
        pages: [{ id: 'pg_5', text: ['PURCHASE ORDER', 'PO No: 4500012345', 'Your ref: T-4471', '32A66-10101 Hydraulic hose assembly 12 pcs'].join('\n'), order: {}, addedAt: '2026-12-22T10:00:00.000Z' }],
      },
    ],
    assets: [
      {
        id: 'as_req_page_3',
        companyId,
        kind: 'request_page' as const,
        dataUrl: notePicture(['20 bags of cement', '5 kg roofing nails', 'before Friday']),
        createdAt: '2026-12-19T11:05:00.000Z',
      },
      {
        id: 'as_req_page_1',
        companyId,
        kind: 'request_page' as const,
        dataUrl: emailPicture(ENQUIRY_LINES),
        createdAt: '2026-12-20T09:12:00.000Z',
      },
      {
        id: 'as_req_page_2',
        companyId,
        kind: 'request_page' as const,
        dataUrl: emailPicture(ENQUIRY_MORE),
        createdAt: '2026-12-20T09:13:00.000Z',
      },
    ],
  }
}

export const SHOT_REGIONS_WITH_FIXTURES = Object.keys(MARKETS)
