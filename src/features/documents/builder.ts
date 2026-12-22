/**
 * The five-step builder (§G).
 *
 * Step names are per type and resolved through the locale layer, never written
 * here (Rule #5). This module owns the RULES: which steps exist, when you may
 * move, what "draft" permits, and what final issue demands.
 *
 * Two §G rules shape the whole design:
 *  · "Draft saving is always allowed." Validation never blocks a save, only an
 *    issue. Nothing typed is ever discarded to satisfy a rule.
 *  · Problems are returned as TOKENS, not sentences — the review screen's
 *    amber band resolves them into the active language, and each one carries
 *    the step it belongs to so it can link back (§G step 5).
 */

import type { DocumentType, LineItem } from '../../domain/documents/types'
import type { SavedPaymentLink } from '../../domain/payments/links'
import { carriesMoney } from '../../domain/documents/types'
import { type LocaleProfile, steps as localisedSteps } from '../../domain/locale/profile'

export const STEP_COUNT = 5
export type StepIndex = 0 | 1 | 2 | 3 | 4

/**
 * What each step IS, independent of what it is called or where it sits.
 *
 * Positional, aligned with every terminology table's `steps` array — the money
 * types read Details / Items / Totals / Design / Review and a delivery reads
 * Deliver to / Goods / Dispatch / Design / Review, but index 1 is the
 * line-items step in both. The key is what the body switches on, so a flow
 * with fewer steps does not silently shift Totals into the Items slot.
 */
export const STEP_KEYS = ['details', 'items', 'totals', 'design', 'review'] as const
export type StepKey = (typeof STEP_KEYS)[number]

/**
 * Whether this document asks for line items at all.
 *
 * A RECEIPT THAT SETTLES AN INVOICE DOES NOT. The items were described on the
 * invoice the customer is holding; typing them again is work that document
 * already did, and two lists of the same goods can disagree — at which point
 * the receipt contradicts the thing it is evidence for. Its description comes
 * from the invoice it settles.
 *
 * A cash receipt is the opposite case: there is no prior document, so the
 * receipt is the only record of what was bought. It keeps the step.
 */
export const wantsItemsStep = (draft: {
  readonly type: DocumentType
  readonly linkedInvoiceId?: string
}): boolean => !(draft.type === 'receipt' && draft.linkedInvoiceId !== undefined)

/**
 * Whether this document computes anything.
 *
 * A RECEIPT SETTLING AN INVOICE DOES NOT. The price was set on the document
 * the customer is holding, and a step offering to adjust it here would be
 * offering to disagree with the bill it is evidence against. That is Path A,
 * and it is why signing sits immediately before Save there.
 *
 * A CASH SALE DOES. Its goods were typed on this screen and nowhere else, so
 * the subtotal, anything knocked off at the counter and the tax are all
 * decisions being made right now — and all three have to print. It is also
 * the only screen where "what the goods cost" and "what they handed over" are
 * different numbers, which is the distinction the step is laid out to make.
 */
export const wantsTotalsStep = (draft: {
  readonly type: DocumentType
  readonly linkedInvoiceId?: string
}): boolean => !(draft.type === 'receipt' && draft.linkedInvoiceId !== undefined)

/** The keys this document's builder actually runs, in order. */
export const stepKeysFor = (draft: {
  readonly type: DocumentType
  readonly linkedInvoiceId?: string
}): readonly StepKey[] =>
  STEP_KEYS.filter(
    (key) =>
      !(key === 'items' && !wantsItemsStep(draft)) &&
      !(key === 'totals' && !wantsTotalsStep(draft)),
  )

/** The localised step names, in order, for this document (§G). */
export const stepNames = (
  profile: LocaleProfile,
  type: DocumentType,
  draft?: { readonly type: DocumentType; readonly linkedInvoiceId?: string },
): readonly string[] => {
  const names = localisedSteps(profile, type)
  if (draft === undefined) return names
  /*
   * Dropped by POSITION, because the key list and the name list are one
   * order — and dropped together, so the bar can never label four steps with
   * five names.
   */
  const keys = stepKeysFor(draft)
  return names.filter((_, index) => keys.includes(STEP_KEYS[index] as StepKey))
}

