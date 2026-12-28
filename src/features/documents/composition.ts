/**
 * Turning a stored document into something that can be drawn (§H, §I).
 *
 * The builder had all of this inline, which was fine while the builder was
 * the only screen that previewed anything. It is not: the saved document
 * shows itself too, and §4 puts a live page on that screen.
 *
 * Duplicating the composition is exactly the drift Rule #5 exists to stop —
 * two places deciding what a document says, disagreeing by a discount or a
 * frozen label, and only one of them being the thing that actually prints. So
 * it lives here, and both screens call it.
 *
 * Nothing in this file reaches for a repository or a clock. Everything it
 * needs is passed in, so it can be tested as the pure function it is.
 */

import type { AssetRecord, Company, Customer, DocumentRecord } from '../../data/repositories'
import type { DocumentType, FrozenLabels } from '../../domain/documents/types'
import type { Money } from '../../domain/money/money'
import type { IsoDay } from '../../domain/dates/calendar'
import { type LocaleProfile, numberingPrefix } from '../../domain/locale/profile'
import { type UiStrings, format } from '../../domain/locale/data/strings'
import { addressedTo } from '../../domain/documents/addressed'
import { lettered } from '../../pdf/letterhead/sikky'
import { money, percentToPpm, ppmToPercent } from '../../domain/money/money'
import type { ComposableDocument, ComposeOptions } from '../../pdf/compose'
import { DEFAULT_TEMPLATE, type TemplateId, mayUse, templateById, usualDesign } from '../../pdf/templates'
import type { DocumentDraft } from './builder'
import { printedLine } from '../../domain/payments/links'
import { methodName, paidBy } from '../payments/methods'

/** What this document replaces: an earlier offer, or a cancelled receipt. */
export interface Replaces {
  readonly reference: string
}

/** The four choices the design step collects (§H). */
export interface Design {
  readonly templateId: TemplateId
  readonly showLogo: boolean
  readonly brandColour: string
  /** Whole percent, as the slider shows it. Stored as ppm (§V). */
  readonly discountPercent: number
}

/** Used when a record predates the design columns and the company has none. */
export const DEFAULT_BRAND_COLOUR = '#2b3fd6'

/**
 * The design a saved document was given, falling back to the company's.
 *
 * A record saved before the design columns existed carries none of these, and
 * a null there has always meant "whatever the app defaults to" — so that is
 * what it resolves to, rather than a guess about what was chosen.
 */
export function designOf(record: DocumentRecord | undefined, company: Company | null): Design {
  const chosen = record === undefined ? usualDesign(company) : templateIdOf(record.templateId)
  // An issued one stays as it was printed; a draft does not go out on another business's letterhead.
  const templateId = record?.status === 'draft' && !mayUse(chosen, company) ? DEFAULT_TEMPLATE : chosen
  return {
    templateId,
    showLogo: record?.showLogo ?? true,
    brandColour: record?.brandColour ?? company?.brandColour ?? DEFAULT_BRAND_COLOUR,
    discountPercent:
      record?.discountRatePpm === undefined ? 0 : ppmToPercent(record.discountRatePpm),
  }
}

/** A stored id this build does not know falls back rather than throwing. */
export function templateIdOf(id: string | undefined): TemplateId {
  if (id === undefined) return DEFAULT_TEMPLATE
  try {
    return templateById(id).id
  } catch {
    return DEFAULT_TEMPLATE
  }
}

/**
 * The stored record, read as the draft the builder works on.
 *
 * Every field, not a chosen subset — a field the record holds and this drops
 * is one the builder silently loses on the next save.
 */
