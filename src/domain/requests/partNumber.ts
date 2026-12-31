/**
 * THE PART NUMBER (owner, 31 Dec 2026: "when you see P stroke N, and then some
 * numbers, that is the part number"). What an enquiry has under "Item number" is
 * as often the buyer's own store code, `S099881`, with the maker's number in the
 * middle of the description: `P/N: 55X10-0042 Acme`. The one that is
 * labelled is the one to quote. A store code never takes its place.
 */
import type { RequestLine } from './types'

const LABEL = String.raw`(?:(?:manufacturer(?:'?s)?|mfr\.?|maker'?s?|oem)\s+)?(?<![a-z\d])(?:p\s?[/\\]\s?n(?:o\.?)?|p\.\s?n\.|pn(?=\s*[:#])|part\s*(?:no\b\.?|numbers?\b|num\b\.?|#)|oem\s*(?:no\b\.?|number\b|#))[\s.:#=-]*`
/** `55X10-` at the end of one line of a narrow column, and `0042` on the next, are one number. */
const VALUE = String.raw`([a-z\d][a-z\d./+-]*(?:(?<=-)\s+(?=\d)[a-z\d./-]+)?)`
const SAID = new RegExp(LABEL + VALUE, 'gi')

export interface Labelled {
  readonly number: string
  /** Where it starts to be said, and where it ends. */
  readonly from: number
  readonly to: number
}
/** Every number that is said to be one. "Part no longer made" says none. */
export function labelledIn(text: string): readonly Labelled[] {
  return [...text.matchAll(SAID)].flatMap((found): Labelled[] => {
    const number = (found[1] ?? '').replace(/\s+/g, '').replace(/[./+-]+$/, '')
    return /\d/.test(number) && number.length > 2 ? [{ number, from: found.index, to: found.index + found[0].length }] : []
  })
}

export interface PartNumber {
  readonly number: string
  /** The enquiry says it is the part number, so the quotation does too. */
  readonly isLabelled: boolean
}
/** What to quote it by: the number called a part number, and otherwise the code it has. */
export function partNumberOf({ description, name = '', itemNumber = '' }: Pick<RequestLine, 'description' | 'name' | 'itemNumber'>): PartNumber | undefined {
  const code = itemNumber.trim()
  const [said] = [...labelledIn(code), ...labelledIn(description), ...labelledIn(name)]
  if (said !== undefined) return { number: said.number, isLabelled: true }
  return code === '' ? undefined : { number: code, isLabelled: false }
}
export const asPart = ({ number, isLabelled }: PartNumber): string => (isLabelled ? `P/N ${number}` : number)