export interface DocumentDraft {
  readonly type: DocumentType
  readonly currency: string
  readonly customerId?: string
  readonly lineItems: readonly LineItem[]
  /**
   * §G's pencil — the owner's own number for THIS document, if they set one.
   *
   * On the draft rather than on the issued record, because that is when it is
   * editable: an issued reference is frozen (Rule #5), and after issue there
   * is nothing to override.
   */
  /*
   * `| undefined` explicitly, under `exactOptionalPropertyTypes`: clearing
   * the pencil is a real instruction — "go back to the generated number" —
   * and it has to be expressible as a patch. Without this the only way to
   * clear it would be to leave the key out, which a partial patch reads as
   * "unchanged".
   */
  readonly referenceOverride?: string | undefined
  /**
   * The payment links THIS document prints, when it has its own (§J).
   *
   * Absent is the normal state and means "whatever the business has". A
   * trader who added a method mid-invoice, or switched one off for this
   * customer, gets a list here — and the business's defaults are untouched
   * unless they said to save it.
   */
  readonly paymentLinks?: readonly SavedPaymentLink[] | undefined
  /**
   * A rate set on THIS document, overriding the company default (§K).
   *
   * Parts per million — 7.5% is 75_000 — so a rate is an integer and never a
   * float, the same rule that governs amounts (Rule #3). Absent means "use
   * the company default", which is what almost every document does.
   */
  readonly taxRatePpm?: number | undefined
  readonly whtRatePpm?: number | undefined
  readonly issueDate?: string
  readonly dueDate?: string
  readonly validUntil?: string
  /** The BUSINESS's mark, printed under the localised signature caption. */
  readonly signatureAssetId?: string
  /**
   * THE RECIPIENT's mark and the three facts beside it (§E, §P).
   *
   * Not editable here — a draft cannot have been signed, and evidence seals
   * the moment it is captured. They live on the draft shape because this is
   * what `composableOf` reads to build the page, and a fact this type does
   * not declare is a fact that silently DOES NOT ARRIVE: `draftOf` was
   * already setting all four and TypeScript dropped them on the way through,
   * because a conditional spread defeats excess-property checking. The
   * mapper looked right, the page stayed empty, and nothing failed.
   */
  readonly signerSignatureAssetId?: string
  /**
   * RECEIPTS: what the payment left owing, frozen at issue (Rule #5).
   *
   * Declared here because `composableOf` reads it on the way to the page, and
   * a field this type does not declare is a field that silently DOES NOT
   * ARRIVE — a conditional spread defeats excess-property checking, so the
   * mapper looks right and the page stays empty. That is exactly how the
   * recipient's signature went missing.
   */
  readonly balanceAfterMinor?: number
  /**
   * The rest of the receipt's frozen picture (Rule #5).
   *
   * The bill, and what had already arrived against it before this payment.
   * Carried on the DRAFT because the chain record -> draft -> composable is
   * the only route to the printed page: a column the record holds and the
   * draft drops prints blank while every mapper reads as filled.
   */
  readonly invoiceTotalMinor?: number
  readonly paidBeforeMinor?: number
  /**
   * What a receipt is evidence OF — §V's "the printed total IS the payment".
   *
   * It used to be true by accident: a receipt held one synthetic line priced
   * at the payment, so summing the lines happened to give the payment back.
   * Once the receipt carries the INVOICE'S items that accident breaks, and a
   * receipt for a part payment would have been issued, listed and reported at
   * the full value of the bill. So the payment is carried explicitly and the
   * sum of the lines is never allowed to stand in for it.
   */
  readonly paidAmountMinor?: number
  /**
   * BALANCE INVOICES: the original's frozen total, and what has been paid off
   * it (§K, Rule #5).
   *
   * Present together or not at all. They reach the page so it can print the
   * statement tail — invoice total, each payment with its date, balance due —
   * and so the figure asked for is the frozen total minus the deductions
   * rather than the sum of the carried lines, which come to the ORIGINAL's
   * total because they are the original's goods.
   */
  readonly billedTotalMinor?: number
  readonly deductions?: readonly { readonly paidAt: string; readonly amountMinor: number }[]
  readonly signerName?: string
  readonly signerRole?: string
  readonly signedAt?: string
  /** Receipts only: the payment this receipt is evidence of (§G, §K). */
  readonly paymentId?: string
  readonly linkedInvoiceId?: string
  /** Delivery documents only. */
  readonly deliveryAddress?: string
  readonly driverName?: string
  /**
   * The registration of whatever is carrying the goods (§G, §E).
   *
   * The column, the row mappers and the PDF have all carried this since
   * Phase 2; only the DRAFT was missing it, so §G's "deliveries get driver
   * and vehicle" was half true and the field could never be filled in.
   */
  readonly vehicleNumber?: string
  readonly dispatchDate?: string
  /** §E `expected_delivery_date` — when the goods should arrive. */
  readonly expectedDate?: string
}

