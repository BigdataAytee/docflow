/**
 * The next waybill of an order: everything still owed, at full quantity.
 *
 * One order takes as many as it needs, so the key counts the ones there have
 * been. The same tap twice is one waybill; the next trip is another.
 */
import type { DocumentRecord } from '../../data/repositories'
import { goodsOf, orderOf } from '../../domain/deliveries/ledger'
import type { LineItem } from '../../domain/documents/types'

export type NextWaybill =
  /** One is already started. Two of them would promise the same goods. */
  | { readonly kind: 'open'; readonly id: string }
  | { readonly kind: 'make'; readonly draft: Omit<DocumentRecord, 'id' | 'companyId' | 'issuedReference' | 'frozenLabels'>; readonly key: string }
  /** Nothing left to deliver. */
  | { readonly kind: 'none' }

export interface NextWaybillOptions {
  readonly today: string
  readonly deviceId: string
  /** Where the customer is, when no earlier delivery says otherwise. */
  readonly customerAddress?: string
  readonly signatureAssetId?: string
}

/** The draft already started for this order, if there is one. */
export const startedFor = (documents: readonly DocumentRecord[], orderId: string): DocumentRecord | undefined =>
  documents.find((row) => row.type === 'waybill' && row.status === 'draft' && orderOf(documents, row)?.id === orderId)

export function nextWaybill(documents: readonly DocumentRecord[], from: DocumentRecord, options: NextWaybillOptions): NextWaybill {
  const goods = goodsOf(documents, from)
  if (goods === null || goods.outstandingMilli === 0) return { kind: 'none' }
  const { order, lines, deliveries } = goods
  const started = startedFor(documents, order.id)
  if (started !== undefined) return { kind: 'open', id: started.id }

  const lineItems: LineItem[] = order.lineItems.flatMap((line, index) => {
    const left = lines[index]?.outstandingMilli ?? 0
    // No price: a waybill never has one.
    return left === 0 ? [] : [{ id: line.id, description: line.description, quantityMilli: left, taxable: line.taxable, ...(line.unit === undefined ? {} : { unit: line.unit }) }]
  })
  const deliveryAddress = [...deliveries].reverse().find((one) => one.deliveryAddress !== undefined)?.deliveryAddress ?? order.deliveryAddress ?? options.customerAddress
  const made = documents.filter((row) => row.type === 'waybill' && row.status !== 'draft' && row.convertedFromId === order.id).length
  return {
    kind: 'make',
    // By device too: two people loading two vans have made two waybills.
    key: `deliver:${order.id}:${made}:${options.deviceId}`,
    draft: {
      type: 'waybill',
      status: 'draft',
      currency: order.currency,
      lineItems,
      totalMinor: 0,
      convertedFromId: order.id,
      issueDate: options.today,
      dispatchDate: options.today,
      ...(order.customerId === undefined ? {} : { customerId: order.customerId }),
      ...(deliveryAddress === undefined || deliveryAddress.trim() === '' ? {} : { deliveryAddress }),
      ...(options.signatureAssetId === undefined ? {} : { signatureAssetId: options.signatureAssetId }),
    },
  }
}
