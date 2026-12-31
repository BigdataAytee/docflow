/**
 * What making a document and changing one have in common: lines, terms, people
 * and addresses checked against what was really said, and the card shown.
 */

import { askedFor } from './askedFor'
import type { DocumentRecord } from '../../data/repositories'
import { onUsual } from '../../features/documents/onPaper'
import { designsFor } from '../../pdf/templates'
import { addDays } from '../../domain/dates/calendar'
import { QUANTITY_SCALE, carriesMoney } from '../../domain/documents/types'
import { quotationNote, saysTax } from '../../domain/documents/quotationNote'
import { linesIn, mentions, named, SAYS, type Says, span, withLine } from '../../domain/documents/terms'
import { money, percentToPpm } from '../../domain/money/money'
import { typedMinor } from '../../domain/money/typed'
import { partNumberOf } from '../../domain/requests/partNumber'
import { described, nameOf, unspecified } from '../../domain/requests/naming'
import { type CardLine, type DocumentCard, type NewCustomer, type PastPrice, addressOf, draftFrom } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { customerNamed } from '../../features/requests/ingest'
import { regionProfile } from '../../features/settings/region'
import { shownTotalOf } from '../derive'
import { Said } from '../../features/assistant/said'
import { type Bench, type Looking, NotLikeThat } from './bench'
import { carriedFrom, isSettled, mustCancelFirst, replacementOf, whyNotCorrected } from './correct'
import { type Part, pastPrices, priceAt } from './past'

