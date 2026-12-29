/** One line on whatever a thread is by now, out of the records and the cards themselves. */
import type { DocumentRecord } from '../../data/repositories'
import { type DocumentType } from '../../domain/documents/types'
import { displayLabels } from '../../domain/locale/profile'
import type { LocaleProfile } from '../../domain/locale/profile'
import { type Card, type DocumentCard, addressOf, draftFrom } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { customerNames, shownTotalOf } from '../derive'
import type { AppData } from '../store'
import type { Describe, What } from './threads'
import { isOrder, together } from '../../domain/requests/order'
import { titleOf } from '../../domain/requests/title'

export interface Around {
  readonly data: AppData
  readonly profile: LocaleProfile
  readonly cards: ReadonlyMap<string, Card>
  /** What each card became. */
  readonly saved: ReadonlyMap<string, string>
  readonly files: ReadonlyMap<string, { readonly name: string }>
  /** Shown, and waiting for a yes. */
  readonly isWaiting: (cardId: string) => boolean
  readonly numberOf: (document: DocumentRecord) => string
}

export function describing({ data, profile, cards, saved, files, isWaiting, numberOf }: Around): Describe {
  const document = (type: DocumentType, record: Pick<DocumentRecord, 'lineItems' | 'frozenLabels'>, who: string | undefined, total: string | undefined, where: readonly string[], more: Omit<What, 'line' | 'words'>): What => {
    const [first, ...others] = record.lineItems
    const title = displayLabels(profile, type, record.frozenLabels).printedTitle
    const what = first === undefined ? '' : `, ${first.description.slice(0, 40)}${others.length === 0 ? '' : ` and ${others.length} more`}`
    return {
      ...more,
      line: [`${title}${who === undefined ? ', no customer' : ` for ${who}`}${what}`, total, ...where].filter((each) => each !== undefined).join(', '),
      words: [title, type, ...record.lineItems.map(({ description }) => description)].join(' '),
    }
  }
  const ofCard = (card: DocumentCard): What => {
    const draft = draftFrom(card, '')
    const total = shownTotalOf(draft)
    const to = addressOf(card, data.customers)
    const isAsked = to?.wanted === true && (card.customerAddress ?? '').trim() === ''
    return document(card.type, draft, to?.name, total === null ? 'no prices' : formatMoney(total), [card.id, 'not saved', ...(isAsked ? ['no address yet'] : [])], {
      names: to === null ? [] : [to.name],
      waiting: isWaiting(card.id),
    })
  }
  const one = (ref: string): What | null => {
    const id = saved.get(ref) ?? ref
    const card = id === ref ? cards.get(ref) : undefined
    if (card !== undefined) return card.kind === 'document' ? ofCard(card) : null
    const names = customerNames(data.customers)
    const record = data.documents.find((each) => each.id === id)
    if (record !== undefined) {
      const total = shownTotalOf(record)
      const who = names.get(record.customerId ?? '')
      const number = record.status === 'draft' ? undefined : numberOf(record)
      return document(record.type, record, who, total === null ? undefined : formatMoney(total), [number ?? 'a saved draft', `document_id ${record.id}`], {
        names: [who, number].filter((each) => each !== undefined),
      })
    }
    const request = together(data).find((each) => each.id === id)
    if (request !== undefined) {
      const who = names.get(request.customerId ?? '') ?? request.buyerName
      return {
        line: `${isOrder(request) ? 'purchase order' : 'request'} ${titleOf(request)}${who === undefined ? '' : ` from ${who}`}, request_id ${request.id}`,
        names: [...new Set([titleOf(request), request.number]), ...(who === undefined ? [] : [who])],
        words: [isOrder(request) ? 'purchase order po' : 'request enquiry', ...request.lineItems.map(({ description }) => description)].join(' '),
      }
    }
    const customer = data.customers.find((each) => each.id === id)
    if (customer !== undefined) return { line: `customer ${customer.name}, customer_id ${customer.id}`, names: [customer.name], words: 'customer contact' }
    const file = files.get(id)
    return file === undefined ? null : { line: `file ${id}, ${file.name}`, names: [file.name], words: 'file enquiry request' }
  }
  return (refs) => {
    const newest = [...refs].reverse()
    for (const [at, ref] of newest.entries()) {
      const what = one(ref)
      if (what === null) continue
      // The way back to what it was made from, once that is no longer sent.
      const source = newest.slice(at + 1).find((each) => files.has(each) || together(data).some(({ id }) => id === each))
      return source === undefined ? what : { ...what, line: `${what.line}, made from ${source}` }
    }
    return null
  }
}
