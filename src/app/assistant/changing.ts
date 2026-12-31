/**
 * Changing any document by saying what to change. A card and a draft are
 * changed as they are; an issued one is not, and a corrected copy is shown
 * (`correct.ts`). Nothing is saved until a person presses the button.
 */
import { addressedTo } from '../../domain/documents/addressed'
import { particularsOf } from '../../domain/documents/particulars'
import { SAYS, type Says, linesIn } from '../../domain/documents/terms'
import { QUANTITY_SCALE, carriesMoney } from '../../domain/documents/types'
import { PPM, money, mulDivRoundHalfUp } from '../../domain/money/money'
import { typedMinor } from '../../domain/money/typed'
import { lineDescription, unspecified } from '../../domain/requests/naming'
import { type CardLine, type DocumentCard, addressOf, linesOf } from '../../features/assistant/cards'
import { formatMoney } from '../../features/customers/formatMoney'
import { lettered } from '../../pdf/letterhead/sikky'
import { type Bench, type Looking, type Tools, NotLikeThat } from './bench'
import type { Contact, Drafting, LineInput, TaxInput, TermsInput } from './drafting'
import { priceAt } from './past'

interface LineChange extends Partial<LineInput> {
  readonly line: number
  readonly price_percent?: number
  readonly move_to?: number
}
export type TakenOff =
  | 'buyer_reference' | 'delivery_place' | 'delivery_time' | 'availability' | 'vat_note' | 'all_terms' | 'valid_until' | 'due_date'
  | 'customer' | 'addressed_to' | 'driver' | 'vehicle' | 'dispatch_date' | 'expected_date'
interface ChangeInput extends TermsInput, TaxInput {
  readonly document_id: string
  readonly change_lines?: readonly LineChange[]
  readonly remove_lines?: readonly number[]
  readonly add_lines?: readonly LineInput[]
  readonly full_wording?: boolean
  readonly customer_id?: string
  readonly new_customer?: Contact
  readonly addressed_to?: string
  readonly issue_date?: string
  readonly valid_until?: string
  readonly driver?: string
  readonly vehicle?: string
  readonly dispatch_date?: string
  readonly expected_date?: string
  readonly markup_percent?: number
  readonly discount_percent?: number
  readonly template?: string
  readonly take_off?: readonly TakenOff[]
  readonly take_off_terms?: readonly string[]
}