export interface LineInput extends Part {
  readonly description: string
  readonly quantity?: number
  readonly unit?: string
  readonly unit_price?: string
  readonly price_from_document?: string
  readonly price_from_line?: string
}
export interface TermsInput {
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
export interface Contact {
  readonly name: string
  readonly kind?: string
  readonly phone?: string
  readonly email?: string
  readonly address?: string
}
export interface TaxInput {
  readonly vat_percent?: number
  readonly withholding_percent?: number
}
export const SHOWN = 'The person can see it. It is NOT saved until they press the button on it.'

/** `add the VAT to the total`, `calculate VAT on it`, and not `not on the calculation`. */
export function wantsTaxInTotal(said: string): boolean {
  return said.split(/[.!?\n]+/).some(
    (each) =>
      /\b(?:vat|gst|tva|tax)\b/i.test(each) &&
      /\b(?:in|into|to|on|with)\s+(?:the\s+)?(?:grand\s+|sub\s*)?(?:total|sums?|amount|calculations?|figures?|prices?)\b|\b(?:calculate|work\s+out|compute)\b/i.test(each) &&
      !/\b(?:not|never|(?:do|does|should|must|is)n['’]?t|without|no|stop|only|just|remove|take)\b/i.test(each),
  )
}

export function draftingAt(bench: Bench, looking: Looking) {
  const { strings } = bench
  const { known, referenceOf, findDocument, currency, day } = looking
  const isKnown = (word: string): boolean => bench.said.words(word) || known.words(word)
  /** Line by line, since part of an address is often what was there and part what was just said. */
  const isKnownPlace = (place: string): boolean => {
    const parts = place.split(/[,\n]/).filter((part) => /[\p{L}\p{N}]/u.test(part))
    return bench.said.place(place) || known.place(place) || (parts.length > 0 && parts.every(isKnown))
  }

  const lineFrom = (input: LineInput, notes: string[], inFull = false, isEnquiry = false): CardLine => {
    // The enquiry's own line, where it is one of those: it says which of its numbers is the part number.
    const asked = isEnquiry || input.part_number !== undefined ? askedFor(bench, input) : undefined
    const itself = { description: input.description, itemNumber: input.part_number ?? '' }
    // Off an enquiry it is cut to what the thing is. What they typed themselves is theirs.
    const name = inFull ? input.description : isEnquiry ? nameOf(asked === undefined ? itself : { ...asked, name: asked.name ?? input.description }) : unspecified(input.description)
    const description = described(name, asked ?? itself)
    const own = `${asked?.itemNumber ?? ''} ${asked?.description ?? ''}`.replace(/\s+/g, '')
    const strange = bench.said.madeUp(description).filter((word) => !known.words(word) && !own.includes(word))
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
    const offer = baseMinor === undefined ? pastPrices(data, currency(), asked === undefined ? { ...input } : { ...input, part_number: partNumberOf(asked)?.number ?? '', ...(asked.itemNumber ? { buyers_code: asked.itemNumber } : {}) }, referenceOf)[0] : undefined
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

  /** VAT and what is withheld: a rate they said, one off their order, or the business's own from Settings. */
  const taxesFrom = ({ vat_percent: vat, withholding_percent: held }: TaxInput, card: Pick<DocumentCard, 'type'>): Partial<DocumentCard> => {
    const { company } = bench.now()
    if (held !== undefined && held !== 0 && card.type !== 'invoice') throw new NotLikeThat('Withholding tax goes on a bill only.')
    if (vat !== undefined && !carriesMoney(card.type)) throw new NotLikeThat('It carries no money, so no tax.')
    const rate = (percent: number, what: string, usual: number | undefined): number => {
      if (percent > 100) throw new NotLikeThat(`A ${what} of ${percent}% cannot be right.`)
      return percentToPpm(percent) === usual ? percentToPpm(percent) : ratePpm(percent, what)
    }
    return {
      ...(vat === undefined ? {} : { taxRatePpm: rate(vat, 'tax', company?.taxRatePpm) }),
      ...(held === undefined ? {} : { whtRatePpm: rate(held, 'withholding tax', company?.whtRatePpm) }),
    }
  }

  /** What every quotation of theirs says already is nobody's invention. */
  const ours = (): Said => {
    const said = new Said()
    said.add(quotationNote(bench.now().company))
    return said
  }
  /**
   * Where the note on their quotations says how VAT stands, VAT asked for goes
   * there and never on the sums (owner, 31 Dec 2026: "just on customer note, not
   * for calculation"), unless what they have just said is to put it in the total.
   */
  const taxInWords = <T extends TermsInput & TaxInput>(input: T, type: DocumentCard['type'], notes: string[]): T => {
    const { vat_percent: vat } = input
    if (type !== 'quotation' || vat === undefined || vat === 0 || !saysTax(bench.now().company) || wantsTaxInTotal(bench.asked())) return input
    if (!ours().number(vat)) ratePpm(vat, 'tax')
    notes.push('VAT is said in the note to the customer, as they always have it, and is not in the total. It goes in the total only when they say to.')
    return { ...input, vat_percent: 0, vat_note: `Please add ${vat}% ${taxName()}` }
  }

  /** On every price there is, one that was said for a single line included. */
  const markedUp = ({ lines }: DocumentCard, markupPpm: number): Pick<DocumentCard, 'lines' | 'markupPpm'> => ({ lines: lines.map(({ fixed: _alone, ...line }) => line), markupPpm })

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
    const strange = figures.flatMap((text) => (text === undefined ? [] : bench.said.madeUp(text).filter((word) => ours().madeUp(word).length > 0)))
    if (strange.length > 0) throw new NotLikeThat(`Nobody said ${strange.join(', ')}. Leave those terms out.`)
    let lines = linesIn(card.terms)
    const put = (name: string, given: string | undefined, says?: Says): void => {
      const value = given?.trim() ?? ''
      if (value === '') return
      // "Please add 7.5% VAT" is a line of its own, and stays one.
      const isWhole = says === 'tax' && SAYS.tax.test(value) && lines.some((each) => SAYS.tax.test(each) && !each.startsWith(`${name}: `))
      lines = withLine(lines, isWhole ? value : says === undefined ? `${name}: ${value}` : named(lines, says, name, value))
    }
    put(words.reference, input.buyer_reference)
    if (card.type !== 'waybill') put(words.place, input.delivery_place)
    put(words.time, input.delivery_time, 'time')
    put(words.availability, input.availability, 'availability')
    put(taxName(), input.vat_note, 'tax')
    for (const other of (input.other_terms ?? []).map((each) => each.trim()).filter((each) => each !== '')) lines = withLine(lines, other)
    const { valid_days: days } = input
    if (days !== undefined && (days < 1 || !(bench.said.days(days) || ours().days(days)))) throw new NotLikeThat(`Nobody said it stands for ${days} days. Leave it out.`)
    // The note says how long it stands for as well, and the two say the same.
    if (days !== undefined && mentions(lines.join('\n'), 'validity')) put('Validity', span(days), 'validity')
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
    return { made: { ...contactSaid(given, notes), kind: given.kind === 'person' ? 'person' : 'company' } }
  }
  /** What the person really gave of somebody. */
  const contactSaid = (given: Contact, notes: string[] = []): Omit<NewCustomer, 'kind'> => {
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
      name: name.trim(),
      ...(phone === undefined ? {} : { phone }),
      ...(email === undefined ? {} : { email }),
      ...(address === undefined ? {} : { address }),
    }
  }

  /** What is on a document now was said once, and may be said again. */
  const alreadyOn = (record: DocumentRecord): void => {
    for (const text of [record.terms, record.deliveryAddress, record.driverName, record.vehicleNumber, ...record.lineItems.map(({ description }) => description)]) if (text !== undefined && text !== '') known.add(text)
  }

  const cardOf = (record: DocumentRecord): DocumentCard => ({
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
    ...(record.customerId === undefined ? {} : { customerId: record.customerId }),
    ...(record.validUntil === undefined ? {} : { validUntil: record.validUntil }),
    ...(record.dueDate === undefined ? {} : { dueDate: record.dueDate }),
    ...(record.deliveryAddress === undefined ? {} : { deliveryAddress: record.deliveryAddress }),
    ...(record.driverName === undefined ? {} : { driverName: record.driverName }),
    ...(record.vehicleNumber === undefined ? {} : { vehicleNumber: record.vehicleNumber }),
    ...(record.dispatchDate === undefined ? {} : { dispatchDate: record.dispatchDate }),
    ...(record.expectedDate === undefined ? {} : { expectedDate: record.expectedDate }),
    ...(record.terms === undefined ? {} : { terms: record.terms }),
    ...(record.templateId === undefined ? {} : { templateId: record.templateId }),
    ...(record.discountRatePpm === undefined ? {} : { discountRatePpm: record.discountRatePpm }),
    ...(record.taxRatePpm === undefined ? {} : { taxRatePpm: record.taxRatePpm }),
    ...(record.whtRatePpm === undefined ? {} : { whtRatePpm: record.whtRatePpm }),
  })

  /** One that has been issued stays as it is, whatever was asked: this is a new draft to take its place. */
  const correctedCopy = (original: DocumentRecord): DocumentCard => {
    const { validUntil, ...card } = cardOf(original)
    const on = original.type === 'quotation' || original.type === 'invoice' ? bench.today() : card.issueDate
    return {
      ...onUsual(bench.now().company),
      ...card,
      issueDate: on,
      // A new offer is not made already out of date.
      ...(validUntil === undefined || validUntil < on ? {} : { validUntil }),
      corrects: { original, carried: carriedFrom(original) },
    }
  }

  /** A card shown before, a saved draft, or an issued document as a corrected copy of it. */
  const draftAt = (id: string): { card: DocumentCard; instead?: string } => {
    const held = bench.cards.get(id)
    if (held !== undefined && held.kind !== 'document') throw new NotLikeThat(`${id} is not a document.`)
    const recordId = bench.saved.get(id) ?? id
    if (held !== undefined && recordId === id) return { card: held, instead: id }
    const record = findDocument(recordId, 'card or document')
    alreadyOn(record)
    if (record.status === 'draft') return { card: { ...cardOf(record), changes: record } }
    const next = replacementOf(record, bench.now().documents)
    if (next?.status === 'draft') {
      alreadyOn(next)
      return { card: { ...cardOf(next), changes: next } }
    }
    if (next !== undefined) throw new NotLikeThat(`${referenceOf(record)} has been replaced by ${referenceOf(next)} already. If that is the one they mean, its document_id is ${next.id}.`)
    const why = whyNotCorrected(record, bench.now())
    if (why !== null) throw new NotLikeThat(`${referenceOf(record)} is issued and is not changed. ${why} Explain, and give them the button to it with show_screen.`)
    return { card: correctedCopy(record) }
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

  /** What a payment settled is not up for changing, on a draft or on a copy (Rule #3). */
  const settledStays = (card: DocumentCard): void => {
    const record = card.changes ?? card.corrects?.original
    if (record === undefined || !isSettled(record)) return
    const figures = ({ lineItems, discountRatePpm, taxRatePpm, whtRatePpm, customerId, issueDate }: DocumentRecord): string =>
      JSON.stringify([lineItems.map(({ quantityMilli, unitPriceMinor }) => [quantityMilli, unitPriceMinor]), discountRatePpm ?? 0, taxRatePpm ?? 0, whtRatePpm ?? 0, customerId, record.paymentId === undefined ? '' : issueDate])
    if (figures(draftFrom(card, '')) !== figures(record))
      throw new NotLikeThat('It comes from a payment that is recorded, so its amounts, its customer and the day the money came are not changed. The wording, the address, the terms and the design can be. If the payment itself is wrong, that is put right by hand: show_screen document.')
  }

  const showDocument = (card: DocumentCard, about: readonly string[], instead?: string) => {
    settledStays(card)
    const to = addressOf(card, bench.now().customers)
    const isAsked = to?.wanted === true && (card.customerAddress ?? '').trim() === ''
    const notes = isAsked ? [...about, `There is no address for ${to.name}.${/(?:purchase|order)/i.test(about.join(' ')) ? ' If the order has their address on it, which is not ours, put that on now. Otherwise ask' : ' Ask'} the person for it, and put it on with change_document customer_address.`] : about
    const original = card.corrects?.original
    const shown = { ...card, id: bench.nextId() }
    bench.show(shown, instead)
    const total = shownTotalOf(draftFrom(shown, ''))
    return {
      card: shown.id,
      total: total === null ? 'none: nothing on it has a price' : formatMoney(total),
      ...(notes.length === 0 ? {} : { notes }),
      ...(original === undefined
        ? {}
        : {
            corrected_copy: `${referenceOf(original)} stays exactly as it is. This is a new draft to take its place, with a number of its own.${
              mustCancelFirst(original) ? ' Tell the person to cancel the old one before they issue this one, and give them the button to it: show_screen document.' : ''
            }`,
            old_document_id: original.id,
          }),
      status: SHOWN,
    }
  }

  return { lineFrom, ratePpm, taxesFrom, taxInWords, designOnly, markedUp, termsFrom, customerFrom, contactSaid, addressFrom, draftAt, showDocument, isKnown, isKnownPlace, taxName }
}
export type Drafting = ReturnType<typeof draftingAt>
