/**
 * WHAT TO CALL AN ITEM (owner, 28 Dec 2026).
 *
 * A buyer's system writes `PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,CURRENT 16.5A,…`
 * for eight lines, and the quotation is to say what the thing is. The request
 * keeps every word; this is what goes on the document unless somebody asks
 * for the full wording. Only the buyer's own words are ever used.
 */
import type { LineItem } from '../documents/types'
import { plainly } from './plainly'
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

const BREAK = /;|\s[–—-]\s|,(?!\d{3}\b)/
/** Where a buyer's system starts the next fact about a thing. */
const FACT = /\s+(?=(?:type|current|potential|voltage|frequency|phase quantity|prime mover|power rating|electrical pole|maximum|minimum|media for|mounting|speed|pump basic|basic material|material|total head|connection type|special features|enclosure|flow rate|outlet size|inlet size|manufacturer|nominal|overall|pressure|temperature|capacity|application)\b(?!\s*$))/gi
const MEASURE = /,\s*((?:met(?:re|er)|lit(?:re|er)|ltr|ton(?:ne)?)s?|m|kg)$/i
/**
 * A specification the assistant copied out whole, made a name of here rather
 * than left to it (owner, 28 Dec 2026). A plain sentence somebody typed is
 * theirs: only a run of facts is cut. A measure said last stays, because the
 * unit is printed nowhere else.
 */
export function unspecified(description: string, isEnquiry = false): string {
  const said = tidy(description)
  if (said.length <= SHORT) return said
  // With its commas lost on the way it is still a run of `CURRENT 16.5A PHASE QUANTITY SINGLE`.
  const facts = said.match(FACT)?.length ?? 0
  const whole = facts >= 4 && said.split(BREAK).length < 4 ? said.replace(FACT, ';') : said
  if (!isEnquiry && whole.split(BREAK).length < 4) return said
  const name = shortName(whole)
  const measure = MEASURE.exec(said)?.[1]
  return measure === undefined || new RegExp(`\\b${measure}$`, 'i').test(name) ? name : `${name}, ${measure}`
}

/** How the number was written before 31 Dec 2026, and how it is now. */
const NUMBERED = /^(\S(?:.{0,38}\S)?) – (.+)$/
const NUMBER_LAST = /^(.+), (\S*\d\S*)$/
/** Lines somebody else's system wrote at length, called by short names, or null where there are none. */
export function shortened(lines: readonly LineItem[]): LineItem[] | null {
  let changed = false
  const next = lines.map((line) => {
    const [, before, after] = NUMBERED.exec(line.description) ?? []
    const [, first, last] = before === undefined ? (NUMBER_LAST.exec(line.description) ?? []) : []
    const rest = after ?? first ?? line.description
    const name = unspecified(rest)
    if (name === tidy(rest)) return line
    changed = true
    return { ...line, description: lineDescription({ description: name, quantityMilli: 0, itemNumber: before ?? last ?? '' }) }
  })
  return changed ? next : null
}

/** What it is called: as whoever read it named it, or cut from its own words. */
export function nameOf(line: RequestLine): string {
  const number = line.itemNumber?.trim() ?? ''
  const name = plainly(line.name === undefined || line.name.trim() === '' ? shortName(line.description) : line.name, number)
  if (number === '' || !name.includes(number)) return name
  // It is said once, after the name.
  const without = tidy(name.split(number).join(' ').replace(/\b(?:p\/?n|part\s*(?:no|number))\b[\s.:#-]*(?=$|[,;)])/i, '').replace(/\(\s*\)/g, ' ')).replace(/\s+([,;])/g, '$1').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
  return /\p{L}{2}/u.test(without) ? without : name
}

/**
 * The description a quotation line carries for an RFQ line.
 *
 * What it is, then its part number: "Oil filter, LF-100" (owner, 31 Dec 2026).
 */
export function lineDescription(line: RequestLine): string {
  const number = line.itemNumber?.trim() ?? ''
  const description = line.description.trim()
  if (number === '') return description
  if (description === '') return number
  // Already quoted in the text — an OCR'd line often carries both — so it is
  // not said twice.
  return description.includes(number) ? description : `${description}, ${number}`
}
/** As a line was written before 31 Dec 2026, on drafts that still are. */
const writtenBefore = (line: RequestLine, wording: Wording): string => {
  const number = line.itemNumber?.trim() ?? ''
  const name = wording === 'full' ? line.description.trim() : line.name?.trim() || shortName(line.description)
  return number === '' || name === '' || name.includes(number) ? name || number : `${number} – ${name}`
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
    // The assistant gives a line an id of its own, so there it is known by what it says.
    const isSo = (each: RequestLine): boolean => [wordedAs(each, other), writtenBefore(each, other)].includes(line.description)
    const asked = request.lineItems.find((_, index) => quotedLineId(request.id, index) === line.id) ?? request.lineItems.find(isSo)
    if (asked === undefined || !isSo(asked)) return line
    const description = wordedAs(asked, wording)
    if (description === line.description) return line
    changed = true
    return { ...line, description }
  })
  return changed ? next : null
}
