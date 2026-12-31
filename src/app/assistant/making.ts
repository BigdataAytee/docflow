/**
 * The tools that make something. Each one puts a card in front of the person
 * and writes nothing: that takes their tap (`save.ts`).
 */
import { inTheBook } from '../../domain/customers/former'
import { isOrder, together } from '../../domain/requests/order'
import type { Customer } from '../../data/repositories'
import { startsWith } from '../../domain/documents/quotationNote'
import { onUsual } from '../../features/documents/onPaper'
import { type DocumentType, QUANTITY_SCALE, carriesMoney } from '../../domain/documents/types'
import { label } from '../../domain/locale/profile'
import { type Card, type DocumentCard, addressOf } from '../../features/assistant/cards'
import { tidy } from '../../features/contacts/contact'
import { Said } from '../../features/assistant/said'
import { customerNamed, matchCustomer } from '../../features/requests/ingest'
import { customerPath, documentPath, editDocumentPath, listPath, requestPath, settingsPath, ANALYTICS, CUSTOMERS, DELIVERIES, JOBS, REQUESTS } from '../paths'
import { ON_SCREEN } from './claims'
import { billingAt } from './billing'
import { type Bench, type Looking, type Tools, NotLikeThat } from './bench'
import { type Contact, type Drafting, type LineInput, type TaxInput, type TermsInput, SHOWN } from './drafting'

interface DocumentInput extends TermsInput, TaxInput {
  readonly type: DocumentType
  readonly customer_id?: string
  readonly new_customer?: Contact
  readonly lines: readonly LineInput[]
  readonly markup_percent?: number
  readonly discount_percent?: number
  readonly template?: string
  readonly file_ids?: readonly string[]
  readonly request_id?: string
  readonly replaces_card?: string
  readonly full_wording?: boolean
}

/** Whoever in the book has every word of the name that was said: "Okoro" is in "Okoro and Sons". */
const FEW = 4
const nearly = (name: string, customers: readonly Customer[]): readonly Customer[] => {
  const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const said = words(name)
  return said.length === 0 ? [] : inTheBook(customers).filter((each) => said.every((word) => words(each.name).includes(word))).slice(0, FEW)
}

