/**
 * What happens when a person presses the button on a card, and only then.
 * A document is always saved as a draft, by the same actions the app's own
 * screens use; its total is worked out when it is issued, like any other's.
 */
import type { AssistantAction } from '../../data/assistant'
import type { DocumentRecord } from '../../data/repositories'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import type { RequestRecord } from '../../domain/requests/types'
import { type Card, type DocumentCard, draftFrom, linesOf } from '../../features/assistant/cards'
import { customerNamed } from '../../features/requests/ingest'
import type { Intake } from '../intake/Intake'
import { replacementOf, whyNotCorrected } from './correct'
import type { AppActions } from '../store'
import { isOrder, together } from '../../domain/requests/order'
import { sameDocument } from '../../domain/documents/same'
import { liveQuotationFor } from '../../domain/requests/status'
import { jobsOf } from '../useJobs'
import type { Held } from '../../features/requests/already'
import { isCalled, titleOf } from '../../domain/requests/title'

export interface Desk {
  readonly actions: AppActions
  readonly take: Intake['take']
  readonly takeText: Intake['takeText']
  readonly call: Intake['call']
  readonly homeOf: Intake['homeOf']
  /** Which request or order that file or those words are already, if any. */
  readonly alreadyIn: (fileId: string) => Held | undefined
  /** What they have written that it is called, by whichever button it is kept. */
  readonly calledSoFar: (fileIds: readonly string[]) => string | undefined
  /** The words themselves, of what was written in the chat and is no file. */
  readonly wordsOf: (id: string) => string | undefined
  readonly fileOf: (id: string) => File | undefined
  /** Which request a file was kept as. The same file is never kept twice. */
  readonly requestOfFile: Map<string, string>
  /** One conversation, so that a button pressed twice makes one document. */
  readonly conversation: string
  /** Its number, or what a draft is called while it has none. */
  readonly nameOf: (document: DocumentRecord) => string
  readonly log: (action: AssistantAction) => void
}

/** The record a card became. */
export interface Saved {
  readonly kind: 'document' | 'request' | 'customer'
  readonly id: string
  readonly name: string
}

/** It cannot be saved as it stands, and waiting will not help: said in plain words. */
export class CannotSave extends Error {
  constructor(readonly why: 'gone' | 'moved_on') {
    super(why)
    this.name = 'CannotSave'
  }
}

/** The very document is there: it is opened, unless they say they want two. */
export class MadeAlready extends Error {
  constructor(readonly document: DocumentRecord) {
    super('made_already')
    this.name = 'MadeAlready'
  }
}

/** The request's quotation, the order's bill, or one with the same lines for the same customer today. */
function madeAlready(desk: Desk, card: DocumentCard, companyId: string): DocumentRecord | undefined {
  const { documents, customers, requests, orders } = desk.actions.now()
  const [file = ''] = card.fileIds
  const held = card.requestId ?? desk.requestOfFile.get(file) ?? desk.alreadyIn(file)?.request.id
  const answers = held === undefined ? undefined : together({ requests, orders }).find(({ id }) => id === desk.homeOf(held))
  if (answers !== undefined && isOrder(answers) && card.type === 'invoice') {
    const bill = jobsOf(orders, requests, documents).work?.get(answers.id)?.invoice.document
    if (bill !== undefined) return bill
  }
  if (answers !== undefined && !isOrder(answers) && card.type === 'quotation') {
    const quotation = liveQuotationFor(answers, documents)
    if (quotation !== undefined) return documents.find(({ id }) => id === quotation.id)
  }
  const customerId = card.customerId ?? customerNamed(card.newCustomer?.name, customers)?.id
  // The answer to another enquiry is not this one's, whatever they both ask for.
  const others = new Set(answers === undefined && file === '' ? [] : together({ requests, orders }).flatMap(({ id, quotationId }) => (quotationId === undefined || id === answers?.id ? [] : [quotationId])))
  return sameDocument({ ...draftFrom(card, companyId), customerId }, documents.filter(({ id }) => !others.has(id)))
}

