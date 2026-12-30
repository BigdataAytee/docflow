/**
 * What the assistant offers. A card is a proposal and nothing else: it is in
 * no list, on no other device, and gone with the conversation unless somebody
 * presses the button on it.
 */
import type { Customer, DocumentRecord } from '../../data/repositories'
import type { DocumentType, LineItem } from '../../domain/documents/types'
import type { PartPrices } from '../../domain/requests/webPrices'
import { PPM, mulDivRoundHalfUp } from '../../domain/money/money'

/** A price a part went at before, and where it is written down. */
export interface PastPrice {
  readonly unitPriceMinor: number
  readonly documentId: string
  readonly lineId: string
  readonly reference: string
  readonly description: string
  readonly customer?: string
  readonly on?: string
}

export interface CardLine {
  readonly id: string
  readonly description: string
  readonly quantityMilli: number
  /** Nobody said how many, or not that many: the card says to check it. */
  readonly quantityUnsure?: boolean
  readonly unit?: string
  /** Before any markup. Absent is blank, and is never nought. */
  readonly baseMinor?: number
  /** The document the price is from, when it is one quoted before. */
  readonly from?: PastPrice
  /** What it went at before, offered when nothing else priced it. */
  readonly offer?: PastPrice
  /** What a saved draft's line holds besides, handed back untouched. */
  readonly kept?: LineItem
  /** Said as the price it is to be, so the markup on the rest is not put on it. */
  readonly fixed?: true
}

export type NewCustomer = Pick<Customer, 'name' | 'kind'> & Partial<Pick<Customer, 'phone' | 'email' | 'address'>>

export interface DocumentCard {
  readonly kind: 'document'
  readonly id: string
  readonly type: DocumentType
  readonly currency: string
  readonly lines: readonly CardLine[]
  readonly markupPpm: number
  readonly customerId?: string
  readonly newCustomer?: NewCustomer
  /** Said or typed here for somebody who had none, and kept with their details when this is saved. */
  readonly customerAddress?: string
  readonly issueDate: string
  readonly validUntil?: string
  readonly dueDate?: string
  readonly deliveryAddress?: string
  readonly driverName?: string
  readonly vehicleNumber?: string
  readonly dispatchDate?: string
  readonly expectedDate?: string
  readonly terms?: string
  readonly templateId?: string
  readonly discountRatePpm?: number
  readonly taxRatePpm?: number
  readonly whtRatePpm?: number
  /** What the purchase order it bills comes to, as printed on it: said on the card where this does not. */
  readonly orderTotalMinor?: number
  /** What it answers, kept as a request beside it. */
  readonly fileIds: readonly string[]
  readonly requestId?: string
  /** The saved draft this changes, rather than a new one. */
  readonly changes?: DocumentRecord
  /** The issued document this is a corrected copy of, which is not touched (Rule #5). */
  readonly corrects?: { readonly original: DocumentRecord; readonly carried: Partial<DocumentRecord> }
}

export type Card =
  | DocumentCard
  | { readonly kind: 'link'; readonly id: string; readonly documentId: string; readonly requestId: string }
  | { readonly kind: 'pdf'; readonly id: string; readonly documentId: string }
  /** A request or a purchase order, as the pages that came. */
  | { readonly kind: 'pages'; readonly id: string; readonly requestId: string; /** Asked for as a table. */ readonly table?: true }
  /** What parts sell for on the web, each with its page. */
  | { readonly kind: 'prices'; readonly id: string; readonly home: string; readonly parts: readonly PartPrices[] }
  | { readonly kind: 'email'; readonly id: string; readonly documentId: string; readonly subject: string; readonly body: string }
  | { readonly kind: 'screen'; readonly id: string; readonly path: string; readonly screen: string }

/**
 * Who a card is to and whether their address has to be asked for (owner,
 * 28 Dec 2026). A delivery that says where it goes has its address.
 */
