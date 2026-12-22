/**
 * REQUEST → QUOTATION, the only thing a request is for (the owner's decision
 * of 22 Dec 2026; §G's conversion rules, applied to a record that is not a
 * document).
 *
 * WHAT CROSSES: the buyer, and every line with its description, quantity, unit
 * and the buyer's own part number. Prices do NOT, and that is the point of the
 * feature rather than a limitation of it — a request is what somebody ASKED
 * for, and what it is worth is the owner's answer to it. A price carried
 * across from an OCR'd enquiry would be the buyer's number presented as the
 * seller's (Rule #3: money is never inferred).
 *
 * THE PART NUMBER RIDES ALONG IN THE DESCRIPTION. A quotation line has no
 * field for the buyer's catalogue number, and adding one to `LineItem` for
 * this would put a column on every invoice in the app. So `32A66-10101` goes
 * into the text the customer reads, where it belongs anyway: a quotation that
 * answers an RFQ line by line is easier to check against the RFQ when it
 * quotes the buyer's own numbers back at them.
 *
 * THE LINK READS BOTH WAYS AND IS STORED ONCE. The request carries
 * `quotationId`; the quotation's screen finds the request that names it
 * (`requestBehind`). One copy cannot disagree with itself, and the enquiry's
 * internal number never lands on a record that gets printed and shared.
 *
 * A BUYER NOBODY HAS SAVED YET is handed over as a name to OFFER, never as a
 * customer already made: §N's rule that nothing touches the customer book
 * without a tap.
 */

import type { LineItem } from '../documents/types'
import type { RequestLine, RequestRecord } from './types'

/** What the builder needs to open a quotation made from a request. */
export interface QuotationFromRequest {
  readonly type: 'quotation'
  readonly currency: string
  readonly customerId?: string
  readonly lineItems: readonly LineItem[]
  /** Named on the enquiry but not in the book: the builder offers to add them. */
  readonly offerCustomer?: string
}

/**
 * The description a quotation line carries for an RFQ line.
 *
 * The part number first, where a buyer checking a quotation against their own
 * RFQ looks. Separated by an en dash rather than a colon: a colon reads as a
 * label, and this is one phrase.
 */
export function lineDescription(line: RequestLine): string {
  const number = line.itemNumber?.trim() ?? ''
  const description = line.description.trim()
  if (number === '') return description
  if (description === '') return number
  // Already quoted in the text — an OCR'd line often carries both — so it is
  // not said twice.
  return description.includes(number) ? description : `${number} – ${description}`
}

export function quotationFromRequest(
  request: RequestRecord,
  options: { readonly currency: string; readonly lineId: (index: number) => string },
): QuotationFromRequest {
  const named = request.buyerName?.trim() ?? ''
  return {
    type: 'quotation',
    currency: options.currency,
    ...(request.customerId === undefined ? {} : { customerId: request.customerId }),
    ...(request.customerId !== undefined || named === '' ? {} : { offerCustomer: named }),
    lineItems: request.lineItems.map((line, index) => ({
      id: options.lineId(index),
      description: lineDescription(line),
      quantityMilli: line.quantityMilli,
      // No price. Not zero, not absent-because-forgotten: absent because the
      // answer is the owner's to give.
      //
      // TAXABLE, like any line the owner types. An RFQ says nothing about tax
      // and guessing `false` would quietly shrink the tax base of a quotation
      // nobody had told it was exempt — the default a new line gets elsewhere
      // is the only defensible one here (§E line_items.tax_flag).
      taxable: true,
      ...(line.unit === undefined ? {} : { unit: line.unit }),
    })),
  }
}

/** The enquiry a quotation was made to answer: the link, read from its far end. */
export function requestBehind(
  quotationId: string,
  requests: readonly RequestRecord[],
): RequestRecord | undefined {
  return requests.find((request) => request.quotationId === quotationId)
}