export function draftOf(record: DocumentRecord): DocumentDraft {
  return {
    type: record.type,
    currency: record.currency,
    lineItems: record.lineItems,
    ...(record.customerId === undefined ? {} : { customerId: record.customerId }),
    ...(record.issueDate === undefined ? {} : { issueDate: record.issueDate }),
    ...(record.dueDate === undefined ? {} : { dueDate: record.dueDate }),
    ...(record.validUntil === undefined ? {} : { validUntil: record.validUntil }),
    // A receipt's link to its payment has to reach the draft, or §K's "reject
    // a receipt without an effective payment" rejects every receipt.
    ...(record.paymentId === undefined ? {} : { paymentId: record.paymentId }),
    ...(record.linkedInvoiceId === undefined ? {} : { linkedInvoiceId: record.linkedInvoiceId }),
    ...(record.signatureAssetId === undefined ? {} : { signatureAssetId: record.signatureAssetId }),
    /*
     * WHO SIGNED FOR IT — the four facts the RECEIVED BY block is made of.
     *
     * None of them were forwarded. `compose` has had a `signerName` on its
     * input since it was written and this mapper never set it, so the block
     * could not have filled even once the mark had a column of its own: the
     * page was asking for facts nothing handed over.
     *
     * That is the second bug species CLAUDE.md names — declared and never
     * reachably FILLED — and the reason the delivery appeared to work was
     * that signing overwrote `signatureAssetId`, printing the customer's mark
     * under the sender's caption. One bug hiding another.
     */
    ...(record.signerSignatureAssetId === undefined
      ? {}
      : { signerSignatureAssetId: record.signerSignatureAssetId }),
    /*
     * §V: a receipt's total IS the payment, and the record already holds it.
     * Carried onto the draft because the sum of the lines is the INVOICE's
     * total once the goods come across, and issuing off that sum would bill
     * the full amount for a part payment.
     */
    ...(record.type === 'receipt' ? { paidAmountMinor: record.totalMinor } : {}),
    /* A balance invoice's statement tail, straight through (§K). */
    ...(record.billedTotalMinor === undefined
      ? {}
      : { billedTotalMinor: record.billedTotalMinor }),
    ...(record.deductions === undefined ? {} : { deductions: record.deductions }),
    /* The receipt's frozen balance, straight through to the page (Rule #5). */
    ...(record.balanceAfterMinor === undefined
      ? {}
      : { balanceAfterMinor: record.balanceAfterMinor }),
    /* And the two figures it is the remainder OF. */
    ...(record.invoiceTotalMinor === undefined
      ? {}
      : { invoiceTotalMinor: record.invoiceTotalMinor }),
    ...(record.paidBeforeMinor === undefined
      ? {}
      : { paidBeforeMinor: record.paidBeforeMinor }),
    ...(record.signerName === undefined ? {} : { signerName: record.signerName }),
    ...(record.signerRole === undefined ? {} : { signerRole: record.signerRole }),
    ...(record.signedAt === undefined ? {} : { signedAt: record.signedAt }),
    ...(record.deliveryAddress === undefined ? {} : { deliveryAddress: record.deliveryAddress }),
    ...(record.driverName === undefined ? {} : { driverName: record.driverName }),
    ...(record.vehicleNumber === undefined ? {} : { vehicleNumber: record.vehicleNumber }),
    ...(record.dispatchDate === undefined ? {} : { dispatchDate: record.dispatchDate }),
    ...(record.expectedDate === undefined ? {} : { expectedDate: record.expectedDate }),
    /*
     * THE FROZEN RATES COME BACK (Rule #5, §K).
     *
     * Without these the record's rate was written at issue and never read
     * again — `draftOf` is how a saved document becomes something the app can
     * render, so a rate that does not survive this function does not survive
     * reopening the document, and the page falls back to today's company
     * default. The declared-field sweep caught exactly that: "read but never
     * written".
     */
    ...(record.taxRatePpm === undefined ? {} : { taxRatePpm: record.taxRatePpm }),
    ...(record.whtRatePpm === undefined ? {} : { whtRatePpm: record.whtRatePpm }),
    ...(record.referenceOverride === undefined
      ? {}
      : { referenceOverride: record.referenceOverride }),
    ...(record.terms === undefined ? {} : { terms: record.terms }),
    ...(record.paymentLinks === undefined ? {} : { paymentLinks: record.paymentLinks }),
  }
}