export interface IssueContext {
  /** How many payment methods the company has switched on (§J). */
  readonly enabledPaymentMethodCount: number
  /**
   * How many of those a customer could ACTUALLY pay through (§J, §G step 5).
   *
   * Presence was the whole test, and presence is not enough: bank transfer
   * switched on with its three §J fields empty is one enabled method and
   * zero usable ones, and the invoice it issues prints no payment box at all.
   * `unusableMethods` decides this; the count arrives here so the rule stays
   * a pure function of its context.
   *
   * Defaults to the enabled count where a caller has not computed it, so an
   * un-updated caller behaves exactly as before rather than blocking issue on
   * a value it never supplied.
   */
  readonly usablePaymentMethodCount?: number
  /** Whether `draft.paymentId` names a payment that actually exists (§K). */
  readonly paymentIsRecorded: boolean
  /** Company setting; §G validates "the signature requirement" at issue. */
  readonly signatureRequired: boolean
}

/** A token, not a sentence. The UI resolves the words (Rule #5). */
export interface IssueProblem {
  readonly step: StepIndex
  readonly field: string
  /**
   * Where this one is actually fixed, when it is not at a step.
   *
   * §J puts payment setup in Settings, so "each item links to its step" has
   * nowhere useful to send somebody for these two — and it had been sending
   * them to the Totals step, which cannot fix either. A token rather than a
   * route: this module knows nothing about paths (Rule #4's habit applied to
   * navigation).
   */
  readonly fixIn?: 'payment_settings'
}

const problem = (step: StepIndex, field: string, fixIn?: IssueProblem['fixIn']): IssueProblem => ({
  step,
  field,
  ...(fixIn === undefined ? {} : { fixIn }),
})

/**
 * What still stands between this draft and issue (§G step 5).
 *
 * Empty means it may be issued. A non-empty list is the amber band — and the
 * draft stays exactly as typed either way.
 */
export function validateForIssue(
  draft: DocumentDraft,
  context: IssueContext,
): IssueProblem[] {
  const problems: IssueProblem[] = []

  // Step 1 — the party. Localised as Customer / Client / Deliver to (§G).
  if (draft.customerId === undefined || draft.customerId === '') {
    problems.push(problem(0, 'party'))
  }
  if (draft.issueDate === undefined || draft.issueDate === '') {
    problems.push(problem(0, 'issue_date'))
  }

  // Step 2 — items, or goods on a delivery document.
  if (draft.lineItems.length === 0) {
    problems.push(problem(1, 'line_items'))
  }
  for (const line of draft.lineItems) {
    if (line.description.trim() === '') problems.push(problem(1, 'line_description'))
    // A priced document needs prices; a delivery document must not have them.
    if (carriesMoney(draft.type) && line.unitPriceMinor === undefined) {
      problems.push(problem(1, 'line_price'))
    }
    if (!carriesMoney(draft.type) && line.unitPriceMinor !== undefined) {
      problems.push(problem(1, 'delivery_carries_no_money'))
    }
  }

  switch (draft.type) {
    /*
     * §J: payment setup is enforced ONLY at final invoice issuance — never on
     * a quotation, never on a delivery document, and never on a draft save.
     * Both branches below are inside `case 'invoice'` for that reason.
     *
     * Two different failures, because they have two different fixes:
     *
     *  · NOTHING SWITCHED ON — the owner has not chosen how they get paid.
     *  · SOMETHING SWITCHED ON THAT CANNOT BE USED — bank transfer with its
     *    §J fields empty. The invoice would print no payment box at all, so
     *    this blocks too, and says which of the two it is.
     */
    case 'invoice':
      if (context.enabledPaymentMethodCount === 0) {
        problems.push(problem(2, 'payment_method', 'payment_settings'))
      } else if (
        (context.usablePaymentMethodCount ?? context.enabledPaymentMethodCount) === 0
      ) {
        problems.push(problem(2, 'payment_details', 'payment_settings'))
      }
      break

    case 'receipt':
      // §K: "Reject a receipt without an effective payment." A receipt is
      // evidence of money that moved, never the thing that moves it.
      if (draft.paymentId === undefined || !context.paymentIsRecorded) {
        problems.push(problem(0, 'recorded_payment'))
      }
      break

    case 'waybill':
      if (draft.deliveryAddress === undefined || draft.deliveryAddress.trim() === '') {
        problems.push(problem(0, 'delivery_address'))
      }
      if (draft.dispatchDate === undefined || draft.dispatchDate === '') {
        problems.push(problem(2, 'dispatch_date'))
      }
      break

    case 'quotation':
      // §J: quotations require no payment setup, ever.
      break
  }

  if (context.signatureRequired && (draft.signatureAssetId ?? '') === '') {
    problems.push(problem(0, 'signature'))
  }

  return problems
}

