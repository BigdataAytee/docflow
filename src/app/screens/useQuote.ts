/**
 * MAKING THE QUOTATION, the one thing a request is for: from the request, or
 * straight from its picture in the list (owner, 29 Dec 2026).
 *
 * The lines cross with their quantities and the buyer's part numbers, and no
 * price but one the owner chose under Find prices: what the goods are worth is the owner's answer, not the buyer's
 * (Rule #3). The link is written on the request, which is the half that decides
 * the status; the quotation's screen reads it back.
 */
import { startsWith } from '../../domain/documents/quotationNote'
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

import { todayIso } from '../../domain/dates/calendar'
import { quotationFromRequest } from '../../domain/requests/convert'
import type { RequestRecord } from '../../domain/requests/types'
import { agreed, offeredOn } from '../../features/requests/details'
import { customerNamed } from '../../features/requests/ingest'
import { editDocumentPath } from '../paths'
import { useAppData } from '../store'

/** It takes the business, the numbers in use and the names in the book. */
const NEEDS: readonly string[] = ['company', 'documents', 'customers']

/** Undefined while it cannot be done. `seen` is whether what was read off the pictures was in front of them. */
export function useQuote(today = todayIso()): ((request: RequestRecord, seen: boolean) => Promise<void>) | undefined {
  const { company, customers, actions, missing } = useAppData()
  const navigate = useNavigate()
  const quote = useCallback(
    async (request: RequestRecord, seen: boolean): Promise<void> => {
      if (company === null) return
      const settled = offeredOn(request) === null ? request : ((await actions.updateRequest(request.id, (stored) => agreed(stored, customers, seen))) ?? request)
      // A contact saved since this came in is theirs by name (exactly, here:
      // nobody is guessed at on the way to something that will be sent).
      const known = settled.customerId ?? customerNamed(settled.buyerName, customers)?.id
      const built = quotationFromRequest(known === undefined ? settled : { ...settled, customerId: known }, { currency: company.currency })
      const quotation = await actions.createDraftWithKey(
        {
          type: 'quotation',
          status: 'draft',
          currency: built.currency,
          lineItems: built.lineItems,
          issueDate: today,
          totalMinor: 0,
          ...startsWith(company, 'quotation'),
          ...(built.customerId === undefined ? {} : { customerId: built.customerId }),
          // What every other new document starts with.
          ...(company.defaultSignatureAssetId ? { signatureAssetId: company.defaultSignatureAssetId } : {}),
        },
        /*
         * Derived, not generated: asking twice for the same request's answer
         * must not make two documents (§M). It names the answer it REPLACES
         * too: with the request alone, quoting again after a cancellation
         * handed back the cancelled quotation. "answer" and not the type's
         * name, because a key is machinery.
         */
        `request.answer:${request.id}:${request.quotationId ?? 'first'}`,
      )
      await actions.updateRequest(request.id, { quotationId: quotation.id, changedAt: new Date().toISOString() })
      navigate(editDocumentPath(quotation.id), {
        state: {
          created: true,
          // The builder's own way of offering somebody new: the picker opens
          // holding the name, and one tap adds them.
          ...(built.offerCustomer === undefined ? {} : { heardCustomerName: built.offerCustomer }),
        },
      })
    },
    [company, customers, actions, navigate, today],
  )
  return NEEDS.some((part) => missing.some((one) => one === part)) ? undefined : quote
}
