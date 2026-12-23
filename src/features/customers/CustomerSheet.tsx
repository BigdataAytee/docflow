/**
 * Adding a customer (§G).
 *
 * The name is the only thing asked for. Rule #1 — no new required fields,
 * ever — so phone, email, address and whether this is a business or a person
 * are all offered and all skippable; a customer typed in mid-document should
 * cost one field, not six.
 *
 * §G also puts a "+ Add…" inside the builder's customer dropdown, carrying
 * whatever was typed. That picker does not exist yet, so `initialName` is here
 * for it to use when it does, rather than a second sheet being written later.
 */

import { useId, useState } from 'react'

import { useCompany } from '../../app/context'
import type { Customer } from '../../data/repositories'
import { format } from '../../domain/locale/data/strings'
import { ConfirmSheet, useFocusOnOpen } from '../../ui'

export type NewCustomer = Omit<Customer, 'id' | 'companyId'>

export interface CustomerSheetProps {
  readonly initialName?: string
  /** The customer being changed. Absent while adding one. */
  readonly current?: Customer
  /** Absent when they cannot be deleted; `whyNotRemove` then says why. */
  readonly onRemove?: () => void
  readonly whyNotRemove?: string
  readonly onSave: (customer: NewCustomer) => void
  readonly onCancel: () => void
}

export function CustomerSheet({
  initialName = '',
  current,
  onSave,
  onCancel,
  onRemove,
  whyNotRemove,
}: CustomerSheetProps) {
  // Opening this panel moves focus into it, and its name is announced.
  const panel = useFocusOnOpen<HTMLFormElement>()
  const { strings } = useCompany()
  const ids = useId()

  const [name, setName] = useState(current?.name ?? initialName)
  const [kind, setKind] = useState<Customer['kind']>(current?.kind ?? 'company')
  const [phone, setPhone] = useState(current?.phone ?? '')
  const [email, setEmail] = useState(current?.email ?? '')
  const [address, setAddress] = useState(current?.address ?? '')
  const [asking, setAsking] = useState(false)

  const trimmed = name.trim()

  // The form carries its own name, not the `+` button's: two things sharing one
  // accessible name is one too many for anyone navigating by label.
  return (
    <form
      ref={panel}
      tabIndex={-1}
      className="glass rounded-2xl p-4 outline-none"
      aria-label={current === undefined ? strings.customers.newCustomer : strings.customers.edit}
      onSubmit={(event) => {
        event.preventDefault()
        if (trimmed === '') return
        onSave({
          kind,
          name: trimmed,
          labels: current?.labels ?? [],
          // Absent, not empty: an empty string on the record would print as a
          // blank line on a document (§I).
          ...(phone.trim() === '' ? {} : { phone: phone.trim() }),
          ...(email.trim() === '' ? {} : { email: email.trim() }),
          ...(address.trim() === '' ? {} : { address: address.trim() }),
        })
      }}
    >
      <label className="block text-xs font-medium opacity-70" htmlFor={`${ids}-name`}>
        {strings.customers.name}
      </label>
      <input
        id={`${ids}-name`}
        className="mt-1 min-h-tap w-full rounded-xl border border-edge/10 bg-surface px-3 text-sm"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />

      <div className="mt-3 flex gap-2" role="group" aria-label={strings.customers.isCompany}>
        {(['company', 'person'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            className={`min-h-tap flex-1 rounded-xl border text-sm font-medium ${
              kind === option ? 'border-transparent bg-brand text-white' : 'border-edge/10 bg-surface'
            }`}
            onClick={() => setKind(option)}
          >
            {option === 'company' ? strings.customers.isCompany : strings.customers.isPerson}
          </button>
        ))}
      </div>

      <Field id={`${ids}-phone`} label={strings.customers.phone} value={phone} onChange={setPhone} />
      <Field id={`${ids}-email`} label={strings.customers.email} value={email} onChange={setEmail} />
      <Field
        id={`${ids}-address`}
        label={strings.customers.address}
        value={address}
        onChange={setAddress}
      />

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="min-h-tap flex-1 rounded-xl text-sm font-medium opacity-70"
          onClick={onCancel}
        >
          {strings.common.cancel}
        </button>
        <button
          type="submit"
          className="raised tap-scale min-h-tap flex-1 rounded-xl bg-gradient-to-b from-brand-light to-brand text-sm font-semibold text-white disabled:opacity-70"
          disabled={trimmed === ''}
        >
          {strings.customers.save}
        </button>
      </div>

      {whyNotRemove !== undefined && <p className="mt-3 text-xs opacity-70">{whyNotRemove}</p>}
      {onRemove !== undefined && (
        <button
          type="button"
          className="mt-2 min-h-tap w-full rounded-xl text-sm font-semibold text-status-bad"
          onClick={() => setAsking(true)}
        >
          {strings.customers.remove}
        </button>
      )}
      {asking && onRemove !== undefined && (
        <ConfirmSheet
          title={format(strings.customers.removeAsk, { name: current?.name ?? '' })}
          why={strings.customers.removeWhy}
          action={strings.customers.remove}
          onConfirm={onRemove}
          onCancel={() => setAsking(false)}
        />
      )}
    </form>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <>
      <label className="mt-3 block text-xs font-medium opacity-70" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="mt-1 min-h-tap w-full rounded-xl border border-edge/10 bg-surface px-3 text-sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </>
  )
}
