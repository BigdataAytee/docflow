/**
 * The UI-facing data contracts (§C).
 *
 * UI components import from here and nowhere else — never a DB client, never
 * Supabase, never SQLite directly (CLAUDE.md; enforced by the
 * `no-restricted-imports` rule). Three implementations satisfy these:
 * in-memory (here, for the web dev server and tests), SQLite (Phase 2/3) and
 * Supabase (Phase 5).
 *
 * Two rules shape every signature below:
 *  · Derived state is never a parameter. Balances, paid/overdue and expired are
 *    computed at read time from the ledger, so nothing here accepts them.
 *  · Mutations carry an idempotency key. A retried upload must not duplicate a
 *    record (§M), and the key is how each implementation guarantees that.
 */

import type {
  DeletionRequest,
  Lifecycle,
  Result,
  Role,
} from '../../domain/account/deletion'
import type { BinRepository, PeopleRepository } from './bin'
import type { DocumentType, FrozenLabels, LineItem } from '../../domain/documents/types'
import type { SavedPaymentLink } from '../../domain/payments/links'
import type { Money } from '../../domain/money/money'
import type { Payment, PaymentAllocation } from '../../domain/payments/ledger'
import type { ShareEvent } from '../../share/events'
import type { CreditNoteRecord } from '../../features/credits/issue'

export type { Payment, PaymentAllocation } from '../../domain/payments/ledger'
export type { ShareEvent, ShareAction } from '../../share/events'
export type { CreditNoteRecord } from '../../features/credits/issue'
export type { Money } from '../../domain/money/money'
export type { DocumentType, FrozenLabels, LineItem } from '../../domain/documents/types'
export type { RequestRecord, RequestPatch, RequestLine, RequestPage } from '../../domain/requests/types'
import type { RequestPatch, RequestRecord } from '../../domain/requests/types'

export interface Company {
  readonly id: string
  readonly name: string
  readonly localeRegion: string
  readonly localeLanguage: string
  /**
   * The business's own address, printed where a template has a place for one
   * (§F's Sikky carries a boxed office address) and asked for by §R's setup,
   * which requires the same fields and validation as Settings.
   *
   * OPTIONAL, and never becomes otherwise. Rule #1 is that there is no new
   * required field, ever; an owner who skips it gets a document with a name
   * and no address rather than a form that will not let them past.
   */
  readonly address?: string
  /**
   * How a customer reaches the business — the footer strip every document
   * ends with (§I): phone · email · website, centred under a hairline.
   *
   * These were on CUSTOMERS and never on the business itself, so a document
   * carried the address of whoever it was sent to and no way to reply to the
   * business that sent it.
   *
   * All three optional, and they stay optional (Rule #1). The strip prints
   * whichever are present and hides itself when none are — never a stranded
   * separator, never an empty band.
   */
  readonly phone?: string
  readonly email?: string
  readonly website?: string
  /**
   * The NOTE TO CUSTOMER block every document ends with (§I).
   *
   * Payment terms in the owner's own words — "Payment is due within 14 days"
   * — printed under the totals. A company setting rather than a per-document
   * field because it is the same sentence every time; §G's "no new required
   * field, ever" means no note simply prints no block.
   */
  readonly documentNote?: string
  /**
   * The letterhead this business owns, and so may use. Said in the database and
   * only read here: the app never sends it (0044).
   */
  readonly letterhead?: string
  readonly currency: string
  /** And, beside them, what every new quotation says (`quotationNote.ts`). */
  readonly numberingPrefixes: Partial<Record<DocumentType | 'quotationNote', string>>
  readonly bankFields: Record<string, string>
  readonly enabledPaymentMethods: readonly string[]
  /**
   * The payment links the business has pasted in (§J).
   *
   * The DEFAULTS. A document may add to them or switch one off for itself
   * without touching this — a trader mid-invoice who realises this customer
   * should pay by MoMo is not editing their business, they are editing one
   * piece of paper.
   */
  readonly paymentLinks?: readonly SavedPaymentLink[]
  /**
   * The rest of §E's `companies` row: branding, the tax defaults and the
   * saved signature. These were missing while the screens that own them
   * took their values as props; a Settings screen with nowhere to save is
   * not a setting, so they live here now.
   *
   * Rates are PARTS PER MILLION (§K) — 7.5% is 75_000 — so a rate is an
   * integer and never a float, the same rule that governs amounts (Rule #3).
   */
  readonly brandColour?: string
  readonly nameStyle?: 'classic' | 'serif' | 'stacked' | 'ruled' | 'monogram'
  readonly logoSize?: 'S' | 'M' | 'L'
  readonly logoAssetId?: string
  readonly taxRatePpm?: number
  readonly whtRatePpm?: number
  /**
   * `null` clears it, and an absent key means unchanged. A patch carrying
   * `undefined` cannot express "the owner removed this" — the key just goes
   * missing — and sync would then restore a default nobody wanted (§M).
   */
  readonly defaultSignatureAssetId?: string | null
  /** §G validates "the signature requirement" at issue. */
  readonly signatureRequired?: boolean
}

