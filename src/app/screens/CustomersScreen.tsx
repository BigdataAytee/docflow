/**
 * Customers, the contact page and the statement (§G, §L5).
 */

import { inTheBook } from '../../domain/customers/former'
import { addOnce } from '../addOnce'
import { awaitingDelivery } from '../../domain/deliveries/ledger'
import { Awaiting } from '../AwaitingDelivery'
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { SameCompany, useCompany } from '../context'
import type { Customer } from '../../data/repositories'
import { type AppData, useAppData } from '../store'
import { NotHere, lacking, paymentsKnown } from '../Unavailable'
import { CUSTOMERS, customerPath, documentPath, statementPath } from '../paths'
import { CustomerList } from '../../features/customers/CustomerList'
import { ImportCustomers } from '../../features/customers/import/ImportCustomers'
import { CustomerSheet } from '../../features/customers/CustomerSheet'
import { RemoveCustomer } from '../../features/customers/RemoveCustomer'
import { ContactPage, type HistoryRow } from '../../features/customers/ContactPage'
import { formatMoney } from '../../features/customers/formatMoney'
import { ShareSheet } from '../../share/ShareSheet'
import { shareFileName } from '../../share/text'
import { createWebSharePort } from '../../share/web'
import { StatementPage } from '../../features/statements/StatementPage'
import {
  OPEN_START,
  PeriodPicker,
  type Period,
  periodFor,
} from '../../features/statements/PeriodPicker'
import { composeStatement, statementCurrencies } from '../../features/statements/compose'
import { format } from '../../domain/locale/data/strings'
import { PageHeader, SkeletonList } from '../../ui'
import { shownReference } from '../../features/documents/draftReference'
import { deviceId } from '../device'
import { billedInvoices, displayStatus, newestFirst, shownTotalOf, statementDocuments } from '../derive'
import { todayIso } from '../../domain/dates/calendar'
import { localDay } from '../../domain/dates/calendar'

/** What anybody owes takes the invoices as well as what was paid. */
const owedKnown = (data: AppData) => (lacking(data, ['documents']).length > 0 ? null : paymentsKnown(data))

export function CustomersScreen() {
  const data = useAppData()
  const { customers, documents, creditNotes, actions } = data
  const payments = owedKnown(data)
  const navigate = useNavigate()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Customer | null>(null)

  const invoices = useMemo(() => billedInvoices(documents), [documents])
  // Null where it is not known, and not known to be free of papers is not free of them.
  const named = useMemo(
    () => (payments === null ? null : new Set([...documents, ...payments].map(({ customerId }) => customerId))),
    [documents, payments],
  )
  const hasPapers = (id: string): boolean => named === null || named.has(id)

  return (
    // Clear of the menu bar, which used to lie on top of Save and Cancel.
    <div className="pb-28">
      <CustomerList
        held={customers}
        invoices={invoices}
        payments={payments}
        creditNotes={creditNotes}
        onOpen={(customer) => navigate(customerPath(customer.id))}
        onAdd={() => setAdding(true)}
        onRemove={setRemoving}
        hasPapers={hasPapers}
        onBringBack={(customer) => void actions.archiveCustomer(customer.id, false)}
        importer={
          <ImportCustomers
            customers={inTheBook(customers)}
            onAdd={(fresh, added) => actions.addCustomers(fresh, added)}
          />
        }
      />

      {removing !== null && (
        <RemoveCustomer
          customer={removing}
          hasPapers={hasPapers(removing.id)}
          isOwner={data.isOwner}
          onRemove={() => actions.removeCustomer(removing.id)}
          onArchive={() => actions.archiveCustomer(removing.id, true)}
          onClose={() => setRemoving(null)}
        />
      )}

      {adding && (
        <div className="px-4 pb-4">
          <CustomerSheet
            onCancel={() => setAdding(false)}
            onSave={(fresh) => {
              setAdding(false)
              // Straight to the new contact page: the owner just described
              // this customer, so the next thing they want is that customer.
              void addOnce(actions, fresh).then((created) => navigate(customerPath(created.id)))
            }}
          />
        </div>
      )}
    </div>
  )
}

