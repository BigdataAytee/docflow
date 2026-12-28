import type { DocumentType } from '../../domain/documents/types'

/**
 * What is always on Sikky Equipments Limited's paper (owner, 28 Dec 2026:
 * "this particular PDF as it is, let it be there"). It is THEIR letterhead and
 * not a design in the business's own name, so none of it comes from Settings.
 * Only who it is to can be written over, and it starts with `attentionOf`.
 */
const ATTENTION = 'The Procurement Manager'
/** What asks for money, or says it came, goes to who pays. */
const ACCOUNTS = 'The Chief Accountant'
export const attentionOf = (type: DocumentType): string => (type === 'invoice' || type === 'receipt' ? ACCOUNTS : ATTENTION)
/** Who a letter goes to until somebody writes otherwise: the name, then the address a line at a time. */
export function lettered(type: DocumentType, name: string, address: string | undefined): string {
  const lines = (address ?? '').split(/\n|(?<=\D,)\s+/).map((line) => line.trim())
  return [attentionOf(type), name, ...lines].filter((line) => line !== '').join('\n')
}
export const SALUTATION = 'Dear Sir,'
/** After the word for the document, on a quotation alone. */
export const SUBJECT = 'FOR REPLACEMENT PARTS'
export const HEADINGS = { number: 'S/N', quantity: 'QTY', description: 'DESCRIPTION', unitPrice: 'UNIT PRICE', amount: 'AMOUNT' } as const

/** Beside the address on everything but a quotation, as on their own invoices and waybills. */
export const BESIDE = { order: 'L.P.O', date: 'Date', tin: 'TIN NO' } as const
/** Down the ruled table of an invoice. */
export const SUMS = { total: 'TOTAL', discount: 'DISCOUNT', vat: 'VAT', wht: 'WHT', grand: 'GRAND TOTAL', words: 'AMOUNT IN WORDS' } as const
export const SIGNATURES = { ours: 'Manager’s Signature', theirs: 'Customer’s Signature' } as const

/** The words in the artwork, for whoever copies, searches or listens to the page. */
export const PRINTED = [
  'Sikky EQUIPMENTS LIMITED',
  'OFFICE: 5, SADIKU STREET, OFF APAPA/OSHODI EXPRESSWAY, ILASAMAJA, MUSHIN, LAGOS.',
  'Tel: 08098327134, 08033271340. Email: sikkyequipmentslimited@yahoo.com',
  'ATLAS COPCO, BROOMWADE, INGERSOL RAND COMPRESSORS, CATERPILLAR, FILTERS, CO2, QUARRY EQUIPMENT, FORKLIFT, INDUSTRIAL TOOLS AND LIFTING CRANES',
] as const

/** At the foot of a quotation, unless its own terms say otherwise. */
const STANDING = [
  ['DELIVERY TIME', 'IMMEDIATE'],
  ['AVAILABILITY', 'ALL AVAILABLE IN STOCK'],
] as const

/** The terms as this paper has them: its two at the foot, and the rest where notes go. */
export function footOf(note: string | undefined): { readonly standing: readonly string[]; readonly rest: string } {
  let lines = (note ?? '').split('\n')
  const standing = STANDING.map(([name, usual]) => {
    const own = lines.find((line) => line.trim().toUpperCase().startsWith(`${name}:`))
    lines = lines.filter((line) => line !== own)
    const said = own?.slice(own.indexOf(':') + 1).trim() ?? ''
    return `${name}: ${said === '' ? usual : said.toUpperCase()}`
  })
  return { standing, rest: lines.join('\n').trim() }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** 4, TH, December 2026: a day as it is written on this paper. */
export function letterDay(day: { readonly year: number; readonly month: number; readonly day: number }): { readonly day: number; readonly raised: string; readonly rest: string } {
  const { day: n } = day
  const raised = n >= 11 && n <= 13 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH')
  return { day: n, raised, rest: `${MONTHS[day.month - 1] ?? ''} ${day.year}.` }
}