/**
 * What this document replaces, derived from the documents.
 *
 * Nothing was ever written back onto the document it replaces (§G, Rule #5),
 * so "this one was replaced" is a READ over the list rather than a flag.
 *
 * Only a quotation carries a revision NUMBER — its chain is numbered, and §G
 * calls those Rev 2, Rev 3. A reissued receipt replaces exactly one cancelled
 * receipt and says only that.
 */
export function replacesOf(
  documents: readonly DocumentRecord[],
  record: DocumentRecord | undefined,
): Replaces | null {
  if (record?.supersedesId === undefined) return null
  const replaced = documents.find((row) => row.id === record.supersedesId)
  if (replaced === undefined) return null
  return {
    reference: replaced.issuedReference ?? '',
  }
}

export interface ComposableInput {
  readonly draft: DocumentDraft
  readonly design: Design
  readonly company: Company | null
  readonly customer: Customer | undefined
  readonly profile: LocaleProfile
  /** Set once issued; a draft shows a provisional reference instead. */
  readonly reference: string | null
  /**
   * The number this draft would actually be given, when the caller knows it.
   *
   * The page said `INV-…` and the field sat empty, so the one question an
   * owner has about numbering — what is this going to be called — had no
   * answer until after they had committed to it. The ellipsis is machinery
   * showing through: it is not a number anybody can read back over a phone.
   *
   * OFFERED, NOT STORED. Leaving it alone changes nothing: the sequence is
   * worked out again at issue, which is later and therefore more nearly
   * right. Typing over it is what makes an override.
   */
  readonly suggestedReference?: string | undefined
  readonly status: string
  readonly frozenLabels: FrozenLabels | null
  readonly replaces: Replaces | null
  /**
   * Today, as a CALENDAR DAY — never an instant sliced to ten characters.
   * Slicing dated a document in UTC, which west of Greenwich is tomorrow for
   * the last hours of every evening.
   */
  readonly today: IsoDay
  /**
   * The reference of the invoice a receipt is evidence against (§E line 190).
   *
   * The id is on the record; the page needs the REFERENCE, which only a
   * caller holding the documents can resolve.
   */
  readonly againstReference?: string | undefined
  /** Waybills: the place each thing has on the order it answers. */
  readonly serials?: readonly number[] | undefined
  /** Waybills: what is still owed after this one. Absent when it answers no order. */
  readonly stillToFollow?: ComposableDocument['stillToFollow'] | undefined
  /**
   * The payment a receipt is evidence OF (§E line 190, §I).
   *
   * Nothing supplied this, so `buildReceiptEvidence` returned null on every
   * receipt ever printed and the evidence block — built, tested, and sitting
   * in `DocumentPage` — never once drew. A receipt said "RECEIPT" at the top
   * and then described the goods, with no amount paid, no date paid and no
   * method: the three facts that make it a receipt rather than an invoice
   * with a different title.
   *
   * This is the "declared and never reachably FILLED" shape CLAUDE.md warns
   * the sweep cannot see — the mapper assigns it, so a text scan reads a
   * write, and only opening a receipt shows the block is empty.
   */
  readonly payment?:
    | { readonly amount: Money; readonly at: string; readonly method?: string | undefined }
    | undefined
}