export function changingTools(bench: Bench, looking: Looking, drafting: Drafting): Tools {
  const { known, referenceOf, find, day } = looking
  const { lineFrom, ratePpm, taxesFrom, taxInWords, designOnly, markedUp, termsFrom, customerFrom, addressFrom, draftAt, showDocument, isKnown, isKnownPlace, taxName } = drafting

  const changedLine = (line: CardLine, change: LineChange, card: DocumentCard, notes: string[], inFull: boolean): CardLine => {
    let next = line
    if (change.description !== undefined || change.part_number !== undefined) {
      const words = change.description ?? line.description
      const description = lineDescription({
        description: inFull ? words : unspecified(words, false),
        quantityMilli: 0,
        ...(change.part_number === undefined ? {} : { itemNumber: change.part_number }),
      })
      const strange = bench.said.madeUp(description).filter((word) => !known.words(word))
      if (strange.length > 0) throw new NotLikeThat(`${strange.join(', ')} is not in anything the person sent or in the records. Write part numbers and figures exactly as they said them.`)
      next = { ...next, description }
    }
    if (change.quantity !== undefined) {
      const quantityMilli = Math.round(change.quantity * QUANTITY_SCALE)
      if (quantityMilli <= 0) throw new NotLikeThat(`${next.description}: the quantity must be more than nothing. To take the line off, use remove_lines.`)
      const { quantityUnsure: _asked, ...sure } = next
      const isSaid = bench.said.number(change.quantity)
      if (!isSaid) notes.push(`${next.description}: nobody said the quantity ${change.quantity}, so the person is asked to check it.`)
      next = { ...sure, quantityMilli, ...(isSaid ? {} : { quantityUnsure: true }) }
    }
    if (change.unit !== undefined) {
      const { unit: _before, ...bare } = next
      next = change.unit.trim() === '' ? bare : { ...bare, unit: change.unit.trim() }
    }
    return priced(next, change, card)
  }

  /** A price is one somebody said, one quoted before, or a percentage they asked for. Never one worked out elsewhere (Rule #3). */
  const priced = (line: CardLine, change: LineChange, card: DocumentCard): CardLine => {
    const { unit_price: asked, price_from_document: document, price_percent: percent } = change
    if (asked === undefined && document === undefined && percent === undefined) return line
    if (!carriesMoney(card.type)) throw new NotLikeThat('It carries no prices.')
    const { baseMinor, from: _from, offer: _offer, fixed: _fixed, ...bare } = line
    if (document !== undefined) {
      const from = priceAt(bench.now(), card.currency, document, change.price_from_line ?? '', referenceOf)
      if (from === undefined) throw new NotLikeThat(`${line.description}: there is no past price at that document_id and line_id.`)
      return { ...bare, baseMinor: from.unitPriceMinor, from }
    }
    if (asked !== undefined) {
      if (asked.trim() === '') return bare
      const minor = typedMinor(asked, card.currency)
      if (minor === null || minor < 0 || !bench.said.number(Number(asked.replace(/,/g, ''))))
        throw new NotLikeThat(`${line.description}: nobody said the price ${asked}. Use one the person said, or price_percent when they gave a percentage. Otherwise ask what it is to be.`)
      return { ...bare, baseMinor: minor, ...(card.markupPpm === 0 ? {} : { fixed: true as const }) }
    }
    const by = percent ?? 0
    if (baseMinor === undefined) throw new NotLikeThat(`${line.description}: it has no price to change.`)
    if (by < -100 || !bench.said.number(Math.abs(by))) throw new NotLikeThat(`Nobody asked for ${by}% on ${line.description}. Ask the person.`)
    return { ...line, baseMinor: mulDivRoundHalfUp(baseMinor, PPM + Math.round(by * 10_000), PPM) }
  }

  const linesAfter = (card: DocumentCard, input: ChangeInput, notes: string[]): readonly CardLine[] => {
    const { change_lines: changes = [], remove_lines: removed = [], add_lines: added = [], full_wording: inFull = false } = input
    const lines = [...card.lines]
    const at = (line: number): number => {
      if (card.lines[line - 1] === undefined) throw new NotLikeThat(`There is no line ${line}: it has ${card.lines.length}. Open it with read_document to see which is which.`)
      return line - 1
    }
    for (const change of changes) {
      const place = at(change.line)
      lines[place] = changedLine(lines[place] as CardLine, change, card, notes, inFull)
    }
    const gone = new Set(removed.map((line) => (card.lines[at(line)] as CardLine).id))
    const left = lines.filter(({ id }) => !gone.has(id))
    for (const { line, move_to: to } of changes) {
      const from = left.findIndex(({ id }) => id === card.lines[line - 1]?.id)
      if (to === undefined || from === -1) continue
      left.splice(Math.max(0, to - 1), 0, ...left.splice(from, 1))
    }
    const all = [...left, ...added.map((line) => lineFrom(line, notes, inFull))]
    if (all.length === 0) throw new NotLikeThat('That would leave nothing on it. A document needs at least one line.')
    return all
  }

  const without = (card: DocumentCard, off: readonly TakenOff[], terms: readonly string[]): DocumentCard => {
    const words = bench.strings.assistant.terms
    const named: Partial<Record<TakenOff, string>> = {
      buyer_reference: words.reference, delivery_place: words.place, delivery_time: words.time, availability: words.availability, vat_note: taxName(),
    }
    const says: Partial<Record<TakenOff, Says>> = { delivery_time: 'time', availability: 'availability', vat_note: 'tax', valid_until: 'validity' }
    const starts = off.flatMap((each) => (named[each] === undefined ? [] : [`${named[each]}: `]))
    const kept = (card.terms ?? '').split('\n').filter((line) => {
      const has = line.toLowerCase()
      if (off.includes('buyer_reference') && particularsOf(line).order !== undefined) return false
      if (off.some((each) => says[each] !== undefined && SAYS[says[each]].test(line))) return false
      return !off.includes('all_terms') && !starts.some((start) => line.startsWith(start)) && !terms.some((term) => term.trim() !== '' && has.includes(term.trim().toLowerCase()))
    })
    const missed = terms.find((term) => !(card.terms ?? '').toLowerCase().includes(term.trim().toLowerCase()))
    if (missed !== undefined) throw new NotLikeThat(`"${missed}" is not among its terms. They are: ${card.terms ?? 'none'}`)
    const { terms: _terms, ...rest } = card
    const fields: Partial<Record<TakenOff, readonly (keyof DocumentCard)[]>> = {
      valid_until: ['validUntil'], due_date: ['dueDate'], customer: ['customerId', 'newCustomer', 'customerAddress'], addressed_to: ['deliveryAddress'],
      driver: ['driverName'], vehicle: ['vehicleNumber'], dispatch_date: ['dispatchDate'], expected_date: ['expectedDate'],
      ...(card.type === 'waybill' ? { delivery_place: ['deliveryAddress'] as const } : {}),
    }
    const cleared = new Set<string>(off.flatMap((each) => fields[each] ?? []))
    return {
      ...(Object.fromEntries(Object.entries(rest).filter(([field]) => !cleared.has(field))) as unknown as DocumentCard),
      ...(kept.join('\n').trim() === '' ? {} : { terms: kept.join('\n') }),
    }
  }

  /** Somebody else on it: the first one's address goes with them. */
  const toSomebody = (card: DocumentCard, input: ChangeInput, notes: string[]): DocumentCard => {
    const { customer_id, new_customer } = input
    if (customer_id === undefined && new_customer === undefined) return card
    const { customers } = bench.now()
    const held = customers.find(({ id }) => id === customer_id)
    const who = held !== undefined ? { held } : customerFrom(new_customer ?? { name: customer_id ?? '' }, notes)
    const { customerId: before, newCustomer: _new, customerAddress: _address, deliveryAddress, ...rest } = card
    const isSame = 'held' in who && who.held.id === before
    return {
      ...rest,
      ...(deliveryAddress === undefined || (card.type !== 'waybill' && !isSame) ? {} : { deliveryAddress }),
      ...('held' in who ? { customerId: who.held.id } : { newCustomer: who.made }),
    }
  }

  const deliveryOf = (card: DocumentCard, input: ChangeInput): Partial<DocumentCard> => {
    const { driver, vehicle } = input
    if (card.type !== 'waybill' && [driver, vehicle, input.dispatch_date, input.expected_date].some((each) => each !== undefined))
      throw new NotLikeThat('Only a delivery has a driver, a vehicle and the days it leaves and arrives.')
    if (driver !== undefined && !bench.said.name(driver) && !isKnown(driver)) throw new NotLikeThat(`Nobody said the driver is ${driver}.`)
    if (vehicle !== undefined && !isKnown(vehicle)) throw new NotLikeThat(`Nobody said the vehicle is ${vehicle}. Write it as they did.`)
    const [left, expected] = [day(input.dispatch_date), day(input.expected_date)]
    return {
      ...(driver === undefined ? {} : { driverName: driver.trim() }),
      ...(vehicle === undefined ? {} : { vehicleNumber: vehicle.trim() }),
      ...(left === undefined ? {} : { dispatchDate: left }),
      ...(expected === undefined ? {} : { expectedDate: expected }),
    }
  }

  /** An address said for this one only: the customer's own stays in the book as it is. */
  const addressedOn = (card: DocumentCard, input: ChangeInput): Partial<DocumentCard> => {
    const { customers } = bench.now()
    const to = addressOf(card, customers)
    const said = input.addressed_to ?? (to?.wanted === false ? input.customer_address : undefined)
    if (said === undefined) return addressFrom(input.customer_address, card)
    for (const each of [to?.name, customers.find(({ id }) => id === card.customerId)?.address]) if (each !== undefined && each !== '') known.add(each)
    if (!isKnownPlace(said)) throw new NotLikeThat(`"${said}" is not an address anybody gave. Write it as the person said it.`)
    const isLetter = card.type !== 'waybill' && bench.now().company?.letterhead !== undefined && to !== null && addressedTo(said, to.name).to === undefined
    // Their own paper opens with who it is to: the name stays over an address said without one.
    return { deliveryAddress: isLetter ? lettered(card.type, to.name, said) : said.trim() }
  }

  return {
    change_document: (input: ChangeInput) => {
      const { document_id, template, markup_percent, discount_percent, take_off = [], take_off_terms = [] } = input
      const { document_id: _which, full_wording: _how, ...asked } = input
      if (Object.keys(asked).length === 0) throw new NotLikeThat('Say what to change on it.')
      designOnly(template)
      const { card: before, instead } = draftAt(document_id)
      if (input.customer_id !== undefined && input.new_customer === undefined && /^[0-9a-f-]{36}$/.test(input.customer_id)) find(bench.now().customers, input.customer_id, 'customer')
      const notes: string[] = []
      let card = without(before, take_off, take_off_terms)
      card = { ...card, lines: linesAfter(card, input, notes) }
      card = toSomebody(card, input, notes)
      const given = taxInWords(input, card.type, notes)
      card = { ...card, ...termsFrom(given, card), ...deliveryOf(card, input), ...taxesFrom(given, card) }
      card = { ...card, ...addressedOn(card, input) }
      const [on, until] = [day(input.issue_date), day(input.valid_until)]
      if (markup_percent !== undefined) card = { ...card, ...markedUp(card, ratePpm(markup_percent, 'markup')) }
      const { discountRatePpm: _off, ...full } = card
      if (discount_percent !== undefined) card = discount_percent === 0 ? full : { ...full, discountRatePpm: ratePpm(discount_percent, 'discount') }
      const after: DocumentCard = { ...card, ...(on === undefined ? {} : { issueDate: on }), ...(until === undefined ? {} : { validUntil: until }), ...(template === undefined ? {} : { templateId: template }) }
      return {
        ...showDocument(after, carriesMoney(after.type) ? notes : notes.filter((note) => !note.includes('price')), instead),
        lines_now: linesOf(after).map((line, at) => {
          const price = line.unitPriceMinor === undefined ? 'no price' : formatMoney(money(after.currency, line.unitPriceMinor))
          return `${at + 1}. ${line.description}: ${line.quantityMilli / QUANTITY_SCALE}${line.unit === undefined ? '' : ` ${line.unit}`}${carriesMoney(after.type) ? `, ${price} each` : ''}`
        }),
        // The rest of it as it is now, so that it can be seen whether what they asked for was done.
        ...(linesIn(after.terms).length === 0 ? {} : { note_to_customer_now: linesIn(after.terms) }),
        ...(carriesMoney(after.type) ? { vat_in_the_total: `${(after.taxRatePpm ?? 0) / 10_000}%` } : {}),
      }
    },
  }
}