export interface Customer {
  readonly id: string
  readonly companyId: string
  readonly kind: 'company' | 'person'
  readonly name: string
  readonly phone?: string
  readonly email?: string
  readonly address?: string
  readonly labels: readonly string[]
  /** Never printed (§G). */
  readonly privateNote?: string
}

export interface DocumentRecord {
  /** Cancelled: why, in the owner's words, and when. */
  readonly cancelReason?: string
  readonly cancelledAt?: string
  readonly id: string
  readonly companyId: string
  readonly type: DocumentType
  readonly status: string
  readonly customerId?: string
  readonly currency: string
  /**
   * This document's own payment links, when it has any (§J).
   *
   * ABSENT means "whatever the business has", which is almost every document
   * and costs a document that never thinks about it nothing. Present, it is
   * the whole list for this page — added-here links included, switched-off
   * ones excluded — so a default changed next month never rewrites what an
   * issued invoice told a customer to do (Rule #5).
   *
   * `| undefined` is load-bearing under `exactOptionalPropertyTypes`, the
   * same way it is on `referenceOverride`: a document that once had its own
   * list and no longer does has to be able to go back to "whatever the
   * business has", and a patch has to be able to say so.
   */
  readonly paymentLinks?: readonly SavedPaymentLink[] | undefined
  readonly lineItems: readonly LineItem[]
  readonly issueDate?: string
  readonly dueDate?: string
  readonly validUntil?: string
  /**
   * §E `converted_from_id`. The link lives on the NEW document only: §G says
   * originals are never altered, and Rule #5 froze the one it came from — so
   * the forward direction (`converted_to_id`) is a READ over the documents
   * rather than a write back. See `src/features/documents/convert.ts`.
   */
  readonly convertedFromId?: string
  /**
   * Receipts only: the payment this receipt is evidence of (§G, §K). A receipt
   * without one cannot be issued — `issueRequirements` says so — which is what
   * stops a receipt ever being the thing that records money.
   */
  readonly paymentId?: string
  /** §E `related_invoice_id`: the invoice a receipt's payment settled, if any. */
  readonly linkedInvoiceId?: string
  /**
   * §G's "duplicate as Rev 2": the quotation this one revises.
   *
   * The link lives on the NEW document, like `convertedFromId`, because the
   * original is never altered (§G) and Rule #5 froze it. "This one was
   * replaced" is derived by looking for a document carrying its id.
   */
  readonly supersedesId?: string
  /**
   * The signature printed at the foot of this document (§I). An asset id, not
   * the bytes: the same drawn signature signs many documents, and an asset is
   * immutable, so an issued document's mark cannot change under it (Rule #5).
   */
  readonly signatureAssetId?: string
  /** §E's waybill columns. Deliveries only; a delivery carries no money (§V). */
  readonly deliveryAddress?: string
  readonly driverName?: string
  readonly vehicleNumber?: string
  readonly dispatchDate?: string
  /**
   * When the goods are expected to ARRIVE (§E `expected_delivery_date`).
   *
   * Specified at every layer except the two that face a person: §E lists it
   * in the waybill field group and `0002_customers_documents.sql` has carried
   * the column since Phase 1 — but no draft held it and no screen asked, so
   * the one date a recipient actually cares about could never be set. The
   * same gap `vehicleNumber` had.
   *
   * DISPATCH is when it leaves and EXPECTED is when it should land; the two
   * are not the same date and a delivery needs both.
   */
  readonly expectedDate?: string
  /**
   * Who took delivery, and when (§E `signer_name`, `signer_role`, `signed_at`).
   * Written once, with the transition to delivered, and sealed after —
   * `isEvidenceSealed` refuses any later edit (§P).
   */
  readonly signerName?: string
  readonly signerRole?: string
  readonly signedAt?: string
  /**
   * THE RECIPIENT'S OWN MARK — the one they drew on the phone at the gate.
   *
   * Separate from `signatureAssetId`, and it has to be. Signing a delivery
   * wrote the customer's mark into that field, which is the BUSINESS's
   * signature: so the page printed the customer's hand under "DISPATCHED BY"
   * with the business's name beneath it — a document attributing the
   * customer's signature to the sender — and the "RECEIVED BY" block they had
   * actually signed stayed empty, a heading over a blank rule on every
   * delivery ever signed.
   *
   * It also destroyed the business's own mark on that document, because the
   * two were the same column.
   *
   * Sealed with the rest of the evidence (§P): written once, with the
   * transition to delivered, and never edited after.
   */
  readonly signerSignatureAssetId?: string
  /**
   * The part-paid invoice this one bills the remainder of (§G, §K).
   *
   * ONE DEBT ASKED FOR TWICE. An issued invoice is frozen (Rule #5), so the
   * amount still owed after a part payment has to be asked for on a new
   * document — and without this link the two read as two separate charges for
   * the same goods. Both ends name each other.
   *
   * Never touches the ledger: the original keeps its own balance and its own
   * payments, and making this draft settles, moves and double-counts nothing.
   */
  readonly billsBalanceOfId?: string
  /**
   * BALANCE INVOICES: the original's total, frozen (§K, Rule #5).
   *
   * A balance invoice carries the ORIGINAL's items so the customer can see
   * what they bought, states this figure as the invoice total, deducts every
   * payment with its date, and asks for the remainder. The balance is this
   * number minus those deductions — never a recomputation from the carried
   * lines, because that total settled when the original was issued and the
   * customer is already holding a document that says so.
   *
   * Absent on an ordinary invoice, which bills its own lines.
   */
  readonly billedTotalMinor?: number
  /**
   * BALANCE INVOICES: what has already been paid, one entry per payment.
   *
   * In the order the money arrived, with the calendar day it arrived on (§E)
   * — never a stored instant, which would date a payment in UTC and put the
   * last hours of a Lagos evening on tomorrow.
   *
   * Minor units, like every other amount in the app (Rule #3). Frozen at
   * issue with everything else: a printed statement that gained a line each
   * time it was reopened would be a document that changes after it is sent.
   */
  readonly deductions?: readonly { readonly paidAt: string; readonly amountMinor: number }[]
  /**
   * RECEIPTS: what was still owed on the linked invoice after this payment.
   *
   * Minor units, FROZEN at issue like the reference and the labels (Rule #5).
   * Recomputed at print time it would say something different every time the
   * PDF was opened, as later payments arrived — so the customer's copy and
   * the owner's copy would disagree about a figure neither of them can have
   * changed.
   *
   * Undefined on a standalone receipt, which settles no debt and reports the
   * state of none. Zero means this payment CLEARED it, and prints "Paid in
   * full" rather than a zero that reads as an oversight.
   */
  readonly balanceAfterMinor?: number
  /**
   * THE REST OF THE PICTURE A RECEIPT HAS TO CARRY, frozen with the balance.
   *
   * A customer holding a receipt for ₦500,000 needs to see what the bill was,
   * what had already been paid, what they just handed over and what is left.
   * The amount alone answers one of those four.
   *
   * `invoiceTotalMinor` is the invoice's own total at the moment of payment;
   * `paidBeforeMinor` is what had already arrived against it. Both frozen for
   * the same reason as the balance (Rule #5): recomputed at print time, two
   * copies of one receipt would disagree as later payments landed.
   *
   * Absent on a standalone receipt, which settles no invoice and has no such
   * picture to show.
   */
  readonly invoiceTotalMinor?: number
  readonly paidBeforeMinor?: number
  /**
   * §E's "delivery photo asset" — the goods at the gate. Part of the same
   * evidence as the signature, so it seals when the delivery does (§P).
   */
  readonly deliveryPhotoAssetId?: string
  /**
   * How this document LOOKS — the four choices the design step collects.
   *
   * They belong on the record for the same reason the line items do: the
   * saved document has to be able to show itself. Until this was added the
   * builder held all four in component state, so closing the screen threw
   * away the design that had just been chosen, and no other screen could
   * render the document the owner actually designed.
   *
   * `discountRate` is the one that mattered most. It is applied at issue and
   * baked into `totalMinor`, so the stored total was always right — but the
   * BREAKDOWN behind it could not be reproduced, and a page recomposed from
   * the record would print a subtotal that disagreed with its own total.
   * Rule #3 is that money is never inferred; this is where it was being
   * inferred.
   *
   * All four freeze at issue like everything else, because `updateDraft` is
   * the only way in and it refuses an issued document (Rule #5). Absent on
   * records saved before this existed: the readers fall back to the default
   * template, a shown logo, the company's colour and no discount.
   */
  readonly templateId?: string
  readonly showLogo?: boolean
  readonly brandColour?: string
  /** Parts per million, like every other rate (§V). Never a float. */
  readonly discountRatePpm?: number
  /**
   * The recurrence period this draft was created FOR (§L4, §M).
   *
   * `rec:<sourceDocumentId>:<YYYY-MM>` — derived, never generated, so the
   * same month asked for twice yields the same key. This column is what makes
   * catch-up idempotent across a crash: the set of keys already on the device
   * is read straight off the documents, so a run that died halfway through
   * finds its own earlier drafts and creates only what is still missing.
   *
   * Absent on every document a person made themselves, which is most of them.
   */
  readonly recurrenceKey?: string
  /**
   * What THIS document says under its totals: delivery time, availability, how
   * VAT stands. The business's own note for every document prints after it.
   * `undefined` in a patch clears it.
   */
  readonly terms?: string | undefined
  /**
   * What this waybill said was still to come, fixed when it was issued so the
   * paper never changes (Rule #5). Empty means it said the order was complete;
   * absent, that it answered no order. Only ever printed: what is really owed
   * is worked out from the waybills (`domain/deliveries`).
   */
  readonly stillToFollow?: readonly FollowingLine[]
  /** Why something on this order has not gone yet, by line. For the owner, never printed. */
  readonly deliveryNotes?: Readonly<Record<string, string>>
  /**
   * An invoice for work, or handed over the counter: no waybill will ever come.
   * About the order and not part of it, like the notes; never a delivery state.
   */
  readonly nothingToDeliver?: boolean
  /** Both null until issue, then frozen forever (§M). */
  /**
   * §G's pencil, kept on the draft until issue consumes it.
   *
   * `| undefined` is load-bearing under `exactOptionalPropertyTypes`: the
   * owner can CLEAR a number they typed, and a patch has to be able to say
   * so. Without it, "absent" and "cleared" are the same shape, a conditional
   * spread skips the field, and the record keeps a number the card no longer
   * shows.
   */
  readonly referenceOverride?: string | undefined
  /**
   * The rates this document is computed at, in parts per million (§K).
   *
   * SNAPSHOTTED AT ISSUE, alongside the reference and the labels (Rule #5).
   * They were on the company alone, so an issued invoice re-printed with
   * whatever Settings said today — this year's percentage beside a total
   * frozen at last year's. A rate is the EXPLANATION of the figure, and an
   * explanation that drifts from what it explains is worse than none.
   *
   * Absent on a draft, which reads the company default until issue fixes it.
   */
  readonly taxRatePpm?: number
  readonly whtRatePpm?: number
  readonly issuedReference: string | null
  readonly frozenLabels: FrozenLabels | null
  readonly totalMinor: number
}

