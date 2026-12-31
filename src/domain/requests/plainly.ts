/**
 * ONLY WHAT THE THING IS (owner, 31 Dec 2026): "Oil filter", and the part number
 * after it. How big it is, what colour, what it weighs and what it is packed in
 * are for the enquiry, not the quotation. Where the maker's own number is known
 * that number says all of it. Where it is not, a size may be the only thing that
 * tells one from another, so only what is labelled as a mere detail goes.
 */
import { BY_SIZE } from './specification'

const DETAIL = /^(?:overall\s+)?(?:dimensions?|dims?|colou?rs?|weight|finish|height|width|thickness|packing|packaging|country of origin|origin|warranty|shelf life|condition)\b/i
const SIZE = /^(?:size|length|diameter|dia|o\.?d|i\.?d|thread|material|type of material)\b/i
const UNIT = String.raw`(?:mm|cm|m|inch(?:es)?|in|ft|kg|g|microns?)`
const MEASURES = new RegExp(String.raw`(?<![\w.-])(?:\d+(?:[.,/]\d+)?\s*(?:${UNIT}|["”″'])?\s*[x×*]\s*)*\d+(?:[.,/]\d+)?\s*(?:${UNIT}(?!\w)|["”″])(?:\s*(?:od|id|dia(?:meter)?|long|wide|high|thick))?|(?<![\w.-])\d+(?:\.\d+)?(?:\s*[x×]\s*\d+(?:\.\d+)?)+(?![\w.])`, 'gi')
const COLOUR = /\b(?:(?:in|colou?r)\s+)?(?:black|white|red|blue|green|yellow|orange|gr[ae]y|silver|brown|purple|pink)(?:\s+(?:colou?r(?:ed)?|in colou?r))?\b/gi
const tidy = (words: string): string => words.replace(/\s+/g, ' ').replace(/\s+([,;])/g, '$1').replace(/\(\s*\)/g, '').replace(/^[\s,;:–-]+|[\s,;:–(-]+$/g, '').trim()
const partsOf = (words: string): string[] => words.split(/[;\n]|,(?!\d{3}\b)/).map((part) => part.trim()).filter((part) => part !== '')

/**
 * A maker's number has letters and figures in it. All figures, or a letter and
 * six of them, is as often the buyer's own store code, which says nothing of the thing.
 */
export const isMakers = (number: string | undefined): boolean => number !== undefined && /[a-z]/i.test(number) && /\d/.test(number) && !/^[a-z]{1,2}\d{5,7}$/i.test(number)

export function plainly(name: string, number?: string, isLabelled = false): string {
  const parts = partsOf(name)
  const isKnown = (isLabelled || isMakers(number)) && !BY_SIZE.test(name)
  const [head = '', ...facts] = parts
  const left = facts.filter((part) => !DETAIL.test(part) && !(isKnown && SIZE.test(part)))
  // Nothing is taken off, so it stays exactly as it was written.
  if (!isKnown) return left.length === facts.length ? name.trim() : [head, ...left].join(', ')
  const bare = [head, ...left].map((part) => tidy(part.replace(MEASURES, ' ').replace(COLOUR, ' '))).filter((part) => /\p{L}{2}/u.test(part))
  const said = [...new Set(bare)].join(', ')
  return said === '' ? name.trim() : said.charAt(0).toUpperCase() + said.slice(1)
}
