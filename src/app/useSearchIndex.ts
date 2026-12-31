/**
 * The search index, built once for everything that searches (§G, §D.3, §L10).
 *
 * Home built this inline, and the command palette needs the same index over
 * the same records. Two copies would have been two answers to "does typing
 * 'delivery note' find this waybill" — §D.3's rule, and the sort of rule that
 * is only ever half-applied when it is written twice.
 *
 * §L10: built once, searched many times. The memo keys are the records and
 * the profile, so a region change rebuilds it and a keystroke does not.
 */

import { inTheBook } from '../domain/customers/former'
import { useMemo } from 'react'

import { useCompany } from './context'
import type { LocaleProfile } from '../domain/locale/profile'
import { type AppData, useAppData } from './store'
import { type DeliveryState, ordersOf } from '../domain/deliveries/ledger'
import { shownTotalOf } from './derive'
import { together } from '../domain/requests/order'
import { requestEntries } from '../features/requests'
import { buildIndex, type IndexEntry } from '../features/search'
import { shownReference } from '../features/documents/draftReference'
import { deviceId } from './device'

/**
 * `customerName` is optional on the index entry and `exactOptionalPropertyTypes`
 * means absent and undefined are different things — so the key is spread in
 * only when there is a name.
 */
function customerNameOf(
  names: ReadonlyMap<string, string>,
  customerId: string | undefined,
): { customerName?: string } {
  if (customerId === undefined) return {}
  const name = names.get(customerId)
  return name === undefined ? {} : { customerName: name }
}

type Indexed = Pick<AppData, 'company' | 'customers' | 'documents' | 'items' | 'requests' | 'orders'>

/** Everything that can be found, for whoever is not a component and wants to look. */
export const searchIndexOf = (
  { company, customers, documents, items, requests, orders }: Indexed,
  names: ReadonlyMap<string, string>,
  profile: LocaleProfile,
): IndexEntry[] => {
  const gone = new Map(ordersOf(documents).map(({ order, state }) => [order.id, state]))
  return [

  /*
   * THE ENQUIRIES ARE IN HOME'S SEARCH TOO.
   *
   * The list has its own box, but a trader holding a part number does not
   * know which screen to be standing on — and the whole point of indexing
   * the OCR is that the number is findable from wherever they are.
   */
  ...requestEntries(together({ requests, orders }), (id) => (id === undefined ? undefined : names.get(id))),
  ...buildIndex(profile, {
    documents: documents.map((document) => ({
      id: document.id,
      type: document.type,
      /*
       * A draft is findable by the number the owner sees (§M).
       *
       * Which was `INV-…` — a string nobody would ever type into a
       * search box. Now it is the number the list, the customer's
       * history and the builder all show, so searching for what is on
       * screen finds the document that is on screen.
       */
      reference: shownReference(
        { documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() },
        document,
      ).text,
      frozenLabels: document.frozenLabels,
      ...customerNameOf(names, document.customerId),
      // A delivery document carries no money, so it is not findable by one.
      // A draft is found by what its lines come to, as its row shows it.
      ...(() => {
        const total = shownTotalOf(document)
        return total === null ? {} : { total }
      })(),
      lineDescriptions: document.lineItems.map((line) => line.description),
      ...(gone.has(document.id) ? { delivery: gone.get(document.id) as DeliveryState } : {}),
    })),
    customers: inTheBook(customers).map((customer) => ({
      id: customer.id,
      name: customer.name,
      ...(customer.phone === undefined ? {} : { phone: customer.phone }),
      ...(customer.address === undefined ? {} : { address: customer.address }),
    })),
    items: items.map((item) => ({ id: item.id, name: item.name })),
  }),
  ]
}

export function useSearchIndex(names: ReadonlyMap<string, string>): IndexEntry[] {
  const { profile } = useCompany()
  const { company, customers, documents, items, requests, orders } = useAppData()
  return useMemo(
    () => searchIndexOf({ company, customers, documents, items, requests, orders }, names, profile),
    [profile, documents, customers, items, requests, orders, company, names],
  )
}