/** `notes` with this line's changed, and no key left behind by a cleared one. */
export function withDeliveryNote(document: DocumentRecord, lineId: string, note: string): DocumentRecord {
  if (document.status === 'draft') throw new RepositoryError(`${document.type} ${document.id} has not been issued; nothing is owed on it yet.`)
  const { [lineId]: _before, ...rest } = document.deliveryNotes ?? {}
  const said = note.trim()
  return { ...document, deliveryNotes: said === '' ? rest : { ...rest, [lineId]: said } }
}

/** Says no waybill will ever come of this invoice, or takes that back. */
export function withNothingToDeliver(document: DocumentRecord, nothing: boolean): DocumentRecord {
  if (document.type !== 'invoice') throw new RepositoryError('Only an invoice can have nothing to deliver.')
  if (document.status === 'draft') throw new RepositoryError(`${document.type} ${document.id} has not been issued; nothing is owed on it yet.`)
  return { ...document, nothingToDeliver: nothing }
}

export interface FollowingLine {
  readonly description: string
  readonly quantityMilli: number
}

/**
 * A monthly repeat, as stored (§L4).
 *
 * The SCHEDULE, not the drafts it produces — those are ordinary documents
 * carrying a `recurrenceKey`. Switching Repeat off sets `endedOn` rather than
 * deleting the row: the drafts already made stand, and a deleted schedule
 * would make "why did this stop?" unanswerable.
 *
 * One per source document, which is why `sourceDocumentId` is the identity
 * here and there is no separate id. Turning Repeat on twice for the same
 * invoice is the same schedule, not two.
 */
