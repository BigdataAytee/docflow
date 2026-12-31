/**
 * WHAT IS WORKED OUT FROM THE WORDS ON A PAGE (the owner's decision, 22 Dec 2026).
 *
 * The whole interaction is: add picture → done. There is no form and no
 * confirmation step. The record exists before a word of it has been read
 * (`app/intake`); when the words come, the details are taken from them, the
 * customer is matched, and what cannot be worked out is left BLANK rather
 * than demanded. Rule #1 at full strength.
 *
 * This file is pure: what is known goes in, what should be written comes out.
 *
 * TWO QUESTIONS ARE ALLOWED, each one tap: which enquiry a repeated reference
 * belongs to, and who sent it, when nothing in the image says.
 */

import { inTheBook } from '../../domain/customers/former'
import type { Customer } from '../../data/repositories'
import type { PageReading, PageWord, RequestLine, RequestPage, RequestPatch, RequestRecord } from '../../domain/requests/types'
import type { SeenWord } from '../capture/port'
import type { RfqReading } from './rfq'
import { notCalled } from '../../domain/requests/title'

/** What reading a page gave. Words, or why there are none. */
export interface ReadPage {
  readonly text: string
  readonly unsure?: boolean
  readonly words?: readonly PageWord[]
  readonly reading?: PageReading
}

/**
 * The reader's words, paired with where each one is in the text.
 *
 * Both come in reading order, so each word is looked for from where the last
 * one ended: the third `6` on a page is the third box, not the first.
 */
export function placeWords(text: string, seen: readonly SeenWord[]): PageWord[] {
  const round = (value: number): number => Math.round(value * 10_000) / 10_000
  const placed: PageWord[] = []
  let from = 0
  for (const word of seen) {
    const start = word.t === '' ? -1 : text.indexOf(word.t, from)
    if (start === -1) continue
    from = start + word.t.length
    placed.push([start, from, round(word.x), round(word.y), round(word.w), round(word.h)])
  }
  return placed
}

/** A name the app could offer, with where it came from. */
export interface NameOption {
  readonly name: string
  /** An existing contact, or a line lifted off the image. */
  readonly customerId?: string
}

/*
 * Lines that could be a company, from the words on the picture.
 *
 * Deliberately crude, and that is the right trade here: these are TAP
 * TARGETS, not an answer. A wrong suggestion costs one glance; a missing one
 * costs a person nothing, because the question also offers every contact they
 * already have. So the rule is simply "a line that reads like a name" —
 * letters, two to six words, no colon, not a label, not a part number.
 */
const LABELLED = /:/
const SHOUTY_LABEL =
  /^(from|to|subject|date|re|ref|reference|rfq|tender|quotation|quote|attn|attention|dear|regards|thanks|sent)\b/i

/** What a business calls itself. These lines go first. */
const BUSINESS =
  /\b(?:plc|ltd|limited|inc|llc|llp|gmbh|company|co|enterprises?|ventures|holdings|industries|group|& sons|mills|hardware|stores)\b/i
/** What the paper is, or where to: `Request for quotation`, `Deliver to Apapa`. */
const A_HEADING = /^(?:request for|deliver|purchase (?:order|requisition)|enquiry|inquiry|invitation|terms|item|description|qty|quantity)\b/i
/** Said to somebody, not somebody's name; and what a person does, not who they are. */
const NOT_A_NAME =
  /^(?:kindly|please|dear|thanks|thank|regards|best|for|to|we|this)\b|\b(?:manager|officer|department|director|assistant|urgently|address)\b|[!?;:]/i

export function likelyNames(text: string, customers: readonly Customer[]): NameOption[] {
  const seen = new Set<string>()
  const options: NameOption[] = []
  const businesses: NameOption[] = []
  const people: NameOption[] = []

  for (const raw of text.split('\n')) {
    // `Ada Obi <ada@…>` is Ada Obi. A line with bars or brackets left is a table's.
    const line = raw.replace(/<[^>]*>/g, '').trim().replace(/^[-•*\d.)\s]+/, '')
    // `350 A OUTPUT` is a measure, whatever is left once the number has gone.
    if (/^\s*\d+\s/.test(raw)) continue
    if (line === '' || /[[\]|{}<>\\]/.test(line) || LABELLED.test(line) || SHOUTY_LABEL.test(line)) continue
    const words = line.split(/\s+/)
    if (words.length < 2 || words.length > 6) continue
    // Mostly letters: a parts row is mostly digits and slashes.
    const letters = (line.match(/\p{L}/gu) ?? []).length
    if (letters < line.length * 0.6) continue
    const key = line.toLocaleLowerCase()
    const business = BUSINESS.test(line)
    if (NOT_A_NAME.test(line) || A_HEADING.test(line) || (!business && line.includes(','))) continue
    if (seen.has(key)) continue
    seen.add(key)
    ;(business ? businesses : people).push({ name: line })
  }
  options.push(...[...businesses, ...people].slice(0, 3))

  for (const customer of customers) {
    const key = customer.name.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    options.push({ name: customer.name, customerId: customer.id })
    if (options.length === 7) break
  }

  return options
}

