/** What the assistant's tools stand on: the records, the files given, and the cards shown. */
import type { DocumentRecord } from '../../data/repositories'
import { type IsoDay, parseIsoDay } from '../../domain/dates/calendar'
import type { UiStrings } from '../../domain/locale/data/strings'
import { displayLabels } from '../../domain/locale/profile'
import type { LocaleProfile } from '../../domain/locale/profile'
import type { Money } from '../../domain/money/money'
import { invoiceOutstanding } from '../../domain/payments/ledger'
import type { Card } from '../../features/assistant/cards'
import type { Contact } from '../../features/contacts/contact'
import { Said } from '../../features/assistant/said'
import { customerBalances } from '../../features/customers/balance'
import { formatMoney } from '../../features/customers/formatMoney'
import { shownReference } from '../../features/documents/draftReference'
import { billedInvoices, customerNames, displayStatus, shownTotalOf, totalOf } from '../derive'
import { deviceId } from '../device'
import type { AppData } from '../store'
import { paymentsKnown } from '../Unavailable'

export interface GivenFile {
  readonly id: string
  readonly name: string
  readonly file: File
  readonly text: string
  /** Words out of the chat itself, and no file of anybody's. */
  readonly typed?: true
}

export interface Bench {
  readonly now: () => AppData
  readonly profile: LocaleProfile
  readonly strings: UiStrings
  readonly today: () => IsoDay
  /** The person's own words, their files, and the requests looked at. */
  readonly said: Said
  /** What they have just asked, and nothing before it. */
  readonly asked: () => string
  readonly files: ReadonlyMap<string, GivenFile>
  readonly cards: Pick<ReadonlyMap<string, Card>, 'get'>
  /** Cards somebody has said yes to, and what each one became. */
  readonly saved: ReadonlyMap<string, string>
  /** Holds words somebody sent as if they were a file, and says which. */
  readonly wordsOf: (text: string) => string
  /** Asks the person whether these go in Requests. False when they are there. */
  readonly askToKeep: (fileIds: readonly string[]) => boolean
  /** Saves somebody's details, and says what became of it. */
  readonly keepContact: (contact: Contact, customerId?: string) => Promise<string>
  readonly nextId: () => string
  /** Puts it in front of the person. `instead` is one it takes the place of. */
  show(card: Card, instead?: string): void
}

/** Which draft, in words: whose it is and what is first on it. It has no number until it is issued. */
export function draftName({ customerId, lineItems }: DocumentRecord, customers: AppData['customers']): string {
  const what = lineItems[0]?.description ?? ''
  return [customers.find(({ id }) => id === customerId)?.name, what.length > 40 ? `${what.slice(0, 40).trimEnd()}…` : what].filter(Boolean).join(' · ')
}

/** A number as people say it: capitals, dashes and leading noughts aside. */
const numberKey = (text: string): string => (text.toLowerCase().match(/[a-z]+|\d+/g) ?? []).map((part) => part.replace(/^0+(?=\d)/, '')).join('-')

/** The model is told, and can put it right. */
export class NotLikeThat extends Error {}

/** Which one it is is checked against the list by `tools.ts` before it is run. */
export type Tools = Readonly<Record<string, (input: never) => unknown>>

export const MOST = 30

/** What every tool needs to know, asked of the records as they are now. */
export function lookingAt(bench: Bench) {
  const { profile, strings } = bench
  /** Part numbers in the business's own records are real as well, though their prices are not anybody's word. */
  const known = new Said()

  const referenceOf = (document: DocumentRecord): string => {
    const { documents, company } = bench.now()
    return shownReference({ documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() }, document).text
  }
  const statusOf = (document: DocumentRecord): string => {
    const { creditNotes, documents } = bench.now()
    const status = displayStatus(document, paymentsKnown(bench.now()), bench.today(), creditNotes, documents)
    return strings.statuses[status] ?? status
  }
  const find = <T extends { readonly id: string }>(rows: readonly T[], id: string, what: string): T => {
    const row = rows.find((each) => each.id === id)
    if (row === undefined) throw new NotLikeThat(`There is no ${what} with the id ${id}. Look for it with search_records.`)
    return row
  }
  /** By its id, or by the number people call it by: `INV-12` is `INV-0012`. */
  const numbered = (text: string): DocumentRecord[] => {
    const asked = numberKey(text)
    return !/\d/.test(asked) ? [] : bench.now().documents.filter((each) => each.status !== 'draft' && (numberKey(referenceOf(each)) === asked || (/^\d+$/.test(asked) && numberKey(referenceOf(each)).split('-').at(-1) === asked)))
  }
  const findDocument = (id: string, what: string): DocumentRecord => {
    const { documents } = bench.now()
    const [one, ...more] = documents.some((each) => each.id === id) ? [] : numbered(id)
    if (more.length > 0) throw new NotLikeThat(`More than one is numbered ${id}. Look with search_records, and use the document_id.`)
    return one ?? find(documents, id, what)
  }
  const documentRow = (document: DocumentRecord) => {
    const total = shownTotalOf(document)
    return {
      document_id: document.id,
      type: displayLabels(profile, document.type, document.frozenLabels).printedTitle,
      // Every draft is offered the same next number, so it tells nobody which one is meant.
      number: document.status === 'draft' ? 'none until it is issued' : referenceOf(document),
      status: statusOf(document),
      date: document.issueDate,
      customer: customerNames(bench.now().customers).get(document.customerId ?? ''),
      total: total === null ? undefined : formatMoney(total),
    }
  }
  const owedOn = (document: DocumentRecord): Money | null =>
    document.type !== 'invoice' || document.status === 'draft' || document.status === 'void' || paymentsKnown(bench.now()) === null
      ? null
      : invoiceOutstanding(document.id, totalOf(document), bench.now().payments, bench.now().creditNotes)
  const balancesOf = (id: string) => {
    const { documents, payments, creditNotes } = bench.now()
    return customerBalances(id, billedInvoices(documents), payments, creditNotes)
  }
  const currency = (): string => {
    const { company } = bench.now()
    if (company === null) throw new NotLikeThat('There is no business set up yet.')
    return company.currency
  }
  const day = (text: string | undefined): IsoDay | undefined => {
    if (text !== undefined && parseIsoDay(text) === null) throw new NotLikeThat(`${text} is not a day. Write it as YYYY-MM-DD.`)
    return text
  }

  /** Purchase orders opened in this conversation, the last one last. */
  const ordersRead: string[] = []

  return { known, ordersRead, referenceOf, statusOf, find, findDocument, numbered, documentRow, owedOn, balancesOf, currency, day }
}
export type Looking = ReturnType<typeof lookingAt>
