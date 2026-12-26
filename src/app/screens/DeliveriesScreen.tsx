/** Goods owed: every order something has still to go out on, oldest first. */
import { useMemo } from 'react'

import { awaitingDelivery } from '../../domain/deliveries/ledger'
import { format } from '../../domain/locale/data/strings'
import { EmptyState, PageHeader, SkeletonList, TYPE_PALETTE } from '../../ui'
import { Awaiting } from '../AwaitingDelivery'
import { useCompany } from '../context'
import { HOME } from '../paths'
import { useAppData } from '../store'
import { useGoBack } from '../useGoBack'

export function DeliveriesScreen() {
  const { strings } = useCompany()
  const { documents, loading } = useAppData()
  const goBack = useGoBack(HOME)
  const orders = useMemo(() => awaitingDelivery(documents), [documents])
  const words = strings.deliveries

  if (loading) {
    return (
      <div className="px-4 py-6">
        <SkeletonList rows={4} label={strings.common.loading} />
      </div>
    )
  }
  return (
    <div className="pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <PageHeader
        title={words.title}
        accent={TYPE_PALETTE.waybill.accent}
        deep={TYPE_PALETTE.waybill.deep}
        onBack={goBack}
        backLabel={strings.common.back}
        {...(orders.length === 0 ? {} : { subtitle: orders.length === 1 ? words.oneWaiting : format(words.ordersWaiting, { count: orders.length }) })}
      />
      <div className="px-4 pt-4">{orders.length === 0 ? <EmptyState title={words.nothing} body={words.nothingBody} /> : <Awaiting orders={orders} named />}</div>
    </div>
  )
}