/** `name` is what they said it is called, '' for no number of its own. Not said, it is asked about once it is kept. */
export async function keepFiles(desk: Desk, fileIds: readonly string[], name = desk.calledSoFar(fileIds)): Promise<RequestRecord | undefined> {
  const kept = await keep(desk, fileIds)
  // Nothing said of one that has its name already takes that away.
  return kept === undefined || name === undefined || (name.trim() === '' && isCalled(kept)) ? kept : ((await desk.call(kept.id, name)) ?? kept)
}

async function keep(desk: Desk, fileIds: readonly string[]): Promise<RequestRecord | undefined> {
  const held = fileIds.map((id) => desk.requestOfFile.get(id)).find((id) => id !== undefined)
  let request = held === undefined ? undefined : together(desk.actions.now()).find(({ id }) => id === desk.homeOf(held))
  for (const id of fileIds) {
    const file = desk.fileOf(id)
    const mine = desk.requestOfFile.get(id)
    if (file === undefined || (request !== undefined && mine !== undefined && desk.homeOf(mine) === request.id)) continue
    const there = desk.alreadyIn(id)
    if (there !== undefined) request ??= there.request
    if (there?.sure === true) {
      desk.requestOfFile.set(id, there.request.id)
      continue
    }
    // The pages of one enquiry stay together: the first makes it, the rest join it.
    const words = desk.wordsOf(id)
    const [made] = words === undefined ? await desk.take([file], request?.id) : await desk.takeText(words, request?.id)
    if (made === undefined) {
      // Sent before, and in Requests already: that one is the answer, not a second.
      const print = await fingerprintOf(words === undefined ? new Uint8Array(await file.arrayBuffer()) : encodeURIComponent(words))
      const held = print === null ? undefined : together(desk.actions.now()).find(({ pages }) => pages.some((page) => page.fingerprint === print))
      if (held === undefined) throw new CannotSave('gone')
      request ??= held
      desk.requestOfFile.set(id, request.id)
      continue
    }
    request = made
    desk.requestOfFile.set(id, made.id)
    desk.log({ did: 'request_created', subjectType: 'request', subjectId: made.id, label: titleOf(made) })
  }
  return request
}

async function addCustomer(desk: Desk, customer: NonNullable<DocumentCard['newCustomer']>): Promise<Saved> {
  // Added by hand since the card was shown, or by a press that got only this far.
  const held = customerNamed(customer.name, desk.actions.now().customers)
  if (held !== undefined) return { kind: 'customer', id: held.id, name: held.name }
  const made = await desk.actions.addCustomer({ ...customer, labels: [] })
  desk.log({ did: 'customer_added', subjectType: 'customer', subjectId: made.id, label: made.name })
  return { kind: 'customer', id: made.id, name: made.name }
}

async function link(desk: Desk, document: DocumentRecord, requestId: string, customerId = document.customerId): Promise<void> {
  const linked = await desk.actions.updateRequest(desk.homeOf(requestId), (stored) => ({
    quotationId: document.id,
    ...(stored.customerId === undefined && customerId !== undefined ? { customerId } : {}),
    changedAt: new Date().toISOString(),
  }))
  if (linked === null) throw new CannotSave('gone')
  desk.log({ did: 'linked', subjectType: 'request', subjectId: requestId, label: `${desk.nameOf(document)} – ${titleOf(linked)}` })
}

/** The fields a card can change, as the draft has them. */
const changeable = ({
  lineItems, terms, validUntil, dueDate, templateId, discountRatePpm, taxRatePpm, whtRatePpm, deliveryAddress, customerId, issueDate, driverName, vehicleNumber, dispatchDate, expectedDate,
}: DocumentRecord) => ({
  lineItems, terms, validUntil, dueDate, templateId, discountRatePpm, taxRatePpm, whtRatePpm, deliveryAddress, customerId, issueDate, driverName, vehicleNumber, dispatchDate, expectedDate,
})

