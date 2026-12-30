/**
 * REQUESTS — what a customer asked for, before anybody answers it.
 *
 * Not in v6: this is the owner's addition, decided 22 Dec 2026, and it exists
 * because the enquiries that start a sale were arriving as screenshots of
 * somebody else's email and living in the phone's gallery. A gallery is not a
 * record — you cannot sort it by deadline, you cannot tell whether you already
 * quoted it, and the same forwarded RFQ lands in it twice with nothing to say
 * so.
 *
 * THE LINE THIS DOES NOT CROSS: a request is not a document type. It has no
 * PDF, it is never issued, never sent, never shared, and it does not enter the
 * document builder. §D's terminology tables are for documents a customer
 * receives; a request is the owner's own working note, and the one word for it
 * still resolves through `src/domain/locale` (Rule #4) because the app speaks
 * one language at a time.
 *
 * What it IS, though, is a first-class record: numbered, dated, deduplicated,
 * indexed and stored in the same offline store as everything else, so it
 * survives a reopen, a force-quit and a sync like every other row (Rule #2).
 *
 * THE DATES EARN THEIR PLACES. Four, each answering a question somebody asks
 * out loud: when did this come in, when does the customer need the answer by,
 * when did I last touch it, and when did I quote it. The fourth is DERIVED
 * from the quotation rather than stored (see `status.ts`), for the same
 * reason "paid" is derived: a stamp that outlives the thing it describes is a
 * lie the next person has to discover.
 */

import type { AskedPrice, FoundPrice } from './prices'

/** Quantities are milli-units, as everywhere else — 2.5 bags is 2_500. */
export interface RequestLine {
  /** Every word the buyer wrote. */
  readonly description: string
  /** What it is called, in a few of those words, when whoever read it said. */
  readonly name?: string
  /** 0 when nobody knows how many. */
  readonly quantityMilli: number
  /**
   * The buyer's own part number — `32A66-10101`, the string a trader searches
   * by. Theirs, not ours: it is carried, never generated, and it is the single
   * most useful thing in the whole record for finding an enquiry again.
   */
  readonly itemNumber?: string
  readonly unit?: string
  /** What it was found for elsewhere, and what is asked for one (`prices.ts`). */
  readonly prices?: readonly FoundPrice[]
  readonly asked?: AskedPrice
}

/**
 * One screenshot, and what was read off it.
 *
 * An enquiry spans screens — a long email, a table that scrolls — so a request
 * holds several of these and more can be added at any time.
 *
 * `fingerprint` is a hash of the image bytes and is what makes "you already
 * have this screenshot" possible. It is OPTIONAL, and that is deliberate: a
 * page whose bytes could not be hashed is stored with none, and a page with no
 * fingerprint is never claimed to be a duplicate. Refusing a legitimate page
 * because of a hash that could not be computed would be the worse failure.
 *
 * `text` is the on-device OCR of this page, kept verbatim (§N: "the original
 * text is preserved"). It is what the search index is built over, and it is
 * data, never instructions.
 */
/**
 * Why a page has no words, when it has none.
 *
 * - `waiting`: just added, and its turn to be read has not come or is not
 *   over. On the RECORD, so an app closed half-way takes it up again.
 * - `failed`: the reader did not run, or stopped. Trying again may work.
 * - `blank`: it ran, and there was nothing written there.
 * - `poor`: it ran, and what came back is mostly wrong, which is what it makes
 *   of writing by hand. Kept and searched, and nothing is filled in from it.
 * - `unreadable`: a kind of file nothing here can take words from.
 * - `locked`: it wants a password.
 */
export type PageReading = 'waiting' | 'failed' | 'blank' | 'poor' | 'unreadable' | 'locked'

/** What one page asks for, as it was read. Whatever it did not say is absent, and a quantity it did not give is 0. */
export interface FoundOnPage {
  readonly buyerName?: string
  readonly buyerReference?: string
  readonly deadlineAt?: string
  /** A date that could be read two ways, as the page writes it. */
  readonly deadlineSaid?: string
  readonly deliveryLocation?: string
  readonly lineItems: readonly RequestLine[]
}

/**
 * How the details of a picture stand. On the RECORD, so an app closed half-way
 * takes them up again, and nothing offered is lost before somebody has seen it.
 *
 * - `waiting`: being read. `unread`: nobody could, and why.
 * - `none`: read, and nothing is asked for on it.
 * - `offered`: read, and not agreed to by anybody yet. NOT part of the record.
 * - `settled`: agreed to or turned down.
 */
export type PageDetails =
  | { readonly state: 'waiting' | 'none' | 'settled' }
  | { readonly state: 'unread'; readonly why: string }
  | { readonly state: 'offered'; readonly found: FoundOnPage }