export interface RecurrenceRecord {
  readonly companyId: string
  readonly sourceDocumentId: string
  /** 1-31. A month too short for it uses its own last day. */
  readonly dayOfMonth: number
  /** The calendar day Repeat was switched on — never an instant. */
  readonly startedOn: string
  /** Set when Repeat is switched off; periods after it are never created. */
  readonly endedOn?: string
}

export interface SavedItem {
  readonly id: string
  readonly companyId: string
  readonly name: string
  readonly lastPrice?: Money
  readonly unit?: string
  /** What is printed on it, once somebody has scanned it and said what it is. */
  readonly barcode?: string
  readonly timesUsed: number
}

export interface Expense {
  readonly id: string
  readonly companyId: string
  readonly description: string
  readonly category?: string
  readonly amount: Money
  readonly spentOn: string
  /**
   * §E's "photo asset" on an expense. §G lets the receipt photo stand in for
   * the description, so without this an expense saved as a photo alone would
   * store neither — the record could not hold the one thing it had.
   */
  readonly photoAssetId?: string
}

/** Every mutation carries one, so a retry is a no-op (§M). */
export interface MutationContext {
  readonly idempotencyKey: string
  readonly actorId?: string
  readonly deviceId?: string
  /** Why what was issued, or money, is cancelled: kept, and never changed after. */
  readonly reason?: string
  /** The id a new row is to have, when it is shown before the server has seen it. */
  readonly id?: string
}

