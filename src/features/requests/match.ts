/**
 * FINDING WHAT SOMEBODY REMEMBERS, in every word on every picture.
 *
 * What is searched is the COMPLETE text of each page, as the reader returned
 * it. The extracted fields are searched as well, because one box covers
 * everything, but nothing depends on extraction having noticed anything.
 *
 * CODES ARE WHY THIS IS NOT THE GENERAL MATCHER. `43102-36601-71` is one
 * thing to a trader and three to a word index, and a reader may see a space
 * where the email has a dash. So punctuation is dropped from both sides, case
 * is dropped, and any run of characters inside is a match: `32A66`,
 * `32a66 10101` and `6610101` all find `32A66-10101`.
 *
 * WHERE it matched survives the folding, because the answer is not only
 * "this request" but "page four, here".
 */

import type { PageWord, RequestPage, RequestRecord } from '../../domain/requests/types'

/** Text with case and punctuation gone, and the way back to the original. */
interface Folded {
  /** Letters and digits, words one space apart. */
  readonly flat: string
  readonly at: readonly number[]
  /** The same with no spaces at all: a phone number, however it was spaced. */
  readonly tight: string
  readonly tightAt: readonly number[]
}

export interface Range {
  readonly start: number
  readonly end: number
}

const KEEP = /[\p{L}\p{N}]/u

export function fold(text: string): Folded {
  const flat: string[] = []
  const at: number[] = []
  const tight: string[] = []
  const tightAt: number[] = []
  let index = 0
  for (const char of text) {
    if (/\s/.test(char)) {
      if (flat.length > 0 && flat[flat.length - 1] !== ' ') {
        flat.push(' ')
        at.push(index)
      }
    } else if (char < '\u0080') {
      // Plain letters, which is nearly all of them, without the long way round.
      const unit = char.toLowerCase()
      if (KEEP.test(unit)) {
        flat.push(unit)
        at.push(index)
        tight.push(unit)
        tightAt.push(index)
      }
    } else {
      // Accents too: `Benue` and `Bénue` are one place typed two ways.
      for (const part of char.normalize('NFKD').toLowerCase()) {
        if (!KEEP.test(part)) continue
        for (const unit of part.split('')) {
          flat.push(unit)
          at.push(index)
          tight.push(unit)
          tightAt.push(index)
        }
      }
    }
    index += char.length
  }
  return { flat: flat.join(''), at, tight: tight.join(''), tightAt }
}

/**
 * Folded once per page and kept as long as the page is. A page's text never
 * changes, so adding one request folds one page, not every page ever added.
 */
const kept = new WeakMap<RequestPage, Folded>()
export function foldedPage(page: RequestPage): Folded {
  const held = kept.get(page)
  if (held !== undefined) return held
  const made = fold(page.text)
  kept.set(page, made)
  return made
}

const keptAlso = { also: new WeakMap<RequestPage, Folded>(), typed: new WeakMap<RequestPage, Folded>() }
function foldedOther(page: RequestPage, which: 'also' | 'typed'): Folded {
  const held = keptAlso[which].get(page)
  if (held !== undefined) return held
  const made = fold(page[which] ?? '')
  keptAlso[which].set(page, made)
  return made
}

/** A record is replaced when it changes, so what was folded from it stands until then. */
const keptDetails = new WeakMap<RequestRecord, { name: string | undefined; details: { text: string; folded: Folded }[] }>()
function foldedDetails(request: RequestRecord, name: string | undefined): { text: string; folded: Folded }[] {
  const held = keptDetails.get(request)
  if (held !== undefined && held.name === name) return held.details
  const details = detailsOf(request, name).map((text) => ({ text, folded: fold(text) }))
  keptDetails.set(request, { name, details })
  return details
}

/** Everything a search looks through, made ready before the first letter is typed. */
export function readyToSearch(request: RequestRecord, customerName: string | undefined): void {
  for (const page of request.pages) {
    foldedPage(page)
    foldedOther(page, 'also')
    foldedOther(page, 'typed')
  }
  foldedDetails(request, customerName)
}

export interface Query {
  readonly phrase: string
  /** What to look for with every space gone, likeliest first. */
  readonly tight: readonly string[]
  readonly words: readonly string[]
}

/**
 * A phone number is one number however its country is written: `0803…` typed,
 * `+234 803…` in the signature, or the other way round.
 */
function numberForms(typed: string, tight: string): string[] {
  if (!/^\d{10,15}$/.test(tight)) return []
  if (tight.startsWith('0')) return [tight.replace(/^0+/, '')]
  return typed.trim().startsWith('+') ? [tight.slice(-9)] : []
}

export function queryOf(typed: string): Query | null {
  const phrase = fold(typed).flat.trim()
  if (phrase === '') return null
  const tight = phrase.replace(/ /g, '')
  return {
    phrase,
    /*
     * Reading across spaces is for codes, and for somebody who typed a space
     * themselves. For one ordinary word it would find `arty` in `car tyre`.
     */
    tight:
      (tight.length >= 4 && (/\d/.test(tight) || phrase.includes(' '))) ||
      // `48V` where the page has `48 V`: a size or a rating, short as it is.
      (tight.length === 3 && /\d/.test(tight) && /\p{L}/u.test(tight))
        ? [tight, ...numberForms(typed, tight)]
        : [],
    words: phrase.split(' '),
  }
}

function rangesIn(haystack: string, at: readonly number[], needle: string): Range[] {
  const found: Range[] = []
  if (needle === '') return found
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length)) {
    const start = at[i]
    const last = at[i + needle.length - 1]
    if (start !== undefined && last !== undefined) found.push({ start, end: last + 1 })
  }
  return found
}