async function saveDocument(desk: Desk, card: DocumentCard, another: boolean): Promise<Saved> {
  const { company, documents } = desk.actions.now()
  if (company === null) throw new CannotSave('gone')
  // Only for somebody who still has none: an address in the book is not written over from here.
  const keepAddress = async (id: string | undefined): Promise<void> => {
    const address = card.customerAddress?.trim() ?? ''
    const held = desk.actions.now().customers.find((each) => each.id === id)
    if (address === '' || held === undefined || (held.address ?? '').trim() !== '') return
    await desk.actions.updateCustomer(held.id, { address })
  }
  const named = (document: DocumentRecord): Saved => ({ kind: 'document', id: document.id, name: desk.nameOf(document) })

  /** Who it is to, added to the book first when they are not in it. */
  const whoOn = async (): Promise<string | undefined> => {
    const id = card.newCustomer === undefined ? card.customerId : (await addCustomer(desk, card.newCustomer)).id
    if (id !== undefined && !desk.actions.now().customers.some((each) => each.id === id)) throw new CannotSave('gone')
    await keepAddress(id)
    return id
  }

  if (card.changes !== undefined) {
    const now = documents.find(({ id }) => id === card.changes?.id)
    // Issued, voided, thrown away or worked on since: the card is about one that is no more.
    if (now?.status !== 'draft' || JSON.stringify(changeable(now)) !== JSON.stringify(changeable(card.changes))) throw new CannotSave('moved_on')
    const draft = draftFrom(card, company.id)
    await desk.actions.updateDraft(now.id, { ...changeable(draft), lineItems: linesOf(card), customerId: await whoOn() } as Partial<DocumentRecord>)
    desk.log({ did: 'draft_changed', subjectType: 'document', subjectId: now.id, label: desk.nameOf(now) })
    return named(now)
  }

  if (card.requestId !== undefined && !together(desk.actions.now()).some(({ id }) => id === desk.homeOf(card.requestId ?? ''))) throw new CannotSave('gone')
  if (card.corrects !== undefined) {
    const { id } = card.corrects.original
    const original = documents.find((each) => each.id === id)
    // Paid, signed for or made again since: a copy now would be a second one.
    if (original === undefined || original.status === 'draft' || replacementOf(original, documents) !== undefined || whyNotCorrected(original, desk.actions.now()) !== null) throw new CannotSave('moved_on')
  }
  if (card.corrects === undefined && !another) {
    const there = madeAlready(desk, card, company.id)
    if (there !== undefined) throw new MadeAlready(there)
  }
  const customerId = await whoOn()
  const request = card.requestId ?? (await keepFiles(desk, card.fileIds))?.id

  const { id: _card, companyId: _company, issuedReference: _none, frozenLabels: _yet, customerId: _shown, ...draft } = draftFrom(card, company.id, company.defaultSignatureAssetId)
  const made = await desk.actions.createDraftWithKey(
    { ...draft, status: 'draft', ...(customerId === undefined ? {} : { customerId }) },
    `assistant:${desk.conversation}:${card.id}`,
  )
  desk.log({ did: 'draft_created', subjectType: 'document', subjectId: made.id, label: desk.nameOf(made) })
  // Only a quotation answers an enquiry; an invoice made from one is not its quotation.
  // An order's link is to its bill.
  const answers = together(desk.actions.now()).find(({ id }) => request !== undefined && id === desk.homeOf(request))
  if (request !== undefined && answers !== undefined && card.type === (isOrder(answers) ? 'invoice' : 'quotation')) await link(desk, made, request)
  return named(made)
}

/** `another` is that they were told one is there, and want this as well. */
export async function saveCard(desk: Desk, card: Card, another = false): Promise<Saved | null> {
  switch (card.kind) {
    case 'document':
      return saveDocument(desk, card, another)
    case 'link': {
      const document = desk.actions.now().documents.find(({ id }) => id === card.documentId)
      if (document === undefined || document.status === 'void') throw new CannotSave('gone')
      await link(desk, document, card.requestId)
      const request = desk.actions.now().requests.find(({ id }) => id === card.requestId)
      return { kind: 'request', id: card.requestId, name: request === undefined ? '' : titleOf(request) }
    }
    // Nothing to save: they are made, read or opened where they stand.
    case 'pdf':
    case 'pages':
    case 'prices':
    case 'email':
    case 'screen':
      return null
  }
}
