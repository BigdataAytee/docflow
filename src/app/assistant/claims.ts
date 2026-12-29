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

/** Asked for something to be made, rather than about something. */
export const wantsOne = (said: string): boolean => WANTS.test(said) && !ASKS.test(said)
export const claimsOne = (said: string): boolean => CLAIMS.some((claim) => claim.test(said))
/** To be looked up outside, and so not a paper to be put up. */
export const searchesWeb = (said: string): boolean => /\b(online|web|internet|google)\b/i.test(said) || /\b(search|find|look ?up|check|get)\b[^.?!]{0,60}\bprices?\b/i.test(said)
/** A question about an order is answered with the order itself. */
export const asksOfOrder = (said: string): boolean => /\b(l?\.?p\.?o|purchase (in )?order)\b/i.test(said) && !searchesWeb(said)
/** Asked to have it in front of them. "How do I open one?" is a question. */
export const wantsToSee = (said: string): boolean => SEES.test(said) && !searchesWeb(said) && !/^\W*(how|why|who|when|where)\b/i.test(said)
/** "Display it": the one just talked of. */
export const thatOne = (said: string): boolean => /\b(it|that|this|them|those|these)\b/i.test(said) || said.trim().split(/\s+/).length <= 2

export const NOTHING_SHOWN =
  '<note>Nothing was shown to the person: no tool was called. Call create_document or change_document now, with what they gave. If you cannot go on, ask them the one thing you need.</note>'
export const ON_SCREEN = 'The page itself is on the person’s screen now, with buttons to open it and to save or share its PDF. Say which it is in one line. Do not read it out.'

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
