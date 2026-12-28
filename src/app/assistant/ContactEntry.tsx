/** What was saved of a contact, with Edit and Undo on it. */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { format } from '../../domain/locale/data/strings'
import { CustomerSheet } from '../../features/customers/CustomerSheet'
import { useCompany } from '../context'
import { customerPath } from '../paths'
import { useAppData } from '../store'
import type { Chat, Entry } from './chat'

const OTHER = 'raised tap-scale min-h-tap rounded-full bg-surface px-5 text-sm font-semibold'

export function ContactEntry({ entry, chat }: { entry: Extract<Entry, { kind: 'contact' }>; chat: Chat }) {
  const { strings } = useCompany()
  const { customers, actions } = useAppData()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [problem, setProblem] = useState('')
  const s = strings.assistant.contact
  const { state, kept } = entry
  const customer = customers.find(({ id }) => id === kept?.customerId)

  if (kept === undefined || customer === undefined)
    return (
      <section className="raised rounded-2xl bg-surface p-4">
        <p role="status" className="text-sm font-medium">{state === 'undone' ? s.undone : state === 'failed' ? (entry.problem ?? s.failed) : state === 'saving' ? s.saving : s.gone}</p>
        {state === 'failed' && (
          <button type="button" onClick={() => void chat.keepAgain(entry.id)} className={`${OTHER} mt-3`}>
            {strings.assistant.again}
          </button>
        )}
      </section>
    )

  const words = strings.customers
  const title = state === 'undone' ? s.putBack : kept.on === undefined ? s.saved : kept.changes.length === 0 ? s.nothingNew : s.updated
  const why = kept.on === undefined ? null : format(s.matched[kept.on], { name: customer.name })
  const was = (field: string): string | undefined => (state === 'undone' ? undefined : kept.changes.find((change) => change.field === field)?.was)
  const rows = [
    ['phone', words.phone, customer.phone],
    ['email', words.email, customer.email],
    ['address', words.address, customer.address],
    ['privateNote', s.person, customer.privateNote],
  ] as const
  if (editing)
    return (
      <CustomerSheet
        current={customer}
        onCancel={() => setEditing(false)}
        onSave={(next) => {
          setEditing(false)
          setProblem('')
          // What was taken out is taken out, not left as it was.
          actions.updateCustomer(customer.id, { phone: undefined, email: undefined, address: undefined, ...next }).catch((cause: unknown) => setProblem(format(strings.assistant.failedToSave, { reason: cause instanceof Error ? cause.message : String(cause) })))
        }}
      />
    )
  return (
    <section aria-label={format(title, { name: customer.name })} className="raised rounded-2xl bg-surface p-4">
      <p role="status" className="text-sm font-semibold">{format(title, { name: customer.name })}</p>
      {why !== null && <p className="mt-1 text-[13px] opacity-70">{why}</p>}
      {kept.like !== undefined && state === 'saved' && <p className="mt-1 text-[13px] font-medium">{format(s.like, { name: kept.like })}</p>}
      <p className="mt-3 text-[15px] font-semibold [overflow-wrap:anywhere]">{customer.name}</p>
      <dl className="mt-1 space-y-1 text-[13px]">
        {rows.map(([field, label, value]) => (
          <div key={field} className="flex gap-2">
            <dt className="w-28 shrink-0 opacity-70">{label}</dt>
            <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">
              {(value ?? '') === '' ? <span className="opacity-70">{s.blank}</span> : value}
              {was(field) !== undefined && <span className="block opacity-70">{format(s.was, { before: was(field) ?? '' })}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {(entry.problem ?? problem) !== '' && <p role="alert" className="mt-3 text-[13px] font-medium text-status-bad">{entry.problem ?? problem}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditing(true)} className={OTHER}>
          {s.edit}
        </button>
        {state === 'saved' && (kept.on === undefined || kept.changes.length > 0) && (
          <button type="button" onClick={() => void chat.undoContact(entry.id)} className={OTHER}>
            {s.undo}
          </button>
        )}
        <button type="button" onClick={() => navigate(customerPath(customer.id))} className={OTHER}>
          {strings.assistant.open}
        </button>
      </div>
    </section>
  )
}
