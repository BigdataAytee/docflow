/**
 * What a saved document offers (§G, §N, Rule #1).
 *
 * At most three buttons and More. The first is what somebody most likely came
 * to do next, and only what can be done now is offered at all: a button that
 * is switched off is one more thing to read and nothing to press.
 *
 * §G lists four per type and an invoice had grown to eleven, two of them
 * twice. Everything §G names is still here, one tap further when it is rarer.
 */

import type { DocumentType } from '../../domain/documents/types'

export type ActionId =
  | 'continue_editing'
  | 'delete_draft'
  | 'share_pdf'
  | 'download_pdf'
  | 'convert'
  | 'record_payment'
  | 'chase'
  | 'bill_balance'
  | 'repeat'
  | 'credit'
  | 'edit'
  | 'record_answer'
  | 'copy_accept_link'
  | 'they_paid'
  | 'open_invoice'
  | 'void_and_reissue'
  | 'send_out'
  | 'sign'
  | 'add_photo'
  | 'cancel'

/** Facts about the document. What they allow is decided here and nowhere else. */
export interface ActionInput {
  readonly type: DocumentType
  readonly status: string
  /** Quotations: whether they could still answer it. */
  readonly answerable?: boolean
  /** Quotations: whether a customer could open a link to answer on. */
  readonly linkable?: boolean
  /** Quotations: whether a changed copy may still take its place. */
  readonly revisable?: boolean
  /** Invoices: whether anything is still outstanding on it. */
  readonly owes?: boolean
  /** Invoices: part paid, with no bill yet for the rest. */
  readonly billable?: boolean
  /** Invoices: not repeating yet, on an install that can repeat. */
  readonly repeatable?: boolean
  /** Receipts: the invoice this is evidence against, if it has one. */
  readonly linkedInvoiceId?: string
  /** Receipts: whether there is still a live payment to re-acknowledge. */
  readonly reissuable?: boolean
  /** Deliveries: whether the goods have actually gone out (§M). */
  readonly dispatched?: boolean
  readonly hasPhoto?: boolean
  /** Whether the lifecycle allows cancelling it (Rule #5), and it is theirs to: an owner's. */
  readonly cancellable?: boolean
}

export interface DocumentActions {
  /** One to three. The first is drawn as the main one. */
  readonly main: readonly ActionId[]
  /** Behind More, in the order they are offered. Empty means no More. */
  readonly more: readonly ActionId[]
}

/** §G's convert list: a receipt is evidence, and evidence turns into nothing. */
const CONVERTS: Readonly<Record<DocumentType, boolean>> = {
  quotation: true,
  // Its deliveries are made from the goods line above it, one for every trip.
  invoice: false,
  waybill: true,
  receipt: false,
}

const MOST = 3

export function documentActions(input: ActionInput): DocumentActions {
  if (input.status === 'draft') return { main: ['continue_editing', 'download_pdf'], more: ['delete_draft'] }

  const live = input.status !== 'void'
  const convert = live && CONVERTS[input.type]
  /** In the order they matter, each beside what makes it possible. */
  const offered: Readonly<Record<DocumentType, readonly (readonly [ActionId, boolean | undefined])[]>> = {
    quotation: [
      ['they_paid', input.status === 'accepted'],
      ['share_pdf', true],
      ['edit', input.revisable === true && input.status !== 'accepted'],
      ['record_answer', live && input.answerable],
      ['convert', convert],
      ['copy_accept_link', live && input.answerable === true && input.linkable],
      ['edit', input.revisable === true && input.status === 'accepted'],
    ],
    invoice: [
      ['record_payment', live && input.owes],
      ['share_pdf', true],
      ['chase', live && input.owes],
      ['bill_balance', live && input.billable],
      ['repeat', live && input.repeatable],
    ],
    receipt: [
      ['share_pdf', true],
      ['open_invoice', (input.linkedInvoiceId ?? '') !== ''],
    ],
    // Something that never left cannot have arrived (§M): sending it out comes
    // first and signing takes its place. A signature seals the photo (§P).
    waybill: [
      ['send_out', live && input.dispatched !== true],
      ['sign', live && input.dispatched === true && input.status !== 'delivered'],
      ['share_pdf', true],
      ['add_photo', live && input.status !== 'delivered' && input.hasPhoto !== true],
      ['convert', convert],
    ],
  }
  // Every one of them, in the row where there is room and first behind More where not.
  const possible = [...offered[input.type], ['download_pdf', true] as const].filter(([, can]) => can === true).map(([id]) => id)

  // Corrections are never in the row beside Share (Rule #5).
  const corrections = (
    [
      ['void_and_reissue', input.type === 'receipt' && live && input.reissuable],
      ['credit', input.type === 'invoice' && live],
      ['cancel', live && input.cancellable],
    ] as const
  )
    .filter(([, can]) => can === true)
    .map(([id]) => id)

  return { main: possible.slice(0, MOST), more: [...possible.slice(MOST), ...corrections] }
}
