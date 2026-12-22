/**
 * The enquiry inbox's own search entries (§G, §L10).
 *
 * SEARCH COVERS EVERY PAGE'S TEXT, and that is the core of the feature: a
 * trader remembers `32A66-10101`, not REQ-0012. The number, the buyer, their
 * reference and the lines are obvious; the OCR of each page is the half that
 * makes the difference, because it finds an enquiry by something nobody ever
 * typed into a field.
 *
 * TOKENISED AT BUILD TIME, not scanned per keystroke. A page's text is one
 * long blob; splitting it into terms once per change of the records is what
 * keeps typing fast on a phone with no connection to ask for help (§L10 —
 * "built once, searched many times"). The generic matcher in `../search` then
 * does substring matching per term, so `10101` still finds `32A66-10101`.
 */

import { type IndexEntry } from '../search'
import type { RequestRecord } from '../../domain/requests/types'

/** Tokens worth indexing: words and part numbers, not punctuation. */
const tokensOf = (text: string): string[] =>
  text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}/_-]+/u)
    .filter((token) => token.length >= 2)

/**
 * A cap per page, because an OCR'd page of an email is mostly signature block
 * and legal footer, and a thousand terms per page buys nothing a trader will
 * ever type. Generous enough for a parts table, which is the thing they will.
 */
const PER_PAGE = 400

export function requestEntries(requests: readonly RequestRecord[]): IndexEntry[] {
  return requests.map((request) => {
    const terms = new Set<string>([request.number.toLocaleLowerCase()])
    const digits = request.number.replace(/\D/g, '')
    if (digits !== '') terms.add(digits)
    if (request.buyerName !== undefined) terms.add(request.buyerName.toLocaleLowerCase())
    if (request.buyerReference !== undefined) {
      terms.add(request.buyerReference.toLocaleLowerCase())
      const referenceDigits = request.buyerReference.replace(/\D/g, '')
      if (referenceDigits !== '') terms.add(referenceDigits)
    }
    if (request.deliveryLocation !== undefined) {
      terms.add(request.deliveryLocation.toLocaleLowerCase())
    }
    for (const line of request.lineItems) {
      terms.add(line.description.toLocaleLowerCase())
      if (line.itemNumber !== undefined) terms.add(line.itemNumber.toLocaleLowerCase())
    }
    for (const page of request.pages) {
      for (const token of tokensOf(page.text).slice(0, PER_PAGE)) terms.add(token)
    }

    return {
      id: request.id,
      kind: 'request' as const,
      label: request.number,
      terms: [...terms].filter((term) => term !== ''),
    }
  })
}
