/**
 * THE BIN, AND THE RECORD OF WHAT WAS DONE (owner, 1 Jan 2027).
 *
 * Nothing vanishes silently. What may be deleted waits here 30 days and goes
 * back exactly as it was; what was issued is cancelled instead. With an account
 * the database keeps both and decides who may (0045); without one there is one
 * person, and this device keeps them.
 */
import type { MutationContext } from './types'

export const BIN_DAYS = 30
export type BinKind = 'documents' | 'customers' | 'items' | 'requests' | 'expenses' | 'payment_link'

export interface BinEntry {
  /** The record's own id. A payment link's is made of its provider. */
  readonly id: string
  readonly kind: BinKind
  /** Its number or name, as it was called. May be empty. */
  readonly name: string
  /** Which document, or `order` for a purchase order among the requests. */
  readonly sort?: string
  readonly deletedAt: string
  readonly by?: string
}

export interface ActivityEntry {
  readonly id: string
  readonly at: string
  readonly action: 'deleted' | 'cancelled' | 'restored' | 'emptied' | 'role'
  readonly kind: BinKind | 'payments' | 'bin' | 'users'
  readonly sort?: string
  readonly recordId?: string
  readonly name: string
  readonly reason?: string
  readonly by?: string
}

export interface BinRepository {
  /** Newest first. What has been there 30 days is let go of on the way. */
  list(companyId: string): Promise<BinEntry[]>
  /** Under its own id and number. Back already is done already. */
  restore(companyId: string, id: string, ctx: MutationContext): Promise<void>
  /** All of it, for good. */
  empty(companyId: string, ctx: MutationContext): Promise<void>
  /** Newest first. Nothing anywhere changes or removes one. */
  activity(companyId: string): Promise<ActivityEntry[]>
}

export type Role = 'owner' | 'staff'
export interface Person {
  readonly id: string
  readonly name: string
  readonly email?: string
  readonly role: Role
  readonly isMe: boolean
}

/** Who is in the business. Only with an account. */
export interface PeopleRepository {
  list(companyId: string): Promise<Person[]>
  /** Asked in, and not here yet. The owner's to see. */
  asked(companyId: string): Promise<string[]>
  setRole(id: string, role: Role, ctx: MutationContext): Promise<void>
  ask(email: string, isWanted: boolean, ctx: MutationContext): Promise<void>
}

/** In the Bin longer than anything stays there. */
export const isOver = (deletedAt: string, now: number = Date.now()): boolean => now - Date.parse(deletedAt) > BIN_DAYS * 86_400_000

interface Held {
  readonly [column: string]: unknown
}
/** What a deleted row is called, and which sort it is. Null for what nobody made anything of. */
export function calledInBin(kind: BinKind, row: Held, customerName: (id: string) => string | undefined): { readonly name: string; readonly sort?: string } | null {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '')
  const many = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
  switch (kind) {
    case 'documents': {
      if (text(row['customerId']) === '' && many(row['lineItems']).length === 0) return null
      return { name: text(row['referenceOverride']) || (customerName(text(row['customerId'])) ?? ''), sort: text(row['type']) }
    }
    case 'requests': {
      const pages = many(row['pages']) as readonly { readonly order?: unknown }[]
      // Its pages were put with another request first: one of two, so nothing went.
      return pages.length === 0 ? null : { name: text(row['number']), sort: pages.some((page) => page.order !== undefined) ? 'order' : 'request' }
    }
    case 'expenses':
      return { name: text(row['description']) }
    case 'payment_link':
      return { name: text(row['provider']) }
    default:
      return { name: text(row['name']) }
  }
}

/** The links that were there and are not now. One written over is not one taken away. */
export const linksGone = <T extends { readonly provider: string }>(before: readonly T[] | undefined, after: readonly T[] | undefined): readonly T[] =>
  (before ?? []).filter(({ provider }) => !(after ?? []).some((each) => each.provider === provider))
export const linkId = (provider: string): string => `link:${provider}`
