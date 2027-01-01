/**
 * Cancelling a document (Rule #5, §G).
 *
 * The sheet's job is mostly to be honest about what cancelling is and is not:
 *
 *  · It is not a delete. The document stays, marked cancelled, and the sheet
 *    says so before the tap — §M never silently overwrites an issued document,
 *    and an owner who expects a delete should find out here, not later.
 *  · It never touches money already recorded. Payments are the ledger (Rule
 *    #3); cancelling a piece of paper cannot un-receive cash.
 *  · It asks for its number and a reason, and keeps the reason (owner, 1 Jan
 *    2027). There was no such field while nothing stored one.
 *  · When money HAS come in against an invoice, cancelling is refused — and
 *    the refusal names the two real routes out rather than dead-ending.
 */

import { useCompany } from '../../app/context'
import { EmptyState, SayWhy, Sheet, SheetHead } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { labelInSentence } from '../../domain/locale/profile'
import type { VoidableDocument } from './void'
import { alternativesFor, reasonsVoidIsBlocked } from './void'
import type { CreditNote, Payment } from '../../domain/payments/ledger'

export interface VoidSheetProps {
  readonly document: VoidableDocument
  readonly payments: readonly Payment[]
  readonly creditNotes?: readonly CreditNote[]
  /** Its number, which is typed to cancel it. */
  readonly reference: string
  readonly onVoid: (reason: string) => void | Promise<unknown>
  readonly onCreditInstead: () => void
  readonly onClose: () => void
  readonly error?: string
}

export function VoidSheet({
  document,
  reference,
  payments,
  creditNotes = [],
  onVoid,
  onCreditInstead,
  onClose,
  error,
}: VoidSheetProps) {
  const { profile, strings } = useCompany()
  const v = strings.voidIt
  const title = format(v.title, { label: labelInSentence(profile, document.type) })

  const blockers = reasonsVoidIsBlocked(document, payments)
  const alternatives = alternativesFor(document, payments, creditNotes)

  return (
    <Sheet label={title} onDismiss={onClose}>
      <SheetHead title={title} close={strings.common.cancel} onClose={onClose} />

      {blockers.includes('already_void') && (
        <p className="mt-2 text-sm opacity-70">{v.alreadyVoid}</p>
      )}

      {blockers.includes('not_a_transition') && (
        <p className="mt-2 text-sm opacity-70">{v.notAllowed}</p>
      )}

      {blockers.includes('money_received') && (
        <div className="mt-3">
          <EmptyState title={v.moneyReceived} />
          <ul className="mt-3 space-y-2">
            {alternatives.map((alternative) => (
              <li key={alternative}>
                {alternative === 'credit_the_balance' ? (
                  <button
                    type="button"
                    className="raised tap-scale min-h-tap w-full rounded-xl bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white"
                    onClick={onCreditInstead}
                  >
                    {v.creditTheBalance}
                  </button>
                ) : (
                  // Reversing is done on the payment itself, where the record
                  // lives — this only says so, rather than offering a second
                  // route into the ledger.
                  <p className="rounded-xl bg-ink/[0.04] px-3 py-2.5 text-xs opacity-80">
                    {v.reverseThePayment}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {blockers.length === 0 && (
        <>
          <p className="mt-1 text-xs opacity-70">{v.explain}</p>
          <p className="mt-1 text-xs opacity-70">
            {document.type === 'receipt' ? v.receiptPaymentStays : v.paymentsStay}
          </p>

          <SayWhy reference={reference} action={title} onConfirm={onVoid} />
        </>
      )}

      {error !== undefined && (
        <p
          className="mt-3 rounded-xl bg-status-warn-tint px-3 py-2.5 text-sm font-medium text-status-warn"
          role="alert"
        >
          {error}
        </p>
      )}
    </Sheet>
  )
}