/** The contact with exactly this name. What a person typed or tapped is never guessed past. */
export function customerNamed(
  name: string | undefined,
  customers: readonly Customer[],
): Customer | undefined {
  const wanted = name?.toLocaleLowerCase().trim() ?? ''
  if (wanted === '') return undefined
  return inTheBook(customers).find((customer) => customer.name.toLocaleLowerCase().trim() === wanted)
}

/** The contact this enquiry is from, when the words name one we already have. */
export function matchCustomer(
  name: string | undefined,
  customers: readonly Customer[],
): Customer | undefined {
  if (name === undefined) return undefined
  const wanted = name.toLocaleLowerCase().trim()
  if (wanted === '') return undefined
  return (
    customerNamed(name, customers) ??
    // A screenshot says "Okoro & Sons Ltd" where the contact says "Okoro &
    // Sons". One containing the other is the same business far more often
    // than it is two, and the worst case is a name shown that a tap corrects.
    inTheBook(customers).find((customer) => {
      const existing = customer.name.toLocaleLowerCase()
      return existing.length > 3 && (wanted.includes(existing) || existing.includes(wanted))
    })
  )
}

/** The same row of the same table, seen on two overlapping screenshots. */
const sameLine = (a: RequestLine, b: RequestLine): boolean => {
  const named = (line: RequestLine): string =>
    (line.itemNumber ?? line.description).trim().toLocaleLowerCase()
  return a.quantityMilli === b.quantityMilli && named(a) === named(b)
}

/**
 * ANOTHER PAGE OF AN ENQUIRY ALREADY HERE — the same reading, folded in.
 *
 * One function because every door leads to it: a page read for the first time,
 * one read again, and "add to REQ-0012" when a reference comes round again.
 * Two had drifted — one filled in a missing deadline, the other threw it away.
 *
 * Only BLANKS are filled. What is already on the record was either read first
 * or corrected by hand, and a second page never outranks a person.
 *
 * A row already on the record is not added twice: scrolling screenshots
 * overlap, and a doubled line becomes a doubled line on the quotation.
 */
export function withPage(
  request: RequestRecord,
  added: readonly RequestPage[],
  reading: RfqReading,
  customers: readonly Customer[],
): RequestPatch {
  const blank = (value: string | undefined): boolean => value === undefined || value === ''
  const named = request.customerId === undefined && blank(request.buyerName)
  const matched = named ? matchCustomer(reading.buyerName, customers) : undefined
  return {
    // One it did not have, nobody has said is right: it is asked about (`title.ts`).
    pages: blank(request.buyerReference) && reading.buyerReference !== undefined ? notCalled([...request.pages, ...added]) : [...request.pages, ...added],
    changedAt: added[0]?.addedAt ?? new Date().toISOString(),
    lineItems: [
      ...request.lineItems,
      ...reading.lineItems.filter((line) => !request.lineItems.some((held) => sameLine(held, line))),
    ],
    ...(named && reading.buyerName !== undefined ? { buyerName: reading.buyerName } : {}),
    ...(matched === undefined ? {} : { customerId: matched.id }),
    ...(blank(request.buyerReference) && reading.buyerReference !== undefined
      ? { buyerReference: reading.buyerReference }
      : {}),
    ...(blank(request.deadlineAt) && reading.deadlineAt !== undefined
      ? { deadlineAt: reading.deadlineAt }
      : {}),
    ...(blank(request.deliveryLocation) && reading.deliveryLocation !== undefined
      ? { deliveryLocation: reading.deliveryLocation }
      : {}),
  }
}

/**
 * WHAT A PERSON SAYS IS ON A PAGE, put in place of what they said before.
 *
 * Changing it changes what came of it: an item typed as 20 and corrected to 30
 * is one item. Anything corrected in its own box since is theirs, and stays.
 */
export function withTyped(
  request: RequestRecord,
  pageId: string,
  text: string,
  read: (words: string) => RfqReading,
  customers: readonly Customer[],
): RequestPatch | null {
  const page = request.pages.find((held) => held.id === pageId)
  if (page === undefined || (page.typed ?? '') === text) return null
  const before = read(page.typed ?? '')
  const same = (key: 'buyerName' | 'buyerReference' | 'deadlineAt' | 'deliveryLocation'): boolean =>
    before[key] !== undefined && request[key] === before[key]
  const cleared: RequestPatch = {
    ...(same('buyerName') ? { buyerName: '', customerId: undefined } : {}),
    ...(same('buyerReference') ? { buyerReference: '' } : {}),
    ...(same('deadlineAt') ? { deadlineAt: '' } : {}),
    ...(same('deliveryLocation') ? { deliveryLocation: '' } : {}),
    lineItems: request.lineItems.filter((line) => !before.lineItems.some((gone) => sameLine(gone, line))),
  }
  const { customerId, ...rest } = { ...request, ...cleared }
  const next = withPage({ ...rest, ...(customerId === undefined ? {} : { customerId }) }, [], read(text), customers)
  return {
    ...cleared,
    ...next,
    pages: (next.pages ?? request.pages).map((held) => (held.id === pageId ? { ...held, typed: text } : held)),
  }
}