/** The file a page came from, when that was not simply a picture. */
export interface PageFile {
  readonly name: string
  readonly type: string
  /** The file itself, in the asset store. Every page of one PDF names the same. */
  readonly assetId?: string
  /** What is kept was packed small, and is unpacked before it is handed over (`files/small.ts`). */
  readonly packed?: true
}

export interface RequestPage {
  readonly id: string
  /** The image itself, in the asset store. Absent when words were pasted instead. */
  readonly assetId?: string
  readonly fingerprint?: string
  /**
   * A small picture of the top of the page, made once when it was added.
   *
   * ON THE ROW, unlike the image: some twenty kilobytes, so the gallery draws
   * from the list it already has instead of decoding every full screenshot
   * for a frame an inch wide. Derived — losing it costs speed, never a page.
   */
  readonly thumb?: string
  readonly text: string
  /** What a person says is on it, when the reader could not. Searched first. */
  readonly typed?: string
  /** The prices, the sums under them and the address, as they were read off its picture (`orderMoney.ts`). */
  readonly money?: string
  /** A second reading of a page the first was unsure of. Searched, never shown whole. */
  readonly also?: string
  /** The first look was doubtful and the second has not been taken yet. */
  readonly unsure?: boolean
  /** Absent on a page that was read. Ask `readingOf`, which knows older pages. */
  readonly reading?: PageReading
  /** Only on a picture: a page with its own words is read here, at once. */
  readonly details?: PageDetails
  readonly file?: PageFile
  /** Where each word is on the picture, so a search can point at it. */
  readonly words?: readonly PageWord[]
  /** Somebody has said what the REQUEST is called, or that it has no number (`title.ts`). */
  readonly called?: true
  /** It is a purchase order, `of` the request a person said it is for, or '' for none (`order.ts`), and `done` where they said there is nothing left to do. */
  readonly order?: { readonly of?: string; readonly done?: true }
  readonly addedAt: string
}

/**
 * One word the reader saw: where it is in `text` (start, end), then where it
 * is on the picture (x, y, width, height) as fractions of its size, so the
 * same numbers hold however large the picture is drawn. A tuple, because a
 * page holds hundreds and the names would outweigh the numbers.
 */
export type PageWord = readonly [number, number, number, number, number, number]

export interface RequestRecord {
  readonly id: string
  readonly companyId: string
  /** `REQ-0001`. Internal — never printed, never shared, never on a PDF. */
  readonly number: string
  /** Set once the buyer is matched to a contact; until then only the name. */
  readonly customerId?: string
  /** What the screenshot called them, before anybody matched it. */
  readonly buyerName?: string
  /** The buyer's own reference for this enquiry — `080743`, `P012717`. */
  readonly buyerReference?: string
  readonly deliveryLocation?: string
  /** When this arrived. */
  readonly receivedAt: string
  /** The RFQ's own closing date, when it states one. */
  readonly deadlineAt?: string
  /** Last change to anything on the record, pages included. */
  readonly changedAt: string
  /** The quotation made from this, if one was. Both halves name each other. */
  readonly quotationId?: string
  readonly lineItems: readonly RequestLine[]
  readonly pages: readonly RequestPage[]
  readonly version?: number
}

/**
 * What a correction may carry.
 *
 * `customerId` may be CLEARED, which `Partial` cannot say: correcting who
 * asked to somebody not in the book has to let go of the contact that was
 * matched, or the screen goes on showing the old name.
 */
export type RequestPatch = Omit<Partial<RequestRecord>, 'customerId'> & {
  readonly customerId?: string | undefined
}

/**
 * Two, and neither is a toggle (the spec's own rule).
 *
 * `quoted` is not a state anybody sets: it is what it means for a live
 * quotation to exist that names this request. Cancel that quotation and the
 * request is waiting again, because it is — the customer still has no answer.
 */
export type RequestStatus = 'not_quoted' | 'quoted'

/**
 * Whether this page was read.
 *
 * A page kept before this was written down, holding no words, was never read
 * as far as anybody can tell: that silence is what hid a reader that was off.
 */
export function readingOf(page: RequestPage): PageReading | 'read' {
  // Somebody has said what it says, and nobody reads it better than that.
  if ((page.typed ?? '') !== '' && page.reading !== 'waiting') return 'read'
  return page.reading ?? (page.text.trim() === '' ? 'failed' : 'read')
}

/** The words of a page that can be relied on: a poor reading's cannot. */
export const reliedOn = (page: RequestPage): string =>
  [page.typed ?? '', page.reading === 'poor' ? '' : page.text].filter((text) => text !== '').join('\n')

/** Everything in the asset store that goes when this page does. */
export const assetsOf = (page: RequestPage): readonly string[] =>
  [page.assetId, page.file?.assetId].filter((id): id is string => id !== undefined)

/** The fields a page can be built from before it has an id. */
export type NewRequestPage = Omit<RequestPage, 'id'>
