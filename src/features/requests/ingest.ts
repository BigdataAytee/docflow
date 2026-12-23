/**
 * WHAT HAPPENS THE MOMENT A PICTURE LANDS (the owner's decision, 22 Dec 2026).
 *
 * The whole interaction is: add picture → done. There is no form, no wizard
 * and no confirmation step, so everything a form would have asked is decided
 * here instead: the words are read off the image, the fields are extracted,
 * the duplicates are checked, the customer is matched, and what cannot be
 * worked out is left BLANK rather than demanded. Rule #1 at full strength.
 *
 * This file is pure. It takes what is already known — the picture, the words
 * the phone read off it, the requests and customers that exist — and returns
 * what should happen. The screen does it; the store writes it; neither
 * decides it. That is what makes "no form" testable rather than a promise:
 * every branch that could have become a question is visible in one place.
 *
 * ONE QUESTION IS ALLOWED, and only one: when nothing in the image names who
 * sent it. A request with no customer cannot be quoted to anybody, so that is
 * the single case where the app genuinely cannot proceed — and even then it
 * is one tap from a short list, never a field.
 */

import type { Customer } from '../../data/repositories'
import type { PageReading, PageWord, RequestLine, RequestPage, RequestPatch, RequestRecord } from '../../domain/requests/types'
import { duplicateVerdict } from '../../domain/requests/duplicates'
import type { SeenWord } from '../capture/port'
import type { LocaleProfile } from '../../domain/locale/profile'
import { readRfq, type RfqReading } from './rfq'

/** One page of what arrived: its picture if it has one, and what was read. */
export interface LandedPage {
  readonly dataUrl?: string | undefined
  readonly text: string
  readonly also?: string
  readonly words?: readonly PageWord[]
  readonly reading?: PageReading
}

/** What arrived, read. `text` is every page's, for the fields taken from it. */
export interface Landed extends LandedPage {
  /** Absent for a single picture or pasted words, which are their own page. */
  readonly pages?: readonly LandedPage[]
  readonly file?: { readonly name: string; readonly type: string; readonly dataUrl: string }
}

export interface IngestInput {
  readonly landed: Landed
  readonly requests: readonly RequestRecord[]
  readonly customers: readonly Customer[]
  readonly profile?: LocaleProfile
  readonly fingerprint?: string | undefined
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

export type IngestPlan =
  /** Refused: this exact picture is already a page of that request. */
  | { readonly kind: 'same_image'; readonly request: RequestRecord }
  /** Asked: the same buyer reference is already on that request. */
  | {
      readonly kind: 'same_reference'
      readonly request: RequestRecord
      readonly reading: RfqReading
    }
  /** Nothing in the way: make the record. */
  | {
      readonly kind: 'create'
      readonly reading: RfqReading
      readonly customerId?: string
      /** Empty unless nobody could be named — then the one question's answers. */
      readonly askWho: readonly NameOption[]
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
    if (NOT_A_NAME.test(line) || (!business && line.includes(','))) continue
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
  return customers.find((customer) => customer.name.toLocaleLowerCase().trim() === wanted)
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
    customers.find((customer) => {
      const existing = customer.name.toLocaleLowerCase()
      return existing.length > 3 && (wanted.includes(existing) || existing.includes(wanted))
    })
  )
}

/** Everything the app decides for itself, in one pass, before anything is written. */
export function planIngest(input: IngestInput): IngestPlan {
  const reading = readRfq(input.landed.text, input.profile)

  const verdict = duplicateVerdict(
    {
      ...(input.fingerprint === undefined ? {} : { fingerprint: input.fingerprint }),
      ...(reading.buyerReference === undefined
        ? {}
        : { buyerReference: reading.buyerReference }),
    },
    input.requests,
  )
  if (verdict.kind === 'same_image') return { kind: 'same_image', request: verdict.request }
  if (verdict.kind === 'same_reference') {
    return { kind: 'same_reference', request: verdict.request, reading }
  }

  const matched = matchCustomer(reading.buyerName, input.customers)
  if (matched !== undefined) {
    return { kind: 'create', reading, customerId: matched.id, askWho: [] }
  }

  // A name was read but matches nothing stored: that is NOT a question. The
  // name goes on the record as the buyer, and the quotation offers it as a
  // new contact later, when it is about to be printed on something.
  if (reading.buyerName !== undefined) return { kind: 'create', reading, askWho: [] }

  // Nothing named anybody. The one question.
  return { kind: 'create', reading, askWho: likelyNames(input.landed.text, input.customers) }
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
 * One function because two doors lead to it: "add another page" on the
 * request, and "add to REQ-0012" when a reference comes round again. They had
 * drifted — one filled in a missing deadline and the other threw it away.
 *
 * Only BLANKS are filled. What is already on the record was either read first
 * or corrected by hand, and a second page never outranks a person.
 *
 * A row already on the record is not added twice: scrolling screenshots
 * overlap, and a doubled line becomes a doubled line on the quotation.
 */
export function withPage(
  request: RequestRecord,
  added: RequestPage | readonly RequestPage[],
  reading: RfqReading,
  customers: readonly Customer[],
  /** The pages these take the place of, when they have been read again. */
  instead: readonly string[] = [],
): RequestPatch {
  const pages: readonly RequestPage[] = 'id' in added ? [added] : added
  const at = request.pages.findIndex((held) => instead.includes(held.id))
  const blank = (value: string | undefined): boolean => value === undefined || value === ''
  const named = request.customerId === undefined && blank(request.buyerName)
  const matched = named ? matchCustomer(reading.buyerName, customers) : undefined
  return {
    pages:
      at === -1
        ? [...request.pages, ...pages]
        : [
            ...request.pages.slice(0, at),
            ...pages,
            ...request.pages.slice(at).filter((held) => !instead.includes(held.id)),
          ],
    changedAt: instead.length > 0 ? new Date().toISOString() : (pages[0]?.addedAt ?? request.changedAt),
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
