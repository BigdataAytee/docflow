/**
 * A CONTACT GIVEN TO THE CHAT SAVES ITSELF (owner, 28 Dec 2026). The one thing
 * here that is written without a tap: there is no money in it, and Edit and
 * Undo are on the card that says what was saved.
 */
import type { Assistant } from '../../data/assistant'
import type { CustomerPatch } from '../../data/repositories'
import { type Contact, guessed, heldTo, isSomebody } from '../../features/contacts/contact'
import { type Change, type Matched, patchOf, planFor, stillAs } from '../../features/contacts/plan'
import { inTime } from '../../web/inTime'
import type { AppActions } from '../store'
import { CannotSave } from './save'

const READ_MS = 30_000

export interface KeptContact {
  readonly customerId: string
  readonly contact: Contact
  /** Who was there already, and how that was known. Absent for somebody new. */
  readonly on?: Matched
  /** Nearly the same name as somebody else there. */
  readonly like?: string
  readonly changes: readonly Change[]
}

/** Read by the model, and held to the words it was given; made out here when it cannot be asked. */
export async function contactFrom(words: string, assistant: Pick<Assistant, 'contact'>): Promise<Contact> {
  const stop = new AbortController()
  try {
    const found = heldTo(await inTime(assistant.contact(words, stop.signal), READ_MS), words)
    if (isSomebody(found)) return found
  } catch (cause) {
    console.warn('A contact was read on this device instead:', cause)
  } finally {
    stop.abort()
  }
  return guessed(words)
}

export async function keepContact(actions: AppActions, contact: Contact, customerId?: string): Promise<KeptContact> {
  // Unread is not empty: a second one of somebody would be made without knowing.
  if (actions.now().missing.includes('customers')) throw new CannotSave('gone')
  const plan = planFor(contact, actions.now().customers, customerId)
  if (plan.kind === 'new') return { customerId: (await actions.addCustomer(plan.customer)).id, contact, changes: [], ...(plan.like === undefined ? {} : { like: plan.like }) }
  if (plan.changes.length > 0) await actions.updateCustomer(plan.customer.id, patchOf(plan.changes))
  return { customerId: plan.customer.id, contact, on: plan.on, changes: plan.changes }
}

/** Taken back: somebody new is gone, and somebody who was there is as they were. */
export async function undoContact(actions: AppActions, { customerId, on, changes }: KeptContact): Promise<void> {
  const customer = actions.now().customers.find(({ id }) => id === customerId)
  if (customer === undefined) return
  if (on === undefined) return actions.removeCustomer(customerId, true)
  const back = stillAs(customer, changes)
  if (back.length > 0) await actions.updateCustomer(customerId, patchOf(back, true) as CustomerPatch)
}
