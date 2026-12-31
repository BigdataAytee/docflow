/**
 * WHAT IS WRITTEN ON A LETTERHEAD COUNTS (owner, 29 Dec 2026): a name and an
 * address typed on the paper are the customer and where it goes, exactly as if
 * they had been put in on the first step. On no other design.
 */
import { inTheBook } from '../../domain/customers/former'
import type { Customer } from '../../data/repositories'
import { addressedTo } from '../../domain/documents/addressed'
import { namedOn, partyOn, sameName } from '../../domain/documents/letterParty'
import { type TemplateId, templateById } from '../../pdf/templates'
import type { DocumentDraft } from './builder'

export interface FromLetter {
  /** In the book already. */
  readonly customerId?: string
  /** Named on the letter and in nobody's book: added when it is saved. */
  readonly add?: { readonly name: string; readonly address?: string }
  /** Theirs had none, and the letter has one. */
  readonly keepAddress?: { readonly id: string; readonly address: string }
  readonly deliveryAddress?: string
}

const blank = (text: string | undefined): boolean => (text ?? '').trim() === ''

/** What the letter says that the draft does not, or null where there is nothing. */
export function fromLetter(draft: DocumentDraft, templateId: TemplateId, all: readonly Customer[]): FromLetter | null {
  if (templateById(templateId).letterhead !== true) return null
  const held = all.find(({ id }) => id === draft.customerId)
  const customers = inTheBook(all)
  const party = partyOn(draft.deliveryAddress, held === undefined ? customers.map(({ name }) => name) : [held.name])
  const named = held === undefined && blank(draft.customerId) && party.name !== undefined ? party.name : undefined
  const known = held ?? (named === undefined ? undefined : customers.find(({ name }) => sameName(name, named)))
  // With their name on it, what is under the name is where they are.
  const address = held === undefined ? party.address : (addressedTo(draft.deliveryAddress, held.name).to === undefined ? '' : party.address)
  const found: FromLetter = {
    ...(held === undefined && known !== undefined ? { customerId: known.id } : {}),
    ...(named !== undefined && known === undefined ? { add: { name: named, ...(address === '' ? {} : { address }) } } : {}),
    ...(draft.type !== 'waybill' && known !== undefined && blank(known.address) && address !== '' ? { keepAddress: { id: known.id, address } } : {}),
    // It is on the page already, off their own record.
    ...(draft.type === 'waybill' && blank(draft.deliveryAddress) && known !== undefined && !blank(known.address) ? { deliveryAddress: known.address ?? '' } : {}),
  }
  return Object.keys(found).length === 0 ? null : found
}

/** The draft as it will be once it is saved, to say what is truly still missing. */
export function asLettered(draft: DocumentDraft, templateId: TemplateId, customers: readonly Customer[]): DocumentDraft {
  const found = fromLetter(draft, templateId, customers)
  if (found === null) return draft
  const customerId = found.customerId ?? (found.add === undefined ? undefined : 'on-the-letter')
  return {
    ...draft,
    ...(customerId === undefined ? {} : { customerId }),
    ...(found.deliveryAddress === undefined ? {} : { deliveryAddress: found.deliveryAddress }),
  }
}

/**
 * What becomes of the words on the letter when a customer is chosen. Written
 * for somebody else, they go; written before anybody was chosen, they are this
 * one's, and stay.
 */
export function writtenFor(draft: Pick<DocumentDraft, 'type' | 'customerId' | 'deliveryAddress'>, name: string): Pick<DocumentDraft, 'deliveryAddress'> {
  if (draft.type === 'waybill' || blank(draft.deliveryAddress)) return {}
  return { deliveryAddress: blank(draft.customerId) && name !== '' ? namedOn(draft.deliveryAddress ?? '', name) : '' }
}
