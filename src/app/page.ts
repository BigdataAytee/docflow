/**
 * A record as the page it prints on: the one composition behind a document's
 * own screen, the assistant's cards and every PDF, so they cannot disagree.
 */
import type { Payment } from '../data/repositories'
import type { DocumentRecord } from '../data/repositories/types'
import { asFollowing, leftAfter, serialsOf } from '../domain/deliveries/ledger'
import type { IsoDay } from '../domain/dates/calendar'
import type { UiStrings } from '../domain/locale/data/strings'
import { particularsOf } from '../domain/documents/particulars'
import { displayLabels, type LocaleProfile } from '../domain/locale/profile'
import { composableOf, composeOptionsOf, designOf, draftOf, type Design } from '../features/documents/composition'
import { madeFrom } from '../features/documents/onPaper'
import { offeredReference } from '../features/documents/draftReference'
import type { ComposableDocument, ComposeOptions } from '../pdf/compose'
import { sentenceCase, shareFileName } from '../share/text'
import type { SharedFile } from '../share/port'
import { deviceId } from './device'
import type { AppData } from './store'

export interface PageContext {
  readonly profile: LocaleProfile
  readonly strings: UiStrings
  /** Only reached by a draft with no day of its own: an issued one froze its day (§M). */
  readonly today: IsoDay
}

export interface Page {
  /** What it is saved as: the buyer's own number for it, where there is one. */
  readonly fileName: string
  readonly document: ComposableDocument
  readonly design: Design
  readonly composeOptions: Omit<ComposeOptions, 'profile'>
}

/**
 * The payment a receipt is evidence of (§E, §I). READ from the ledger, never
 * worked out (Rule #3): one with no payment behind it prints no evidence.
 */
function evidenceOf(record: DocumentRecord, payments: readonly Payment[]) {
  if (record.type !== 'receipt' || record.paymentId === undefined) return undefined
  const paid = payments.find((payment) => payment.id === record.paymentId)
  if (paid === undefined) return undefined
  return { amount: paid.amount, at: paid.paidAt, ...(paid.method === undefined ? {} : { method: paid.method }) }
}

export function pageOf(
  data: Pick<AppData, 'company' | 'customers' | 'documents' | 'payments' | 'assets' | 'requests' | 'orders'>,
  record: DocumentRecord,
  { profile, strings, today }: PageContext,
): Page {
  const { company, customers, documents, payments, assets } = data
  const design = designOf(record, company)
  const payment = evidenceOf(record, payments)
  const againstReference =
    record.type === 'receipt' && record.linkedInvoiceId !== undefined
      ? (documents.find((row) => row.id === record.linkedInvoiceId)?.issuedReference ?? undefined)
      : undefined
  return {
    design,
    fileName: fileNameOf(data, record, profile),
    composeOptions: composeOptionsOf({ company, design, strings, assets }),
    document: composableOf({
      draft: draftOf(record),
      design,
      company,
      customer: customers.find((row) => row.id === record.customerId),
      profile,
      reference: record.issuedReference,
      // The number a draft would get, the same one the builder shows (§M).
      suggestedReference: offeredReference(
        { documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() },
        record.type,
      ),
      status: record.status,
      frozenLabels: record.frozenLabels,
      today,
      serials: serialsOf(documents, record, record.lineItems),
      // An issued one says what it said that day (Rule #5); a draft, what is true now.
      stillToFollow:
        record.type !== 'waybill' ? undefined : record.status === 'draft' ? asFollowing(leftAfter(documents, record, record.lineItems)) : record.stillToFollow,
      ...(payment === undefined ? {} : { payment }),
      ...(againstReference === undefined ? {} : { againstReference }),
    }),
  }
}

/** The number the buyer calls it by: on the request or order it answers, else on itself, else on what it was made from. */
export function buyersNumber(data: Pick<AppData, 'documents' | 'requests' | 'orders'>, record: DocumentRecord): string | undefined {
  const seen = new Set<string>()
  for (let at: DocumentRecord | undefined = record; at !== undefined && !seen.has(at.id); ) {
    const { id, terms }: DocumentRecord = at
    seen.add(id)
    const [answered] = [...data.orders, ...data.requests].filter(({ quotationId }) => quotationId === id)
    const number = answered?.buyerReference?.trim() || particularsOf(terms).order
    if (number) return number
    const from: string | undefined = madeFrom(at)
    at = data.documents.find((row) => row.id === from)
  }
  return undefined
}
/** `RFQ-0042-Quotation.pdf`: their number, and which paper it is, so that one's bill does not take the name of another's. */
export function fileNameOf(data: Pick<AppData, 'documents' | 'requests' | 'orders'>, record: DocumentRecord, profile: LocaleProfile): string {
  const number = buyersNumber(data, record)
  if (number === undefined) return shareFileName(record.issuedReference, 'document')
  const { printedTitle, language } = displayLabels(profile, record.type, record.frozenLabels)
  return shareFileName(`${number} ${sentenceCase(printedTitle, language)}`, 'document')
}

/** Its PDF, drawn on this device: the one way there is, for its own screen and for the chat. */
export async function pdfOf(page: Page, record: DocumentRecord, { profile, strings }: PageContext): Promise<SharedFile> {
  const [{ makePdf }, { documentSheets }] = await Promise.all([import('../pdf/file/paper'), import('../features/documents/LivePreview')])
  const { document, design, composeOptions } = page
  return {
    name: page.fileName,
    mimeType: 'application/pdf',
    bytes: await makePdf({
      // The word the page itself has on it (Rule #5).
      title: `${displayLabels(profile, record.type, record.frozenLabels).printedTitle} ${record.issuedReference ?? ''}`.trim(),
      sheets: documentSheets(
        { document, templateId: design.templateId, composeOptions, brandColour: design.brandColour },
        profile,
        strings.common.next,
      ),
    }),
  }
}
