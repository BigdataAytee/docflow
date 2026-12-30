/**
 * AN ORDER'S INVOICE, one tap from the order (owner, 29 Dec 2026).
 *
 * From the quotation it says yes to, with the prices that were quoted. Where
 * there is none, from what the order asks for, and no prices: those are the
 * owner's to say. Always a draft, open to be checked, with the order's number
 * on it; and one, however often it is tapped.
 */
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

import type { DocumentRecord } from '../../data/repositories'
import { todayIso } from '../../domain/dates/calendar'
import { withParticular } from '../../domain/documents/particulars'
import { quotationFromRequest } from '../../domain/requests/convert'
import { orderAddressOf, orderBill } from '../../features/requests/orderBill'
import { addressedTo } from '../../domain/documents/addressed'
import { lettered } from '../../pdf/letterhead/sikky'
import { buyerOn } from '../../domain/requests/orderAddress'
import { readOrder } from '../../domain/requests/orderLayout'
import { orderNumberOn } from '../../domain/requests/order'
import type { Work } from '../../domain/requests/orderWork'
import { conversionsOf, convertDocument } from '../../features/documents/convert'
import { onSamePaper, onUsual, paperOf } from '../../features/documents/onPaper'
import { agreed, offeredOn } from '../../features/requests/details'
import { customerNamed } from '../../features/requests/ingest'
import { documentPath, editDocumentPath } from '../paths'
import { useAppData } from '../store'

const NEEDS: readonly string[] = ['company', 'documents', 'customers', 'requests']

/** Undefined while it cannot be done. */
export function useBill(today = todayIso()): ((work: Work<DocumentRecord>) => Promise<void>) | undefined {
  const { company, customers, documents, actions, missing } = useAppData()
  const navigate = useNavigate()
  const bill = useCallback(
    async ({ order, of, quotation, invoice }: Work<DocumentRecord>): Promise<void> => {
      if (invoice.document !== undefined) return void navigate(invoice.step === 'started' ? editDocumentPath(invoice.document.id) : documentPath(invoice.document.id))
      if (company === null) return
      const settled = offeredOn(order) === null ? order : ((await actions.updateRequest(order.id, (stored) => agreed(stored, customers, false))) ?? order)
      const read = readOrder(settled)
      const buyerName = settled.buyerName || of?.buyerName || buyerOn(read.columns ?? read.words, company.name) || ''
      const buyer = settled.customerId ?? of?.customerId ?? customerNamed(buyerName, customers)?.id

      let draft: Parameters<typeof actions.createDraftWithKey>[0]
      let key: string
      let offer: string | undefined
      if (quotation !== undefined) {
        const cancelled = conversionsOf(documents, quotation.id).filter((made) => made.type === 'invoice' && made.status === 'void').length
        // Whatever we have it down as, they have said yes to it.
        const made = convertDocument({ ...quotation, status: 'accepted' }, { to: 'invoice', on: today, cancelled })
        key = made.idempotencyKey
        const customerId = made.draft.customerId ?? buyer
        draft = {
          type: 'invoice', status: 'draft', currency: made.draft.currency, lineItems: made.draft.lineItems, totalMinor: 0, issueDate: today, convertedFromId: quotation.id,
          ...(customerId === undefined ? {} : { customerId }),
          ...(quotation.discountRatePpm === undefined ? {} : { discountRatePpm: quotation.discountRatePpm }),
        }
      } else {
        // An order that could not be read may answer a request that could.
        const lines = settled.lineItems.length > 0 || of === undefined ? settled : { ...settled, lineItems: of.lineItems }
        const { type: _offer, offerCustomer, ...built } = quotationFromRequest({ ...lines, buyerName }, { currency: company.currency })
        key = `order.bill:${order.id}:${order.quotationId ?? 'first'}`
        offer = buyer === undefined ? offerCustomer : undefined
        draft = { type: 'invoice', status: 'draft', currency: company.currency, lineItems: built.lineItems, totalMinor: 0, issueDate: today, ...(buyer === undefined ? {} : { customerId: buyer }) }
      }
      // What the order says it will pay is what it is billed (owner, 30 Dec 2026).
      const { lineItems, rates } = orderBill(read, draft.currency, order.id, draft.lineItems)
      if (rates.taxRatePpm !== undefined) {
        const { discountRatePpm: _quoted, ...rest } = draft
        draft = rest
      }
      draft = { ...draft, lineItems, ...rates }
      const who = customers.find(({ id }) => id === draft.customerId)
      const name = who?.name ?? offer ?? ''
      const at = orderAddressOf(read, name, company.name)
      if (at !== undefined && at.trim() !== (who?.address ?? '').trim())
        draft = { ...draft, deliveryAddress: company.letterhead !== undefined && name !== '' && addressedTo(at, name).to === undefined ? lettered('invoice', name, at) : at }
      const number = orderNumberOn(settled)
      const isOnPaper = quotation === undefined ? onUsual(company).templateId !== undefined : paperOf(quotation).templateId !== undefined
      const terms = withParticular(onSamePaper(quotation, draft, company).terms, 'order', isOnPaper ? number.replace(/^l?po\s+/i, '') : number)
      const made = await actions.createDraftWithKey(
        { ...draft, ...(number === '' || terms === undefined ? {} : { terms }), ...(company.defaultSignatureAssetId ? { signatureAssetId: company.defaultSignatureAssetId } : {}) },
        key,
      )
      await actions.updateRequest(order.id, { quotationId: made.id, changedAt: new Date().toISOString() })
      navigate(editDocumentPath(made.id), { state: { created: true, ...(offer === undefined ? {} : { heardCustomerName: offer }) } })
    },
    [company, customers, documents, actions, navigate, today],
  )
  return NEEDS.some((part) => missing.some((one) => one === part)) ? undefined : bill
}
