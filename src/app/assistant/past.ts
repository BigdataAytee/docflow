/** What a part went at before. Read off the documents, never worked out (Rule #3). */
import { carriesMoney } from '../../domain/documents/types'
import type { DocumentRecord } from '../../data/repositories'
import type { PastPrice } from '../../features/assistant/cards'
import { fold } from '../../features/requests/match'
import type { AppData } from '../store'

export interface Part {
  readonly part_number?: string
  /** Their own store code, where the part number is another: what was quoted before may have either. */
  readonly buyers_code?: string
  readonly description?: string
}
type Records = Pick<AppData, 'documents' | 'customers' | 'items'>

/** The saved items, spoken of as if they were one more document. */
export const SAVED_ITEMS = 'saved_items'

const wordsOf = (text: string): string[] => fold(text).tight === '' ? [] : text.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []

/** By its number when it has one, whatever it is called beside it; by every word of its name when not. */
function isPart(line: string, { part_number = '', buyers_code = '', description = '' }: Part): boolean {
  const { tight } = fold(line)
  const number = fold(part_number).tight
  const code = fold(buyers_code).tight
  if (number !== '') return tight.includes(number) || (code !== '' && tight.includes(code))
  const words = wordsOf(description)
  return words.length > 0 && words.every((word) => tight.includes(fold(word).tight))
}

/** Asked for: it went to somebody, at a price. A draft is a thought and a void one is taken back. */
const quoted = (document: DocumentRecord): boolean =>
  carriesMoney(document.type) && document.status !== 'draft' && document.status !== 'void'

export function pastPrices(
  { documents, customers, items }: Records,
  currency: string,
  part: Part,
  referenceOf: (document: DocumentRecord) => string,
): PastPrice[] {
  const names = new Map(customers.map(({ id, name }) => [id, name]))
  const found = documents
    .filter((document) => quoted(document) && document.currency === currency)
    .flatMap((document) =>
      document.lineItems.flatMap((line): PastPrice[] => {
        if (line.unitPriceMinor === undefined || !isPart(line.description, part)) return []
        const customer = names.get(document.customerId ?? '')
        return [
          {
            unitPriceMinor: line.unitPriceMinor,
            documentId: document.id,
            lineId: line.id,
            reference: referenceOf(document),
            description: line.description,
            ...(customer === undefined ? {} : { customer }),
            ...(document.issueDate === undefined ? {} : { on: document.issueDate }),
          },
        ]
      }),
    )
    .sort((a, b) => (b.on ?? '').localeCompare(a.on ?? ''))
  const saved = items.flatMap((item): PastPrice[] =>
    item.lastPrice?.currency === currency && isPart(item.name, part)
      ? [{ unitPriceMinor: item.lastPrice.minor, documentId: SAVED_ITEMS, lineId: item.id, reference: '', description: item.name }]
      : [],
  )
  return [...found, ...saved]
}

/** One price by where it is written, or nothing: a pointer to a line that is not there is not a price. */
export function priceAt(
  { documents, customers, items }: Records,
  currency: string,
  documentId: string,
  lineId: string,
  referenceOf: (document: DocumentRecord) => string,
): PastPrice | undefined {
  const from = documentId === SAVED_ITEMS ? { documents: [], items: items.filter(({ id }) => id === lineId) } : { documents: documents.filter(({ id }) => id === documentId), items: [] }
  const all = [...from.documents.flatMap((document) => document.lineItems.filter(({ id }) => id === lineId)), ...from.items]
  const name = all.map((each) => ('description' in each ? each.description : each.name))[0]
  if (name === undefined) return undefined
  return pastPrices({ ...from, customers }, currency, { description: name, part_number: name }, referenceOf).find((price) => price.lineId === lineId)
}
