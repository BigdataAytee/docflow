/**
 * A document that has been issued is never changed (Rule #5). What the chat
 * offers instead is a corrected copy: a new draft that says which one it is to
 * take the place of. The first is not touched, and cancelling it is a person's
 * own act.
 */
import type { DocumentRecord } from '../../data/repositories'
import { money } from '../../domain/money/money'
import type { AppData } from '../store'
import { totalOf } from '../derive'
import { reasonsVoidIsBlocked } from '../../features/documents/void'

/** Its money was settled by a payment, so no wording can change it (Rule #3). */
export const isSettled = (document: Pick<DocumentRecord, 'paymentId' | 'billsBalanceOfId' | 'billedTotalMinor'>): boolean =>
  document.paymentId !== undefined || document.billsBalanceOfId !== undefined || document.billedTotalMinor !== undefined

/** The one that has been given its place already, a draft or issued. A cancelled one took nobody's. */
export const replacementOf = (original: DocumentRecord, documents: readonly DocumentRecord[]): DocumentRecord | undefined =>
  documents.find(
    (each) =>
      each.id !== original.id &&
      each.status !== 'void' &&
      (each.supersedesId === original.id || (original.status === 'void' && original.paymentId !== undefined && each.paymentId === original.paymentId)),
  )

/** Why there cannot be a corrected copy, for the assistant to explain. Null when there can. */
export function whyNotCorrected(original: DocumentRecord, data: Pick<AppData, 'payments' | 'creditNotes' | 'missing'>): string | null {
  if (original.type === 'quotation' || original.status === 'void') return null
  if (original.billsBalanceOfId !== undefined)
    return 'It asks for the rest of the money on another one, and the app works that out from the payments. It cannot be made again by hand.'
  if (data.missing.some((part) => part === 'payments' || part === 'creditNotes')) return 'The payments could not be loaded just now, so nobody can say whether it may be made again. Say so.'
  const blocked = reasonsVoidIsBlocked({ ...original, total: original.type === 'waybill' ? money(original.currency, 0) : totalOf(original) }, data.payments)
  if (blocked.includes('money_received'))
    return 'Money has been received on it, so it cannot be cancelled, and a second one would ask for the same money twice. What is wrong on it is put right with a credit, by hand, on its own page.'
  if (blocked.length > 0) return 'It has been delivered and signed for, so it stands as it is.'
  if (data.creditNotes.some(({ invoiceId }) => invoiceId === original.id)) return 'Some of it has been credited already, and a new one would lose that. It is put right by hand, on its own page.'
  return null
}

/** Whether the first has to be cancelled before the copy is issued. An offer may simply be made again. */
export const mustCancelFirst = (original: Pick<DocumentRecord, 'type' | 'status'>): boolean => original.type !== 'quotation' && original.status !== 'void' && original.status !== 'draft'

/** What a copy holds that no card shows: its links, its look and its settled figures. Never its number, its signatures or its status. */
export function carriedFrom(original: DocumentRecord): Partial<DocumentRecord> {
  const { signatureAssetId, convertedFromId, linkedInvoiceId, paymentId, showLogo, brandColour, taxRatePpm, whtRatePpm, paymentLinks, balanceAfterMinor, invoiceTotalMinor, paidBeforeMinor, nothingToDeliver } = original
  const all = { signatureAssetId, convertedFromId, linkedInvoiceId, paymentId, showLogo, brandColour, taxRatePpm, whtRatePpm, paymentLinks, balanceAfterMinor, invoiceTotalMinor, paidBeforeMinor, nothingToDeliver }
  return {
    ...(Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined)) as Partial<DocumentRecord>),
    // An offer taken back is no basis for a new version of it: that one starts afresh.
    ...(original.type === 'quotation' && original.status === 'void' ? {} : { supersedesId: original.id }),
  }
}
