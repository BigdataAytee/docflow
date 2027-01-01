/** What came in this month, or today: every payment in the figure on Home, and nothing else. */
import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { localDay, monthStart, nextMonthStart, todayIso } from '../../domain/dates/calendar'
import { effectivePayments } from '../../domain/payments/ledger'
import { amountsIn } from '../../features/home/summary'
import { receivedThisMonth } from '../../features/home/stats'
import { formatMoney } from '../../features/customers/formatMoney'
import { EmptyState, PageHeader, SkeletonList } from '../../ui'
import { useCompany } from '../context'
import { HOME, RECEIVED, documentPath } from '../paths'
import { takenOn } from '../standing'
import { useAppData } from '../store'
import { useGoBack } from '../useGoBack'

export function ReceivedScreen({ today = todayIso() }: { today?: string }) {
  const { showDate, strings } = useCompany()
  const { customers, documents, payments, loading } = useAppData()
  const isToday = useSearchParams()[0].get('show') === 'today'
  const goBack = useGoBack(HOME)
  const navigate = useNavigate()
  const words = strings.home.received
  const rows = useMemo(() => {
    const month = (paidAt: string): boolean => localDay(paidAt) >= monthStart(today) && localDay(paidAt) < nextMonthStart(today)
    return [...(isToday ? takenOn(payments, today) : effectivePayments(payments).filter(({ paidAt }) => month(paidAt)))].sort((a, b) => b.paidAt.localeCompare(a.paidAt))
  }, [payments, isToday, today])

  if (loading) {
    return (
      <div className="px-4 py-6">
        <SkeletonList rows={4} label={strings.common.loading} />
      </div>
    )
  }
  const nameOf = (id: string | undefined): string | undefined => customers.find((customer) => customer.id === id)?.name
  return (
    <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <PageHeader
        title={isToday ? words.today : strings.home.receivedThisMonth}
        onBack={goBack}
        backLabel={strings.common.back}
        {...(rows.length === 0 ? {} : { subtitle: amountsIn(receivedThisMonth(rows, today), strings) })}
      />
      <div className="px-4 pt-4">
        {isToday && (
          <button type="button" onClick={() => navigate(RECEIVED, { replace: true })} className="glass-pill mb-3 min-h-tap rounded-full px-4 text-xs font-semibold text-brand-ink">
            {words.all}
          </button>
        )}
        {rows.length === 0 ? (
          <EmptyState title={words.none} body={words.noneBody} />
        ) : (
          <ul className="glass overflow-hidden rounded-[18px]">
            {rows.map((payment) => {
              const bill = documents.find(({ id }) => id === payment.allocations[0]?.invoiceId)
              const line = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold [overflow-wrap:anywhere]">{nameOf(payment.customerId) ?? bill?.issuedReference ?? words.nobody}</span>
                    <span className="block text-[11px] opacity-70">{[showDate(localDay(payment.paidAt)), nameOf(payment.customerId) === undefined ? undefined : bill?.issuedReference].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">{formatMoney(payment.amount)}</span>
                </>
              )
              const look = 'flex min-h-tap w-full items-center gap-3 p-3 text-start'
              return (
                <li key={payment.id} className="border-b border-edge/5 last:border-0">
                  {bill === undefined ? <div className={look}>{line}</div> : <button type="button" onClick={() => navigate(documentPath(bill.id))} className={look}>{line}</button>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
