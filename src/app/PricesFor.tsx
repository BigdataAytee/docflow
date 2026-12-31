/** Find prices, over the records: what is found is kept on the request, and what is asked goes on its quotation. */
import { partNumberOf } from '../domain/requests/partNumber'
import { useMemo } from 'react'

import { nameOf } from '../domain/requests/naming'
import { type AskedPrice, onLine, pricedOn } from '../domain/requests/prices'
import { liveQuotationFor } from '../domain/requests/status'
import type { RequestLine, RequestRecord } from '../domain/requests/types'
import type { DocumentRecord } from '../data/repositories'
import { FindPrices } from '../features/requests/FindPrices'
import { pastPrices } from './assistant/past'
import { useAppData } from './store'

/** The answer that is out already, or undefined. A price can go on it only while it is a draft. */
const answerOf = (request: RequestRecord, documents: readonly DocumentRecord[]): DocumentRecord | undefined => {
  const live = liveQuotationFor(request, documents.filter(({ type }) => type === 'quotation'))
  return documents.find(({ id }) => id === live?.id)
}
export const canPrice = (request: RequestRecord, documents: readonly DocumentRecord[]): boolean => {
  const answer = answerOf(request, documents)
  return answer === undefined || answer.status === 'draft'
}

export function PricesFor({ request, index, home, today, onGo, onClose }: { request: RequestRecord; index: number; home: string; today: string; onGo: (index: number) => void; onClose: () => void }) {
  const { documents, customers, items, actions } = useAppData()
  const line = request.lineItems[index]
  const before = useMemo(() => {
    if (line === undefined) return undefined
    const number = partNumberOf(line)?.number
    const code = line.itemNumber?.trim() ?? ''
    const [last] = pastPrices({ documents, customers, items }, home, number === undefined ? { description: nameOf(line) } : { part_number: number, buyers_code: code }, (document) => document.issuedReference ?? '')
    return last === undefined ? undefined : { minor: last.unitPriceMinor, reference: last.reference, on: last.on }
  }, [line, documents, customers, items, home])
  if (line === undefined) return null

  const change = (next: (held: RequestLine) => RequestLine): Promise<unknown> =>
    actions.updateRequest(request.id, (stored) => ({ lineItems: onLine(stored, index, line, next), changedAt: new Date().toISOString() }))
  const ask = async (asked: AskedPrice): Promise<void> => {
    await change((held) => ({ ...held, asked }))
    const draft = answerOf(request, documents)
    const lines = draft?.status === 'draft' && draft.currency === asked.currency ? pricedOn(draft.lineItems, request.id, index, asked.minor) : null
    if (draft !== undefined && lines !== null) await actions.updateDraft(draft.id, { lineItems: lines })
  }
  return (
    <FindPrices
      key={index}
      line={line}
      at={index}
      of={request.lineItems.length}
      home={home}
      today={today}
      before={before}
      markupPpm={line.asked?.markupPpm ?? request.lineItems.find(({ asked }) => asked !== undefined)?.asked?.markupPpm ?? 0}
      onPrices={(prices, asked) =>
        change(({ asked: _was, ...held }) => ({ ...held, prices, ...(asked === undefined ? {} : { asked }) }))
      }
      onAsk={ask}
      onGo={onGo}
      onClose={onClose}
    />
  )
}
