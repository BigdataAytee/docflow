/**
 * SHOWN AT ONCE (owner, 29 Dec 2026). "Show me the recent PO" names a paper that
 * is on this device already: it is found here and put on the screen, and nobody
 * waits for a model to be asked. Where the words say more than which paper it
 * is, the model is asked as well, with the paper in front of them meanwhile.
 */
import { DOCUMENT_TYPES } from '../../../worker/tools'
import type { DocumentType } from '../../domain/documents/types'
import { titleOf } from '../../domain/requests/title'
import { customerNames } from '../derive'
import type { AppData } from '../store'
import { namedIn, searchesWeb, wantsOne, wantsSummary, wantsToSee, asksOfOrder } from './claims'

type Kind = DocumentType | 'order' | 'request'
/** The longest first: a "purchase in order" is what a microphone makes of one. */
const KINDS: readonly (readonly [Kind | 'any', RegExp])[] = [
  ['request', /\b(requests? for (?:a )?quot(?:ation|e)s?|rfqs?|requests?|enquir(?:y|ies)|inquir(?:y|ies))\b/gi],
  ['order', /\b(l\.?p\.?o\.?s?|p\.?o\.?s?|purchase (?:in )?orders?|orders?)(?![\w-])/gi],
  ['quotation', /\b(quotations?|quotes?)\b/gi],
  ['invoice', /\b(invoices?|bills?)\b/gi],
  ['receipt', /\breceipts?\b/gi],
  ['waybill', /\b(way ?bills?|delivery notes?)\b/gi],
  ['any', /\b(documents?|papers?)\b/gi],
]
const NEWEST = /\b(latest|last|newest|most recent|recent|current)\b/i
/** Words that ask, and say nothing about which. */
const ASKING =
  /\b(please|pls|kindly|can|could|would|will|you|just|now|again|ok|okay|hey|hi|hello|show|display|open|view|see|let|bring|pull|look|at|out|up|preview|give|send|get|i|want|need|to|have|me|us|the|a|an|this|that|my|our|of|for|from|with|on|in|it|its|is|available|latest|last|newest|most|recent|current|one|ones|pdfs?|pages?|copy|full|screen|here|so|and|then|all)\b/gi

export interface Shown {
  readonly ids: readonly string[]
  /** How many there were to choose from. */
  readonly of: number
  /** Nothing else was asked: there is no more to answer. */
  readonly whole: boolean
}
const MOST = 3

/** `isFresh` where nothing has been talked of yet, so that "the invoice" can only be the newest. `seen` is what "it" is. */
export function shownFor(said: string, data: AppData, isFresh: boolean, seen: readonly string[] = []): Shown | null {
  if (wantsOne(said) || searchesWeb(said) || !(wantsToSee(said) || asksOfOrder(said))) return null
  // To somebody else, or how it is done.
  if (/\bto (?!me\b|us\b|see\b|have\b|view\b|look\b)|\b(how|why|email|whatsapp|share|print)\b/i.test(said)) return null
  // Nothing is called the latest out of a list that could not be read.
  if (data.loading || data.missing.includes('documents') || data.missing.includes('requests')) return null
  const isMore = wantsSummary(said)
  const names = customerNames(data.customers)
  const papers = [
    ...data.documents.map((each) => ({
      id: each.id, kind: each.type as Kind, date: each.issueDate ?? '', ours: each.issuedReference ?? '', isLive: each.status !== 'void', names: [each.issuedReference],
      about: [names.get(each.customerId ?? ''), ...each.lineItems.map(({ description }) => description)],
    })),
    ...[...data.orders.map((each) => ['order', each] as const), ...data.requests.map((each) => ['request', each] as const)].map(([kind, each]) => ({
      id: each.id, kind: kind as Kind, date: each.receivedAt, ours: each.number, isLive: true, names: [each.number, titleOf(each), each.buyerReference],
      about: [names.get(each.customerId ?? ''), each.buyerName, ...(each.lineItems ?? []).map(({ description }) => description)],
    })),
  ]

  const byNumber = namedIn(said, papers)
  if (byNumber.length > 0) {
    let left = said
    for (const { id, names: called } of papers) if (byNumber.includes(id)) for (const name of called) if (name) left = left.replaceAll(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ')
    for (const [, words] of KINDS) left = left.replace(words, ' ')
    return { ids: byNumber, of: byNumber.length, whole: !isMore && wordsOf(left).length === 0 }
  }

  let left = said
  const kinds: (Kind | 'any')[] = []
  let isMany = false
  for (const [kind, words] of KINDS) {
    left = left.replace(words, (word) => {
      if (!kinds.includes(kind)) kinds.push(kind)
      isMany ||= /s$/i.test(word) && !/^requests? for/i.test(word)
      return ' '
    })
  }
  const [kind] = kinds
  if (kind === undefined && seen.length > 0 && /\b(it|that|this|them|those|these)\b/i.test(said) && wordsOf(left.replace(/\b(them|those|these)\b/gi, ' ')).length === 0) return { ids: seen, of: seen.length, whole: !isMore }
  // "The invoice for that PO" is for somebody who can look from one to the other.
  if (kind === undefined || kinds.length > 1) return null
  const words = wordsOf(isMore ? left.replace(/\b(summary|summari[sz]e|overview|details?|explain|tell|about|what(’|'| i)?s|inside)\b/gi, ' ') : left)
  const found = papers
    .filter((each) => each.isLive && (kind === 'any' ? (DOCUMENT_TYPES as readonly string[]).includes(each.kind) : each.kind === kind))
    .filter(({ about, ours }) => {
      const all = split(about.filter(Boolean).join('\n'))
      return words.every((word) => (/^\d+$/.test(word) ? Number(/\d+$/.exec(ours)?.[0] ?? '-1') === Number(word) : all.some((each) => each.startsWith(word))))
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.ours.localeCompare(a.ours, undefined, { numeric: true }))
  // Which one of many was not said, and there may have been one in mind.
  if (found.length === 0 || (found.length > 1 && !isMany && !isFresh && words.length === 0 && !NEWEST.test(said))) return null
  return { ids: found.slice(0, isMany ? MOST : 1).map(({ id }) => id), of: found.length, whole: !isMore }
}

const split = (text: string): string[] => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
const wordsOf = (left: string): string[] => split(left.replace(/(’|')s\b/g, ' ').replace(ASKING, ' '))
