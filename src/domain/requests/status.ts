/**
 * NOT QUOTED YET, OR QUOTED — and nobody sets either (the spec's own rule;
 * CLAUDE.md: "derived states are computed at read time, never stored").
 *
 * A request is quoted when a LIVE quotation exists that was made from it. Not
 * when somebody ticked a box, and not when a quotation was made and later
 * cancelled: the customer whose cancelled quotation was the only answer to
 * their enquiry is, from their side, still waiting. Storing the state would
 * mean the badge said one thing and the quotations list said another, and the
 * owner would have to work out which was lying.
 *
 * WHICH QUOTATIONS COUNT. Anything but `void` — a draft quotation counts,
 * because a draft is somebody part-way through answering, and showing their
 * own half-finished work back to them as "not answered" would send them to
 * start it again. A voided or deleted one does not count, and the date goes
 * with it.
 */

import type { RequestRecord, RequestStatus } from './types'

/** The little a quotation has to carry to settle this. */
export interface LinkedQuotation {
  readonly id: string
  readonly status: string
  /** Set when the quotation was issued; a draft has none yet. */
  readonly issuedAt?: string | null
  readonly issueDate?: string | undefined
}

const isLive = (quotation: LinkedQuotation): boolean => quotation.status !== 'void'

/** The quotation this request was answered by, if that answer still stands. */
export function liveQuotationFor(
  request: RequestRecord,
  quotations: readonly LinkedQuotation[],
): LinkedQuotation | undefined {
  if (request.quotationId === undefined) return undefined
  const quotation = quotations.find((candidate) => candidate.id === request.quotationId)
  if (quotation === undefined) return undefined
  return isLive(quotation) ? quotation : undefined
}

export function statusOf(
  request: RequestRecord,
  quotations: readonly LinkedQuotation[],
): RequestStatus {
  return liveQuotationFor(request, quotations) === undefined ? 'not_quoted' : 'quoted'
}

/**
 * THE FOURTH DATE, derived with the status it belongs to.
 *
 * Stamped onto the record it would outlive the quotation it describes: cancel
 * that quotation and the request would read "not quoted yet" beside "quoted
 * on 14 December". Read from the quotation, the two cannot disagree.
 */
export function quotedAt(
  request: RequestRecord,
  quotations: readonly LinkedQuotation[],
): string | undefined {
  const quotation = liveQuotationFor(request, quotations)
  if (quotation === undefined) return undefined
  return quotation.issuedAt ?? quotation.issueDate ?? undefined
}

/** What the badge on Home counts: the enquiries nobody has answered yet. */
export function untreatedCount(
  requests: readonly RequestRecord[],
  quotations: readonly LinkedQuotation[],
): number {
  return requests.filter((request) => statusOf(request, quotations) === 'not_quoted').length
}

/**
 * A deadline that is close, or gone.
 *
 * `today` is passed in rather than read from the clock: a list that decides
 * what is urgent by calling `new Date()` inside a render cannot be tested, and
 * every other date in this build is a DAY the caller supplies (§I).
 */
export type Urgency = 'none' | 'soon' | 'passed'

/** Within this many days counts as soon. Two: enough to act, short enough to mean it. */
export const SOON_DAYS = 2

export function urgencyOf(request: RequestRecord, today: string): Urgency {
  const deadline = request.deadlineAt
  if (deadline === undefined || deadline === '') return 'none'
  const days = Math.round(
    (Date.parse(`${deadline.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  )
  if (Number.isNaN(days)) return 'none'
  if (days < 0) return 'passed'
  return days <= SOON_DAYS ? 'soon' : 'none'
}