export interface CompanyRepository {
  get(companyId: string): Promise<Company | null>
  update(companyId: string, patch: Partial<Company>, ctx: MutationContext): Promise<Company>
}

/**
 * Schedules (§L4). No `create`/`update` pair: switching Repeat on for a
 * document that already has a schedule is the same schedule, so one `start`
 * covers both and re-starting a stopped one clears `endedOn`.
 */
export interface RecurrenceRepository {
  list(companyId: string): Promise<RecurrenceRecord[]>
  start(recurrence: RecurrenceRecord, ctx: MutationContext): Promise<RecurrenceRecord>
  /** Switching Repeat off. Past drafts stand; nothing new is produced. */
  stop(
    companyId: string,
    sourceDocumentId: string,
    on: string,
    ctx: MutationContext,
  ): Promise<RecurrenceRecord>
}

/** A key present and undefined CLEARS the field; an absent key leaves it. */
export type CustomerPatch = {
  readonly [Key in keyof Omit<Customer, 'id' | 'companyId'>]?: Customer[Key] | undefined
}

export interface CustomerRepository {
  list(companyId: string): Promise<Customer[]>
  get(companyId: string, id: string): Promise<Customer | null>
  search(companyId: string, query: string): Promise<Customer[]>
  create(customer: Omit<Customer, 'id'>, ctx: MutationContext): Promise<Customer>
  update(id: string, patch: CustomerPatch, ctx: MutationContext): Promise<Customer>
  /**
   * Only somebody nothing was ever made for. A document names its customer,
   * so one with documents or payments is refused rather than left nameless.
   */
  remove(companyId: string, id: string, ctx: MutationContext): Promise<void>
}

export interface DocumentRepository {
  listByType(companyId: string, type: DocumentType): Promise<DocumentRecord[]>
  get(companyId: string, id: string): Promise<DocumentRecord | null>
  /** Matches the internal type, the current label and the frozen label (§D.3). */
  search(companyId: string, query: string): Promise<DocumentRecord[]>
  createDraft(
    draft: Omit<DocumentRecord, 'id' | 'issuedReference' | 'frozenLabels'>,
    ctx: MutationContext,
  ): Promise<DocumentRecord>
  /** Drafts only. An issued document is immutable (Rule #5). */
  updateDraft(id: string, patch: Partial<DocumentRecord>, ctx: MutationContext): Promise<DocumentRecord>
  /**
   * Throws a draft away. An issued document is refused (Rule #5): it is
   * cancelled, and stays. An enquiry the draft was answering is unanswered
   * again.
   */
  discardDraft(id: string, ctx: MutationContext): Promise<void>
  /** Freezes reference and labels together, once (§M). */
  issue(
    id: string,
    issued: {
      reference: string
      frozenLabels: FrozenLabels
      totalMinor: number
      /** Frozen with the rest (Rule #5) — see `DocumentRecord`. */
      taxRatePpm?: number
      whtRatePpm?: number
      stillToFollow?: readonly FollowingLine[]
    },
    ctx: MutationContext,
  ): Promise<DocumentRecord>
  /**
   * Why one line of an issued order has not gone yet; empty takes it away. It is
   * about the order and not part of it, so nothing that was issued changes.
   */
  noteDelivery(id: string, lineId: string, note: string, ctx: MutationContext): Promise<DocumentRecord>
  /** An issued invoice with no goods to send, or with some after all. */
  setNothingToDeliver(id: string, nothing: boolean, ctx: MutationContext): Promise<DocumentRecord>
  transition(id: string, to: string, ctx: MutationContext): Promise<DocumentRecord>
  /**
   * §E's "delivery photo asset", on an issued delivery.
   *
   * Not `updateDraft`: an issued document refuses that, and rightly — but a
   * delivery photo is evidence being CAPTURED rather than a document being
   * edited, the same as the signature. Refuses a delivery whose evidence is
   * sealed, so a photo can never be added to change what a signed record
   * says happened (§P).
   */
  attachDeliveryPhoto(
    id: string,
    assetId: string,
    ctx: MutationContext,
  ): Promise<DocumentRecord>
  /**
   * Delivery evidence and the transition to delivered, in ONE write (§P:
   * "atomic delivered + timestamp").
   *
   * Not `updateDraft` + `transition`: an issued document refuses the first,
   * and two writes can half-succeed — leaving a delivery marked delivered
   * with nobody's signature on it, or a signature on a document that still
   * says it is in transit. Neither is a state anyone could correct, because
   * delivered is terminal and its evidence is sealed.
   *
   * Refuses a document whose evidence is already sealed: a signed delivery
   * cannot be re-signed, by this device or by a later link use (§P).
   */
  signDelivery(
    id: string,
    evidence: {
      signerName: string
      signerRole?: string
      signedAt: string
      /** The RECIPIENT's mark. Never the business's — see the record field. */
      signerSignatureAssetId: string
    },
    ctx: MutationContext,
  ): Promise<DocumentRecord>
}

