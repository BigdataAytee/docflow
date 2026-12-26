/** One tap from an order to its next waybill, open on the goods. */
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../data/repositories'
import { localDay } from '../domain/dates/calendar'
import { nextWaybill } from '../features/deliveries/next'
import { rememberStep } from '../features/documents/builderStep'
import { deviceId } from './device'
import { editDocumentPath } from './paths'
import { useAppData } from './store'

export function useDeliver(): (from: DocumentRecord) => Promise<void> {
  const { documents, customers, company, actions } = useAppData()
  const navigate = useNavigate()
  return useCallback(
    async (from) => {
      const customerAddress = customers.find((row) => row.id === from.customerId)?.address
      const next = nextWaybill(documents, from, {
        today: localDay(new Date().toISOString()),
        deviceId: deviceId(),
        ...(customerAddress === undefined ? {} : { customerAddress }),
        ...(company?.defaultSignatureAssetId == null ? {} : { signatureAssetId: company.defaultSignatureAssetId }),
      })
      if (next.kind === 'none') return
      const id = next.kind === 'open' ? next.id : (await actions.createDraftWithKey(next.draft, next.key)).id
      // What is on it and how many is the only thing there is to decide.
      rememberStep(id, 1)
      navigate(editDocumentPath(id))
    },
    [documents, customers, company, actions, navigate],
  )
}
