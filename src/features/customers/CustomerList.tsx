/**
 * The customers screen (§G — Customers).
 *
 * "Cards with avatar, name, address, balance right."
 *
 * Ships with everything §C requires of a screen: a skeleton while loading, a
 * distinct empty state for "none yet" and for "nothing matched", accessible
 * names on every control, and no spinner or blank frame at any point.
 */

import { inTheBook, isFormer } from '../../domain/customers/former'
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useCompany } from '../../app/context'
import { Unavailable } from '../../app/Unavailable'
import type { Customer } from '../../data/repositories'
import { EmptyState, Icon, SkeletonList, StatusBadge, useDrawn } from '../../ui'
import { format } from '../../domain/locale/data/strings'
import { type BilledInvoice, type CurrencyBalance, balanceBook, hasOutstanding } from './balance'
import { filterByLabels, labelsInUse } from './labels'
import { formatMoney } from './formatMoney'
import type { CreditNote, Payment } from '../../domain/payments/ledger'

export interface CustomerListProps {
  readonly invoices: readonly BilledInvoice[]
  /** Null when they could not be read: then no card says what is owed. */
  readonly payments: readonly Payment[] | null
  /** A credited invoice owes less, so the card's badge says less (§E). */
  readonly creditNotes?: readonly CreditNote[]
  readonly onOpen?: (customer: Customer) => void
  readonly onAdd?: () => void
  /** Asks first, and deletes or archives: on every card, because nobody found it on the page (owner, 2 Jan 2027). */
  readonly onRemove?: (customer: Customer) => void
  /** Something was made for them, so they are archived and never deleted. */
  readonly hasPapers?: (id: string) => boolean
  /** For the ones who were archived. */
  readonly onBringBack?: (customer: Customer) => void
  /** The other way in: a list they already have. */
  readonly importer?: ReactNode
  /** The ones the app holds already. Without them it asks for its own. */
  readonly held?: readonly Customer[]
}

const NONE: readonly CreditNote[] = []

