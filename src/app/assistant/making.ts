/**
 * The tools that make something. Each one puts a card in front of the person
 * and writes nothing: that takes their tap (`save.ts`).
 */
import { onUsual } from '../../features/documents/onPaper'
import { designsFor } from '../../pdf/templates'
import { addDays,  } from '../../domain/dates/calendar'
import { type DocumentType, QUANTITY_SCALE, carriesMoney } from '../../domain/documents/types'
import { label } from '../../domain/locale/profile'
import { money, percentToPpm } from '../../domain/money/money'
import { regionProfile } from '../../features/settings/region'
import { typedMinor } from '../../domain/money/typed'
import { lineDescription, unspecified } from '../../domain/requests/naming'
import { type Card, type CardLine, type DocumentCard, type NewCustomer, type PastPrice, addressOf, draftFrom } from '../../features/assistant/cards'
import { Said } from '../../features/assistant/said'
import { formatMoney } from '../../features/customers/formatMoney'
import { customerNamed } from '../../features/requests/ingest'
import { shownTotalOf,  } from '../derive'
import { customerPath, documentPath, editDocumentPath, listPath, requestPath, settingsPath, ANALYTICS, CUSTOMERS, DELIVERIES, REQUESTS } from '../paths'
import { type Part, pastPrices, priceAt } from './past'

import { type Bench, type Looking, type Tools, NotLikeThat } from './bench'