export const canIssue = (draft: DocumentDraft, context: IssueContext): boolean =>
  validateForIssue(draft, context).length === 0

/**
 * §G: "Draft saving is always allowed." There is no draft a user can type
 * themselves into that this module refuses to persist — a rejected save would
 * mean losing what they wrote, which Rule #1 does not permit.
 */
export const canSaveDraft = (): true => true

/** The problems belonging to one step, for that step's inline messages (§K). */
export const problemsForStep = (problems: readonly IssueProblem[], step: StepIndex) =>
  problems.filter((p) => p.step === step)

/**
 * The first step that still has a problem — where "Fix this" should land.
 *
 * A PROBLEM WITH A `fixIn` IS NOT AT A STEP, so it is not an answer to this
 * question. Payment setup lives in Settings (§J); its problem carries step 2
 * only so the Totals step can print its inline line. Sending somebody there
 * to fix it is the mis-navigation `fixIn` was added to end — and it survived
 * here, because this function reads `step` and nothing else.
 *
 * What it did, found by walking the builder: a complete first invoice, with
 * no payment method set up yet, pressed Save and landed on TOTALS — a step
 * with nothing wrong on it, under "the amber band above says what is
 * missing", with no amber band above it. The band, and the working "Set up
 * payment" button in it, were on the screen they had just been moved off.
 *
 * Null when every problem is a `fixIn` one: the caller then moves nobody, and
 * the band stays on screen, where it names the problem and links to its fix.
 */
export function firstProblemStep(problems: readonly IssueProblem[]): StepIndex | null {
  const steps = problems
    .filter((p) => p.fixIn === undefined)
    .map((p) => p.step)
    .sort((a, b) => a - b)
  return steps[0] ?? null
}

export interface BuilderState {
  readonly step: StepIndex
  readonly draft: DocumentDraft
  /** Edits not yet committed. Flushed on step change and on exit (§G). */
  readonly dirty: boolean
  /** Set once a commit succeeds; a failed commit must never show "Saved" (§C). */
  readonly lastSavedAt?: string
}

export const clampStep = (step: number, count: number = STEP_COUNT): StepIndex =>
  Math.min(count - 1, Math.max(0, Math.trunc(step))) as StepIndex

export const isLastStep = (step: StepIndex, count: number = STEP_COUNT): boolean =>
  step === count - 1

/**
 * Moving between steps. Every step is reachable in both directions — the
 * review screen lists what is missing and links back to it, so a step is never
 * a gate. Changing step flushes pending edits (§G autosave).
 */
export function goToStep(state: BuilderState, target: number): BuilderState {
  const step = clampStep(target)
  if (step === state.step) return state
  return { ...state, step, dirty: state.dirty }
}

export const next = (state: BuilderState): BuilderState => goToStep(state, state.step + 1)
export const back = (state: BuilderState): BuilderState => goToStep(state, state.step - 1)

/** Editing always succeeds and always marks the draft dirty. */
export function edit(state: BuilderState, patch: Partial<DocumentDraft>): BuilderState {
  return { ...state, draft: { ...state.draft, ...patch, type: state.draft.type }, dirty: true }
}

/**
 * A commit landed. Only now may the UI show a saved state — §C: "A failed
 * commit must not show 'Saved'", which is why this is the only way to clear
 * `dirty` and it requires the timestamp of an actual write.
 */
export const committed = (state: BuilderState, at: string): BuilderState => ({
  ...state,
  dirty: false,
  lastSavedAt: at,
})

/** What the primary button does: "Next", or "Save {label}" on the last step. */
/*
 * WHAT THE BUTTON SAYS, and it has to agree with what it DOES.
 *
 * `count` was not a parameter, so on a four-step flow the click handler saved
 * while the label still read "Next" — a button that does one thing and
 * announces another. Caught by a test looking for Save and finding none; a
 * person would have found it by pressing Next and watching the document get
 * issued.
 */
export const primaryAction = (step: StepIndex, count: number = STEP_COUNT): 'next' | 'save' =>
  isLastStep(step, count) ? 'save' : 'next'
