/**
 * WHAT TO CALL AN ITEM (owner, 28 Dec 2026).
 *
 * A buyer's system writes `PUMP UNIT, CENTRIFUGAL;TYPE SEWAGE,CURRENT 16.5A,…`
 * for eight lines, and the quotation is to say what the thing is. The request
 * keeps every word; this is what goes on the document unless somebody asks
 * for the full wording. Only the buyer's own words are ever used.
 */
import type { LineItem } from '../documents/types'
import { asPart, labelledIn, partNumberOf } from './partNumber'
import { plainly } from './plainly'
import { isSpecification, specified } from './specification'
import type { RequestLine, RequestRecord } from './types'

/** Up to here a description is already a name. */
const SHORT = 60
const tidy = (words: string): string => words.replace(/\s+/g, ' ').trim()
/** What it is, out of all that is said of it. `hasPart`: its number is known, so what it measures is not needed. */
export function shortName(description: string, hasPart = labelledIn(description).length > 0): string {
  const whole = tidy(description)
  const name = isSpecification(whole) ? specified(whole, hasPart) : undefined
  const said = name ?? bare(whole)
  if (said.length <= SHORT + 20) return said
  // One long sentence: as many whole words of it as make a name.
  return said.slice(0, SHORT + 1).replace(/\s+\S*$/, '').replace(/[,;:\s]+$/, '')
}
/** Without the number it is known by, which is written after the name. */
function bare(words: string): string {
  const said = labelledIn(words)
  if (said.length === 0) return words
  const without = tidy(said.reduceRight((left, { from, to }) => `${left.slice(0, from)} ${left.slice(to)}`, words).replace(/\(\s*\)/g, ' ')).replace(/\s+([,;)])/g, '$1').replace(/^[\s,;:–-]+|[\s,;:–(-]+$/g, '')
  return /\p{L}{2}/u.test(without) ? without : words
}

const BREAK = /;|\s[–—-]\s|,(?!\d{3}\b)/
/** Where a buyer's system starts the next fact about a thing. */
const FACT = /\s+(?=(?:type|current|potential|voltage|frequency|phase quantity|prime mover|power rating|electrical pole|maximum|minimum|media for|mounting|speed|pump basic|basic material|material|total head|connection type|special features|enclosure|flow rate|outlet size|inlet size|manufacturer|nominal|overall|pressure|temperature|capacity|application)\b(?!\s*$))/gi
const MEASURE = /,\s*((?:met(?:re|er)|lit(?:re|er)|ltr|ton(?:ne)?)s?|m|kg)$/i
/** With its commas lost on the way it is still a run of `CURRENT 16.5A PHASE QUANTITY SINGLE`. */
const spaced = (said: string): string => ((said.match(FACT)?.length ?? 0) >= 4 && said.split(BREAK).length < 4 ? said.replace(FACT, ';') : said)
/**
 * A specification the assistant copied out whole, made a name of here rather
 * than left to it (owner, 28 Dec 2026). A plain sentence somebody typed is
 * theirs: only a run of facts is cut. A measure said last stays, because the
 * unit is printed nowhere else.
 */
export function unspecified(description: string, isEnquiry = false): string {
  const said = tidy(description)
  if (said.length <= SHORT) return said
  const whole = spaced(said)
  if (!isEnquiry && whole.split(BREAK).length < 4 && !isSpecification(whole)) return said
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
    return { ...line, description: described(name, { description: rest, itemNumber: before ?? last ?? '' }) }
  })
  return changed ? next : null
}

/** What it is called. A buyer's specification says it best itself; otherwise as whoever read it named it. */
export function nameOf(line: Pick<RequestLine, 'description' | 'name' | 'itemNumber'>): string {
  const part = partNumberOf(line)
  const isSaid = line.name !== undefined && line.name.trim() !== ''
  const whole = spaced(tidy(line.description))
  const full = isSpecification(whole) ? specified(whole, part?.isLabelled === true) : undefined
  const name = full !== undefined && full.length <= SHORT + 20 ? full : plainly(isSaid ? bare(tidy(line.name ?? '')) : shortName(line.description), part?.number, part?.isLabelled)
  const number = part?.number ?? ''
  if (number === '' || !name.includes(number)) return name
  // It is said once, after the name.
  const without = tidy(name.split(number).join(' ').replace(/\(\s*\)/g, ' ')).replace(/\s+([,;])/g, '$1').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
  return /\p{L}{2}/u.test(without) ? without : name
}

/** A name with its number after it: "Brake shoe for forklift, P/N 55X10-0042" (owner, 31 Dec 2026). */
export function described(name: string, line: Pick<RequestLine, 'description' | 'name' | 'itemNumber'>): string {
  const part = partNumberOf(line)
  const said = name.trim()
  if (part === undefined) return said
  if (said === '') return asPart(part)
  // Already quoted in the text, as an OCR'd line often has it, so it is not said twice.
  return said.replace(/\s+/g, '').includes(part.number) ? said : `${said}, ${asPart(part)}`
}
/** The description a line carries, as it is written, with its number after it where that is not in it. */
export const lineDescription = (line: RequestLine): string => described(line.description, line)

/** As a line was written before 31 Dec 2026, on drafts that still are. */
const writtenFirst = (line: RequestLine, wording: Wording): string => {
  const number = line.itemNumber?.trim() ?? ''
  const name = wording === 'full' ? line.description.trim() : line.name?.trim() || shortName(line.description)
  return number === '' || name === '' || name.includes(number) ? name || number : `${number} – ${name}`
}
/** The app's own short name of an earlier day: a few of the line's words and the store code after them. What a person wrote has others. */
const isOldName = (line: RequestLine, said: string): boolean => {
  const code = line.itemNumber?.trim() ?? ''
  if (code === '' || !said.endsWith(`, ${code}`)) return false
  const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const there = new Set(words(`${line.description} ${line.name ?? ''} ${code}`))
  return words(said).every((word) => there.has(word))
}

export type Wording = 'short' | 'full'
export const wordedAs = (line: RequestLine, wording: Wording): string =>
  described(wording === 'full' ? line.description : nameOf(line), line)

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
    const isSo = (each: RequestLine): boolean => [wordedAs(each, other), writtenFirst(each, other)].includes(line.description) || (line.description !== wordedAs(each, wording) && isOldName(each, line.description))
    const asked = request.lineItems.find((_, index) => quotedLineId(request.id, index) === line.id) ?? request.lineItems.find(isSo)
    if (asked === undefined || !isSo(asked)) return line
    const description = wordedAs(asked, wording)
    if (description === line.description) return line
    changed = true
    return { ...line, description }
  })
  return changed ? next : null
}