export function makingTools(bench: Bench, looking: Looking, drafting: Drafting): Tools {
  const { profile } = bench
  const { find, findDocument, documentRow, currency } = looking
  const { orderFor, asOrdered, addressed, buyerOf } = billingAt(bench, looking)
  const { lineFrom, ratePpm, taxesFrom, taxInWords, designOnly, markedUp, termsFrom, customerFrom, contactSaid, addressFrom, draftAt, showDocument } = drafting
  return {
    create_document: (input: DocumentInput) => {
      const { type, customer_id, new_customer, lines, markup_percent, discount_percent, template, file_ids, request_id, replaces_card, full_wording } = input
      designOnly(template)
      const { customers, documents } = bench.now()
      const before = replaces_card === undefined ? undefined : bench.cards.get(replaces_card)
      if (replaces_card !== undefined && before?.kind !== 'document') throw new NotLikeThat(`${replaces_card} is not a card with a document on it.`)
      if (replaces_card !== undefined && bench.saved.has(replaces_card))
        throw new NotLikeThat(`${replaces_card} is saved already. Change it with change_document, or leave out replaces_card to make another.`)
      if (lines.length === 0) throw new NotLikeThat('A document needs at least one line.')
      const notes: string[] = []
      const held = customers.find(({ id }) => id === customer_id)
      // An id that is nobody's is as often as not the name that was said, put in the wrong place.
      const named = new_customer ?? ((customer_id ?? '').trim() === '' ? undefined : { name: customer_id ?? '' })
      const files = file_ids ?? (before?.kind === 'document' ? before.fileIds : [])
      for (const id of files) if (!bench.files.has(id)) throw new NotLikeThat(`There is no file ${id}.`)
      const answered = request_id ?? (before?.kind === 'document' ? before.requestId : undefined)
      const answers = answered === undefined ? undefined : find(together(bench.now()), answered, 'request')
      const billed = orderFor({ request_id: answered, buyer_reference: input.buyer_reference, fileIds: files, name: held?.name ?? named?.name, items: lines.map(({ description }) => description) })
      // What is on their own order has been said.
      if (billed !== undefined) for (const each of [billed.words, billed.number]) if (each !== '') bench.said.add(each)
      const theirs = customers.find(({ id }) => id === billed?.order?.customerId)
      const orderedBy = billed === undefined ? undefined : buyerOf(billed)
      if (billed !== undefined && orderedBy !== undefined) bench.said.add(orderedBy)
      const who = held !== undefined ? { held } : named !== undefined ? customerFrom(named, notes) : theirs !== undefined ? { held: theirs } : orderedBy === undefined ? undefined : customerFrom({ name: orderedBy }, notes)
      if (who === undefined) notes.push('It names no customer.')
      const near = who === undefined || 'held' in who ? [] : nearly(who.made.name, customers)
      if (near.length > 0)
        notes.push(`${who !== undefined && 'made' in who ? who.made.name : ''} is taken as somebody new. In the book there is ${near.map((each) => `${each.name} (customer_id ${each.id})`).join(' and ')}. Unless they have said already, ask in one question which they mean, and put it right with change_document customer_id.`)
      // An order is linked to its bill, and to nothing else that is made of it.
      const isBill = type === 'invoice'
      const request = isBill ? (billed?.order?.id ?? answers?.id) : answers === undefined || isOrder(answers) ? undefined : answers.id
      const bill = documents.find(({ id, status }) => id === billed?.order?.quotationId && status !== 'void')
      if (isBill && bill !== undefined) notes.push(`That order has a ${label(profile, 'invoice')} already (document_id ${bill.id}). Say so: this would be a second one.`)
      if (answers !== undefined && !isOrder(answers) && answers.quotationId !== undefined)
        notes.push(`That request has a ${label(profile, 'quotation')} already. This one would take its place on it; the other stays in the list.`)
      const to = who === undefined ? {} : 'held' in who ? { customerId: who.held.id } : { newCustomer: who.made }
      const kept = before?.kind === 'document' ? before.customerAddress : undefined
      const [now, then] = [addressOf(to, customers), before?.kind === 'document' ? addressOf(before, customers) : null]
      const given = taxInWords(input, type, notes)
      const started = startsWith(bench.now().company, type)
      const card: DocumentCard = {
          kind: 'document',
          id: '',
          type,
          currency: currency(),
          lines: lines.map((line) => lineFrom(line, notes, full_wording, files.length > 0 || request !== undefined)),
          markupPpm: markup_percent === undefined ? 0 : ratePpm(markup_percent, 'markup'),
          issueDate: bench.today(),
          fileIds: files,
          ...to,
          // Typed on the card this one takes the place of, for the same customer.
          ...(kept !== undefined && now?.wanted === true && now.name === then?.name ? { customerAddress: kept } : {}),
          ...addressFrom(input.customer_address, to),
          ...started,
          ...taxesFrom(given, { type }),
          ...termsFrom(input.buyer_reference === undefined && billed !== undefined && billed.number !== '' ? { ...given, buyer_reference: billed.number } : given, { type, ...(started.terms === undefined ? {} : { terms: started.terms }) }),
          ...(discount_percent === undefined || discount_percent === 0 ? {} : { discountRatePpm: ratePpm(discount_percent, 'discount') }),
          ...(template === undefined ? onUsual(bench.now().company) : { templateId: template }),
          ...(request === undefined ? {} : { requestId: request }),
      }
      return showDocument(
        billed === undefined ? card : addressed(asOrdered(card, billed, notes), billed),
        // A delivery carries no money, so a line without a price is not short of one (§G).
        carriesMoney(type) ? notes : notes.filter((note) => !note.includes('price')),
        replaces_card,
      )
    },

    create_request: ({ file_ids = [], words = '' }: { file_ids?: string[]; words?: string }) => {
      if (words.trim() !== '' && !bench.said.words(words)) throw new NotLikeThat('Those are not the words the person gave. Copy them exactly, all of them.')
      const ids = [...file_ids, ...(words.trim() === '' ? [] : [bench.wordsOf(words.trim())])]
      if (ids.length === 0) throw new NotLikeThat('Say which files, or give the words.')
      for (const id of ids) if (!bench.files.has(id)) throw new NotLikeThat(`There is no file ${id}.`)
      return { status: bench.askToKeep(ids) ? 'The app is asking the person, over the chat, and showing the number on it to be checked. It is NOT saved until they say yes. Do not ask as well.' : 'It is in Requests already.' }
    },

    add_customer: (input: Contact & { readonly contact_person?: string; readonly role?: string; readonly customer_id?: string; readonly is_new?: boolean }) => {
      // Only what was said of them, whether they are in the book already or not.
      const { customers } = bench.now()
      const held = input.customer_id === undefined ? undefined : find(customers, input.customer_id, 'customer')
      const near = held === undefined && input.is_new !== true ? matchCustomer(input.name, customers) : undefined
      if (near !== undefined && customerNamed(input.name, customers) === undefined)
        throw new NotLikeThat(`${near.name} (customer_id ${near.id}) is in the book. If that is who it is, call this again with that customer_id. If the person said it is somebody else, with is_new. If you cannot tell, ask them.`)
      const { name, ...said } = contactSaid(input)
      const person = [input.contact_person, input.role].filter((each) => each !== undefined && bench.said.words(each)).join(', ')
      return bench.keepContact(tidy({ ...said, ...(input.kind === 'person' ? { name } : { company: name }), ...(person === '' ? {} : { role: person }) }), held?.id)
    },

    add_line_items: ({ draft_id, lines, full_wording }: { draft_id: string; lines: LineInput[]; full_wording?: boolean }) => {
      const { card, instead } = draftAt(draft_id)
      const notes: string[] = []
      return showDocument({ ...card, lines: [...card.lines, ...lines.map((line) => lineFrom(line, notes, full_wording))] }, notes, instead)
    },

    apply_markup_or_discount: ({ draft_id, markup_percent, discount_percent }: { draft_id: string; markup_percent?: number; discount_percent?: number }) => {
      if (markup_percent === undefined && discount_percent === undefined) throw new NotLikeThat('Say the markup or the discount.')
      const { card, instead } = draftAt(draft_id)
      const { discountRatePpm: _before, ...rest } = card
      const discount = discount_percent === undefined ? card.discountRatePpm : ratePpm(discount_percent, 'discount')
      return showDocument(
        {
          ...rest,
          ...(discount === undefined ? {} : { discountRatePpm: discount }),
          ...(markup_percent === undefined ? {} : markedUp(card, ratePpm(markup_percent, 'markup'))),
        },
        [],
        instead,
      )
    },

    set_terms: ({ draft_id, template, ...terms }: TermsInput & { draft_id: string; template?: string }) => {
      const { card, instead } = draftAt(draft_id)
      designOnly(template)
      return showDocument({ ...card, ...termsFrom(terms, card), ...addressFrom(terms.customer_address, card), ...(template === undefined ? {} : { templateId: template }) }, [], instead)
    },

    make_pdf: ({ document_id }: { document_id: string }) => {
      // Somebody else's paper is shown as it came.
      const request = together(bench.now()).find(({ id }) => id === document_id)
      if (request !== undefined) {
        bench.show({ kind: 'pages', id: bench.nextId(), requestId: request.id })
        return { status: ON_SCREEN }
      }
      const document = findDocument(document_id, 'saved document')
      bench.show({ kind: 'pdf', id: bench.nextId(), documentId: document.id })
      return { status: ON_SCREEN }
    },

    link_to_request: ({ document_id, request_id }: { document_id: string; request_id: string }) => {
      const { requests } = bench.now()
      const document = findDocument(document_id, 'saved document')
      if (document.type !== 'quotation') throw new NotLikeThat(`Only a ${label(profile, 'quotation')} answers a request.`)
      const request = find(requests, request_id, 'request')
      const card: Card = { kind: 'link', id: bench.nextId(), documentId: document.id, requestId: request.id }
      bench.show(card)
      return { card: card.id, ...(request.quotationId === undefined ? {} : { note: 'It has one already, which this would take the place of.' }), status: SHOWN }
    },

    draft_reply_email: ({ document_id, subject, body }: { document_id: string; subject: string; body: string }) => {
      const document = findDocument(document_id, 'saved document')
      const { company, customers } = bench.now()
      const real = new Said()
      const row = documentRow(document)
      const customer = customers.find(({ id }) => id === document.customerId)
      for (const text of [
        row.number, row.date, row.total, document.validUntil, document.dueDate, document.terms, company?.phone, company?.email, company?.address,
        customer?.phone, customer?.address, ...document.lineItems.flatMap((line) => [line.description, String(line.quantityMilli / QUANTITY_SCALE)]),
      ])
        if (text !== undefined) real.add(text)
      const strange = real.madeUp(`${subject} ${body}`).filter((word) => bench.said.madeUp(word).length > 0)
      if (strange.length > 0) throw new NotLikeThat(`${strange.join(', ')} is not on the document or in anything the person said. Copy figures as they are, or leave them out.`)
      bench.show({ kind: 'email', id: bench.nextId(), documentId: document.id, subject, body })
      return { status: 'The person can see it, change it and send it. It is not sent.' }
    },

    show_screen: ({ screen, id = '' }: { screen: string; id?: string }) => {
      const { customers, requests } = bench.now()
      const paths: Readonly<Record<string, () => string>> = {
        document: () => documentPath(findDocument(id, 'saved document').id),
        edit_draft: () => {
          const document = findDocument(id, 'draft')
          return document.status === 'draft' ? editDocumentPath(document.id) : documentPath(document.id)
        },
        customer: () => customerPath(find(customers, id, 'customer').id),
        request: () => requestPath(find(requests, id, 'request').id),
        requests: () => REQUESTS,
        quotations: () => listPath('quotation'),
        invoices: () => listPath('invoice'),
        receipts: () => listPath('receipt'),
        waybills: () => listPath('waybill'),
        deliveries: () => DELIVERIES,
        jobs: () => JOBS,
        customers: () => CUSTOMERS,
        analytics: () => ANALYTICS,
        saved_items: () => settingsPath('items'),
        business_details: () => settingsPath('company'),
        payment_details: () => settingsPath('payment'),
        tax: () => settingsPath('tax'),
      }
      bench.show({ kind: 'screen', id: bench.nextId(), path: paths[screen]?.() ?? '/', screen })
      return { status: 'The person has a button to it.' }
    },
  }
}
