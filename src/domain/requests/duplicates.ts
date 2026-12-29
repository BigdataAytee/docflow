/**
 * THE SAME ENQUIRY, ARRIVING TWICE — caught two ways, because it arrives two
 * ways (the owner's decision of 22 Dec 2026).
 *
 *  1. THE SAME SCREENSHOT, added twice. Identical bytes; caught by the
 *     fingerprint. This one is a mistake with no upside, so it is REFUSED,
 *     with the number of the request that already holds it.
 *
 *  2. THE SAME RFQ, arriving again — forwarded by a colleague, re-sent by the
 *     buyer, photographed a second time from a different angle. Different
 *     bytes, same enquiry, and the thing that says so is the BUYER'S OWN
 *     REFERENCE: the `080743` their email carries. This one is a QUESTION, not
 *     a refusal: a second screenshot of a known enquiry is usually another
 *     PAGE of it, and occasionally a genuinely separate order against the same
 *     reference. The owner is the only one who knows which.
 *
 * NEITHER SILENTLY CREATES A SECOND RECORD AND NEITHER SILENTLY BLOCKS. That
 * is the whole rule, and it is why this returns a verdict rather than a
 * boolean: a function that answered true/false would force the screen to
 * invent the wording, and the two cases do not want the same wording.
 */

import type { RequestRecord } from './types'

/** What the app knows about a page it is about to add. */
export interface IncomingPage {
  readonly fingerprint?: string | undefined
  readonly buyerReference?: string | undefined
}

export type DuplicateVerdict =
  /** Nothing matches. Add it as a new request. */
  | { readonly kind: 'new' }
  /**
   * These exact bytes are already a page of this request. Refused: there is
   * nothing to gain from the same picture twice.
   */
  | { readonly kind: 'same_image'; readonly request: RequestRecord }
  /**
   * An existing request carries this buyer reference. Offer both ways out —
   * add it as another page of that request, or keep it as a separate one.
   */
  | { readonly kind: 'same_reference'; readonly request: RequestRecord }

const KIND = /^(rfq|rfp|rfi|itt|itb|pr|tender|ref|reference|enquiry|inquiry)\b[\s.]*(?:(?:no|number)\b\.?|#)?[\s.:#–-]*(?=\S*\d)/
/** What sort of number it says it is, and the number itself. */
const parts = (reference: string): readonly [string, string] => {
  const whole = reference.trim().toLocaleLowerCase()
  const [said = '', kind = ''] = KIND.exec(whole) ?? []
  return [/^(ref|enq|inq)/.test(kind) ? '' : kind, whole.slice(said.length)]
}

/** `080743` is `RFQ 080743` written shorter, and `PR 080743` is another. */
export function sameReference(one: string, other: string): boolean {
  const [[kind, number], [otherKind, otherNumber]] = [parts(one), parts(other)]
  return number === otherNumber && (kind === otherKind || kind === '' || otherKind === '')
}

/**
 * The verdict on a page about to be added.
 *
 * Image first, deliberately: identical bytes are a certainty and a reference
 * match is a likelihood, so the certain answer is the one given. Checking the
 * reference first would ask a question that has a definite answer.
 */
export function duplicateVerdict(
  incoming: IncomingPage,
  requests: readonly RequestRecord[],
): DuplicateVerdict {
  if (incoming.fingerprint !== undefined && incoming.fingerprint !== '') {
    const holder = requests.find((request) =>
      request.pages.some((page) => page.fingerprint === incoming.fingerprint),
    )
    if (holder !== undefined) return { kind: 'same_image', request: holder }
  }

  if (incoming.buyerReference !== undefined && incoming.buyerReference.trim() !== '') {
    const wanted = incoming.buyerReference
    const holder = requests.find(
      (request) => request.buyerReference !== undefined && sameReference(request.buyerReference, wanted),
    )
    if (holder !== undefined) return { kind: 'same_reference', request: holder }
  }

  return { kind: 'new' }
}

/**
 * Whether this request already holds these bytes.
 *
 * Adding a page to a request somebody is already looking at goes through the
 * same check: the "add another page" button is exactly where the same
 * screenshot gets added twice.
 */
export function alreadyOnRequest(request: RequestRecord, fingerprint?: string): boolean {
  if (fingerprint === undefined || fingerprint === '') return false
  return request.pages.some((page) => page.fingerprint === fingerprint)
}