/** Everywhere the whole of what was typed appears. */
function phraseRanges(text: Folded, query: Query): Range[] {
  const plain = rangesIn(text.flat, text.at, query.phrase)
  if (plain.length > 0) return plain
  for (const tight of query.tight) {
    const found = rangesIn(text.tight, text.tightAt, tight)
    if (found.length > 0) return found
  }
  return []
}

/** What to light up on a page: the phrase, or failing that each word of it. */
export function highlights(page: RequestPage, typed: string): Range[] {
  const query = queryOf(typed)
  if (query === null) return []
  const text = foldedPage(page)
  const whole = phraseRanges(text, query)
  if (whole.length > 0) return whole
  return query.words
    .flatMap((word) => rangesIn(text.flat, text.at, word))
    .sort((a, b) => a.start - b.start)
}

/** The reader's own words on the picture that a highlight touches. */
export const wordsUnder = (
  words: readonly PageWord[] | undefined,
  ranges: readonly Range[],
): PageWord[] =>
  (words ?? []).filter(([start, end]) =>
    ranges.some((range) => start < range.end && end > range.start),
  )

export interface Excerpt {
  readonly before: string
  readonly match: string
  readonly after: string
}

/** Why a request is in the results. */
export interface Hit {
  /** Which page, counting from 0. Absent when only the details matched. */
  readonly page?: number
  readonly excerpt: Excerpt
}

/** The match with a little of what is around it, on one line. */
export function excerptOf(text: string, { start, end }: Range): Excerpt {
  const line = (part: string): string => part.replace(/\s+/g, ' ')
  const from = Math.max(0, start - 18)
  const to = Math.min(text.length, end + 40)
  return {
    before: (from > 0 ? '…' : '') + line(text.slice(from, start)).trimStart(),
    match: line(text.slice(start, end)),
    after: line(text.slice(end, to)).trimEnd() + (to < text.length ? '…' : ''),
  }
}

/** Everything on the record that is not a page: read, typed, or corrected. */
export function detailsOf(request: RequestRecord, customerName: string | undefined): string[] {
  return [
    request.number,
    customerName,
    request.buyerName,
    request.buyerReference,
    request.deliveryLocation,
    request.deadlineAt,
    request.receivedAt,
    // A file is asked for by its name, all the more when nothing in it could be read.
    ...new Set(request.pages.map((page) => page.file?.name)),
    // Read off a picture and not agreed to yet: found all the same.
    ...request.pages.flatMap(({ details }) =>
      details?.state !== 'offered'
        ? []
        : [details.found.buyerName, details.found.buyerReference, details.found.deliveryLocation, ...details.found.lineItems.flatMap((line) => [line.itemNumber, line.description])],
    ),
    ...request.lineItems.flatMap((line) => [line.itemNumber, line.description, line.unit]),
  ].filter((value): value is string => value !== undefined && value !== '')
}

/**
 * Whether this request holds what was typed, and where.
 *
 * A PAGE BEFORE A DETAIL, even when both match: the detail was read off the
 * page, and the page is where somebody wants to be taken. Failing the whole
 * phrase, every word has to be somewhere on the request — `okoro hose` is a
 * customer on page one and a part on page three — and the page named is the
 * one holding most of them.
 */
export function matchRequest(
  request: RequestRecord,
  typed: string,
  customerName?: string,
): Hit | null {
  const query = queryOf(typed)
  if (query === null) return null

  // What a person typed about a page, before what the reader made of it.
  for (const [index, page] of request.pages.entries()) {
    if (page.typed === undefined) continue
    const range = phraseRanges(foldedOther(page, 'typed'), query)[0]
    if (range !== undefined) return { page: index, excerpt: excerptOf(page.typed, range) }
  }
  for (const [index, page] of request.pages.entries()) {
    const range = phraseRanges(foldedPage(page), query)[0]
    if (range !== undefined) return { page: index, excerpt: excerptOf(page.text, range) }
  }
  // The second look at a doubtful page: found there is found on that page.
  for (const [index, page] of request.pages.entries()) {
    if (page.also === undefined) continue
    const range = phraseRanges(foldedOther(page, 'also'), query)[0]
    if (range !== undefined) return { page: index, excerpt: excerptOf(page.also, range) }
  }
  const details = foldedDetails(request, customerName)
  for (const { text, folded } of details) {
    const range = phraseRanges(folded, query)[0]
    if (range !== undefined) return { excerpt: excerptOf(text, range) }
  }

  if (query.words.length < 2) return null
  const holds = (text: Folded, word: string): boolean => text.flat.includes(word)
  const everywhere = [...request.pages.map(foldedPage), ...request.pages.flatMap((page) => [foldedOther(page, 'also'), foldedOther(page, 'typed')]), ...details.map((detail) => detail.folded)]
  if (!query.words.every((word) => everywhere.some((text) => holds(text, word)))) return null

  let best = -1
  let most = 0
  for (const [index, page] of request.pages.entries()) {
    const count = query.words.filter((word) => holds(foldedPage(page), word)).length
    if (count > most) {
      best = index
      most = count
    }
  }
  const page = request.pages[best]
  const range = page === undefined ? undefined : highlights(page, typed)[0]
  if (page !== undefined && range !== undefined) {
    return { page: best, excerpt: excerptOf(page.text, range) }
  }
  return { excerpt: { before: '', match: details[0]?.text ?? request.number, after: '' } }
}