export interface PaymentRepository {
  listForCompany(companyId: string): Promise<Payment[]>
  listForInvoice(companyId: string, invoiceId: string): Promise<Payment[]>
  /** Records once. A replayed key returns the existing record unchanged. */
  record(payment: Omit<Payment, 'id'>, ctx: MutationContext): Promise<Payment>
  /** Amendments are reversal + replacement, never an edit (§E). */
  reverse(paymentId: string, ctx: MutationContext): Promise<Payment>
  /**
   * Money taken before its bill was made, put on that bill in one step: the
   * same sum, so anybody may. Absent where there is only one person.
   */
  move?(paymentId: string, allocations: readonly Omit<PaymentAllocation, 'id' | 'paymentId'>[], ctx: MutationContext): Promise<Payment>
}

export interface ItemRepository {
  list(companyId: string): Promise<SavedItem[]>
  suggest(companyId: string, prefix: string): Promise<SavedItem[]>
  /** The catalogue builds itself from what gets typed (§L2). */
  remember(item: Omit<SavedItem, 'id' | 'timesUsed'>, ctx: MutationContext): Promise<SavedItem>
  /** Off the list. Documents keep their own copy of the line (Rule #5). */
  remove(id: string, ctx: MutationContext): Promise<void>
}

/**
 * Credit notes (§E `credit_notes`, Rule #5).
 *
 * Append-only for the same reason a payment is: a credit note is the record of
 * a correction that was made, and an issued one is immutable. Correcting a
 * credit note means issuing another, never editing this one.
 */
export interface CreditNoteRepository {
  list(companyId: string): Promise<CreditNoteRecord[]>
  listForInvoice(companyId: string, invoiceId: string): Promise<CreditNoteRecord[]>
  /** Records once. A replayed key returns the existing note unchanged (§M). */
  issue(note: Omit<CreditNoteRecord, 'id'>, ctx: MutationContext): Promise<CreditNoteRecord>
}

/**
 * Sharing events (§M, §E `audit_log`).
 *
 * Append-only, like the table it maps onto: a handoff happened, and nothing
 * later can un-happen it. There is no update and no delete.
 */
export interface ShareEventRepository {
  list(companyId: string): Promise<ShareEvent[]>
  listForDocument(companyId: string, documentId: string): Promise<ShareEvent[]>
  /** Records once. A replayed key returns the existing event unchanged (§M). */
  record(event: Omit<ShareEvent, 'id'>, ctx: MutationContext): Promise<ShareEvent>
}

/**
 * A stored image — a drawn signature, an uploaded logo, a delivery photo
 * (§E's "asset id" columns).
 *
 * **Immutable once written.** There is no update and no delete, and that is
 * not tidiness: a signature is evidence (§P). If the asset behind an issued
 * document could be replaced, every PDF already shared under it would change
 * meaning retroactively, and Rule #5 would hold for the words on a document
 * but not for the mark at the bottom of it. Drawing again makes a NEW asset.
 *
 * The bytes are held as a data URL rather than a blob so that one shape works
 * against SQLite, Supabase storage and the in-memory store alike, and so a
 * document stays openable offline with nothing to fetch (§M).
 */
