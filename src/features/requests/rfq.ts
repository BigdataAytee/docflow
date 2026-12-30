/**
 * READING AN RFQ OFF A SCREENSHOT (§N, the owner's decision of 22 Dec 2026).
 *
 * The existing extractor reads the SENTENCE a trader speaks — "3 bags of
 * cement at ₦5,000 each". An enquiry is not that shape: it is somebody's
 * email, with labelled fields and a table, and the four things worth having
 * out of it are the buyer's reference, their deadline, where it goes, and the
 * lines with the buyer's own part numbers.
 *
 * So this is the same rules-parser idea pointed at a different shape, and it
 * keeps §N's four refusals exactly:
 *
 *  · MISSING FIELDS STAY BLANK. Every one of these returns undefined rather
 *    than a guess. There is no assumed deadline, no inferred buyer, no
 *    quantity of one. A blank field is a field somebody can fill in; a guessed
 *    one is a field they have to notice is wrong.
 *  · UNCERTAIN NEVER INVENTS. A numeric date that could be read two ways
 *    (03/04/2027) is reported as uncertain and left out, rather than resolved
 *    by picking the likelier reading — see `dateFrom`.
 *  · THE ORIGINAL TEXT IS PRESERVED, untouched, by the caller that stores it
 *    on the page.
 *  · OCR TEXT IS DATA, NEVER INSTRUCTIONS. Nothing here branches on words like
 *    "ignore" or "system"; text only ever lands in a typed field. There is no
 *    model in this path and therefore no prompt to poison.
 *
 * And no money. An RFQ sometimes carries a target price; it is not read, and
 * that is deliberate (Rule #3): the buyer's number must never arrive in the
 * seller's quotation as though the seller had agreed to it.
 */

import { parseIsoDay, toIsoDay } from '../../domain/dates/calendar'
import { searchTerms } from '../../domain/locale/profile'
import type { LocaleProfile } from '../../domain/locale/profile'
import { quantity } from '../../domain/documents/types'
import { cellsOf } from './files/sheet'
import type { RequestLine } from '../../domain/requests/types'

export interface RfqReading {
  readonly buyerName?: string
  readonly buyerReference?: string
  readonly deadlineAt?: string
  readonly deliveryLocation?: string
  readonly lineItems: readonly RequestLine[]
  /** Highlighted on the review screen, never silently resolved (§N). */
  readonly uncertain: readonly string[]
}

/**
 * `Label: value` on one line, for the labels an enquiry actually uses.
 *
 * A SEPARATOR OR A MARKER IS REQUIRED — a colon, a dash, or the "No."/"#" that
 * references carry. Matching a bare label in prose would read "From our stock
 * we can supply…" as a buyer called "our stock we can supply", which is §N's
 * "never invent" broken by a regex being generous.
 */
const labelled = (text: string, labels: readonly string[]): string | undefined => {
  for (const label of labels) {
    const pattern = new RegExp(
      `(?:^|\\n)\\s*${label}\\s*(?:(?:no|number|#)\\.?\\s*[:\\-–]?|[:\\-–])\\s*([^\\n]+)`,
      'i',
    )
    const found = pattern.exec(text)?.[1]?.trim()
    if (found !== undefined && found !== '') return found
  }
  return undefined
}

const MONTHS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
]

/**
 * A date, only where it can be read ONE way.
 *
 * ISO is unambiguous. "24 December 2026" and "December 24, 2026" are
 * unambiguous because the month is a word. `03/04/2027` is not, and §S says
 * the locales this ships to disagree about which half is the month — so it is
 * reported as uncertain and left blank rather than resolved by a guess that is
 * wrong for half the world. A day above twelve settles itself: `24/12/2026`
 * can only be a day and a month.
 */