interface LineInput extends Part {
  readonly description: string
  readonly quantity?: number
  readonly unit?: string
  readonly unit_price?: string
  readonly price_from_document?: string
  readonly price_from_line?: string
}
interface TermsInput {
  readonly buyer_reference?: string
  readonly delivery_place?: string
  readonly delivery_time?: string
  readonly availability?: string
  readonly vat_note?: string
  readonly other_terms?: readonly string[]
  readonly valid_days?: number
  readonly due_date?: string
  readonly customer_address?: string
}
interface Contact {
  readonly name: string
  readonly kind?: string
  readonly phone?: string
  readonly email?: string
  readonly address?: string
}
interface DocumentInput extends TermsInput {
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

const SHOWN = 'The person can see it. It is NOT saved until they press the button on it.'

export function makingTools(bench: Bench, looking: Looking): Tools {
  const { profile, strings } = bench
  const { known, referenceOf, find, documentRow, currency, day } = looking
  const isKnown = (word: string): boolean => bench.said.words(word) || known.words(word)
  const isKnownPlace = (place: string): boolean => bench.said.place(place) || known.place(place)

  const lineFrom = (input: LineInput, notes: string[], inFull = false, isEnquiry = false): CardLine => {
    const description = lineDescription({
      description: inFull ? input.description : unspecified(input.description, isEnquiry),
      quantityMilli: 0,
      ...(input.part_number === undefined ? {} : { itemNumber: input.part_number }),
    })
    const strange = bench.said.madeUp(description).filter((word) => !known.words(word))
    if (strange.length > 0)
      throw new NotLikeThat(`${strange.join(', ')} is not in anything the person sent or in the records. Write part numbers and figures exactly as they are in the source.`)
    const { quantity, unit } = input
    const quantityMilli = quantity === undefined ? QUANTITY_SCALE : Math.round(quantity * QUANTITY_SCALE)
    if (quantityMilli <= 0) throw new NotLikeThat(`${description}: the quantity must be more than nothing. Leave it out when the source does not say.`)
    const unsure = quantity === undefined || !bench.said.number(quantity)
    if (unsure) notes.push(`${description}: nobody gave ${quantity === undefined ? 'a quantity' : `the quantity ${quantity}`}, so the person is asked to check it.`)

    const data = bench.now()
    let from: PastPrice | undefined
    let baseMinor: number | undefined
    if (input.price_from_document !== undefined) {
      from = priceAt(data, currency(), input.price_from_document, input.price_from_line ?? '', referenceOf)
      if (from === undefined) notes.push(`${description}: there is no past price at that document_id and line_id, so it is blank.`)
      baseMinor = from?.unitPriceMinor
    } else if (input.unit_price !== undefined) {
      const minor = typedMinor(input.unit_price, currency())
      if (minor === null || minor < 0 || !bench.said.number(Number(input.unit_price.replace(/,/g, ''))))
        notes.push(`${description}: nobody gave the price ${input.unit_price}, so it is left blank.`)
      else baseMinor = minor
    }
    const offer = baseMinor === undefined ? pastPrices(data, currency(), { ...input }, referenceOf)[0] : undefined
    if (baseMinor === undefined) notes.push(offer === undefined ? `${description}: no price, and none quoted before.` : `${description}: no price. The card offers ${formatMoney(money(currency(), offer.unitPriceMinor))}, from ${offer.reference}.`)
    return {
      id: `line_${crypto.randomUUID()}`,
      description,
      quantityMilli,
      ...(unsure ? { quantityUnsure: true } : {}),
      ...(unit === undefined || unit === '' ? {} : { unit }),
      ...(baseMinor === undefined ? {} : { baseMinor }),
      ...(from === undefined ? {} : { from }),
      ...(offer === undefined ? {} : { offer }),
    }
  }

  const ratePpm = (percent: number, what: string): number => {
    if (percent !== 0 && !bench.said.number(percent)) throw new NotLikeThat(`Nobody asked for a ${what} of ${percent}%. Ask the person.`)
    if (percent < 0 || (what === 'discount' && percent > 100)) throw new NotLikeThat(`A ${what} of ${percent}% cannot be given.`)
    return percentToPpm(percent)
  }

  /** VAT, GST, TVA: what the tax is called where this business is. */
  const taxName = (): string => {
    try {
      return regionProfile(bench.now().company?.localeRegion ?? '').taxLabel
    } catch {
      return strings.settings.tax
    }
  }

  /** A letterhead is one business's own: nobody else is given it, whatever they call it. */
  const designOnly = (template: string | undefined): void => {
    if (template !== undefined && !designsFor(bench.now().company).some(({ id }) => id === template))
      throw new NotLikeThat(`This business has no design called ${template}. Leave template out, and say so.`)
  }

  /** A term said again takes the place of the one before it; the rest stay as they are. */
  const termsFrom = (input: TermsInput, card: Pick<DocumentCard, 'terms' | 'type'>): Partial<DocumentCard> => {
    const words = strings.assistant.terms
    const figures = [input.delivery_time, input.availability, input.vat_note, ...(input.other_terms ?? [])]
    for (const [text, isSaid] of [[input.buyer_reference, isKnown], [input.delivery_place, isKnownPlace]] as const)
      if (text !== undefined && !isSaid(text)) throw new NotLikeThat(`"${text}" is not in anything the person sent. Write it as it is in the source, or leave it out.`)
    const strange = figures.flatMap((text) => (text === undefined ? [] : bench.said.madeUp(text)))
    if (strange.length > 0) throw new NotLikeThat(`Nobody said ${strange.join(', ')}. Leave those terms out.`)
    const lines = (card.terms ?? '').split('\n').filter((line) => line.trim() !== '')
    const put = (name: string, value: string | undefined): void => {
      if (value === undefined || value.trim() === '') return
      const line = `${name}: ${value.trim()}`
      const at = lines.findIndex((each) => each.startsWith(`${name}: `))
      if (at === -1) lines.push(line)
      else lines[at] = line
    }
    put(words.reference, input.buyer_reference)
    if (card.type !== 'waybill') put(words.place, input.delivery_place)
    put(words.time, input.delivery_time)
    put(words.availability, input.availability)
    put(taxName(), input.vat_note)
    for (const other of input.other_terms ?? []) if (other.trim() !== '' && !lines.includes(other.trim())) lines.push(other.trim())
    const { valid_days: days } = input
    if (days !== undefined && (days < 1 || !bench.said.days(days))) throw new NotLikeThat(`Nobody said it stands for ${days} days. Leave it out.`)
    const due = day(input.due_date)
    return {
      ...(lines.length === 0 ? {} : { terms: lines.join('\n') }),
      ...(days === undefined ? {} : { validUntil: addDays(bench.today(), days) }),
      ...(due === undefined ? {} : { dueDate: due }),
      ...(card.type === 'waybill' && input.delivery_place !== undefined ? { deliveryAddress: input.delivery_place } : {}),
    }
  }

  /**
   * Nobody has to be in the book, or in any record, to be written to. The name
   * is one that was said; a phone or an address that nobody said is left off.
   */
  const customerFrom = (given: Contact, notes: string[] = []): { readonly held: { readonly id: string; readonly name: string } } | { readonly made: NewCustomer } => {
    const held = customerNamed(given.name, bench.now().customers)
    if (held !== undefined) return { held }
    const { name } = given
    if (!bench.said.name(name)) throw new NotLikeThat(`Nobody said "${name}". Call them exactly what the person called them. They need not be in the records.`)
    const isSaid = (text: string | undefined, said: (text: string) => boolean): string | undefined => {
      if (text === undefined || text.trim() === '' || said(text)) return text?.trim() === '' ? undefined : text
      notes.push(`Nobody gave "${text}" for ${name}, so it is left off.`)
      return undefined
    }
    const phone = isSaid(given.phone, (text) => bench.said.words(text))
    const email = isSaid(given.email, (text) => bench.said.words(text))
    const address = isSaid(given.address, (text) => bench.said.place(text))
    return {
      made: {
        name: name.trim(),
        kind: given.kind === 'person' ? 'person' : 'company',
        ...(phone === undefined ? {} : { phone }),
        ...(email === undefined ? {} : { email }),
        ...(address === undefined ? {} : { address }),
      },
    }
  }

  /** A card shown before, or a saved draft, to be changed. */
  const draftAt = (id: string): { card: DocumentCard; instead?: string } => {
    const held = bench.cards.get(id)
    if (held !== undefined && held.kind !== 'document') throw new NotLikeThat(`${id} is not a document.`)
    const recordId = bench.saved.get(id) ?? id
    if (held !== undefined && recordId === id) return { card: held, instead: id }
    const record = find(bench.now().documents, recordId, 'card or draft')
    if (record.status !== 'draft')
      throw new NotLikeThat('That document has been issued, and an issued document is not changed. Explain, and give them the button to it with show_screen.')
    return {
      card: {
        kind: 'document',
        id: '',
        type: record.type,
        currency: record.currency,
        markupPpm: 0,
        lines: record.lineItems.map((line) => ({
          id: line.id,
          description: line.description,
          quantityMilli: line.quantityMilli,
          kept: line,
          ...(line.unit === undefined ? {} : { unit: line.unit }),
          ...(line.unitPriceMinor === undefined ? {} : { baseMinor: line.unitPriceMinor }),
        })),
        issueDate: record.issueDate ?? bench.today(),
        fileIds: [],
        changes: record,
        ...(record.customerId === undefined ? {} : { customerId: record.customerId }),
        ...(record.validUntil === undefined ? {} : { validUntil: record.validUntil }),
        ...(record.dueDate === undefined ? {} : { dueDate: record.dueDate }),
        ...(record.deliveryAddress === undefined ? {} : { deliveryAddress: record.deliveryAddress }),
        ...(record.terms === undefined ? {} : { terms: record.terms }),
        ...(record.templateId === undefined ? {} : { templateId: record.templateId }),
        ...(record.discountRatePpm === undefined ? {} : { discountRatePpm: record.discountRatePpm }),
      },
    }
  }

  /** Their address as it was said, for somebody who has none yet. */
  const addressFrom = (said: string | undefined, card: Pick<DocumentCard, 'customerId' | 'newCustomer' | 'deliveryAddress'>): Partial<DocumentCard> => {
    if (said === undefined || said.trim() === '') return {}
    if (!isKnownPlace(said)) throw new NotLikeThat(`"${said}" is not an address anybody gave. Ask the person for it.`)
    const to = addressOf(card, bench.now().customers)
    if (to === null) throw new NotLikeThat('It names no customer yet, so there is nobody to give the address to.')
    if (!to.wanted) throw new NotLikeThat(`${to.name} has an address already. It is changed on their own page: show_screen customer.`)
    return { customerAddress: said.trim() }
  }

  const showDocument = (card: DocumentCard, about: readonly string[], instead?: string) => {
    const to = addressOf(card, bench.now().customers)
    const isAsked = to?.wanted === true && (card.customerAddress ?? '').trim() === ''
    const notes = isAsked ? [...about, `There is no address for ${to.name}. Ask the person for it, and put it on with set_terms customer_address.`] : about
    const shown = { ...card, id: bench.nextId() }
    bench.show(shown, instead)
    const total = shownTotalOf(draftFrom(shown, ''))
    return {
      card: shown.id,
      total: total === null ? 'none: nothing on it has a price' : formatMoney(total),
      ...(notes.length === 0 ? {} : { notes }),
      status: SHOWN,
    }
  }

  return {
    create_document: (input: DocumentInput) => {
      const { type, customer_id, new_customer, lines, markup_percent, discount_percent, template, file_ids, request_id, replaces_card, full_wording } = input
      designOnly(template)
      const { customers, requests } = bench.now()
      const before = replaces_card === undefined ? undefined : bench.cards.get(replaces_card)
      if (replaces_card !== undefined && before?.kind !== 'document') throw new NotLikeThat(`${replaces_card} is not a card with a document on it.`)
      if (replaces_card !== undefined && bench.saved.has(replaces_card))
        throw new NotLikeThat(`${replaces_card} is saved already. Change it with add_line_items, apply_markup_or_discount or set_terms, or leave out replaces_card to make another.`)
      if (lines.length === 0) throw new NotLikeThat('A document needs at least one line.')
      const notes: string[] = []
      const held = customers.find(({ id }) => id === customer_id)
      // An id that is nobody's is as often as not the name that was said, put in the wrong place.
      const named = new_customer ?? (customer_id === undefined ? undefined : { name: customer_id })
      const who = held !== undefined ? { held } : named === undefined ? undefined : customerFrom(named, notes)
      if (who === undefined) notes.push('It names no customer.')
      const files = file_ids ?? (before?.kind === 'document' ? before.fileIds : [])
      for (const id of files) if (!bench.files.has(id)) throw new NotLikeThat(`There is no file ${id}.`)
      const request = request_id ?? (before?.kind === 'document' ? before.requestId : undefined)
      if (request !== undefined && find(requests, request, 'request').quotationId !== undefined)
        notes.push(`That request has a ${label(profile, 'quotation')} already. This one would take its place on it; the other stays in the list.`)
      const to = who === undefined ? {} : 'held' in who ? { customerId: who.held.id } : { newCustomer: who.made }
      const kept = before?.kind === 'document' ? before.customerAddress : undefined
      const [now, then] = [addressOf(to, customers), before?.kind === 'document' ? addressOf(before, customers) : null]
      return showDocument(
        {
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
          ...termsFrom(input, { type }),
          ...(discount_percent === undefined || discount_percent === 0 ? {} : { discountRatePpm: ratePpm(discount_percent, 'discount') }),
          ...(template === undefined ? onUsual(bench.now().company) : { templateId: template }),
          ...(request === undefined ? {} : { requestId: request }),
        },
        // A delivery carries no money, so a line without a price is not short of one (§G).
        carriesMoney(type) ? notes : notes.filter((note) => !note.includes('price')),
        replaces_card,
      )
    },

    create_request: ({ file_ids }: { file_ids: string[] }) => {
      const ids = file_ids
      if (ids.length === 0) throw new NotLikeThat('Say which files.')
      for (const id of ids) if (!bench.files.has(id)) throw new NotLikeThat(`There is no file ${id}.`)
      const card: Card = { kind: 'request', id: bench.nextId(), fileIds: ids }
      bench.show(card)
      return { card: card.id, status: SHOWN }
    },

    add_customer: (input: Contact) => {
      const customer = customerFrom(input)
      if ('held' in customer) return { customer_id: customer.held.id, status: `${customer.held.name} is in the book already.` }
      const card: Card = { kind: 'customer', id: bench.nextId(), customer: customer.made }
      bench.show(card)
      return { card: card.id, status: SHOWN }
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
          ...(markup_percent === undefined ? {} : { markupPpm: ratePpm(markup_percent, 'markup') }),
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
      const document = find(bench.now().documents, document_id, 'saved document')
      bench.show({ kind: 'pdf', id: bench.nextId(), documentId: document.id })
      return { status: 'The PDF is being made. The person has a button to save or share it.' }
    },

    link_to_request: ({ document_id, request_id }: { document_id: string; request_id: string }) => {
      const { documents, requests } = bench.now()
      const document = find(documents, document_id, 'saved document')
      if (document.type !== 'quotation') throw new NotLikeThat(`Only a ${label(profile, 'quotation')} answers a request.`)
      const request = find(requests, request_id, 'request')
      const card: Card = { kind: 'link', id: bench.nextId(), documentId: document.id, requestId: request.id }
      bench.show(card)
      return { card: card.id, ...(request.quotationId === undefined ? {} : { note: 'It has one already, which this would take the place of.' }), status: SHOWN }
    },

    draft_reply_email: ({ document_id, subject, body }: { document_id: string; subject: string; body: string }) => {
      const document = find(bench.now().documents, document_id, 'saved document')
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
      const { documents, customers, requests } = bench.now()
      const paths: Readonly<Record<string, () => string>> = {
        document: () => documentPath(find(documents, id, 'saved document').id),
        edit_draft: () => {
          const document = find(documents, id, 'draft')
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
