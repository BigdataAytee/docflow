/**
 * WHAT TO CALL AN ITEM (owner, 28 Dec 2026).
 *
 * A buyer's system writes `PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,CURRENT 16.5A,…`
 * for eight lines, and the quotation is to say what the thing is. The request
 * keeps every word; this is what goes on the document unless somebody asks
 * for the full wording. Only the buyer's own words are ever used.
 */
import type { LineItem } from '../documents/types'
import type { RequestLine, RequestRecord } from './types'

/** Up to here a description is already a name. */
const SHORT = 60
/** Without these it is not the same thing to buy. */
const TELLS_APART = /^(?:(?:manufacturer(?:'s)?|mfr|maker'?s?)\s+)?(?:p\/?n|part\s*(?:no|number)|model(?:\s*(?:no|number))?|size|voltage)\b[\s.:#-]*/i

const tidy = (words: string): string => words.replace(/\s+/g, ' ').trim()
const calm = (words: string): string => {
  const said = tidy(words)
  // All in capitals is how a system writes it, and nobody reads that way. A code stays as it is.
  const quiet = said === said.toUpperCase() ? said.replace(/\S+/g, (word) => (/\d/.test(word) ? word : word.toLowerCase())) : said
  return quiet.charAt(0).toUpperCase() + quiet.slice(1)
}

export function shortName(description: string): string {
  const whole = tidy(description)
  if (whole.length <= SHORT) return whole
  // `,` ends a part unless it is inside a number.
  const [head = '', ...facts] = whole.split(/[;\n]|\s[–—-]\s|,(?!\d{3}\b)/).map(tidy).filter((part) => part !== '')
  const noun = whole.slice(0, whole.indexOf(head) + head.length)
  const kind = /^type\s+(.+)$/i
  const isCoded = /;/.test(whole)
  // `PUMP UNIT, CENTRIFUGAL;` — the word after the first comma says which kind.
  const [first = ''] = whole.split(';')
  const which = isCoded && first.includes(',') ? tidy(first.slice(first.indexOf(',') + 1).replace(/,/g, ' ')) : ''
  const type = isCoded ? (facts.map((fact) => kind.exec(fact)?.[1]).find((said) => said !== undefined && said.length < 25) ?? '') : ''
  const named = [which.length < 25 ? which : '', which.toLowerCase().includes(type.toLowerCase()) ? '' : type, noun].filter((part) => part !== '').join(' ')
  const apart = facts.flatMap((fact) => {
    const said = TELLS_APART.exec(fact)
    const value = said === null ? '' : tidy(fact.slice(said[0].length))
    return value === '' || value.length > 30 || named.includes(value) ? [] : [value]
  })
  const name = [calm(named), ...new Set(apart)].slice(0, 3).join(', ')
  if (name.length <= SHORT + 20) return name
  // One long sentence: as many whole words of it as make a name.
  return calm(name.slice(0, SHORT + 1).replace(/\s+\S*$/, '').replace(/[,;:\s]+$/, ''))
}

const MEASURE = /,\s*((?:met(?:re|er)|lit(?:re|er)|ltr|ton(?:ne)?)s?|m|kg)$/i
/**
 * A specification the assistant copied out whole, made a name of here rather
 * than left to it (owner, 28 Dec 2026). A plain sentence somebody typed is
 * theirs: only a run of facts is cut. A measure said last stays, because the
 * unit is printed nowhere else.
 */
export function unspecified(description: string): string {
  const whole = tidy(description)
  if (whole.split(/;|,(?!\d{3}\b)/).length < 4) return whole
  const name = shortName(whole)
  const measure = MEASURE.exec(whole)?.[1]
  return measure === undefined || new RegExp(`\\b${measure}$`, 'i').test(name) ? name : `${name}, ${measure}`
}

/** What it is called: as whoever read it named it, or cut from its own words. */
export const nameOf = (line: RequestLine): string => (line.name === undefined || line.name.trim() === '' ? shortName(line.description) : line.name)

/**
 * The description a quotation line carries for an RFQ line.
 *
 * The part number first, where a buyer checking a quotation against their own
 * RFQ looks. Separated by an en dash rather than a colon: a colon reads as a
 * label, and this is one phrase.
 */
export function lineDescription(line: RequestLine): string {
  const number = line.itemNumber?.trim() ?? ''
  const description = line.description.trim()
  if (number === '') return description
  if (description === '') return number
  // Already quoted in the text — an OCR'd line often carries both — so it is
  // not said twice.
  return description.includes(number) ? description : `${number} – ${description}`
}

export type Wording = 'short' | 'full'
export const wordedAs = (line: RequestLine, wording: Wording): string =>
  lineDescription(wording === 'full' ? line : { ...line, description: nameOf(line) })

/** The id a request's line has on the quotation made from it. */
export const quotedLineId = (requestId: string, index: number): string => `li_${requestId}_${index}`

/**
 * The same lines said the other way, or null where none can be. A line somebody
 * has written over since is theirs, and is left alone.
 */
export function reworded(lines: readonly LineItem[], request: Pick<RequestRecord, 'id' | 'lineItems'>, wording: Wording): LineItem[] | null {
  const other: Wording = wording === 'full' ? 'short' : 'full'
  let changed = false
  const next = lines.map((line) => {
    const asked = request.lineItems.find((_, index) => quotedLineId(request.id, index) === line.id)
    if (asked === undefined || line.description !== wordedAs(asked, other)) return line
    const description = wordedAs(asked, wording)
    if (description === line.description) return line
    changed = true
    return { ...line, description }
  })
  return changed ? next : null
}
