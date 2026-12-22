/**
 * REQ-0001, and the two rules that make a number worth having (§M's machinery,
 * the owner's decision of 22 Dec 2026 for the series itself).
 *
 * NEVER REUSED, ONE PAST THE HIGHEST. The same rule document references follow,
 * through the same function: `nextSequence` reads the numbers that exist and
 * goes one past the highest, so deleting REQ-0003 of five does not hand the
 * next request a number somebody already wrote down. A count would.
 *
 * AND NO DEVICE TAG. An issued reference carries one — `INV-0042-K3` — because
 * two phones offline must never present a customer with the same invoice
 * number. A request number is never presented to anybody: it is the owner's
 * own handle for a screenshot, printed on nothing and shared with nobody. The
 * tag would be machinery showing through (Rule #1) in return for solving a
 * problem this series does not have.
 *
 * What that leaves, honestly: two phones that both add a request offline can
 * both mint REQ-0013, and the table's unique index decides which one keeps it
 * when they meet. The loser is renumbered rather than refused — a screenshot
 * is never lost over a label. That is recorded as an open item in PLAN.md
 * rather than papered over here, because nothing in this build has yet
 * reconciled two devices for real.
 */

import { nextSequence } from '../../features/documents/reference'

/** The series' prefix. Not a locale word: it is never shown to a customer. */
export const REQUEST_PREFIX = 'REQ'

/** How wide the number runs. Four digits, like every other series (§M). */
const PAD_TO = 4

export interface Numbered {
  readonly number: string
}

/**
 * The number the next request gets, from what exists alone.
 *
 * Takes the records rather than a count, for the reason above — and see
 * `mintRequestNumber` for why what exists is only half the answer once a
 * request can be deleted.
 */
export function nextRequestNumber(existing: readonly Numbered[]): string {
  const sequence = nextSequence(existing.map((request) => request.number))
  return `${REQUEST_PREFIX}-${String(sequence).padStart(PAD_TO, '0')}`
}

/**
 * THE NUMBER A REQUEST IS GIVEN, and the mark that stops it coming back.
 *
 * "One past the highest" is not enough on its own here, and the suite caught
 * it: documents are VOIDED, so their references stay in the table and nothing
 * can walk back into one — but a request is DELETED, and the moment REQ-0002
 * is gone, the highest of what remains is REQ-0001 and the next request gets
 * REQ-0002 again. Somebody may have written that number on a quotation.
 *
 * So each company's inbox carries a high-water mark that only ever goes up,
 * and the number is one past WHICHEVER IS HIGHER: that mark, or the highest
 * number actually present. The second half matters for sync — a row arriving
 * from another device can carry a number above anything this phone has
 * minted, and stepping on it would make two REQ-0014s.
 *
 * Returns both halves so the caller writes the mark in the same transaction
 * as the row. A mark updated afterwards is a mark that does not survive a
 * crash between the two writes.
 */
export function mintRequestNumber(input: {
  readonly minted: number
  readonly existing: readonly Numbered[]
}): { readonly number: string; readonly minted: number } {
  const highest = nextSequence(input.existing.map((request) => request.number)) - 1
  const sequence = Math.max(input.minted, highest) + 1
  return {
    number: `${REQUEST_PREFIX}-${String(sequence).padStart(PAD_TO, '0')}`,
    minted: sequence,
  }
}

/** The sequence inside a request number, or null if it is not one of ours. */
export function requestSequence(number: string): number | null {
  const match = new RegExp(`^${REQUEST_PREFIX}-(\\d+)$`).exec(number.trim())
  const digits = match?.[1]
  return digits === undefined ? null : Number(digits)
}
