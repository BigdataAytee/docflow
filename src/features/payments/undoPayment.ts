/**
 * Taking back a payment recorded by mistake (§E, §K, Rule #3).
 *
 * The ledger is never edited: the payment is reversed and both stay. What the
 * payment MADE has to go with it, or the customer holds a receipt for money
 * nobody has, and the bill for the rest goes on asking for the wrong rest.
 *
 *  · its receipt is cancelled;
 *  · the bill for the balance it left is cancelled, and the debt returns to
 *    the bill it came from.
 *
 * THE LATEST ONE FIRST. Each instalment's balance bill is worked out from
 * every payment before it, so taking an early one out from under the later
 * ones would leave figures nobody could follow.
 *
 * It plans and does not write, like `settleAndBill`.
 */

import { type Payment, effectivePayments } from '../../domain/payments/ledger'
import { type SupersedableDocument, liveFollowUpFor } from '../../domain/payments/supersession'
import { receiptForPayment } from './receiptFlow'

interface UndoDocument extends SupersedableDocument {
  readonly paymentId?: string
}

export type UndoPlan =
  | { readonly kind: 'blocked'; readonly by: string }
  | {
      readonly kind: 'undo'
      /** Issued papers to cancel, in this order. */
      readonly cancel: readonly string[]
      /** A receipt never issued is simply thrown away. */
      readonly discard: readonly string[]
    }

export function planUndo(
  payment: Payment,
  documents: readonly UndoDocument[],
  payments: readonly Payment[],
): UndoPlan {
  const paid = payment.allocations.map((allocation) => allocation.invoiceId)
  const roots = new Set(
    paid.map((id) => documents.find((row) => row.id === id)?.billsBalanceOfId ?? id),
  )
  const chain = (id: string): boolean =>
    roots.has(id) || roots.has(documents.find((row) => row.id === id)?.billsBalanceOfId ?? '')

  const standing = effectivePayments([...payments])
  const place = standing.findIndex((row) => row.id === payment.id)
  const later = standing.find(
    (row, index) =>
      row.id !== payment.id &&
      (row.paidAt > payment.paidAt || (row.paidAt === payment.paidAt && index > place)) &&
      row.allocations.some((allocation) => chain(allocation.invoiceId)),
  )
  if (later !== undefined) {
    return { kind: 'blocked', by: later.allocations[0]?.invoiceId ?? '' }
  }

  const receipt = receiptForPayment(documents as Parameters<typeof receiptForPayment>[0], payment.id)
  const followUps = [...roots]
    .map((root) => liveFollowUpFor(root, documents))
    .filter((row): row is UndoDocument => row !== undefined && !paid.includes(row.id))
    .map((row) => row.id)

  return {
    kind: 'undo',
    cancel: [...(receipt === null || receipt.status === 'draft' ? [] : [receipt.id]), ...followUps],
    discard: receipt !== null && receipt.status === 'draft' ? [receipt.id] : [],
  }
}