export function ContactScreen({ today = todayIso() }: { today?: string }) {
  const { customerId } = useParams<{ customerId: string }>()
  const { profile, strings } = useCompany()
  const data = useAppData()
  const { company, customers, documents, creditNotes, loading, actions } = data
  const payments = owedKnown(data)
  const navigate = useNavigate()

  const customer = inTheBook(customers).find((row) => row.id === customerId)
  const [editing, setEditing] = useState(false)

  const invoices = useMemo(() => billedInvoices(documents), [documents])
  const owed = useMemo(
    () => awaitingDelivery(documents).filter(({ order }) => order.customerId === customerId),
    [documents, customerId],
  )

  const history = useMemo<HistoryRow[]>(() => {
    if (customerId === undefined) return []
    return documents
      .filter((document) => document.customerId === customerId)
      // Newest first: §G calls it history, and the recent end is the live one.
      .sort(newestFirst)
      .map((document) => {
        const status = displayStatus(document, payments, today, creditNotes, documents)
        /*
         * THE SAME NUMBER THE LIST AND THE BUILDER SHOW (§M).
         *
         * This said `INV-…` while the builder's card said `INV-0005-0P`,
         * so one document answered the question two ways depending on which
         * screen you were standing on.
         */
        const shown = shownReference(
          { documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() },
          document,
        )
        return {
          id: document.id,
          reference: shown.text,
          provisional: shown.provisional,
          status,
          statusLabel: strings.statuses[status] ?? status,
          ...(document.issueDate === undefined ? {} : { date: document.issueDate }),
          // A delivery document shows no amount anywhere (§G, §I, §V).
          ...(() => {
            const amount = shownTotalOf(document)
            return amount === null ? {} : { amount }
          })(),
        }
      })
  }, [customerId, documents, payments, today, company, profile, strings, creditNotes])

  if (loading) return <SkeletonList rows={4} label={strings.common.loading} />
  if (customer === undefined) return <NotHere to={CUSTOMERS} />

  if (editing) {
    return (
      <div className="px-4 pb-28 pt-4">
        <CustomerSheet
          current={customer}
          onCancel={() => setEditing(false)}
          onSave={(next) =>
            void actions
              .updateCustomer(customer.id, {
                kind: next.kind,
                name: next.name,
                phone: next.phone,
                email: next.email,
                address: next.address,
              })
              .then(() => setEditing(false))
          }
        />
      </div>
    )
  }

  return (
    <ContactPage
      onEdit={() => setEditing(true)}
      onRemove={() => actions.removeCustomer(customer.id).then(() => navigate(CUSTOMERS))}
      isOwner={data.isOwner}
      onArchive={() => actions.archiveCustomer(customer.id, true).then(() => navigate(CUSTOMERS))}
      region={company?.localeRegion ?? ''}
      customer={customer}
      invoices={invoices}
      payments={payments}
      creditNotes={creditNotes}
      history={history}
      {...(owed.length === 0 ? {} : { goods: <Awaiting orders={owed} named={false} /> })}
      onLabels={(labels) => void actions.updateCustomer(customer.id, { labels })}
      onNote={(note) =>
        void actions.updateCustomer(customer.id, {
          // Present and undefined clears it: leaving the key out kept the old note.
          privateNote: note.trim() === '' ? undefined : note,
        })
      }
      onOpenDocument={(id) => navigate(documentPath(id))}
      {...(lacking(data, ['documents']).length > 0 ? { historyUnknown: true } : {})}
      onStatement={() => {
        if (payments === null) return
        const currency =
          statementCurrencies(customer.id, statementDocuments(documents), payments)[0] ??
          company?.currency ??
          'NGN'
        navigate(statementPath(customer.id, currency))
      }}
      onBack={() => navigate(CUSTOMERS)}
    />
  )
}

