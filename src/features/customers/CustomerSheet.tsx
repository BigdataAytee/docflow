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
import { useFocusOnOpen } from '../../ui'

export type NewCustomer = Omit<Customer, 'id' | 'companyId'>

export interface CustomerSheetProps {
  readonly initialName?: string
  /** The customer being changed. Absent while adding one. */
  readonly current?: Customer
  readonly onSave: (customer: NewCustomer) => void
  readonly onCancel: () => void
}

/** The lines as they were written, with nothing hanging off the end of any. */
const tidy = (address: string): string => address.split('\n').map((line) => line.trim()).filter((line) => line !== '').join('\n')

export function CustomerSheet({
  initialName = '',
  current,
  onSave,
  onCancel,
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
          ...(tidy(address) === '' ? {} : { address: tidy(address) }),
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
      <label className="mt-3 block text-xs font-medium opacity-70" htmlFor={`${ids}-address`}>
        {strings.customers.address}
      </label>
      {/* Enter is a new line here, and prints as one (owner, 31 Dec 2026). The phone's own addresses are the owner's, and not this customer's. */}
      <textarea
        id={`${ids}-address`}
        rows={3}
        autoComplete="off"
        className="mt-1 w-full resize-none rounded-xl border border-edge/10 bg-surface px-3 py-2.5 text-sm leading-relaxed"
        value={address}
        onChange={(event) => setAddress(event.target.value)}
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
