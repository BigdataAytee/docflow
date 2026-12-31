/**
 * WHAT EVERY QUOTATION SAYS UNDER ITS FIGURES (owner, 31 Dec 2026): the same
 * lines on every new one, changed on any one of them, and changed for good in
 * Settings. Kept beside the numbering, which is the company's own as well, so no
 * column was added.
 */
import type { Company } from '../../data/repositories/types'
import { mentions } from './terms'

/** What every quotation of Sikky’s own says under its figures, until they write otherwise (owner, 31 Dec 2026). */
export const QUOTATION_NOTE = ['Availability: in stock', 'Delivery timeline: immediate', 'Validity of quote: 3 weeks', 'Please add 7.5% VAT'].join('\n')

type Of = Partial<Pick<Company, 'numberingPrefixes' | 'letterhead'>> | null | undefined

/** Empty where they have none, or took it out. On their own paper it starts as theirs reads. */
export const quotationNote = (company: Of): string => (company?.numberingPrefixes?.quotationNote ?? (company?.letterhead === undefined ? '' : QUOTATION_NOTE)).trim()

/** With VAT said in the note it is not worked out on the sheet as well. */
export const saysTax = (company: Of): boolean => mentions(quotationNote(company), 'tax')

/** What a new quotation starts with. Anything else starts with nothing. */
export function startsWith(company: (NonNullable<Of> & { readonly taxRatePpm?: number }) | null | undefined, type: string): { readonly terms?: string; readonly taxRatePpm?: number } {
  const terms = type === 'quotation' ? quotationNote(company) : ''
  if (terms === '') return {}
  return { terms, ...(mentions(terms, 'tax') && (company?.taxRatePpm ?? 0) !== 0 ? { taxRatePpm: 0 } : {}) }
}
