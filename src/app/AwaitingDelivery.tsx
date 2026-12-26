import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../data/repositories'
import type { Goods } from '../domain/deliveries/ledger'
import { format } from '../domain/locale/data/strings'
import { AwaitingOrders } from '../features/deliveries/AwaitingOrders'
import { startedFor } from '../features/deliveries/next'
import { useCompany } from './context'
import { documentPath } from './paths'
import { useAppData } from './store'
import { useDeliver } from './useDeliver'

/** The orders and what can be done with them, for this screen and a customer's page. */
export function Awaiting({ orders, named }: { readonly orders: readonly Goods<DocumentRecord>[]; readonly named: boolean }) {
  const { strings } = useCompany()
  const { customers, documents, actions } = useAppData()
  const navigate = useNavigate()
  const deliver = useDeliver()
  const [problem, setProblem] = useState<string | null>(null)
  const failed = (cause: unknown) => setProblem(format(strings.deliveries.failed, { reason: cause instanceof Error ? cause.message : String(cause) }))
  return (
    <>
      {problem !== null && (
        <p role="alert" className="mb-2 text-xs text-status-bad">
          {problem}
        </p>
      )}
      <AwaitingOrders
        orders={orders}
        {...(named ? { customerOf: (order) => customers.find((row) => row.id === order.customerId)?.name } : {})}
        isStarted={(order) => startedFor(documents, order.id) !== undefined}
        onOpen={(order) => navigate(documentPath(order.id))}
        onDeliver={(order) => void deliver(order).catch(failed)}
        onNothing={(order) => void actions.setNothingToDeliver(order.id, true).catch(failed)}
        onNote={(order, lineId, note) => void actions.noteDelivery(order.id, lineId, note).catch(failed)}
      />
    </>
  )
}
