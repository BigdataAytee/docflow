/**
 * The payments list and the prefilled sheet (§G, §L3).
 *
 * "Payments listed with date, method, reference, each with its own 'Receipt'
 * button. `+` opens a sheet prefilled to the balance; a changed amount is a
 * part payment."
 */

import { useEffect, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { ConfirmSheet, EmptyState } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { minorAsTyped, typedMinor } from '../../domain/money/typed'
import { label as typeLabel } from '../../domain/locale/profile'
import type { Money } from '../../domain/money/money'
import { money } from '../../domain/money/money'
import { effectivePayments, type Payment } from '../../domain/payments/ledger'
import { formatMoney } from '../customers/formatMoney'
import { methodName } from './methods'
import { localDay } from '../../domain/dates/calendar'

export interface PaymentListProps {
  /** Goes up each time the button at the top of the page asks for the form. */
  readonly openTimes?: number
  readonly payments: readonly Payment[]
  readonly prefill: Money
  readonly onRecord: (input: { amount: Money; method: string; reference?: string }) => void
  readonly onReceipt: (payment: Payment) => void
  /** Reverses it and cancels the papers it made (§E, Rule #3). */
  readonly onUndo: (payment: Payment) => void
}

export function PaymentList({ openTimes = 0, payments, prefill, onRecord, onReceipt, onUndo }: PaymentListProps) {
  const { profile, showDate, strings } = useCompany()
  // Rule #4: the word on this button is the type's own label, resolved through
  // the terminology table — not a UI string. A Nigerian owner reading English
  // and a Mexican owner reading English do not see the same word here, and
  // that is the whole point of §D.
  const receiptLabel = typeLabel(profile, 'receipt')
  const [open, setOpen] = useState(false)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (openTimes > 0) setOpen(true)
  }, [openTimes])
  useEffect(() => {
    if (open) form.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [open, openTimes])
  // Prefilled to the balance (§G). Changing it downward is a part payment,
  // which needs no separate control — it is the same field with a smaller sum.
  const [amount, setAmount] = useState(minorAsTyped(prefill.minor, prefill.currency))
  const [method, setMethod] = useState('bank_transfer')
  const [reference, setReference] = useState('')

  const minor = typedMinor(amount, prefill.currency) ?? 0
  const settled = effectivePayments([...payments])
  const [undoing, setUndoing] = useState<Payment | null>(null)

  return (
    <section className="space-y-3">
      {settled.length === 0 ? (
        <EmptyState title={strings.payments.none} body={strings.payments.noneBody} />
      ) : (
        <ul className="space-y-2">
          {settled.map((payment) => (
            <li
              key={payment.id}
              className="glass-solid flex items-center gap-3 rounded-2xl p-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold tabular-nums">
                  {formatMoney(payment.amount)}
                </span>
                <span className="block truncate text-xs opacity-70">
                  {showDate(localDay(payment.paidAt))} · {methodName(strings, payment.method)}
                  {payment.reference !== undefined && ` · ${payment.reference}`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onReceipt(payment)}
                className="min-h-tap shrink-0 rounded-full bg-receipt-tint px-3 text-xs font-semibold text-receipt-accent"
              >
                {receiptLabel}
              </button>
              <button
                type="button"
                onClick={() => setUndoing(payment)}
                className="min-h-tap shrink-0 rounded-full px-2 text-xs font-semibold text-status-bad"
              >
                {strings.payments.undo}
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand text-sm font-semibold text-white"
      >
        {strings.payments.recordPayment}
      </button>

      {undoing !== null && (
        <ConfirmSheet
          title={format(strings.payments.undoAsk, { amount: formatMoney(undoing.amount) })}
          why={strings.payments.undoWhy}
          action={strings.payments.undoDo}
          onConfirm={() => {
            onUndo(undoing)
            setUndoing(null)
          }}
          onCancel={() => setUndoing(null)}
        />
      )}

      {open && (
        <div className="glass-solid space-y-3 rounded-2xl p-4" role="dialog" aria-label={strings.payments.recordPayment}>
          <label className="block">
            <span className="mb-1 block text-xs font-medium opacity-70">
              {strings.payments.amount}
            </span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-label={strings.payments.amount}
              className="sunken min-h-tap w-full rounded-lg px-3 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium opacity-70">
              {strings.payments.reference}
            </span>
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              aria-label={strings.payments.reference}
              className="sunken min-h-tap w-full rounded-lg px-3 text-sm"
            />
          </label>
          <p className="text-xs opacity-70">{strings.payments.partPaymentNote}</p>
          <button
            type="button"
            disabled={minor <= 0}
            onClick={() => {
              onRecord({
                amount: money(prefill.currency, minor),
                method,
                ...(reference.trim() === '' ? {} : { reference: reference.trim() }),
              })
              setOpen(false)
              setMethod('bank_transfer')
              setReference('')
            }}
            className="raised tap-scale min-h-tap w-full rounded-full bg-gradient-to-b from-brand-light to-brand text-sm font-semibold text-white disabled:opacity-70"
          >
            {strings.payments.save}
          </button>
        </div>
      )}
    </section>
  )
}