export function composableOf(input: ComposableInput): ComposableDocument {
  const { draft, design, company, customer, profile, reference, status, replaces, today } = input

  // A delivery goes where it was told to, which need not be the customer's own
  // address (§E). What is written under the name on a letter is an address too.
  const written = addressedTo(draft.deliveryAddress, customer?.name ?? '')
  const address = written.address ?? customer?.address
  const letter = templateById(design.templateId).letterhead === true
  const to = !letter ? undefined : (draft.type === 'waybill' ? written.to : draft.deliveryAddress?.trim()) || lettered(draft.type, customer?.name ?? '', address)

  const provisional = (type: DocumentType): string =>
    `${company?.numberingPrefixes?.[type] ?? numberingPrefix(profile, type)}-…`

  return {
    type: draft.type,
    status,
    currency: draft.currency,
    /*
     * §G'S PENCIL, ON THE PAGE (Rule #5).
     *
     * An issued document keeps its frozen reference and nothing may move it.
     * A DRAFT had no such reference, so the page fell straight through to the
     * provisional `INV-…` — and an owner who typed their own `DR-INV-0413`
     * saw the field keep it and every preview ignore it. The write worked the
     * whole time; the pencil simply looked dead on the one screen where
     * somebody checks the document before issuing it.
     *
     * Order matters: issued first. A frozen reference outranks an override
     * that was only ever an instruction for the issue that already happened.
     */
    reference:
      reference ?? draft.referenceOverride ?? input.suggestedReference ?? provisional(draft.type),
    issueDate: draft.issueDate ?? today,
    ...(draft.dueDate === undefined ? {} : { dueDate: draft.dueDate }),
    ...(draft.validUntil === undefined ? {} : { validUntil: draft.validUntil }),
    ...(draft.dispatchDate === undefined ? {} : { dispatchDate: draft.dispatchDate }),
    ...(draft.expectedDate === undefined ? {} : { expectedDate: draft.expectedDate }),
    lineItems: draft.lineItems,
    party: {
      name: customer?.name ?? '',
      ...(to === undefined ? {} : { to }),
      ...(address === undefined ? {} : { address }),
      ...(customer?.phone === undefined ? {} : { phone: customer.phone }),
    },
    /*
     * THE THREE FACTS THAT MAKE A RECEIPT A RECEIPT (§E line 190, §I).
     *
     * Amount, date paid and method — plus the invoice it is against. None of
     * them were ever supplied, so the evidence block in `DocumentPage` has
     * drawn nothing since it was written and every printed receipt described
     * the goods with no payment on it at all.
     */
    ...(draft.type === 'receipt' && input.payment !== undefined
      ? {
          paidAmount: input.payment.amount,
          paidAt: input.payment.at,
          ...(input.payment.method === undefined ? {} : { paidMethod: input.payment.method }),
        }
      : {}),
    /*
     * A BALANCE INVOICE'S STATEMENT TAIL (§K).
     *
     * Both or neither: the page draws the tail only when it has the frozen
     * total AND the payments to take off it, because either alone would print
     * a figure with nothing to explain it.
     */
    ...(draft.billedTotalMinor === undefined || draft.deductions === undefined
      ? {}
      : {
          billedTotal: money(draft.currency, draft.billedTotalMinor),
          deductions: draft.deductions.map((deduction) => ({
            paidAt: deduction.paidAt,
            amount: money(draft.currency, deduction.amountMinor),
          })),
        }),
    ...(draft.type === 'receipt' && input.againstReference !== undefined
      ? { againstReference: input.againstReference }
      : {}),
    ...(input.serials === undefined ? {} : { serials: input.serials }),
    ...(draft.type !== 'waybill' || input.stillToFollow === undefined ? {} : { stillToFollow: input.stillToFollow }),
    frozenLabels: input.frozenLabels,
    ...(design.discountPercent === 0
      ? {}
      : { discountRate: percentToPpm(design.discountPercent) }),
    /*
     * THE DOCUMENT'S OWN RATE FIRST (Rule #5, §K).
     *
     * This read the company default unconditionally, so an issued invoice
     * re-rendered with whatever Settings says TODAY — this year's percentage
     * printed beside a total frozen at last year's. A document that carries a
     * rate was computed at that rate and keeps it; only one with none falls
     * back, which is every draft and everything issued before the column.
     */
    ...((draft.taxRatePpm ?? company?.taxRatePpm) === undefined
      ? {}
      : { taxRate: (draft.taxRatePpm ?? company?.taxRatePpm) as number }),
    ...((draft.whtRatePpm ?? company?.whtRatePpm) === undefined || draft.type !== 'invoice'
      ? {}
      : { whtRate: (draft.whtRatePpm ?? company?.whtRatePpm) as number }),
    ...(draft.terms === undefined ? {} : { terms: draft.terms }),
    ...(draft.driverName === undefined ? {} : { driverName: draft.driverName }),
    ...(draft.vehicleNumber === undefined ? {} : { vehicleNumber: draft.vehicleNumber }),
    // So the preview shows the page as it will print, signature and all.
    ...(draft.signatureAssetId === undefined ? {} : { signatureAssetId: draft.signatureAssetId }),
    /*
     * The recipient's half, carried through to the page.
     *
     * `draftOf` above sets all four and this is where they cross into the
     * composable document. Leaving this out is exactly how the block stayed
     * empty after it had a column of its own — and nothing failed, because a
     * test that calls `composeDocument` directly proves compose CAN fill the
     * block, never that anything fills it.
     */
    ...(draft.signerSignatureAssetId === undefined
      ? {}
      : { signerSignatureAssetId: draft.signerSignatureAssetId }),
    ...(draft.balanceAfterMinor === undefined
      ? {}
      : { balanceAfterMinor: draft.balanceAfterMinor }),
    ...(draft.invoiceTotalMinor === undefined
      ? {}
      : { invoiceTotalMinor: draft.invoiceTotalMinor }),
    ...(draft.paidBeforeMinor === undefined
      ? {}
      : { paidBeforeMinor: draft.paidBeforeMinor }),
    ...(draft.signerName === undefined ? {} : { signerName: draft.signerName }),
    ...(draft.signerRole === undefined ? {} : { signerRole: draft.signerRole }),
    ...(draft.signedAt === undefined ? {} : { signedAt: draft.signedAt }),
    ...(replaces === null ? {} : { replaces }),
  }
}