export function addressOf(card: Pick<DocumentCard, 'customerId' | 'newCustomer' | 'deliveryAddress'>, customers: readonly Customer[]): { readonly name: string; readonly wanted: boolean } | null {
  const who = card.newCustomer ?? customers.find(({ id }) => id === card.customerId)
  if (who === undefined) return null
  return { name: who.name, wanted: [who.address, card.deliveryAddress].every((each) => (each ?? '').trim() === '') }
}

/** The markup is put on here and nowhere else, in whole minor units (§V). */
export const priceOf = (line: CardLine, markupPpm: number): number | undefined =>
  line.baseMinor === undefined || line.fixed === true ? line.baseMinor : mulDivRoundHalfUp(line.baseMinor, PPM + markupPpm, PPM)

export const linesOf = (card: DocumentCard): LineItem[] =>
  card.lines.map((line) => {
    const price = card.type === 'waybill' ? undefined : priceOf(line, card.markupPpm)
    const { unitPriceMinor: _replaced, unit: _said, ...kept } = line.kept ?? { taxable: true }
    return {
      ...kept,
      id: line.id,
      description: line.description,
      quantityMilli: line.quantityMilli,
      ...(line.unit === undefined ? {} : { unit: line.unit }),
      ...(price === undefined ? {} : { unitPriceMinor: price }),
    }
  })

/** Somebody who is not in the book yet, so that a card can show their name. */
export const NEW_CUSTOMER = 'new-customer'

/** The card as the draft it would be, which is what the preview draws and the save writes. */
export function draftFrom(card: DocumentCard, companyId: string, signatureAssetId?: string | null): DocumentRecord {
  // What the card has is all there is: a thing taken off it is not found again underneath.
  const {
    customerId: _who, validUntil: _until, dueDate: _due, deliveryAddress: _to, driverName: _driver, vehicleNumber: _vehicle,
    dispatchDate: _left, expectedDate: _expected, terms: _terms, templateId: _design, discountRatePpm: _off, taxRatePpm: _tax, whtRatePpm: _held, ...held
  }: DocumentRecord = card.changes ?? {
      id: card.id,
      companyId,
      status: 'draft',
      issuedReference: null,
      frozenLabels: null,
      totalMinor: 0,
      // What every other new document starts with.
      ...(signatureAssetId ? { signatureAssetId } : {}),
      ...card.corrects?.carried,
      type: card.type,
      currency: card.currency,
      lineItems: [],
    }
  return {
    ...held,
    type: card.type,
    currency: card.currency,
    lineItems: linesOf(card),
    issueDate: card.issueDate,
    ...(card.customerId === undefined ? (card.newCustomer === undefined ? {} : { customerId: NEW_CUSTOMER }) : { customerId: card.customerId }),
    ...(card.validUntil === undefined ? {} : { validUntil: card.validUntil }),
    ...(card.dueDate === undefined ? {} : { dueDate: card.dueDate }),
    ...(card.deliveryAddress === undefined ? {} : { deliveryAddress: card.deliveryAddress }),
    ...(card.driverName === undefined ? {} : { driverName: card.driverName }),
    ...(card.vehicleNumber === undefined ? {} : { vehicleNumber: card.vehicleNumber }),
    ...(card.dispatchDate === undefined ? {} : { dispatchDate: card.dispatchDate }),
    ...(card.expectedDate === undefined ? {} : { expectedDate: card.expectedDate }),
    ...(card.terms === undefined ? {} : { terms: card.terms }),
    ...(card.templateId === undefined ? {} : { templateId: card.templateId }),
    ...(card.discountRatePpm === undefined ? {} : { discountRatePpm: card.discountRatePpm }),
    ...(card.taxRatePpm === undefined ? {} : { taxRatePpm: card.taxRatePpm }),
    // Withheld from a bill and from nothing else.
    ...(card.whtRatePpm === undefined || card.type !== 'invoice' ? {} : { whtRatePpm: card.whtRatePpm }),
  }
}
