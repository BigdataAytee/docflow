/** The one tap that does a job: the invoice made, the waybill made, the request quoted. */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../data/repositories'
import { format } from '../domain/locale/data/strings'
import { labelInSentence } from '../domain/locale/profile'
import type { Job } from '../domain/requests/orderWork'
import { useCompany } from './context'
import { editDocumentPath } from './paths'
import { useBill } from './screens/useBill'
import { useQuote } from './screens/useQuote'
import { useDeliver } from './useDeliver'

export interface Doing {
  readonly label: string
  readonly go: () => void
}

export function useDoJob(today?: string): { readonly act: (job: Job<DocumentRecord>) => Doing | undefined; readonly problem: string | null } {
  const { profile, strings } = useCompany()
  const [problem, setProblem] = useState<string | null>(null)
  const bill = useBill(today)
  const quote = useQuote(today)
  const deliver = useDeliver()
  const navigate = useNavigate()
  const run = (doing: () => Promise<void> | void) => (): void => {
    setProblem(null)
    void (async () => doing())().catch((cause: unknown) => setProblem(format(strings.jobs.failed, { reason: cause instanceof Error ? cause.message : String(cause) })))
  }
  const named = (isStarted: boolean, type: 'invoice' | 'waybill' | 'quotation'): string => format(isStarted ? strings.deliveries.finish : strings.deliveries.make, { label: labelInSentence(profile, type) })
  const act = (job: Job<DocumentRecord>): Doing | undefined => {
    if (job.kind === 'answer') return quote === undefined || job.request.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting') ? undefined : { label: named(false, 'quotation'), go: run(() => quote(job.request, false)) }
    if (job.kind === 'invoice') return bill === undefined ? undefined : { label: named(job.work.invoice.step === 'started', 'invoice'), go: run(() => bill(job.work)) }
    const { step, document, from } = job.work.waybill
    if (step === 'started' && document !== undefined) return { label: named(true, 'waybill'), go: () => navigate(editDocumentPath(document.id)) }
    return from === undefined ? undefined : { label: named(false, 'waybill'), go: run(() => deliver(from)) }
  }
  return { act, problem }
}