export function CustomerList({
  invoices,
  payments,
  creditNotes = NONE,
  onOpen,
  onAdd,
  onRemove,
  hasPapers,
  onBringBack,
  importer,
  held,
}: CustomerListProps) {
  const { companyId, repositories, strings } = useCompany()
  const [read, setCustomers] = useState<Customer[] | null>(null)
  const customers = useMemo(() => {
    const rows = held ?? read
    return rows === null ? null : [...inTheBook(rows)].sort((a, b) => a.name.localeCompare(b.name))
  }, [held, read])
  const archived = useMemo(() => (held ?? read ?? []).filter(isFormer).sort((a, b) => a.name.localeCompare(b.name)), [held, read])
  const [lost, setLost] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedLabels, setSelectedLabels] = useState<readonly string[]>([])

  const asks = held === undefined
  useEffect(() => {
    if (!asks) return
    let live = true
    repositories.customers.list(companyId).then(
      (rows) => live && setCustomers(rows),
      (cause: unknown) => {
        console.warn('Could not read customers:', cause)
        if (live) setLost(true)
      },
    )
    return () => {
      live = false
    }
  }, [companyId, repositories, asks])

  // The filter row exists only once labels do (Rule #1: nothing is required,
  // so nothing about labels appears for a business that never uses them).
  const availableLabels = useMemo(
    () => (customers === null ? [] : labelsInUse(customers)),
    [customers],
  )

  const visible = useMemo(() => {
    if (customers === null) return null
    const labelled = filterByLabels(customers, selectedLabels)
    const q = query.trim().toLocaleLowerCase()
    if (q === '') return labelled
    return labelled.filter((c) =>
      [c.name, c.phone, c.email, c.address, ...c.labels]
        .filter((v): v is string => typeof v === 'string')
        .some((v) => v.toLocaleLowerCase().includes(q)),
    )
  }, [customers, query, selectedLabels])

  const balanceOf = useMemo(() => (payments === null ? () => null : balanceBook(invoices, payments, creditNotes)), [invoices, payments, creditNotes])
  // One function for good, so a card already drawn is not drawn again.
  const opened = useRef(onOpen)
  opened.current = onOpen
  const open = useCallback((customer: Customer) => opened.current?.(customer), [])
  const removed = useRef(onRemove)
  removed.current = onRemove
  const remove = useCallback((customer: Customer) => removed.current?.(customer), [])
  const drawn = useDrawn(visible?.length ?? 0, 'customers', `${query.trim()}${selectedLabels.join()}`)

  return (
    <section className="px-4 py-4">
      <label className="block">
        {/*
          No `sr-only` label here: the input carries `aria-label` with the
          same words, and a wrapping `<label>` whose text content repeats it
          names the field TWICE — a reader announces "the label, the label, search
          box". The reading-order sweep is what found it: the span is
          clipped off-screen, so it is heard before the input and seen after
          it, and an inversion is what a duplicate label looks like from the
          outside.
        */}
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={strings.customers.searchPlaceholder}
          aria-label={strings.customers.searchPlaceholder}
          className="recessed min-h-tap w-full rounded-lg px-4 text-sm"
        />
      </label>

      {availableLabels.length > 0 && (
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="group"
          aria-label={strings.customers.filterByLabel}
        >
          {availableLabels.map((label) => {
            const on = selectedLabels.includes(label)
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  on ? 'bg-brand text-white' : 'border border-edge/10 bg-surface'
                }`}
                onClick={() =>
                  setSelectedLabels((current) =>
                    current.includes(label)
                      ? current.filter((existing) => existing !== label)
                      : [...current, label],
                  )
                }
              >
                {label}
              </button>
            )
          })}
          {selectedLabels.length > 0 && (
            <button
              type="button"
              className="px-2 py-1.5 text-xs font-medium opacity-70"
              onClick={() => setSelectedLabels([])}
            >
              {strings.customers.clearLabelFilter}
            </button>
          )}
        </div>
      )}

      <div className="mt-4">
        {/* Skeleton, never a spinner (§C). */}
        {visible === null && lost && <Unavailable parts={['customers']} />}
        {visible === null && !lost && <SkeletonList rows={3} label={strings.common.loading} />}

        {visible !== null && visible.length === 0 && customers?.length === 0 && (
          <EmptyState
            title={strings.customers.emptyTitle}
            body={strings.customers.emptyBody}
            action={
              onAdd === undefined ? undefined : (
                <button
                  type="button"
                  onClick={onAdd}
                  className="raised tap-scale min-h-tap rounded-full bg-gradient-to-b from-brand-light to-brand px-5 text-sm font-semibold text-white"
                >
                  {strings.customers.addFirst}
                </button>
              )
            }
          />
        )}

        {visible !== null && visible.length === 0 && (customers?.length ?? 0) > 0 && (
          <EmptyState
            title={strings.customers.noMatchTitle}
            body={
              selectedLabels.length > 0 && query.trim() === ''
                ? strings.customers.noneWithLabel
                : strings.customers.noMatchBody
            }
          />
        )}

        {/* The empty state offers the first one; after that the `+` is how
            another is added, matching the document lists' FAB (§G). */}
        {onAdd !== undefined && visible !== null && visible.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onAdd}
              aria-label={strings.customers.add}
              className="raised tap-scale grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-brand-light to-brand text-xl font-bold text-white"
            >
              +
            </button>
            {importer}
          </div>
        )}
        {visible !== null && customers?.length === 0 && importer !== undefined && <div className="mt-3 text-center">{importer}</div>}

        {visible !== null && visible.length > 0 && (
          <ul className="space-y-2">
            {visible.slice(0, drawn.count).map((customer) => (
              <li key={customer.id} className="row-lazy">
                <CustomerCard customer={customer} balances={balanceOf(customer.id)} onOpen={open} {...(onRemove === undefined ? {} : { onRemove: remove, isKept: hasPapers?.(customer.id) ?? true })} />
              </li>
            ))}
          </ul>
        )}
        <div ref={drawn.end} />
        {onBringBack !== undefined && archived.length > 0 && query.trim() === '' && (
          <details className="mt-6">
            <summary className="min-h-tap cursor-pointer py-3 text-sm font-semibold opacity-70">{format(strings.customers.archived, { count: archived.length })}</summary>
            <ul className="glass-solid divide-y divide-ink/10 overflow-hidden rounded-2xl">
              {archived.map((customer) => (
                <li key={customer.id} className="flex items-center gap-3 p-3">
                  <span className="min-w-0 flex-1 break-words text-sm font-medium">{customer.name}</span>
                  <button type="button" onClick={() => onBringBack(customer)} aria-label={`${strings.customers.bringBack}: ${customer.name}`} className="tap-scale min-h-tap shrink-0 rounded-full bg-brand-tint px-3 text-xs font-semibold text-brand-ink">
                    {strings.customers.bringBack}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  )
}

const CustomerCard = memo(function CustomerCard({
  customer,
  balances,
  onOpen,
  onRemove,
  isKept = true,
}: {
  customer: Customer
  balances: readonly CurrencyBalance[] | null
  onOpen: (customer: Customer) => void
  onRemove?: (customer: Customer) => void
  /** They can only be archived. */
  isKept?: boolean
}) {
  const { strings } = useCompany()
  const owing = balances !== null && hasOutstanding(balances)

  return (
    <div className="glass flex items-center rounded-2xl">
    <button
      type="button"
      onClick={() => onOpen(customer)}
      className="flex min-h-tap min-w-0 flex-1 items-center gap-3 p-3 text-start"
    >
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-bold text-brand-ink"
        aria-hidden="true"
      >
        {customer.name.trim().charAt(0).toLocaleUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-sm font-semibold">{customer.name}</span>
        {customer.address !== undefined && (
          <span className="block truncate text-xs opacity-70">{customer.address}</span>
        )}
        {customer.labels.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {customer.labels.map((label) => (
              <span
                key={label}
                className="rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-medium text-brand-ink"
              >
                {label}
              </span>
            ))}
          </span>
        )}
      </span>
      {/*
        Not `shrink-0`: at 200% text the balances held the row wider than the
        phone. They keep their own column and wrap inside it instead.
      */}
      <span className="flex min-w-0 shrink flex-col items-end gap-1">
        {/* Each currency shown separately — never summed (§G). */}
        {owing ? (
          balances
            .filter((b) => b.owing.minor > 0)
            .map((b) => (
              <StatusBadge
                key={b.currency}
                status="unpaid"
                label={format(strings.customers.owes, { amount: formatMoney(b.owing) })}
              />
            ))
        ) : balances === null ? null : (
          <StatusBadge status="settled" label={strings.customers.settled} />
        )}
      </span>
    </button>
      {onRemove !== undefined && (
        <button
          type="button"
          onClick={() => onRemove(customer)}
          aria-label={format(isKept ? strings.customers.archiveOne : strings.customers.removeOne, { name: customer.name })}
          className="tap-scale me-1 grid min-h-tap min-w-tap shrink-0 place-items-center rounded-full text-status-bad"
        >
          <Icon name="trash" size={1.05} />
        </button>
      )}
    </div>
  )
})
