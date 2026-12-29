/**
 * The enquiry inbox's entries in the app-wide search (§G, §L10).
 *
 * The matching is `match.ts`, and the inbox's own box uses the same function:
 * a part number findable on one screen and not on the other is a part number
 * somebody concludes was never sent.
 *
 * NOTHING HERE IS A SECOND COPY. The complete text of every page is what is
 * stored, in the phone's own database, and what this reads; an index saved
 * beside it could fall behind it and would then be a search that lies.
 */

import type { IndexEntry } from '../search'
import type { RequestRecord } from '../../domain/requests/types'
import { titleOf } from '../../domain/requests/title'
import { matchRequest } from './match'

export function requestEntries(
  requests: readonly RequestRecord[],
  nameOf: (customerId: string | undefined) => string | undefined = () => undefined,
): IndexEntry[] {
  return requests.map((request) => ({
    id: request.id,
    kind: 'request' as const,
    label: titleOf(request),
    terms: [request.number.toLowerCase(), titleOf(request).toLowerCase()],
    matches: (query) => matchRequest(request, query, nameOf(request.customerId)) !== null,
  }))
}