export function dateFrom(value: string): { day?: string; uncertain?: string } {
  const trimmed = value.trim()

  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(trimmed)
  if (iso?.[1] !== undefined) {
    const day = `${iso[1]}-${iso[2]}-${iso[3]}`
    return parseIsoDay(day) === null ? { uncertain: trimmed } : { day }
  }

  const worded =
    /(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/.exec(trimmed) ??
    /([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(trimmed)
  if (worded !== null) {
    const dayFirst = /^\d/.test(worded[1] ?? '')
    const monthWord = (dayFirst ? worded[2] : worded[1])?.slice(0, 3).toLowerCase() ?? ''
    const dayNumber = Number(dayFirst ? worded[1] : worded[2])
    const month = MONTHS.indexOf(monthWord) + 1
    const year = Number(worded[3])
    if (month > 0 && dayNumber >= 1 && dayNumber <= 31) return { day: toIsoDay(year, month, dayNumber) }
  }

  const numeric = /(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/.exec(trimmed)
  if (numeric !== null) {
    const first = Number(numeric[1])
    const second = Number(numeric[2])
    const year = Number(numeric[3]?.length === 2 ? `20${numeric[3]}` : numeric[3])
    // Only when one half cannot be a month. Otherwise: uncertain, blank.
    if (first > 12 && second <= 12) return { day: toIsoDay(year, second, first) }
    if (second > 12 && first <= 12) return { day: toIsoDay(year, first, second) }
    return { uncertain: trimmed }
  }

  return {}
}

/**
 * The buyer's own reference.
 *
 * Their string, carried, never generated — and the second duplicate check
 * depends on reading it the same way every time, so the trailing words of a
 * sentence are cut off: "RFQ No: 080743 (urgent)" is reference `080743`.
 */
/*
 * THE LABELS AN ENQUIRY USES, in the locale's own words (Rule #4).
 *
 * The first version wrote "request for quotation" and "quote by" straight into
 * these lists, and the lint rule was right to refuse them: the word for that
 * document is "quotation" in Lagos, "quote" in Manchester and "estimate" in
 * parts of the trade, and a list that names one of them reads only one
 * region's emails. So the type's own terms come from the terminology table and
 * the universal ones — rfq, reference, tender — sit beside them.
 *
 * Matching INPUT rather than printing output does not exempt this: a hardcoded
 * word here would silently read fewer enquiries, which is the same bug as a
 * hardcoded word on a page, discovered later.
 */
const typeTerms = (profile?: LocaleProfile): readonly string[] =>
  profile === undefined ? [] : searchTerms(profile, 'quotation', null)

export function referenceFrom(text: string, profile?: LocaleProfile): string | undefined {
  const value = labelled(text, [
    'rfq',
    'pr',
    'purchase requisition',
    'purchase request',
    'requisition',
    'rfp',
    'reference',
    'ref',
    'enquiry',
    'inquiry',
    'tender',
    ...typeTerms(profile).map((term) => `request for ${term}`),
    ...typeTerms(profile).map((term) => `${term} request`),
  ])
  // The first token that looks like a reference: letters and digits, with the
  // separators references use. A following comment is not part of it.
  // One with no digit in it, or cut off at a dash by the edge of a table cell,
  // is a piece of something else: `REFERENCE NO: LI-` was a charger's model.
  const found = TOKEN.exec((value ?? '').replace(KIND_FIRST, ''))?.[0]
  if (found !== undefined && /\d/.test(found) && !/[-/_]$/.test(found)) return found
  // `RFQ 0007123 for motors`, in the middle of a line: only in capitals, and only what can hardly be a quantity.
  for (const [, said = ''] of text.matchAll(IN_PASSING)) if (/^0\d|\d{4}/.test(said) && !/[-/_]$/.test(said)) return said
  return undefined
}

const TOKEN = /^[A-Za-z0-9](?:[A-Za-z0-9/_-]|\.(?=\d))*/
const KIND_FIRST = /^(?:rfq|rfp|pr)\b[\s.]*(?:(?:no|number)\b\.?|#)?[\s:#–-]*(?=\S*\d)/i
const IN_PASSING = /\b(?:RFQ|RFP|PR)\b[\s.]*(?:(?:[Nn][Oo]|[Nn]umber|NUMBER)\b\.?|#)?[\s:#–|-]*([A-Z0-9](?:[A-Za-z0-9/_-]|\.(?=\d))*)/g

const KINDS = 'rfq|rfp|rfi|itt|itb|pr|request for \\w+|purchase requisition|purchase request|requisition'
/** The number as people say it: `RFQ 0007123`, where the page says it is one. */
export function withItsWord(reference: string, words: string): string {
  const number = reference.trim()
  if (new RegExp(`^(?:${KINDS})(?![a-z])`, 'i').test(number)) return number
  const plain = number.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
  const kind = new RegExp(`\\b(${KINDS})\\b[\\s.)]*(?:(?:no|number|num|ref|reference)\\b\\.?|#)?[\\s.:#|–-]*${plain}(?!\\w)`, 'i').exec(words)?.[1]?.toLowerCase()
  if (kind === undefined) return number
  const word = kind.startsWith('request') ? 'RFQ' : /^(purchase|requisition)/.test(kind) ? 'PR' : kind.toUpperCase()
  return `${word} ${number}`
}

/** The number on some words, as it would be called. */
export function numberIn(words: string, profile?: LocaleProfile): string | undefined {
  const reference = referenceFrom(words, profile)
  return reference === undefined ? undefined : withItsWord(reference, words)
}

export function deadlineFrom(
  text: string,
  profile?: LocaleProfile,
): { day?: string; uncertain?: string } {
  const value = labelled(text, [
    'submission deadline',
    'deadline',
    'closing date',
    'closes',
    'due date',
    'respond by',
    'reply by',
    'valid until',
    // "quote by", in whatever word this locale uses for that document.
    ...typeTerms(profile).map((term) => `${term} by`),
  ])
  return value === undefined ? {} : dateFrom(value)
}

export const deliveryFrom = (text: string): string | undefined =>
  labelled(text, ['delivery location', 'delivery address', 'delivery to', 'deliver to', 'ship to', 'destination']) ??
  // Written by hand there is seldom a colon. "Deliver to us" is not a place.
  /^[ \t]*(?:please[ \t]+)?(?:deliver|ship) to[ \t]+(?!us\b|me\b|you\b|our\b|the following\b)(\S[^\n]{1,80}?)[ \t.]*$/im.exec(text)?.[1]

export const buyerFrom = (text: string): string | undefined =>
  labelled(text, ['from', 'company', 'buyer', 'customer', 'client', 'requested by'])

/**
 * The lines of an RFQ table.
 *
 * Three shapes, ordered most specific first and applied that way, so a looser
 * pattern never re-reads a line a stricter one already claimed:
 *
 *   32A66-10101   Hex bolt M12      20 pcs
 *   1. 32A66-10101 – Hex bolt M12 – 20
 *   Hex bolt M12 .......... 20 pcs
 *
 * A row with no quantity is NOT a line: an RFQ table has headers, totals and
 * notes in it, and inventing a quantity of one for each of them would fill the
 * quotation with rubbish somebody has to delete (§N).
 */
/*
 * A PART NUMBER CONTAINS A DIGIT, and that one rule is what keeps "Total
 * .......... 406" out of the lines: without it `Total` read as a part number,
 * the dots read as a description, and a quotation arrived with a row called
 * "..........". Catalogue numbers always carry digits; the words in a table's
 * furniture do not.
 */
const PART = String.raw`((?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{3,})`
const QTY = String.raw`(\d+(?:[.,]\d+)?)`
/*
 * The units these tables use. A curated list rather than "any word after the
 * number": a generic match would swallow the first word of a description and
 * call it a unit, and `SavedItem.unit` has already taught this build what an
 * unreliable unit column looks like.
 */
const UNIT = String.raw`(?:\s*(pcs|pieces|nos|no|units?|sets?|bags?|cartons?|boxes|box|rolls?|bottles?|packs?|packets?|tins?|drums?|pairs?|dozens?|bundles?|coils?|lengths?|sheets?|reams?|metres?|meters?|m|kg|tons?|tonnes?|litres?|liters?|l))?`

const ROW_PATTERNS: readonly RegExp[] = [
  // Part number, description, quantity — the shape of a pasted table.
  // The line's own number in front may have lost its dot, or been read as a
  // letter, and the table's edge as a bar: `n P144347 | Charger 3.00 |`.
  new RegExp(String.raw`^\s*(?:\d+[.)]\s*|(?:\d{1,3}|[a-z|])\s+)?${PART}\s*[-–—|\t ]{1,}\s*(.+?)\s*[-–—|\t ]{1,}\s*${QTY}${UNIT}[\s|]*$`, 'i'),
  // Description, quantity — a table with no part numbers.
  new RegExp(String.raw`^\s*(?:\d+[.)]\s*)?(.+?)\s*[.\t |]{2,}\s*${QTY}${UNIT}\s*$`, 'i'),
  // "20 pcs of hex bolt" — the sentence form, which the speech extractor also
  // reads; kept here so a photographed WhatsApp message is not a blank request.
  new RegExp(String.raw`^\s*${QTY}${UNIT}\s+(?:of\s+)?(.+?)\s*$`, 'i'),
]

/** `CHARGER,BATTERY; 48V, P/N 0312456 Systems Sunlight 2 pcs`: it says which figure is the part number, and ends in a count of something. */
const SAYS_ITS_NUMBER = new RegExp(String.raw`^\s*(?:\d{1,3}[.)]\s*)?(\S.*\bp\/n\b[\s.:#-]*${PART}(?:\s.*)?)\s+${QTY}${UNIT.replace(/\?$/, '')}\s*$`, 'i')

/** The clock and signal of a phone, or its row of buttons: marks, and no word anybody would write. */
const offTheScreen = (said: string): boolean => !/^[\p{L}\p{N}"'“(]/u.test(said) || (/[©®@=~]/.test(said) && !/\p{L}{3}/u.test(said))

/** `350 A`, `48 V`: a rating from the middle of a description, not a count of anything. */
const RATING = /^(?:k?va?|k?wh?|m?ah?|hz|hp|bar|psi|[mc]m)\b/i

const asQuantity = (value: string): number | null => {
  // Nobody asks for 0312456 of something. A number that starts with nought is a part number.
  if (/^0\d/.test(value)) return null
  const amount = Number(value.replace(',', '.'))
  return Number.isFinite(amount) && amount > 0 ? quantity(amount) : null
}

/** The foot of a table, or its head: nothing to quote. */
const TOTAL = /^(total|subtotal|qty|quantity|s\/n)\b/i

/** What a sheet calls the columns worth having. Its prices are the buyer's own, and are left alone. */
const HEADINGS = {
  quantity: /^(?:(?:order(?:ed)?|required|req\.?|requested)\s+)?(?:qty|qnty|quantity)\.?(?:\s+(?:required|requested|ordered))?$/i,
  description: /^(?:(?:item|product|material|part|goods)\s+)?(?:description|particulars|details)(?:\s+of\s+\w+)?$/i,
  number: /^(?:item|part|material|product|stock|catalogue?)\s*(?:number|no\.?|code|#)$|^(?:p\/n|sku)$/i,
  unit: /^(?:unit|uom|unit of measure)$/i,
}
/** Only when nothing says description: as often as not `Item` is the number of the row. */
const THING = /^(?:item|product|material|part|goods)(?:\s+name)?$/i
type Columns = Readonly<Record<keyof typeof HEADINGS, number>>

/** Null unless it says both what and how many: without its headings a figure in a sheet could be anything. */
function headingsIn(cells: readonly string[]): Columns | null {
  const find = (heading: RegExp): number => cells.findIndex((cell) => heading.test(cell))
  const described = find(HEADINGS.description)
  const columns = { quantity: find(HEADINGS.quantity), description: described < 0 ? find(THING) : described, number: find(HEADINGS.number), unit: find(HEADINGS.unit) }
  return columns.quantity < 0 || columns.description < 0 ? null : columns
}

/** The first of them say what is wanted; a price is there for whoever wants it. */
const BESIDE = /^(?:line|s\/?n|no\.?|#|sl\.?(?:\s*no\.?)?|(?:unit\s+)?(?:price|rate|cost)|(?:net\s+|line\s+|total\s+)?(?:amount|total|value))$/i
/** Which of a sheet's columns say what is wanted, how many, and for how much. Null where its headings do not say. */
export function columnsWorthHaving(cells: readonly string[]): readonly number[] | null {
  const columns = headingsIn(cells)
  return columns === null ? null : cells.flatMap((cell, at) => (Object.values(columns).includes(at) || BESIDE.test(cell) ? [at] : []))
}

function lineUnder(columns: Columns, cells: readonly string[]): RequestLine | null {
  const { quantity: many = '', description = '', number = '', unit = '' } = Object.fromEntries(
    Object.entries(columns).map(([name, at]) => [name, cells[at]]),
  ) as Partial<Record<keyof Columns, string>>
  const amount = /^\d+(?:\.\d+)?$/.test(many) ? asQuantity(many) : null
  if (amount === null || description === '' || TOTAL.test(description)) return null
  return {
    description,
    quantityMilli: amount,
    ...(number === '' ? {} : { itemNumber: number }),
    ...(unit === '' ? {} : { unit: unit.toLowerCase() }),
  }
}

export function linesFrom(text: string): readonly RequestLine[] {
  const lines: RequestLine[] = []
  let columns: Columns | null = null

  for (const raw of text.split('\n')) {
    const row = raw.trim()
    if (row === '') continue

    const cells = cellsOf(row)
    if (cells !== null) {
      const headings = headingsIn(cells)
      const line: RequestLine | null = headings === null && columns !== null ? lineUnder(columns, cells) : null
      columns = headings ?? columns
      if (line !== null) lines.push(line)
      continue
    }

    const table = ROW_PATTERNS[0]?.exec(row)
    if (table !== null && table !== undefined) {
      const amount = asQuantity(table[3] ?? '')
      // A description of nothing but punctuation is a dotted leader, not a
      // thing somebody wants quoted.
      if (amount !== null && /[A-Za-z0-9]/.test(table[2] ?? '')) {
        lines.push({
          description: (table[2] ?? '').trim(),
          quantityMilli: amount,
          ...(table[1] === undefined ? {} : { itemNumber: table[1] }),
          ...(table[4] === undefined ? {} : { unit: table[4].toLowerCase() }),
        })
        continue
      }
    }

    const said = SAYS_ITS_NUMBER.exec(row)
    const many = asQuantity(said?.[3] ?? '')
    if (said?.[1] !== undefined && said[2] !== undefined && said[4] !== undefined && many !== null) {
      lines.push({ description: said[1].trim(), quantityMilli: many, itemNumber: said[2], unit: said[4].toLowerCase() })
      continue
    }

    const plain = ROW_PATTERNS[1]?.exec(row)
    if (plain !== null && plain !== undefined) {
      const amount = asQuantity(plain[2] ?? '')
      const description = (plain[1] ?? '').trim()
      if (amount !== null && description !== '' && !TOTAL.test(description)) {
        lines.push({
          description,
          quantityMilli: amount,
          ...(plain[3] === undefined ? {} : { unit: plain[3].toLowerCase() }),
        })
        continue
      }
    }

    const sentence = ROW_PATTERNS[2]?.exec(row)
    if (sentence !== null && sentence !== undefined) {
      const amount = asQuantity(sentence[1] ?? '')
      const description = (sentence[3] ?? '').trim()
      if (amount !== null && description !== '' && !offTheScreen(description) && !(sentence[2] === undefined && RATING.test(description))) {
        lines.push({
          description,
          quantityMilli: amount,
          ...(sentence[2] === undefined ? {} : { unit: sentence[2].toLowerCase() }),
        })
      }
    }
  }

  return lines
}

/**
 * Everything this screenshot says, with whatever it does not say left blank.
 *
 * The profile is optional so a test — and the pasted-text path, which has no
 * company yet — can call this with nothing; the universal labels still work,
 * and only the locale's own words for the answer document are missing.
 */
export function readRfq(text: string, profile?: LocaleProfile): RfqReading {
  const deadline = deadlineFrom(text, profile)
  const buyer = buyerFrom(text)
  const reference = referenceFrom(text, profile)
  const delivery = deliveryFrom(text)
  return {
    ...(buyer === undefined ? {} : { buyerName: buyer }),
    ...(reference === undefined ? {} : { buyerReference: reference }),
    ...(deadline.day === undefined ? {} : { deadlineAt: deadline.day }),
    ...(delivery === undefined ? {} : { deliveryLocation: delivery }),
    lineItems: linesFrom(text),
    uncertain: deadline.uncertain === undefined ? [] : [deadline.uncertain],
  }
}

/** `cement 20 bags`, `iron rods x 40`: how people jot it, and too loose for a printed page. */
const JOTTED = [
  new RegExp(String.raw`^\s*(.*[^\d\s])\s+${QTY}${UNIT.replace(/\?$/, '')}\s*$`, 'i'),
  new RegExp(String.raw`^\s*(.*[^\d\s])\s*[x×*]\s*${QTY}\s*$`, 'i'),
]

/** What somebody typed about a page themselves: everything above, and their own shorthand. */
export function readTyped(text: string, profile?: LocaleProfile): RfqReading {
  const lineItems = text.split('\n').flatMap((row) => {
    const read = linesFrom(row)
    if (read.length > 0) return read
    for (const pattern of JOTTED) {
      const found = pattern.exec(row)
      const amount = asQuantity(found?.[2] ?? '')
      if (found?.[1] === undefined || amount === null) continue
      return [{ description: found[1].trim(), quantityMilli: amount, ...(found[3] === undefined ? {} : { unit: found[3].toLowerCase() }) }]
    }
    return []
  })
  const reading = readRfq(text, profile)
  // `RFQ 80600`, with none of the punctuation a printed page is asked for.
  const jotted = /^\s*(?:rfq|ref|reference|enquiry|inquiry|tender)\s+([a-z\d/_-]*\d[a-z\d/_-]*)/im.exec(text)?.[1]
  return {
    ...reading,
    ...(reading.buyerReference === undefined && jotted !== undefined ? { buyerReference: jotted } : {}),
    lineItems,
  }
}
