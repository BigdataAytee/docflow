/**
 * A CUSTOMER IS IN THE BOOK ONCE (owner, 30 Dec 2026). Typed in by hand, the
 * same name is the same customer unless a different number or email says not;
 * and so is the same number or email under nearly the same name. What was blank
 * for them is filled in, and nothing of theirs is written over.
 */
import type { Customer } from '../data/repositories'
import { inTheBook } from '../domain/customers/former'
import { foldName, normaliseEmail, normalisePhone } from '../features/customers/import/dedupe'
import type { AppActions } from './store'

type Fresh = Omit<Customer, 'id' | 'companyId'>
const numbers = (phone = ''): string[] => phone.split(/[,;/]/).flatMap((each) => normalisePhone(each) ?? [])

export function inBook(fresh: Fresh, customers: readonly Customer[]): Customer | undefined {
  const [name, phones, email] = [foldName(fresh.name), numbers(fresh.phone), normaliseEmail(fresh.email)]
  return inTheBook(customers).find((each) => {
    const [theirs, theirPhones, theirEmail] = [foldName(each.name), numbers(each.phone), normaliseEmail(each.email)]
    const shares = phones.some((one) => theirPhones.includes(one)) || (email !== null && email === theirEmail)
    if (theirs === name) return shares || !((phones.length > 0 && theirPhones.length > 0) || (email !== null && theirEmail !== null))
    return shares && name.length > 3 && theirs.length > 3 && (theirs.includes(name) || name.includes(theirs))
  })
}

export async function addOnce(actions: AppActions, fresh: Fresh): Promise<Customer> {
  const held = inBook(fresh, actions.now().customers)
  if (held === undefined) return actions.addCustomer(fresh)
  const blanks = Object.fromEntries((['phone', 'email', 'address'] as const).filter((field) => (held[field] ?? '').trim() === '' && (fresh[field] ?? '').trim() !== '').map((field) => [field, fresh[field]]))
  if (Object.keys(blanks).length > 0) await actions.updateCustomer(held.id, blanks)
  return held
}