export interface AssetRecord {
  readonly id: string
  readonly companyId: string
  /** What this image is. A logo, a delivery photo and a signature seal alike (§P). */
  /**
   * `request_page` is the one kind that can be DISCARDED (see `discard`): a
   * screenshot of somebody's enquiry is working material, not evidence under
   * an issued document.
   */
  readonly kind:
    | 'signature'
    | 'delivery_photo'
    | 'expense_photo'
    | 'logo'
    | 'item_photo'
    | 'request_page'
  /** A `data:` URL. Never a remote one — §M: nothing needed to open a saved document touches a CDN. */
  readonly dataUrl: string
  readonly createdAt: string
}

/** What changed in a list since it was last read, for rows with pictures in them. */
export interface News<T> {
  /** Every row there is, in order, with a mark that changes when it does. */
  readonly all: readonly (readonly [id: string, mark: string])[]
  /** Those whose mark is not the one that was known. */
  readonly fresh: readonly T[]
}

export interface AssetRepository {
  /** Over a network: `listDrawn`, without what is held here already. */
  news?(companyId: string, known: ReadonlyMap<string, string>): Promise<News<AssetRecord>>
  /** Every image, pictures of enquiries and all: for a backup, not for a screen. */
  list(companyId: string): Promise<AssetRecord[]>
  /**
   * The images a document or Settings may draw: all but the pages of enquiries.
   *
   * Those are screenshots by the hundred. Reading them to open the app was
   * most of what the app held; `get` fetches one when somebody looks at it.
   */
  listDrawn(companyId: string): Promise<AssetRecord[]>
  /** What they all take up, for Settings. */
  bytes(companyId: string): Promise<number>
  get(id: string): Promise<AssetRecord | null>
  /** Stores once. A replayed key returns the existing asset unchanged (§M). */
  store(asset: Omit<AssetRecord, 'id'>, ctx: MutationContext): Promise<AssetRecord>
  /**
   * Deletes one image — and ONLY a `request_page`.
   *
   * The no-delete rule above is not softened by this, it is made explicit: a
   * signature, a delivery photo, a logo and an item photo are all evidence or
   * identity under something a customer has already been handed, and this
   * refuses every one of them. A request page is neither; deleting a request
   * has to take its screenshots with it, or the phone fills with pictures of
   * enquiries nobody can reach any more.
   *
   * Refuses with `RepositoryError` rather than returning false: a caller that
   * asked to delete a signature has a bug, and a silent no would hide it.
   */
  discard(id: string, ctx: MutationContext): Promise<void>
}

/**
 * The public-link tokens (§P, §E `document_signing_tokens`).
 *
 * Only the HASH is stored — never the token — so a leaked row cannot open a
 * link, and the table has no client policy at all (§P: "separate from general
 * document reads"). One live token per document: minting another replaces it,
 * which is also how an owner revokes a link they sent by mistake.
 */
export interface LinkTokenRecord {
  readonly documentId: string
  readonly companyId: string
  readonly tokenHash: string
  readonly expiresAt: string
  readonly consumedAt?: string
}

export interface LinkTokenRepository {
  /** The live token for a document, if there is one. Never the secret itself. */
  get(companyId: string, documentId: string): Promise<LinkTokenRecord | null>
  /** Replaces any existing token for this document — the old link dies (§P). */
  mint(token: Omit<LinkTokenRecord, 'consumedAt'>, ctx: MutationContext): Promise<LinkTokenRecord>
}

export interface ExpenseRepository {
  list(companyId: string): Promise<Expense[]>
  create(expense: Omit<Expense, 'id'>, ctx: MutationContext): Promise<Expense>
  /** The whole expense as it should now stand, so a cleared field clears. */
  replace(expense: Expense, ctx: MutationContext): Promise<Expense>
  remove(id: string, ctx: MutationContext): Promise<void>
}

/**
 * Ending the account (§S; Apple 5.1.1(v)).
 *
 * A repository rather than a call from the screen, like everything else: the
 * UI must not know whether this is an RPC or a row in memory. The RULES —
 * who may ask, the window, what survives — live in `src/domain/account`, and
 * the server enforces them again in `0017_account_deletion.sql`, because a
 * rule checked only in the client is a suggestion.
 */
export interface AccountRepository {
  lifecycle(companyId: string): Promise<Lifecycle>
  request(input: {
    readonly companyId: string
    readonly companyName: string
    readonly requestedBy: string
    readonly role: Role
    readonly typedName: string
    readonly exported: boolean
  }): Promise<Result<DeletionRequest>>
  cancel(companyId: string, role: Role): Promise<Result<Lifecycle>>
}

