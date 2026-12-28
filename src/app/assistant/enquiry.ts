/**
 * WHAT LOOKS LIKE SOMEBODY ASKING FOR SOMETHING, so that the chat can ask at
 * once whether it goes in Requests (owner, 28 Dec 2026). Worked out here, with
 * no question to the model. It only ever asks: nothing is kept by a guess.
 */
import { readRfq } from '../../features/requests/rfq'

const ENQUIRY = /\b(rfq|rfi|quot(e|ation)|enquiry|inquiry|unit price|kindly (quote|supply))\b/i
/** How customers ask in a message, which says none of those words as often as not. */
const ASKS =
  /\b(how much|price (of|for|list)|prices|best price|do you (have|sell|stock)|(we|i) (urgently )?(need|want|require)|(we|i)( a|')m (looking for|interested in)|looking (for|to buy)|please (supply|send|quote)|can you (supply|get)|in stock)\b/i
const FORMAL = /\b(request for (a )?quotation|(kindly|please) (send|give|furnish|quote|supply)|dear (sir|madam)|you are (hereby )?(requested|invited))\b/i
/** Somebody telling the assistant what to do, however many lines it takes. */
const TOLD = /^\W*(ok(ay)?|please|pls|now|also|and|can you|could you|i (want|need|would like) (you )?(to )?)?\W*(make|create|draft|prepare|write|change|edit|add|remove|take off|put|set|show|find|search|open|convert|issue|update|use|(an? |the )?(invoice|quotation|receipt|waybill|quote))\b/i
/** Copied in, only a bare order is one: "I need a quotation" is what a customer writes. */
const ORDERED = /^\W*(make|create|draft|change|edit|add|remove|take off|put|set|show|find|search|open|convert|issue|update)\b/i
/** As a picture's items are written down for the assistant (`inWords`). */
const ROW = /^\d+\. ?[^\n|]*\|[^\n|]+\|/m

const digits = (text: string): string => text.replace(/\D/g, '')
/** Its own number is on it, so it is a paper of theirs and nobody asking for prices. */
export const ourOwn = (text: string, phone: string | undefined): boolean =>
  (phone ?? '').split(/[,;/]/).some((number) => digits(number).length >= 9 && digits(text).includes(digits(number).slice(-9)))

/** What is on a file or a picture. */
export const onFile = (text: string, phone: string | undefined): boolean =>
  text !== '' && !ourOwn(text, phone) && (ENQUIRY.test(text) || ROW.test(text) || readRfq(text).lineItems.length > 0)

const PLACE = /\b(road|rd|street|st|avenue|ave|close|crescent|estate|lane|drive|way|plot|floor|suite|highway|expressway|layout|wharf)\b/i
/**
 * How many things are listed. The reader of enquiries has been told it is one
 * and takes "2 Wharf Road" for two of something; nobody has told anybody here.
 */
const listed = (text: string): number => {
  const things = readRfq(text).lineItems.filter(({ description }) => /\p{L}{3}/u.test(description) && !PLACE.test(description))
  // One line with a number in front is a date or a sum of days as often as it is goods.
  return things.length > 1 || things.some((line) => line.unit !== undefined || line.itemNumber !== undefined) ? things.length : 0
}

const GOODS = /\b\d+\s?(pcs?|pieces?|nos|units?|sets?|cartons?|ctns?|bags?|boxes|rolls?|drums?|pairs?|dozens?|kgs?|tons?|litres?|metres?|bottles?|gallons?)\b/i
/** Whether anything is asked for beside somebody's details. Their number is not a quantity. */
export const asksBeside = (text: string): boolean => {
  const others = text.replace(/\S+@\S+/g, '').replace(/(?:\+|\b)\d[\d\s().-]{7,}\d\b/g, '\n')
  return ENQUIRY.test(others) || ASKS.test(others) || ROW.test(others) || GOODS.test(others) || listed(others) > 0
}

const LEAST = 12
/** Copied from somewhere and put in the box: most likely what a customer wrote. */
const pasted = (text: string): boolean => text.length >= LEAST && !ORDERED.test(text) && (ENQUIRY.test(text) || ASKS.test(text) || listed(text) > 0)
/** Typed here or spoken: most likely to the assistant, so it has to look like a letter or a list. */
const typed = (text: string): boolean => text.length >= LEAST && !TOLD.test(text) && ((FORMAL.test(text) && (text.length > 40 || listed(text) > 0)) || listed(text) > 1)

/** The part of what is in the box that a customer seems to have written, if any of it is. */
export function askedIn(text: string, copied: string, phone: string | undefined): string | null {
  const [whole, chunk] = [text.trim(), copied.replace(/\r\n?/g, '\n').trim()]
  if (chunk !== '' && whole.includes(chunk)) return pasted(chunk) && !ourOwn(chunk, phone) ? chunk : null
  return typed(whole) && !ourOwn(whole, phone) ? whole : null
}
