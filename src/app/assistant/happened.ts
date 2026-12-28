/** What a tool really did, for the thread it belongs to (`threads.ts`). */
import type { Touch } from './threads'

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined)
const texts = (...values: readonly unknown[]): string[] => values.flat().flatMap((value) => text(value) ?? [])

const resultOf = (said: string): Readonly<Record<string, unknown>> => {
  try {
    // Whatever is added after it is on a line of its own.
    const found = JSON.parse(said.split('\n')[0] ?? '') as unknown
    return typeof found === 'object' && found !== null ? (found as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Null when it did nothing to any one thing. */
export function happened(name: string, sent: unknown, said: string): Touch | null {
  const input = (typeof sent === 'object' && sent !== null ? sent : {}) as Readonly<Record<string, unknown>>
  const result = resultOf(said)
  const card = text(result['card'])
  switch (name) {
    case 'create_document':
      return card === undefined
        ? null
        : { on: texts(input['replaces_card']), from: texts(input['request_id'], input['file_ids']), now: card, made: true, did: `shown as ${card}, not saved` }
    case 'change_document':
    case 'add_line_items':
    case 'apply_markup_or_discount':
    case 'set_terms': {
      if (card === undefined) return null
      const { document_id, draft_id, ...changed } = input
      const what = Object.keys(changed).map((each) => each.replaceAll('_', ' ')).join(', ')
      return { on: texts(document_id, draft_id, result['old_document_id']), now: card, made: true, did: `changed (${what}), shown as ${card}, not saved` }
    }
    case 'read_document':
    case 'make_pdf': {
      const id = text(result['document_id']) ?? text(input['document_id'])
      return id === undefined ? null : { on: [id], now: id, ...(/^f\d/.test(id) ? {} : { made: true }), ...(name === 'make_pdf' ? { did: 'put on the screen' } : {}) }
    }
    case 'read_request':
    case 'get_customer': {
      const id = text(input[name === 'read_request' ? 'request_id' : 'customer_id'])
      return id === undefined ? null : { on: [id], now: id }
    }
    case 'draft_reply_email': {
      const id = text(input['document_id'])
      return id === undefined ? null : { on: [id], now: id, made: true, did: 'an email for it written, not sent' }
    }
    default:
      return null
  }
}
