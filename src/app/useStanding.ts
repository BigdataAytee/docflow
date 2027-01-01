import { useMemo } from 'react'

import { todayIso } from '../domain/dates/calendar'
import { lacking, paymentsKnown } from './Unavailable'
import { type Standing, standingOf } from './standing'
import { useAppData } from './store'
import { useJobs } from './useJobs'

export function useStanding(today: string = todayIso()): Standing {
  const data = useAppData()
  const { requests, orders, creditNotes, loading } = data
  const jobs = useJobs()
  const payments = loading ? null : paymentsKnown(data)
  const taken = loading || lacking(data, ['payments']).length > 0 ? null : data.payments
  const documents = loading || lacking(data, ['documents']).length > 0 ? null : data.documents
  return useMemo(
    () => standingOf({ requests, orders, documents, payments, taken, creditNotes, jobs, today }),
    [requests, orders, documents, payments, taken, creditNotes, jobs, today],
  )
}
