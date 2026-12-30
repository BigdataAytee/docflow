/**
 * WHAT A PICTURE WAS READ TO ASK FOR, held beside the record until a person
 * agrees to it (owner, 27 Dec 2026: "Nothing is saved without my confirmation").
 *
 * Pure: a page's details go in, what to show or write comes out.
 */
import type { Customer } from '../../data/repositories'
import type { SeenOnPicture } from '../../data/pictureReader'
import type { FoundOnPage, PageDetails, RequestLine, RequestPage, RequestPatch, RequestRecord } from '../../domain/requests/types'
import { withPage } from './ingest'
import { called, isCalled } from '../../domain/requests/title'
import { isOrder, orderTitle } from '../../domain/requests/order'
import { dateFrom, withItsWord } from './rfq'

/** The reader's own words, as this app writes such things down. A quantity it did not have stays unknown. */
export function detailsFrom(seen: SeenOnPicture): PageDetails {
  const deadline = seen.deadline === undefined ? {} : dateFrom(seen.deadline)
  const found: FoundOnPage = {
    ...(seen.buyer === undefined ? {} : { buyerName: seen.buyer }),
    ...(seen.reference === undefined ? {} : { buyerReference: seen.reference }),
    ...(deadline.day === undefined ? {} : { deadlineAt: deadline.day }),
    // Shown as it is written, because nobody here knows which half is the month.
    ...(seen.deadline !== undefined && deadline.day === undefined ? { deadlineSaid: seen.deadline } : {}),
    ...(seen.deliveryLocation === undefined ? {} : { deliveryLocation: seen.deliveryLocation }),
    lineItems: seen.lines.map(({ quantity, unitPrice: _each, amount: _all, ...line }) => ({ ...line, quantityMilli: Math.round((quantity ?? 0) * 1000) })),
  }
  return Object.keys(found).length === 1 && found.lineItems.length === 0 ? { state: 'none' } : { state: 'offered', found }
}

/** Its prices, sums and address as rows, which is how `orderMoney.ts` and `orderAddress.ts` read any order. Empty where it had none. */
export function moneyFrom(seen: SeenOnPicture): string {
  const rows = seen.lines.flatMap(({ itemNumber, description, quantity, unit, unitPrice, amount }) =>
    unitPrice === undefined || quantity === undefined ? [] : [[itemNumber, description, quantity, unit, unitPrice, amount ?? unitPrice].filter((each) => each !== undefined).join(' ')],
  )
  return [...rows, ...(seen.sums ?? []), ...(seen.address === undefined ? [] : [`Bill to: ${seen.address}`])].join('\n')
}

const offers = (page: RequestPage): readonly FoundOnPage[] => (page.details?.state === 'offered' ? [page.details.found] : [])

/** Every page's together, the first to say a thing being the one believed. Null when there is nothing to agree to. */
export function offeredOn(request: RequestRecord): FoundOnPage | null {
  const all = request.pages.flatMap(offers)
  if (all.length === 0) return null
  const empty: RequestRecord = { id: '', companyId: '', number: '', receivedAt: '', changedAt: '', lineItems: [], pages: [] }
  const whole = all.reduce<RequestRecord>((held, found) => ({ ...held, ...withPage(held, [], { ...found, uncertain: [] }, []) }) as RequestRecord, empty)
  const said = whole.deadlineAt === undefined ? all.find((found) => found.deadlineSaid !== undefined)?.deadlineSaid : undefined
  return {
    ...(whole.buyerName === undefined ? {} : { buyerName: whole.buyerName }),
    ...(whole.buyerReference === undefined ? {} : { buyerReference: whole.buyerReference }),
    ...(whole.deadlineAt === undefined ? {} : { deadlineAt: whole.deadlineAt }),
    ...(said === undefined ? {} : { deadlineSaid: said }),
    ...(whole.deliveryLocation === undefined ? {} : { deliveryLocation: whole.deliveryLocation }),
    lineItems: whole.lineItems,
  }
}

/** Reasons that trying again now would not change. */
export const LASTING: readonly string[] = ['no_account', 'switched_off', 'off']
/** Whether the picture may still say who it is from. */
export const maySay = (details: PageDetails): boolean =>
  details.state === 'waiting' || details.state === 'offered' || (details.state === 'unread' && !LASTING.includes(details.why))

const settled = (pages: readonly RequestPage[]): readonly RequestPage[] =>
  pages.map((page) => (page.details?.state === 'offered' ? { ...page, details: { state: 'settled' } } : page))

/** Agreed to: into whatever is still blank, never over what a person put there. `seen` is false where it was not in front of them. */
export function agreed(request: RequestRecord, customers: readonly Customer[], seen = true): RequestPatch {
  const found = offeredOn(request)
  if (found === null) return {}
  const patch = withPage(request, [], { ...found, uncertain: [] }, customers)
  const pages = settled(request.pages)
  // Its number was among what they were shown and said yes to. One they were not shown is still asked about.
  return patch.buyerReference === undefined || !seen ? { ...patch, pages } : { ...patch, ...called({ ...request, pages }, isOrder(request) ? orderTitle(request) : withItsWord(patch.buyerReference, wordsOn(request))) }
}

/** What is wanted: as it is on the request, or as it was read off the picture and not yet said yes to. */
export const itemsOf = (request: RequestRecord): readonly RequestLine[] => (request.lineItems.length > 0 ? request.lineItems : (offeredOn(request)?.lineItems ?? []))

/** What is written on it, as far as it can be relied on. */
const wordsOn = (request: RequestRecord): string => request.pages.map(({ typed, text }) => typed ?? text).join('\n')

/**
 * WHAT TO ASK SOMEBODY ABOUT ITS NAME, or null when there is nothing to ask:
 * the number found on it, or that none was. Not before it has been read, and
 * not over one that is quoted already and has none.
 */
export function toCall(request: RequestRecord): { readonly found?: string } | null {
  // An order goes by the number on it, which can be put right, and is not asked about.
  if (isOrder(request) || isCalled(request) || request.pages.length === 0) return null
  const reference = request.buyerReference?.trim() || offeredOn(request)?.buyerReference
  if (reference !== undefined) return { found: withItsWord(reference, wordsOn(request)) }
  const waiting = request.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting')
  return waiting || request.quotationId !== undefined ? null : {}
}

/** Not wanted. The picture and its words are as they were. */
export const declined = (request: RequestRecord): RequestPatch => ({ pages: settled(request.pages) })

/** The same as lines of words, for the assistant. */
export function inWords(seen: SeenOnPicture): string {
  const row = (label: string, value: string | undefined): string[] => (value === undefined ? [] : [`${label}: ${value}`])
  return [
    ...row('Buyer', seen.buyer),
    ...row('Reference', seen.reference),
    ...row('Deadline, as written', seen.deadline),
    ...row('Deliver to', seen.deliveryLocation),
    ...seen.lines.map((line, index) =>
      [`${index + 1}. ${line.itemNumber ?? ''}`.trim(), line.description, line.quantity === undefined ? 'quantity not given' : `${line.quantity} ${line.unit ?? ''}`.trim()].join(' | '),
    ),
    ...[moneyFrom(seen)].filter((money) => money !== ''),
  ].join('\n')
}
