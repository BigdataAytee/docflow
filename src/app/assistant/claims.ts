/**
 * WHAT WAS ASKED FOR, AND WHETHER IT IS THERE. Somebody who asks for a document
 * is given the document: the app sees to it, and does not leave it to whether
 * the model remembered. It has said "here it is" with nothing there, and read a
 * whole page out in words to somebody who asked to be shown it (28 Dec 2026).
 */
const CLAIMS = [
  /\bhere(’|'| i)s\b[^.?!:]{0,60}\b(quotation|quote|invoice|receipt|way ?bill|delivery note|document|draft|card)\b/i,
  /\bi(’|'| ha)ve (just |now )?(made|created|prepared|drafted|generated)\b/i,
  /\b(quotation|quote|invoice|receipt|way ?bill|delivery note|document|draft)\b[^.?!]{0,60}\b(is|was|has been|are|have been) (now )?(made|created|prepared|drafted|generated|ready)\b/i,
]
const WANTS =
  /\b(make|create|prepare|generate|draft|write|raise|convert|quote)\b|\b(need|want|give|do|send)\b[^.?!]{0,30}\b(quotation|quote|invoice|receipt|way ?bill|delivery note|document)\b/i
const ASKS = /^\W*(who|what|which|when|where|why|how|is|are|did|does|has|have|show|find|list)\b/i
const SEES = /\b(show|display|open|view|see|preview|print|pdf|bring (it |them |that |this )?(out|up)|pull (it |them |that |this )?up|look at)\b/i

const PAPER = /\b(?:quotation|quote|invoice|bill|receipt|way ?bill|delivery note|document|pdf|draft|l?\.?p\.?o|order|request|rfq|enquiry)s?\b|\b[a-z]{2,5}-\d{2,}/i
/** "Give me the invoice", which is there already. "Give me an invoice", and "the quotation for this request", are to be made. */
const GIVES = /\b(?:give|send|get|bring|want|need)\b(?: me| us)?(?: to have)? (?:(?:the|that|this|my|our)\b[^.?!]{0,40}\b(?:quotation|quote|invoice|bill|receipt|way ?bill|delivery note|document|pdf|draft|l?\.?p\.?o|order|request|rfq|enquiry)s?\b|[a-z]{2,5}-\d{2,})/i
const MAKES = /\b(make|create|prepare|generate|write|raise|convert)\b/i
const FOR_THESE = /\b(for|from|of) (this|that|the|these) (request|rfq|enquiry|file|picture|photo|list|items?)\b/i
const SUMS = /\b(summary|summar(ise|ize)|overview|details?|explain|tell me about|what(’|'| i)?s (in|on|inside|about))\b/i
/** "The quote" and "a draft" are things to look at, and not something to do. */
const NAMED = /\b(the|that|this|my|our|a|last|latest|his|her|their|\w+(’|')s) (quote|draft)\b/gi

/** What it says is wanted under the page as well. */
export const wantsSummary = (said: string): boolean => SUMS.test(said) && !searchesWeb(said) && (PAPER.test(said) || thatOne(said))
/** However a phone spells it: "in tabe", "in a tabel", "tabular form". */
const TABLE = String.raw`(?:table|tabe|tabel|tabl|teble|tabble|tabular)(?:[ -]*(?:form|format|view))?\b(?!\s*(?:top|cloth|lamp|fan|saw|leg|cover|water|salt|\d))`
const IN_TABLE = new RegExp(
  String.raw`\b(?:in|into|as)\s+(?:a\s+|an\s+|the\s+|one\s+)?(?:\w+\s+)?${TABLE}|\b(?:make|create|draw|do|give|show|display|build|prepare|generate|want|need|put|get|see|arrange|bring)\b(?:\s+(?:me|us|it|them|this|that|these|everything|all|out|up|for|a|an|the|one|nice|simple|proper|good|clean|small))*\s+${TABLE}`,
  'gi',
)
/** Wanted in rows and columns. A table that is for sale has a number before it, or a word for whose it is after. */
export const wantsTable = (said: string): boolean => said.search(IN_TABLE) !== -1 && !searchesWeb(said) && !/\b(quotation|quote|invoice|receipt|way ?bill|delivery note)s?\b[^.?!]{0,30}\bfor (?:a|one|the) (?:\w+ )?table\b/i.test(said)
/** The rest of what they said, which is what the table is of. */
export const withoutTable = (said: string): string => said.replace(IN_TABLE, (words) => (/\b(it|this|that|them|these)\b/i.test(words) ? ' it ' : ' '))
const isGiven = (said: string): boolean => GIVES.test(said) && !FOR_THESE.test(said) && !MAKES.test(said)
/** Asked for something to be made, rather than about something. */
export const wantsOne = (said: string): boolean => !wantsTable(said) && !ASKS.test(said) && !isGiven(said) && (MAKES.test(said) || !wantsSummary(said)) && WANTS.test(SEES.test(said) || SUMS.test(said) ? said.replace(NAMED, '') : said)
export const claimsOne = (said: string): boolean => CLAIMS.some((claim) => claim.test(said))
/** To be looked up outside, and so not a paper to be put up. */
export const searchesWeb = (said: string): boolean => /\b(online|web|internet|google)\b/i.test(said) || /\b(search|find|look ?up|check|get)\b[^.?!]{0,60}\bprices?\b/i.test(said)
/** A question about an order is answered with the order itself. */
export const asksOfOrder = (said: string): boolean => /\b(l?\.?p\.?o|purchase (in )?order)\b/i.test(said) && !searchesWeb(said)
/** Asked to have it in front of them. "How do I open one?" is a question. */
export const wantsToSee = (said: string): boolean => (SEES.test(said) || isGiven(said) || wantsSummary(said)) && !searchesWeb(said) && !/^\W*(how|why|who|when|where)\b/i.test(said)
/** "Display it": the one just talked of. */
export const thatOne = (said: string): boolean => /\b(it|that|this|them|those|these)\b/i.test(said) || said.trim().split(/\s+/).length <= 2

export const NOTHING_SHOWN =
  '<note>Nothing was shown to the person: no tool was called. Call create_document or change_document now, with what they gave. If you cannot go on, ask them the one thing you need.</note>'
export const ON_SCREEN = 'The page itself is on the person’s screen now, with buttons to open it and to save or share its PDF. Say which it is in one line. Do not read it out.'
export const AND_SUMMARY = 'The page itself is on the person’s screen now, with buttons to open it and to save or share its PDF. They asked for a summary too: give it now, short and plain, and it stands under the page.'

/** The saved documents a tool has just found or opened, when they are few enough to put on a screen. */
const FEW = 3
/** "The latest purchase order" is one, however many are found. "The last invoices" are not. */
const ONE = /\b(latest|last|newest|most recent)\s+(one\b|((purchase|sales)\s+)?(order|po|lpo|request|rfq|enquiry|quotation|quote|invoice|receipt|way ?bill|document)\b)/i
export function documentsIn(name: string, text: string, said = ''): readonly string[] {
  const kind = name === 'read_request' ? 'request' : name === 'read_document' ? 'document' : name === 'search_records' ? '(?:document|request)' : null
  if (kind === null) return []
  const ids = [...new Set([...text.matchAll(new RegExp(`"${kind}_id":"([^"]+)"`, 'g'))].map(([, id = '']) => id))]
  return name !== 'search_records' || ONE.test(said) ? ids.slice(0, 1) : ids.length > FEW ? [] : ids
}

/** The papers these words name by their numbers: not when there are too many to put on a screen. */
export function namedIn(words: string, papers: readonly { readonly id: string; readonly names: readonly (string | null | undefined)[] }[]): readonly string[] {
  const has = (name: string | null | undefined): boolean =>
    typeof name === 'string' && name.length > 3 && /\d/.test(name) && new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(words)
  const ids = papers.filter(({ names }) => names.some(has)).map(({ id }) => id)
  return ids.length > FEW ? [] : ids
}