export interface ComposeOptionsInput {
  readonly company: Company | null
  readonly design: Design
  readonly strings: UiStrings
  readonly assets: readonly AssetRecord[]
}

export function composeOptionsOf(input: ComposeOptionsInput): Omit<ComposeOptions, 'profile'> {
  const { company, design, strings, assets } = input
  return {
    branding: {
      name: company?.name ?? '',
      nameStyle: company?.nameStyle ?? 'classic',
      logoSize: company?.logoSize ?? 'M',
      showLogo: design.showLogo,
      ...(company?.address === undefined ? {} : { address: company.address }),
      /*
       * The footer strip's three (§I). Empty strings are dropped as well as
       * undefined ones: a field an owner opened and left blank must not print
       * as a stranded separator between two things that are there.
       */
      ...(company?.phone ? { phone: company.phone } : {}),
      ...(company?.email ? { email: company.email } : {}),
      ...(company?.website ? { website: company.website } : {}),
      ...(company?.logoAssetId === undefined ? {} : { logoAssetId: company.logoAssetId }),
    },
    /* The owner's payment terms, printed under the totals (§I). */
    ...(company?.documentNote === undefined || company.documentNote.trim() === ''
      ? {}
      : { note: company.documentNote }),
    noteLabel: strings.totals.noteToCustomer,
    followingLabels: strings.deliveries,
    carrierLabels: { heading: strings.deliveries.broughtBy, driver: strings.totals.driver, vehicle: strings.totals.vehicle },
    referenceLabel: strings.assistant.terms.reference,
    /* The words beside the figures above the total — see `ComposeOptions`. */
    totalsLabels: {
      subtotal: strings.totals.subtotal,
      discount: strings.totals.discount,
      tax: strings.totals.tax,
      withholding: strings.totals.withholding,
      payable: strings.totals.payable,
      received: strings.totals.received,
      /* A balance invoice's three extra lines (§K, Rule #4). */
      totalBilled: strings.totals.totalBilled,
      lessPaidOn: strings.totals.lessPaidOn,
      balanceDue: strings.totals.balanceDue,
    },
    dateLabels: {
      issued: strings.details.issueDate,
      due: strings.details.dueDate,
      validUntil: strings.details.validUntil,
      dispatch: strings.details.dispatch,
      expected: strings.details.expected,
    },
    columnLabels: {
      serial: strings.items.serial,
      description: strings.items.description,
      // A delivery's table lists what was handed over, not what was charged.
      goods: strings.items.goods,
      quantity: strings.items.quantity,
      amount: strings.totals.payable,
      unit: strings.items.unit,
    },
    /*
     * §J: "everything switched on prints", so what is switched OFF does not.
     * The account used to print either way, which left the switch beside it
     * doing nothing.
     */
    ...(company?.enabledPaymentMethods.includes('bank_transfer') === true
      ? { bankValues: company.bankFields }
      : {}),
    /*
     * §I: "online methods under a dashed divider labelled 'Other payment
     * methods', cash listed separately" — so everything switched on EXCEPT
     * bank transfer, whose account rows are the box itself.
     *
     * `otherPaymentMethods` had been on `ComposeOptions` from the start with
     * no caller supplying one, which meant switching a method on in Settings
     * changed nothing a customer ever saw. §J is explicit that "everything
     * switched on prints in invoice payment instructions".
     */
    /*
     * §I: "online methods under a dashed divider labelled 'Other payment
     * methods', cash listed separately" — so everything switched on EXCEPT
     * the ones that already have a row of their own.
     *
     * Bank transfer's rows ARE the box. And a pasted link prints its own
     * labelled line with an address on it, so naming it again below the
     * divider says the same thing twice and the second time says less — on
     * the phone it printed "Paystack … paystack.com/pay/…" and then
     * "paystack_page" underneath.
     */
    otherPaymentMethods: (company?.enabledPaymentMethods ?? [])
      .filter((id) => id !== 'bank_transfer')
      .filter((id) => !(company?.paymentLinks ?? []).some((link) => link.provider === id))
      .map((id) => methodName(strings, id)),
    /*
     * THE PASTED LINKS, RESOLVED TO WHAT PRINTS (§J).
     *
     * `printedLine` is the ONLY place a provider id becomes a name and a
     * value becomes a line, and the settings form shows the result of that
     * same call — so what somebody checked under the field is what their
     * customer reads. §J's "declared once, read by both", held by there
     * being one function rather than two renderings of one fact.
     */
    /*
     * ONLY WHAT IS SWITCHED ON, which is what the owner asked the chips in
     * Settings to mean. A saved link is a link the trader KEEPS; an enabled
     * one is a link they want every customer to see. §J says the same thing
     * of every other method: "each off until added … everything switched on
     * prints in invoice payment instructions".
     */
    paymentLinks: (company?.paymentLinks ?? [])
      .filter((link) => (company?.enabledPaymentMethods ?? []).includes(link.provider))
      .map(printedLine),
    // The page prints the mark it names, so it needs the bytes behind the id.
    // Every signature the company owns, not just this one's: the preview
    // follows the pad without a reload (§I).
    assetUrls: Object.fromEntries(assets.map((asset) => [asset.id, asset.dataUrl])),
    // §D: the method a receipt was paid by, in words rather than in the id the
    // ledger stores. Every id resolves, including ones since switched off.
    paymentMethodLabel: (id: string) => paidBy(strings, id),
    // The words live in the catalogue (§S), so the page is handed the sentence
    // rather than the pieces.
    replacesLabel: (replaces: { reference: string }) => format(strings.revision.supersedes, { reference: replaces.reference }),
  }
}
