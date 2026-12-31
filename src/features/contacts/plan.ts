/**
 * WHO A CONTACT IS IN THE BOOK. Matched as an imported list is: the number,
 * then the email, then the very same name, and never by guessing. Somebody who
 * is there already is added to and never made twice (owner, 28 Dec 2026).
 */
import { inTheBook } from '../../domain/customers/former'
import type { Customer, CustomerPatch } from '../../data/repositories'
import { foldName, normaliseEmail, normalisePhone, type MatchField } from '../customers/import/dedupe'
import { matchCustomer } from '../requests/ingest'
import type { Contact } from './contact'

export type Kept = 'phone' | 'email' | 'address' | 'privateNote'
export interface Change {
  readonly field: Kept
  readonly now: string
  /** What was there before, when it was something else. */
  readonly was?: string
}
/** `asked` is somebody pointed at, not found by what is on it. */
export type Matched = MatchField | 'asked'
export type Plan =
  | {
      readonly kind: 'new'
      readonly customer: Omit<Customer, 'id' | 'companyId'>
      /** Somebody there with nearly the same name: said, never decided. */
      readonly like?: string
    }
  | { readonly kind: 'same'; readonly customer: Customer; readonly on: Matched; readonly changes: readonly Change[] }

const numbers = (phone: string | undefined): string[] => (phone ?? '').split(/[,;/]/).flatMap((each) => normalisePhone(each) ?? [])

export function heldAs(contact: Contact, all: readonly Customer[]): { readonly customer: Customer; readonly on: MatchField } | null {
  const customers = inTheBook(all)
  const mine = numbers(contact.phone)
  const email = normaliseEmail(contact.email)
  const names = [contact.company, contact.name].flatMap((each) => (each === undefined ? [] : [foldName(each)]))
  const isNamed = (customer: Customer): boolean => names.includes(foldName(customer.name))
  // An office's number is on more than one of its people: the one of the same name first.
  const first = (rows: readonly Customer[]): Customer | undefined => rows.find(isNamed) ?? rows[0]
  const [byPhone, byEmail, byName] = [
    first(customers.filter((each) => numbers(each.phone).some((number) => mine.includes(number)))),
    first(customers.filter((each) => email !== null && normaliseEmail(each.email) === email)),
    // The business before the person: a customer is who is billed.
    names.map((name) => customers.find((each) => foldName(each.name) === name)).find((each) => each !== undefined),
  ]
  if (byPhone !== undefined) return { customer: byPhone, on: 'phone' }
  if (byEmail !== undefined) return { customer: byEmail, on: 'email' }
  return byName === undefined ? null : { customer: byName, on: 'name' }
}

/** Who to ask for there, on the note nobody prints. */
const personOf = ({ name, company, role, phone, email }: Contact, recordName: string, more = false): string => {
  const who = [name, company].filter((each) => each !== undefined && foldName(each) !== foldName(recordName))
  return [...who, ...(role === undefined ? [] : [role]), ...(more ? [phone, email].filter((each) => each !== undefined) : [])].join(', ')
}

export function planFor(contact: Contact, customers: readonly Customer[], customerId?: string): Plan {
  const asked = customers.find(({ id }) => id === customerId)
  const held = asked === undefined ? heldAs(contact, customers) : { customer: asked, on: 'asked' as const }
  if (held === null) {
    // One with no name on it goes by its number, as on a phone, until it is given one.
    const name = contact.company ?? contact.name ?? contact.phone ?? contact.email ?? ''
    const person = personOf(contact, name)
    const { phone, email, address } = contact
    const like = matchCustomer(name, customers)?.name
    return {
      kind: 'new',
      ...(like === undefined ? {} : { like }),
      customer: {
        kind: contact.company === undefined ? 'person' : 'company',
        name,
        labels: [],
        ...(phone === undefined ? {} : { phone }),
        ...(email === undefined ? {} : { email }),
        ...(address === undefined ? {} : { address }),
        ...(person === '' ? {} : { privateNote: person }),
      },
    }
  }
  const { customer, on } = held
  const same = (field: 'phone' | 'email' | 'address', a: string, b: string): boolean =>
    field === 'phone' ? numbers(a).every((each) => numbers(b).includes(each)) : foldName(a) === foldName(b)
  const other: ('phone' | 'email')[] = []
  const changes = (['phone', 'email', 'address'] as const).flatMap((field): Change[] => {
    const [now, was] = [contact[field], (customer[field] ?? '').trim()]
    if (now === undefined || (was !== '' && same(field, now, was))) return []
    if (was === '') return [{ field, now }]
    // By the name alone this may be somebody else there: nothing of theirs is written over.
    if (on === 'name') {
      if (field !== 'address') other.push(field)
      return []
    }
    // A second number is another way to reach them, not instead of the first.
    return field === 'phone' ? [{ field, now: [was, ...now.split(/[,;/]/).map((each) => each.trim()).filter((each) => !same('phone', each, was))].join(', '), was }] : [{ field, now, was }]
  })
  const person = personOf(contact, customer.name, other.length > 0)
  const note = customer.privateNote?.trim() ?? ''
  return {
    kind: 'same',
    customer,
    on,
    changes: person === '' || foldName(note).includes(foldName(person)) ? changes : [...changes, { field: 'privateNote', now: note === '' ? person : `${note}\n${person}`, ...(note === '' ? {} : { was: note }) }],
  }
}

export const patchOf = (changes: readonly Change[], back = false): CustomerPatch => Object.fromEntries(changes.map(({ field, now, was }) => [field, back ? was : now]))
/** What has been written over since is not put back. */
export const stillAs = (customer: Customer, changes: readonly Change[]): readonly Change[] => changes.filter(({ field, now }) => customer[field] === now)