export function StatementScreen({ today = todayIso() }: { today?: string }) {
  const { customerId, currency } = useParams<{ customerId: string; currency: string }>()
  const { strings } = useCompany()
  const { company, customers, documents, payments, creditNotes, loading } = useAppData()
  const navigate = useNavigate()

  // §G: "for any period". Twelve months is the opening offer, not a hidden
  // assumption — the picker is on screen and the dates print on the page.
  const [period, setPeriod] = useState<Period>(() => periodFor('last_12', today))
  const [sharing, setSharing] = useState(false)
  const port = useMemo(() => createWebSharePort(), [])
  const here = useCompany()

  const customer = customers.find((row) => row.id === customerId)

  const statement = useMemo(() => {
    if (customerId === undefined || currency === undefined) return null
    return composeStatement({
      customerId,
      currency,
      from: period.from,
      to: period.to,
      documents: statementDocuments(documents),
      payments,
      // §G's statement lists credits as their own line; now it has some.
      creditNotes,
      creditNoteDates: new Map(creditNotes.map((note) => [note.id, localDay(note.issuedAt)])),
      creditNoteCustomers: new Map(
        creditNotes.flatMap((note) => {
          const invoice = documents.find((row) => row.id === note.invoiceId)
          return invoice?.customerId === undefined ? [] : [[note.id, invoice.customerId] as const]
        }),
      ),
      creditNoteReferences: new Map(creditNotes.map((note) => [note.id, note.reference])),
    })
  }, [customerId, currency, documents, payments, period, creditNotes])

  if (loading) return <SkeletonList rows={4} label={strings.common.loading} />
  if (statement === null || customer === undefined) return <NotHere to={CUSTOMERS} />

  return (
    <div className="pb-28">
      <PageHeader
        title={strings.statements.title}
        eyebrow={customer.name}
        leading={
          <button
            type="button"
            onClick={() => navigate(customerPath(customer.id))}
            aria-label={customer.name}
            className="min-h-tap min-w-tap text-xl leading-none"
          >
            ‹
          </button>
        }
      />
      <div className="space-y-4 px-4 pt-4">
        <PeriodPicker period={period} today={today} onChange={setPeriod} />
        <StatementPage
          statement={statement}
          businessName={company?.name ?? ''}
          customerName={customer.name}
          {...(period.from === OPEN_START ? { fromLabel: strings.statements.everything } : {})}
        />
        {sharing ? (
          <ShareSheet
            // A different period is a different page, so a different file.
            key={`${period.from}:${period.to}`}
            port={port}
            text={{
              title: strings.statements.title,
              body: [
                `${strings.statements.title} · ${customer.name}`,
                `${strings.statements.closingBalance}: ${formatMoney(statement.closingBalance)}`,
                format(strings.share.fromBusiness, { business: company?.name ?? '' }),
              ].join('\n'),
            }}
            makeFile={async () => {
              const { makePdf } = await import('../../pdf/file/paper')
              return {
                name: shareFileName(`${strings.statements.title} ${customer.name} ${period.to}`, 'statement'),
                mimeType: 'application/pdf',
                bytes: await makePdf({
                  title: strings.statements.title,
                  sheets: [
                    <SameCompany key="statement" of={here}>
                      <StatementPage
                        statement={statement}
                        businessName={company?.name ?? ''}
                        customerName={customer.name}
                        {...(period.from === OPEN_START
                          ? { fromLabel: strings.statements.everything }
                          : {})}
                      />
                    </SameCompany>,
                  ],
                }),
              }
            }}
            onResult={() => undefined}
            onClose={() => setSharing(false)}
          />
        ) : (
          <button
            type="button"
            className="raised tap-scale min-h-tap w-full rounded-full bg-brand px-4 text-sm font-semibold text-white"
            onClick={() => setSharing(true)}
          >
            {strings.statements.share}
          </button>
        )}
      </div>
    </div>
  )
}