/**
 * THE ENQUIRY INBOX (the owner's decision of 22 Dec 2026).
 *
 * A request is not a document — no PDF, nothing issued, not in the builder —
 * but it is a record with all the handling of one, which is why it is here
 * rather than in a screen's own state: numbered, dated, deduplicated, stored
 * offline and synced like everything else.
 *
 * THE NUMBER IS MINTED IN HERE, not by the screen that calls `create`. One
 * past the highest, computed inside the same transaction as the insert, so
 * "numbers never repeat" is a property of the store rather than a thing every
 * caller has to remember. A screen cannot get it wrong because a screen is
 * never asked.
 */
export interface RequestRepository {
  /** Over a network: `list`, without what is held here already. */
  news?(companyId: string, known: ReadonlyMap<string, string>): Promise<News<RequestRecord>>
  list(companyId: string): Promise<RequestRecord[]>
  get(companyId: string, id: string): Promise<RequestRecord | null>
  /** The number is assigned here; pass everything else. */
  create(
    request: Omit<RequestRecord, 'id' | 'number'>,
    ctx: MutationContext,
  ): Promise<RequestRecord>
  update(id: string, patch: RequestPatch, ctx: MutationContext): Promise<RequestRecord>
  /**
   * Deletes the request AND the images of its pages, in one transaction.
   *
   * Both or neither: a half-done delete leaves either a record pointing at
   * pictures that are gone or pictures nothing points at, and the second kind
   * is invisible until the phone runs out of space.
   */
  remove(id: string, ctx: MutationContext): Promise<void>
}

/** Everything a business has, as a backup holds it (`features/export`). */
export interface AllRecords {
  readonly company: Company | null
  readonly customers: readonly Customer[]
  readonly documents: readonly DocumentRecord[]
  readonly payments: readonly Payment[]
  readonly items: readonly SavedItem[]
  readonly expenses: readonly Expense[]
  readonly shares: readonly ShareEvent[]
  readonly credits: readonly CreditNoteRecord[]
  readonly assets: readonly AssetRecord[]
  readonly requests: readonly RequestRecord[]
  readonly recurrences: readonly RecurrenceRecord[]
}

export interface Repositories {
  /**
   * Writes a backup into a store holding no records yet, all or nothing; it
   * refuses one that holds any. Absent where the records are an account's:
   * those come back by signing in.
   */
  readonly putBack?: (companyId: string, records: AllRecords) => Promise<void>
  /**
   * Whether a customer can open a link to a document: only with a server
   * behind the app. Without one, nothing that makes a link is offered.
   */
  readonly publicPages: boolean
  readonly account: AccountRepository
  readonly companies: CompanyRepository
  readonly customers: CustomerRepository
  readonly documents: DocumentRepository
  readonly recurrences: RecurrenceRepository
  readonly payments: PaymentRepository
  readonly items: ItemRepository
  readonly expenses: ExpenseRepository
  readonly shares: ShareEventRepository
  readonly credits: CreditNoteRepository
  readonly assets: AssetRepository
  readonly linkTokens: LinkTokenRepository
  readonly requests: RequestRepository
  /** What was deleted and can come back, and the record of it all (0045). */
  readonly bin: BinRepository
  /** Who is in the business, and as what: only with an account. */
  readonly people?: PeopleRepository
  /** With an account: the records as they were last read, kept on this device. */
  readonly kept?: Kept
  /** With an account: what is shown already and has not reached it yet. */
  readonly waiting?: Waiting
}

export interface Last {
  /** When the newest of it was read. */
  readonly at: string
  readonly parts: Readonly<Record<string, unknown>>
}
export interface Kept {
  last(company: string): Promise<Last | null>
  put(company: string, parts: Readonly<Record<string, unknown>>): Promise<void>
  clear(): Promise<void>
}

export interface Standing {
  readonly pending: number
  /** What the account would not take. */
  readonly failed: readonly { readonly change: { readonly table: string; readonly id: string }; readonly why: string }[]
}
export interface Waiting {
  open(company: string): void
  close(): void
  standing(): Standing
  subscribe(tell: () => void): () => void
  /** Everything made before now has been answered. */
  empty(): Promise<void>
  retry(): void
  /** Gives up on what was refused. */
  drop(): void
  /** Whether this page itself made or changed it, so that nothing newer is on its way. */
  isMine(id: string): boolean
}

export class RepositoryError extends Error {}
